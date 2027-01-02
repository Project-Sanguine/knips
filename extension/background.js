import { addEntry, alone, copy, download, handOver, ruled, safeFolder, settings } from './obsidian.js';
import { chosen, safeName, undoer } from './folder.js';
import { ALL_SITES, DRAFT, IMPORT_TABS, UNDO, chromium, cleanUp, clip, clipPlaylist, explain, extract, inPage, isPlaylist, needsSetup, offerUndo, previews, save, unanswered, undo, watch, way } from './common.js';
import { pageKey } from './links.js';
import { warm } from './reader.js';

const RED = '#c00000';
const INK = '#0e0e0e';
/** How long the badge stays, and with it what a second click means. */
const STAY = 5000;
/** The same after a playlist: nobody watches the icon all the time. After 30 idle seconds the browser stops this script. */
const STAY_LONG = 25_000;
/** Clicks this soon after the badge changed belong to a double click. */
const DOUBLE = 600;

/** What a click started in each tab and still runs: { url, next: what a click on another page there asked for meanwhile }. */
const running = new Map();
/** The pages whose notes from the preview are being written, as number of the tab and address. */
const writing = new Set();
/** For each tab with a badge: what a second click does, { url, since, end, saved: name of the note that is there, or again: save another copy }. */
const open = new Map();
/** When a click last opened a page of knips. The second one of a double click can land there. */
let led = -Infinity;

function show(tabId, badge, title, color = INK) {
	// The tab may be gone by now; then there is nothing left to show.
	const ignore = () => {};
	chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(ignore);
	chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' }).catch(ignore);
	chrome.action.setBadgeText({ tabId, text: badge }).catch(ignore);
	chrome.action.setTitle({ tabId, title }).catch(ignore);
}

/** Offers a second click for a while. Sites like X change posts without loading a new page, so an old badge would mislead. */
function offer(tab, next, later, stay = STAY) {
	close(tab.id);
	const timer = setTimeout(() => {
		close(tab.id);
		show(tab.id, '', `${chrome.runtime.getManifest().action.default_title}${later ? `\n\n${later}` : ''}`);
	}, stay);
	// A reload takes the badge away, so a click means the page anew.
	const unwatch = watch(tab.id, () => close(tab.id));
	const end = () => {
		clearTimeout(timer);
		unwatch();
	};
	open.set(tab.id, { url: tab.url, since: Date.now(), end, ...next });
}

function close(tabId) {
	open.get(tabId)?.end();
	open.delete(tabId);
}

/** Takes the last save back, from the menu of the icon. */
async function takeBack(tab) {
	const { [UNDO]: last } = await chrome.storage.session.get(UNDO);
	if (!last) return;
	const { paths, into, made } = last;
	const place = alone() ? await undoer() : undefined;
	const moved = [];
	const gone = [];
	const left = [];
	let why;
	for (const [i, path] of paths.entries()) {
		try {
			const { ok, message } = await undo(path, into, made, place);
			if (ok) moved.push(message);
			else if (/^The note is no longer there/.test(message)) gone.push(message);
			else {
				left.push(path);
				why ??= message;
			}
		} catch (error) {
			// The host is the problem, so it would be the same with all others.
			left.push(...paths.slice(i));
			why = explain(error);
			break;
		}
	}
	// What is left can be tried again.
	if (left.length) await chrome.storage.session.set({ [UNDO]: { ...last, paths: left } });
	else await chrome.storage.session.remove(UNDO);
	const what = [
		moved.length && `${alone() ? 'Deleted' : 'Moved to the trash'}: ${paths.length > 1 ? count(moved.length, 'note') : moved[0]}`,
		gone.length && (paths.length > 1 ? `Not found: ${gone.length}` : gone[0]),
	].filter(Boolean).join('. ');
	if (left.length) return show(tab.id, '!', `Not undone: ${count(left.length, 'note')}. ${why}${what && `\n${what}`}`, RED);
	if (!moved.length) return show(tab.id, '!', `Not undone: ${what}`, RED);
	show(tab.id, '↶', what);
	offer(tab, {}, what);
}

