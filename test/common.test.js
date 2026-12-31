import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { clip, explain, extract, needsSetup, setup, status, undo, way } from '../extension/common.js';
import { browser } from './browser.js';

// Plays the browser: what the two scripts find in the page, and what the host answers.
const fields = { title: 'T', content: 'from clip.js' };
let page, answer, sent, dead, scripts;
beforeEach(() => { page = { v: 1 }; sent = []; dead = false; scripts = []; });
globalThis.chrome = browser({
	run: (file) => {
		scripts.push(file);
		return file === 'page.js' ? page : fields;
	},
	host: (message) => {
		sent.push(message);
		return message.page || message.setup || dead ? answer() : [{ ok: true, message: 'T.md', path: '/x/T.md', text: 'slow' }];
	},
});

test('a note of the host came the fast way', async () => {
	answer = () => [{ ok: true, message: 'H.md', path: '/x/H.md' }];
	const note = await clip(1);
	assert.equal(note.message, 'H.md');
	assert.equal(way(note), 'Fast way.');
	assert.deepEqual(sent, [{ v: 4, page, save: true, again: false, into: [] }]);
});

test('a long preview comes in parts', async () => {
	answer = () => [{ ok: true, text: 'one ', more: true }, { ok: true, text: 'two ', more: true }, { ok: true, title: 'H', text: 'three' }];
	const { title, text } = await extract(1);
	assert.deepEqual([title, text], ['H', 'one two three']);
});

test('the slow way says why, and whether something is broken', async () => {
	const refuse = () => [{ ok: false, slow: true, message: 'The host cannot do this page: special site' }];
	const cases = [
		[{ why: 'Text is selected.' }, null, /Text is selected/, undefined],
		[{ v: 1 }, refuse, /special site/, undefined],
		[{ v: 1 }, () => 'Native host has exited.', /crashed/, true],
	];
	for (const [found, says, why, broken] of cases) {
		[page, answer, sent] = [found, says, []];
		const note = await clip(1, true);
		assert.equal(note.message, 'T.md');
		assert.match(way(note), why);
		assert.equal(note.broken, broken);
		assert.deepEqual(sent.at(-1), { v: 4, fields, save: true, again: true, into: [] });
		const preview = await extract(1);
		assert.equal(preview.text, 'slow');
		assert.match(preview.why, why);
	}
});

test('an earlier note and wrong settings do not start the slow way', async () => {
	answer = () => [{ ok: false, message: 'H.md', known: '/x/H.md' }];
	assert.equal((await clip(1)).known, '/x/H.md');
	answer = () => [{ ok: false, message: 'There is no folder /x' }];
	await assert.rejects(clip(1), /There is no folder/);
	assert.equal(sent.length, 2);
});

test('undo names the note', async () => {
	await undo('/x/list/H.md', ['list'], ['/x/list']);
	assert.deepEqual(sent, [{ v: 4, undo: '/x/list/H.md', into: ['list'], made: ['/x/list'] }]);
});

test('a host that cannot be used is named, and clip.js does not run in vain', async () => {
	dead = true;
	const cases = [
		['Specified native messaging host not found.', /is missing.*setup page/, true],
		['No such native application knips', /is missing.*setup page/, true],
		['Access to the specified native messaging host is forbidden.', /does not accept this extension.*setup page/, true],
		['Native host has exited.', /does not start.*setup page/, true],
		[[{ v: 2, ok: true, path: '/x/H.md' }], /^The host program is too old for this extension\. Please update it\.$/, true],
		[[{ v: undefined, ok: true, path: '/x/H.md' }], /too old/, true],
		[[{ ok: false, message: 'The settings are missing or unreadable: /x' }], /^The settings are missing/, true],
		[[{ ok: false, message: 'There is no folder /x' }], /^There is no folder/, false],
	];
	for (const [says, text, helps] of cases) {
		answer = () => says;
		scripts = [];
		const error = await clip(1).catch((e) => e);
		assert.match(explain(error), text);
		assert.equal(needsSetup(error), helps, explain(error));
		assert.deepEqual(scripts, ['page.js']);
	}
});

test('status and setup give the answer as it is', async () => {
	assert.equal((await status()).ok, true);
	answer = () => [{ ok: false, message: 'There is no folder /x' }];
	assert.equal((await setup('/x')).message, 'There is no folder /x');
	assert.deepEqual(sent, [{ v: 4, status: true }, { v: 4, setup: '/x' }]);
	answer = () => 'Specified native messaging host not found.';
	await assert.rejects(setup('/x'), /not found/);
});

test('a host that hangs is given up, unless it still sends parts', async () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		answer = () => undefined;
		const note = clip(1);
		await new Promise(setImmediate);
		const { port } = chrome;
		mock.timers.tick(29_999);
		assert.ok(!port.closed);
		mock.timers.tick(1);
		assert.ok(port.closed);
		assert.match(way(await note), /Slow way\. The host program did not answer/);

		const long = extract(1);
		await new Promise(setImmediate);
		for (const more of [true, true, false]) {
			mock.timers.tick(20_000);
			chrome.port.onMessage.fire({ v: 4, ok: true, text: 'x', more });
		}
		assert.equal((await long).text, 'xxx');
	} finally {
		mock.timers.reset();
	}
});

test('leaving the page ends the wait, a new address of the same page does not', async () => {
	const never = new Promise(() => {});
	page = never;
	const note = clip(1).then(() => 'saved', explain);
	await new Promise(setImmediate);
	await chrome.change(1);
	await chrome.change(2, true);
	chrome.document--;
	assert.equal(await Promise.race([note, new Promise((r) => setImmediate(r, 'waiting'))]), 'waiting');
	await chrome.change(1, true);
	assert.match(await note, /You left the page/);

	const other = clip(1).then(() => 'saved', explain);
	await chrome.tabs.onRemoved.fire(1);
	assert.match(await other, /You left the page/);
	assert.deepEqual(sent, []);
	assert.deepEqual(scripts, ['page.js', 'page.js'], 'clip.js must not read the next page');
});

test('clip.js does not read the next page if the host gives up later', async () => {
	let left = false;
	answer = () => {
		if (left) chrome.document++;
		return [{ ok: false, slow: true, message: 'too long' }];
	};
	assert.equal((await clip(1)).message, 'T.md');
	left = true;
	await assert.rejects(clip(1), /You left the page/);
	assert.deepEqual(scripts, ['page.js', 'clip.js', 'page.js']);
});

test('a message that the browser refuses leaves no host program behind', async () => {
	const { connectNative } = chrome.runtime;
	chrome.runtime.connectNative = () => Object.assign(connectNative(), { postMessage: () => { throw new Error('Message exceeded maximum allowed size.'); } });
	try {
		await assert.rejects(status(), /maximum allowed size/);
		assert.ok(chrome.port.closed);
	} finally { chrome.runtime.connectNative = connectNative; }
});
