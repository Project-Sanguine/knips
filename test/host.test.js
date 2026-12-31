// Drives the real host program the way the browser does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';

const host = path.resolve(import.meta.dirname, '../build/knips-host');
let home, vault;
const SETTINGS = '# Where notes go\nfolder = ~/My Vault\n';

const configure = (text) => fs.writeFileSync(path.join(home, '.config/knips/config'), text);

before(() => {
	home = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-'));
	vault = path.join(home, 'My Vault');
	fs.mkdirSync(vault);
	fs.mkdirSync(path.join(home, '.config/knips'), { recursive: true });
	configure(SETTINGS);
});
after(() => fs.rmSync(home, { recursive: true }));

/** Sends one message in small pieces and never closes stdin, like the browser. Returns all replies. */
function sendAll(message, step = 65536, { env = {}, limit = 5000 } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(host, ['chrome-extension://test/'], { env: { HOME: home, ...env } });
		const json = Buffer.from(JSON.stringify(message));
		const size = Buffer.alloc(4);
		size.writeUInt32LE(json.length);
		const data = Buffer.concat([size, json]);
		for (let i = 0; i < data.length; i += step) child.stdin.write(data.subarray(i, i + step));
		const timer = setTimeout(() => (child.kill(), reject(new Error('host waits for the end of stdin'))), limit);
		const out = [];
		child.stdout.on('data', (part) => out.push(part));
		child.on('close', (code) => {
			clearTimeout(timer);
			assert.equal(code, 0);
			const replies = [];
			for (let data = Buffer.concat(out); data.length; data = data.subarray(4 + data.readUInt32LE(0))) replies.push(JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0))));
			resolve(replies);
		});
	});
}

async function send(message, step, more) {
	const replies = await sendAll(message, step, more);
	assert.equal(replies.length, 1);
	return replies[0];
}

test('saves the exact text while stdin stays open', async () => {
	const text = '---\ntitle: "Öl 🩸"\n---\nline\t"x" \\ \u2028 end';
	assert.deepEqual(await send({ title: 'Öl 🩸', text }, 3), {
		ok: true,
		message: 'Öl 🩸.md',
		path: path.join(vault, 'Öl 🩸.md'),
		v: 4,
		slow: false,
		more: false,
	});
	assert.equal(fs.readFileSync(path.join(vault, 'Öl 🩸.md'), 'utf8'), text);
});

test('saves 20 MB', async () => {
	const text = 'ä"\n'.repeat(5_000_000);
	assert.equal((await send({ title: 'größer', text })).ok, true);
	assert.equal(fs.readFileSync(path.join(vault, 'größer.md'), 'utf8'), text);
});

test('twenty clips with one title at once give twenty notes', async () => {
	const texts = Array.from({ length: 20 }, (_, i) => `Text ${i}`);
	const replies = await Promise.all(texts.map((text) => send({ title: 'same', text })));
	const saved = replies.map((r) => fs.readFileSync(path.join(vault, r.message), 'utf8'));
	assert.deepEqual(saved, texts);
	assert.equal(new Set(replies.map((r) => r.message)).size, 20);
});

test('stays in the folder and leaves no temporary files', async () => {
	const { message } = await send({ title: '../../../outside', text: 'x', folder: '/tmp', path: '/tmp/x' });
	assert.equal(message, 'outside.md');
	assert.deepEqual(fs.readdirSync(vault).filter((name) => name.startsWith('.')), []);
	assert.deepEqual(fs.readdirSync(home).sort(), ['.config', 'My Vault']);
});

test('does not write through an existing link', async () => {
	fs.writeFileSync(path.join(home, 'secret'), 'old');
	fs.symlinkSync(path.join(home, 'secret'), path.join(vault, 'link.md'));
	assert.equal((await send({ title: 'link', text: 'new' })).message, 'link 1.md');
	assert.equal(fs.readFileSync(path.join(home, 'secret'), 'utf8'), 'old');
});

/** A page as extension/page.js collects it. */
const page = (body, more = {}) => {
	const html = `<html lang="en"><head><title>Small test</title><meta name="author" content="Ada Lovelace"></head><body>${body}</body></html>`;
	const count = html.match(/<[a-z]/g).length;
	return { v: 1, url: 'https://example.com/a/b', base: 'https://example.com/a/b', title: 'Small test', html, count, sizes: [], styles: [], shadows: [], quirks: false, ...more };
};
const LONG = 'A sentence that is long enough to count as content and not as something beside it. '.repeat(4).trim();
const ARTICLE = `<nav><a href="/">Home</a></nav><article><p>${LONG}</p><ul><li>A point that is a whole sentence.</li><li>Another point, a whole sentence too.</li></ul><p>With <b>bold</b> and <a href="../target">link</a>. ${LONG}</p></article>`;
const today = new Date().toLocaleDateString('sv');
const NOTE = `---
title: "Small test"
source: "https://example.com/a/b"
author:
  - "[[Ada Lovelace]]"
published:
created: ${today}
description:
tags:
  - "clippings"
---
${LONG}

- A point that is a whole sentence.
- Another point, a whole sentence too.

With **bold** and [link](https://example.com/target). ${LONG}`;

