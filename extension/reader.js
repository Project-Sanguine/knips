// Reads a page with the code of the host program, compiled to WebAssembly. For the version without the program.

/** After so many milliseconds clip.js has to do the page. The longest real pages take less than a second. */
const LIMIT = 10_000;

let ready;

/** Compiles the reader once for as long as this script lives. */
export const load = () => (ready ??= fetch(chrome.runtime.getURL('reader.wasm'))
	.then(async (reply) => WebAssembly.compile(await reply.arrayBuffer()))
	.catch((error) => { ready = undefined; throw error; }));

/** The result of page.js as the fields clip.js gives, or { why } where only clip.js can do it. */
export async function read(page, module) {
	let answer;
	let memory;
	const env = {
		answer: (at, length) => { answer = new TextDecoder().decode(new Uint8Array(memory.buffer, at >>> 0, Number(length))); },
		zone: (seconds) => BigInt(-60 * new Date(Number(seconds) * 1000).getTimezoneOffset()),
	};
	// A new one for each page: after an error in it the old one could not be used any more.
	const { exports } = await WebAssembly.instantiate(module, { env });
	memory = exports.memory;
	exports.__wasm_call_ctors?.();
	const json = new TextEncoder().encode(JSON.stringify(page));
	const at = exports.blood_alloc(json.length, 16) >>> 0;
	if (!at) throw new Error('The page is too large.');
	new Uint8Array(memory.buffer, at, json.length).set(json);
	exports.knips_read(at, json.length);
	const { why, fields } = JSON.parse(answer);
	return why ? { why } : fields;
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
