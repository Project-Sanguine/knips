// A click on a playlist: what is saved, what is skipped, and when it stops.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser.js';
import { clipPlaylist } from '../extension/common.js';
import { readPlaylist } from '../src/playlist.js';

// Each video is one of: new, known, silent (no transcript), broken, late (broken the first time).
let videos, sent, loaded, saveFails, complete, undoFails, old;
const urlOf = (i) => `https://www.youtube.com/watch?v=${i}`;
globalThis.chrome = browser({
	run: (file, args) => {
		if (file) return { title: 'My list', urls: videos.map((_, i) => urlOf(i)), complete };
		loaded.push(args[0]);
		const kind = videos[args[0].split('=')[1]];
		if (kind === 'left') return null;
		if (kind === 'silent') return { silent: true, title: 'Quiet one' };
		if (kind === 'late' && loaded.filter((url) => url === args[0]).length === 1) return { error: 'YouTube did not send the transcript.' };
		return kind === 'broken' ? { error: 'YouTube answered with 429.' } : { title: 'V', url: args[0], content: 'text' };
	},
	host: (message) => {
		if (old) return [{ v: undefined, ok: true, path: message.save && sent.push(message) }];
		if (message.undo) {
			sent.push(message);
			const why = undoFails[message.undo];
			return [{ ok: !why, message: why ?? 'V.md' }];
		}
		if (message.find) return [{ ok: true, known: videos[message.find.split('=')[1]] === 'known' ? '/x/K.md' : '' }];
		if (saveFails) return [{ ok: false, message: 'There is no folder /x' }];
		sent.push(message);
		return [{ ok: true, message: 'V.md', path: `/x/My list/${sent.length}.md`, ...(sent.length === 1 && { made: ['/x/My list'] }) }];
	},
});
mock.timers.enable({ apis: ['setTimeout', 'Date'] });
await import('../extension/background.js');

const { badge } = chrome;
let id = 0;
beforeEach(() => { [videos, sent, loaded, saveFails, complete, undoFails, old] = [[], [], [], false, true, {}, false]; id++; });
const undo = () => chrome.contextMenus.onClicked.fire({ menuItemId: 'undo' }, { id, url: 'https://www.youtube.com/playlist?list=PL1' });
const click = () => chrome.action.onClicked.fire({ id, url: 'https://www.youtube.com/playlist?list=PL1' });

test('each new video becomes a note in the folder of the playlist, the others are named', async () => {
	videos = ['new', 'known', 'silent', 'new', 'new'];
	await click();
	assert.equal(badge.text, 'OK');
	assert.match(badge.title, /Saved: 3 notes from "My list", 5 videos\nAlready saved: 1\nNo transcript: 1: Quiet one\nTo undo, right-click/);
	assert.ok(sent.every((m) => m.into.join() === 'My list'));
	assert.ok(!loaded.includes(urlOf(1)), 'a video with a note is not loaded');
	mock.timers.tick(1000);
	sent = [];
	await undo();
	assert.deepEqual(sent.map((m) => [m.undo, m.into]), [1, 2, 3].map((n) => [`/x/My list/${n}.md`, ['My list']]));
	assert.ok(sent.every((m) => m.made.join() === '/x/My list'));
	assert.match(badge.title, /Moved to the trash: 3 notes/);
});

test('nothing new', async () => {
	videos = ['known', 'known'];
	await click();
	assert.equal(badge.text, '=');
	assert.match(badge.title, /Nothing new saved.*\nAlready saved: 2/);
	mock.timers.tick(1000);
	await click();
	assert.equal(sent.length, 0);
});

test('stops asking when YouTube blocks, and says so', async () => {
	videos = ['new', ...Array(40).fill('broken')];
	await click();
	assert.equal(badge.text, 'OK');
	assert.equal(badge.color, '#c00000');
	assert.match(badge.title, /Stopped early: YouTube wants a break.*429/);
	assert.ok(loaded.length < 7, `${loaded.length} videos loaded`);
});

test('a single broken video does not stop the rest', async () => {
	videos = ['new', 'broken', 'new', 'broken', 'new'];
	complete = false;
	await click();
	assert.equal(sent.length, 3);
	assert.match(badge.title, /Not loaded: 2: .*v=1/);
	assert.match(badge.title, /did not send the whole list/);
});

test('a video that did not come gets a second try, but only one', async () => {
	videos = ['new', 'late', 'new', 'broken', 'new', 'late'];
	await click();
	assert.equal(sent.length, 5);
	assert.match(badge.title, /Saved: 5 notes from "My list", 6 videos\nNot loaded: 1: .*v=3 /);
	assert.equal(loaded.length, 9);
});