test('makes the note from a page and saves it', async () => {
	const reply = await send({ page: page(ARTICLE), save: true });
	assert.deepEqual(reply, { ok: true, message: 'Small test.md', path: path.join(vault, 'Small test.md'), v: 4, slow: false, more: false });
	assert.equal(fs.readFileSync(reply.path, 'utf8'), NOTE);
});

test('a page with hundreds of names of its own does not end the program', async () => {
	const names = Array.from({ length: 300 }, (_, i) => `<b data-own${i}="1">w</b>`).join('');
	const html = '<x-last>Inside the component.</x-last>';
	const body = `<article><p>${LONG}</p><x-box></x-box><p>${LONG}</p><p>${names}</p></article>`;
	const whole = page(body);
	const at = whole.html.slice(0, whole.html.indexOf('<x-box>')).match(/<[a-z]/g).length;
	const reply = await send({ page: { ...whole, count: whole.count, shadows: [{ at, html }] }, save: false });
	assert.match(reply.text ?? '', /Inside the component\./, reply.message);
});

test('takes code, formulas, footnotes and callouts', async () => {
	const body = `<article><p>${LONG}<sup><a href="#fn1" id="fnref1">1</a></sup></p><pre><code class="language-js">let x = 1;</code></pre><p>It holds that <math><msup><mi>x</mi><mn>2</mn></msup></math>. ${LONG}</p><div class="callout" data-callout="tip"><div class="callout-title"><div class="callout-title-inner">Tip</div></div><div class="callout-content"><p>A hint.</p></div></div><ol class="footnotes-list"><li id="fn1"><p>The note.</p></li></ol></article>`;
	const reply = await send({ page: page(body), save: false });
	assert.equal(reply.ok, true, reply.message);
	for (const part of ['[^1]', '```js\nlet x = 1;\n```', '$x^{2}$', '> [!tip] Tip\n> A hint.', '[^1]: The note.']) assert.ok(reply.text.includes(part), `${part} is missing in ${reply.text}`);
});

test('a long coloured listing is quick', async () => {
	const lines = Array.from({ length: 2000 }, (_, i) => `<span class="line"><span>let</span> <span>x${i}</span> <span>=</span> <span>${i}</span></span>`).join('\n');
	const html = ARTICLE.replace('</article>', `<pre><code class="language-js">${lines}</code></pre></article>`);
	assert.notEqual(html, ARTICLE);
	const start = performance.now();
	const { text, message } = await send({ v: 4, page: page(html), save: false });
	const took = performance.now() - start;
	assert.ok(text?.includes('let x0 = 0\nlet x1 = 1\n') && text.includes('let x1999 = 1999'), message);
	assert.ok(took < 2000, `${took} ms`);
});

