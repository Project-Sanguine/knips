import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bundle, target } from '../tools/bundle.mjs';
import { changes, parts } from '../tools/port.mjs';

test('the host carries the installed version of the original', async () => {
	assert.deepEqual(await changes(), [], 'Carry the changes over, then run node tools/port.mjs --accept');
	for (const part of parts()) assert.ok(fs.existsSync(part), `${part} is missing`);
});

test('clip.js is built from the installed version and the current source', async () => {
	assert.ok((await bundle()).text === fs.readFileSync(target, 'utf8'), 'run npm run build');
});
