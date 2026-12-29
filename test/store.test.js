// Real clicks with the version for the stores: no host program, Obsidian saves the note.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from '../tools/manifests.mjs';
import { ARTICLE, badge, call, click, extension, html, open, options, root, run, skip, start, stop, targets, until } from './chromium.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-store-'));
before(async () => {
	if (skip) return;
	fs.cpSync(`${root}/extension`, folder, { recursive: true });
	fs.copyFileSync(`${root}/build/reader.wasm`, `${folder}/reader.wasm`);
	const manifest = JSON.parse(fs.readFileSync(`${folder}/manifest.json`));
	fs.writeFileSync(`${folder}/manifest.json`, JSON.stringify(manifestFor('chrome', manifest)));
	await start(folder);
	// There is no Obsidian here. Notes what it would get, and whether clip.js had to help.
	await run(`globalThis.sent = []; globalThis.ran = [];
		chrome.tabs.update = async (id, { url }) => { sent.push(url); };
		const { executeScript } = chrome.scripting;
		chrome.scripting.executeScript = (what) => { ran.push(...what.files ?? []); return executeScript.call(chrome.scripting, what); }; 0`);
});
after(async () => {
	await stop();
	fs.rmSync(folder, { recursive: true, force: true });
});

const last = async () => new URL(await until(() => run('sent.splice(0)[0]'), 'the address for Obsidian')).searchParams;

test('a click hands the note over, read without clip.js', options, async () => {
	assert.ok(!(await targets('page')).some(({ url }) => url.startsWith(`chrome-extension://${extension}/`)), 'nothing to set up');
	const tab = await open('https://a.test/one', () => html(ARTICLE));
	await click(tab);
	assert.match(await badge(tab, /^OK$/), /Handed to Obsidian: Hello/);
	const note = await last();
	assert.equal(note.get('file'), 'Clippings/Hello');
	assert.match(note.get('content'), /^---\ntitle: "Hello"\nsource: "https:\/\/a\.test\/one"\n[^]*Some words here, and more\./);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js']);
});

test('what the reader cannot do, clip.js does', options, async () => {
	const tab = await open('https://a.test/two', () => html(ARTICLE));
	await run(`getSelection().selectAllChildren(document.querySelector('h1'))`, tab);
	await click(tab);
	await badge(tab, /^OK$/);
	assert.match((await last()).get('content'), /---\n(# )?Hello$/);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js', 'clip.js']);
});

test('a page that changes what is copied does not get into the note', options, async () => {
	const long = ARTICLE.replace('</article>', `<p>${'Many words. '.repeat(12_000)}</p></article>`);
	assert.notEqual(long, ARTICLE);
	const fair = await open('https://a.test/long', () => html(long));
	await click(fair);
	await badge(fair, /^OK$/);
	assert.ok((await last()).has('clipboard'));
	const trap = await open('https://a.test/trap', () => html(`<script>addEventListener('copy', (event) => {
		event.stopImmediatePropagation(); event.preventDefault(); event.clipboardData.setData('text/plain', 'something else');
	}, true)</script>${long}`));
	await click(trap);
	await badge(trap, /^!$/);
	assert.deepEqual(await run('sent.splice(0)'), []);
	await run('ran.splice(0); 0');
});

test('the preview gives up a page made to keep the reader busy', options, async () => {
	const tab = await open('https://a.test/fair', () => html(ARTICLE));
	await click(tab); // Gives access to this website.
	await badge(tab, /^OK$/);
	await last();
	await run(`document.title = 'a' + '\\u00a0'.repeat(100_000) + 'b'; 0`, tab);
	const { targetId } = await call('Target.createTarget', { url: 'about:blank', background: true });
	const popup = await call('Target.attachToTarget', { targetId, flatten: true });
	await call('Page.enable', {}, popup.sessionId);
	// In a tab of its own the popup would show itself.
	await call('Page.addScriptToEvaluateOnNewDocument', { source: `if (globalThis.chrome?.tabs) { const { get } = chrome.tabs; chrome.tabs.query = async () => [await get.call(chrome.tabs, ${tab.id})]; }` }, popup.sessionId);
	await call('Page.navigate', { url: `chrome-extension://${extension}/popup.html` }, popup.sessionId);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview', 20_000);
	assert.match(await run(`document.getElementById('text').value`, popup), /Some words here/);
	await call('Target.closeTarget', { targetId });
	await run('ran.splice(0); 0');
});

test('the options page says what is wrong, and a click follows what it saved', options, async () => {
	const { targetId } = await call('Target.createTarget', { url: `chrome-extension://${extension}/options.html` });
	const page = await call('Target.attachToTarget', { targetId, flatten: true });
	const value = (id) => run(`document.getElementById('${id}')?.value`, page);
	const fill = (id, text) => run(`{ const it = document.getElementById('${id}'); it.focus(); it.select(); }`, page).then(() => (
		text ? call('Input.insertText', { text }, page.sessionId) : run(`document.execCommand('delete')`, page)));
	const submit = () => run(`document.querySelector('button').click()`, page);
	const problem = (id) => run(`document.getElementById('${id}-problem').textContent`, page);
	const saved = () => run('chrome.storage.local.get(["vault", "folder", "tags"])');

	await until(async () => await value('folder') === 'Clippings', 'the options page');
	assert.deepEqual([await value('vault'), await value('tags')], ['', 'clippings']);
	await fill('vault', '/home/x/Notes');
	await fill('folder', '../up');
	await fill('tags', 'two words, 2026');
	await submit();
	assert.match(await until(() => problem('vault'), 'an error'), /not its path/);
	assert.match(await problem('folder'), /start or end with a dot/);
	assert.match(await problem('tags'), /“two words”/);
	assert.deepEqual(await saved(), {});

	await fill('vault', 'My Notes');
	await fill('folder', ' Web / To read/');
	await fill('tags', '#web, to/read,,web');
	await submit();
	await until(() => run(`document.getElementById('status').textContent === 'Saved.'`, page), 'the settings to be saved');
	assert.equal(await run(`document.querySelector('#try:not([hidden]) a').href`, page), 'obsidian://open?vault=My%20Notes');
	assert.equal(await problem('vault') + await problem('folder') + await problem('tags'), '');
	assert.deepEqual([await value('folder'), await value('tags')], ['Web/To read', 'web, to/read']);
	assert.deepEqual(await saved(), { vault: 'My Notes', folder: 'Web/To read', tags: ['web', 'to/read'] });
	await call('Target.closeTarget', { targetId });

	const tab = await open('https://a.test/three', () => html(ARTICLE));
	await click(tab);
	await badge(tab, /^OK$/);
	const note = await last();
	assert.equal(note.get('vault'), 'My Notes');
	assert.equal(note.get('file'), 'Web/To read/Hello');
	assert.match(note.get('content'), /\ntags:\n  - "web"\n  - "to\/read"\n---\n/);
});
