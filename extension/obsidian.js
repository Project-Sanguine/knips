// The way to a note without the host program: Obsidian writes the file. The version in the stores
// saves like this, so that there is nothing else to install.
import { fill, inTime, load } from './reader.js';

/** Whether this version comes without the host program. */
export const alone = () => !chrome.runtime.connectNative;

/** White space and control characters become single blanks, as in host/note.blood. */
const oneLine = (text = '') => text.replace(/[\s\0-\x1f\x7f-\x9f]+/g, ' ').trim();

/** The usual pattern for names, and the usual template. The same as in host/template.blood. */
export const NAME = '{{title}}';
export const TEMPLATE = `---
title: {{title}}
source: {{url}}
author: {{author|wikilink}}
published: {{published}}
created: {{date}}
description: {{description}}
tags: {{tags}}
---
{{content}}`;

/** What the options page saved: { vault: name or '' for the one used last, folder: path in the vault, tags: list, name: pattern, template }. */
export async function settings() {
	const { vault = '', folder = 'Clippings', tags = ['clippings'], name = NAME, template = TEMPLATE } = await chrome.storage.local.get(['vault', 'folder', 'tags', 'name', 'template']);
	return { vault, folder, tags, name, template };
}

/** Dataview, another plugin, runs such code. As plain code it can still be read. host/template.blood does the same. */
const harmlessCode = (text) => text.replace(/(```|~~~)[ \t]*dataviewjs/g, '$1js')
	// The start of a fence, of code in a line and of <code> in a table. With ${} a formula that follows a piece of code looks as before.
	.replace(/((?:```[^\n`]*\n|~~~[^\n~]*\n)[\s>]*|[`>]\s*(?:&[#\w]+;\s*)*)\$=/g, (_, before) => `${before}\${}=`);

/** The fields of clip.js as a finished note { title, text }, with the look of the options. */
export const toNote = async (fields) => fillIn(fields, await settings());

/**
 * The same with any look { name, tags, template }. Fails if there is a mistake in it. The usual one is made here: that is
 * faster than with the code of the host, and gives the same.
 */
export async function fillIn(fields, { name, tags, template }) {
	if (name !== NAME || template !== TEMPLATE) {
		const { why, ...note } = await inTime(fill, { fields, name, tags, template }, await load());
		if (why) throw new Error(why);
		return note;
	}
	const today = new Date();
	// Templater, a plugin of Obsidian, can run <% … %> in every new note. knips cannot see here whether it does.
	const harmless = (text = '') => text.replaceAll('<%', '<\\%');
	// The template of the host can have such a line in code of its own, so there it must not start with "$=" either.
	// In <code> there are too many ways to write the sign.
	const harmlessLine = (text) => {
		const line = harmlessCode(oneLine(text)).replace(/^\$=/, '${}=');
		return /[=&]/.test(line) ? line.replace(/<(?=code)/gi, '<\\') : line;
	};
	const [title, url, published, description] = ['title', 'url', 'published', 'description'].map((name) => harmlessLine(harmless(fields[name])));
	const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
	const line = (name, text) => (text ? `${name}: ${text}` : `${name}:`);
	const quoted = (text) => text && JSON.stringify(text);
	const authors = oneLine(fields.author).split(', ').map((name) => harmless(harmlessLine(name.replace(/[[\]|#^]/g, '')))).filter(Boolean);
	const text = [
		'---',
		line('title', quoted(title)),
		line('source', quoted(url)),
		'author:', ...authors.map((name) => `  - ${JSON.stringify(`[[${name}]]`)}`),
		line('published', /^\d{4}-\d\d-\d\d$/.test(published) ? published : quoted(published)),
		line('created', day),
		line('description', quoted(description)),
		'tags:', ...tags.map((tag) => `  - ${JSON.stringify(tag)}`),
		'---',
		harmlessCode(harmless(fields.content)),
	].join('\n');
	return { title, text };
}

/** The same letters in one form and only usual blanks. Otherwise Obsidian does not find the folder it just made. */
export const oneForm = (text) => text.normalize('NFC').replace(/\s/g, ' ');

/** A name that every system takes and that Obsidian can link to. Nothing may be left of it. */
function safe(text) {
	const name = oneForm(text).replace(/[\\/:*?"<>|#^[\]\0-\x1f\x7f-\x9f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/^[. ]+/, '');
	let short = [...name].slice(0, 100).join('');
	// Linux takes 255 bytes. Chinese signs have three each, and " 1.md" has to fit too.
	while (new TextEncoder().encode(short).length > 240) short = [...short].slice(0, -1).join('');
	return short.trim();
}

/** A folder in the vault, each part made safe like a file name. Without a usable part it is '', the top of the vault. */
export const safeFolder = (path) => path.split('/').map((name) => safe(name).replace(/[. ]+$/, '')).filter(Boolean).join('/');

/** Runs in the page. Goes around handlers of the page, which could change what is copied. */
export function copy(text) {
	let ran = false; // A page can hold the event back, and the browser would still say yes.
	const put = (event) => {
		ran = true;
		event.stopImmediatePropagation();
		event.preventDefault();
		event.clipboardData.setData('text/plain', text);
	};
	addEventListener('copy', put, true);
	try { return document.execCommand('copy') && ran; } finally { removeEventListener('copy', put, true); }
}

/** Runs in the page or in the preview. The link never is in the page, so the page cannot see or stop the click on it. */
export function download(name, text) {
	// Some websites, such as raw.githubusercontent.com, shut their pages in. There the browser drops a download without a word.
	if (self.origin === 'null' && location.protocol !== 'file:') return false;
	const link = document.createElementNS('http://www.w3.org/1999/xhtml', 'a');
	link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
	link.download = name;
	link.click();
	// The browser may first ask where to put it.
	setTimeout(() => URL.revokeObjectURL(link.href), 600_000);
	return true;
}

/** The address goes to Obsidian as one argument of a command, for which Linux has a limit of 128 KB. */
const MAX_ADDRESS = 100_000;

/** Sends the tab to Obsidian. Without Obsidian on the computer Firefox shows an error in place of the page. Brings the page back then. */
async function openInFirefox(tabId, url, address) {
	// The error loads once. More means that the user followed a link, and that page stays.
	let loads = 0;
	const count = (id, { status }) => { if (id === tabId && status === 'loading') loads++; };
	chrome.tabs.onUpdated.addListener(count);
	try {
		await chrome.tabs.update(tabId, { url });
		await checkPage(tabId, address, () => loads > 1);
	} finally {
		chrome.tabs.onUpdated.removeListener(count);
	}
}

async function checkPage(tabId, address, movedOn) {
	const wait = () => new Promise((resolve) => { setTimeout(resolve, 500); });
	await wait();
	const there = await chrome.scripting.executeScript({ target: { tabId }, func: () => true }).catch(() => []);
	// Firefox tells no address if the user had left the page even before.
	if (there.length || !address || movedOn()) return;
	await chrome.tabs.update(tabId, { url: address });
	// A page that still loads would clear the badge with the reason.
	for (let i = 0; i < 20; i++) {
		await wait();
		if ((await chrome.tabs.get(tabId)).status === 'complete') break;
	}
	throw new Error('Obsidian did not open. Install it or start it once, then click again.');
}

/** Lets Obsidian save a note, { title, text } or a promise of it, in the vault of the settings and their folder or its own `folder`. */
export async function handOver(tabId, note) {
	// The browser answers while the page is still being read.
	const [{ title, text, folder: own }, { vault, folder }, { os }] = await Promise.all([note, settings(), chrome.runtime.getPlatformInfo()]);
	const name = safe(title) || 'Untitled';
	// With these ends Obsidian would not make a note of it.
	const file = [safeFolder(own ?? folder), /\.(?:canvas|base)$/i.test(name) ? `${name}.md` : name].filter(Boolean).join('/');
	let url = `obsidian://new?${vault && `vault=${encodeURIComponent(vault)}&`}file=${encodeURIComponent(file)}&content=`;
	// On Linux Obsidian often cannot read the clipboard. Windows takes only short addresses. Encoding makes no text shorter.
	const whole = os === 'linux' && url.length + text.length < MAX_ADDRESS ? url + encodeURIComponent(text) : '';
	if (whole && whole.length < MAX_ADDRESS) url = whole;
	else {
		const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: copy, args: [text] });
		if (!result) throw new Error('This note can only go to Obsidian through the clipboard, and the page or the browser blocked that. Right-click the knips icon and choose “Download as file”.');
		// Obsidian takes the clipboard instead of this text. If that is empty, version 1.16 makes an empty note.
		url = `${url}${encodeURIComponent('Obsidian could not read the clipboard. The note is still there: paste it here.')}&clipboard`;
	}
	if (chrome.runtime.getURL('').startsWith('moz-')) await openInFirefox(tabId, url, (await chrome.tabs.get(tabId)).url);
	else await chrome.tabs.update(tabId, { url });
	return { message: url.endsWith('&clipboard') ? `${file}\nIf the note is empty, paste it there.` : file };
}
