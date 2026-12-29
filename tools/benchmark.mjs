// Measures knips and the Obsidian Web Clipper on stored pages, offline: node tools/benchmark.mjs
// docs/BENCHMARKS.md explains the method and has results. Needs Linux and chromium.
//
//   --clipper=FOLDER   the unpacked release of the Obsidian Web Clipper; without it only knips is measured
//   --release=FOLDER   what to measure of knips, default dist/knips-linux-x86_64 (made by tools/release.sh)
//   --runs=NUMBER      measured runs of each case, default 20, after 2 that do not count
//   --out=FOLDER       also writes the raw numbers and the texts of both there
//   FILE.html ...      more saved pages, shown under the address in their first comment
//
// The browsers get a throwaway profile, HOME and data folder, and no network. The notes are written to
// a throwaway folder in build/, because knips waits for the disk and /tmp is often not on one.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const root = path.resolve(import.meta.dirname, '..');
const { values: option, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		clipper: { type: 'string' },
		release: { type: 'string', default: path.join(root, 'dist/knips-linux-x86_64') },
		runs: { type: 'string', default: '20' },
		out: { type: 'string' },
	},
});
const RUNS = Number(option.runs);
const WARM_UP = 2;
/** Runs for the memory of the scripts, which hardly varies. */
const HEAP_RUNS = 3;
/** Notes in the folder for the case with a full folder. */
const MANY = 5000;
/** So long an answer is waited for, in milliseconds. */
const LIMIT = 15_000;
const PICTURE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.timeOrigin + performance.now();
async function until(look, what, ms = LIMIT, pause = 10) {
	for (const end = Date.now() + ms; Date.now() < end; await sleep(pause)) {
		const found = await look();
		if (found) return found;
	}
	throw new Error(`Waited in vain: ${what}`);
}
const sorted = (list) => [...list].sort((a, b) => a - b);
const p90 = (list) => sorted(list)[Math.ceil(list.length * 0.9) - 1];
const median = (list) => (sorted(list)[(list.length - 1) >> 1] + sorted(list)[list.length >> 1]) / 2;

// The pages.

/** Text that is the same on every computer. */
function writer(seed) {
	const words = 'the river town and a small bridge of stone was built when people from both sides began to trade salt wool grain before winter closed roads that led north later maps show its harbour market tower while letters describe floods repairs new laws long journeys quiet years'.split(' ');
	const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
	const some = (n) => Array.from({ length: n }, () => words[random(words.length)]).join(' ');
	const sentence = (extra = '') => { const s = some(7 + random(14)); return `${s[0].toUpperCase()}${s.slice(1)}${extra}.`; };
	return { random, some, sentence };
}

