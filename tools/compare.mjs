// Compares the two ways to a note: the host program (page.js + build/knips-host) and clip.js.
// Usage: node tools/compare.mjs [--strict] [--show] [--reader] [--shake=NUMBER] ADDRESS|FILE.html|FOLDER ...
// With --strict every page must come from the host; test/pages is checked that way.
// With --reader the version of the host in WebAssembly, build/reader.wasm, reads the pages.
// --show also lists the pages left to clip.js. --shake moves, removes and copies parts of each page
// at random first, to find cases no real page has shown; the same number gives the same changes.
// Files are shown under the address in their first comment <!-- {"url": "..."} -->, offline and
// without scripts, like the test pages of defuddle (tests/fixtures in its repository).
// Both are written with a template that uses everything a page can fill in. Nothing is saved.
// Needs chromium.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read } from '../extension/reader.js';

const root = path.resolve(import.meta.dirname, '..');
const host = path.join(root, 'build/knips-host');
const [pageScript, clipScript] = ['page.js', 'clip.js'].map((f) => fs.readFileSync(path.join(root, 'extension', f), 'utf8'));
const PICTURE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const reader = args.includes('--reader') && await WebAssembly.compile(fs.readFileSync(path.join(root, 'build/reader.wasm')));
const show = strict || args.includes('--show');
const shake = Number(args.find((a) => a.startsWith('--shake='))?.slice(8) ?? 0);
const jobs = args.filter((a) => !a.startsWith('--')).flatMap((a) => {
	if (/^https?:/.test(a)) return [{ name: a, url: a }];
	const files = fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter((f) => f.endsWith('.html')).sort().map((f) => path.join(a, f)) : [a];
	return files.map((file) => {
		const body = fs.readFileSync(file);
		const name = path.basename(file, '.html');
		const url = /<!--\s*\{"url":\s*"([^"]+)".*?\}\s*-->/.exec(body)?.[1] ?? `https://${name.replace(/^[a-z]+--/, '')}`;
		return { name, url, body: body.toString('base64') };
	});
});

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-compare-'));
const settings = path.join(profile, '.config/knips');
fs.mkdirSync(path.join(settings, 'templates'), { recursive: true });
fs.writeFileSync(path.join(settings, 'config'), `folder = ${profile}\n`);
const variables = ['title', 'url', 'author', 'published', 'description', 'site', 'image', 'language'];
fs.writeFileSync(path.join(settings, 'templates/default.md'), `---\n${variables.map((name) => `${name}: {{${name}}}\n`).join('')}---\n{{content}}`);
const chromium = spawn('chromium', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const socket = new WebSocket(await new Promise((resolve, reject) => {
	let log = '';
	chromium.stderr.on('data', (d) => { log += d; const m = /ws:\/\/\S+/.exec(log); if (m) resolve(m[0]); });
	setTimeout(() => reject(new Error(log)), 15000).unref();
}));
await new Promise((resolve) => { socket.onopen = resolve; });
const waiting = new Map();
const listeners = new Set();
let last = 0;
socket.onmessage = ({ data }) => {
	const m = JSON.parse(data);
	if (!m.id) return listeners.forEach((f) => f(m));
	const [resolve, reject] = waiting.get(m.id);
	waiting.delete(m.id);
	m.error ? reject(new Error(m.error.message)) : resolve(m.result);
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
	waiting.set(++last, [resolve, reject]);
	socket.send(JSON.stringify({ id: last, method, params, sessionId }));
});

/** Runs in the page. */
function shakePage(seed) {
	const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
	const all = [...document.body.querySelectorAll(':not(svg, svg *, math *)')];
	const any = () => all[random(all.length)];
	const names = ['div', 'p', 'span', 'ul', 'li', 'section', 'article', 'blockquote', 'h2', 'b', 'a', 'figure', 'aside', 'table', 'em'];
	for (let i = 0; i < 3 + all.length / 40; i++) {
		const [a, b] = [any(), any()];
		if (!a.isConnected || !b.isConnected || a.contains(b)) continue;
		const what = random(7);
		// What a script puts into these never shows in the HTML.
		if ((what === 1 || what === 6) && /^(BR|HR|IMG|INPUT|WBR|SOURCE|TRACK|COL|EMBED|AREA|LINK|META|TEMPLATE)$/.test(b.tagName)) continue;
		if (what === 0) a.remove();
		else if (what === 1) b.append(a);
		else if (what === 2) b.before(a.cloneNode(true));
		else if (what === 3) a.className = b.className;
		else if (what === 4) a.replaceWith(...a.childNodes);
		else if (what === 5) { const x = document.createElement(names[random(names.length)]); a.before(x); x.append(a); }
		else b.append(a.textContent.slice(0, random(200)));
	}
}

