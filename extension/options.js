// The settings page of the version from the stores. With the host program its settings file has them.
import { able, allow, allowed, exists, keep, kept, pick } from './folder.js';
import { previews } from './common.js';
import { EXAMPLE, names, noteForm, problem } from './note.js';
import { NAME, TEMPLATE, fillIn, oneForm, safeFolder, settings } from './obsidian.js';

const at = (id) => document.getElementById(id);

const form = document.querySelector('form');
const note = noteForm((look) => fillIn(EXAMPLE, look));

/** For each field: what is saved of its text. Throws what is wrong with it. */
const FIELDS = {
	vault(text) {
		if (/[\\/]/.test(text)) throw new Error('Enter only the name of the vault, not its path.');
		return text.trim();
	},
	folder(text) {
		if (/^\s*[/~]/.test(text)) throw new Error('Enter a folder inside the vault. It cannot start with / or ~.');
		const folder = names(oneForm(text), '/').join('/');
		if (folder !== safeFolder(folder)) throw new Error('The name of a folder cannot start or end with a dot, be very long or contain \\ : * ? " < > | # ^ [ ]');
		return folder;
	},
};

function show(values) {
	for (const id of Object.keys(FIELDS)) at(id).value = values[id];
	note.show(values);
}

/** What is typed, or nothing if something is wrong with it. */
async function read() {
	const values = await note.read();
	const wrong = [];
	for (const [id, check] of Object.entries(FIELDS)) {
		if (at(id).closest('section').hidden) continue;
		problem(id);
		try {
			const value = check(at(id).value);
			if (values) values[id] = value;
		} catch ({ message }) {
			problem(id, message);
			wrong.push(id);
		}
	}
	if (!wrong.length) return values;
	at(wrong[0]).focus();
	return undefined;
}

/** What is usual is not saved: that way a later version can improve it. */
async function save({ name, template, ...values }) {
	const own = Object.entries({ name: [name, NAME], template: [template, TEMPLATE] });
	await chrome.storage.local.set({ ...values, ...Object.fromEntries(own.filter(([, [is, usual]]) => is !== usual).map(([key, [is]]) => [key, is])) });
	await chrome.storage.local.remove(own.filter(([, [is, usual]]) => is === usual).map(([key]) => key));
}

show(await settings());
form.addEventListener('input', () => { at('status').textContent = ''; at('try').hidden = true; });
form.addEventListener('submit', async (event) => {
	event.preventDefault();
	at('status').textContent = '';
	const values = await read();
	if (!values) return;
	try {
		if (await isDirect() && !await kept()) {
			at('pick').focus();
			throw new Error('Choose the folder for your notes first.');
		}
		await save(values);
		show(await settings());
		at('status').className = 'done';
		at('status').textContent = 'Saved.';
		at('try').hidden = !values.vault;
		at('try').querySelector('a').href = `obsidian://open?vault=${encodeURIComponent(values.vault)}`;
	} catch ({ message }) {
		at('status').className = 'error';
		at('status').textContent = `Not saved: ${message}`;
	}
});

// ---------------------------------------------------------------------------------------------
// Who writes the notes. This is saved at once, without the button below.

/** Right after the installation this page asks where the notes should go. Until there is an answer, Obsidian saves them. */
const first = location.search === '?first';
if (first) {
	document.title = 'Welcome to knips';
	at('head').textContent = 'Welcome to knips';
	at('summary').hidden = false;
	at('tools').hidden = form.hidden = true; // All of that is on the page without ?first.
}

/** Whether this is still to be answered. */
const unanswered = async () => first && (await chrome.storage.local.get('direct')).direct === undefined;

const isDirect = async () => (await chrome.storage.local.get('direct')).direct === true;

