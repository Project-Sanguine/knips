// Notes that the browser itself writes into a folder the user picked, without Obsidian and without the host program.
// Only browsers based on Chromium can do that.
import { pageKey } from './links.js';
import { safeFolder, settings, toNote } from './obsidian.js';
import { picturesOf, withFiles } from './pictures.js';

const WRITE = { mode: 'readwrite' };
/** The folder next to a note for its pictures. */
const PICTURES = 'attachments';

/** Whether this browser lets an extension write into a folder. */
export const able = () => Boolean(globalThis.showDirectoryPicker);

/** Asks for a folder. Gives nothing if the user closes the dialog. */
export async function pick() {
	try {
		return await showDirectoryPicker({ id: 'knips', ...WRITE });
	} catch (error) {
		if (error.name === 'AbortError') return undefined;
		console.warn(error);
		throw new Error('Your browser does not allow this folder. Choose another one, for example a new folder inside Documents.');
	}
}

/** Only this database can hold a folder with its access, chrome.storage cannot. */
async function database(mode, what) {
	const db = await new Promise((resolve, reject) => {
		const request = indexedDB.open('knips');
		request.onupgradeneeded = () => request.result.createObjectStore('folder');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	try {
		return await new Promise((resolve, reject) => {
			const all = db.transaction('folder', mode);
			const request = what(all.objectStore('folder'));
			all.oncomplete = () => resolve(request.result);
			all.onabort = () => reject(all.error);
		});
	} finally {
		db.close();
	}
}

/** Remembers the folder for the notes, and `kept` gives it back or nothing. */
export const keep = (root) => database('readwrite', (store) => store.put(root, 'notes'));
export const kept = () => database('readonly', (store) => store.get('notes'));

export const allowed = async (root) => await root.queryPermission(WRITE) === 'granted';
/** Asks the user again. Right after a click only. */
export const allow = async (root) => await root.requestPermission(WRITE) === 'granted';

/** Whether the folder still is where it was. */
export const exists = (root) => root.keys().next().then(() => true, (error) => error.name !== 'NotFoundError');

/** What the names of the pictures of this note begin with. Shorter, so that a number fits behind it, and without &, which a link would need to hide. */
const pictureName = (note) => [...note.replaceAll('&', '')].slice(0, 50).join('').trim() || 'Picture';

/** A name for a file or folder that the browser takes. It refuses more than Obsidian and keeps some names for Windows. */
export function safeName(title) {
	const name = safeFolder(title.replaceAll('/', '').replace(/[\p{Cf}\p{NChar}]/gu, '')).replace(/^[~. ]+|[~. ]+$/g, '');
	return name.replace(/^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)\d)(?=\.|$)/i, '$&_') || 'Untitled';
}

/** The browser stops the background script after 30 seconds without a call like this one. */
function awake(work) {
	const timer = setInterval(() => { chrome.storage.local.get('direct'); }, 15_000);
	return work.finally(() => clearInterval(timer));
}

/** The first of the names name(0), name(1) and so on that nothing in this folder has. */
async function free(folder, name) {
	for (let n = 0; ; n++) {
		const it = name(n);
		const taken = await folder.getFileHandle(it).then(() => true, (error) => {
			// A folder can have this name too.
			if (error.name === 'NotFoundError') return false;
			if (error.name === 'TypeMismatchError') return true;
			throw error;
		});
		if (!taken) return it;
	}
}

/** Writes a new file and gives { size, lastModified }. */
async function put(folder, name, data) {
	const file = await folder.getFileHandle(name, { create: true });
	try {
		const stream = await file.createWritable();
		await stream.write(data);
		await stream.close();
	} catch (error) {
		await folder.removeEntry(name).catch(() => {});
		throw error;
	}
	const { size, lastModified } = await file.getFile();
	return { size, lastModified };
}

/**
 * Writes notes into this folder and never touches a file of others. If the options say so, the pictures of a note come with it.
 * write(title, text, into) gives the path in the folder. list() gives the notes that are there. undo(path) deletes such a note and gives { why it is still
 * there } or { missing: true }. Both throw what the browser says. `written` has size, time and pictures of each note written here, `made` the
 * paths of the folders made here. Another writer with these two can take the same notes back.
 */
