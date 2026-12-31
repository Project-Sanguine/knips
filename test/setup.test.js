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

test('both pages have the same fields for the look of the notes', () => {
	const [here, there] = ['setup', 'options'].map((name) => /<section id="note">[^]*?<\/section>/.exec(fs.readFileSync(new URL(`../extension/${name}.html`, import.meta.url), 'utf8'))[0]);
	assert.equal(here, there);
});

test('a new look goes to the host, only what changed, and typing survives a check', async () => {
	const settings = { ok: true, message: '', path: '/v', title: '{{title}}', tags: ['web'], text: 'a\r\n{{content}}\r\n' };
	const sent = [];
	const host = (message) => {
		if (message.look) sent.push(message);
		return [message.look ? { ok: true, message: '', title: 'T', text: 'x' } : settings];
	};
	await look(host);
	assert.equal(at('look').hidden, false);
	assert.deepEqual([at('name').value, at('tags').value], ['{{title}}', 'web']);
	at('template').value = 'a\n{{content}}\n'; // As a browser gives it back.
	at('name').value = '{{date}}';
	await look(host);
	assert.equal(at('name').value, '{{date}}');
	at('look').dispatchEvent(new Event('submit', { cancelable: true }));
	await wait();
	assert.deepEqual(sent.at(-1).look, { name: '{{date}}', was: settings.text });
	assert.equal(sent.at(-1).save, true);
	assert.equal(at('status').textContent, 'Saved.');
	assert.ok(sent.slice(0, -1).every(({ save }) => !save));
	at('tags').value = 'two words';
	const count = sent.length;
	at('look').dispatchEvent(new Event('submit', { cancelable: true }));
	await wait();
	assert.match(at('tags-problem').textContent, /two words/);
	assert.equal(sent.filter(({ save }) => save).length, 1);
	assert.ok(sent.length >= count);
	await look(() => [{ ok: true, message: 'The template is missing', path: '/v' }]);
	assert.deepEqual([at('look').hidden, at('summary').textContent, at('try').textContent], [true, 'The template is missing', 'Not ready']);
});

test('the pictures are there, small, and only decoration', () => {
	const sizes = ['celebrate', 'cut', 'extract', 'mistake', 'proud', 'sleep'].map((name) => fs.statSync(new URL(`../extension/art/${name}.png`, import.meta.url)).size);
	assert.ok(sizes.reduce((a, b) => a + b) < 40_000);
	assert.equal(at('knips').getAttribute('alt'), '');
});
