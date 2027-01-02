// Real clicks with the version for the stores: no host program, Obsidian saves the note.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from '../tools/manifests.mjs';
import { ARTICLE, attach, badge, call, choose, click, dir, extension, html, open, openPreview, options, root, run, skip, sleep, start, stop, targets, until, worker, youtube } from './chromium.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-store-'));
before(async () => {
	if (skip) return;
	fs.cpSync(`${root}/extension`, folder, { recursive: true });
	fs.copyFileSync(`${root}/build/reader.wasm`, `${folder}/reader.wasm`);
	const manifest = JSON.parse(fs.readFileSync(`${folder}/manifest.json`));
	fs.writeFileSync(`${folder}/manifest.json`, JSON.stringify(manifestFor('chrome', manifest)));
	// These tests read the note from the address, as on Linux. On a Mac it goes through the clipboard, see real-obsidian.mjs.
	const script = fs.readFileSync(`${folder}/obsidian.js`, 'utf8');
	const linux = script.replace('chrome.runtime.getPlatformInfo()', `{ os: 'linux' }`);
	assert.notEqual(linux, script);
	fs.writeFileSync(`${folder}/obsidian.js`, linux);
	await start(folder);
	await spy();
});
/** There is no Obsidian here. Notes what it would get, and whether clip.js had to help. */
const spy = () => run(`globalThis.sent = []; globalThis.ran = [];
		const { update } = chrome.tabs;
		chrome.tabs.update = async (id, what) => { if (!what.url?.startsWith('obsidian:')) return update.call(chrome.tabs, id, what); sent.push(what.url); };
		const { executeScript } = chrome.scripting;
		chrome.scripting.executeScript = (what) => { ran.push(...what.files ?? []); return executeScript.call(chrome.scripting, what); }; 0`);
after(async () => {
	await stop();
	fs.rmSync(folder, { recursive: true, force: true });
});

const last = async () => new URL(await until(() => run('sent.splice(0)[0]'), 'the address for Obsidian')).searchParams;

test('after the installation one question, and the answer counts', options, async () => {
	const page = await own('options.html?first', true);
	const PARTS = ['welcome', 'how', 'place', 'start', 'tools'];
	const seen = () => run(`${JSON.stringify(PARTS)}.filter((id) => document.getElementById(id).checkVisibility()).join() + (document.querySelector('form').hidden ? '' : ',form')`, page);
	const settings = () => run(`chrome.storage.local.get().then(({ seen, preview, ...all }) => all)`);
	const text = (id, where = page) => run(`document.getElementById('${id}').textContent`, where);
	await until(async () => await seen().catch(() => '') === 'welcome', 'the question');
	assert.deepEqual(await settings(), {}, 'nothing is decided for the user');
	// Whoever closes the dialog for the folder is still at the question.
	await act(`globalThis.showDirectoryPicker = async () => { throw new DOMException('The user aborted a request.', 'AbortError'); }; document.getElementById('use-folder').click()`, page);
	await until(async () => await text('welcome-problem') === 'No folder selected.', 'the word about the dialog');
	assert.equal(await seen(), 'welcome');
	assert.deepEqual(await settings(), {});
	await act(`globalThis.showDirectoryPicker = async () => { throw new DOMException('Not allowed.', 'SecurityError'); }; document.getElementById('use-folder').click()`, page);
	await until(async () => /^Your browser does not allow this folder/.test(await text('welcome-problem')), 'the refused folder');
	await act(`document.getElementById('use-obsidian').click()`, page);
	await until(async () => await seen() === 'how,start', 'how to go on');
	assert.deepEqual(await settings(), { direct: false });
	await act(`document.querySelector('[value=direct]').click()`, page);
	await until(async () => await seen() === 'how,place', 'the folder');
	assert.equal(await text('picked'), 'No folder selected.');
	// Whoever forgets the folder is told so, and no note goes to Obsidian instead.
	assert.deepEqual(await settings(), { direct: true });
	const early = await open('https://a.test/early', () => html(ARTICLE));
	await click(early);
	assert.match(await badge(early, /^!$/), /^Not saved: No folder is chosen for your notes\./);
	assert.equal(await run('sent.length'), 0);
	await call('Target.closeTarget', { targetId: early.targetId });
	assert.equal((await targets('page')).filter(({ url }) => url.includes('/options.html')).length, 1, 'the page that is open comes to the front');
	await act(`globalThis.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('First', { create: true }); document.getElementById('pick').click()`, page);
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === page.targetId), 'the page to go away');
	const next = await own('options.html?first', true);
	await until(() => run(`!document.getElementById('start').hidden && /^Ready/.test(document.getElementById('place-status').textContent)`, next).catch(() => false), 'the folder to be ready');
	assert.equal(await text('summary', next), 'knips is ready.');
	assert.equal(await run(`[...document.querySelectorAll('p.obsidian')].every((it) => it.hidden)`, next), true);

	// The first note gets a window that says where it is, the second one does not.
	await run(`globalThis.windows = []; globalThis.openPopup = chrome.action.openPopup; chrome.action.openPopup = async () => { windows.push(await chrome.action.getPopup({})); }; chrome.storage.local.remove('seen')`);
	const tab = await open('https://a.test/unanswered', () => html(ARTICLE));
	await sleep(700); // Or it would count as a double click.
	await click(tab);
	await badge(tab, /^OK$/);
	const shown = new URL(await until(() => run('windows[0]'), 'the window after the first note'));
	assert.deepEqual([shown.searchParams.get('saved'), shown.searchParams.get('folder')], ['Hello.md', 'First']);
	await until(async () => await run('chrome.action.getPopup({})') === '', 'the next click to save again');
	const window = await own(`popup.html${shown.search}`);
	await until(() => run(`document.getElementById('first')?.hidden === false`, window).catch(() => false), 'the place of the note');
	assert.match(await run('document.body.innerText', window), /^\s*Saved Hello\.md in “First”\s+Next time, look for OK on the knips icon\.\s+Right-click the icon to undo\.\s*$/);
	await call('Target.closeTarget', { targetId: window.targetId });
	await choose('undo', tab);
	await badge(tab, /^↶$/);
	await sleep(700);
	await click(tab);
	await badge(tab, /^OK$/);
	assert.equal(await run('windows.length'), 1);
	await run('chrome.action.openPopup = openPopup; 0');

	// Whoever closes the page without an answer gets it again from a click, and a second click finds the same page.
	await run('chrome.storage.local.clear()');
	await until(async () => /popup\.html$/.test(await run('chrome.action.getPopup({})')), 'the preview, which is on until somebody turns it off');
	await run('chrome.storage.local.set({ seen: true })');
	await call('Page.reload', {}, next.sessionId);
	await until(() => run(`document.getElementById('welcome')?.hidden === false`, next).catch(() => false), 'the question again');
	await call('Page.reload', {}, tab.sessionId);
	await badge(tab, /^$/);
	await until(() => run(`document.readyState === 'complete'`, tab).catch(() => false), 'the page');
	await sleep(700);
	const asked = () => targets('page').then((all) => all.filter(({ url }) => url.endsWith('options.html?first')));
	await click(tab);
	await until(() => run(`document.visibilityState === 'visible'`, next), 'the open page to come to the front');
	assert.equal((await asked()).length, 1);
	// The preview asks the same and does not show a note that has no place to go.
	await sleep(700);
	await call('Page.bringToFront', {}, tab.sessionId);
	const unasked = await openPreview(tab);
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === unasked.targetId), 'the preview to go away');
	await until(() => run(`document.visibilityState === 'visible'`, next), 'the question in front of the preview');
	assert.equal(await run('sent.length'), 0);
	await run('chrome.storage.local.set({ preview: false })');
	await call('Target.closeTarget', { targetId: next.targetId });
	await sleep(700);
	await click(tab);
	const again = await own('options.html?first', true);
	await until(() => run(`document.getElementById('welcome')?.hidden === false`, again).catch(() => false), 'the question again');
	assert.equal(await run('sent.length'), 0, 'nothing goes to Obsidian before the answer');
	await act(`document.getElementById('use-obsidian').click()`, again);
	await until(() => run(`chrome.storage.local.get('direct').then(({ direct }) => direct === false)`), 'the answer to be saved');
	await call('Target.closeTarget', { targetId: again.targetId });
	await sleep(700);
	await click(tab);
	await badge(tab, /^→$/);
	assert.equal((await last()).get('file'), 'Clippings/Hello');
	await call('Target.closeTarget', { targetId: tab.targetId });
	// The other tests begin with this answer and without a folder.
	await run(`ran.length = 0; chrome.storage.session.clear().then(() => new Promise((done) => { indexedDB.deleteDatabase('knips').onsuccess = done; })).then(() => navigator.storage.getDirectory()).then((all) => all.removeEntry('First', { recursive: true }))`);
});

