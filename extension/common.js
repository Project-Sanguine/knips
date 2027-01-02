// Shared by the one-click path (background.js), the preview popup and the setup page.
import { alone, handOver, toNote } from './obsidian.js';
import { chosen, keepUndo, saveIn, shelf, takeBack } from './folder.js';
import { read, start } from './reader.js';

/** The language of extension and host. It grows when an older host would do something else than asked. */
const PROTOCOL = 4;
/** So many milliseconds the host may be silent. */
const LIMIT = 30_000;

// Firefox has one message for a host that is missing and one that does not know the extension.
const MISSING = /native messaging host not found|no such native application/i;
const FORBIDDEN = /native messaging host is forbidden/i;
const TOO_OLD = /^The host program is too old/;
const NO_START = /^The host program does not start/;
const CRASHED = /native host has exited|error when communicating/i;
const LEFT = /^You left the page|frame .*removed|no frame with|no tab with|tab was closed|^an unexpected error occurred$/i;
const HINTS = [
	[MISSING, 'The host program is missing. Open the setup page to install it.'],
	[FORBIDDEN, 'The host program does not accept this extension. Open the setup page to install it again.'],
	[NO_START, 'The host program does not start on this computer. Open the setup page to install it again.'],
	[/^The host program did not answer/, 'The host program did not answer. Click again. If that happens on every page, open the setup page to install it again.'],
	[CRASHED, 'The host program crashed. If that happens on every page, open the setup page to install it again.'],
	[/exceeded maximum allowed size|write too big/i, 'The note is too large, the browser takes no more than 64 MB. Select the part you want, then click again.'],
	[LEFT, 'You left the page before knips was done. Open it and click again.'],
	[/state cached in an interface object/, 'The browser could not change this folder. Check that it is not read-only.'],
	// Chromium also refuses while a new page is still blank; only another click can help then.
	[/cannot access|cannot be scripted|error page|missing host permission/i, 'Your browser does not let knips read this page. Its own pages and the extension stores are always closed to extensions. On any other page, wait until it has loaded and click again.'],
];

export const explain = (error) => HINTS.find(([pattern]) => pattern.test(error.message))?.[1] ?? error.message;

/** Whether the setup page helps: the host is missing, refuses, does not start, is too old or has no settings, or there is no folder. */
export const needsSetup = ({ message, setup }) => setup || [MISSING, FORBIDDEN, NO_START, TOO_OLD, /^The settings are missing/].some((pattern) => pattern.test(message));

/** What the import page asks for while it runs, and the option to save pictures for as long as it is on. */
export const ALL_SITES = { origins: ['http://*/*', 'https://*/*'] };
/** Where the browser keeps the numbers of the tabs that the import page has open, until it is closed. */
export const IMPORT_TABS = 'import';
/** And where it keeps the last note that the preview handed to Obsidian, as somebody changed it. */
export const DRAFT = 'draft';

/** Whether the browser may be able to write into a folder. The version for Firefox has not asked for the access that comes with it. */
export const chromium = () => Boolean(chrome.runtime.getManifest().optional_host_permissions?.length);

/** Whether nobody has said yet who writes the notes. Whoever saved the options has seen the question. */
export async function unanswered() {
	if (!alone() || !chromium()) return false;
	const { direct, vault } = await chrome.storage.local.get(['direct', 'vault']);
	return direct === undefined && vault === undefined;
}

/** Whether a click first shows the note. It does until somebody turns that off. */
export const previews = async () => (await chrome.storage.local.get({ preview: true })).preview;

/** And the last save, for the menu of the icon: { paths, into, made } as `undo` below takes them. */
export const UNDO = 'undo';

/** Lets the menu of the icon take these notes back. `place` is what came with a note if the browser wrote it. */
export async function offerUndo({ paths, into, made, place }) {
	try {
		if (place) await keepUndo(place, paths);
		await chrome.storage.session.set({ [UNDO]: { paths, into, made } });
	} catch (error) { console.warn(error); } // The notes are saved all the same.
}

/** Gives the access to all websites back, unless the pictures need it. */
export const giveBack = () => navigator.locks.request('access', async () => {
	if (!(await chrome.storage.local.get('pictures')).pictures) await chrome.permissions.remove(ALL_SITES).catch(() => {});
});

