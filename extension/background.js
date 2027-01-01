import { alone, copy, download } from './obsidian.js';
import { chosen, safeName } from './folder.js';
import { DRAFT, IMPORT_TABS, cleanUp, clip, clipPlaylist, explain, extract, inPage, isPlaylist, needsSetup, save, undo, watch, way } from './common.js';

const RED = '#c00000';
const INK = '#0e0e0e';
/** How long the badge stays, and with it what a second click means. */
const STAY = 5000;
/** The same after a playlist: nobody watches the icon all the time. After 30 idle seconds the browser stops this script. */
const STAY_LONG = 25_000;
/** Clicks this soon after the badge changed belong to a double click. */
const DOUBLE = 600;

const running = new Set();
/** For each tab with a badge: what a second click does, { url, since, end, undo or again }. `undo` is { paths, into, made, place }. */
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
	// A reload takes the badge away, so a click must not undo any more.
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

async function takeBack(tab, { paths, into, made, place }) {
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
	const what = [
		moved.length && `${alone() ? 'Deleted' : 'Moved to the trash'}: ${paths.length > 1 ? count(moved.length, 'note') : moved[0]}`,
		gone.length && (paths.length > 1 ? `Not found: ${gone.length}` : gone[0]),
	].filter(Boolean).join('. ');
	if (left.length) {
		show(tab.id, '!', `Not undone: ${count(left.length, 'note')}. ${why}\n${what && `${what}\n`}Click again to try the rest.`, RED);
		return offer(tab, { undo: { paths: left, into, made, place } }, `Not undone: ${count(left.length, 'note')}`, STAY_LONG);
	}
	if (!moved.length) return show(tab.id, '!', `Not undone: ${what}`, RED);
	show(tab.id, '↶', what);
	offer(tab, {}, what);
}

async function store(tab, again) {
	show(tab.id, '…', 'knips is saving … This takes a moment if the page is still loading or very long.');
	const note = await clip(tab.id, again);
	if (note.known) {
		show(tab.id, '=', `Already saved: ${note.message}\nClick again to save another copy.`);
		return offer(tab, { again: true }, `Already saved: ${note.message}`);
	}
	if (!note.path) {
		// The browser does not tell whether the user let it open Obsidian, so this is no OK.
		show(tab.id, '→', `Handed to Obsidian: ${note.message}\nNo note there? Click again and allow the browser to open Obsidian.`);
		return offer(tab, {}, `Last handed to Obsidian: ${note.message}`);
	}
	const what = alone() ? note.message : `${note.message}\n${way(note)}`;
	// Red also with an OK: the note is fine, but the host needs a look.
	show(tab.id, 'OK', `Saved: ${what}\nClick again to undo.`, note.broken ? RED : INK);
	offer(tab, { undo: { paths: [note.path], place: note.place } }, `Last saved: ${what}`);
}

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The first few names and how many there are. */
const some = (names) => `${names.length}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' …' : ''}`;

/** Whether the browser may be able to write into a folder. The version for Firefox has not asked for the access that comes with it. */
const chromium = () => Boolean(chrome.runtime.getManifest().optional_host_permissions?.length);

async function storePlaylist(tab) {
	if (alone() && !await chosen()) {
		if (!chromium()) throw new Error('This browser cannot save a playlist at once. Open one of its videos and click again.');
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
	if (saved.length) show(tab.id, 'OK', `Saved: ${what}\nClick again to undo.`, bad ? RED : INK);
	else show(tab.id, bad || !known ? '!' : '=', `Nothing new saved: ${what}`, bad || !known ? RED : INK);
	offer(tab, saved.length ? { undo: { paths: saved, into: [title], made, place } } : {}, `Last saved: ${what}`, STAY_LONG);
}

/** Playlists that ended because the browser stopped this script. Nothing else would ever change their badge. */
async function showInterrupted() {
	const { [IMPORT_TABS]: _, [DRAFT]: __, ...runs } = await chrome.storage.session.get();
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
	await act(tab, next?.undo ? 'Not undone' : 'Not saved', async () => {
		if (next?.undo) await takeBack(tab, next.undo);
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
	download: { entry: 'Download as file', done: 'Handed to the downloads of the browser', failed: 'Not downloaded', script: ({ title = '', text }) => ({ func: download, args: [`${safeName(title)}.md`, text] }) },
};

async function handOut(tab, { done, failed, script }, { frameId, selectionText }) {
	// Pages of the browser have no tab here, or one without a number.
	if (!(tab?.id >= 0) || running.has(tab.id)) return;
	// Before anything is touched: the run of a playlist can be taken back for a while.
	if (isPlaylist(tab.url)) return show(tab.id, '!', `${failed}: This page is a playlist. Open one of its videos.${open.get(tab.id)?.undo ? '\nClick to undo what was saved.' : ''}`, RED);
	await act(tab, failed, async () => {
		show(tab.id, '…', 'knips is reading the page …');
		// Without this it would be the whole page, although the menu was opened on some text.
		if (selectionText?.trim() && (frameId || await inPage(tab.id, { func: () => getSelection()?.isCollapsed ?? true }))) throw new Error('knips cannot read text that is selected in a field or in an embedded page.');
		const note = await extract(tab.id);
		if (!await inPage(tab.id, script(note))) throw new Error('This page or the browser does not allow it. In the preview of knips it works.');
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
		save(tabId, note).then(({ place, ...saved }) => {
			show(tabId, '', chrome.runtime.getManifest().action.default_title);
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
const PREVIEW = 'Preview and open in Obsidian';

async function applyMode() {
	const { preview = false, direct = false } = await chrome.storage.local.get(['preview', 'direct']);
	await chrome.action.setPopup({ popup: preview ? 'popup.html' : '' });
	// Right after the installation there is no menu yet.
	await chrome.contextMenus.update(MENU, { checked: preview, title: direct ? 'Preview before saving' : PREVIEW }).catch(() => {});
}
chrome.storage.onChanged.addListener(({ direct }) => { if (direct) applyMode(); });

chrome.runtime.onInstalled.addListener(({ reason }) => {
	if (reason === 'install' && !alone()) chrome.runtime.openOptionsPage();
	else if (reason === 'install' && chromium()) chrome.tabs.create({ url: 'options.html?first' });
	chrome.contextMenus.removeAll(() => {
		chrome.contextMenus.create({ id: MENU, type: 'checkbox', title: PREVIEW, contexts: ['action'] }, applyMode);
		if (chromium()) chrome.contextMenus.create({ id: IMPORT, title: 'Save many links …', contexts: ['action'] });
		for (const [id, { entry }] of Object.entries(WAYS)) chrome.contextMenus.create({ id, title: entry, contexts: ['action', 'page', 'selection'] });
	});
});
// The popup setting does not survive a restart of the browser or the extension. The listener is only
// there so that the browser runs this script at its start.
chrome.runtime.onStartup.addListener(() => {});
applyMode();
cleanUp();
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
	const { menuItemId, checked } = info;
	if (WAYS[menuItemId]) return handOut(tab, WAYS[menuItemId], info);
	if (menuItemId === IMPORT) return chrome.tabs.create({ url: 'import.html' });
	await chrome.storage.local.set({ preview: checked });
	await applyMode();
});