test('a click hands the note over, read without clip.js', options, async () => {
	const tab = await open('https://a.test/one', () => html(ARTICLE));
	await click(tab);
	// Whether the browser may open Obsidian is not known here, so nothing says that the note is saved.
	assert.match(await badge(tab, /^→$/), /^Sent to Obsidian: Clippings\/Hello\nNo note there\? Click again/);
	assert.match(await badge(tab, /^$/), /Last sent to Obsidian: Clippings\/Hello$/);
	const note = await last();
	assert.equal(note.get('file'), 'Clippings/Hello');
	assert.match(note.get('content'), /^---\ntitle: "Hello"\nsource: "https:\/\/a\.test\/one"\n[^]*Some words here, and more\./);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js']);
});

test('a browser that refuses the access at first is asked once more', options, async () => {
	const tab = await open('https://a.test/refused', () => html(ARTICLE));
	await run(`globalThis.refused = Infinity; globalThis.inject = chrome.scripting.executeScript;
		chrome.scripting.executeScript = async (what) => { if (Date.now() < refused) throw new Error('Cannot access contents of the page.'); return inject(what); };
		chrome.action.onClicked.addListener(globalThis.soon = () => { refused = Date.now() + 100; }); 0`);
	try {
		await click(tab);
		await badge(tab, /^→$/);
		assert.equal((await last()).get('file'), 'Clippings/Hello');
		// Also clip.js, which only runs in the page that was there at the click.
		await sleep(700);
		await run('globalThis.compile = WebAssembly.instantiate; WebAssembly.instantiate = async () => { throw new Error("no"); }; 0');
		await click(tab);
		await badge(tab, /^→$/);
		assert.equal((await last()).get('file'), 'Clippings/Hello');
		await run('WebAssembly.instantiate = compile; chrome.action.onClicked.removeListener(soon); refused = Infinity; 0');
		await sleep(700);
		await click(tab);
		assert.match(await badge(tab, /^!$/), /does not let knips read this page/);
	} finally { await run('chrome.scripting.executeScript = inject; WebAssembly.instantiate = globalThis.compile ?? WebAssembly.instantiate; chrome.action.onClicked.removeListener(soon); ran.length = 0; 0'); }
	await call('Target.closeTarget', { targetId: tab.targetId });
});

test('whoever does not let the browser open Obsidian finds the changes in the preview again', options, async () => {
	const tab = await open('https://a.test/draft', () => html(ARTICLE));
	await click(tab); // Gives access to the page.
	await badge(tab, /^→$/);
	await last();
	const look = async () => {
		const popup = await openPreview(tab);
		await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
		return { popup, fields: await run(`['name', 'text', 'folder'].map((id) => document.getElementById(id).value)`, popup) };
	};
	const first = await look();
	assert.deepEqual([first.fields[0], first.fields[2]], ['Hello', 'Clippings']);
	await run(`globalThis.sent = []; chrome.tabs.update = async (id, what) => { sent.push(what.url); }; globalThis.close = () => {}; 0`, first.popup);
	await act(`document.getElementById('name').value = 'Mine'; document.getElementById('text').value = 'My words'; document.getElementById('folder').value = 'Read'; document.getElementById('save').click()`, first.popup);
	await until(() => run('sent[0]', first.popup), 'the address for Obsidian');
	await call('Target.closeTarget', { targetId: first.popup.targetId });
	const again = await look();
	assert.deepEqual(again.fields, ['Mine', 'My words', 'Read']);
	await call('Target.closeTarget', { targetId: again.popup.targetId });
	// Selected text is another note.
	await run(`getSelection().selectAllChildren(document.querySelector('h1'))`, tab);
	const other = await look();
	assert.equal(other.fields[2], 'Clippings');
	assert.match(other.fields[1], /Hello$/);
	await call('Target.closeTarget', { targetId: other.popup.targetId });
	await run('ran.splice(0); 0');
});

test('a long note is saved whole, also before all of it is in the preview', options, async () => {
	const tab = await open('https://a.test/long-note', () => html(`<title>Long</title><article><h1>Long</h1>${'<p>Some words here, and more of them in each line.</p>'.repeat(800)}<p>The end.</p></article>`));
	await click(tab); // Gives access to the page.
	await badge(tab, /^→$/);
	const whole = (await last()).get('content');
	assert.match(whole, /The end\.$/);
	const look = async (first) => {
		const popup = await openPreview(tab, `globalThis.sent = []; globalThis.close = () => {}; if (globalThis.chrome?.tabs) chrome.tabs.update = async (id, what) => { sent.push(what.url); }; ${first}`);
		await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
		return popup;
	};
	const text = (popup) => run(`document.getElementById('text').value`, popup);
	const early = await look('globalThis.requestAnimationFrame = () => 0;');
	assert.ok((await text(early)).length < whole.length / 2);
	await act(`document.getElementById('save').click()`, early);
	assert.equal(new URL(await until(() => run('sent[0]', early), 'the address for Obsidian')).searchParams.get('content'), whole);
	await call('Target.closeTarget', { targetId: early.targetId });
	const usual = await look('');
	await until(async () => await text(usual) === whole, 'the rest of the note');
	assert.doesNotMatch(await run(`document.getElementById('status').textContent`, usual), /earlier changes/);
	for (const { targetId } of [usual, tab]) await call('Target.closeTarget', { targetId });
	await run('ran.splice(0); 0');
});