/** Ends what a crashed import page left behind: its tabs and the access. While one is saving, it has the lock. */
export const cleanUp = () => navigator.locks.request('import', { ifAvailable: true }, async (lock) => {
	if (!lock) return;
	const { [IMPORT_TABS]: left = [] } = await chrome.storage.session.get(IMPORT_TABS);
	for (const id of left) chrome.tabs.remove(id).catch(() => {});
	await chrome.storage.session.remove(IMPORT_TABS);
	await giveBack();
});

const injectOnce = (tabId, script) => chrome.scripting.executeScript({ target: { tabId }, ...script });

/** Chromium now and then refuses right after the click that gave the access. Nothing has run then, so this asks once more. */
const inject = (tabId, script) => injectOnce(tabId, script).catch(async (error) => {
	if (!/cannot access/i.test(error.message)) throw error;
	await new Promise((resolve) => { setTimeout(resolve, 200); });
	return injectOnce(tabId, script);
});

/** A number that stays the same as long as the tab shows the same document. */
async function documentOf(tabId, start = inject) {
	const func = () => (globalThis.knipsDocument ??= Math.random());
	const [{ result }] = await start(tabId, { injectImmediately: true, func });
	return result;
}

/** Calls `left` when the tab gets another document or is closed. Returns a function that ends the watch. */
export function watch(tabId, left) {
	const ignore = () => {};
	let ended = false;
	let first;
	documentOf(tabId).then((it) => { first = it; }, ignore);
	const updated = async (id, { status }) => {
		if (id !== tabId || status !== 'loading') return;
		// The same comes when a site like YouTube or X only changes the address.
		// A refusal means another page here, so it is not asked twice.
		if (await documentOf(tabId, injectOnce).catch(ignore) !== first && !ended) left();
	};
	const removed = (id) => { if (id === tabId) left(); };
	chrome.tabs.onUpdated.addListener(updated);
	chrome.tabs.onRemoved.addListener(removed);
	return () => {
		ended = true;
		chrome.tabs.onUpdated.removeListener(updated);
		chrome.tabs.onRemoved.removeListener(removed);
	};
}

/** Runs a script in the page and returns its result. Fails if the page is left. */
export async function inPage(tabId, script) {
	let end;
	// A script that waits for something is never answered once its page is gone.
	const left = new Promise((_, reject) => {
		end = watch(tabId, () => reject(new Error('You left the page.')));
		// With access to all websites Chromium never answers for the source of a page, and tells no address of such a tab.
		chrome.tabs.get(tabId).then(({ url }) => { if (url === undefined) reject(new Error('Cannot access this page.')); }, () => {});
	});
	try {
		const [answer] = await Promise.race([inject(tabId, script), left]);
		// Firefox answers like this on its own pages.
		if (!answer) throw new Error('Cannot access this page.');
		const { result, error } = answer;
		if (error) throw new Error(error.message ?? error); // only Firefox
		return result;
	} finally {
		end();
	}
}

const run = (tabId, file) => inPage(tabId, { files: [file] });

/** Sends a message to the host. A long text comes back in several parts. */
const send = (message) => new Promise((resolve, reject) => {
	const port = chrome.runtime.connectNative('knips');
	let text = '';
	let timer;
	const wait = () => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			port.disconnect();
			reject(new Error('The host program did not answer.'));
		}, LIMIT);
	};
	port.onMessage.addListener((reply) => {
		text += reply.text ?? '';
		if (reply.more) return wait();
		clearTimeout(timer);
		port.disconnect();
		if (reply.v >= PROTOCOL) resolve({ ...reply, text });
		else reject(new Error('The host program is too old for this extension. Please update it.'));
	});
	port.onDisconnect.addListener(() => {
		clearTimeout(timer);
		// Firefox has the error at the port.
		reject(new Error(port.error?.message ?? chrome.runtime.lastError?.message ?? 'Native host has exited.'));
	});
	wait();
	try {
		port.postMessage({ v: PROTOCOL, ...message });
	} catch (error) {
		// Too large for the browser. The host would wait for it for ever.
		clearTimeout(timer);
		port.disconnect();
		reject(error);
	}
});