/** Built like an article on Wikipedia: links, references, tables, pictures. */
function encyclopedia() {
	const { random, some, sentence } = writer(1);
	let notes = 0;
	const link = () => ` <a href="/wiki/${some(2).replaceAll(' ', '_')}" title="${some(2)}">${some(2)}</a>`;
	const ref = () => `<sup id="cite_ref-${++notes}" class="reference"><a href="#cite_note-${notes}"><span class="cite-bracket">[</span>${notes}<span class="cite-bracket">]</span></a></sup>`;
	const p = () => `<p>${Array.from({ length: 5 }, () => sentence(link()) + (random(2) ? ref() : '')).join(' ')}</p>`;
	const table = () => `<table class="wikitable"><tbody><tr><th>Year</th><th>Event</th><th>Place</th></tr>${Array.from({ length: 12 }, (_, i) => `<tr><td>${1500 + i}</td><td>${some(5)}</td><td>${link()}</td></tr>`).join('')}</tbody></table>`;
	const figure = () => `<figure typeof="mw:File/Thumb"><a href="/wiki/File:A.jpg" class="mw-file-description"><img src="//upload.wikimedia.org/${random(1e6)}.jpg" width="250" height="180" class="mw-file-element"></a><figcaption>${sentence()}</figcaption></figure>`;
	const sections = Array.from({ length: 40 }, (_, i) => `<div class="mw-heading mw-heading2"><h2 id="s${i}">${some(3)}</h2><span class="mw-editsection">[<a href="/w/index.php?action=edit&amp;section=${i}">edit</a>]</span></div>${figure()}${Array.from({ length: 7 }, p).join('')}${i % 5 ? '' : table()}<ul>${Array.from({ length: 4 }, () => `<li>${sentence(link())}</li>`).join('')}</ul>`).join('\n');
	const list = Array.from({ length: notes }, (_, i) => `<li id="cite_note-${i + 1}"><span class="mw-cite-backlink"><b><a href="#cite_ref-${i + 1}">^</a></b></span> <span class="reference-text"><cite class="citation web"><a rel="nofollow" class="external text" href="https://example.org/${i}">${some(5)}</a></cite></span></li>`).join('');
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Stone bridge - Wikipedia</title><meta property="og:title" content="Stone bridge - Wikipedia"></head><body class="mediawiki"><div id="mw-navigation">${link().repeat(40)}</div><main id="content"><h1 id="firstHeading">Stone bridge</h1><div id="bodyContent"><div id="mw-content-text" class="mw-body-content"><div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">${p()}${sections}<h2 id="References">References</h2><div class="reflist"><ol class="references">${list}</ol></div></div></div></div></main><footer>${link().repeat(20)}</footer></body></html>`;
}

/** Built like an article of a newspaper, with things around it that do not belong into the note. */
function news() {
	const { some, sentence } = writer(2);
	const p = () => `<p>${Array.from({ length: 4 }, () => sentence()).join(' ')} <a href="/topic/${some(1)}">${some(2)}</a>.</p>`;
	const teaser = () => `<li><a href="/${some(3).replaceAll(' ', '-')}"><img src="/t.jpg" width="120" height="80" alt=""><span>${some(8)}</span></a></li>`;
	const body = Array.from({ length: 100 }, (_, i) => `${i % 12 ? '' : `<h2>${some(4)}</h2>`}${i % 25 === 9 ? `<figure><img src="/p${i}.jpg" width="900" height="600" alt="${some(4)}"><figcaption>${sentence()}</figcaption></figure>` : ''}${i % 30 === 14 ? `<aside class="related"><h3>More on this</h3><ul>${teaser().repeat(3)}</ul></aside>` : ''}${p()}`).join('\n');
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>The bridge that outlived its town | Example News</title><meta property="og:title" content="The bridge that outlived its town"><meta property="og:site_name" content="Example News"><meta name="author" content="Ada Example"><meta property="article:published_time" content="2026-11-02T08:00:00Z"><style>nav a{margin:4px}.cookie{display:none}</style></head><body><header><nav>${`<a href="/s">${some(1)}</a>`.repeat(40)}</nav></header><div class="cookie">We use cookies.</div><main><article><h1>The bridge that outlived its town</h1><p class="byline">By <a href="/ada">Ada Example</a></p><time datetime="2026-11-02T08:00:00Z">2 November 2026</time>${body}</article><section class="comments"><h2>Comments</h2>${`<div class="comment"><b>${some(1)}</b><p>${sentence()}</p></div>`.repeat(30)}</section></main><footer><ul>${teaser().repeat(20)}</ul></footer></body></html>`;
}

const saved = (file, name = path.basename(file, '.html')) => {
	const body = fs.readFileSync(file, 'utf8');
	return { name, url: /<!--\s*\{"url":\s*"([^"]+)".*?\}\s*-->/.exec(body)?.[1] ?? `https://${name}.example.org/`, body };
};
const tracked = (name, title) => saved(path.join(root, 'test/pages', `${name}.html`), title);
const pages = [
	tracked('source1', 'Small page'),
	tracked('gh-issue', 'GitHub issue'),
	tracked('xa-rich', 'X article, older view'),
	tracked('x-article-new', 'X article, view since December 2026'),
	{ name: 'Long news article', url: 'https://news.example.org/world/the-bridge', body: news() },
	{ name: 'Very long encyclopedia article', url: 'https://en.wikipedia.org/wiki/Stone_bridge', body: encyclopedia() },
	...positionals.map((file) => ({ ...saved(file), local: true })),
];