test('a block during the second tries leaves the list finished', async () => {
	videos = ['broken', 'new', 'new', 'broken', 'new', 'new', 'broken', 'new', 'new', 'broken', 'new', 'new'];
	const all = await clipPlaylist(id, () => {});
	assert.deepEqual([all.saved.length, all.failed.length, all.stopped, all.busy], [8, 4, '', false]);
	assert.equal(loaded.length, 15);
});

test('without a folder nothing is loaded in vain', async () => {
	videos = Array(20).fill('new');
	saveFails = true;
	await click();
	assert.equal(badge.text, '!');
	assert.match(badge.title, /Not saved: There is no folder/);
	assert.ok(loaded.length <= 2);
});

test('leaving the page keeps what is saved', async () => {
	videos = ['new', 'new', 'new', 'new', 'left', 'left', 'new'];
	await click();
	assert.equal(sent.length, 4);
	assert.match(badge.title, /Stopped early: You left the page/);
});

test('only a block by YouTube counts as one', async () => {
	videos = ['new', 'new', 'left', 'left'];
	const left = await clipPlaylist(id, () => {});
	assert.match(left.stopped, /You left the page/);
	assert.equal(left.busy, false);
	videos = ['new', 'new', ...Array(9).fill('broken')];
	assert.equal((await clipPlaylist(id, () => {})).busy, true);
});

test('the popup hands a playlist over', async () => {
	videos = ['new'];
	const message = { playlist: { id, url: 'https://www.youtube.com/playlist?list=PL1' } };
	await chrome.runtime.onMessage.fire(message, { url: 'https://a.com/' });
	await chrome.runtime.onMessage.fire(message, { url: chrome.runtime.getURL('popup.html') });
	await new Promise(setImmediate);
	assert.equal(sent.length, 1);
});

test('a note that is gone does not stop the undo of the others, a failure can be tried again', async () => {
	videos = Array(4).fill('new');
	await click();
	mock.timers.tick(1000);
	undoFails = { '/x/My list/2.md': 'The note is no longer there: 2.md', '/x/My list/3.md': 'The trash is full' };
	sent = [];
	await undo();
	assert.equal(sent.length, 4);
	assert.equal(badge.text, '!');
	assert.match(badge.title, /Not undone: 1 note\. The trash is full\nMoved to the trash: 2 notes\. Not found: 1$/);
	mock.timers.tick(1000);
	undoFails = {};
	sent = [];
	await undo();
	assert.deepEqual(sent.map((m) => m.undo), ['/x/My list/3.md']);
	assert.equal(badge.text, '↶');
});

test('an old host stops everything before the first note', async () => {
	videos = Array(5).fill('new');
	old = true;
	chrome.setups.length = 0;
	await click();
	assert.equal(badge.text, '!');
	assert.match(badge.title, /too old for this extension/);
	assert.deepEqual([sent, loaded], [[], []]);
	assert.equal(chrome.setups.length, 1);
});

test('what is done so far is on record only while it runs', async () => {
	videos = ['new', 'new'];
	const seen = [];
	const { set } = chrome.storage.session;
	chrome.storage.session.set = (more) => { seen.push(more[id]); return set(more); };
	await click();
	chrome.storage.session.set = set;
	assert.deepEqual(seen.filter(Boolean), [{ done: 0, total: 0 }, { done: 1, total: 2 }, { done: 2, total: 2 }]);
	assert.deepEqual(Object.keys(chrome.session), ['undo']);
});

test('a list that breaks off keeps the videos known by then', async (t) => {
	const part = (id) => [{ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } }, { continuationCommand: { token: `after ${id}` } }];
	const page = `<script>ytcfg.set({"INNERTUBE_CONTEXT":{"client":{}}});</script><script>var ytInitialData = ${JSON.stringify({ contents: { itemSectionRenderer: part('a') } })};</script>`;
	for (const last of [() => Promise.reject(new TypeError('Failed to fetch')), () => new Response('<html>'), () => new Response('', { status: 503 })]) {
		const answers = [() => new Response(page), () => Response.json({ appendContinuationItemsAction: part('b') }), last];
		t.mock.method(globalThis, 'fetch', async () => answers.shift()());
		const { urls, complete } = await readPlaylist('https://www.youtube.com/playlist?list=PL1');
		assert.deepEqual([urls, complete, answers.length], [[urlOf('a'), urlOf('b')], false, 0]);
	}
});