test('reads posts and threads by the rules of their site', async () => {
	const tweet = (id, handle, text) => `<div data-testid="cellInnerDiv"><article data-testid="tweet"><div data-testid="User-Name"><a href="/${handle}"><span>${handle.toUpperCase()}</span></a><a href="/${handle}"><span>@${handle}</span></a><a href="/${handle}/status/${id}"><time datetime="2026-01-02T03:04:05.000Z">Jan 2</time></a></div><div data-testid="tweetText">${text}</div></article></div>`;
	const comment = (id, indent, user, text) => `<tr class="athing comtr" id="${id}"><td><table><tbody><tr><td class="ind"><img src="s.gif" width="${indent}"></td><td class="default"><a href="user?id=${user}" class="hnuser">${user}</a> <span class="age" title="2025-01-01T10:00:00"><a href="item?id=${id}">x</a></span><div class="commtext c00">${text}</div></td></tr></tbody></table></td></tr>`;
	const cases = [
		['https://x.com/ada/status/1', `<main>${tweet(1, 'ada', 'First post')}${tweet(2, 'ada', 'Second post')}${tweet(3, 'bob', 'Reply by others')}</main>`, ['First post', 'Second post'], ['Reply by others']],
		['https://news.ycombinator.com/item?id=1', `<table class="fatitem"><tbody><tr class="athing submission" id="1"><td class="title"><span class="titleline"><a href="https://x.org/">Title</a></span></td></tr></tbody></table><table class="comment-tree"><tbody>${comment(5, 0, 'eva', 'Above')}${comment(6, 40, 'kim', 'Below')}</tbody></table>`, ['## Comments', '> **eva** · [2025-01-01]', '> > Below'], []],
		['https://forum.example.org/t/topic/42', `<meta name="generator" content="Discourse 3.5"><h1 data-topic-id="42">A topic</h1><article class="topic-post"><div class="names"><a data-user-card="op" href="/u/op">Op</a></div><div class="cooked"><p>Question</p></div></article><article class="topic-post"><div class="names"><a data-user-card="bob" href="/u/bob">Bob</a></div><a class="post-date" href="/t/topic/42/2"><span class="relative-date" data-time="1700086400000">Nov</span></a><div class="cooked"><p>Answer</p></div></article>`, ['Question', '## Comments', '2023-11-15', '> Answer'], []],
		['https://lwn.net/Articles/1/', `<div class="PageHeadline"><h1>Title</h1></div><div class="ArticleText"><main><div class="Byline">[Posted November 5, 2025 by corbet]</div><p>News.</p><a name="Comments"></a><details class="CommentBox" open=""><summary><h3 class="CommentTitle">Above</h3><p class="CommentPoster">Posted Nov 5, 2025 14:55 UTC (Wed) by <b>anna</b> [<a href="/Articles/2/">Link</a>]</p></summary><div class="FormattedComment">Hello</div></details></main></div>`, ['News.', '## Comments', '**anna**', '> Hello'], ['Reply']],
		['https://bsky.app/profile/a.com/post/1', `<div data-testid="postThreadScreen"><div data-testid="postThreadItem-by-a.com"><div></div><a href="/profile/a.com">Ada</a><a href="/profile/a.com/post/1" aria-label="March 27, 2026 at 8:35 AM">1h</a><div data-word-wrap="1">First post</div></div><div data-testid="postThreadItem-by-b.com"><div></div><a href="/profile/b.com">Bob</a><a href="/profile/b.com/post/2" aria-label="March 27, 2026 at 8:35 AM">1h</a><div data-word-wrap="1">Answer</div></div></div>`, ['First post', '## Comments', '> Answer'], []],
		['https://medium.com/@a/story-1', `<nav>Menu</nav><article class="meteredContent"><h1 data-testid="storyTitle">Story</h1><p>Member-only story</p><button data-testid="headerClapButton">Clap</button><p>${LONG}</p><p>Second paragraph.</p></article>`, [LONG, 'Second paragraph.'], ['Member-only', 'Clap', 'Menu']],
		['https://www.reddit.com/r/test/comments/abc/title/', `<h1>Title</h1><shreddit-post author="op" score="42" permalink="/r/test/comments/abc/title/"><div slot="text-body"><p>Question</p></div></shreddit-post><shreddit-comment author="one" depth="0" score="10" permalink="/r/test/comments/abc/c0/" created="2025-01-15T11:00:00.123000+0000"><div slot="comment"><p>Good</p></div></shreddit-comment><shreddit-comment author="two" depth="1" score="3" permalink="/r/test/comments/abc/c1/" created="2025-01-15T11:00:00.123000+0000"><div slot="comment"><p>Yes</p></div></shreddit-comment>`, ['Question', '## Comments', '**one**', '10 points', '> > Yes'], []],
		['https://ada.substack.com/p/x', `<nav>Menu</nav><div class="body markup"><p>Hello <strong>world</strong>.</p></div>`, ['Hello **world**.'], ['Menu']],
	];
	for (const [url, body, there, gone] of cases) {
		const reply = await send({ page: page(body, { url, base: url }), save: false });
		assert.equal(reply.ok, true, `${url}: ${reply.message}`);
		for (const part of there) assert.ok(reply.text.includes(part), `${part} is missing in ${reply.text}`);
		for (const part of gone) assert.ok(!reply.text.includes(part), `${part} should not be in ${reply.text}`);
	}
});

test('refuses a page if a rule needs a script that was left out', async () => {
	const ask = (attribute) => send({ page: page(`${ARTICLE}<script type="application/ld+json"${attribute}>{"@type":"Article","author":{"name":"Ada"}}</script>`), save: false });
	assert.equal((await ask('')).ok, true);
	const reply = await ask(' data-knips-cut=""');
	assert.equal(reply.ok, false);
	assert.match(reply.message, /left out/);
});