// The browsers.

fs.mkdirSync(path.join(root, 'build'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'build/benchmark-'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-benchmark-'));
const notes = path.join(dir, 'notes');
const host = path.join(dir, 'knips-host');
const chromiums = [];
process.on('exit', () => {
	for (const child of chromiums) child.kill('SIGKILL');
	for (const folder of [dir, temp]) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));
fs.mkdirSync(path.join(dir, '.config/knips'), { recursive: true });
fs.mkdirSync(path.join(dir, 'data'));
fs.mkdirSync(notes);
fs.writeFileSync(path.join(dir, '.config/knips/config'), `folder = ${notes}\n`);
// Copies, so that a build in the meantime changes nothing.
fs.copyFileSync(path.join(option.release, 'knips-host'), host);
fs.cpSync(path.join(option.release, 'extension'), path.join(dir, 'extension'), { recursive: true });
const environment = { ...process.env, HOME: dir, XDG_DATA_HOME: path.join(dir, 'data'), XDG_CONFIG_HOME: path.join(dir, '.config'), XDG_CACHE_HOME: path.join(dir, 'cache') };

/** Starts a browser with this one extension. */
async function launch(folder) {
	const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
	const profile = path.join(temp, String(chromiums.length));
	fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
	const child = spawn('chromium', [
		'--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,900',
		'--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking', '--disable-component-update',
		'--disable-features=DisableLoadExtensionCommandLineSwitch', `--load-extension=${folder}`, 'about:blank',
	], { env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
	chromiums.push(child);
	let log = '';
	child.stderr.on('data', (data) => { log += data; });
	const socket = new WebSocket(await until(() => /ws:\/\/\S+/.exec(log)?.[0], 'Chromium', 20_000));
	await new Promise((r) => { socket.onopen = r; });
	const waiting = new Map();
	const listeners = new Set();
	socket.onmessage = ({ data }) => {
		const { id, result, error, ...event } = JSON.parse(data);
		if (!id) return listeners.forEach((f) => f(event));
		const [resolve, reject] = waiting.get(id);
		waiting.delete(id);
		if (error) reject(new Error(error.message));
		else resolve(result);
	};
	let last = 0;
	const call = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
		waiting.set(++last, [resolve, reject]);
		socket.send(JSON.stringify({ id: last, method, params, sessionId }));
	});
	const attach = async (targetId) => (await call('Target.attachToTarget', { targetId, flatten: true })).sessionId;
	const targets = async (type) => (await call('Target.getTargets', { filter: [{ type }] })).targetInfos;
	const run = async (sessionId, expression, more) => {
		const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, ...more }, sessionId);
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	const browser = { name: manifest.name, version: manifest.version, child, call, attach, targets, run, listeners, asked: {} };
	/** Connects to the background script. Chromium has extensions of its own. */
	browser.wake = () => until(async () => {
		for (const { url, targetId } of await targets('service_worker')) {
			const sessionId = await attach(targetId);
			if (await run(sessionId, 'globalThis.chrome?.runtime?.getManifest?.().name') !== manifest.name) continue;
			browser.id = new URL(url).host;
			browser.worker = { targetId, sessionId };
			return true;
		}
	}, 'the background script', 20_000);
	await browser.wake();
	return browser;
}

/** Opens the page in a new tab. Scripts of the page do not run, and nothing but the page and grey pictures is there. */
async function open({ call, attach, targets, listeners, run, asked }, { name, url, body }) {
	const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
	const sessionId = await attach(targetId);
	const content = Buffer.from(body).toString('base64');
	let served = false;
	const listener = ({ method, params, sessionId: from }) => {
		if (method !== 'Fetch.requestPaused' || from !== sessionId) return;
		const { requestId, resourceType, request } = params;
		const answer = (type, data) => call('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: type }, { name: 'content-security-policy', value: "script-src 'none'" }], body: data }, sessionId);
		let done;
		if (resourceType === 'Document' && !served) { served = true; done = answer('text/html; charset=utf-8', content); }
		else if (resourceType === 'Image') done = answer('image/png', PICTURE);
		else {
			if (['Fetch', 'XHR'].includes(resourceType)) (asked[name] ??= new Set()).add(new URL(request.url).host);
			done = call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId);
		}
		done.catch(() => {}); // The tab may be closed by now.
	};
	listeners.add(listener);
	await call('Fetch.enable', {}, sessionId);
	await call('Page.navigate', { url }, sessionId);
	await until(() => run(sessionId, `location.href !== 'about:blank' && document.readyState === 'complete'`).catch(() => false), url);
	await sleep(100);
	const tab = (await targets('tab')).find((it) => it.url === url).targetId;
	return { targetId, sessionId, tab, close: async () => { listeners.delete(listener); await call('Target.closeTarget', { targetId }); } };
}

/** The processor time of a browser with all its processes, in milliseconds, also of those that ended. */
function cpu(pid) {
	const all = new Map();
	for (const entry of fs.readdirSync('/proc')) {
		if (!/^\d+$/.test(entry)) continue;
		try {
			const stat = fs.readFileSync(`/proc/${entry}/stat`, 'utf8');
			const field = stat.slice(stat.lastIndexOf(')') + 2).split(' ').map(Number);
			all.set(Number(entry), { parent: field[1], ticks: field[11] + field[12] + field[13] + field[14] });
		} catch { /* It just ended. */ }
	}
	const within = (id) => { for (; all.has(id); id = all.get(id).parent) if (id === pid) return true; return false; };
	let ticks = 0;
	for (const [id, it] of all) if (within(id)) ticks += it.ticks;
	return ticks * 10; // Linux counts in hundredths of a second for programs.
}

// One click.

let onNote;
fs.watch(notes, (_, name) => { if (name?.endsWith('.md') && !name.startsWith('.') && fs.existsSync(path.join(notes, name))) onNote?.(name, now()); });
const press = (browser, tab) => browser.call('Extensions.triggerAction', { id: browser.id, targetId: tab.tab });
const inTime = (promise, what) => {
	let timer;
	return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Waited in vain: ${what}`)), LIMIT); })]).finally(() => clearTimeout(timer));
};

/** knips: from the click until the finished note has its name in the folder. */
async function clickKnips(browser, tab) {
	const file = new Promise((r) => { onNote = (...it) => r(it); });
	const start = now();
	await press(browser, tab);
	const [name, end] = await inTime(file, 'the note').catch(async (error) => {
		throw new Error(`${error.message}: ${await browser.run(browser.worker.sessionId, 'chrome.tabs.query({ active: true }).then(([{ id }]) => chrome.action.getTitle({ tabId: id }))')}`);
	});
	onNote = undefined;
	return { start, end, finish: () => {
		const text = fs.readFileSync(path.join(notes, name), 'utf8');
		fs.unlinkSync(path.join(notes, name));
		return text.replace(/^---\n[\s\S]*?\n---\n/, '');
	} };
}

/** The Web Clipper: from the click until its window has the text of the note and the name on its button. */
async function clickClipper(browser, tab) {
	const popup = new Promise((resolve) => {
		const listener = ({ method, params }) => {
			if (!/^Target\.target(Created|InfoChanged)$/.test(method) || params.targetInfo.type !== 'page' || !params.targetInfo.url.endsWith('/popup.html')) return;
			browser.listeners.delete(listener);
			resolve(params.targetInfo.targetId);
		};
		browser.listeners.add(listener);
	});
	const start = now();
	await press(browser, tab);
	const targetId = await inTime(popup, 'the window');
	const sessionId = await browser.attach(targetId);
	const look = `new Promise((resolve) => { const look = () => {
		const text = document.getElementById('note-content-field')?.value;
		if (text && document.getElementById('clip-btn')?.textContent.trim()) resolve(Date.now());
		else if (Date.now() - ${Math.round(start)} > ${LIMIT}) resolve(0);
		else setTimeout(look, 1);
	}; look(); })`;
	let end;
	// The window may still be blank at first.
	while (end === undefined) end = await browser.run(sessionId, look).catch((error) => { if (!/navigated|context|closed/i.test(error.message)) throw error; });
	const close = () => browser.call('Target.closeTarget', { targetId });
	if (!end) {
		const why = await browser.run(sessionId, `document.querySelector('.error-message').textContent + ' name: ' + document.getElementById('note-name-field').value`);
		await close();
		throw new Error(`no text in the window (${why.trim()})`);
	}
	return { start, end, sessionId, finish: async () => {
		const text = await browser.run(sessionId, `document.getElementById('note-content-field').value`);
		await close();
		return text;
	} };
}

// All runs.

/** Runs in the background script of knips. Notes when the host is called, and can switch the fast way off. */
function instrument() {
	const { connectNative } = chrome.runtime;
	chrome.runtime.connectNative = (...args) => { globalThis.benchCalled = Date.now(); return connectNative.apply(chrome.runtime, args); };
	const { executeScript } = chrome.scripting;
	chrome.scripting.executeScript = async (what) => (globalThis.benchSlow && what.files?.[0] === 'page.js' ? [{ result: { why: 'benchmark' } }] : executeScript.call(chrome.scripting, what));
}

const results = [];
/** Measures one case: { time, cpu, before the host } for each run. `text` is the last text. */
function newCase(page, way) {
	const it = { page: page.name, way, time: [], cpu: [], script: [], text: '' };
	results.push(it);
	return it;
}

async function measure(it, browser, page, click, { cold, counts = true, prepare } = {}) {
	if (it.failed) return;
	const tab = await open(browser, page);
	try {
		await prepare?.();
		if (cold) {
			await browser.call('Target.closeTarget', { targetId: browser.worker.targetId });
			await until(async () => !(await browser.targets('service_worker')).some(({ targetId }) => targetId === browser.worker.targetId), 'end of the background script');
		}
		const before = cpu(browser.child.pid);
		const shot = await click(browser, tab);
		await sleep(80); // Until the host has ended and is counted.
		const used = cpu(browser.child.pid) - before;
		if (cold) await browser.wake();
		else if (browser === knips) shot.called = await browser.run(browser.worker.sessionId, 'benchCalled');
		it.text = await shot.finish();
		if (!counts) return;
		it.time.push(shot.end - shot.start);
		it.cpu.push(used);
		if (shot.called) it.script.push(shot.called - shot.start);
	} catch (error) {
		it.failed = error.message;
		console.error(`${page.name}, ${it.way}: ${error.message}`);
	} finally {
		await tab.close().catch(() => {});
	}
}

/** What the scripts add to the memory of the page, the window and the background script, in bytes. */
async function heap(browser, page, click, prepare) {
	const list = [];
	for (let i = 0; i < HEAP_RUNS; i++) {
		const tab = await open(browser, page);
		await prepare?.();
		const sessions = [tab.sessionId, browser.worker.sessionId];
		const used = (sessionId) => browser.call('Runtime.getHeapUsage', {}, sessionId).then(({ usedSize }) => usedSize);
		const clean = (sessionId) => browser.call('HeapProfiler.collectGarbage', {}, sessionId);
		const sum = async (all) => (await Promise.all(all.map(used))).reduce((a, b) => a + b, 0);
		await Promise.all(sessions.map(clean));
		const before = await sum(sessions);
		const shot = await click(browser, tab);
		if (shot.sessionId) sessions.push(shot.sessionId);
		const after = await sum(sessions);
		await Promise.all(sessions.map(clean));
		list.push({ after: after - before, kept: await sum(sessions) - before });
		await shot.finish();
		await tab.close();
	}
	return { after: median(list.map((it) => it.after)), kept: median(list.map((it) => it.kept)) };
}

/** The host alone, called with what page.js sends: time, processor time and peak memory. */
function hostAlone(message) {
	const json = Buffer.from(JSON.stringify(message));
	const size = Buffer.alloc(4);
	size.writeUInt32LE(json.length);
	const file = path.join(dir, 'message');
	fs.writeFileSync(file, Buffer.concat([size, json]));
	const [input, output] = [fs.openSync(file), fs.openSync(path.join(dir, 'reply'), 'w')];
	const start = now();
	const { pid } = spawn(host, { env: environment, stdio: [input, output, 'ignore'] });
	let [peak, busy] = [0, 0];
	// Looks without a pause until the end, so the last look is some microseconds before it. The peak only grows.
	for (;;) {
		const kilobytes = /VmHWM:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1];
		if (!kilobytes) break;
		peak = Number(kilobytes) * 1024;
		busy = Number(fs.readFileSync(`/proc/${pid}/schedstat`, 'utf8').split(' ')[0]) / 1e6 || busy;
	}
	const time = now() - start;
	fs.closeSync(input);
	fs.closeSync(output);
	const reply = fs.readFileSync(path.join(dir, 'reply'));
	const { ok, message: why, path: note } = JSON.parse(reply.subarray(4, 4 + reply.readUInt32LE(0)));
	if (!ok) throw new Error(why);
	fs.unlinkSync(note);
	return { time, busy, peak, size: json.length };
}

const started = { date: new Date().toISOString(), load: os.loadavg() };
const knips = await launch(path.join(dir, 'extension'));
const { sessionId: worker } = knips.worker;
fs.writeFileSync(path.join(temp, '0/NativeMessagingHosts/knips.json'), JSON.stringify({ name: 'knips', description: 'knips', type: 'stdio', path: host, allowed_origins: [`chrome-extension://${knips.id}/`] }));
await knips.run(worker, `(${instrument})()`);
const clipper = option.clipper && await launch(path.resolve(option.clipper));
await clipper?.call('Target.setDiscoverTargets', { discover: true });

const fast = () => knips.run(worker, 'globalThis.benchSlow = false');
const slow = () => knips.run(worker, 'globalThis.benchSlow = true');
const pageScript = fs.readFileSync(path.join(dir, 'extension/page.js'), 'utf8');
const hosts = {};
const heaps = {};

for (const page of pages) {
	const [a, b, c] = ['fast', 'slow', 'clipper'].map((way) => (way !== 'clipper' || clipper) && newCase(page, way));
	// In turns, so that other work on the computer hits all of them.
	for (let i = -WARM_UP; i < RUNS; i++) {
		await measure(a, knips, page, clickKnips, { counts: i >= 0, prepare: fast });
		await measure(b, knips, page, clickKnips, { counts: i >= 0, prepare: slow });
		if (c) await measure(c, clipper, page, clickClipper, { counts: i >= 0 });
	}

	const tab = await open(knips, page);
	const { frameTree } = await knips.call('Page.getFrameTree', {}, tab.sessionId);
	const { executionContextId: contextId } = await knips.call('Page.createIsolatedWorld', { frameId: frameTree.frame.id }, tab.sessionId);
	const sent = await knips.run(tab.sessionId, pageScript, { contextId });
	await tab.close();
	if (!sent.why) hosts[page.name] = Array.from({ length: RUNS + WARM_UP }, () => hostAlone({ v: 1, page: sent, save: true, again: false })).slice(WARM_UP);

	const add = async (it, ...args) => { if (it && !it.failed) heaps[`${page.name}/${it.way}`] = await heap(...args); };
	await add(a, knips, page, clickKnips, fast);
	await add(b, knips, page, clickKnips, slow);
	await add(c, clipper, page, clickClipper);
	console.error(`done: ${page.name}`);
}

// What two browsers do on their own in the time of a click of the Web Clipper.
const idle = [];
for (let i = 0; i < RUNS; i++) {
	const before = cpu(knips.child.pid);
	await sleep(600);
	idle.push(cpu(knips.child.pid) - before);
}

// A folder that already has many notes, all of them read for "already saved".
const small = pages[0];
await fast();
for (let i = 0; i < MANY; i++) fs.writeFileSync(path.join(notes, `Old note ${i}.md`), `---\ntitle: "Old note ${i}"\nsource: "https://example.org/old/${i}"\n---\n${'Some words here, and more. '.repeat(150)}`);
await sleep(1000);
const full = newCase(small, 'fast, full folder');
for (let i = -WARM_UP; i < RUNS; i++) await measure(full, knips, small, clickKnips, { counts: i >= 0 });
for (let i = 0; i < MANY; i++) fs.unlinkSync(path.join(notes, `Old note ${i}.md`));

// The browser stops background scripts after 30 seconds, so most clicks in real life have to start them.
for (const [browser, click, way] of [[knips, clickKnips, 'fast, cold'], [clipper, clickClipper, 'clipper, cold']]) {
	if (!browser) continue;
	const it = newCase(small, way);
	for (let i = -WARM_UP; i < RUNS; i++) await measure(it, browser, small, click, { cold: true, counts: i >= 0 });
}

// The report.

const kilo = (bytes) => `${Math.round(bytes / 1000).toLocaleString('en')} KB`;
const mega = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const ms = (list) => (list?.length ? `${Math.round(median(list))} / ${Math.round(p90(list))}` : '-');
const table = (head, rows) => console.log(`\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((row) => `| ${row.join(' | ')} |`).join('\n')}`);
const find = (name, way) => results.find((it) => it.page === name && it.way === way);
const label = ({ name, local }) => (local ? `${name} (local)` : name);
const time = (it) => (!it ? '-' : it.failed ? 'no note' : ms(it.time));
const minus = (it) => it?.time.map((t, i) => t - it.script[i]);

console.log(`knips ${knips.version}, ${clipper ? `${clipper.name} ${clipper.version}, ` : ''}${spawnSync('chromium', ['--version'], { encoding: 'utf8' }).stdout.trim()}, Node ${process.version}`);
console.log(`${os.cpus()[0].model}, ${os.cpus().length} threads, Linux ${os.release()}, notes on ${spawnSync('stat', ['-f', '-c', '%T', notes], { encoding: 'utf8' }).stdout.trim()}`);
console.log(`${started.date}, ${RUNS} runs, load average at the start ${started.load.map((l) => l.toFixed(2)).join(' ')}, at the end ${os.loadavg().map((l) => l.toFixed(2)).join(' ')}, took ${Math.round((Date.now() - new Date(started.date)) / 1000)} s`);

console.log('\nTime in ms, median / p90');
table(['Page', 'HTML', 'knips, fast way', 'until the host is called', 'host until the file', 'knips, slow way', 'until the host is called', 'Web Clipper, window filled'], pages.map((page) => {
	const [a, b, c] = ['fast', 'slow', 'clipper'].map((way) => find(page.name, way));
	return [label(page), kilo(Buffer.byteLength(page.body)), time(a), ms(a.script), ms(minus(a)), time(b), ms(b.script), time(c)];
}));
console.log(`\nOther cases, ${small.name}`);
table(['Case', 'ms'], results.filter((it) => / /.test(it.way)).map((it) => [it.way, time(it)]));

console.log(`\nProcessor time of the whole browser and the host in ms, median / p90. Idle for 600 ms: ${ms(idle)}`);
table(['Page', 'knips, fast way', 'knips, slow way', 'Web Clipper'], pages.map((page) => [label(page), ...['fast', 'slow', 'clipper'].map((way) => ms(find(page.name, way)?.cpu))]));

console.log('\nThe host alone, median / p90');
table(['Page', 'sent to it', 'ms', 'processor time ms', 'peak memory'], pages.filter(({ name }) => hosts[name]).map((page) => {
	const list = hosts[page.name];
	const peaks = list.map((it) => it.peak);
	return [label(page), kilo(list[0].size), ms(list.map((it) => it.time)), ms(list.map((it) => it.busy)), `${mega(median(peaks))} / ${mega(p90(peaks))}`];
}));

console.log(`\nJavaScript memory added, right after / after a garbage collection, median of ${HEAP_RUNS}`);
table(['Page', 'knips, fast way', 'knips, slow way', 'Web Clipper'], pages.map((page) => [label(page), ...['fast', 'slow', 'clipper'].map((way) => {
	const it = heaps[`${page.name}/${way}`];
	return it ? `${mega(it.after)} / ${mega(it.kept)}` : '-';
})]));

const sizeOf = (folder, f = () => true) => fs.readdirSync(folder, { recursive: true }).map((name) => path.join(folder, name)).filter((name) => fs.statSync(name).isFile() && f(name)).reduce((sum, name) => sum + fs.statSync(name).size, 0);
console.log('\nSize, unpacked');
table(['Part', 'Size'], [
	['knips, extension', mega(sizeOf(path.join(dir, 'extension')))],
	['knips, host program', mega(fs.statSync(host).size)],
	...(clipper ? [['Web Clipper, extension', mega(sizeOf(option.clipper))], ['Web Clipper, without translations', mega(sizeOf(option.clipper, (name) => !name.includes('_locales')))]] : []),
]);

if (option.out) fs.mkdirSync(option.out, { recursive: true });
const compare = (one, two, name) => {
	if (one === two) return ['the same', 0, 0];
	const files = [one, two].map((text, i) => { const file = path.join(option.out ?? dir, `${name.replaceAll(/\W+/g, '-')}.${['knips', 'clipper'][i]}.md`); fs.writeFileSync(file, `${text}\n`); return file; });
	const lines = spawnSync('diff', files, { encoding: 'utf8', maxBuffer: 1e9 }).stdout.split('\n');
	return ['different', lines.filter((l) => l.startsWith('<')).length, lines.filter((l) => l.startsWith('>')).length];
};
const words = (text) => (text.match(/\S+/g) ?? []).length;
if (clipper) {
	console.log('\nText of the notes, without properties');
	table(['Page', 'words knips', 'words Web Clipper', 'Result', 'lines only knips', 'lines only Web Clipper', 'fast and slow way'], pages.map((page) => {
		const [a, b, c] = ['fast', 'slow', 'clipper'].map((way) => find(page.name, way));
		return [label(page), words(a.text), words(c.text), ...(c.failed ? ['no text', '-', '-'] : compare(a.text.trim(), c.text.trim(), page.name)), a.text === b.text ? 'the same' : 'different'];
	}));
}
for (const browser of [knips, clipper].filter(Boolean)) for (const [name, asked] of Object.entries(browser.asked)) console.log(`\n${browser.name} wanted to ask on "${name}": ${[...asked].join(', ')}`);
if (option.out) fs.writeFileSync(path.join(option.out, 'raw.json'), JSON.stringify({ started, results: results.map(({ text, ...it }) => it), hosts, heaps, idle }));
process.exit();