test('what the reader cannot do, clip.js does', options, async () => {
	const tab = await open('https://a.test/two', () => html(ARTICLE));
	await run(`getSelection().selectAllChildren(document.querySelector('h1'))`, tab);
	await click(tab);
	await badge(tab, /^→$/);
	assert.match((await last()).get('content'), /---\n(# )?Hello$/);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js', 'clip.js']);
});

test('links in selected text lead to the page itself, whatever its <base> says', options, async () => {
	const tab = await open('https://a.test/base', () => html(`<base href="https://b.test/">${ARTICLE.replace('</article>', '<p id="part">See <a href="#part">this part</a> and <a href="other">that page</a>.</p></article>')}`));
	await run(`getSelection().selectAllChildren(document.getElementById('part'))`, tab);
	await click(tab);
	await badge(tab, /^→$/);
	assert.match((await last()).get('content'), /See \[this part\]\(https:\/\/a\.test\/base#part\) and \[that page\]\(https:\/\/b\.test\/other\)\./);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js', 'clip.js']);
});

test('a page that changes what is copied does not get into the note', options, async () => {
	const long = ARTICLE.replace('</article>', `<p>${'Many words. '.repeat(12_000)}</p></article>`);
	assert.notEqual(long, ARTICLE);
	const fair = await open('https://a.test/long', () => html(long));
	await click(fair);
	await badge(fair, /^→$/);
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
	await badge(tab, /^→$/);
	await last();
	await run(`document.title = 'a' + '\\u00a0'.repeat(100_000) + 'b'; 0`, tab);
	const popup = await openPreview(tab);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview', 20_000);
	assert.match(await run(`document.getElementById('text').value`, popup), /Some words here/);
	await call('Target.closeTarget', { targetId: popup.targetId });
	await run('ran.splice(0); 0');
});

test('the options page says what is wrong, and a click follows what it saved', options, async () => {
	const { targetId } = await call('Target.createTarget', { url: `chrome-extension://${extension}/options.html` });
	const page = await call('Target.attachToTarget', { targetId, flatten: true });
	const value = (id) => run(`document.getElementById('${id}')?.value`, page);
	const fill = (id, text) => run(`{ const it = document.getElementById('${id}'); it.focus(); it.select(); }`, page).then(() => (
		text ? call('Input.insertText', { text }, page.sessionId) : run(`document.execCommand('delete')`, page)));
	const submit = () => run(`document.querySelector('form button.main').click()`, page);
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
	// The preview is the same here and in the menu of the icon.
	assert.equal(await run(`document.getElementById('links').checkVisibility() && document.querySelector('#links a').pathname`, page), '/import.html');
	await act(`document.getElementById('preview').click()`, page);
	await until(async () => /popup\.html$/.test(await run('chrome.action.getPopup({})')), 'the preview to be on');
	await run(`chrome.contextMenus.onClicked.dispatch({ menuItemId: 'preview', checked: false }); 0`);
	await until(() => run(`!document.getElementById('preview').checked`, page), 'the preview to be off here too');
	await until(async () => await run('chrome.action.getPopup({})') === '', 'the click to save again');
	await call('Target.closeTarget', { targetId });

	const tab = await open('https://a.test/three', () => html(ARTICLE));
	await click(tab);
	await badge(tab, /^→$/);
	const note = await last();
	assert.equal(note.get('vault'), 'My Notes');
	assert.equal(note.get('file'), 'Web/To read/Hello');
	assert.match(note.get('content'), /\ntags:\n  - "web"\n  - "to\/read"\n---\n/);
});

/** Opens a page of the extension, or goes into the one that is open. */
async function own(name, there) {
	const url = `chrome-extension://${extension}/${name}`;
	const targetId = there ? await until(async () => (await targets('page')).find((page) => page.url === url)?.targetId, name) : (await call('Target.createTarget', { url })).targetId;
	return { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }) };
}
/** Like run, but it counts as a click of the user. */
const act = (expression, { sessionId }) => call('Runtime.evaluate', { expression, userGesture: true }, sessionId);

test('a template of the options makes the notes, and a mistake in it is not saved', options, async () => {
	const page = await own('options.html');
	const value = (id) => run(`document.getElementById('${id}').value`, page);
	const type = (id, text) => run(`{ const it = document.getElementById('${id}'); it.value = ${JSON.stringify(text)}; it.dispatchEvent(new Event('input', { bubbles: true })); }`, page);
	const press = () => run(`document.querySelector('form button.main').click()`, page);
	const text = (id) => run(`document.getElementById('${id}')?.textContent`, page);
	await until(async () => /^How ferns drink\.md\n\n---\ntitle: "How ferns drink"/.test(await text('example')), 'the example');
	const usual = await value('template');
	const before = await run('chrome.storage.local.get()');

	await type('template', '{{contents}}');
	await until(async () => /there is no "contents"/.test(await text('example')), 'the mistake in the example');
	await press();
	assert.match(await until(() => text('template-problem'), 'the mistake'), /^Template: \{\{contents\}\}/);
	assert.deepEqual(await run(`[document.activeElement.id, document.activeElement.closest('details').open]`, page), ['template', true]);
	await type('template', '---\nlink: {{url}}\n---\n{{title|upper}}\n{{content}}');
	await type('name', '{{domain}} {{nam}}');
	await press();
	await until(() => text('name-problem'), 'the mistake in the name');
	assert.equal(await text('template-problem'), '');
	assert.deepEqual(await run('chrome.storage.local.get()'), before);
	await type('name', '{{domain}} {{title}}');
	await press();
	await until(async () => await text('status') === 'Saved.', 'the template to be saved');

	const tab = await open('https://a.test/look', () => html(ARTICLE));
	await run('ran.splice(0); 0');
	await click(tab);
	await badge(tab, /^→$/);
	const note = await last();
	assert.match(note.get('file'), /\/a\.test Hello$/);
	assert.match(note.get('content'), /^---\nlink: "https:\/\/a\.test\/look"\n---\nHELLO\n[^]*Some words here, and more\./);
	assert.deepEqual(await run('ran.splice(0)'), ['page.js']);

	await run(`document.getElementById('usual').click()`, page);
	assert.equal(await value('template'), usual);
	await type('name', '');
	await run(`document.getElementById('status').textContent = ''`, page);
	await press();
	await until(async () => await text('status') === 'Saved.', 'the usual look to be saved');
	const { name, template } = await run('chrome.storage.local.get()');
	assert.deepEqual([name, template, await value('name')], [undefined, undefined, '{{title}}']);
	await call('Target.closeTarget', { targetId: page.targetId });
});

test('saves directly into the folder of the options, and takes it back', options, async () => {
	const at = (id, page, what = 'textContent') => run(`document.getElementById('${id}')?.${what}`, page);
	const notes = () => run(`(async () => {
		const all = {};
		for await (const [name, file] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('Web')).entries()) all[name] = await (await file.getFile()).text();
		return all;
	})()`);
	let page = await own('options.html');
	await until(async () => await at('how', page, 'hidden') === false, 'the choice');
	assert.equal(await run(`document.querySelector('[name=how]:checked').value`, page), 'obsidian');
	await act(`document.querySelector('[value=direct]').click()`, page);
	await until(async () => await at('place', page, 'hidden') === false, 'the folder');
	// Its own ways to Obsidian still need the vault.
	assert.ok(await run(`document.getElementById('folder').hidden && !document.getElementById('vault').closest('[hidden]') && !document.getElementById('collect').closest('[hidden]')`, page));
	const tab = await open('https://a.test/direct', () => html(ARTICLE));
	await click(tab);
	assert.match(await badge(tab, /^!$/), /^Not saved: No folder is chosen for your notes/);

	await run(`document.getElementById('tags').value = 'web, typed'; 0`, page); // Not saved yet, but it must not be lost.
	// The dialog of the browser cannot be answered here. A folder of the browser itself takes the place of a real one.
	await act(`globalThis.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Web', { create: true }); document.getElementById('pick').click()`, page);
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === page.targetId), 'the options page to go away');
	page = await own('options.html', true);
	await until(async () => /^Ready/.test(await at('place-status', page)), 'the folder to be ready');
	assert.equal(await at('picked', page), 'Web');
	assert.equal(await at('tags', page, 'value'), 'web, typed');
	// Pictures need the access to all websites. Its dialog cannot be answered here, and without it the option stays off.
	assert.equal(await run(`document.getElementById('pictures').checkVisibility() && !document.getElementById('pictures').checked`, page), true);
	const setting = () => run(`chrome.storage.local.get('pictures').then(({ pictures }) => String(pictures))`);
	await run(`globalThis.access = []; chrome.permissions.request = async ({ origins }) => { access.push(...origins); return globalThis.reply; }; chrome.permissions.remove = async () => { access.push('back'); }; chrome.permissions.contains = async () => true; globalThis.reply = false; 0`, page);
	await act(`document.getElementById('pictures').click()`, page);
	await until(async () => (await run('access.join()', page)) === 'http://*/*,https://*/*,back' && !await at('pictures', page, 'checked'), 'the option to stay off');
	assert.equal(await setting(), 'undefined');
	await act(`globalThis.reply = true; access = []; document.getElementById('pictures').click()`, page);
	await until(async () => await setting() === 'true' && at('pictures', page, 'checked'), 'the option to be on');
	assert.equal(await run('access.join()', page), 'http://*/*,https://*/*');
	// Off and on again at once ends as the last click says.
	await act(`document.getElementById('pictures').click(); document.getElementById('pictures').click()`, page);
	await sleep(300);
	assert.deepEqual([await setting(), await at('pictures', page, 'checked')], ['true', true]);
	await act('access = []', page);
	assert.equal(await run(`chrome.storage.local.get('direct').then(({ direct }) => direct)`), true, 'the notes still go to the folder');
	await act(`document.getElementById('pictures').click()`, page);
	await until(async () => await setting() === 'undefined' && /back$/.test(await run('access.join()', page)), 'the access to be given back');
	await call('Target.closeTarget', { targetId: page.targetId });

	await sleep(700);
	await run('ran.splice(0); 0');
	await call('Page.reload', {}, tab.sessionId);
	await badge(tab, /^$/);
	await until(() => run(`document.readyState === 'complete'`, tab).catch(() => false), 'the page');
	await click(tab);
	assert.match(await badge(tab, /^OK$/), /^Saved: Hello\.md, in the folder “Web”\nTo undo, right-click the icon\.$/);
	const { 'Hello.md': text, ...others } = await notes();
	assert.match(text, /^---\ntitle: "Hello"\nsource: "https:\/\/a\.test\/direct"\n[^]*\n  - "web"\n  - "typed"\n[^]*Some words here, and more\./);
	assert.deepEqual(others, {});
	assert.deepEqual(await run('ran.splice(0)'), ['page.js']);
	// Another click deletes nothing. The menu does, also after the browser stopped the background script.
	await sleep(700);
	await click(tab);
	assert.match(await badge(tab, /^=$/), /^Already saved: Hello\.md\nClick again to save another copy\.$/);
	assert.deepEqual(Object.keys(await notes()), ['Hello.md']);
	await call('Target.closeTarget', { targetId: worker.targetId });
	await until(async () => !(await targets('service_worker')).some(({ targetId }) => targetId === worker.targetId), 'the end of the background script');
	const wake = await call('Target.createTarget', { url: `chrome-extension://${extension}/icon16.png` });
	await attach();
	await call('Target.closeTarget', wake);
	await spy();
	await choose('undo', tab);
	assert.match(await badge(tab, /^↶$/), /^Deleted: Hello\.md$/);
	assert.deepEqual(await notes(), {});

	// Another click saves again, and a second page of this name replaces nothing.
	await sleep(700);
	await click(tab);
	await badge(tab, /^OK$/);
	const second = await open('https://a.test/second', () => html(ARTICLE));
	await click(second);
	assert.match(await badge(second, /^OK$/), /Saved: Hello 1\.md/);
	assert.deepEqual(Object.keys(await notes()).sort(), ['Hello 1.md', 'Hello.md']);

	// From the preview the background script writes too, because the preview may close at any time.
	const popup = await openPreview(second);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	await run(`document.getElementById('name').value = 'Mine'; document.getElementById('text').value = 'My own text'; document.getElementById('save').click()`, popup);
	assert.equal(await until(async () => (await notes().catch(() => ({})))['Mine.md'], 'the note of the preview'), 'My own text');
	assert.match(await until(() => run(`document.getElementById('first').hidden ? '' : document.body.innerText`, popup), 'the word about the note'), /^\s*Saved Mine\.md in “Web”\s+Right-click the icon to undo\.\s*$/);
	assert.match(await badge(second, /^OK$/), /^Saved: Mine\.md, in the folder “Web”\nTo undo/);
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === popup.targetId), 'the preview to close');
	assert.deepEqual(await run('sent.splice(0)'), [], 'Obsidian stays out of it');
});

