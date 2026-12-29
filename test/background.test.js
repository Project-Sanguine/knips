// What a click, and a second click, on the icon does.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { browser } from './browser.js';

let known, sent, fails;
globalThis.chrome = browser({
	run: () => ({ v: 1 }),
	// Left behind by a script that the browser stopped.
	session: { 77: { done: 2, total: 9 }, import: [5, 6] },
	host: (message) => {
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
await chrome.storage.local.set({ preview: true });
await import('../extension/background.js');
await new Promise(setImmediate);

const { badge } = chrome;
const atStart = { ...badge };
let id = 0;
beforeEach(() => { known = false; sent = []; fails = undefined; id++; });
const click = (url = 'https://a.com/1') => chrome.action.onClicked.fire({ id, url });

test('a second click takes the note back, a double click does not', async () => {
	await Promise.all([click(), click()]);
	assert.equal(badge.text, 'OK');
	mock.timers.tick(300);
	await click();
	assert.deepEqual(sent, ['save']);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'undo']);
	assert.match(badge.title, /Moved to the trash: T\.md/);
	mock.timers.tick(1000);
	await click();
	assert.deepEqual(sent, ['save', 'undo', 'save']);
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
	assert.deepEqual(chrome.session, {});
});

test('after a reload a click does not undo, after a new address of the same page it does', async () => {
	for (const reload of [true, false]) {
		sent = [];
		await click();
		mock.timers.tick(1000);
		await chrome.change(id, reload);
		await click();
		assert.deepEqual(sent, ['save', reload ? 'save' : 'undo']);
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
