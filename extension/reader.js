// Reads a page with the code of the host program, compiled to WebAssembly. For the version without the program.

/** After so many milliseconds clip.js has to do the page. The longest real pages take less than a second. */
const LIMIT = 10_000;

let ready;

const file = () => fetch(chrome.runtime.getURL('reader.wasm'));

/**
 * Compiles the reader once for as long as this script lives. Only with compileStreaming Chromium also keeps the optimised
 * code for the next time. The other way is for browsers that do not give the file its type.
 */
export const load = () => (ready ??= WebAssembly.compileStreaming(file())
	.catch(async () => WebAssembly.compile(await (await file()).arrayBuffer()))
	.catch((error) => { ready = undefined; throw error; }));

/** The result of page.js as the fields clip.js gives, or { why } where only clip.js can do it. */
export async function read(page, module) {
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
	};
	// A new one for each page: after an error in it the old one could not be used any more.
	const { exports } = await WebAssembly.instantiate(module, { env });
	memory = exports.memory;
	exports.__wasm_call_ctors?.();
	const put = (string) => {
		const bytes = new TextEncoder().encode(string);
		const at = exports.blood_alloc(bytes.length, 16) >>> 0;
		if (!at) throw new Error('The page is too large.');
		new Uint8Array(memory.buffer, at, bytes.length).set(bytes);
		return [at, bytes.length];
	};
	// The html apart from the rest: as a part of the JSON all of it would be escaped here and unescaped there.
	const { html, ...rest } = page;
	exports.knips_read(...put(JSON.stringify(rest)), ...put(html));
	return answer.why ? { why: answer.why } : { ...answer.fields, content };
}

/**
 * The same, but a page made to keep the reader busy is given up. The background script of Chromium has no workers, there
 * the browser itself ends a script that hangs. Firefox would let it run on, and no click would work any more.
 */
export async function readInTime(page, module) {
	if (!globalThis.Worker) return read(page, module);
	const worker = new Worker(chrome.runtime.getURL('reader-worker.js'), { type: 'module' });
	let timer;
	try {
		return await new Promise((resolve, reject) => {
			timer = setTimeout(() => reject(new Error('The reader took too long.')), LIMIT);
			worker.onmessage = ({ data }) => resolve(data);
			worker.onerror = ({ message }) => reject(new Error(message || 'The reader did not start.'));
			worker.postMessage({ page, module });
		});
	} finally {
		clearTimeout(timer);
		worker.terminate();
	}
}
