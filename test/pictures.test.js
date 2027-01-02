import { test } from 'node:test';
import assert from 'node:assert/strict';
import { picturesOf, withFiles } from '../extension/pictures.js';

/** Plays the internet: `answers` has [content type, status] for an address. Gives the pictures and what was asked for. */
async function load(text, answers = {}, saved = { pictures: true }, access = true) {
	const asked = [];
	globalThis.chrome = { storage: { local: { get: async () => saved } }, permissions: { contains: async () => access } };
	const real = globalThis.fetch;
	globalThis.fetch = async (url, { credentials }) => {
		assert.equal(credentials, 'omit');
		asked.push(url);
		const [type, status = 200] = answers[url] ?? ['image/png'];
		if (type === 'fails') throw new TypeError('Failed to fetch');
		if (type === 'empty') return Object.defineProperty(new Response(null, { headers: { 'content-type': 'image/png' } }), 'url', { value: url });
		if (type === 'slow') { // Comes in parts, so that several load at the same time.
			let left = 40;
			const body = new ReadableStream({ async pull(to) { await new Promise(setImmediate); if (left--) to.enqueue(new Uint8Array(1_000_000)); else to.close(); } });
			return Object.defineProperty(new Response(body, { headers: { 'content-type': 'image/png' } }), 'url', { value: url });
		}
		const answer = new Response(type === 'huge' ? new Uint8Array(60_000_000) : 'x', { status, headers: type ? { 'content-type': type === 'huge' ? 'image/png' : type } : {} });
		if (!type) answer.headers.delete('content-type');
		return Object.defineProperty(answer, 'url', { value: url });
	};
	try { return { pictures: await picturesOf(text), asked }; } finally { globalThis.fetch = real; }
}

