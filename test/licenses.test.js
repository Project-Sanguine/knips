import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bundle, root } from '../tools/bundle.mjs';

test('every package in clip.js has a section in THIRD-PARTY.txt', async () => {
	const notices = fs.readFileSync(path.join(root, 'THIRD-PARTY.txt'), 'utf8');
	// The folder of the innermost node_modules, with its scope.
	const folders = (await bundle()).inputs
		.map((input) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input)?.[1])
		.filter(Boolean);
	assert.ok(folders.length, 'no packages found in the bundle');
	for (const folder of new Set(folders)) {
		const { name, version } = JSON.parse(fs.readFileSync(path.join(root, folder, 'package.json'), 'utf8'));
		assert.ok(notices.includes(`\n=== ${name} ${version}\n`), `THIRD-PARTY.txt has no section "=== ${name} ${version}"`);
	}
});
