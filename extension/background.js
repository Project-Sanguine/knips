import { alone, copy, download } from './obsidian.js';
import { chosen, safeName, undoer } from './folder.js';
import { DRAFT, IMPORT_TABS, UNDO, cleanUp, clip, clipPlaylist, explain, extract, inPage, isPlaylist, needsSetup, offerUndo, save, undo, watch, way } from './common.js';

const RED = '#c00000';
const INK = '#0e0e0e';
/** How long the badge stays, and with it what a second click means. */
const STAY = 5000;
/** The same after a playlist: nobody watches the icon all the time. After 30 idle seconds the browser stops this script. */
const STAY_LONG = 25_000;
/** Clicks this soon after the badge changed belong to a double click. */
const DOUBLE = 600;

const running = new Set();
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

/** Opens the small window once, after the first note: a badge alone does not tell a new user where the note is. */
async function showFirst(tab, { message, path, place }) {
	if ((await chrome.storage.local.get('seen')).seen) return;
	await chrome.storage.local.set({ seen: true });
	const folder = place?.root.name ?? path.slice(0, path.lastIndexOf('/'));
	await chrome.action.setPopup({ popup: `popup.html?${new URLSearchParams({ saved: message, folder })}` });
	// Chrome 126 has no such window, and another one may be in front by now. The tooltip says the same.
	await chrome.action.openPopup?.({ windowId: tab.windowId }).catch(() => {});
	await applyMode();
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
	show(tab.id, 'OK', `Saved: ${what}\n${HOW}`, note.broken ? RED : INK);
	offer(tab, { saved: note.message }, `Last saved: ${what}\n${HOW}`);
	await offerUndo({ paths: [note.path], place: note.place });
	showFirst(tab, note).catch(() => {}); // Nothing waits for a window.
}

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The first few names and how many there are. */
const some = (names) => `${names.length}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' …' : ''}`;

/** Whether the browser may be able to write into a folder. The version for Firefox has not asked for the access that comes with it. */
const chromium = () => Boolean(chrome.runtime.getManifest().optional_host_permissions?.length);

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
	const all = await clipPlaylist(tab.id, (done, total) => {
		chrome.storage.session.set({ [key]: { done, total } });
		show(tab.id, String(done), `Video ${done} of ${total}. Keep this tab open.\nWhat is saved stays, and another click later gets the rest.`);
	}).finally(() => chrome.storage.session.remove(key));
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
	running.add(tab.id);
	close(tab.id);
	try { await work(); } catch (error) {
		show(tab.id, '!', `${failed}: ${explain(error)}`, RED);
		if (needsSetup(error)) await (alone() && chromium() ? showOptions(tab) : chrome.runtime.openOptionsPage());
	} finally {
		running.delete(tab.id);
	}
}

async function click(tab) {
	const last = open.get(tab.id);
	if (running.has(tab.id) || Date.now() - Math.max(led, last?.since ?? led) < DOUBLE) return; // A double click must not count twice.
	// On another page the click means that page.
	const next = last?.url === tab.url ? last : undefined;
	await act(tab, 'Not saved', async () => {
		if (next?.saved) showKnown(tab, next.saved);
		else if (isPlaylist(tab.url)) await storePlaylist(tab);
		else if (await unanswered()) await showOptions(tab, '?first');
		else await store(tab, next?.again);
	});
}