/** Calls the host like the browser does. */
const ask = (message) => new Promise((resolve) => {
	const child = spawn(host, { env: { HOME: profile } });
	const json = Buffer.from(JSON.stringify(message));
	const size = Buffer.alloc(4);
	size.writeUInt32LE(json.length);
	const out = [];
	child.stdout.on('data', (d) => out.push(d));
	child.on('close', () => {
		let [data, text, reply] = [Buffer.concat(out), '', { ok: false, message: 'crash' }];
		for (; data.length > 4; data = data.subarray(4 + data.readUInt32LE(0))) {
			reply = JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)));
			text += reply.text ?? '';
		}
		resolve({ ...reply, text });
	});
	child.stdin.on('error', () => {});
	child.stdin.end(Buffer.concat([size, json]));
});

async function compare({ url, body }) {
	const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	const call = (method, params) => send(method, params, sessionId);
	let loaded;
	let served = false;
	const listener = (e) => {
		if (e.sessionId !== sessionId) return;
		if (e.method === 'Page.loadEventFired') loaded();
		if (e.method !== 'Fetch.requestPaused') return;
		const { requestId, resourceType } = e.params;
		const answer = (type, content) => call('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: type }, { name: 'content-security-policy', value: "script-src 'none'" }], body: content });
		if (resourceType === 'Document' && !served) { served = true; answer('text/html; charset=utf-8', body).catch(() => {}); }
		else if (resourceType === 'Image') answer('image/png', PICTURE).catch(() => {});
		else call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
	};
	listeners.add(listener);
	try {
		await call('Page.enable');
		if (body) await call('Fetch.enable');
		const done = new Promise((resolve) => { loaded = resolve; setTimeout(resolve, 10000).unref(); });
		await call('Page.navigate', { url });
		await done;
		if (!body) await new Promise((resolve) => setTimeout(resolve, 2000));
		const { frameTree } = await call('Page.getFrameTree');
		const { executionContextId } = await call('Page.createIsolatedWorld', { frameId: frameTree.frame.id });
		const run = async (expression) => {
			const r = await call('Runtime.evaluate', { expression, contextId: executionContextId, awaitPromise: true, returnByValue: true });
			if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
			return r.result.value;
		};
		if (shake) await run(`(${shakePage})(${shake})`);
		for (let tries = 0; ; tries++) {
			const page = await run(pageScript);
			if (page.why) return page;
			const found = reader && await read(page, reader).catch(({ message }) => ({ why: `The reader failed: ${message}` }));
			if (found?.why) return found;
			const reply = await ask({ ...(found ? { fields: found } : { page }), save: false });
			if (!reply.ok) return { why: reply.message };
			const fields = await run(clipScript);
			const note = fields.error ? { text: fields.error } : await ask({ fields, save: false });
			// Live pages change by themselves; only two looks at the same page can be compared.
			if (tries === 4 || JSON.stringify(await run(pageScript)) === JSON.stringify(page)) return { reply, note };
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
	} finally {
		listeners.delete(listener);
		await send('Target.closeTarget', { targetId });
	}
}

const count = { same: 0, different: 0, 'left to clip.js': 0, failed: 0 };
const reasons = {};
await Promise.all(Array.from({ length: 4 }, async () => {
	while (jobs.length) {
		const job = jobs.shift();
		try {
			const { why, reply, note } = await compare(job);
			if (why) { count['left to clip.js']++; reasons[why] = (reasons[why] ?? 0) + 1; if (show) console.log('clip.js   ', job.name, why); continue; }
			if (reply.title === note.title && reply.text === note.text) { count.same++; continue; }
			count.different++;
			const [a, b] = [reply.text, note.text || note.message];
			let i = 0;
			while (i < a.length && a[i] === b[i]) i++;
			console.log('DIFFERENT ', job.name, '\n  host   ', JSON.stringify(a.slice(Math.max(0, i - 40), i + 100)), '\n  clip.js', JSON.stringify(b.slice(Math.max(0, i - 40), i + 100)));
		} catch (error) {
			count.failed++;
			console.log('FAILED    ', job.name, error.message);
		}
	}
}));
console.log(count, reasons);
chromium.on('exit', () => fs.rmSync(profile, { recursive: true, force: true }));
await send('Browser.close').catch(() => {});
socket.close();
process.exitCode = count.different || count.failed || (strict && count['left to clip.js']) ? 1 : 0;