export function writer(root, written = new Map(), made = new Set()) {
	/** What list() gave, each with the names of the properties that hold an address. */
	const lists = new Map();

	/** The folder with this path, a new one if there is none. */
	async function enter(into) {
		let folder = root;
		for (const [i, name] of into.entries()) {
			folder = await folder.getDirectoryHandle(name).catch((error) => {
				if (error.name === 'TypeMismatchError') throw new TypeError(`There is a file named “${name}” where this folder should be. Rename the file or use another folder name.`);
				if (error.name !== 'NotFoundError') throw error;
				made.add(into.slice(0, i + 1).join('/'));
				return folder.getDirectoryHandle(name, { create: true });
			});
		}
		return folder;
	}

	async function create(title, text, into, pictures) {
		const folder = await enter(into);
		const base = safeName(title);
		const name = await free(folder, (n) => (n ? `${base} ${n}.md` : `${base}.md`));
		/** The files of the pictures as { path: what `put` gave }, and as { address: path from the note }. */
		const saved = new Map();
		const files = new Map();
		const start = pictureName(name.slice(0, -3));
		try {
			const beside = pictures.size && await enter([...into, PICTURES]);
			let count = 0;
			for (const [address, { ending, data }] of pictures) {
				const file = await free(beside, () => `${start} ${++count}.${ending}`);
				saved.set([...into, PICTURES, file].join('/'), await put(beside, file, data));
				files.set(address, `${PICTURES}/${file}`);
			}
		} catch (error) { console.warn(error); } // The others stay links.
		const path = [...into, name].join('/');
		const note = await put(folder, name, withFiles(text, files)).catch(async (error) => {
			if (!saved.size) throw error;
			// The pictures may have taken the last space, and the text matters more.
			await discardAll(saved);
			saved.clear();
			return put(folder, name, text);
		});
		written.set(path, { ...note, pictures: saved });
		return path;
	}

	/** Deletes a file if it is as it was written here. Gives {}, { changed: true } or { missing: true }. */
	async function discard(path, was) {
		const names = path.split('/');
		const name = names.pop();
		try {
			const folder = await find(names);
			const { size, lastModified } = await (await folder.getFileHandle(name)).getFile();
			if (was?.size !== size || was.lastModified !== lastModified) return { changed: true };
			await folder.removeEntry(name);
		} catch (error) {
			if (error.name !== 'NotFoundError') throw error;
			return { missing: true };
		}
		return {};
	}

	async function find(names) {
		let folder = root;
		for (const name of names) folder = await folder.getDirectoryHandle(name);
		return folder;
	}

	/** Deletes this folder and those around it if they are from here and empty. While there is something in one, this fails. */
	async function tidy(names) {
		for (let i = names.length; i > 0 && made.has(names.slice(0, i).join('/')); i--) {
			const gone = await find(names.slice(0, i - 1)).then((folder) => folder.removeEntry(names[i - 1])).then(() => true, (error) => error.name === 'NotFoundError');
			if (!gone) break;
		}
	}

	async function discardAll(saved) {
		for (const [path, was] of saved) await discard(path, was).catch((error) => console.warn(error));
	}

	return {
		root,
		written,
		made,
		/** One after the other in all pages of knips, so that two notes never get the same name. `url` is the page in the lists. */
		write(title, text, into = [], url = undefined) {
			const mine = awake(picturesOf(text).then((pictures) => navigator.locks.request('write', () => create(title, text, into, pictures))));
			const end = mine.catch(() => {});
			for (const [list, names] of lists) {
				const address = url ?? addressIn(text, names);
				const key = address && pageKey(address);
				if (!key || list.has(key)) continue;
				list.set(key, end);
				end.then((path) => { if (path) list.set(key, path); else list.delete(key); });
			}
			return mine;
		},
		/** The notes there as { key of the page: path, or a promise of it }. It learns of each note written here from now on. */
		async list(stopped) {
			const list = new Map();
			const names = addressNames((await settings()).template);
			lists.set(list, names);
			for (const [key, path] of await notesIn(root, names, stopped)) if (!list.has(key)) list.set(key, path);
			return list;
		},
		async undo(path) {
			const was = written.get(path);
			const { changed, missing } = await discard(path, was);
			if (changed) return { why: `The note has changed since knips saved it, so it was kept: ${path}` };
			if (missing) return { missing };
			for (const list of lists.keys()) for (const [key, note] of list) if (note === path) list.delete(key);
			await discardAll(was.pictures ?? []);
			const into = path.split('/').slice(0, -1);
			await tidy([...into, PICTURES]);
			await tidy(into);
			return {};
		},
	};
}