test('a playlist becomes a folder in the folder of the options, and is taken back', options, async () => {
	const LIST = 'https://www.youtube.com/playlist?list=PL1';
	const inside = () => run(`navigator.storage.getDirectory().then((all) => all.getDirectoryHandle('Web')).then((web) => web.getDirectoryHandle('My list')).then(async (list) => { const all = []; for await (const name of list.keys()) all.push(name); return all.sort(); }, () => 'no folder')`);
	const tab = await open(LIST, youtube({ count: 3 }));
	await click(tab);
	assert.match(await badge(tab, /^OK$/), /^Saved: 3 notes from "My list", 3 videos\nTo undo, right-click the icon\.$/);
	assert.deepEqual(await inside(), ['Title video000000.md', 'Title video000001.md', 'Title video000002.md']);
	assert.deepEqual(await run('sent.splice(0)'), []);
	await choose('undo', tab);
	assert.match(await badge(tab, /^↶$/), /^Deleted: 3 notes$/);
	assert.equal(await inside(), 'no folder');

	// The next click only gets what is missing.
	await sleep(700);
	await click(tab);
	await badge(tab, /^OK$/);
	await run(`navigator.storage.getDirectory().then((all) => all.getDirectoryHandle('Web')).then((web) => web.getDirectoryHandle('My list')).then((list) => list.removeEntry('Title video000001.md'))`);
	const again = await open(LIST, youtube({ count: 3 }));
	await click(again);
	assert.match(await badge(again, /^OK$/), /^Saved: 1 note from "My list", 3 videos\nAlready saved: 2\n/);
	assert.equal((await inside()).length, 3);
	await call('Target.closeTarget', { targetId: tab.targetId });
	await call('Target.closeTarget', { targetId: again.targetId });
});

