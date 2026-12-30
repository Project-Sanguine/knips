// Notes that the browser itself writes into a folder the user picked, without Obsidian and without the host program.
// Only browsers based on Chromium can do that.
import { safeFolder } from './obsidian.js';

const WRITE = { mode: 'readwrite' };

/** Whether this browser lets an extension write into a folder. */
export const able = () => Boolean(globalThis.showDirectoryPicker);

/** Asks for a folder. Gives nothing if the user closes the dialog. */
export async function pick() {
	try {
		return await showDirectoryPicker({ id: 'knips', ...WRITE });
	} catch (error) {
		if (error.name === 'AbortError') return undefined;
		throw new Error(`This folder cannot be used: ${error.message}`);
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

/** A name for a file or folder that the browser takes. It refuses more than Obsidian and keeps some names for Windows. */
export function safeName(title) {
	const name = safeFolder(title.replaceAll('/', '').replace(/[\p{Cf}\p{NChar}]/gu, '')).replace(/^[~. ]+|[~. ]+$/g, '');
	return name.replace(/^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)\d)(?=\.|$)/i, '$&_') || 'Untitled';
}

/**
 * Writes notes into this folder and never touches a file of others.
 * write(title, text, into) gives the path in the folder. undo(path) deletes such a note and gives { why it is still
 * there } or { missing: true }. Both throw what the browser says.
 */
export function writer(root) {
	const written = new Map();
	/** The folders made here, as paths. */
	const made = new Set();
	let last = Promise.resolve();

	async function create(title, text, into) {
		let folder = root;
		for (const [i, name] of into.entries()) {
			folder = await folder.getDirectoryHandle(name).catch((error) => {
				if (error.name === 'TypeMismatchError') throw new TypeError(`There is a file with the name of this folder: ${name}`);
				if (error.name !== 'NotFoundError') throw error;
				made.add(into.slice(0, i + 1).join('/'));
				return folder.getDirectoryHandle(name, { create: true });
			});
		}
		const base = safeName(title);
		for (let n = 0; ; n++) {
			const name = n ? `${base} ${n}.md` : `${base}.md`;
			const taken = await folder.getFileHandle(name).then(() => true, (error) => {
				// A folder can have this name too.
				if (error.name === 'NotFoundError') return false;
				if (error.name === 'TypeMismatchError') return true;
				throw error;
			});
			if (taken) continue;
			const file = await folder.getFileHandle(name, { create: true });
			try {
				const stream = await file.createWritable();
				await stream.write(text);
				await stream.close();
			} catch (error) {
				await folder.removeEntry(name).catch(() => {});
				throw error;
			}
			const { size, lastModified } = await file.getFile();
			const path = [...into, name].join('/');
			written.set(path, { size, lastModified });
			return path;
		}
	}

	return {
		root,
		/** One after the other, so that two notes never get the same name. */
		write(title, text, into = []) {
			const mine = last.then(() => create(title, text, into));
			last = mine.catch(() => {});
			return mine;
		},
		async undo(path) {
			const names = path.split('/');
			const name = names.pop();
			const folders = [root];
			try {
				for (const folder of names) folders.push(await folders.at(-1).getDirectoryHandle(folder));
				const { size, lastModified } = await (await folders.at(-1).getFileHandle(name)).getFile();
				const was = written.get(path);
				if (was?.size !== size || was.lastModified !== lastModified) return { why: `The note was changed since: ${path}` };
				await folders.at(-1).removeEntry(name);
			} catch (error) {
				if (error.name !== 'NotFoundError') throw error;
				return { missing: true };
			}
			// With their last note the folders go too, if they are from here. While there is something in one, this fails.
			for (let i = names.length; i > 0 && made.has(names.slice(0, i).join('/')); i--) {
				if (!await folders[i - 1].removeEntry(names[i - 1]).then(() => true, () => false)) break;
			}
			return {};
		},
	};
}

/** An error that the options page helps with. */
const setUp = (message) => Object.assign(new Error(message), { setup: true });

/** The one for the folder of the options. It has to stay: it knows what can be undone. */
let current;

/** The writer for the folder of the options, or nothing if Obsidian saves the notes. */
export async function chosen() {
	const { direct } = await chrome.storage.local.get('direct');
	if (!direct) return undefined;
	const root = await kept();
	if (!root) throw setUp('The folder for your notes is not known any more. Choose it again in the options, then click again.');
	if (!await allowed(root)) throw setUp(`The browser does not let knips write into the folder “${root.name}” any more. Allow it in the options, then click again.`);
	if (!await current?.root.isSameEntry(root)) current = writer(root);
	return current;
}

const gone = (root) => setUp(`The folder “${root.name}” is no longer there. Choose another one in the options, then click again.`);

/** The folder if the browser saves the notes, or nothing. Fails if it could not save there. For the preview, before anybody changes the text. */
export async function ready() {
	const place = await chosen();
	if (place && !await exists(place.root)) throw gone(place.root);
	return place?.root;
}

/** Saves a note { title, text, folder: path below this one or nothing } there and returns { message: file name, path: in the folder }. */
export async function saveIn({ root, write }, { title, text, folder = '' }) {
	try {
		const path = await write(title, text, safeFolder(folder).split('/').filter(Boolean).map(safeName));
		return { message: path, path };
	} catch (error) {
		if (error.name === 'NotFoundError') throw gone(root);
		throw new Error(`Could not save in the folder “${root.name}”: ${error.message}`);
	}
}

/** Deletes a note that this script saved a moment ago: { ok, message }, as the host answers. */
export async function takeBack(path) {
	const { why, missing } = await current.undo(path);
	return { ok: !why && !missing, message: missing ? `The note is no longer there: ${path}` : why ?? path };
}
