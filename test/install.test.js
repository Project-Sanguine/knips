// Installs, updates and removes a release package in a home folder made for the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from '../tools/manifests.mjs';

const root = path.resolve(import.meta.dirname, '..');

test('installs for the browsers that are there, updates, and removes all but the settings', () => {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-install-'));
	try {
		const [home, box] = [path.join(temp, 'my home'), path.join(temp, 'package')];
		for (const dir of ['.config/chromium', '.config/google-chrome', '.config/mozilla', '.config/knips']) fs.mkdirSync(path.join(home, dir), { recursive: true });
		fs.writeFileSync(path.join(home, '.config/knips/config'), 'folder = ~/Notes\n');
		fs.mkdirSync(box);
		fs.copyFileSync(path.join(root, 'install.sh'), path.join(box, 'install.sh'));
		fs.copyFileSync(path.join(root, 'build/knips-host'), path.join(box, 'knips-host'));
		fs.cpSync(path.join(root, 'extension'), path.join(box, 'extension'), { recursive: true });
		const run = (args = [], env = { HOME: home }) => spawnSync('bash', [path.join(box, 'install.sh'), ...args], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
		const read = (file) => JSON.parse(fs.readFileSync(path.join(home, file)));
		const share = path.join(home, '.local/share/knips');

		assert.equal(run().status, 0);
		const chrome = read('.config/chromium/NativeMessagingHosts/knips.json');
		assert.deepEqual(read('.config/google-chrome/NativeMessagingHosts/knips.json'), chrome);
		assert.equal(chrome.path, path.join(share, 'knips-host'));
		assert.match(chrome.allowed_origins[0], /^chrome-extension:\/\/[a-p]{32}\/$/);
		const { version, key, ...rest } = read('.local/share/knips/extension/manifest.json');
		const firefox = manifestFor('firefox', { version, key, ...rest });
		assert.deepEqual(read('.mozilla/native-messaging-hosts/knips.json').allowed_extensions, [firefox.browser_specific_settings.gecko.id]);
		assert.equal(spawnSync(chrome.path, ['--version'], { encoding: 'utf8' }).stdout, `${version}\n`);
		assert.ok(!fs.existsSync(path.join(home, '.config/vivaldi')));

		// An update replaces the extension as a whole.
		fs.writeFileSync(path.join(share, 'extension/old.js'), '');
		assert.equal(run().status, 0);
		assert.ok(!fs.existsSync(path.join(share, 'extension/old.js')));
		// A program that does not run here replaces nothing.
		fs.writeFileSync(path.join(box, 'knips-host'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		assert.equal(run().status, 1);
		assert.equal(spawnSync(chrome.path, ['--version'], { encoding: 'utf8' }).stdout, `${version}\n`);

		assert.equal(run(['--remove']).status, 0);
		assert.ok(!fs.existsSync(share));
		assert.deepEqual(fs.readdirSync(path.join(home, '.config/chromium/NativeMessagingHosts')), []);
		assert.equal(fs.readFileSync(path.join(home, '.config/knips/config'), 'utf8'), 'folder = ~/Notes\n');
		assert.equal(run(['--remove']).status, 0);
		assert.match(run([], { HOME: temp }).stderr, /Found no browser/);
		// Opera alone: it looks only in the folder of Chrome.
		fs.copyFileSync(path.join(root, 'build/knips-host'), path.join(box, 'knips-host'));
		const other = path.join(temp, 'opera');
		const host = path.join(other, '.config/google-chrome/NativeMessagingHosts/knips.json');
		fs.mkdirSync(path.join(other, '.config/opera'), { recursive: true });
		assert.equal(run([], { HOME: other }).status, 0);
		assert.ok(fs.existsSync(host));
		assert.equal(run(['--remove'], { HOME: other }).status, 0);
		assert.ok(!fs.existsSync(host));
		fs.rmSync(path.join(home, '.config'), { recursive: true });
		fs.copyFileSync(path.join(root, 'build/knips-host'), path.join(box, 'knips-host'));
		const { status, stdout } = run();
		assert.equal(status, 0);
		assert.match(stdout, /Firefox, but there is no extension/);
		assert.doesNotMatch(stdout, /chrome:/);
	} finally { fs.rmSync(temp, { recursive: true }); }
});