/** What is in this folder of the browser itself, with the folders below. */
const everything = (name) => run(`(async () => {
	const all = [];
	const look = async (folder, path) => { for await (const [name, handle] of folder.entries()) handle.kind === 'directory' ? await look(handle, path + name + '/') : all.push(path + name); };
	await look(await (await navigator.storage.getDirectory()).getDirectoryHandle(${JSON.stringify(name)}, { create: true }), '');
	return all.sort();
})()`);
/** Puts a folder of the browser itself in the place of the one from the options. */
const use = (name) => run(`(async () => {
	const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(${JSON.stringify(name)}, { create: true });
	const db = await new Promise((done) => { const it = indexedDB.open('knips'); it.onsuccess = () => done(it.result); });
	await new Promise((done) => { const it = db.transaction('folder', 'readwrite'); it.objectStore('folder').put(folder, 'notes'); it.oncomplete = done; });
	db.close();
})()`);
const VIDEOS = [0, 1, 2, 3].map((i) => `My list/Title video00000${i}.md`);

test('two playlists with the same videos save each only once', options, async () => {
	await use('Twice');
	const tabs = [await open('https://www.youtube.com/playlist?list=PL1', youtube({ count: 4, slow: 200 })), await open('https://www.youtube.com/playlist?list=PL2', youtube({ count: 4, slow: 200 }))];
	for (const tab of tabs) await click(tab);
	const saved = [];
	for (const tab of tabs) saved.push(Number(/(\d+) notes? from/.exec(await badge(tab, /^(OK|=)$/))[1]));
	assert.deepEqual(await everything('Twice'), VIDEOS);
	assert.equal(saved[0] + saved[1], 4);
	for (const { targetId } of tabs) await call('Target.closeTarget', { targetId });
});

test('a playlist is taken back from its own folder, also if there is another one by now', options, async () => {
	await use('Before');
	const tab = await open('https://www.youtube.com/playlist?list=PL1', youtube({ count: 4, slow: 300 }));
	await click(tab);
	await badge(tab, /^[123]$/);
	await use('After');
	const other = await open('https://a.test/other', () => html(ARTICLE));
	await click(other);
	await badge(other, /^OK$/);
	await badge(tab, /^OK$/);
	assert.deepEqual([await everything('Before'), await everything('After')], [VIDEOS, ['Hello.md']]);
	await choose('undo', tab);
	assert.match(await badge(tab, /^↶$/), /^Deleted: 4 notes$/);
	assert.deepEqual([await everything('Before'), await everything('After')], [[], ['Hello.md']]);
	for (const { targetId } of [tab, other]) await call('Target.closeTarget', { targetId });
	await use('Web');
});

test('undo keeps a note that somebody worked on since, and is not there for notes in Obsidian', options, async () => {
	await use('Edited');
	const tab = await open('https://a.test/edited', () => html(ARTICLE));
	await click(tab);
	await badge(tab, /^OK$/);
	const change = (work) => run(`(async () => {
		const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Edited');
		const put = async (name, text) => { const to = await (await folder.getFileHandle(name, { create: true })).createWritable(); await to.write(text); await to.close(); };
		const read = async (name) => (await (await folder.getFileHandle(name)).getFile()).text();
		${work}
	})()`);
	// As long as before, so only the time tells.
	await change(`await put('Hello.md', (await read('Hello.md')).replace('Some', 'Mine'));`);
	await choose('undo', tab);
	assert.match(await badge(tab, /^!$/), /^Not undone: 1 note\. The note has changed since knips saved it, so it was kept: Hello\.md$/);
	assert.match(await change(`return read('Hello.md');`), /Mine words/);
	// Somebody renamed the note, and another file has its name now.
	await change(`await put('Mine.md', await read('Hello.md')); await folder.removeEntry('Hello.md'); await put('Hello.md', 'another one');`);
	await choose('undo', tab);
	assert.match(await badge(tab, /^!$/), /so it was kept: Hello\.md$/);
	assert.deepEqual(await everything('Edited'), ['Hello.md', 'Mine.md']);

	assert.ok(await run(`chrome.storage.session.get('undo').then(({ undo }) => undo)`));
	await run('sent.splice(0); chrome.storage.local.set({ direct: false })');
	await until(async () => !await run(`chrome.storage.session.get('undo').then(({ undo }) => undo)`), 'the entry to go');
	await sleep(700);
	await click(tab);
	assert.doesNotMatch(await badge(tab, /^→$/), /undo|already saved/i);
	assert.equal(await run(`chrome.storage.session.get('undo').then(({ undo }) => undo)`), undefined);
	await call('Target.closeTarget', { targetId: tab.targetId });
	await run('sent.splice(0); chrome.storage.local.set({ direct: true })');
	await use('Web');
});

test('a video opened while the notes are looked through does not end the playlist', options, async () => {
	await use('Slow');
	await run(`globalThis.entries = FileSystemDirectoryHandle.prototype.entries; FileSystemDirectoryHandle.prototype.entries = async function* () { await new Promise((go) => { setTimeout(go, 1500); }); yield* entries.call(this); }; 0`);
	try {
		const tab = await open('https://www.youtube.com/playlist?list=PL1', youtube({ count: 4 }));
		await click(tab);
		await badge(tab, /^…$/);
		await run(`history.pushState({}, '', '/watch?v=video000000'); 0`, tab);
		assert.match(await badge(tab, /^(OK|!)$/), /^Saved: 4 notes/);
		await call('Target.closeTarget', { targetId: tab.targetId });
	} finally { await run('FileSystemDirectoryHandle.prototype.entries = entries; 0'); }
	assert.deepEqual(await everything('Slow'), VIDEOS);
	await use('Web');
});