/** Names the last save in the menu of the icon, or hides the entry. */
async function showUndo() {
	const { [UNDO]: last } = await chrome.storage.session.get(UNDO);
	const name = last?.paths.length > 1 ? count(last.paths.length, 'note') : last?.paths[0].split('/').pop();
	// The menu shows a single & as a line below the next letter.
	const short = name?.length > 45 ? `${name.slice(0, 45)}…` : name;
	const title = (alone() ? `Undo: delete ${short}` : `Undo: move ${short} to the trash`).replaceAll('&', '&&');
	await chrome.contextMenus.update(UNDO, last ? { visible: true, title } : { visible: false }).catch(() => {});
}

/** How to take a save back, for the tooltip. */
const HOW = 'To undo, right-click the icon.';

function showKnown(tab, name) {
	show(tab.id, '=', `Already saved: ${name}\nClick again to save another copy.`);
	offer(tab, { again: true }, `Already saved: ${name}`);
}

/** Opens the small window once, after the first note without a preview: a badge alone does not tell a new user where the note is. */
async function showFirst(tab, { message, path, place }) {
	if ((await chrome.storage.local.get('seen')).seen) return;
	await chrome.storage.local.set({ seen: true });
	const folder = place?.root.name ?? path.slice(0, path.lastIndexOf('/'));
	await chrome.action.setPopup({ popup: `popup.html?${new URLSearchParams({ saved: message, folder })}` });
	// Chrome 126 has no such window, and another one may be in front by now. The tooltip says the same.
	await chrome.action.openPopup?.({ windowId: tab.windowId }).catch(() => {});
	await applyMode();
}

/** Whether two addresses are of the same page. Pages of the browser have none. */
const same = (one, two) => one === two || Boolean(one && two && pageKey(one) === pageKey(two));

/** Whether the tab still has the page it had at the click. With pictures a note can take longer than the user stays. */
const there = async ({ id, url }) => same(await chrome.tabs.get(id).then((tab) => tab.url, () => ''), url);

/** Shows that a note is saved. On another page the OK would seem to be for that one, so there is none. */
async function showSaved(tab, what, next, color) {
	const later = `Last saved: ${what}\n${HOW}`;
	if (!await there(tab)) return show(tab.id, '', `${chrome.runtime.getManifest().action.default_title}\n\n${later}`);
	show(tab.id, 'OK', `Saved: ${what}\n${HOW}`, color);
	offer(tab, next, later);
}

async function store(tab, again) {
	show(tab.id, '…', 'knips is saving … This takes a moment if the page is still loading or very long.');
	const note = await clip(tab.id, again);
	if (note.known) return showKnown(tab, note.message);
	if (!note.path) {
		// The browser does not tell whether the user let it open Obsidian, so this is no OK.
		show(tab.id, '→', `Sent to Obsidian: ${note.message}\nNo note there? Click again and allow the browser to open Obsidian.`);
		return offer(tab, {}, `Last sent to Obsidian: ${note.message}`);
	}
	const what = `${note.message}${note.place ? `, in the folder “${note.place.root.name}”` : ''}${note.broken ? `\n${way(note)}` : ''}`;
	// Red also with an OK: the note is fine, but the host needs a look.
	await showSaved(tab, what, { saved: note.message }, note.broken ? RED : INK);
	await offerUndo({ paths: [note.path], place: note.place });
	showFirst(tab, note).catch(() => {}); // Nothing waits for a window.
}

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The first few names and how many there are. */
const some = (names) => `${names.length}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' …' : ''}`;