test('prepares components, streamed content and page data', async () => {
	const longer = `The start of the page. ${'One more sentence from the data of the page. '.repeat(30)}`;
	const data = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Article', articleBody: longer }).replace('The start', '\\u0054he start')}</script>`;
	const shadow = { at: 6, html: '<style>p{}</style><p>From the component.</p>' };
	const cases = [
		// The article is element 5, after html, head, title, meta and body.
		[`<article><x-box>Fallback</x-box><p>${LONG}</p></article>`, { shadows: [shadow] }, ['From the component.', LONG], ['Fallback']],
		[`<article><p>${LONG}</p><p>${LONG}</p><p>Only wide</p></article>`, { styles: [{ at: 8, css: 'display:none' }] }, [LONG], ['Only wide']],
		[`<article><p>${LONG}</p><!--$?--><template id="B:0"></template><p>Loading</p><!--/$--><p>${LONG}</p></article><div hidden="" id="S:0"><p>Sent later, a whole sentence.</p></div><script>$RC("B:0","S:0")</script>`, {}, ['Sent later, a whole sentence.'], ['Loading']],
		[`<article><p onclick="x()">${LONG}</p><p><a href="javascript:x()">Button</a> <a href="/good">Good</a></p></article>`, {}, ['[Good](https://example.com/good)'], ['javascript', 'onclick']],
		[`<article><p title="Foto " für="" 日本="" männer"="">${LONG}</p></article>`, {}, [LONG], []],
		[`<article><p>Short.</p></article>${data}`, {}, [longer.trim()], []],
	];
	for (const [body, more, there, gone] of cases) {
		const reply = await send({ page: page(body, more), save: false });
		assert.equal(reply.ok, true, `${body.slice(0, 80)}: ${reply.message}`);
		for (const part of there) assert.ok(reply.text.includes(part), `${part} is missing in ${reply.text}`);
		for (const part of gone) assert.ok(!reply.text.includes(part), `${part} should not be in ${reply.text}`);
	}
});

test('sends the note back for the preview without saving', async () => {
	const before = fs.readdirSync(vault);
	assert.deepEqual(await send({ page: page(ARTICLE), save: false }), { ok: true, message: '', path: '', title: 'Small test', text: NOTE, known: path.join(vault, 'Small test.md'), v: 4, slow: false, more: false });
	assert.deepEqual(fs.readdirSync(vault), before);
});

test('saves nothing if clip.js has to make the note', async () => {
	const before = fs.readdirSync(vault);
	const cases = [
		page(`<article><p>${LONG}</p><svg><p>HTML in a drawing</p></svg></article>`),
		page(ARTICLE, { url: 'https://x.com/a/status/1' }),
		page(ARTICLE, { url: 'https://archiv.example/https://www.youtube.com/watch?v=1' }),
		page(ARTICLE, { url: 'https://archiv.example/x.com/a/status/1' }),
		page(`<article><x-box></x-box><p>Short.</p></article><script type="application/ld+json">{"@type":"Article","articleBody":"${LONG}"}</script>`, { shadows: [{ at: 6, html: '<p>More.</p>' }] }),
		page(ARTICLE, { count: 3 }),
		page(ARTICLE, { v: 4 }),
		page(''),
		{ v: 1 },
	];
	for (const p of cases) {
		const { ok, slow } = await send({ page: p, save: true, again: true });
		assert.deepEqual([ok, slow], [false, true]);
	}
	assert.deepEqual(fs.readdirSync(vault), before);
});

test('sends a long preview in parts the browser takes', async () => {
	const content = 'ä\u0001"\n'.repeat(200_000);
	const replies = await sendAll({ fields: { title: 'Long', url: 'https://example.com/long', content }, save: false });
	assert.ok(replies.length > 1);
	assert.ok(replies.every((reply) => JSON.stringify(reply).length < 2 ** 20));
	assert.deepEqual(replies.map((reply) => reply.more), replies.map((_, i) => i < replies.length - 1));
	assert.ok(replies.map((reply) => reply.text).join('').endsWith(`---\n${content}`));
});

test('finds an earlier note of the page and saves another copy only when told', async () => {
	const moved = path.join(vault, 'Moved.md');
	fs.renameSync(path.join(vault, 'Small test.md'), moved);
	const ask = (more, url) => send({ page: page(ARTICLE, url && { url }), save: true, ...more });
	const { ok, slow, known, message } = await ask();
	assert.deepEqual({ ok, slow, known, message }, { ok: false, slow: false, known: moved, message: 'Moved.md' });
	assert.equal((await ask({}, 'https://www.example.com/a/b/?utm_source=x#top')).known, moved);
	assert.equal((await ask({ again: true })).message, 'Small test.md');
	assert.equal((await ask({}, 'https://example.com/a/c')).message, 'Small test 1.md');
	const quote = { fields: { title: 'Quote', url: 'https://example.com/a/b', content: 'x', selected: true }, save: true };
	assert.equal((await send(quote)).message, 'Quote.md');
});