test('without a folder a playlist leads to the page that asks for one', options, async () => {
	const LIST = 'https://www.youtube.com/playlist?list=PL1_';
	await run('chrome.storage.local.set({ direct: false })');
	try {
		const tab = await open(LIST, youtube());
		await click(tab);
		const page = await own(`import.html?${new URLSearchParams({ link: LIST })}`, true);
		await click(page); // The second one of a double click lands here.
		await until(() => run(`document.getElementById('count')?.textContent === '1 page' && !document.getElementById('choose').hidden`, page).catch(() => false), 'the playlist');
		assert.equal(await run(`chrome.tabs.query({ url: chrome.runtime.getURL('import.html*') }).then(([{ id }]) => chrome.action.getBadgeText({ tabId: id }))`), '');
		assert.equal(await run(`document.getElementById('start').disabled && !document.getElementById('pick').disabled`, page), true);
		assert.deepEqual(await run('sent.splice(0)'), []);
		await badge(tab, /^$/);
		await call('Target.closeTarget', { targetId: page.targetId });
	} finally { await run('chrome.storage.local.set({ direct: true })'); }
	await sleep(700); // Until then a click is the second one of a double click.
});

test('the preview can also use another folder, Obsidian, the clipboard or a download', options, async () => {
	const tab = await open('https://a.test/ways', () => html(ARTICLE));
	await click(tab); // Gives access to the page.
	await badge(tab, /^OK$/);
	const downloads = path.join(dir, 'downloads');
	await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
	await call('Browser.grantPermissions', { permissions: ['clipboardReadWrite'], origin: `chrome-extension://${extension}` });
	const popup = await openPreview(tab);
	await call('Emulation.setFocusEmulationEnabled', { enabled: true }, popup.sessionId);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	const status = () => run(`document.getElementById('status').textContent`, popup);
	assert.equal(await run(`document.getElementById('folder').value + document.getElementById('where').textContent`, popup), 'Subfolder in “Web”');
	await run(`document.getElementById('name').value = 'My: way'; document.getElementById('text').value = 'Näive text'; document.getElementById('folder').value = '../To read'; document.getElementById('save').click()`, popup);
	await until(async () => /^Not saved: A subfolder cannot/.test(await status()), 'the refusal');
	await run(`document.getElementById('folder').value = ' To read/ Ferns '; 0`, popup);

	await act(`document.getElementById('more').click()`, popup);
	assert.equal(await run(`document.getElementById('ways').matches(':popover-open') && !document.getElementById('obsidian').hidden`, popup), true);
	await act(`document.getElementById('copy').click()`, popup);
	await until(async () => /to the clipboard/.test(await status()), 'the copy');
	assert.equal(await run('navigator.clipboard.readText()', popup), 'Näive text');
	assert.equal(await run(`document.getElementById('ways').matches(':popover-open') || document.getElementById('more').disabled`, popup), false);
	await act(`document.getElementById('download').click()`, popup);
	const file = path.join(downloads, 'My way.md');
	await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8') === 'Näive text', 'the download');

	await run(`globalThis.sent = []; { const { update } = chrome.tabs; chrome.tabs.update = async (id, what) => { sent.push(what.url); }; } globalThis.close = () => {}; 0`, popup);
	await act(`document.getElementById('obsidian').click()`, popup);
	const note = new URL(await until(() => run('sent[0]', popup), 'the address for Obsidian')).searchParams;
	assert.deepEqual([note.get('file'), note.get('content')], ['Web/To read/To read/Ferns/My way', 'Näive text']);
	assert.equal(await run(`document.getElementById('save').disabled`, popup), true, 'nothing twice while the window closes');
	await call('Target.closeTarget', { targetId: popup.targetId });

	const look = async () => {
		const it = await openPreview(tab);
		await call('Emulation.setFocusEmulationEnabled', { enabled: true }, it.sessionId);
		await until(() => run(`document.getElementById('save')?.disabled === false`, it).catch(() => false), 'the preview again');
		return it;
	};
	// A long note goes through the clipboard, and the page must not notice that: it could put its own text there.
	await run(`globalThis.copies = 0; addEventListener('copy', () => { copies++; }, true); 0`, tab);
	const long = await look();
	await run(`globalThis.sent = []; chrome.tabs.update = async (id, what) => { sent.push(what.url); }; globalThis.close = () => {}; document.getElementById('text').value = 'ä'.repeat(50000); 0`, long);
	await act(`document.getElementById('obsidian').click()`, long);
	assert.match(await until(() => run('sent[0]', long), 'the address for Obsidian'), /&clipboard$/);
	assert.equal(await run('navigator.clipboard.readText().then((text) => text.length)', long), 50000);
	assert.equal(await run('copies', tab), 0);
	await call('Target.closeTarget', { targetId: long.targetId });

	// What somebody typed is still there after the folder could not be written.
	const failed = await look();
	await run(`globalThis.real = FileSystemDirectoryHandle.prototype.getFileHandle; FileSystemDirectoryHandle.prototype.getFileHandle = async () => { throw new DOMException('no', 'NoModificationAllowedError'); }; 0`);
	await act(`document.getElementById('name').value = 'Kept'; document.getElementById('save').click()`, failed);
	await until(() => run(`/^Not saved/.test(document.getElementById('status').textContent)`, failed), 'the refusal of the folder');
	await run(`FileSystemDirectoryHandle.prototype.getFileHandle = real; 0`);
	await call('Target.closeTarget', { targetId: failed.targetId });

	const next = await look();
	assert.equal(await run(`document.getElementById('name').value`, next), 'Kept');
	await act(`document.getElementById('name').value = 'My way'; document.getElementById('text').value = 'Näive text'; document.getElementById('folder').value = ' To read/ Ferns '; document.getElementById('save').click()`, next);
	const saved = `navigator.storage.getDirectory().then(async (all) => {
		for (const name of ['Web', 'To read', 'Ferns']) all = await all.getDirectoryHandle(name);
		return (await (await all.getFileHandle('My way.md')).getFile()).text();
	}).catch(() => '')`;
	assert.equal(await until(() => run(saved), 'the note in its folder'), 'Näive text');
	assert.match(await until(() => run(`document.getElementById('first').hidden ? '' : document.getElementById('status').textContent`, next), 'the word about the note'), /^Saved To read\/Ferns\/My way\.md in “Web”$/);
	assert.match(await badge(tab, /^OK$/), /^Saved: To read\/Ferns\/My way\.md, in the folder “Web”/);
	assert.deepEqual(await run(`chrome.storage.session.get('draft')`), {}, 'a saved note is no draft');
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === next.targetId), 'the preview to close');
});

