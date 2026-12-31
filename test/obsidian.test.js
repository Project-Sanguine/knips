// The way without the host program: the same note, handed to Obsidian.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { alone, handOver, safeFolder, toNote } from '../extension/obsidian.js';
import { clip, extract } from '../extension/common.js';

const FIELDS = { title: 'A "b": c\n---\nd', url: 'https://a.test/x?a=1', author: 'Ada [L], , Bob', published: '2026-03-01', description: 'One\u0085 two \\ ü', content: 'Text\n\n```dataviewjs\nx\n```\n~~~ dataviewjs\ny\n~~~\n`$= a` `x` $=5$\n```\n$= b\n```\n<td><code>$= c</code><code>&#10; $= d</code>' };

test('the note is the same as from the host with its default template', async () => {
	store('linux');
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-same-'));
	try {
		fs.mkdirSync(path.join(home, '.config/knips'), { recursive: true });
		fs.writeFileSync(path.join(home, '.config/knips/config'), 'folder = ~/.config\n');
		for (const fields of [FIELDS, { ...FIELDS, title: 'x', author: '', published: 'Episode 3', description: '' }, { ...FIELDS, title: '$= a', author: 'A `[$= b`, $= c', published: '`$= d`', description: 'e `$= f`' }]) {
			const json = Buffer.from(JSON.stringify({ v: 1, fields, save: false }));
			const size = Buffer.alloc(4);
			size.writeUInt32LE(json.length);
			const { stdout } = spawnSync(path.resolve(import.meta.dirname, '../build/knips-host'), { input: Buffer.concat([size, json]), env: { HOME: home } });
			const { title, text } = JSON.parse(stdout.subarray(4));
			assert.deepEqual(await toNote(fields), { title, text });
		}
	} finally { fs.rmSync(home, { recursive: true }); }
});

/** A browser with the version from the store. */
function store(os, copied = true, saved = {}) {
	const seen = { clipboard: null, url: null };
	globalThis.chrome = {
		runtime: { getPlatformInfo: async () => ({ os }), getURL: () => 'data:,' }, // No reader, so clip.js has to do it.
		storage: { local: { get: async () => saved } },
		tabs: {
			get: async () => ({ url: 'https://a.test/x', status: 'complete' }),
			update: async (id, { url }) => { seen.url = new URL(url); },
			onUpdated: { addListener() {}, removeListener() {} },
			onRemoved: { addListener() {}, removeListener() {} },
		},
		scripting: {
			executeScript: async ({ files, args }) => {
				if (args) [seen.clipboard] = args;
				return [{ result: files ? FIELDS : args ? copied : 1 }];
			},
		},
	};
	return seen;
}
afterEach(() => { delete globalThis.chrome; });

test('a click hands the note to Obsidian and leaves the clipboard alone where it can', async () => {
	const seen = store('linux');
	assert.equal(alone(), true);
	assert.deepEqual(await clip(1), { message: 'A b c --- d' });
	assert.equal(seen.url.searchParams.get('file'), 'Clippings/A b c --- d');
	assert.equal(seen.url.searchParams.get('content'), (await toNote(FIELDS)).text);
	assert.equal(seen.clipboard, null);
	assert.deepEqual(await extract(1), await toNote(FIELDS));
});

test('long notes and other systems go through the clipboard', async () => {
	for (const [os, text] of [['linux', 'ä'.repeat(50_000)], ['win', 'short']]) {
		const seen = store(os);
		await handOver(1, { title: '../..\u202e', text });
		assert.equal(seen.clipboard, text);
		assert.ok(seen.url.searchParams.has('clipboard') && seen.url.href.length < 400);
		assert.equal(seen.url.searchParams.get('file'), 'Clippings/Untitled');
	}
	store('win', false);
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /did not let knips copy/);
});