test('finds the pictures of a note as they are written there, each once', async () => {
	const text = [
		'![One](https://a.test/1.png) ![One](https://a.test/1.png)',
		'[![A \\[link\\]](https://a.test/2\\(x\\).png)](https://a.test/page)',
		'![Title](https://a.test/3.png "Words (here)") ![Three](https://a.test/4_(x).png?a=1&amp;b=2)',
		'![Spaces](<https://a.test/5 b.png>)',
		'[no picture](https://a.test/no.png) ![data](data:image/png;base64,AAAA) ![own](attachments/x.png)',
		'`![code](https://a.test/code.png)`',
		'```md\n![code](https://a.test/fence.png)\n```',
		'![End [1]](https://a.test/6.png)',
	].join('\n\n');
	const { pictures, asked } = await load(text);
	assert.deepEqual(asked.sort(), ['https://a.test/1.png', 'https://a.test/2(x).png', 'https://a.test/3.png', 'https://a.test/4_(x).png?a=1&b=2', 'https://a.test/5 b.png', 'https://a.test/6.png']);
	const files = new Map(Array.from(pictures.keys(), (address, i) => [address, `attachments/Über (1) ${i}.png`]));
	const changed = withFiles(text, files);
	assert.equal(changed.match(/\(<?\.\/attachments\/%C3%9Cber%20%281%29%20\d\.png/g).length, 7);
	for (const part of ['](https://a.test/page)', ' "Words (here)")', '[no picture](https://a.test/no.png)', 'data:image/png;base64,AAAA', '(attachments/x.png)', 'https://a.test/code.png', 'https://a.test/fence.png']) assert.ok(changed.includes(part), part);
	assert.equal(withFiles(text, new Map()), text);
});

test('only what is a picture is saved, with the ending of its type', async () => {
	const answers = {
		'https://a.test/a.php': ['image/jpeg; charset=binary'], 'https://a.test/b.svg': ['image/svg+xml'], 'https://a.test/c.webp?x=1': ['application/octet-stream'],
		'https://a.test/d.exe': ['application/octet-stream'], 'https://a.test/e.png': ['text/html'], 'https://a.test/f.png': ['image/png', 404], 'https://a.test/g.png': ['fails'], 'https://a.test/h.GIF': [''],
		'https://a.test/i': ['image/jpg'], 'https://a.test/j.png': ['image/strange'], 'https://a.test/k.png': ['constructor'], 'https://a.test/l': ['image/strange'],
	};
	const { pictures } = await load(Object.keys(answers).map((url) => `![](${url})`).join('\n'), answers);
	assert.deepEqual(Object.fromEntries(Array.from(pictures, ([url, { ending }]) => [url, ending])), { 'https://a.test/a.php': 'jpg', 'https://a.test/b.svg': 'svg', 'https://a.test/c.webp?x=1': 'webp', 'https://a.test/h.GIF': 'gif', 'https://a.test/i': 'jpg', 'https://a.test/j.png': 'png' });
});

test('nothing is loaded without the option', async () => {
	const { pictures, asked } = await load('![One](https://a.test/1.png)', {}, {});
	assert.equal(pictures.size + asked.length, 0);
	// Or if the user took the access away.
	assert.equal((await load('![One](https://a.test/1.png)', {}, { pictures: true }, false)).asked.length, 0);
});

test('code stays as it is, and signs of code elsewhere hide no picture', async () => {
	for (const [text, ...expected] of [
		['`` `![a](https://a.test/no.png)` `` ![b](https://a.test/yes.png)', 'yes'],
		['So good~~~\n\n![b](https://a.test/yes.png)\n\nReally~~~', 'yes'],
		['---\ntitle: "How to use ``` in Markdown"\nimage: "![x](https://a.test/no.png)"\n---\n![b](https://a.test/yes.png)\n\n```md\n![a](https://a.test/no.png)\n```\n![c](https://a.test/too.png)', 'yes', 'too'],
		['> ```\n> ![a](https://a.test/no.png)\n> ```\n> ![b](https://a.test/yes.png)', 'yes'],
		['- ~~~\n  ![a](https://a.test/no.png)\n  ~~~\n- ![b](https://a.test/yes.png)', 'yes'],
		['````md\n```\n![a](https://a.test/no.png)\n```\n![a](https://a.test/no.png)\n````\n![b](https://a.test/yes.png)', 'yes'],
		['```\n```\n![b](https://a.test/yes.png)', 'yes'],
		['One ` alone.\n\n![b](https://a.test/yes.png) and ` again', 'yes'],
		['\\`![b](https://a.test/yes.png)\\` \\![a](https://a.test/no.png)', 'yes'],
		['| A |\n| --- |\n| ![b](https://a.test/yes.png) |', 'yes'],
	]) {
		const { asked, pictures } = await load(text);
		assert.deepEqual(asked.map((url) => url.slice(15, -4)), expected, text);
		const files = new Map(Array.from(pictures.keys(), (address) => [address, 'x']));
		assert.equal(withFiles(text, files), expected.reduce((all, name) => all.replace(`https://a.test/${name}.png`, './x'), text));
	}
});

test('no address of the own network, no video, and not too much', async () => {
	const text = ['http://127.0.0.1/a.png', 'http://192.168.1.1/a.png', 'http://[::1]/a.png', 'http://router/a.png', 'http://nas.local/a.png', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://x.com/a/status/1'].map((url) => `![](${url})`).join('\n\n');
	assert.deepEqual((await load(text)).asked, []);
	assert.deepEqual((await load(`![](https://a.test/${'a'.repeat(9000)}.png)`)).asked, [], 'no address that is cut off');
	const many = Array.from({ length: 600 }, (_, i) => `![](https://a.test/${i}.png)`).join(' ');
	assert.equal((await load(many)).pictures.size, 500);
	const huge = ['https://a.test/1', 'https://a.test/2', 'https://a.test/3'];
	assert.equal((await load(huge.map((url) => `![](${url})`).join(' '), Object.fromEntries(huge.map((url) => [url, ['huge']])))).pictures.size, 1);
	// What does not fit leaves its room to the others. And nothing at all is no picture.
	assert.equal((await load(huge.map((url) => `![](${url})`).join(' '), Object.fromEntries(huge.map((url) => [url, ['slow']])))).pictures.size, 2);
	assert.equal((await load('![](https://a.test/1)', { 'https://a.test/1': ['empty'] })).pictures.size, 0);
});

test('a text made to be slow is not', () => {
	const files = new Map([['https://a.test/1.png', 'x']]);
	for (const text of [`![${'a'.repeat(12_000_000)}](https://a.test/1.png)`, `![a](https://a.test/${'a'.repeat(12_000_000)})`, '`'.repeat(1_000_000), '` '.repeat(500_001), Array.from({ length: 1000 }, (_, i) => '`'.repeat(i + 1)).join(' '),
		`\`\`\`\n${'a\n'.repeat(1_000_000)}`, '```a\n'.repeat(20_001), '> '.repeat(200_000), '1. '.repeat(100_000), `---\n${'a\n'.repeat(500_000)}`, ' '.repeat(200_000), `\`${'a\n'.repeat(500_000)}`, '!['.repeat(200_000), '![ a '.repeat(50_000), '![[a] '.repeat(50_000), '![a](https:'.repeat(50_000), `![a](https://a.test/${'(a'.repeat(100_000)}`, '`'.repeat(200_001), '~~~'.repeat(70_000) + '~']) {
		const start = process.cpuUsage(); // Not the clock, which also counts what other programs do.
		withFiles(text, files);
		const ms = process.cpuUsage(start).user / 1000;
		assert.ok(ms < 2000, `${text.slice(0, 20)}: ${Math.round(ms)} ms`);
	}
});