test('a rule of the options gives the notes of a website their folder and more tags', options, async () => {
	await use('Rules');
	const page = await own('options.html');
	const at = (id, what = 'value') => run(`document.getElementById('${id}')?.${what}`, page);
	const type = (id, text) => run(`{ const it = document.getElementById('${id}'); it.value = ${JSON.stringify(text)}; it.dispatchEvent(new Event('input', { bubbles: true })); }`, page);
	const press = (selector) => run(`document.querySelector('${selector}').click()`, page);
	const saved = () => run(`chrome.storage.local.get('rules').then(({ rules }) => rules)`);
	await until(async () => /^Ready/.test(await at('place-status', 'textContent')), 'the options page');
	const before = await saved();
	await press('#add');
	assert.equal(await run('document.activeElement.id', page), 'sites1');
	assert.equal(await run(`document.querySelector('label[for=into1]').textContent`, page), 'Subfolder in “Rules”');
	await type('into1', '/Videos');
	await type('extra1', 'two words');
	await press('form button.main');
	assert.match(await until(() => at('sites1-problem', 'textContent'), 'the missing website'), /^Enter a website/);
	assert.match(await at('into1-problem', 'textContent'), /^This folder cannot start with/);
	assert.match(await at('extra1-problem', 'textContent'), /“two words”/);
	await type('sites1', 'youtube vimeo.com');
	await press('form button.main');
	await until(async () => /is not a website/.test(await at('sites1-problem', 'textContent')), 'the wrong website');
	assert.deepEqual(await saved(), before);

	await type('sites1', 'https://www.Ruled.test/, youtube.com');
	await type('into1', ' Videos / Long ');
	await type('extra1', '#video');
	await press('#add'); // One without anything in it is left out.
	await press('form button.main');
	await until(async () => await at('status', 'textContent') === 'Saved.', 'the rule to be saved');
	assert.deepEqual(await saved(), [{ sites: ['ruled.test', 'youtube.com'], folder: 'Videos/Long', tags: ['video'] }]);
	assert.equal(await run(`document.querySelectorAll('.rule').length`, page), 1);

	const tab = await open('https://m.ruled.test/one', () => html(ARTICLE));
	await click(tab);
	await badge(tab, /^OK$/);
	assert.deepEqual(await everything('Rules'), ['Videos/Long/Hello.md']);
	// The preview shows the folder, and there it can be another one.
	const popup = await openPreview(tab);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	assert.equal(await run(`document.getElementById('folder').value`, popup), 'Videos/Long');
	assert.match(await run(`document.getElementById('text').value`, popup), /\n  - "video"\n---\n/);
	await act(`document.getElementById('folder').value = ''; document.getElementById('save').click()`, popup);
	await until(async () => (await everything('Rules')).includes('Hello.md'), 'the note without the folder');
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === popup.targetId), 'the preview to close');
	// A playlist goes there as its videos do.
	const list = await open('https://www.youtube.com/playlist?list=PL1', youtube({ count: 1 }));
	await click(list);
	await badge(list, /^OK$/);
	const other = await open('https://a.test/unruled', () => html(ARTICLE));
	await click(other);
	await badge(other, /^OK$/);
	assert.deepEqual(await everything('Rules'), ['Hello 1.md', 'Hello.md', 'Videos/Long/Hello.md', 'Videos/Long/My list/Title video000000.md']);

	await press('.rule button');
	assert.equal(await run('document.activeElement.id', page), 'add');
	await press('form button.main');
	await until(async () => await at('status', 'textContent') === 'Saved.', 'the rule to be gone');
	assert.deepEqual(await saved(), []);
	for (const { targetId } of [page, tab, list, other]) await call('Target.closeTarget', { targetId });
	await use('Web');
});

