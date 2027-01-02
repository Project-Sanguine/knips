// The preview: shows the note before saving and says where it went. It can also copy or download the note.
import { addEntry, alone, download, handOver, settings } from './obsidian.js';
import { ready, safeName } from './folder.js';
import { DRAFT, explain, extract, isPlaylist, needsSetup, offerUndo, save, unanswered, way } from './common.js';

const name = document.getElementById('name');
const text = document.getElementById('text');
const folder = document.getElementById('folder');
const button = document.getElementById('save');
const more = document.getElementById('more');
const ways = document.getElementById('ways');
const status = document.getElementById('status');
const setup = document.getElementById('setup');
const knips = document.getElementById('knips');

/** The folder of the options, if the browser itself writes the note. */
let direct;
/** The page and the fields before anybody changed them. */
let fresh;
const fields = [name, text, folder];
const values = () => fields.map(({ value }) => value);

/** So many signs of a note fill the field several times over. The browser needs longer to lay out a long note than knips to read its page. */
const START = 10_000;
/** What is not in the field yet. */
let rest = '';

/** Shows the start of a long note, and the rest as soon as the window is drawn. */
function show(note) {
	const end = note.indexOf('\n', START) + 1 || note.length;
	text.value = note.slice(0, end);
	rest = note.slice(end);
	if (rest) requestAnimationFrame(() => setTimeout(whole));
}

/** Nothing may use the text before this. */
function whole() {
	if (rest) text.setRangeText(rest, text.value.length, text.value.length);
	rest = '';
}

const asked = unanswered(); // While the browser looks for the tab.
asked.catch(() => {}); // Asked for below, if at all.
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

function say(message, picture) {
	status.textContent = message;
	status.className = picture === 'mistake' ? 'error' : '';
	knips.src = `art/${picture}.png`;
}

function fail(error, before = '') {
	say(before + explain(error), 'mistake');
	setup.hidden = !needsSetup(error);
}

/** Does one thing with the note, and nothing else meanwhile. `failed` starts the message if it goes wrong. */
async function act(work, failed = 'Not saved: ') {
	if (button.disabled) return;
	whole();
	ways.hidePopover();
	const focused = document.activeElement;
	button.disabled = more.disabled = true;
	setup.hidden = true;
	try { await work(); } catch (error) { fail(error, failed); }
	button.disabled = more.disabled = false;
	focused.focus();
}

/** The window goes a moment later. Until then nothing may start again, so this never ends. */
function leave(after = 0) {
	setTimeout(() => window.close(), after);
	return new Promise(() => {});
}

/** Only says which note is in which folder. With the preview nobody has to look at the icon next time. */
function showSaved(file, place, preview) {
	document.getElementById('note').hidden = document.getElementById('do').hidden = true;
	say(`Saved ${file} in “${place}”`, 'celebrate');
	status.className = 'done';
	document.getElementById('first').hidden = false;
	document.getElementById('next').hidden = preview;
}

/** Whoever does not let the browser open Obsidian, or has to repair the folder first, finds the own changes here again. A note too long for that is only handed over. */
const remember = () => chrome.storage.session.set({ [DRAFT]: { fresh, mine: values() } }).catch(() => {});

/** The folder as it was typed. Names that no folder can have would become others without a word. */
function typed() {
	if (/^\s*[/~]|(?:^|\/)\s*\.+\s*(?:\/|$)/.test(folder.value)) throw new Error('A subfolder cannot start with / or ~, and cannot be called . or ..');
	return folder.value;
}

const store = () => act(async () => {
	say('Saving …', 'cut');
	const note = { title: name.value, text: text.value, url: tab.url };
	if (alone()) note.folder = typed();
	else note.into = typed().split('/').map((part) => part.trim()).filter(Boolean);
	if (alone()) await remember();
	// This window closes with a click beside it, and half a note would be left in the folder.
	const { path, made, error } = direct ? await chrome.runtime.sendMessage({ write: { tabId: tab.id, note } }) : await save(tab.id, note);
	if (error) throw error;
	if (path && !direct) await offerUndo({ paths: [path], into: note.into, made });
	if (direct) {
		showSaved(path, direct.name, true);
		await leave(3000);
	}
	say(path ? 'Saved.' : 'Sent to Obsidian.', 'celebrate');
	// The browser does not tell where the folder of the options is, so Obsidian could not find the note.
	if (path) await chrome.tabs.update(tab.id, { url: `obsidian://open?path=${encodeURIComponent(path)}` });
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
const add = (path) => act(async () => {
	await remember();
	await handOver(tab.id, { title: name.value, text: text.value, url: tab.url }, path);
	await leave();
}, 'Not added: ');
document.getElementById('daily').addEventListener('click', () => add(''));
document.getElementById('copy').addEventListener('click', () => act(async () => {
	await navigator.clipboard.writeText(text.value);
	say('Copied to the clipboard.', 'celebrate');
}, 'Not copied: '));
document.getElementById('download').addEventListener('click', () => act(async () => {
	download(`${safeName(name.value)}.md`, text.value);
	say('Your browser downloads the note.', 'celebrate');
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
	const reading = extract(tab.id);
	reading.catch(() => {}); // Asked for below. A folder that is gone comes first.
	const stored = Promise.all([settings(), chrome.storage.session.get(DRAFT)]);
	stored.catch(() => {});
	direct = alone() && await ready();
	const note = await reading;
	const [{ folder: usual, collect }, { [DRAFT]: draft }] = await stored;
	// Nothing below waits: otherwise the rest of a long note would come before the window can be used.
	name.value = note.title ?? '';
	show(note.text);
	if (alone() && !direct) {
		folder.value = note.folder ?? usual;
		folder.placeholder = 'Vault root';
	} else {
		document.getElementById('where').textContent = direct ? `Subfolder in “${direct.name}”` : 'Subfolder';
		if (direct) folder.value = note.folder ?? '';
		folder.placeholder = 'None';
	}
	document.getElementById('obsidian').hidden = !direct;
	if (collect) {
		const entry = document.getElementById('collect');
		entry.textContent = addEntry(collect);
		entry.hidden = false;
		entry.addEventListener('click', () => add(collect));
	}
	fresh = JSON.stringify([tab.url, name.value, note.text, folder.value]);
	// Of the same page with the same text only: a selection makes another note.
	const same = draft?.fresh === fresh;
	if (same) whole();
	const back = same && draft.mine.some((value, i) => value !== fields[i].value);
	if (back) fields.forEach((field, i) => { field.value = draft.mine[i]; });
	name.disabled = text.disabled = folder.disabled = button.disabled = more.disabled = false;
	if (note.broken) say(note.why, 'mistake');
	else if (note.known) say(`Already saved: ${note.known.split('/').pop()}`, 'extract');
	else if (back) say('Your earlier changes are back.', 'proud');
	else say('Ctrl+Enter saves', 'proud');
	if (note.broken) status.title = way(note);
	button.focus();
}

/** After the first note background.js opens this window with the place of the note. */
const first = new URLSearchParams(location.search);

try {
	if (first.has('saved')) {
		showSaved(first.get('saved'), first.get('folder'), false);
	} else if (isPlaylist(tab.url) || await asked) {
		// Many notes, where the icon shows how far it is, or nobody has said yet where the notes go.
		await chrome.runtime.sendMessage({ clicked: tab });
		window.close();
	} else await preview();
} catch (error) {
	// There is no note to show or save.
	document.getElementById('note').hidden = document.getElementById('do').hidden = true;
	fail(error);
	if (!setup.hidden) setup.focus();
}
