// What a click, and a second click, on the icon does.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser.js';

let known, sent, fails, untitled;
const given = [];
globalThis.chrome = browser({
	run: (file, args) => { if (args) given.push(args); return { v: 1 }; },
	// Left behind by a script that the browser stopped.
	session: { 77: { done: 2, total: 9 }, import: [5, 6], draft: { fresh: '', mine: [] } },
	host: (message) => {
		if (message.save === false) return [fails ?? { ok: false, message: 'T.md', known: '/x/T.md', title: untitled ? undefined : 'T: 1', text: 'the text' }];
		sent.push(message.undo ? 'undo' : message.again ? 'again' : 'save');
		if (fails) return fails;
		if (message.undo) return [{ ok: true, message: 'T.md' }];
		if (known && !message.again) return [{ ok: false, message: 'T.md', known: '/x/T.md' }];
		return [{ ok: true, message: 'T.md', path: '/x/T.md' }];
	},
});
const closed = [];
let access = true;
chrome.tabs.remove = async (tab) => void closed.push(tab);
chrome.permissions.remove = async () => { access = false; };
mock.timers.enable({ apis: ['setTimeout', 'Date'] });
chrome.badge.text = '2';
await chrome.storage.local.set({ preview: true, seen: true });
await import('../extension/background.js');
await new Promise(setImmediate);

const { badge } = chrome;
const atStart = { ...badge };
let id = 0;
beforeEach(() => { known = false; sent = []; fails = undefined; id++; });
const click = (url = 'https://a.com/1') => chrome.action.onClicked.fire({ id, url });
const undo = () => chrome.contextMenus.onClicked.fire({ menuItemId: 'undo' }, { id, url: 'https://a.com/1' });

test('a second click takes nothing back, only the menu does', async () => {
	await Promise.all([click(), click()]);
	assert.equal(badge.text, 'OK');
	mock.timers.tick(300);
	await click();
	assert.deepEqual(sent, ['save']);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save']);
	assert.equal(badge.text, '=');
	assert.match(badge.title, /^Already saved: T\.md\nClick again to save another copy/);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'again']);
	// Long after the badge is gone.
	mock.timers.tick(60_000);
	await undo();
	assert.deepEqual(sent, ['save', 'again', 'undo']);
	assert.equal(badge.text, '↶');
	assert.match(badge.title, /Moved to the trash: T\.md/);
	await undo();
	assert.equal(sent.length, 3, 'only once');
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'again', 'undo', 'save']);
});

test('once the badge is gone, a click saves again', async () => {
	await click();
	mock.timers.tick(5000);
	assert.equal(badge.text, '');
	assert.match(badge.title, /Last saved: T\.md/);
	await click();
	assert.deepEqual(sent, ['save', 'save']);
});

test('on another page the click means that page', async () => {
	await click();
	mock.timers.tick(1000);
	await click('https://a.com/2');
	assert.deepEqual(sent, ['save', 'save']);
});

test('a page that is already saved needs a second click', async () => {
	known = true;
	await click();
	assert.equal(badge.text, '=');
	assert.match(badge.title, /Already saved: T\.md/);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'again']);
	assert.equal(badge.text, 'OK');
});

test('at its start the script turns preview mode on again and marks a playlist it did not finish', () => {
	assert.equal(atStart.popup, 'popup.html');
	assert.equal(atStart.text, '!');
	assert.match(atStart.title, /Interrupted after 2 of 9 videos\. Click again/);
	// The note of the preview is not a playlist.
	assert.deepEqual([chrome.session.draft, chrome.session[77]], [{ fresh: '', mine: [] }, undefined]);
});

test('after a reload a click saves again, after a new address of the same page it says what is there', async () => {
	for (const reload of [true, false]) {
		sent = [];
		await click();
		mock.timers.tick(1000);
		await chrome.change(id, reload);
		await click();
		assert.deepEqual(sent, reload ? ['save', 'save'] : ['save']);
		id++;
	}
});

