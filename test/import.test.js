// The import page in a real Chromium: with the real host, and as in the store, where it writes into a folder
// itself. All websites are one server in this file. The dialog for the access to all websites cannot be
// answered here, so the copy of the extension already has this access.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from '../tools/manifests.mjs';
import { badge, call, catchTabs, choose as fromMenu, click as clickIcon, dir, extension, files, options, pause, root, run, skip, sleep, start, stop, targets, until, youtube } from './chromium.js';

const article = (name) => `<title>${name}</title><article><h1>${name}</h1><p>${`Some words about ${name}, and more. `.repeat(30)}</p></article>`;
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"></svg>';
/** The addresses that were loaded, and how many at once at most, in all and for one website. */
let asked, open, most, tries, port;

function answer(request, response) {
	const { host } = request.headers;
	const { pathname, search } = new URL(request.url, 'http://x');
	if (pathname === '/favicon.ico') return response.writeHead(404).end();
	asked.push(host + pathname + search);
	open.push(host);
	most.all = Math.max(most.all, open.length);
	most.site = Math.max(most.site, open.filter((name) => name === host).length);
	response.on('close', () => open.splice(open.indexOf(host), 1));
	const send = (status, body, headers = {}) => setTimeout(() => response.writeHead(status, { 'content-type': 'text/html', ...headers }).end(body), 50);
	if (pathname === '/gone') return send(404, article('Not found'));
	if (pathname === '/busy') return send(429, article('Slow down'));
	if (pathname === '/broken') return send(tries[host]++ ? 200 : 500, article(`Repaired ${host}`));
	if (pathname === '/error') return send(500, article('Error'));
	if (pathname === '/home') return send(302, '', { location: `http://127.0.0.1:${port}/secret` });
	if (pathname === '/go') return send(302, '', { location: 'http://r.test/one' });
	// Pictures: no other website may use those of pics.test, and two are none.
	if (pathname === '/pictures') return send(200, article(`Pictures ${host}`).replace('</article>', `${['/one%20(1).png', 'http://pics.test/two.svg', '/gone.png', '/page.png', '/one%20(1).png'].map((src) => `<figure><img src="${src}" width="400" height="300" alt="A [picture]"></figure><p>Some words between the pictures.</p>`).join('')}</article>`));
	// Quick for the page, and slow for knips, which asks later.
	if (pathname === '/long') return send(200, article(`Long ${host}`).replace('</article>', '<figure><img src="/long.svg" width="400" height="300" alt="Slow"></figure><p>Some words after the picture.</p></article>'));
	if (pathname === '/long.svg') return void setTimeout(() => send(200, PICTURE, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }), asked.filter((url) => url.endsWith('/long.svg')).length > 1 ? 2000 : 0);
	if (pathname.endsWith('.svg') || pathname.startsWith('/one%20')) return send(200, PICTURE, { 'content-type': 'image/svg+xml; charset=utf-8', 'cross-origin-resource-policy': 'same-origin' });
	if (pathname === '/gone.png') return send(404, PICTURE, { 'content-type': 'image/svg+xml' });
	// Slow to read, and made for that.
	if (pathname === '/hostile') return send(200, article('Hostile').replace('<title>Hostile', `<title>a${'&nbsp;'.repeat(100_000)}b`));
	if (pathname === '/moved') return send(302, '', { location: '/one' });
	if (pathname === '/pdf') return send(200, '%PDF-1.4', { 'content-type': 'application/pdf' });
	if (pathname === '/download') return send(200, 'x', { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=x.bin' });
	if (pathname === '/never') return void response.writeHead(200, { 'content-type': 'text/html' }).write('<title>Never</title><p>One');
	if (pathname === '/silent') return;
	// Asks whether it may be left.
	if (pathname === '/editor') return send(200, `${article(`Editor ${host}`)}<script>onbeforeunload = (event) => { event.preventDefault(); return 1; }</script>`);
	// Loaded, but for a picture that never comes.
	if (pathname === '/picture') return send(200, `${article('Picture')}<img src="/silent">`);
	// The text comes from the server, as a timer of a page in the background can be a second late.
	if (pathname === '/menu') return send(200, `<title>Menu</title><nav>${'<a href="/x">An entry of the menu</a> '.repeat(60)}</nav><main></main><script>fetch('/menu-text').then((reply) => reply.text()).then((text) => { document.querySelector('main').innerHTML = text; })</script>`);
	if (pathname === '/menu-text') return void setTimeout(() => send(200, article('Menu').replace('<title>Menu</title>', '')), 1000);
	// Empty at first, and then somewhere else while knips waits for text.
	if (pathname === '/escape') return send(200, `<title>Escape</title><main></main><script>fetch('/escape-now').then(() => { location.href = 'http://127.0.0.1:${port}/secret'; })</script>`);
	if (pathname === '/escape-now') return void setTimeout(() => send(200, ''), 2300);
	if (pathname === '/later') return send(200, `<title>Later</title><main></main><script>setTimeout(() => { document.querySelector('main').innerHTML = ${JSON.stringify(article('Later').replace('</title>', ''))}; }, 250)</script>`);
	send(200, article(`Page ${host.split('.')[0]}${pathname.replaceAll('/', ' ')}`));
}

const server = http.createServer(answer);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-import-'));
let page;

/** Starts the browser with a copy of the extension that has shorter times and access to all websites. */
async function begin(change) {
	page = undefined;
	asked = []; open = []; most = { all: 0, site: 0 }; tries = { 'broken.test': 0, 'b2.test': 0 };
	if (skip) return;
	await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
	({ port } = server.address());
	fs.rmSync(folder, { recursive: true });
	fs.cpSync(`${root}/extension`, folder, { recursive: true });
	let script = fs.readFileSync(`${folder}/import.js`, 'utf8');
	for (const [name, ms] of [['PAUSE', 100], ['LOADING', 2500], ['GROWING', 1500]]) {
		const changed = script.replace(new RegExp(`const ${name} = [\\d_]+;`), `const ${name} = ${ms};`);
		assert.notEqual(changed, script, name);
		script = changed;
	}
	fs.writeFileSync(`${folder}/import.js`, script);
	const { optional_host_permissions: host_permissions, ...manifest } = change(JSON.parse(fs.readFileSync(`${folder}/manifest.json`)));
	assert.deepEqual(host_permissions, ['http://*/*', 'https://*/*']);
	fs.writeFileSync(`${folder}/manifest.json`, JSON.stringify({ ...manifest, host_permissions }));
	// 127.0.0.1 can be reached, so that a page can lead there.
	await start(folder, `MAP *.test 127.0.0.1:${port}, EXCLUDE 127.0.0.1, MAP * ~NOTFOUND`);
}

async function end() {
	await stop();
	server.closeAllConnections();
	await new Promise((resolve) => { server.close(resolve); });
}

/** Like run, but what it does counts as a click of the user. */
async function act(expression) {
	const { exceptionDetails } = await call('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true }, page.sessionId);
	assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
}
const click = (id) => act(`document.getElementById('${id}').click()`);
const text = (id) => run(`document.getElementById('${id}').textContent`, page);
const items = (id) => run(`[...document.querySelectorAll('#${id} li')].map((it) => it.textContent)`, page);
const numbers = async () => [await text('saved'), await text('known'), await text('failed')].map(Number);
const done = (pattern = /^Done$/) => until(async () => (await run(`!document.getElementById('after').hidden`, page)) && pattern.test(await text('state')), `the end, ${pattern}`, 20_000)
	.catch(async (error) => { throw new Error(`${error.message}: ${await run('document.body.innerText', page)}`); });
const webTabs = async () => (await targets('page')).filter(({ url }) => !url.startsWith('chrome-extension:') && url !== 'about:blank').map(({ url }) => url);

async function openPage() {
	if (page) await call('Target.closeTarget', { targetId: page.targetId });
	const { targetId } = await call('Target.createTarget', { url: `chrome-extension://${extension}/import.html` });
	page = { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }) };
	await until(() => run(`document.readyState === 'complete' && Boolean(document.getElementById('input'))`, page), 'the import page');
	await sleep(200);
	await run(`navigator.locks.request('access', () => {})`, page); // The page gives back at its start what another run left, and may still be at it.
	// Notes when the access is asked for and given back.
	await run(`globalThis.access = [];
		for (const name of ['request', 'remove']) {
			const real = chrome.permissions[name].bind(chrome.permissions);
			chrome.permissions[name] = (what) => { access.push(name); return real(what); };
		}
		URL.createObjectURL = ((real) => (blob) => { globalThis.blob = blob; return real(blob); })(URL.createObjectURL.bind(URL)); 0`, page);
}