test('takes a note back into the trash, and only a note', async () => {
	const { path: saved } = await send({ title: 'Mistake', text: 'x' });
	assert.equal((await send({ undo: path.join(home, 'secret') })).ok, false);
	assert.equal((await send({ undo: saved })).ok, true);
	assert.ok(!fs.existsSync(saved));
	const trash = path.join(home, '.local/share/Trash');
	assert.equal(fs.readFileSync(path.join(trash, 'files/Mistake.md'), 'utf8'), 'x');
	assert.match(fs.readFileSync(path.join(trash, 'info/Mistake.md.trashinfo'), 'utf8'), /^\[Trash Info\]\nPath=.*\/My%20Vault\/Mistake\.md\nDeletionDate=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\n$/);
	assert.equal((await send({ undo: saved })).ok, false);
});

test('notes of a playlist share a folder, which goes with the last of them', async () => {
	const into = ['../My: list/1'];
	const folder = path.join(vault, 'My list1');
	const video = (n) => ({ fields: { title: `Video ${n}`, url: `https://www.youtube.com/watch?v=${n}`, content: 'x' }, save: true, into });
	const saved = [await send(video(1)), await send(video(2))].map((reply) => reply.path);
	assert.deepEqual(saved, [1, 2].map((n) => path.join(folder, `Video ${n}.md`)));
	// Also found if the video is opened from the playlist.
	assert.equal((await send({ fields: { url: 'https://www.youtube.com/watch?v=1&list=PL1&index=4' }, save: false })).known, saved[0]);
	assert.equal((await send({ undo: saved[0] })).ok, false);
	assert.equal((await send({ undo: saved[0], into })).ok, true);
	assert.ok(fs.existsSync(saved[1]));
	assert.equal((await send({ undo: saved[1], into })).ok, true);
	assert.ok(!fs.existsSync(folder));
	fs.renameSync(vault, `${vault} away`);
	assert.match((await send(video(3))).message, /There is no folder .*My Vault$/);
	fs.renameSync(`${vault} away`, vault);
});

test('undo leaves a folder that the user had before', async () => {
	const into = ['Mine', 'New'];
	fs.mkdirSync(path.join(vault, 'Mine'));
	const { path: saved, made } = await send({ title: 'A', text: 'x', into });
	assert.deepEqual(made, [path.join(vault, 'Mine/New')]);
	assert.equal((await send({ undo: saved, into, made })).ok, true);
	assert.deepEqual(fs.readdirSync(path.join(vault, 'Mine')), []);
	fs.rmdirSync(path.join(vault, 'Mine'));
});

test('a note that cannot be saved leaves no new folder behind', async (t) => {
	const shim = path.join(home, 'full');
	fs.writeFileSync(`${shim}.c`, '#include <errno.h>\nint fsync(int a) { errno = ENOSPC; return -1; }\nint fdatasync(int a) { errno = ENOSPC; return -1; }\n');
	try { execFileSync('clang', ['-shared', '-fPIC', '-o', `${shim}.so`, `${shim}.c`]); } catch { return t.skip('needs clang'); }
	fs.mkdirSync(path.join(vault, 'Mine'));
	const reply = await send({ title: 'A', text: 'x', into: ['Mine', 'New', 'Deep'] }, undefined, { env: { LD_PRELOAD: `${shim}.so` } });
	assert.deepEqual([reply.ok, reply.message.startsWith('Could not save in ')], [false, true], reply.message);
	assert.deepEqual(fs.readdirSync(path.join(vault, 'Mine')), []);
	fs.rmdirSync(path.join(vault, 'Mine'));
});

test('looking for an earlier note needs no working template', async () => {
	const { path: saved } = await send({ fields: { title: 'Earlier', url: 'https://example.com/earlier', content: 'x' }, save: true });
	configure(`${SETTINGS}[example.com]\ntemplate = missing\n`);
	try {
		assert.equal((await send({ find: 'https://example.com/earlier' })).known, saved);
		assert.deepEqual(await send({ find: 'https://example.com/never' }), { v: 4, ok: true, message: '', path: '', slow: false, more: false });
	} finally { configure(SETTINGS); }
	fs.rmSync(saved);
});

