// Reads a page and fills a template with the code of the host program, compiled to WebAssembly. For the version without the program.

/** After so many milliseconds clip.js has to do the page. The longest real pages take less than a second. */
const LIMIT = 10_000;

let ready;

const file = () => fetch(chrome.runtime.getURL('reader.wasm'));

/**
 * Compiles the reader once for as long as this script lives. Only with compileStreaming Chromium also keeps the optimised
 * code for the next time. The other way is for browsers that do not give the file its type. Also fails as a promise where there is no WebAssembly.
 */
export const load = async () => (ready ??= WebAssembly.compileStreaming(file())
	.catch(async () => WebAssembly.compile(await (await file()).arrayBuffer()))
	.catch((error) => { ready = undefined; throw error; }));

/** Calls one of the two functions of the reader with a value as JSON and a long text beside it. Gives its answer and the text with it. */
async function call(name, value, long, module) {
	let answer;
	let content;
	let memory;
	const text = (at, length) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(memory.buffer, at >>> 0, Number(length)));
	const env = {
		answer: (at, length, contentAt, contentLength) => {
			answer = JSON.parse(text(at, length));
			content = text(contentAt, contentLength);
		},
		zone: (seconds) => BigInt(-60 * new Date(Number(seconds) * 1000).getTimezoneOffset()),
		now: () => BigInt(Date.now()),
	};
	// A new one for each call: after an error in it the old one could not be used any more.
	const { exports } = await WebAssembly.instantiate(module, { env });
	memory = exports.memory;
	exports.__wasm_call_ctors?.();
	const put = (string) => {
		const bytes = new TextEncoder().encode(string);
		const at = exports.blood_alloc(bytes.length, 16) >>> 0;
		if (!at) throw new Error('This page is too long for knips.');
		new Uint8Array(memory.buffer, at, bytes.length).set(bytes);
		return [at, bytes.length];
	};
	// The long text apart from the rest: as a part of the JSON all of it would be escaped here and unescaped there.
	exports[name](...put(JSON.stringify(value)), ...put(long));
	return { ...answer, content };
}

/** The result of page.js as the fields clip.js gives, or { why } where only clip.js can do it. */
export async function read({ html, ...page }, module) {
	const { why, fields, content } = await call('knips_read', page, html, module);
	return why ? { why } : { ...fields, content };
}

/** The note { title, text } that a template and a pattern for the name make of the fields, or { why }. */
export async function fill({ fields: { content = '', ...fields }, ...look }, module) {
	const { why, title, content: text } = await call('knips_fill', { ...look, fields }, content, module);
	return why ? { why } : { title, text };
}

/**
 * Starts the reader, so that it gets ready while the page is still being collected. ask(read or fill, its value) then does the work, and end() is
 * always needed. A page made to keep the reader busy is given up. The background script of Chromium has no workers, there
 * the browser itself ends a script that hangs. Firefox would let it run on, and no click would work any more.
 */
export function start() {
	const compiled = load();
	compiled.catch(() => {}); // Asked for below, if at all.
	if (!globalThis.Worker) return { ask: async (work, what) => work(what, await compiled), end() {} };
	const worker = new Worker(chrome.runtime.getURL('reader-worker.js'), { type: 'module' });
	const broken = new Promise((_, reject) => { worker.onerror = ({ message }) => reject(new Error(message || 'The reader did not start.')); });
	broken.catch(() => {});
	return {
		async ask(work, what) {
			const module = await compiled;
			let timer;
			const answer = new Promise((resolve, reject) => {
				timer = setTimeout(() => reject(new Error('This took too long.')), LIMIT);
				worker.onmessage = ({ data }) => resolve(data);
				worker.postMessage({ work: work.name, what, module });
			});
			try { return await Promise.race([answer, broken]); } finally { clearTimeout(timer); }
		},
		end: () => worker.terminate(),
	};
}

/**
 * Reads a made-up article. Chromium optimises the reader while it works and keeps that code for the next time, but not if the preview is closed right
 * after the first notes. Without it each of them takes up to a tenth of a second longer.
 */
export async function warm(module = load()) {
	const parts = Array.from({ length: 300 }, (_, i) => `<h2>Part ${i}</h2><p>Some <b>text</b> with a <a href="/${i}">link</a>, and <code>code</code>.</p>`
		+ `<ul><li>one</li><li>two</li></ul><table><tbody><tr><th>a</th></tr><tr><td>${i}</td></tr></tbody></table>`);
	const html = `<html><head></head><body><article>${parts.join('')}</article></body></html>`;
	const url = 'https://example.org/';
	const page = { v: 1, url, base: url, title: 'a', count: 4 + 14 * parts.length, sizes: [], styles: [], shadows: [], quirks: false, html };
	let fields;
	for (let i = 0; i < 10; i++) fields = await read(page, await module); // Once is enough for a part of it only.
	return fields;
}
