import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeName, writer } from '../extension/folder.js';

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
	const { write } = writer({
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
	});
	await assert.rejects(write('A', 'text'), /disk is full/);
	assert.equal(files.size, 0);
	full = false;
	assert.deepEqual(await Promise.all([write('A', 'one'), write('A', 'two')]), ['A.md', 'A 1.md']);
	assert.deepEqual([...files], [['A.md', 'one'], ['A 1.md', 'two']]);
});

test('an address keeps the sign at its end', async () => {
	const notes = { 'plain.md': "source: https://a.com/F'", 'marks.md': 'source: "https://a.com/G\'"', 'single.md': "url: 'https://a.com/H'" };
	const { list } = writer({
		async* entries() {
			for (const [name, line] of Object.entries(notes)) yield [name, { kind: 'file', getFile: async () => new Blob([`---\n${line}\n---\n`]) }];
		},
	});
	assert.deepEqual(Object.fromEntries(await list()), { "a.com/F'": 'plain.md', "a.com/G'": 'marks.md', 'a.com/H': 'single.md' });
});
