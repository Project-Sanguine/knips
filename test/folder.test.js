import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressNames, safeName, writer } from '../extension/folder.js';

const folderOf = (notes, saved = {}) => {
	globalThis.chrome = { storage: { local: { get: async () => saved } } };
	return writer({
		async* entries() {
			for (const [name, line] of Object.entries(notes)) yield [name, { kind: 'file', getFile: async () => new Blob([`---\n${line}\n---\n`]) }];
		},
	});
};

test('names that the browser takes', () => {
	// A real Chromium refuses the left ones, some of them only as the start of a name or on Windows.
	for (const [title, name] of [['con', 'con_'], ['aux.js guide', 'aux_.js guide'], ['console', 'console'], ['COM1', 'COM1_'], ['~draft~', 'draft'], ['a/b: c?', 'ab c'],
		['\u{1F468}\u200d\u{1F4BB} dev', '\u{1F468}\u{1F4BB} dev'], ['x\u00ady', 'xy'], ['..', 'Untitled'], ['', 'Untitled'], ['Ü 漢', 'Ü 漢']]) {
		assert.equal(safeName(title), name);
	}
});

test('a write that breaks off leaves nothing behind, and the next one works', async () => {
	const files = new Map();
	const missing = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });
	let full = true;
	const root = {
		async getFileHandle(name, { create } = {}) {
			if (!files.has(name) && !create) throw missing();
			if (create) files.set(name, '');
			return {
				createWritable: async () => ({
					write: async (text) => { if (full) throw new Error('The disk is full'); files.set(name, text); },
					close: async () => {},
				}),
				getFile: async () => ({ size: files.get(name).length, lastModified: 1 }),
			};
		},
		removeEntry: async (name) => { files.delete(name); },
	};
	globalThis.chrome = { storage: { local: { get: async () => ({}) } } };
	const { write } = writer(root);
	await assert.rejects(write('A', 'text'), /disk is full/);
	assert.equal(files.size, 0);
	full = false;
	assert.deepEqual(await Promise.all([write('A', 'one'), write('A', 'two')]), ['A.md', 'A 1.md']);
	assert.deepEqual([...files], [['A.md', 'one'], ['A 1.md', 'two']]);
	// Another page of knips has a writer of its own.
	assert.deepEqual(await Promise.all([write('B', 'one'), writer(root).write('B', 'two')]), ['B.md', 'B 1.md']);
});

/** A folder in memory where `space.left` bytes fit in. */
function disk(space = { left: Infinity }) {
	const fail = (name) => { throw Object.assign(new Error(name), { name }); };
	const folder = () => {
		const all = new Map();
		const get = (kind) => async (name, { create } = {}) => {
			if (!all.has(name) && !create) fail('NotFoundError');
			if (!all.has(name)) all.set(name, kind === 'file' ? file() : folder());
			return all.get(name).kind === kind ? all.get(name) : fail('TypeMismatchError');
		};
		return {
			kind: 'directory', all, getFileHandle: get('file'), getDirectoryHandle: get('directory'),
			async removeEntry(name) {
				const it = all.get(name) ?? fail('NotFoundError');
				if (it.all?.size) fail('InvalidModificationError');
				space.left += it.size ?? 0;
				all.delete(name);
			},
		};
	};
	const file = () => {
		const it = { kind: 'file', size: 0, text: '', getFile: async () => ({ size: it.size, lastModified: 1 }) };
		it.createWritable = async () => ({
			async write(data) {
				const size = data.size ?? data.length;
				if (size > space.left) fail('QuotaExceededError');
				space.left -= size;
				Object.assign(it, { size, text: data });
			},
			close: async () => {},
		});
		return it;
	};
	const root = folder();
	const names = (it = root, path = '') => [...it.all].flatMap(([name, one]) => (one.all ? [`${path}${name}/`, ...names(one, `${path}${name}/`)] : [path + name]));
	return { root, names };
}