/** Shows the choice and how far the folder is. `direct` can be chosen before there is a folder, and is undefined without a choice. */
async function showPlace(direct) {
	const root = direct && await kept();
	const ready = root && await allowed(root);
	const there = !ready || await exists(root);
	for (const input of document.querySelectorAll('[name=how]')) input.checked = input.value === (direct ? 'direct' : 'obsidian') && direct !== undefined;
	for (const part of document.querySelectorAll('.obsidian')) part.hidden = direct !== false;
	const done = direct === false || (ready && there);
	at('welcome').hidden = direct !== undefined;
	at('how').hidden = direct === undefined;
	at('start').hidden = !first || !done;
	at('summary').textContent = direct === undefined ? 'Save articles, selected text and YouTube transcripts as notes.' : done ? 'knips is ready.' : 'Almost done.';
	at('place').hidden = !direct;
	at('pick').hidden = !able();
	at('pick').textContent = root ? 'Choose another folder' : 'Choose a folder';
	at('picked').textContent = root?.name ?? 'No folder selected.';
	at('last').hidden = !root || ready;
	at('place-status').textContent = ready && there ? 'Ready. knips saves your notes in this folder.' : '';
	at('place-problem').textContent = there ? '' : 'knips can’t access this folder. Choose another one.';
}

/** Lets background.js replace this page with a new one, which shows whether the access stays. */
const comeBack = () => chrome.runtime.sendMessage({ reopen: true });

/** The browser would not end the first access while another page of knips is open, see comeBack in background.js. */
async function alonePage() {
	const pages = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
	if (pages.length > 1) throw new Error('Close the other knips tabs, then try again.');
}

const wrong = ({ message }) => { at(at('welcome').hidden ? 'place-problem' : 'welcome-problem').textContent = message; };

async function choose() {
	at('place-problem').textContent = '';
	const values = await read(); // What is typed would be gone with this page.
	if (!values) return;
	await alonePage();
	const root = await pick();
	if (!root) {
		at('welcome-problem').textContent = 'No folder selected. Click “Choose a folder” to try again.';
		return;
	}
	if (!await allowed(root)) throw new Error('knips needs access to this folder to save your notes. Choose it again and allow changes.');
	await keep(root);
	await save({ ...values, direct: true });
	await comeBack();
}

async function allowAgain() {
	at('place-problem').textContent = '';
	const values = await read();
	if (!values) return;
	await alonePage();
	if (!await allow(await kept())) throw new Error('knips needs access to this folder to save your notes. Click Allow once more, and allow it in your browser too.');
	await save(values);
	await comeBack();
}

// Also without a way to choose a folder, if one is in use: Brave has a switch for that, and it can be turned off again.
if (able() || await isDirect()) {
	await showPlace(await unanswered() ? undefined : await isDirect());
	if (!at('last').hidden) at('allow').focus();
	const answer = async (direct) => {
		// Also without a folder yet: then a click asks for it and does not go to Obsidian after all.
		await chrome.storage.local.set({ direct });
		await showPlace(direct);
		at('status').textContent = '';
		at('try').hidden = true;
	};
	at('how').addEventListener('change', ({ target }) => answer(target.value === 'direct'));
	at('use-obsidian').addEventListener('click', () => answer(false));
	at('use-folder').addEventListener('click', () => choose().catch(wrong));
	// A click that failed brings this page to the front as it was left.
	document.addEventListener('visibilitychange', async () => {
		if (document.hidden || await unanswered()) return;
		await showPlace(await isDirect());
	});
	at('pick').addEventListener('click', () => choose().catch(wrong));
	at('allow').addEventListener('click', () => allowAgain().catch(wrong));
} else {
	at('obsidian-hint').firstElementChild.textContent = 'Obsidian opens and saves the note.';
	if (first) at('start').lastElementChild.before(at('obsidian-hint'));
	else form.querySelector('h2').after(at('obsidian-hint')); // It is true here too, but nobody sees the choice.
	if (first) {
		await chrome.storage.local.set({ direct: false }); // Nothing to choose, so a click must not ask again.
		at('summary').textContent = 'Obsidian saves your notes.';
		at('start').hidden = false;
	}
}

// ---------------------------------------------------------------------------------------------
// The tools. The preview is also in the menu of the icon, and saved at once there too.

async function showPreview() {
	at('preview').checked = await previews();
	at('window').hidden = !at('preview').checked;
}
await showPreview();
chrome.storage.onChanged.addListener(({ preview }) => { if (preview) showPreview(); });
at('preview').addEventListener('change', () => chrome.storage.local.set({ preview: at('preview').checked }));
at('links').hidden = !able(); // That page writes into a folder.
if (chrome.runtime.getURL('').startsWith('moz-')) at('pin').textContent = 'No red drop? Click the puzzle icon in the toolbar, then the button next to knips and “Pin to Toolbar”.';