/** Whether nobody has said yet who writes the notes. Whoever saved the options has seen the question. */
async function unanswered() {
	if (!alone() || !chromium()) return false;
	const { direct, vault } = await chrome.storage.local.get(['direct', 'vault']);
	return direct === undefined && vault === undefined;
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

/** What the menu can do with a note without saving it: the entry, what happened, and what runs in the page for it. */
const WAYS = {
	copy: { entry: 'Copy to clipboard', done: 'Copied', failed: 'Not copied', script: ({ text }) => ({ func: copy, args: [text] }) },
	download: { entry: 'Download as file', done: 'Sent to the downloads of your browser', failed: 'Not downloaded', script: ({ title = '', text }) => ({ func: download, args: [`${safeName(title)}.md`, text] }) },
};

async function handOut(tab, { done, failed, script }, { frameId, selectionText }) {
	// Pages of the browser have no tab here, or one without a number.
	if (!(tab?.id >= 0) || running.has(tab.id)) return;
	if (isPlaylist(tab.url)) return show(tab.id, '!', `${failed}: This page is a playlist. Open one of its videos and try again.`, RED);
	await act(tab, failed, async () => {
		show(tab.id, '…', 'knips is reading the page …');
		// Without this it would be the whole page, although the menu was opened on some text.
		if (selectionText?.trim() && (frameId || await inPage(tab.id, { func: () => getSelection()?.isCollapsed ?? true }))) throw new Error('knips cannot read text that is selected in an input field or an embedded page. Copy it as usual.');
		const note = await extract(tab.id);
		if (!await inPage(tab.id, script(note))) throw new Error('This page does not allow it. Right-click the icon, tick “Preview before saving” and use the arrow next to Save.');
		show(tab.id, 'OK', `${done}: ${note.title || 'Untitled'}`, note.broken ? RED : INK);
		offer(tab, {}, '');
	});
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
// A playlist has no preview, so the popup hands it over.
chrome.runtime.onMessage.addListener(({ playlist, write, reopen }, { url, tab }, answer) => {
	if (playlist && url === chrome.runtime.getURL('popup.html')) click(playlist);
	if (write && url === chrome.runtime.getURL('popup.html')) {
		const { tabId, note } = write;
		save(tabId, note).then(async ({ place, ...saved }) => {
			show(tabId, '', chrome.runtime.getManifest().action.default_title);
			if (place) await offerUndo({ paths: [saved.path], place });
			answer(saved);
		}, (error) => {
			// The preview may be closed by now and cannot say it.
			show(tabId, '!', `Not saved: ${explain(error)}`, RED);
			answer({ error: { message: error.message, setup: error.setup } });
		});
		return true; // The answer comes later.
	}
	if (reopen && tab && url.startsWith(chrome.runtime.getURL('options.html'))) comeBack(tab, new URL(url).search).catch(() => {}); // The user closed it.
});
showInterrupted();

// Preview mode, switched by right-clicking the icon: with a popup set, a click opens it
// instead of firing onClicked.
const MENU = 'preview';
const IMPORT = 'import';

async function applyMode() {
	const { preview = false } = await chrome.storage.local.get('preview');
	await chrome.action.setPopup({ popup: preview ? 'popup.html' : '' });
	// Right after the installation there is no menu yet.
	await chrome.contextMenus.update(MENU, { checked: preview }).catch(() => {});
}
chrome.storage.onChanged.addListener(({ preview, direct, [UNDO]: last }) => {
	if (preview) applyMode();
	// knips cannot take back what Obsidian saves, so the menu must not offer it for an older note.
	if (direct?.newValue === false) chrome.storage.session.remove(UNDO);
	if (last) showUndo();
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
	if (reason !== 'install') chrome.storage.local.set({ seen: true }); // Whoever had knips before needs no first window.
	if (reason === 'install' && !alone()) chrome.runtime.openOptionsPage();
	else if (reason === 'install') chrome.tabs.create({ url: 'options.html?first' });
	chrome.contextMenus.removeAll(() => {
		chrome.contextMenus.create({ id: MENU, type: 'checkbox', title: 'Preview before saving', contexts: ['action'] }, applyMode);
		if (chromium()) chrome.contextMenus.create({ id: IMPORT, title: 'Save many links …', contexts: ['action'] });
		if (!alone() || chromium()) chrome.contextMenus.create({ id: UNDO, title: 'Undo', contexts: ['action'], visible: false }, showUndo);
		for (const [id, { entry }] of Object.entries(WAYS)) chrome.contextMenus.create({ id, title: entry, contexts: ['action', 'page', 'selection'] });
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
