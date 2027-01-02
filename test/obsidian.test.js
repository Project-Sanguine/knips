// The way without the host program: the same note, handed to Obsidian.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NAME, TEMPLATE, alone, fillIn, handOver, ruled, safeFolder, toNote } from '../extension/obsidian.js';
import { clip, extract } from '../extension/common.js';

const FIELDS = { title: 'A "b": c\n---\nd', url: 'https://a.test/x?a=1', author: 'Ada [L], , Bob', published: '2026-03-01', description: 'One\u0085 two \\ ü', content: 'Text\n\n```dataviewjs\nx\n```\n~~~ dataviewjs\ny\n~~~\n`$= a` `x` $=5$\n```\n$= b\n```\n<td><code>$= c</code><code>&#10; $= d</code>' };

const HOST = path.resolve(import.meta.dirname, '../build/knips-host');
const READER = fs.readFileSync(new URL('../build/reader.wasm', import.meta.url));

/** The note that the host makes of these fields, with a look { name, tags, template } if there is one. */
function fromHost(home, fields, look) {
	const json = Buffer.from(JSON.stringify({ v: 4, fields, look, save: false }));
	const size = Buffer.alloc(4);
	size.writeUInt32LE(json.length);
	const { stdout } = spawnSync(HOST, { input: Buffer.concat([size, json]), env: { HOME: home } });
	const { title = '', text = '', message } = JSON.parse(stdout.subarray(4));
	return message ? { message } : { title, text };
}

test('the note is the same as from the host, with its default template and with any other', async () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-same-'));
	const { fetch } = globalThis;
	globalThis.fetch = async () => new Response(READER, { headers: { 'content-type': 'application/wasm' } });
	try {
		fs.mkdirSync(path.join(home, '.config/knips'), { recursive: true });
		fs.writeFileSync(path.join(home, '.config/knips/config'), 'folder = ~/.config\n');
		assert.equal(TEMPLATE, spawnSync(HOST, ['--template'], { encoding: 'utf8' }).stdout);
		const all = [FIELDS, { ...FIELDS, title: 'x', author: '', published: 'Episode 3', description: '' }, { ...FIELDS, title: '$= a', author: 'A `[$= b`, $= c', published: '`$= d`', description: 'e `$= f`' }];
		for (const fields of all) {
			store('linux');
			assert.deepEqual(await toNote(fields), fromHost(home, fields));
			for (const look of [
				{ name: '{{date}} {{title|upper}}', tags: ['a', 'b/c'], template: '---\nlink: {{url}}\nby: [{{author}}, me]\nseen: {{date|date:"D MMMM YYYY"}}\ntags: {{tags}}\n---\n# {{title}}\n\n{{content}}\n\n{{words}} {{domain}}' },
				{ name: '{{title}}', tags: [], template: '' },
				{ name: 'ü 😀 {{site}}', tags: [], template: TEMPLATE },
			]) {
				store('linux', true, look);
				assert.deepEqual(await toNote(fields), fromHost(home, fields, look));
			}
		}
		const wrong = { name: '{{titel}}', tags: [], template: '{{content}}' };
		await assert.rejects(fillIn(FIELDS, wrong), { message: fromHost(home, FIELDS, wrong).message });
		// Here nobody can see whether Templater is on. The commands of the user stay.
		const { text } = await fillIn({ ...FIELDS, title: '<% a %>', content: '<%* b %>' }, { name: NAME, tags: [], template: '<% mine %> {{title}}\n<{{title}}\n{{content}}' });
		assert.equal(text, '<% mine %> <\\% a %>\n<<\\% a %>\n<\\%* b %>');
		await assert.rejects(async () => fillIn(FIELDS, { name: NAME, tags: [], template: '<%* let t = "{{title}}" %>' }), /cannot stand in a command/);
	} finally {
		globalThis.fetch = fetch;
		fs.rmSync(home, { recursive: true });
	}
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
	assert.deepEqual(await clip(1), { message: 'Clippings/A b c --- d' });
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
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /browser blocked that/);
	// In a window of knips the page gets no chance to change it.
	const seen = store('win');
	const { navigator } = globalThis;
	globalThis.document = {};
	Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (text) => { seen.own = text; } } }, configurable: true });
	try { await handOver(1, { title: 'x', text: 'short' }); } finally {
		delete globalThis.document;
		Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
	}
	assert.deepEqual([seen.own, seen.clipboard], ['short', null]);
	assert.ok(seen.url.searchParams.has('clipboard'));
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

