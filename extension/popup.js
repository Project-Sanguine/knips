// The preview: shows the note before saving, then opens it in Obsidian.
import { explain, extract, isPlaylist, needsSetup, save, way } from './common.js';

const name = document.getElementById('name');
const text = document.getElementById('text');
const button = document.getElementById('save');
const status = document.getElementById('status');
const setup = document.getElementById('setup');
const head = document.getElementById('head');
const knips = document.getElementById('knips');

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

async function store() {
	if (button.disabled) return;
	button.disabled = true;
	setup.hidden = true;
	say('Saving …', 'cut', 'snip snip …');
	try {
		const { path } = await save(tab.id, { title: name.value, text: text.value, url: tab.url });
		say(path ? 'Saved.' : 'Obsidian has the note.', 'celebrate', 'patient survived.');
		if (path) await chrome.tabs.update(tab.id, { url: `obsidian://open?path=${encodeURIComponent(path)}` });
		window.close();
	} catch (error) {
		fail(error, 'Not saved: ');
		button.disabled = false;
	}
}

button.addEventListener('click', store);
setup.addEventListener('click', async () => {
	await chrome.runtime.openOptionsPage();
	window.close();
});
addEventListener('keydown', (event) => {
	// With Japanese and others Enter also ends a word.
	if (!event.isComposing && event.key === 'Enter' && (event.ctrlKey || event.target === name)) store();
});

async function preview() {
	const note = await extract(tab.id);
	name.value = note.title ?? '';
	text.value = note.text;
	name.disabled = text.disabled = button.disabled = false;
	if (note.broken) say(note.why, 'mistake');
	else if (note.known) say(note.known.split('/').pop(), 'extract', 'already on file.');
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
	document.getElementById('note').hidden = button.hidden = true;
	fail(error);
	if (!setup.hidden) setup.focus();
}
