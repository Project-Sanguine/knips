import { alone } from './obsidian.js';
import { IMPORT_TABS, cleanUp, clip, clipPlaylist, explain, isPlaylist, needsSetup, undo, watch, way } from './common.js';

const RED = '#c00000';
const INK = '#0e0e0e';
/** How long the badge stays, and with it what a second click means. */
const STAY = 5000;
/** The same after a playlist: nobody watches the icon all the time. After 30 idle seconds the browser stops this script. */
const STAY_LONG = 25_000;
/** Clicks this soon after the badge changed belong to a double click. */
const DOUBLE = 600;

const running = new Set();
/** For each tab with a badge: what a second click does, { url, since, end, undo or again }. `undo` is { paths, into, made }. */
const open = new Map();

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

async function takeBack(tab, { paths, into, made }) {
	const moved = [];
	const gone = [];
	const left = [];
	let why;
	for (const [i, path] of paths.entries()) {
		try {
			const { ok, message } = await undo(path, into, made);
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
		moved.length && `Moved to the trash: ${paths.length > 1 ? count(moved.length, 'note') : moved[0]}`,
		gone.length && (paths.length > 1 ? `Not found: ${gone.length}` : gone[0]),
	].filter(Boolean).join('. ');
	if (left.length) {
		show(tab.id, '!', `Not undone: ${count(left.length, 'note')}. ${why}\n${what && `${what}\n`}Click again to try the rest.`, RED);
		return offer(tab, { undo: { paths: left, into, made } }, `Not undone: ${count(left.length, 'note')}`, STAY_LONG);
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
		show(tab.id, 'OK', `Handed to Obsidian: ${note.message}`);
		return offer(tab, {}, `Last saved: ${note.message}`);
	}
	const what = `${note.message}\n${way(note)}`;
	// Red also with an OK: the note is fine, but the host needs a look.
	show(tab.id, 'OK', `Saved: ${what}\nClick again to undo.`, note.broken ? RED : INK);
	offer(tab, { undo: { paths: [note.path] } }, `Last saved: ${what}`);
}

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The first few names and how many there are. */
const some = (names) => `${names.length}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' …' : ''}`;

async function storePlaylist(tab) {
	show(tab.id, '…', 'knips is reading the playlist …');
	const key = String(tab.id);
	const all = await clipPlaylist(tab.id, (done, total) => {
		chrome.storage.session.set({ [key]: { done, total } });
		show(tab.id, String(done), `Video ${done} of ${total}. Keep this tab open.\nWhat is saved stays, and another click later gets the rest.`);
	}).finally(() => chrome.storage.session.remove(key));
	const { title, total, saved, known, silent, failed, stopped, complete, made } = all;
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
	offer(tab, saved.length ? { undo: { paths: saved, into: [title], made } } : {}, `Last saved: ${what}`, STAY_LONG);
}

/** Playlists that ended because the browser stopped this script. Nothing else would ever change their badge. */
async function showInterrupted() {
	const { [IMPORT_TABS]: _, ...runs } = await chrome.storage.session.get();
	await chrome.storage.session.remove(Object.keys(runs));
	for (const [key, { done, total }] of Object.entries(runs)) {
		const tabId = Number(key);
		// Without a badge the tab shows another page by now, or is closed.
		const badge = await chrome.action.getBadgeText({ tabId }).catch(() => '');
		if (badge && !running.has(tabId)) show(tabId, '!', `Interrupted after ${done} of ${count(total, 'video')}. Click again for the rest.`, RED);
	}
}

async function click(tab) {
	const last = open.get(tab.id);
	if (running.has(tab.id) || (last && Date.now() - last.since < DOUBLE)) return; // A double click must not count twice.
	running.add(tab.id);
	close(tab.id);
	// On another page the click means that page.
	const next = last?.url === tab.url ? last : undefined;
	try {
		if (next?.undo) await takeBack(tab, next.undo);
		else if (isPlaylist(tab.url)) await storePlaylist(tab);
		else await store(tab, next?.again);
	} catch (error) {
		show(tab.id, '!', `${next?.undo ? 'Not undone' : 'Not saved'}: ${explain(error)}`, RED);
		if (needsSetup(error)) chrome.runtime.openOptionsPage();
	} finally {
		running.delete(tab.id);
	}
}

chrome.action.onClicked.addListener(click);
// A playlist has no preview, so the popup hands it over.
chrome.runtime.onMessage.addListener(({ playlist }, { url }) => {
	if (playlist && url === chrome.runtime.getURL('popup.html')) click(playlist);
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

chrome.runtime.onInstalled.addListener(({ reason }) => {
	if (reason === 'install' && !alone()) chrome.runtime.openOptionsPage();
	chrome.contextMenus.removeAll(() => {
		const title = 'Preview and open in Obsidian';
		chrome.contextMenus.create({ id: MENU, type: 'checkbox', title, contexts: ['action'] }, applyMode);
		// In the version for Firefox it would not work.
		if (chrome.runtime.getManifest().optional_host_permissions?.length) chrome.contextMenus.create({ id: IMPORT, title: 'Save many links …', contexts: ['action'] });
	});
});
// The popup setting does not survive a restart of the browser or the extension. The listener is only
// there so that the browser runs this script at its start.
chrome.runtime.onStartup.addListener(() => {});
applyMode();
cleanUp();
chrome.contextMenus.onClicked.addListener(async ({ menuItemId, checked }) => {
	if (menuItemId === IMPORT) return chrome.tabs.create({ url: 'import.html' });
	await chrome.storage.local.set({ preview: checked });
	await applyMode();
});
