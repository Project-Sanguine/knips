// The setup page: what it says in each state, and that a folder is only taken if the host took it.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { browser } from './browser.js';

const NO_FOLDER = { ok: false, message: 'There is no folder', version: '1.9.0', vaults: ['/v/<b>Notes</b>'] };
let answer;
const { document, Event } = parseHTML(fs.readFileSync(new URL('../extension/setup.html', import.meta.url), 'utf8'));
Object.defineProperty(document, 'visibilityState', { value: 'visible' });
globalThis.document = document;
globalThis.chrome = browser({ run: () => {}, host: (message) => answer(message) });
answer = () => [NO_FOLDER];
await import('../extension/setup.js');

const at = (id) => document.getElementById(id);
const wait = () => new Promise((resolve) => setTimeout(resolve, 20));
async function look(next) {
	answer = next;
	document.dispatchEvent(new Event('visibilitychange'));
	await wait();
}
beforeEach(() => look(() => [NO_FOLDER]));

test('each state of the host program has its own words', async () => {
	for (const [reply, words] of [
		['Specified native messaging host not found.', 'Missing'],
		['Access to the specified native messaging host is forbidden.', 'Not allowed'],
		[[{ v: 0, ok: false, message: '' }], 'Too old'],
		['Native host has exited.', 'Not working'],
	]) {
		await look(() => reply);
		assert.equal(at('host').textContent, words);
		assert.equal(at('install').hidden, false);
		assert.equal(at('choose').hidden, true);
		assert.doesNotMatch(at('why').textContent, /setup page/);
		assert.equal(at('head').textContent, 'Set up knips');
		assert.equal(at('knips').getAttribute('src'), words === 'Missing' ? 'art/sleep.png' : 'art/mistake.png');
	}
	await look(() => [NO_FOLDER]);
	assert.equal(at('host').textContent, 'Found, version 1.9.0');
	assert.equal(at('install').hidden, true);
});

test('a vault is offered as text, and one click chooses it', async () => {
	const button = document.querySelector('#vaults button');
	assert.equal(button.textContent, '/v/<b>Notes</b>/Clippings');
	let path;
	answer = (message) => {
		path = message.setup ?? path;
		return [{ ...NO_FOLDER, ok: true, message: '', path }];
	};
	button.dispatchEvent(new Event('click'));
	await wait();
	assert.equal(at('path').textContent, '/v/<b>Notes</b>/Clippings');
	assert.match(at('summary').textContent, /knips is ready/);
	assert.equal(at('head').textContent, 'ready to operate.');
	assert.equal(at('knips').getAttribute('src'), 'art/celebrate.png');
	assert.equal(document.querySelectorAll('#vaults button').length, 0);
});

test('a refused folder shows why, and nothing is ready', async () => {
	answer = (message) => [message.setup ? { ok: false, message: 'There is no folder /x' } : NO_FOLDER];
	at('input').value = '/x/y';
	document.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
	await wait();
	assert.equal(at('problem').textContent, 'Not saved: There is no folder /x');
	assert.equal(at('try').textContent, 'After steps 1 and 2');
});

test('the pictures are there, small, and only decoration', () => {
	const sizes = ['celebrate', 'cut', 'extract', 'mistake', 'proud', 'sleep'].map((name) => fs.statSync(new URL(`../extension/art/${name}.png`, import.meta.url)).size);
	assert.ok(sizes.reduce((a, b) => a + b) < 40_000);
	assert.equal(at('knips').getAttribute('alt'), '');
});
