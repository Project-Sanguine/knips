// The preview: shows the note before saving, then opens it in Obsidian. It can also copy or download the note.
import { alone, download, handOver, settings } from './obsidian.js';
import { ready, safeName } from './folder.js';
import { DRAFT, explain, extract, isPlaylist, needsSetup, save, way } from './common.js';

const name = document.getElementById('name');
const text = document.getElementById('text');
const folder = document.getElementById('folder');
const button = document.getElementById('save');
const more = document.getElementById('more');
const ways = document.getElementById('ways');
const status = document.getElementById('status');
const setup = document.getElementById('setup');
const head = document.getElementById('head');
const knips = document.getElementById('knips');

/** The folder of the options, if the browser itself writes the note. */
let direct;
/** The page and the fields before anybody changed them. */
let fresh;
const fields = [name, text, folder];
const values = () => fields.map(({ value }) => value);

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

/** `title` is the short line above the message. A fault has none, its message says it all. */
function say(message, picture, title = '') {
	status.textContent = message;
	status.className = picture === 'mistake' ? 'error' : '';
	head.textContent = title;
	head.hidden = !title;
	knips.src = `art/${picture}.png`;
}

function fail(error, before = '') {
	say(before + explain(error), 'mistake');
	setup.hidden = !needsSetup(error);
}

/** Does one thing with the note, and nothing else meanwhile. `failed` starts the message if it goes wrong. */
async function act(work, failed = 'Not saved: ') {
	if (button.disabled) return;
	ways.hidePopover();
	const focused = document.activeElement;
	button.disabled = more.disabled = true;
	setup.hidden = true;
	try { await work(); } catch (error) { fail(error, failed); }
	button.disabled = more.disabled = false;
	focused.focus();
}

/** The window goes a moment later. Until then nothing may start again, so this never ends. */
function leave() {
	window.close();
	return new Promise(() => {});
}

/** Whoever does not let the browser open Obsidian finds the own changes here again. A note too long for that is only handed over. */
const remember = () => chrome.storage.session.set({ [DRAFT]: { fresh, mine: values() } }).catch(() => {});

/** The folder as it was typed. Names that no folder can have would become others without a word. */
function typed() {
	if (/^\s*[/~]|(?:^|\/)\s*\.+\s*(?:\/|$)/.test(folder.value)) throw new Error('A folder cannot start with / or ~, and . or .. is no name for one.');
	return folder.value;
}

const store = () => act(async () => {
	say('Saving …', 'cut', 'snip snip …');
	const note = { title: name.value, text: text.value, url: tab.url };
	if (alone()) note.folder = typed();
	else note.into = typed().split('/').map((part) => part.trim()).filter(Boolean);
	if (alone() && !direct) await remember();
	// This window closes with a click beside it, and half a note would be left in the folder.
	const { path, error } = direct ? await chrome.runtime.sendMessage({ write: { tabId: tab.id, note } }) : await save(tab.id, note);
	if (error) throw error;
	say(path ? 'Saved.' : 'Handed to Obsidian.', 'celebrate', path ? 'patient survived.' : 'patient handed over.');
	// The browser does not tell where the folder of the options is, so Obsidian could not find the note.
	if (path && !direct) await chrome.tabs.update(tab.id, { url: `obsidian://open?path=${encodeURIComponent(path)}` });
	await leave();
});

button.addEventListener('click', store);
document.getElementById('obsidian').addEventListener('click', () => act(async () => {
	// What is typed here is a folder in the usual one, and Obsidian has its own.
	const usual = (await settings()).folder;
	const own = `${usual}/${typed()}`;
	await remember();
	await handOver(tab.id, { title: name.value, text: text.value, folder: own });
	await leave();
}));
document.getElementById('copy').addEventListener('click', () => act(async () => {
	await navigator.clipboard.writeText(text.value);
	say('The note is in the clipboard.', 'celebrate', 'patient survived.');
}, 'Not copied: '));
document.getElementById('download').addEventListener('click', () => act(async () => {
	download(`${safeName(name.value)}.md`, text.value);
	say('Your browser downloads the note.', 'celebrate', 'patient survived.');
}, 'Not downloaded: '));
setup.addEventListener('click', async () => {
	await chrome.runtime.openOptionsPage();
	window.close();
});
addEventListener('keydown', (event) => {
	// With Japanese and others Enter also ends a word.
	if (!event.isComposing && event.key === 'Enter' && (event.ctrlKey || event.target === name || event.target === folder)) store();
});

async function preview() {
	direct = alone() && await ready();
	const note = await extract(tab.id);
	name.value = note.title ?? '';
	text.value = note.text;
	if (alone() && !direct) {
		folder.value = (await settings()).folder;
		folder.placeholder = 'The top of the vault';
	} else {
		document.getElementById('where').textContent = direct ? `Folder inside “${direct.name}”` : 'Folder inside your usual one';
		folder.placeholder = 'None';
	}
	document.getElementById('obsidian').hidden = !direct;
	fresh = JSON.stringify([tab.url, ...values()]);
	const { [DRAFT]: draft } = await chrome.storage.session.get(DRAFT);
	// Of the same page with the same text only: a selection makes another note.
	const back = draft?.fresh === fresh && draft.mine.some((value, i) => value !== fields[i].value);
	if (back) fields.forEach((field, i) => { field.value = draft.mine[i]; });
	name.disabled = text.disabled = folder.disabled = button.disabled = more.disabled = false;
	if (note.broken) say(note.why, 'mistake');
	else if (note.known) say(note.known.split('/').pop(), 'extract', 'already on file.');
	else if (back) say('With your changes from before', 'proud', 'back for a check-up.');
	else say('Ctrl+Enter saves', 'proud', 'ready to operate.');
	if ('ok' in note) status.title = way(note);
	button.focus();
}

try {
	if (isPlaylist(tab.url)) {
		// Many notes, so there is nothing to preview. The icon shows how far it is.
		await chrome.runtime.sendMessage({ playlist: tab });
		window.close();
	} else await preview();
} catch (error) {
	// There is no note to show or save.
	document.getElementById('note').hidden = document.getElementById('do').hidden = true;
	fail(error);
	if (!setup.hidden) setup.focus();
}