/** The properties that hold the address of the page: the usual ones, and those of this template, also with the blanks it has around them. As in host/vault.blood. */
export const addressNames = (template) => [...new Set(['source', 'url', ...Array.from(template.matchAll(/^([^:\n]+):[ \t"']*\{\{[ \t]*url\b/gm), ([, name]) => [name, name.trim()]).flat()])];

/** The address of the page in the properties of a note, if there is one. */
function addressIn(text, names) {
	const url = new RegExp(`^---\\r?\\n(?:(?!---).*\\r?\\n)*?(?:${names.map((name) => name.replace(/\W/g, '\\$&')).join('|')}): *(["']?)(https?:\\/\\/[^\\s"]+?)\\1[ \\t]*\\r?\\n`).exec(text.slice(0, 4096))?.[2];
	return url && URL.canParse(url) ? url : undefined;
}

/** The notes in this folder and below, as { key of the page: path }. Ends early if `stopped` says so. */
async function notesIn(root, names, stopped = () => false) {
	const files = [];
	async function look(folder, path) {
		for await (const [name, handle] of folder.entries()) {
			if (stopped()) return;
			if (name.startsWith('.')) continue;
			// What cannot be read is skipped: at worst there is a second copy.
			if (handle.kind === 'directory') await look(handle, `${path}${name}/`).catch(() => {});
			else if (name.endsWith('.md')) files.push([path + name, handle]);
		}
	}
	await look(root, '');
	const found = new Map();
	async function read() {
		while (files.length && !stopped()) {
			const [path, handle] = files.pop();
			const head = await handle.getFile().then((file) => file.slice(0, 4096).text()).catch(() => '');
			const url = addressIn(head, names);
			if (url) found.set(pageKey(url), path);
		}
	}
	// One after the other takes three times as long.
	await Promise.all(Array.from({ length: 32 }, read));
	return found;
}

/** Saves with write() unless `list` has a note of this page by now: { known: its path } or what write() gives. */
export async function unlessKnown(list, url, write) {
	// Without a note there is no wait before write(), or two could get through here at once.
	const there = list.get(pageKey(url));
	const known = there && await there;
	return known ? { known } : write();
}

/** An error that the options page helps with. */
const setUp = (message) => Object.assign(new Error(message), { setup: true });

/** The one for the folder of the options. */
let current;

/** The writer for the folder of the options, or nothing if Obsidian saves the notes. */
export async function chosen() {
	const { direct } = await chrome.storage.local.get('direct');
	if (!direct) return undefined;
	const root = await kept();
	if (!root) throw setUp('No folder is chosen for your notes. Choose one in the settings, then click again.');
	if (!await allowed(root)) throw setUp(`knips may no longer save in the folder “${root.name}”. Allow it in the settings, then click again.`);
	if (!await current?.root.isSameEntry(root)) current = writer(root);
	return current;
}

const gone = (root) => setUp(`knips can’t access the folder “${root.name}”. Choose another one in the settings, then click again.`);

/** The folder if the browser saves the notes, or nothing. Fails if it could not save there. For the preview, before anybody changes the text. */
export async function ready() {
	const place = await chosen();
	if (place && !await exists(place.root)) throw gone(place.root);
	return place?.root;
}

/** Saves a note { title, text, folder: path below this one or nothing, url: of its page if known } there and returns { message: file name, path: in the folder, place }. */
export async function saveIn(place, { title, text, folder = '', url }) {
	const { root, write } = place;
	try {
		const path = await write(title, text, safeFolder(folder).split('/').filter(Boolean).map(safeName), url);
		return { message: path, path, place };
	} catch (error) {
		if (error.name === 'NotFoundError') throw gone(root);
		if (error.name === 'QuotaExceededError') throw new Error('The disk is full. Free some space, then click again.');
		if (error instanceof TypeError) throw error; // Only a name can be the fault, and the message names it.
		console.warn(error);
		throw new Error(`The browser could not write into the folder “${root.name}”. Check that the folder is not read-only, or choose another one in the settings.`);
	}
}

/** Where the videos of a playlist go if the browser saves the notes: find(url) and video(fields, into) as in import.js. Nothing if it does not. */
export async function shelf() {
	const place = await chosen();
	if (!place) return undefined;
	if (!await exists(place.root)) throw gone(place.root);
	const notes = await awake(place.list()); // A large vault can take longer than half a minute.
	return {
		place,
		find: async (url) => notes.get(pageKey(url)),
		// A name can have a slash, which here is no folder.
		video: async (fields, into) => {
			const note = { ...await toNote(fields), folder: into.map(safeName).join('/'), url: fields.url };
			return unlessKnown(notes, fields.url, () => saveIn(place, note));
		},
	};
}

/** Keeps what it takes to delete these notes again. The browser stops the background script after 30 idle seconds, and the options can have another folder by then. */
export const keepUndo = ({ root, written, made }, paths) => database('readwrite', (store) => store.put({ root, made, written: new Map(paths.map((path) => [path, written.get(path)])) }, 'undo'));

/** The place for takeBack, from what keepUndo kept. */
export async function undoer() {
	const { root, written, made } = await database('readonly', (store) => store.get('undo'));
	if (!await allowed(root)) throw setUp(`knips may no longer change the folder “${root.name}”. Allow it in the settings, then choose Undo again.`);
	return writer(root, written, made);
}

/** Deletes a note that knips saved in this place: { ok, message }, as the host answers. */
export async function takeBack(path, place) {
	const { why, missing } = await place.undo(path);
	return { ok: !why && !missing, message: missing ? `The note is no longer there: ${path}` : why ?? path };
}