async function storePlaylist(tab) {
	if (alone() && !await chosen()) {
		if (!chromium()) throw new Error('knips cannot save a whole playlist in this browser. Open one of its videos and click again.');
		// Obsidian takes one note at a time and shows each. The import writes them into a folder, and asks for one.
		led = Date.now();
		await chrome.tabs.create({ url: `import.html?${new URLSearchParams({ link: tab.url })}`, index: tab.index + 1, openerTabId: tab.id });
		return show(tab.id, '', chrome.runtime.getManifest().action.default_title);
	}
	show(tab.id, '…', 'knips is reading the playlist …');
	const key = String(tab.id);
	await chrome.storage.session.set({ [key]: { done: 0, total: 0 } });
	// Like its single videos. The host looks at its rules itself.
	const { folder = '' } = alone() ? ruled((await settings()).rules, tab.url) : {};
	const all = await clipPlaylist(tab.id, (done, total) => {
		chrome.storage.session.set({ [key]: { done, total } });
		show(tab.id, String(done), `Video ${done} of ${total}. Keep this tab open.\nWhat is saved stays, and another click later gets the rest.`);
	}, safeFolder(folder).split('/').filter(Boolean)).finally(() => chrome.storage.session.remove(key));
	const { title, total, saved, known, silent, failed, stopped, complete, made, place } = all;
	const what = [
		`${count(saved.length, 'note')} from "${title}", ${count(total, 'video')}`,
		known && `Already saved: ${known}`,
		silent.length && `No transcript: ${some(silent)}`,
		failed.length && `Not loaded: ${some(failed)}`,
		!complete && 'YouTube did not send the whole list.',
		stopped && `Stopped early: ${stopped}`,
	].filter(Boolean).join('\n');
	const bad = failed.length || stopped || !complete;
	if (saved.length) show(tab.id, 'OK', `Saved: ${what}\n${HOW}`, bad ? RED : INK);
	else show(tab.id, bad || !known ? '!' : '=', `Nothing new saved: ${what}`, bad || !known ? RED : INK);
	offer(tab, {}, `Last saved: ${what}`, STAY_LONG);
	if (saved.length) await offerUndo({ paths: saved, into: [title], made, place });
}

/** Playlists that ended because the browser stopped this script. Nothing else would ever change their badge. */
async function showInterrupted() {
	const { [IMPORT_TABS]: _, [DRAFT]: __, [UNDO]: ___, ...runs } = await chrome.storage.session.get();
	await chrome.storage.session.remove(Object.keys(runs));
	for (const [key, { done, total }] of Object.entries(runs)) {
		const tabId = Number(key);
		// Without a badge the tab shows another page by now, or is closed.
		const badge = await chrome.action.getBadgeText({ tabId }).catch(() => '');
		if (badge && !running.has(tabId)) show(tabId, '!', `Interrupted ${total ? `after ${done} of ${count(total, 'video')}` : 'before the first video'}. Click again for the rest.`, RED);
	}
}

/** Does one thing with a tab, and nothing else there meanwhile. `failed` starts the message if it goes wrong. */
async function act(tab, failed, work) {
	const now = { url: tab.url };
	running.set(tab.id, now);
	close(tab.id);
	try { await work(); } catch (error) {
		now.next = undefined; // Or its badge would hide this one. The user can click again.
		show(tab.id, '!', `${failed}: ${explain(error)}`, RED);
		if (needsSetup(error)) await (alone() && chromium() ? showOptions(tab) : chrome.runtime.openOptionsPage());
	} finally {
		running.delete(tab.id);
	}
	if (now.next && await there(now.next.tab)) await now.next.start();
}

/** Whether something runs in this tab. If that is for another page, `start` comes after it. */
function busy(tab, start) {
	const now = running.get(tab.id);
	if (!now) return false;
	if (isPlaylist(now.url)) return true; // That can take minutes, and the number on the icon shows it.
	if (!same(now.url, tab.url)) {
		now.next = { tab, start };
		show(tab.id, '…', 'knips is still saving the page before. This one comes next.');
	} else {
		// After a reload the badge is gone.
		chrome.action.getBadgeText({ tabId: tab.id }).then((badge) => { if (!badge && running.get(tab.id) === now) show(tab.id, '…', 'knips is still saving this page.'); }, () => {});
	}
	return true;
}

async function click(tab) {
	const last = open.get(tab.id);
	// A double click must not count twice. On another page it is a click of its own.
	if (Date.now() - Math.max(led, last && same(last.url, tab.url) ? last.since : led) < DOUBLE) return;
	if (!busy(tab, () => begin(tab))) await begin(tab);
}

async function begin(tab) {
	const last = open.get(tab.id);
	// On another page the click means that page.
	const next = last?.url === tab.url ? last : undefined;
	await act(tab, 'Not saved', async () => {
		if (next?.saved) showKnown(tab, next.saved);
		else if (isPlaylist(tab.url)) await storePlaylist(tab);
		else if (await unanswered()) await showOptions(tab, '?first');
		else await store(tab, next?.again);
	});
}