async function ask(message) {
	try {
		return await send(message);
	} catch (error) {
		// A simple question tells whether it failed on this page or never runs.
		if (CRASHED.test(error.message)) await send({ status: true }).catch(() => { throw new Error('The host program does not start.'); });
		throw error;
	}
}

/**
 * Whether the host is ready: { ok, version, path: folder, title: pattern for the names, text: template, tags, message: what is wrong, vaults }.
 * Fails only if it cannot be asked.
 */
export const status = () => ask({ status: true });

/** Writes the folder for notes into the settings: { ok, path, message }. Fails only if the host cannot be asked. */
export const setup = (folder) => ask({ setup: folder });

/**
 * Tries a look of the notes, { name, tags, template }, with these fields, and with `save` also writes it into the settings.
 * What is missing stays as it is. `was` is the template before. Gives the note { title, text }, and fails if the look does not work.
 */
export const look = async (values, fields, save) => check(await ask({ look: values, fields, save }));

/** Fails if the host could not do it. An earlier note of the page is no failure. */
function check(reply) {
	if (!reply.ok && !reply.known) throw new Error(reply.message);
	return reply;
}

/**
 * Lets the host read the page, the fast way. Where only clip.js can do it, the result just says
 * why, and whether something is broken. Wrong settings or a full disk are real errors: clip.js
 * would change nothing about them.
 */
async function fromHost(tabId, options) {
	let reply;
	try {
		const page = await run(tabId, 'page.js');
		if (!page) throw new Error('The page could not be read.');
		if (page.why) return page;
		reply = await ask({ page, ...options });
	} catch (error) {
		// clip.js needs the host too, and it must not read the next page instead.
		if (needsSetup(error) || LEFT.test(error.message)) throw error;
		return { why: explain(error), broken: true };
	}
	return reply.slow ? { why: reply.message } : check(reply);
}

/** Tells which way a note came. */
export const way = ({ why }) => (why ? `Slow way. ${why}` : 'Fast way.');

export async function fromScript(tabId) {
	const result = await run(tabId, 'clip.js');
	if (!result) throw new Error('You left the page, or it did not answer.');
	if (result.error) throw new Error(result.error);
	return result;
}

/** Remembers the document of the tab. Returns a function that runs clip.js, but not in the next page. */
function scriptLater(tabId) {
	const first = documentOf(tabId).catch(() => {});
	return async () => {
		if (await documentOf(tabId) !== await first) throw new Error('You left the page.');
		return fromScript(tabId);
	};
}

/** What clip.js finds on the page, but from reader.wasm where that can do it: it is several times faster. */
async function withoutHost(tabId) {
	const script = scriptLater(tabId);
	const reader = start(); // While page.js runs.
	try {
		const page = await run(tabId, 'page.js');
		if (page && !page.why) {
			const fields = await reader.ask(read, page).catch(({ message }) => ({ why: message }));
			if (!fields.why) return fields;
		}
	} finally {
		reader.end();
	}
	return script();
}

/** Saves a note { title, text } or a promise of it, into the folder of the options or with Obsidian. `folder` is what `chosen` gave. */
async function put(tabId, note, folder) {
	const place = await folder;
	return place ? saveIn(place, await note) : handOver(tabId, note);
}

async function make(tabId, options) {
	if (alone()) {
		const folder = options.save && chosen(); // While the page is read.
		if (folder) folder.catch(() => {}); // Asked for below, if at all.
		const note = toNote(await withoutHost(tabId));
		return options.save ? put(tabId, note, folder) : note;
	}
	const script = scriptLater(tabId);
	const note = await fromHost(tabId, options);
	return note.why ? { ...note, ...check(await ask({ fields: await script(), ...options })) } : note;
}

/**
 * The page of this tab as { title, text }, with { known } if the vault already has a note of it,
 * and with { why, broken } if it came the slow way.
 */
export const extract = (tabId) => make(tabId, { save: false });

/**
 * Saves the page of this tab and returns { message: file name, path: full path }. If the vault
 * already has a note of it, nothing is saved unless `again` is set: { known, message } name that note.
 * There is no path if Obsidian saves the note, and only the one in the folder if the browser writes it.
 * `into` names folders below the usual one, outermost first.
 */
export const clip = (tabId, again = false, into = []) => make(tabId, { save: true, again, into });

