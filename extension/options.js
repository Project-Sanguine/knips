// The options of the version from the stores. With the host program its settings file has them.
import { oneForm, safeFolder, settings } from './obsidian.js';

const at = (id) => document.getElementById(id);

/** What Obsidian does not take in a tag. */
const NO_TAG = /[\s\u2000-\u206f\u2e00-\u2e7f'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\]/;

const names = (text, separator) => text.split(separator).map((name) => name.trim()).filter(Boolean);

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
	tags(text) {
		const tags = [...new Set(names(text, ',').map((tag) => tag.replace(/^#/, '')))];
		const bad = tags.find((tag) => NO_TAG.test(tag) || /^\d*$/.test(tag));
		if (bad !== undefined) throw new Error(`Obsidian does not take the tag “${bad}”. A tag has letters, numbers, _, - and /, no blanks, and not only numbers.`);
		return tags;
	},
};

function show(values) {
	for (const id of Object.keys(FIELDS)) at(id).value = id === 'tags' ? values.tags.join(', ') : values[id];
}

function read() {
	const values = {};
	const wrong = [];
	for (const [id, check] of Object.entries(FIELDS)) {
		let problem = '';
		try { values[id] = check(at(id).value); } catch ({ message }) {
			problem = message;
			wrong.push(id);
		}
		at(`${id}-problem`).textContent = problem;
		at(id).setAttribute('aria-invalid', Boolean(problem));
	}
	if (!wrong.length) return values;
	at(wrong[0]).focus();
}

show(await settings());
document.querySelector('form').addEventListener('input', () => { at('status').textContent = ''; at('try').hidden = true; });
document.querySelector('form').addEventListener('submit', async (event) => {
	event.preventDefault();
	at('status').textContent = '';
	const values = read();
	if (!values) return;
	try {
		await chrome.storage.local.set(values);
		show(values);
		at('status').className = 'done';
		at('status').textContent = 'Saved.';
		at('try').hidden = !values.vault;
		at('try').querySelector('a').href = `obsidian://open?vault=${encodeURIComponent(values.vault)}`;
	} catch ({ message }) {
		at('status').className = 'error';
		at('status').textContent = `Not saved: ${message}`;
	}
});