test('folders inside each other are made for pages and finished notes, and go when they are empty', async () => {
	const into = ['Import', '', '../x', '.', 'ü'.repeat(300)];
	const names = ['Import', 'x', 'Untitled', 'ü'.repeat(120)];
	const folder = path.join(vault, ...names);
	const one = await send({ title: 'One', text: 'x', url: 'https://example.com/one', into });
	const two = await send({ fields: { title: 'Two', url: 'https://example.com/two', content: 'x' }, save: true, into });
	assert.deepEqual([one.path, two.path], ['One.md', 'Two.md'].map((name) => path.join(folder, name)));
	const other = await send({ title: 'Other', text: 'x', into: ['Import'] });
	assert.equal(other.path, path.join(vault, 'Import/Other.md'));
	for (const wrong of [[], ['Import'], [...into, 'more']]) assert.equal((await send({ undo: one.path, into: wrong })).ok, false);
	assert.equal((await send({ undo: one.path, into })).ok, true);
	assert.ok(fs.existsSync(two.path));
	assert.equal((await send({ undo: two.path, into })).ok, true);
	assert.deepEqual(fs.readdirSync(path.join(vault, 'Import')), ['Other.md']);
	assert.equal((await send({ undo: other.path, into: ['Import'] })).ok, true);
	assert.ok(!fs.existsSync(path.join(vault, 'Import')));
	assert.equal((await send({ title: 'Usual', text: 'x', into: [] })).path, path.join(vault, 'Usual.md'));
});

test('eight folders inside each other are the most', async () => {
	const into = Array.from({ length: 9 }, (_, i) => `Level ${i}`);
	const { ok, slow, message } = await send({ title: 'Deep', text: 'x', into });
	assert.deepEqual([ok, slow], [false, false]);
	assert.match(message, /at most 8/);
	assert.ok(!fs.existsSync(path.join(vault, 'Level 0')));
	const eight = into.slice(1);
	const { path: saved } = await send({ title: 'Deep', text: 'x', into: eight });
	assert.equal(saved, path.join(vault, ...eight, 'Deep.md'));
	assert.equal((await send({ undo: saved, into: eight })).ok, true);
	assert.ok(!fs.existsSync(path.join(vault, 'Level 1')));
});

test('undo keeps the usual folder, even if it is empty then', async () => {
	const usual = path.join(home, 'Empty');
	fs.mkdirSync(path.join(usual, 'Site'), { recursive: true });
	configure('folder = ~/Empty\n[site.example]\nfolder = ~/Empty/Site\n');
	const first = await send({ title: 'A', text: 'x', into: ['Site', 'x'] });
	assert.equal((await send({ undo: first.path, into: ['Site', 'x'] })).ok, true);
	assert.deepEqual(fs.readdirSync(usual), ['Site']);
	assert.deepEqual(fs.readdirSync(path.join(usual, 'Site')), []);
	const second = await send({ title: 'B', text: 'x' });
	assert.equal((await send({ undo: second.path })).ok, true);
	assert.ok(fs.existsSync(usual));
	// If somebody deleted the folder, the note is simply gone.
	const third = await send({ title: 'C', text: 'x', into: ['Gone'] });
	fs.rmSync(path.join(usual, 'Gone'), { recursive: true });
	assert.match((await send({ undo: third.path, into: ['Gone'] })).message, /no longer there/);
	configure(SETTINGS);
});

test('a link in place of a folder is not followed, neither for saving nor for undo', async () => {
	const outside = path.join(home, 'outside');
	fs.mkdirSync(path.join(outside, 'sub'), { recursive: true });
	fs.writeFileSync(path.join(outside, 'mine.md'), 'mine');
	fs.symlinkSync(outside, path.join(vault, 'Linked'));
	fs.symlinkSync(path.join(home, 'nowhere'), path.join(vault, 'Broken'));
	fs.writeFileSync(path.join(vault, 'A file'), 'x');
	for (const name of ['Linked', 'Broken', 'A file']) {
		for (const into of [[name], [name, 'sub']]) {
			const { ok, message } = await send({ title: 'mine', text: 'x', into });
			assert.equal(ok, false);
			assert.match(message, /^This is a link or a file, not a folder: /);
		}
	}
	assert.equal((await send({ undo: path.join(vault, 'Linked/mine.md'), into: ['Linked'] })).ok, false);
	assert.deepEqual(fs.readdirSync(outside).sort(), ['mine.md', 'sub']);
	assert.ok(!fs.existsSync(path.join(home, 'nowhere')));
	assert.ok(fs.lstatSync(path.join(vault, 'Linked')).isSymbolicLink());
	for (const name of ['Linked', 'Broken', 'A file']) fs.unlinkSync(path.join(vault, name));
});

