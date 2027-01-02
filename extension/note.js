// The part of the options page and the setup page about the note itself: its name, its tags and its template, with an example.
import { NAME, TEMPLATE } from './obsidian.js';

const at = (id) => document.getElementById(id);

/** What Obsidian does not take in a tag. */
const NO_TAG = /[\s\u2000-\u206f\u2e00-\u2e7f'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\]/;

/** The page of the example. */
export const EXAMPLE = {
	title: 'How ferns drink',
	url: 'https://www.example.com/ferns',
	author: 'Ada Lovelace, Alan Turing',
	published: '2026-03-01',
	description: 'What happens under a leaf.',
	site: 'Example',
	image: 'https://www.example.com/fern.jpg',
	language: 'en',
	content: 'The text of the page starts here.\n\n## A heading\n\nAnd it goes on with [links](https://www.example.com/), pictures and tables.',
};

/** The names in a text, without blanks around them and without empty ones. */
export const names = (text, separator) => text.split(separator).map((name) => name.trim()).filter(Boolean);

export function tagsOf(text) {
	const tags = [...new Set(names(text, ',').map((tag) => tag.replace(/^#/, '')))];
	const bad = tags.find((tag) => NO_TAG.test(tag) || /^\d*$/.test(tag));
	if (bad !== undefined) throw new Error(`Obsidian does not accept the tag “${bad}”. Use letters, numbers, _, - and /, without spaces. Numbers alone are not enough.`);
	return tags;
}

export function problem(id, message = '') {
	at(`${id}-problem`).textContent = message;
	at(id).setAttribute('aria-invalid', Boolean(message));
}

/**
 * Brings the fields to life. `fill(look)` gives the example { title, text } for a look { name, tags, template }, and fails if
 * there is a mistake in it. show(look) puts one into the fields. read() gives the look that is there, or nothing if something
 * is wrong with it. The page then says what, and the first wrong field has the focus.
 */
export function noteForm(fill) {
	const look = () => ({ name: at('name').value.trim() || NAME, tags: tagsOf(at('tags').value), template: at('template').value });
	let turn = 0;

	async function preview() {
		const mine = ++turn;
		const [{ value: note, reason }] = await Promise.allSettled([(async () => fill(look()))()]);
		if (mine !== turn) return; // An older answer must not replace a newer one.
		at('example').className = note ? '' : 'error';
		at('example').textContent = note ? `${note.title || 'Untitled'}.md\n\n${note.text}` : reason.message;
	}

	let timer;
	const later = () => {
		clearTimeout(timer);
		timer = setTimeout(preview, 200);
	};
	for (const id of ['name', 'tags', 'template']) at(id).addEventListener('input', later);
	at('usual').addEventListener('click', () => {
		at('template').value = TEMPLATE;
		at('template').dispatchEvent(new Event('input', { bubbles: true }));
	});

	return {
		show({ name, tags, template }) {
			at('name').value = name;
			at('tags').value = tags.join(', ');
			at('template').value = template;
			preview();
		},
		async read() {
			for (const id of ['name', 'tags', 'template']) problem(id);
			let wrong = 'tags';
			try {
				const it = look();
				wrong = 'template';
				await fill(it);
				return it;
			} catch ({ message }) {
				// The message names the place, and that can also be one in the name.
				const place = /\{\{.*?\}\}/.exec(message)?.[0];
				if (place && at('name').value.includes(place)) wrong = 'name';
				if (wrong === 'template') at('template').closest('details').open = true;
				problem(wrong, message);
				at(wrong).focus();
				return undefined;
			}
		},
	};
}