test('the menus add to the daily note or the one of the options', options, async () => {
	const page = await own('options.html');
	const at = (id, what = 'value') => run(`document.getElementById('${id}')?.${what}`, page);
	const type = async (text) => {
		await run(`{ const it = document.getElementById('collect'); it.value = ${JSON.stringify(text)}; it.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('form button.main').click(); }`, page);
	};
	await until(async () => /^Ready/.test(await at('place-status', 'textContent')), 'the options page');
	await type('/Reading list');
	await until(async () => /^Enter a note inside the vault/.test(await at('collect-problem', 'textContent')), 'the refusal');
	await type(' Lists / Reading list.md');
	await until(async () => await at('status', 'textContent') === 'Saved.', 'the note to be saved');
	assert.equal(await at('collect'), 'Lists/Reading list');
	await call('Target.closeTarget', { targetId: page.targetId });

	const tab = await open('https://a.test/add', () => html(ARTICLE));
	await click(tab); // Gives access to the page, as the menu does.
	await badge(tab, /^OK$/);
	await run('sent.splice(0); 0');
	await choose('daily', tab);
	assert.match(await badge(tab, /^→$/), /^Sent to Obsidian: daily note\nNothing added\?/);
	const [daily] = await run('sent.splice(0)');
	assert.match(daily, /^obsidian:\/\/daily\?(?:vault=[^&]+&)?append&content=/);
	assert.match(new URL(daily).searchParams.get('content'), /^## \[Hello\]\(https:\/\/a\.test\/add\)\n\nSome words here/);
	// Selected text only, such as a quote.
	await run(`getSelection().selectAllChildren(document.querySelector('h1'))`, tab);
	await choose('collect', tab);
	const added = (await until(async () => (await run('sent.splice(0)'))[0], 'the quote'));
	const { searchParams } = new URL(added);
	assert.ok(added.startsWith('obsidian://new?') && searchParams.has('append'));
	assert.equal(searchParams.get('file'), 'Lists/Reading list');
	assert.match(searchParams.get('content'), /^## \[Hello\]\(https:\/\/a\.test\/add\)\n\n(?:# )?Hello$/);
	await run('getSelection().removeAllRanges()', tab);

	const popup = await openPreview(tab);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	assert.deepEqual(await run(`[...document.querySelectorAll('#ways button')].filter((it) => !it.hidden).map((it) => it.textContent)`, popup), ['Open in Obsidian', 'Add to daily note', 'Add to “Reading list”', 'Copy to clipboard', 'Download as file']);
	await run(`globalThis.sent = []; chrome.tabs.update = async (id, what) => { sent.push(what.url); }; globalThis.close = () => {}; 0`, popup);
	await act(`document.getElementById('name').value = 'Mine'; document.getElementById('text').value = '---\\ntags:\\n---\\nMy words'; document.getElementById('collect').click()`, popup);
	const mine = new URL(await until(() => run('sent[0]', popup), 'the address for Obsidian')).searchParams;
	assert.deepEqual([mine.get('file'), mine.get('content')], ['Lists/Reading list', '## [Mine](https://a.test/add)\n\nMy words']);
	for (const { targetId } of [popup, tab]) await call('Target.closeTarget', { targetId });
	await run(`chrome.storage.local.remove('collect')`);
});

test('the menu copies and downloads without Obsidian and without saving', options, async () => {
	const tab = await open('https://a.test/menu', () => html(`<script>
		addEventListener('click', (event) => event.preventDefault(), true);
	</script>${ARTICLE.replaceAll('Hello', 'Menu: page')}`));
	await click(tab); // Gives access to the page, as the menu does. Nobody can open that here.
	await badge(tab, /^OK$/);
	await choose('copy', tab);
	await until(async () => /^Copied: Menu: page$/.test(await run(`chrome.action.getTitle({ tabId: ${tab.id} })`)), 'the copy');
	await call('Browser.grantPermissions', { permissions: ['clipboardReadWrite'], origin: 'https://a.test' });
	await call('Emulation.setFocusEmulationEnabled', { enabled: true }, tab.sessionId);
	const text = await run('navigator.clipboard.readText()', tab);
	assert.match(text, /^---\ntitle: "Menu: page"\n[^]*Some words here/);
	const downloads = path.join(dir, 'menu');
	await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
	const file = path.join(downloads, 'Menu page.md');
	// Twice, as the browser could hold back the second one. Controlled like this it writes over the file of the first.
	for (let i = 0; i < 2; i++) {
		await choose('download', tab);
		await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text, `download ${i + 1}`);
		await badge(tab, /^OK$/);
		fs.rmSync(file);
		await sleep(300);
	}
	const closed = await open('https://a.test/closed', () => [200, 'text/html', ARTICLE, [{ name: 'content-security-policy', value: 'sandbox' }]]);
	await click(closed);
	await badge(closed, /^OK$/);
	await choose('download', closed);
	assert.match(await badge(closed, /^!$/), /^Not downloaded: This page does not allow it/);
	assert.deepEqual(await run('sent.splice(0)'), []);
	assert.deepEqual(await run(`navigator.storage.getDirectory().then((all) => all.getDirectoryHandle('Web')).then(async (web) => { const all = []; for await (const name of web.keys()) if (/^Menu/.test(name)) all.push(name); return all; })`), ['Menu page.md'], 'only what the click saved');
});

test('without access to the folder nothing is lost silently, and Obsidian can have the notes again', options, async () => {
	const tab = await open('https://a.test/no', () => html(ARTICLE));
	await run(`globalThis.ask = FileSystemHandle.prototype.queryPermission; FileSystemHandle.prototype.queryPermission = async () => 'prompt'; 0`);
	await click(tab);
	assert.match(await badge(tab, /^!$/), /^Not saved: knips may no longer save in the folder “Web”/);
	// The page asks for the access, and comes back to show whether it stays.
	let page = await own('options.html', true);
	const text = (id) => run(`document.getElementById('${id}')?.textContent`, page);
	const again = () => run(`document.dispatchEvent(new Event('visibilitychange')); 0`, page);
	await until(async () => /^Ready/.test(await text('place-status')), 'the options page');
	await run(`FileSystemHandle.prototype.queryPermission = async () => 'prompt'; FileSystemHandle.prototype.requestPermission = async () => globalThis.reply; globalThis.reply = 'denied'; 0`, page);
	await again();
	await until(() => run(`!document.getElementById('last').hidden && !document.getElementById('place-status').textContent`, page), 'the last step');
	await act(`document.getElementById('allow').click()`, page);
	await until(async () => /needs access to this folder/.test(await text('place-problem')), 'the refusal');
	await act(`globalThis.reply = 'granted'; document.getElementById('allow').click()`, page);
	await until(async () => !(await targets('page')).some(({ targetId }) => targetId === page.targetId), 'the options page to go away');
	page = await own('options.html', true);
	await until(async () => /^Ready/.test(await text('place-status')), 'the folder to be ready');
	await run(`FileSystemHandle.prototype.queryPermission = ask; navigator.storage.getDirectory().then((all) => all.removeEntry('Web', { recursive: true }))`);
	await sleep(700);
	await click(tab);
	await until(async () => /knips can’t access/.test((await run(`chrome.action.getTitle({ tabId: ${tab.id} })`))), 'the reason');
	// The page was open all the time and is only brought to the front.
	await again();
	await until(async () => /knips can’t access/.test(await text('place-problem')) && !await text('place-status'), 'the same on the options page');
	const popup = await openPreview(tab);
	await until(() => run(`/knips can’t access/.test(document.getElementById('status')?.textContent) && !document.getElementById('setup').hidden`, popup).catch(() => false), 'the preview to say so before anybody writes');
	await call('Target.closeTarget', { targetId: popup.targetId });
	await act(`document.querySelector('[value=obsidian]').click()`, page);
	await until(() => run(`chrome.storage.local.get('direct').then(({ direct }) => direct === false)`), 'the choice to be saved');
	await call('Target.closeTarget', { targetId: page.targetId });
	await sleep(700);
	await click(tab);
	assert.match(await badge(tab, /^→$/), /Sent to Obsidian/);
	await last();
});

test('without a way to choose a folder, Obsidian can still have the notes again', options, async () => {
	await run('chrome.storage.local.set({ direct: true })');
	const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
	const page = await call('Target.attachToTarget', { targetId, flatten: true });
	await call('Page.enable', {}, page.sessionId);
	await call('Page.addScriptToEvaluateOnNewDocument', { source: 'delete globalThis.showDirectoryPicker;' }, page.sessionId);
	await call('Page.navigate', { url: `chrome-extension://${extension}/options.html` }, page.sessionId);
	await until(() => run(`document.getElementById('how')?.hidden === false && document.querySelector('[value=direct]').checked`, page).catch(() => false), 'the choice');
	assert.equal(await run(`document.getElementById('pick').hidden`, page), true);
	await act(`document.querySelector('[value=obsidian]').click()`, page);
	await until(() => run(`chrome.storage.local.get('direct').then(({ direct }) => direct === false)`), 'the choice to be saved');
	// Then there is no choice any more, as in Firefox, but the page still says what happens to the clipboard.
	await call('Page.reload', {}, page.sessionId);
	await until(() => run(`document.getElementById('links').hidden && document.getElementById('how').hidden && /uses the clipboard/.test(document.querySelector('form').innerText)`, page).catch(() => false), 'the hint without the choice');
	// Right after the installation nobody is asked there, and no click asks later.
	await run('chrome.storage.local.clear()');
	await call('Page.navigate', { url: `chrome-extension://${extension}/options.html?first` }, page.sessionId);
	await until(() => run(`chrome.storage.local.get('direct').then(({ direct }) => direct === false)`), 'the only answer there is');
	await call('Target.closeTarget', { targetId });
});