/** Gives the page a file as the file picker does. */
const choose = (name, content) => act(`{
	const data = new DataTransfer();
	data.items.add(new File([${JSON.stringify(content)}], ${JSON.stringify(name)}));
	const input = document.getElementById('file');
	input.files = data.files;
	input.dispatchEvent(new Event('change'));
}`).then(() => until(() => run(`!document.getElementById('choose').hidden || document.getElementById('input-problem').textContent !== ''`, page), 'the links'));

const paste = (...links) => act(`document.getElementById('text').value = ${JSON.stringify(links.join('\n'))}; document.querySelector('#paste button').click()`);

const link = (url, title = 'x') => `<DT><A HREF="${url}">${title}</A>`;
const BOOKMARKS = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
<DT><H3>Bar</H3><DL><p>${link('http://a.test/one', 'First [1]')}${link('http://a.test/two', 'Second')}
	<DT><H3>Deep: er</H3><DL><p>${link('http://b.test/one', 'Third')}${link('http://a.test/one#again')}${link('http://192.168.0.1/')}</DL><p>
	<DT><H3>Not this</H3><DL><p>${link('http://c.test/one')}</DL><p>
</DL><p>${link('http://d.test/one', 'Loose')}</DL>`;

const start3 = async () => {
	await openPage();
	await choose('bookmarks.html', BOOKMARKS);
};

describe('with the host program', () => {
	before(() => begin((manifest) => manifest));
	after(end);
	const list = () => files('notes');
	const clear = () => { for (const name of fs.readdirSync(`${dir}/notes`)) fs.rmSync(`${dir}/notes/${name}`, { recursive: true }); asked = []; };

	test('shows what it found before anything is loaded', options, async () => {
		await start3();
		assert.equal(await text('count'), '5 pages');
		assert.deepEqual(await run(`[...document.querySelectorAll('#tree label')].map((it) => it.textContent.trim())`, page), ['Bar 4', 'Deep: er 1', 'Not this 1', 'Not in a folder 1']);
		assert.deepEqual(await items('skipped'), ['http://a.test/one#again: This page is already in the list.', 'http://192.168.0.1/: This is an address in your own network or on this computer.']);
		const boxes = () => run(`[...document.querySelectorAll('#tree input')].map((it) => (it.indeterminate ? '-' : it.checked ? 'x' : ' ')).join('')`, page);
		assert.equal(await boxes(), 'xxxx');
		await act(`document.querySelectorAll('#tree input')[2].click()`);
		assert.equal(await boxes(), '-x x');
		assert.equal(await text('count'), '4 of 5 pages');
		await act(`document.querySelectorAll('#tree input')[0].click()`);
		assert.equal(await boxes(), '   x');
		assert.deepEqual([asked, await run('access', page)], [[], []]);
		await choose('nothing.txt', 'No link in here');
		assert.equal(await text('input-problem'), 'There are no links here.');
		await act(`{
			const data = new DataTransfer();
			data.items.add(new File(['[x](https://a.test/)'], 'list.md'));
			document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
		}`);
		await until(async () => await text('count') === '1 page', 'the dropped file');
	});

	test('saves the chosen folders, writes the list, and a second run loads nothing', options, async () => {
		await start3();
		await act(`document.querySelectorAll('#tree input')[2].click()`);
		await click('contents');
		await click('start');
		await until(() => run(`document.getElementById('stop').offsetParent !== null`, page), 'the start');
		assert.equal(await run(`dispatchEvent(new Event('beforeunload', { cancelable: true }))`, page), false, 'closing asks');
		await done();
		assert.deepEqual(await numbers(), [4, 0, 0]);
		const contents = list().find((name) => name.startsWith('Saved links'));
		assert.deepEqual(list().filter((name) => name !== contents), ['Bar/Deep er/Page b one.md', 'Bar/Page a one.md', 'Bar/Page a two.md', 'Page d one.md']);
		assert.equal(fs.readFileSync(`${dir}/notes/${contents}`, 'utf8'), '## Bar\n\n- [First \\[1\\]](Bar/Page%20a%20one.md)\n- [Second](Bar/Page%20a%20two.md)\n\n## Bar / Deep: er\n\n- [Third](Bar/Deep%20er/Page%20b%20one.md)\n- [Loose](Page%20d%20one.md)\n');
		assert.match(fs.readFileSync(`${dir}/notes/Bar/Page a one.md`, 'utf8'), /source: "http:\/\/a\.test\/one"\n[^]*Some words about/);
		assert.ok(!asked.some((url) => url.startsWith('c.test')));
		assert.deepEqual(most.site, 1);
		assert.ok(most.all <= 3);
		assert.deepEqual(await run('access', page), ['request', 'remove']);
		assert.equal(await run(`dispatchEvent(new Event('beforeunload', { cancelable: true }))`, page), true);
		assert.deepEqual(await webTabs(), []);

		asked = [];
		await start3();
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 4, 0]);
		assert.deepEqual(asked, ['c.test/one']);
	});

	test('undo moves the notes of this run to the trash, and the empty folders go', options, async () => {
		clear();
		fs.mkdirSync(`${dir}/notes/Bar`);
		fs.writeFileSync(`${dir}/notes/Bar/Mine.md`, 'mine');
		await start3();
		await click('contents');
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [5, 0, 0]);
		await run('globalThis.confirm = (text) => { globalThis.question = text; return false; }; 0', page);
		await click('undo');
		assert.equal(await run('question', page), 'Move 6 notes from this import to the trash?');
		assert.equal(Object.keys(files('notes')).length, 7, 'nothing goes without a yes');
		await run('globalThis.confirm = () => true; 0', page);
		await click('undo');
		assert.equal(await until(async () => /^Moved/.test(await text('undone')) && text('undone'), 'undo'), 'Moved to the trash: 6 notes.');
		assert.deepEqual(fs.readdirSync(`${dir}/notes`, { recursive: true }).sort(), ['Bar', 'Bar/Mine.md']);
		assert.equal(await run(`document.getElementById('undo').hidden`, page), true);
	});

	test('a page with a long menu gets more time for its text', options, async () => {
		clear();
		await openPage();
		await paste('http://m.test/menu');
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 0, 0], (await items('failures')).join('\n'));
		assert.match(fs.readFileSync(`${dir}/notes/Menu.md`, 'utf8'), /Some words about Menu/);
	});

	test('failures have a reason, and only they are tried again', options, async () => {
		clear();
		await openPage();
		await paste('http://a.test/one', 'http://b.test/moved', 'http://b.test/one', 'http://a.test/gone', 'http://broken.test/broken', 'http://p.test/pdf', 'http://q.test/download', 'http://e.test/home', 'http://f.test/escape', 'http://unknown.example/', 'http://l.test/later');
		await click('start');
		await done();
		const why = Object.fromEntries((await items('failures')).map((it) => /^(\S+): (.*)$/.exec(it).slice(1)));
		for (const link of ['http://e.test/home', 'http://f.test/escape']) {
			assert.match(why[link], /leads to http:\/\/127\.0\.0\.1:\d+\/secret\. .*own network/);
			delete why[link];
		}
		// Now and then the browser closes the tab of a download.
		why['http://q.test/download'] = why['http://q.test/download'].replace(', or its tab was closed', '');
		assert.deepEqual(why, {
			'http://a.test/gone': 'The website answered with error 404.',
			'http://broken.test/broken': 'The website answered with error 500.',
			'http://p.test/pdf': 'This is a file, not a page (application/pdf).',
			'http://q.test/download': 'There is no page at this address.',
			'http://unknown.example/': 'The website cannot be reached.',
		});
		assert.deepEqual(await numbers(), [3, 1, 7]);
		assert.deepEqual(list(), ['Later.md', 'Page a one.md', 'Page b one.md']);
		assert.match(fs.readFileSync(`${dir}/notes/Later.md`, 'utf8'), /Some words about Later/);

		await click('report');
		const report = JSON.parse(await run('blob.text()', page));
		assert.deepEqual(Object.keys(report), ['knips', 'started', 'ended', 'saved', 'known', 'failed', 'noTranscript', 'leftOut']);
		assert.deepEqual([report.saved.length, report.known, report.failed.length], [3, [{ url: 'http://b.test/one', title: '', file: 'Page b one.md' }], 7]);
		assert.equal(report.saved[0].file, 'Page a one.md');
		assert.ok(report.started <= report.saved[0].savedAt && report.saved[0].savedAt <= report.ended);

		asked = [];
		await click('again');
		await until(async () => await text('state') === 'Running', 'another try').catch(() => {});
		await done();
		assert.deepEqual(await numbers(), [4, 1, 6]);
		assert.ok(asked.includes('broken.test/broken') && !asked.includes('a.test/one'));
		assert.deepEqual(await webTabs(), []);
	});

	test('a website that wants a break, or fails three times, gets one', options, async () => {
		clear();
		await openPage();
		await paste('http://busy.test/busy', 'http://busy.test/1', 'http://busy.test/2', ...['a', 'b', 'c', 'd', 'e'].map((x) => `http://bad.test/error?${x}`), ...['a', 'b', 'c', 'd'].map((x) => `http://old.test/gone?${x}`), 'http://old.test/fine', 'http://a.test/one');
		await click('start');
		await done();
		assert.deepEqual(asked.filter((url) => url.startsWith('busy')), ['busy.test/busy']);
		assert.equal(asked.filter((url) => url.startsWith('bad')).length, 3);
		assert.deepEqual(list(), ['Page a one.md', 'Page old fine.md']);
		const why = await items('failures');
		assert.ok(why.includes('http://busy.test/1: busy.test asks for a break. Try this page again later.'), why.join('\n'));
		assert.ok(why.includes('http://bad.test/error?e: 3 pages of bad.test failed in a row. Try this page again later.'));
		assert.deepEqual(await numbers(), [2, 0, 12]);
		// What nobody tried comes first now.
		asked = [];
		await click('again');
		await until(() => asked.length > 6, 'another try');
		await done();
		assert.equal(asked.find((url) => url.startsWith('bad')), 'bad.test/error?d');
	});

	test('pages that never finish do not hold up the others', { ...options, timeout: 40_000 }, async () => {
		clear();
		await openPage();
		await paste('http://a.test/never', 'http://b.test/silent', 'http://c.test/picture', 'http://c.test/one');
		await click('start');
		await done();
		assert.deepEqual((await items('failures')).sort(), ['http://a.test/never: The page was not loaded after 2.5 seconds.', 'http://b.test/silent: The website did not answer.']);
		assert.deepEqual(list(), ['Page c one.md', 'Picture.md']);
		assert.deepEqual(await webTabs(), []);
	});

	test('stop closes the tabs, and the rest can be saved later', options, async () => {
		clear();
		await openPage();
		await paste(...Array.from({ length: 8 }, (_, i) => `http://a.test/${i}`), 'http://b.test/silent');
		await click('start');
		await until(() => list().length >= 2, 'two notes');
		await click('stop');
		await done(/^Stopped$/);
		const [saved, , failed] = await numbers();
		assert.equal(saved, list().length);
		assert.equal(saved + failed, 9);
		assert.ok(failed > 1);
		assert.match((await items('failures')).join('\n'), /Stopped before this page was loaded/);
		assert.deepEqual(await webTabs(), []);
		assert.deepEqual(await run('access', page), ['request', 'remove']);
		await paste(...Array.from({ length: 8 }, (_, i) => `http://a.test/${i}`));
		await click('start');
		await until(async () => /^(?!Stopped)/.test(await text('state')), 'the next run');
		await done();
		assert.equal(list().length, 8);
	});

	test('only one page at a time, and closing it closes its tabs', options, async () => {
		clear();
		await openPage();
		await paste('http://b.test/silent');
		await click('start');
		await until(() => asked.includes('b.test/silent'), 'the page');
		const first = page;
		page = undefined;
		await openPage();
		assert.equal(await run(`navigator.locks.query().then(({ held }) => held.length)`, page), 1);
		await paste('http://a.test/one');
		await click('start');
		await until(async () => /Another knips tab/.test(await text('problem')), 'a refusal');
		await call('Target.closeTarget', { targetId: first.targetId });
		await until(async () => !(await webTabs()).length, 'the tab to close', 4000);
		await until(() => open.length === 0, 'the end of the request', 4000);
	});

	test('a playlist becomes a folder with a note for each video', options, async () => {
		clear();
		const LIST = 'https://www.youtube.com/playlist?list=PL1';
		const video = (id) => ({
			videoDetails: { videoId: id, title: `Title ${id}`, author: 'Ada', shortDescription: 'About it.' },
			captions: { playerCaptionsTracklistRenderer: { captionTracks: id === 'video000002' ? [] : [{ baseUrl: `https://www.youtube.com/api/timedtext?v=${id}`, languageCode: 'en', name: { simpleText: 'English' } }] } },
		});
		const lockup = (_, i) => ({ lockupViewModel: { contentId: `video00000${i}`, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
		const data = { contents: [{ itemSectionRenderer: { contents: Array.from({ length: 3 }, lockup) } }], metadata: { playlistMetadataRenderer: { title: 'My list' } } };
		await openPage();
		const release = await catchTabs(({ pathname, searchParams }, body) => {
			if (pathname === '/playlist') return [200, 'text/html', `<title>List</title><script>var ytInitialData = ${JSON.stringify(data)};</script><p>x`];
			if (pathname === '/watch') return [200, 'text/html', `<title>Video</title><script>var ytInitialPlayerResponse = ${JSON.stringify(video(searchParams.get('v')))};</script><p>x`];
			if (pathname.endsWith('/player')) return [200, 'application/json', JSON.stringify(video(JSON.parse(body).videoId))];
			return [200, 'text/xml', '<transcript><text start="0" dur="3">Hello there, this is a sentence.</text></transcript>'];
		});
		try {
			await choose('b.html', `<DL><DT><H3>Videos</H3><DL>${link(LIST)}</DL></DL>`);
			await click('start');
			await done();
		} finally { await release(); }
		assert.deepEqual(list(), ['Videos/My list/Title video000000.md', 'Videos/My list/Title video000001.md']);
		assert.deepEqual(await numbers(), [2, 0, 0]);
		assert.deepEqual(await items('silent'), [`${LIST}: Title video000002`]);
		await run('globalThis.confirm = () => true; 0', page);
		await click('undo');
		await until(async () => /^Moved to the trash: 2 notes/.test(await text('undone')), 'undo');
		assert.deepEqual(fs.readdirSync(`${dir}/notes`), []);
	});

	test('a playlist that YouTube blocks keeps the next ones from being loaded', options, async () => {
		clear();
		const lists = ['PLa', 'PLb', 'PLc'].map((id) => `https://www.youtube.com/playlist?list=${id}`);
		const lockup = (_, i) => ({ lockupViewModel: { contentId: `video00000${i}`, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
		const data = { contents: [{ itemSectionRenderer: { contents: Array.from({ length: 5 }, lockup) } }], metadata: { playlistMetadataRenderer: { title: 'My list' } } };
		const opened = [];
		await openPage();
		const release = await catchTabs(({ pathname, search }) => {
			if (pathname !== '/playlist') return [429, 'text/html', 'no'];
			opened.push(search);
			return [200, 'text/html', `<title>List</title><script>var ytInitialData = ${JSON.stringify(data)};</script><p>x`];
		});
		try {
			await paste(...lists);
			await click('start');
			await done();
		} finally { await release(); }
		assert.deepEqual([...new Set(opened)], ['?list=PLa'], (await items('failures')).join('\n'));
		assert.equal((await items('failures')).filter((it) => /asks for a break/.test(it)).length, 2);
	});

	test('a folder that is gone in the middle of a playlist stops the import', options, async () => {
		clear();
		const lockup = (_, i) => ({ lockupViewModel: { contentId: `video00000${i}`, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
		const data = { contents: [{ itemSectionRenderer: { contents: Array.from({ length: 6 }, lockup) } }], metadata: { playlistMetadataRenderer: { title: 'My list' } } };
		const video = (id) => ({
			videoDetails: { videoId: id, title: `Title ${id}`, author: 'Ada', shortDescription: 'About it.' },
			captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: `https://www.youtube.com/api/timedtext?v=${id}`, languageCode: 'en', name: { simpleText: 'English' } }] } },
		});
		const opened = new Set();
		await openPage();
		const release = await catchTabs(({ pathname, search, searchParams }, body) => {
			if (pathname === '/playlist') {
				opened.add(search);
				return [200, 'text/html', `<title>List</title><script>var ytInitialData = ${JSON.stringify(data)};</script><p>x`];
			}
			const id = searchParams.get('v') ?? (body && JSON.parse(body).videoId);
			// The third is asked for once one of the first two is saved.
			if (id === 'video000002' && fs.existsSync(`${dir}/notes`)) fs.renameSync(`${dir}/notes`, `${dir}/away`);
			if (pathname === '/watch') return [200, 'text/html', `<title>Video</title><script>var ytInitialPlayerResponse = ${JSON.stringify(video(id))};</script><p>x`];
			if (pathname.endsWith('/player')) return [200, 'application/json', JSON.stringify(video(id))];
			return [200, 'text/xml', '<transcript><text start="0" dur="3">Hello there, this is a sentence.</text></transcript>'];
		});
		try {
			await paste(...['PLa', 'PLb'].map((id) => `https://www.youtube.com/playlist?list=${id}`));
			await click('start');
			await done(/^Stopped: There is no folder/);
		} finally {
			await release();
			if (fs.existsSync(`${dir}/away`)) fs.renameSync(`${dir}/away`, `${dir}/notes`);
		}
		assert.deepEqual([...opened], ['?list=PLa']);
		assert.ok((await numbers())[0] >= 1);
	});

	test('a missing template stops the import at the first page', options, async () => {
		clear();
		const config = `${dir}/.config/knips/config`;
		const before = fs.readFileSync(config, 'utf8');
		fs.writeFileSync(config, `${before}\ntemplate = missing\n`);
		await openPage();
		await choose('b.html', `<DL>${[1, 2, 3, 4, 5].map((n) => link(`http://a.test/${n}`)).join('')}</DL>`);
		await click('start');
		await done(/^Stopped: The template is missing/).finally(() => fs.writeFileSync(config, before));
		assert.equal(asked.length, 1);
	});

	test('a usual folder without permission stops the import', options, async () => {
		clear();
		fs.chmodSync(`${dir}/notes`, 0o555);
		await openPage();
		await choose('b.html', `<DL><DT><H3>Bar</H3><DL>${[1, 2, 3, 4, 5].map((n) => link(`http://a.test/${n}`)).join('')}</DL></DL>`);
		await click('start');
		await done(/^Stopped: Could not make/).finally(() => fs.chmodSync(`${dir}/notes`, 0o755));
		assert.equal(asked.length, 1);
	});

	test('files and pages without text do not count against a website', options, async () => {
		clear();
		await openPage();
		await paste('http://p.test/pdf?1', 'http://p.test/pdf?2', 'http://p.test/pdf?3', 'http://p.test/one');
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 0, 3]);
	});

	test('a page that does not want to be left holds nothing up', options, async () => {
		clear();
		await openPage();
		await paste('http://a.test/editor', 'http://a.test/one', 'http://b.test/editor');
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [3, 0, 0]);
		assert.deepEqual(await webTabs(), []);
	});

	test('the access is given back if the page is closed between two pages', options, async () => {
		clear();
		await openPage();
		await paste(...Array.from({ length: 5 }, (_, i) => `http://a.test/${i}`));
		await run(`dispatchEvent(new Event('pagehide')); 0`, page);
		assert.deepEqual(await run('access', page), [], 'nothing runs yet');
		await click('start');
		await until(async () => list().length && !await run(`document.getElementById('current').children.length`, page), 'a pause');
		await run(`dispatchEvent(new Event('pagehide')); 0`, page);
		assert.deepEqual(await run('access', page), ['request', 'remove']);
		await done();
	});

	test('the list holds only text, and another try leaves it alone', options, async () => {
		clear();
		await openPage();
		await choose('b.html', `<DL><DT><H3>&lt;%* x %&gt; \`$= y\` &lt;img src=http://e.test&gt; ![](http://e.test/y)</H3><DL>${link('http://a.test/one', '&lt;% z %&gt;')}${link('http://broken.test/broken')}${link('http://a.test/gone')}</DL></DL>`);
		await click('contents');
		tries['broken.test'] = 0;
		await click('start');
		await done();
		const first = list().find((name) => name.startsWith('Saved links'));
		const written = fs.readFileSync(`${dir}/notes/${first}`, 'utf8');
		assert.doesNotMatch(written, /<%|`\$=|[^\\]<img|!\[\]\(/);
		assert.match(written, /\\<\\% z \\%\\>/);
		fs.appendFileSync(`${dir}/notes/${first}`, 'MY OWN WORDS');
		for (const lists of [2, 2]) {
			await click('again');
			await until(async () => await text('state') === 'Running', 'another try').catch(() => {});
			await done();
			assert.equal(list().filter((name) => name.startsWith('Saved links')).length, lists);
		}
		assert.match(fs.readFileSync(`${dir}/notes/${first}`, 'utf8'), /MY OWN WORDS$/);
	});

	test('undo says which notes were gone, and one locked folder does not stop the rest', options, async () => {
		clear();
		fs.mkdirSync(`${dir}/notes/Locked`);
		fs.chmodSync(`${dir}/notes/Locked`, 0o555);
		await openPage();
		await choose('b.html', `<DL><DT><H3>Locked</H3><DL>${link('http://a.test/one')}</DL>${link('http://b.test/one')}${link('http://c.test/one')}</DL>`);
		await click('start');
		await done();
		fs.chmodSync(`${dir}/notes/Locked`, 0o755);
		assert.deepEqual(await numbers(), [2, 0, 1]);
		assert.match((await items('failures'))[0], /Permission denied/);
		fs.renameSync(`${dir}/notes/Page b one.md`, `${dir}/notes/Other.md`);
		await run('globalThis.confirm = () => true; 0', page);
		await click('undo');
		assert.equal(await until(async () => /^Moved/.test(await text('undone')) && text('undone'), 'undo'), 'Moved to the trash: 1 note. Not found: 1.');
	});

	test('without a folder nothing is loaded', options, async () => {
		clear();
		fs.renameSync(`${dir}/notes`, `${dir}/away`);
		await openPage();
		await paste('http://a.test/one');
		await click('start');
		await until(async () => /There is no folder/.test(await text('problem')), 'the reason');
		assert.deepEqual([asked, await run('access', page)], [[], ['request', 'remove']]);
		fs.renameSync(`${dir}/away`, `${dir}/notes`);
	});
});

describe('as in the store', () => {
	before(() => begin((manifest) => {
		fs.copyFileSync(`${root}/build/reader.wasm`, `${folder}/reader.wasm`);
		return manifestFor('chrome', manifest);
	}));
	after(end);

	/** The browser has a folder of its own for each extension, with the same functions as a real one. */
	const pick = async () => {
		await run(`globalThis.showDirectoryPicker = async (options) => { globalThis.asked = options; return navigator.storage.getDirectory(); }; 0`, page);
		await click('pick');
		await until(() => text('picked').then((name) => name || run(`!document.getElementById('start').disabled`, page)), 'the folder');
	};
	const notes = () => run(`(async () => {
		const found = {};
		const look = async (folder, path) => {
			for await (const [name, it] of folder.entries()) {
				if (it.kind === 'directory') { found[path + name + '/'] = ''; await look(it, path + name + '/'); }
				else found[path + name] = await it.getFile().then((file) => file.text()).catch(() => ''); // Gone by now: a file that is only half written.
			}
		};
		await look(await navigator.storage.getDirectory(), '');
		return found;
	})()`, page);
	const put = (name, content) => run(`(async () => {
		const stream = await (await (await navigator.storage.getDirectory()).getFileHandle(${JSON.stringify(name)}, { create: true })).createWritable();
		await stream.write(${JSON.stringify(content)});
		await stream.close();
	})()`, page);

	test('writes into the chosen folder, never over a file, and knows its notes', options, async () => {
		await start3();
		assert.equal(await run(`document.getElementById('start').disabled`, page), true);
		await put('Page d one.md', 'mine');
		await put('C#? &amp; (old).md', '---\ntitle: "x"\nsource: "https://www.a.test/two/?utm_source=x"\n---\n');
		await put('No note.md', 'text\n---\nsource: "http://c.test/one"\n---\n');
		await pick();
		assert.deepEqual(await run('asked', page), { id: 'knips', mode: 'readwrite' });
		await click('contents');
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [4, 1, 0], JSON.stringify(await items('failures')));
		const all = await notes();
		const contents = Object.keys(all).find((name) => name.startsWith('Saved links'));
		assert.deepEqual(Object.keys(all).filter((name) => name !== contents).sort(), ['Bar/', 'Bar/Deep er/', 'Bar/Deep er/Page b one.md', 'Bar/Not this/', 'Bar/Not this/Page c one.md', 'Bar/Page a one.md', 'C#? &amp; (old).md', 'No note.md', 'Page d one 1.md', 'Page d one.md']);
		assert.equal(all['Page d one.md'], 'mine');
		assert.match(all['Page d one 1.md'], /^---\ntitle: "Page d one"\nsource: "http:\/\/d\.test\/one"\n[^]*Some words about/);
		assert.match(all[contents], /- \[Second\]\(C%23%3f%20%26amp;%20%28old%29\.md\)/);
		assert.ok(!asked.includes('a.test/two'));

		// What the user changed since stays.
		await put('Page d one 1.md', 'changed');
		await run('globalThis.confirm = (text) => { globalThis.question = text; return true; }; 0', page);
		await click('undo');
		assert.equal(await run('question', page), 'Delete 5 notes from this import? Notes you’ve edited will be kept. This can’t be undone.');
		assert.match(await until(async () => /^Deleted/.test(await text('undone')) && text('undone'), 'undo'), /^Deleted: 4 notes\. Still there: 1 note\. The note has changed since knips saved it, so it was kept: Page d one 1\.md$/);
		assert.deepEqual(Object.keys(await notes()).sort(), ['C#? &amp; (old).md', 'No note.md', 'Page d one 1.md', 'Page d one.md']);		await click('undo');
		assert.equal(await until(async () => /1 note /.test(await run('question', page)) && run('question', page), 'the question about one note'), 'Delete 1 note from this import? If you’ve edited it, it will be kept. This can’t be undone.');
		assert.equal((await notes())['Page d one 1.md'], 'changed');
	});

	test('a redirect to this computer is not saved, and names stay safe', options, async () => {
		await openPage();
		await run(`chrome.storage.local.set({ rules: [{ sites: ['n.test'], folder: 'Ruled', tags: ['ruled'] }] })`, page);
		await choose('b.html', `<DL><DT><H3>../CON</H3><DL><DT><H3>CON.</H3><DL>${link('http://n.test/one')}</DL></DL>${link('http://e.test/home')}</DL>`);
		await pick();
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 0, 1]);
		assert.match((await items('failures'))[0], /own network/);
		assert.ok('CON_/CON_/Page n one.md' in await notes(), Object.keys(await notes()).join());
		// The tags of a rule count here too. The folder is that of the bookmarks.
		assert.match((await notes())['CON_/CON_/Page n one.md'], /\n  - "clippings"\n  - "ruled"\n---\n/);
		await run(`chrome.storage.local.remove('rules')`, page);
	});

	test('a file with the name of a folder stops only that folder, and empty folders of the user stay', options, async () => {
		await openPage();
		await put('Clash', 'a file');
		await run(`navigator.storage.getDirectory().then((folder) => folder.getDirectoryHandle('Mine', { create: true })).then(() => 0)`, page);
		await choose('b.html', `<DL><DT><H3>Clash</H3><DL>${link('http://a.test/7')}</DL><DT><H3>Mine</H3><DL><DT><H3>New</H3><DL>${link('http://b.test/7')}</DL></DL></DL>`);
		await pick();
		await click('start');
		await done();
		assert.deepEqual(await items('failures'), ['http://a.test/7: There is a file named “Clash” where this folder should be. Rename the file or use another folder name.']);
		assert.ok('Mine/New/Page b 7.md' in await notes());
		await run('globalThis.confirm = () => true; 0', page);
		await click('undo');
		await until(async () => /^Deleted: 1 note/.test(await text('undone')), 'undo');
		const left = Object.keys(await notes());
		assert.ok(left.includes('Mine/') && !left.includes('Mine/New/'), left.join());
	});

	test('a playlist becomes a folder in the chosen one, and a second run loads no video', options, async () => {
		const names = async () => Object.keys(await notes()).filter((name) => name.includes('My list/'));
		for (const [again, expected] of [[false, [3, 0, 0]], [true, [0, 1, 0]]]) {
			await openPage();
			const videos = [];
			const answer = youtube({ count: 3 });
			const release = await catchTabs((url, body) => {
				if (url.pathname === '/api/timedtext') videos.push(url.search);
				return answer(url, body);
			});
			try {
				await choose('b.html', `<DL><DT><H3>Videos</H3><DL>${link('https://www.youtube.com/playlist?list=PL1&amp;si=x')}</DL></DL>`);
				await pick();
				await click('start');
				await done();
			} finally { await release(); }
			assert.deepEqual(await numbers(), expected, JSON.stringify(await items('failures')));
			assert.equal(videos.length, again ? 0 : 3);
			assert.deepEqual((await names()).sort(), ['Videos/My list/', ...[0, 1, 2].map((i) => `Videos/My list/Title video00000${i}.md`)]);
		}
	});

	test('says that it looks for old notes, and can be stopped there', options, async () => {
		await openPage();
		await run(`{
			globalThis.realFile = FileSystemFileHandle.prototype.getFile;
			FileSystemFileHandle.prototype.getFile = async function () { await new Promise((go) => { setTimeout(go, 1000); }); return realFile.call(this); };
		} 0`, page);
		await paste('http://c.test/9');
		await pick();
		await click('start');
		await until(() => run(`!document.getElementById('looking').hidden`, page), 'the words about it');
		await click('cancel');
		assert.match(await until(() => text('problem'), 'the end'), /^Stopped before/);
		assert.equal(await run(`document.getElementById('looking').hidden`, page), true);
		assert.ok(!asked.includes('c.test/9'));
		await run('FileSystemFileHandle.prototype.getFile = realFile; 0', page);
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 0, 0]);
	});

	test('a note that cannot be read stops nothing', options, async () => {
		await openPage();
		await run(`{
			const real = FileSystemFileHandle.prototype.getFile;
			FileSystemFileHandle.prototype.getFile = function () { return this.name === 'C#? &amp; (old).md' ? Promise.reject(new DOMException('no', 'NotReadableError')) : real.call(this); };
		} 0`, page);
		await paste('http://c.test/8');
		await pick();
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [1, 0, 0]);
	});

	test('two short links to one page give one note, and a hostile page cannot stop the import', options, async () => {
		await openPage();
		await run(`globalThis.compiled = 0; { const real = WebAssembly.instantiate; WebAssembly.instantiate = (...all) => { compiled++; return real(...all); }; } 0`, page);
		await paste('http://p.test/go', 'http://q.test/go', 'http://h.test/hostile');
		await pick();
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [2, 1, 0], JSON.stringify(await items('failures')));
		assert.deepEqual(Object.keys(await notes()).filter((name) => name.startsWith('Page r')), ['Page r one.md']);
		assert.equal(await run('compiled', page), 0);
	});

	test('pictures are saved next to the note if the options say so, and go with it', options, async () => {
		await openPage();
		const before = Object.keys(await notes());
		const added = async () => Object.entries(await notes()).filter(([name]) => !before.includes(name)).sort(([a], [b]) => (a < b ? -1 : 1));
		await run(`chrome.storage.local.set({ pictures: true })`, page);
		await paste('http://i.test/pictures', 'http://j.test/pictures');
		await pick();
		await click('start');
		await done();
		assert.deepEqual(await numbers(), [2, 0, 0], JSON.stringify(await items('failures')));
		assert.deepEqual(await run('access', page), ['request'], 'the pictures still need the access');
		const names = (host) => [1, 2].map((n) => `attachments/Pictures ${host} ${n}.svg`);
		let all = await added();
		assert.deepEqual(all.map(([name]) => name), ['Pictures i.test.md', 'Pictures j.test.md', 'attachments/', ...names('i.test'), ...names('j.test')]);
		const links = (text) => Array.from(text.matchAll(/!\[[^\n]*\]\((.*)\)$/gm), ([, to]) => to);
		const expected = (host, n = [1, 2]) => [...n.map((i) => `./attachments/Pictures%20${host}%20${i}.svg`), `http://${host}/gone.png`, `http://${host}/page.png`, `./attachments/Pictures%20${host}%20${n[0]}.svg`];
		const sorted = (text) => { const [one, two, ...others] = links(text); return [...[one, two].sort(), ...others]; };
		assert.deepEqual(links(all[0][1]).slice(2), [...expected('i.test').slice(2, 4), links(all[0][1])[0]]);
		assert.deepEqual(sorted(all[0][1]).slice(0, 2), expected('i.test').slice(0, 2));
		assert.equal(all[3][1], PICTURE);
		await run('globalThis.confirm = () => true; 0', page);
		await click('undo');
		await until(async () => /^Deleted: 2 notes/.test(await text('undone')), 'undo');
		assert.deepEqual(await added(), []);

		// The same with a click on the icon, and a picture that changed since stays.
		await run(`import('/folder.js').then(async ({ keep }) => keep(await navigator.storage.getDirectory())).then(() => chrome.storage.local.set({ direct: true }))`, page);
		const { targetId } = await call('Target.createTarget', { url: 'http://k.test/pictures' });
		const tab = { targetId, id: await until(() => run(`chrome.tabs.query({ url: 'http://k.test/*', status: 'complete' }).then(([tab]) => tab?.id)`), 'the page') };
		await clickIcon(tab);
		await badge(tab, /^OK$/);
		all = await added();
		assert.deepEqual(all.map(([name]) => name), ['Pictures k.test.md', 'attachments/', ...names('k.test')]);
		await run(`(async () => {
			const stream = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('attachments')).getFileHandle('Pictures k.test 2.svg')).createWritable();
			await stream.write('mine');
			await stream.close();
		})()`, page);
		await fromMenu('undo', tab);
		await badge(tab, /^↶$/);
		assert.deepEqual(await added(), [['attachments/', ''], ['attachments/Pictures k.test 2.svg', 'mine']]);

		// Whoever goes on while the pictures load can save the next page too, which comes after the first, and sees no OK there for the one before.
		const clicked = async (pathname) => {
			await call('Runtime.evaluate', { expression: `location.href = '${pathname}'` }, sessionId);
			await until(() => run(`chrome.tabs.query({ url: 'http://k.test${pathname}', status: 'complete' }).then(({ length }) => length)`), pathname);
			await badge(tab, /^$/);
			await pause();
			await clickIcon(tab);
		};
		const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
		await clicked('/long');
		await badge(tab, /^…$/);
		await until(() => asked.filter((url) => url === 'k.test/long.svg').length === 2, 'the picture to be asked for');
		await clicked('/next');
		assert.match(await badge(tab, /^…$/), /This one comes next/);
		assert.match(await badge(tab, /^OK$/), /^Saved: Page k next\.md/);
		assert.ok(Object.keys(await notes()).includes('Long k.test.md'), 'the first note');
		await clicked('/long');
		await until(() => asked.filter((url) => url === 'k.test/long.svg').length === 4, 'the picture to be asked for');
		// The same if the site only changes the address.
		await call('Runtime.evaluate', { expression: `history.pushState(null, '', '/other')` }, sessionId);
		await until(async () => Object.keys(await notes()).includes('attachments/Long k.test 2.svg') || Object.keys(await notes()).includes('Long k.test 1.md'), 'the second copy');
		await until(async () => /Last saved: Long k\.test/.test(await run(`chrome.action.getTitle({ tabId: ${tab.id} })`)), 'the tooltip');
		await badge(tab, /^$/);
		await call('Page.navigate', { url: 'http://k.test/pictures' }, sessionId);
		await until(() => run(`chrome.tabs.query({ url: 'http://k.test/pictures', status: 'complete' }).then(({ length }) => length)`), 'the page');
		before.push(...(await added()).map(([name]) => name));

		// Without the option there are only links.
		await run(`chrome.storage.local.set({ pictures: false })`, page);
		await pause();
		await clickIcon(tab);
		await badge(tab, /^OK$/);
		const [[, plain]] = await added();
		assert.deepEqual(links(plain), ['http://k.test/one%20\\(1\\).png', 'http://pics.test/two.svg', 'http://k.test/gone.png', 'http://k.test/page.png', 'http://k.test/one%20\\(1\\).png']);
		// With this access Chromium gives no answer for the source of a page.
		await call('Page.navigate', { url: 'view-source:http://k.test/source' }, sessionId);
		await until(async () => (await targets('page')).some(({ url }) => url === 'view-source:http://k.test/source'), 'the source');
		await pause();
		await clickIcon(tab);
		assert.match(await badge(tab, /^!$/), /^Not saved: Your browser does not let knips read this page/);
		await call('Target.closeTarget', { targetId });
		await run(`chrome.storage.local.remove(['direct', 'pictures'])`, page);
	});

	test('a browser that gives no access to a folder says so', options, async () => {
		await call('Page.enable', {}, page.sessionId);
		await call('Page.addScriptToEvaluateOnNewDocument', { source: 'delete globalThis.showDirectoryPicker' }, page.sessionId);
		await call('Page.reload', {}, page.sessionId);
		await until(() => run(`document.getElementById('unable')?.hidden === false && document.getElementById('input').hidden`, page).catch(() => false), 'the words about it');
	});
});

after(() => fs.rmSync(folder, { recursive: true, force: true }));