/** The path of the note the vault already has of this address, or nothing. Much faster than loading the page. */
export const find = async (url) => check(await ask({ find: url })).known;

/** Saves a finished note { title, text, url, into } of this tab and returns the same as clip. */
export const save = async (tabId, note) => (alone() ? put(tabId, note, chosen()) : check(await ask(note)));

/**
 * Moves a note that knips just saved to the trash, or deletes it if the browser wrote it: { ok, message }.
 * `into` are the folders it was saved into, and `made` the paths of those that are new. Only these go with their last note.
 * `place` is that of undoer() if the browser wrote it: by now the options can have another folder.
 * Fails only if the host cannot be asked.
 */
export const undo = (path, into, made, place) => (alone() ? takeBack(path, place) : ask({ undo: path, into, made }));

/** clip.js returns the list of videos here, not a note. */
export const isPlaylist = (url) => /^https:\/\/www\.youtube\.com\/playlist\?/.test(url ?? '');

/** Saves what clip.js found out about a video, through the host. */
export const saveVideo = async (fields, into) => check(await ask({ fields, save: true, again: true, into }));

/** So many videos at a time. YouTube blocks who asks too much: with 3 it did after about 250 videos. */
const AT_ONCE = 2;
/** After so many failures in a row YouTube probably blocks, and asking on would only make it worse. */
const GIVE_UP = 3;

/**
 * Saves a note for each video of the playlist in this tab that has a transcript and no note yet.
 * They go into a folder with the name of the playlist, below the folders `into`. `place` says where that is, usually it is
 * that of a click: find(url) gives a note that is there, video(fields, folders) saves one.
 * Calls `progress(done, total)` after each. Returns { title, total, saved: paths, known: number,
 * silent and failed: names of videos, stopped: why it ended early, failure: the error behind that,
 * busy: whether YouTube wants a break,
 * made: paths of new folders, place: for undo, complete: whether the list was }.
 */
export async function clipPlaylist(tabId, progress, into = [], place = undefined) {
	const list = fromScript(tabId); // At once: in a large folder the next line takes seconds, and the page can be another one then.
	list.catch(() => {}); // Asked for below, if at all.
	place ??= alone() ? await shelf() : { find, video: saveVideo };
	const { title, urls, complete } = await list;
	if (!urls) throw new Error('You left the page.');
	const all = { title, total: urls.length, saved: [], known: 0, silent: [], failed: [], stopped: '', busy: false, made: [], place: place.place, complete };
	/** Address and error of each video that was not loaded. */
	const missed = new Map();
	let failure;
	let next = 0;
	let done = 0;
	let inARow = 0;

	async function one(url) {
		if (await place.find(url)) return void all.known++;
		const video = await inPage(tabId, { func: (address) => knips.clipVideo(address), args: [url] });
		if (!video) throw new Error('You left the page before knips was done.');
		if (video.error) {
			missed.set(url, video.error);
			if (++inARow >= GIVE_UP) throw Object.assign(new Error(`YouTube wants a break. Click again later, knips then gets the rest. (${video.error})`), { site: true, busy: true });
			return;
		}
		inARow = 0;
		missed.delete(url);
		if (video.silent) return void all.silent.push(video.title);
		const { path, made = [] } = await place.video(video, [...into, title]);
		if (!path) return void all.known++; // Somebody saved it in the meantime.
		all.saved.push(path);
		all.made.push(...made);
	}

	async function work() {
		while (next < urls.length && !failure) {
			try {
				await one(urls[next++]);
				progress(++done, urls.length);
			} catch (error) {
				failure ||= error;
			}
		}
	}

	await Promise.all(Array.from({ length: AT_ONCE }, work));
	// Now and then YouTube leaves out a video that it sends a moment later, so each gets a second try.
	inARow = 0;
	for (const url of failure ? [] : [...missed.keys()]) {
		try {
			await one(url);
		} catch (error) {
			// The list itself is through, so a block now only means that these stay missing.
			if (!error.busy) failure = error;
			break;
		}
	}
	all.failed = Array.from(missed, ([url, error]) => `${url} (${error})`);
	if (failure && !all.saved.length) throw failure;
	if (failure) Object.assign(all, { stopped: explain(failure), failure, busy: Boolean(failure.busy) });
	return all;
}