test('rules apply to a website, its subdomains and paths, as in host/config_tests.blood', async () => {
	const rules = [
		{ sites: ['x.com', 'twitter.com'], folder: 'Posts', tags: ['x', 'post'] },
		{ sites: ['github.com/anomalyco'], folder: 'Code', tags: [] },
		{ sites: ['gist.github.com', 'bücher.example/äpfel'], folder: '', tags: ['web', 'gist'] },
		{ sites: ['mobile.x.com'], folder: 'Phone', tags: ['x'] },
	];
	for (const [url, folder, tags] of [
		['https://example.com/x.com', undefined, []],
		['https://mobile.x.com/a/status/1', 'Phone', ['x', 'post', 'x']],
		['https://www.twitter.com', 'Posts', ['x', 'post']],
		['https://notx.com/', undefined, []],
		['https://github.com/Anomalyco/blood?tab=x', 'Code', []],
		['https://github.com/anomalyco', 'Code', []],
		['https://github.com/anomalyco2/x', undefined, []],
		['http://user@GIST.github.com:80/a', undefined, ['web', 'gist']],
		['https://www.bücher.example/Äpfel/1', undefined, ['web', 'gist']],
		['file:///home/x.com/a.html', undefined, []],
	]) assert.deepEqual(ruled(rules, url), { folder, tags }, url);

	// The folder of a rule takes the place of the usual one, and its tags are added once.
	const seen = store('linux', true, { tags: ['web'], rules: [{ sites: ['a.test'], folder: 'Videos', tags: ['web', 'video'] }] });
	await clip(1);
	assert.equal(seen.url.searchParams.get('file'), 'Videos/A b c --- d');
	assert.match(seen.url.searchParams.get('content'), /\ntags:\n  - "web"\n  - "video"\n---\n/);
	store('linux', true, { rules: [{ sites: ['a.test'], folder: '', tags: ['video'] }] });
	assert.equal('folder' in await toNote(FIELDS), false);
});

test('text can go to the end of a note that is there, without its properties', async () => {
	const note = { title: 'A [b] `c`\\', text: (await (store('linux'), toNote(FIELDS))).text, url: 'https://a.test/x_(y)?a=<1>' };
	const heading = '## [A \\[b\\] \\`c\\`\\\\](https://a.test/x_%28y%29?a=%3c1%3e)\n\n';
	for (const [saved, add, start, message] of [
		[{}, '', 'obsidian://daily?append&content=', 'daily note'],
		[{ vault: 'Müll & Co' }, 'Lists/To read', 'obsidian://new?vault=M%C3%BCll%20%26%20Co&file=Lists%2FTo%20read&append&content=', 'Lists/To read'],
		[{}, 'plan.canvas', 'obsidian://new?file=plan.canvas.md&append&content=', 'plan.canvas.md'],
	]) {
		const seen = store('linux', true, saved);
		assert.deepEqual(await handOver(1, note, add), { message });
		assert.ok(seen.url.href.startsWith(start), seen.url.href);
		const text = seen.url.searchParams.get('content');
		assert.ok(text.startsWith(`${heading}Text\n\n`), text);
	}
	// Only the properties go, and a line across the page stays. Without properties it is the whole text.
	for (const [text, left] of [['---\n---\nOne\n\n---\n\nTwo\n', 'One\n\n---\n\nTwo'], ['One\n---\nTwo\n---\n', 'One\n---\nTwo\n---'], ['---\na: 1\n---', ''], ['', '']]) {
		const seen = store('win');
		assert.match((await handOver(1, { title: '', text, url: 'https://a.test/' }, '')).message, /^daily note\nIf the text is missing/);
		assert.equal(seen.clipboard, `## [Untitled](https://a.test/)\n\n${left}`);
		assert.ok(seen.url.href.startsWith('obsidian://daily?append&content=') && seen.url.href.endsWith('&clipboard'));
	}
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
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /Obsidian did not open/);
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
	await assert.rejects(handOver(1, { title: 'x', text: 'x' }), /Obsidian did not open/);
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