test('the note goes to the vault and folder of the settings, with their tags', async () => {
	for (const [saved, start] of [
		[{ vault: 'Müll & Co', folder: 'Web/To read' }, 'obsidian://new?vault=M%C3%BCll%20%26%20Co&file=Web%2FTo%20read%2FHello&content='],
		[{ vault: '', folder: '' }, 'obsidian://new?file=Hello&content='],
		[{}, 'obsidian://new?file=Clippings%2FHello&content='],
	]) {
		const seen = store('linux', true, saved);
		await handOver(1, { title: 'Hello', text: 'x' });
		assert.equal(seen.url.href, `${start}x`);
	}
	store('linux', true, { tags: ['web', 'to/read'] });
	assert.match((await toNote(FIELDS)).text, /\ntags:\n  - "web"\n  - "to\/read"\n---\n/);
	store('linux', true, { tags: [] });
	assert.match((await toNote(FIELDS)).text, /\ntags:\n---\n/);
});

test('names stay short enough for Linux and are notes for Obsidian', async () => {
	for (const [title, file] of [['漢'.repeat(95), '漢'.repeat(80)], ['ä'.repeat(100), 'ä'.repeat(100)], ['plan.canvas', 'plan.canvas.md'], ['Board.BASE', 'Board.BASE.md'], ['README.md', 'README.md'], ['Bu\u0308cher\u00a0x', 'B\u00fccher x']]) {
		const seen = store('linux');
		await handOver(1, { title, text: 'x' });
		assert.equal(seen.url.searchParams.get('file'), `Clippings/${file}`);
	}
});

test('Firefox without Obsidian: the page comes back and the reason is named', async () => {
	const seen = store('linux');
	const urls = [];
	chrome.runtime.getURL = () => 'moz-extension://x/';
	chrome.tabs.update = async (id, { url }) => { urls.push(url); };
	await handOver(1, { title: 'x', text: 'x' });
	assert.equal(urls.length, 1);
	chrome.scripting.executeScript = async () => { throw new Error('Missing host permission for the tab'); };
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /Is Obsidian installed/);
	assert.equal(urls[2], 'https://a.test/x');
	assert.equal(seen.clipboard, null);
});

test('Firefox: whoever follows a link right after the click stays there', async () => {
	store('linux');
	const urls = [];
	let changed;
	let loads = [1, 1, 2];
	chrome.runtime.getURL = () => 'moz-extension://x/';
	chrome.tabs.onUpdated.addListener = (f) => { changed = f; };
	chrome.tabs.update = async (id, { url }) => { urls.push(url); for (const tab of loads) changed(tab, { status: 'loading' }); };
	chrome.scripting.executeScript = async () => { throw new Error('Missing host permission for the tab'); };
	await handOver(1, { title: 'x', text: 'x' });
	assert.equal(urls.length, 1);
	loads = [1, 2];
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /Is Obsidian installed/);
	urls.length = 0;
	chrome.tabs.get = async () => ({ status: 'complete' });
	await handOver(1, { title: 'x', text: 'x' });
	assert.equal(urls.length, 1, 'left before the note was ready');
});

test('a folder cannot leave the vault or be hidden', () => {
	for (const [path, folder] of [['../../etc', 'etc'], ['a/../b', 'a/b'], ['/a//b/', 'a/b'], ['.obsidian/ .x', 'obsidian/x'], ['C:\\a|b', 'Cab'], ['etc../a. ', 'etc/a'], ['Bu\u0308cher', 'B\u00fccher'], ['To\u00a0read', 'To read'], [' . / .. ', ''], ['', '']]) {
		assert.equal(safeFolder(path), folder);
	}
});

test('no text of a page becomes a command of Templater', async () => {
	store('linux');
	const bad = '<% a %> <%* b %>';
	const { text } = await toNote({ title: bad, url: `https://a.test/${bad}`, author: `${bad}, <[% c %>, <#% d %>, <|% e %>, <^]% f %>`, published: bad, description: bad, content: `${bad}\n\`\`\`\n${bad}\n\`\`\`` });
	assert.ok(!text.includes('<%'), text);
});
