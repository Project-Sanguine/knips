// What is sent to the stores, against made-up answers. No request leaves the computer.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from '../tools/manifests.mjs';
import { run } from '../tools/stores.mjs';

const manifest = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url)));
const { version } = manifest;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-stores-'));
for (const name of ['chrome', 'firefox', 'source']) fs.writeFileSync(path.join(folder, `knips-${name}-${version}.zip`), name);
process.on('exit', () => fs.rmSync(folder, { recursive: true }));

let sent, said, answers;
globalThis.fetch = async (url, { method = 'GET', headers, body }) => {
	const address = decodeURIComponent(url).replace(/^https:\/\/(chromewebstore\.googleapis\.com|addons\.mozilla\.org\/api\/v5\/addons)/, '').replace(/\{.*?\}/, 'ID');
	sent.push({ what: `${method} ${address}`, headers, body });
	const next = answers[`${method} ${address}`];
	const answer = Array.isArray(next) ? next.shift() : next;
	assert.ok(answer !== undefined, `nobody expected ${method} ${address}`);
	return typeof answer === 'number' ? new Response('no', { status: answer }) : Response.json(answer);
};
for (const name of ['log', 'error']) mock.method(console, name, (text) => said.push(text));
mock.method(globalThis, 'setTimeout', (then) => queueMicrotask(then));
beforeEach(() => {
	sent = []; said = [];
	Object.assign(process.env, { CHROME_TOKEN: 'token', CHROME_PUBLISHER: 'P', CHROME_ITEM: 'I', AMO_KEY: 'user:1:2', AMO_SECRET: 'the secret' });
});
const requests = () => sent.map(({ what }) => what);
const [item, addon] = ['/v2/publishers/P/items/I', '/addon/ID/'];
const revision = (state, crxVersion) => ({ state, distributionChannels: [{ deployPercentage: 100, crxVersion }] });

test('Chrome gets the package and is asked to publish it', async () => {
	answers = {
		[`GET ${item}:fetchStatus`]: [{ publishedItemRevisionStatus: revision('PUBLISHED', '1.0.0') }, { lastAsyncUploadState: 'IN_PROGRESS' }, { lastAsyncUploadState: 'SUCCEEDED' }],
		[`POST /upload${item}:upload`]: { uploadState: 'IN_PROGRESS' },
		[`POST ${item}:publish`]: { state: 'PENDING_REVIEW', warningInfo: { warnings: [{ reason: 'SLOW', description: 'it takes longer' }] } },
	};
	assert.equal(await run('submit', 'chrome', folder), true);
	assert.deepEqual(requests().filter((it) => it.startsWith('POST')), [`POST /upload${item}:upload`, `POST ${item}:publish`]);
	assert.equal(String(sent[1].body), 'chrome');
	assert.equal(sent[1].headers.authorization, 'Bearer token');
	assert.deepEqual(said, [`chrome: ${version} PENDING_REVIEW\nwarning: SLOW it takes longer`]);
});

test('what Chrome still reviews or refuses is not published over', async () => {
	answers = { [`GET ${item}:fetchStatus`]: { submittedItemRevisionStatus: revision('PENDING_REVIEW', '1.0.0') } };
	assert.equal(await run('submit', 'chrome', folder), false);
	assert.match(said[0], /still has 1\.0\.0 PENDING_REVIEW/);
	answers = { [`GET ${item}:fetchStatus`]: { publishedItemRevisionStatus: revision('PUBLISHED', version) } };
	assert.equal(await run('submit', 'chrome', folder), true);
	answers = { [`GET ${item}:fetchStatus`]: {}, [`POST /upload${item}:upload`]: { uploadState: 'FAILED' } };
	assert.equal(await run('submit', 'chrome', folder), false);
	assert.ok(!requests().some((it) => it.endsWith(':publish')));
});

test('Firefox gets package and source together, signed for a few minutes', async () => {
	answers = {
		[`GET ${addon}versions/${version}/`]: 404,
		'POST /upload/': { uuid: 'U' },
		'GET /upload/U/': [{ processed: false }, { processed: true, valid: true }],
		[`POST ${addon}versions/`]: { id: 7, file: { status: 'unreviewed' } },
		[`PATCH ${addon}versions/7/`]: {},
	};
	assert.equal(await run('submit', 'firefox', folder), true);
	assert.deepEqual(said, [`firefox: ${version} unreviewed`]);
	const [upload, made] = sent.filter(({ what }) => what.startsWith('POST')).map(({ body }) => body);
	assert.deepEqual([await upload.get('upload').text(), upload.get('channel')], ['firefox', 'listed']);
	assert.deepEqual([made.get('upload'), await made.get('source').text(), made.get('source').name], ['U', 'source', `knips-source-${version}.zip`]);
	const [head, claims, signature] = sent[0].headers.authorization.replace(/^JWT /, '').split('.');
	assert.equal(signature, createHmac('sha256', 'the secret').update(`${head}.${claims}`).digest('base64url'));
	const { iss, iat, exp } = JSON.parse(Buffer.from(claims, 'base64url'));
	assert.ok(iss === 'user:1:2' && exp - iat <= 300);
});

test('a package that Firefox refuses becomes no version, and one that is there is not sent again', async () => {
	answers = { [`GET ${addon}versions/${version}/`]: 404, 'POST /upload/': { uuid: 'U' }, 'GET /upload/U/': { processed: true, valid: false, validation: { messages: [{ message: 'bad' }] } } };
	assert.equal(await run('submit', 'firefox', folder), false);
	assert.match(said[0], /did not take the package: .*bad/);
	sent = [];
	answers = { [`GET ${addon}versions/${version}/`]: { file: { status: 'public' } } };
	assert.equal(await run('submit', 'firefox', folder), true);
	assert.equal(sent.length, 1);
});

test('only texts that are different go to Firefox, and they fit', async () => {
	const { name, description: summary } = manifestFor('firefox', manifest);
	assert.ok(name.length <= 50 && summary.length <= 250);
	answers = { [`GET ${addon}`]: { name: { 'en-US': name }, summary: { 'en-US': summary }, description: { 'en-US': 'old' } }, [`PATCH ${addon}`]: {} };
	assert.equal(await run('listing'), true);
	assert.deepEqual(said, ['firefox: changed: description']);
	const { description, ...rest } = JSON.parse(sent[1].body);
	assert.deepEqual(rest, {});
	assert.equal(description['en-US'], fs.readFileSync(new URL('../docs/store-firefox.txt', import.meta.url), 'utf8').trim());
	assert.match(description['en-US'], /Obsidian/);
	assert.doesNotMatch(description['en-US'], /directly|many links|playlist|bookmark/i, 'not in the package for Firefox');
});

test('one store without access does not hide the other, and nothing secret is said', async () => {
	delete process.env.CHROME_TOKEN;
	answers = { [`GET ${addon}`]: { status: 'nominated', current_version: null, latest_listed_version: { version, file: { status: 'unreviewed' } } } };
	assert.equal(await run('status'), true);
	assert.deepEqual(said, ['chrome: no access set up', `firefox: add-on: nominated, current: nothing, newest: ${version} unreviewed`]);
	answers = { [`GET ${addon}`]: 401 };
	assert.equal(await run('submit', 'chrome', folder), false);
	assert.equal(await run('status'), false);
	assert.doesNotMatch(said.join(), /the secret|JWT/);
	await assert.rejects(run('ready'), /Usage/);
});