test('only what the setup page can help with opens it', async () => {
	chrome.setups.length = 0;
	fails = [{ ok: false, message: 'There is no folder /x' }];
	await click();
	assert.equal(badge.text, '!');
	assert.equal(chrome.setups.length, 0);
	mock.timers.tick(1000);
	fails = 'Specified native messaging host not found.';
	await click();
	assert.equal(badge.text, '!');
	assert.match(badge.title, /Not saved: The host program is missing/);
	assert.equal(chrome.setups.length, 1);
	await chrome.runtime.onInstalled.fire({ reason: 'update' });
	assert.equal(chrome.setups.length, 1);
	await chrome.runtime.onInstalled.fire({ reason: 'install' });
	assert.equal(chrome.setups.length, 2);
});

test('a note of the preview that cannot be saved shows on the icon, because the preview may be closed by then', async () => {
	const write = () => new Promise((answer) => {
		chrome.runtime.onMessage.fire({ write: { tabId: id, note: { title: 'T', text: 'text', url: 'https://a.com/1' } } }, { url: chrome.runtime.getURL('popup.html') }, answer);
	});
	fails = [{ ok: false, message: 'The disk is full' }];
	assert.match((await write()).error.message, /The disk is full/);
	assert.equal(badge.text, '!');
	assert.match(badge.title, /^Not saved: The disk is full/);
	fails = undefined;
	assert.equal((await write()).path, '/x/T.md');
	assert.equal(badge.text, 'OK');
	assert.match(badge.title, /^Saved: T\.md\nTo undo/);
});

test('what a crashed import page left behind is cleaned up', () => {
	assert.deepEqual(closed, [5, 6]);
	assert.equal(access, false);
	assert.equal(chrome.session.import, undefined);
});

test('the menu opens the import page and leaves the preview as it is', async () => {
	const opened = [];
	chrome.tabs.create = async ({ url }) => opened.push(url);
	await chrome.contextMenus.onClicked.fire({ menuItemId: 'import' });
	assert.deepEqual(opened, ['import.html']);
	assert.equal(badge.popup, 'popup.html');
	await chrome.contextMenus.onClicked.fire({ menuItemId: 'preview', checked: false });
	assert.equal(badge.popup, '');
	assert.equal(opened.length, 1);
});

test('the entries are in the menus of the icon and of the page', async () => {
	await chrome.runtime.onInstalled.fire({ reason: 'update' });
	const where = Object.fromEntries(chrome.entries.map((it) => [it.id, it.contexts.join()]));
	assert.deepEqual(where, { preview: 'action', undo: 'action', copy: 'action,page,selection', download: 'action,page,selection' });
});

test('the menu copies and downloads without saving, also what is saved already', async () => {
	const menu = (menuItemId, tab) => chrome.contextMenus.onClicked.fire({ menuItemId }, tab);
	const tab = { id, url: 'https://a.com/1' };
	await click();
	await menu('copy', tab);
	assert.equal(badge.text, 'OK');
	assert.equal(badge.title, 'Copied: T: 1');
	await menu('download', tab);
	assert.match(badge.title, /downloads of your browser: T: 1/);
	assert.deepEqual(given.splice(0), [['the text'], ['T 1.md', 'the text']]);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'save'], 'the click after it takes nothing back');
	await menu('copy', { id, url: 'https://www.youtube.com/playlist?list=x' });
	assert.match(badge.title, /^Not copied: This page is a playlist/);
	assert.match(chrome.entries.find((entry) => entry.id === 'undo').title, /^Undo: move T\.md to the trash$/);
	await undo();
	assert.equal(sent.at(-1), 'undo', 'the offer is still there');
	assert.equal(chrome.entries.find((entry) => entry.id === 'undo').visible, false);
	await chrome.contextMenus.onClicked.fire({ menuItemId: 'copy', selectionText: 'some', frameId: 3 }, tab);
	assert.match(badge.title, /^Not copied: knips cannot read text/);
	untitled = true;
	await menu('download', tab);
	assert.deepEqual(given.splice(0), [['Untitled.md', 'the text']]);
	untitled = false;
	await menu('copy', undefined);
	await menu('copy', { id: -1 });
	assert.deepEqual(given, []);
});