test('status removes temporary files of a crash after a day, and nothing else', async () => {
	const name = (hours) => `.knips-${BigInt(Date.now() - hours * 3_600_000) * 1_000_000n}.tmp`;
	const old = [name(25), name(24 * 400)];
	const stay = [name(23), name(-1), '.knips-1.tmp', '.knips-note.tmp', `${name(48)}.md`, `x${name(48)}`, '.other.tmp'];
	for (const file of [...old, ...stay]) fs.writeFileSync(path.join(vault, file), 'x');
	const folder = name(72);
	fs.mkdirSync(path.join(vault, folder));
	const link = name(96);
	fs.symlinkSync(path.join(home, 'secret'), path.join(vault, link));
	const before = fs.readdirSync(vault);
	assert.equal((await send({ status: true })).ok, true);
	assert.deepEqual(fs.readdirSync(vault), before.filter((file) => !old.includes(file)));
	for (const file of [...stay, folder, link]) fs.rmSync(path.join(vault, file), { recursive: true });
});

test('rules choose folder, template, name and tags by website', async () => {
	const recipes = path.join(home, 'Recipes');
	fs.mkdirSync(recipes);
	fs.mkdirSync(path.join(home, '.config/knips/templates'));
	fs.writeFileSync(path.join(home, '.config/knips/templates/recipe.md'), '---\ntags: {{tags}}\nfrom: "{{domain}}"\n---\n# {{title}}\n\n{{content}}\n');
	configure(`${SETTINGS}\n[cook.example]\nfolder = ~/Recipes\ntemplate = recipe\nname = {{title}} ({{domain}})\ntags = food\n`);
	const url = 'https://www.cook.example/soup';
	const { path: saved } = await send({ page: page(ARTICLE, { url, base: url }), save: true });
	assert.equal(saved, path.join(recipes, 'Small test (cook.example).md'));
	assert.match(fs.readFileSync(saved, 'utf8'), /^---\ntags:\n {2}- "clippings"\n {2}- "food"\nfrom: "cook\.example"\n---\n# Small test\n\nA sentence/);
	// A note from the preview goes to the same place.
	assert.equal((await send({ title: 'Edited', text: 'x', url })).path, path.join(recipes, 'Edited.md'));
	assert.equal((await send({ undo: saved })).ok, true);
});

test('any page gives valid properties', async () => {
	const title = 'C:\\new "x": #1 - {a} [b] \' & * !';
	const fields = { title, author: 'A]] [[B|C, , "D"', description: 'a\n---\nb:\u2028 c\u0000\u0085\td', url: 'https://example.com/odd', content: 'x' };
	const { text } = await send({ fields, save: false });
	const data = parse(text.split('---\n')[1]);
	assert.equal(data.title, title);
	assert.equal(data.description, 'a --- b: c d');
	assert.deepEqual(data.author, ['[[A BC]]', '[["D"]]']);
	assert.deepEqual(data.tags, ['clippings']);
	assert.equal(data.published, null);
});

test('explains what is wrong', async () => {
	const message = async (more) => {
		const { ok, slow, message } = await send({ page: page(ARTICLE, { url: 'https://example.com/new' }), save: true, ...more });
		assert.deepEqual([ok, slow], [false, false]);
		return message;
	};
	assert.match((await send({ title: 1 })).message, /not valid JSON/);
	configure(`${SETTINGS}template = nowhere\n`);
	assert.match(await message(), /template is missing or unreadable: .*nowhere\.md$/);
	configure('folder = ~/not there\n');
	assert.match(await message(), /^There is no folder .*not there$/);
	fs.rmSync(path.join(home, '.config/knips/config'));
	assert.match(await message(), /settings are missing/);
});

test('setup makes the folder and the settings, and status tells what is missing', async () => {
	const { version } = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../extension/manifest.json')));
	fs.mkdirSync(path.join(home, '.config/obsidian'));
	fs.writeFileSync(path.join(home, '.config/obsidian/obsidian.json'), JSON.stringify({ vaults: { a1: { path: vault, ts: 1, open: true } } }));
	fs.rmSync(path.join(home, '.config/knips'), { recursive: true });
	const before = await send({ v: 4, status: true });
	assert.deepEqual([before.v, before.ok, before.version, before.vaults], [4, false, version, [vault]]);
	assert.match(before.message, /^The settings are missing/);
	assert.match((await send({ v: 4, setup: '~/Typo/Clippings' })).message, /^There is no folder .*Typo$/);
	const folder = path.join(vault, 'Clippings');
	assert.deepEqual(await send({ v: 4, setup: '~/My Vault/Clippings' }), { v: 4, ok: true, message: '', path: folder, slow: false, more: false });
	assert.equal((await send({ v: 4, status: true })).path, folder);
	assert.equal((await send({ v: 4, page: page(ARTICLE, { url: 'https://example.com/first' }), save: true })).path, path.join(folder, 'Small test.md'));
	assert.match((await send({ v: 5, status: true })).message, /too old for this extension/);
	// Blanks belong to the name, and nothing can add a second line to the settings.
	assert.equal((await send({ v: 4, setup: ' ~/Two  blanks ' })).path, path.join(home, 'Two  blanks'));
	assert.match((await send({ v: 4, setup: '~/x\n[a.test]' })).message, /only one line/);
	// The settings can be a link into a folder with all settings of the user.
	const config = path.join(home, '.config/knips/config');
	const real = path.join(home, 'dotfiles');
	fs.renameSync(config, real);
	fs.symlinkSync(real, config);
	assert.equal((await send({ v: 4, setup: '~/My Vault/Clippings' })).ok, true);
	assert.ok(fs.lstatSync(config).isSymbolicLink());
	assert.match(fs.readFileSync(real, 'utf8'), /^folder = ~\/My Vault\/Clippings$/m);
	// The same for a new look, which leaves everything else in the file as it is.
	fs.appendFileSync(real, '\n# mine\n[a.test]\ntags = a\n');
	const old = fs.readFileSync(real, 'utf8');
	const { text: was, title, tags } = await send({ v: 4, status: true });
	assert.deepEqual([title, tags], ['{{title}}', ['clippings']]);
	const look = { name: '{{title}} – {{domain}}', tags: ['web'], template: '{{tags}}\n{{content}}\n', was };
	const template = path.join(home, '.config/knips/templates/default.md');
	for (const file of [real, template]) fs.chmodSync(file, 0o600);
	assert.equal((await send({ v: 4, look, fields: { title: 'T', url: 'https://b.test/' }, save: true })).title, 'T – b.test');
	for (const file of [real, template]) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
	assert.ok(fs.lstatSync(config).isSymbolicLink());
	assert.equal(fs.readFileSync(real, 'utf8'), old.replace('folder = ~/My Vault/Clippings\n', (line) => `${line}name = ${look.name}\ntags = web\n`));
	assert.match((await send({ v: 4, look: { template: 'x', was }, fields: {}, save: true })).message, /changed by another program/);
	assert.equal((await send({ v: 4, look: { template: '{{content}}', was: look.template }, fields: {}, save: true })).ok, true);
});

test('commands for Templater do not get in from a page, those of the template stay', async () => {
	const plugin = path.join(vault, '.obsidian/plugins/templater-obsidian');
	fs.mkdirSync(plugin, { recursive: true });
	fs.writeFileSync(path.join(home, '.config/knips/templates/default.md'), '<% mine %> {{title}} {{content}}');
	const note = async () => (await send({ v: 4, fields: { title: '<% a %>', url: 'https://example.com/t', content: '<%* b %>' }, save: false })).text;
	assert.equal(await note(), '<% mine %> <% a %> <%* b %>');
	fs.writeFileSync(path.join(plugin, 'data.json'), '{ "trigger_on_file_creation": true }');
	assert.equal(await note(), '<% mine %> <\\% a %> <\\%* b %>');
});

test('saves on a disk without hard links, and still never overwrites', async (t) => {
	const shim = path.join(home, 'nolink');
	fs.writeFileSync(`${shim}.c`, '#include <errno.h>\nint link(const char *a, const char *b) { errno = EPERM; return -1; }\nint linkat(int a, const char *b, int c, const char *d, int e) { errno = EPERM; return -1; }\n');
	try { execFileSync('clang', ['-shared', '-fPIC', '-o', `${shim}.so`, `${shim}.c`]); } catch { return t.skip('needs clang'); }
	const save = (text) => send({ v: 4, title: 'USB', text }, undefined, { env: { LD_PRELOAD: `${shim}.so` } });
	const [one, two] = [await save('one'), await save('two')];
	assert.deepEqual([one.message, two.message], ['USB.md', 'USB 1.md']);
	assert.deepEqual([one, two].map((reply) => fs.readFileSync(reply.path, 'utf8')), ['one', 'two']);
	assert.deepEqual(fs.readdirSync(path.dirname(one.path)).filter((f) => f.startsWith('.')), []);
});
