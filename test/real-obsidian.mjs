// The package for Chrome's store with the real Obsidian, from the click to the file in the vault:
//   KNIPS_PACKAGE=FOLDER node --test test/real-obsidian.mjs
// Made for the throwaway Macs of GitHub (.github/workflows/macos.yml). It replaces the settings of Obsidian and the
// clipboard, so it refuses to run anywhere else.
import { after, afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ARTICLE, badge, click, extension, html, open, run, sleep, start, stop, until } from './chromium.js';

if (process.env.CI !== 'true' || process.platform !== 'darwin') throw new Error('This test replaces the settings of Obsidian. It only runs on a throwaway Mac.');

const options = { timeout: 90_000 };
const folder = fs.realpathSync(process.env.KNIPS_PACKAGE);
const pictures = path.resolve('build/macos');
// Not in Documents: there macOS would ask whether Obsidian may read it.
const vault = path.join(os.homedir(), 'knips-vault');

const command = (...all) => {
	const { status, stdout, stderr } = spawnSync(all[0], all.slice(1), { encoding: 'utf8', timeout: 30_000 });
	assert.equal(status, 0, `${all.join(' ')}: ${stderr}`);
	return stdout;
};
const running = () => spawnSync('pgrep', ['-x', 'Obsidian']).status === 0;

before(async () => {
	fs.mkdirSync(pictures, { recursive: true });
	fs.mkdirSync(path.join(vault, '.obsidian'), { recursive: true });
	const settings = path.join(os.homedir(), 'Library/Application Support/obsidian');
	fs.mkdirSync(settings, { recursive: true });
	fs.writeFileSync(path.join(settings, 'obsidian.json'), JSON.stringify({ updateDisabled: true, vaults: { aaaaaaaaaaaaaaaa: { path: vault, ts: Date.now(), open: true } } }));
	// By its path: right after the installation macOS may not know the name yet.
	command('open', '/Applications/Obsidian.app');
	await until(() => fs.existsSync(path.join(vault, '.obsidian/workspace.json')), 'Obsidian with the vault', 60_000);

	// The question "Open Obsidian?" belongs to the browser and is answered beforehand. Without a key the browser takes the id from the folder.
	const id = [...createHash('sha256').update(folder).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
	await start(folder, undefined, { window: true, prefs: { protocol_handler: { allowed_origin_protocol_pairs: { [`chrome-extension://${id}`]: { obsidian: true } } } } });
	assert.equal(extension, id);
	await run('chrome.storage.local.set({ direct: false })'); // The answer to the question after the installation.
}, { timeout: 120_000 });
let count = 0;
// Shows a question of macOS that nobody answered.
afterEach(() => { spawnSync('screencapture', ['-x', path.join(pictures, `${++count}.png`)], { timeout: 10_000 }); });
after(stop);

/** Clicks on a page and returns the note that Obsidian wrote. */
async function clip(address, page, name) {
	const file = path.join(vault, name);
	assert.ok(!fs.existsSync(file));
	const tab = await open(address, () => html(page));
	await click(tab);
	assert.match(await badge(tab, /^→$/), /^Handed to Obsidian: /);
	// Obsidian makes the file first and then fills it, so its size has to stay the same for a moment.
	let size = 0;
	return until(async () => {
		const before = size;
		size = fs.existsSync(file) ? fs.statSync(file).size : 0;
		if (size && size === before) return fs.readFileSync(file, 'utf8');
		await sleep(500);
	}, name, 30_000).catch((error) => {
		throw new Error(`${error.message}. In the vault: ${fs.readdirSync(vault, { recursive: true }).filter((it) => it.endsWith('.md')).join(', ') || 'nothing'}`);
	});
}
const article = (title, words = '') => ARTICLE.replaceAll('Hello', title).replace('</article>', `${words}<p>The last words: ä 漢 😀</p></article>`);
const complete = (text, title, address) => {
	assert.ok(text.startsWith(`---\ntitle: "${title}"\nsource: "${address}"\n`), text.slice(0, 200));
	assert.match(text, /Some words here, and more\./);
	assert.ok(text.trimEnd().endsWith('The last words: ä 漢 😀'), text.slice(-200));
};

test('a click makes a note, and Obsidian can read the clipboard', options, async () => {
	complete(await clip('https://a.test/one', article('One'), 'Clippings/One.md'), 'One', 'https://a.test/one');
});

test('a long page arrives whole', options, async () => {
	const text = await clip('https://a.test/long', article('Long', `<p>${'Many words. '.repeat(100_000)}</p>`), 'Clippings/Long.md');
	complete(text, 'Long', 'https://a.test/long');
	assert.equal(text.match(/Many words\./g).length, 100_000);
});

test('names and folders with other letters', options, async () => {
	await run(`chrome.storage.local.set({ vault: 'knips-vault', folder: 'Später lesen/漢字', tags: ['clippings'] })`);
	complete(await clip('https://a.test/letters', article('Bücher 😀 & 漢'), 'Später lesen/漢字/Bücher 😀 & 漢.md'), 'Bücher 😀 & 漢', 'https://a.test/letters');
	// The same letters, written in two parts. The Mac takes both for one folder, but Obsidian must too.
	await run(`chrome.storage.local.set({ folder: 'Spa\\u0308ter lesen/漢字' })`);
	complete(await clip('https://a.test/parts', article('Parts'), 'Später lesen/漢字/Parts.md'), 'Parts', 'https://a.test/parts');
	assert.deepEqual(fs.readdirSync(vault).filter((name) => /lesen/.test(name)).length, 1);
	await run(`chrome.storage.local.remove(['vault', 'folder', 'tags'])`);
});

test('a click starts Obsidian if it is closed', options, async () => {
	command('pkill', '-x', 'Obsidian');
	await until(() => !running(), 'the end of Obsidian', 20_000);
	await sleep(1000);
	complete(await clip('https://a.test/closed', article('Closed'), 'Clippings/Closed.md'), 'Closed', 'https://a.test/closed');
	assert.ok(running());
});