/** Brings the options to the front, with `?first` the page from after the installation. Two of them would be in each other's way, see options.js. */
async function showOptions(tab, search = '') {
	led = Date.now();
	const url = chrome.runtime.getURL(`options.html${search}`);
	const there = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(({ documentUrl }) => documentUrl.startsWith(url));
	if (!there) return chrome.tabs.create({ url, index: tab.index + 1, openerTabId: tab.id });
	await chrome.tabs.update(there.tabId, { active: true });
	await chrome.windows.update(there.windowId, { focused: true });
}

/** What the menu can do with a note without saving it: the entry, what happened, and what runs in the page for it, or the note to add it to. */
const WAYS = {
	daily: { entry: 'Add to daily note', failed: 'Not added', add: () => '' },
	collect: { entry: 'Add to a note', failed: 'Not added', add: async () => (await settings()).collect },
	copy: { entry: 'Copy to clipboard', done: 'Copied', failed: 'Not copied', script: ({ text }) => ({ func: copy, args: [text] }) },
	download: { entry: 'Download as file', done: 'Sent to the downloads of your browser', failed: 'Not downloaded', script: ({ title = '', text }) => ({ func: download, args: [`${safeName(title)}.md`, text] }) },
};

async function handOut(tab, way, info) {
	const { done, failed, script, add } = way;
	const { frameId, selectionText } = info;
	// Pages of the browser have no tab here, or one without a number.
	if (!(tab?.id >= 0) || busy(tab, () => handOut(tab, way, info))) return;
	if (isPlaylist(tab.url)) return show(tab.id, '!', `${failed}: This page is a playlist. Open one of its videos and try again.`, RED);
	await act(tab, failed, async () => {
		show(tab.id, '…', 'knips is reading the page …');
		// Without this it would be the whole page, although the menu was opened on some text.
		if (selectionText?.trim() && (frameId || await inPage(tab.id, { func: () => getSelection()?.isCollapsed ?? true }))) throw new Error('knips cannot read text that is selected in an input field or an embedded page. Copy it as usual.');
		const note = await extract(tab.id);
		if (add) {
			const { message } = await handOver(tab.id, { ...note, url: tab.url }, await add());
			// As in `store`, nobody knows whether it arrived.
			show(tab.id, '→', `Sent to Obsidian: ${message}\nNothing added? Allow the browser to open Obsidian, then try again.`);
			return offer(tab, {}, `Last sent to Obsidian: ${message}`);
		}
		if (!await inPage(tab.id, script(note))) throw new Error('This page does not allow it. Right-click the icon, tick “Preview before saving” and use the arrow next to Save.');
		show(tab.id, 'OK', `${done}: ${note.title || 'Untitled'}`, note.broken ? RED : INK);
		offer(tab, {}, '');
	});
}

/** Names the note of the settings in the menus, or hides the entry. */
async function showCollect() {
	const { collect } = await settings();
	await chrome.contextMenus.update('collect', collect ? { visible: true, title: addEntry(collect).replaceAll('&', '&&') } : { visible: false }).catch(() => {});
}

/**
 * The browser offers lasting access to a folder only if it is asked again after the last page of knips was closed, and
 * while no script of knips holds the folder. So the options page goes away and comes back, and nothing is read here.
 */
async function comeBack({ id, index, windowId }, search) {
	// A new tab, because the browser keeps the old page alive for the back button. And without any tab the window closes.
	const { id: next } = await chrome.tabs.create({ url: 'about:blank', index, windowId });
	await chrome.tabs.remove(id);
	await new Promise((resolve) => { setTimeout(resolve, 300); });
	await chrome.tabs.update(next, { url: `options.html${search}` });
}