/** Lets each picture be this long. */
function pictures(size) {
	globalThis.chrome = { storage: { local: { get: async () => ({ pictures: true }) } }, permissions: { contains: async () => true } };
	globalThis.fetch = async (url) => Object.defineProperty(new Response('x'.repeat(size), { headers: { 'content-type': 'image/png' } }), 'url', { value: url });
}
const TWO = '![a](https://a.test/1.png) ![b](https://a.test/2.png)';

test('pictures go next to their note and with it, and a full disk never costs the text', async () => {
	pictures(1000);
	const { root, names } = disk();
	const { write, undo, written } = writer(root);
	assert.equal(await write('A & B &nbsp; c', TWO, ['New', 'Deep']), 'New/Deep/A & B &nbsp; c.md');
	assert.deepEqual(names(), ['New/', 'New/Deep/', 'New/Deep/attachments/', 'New/Deep/attachments/A  B nbsp; c 1.png', 'New/Deep/attachments/A  B nbsp; c 2.png', 'New/Deep/A & B &nbsp; c.md']);
	assert.equal(root.all.get('New').all.get('Deep').all.get('A & B &nbsp; c.md').text, '![a](./attachments/A%20%20B%20nbsp;%20c%201.png) ![b](./attachments/A%20%20B%20nbsp;%20c%202.png)');
	// Also if the user deleted the pictures before.
	root.all.get('New').all.get('Deep').all.get('attachments').all.clear();
	assert.deepEqual(await undo('New/Deep/A & B &nbsp; c.md'), {});
	assert.deepEqual(names(), []);
	// What an earlier version remembers has no pictures.
	const path = await write('Old', 'text');
	delete written.get(path).pictures;
	assert.deepEqual(await undo(path), {});
	// A long title leaves room for the numbers.
	await write('漢'.repeat(100), TWO);
	assert.ok(names().every((name) => Buffer.byteLength(name.split('/').at(-1)) < 246), names().join());

	for (const [left, expected] of [[2010, ['N/', 'N/attachments/', 'N/A.md']], [500, ['N/', 'N/attachments/', 'N/A.md']], [1500, ['N/', 'N/attachments/', 'N/attachments/A 1.png', 'N/A.md']]]) {
		const small = disk({ left });
		const place = writer(small.root);
		await place.write('A', TWO, ['N']);
		assert.deepEqual(small.names(), expected, String(left));
		await place.undo('N/A.md');
		assert.deepEqual(small.names(), []);
	}
	await assert.rejects(writer(disk({ left: 10 }).root).write('A', TWO), { name: 'QuotaExceededError' });
});

test('an address keeps the sign at its end', async () => {
	const notes = { 'plain.md': "source: https://a.com/F'", 'marks.md': 'source: "https://a.com/G\'"', 'single.md': "url: 'https://a.com/H'" };
	const { list } = folderOf(notes);
	assert.deepEqual(Object.fromEntries(await list()), { "a.com/F'": 'plain.md', "a.com/G'": 'marks.md', 'a.com/H': 'single.md' });
});

test('a template can give the address another name', async () => {
	const template = '---\nweb link (1): "{{ url }}"\nabout: see {{url}}\nmain: {{url|lower}}\nurls: {{title}}\n---\n{{content}}';
	assert.deepEqual(addressNames(template), ['source', 'url', 'web link (1)', 'main']);
	assert.deepEqual(addressNames('---\nweb:\n  link : {{url}}\n---'), ['source', 'url', '  link ', 'link']);
	const notes = { 'old.md': 'source: https://a.com/1', 'new.md': 'web link (1): "https://a.com/2"', 'other.md': 'about: "https://a.com/3"' };
	assert.deepEqual(Object.fromEntries(await folderOf(notes, { template }).list()), { 'a.com/1': 'old.md', 'a.com/2': 'new.md' });
	assert.deepEqual(Object.fromEntries(await folderOf(notes).list()), { 'a.com/1': 'old.md' });
	const nested = { 'n.md': 'web:\n  link : "https://a.com/4"' };
	assert.deepEqual(Object.fromEntries(await folderOf(nested, { template: '---\nweb:\n  link : {{url}}\n---\n' }).list()), { 'a.com/4': 'n.md' });
});
