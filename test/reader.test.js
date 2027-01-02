// How the reader is loaded, without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const EMPTY = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
globalThis.chrome = { runtime: { getURL: (file) => file } };

for (const [name, type, fetches] of [['in one go', 'application/wasm', 1], ['also without its type', 'text/plain', 2]]) {
	test(`the reader is compiled ${name}, and only once`, async () => {
		const { load } = await import(`../extension/reader.js?${fetches}`);
		let count = 0;
		globalThis.fetch = async () => { count++; return new Response(EMPTY, { headers: { 'content-type': type } }); };
		assert.ok(await load() instanceof WebAssembly.Module);
		assert.equal(await load(), await load());
		assert.equal(count, fetches);
	});
}

test('after an error the next click tries again', async () => {
	const { load } = await import('../extension/reader.js?error');
	globalThis.fetch = async () => { throw new Error('gone'); };
	await assert.rejects(load(), /gone/);
	globalThis.fetch = async () => new Response(EMPTY, { headers: { 'content-type': 'application/wasm' } });
	assert.ok(await load() instanceof WebAssembly.Module);
});

test('a browser without WebAssembly gets a promise that fails, so that clip.js does the page', async (t) => {
	const { load } = await import('../extension/reader.js?none');
	const it = globalThis.WebAssembly;
	t.after(() => { globalThis.WebAssembly = it; });
	delete globalThis.WebAssembly;
	await assert.rejects(load(), /WebAssembly/);
});

test('the text of a page reaches the note with every sign as it was', async () => {
	const { read } = await import('../extension/reader.js?signs');
	const module = await WebAssembly.compile(fs.readFileSync(new URL('../build/reader.wasm', import.meta.url)));
	const text = (signs) => `Some "quoted" \\ words\u2028 with ${signs} and a few more of them.`;
	const page = (signs) => ({
		v: 1, url: 'https://example.com/a', base: 'https://example.com/a', title: 'A "title"',
		html: `<html><head></head><body><article><p>${text(signs)}</p></article></body></html>`,
		count: 5, sizes: [], styles: [], shadows: [], quirks: false,
	});
	const { title, content } = await read(page('ä 日本 😀 \u0001'), module);
	assert.equal(title, 'A "title"');
	assert.equal(content, text('ä 日本 😀 \u0001').replace('\\', '\\\\'));
	// Half of a sign, which a script can put into a page, has no bytes of its own.
	assert.match((await read(page('\ud800'), module)).content, / with \ufffd and /);
	assert.deepEqual(await read({ ...page(''), count: 6 }, module), { why: 'page reads differently' });
});

test('the made-up article after the installation is really read', async () => {
	const { warm } = await import('../extension/reader.js?warm');
	const { why, content } = await warm(WebAssembly.compile(fs.readFileSync(new URL('../build/reader.wasm', import.meta.url))));
	assert.equal(why, undefined);
	assert.match(content, /## Part 299/);
});

test('what Defuddle gets wrong is right in the note', async () => {
	const { read } = await import('../extension/reader.js?corrected');
	const module = await WebAssembly.compile(fs.readFileSync(new URL('../build/reader.wasm', import.meta.url)));
	const html = fs.readFileSync(new URL('pages/corrected.html', import.meta.url), 'utf8').replace(/^<!--.*-->\n/, '').trim();
	const { title, content, why } = await read({
		v: 1, url: 'https://bridges.test/wiki/stone?lang=en', base: 'https://files.bridges.test/', title: 'The long road to stone – a history',
		html, count: html.match(/<[a-z]/g).length, sizes: [800, 500, 300, 300, 100, 100], styles: [], shadows: [], quirks: false,
	}, module);
	assert.equal(why, undefined);
	assert.equal(title, 'The long road to stone – a history');
	assert.match(content, /\[Listing 1\]\(https:\/\/bridges\.test\/wiki\/stone\?lang=en#listing-1\)/);
	assert.match(content, /\[another page\]\(https:\/\/files\.bridges\.test\/arch\.html\)/);
	assert.match(content, /👩‍👩‍👧‍👦 and a technician 👩‍💻 cross it, ශ්‍රී is written with a joined letter, and stray signs go\./u);
	assert.deepEqual(content.match(/^```\w+$/gm), ['```shell', '```python', '```javascript']);
	assert.match(content, /^```\nnobody says/m);
	assert.match(content, /bridge\.jpg/);
	assert.match(content, /Credit: \[Someone via X\]/);
	assert.doesNotMatch(content, /share\.png/);
	assert.match(content, /<use href="#c"/);
	assert.match(content, /## See also[\s\S]+Rope bridge[\s\S]+## Further reading[\s\S]+## External links[\s\S]+society/);
});