chrome.action.onClicked.addListener(click);
// Without a note to preview the popup hands the click over.
chrome.runtime.onMessage.addListener(({ clicked, write, reopen }, { url, tab }, answer) => {
	if (clicked && url === chrome.runtime.getURL('popup.html')) click(clicked);
	if (write && url === chrome.runtime.getURL('popup.html')) {
		const { tabId, note } = write;
		const key = `${tabId} ${note.url}`;
		if (writing.has(key)) return answer({ error: { message: 'knips is still saving this page. Wait for OK on the icon.' } });
		writing.add(key);
		close(tabId);
		show(tabId, '…', 'knips is saving … This takes a moment if the pictures are saved too.');
		save(tabId, note).then(async ({ place, ...saved }) => {
			await showSaved({ id: tabId, url: note.url }, `${saved.message}${place ? `, in the folder “${place.root.name}”` : ''}`);
			await chrome.storage.session.remove(DRAFT); // The preview may be closed by now.
			if (place) await offerUndo({ paths: [saved.path], place });
			writing.delete(key);
			answer(saved);
		}, (error) => {
			// The preview may be closed by now and cannot say it.
			show(tabId, '!', `Not saved: ${explain(error)}`, RED);
			writing.delete(key);
			answer({ error: { message: error.message, setup: error.setup } });
		});
		return true; // The answer comes later.
	}
	if (reopen && tab && url.startsWith(chrome.runtime.getURL('options.html'))) comeBack(tab, new URL(url).search).catch(() => {}); // The user closed it.
});
// Whoever takes the access away in the browser turns the pictures off. Otherwise the next import would bring it back for good.
chrome.permissions.onRemoved.addListener(() => navigator.locks.request('access', async () => {
	// It may be back by now, after two quick clicks in the settings.
	if (!await chrome.permissions.contains(ALL_SITES)) await chrome.storage.local.remove('pictures');
}));
showInterrupted();

// The preview, switched in the menu of the icon and in the settings: with a popup set, a click opens it
// instead of firing onClicked.
const MENU = 'preview';
const IMPORT = 'import';

async function applyMode() {
	const preview = await previews();
	await chrome.action.setPopup({ popup: preview ? 'popup.html' : '' });
	// Right after the installation there is no menu yet.
	await chrome.contextMenus.update(MENU, { checked: preview }).catch(() => {});
}
chrome.storage.onChanged.addListener(({ preview, direct, collect, [UNDO]: last }) => {
	if (preview) applyMode();
	if (collect) showCollect();
	// knips cannot take back what Obsidian saves, so the menu must not offer it for an older note.
	if (direct?.newValue === false) chrome.storage.session.remove(UNDO);
	if (last) showUndo();
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
	if (reason !== 'install') chrome.storage.local.set({ seen: true }); // Whoever had knips before needs no first window.
	if (reason === 'install' && !alone()) chrome.runtime.openOptionsPage();
	else if (reason === 'install') chrome.tabs.create({ url: 'options.html?first' });
	if (alone() && chromium()) warm().catch(() => {}); // After each update too: a new reader or browser starts without the kept code.
	chrome.contextMenus.removeAll(() => {
		chrome.contextMenus.create({ id: MENU, type: 'checkbox', title: 'Preview before saving', contexts: ['action'] }, applyMode);
		if (!alone() || chromium()) chrome.contextMenus.create({ id: UNDO, title: 'Undo', contexts: ['action'], visible: false }, showUndo);
		for (const [id, { entry }] of Object.entries(WAYS)) chrome.contextMenus.create({ id, title: entry, contexts: ['action', 'page', 'selection'] });
		showCollect();
		// The menu of the icon shows six entries at most. With a note to undo and one to add to this is the seventh, and it is in the settings too.
		if (chromium()) chrome.contextMenus.create({ id: IMPORT, title: 'Save many links …', contexts: ['action'] });
	});
});
// The popup setting does not survive a restart of the browser or the extension. The listener is only
// there so that the browser runs this script at its start.
chrome.runtime.onStartup.addListener(() => {});
applyMode();
showUndo();
cleanUp();
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
	const { menuItemId, checked } = info;
	if (WAYS[menuItemId]) return handOut(tab, WAYS[menuItemId], info);
	if (menuItemId === UNDO) return tab && !running.has(tab.id) ? act(tab, 'Not undone', () => takeBack(tab)) : undefined;
	if (menuItemId === IMPORT) return chrome.tabs.create({ url: 'import.html' });
	await chrome.storage.local.set({ preview: checked }); // The listener above does the rest.
});
