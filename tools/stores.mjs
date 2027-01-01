// Talks to the stores: node tools/stores.mjs status | submit STORE FOLDER | listing | cancel
// STORE is chrome, firefox or both, FOLDER holds the packages of a release. "listing" sends the texts to Firefox,
// Chrome only takes them on its website. "cancel" takes a version back that Chrome has not reviewed yet.
// .github/workflows/stores.yml runs this. The access comes from the environment and is never printed.
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { manifestFor } from './manifests.mjs';

// Not from bundle.mjs, which needs the packages of npm.
const root = path.resolve(import.meta.dirname, '..');
const CHROME = 'https://chromewebstore.googleapis.com';
const FIREFOX = 'https://addons.mozilla.org/api/v5/addons';
const { version, ...common } = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json')));
const firefox = manifestFor('firefox', { version, ...common });
const addon = `/addon/${encodeURIComponent(firefox.browser_specific_settings.gecko.id)}/`;

/** Sends a request and returns the answer. With `missing` a 404 is no error. */
async function ask(url, { missing, ...request }) {
	const answer = await fetch(url, { ...request, signal: AbortSignal.timeout(300_000) });
	if (missing && answer.status === 404) return undefined;
	const text = await answer.text();
	if (!answer.ok) throw new Error(`${request.method ?? 'GET'} ${url}: ${answer.status} ${text.slice(0, 2000)}`);
	return text ? JSON.parse(text) : {};
}

/** Asks every five seconds until `done`, for ten minutes at most. */
export async function until(look, done, what) {
	for (let i = 0; i < 120; i++) {
		const now = await look();
		if (done(now)) return now;
		await new Promise((r) => setTimeout(r, 5000));
	}
	throw new Error(`${what} takes more than ten minutes. Look at "status" later.`);
}

function atChrome(action, { upload = '', ...request } = {}) {
	const { CHROME_TOKEN, CHROME_PUBLISHER, CHROME_ITEM } = process.env;
	return ask(`${CHROME}${upload}/v2/publishers/${CHROME_PUBLISHER}/items/${CHROME_ITEM}:${action}`, { ...request, headers: { authorization: `Bearer ${CHROME_TOKEN}` } });
}

function atFirefox(address, { json, ...request } = {}) {
	const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const iat = Math.floor(Date.now() / 1000);
	const text = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: process.env.AMO_KEY, jti: randomUUID(), iat, exp: iat + 240 })}`;
	const token = `${text}.${createHmac('sha256', process.env.AMO_SECRET).update(text).digest('base64url')}`;
	const headers = { authorization: `JWT ${token}`, ...json && { 'content-type': 'application/json' } };
	return ask(FIREFOX + address, { ...request, headers, ...json && { body: JSON.stringify(json) } });
}

const chromeVersion = (revision) => revision && `${revision.distributionChannels?.map((it) => it.crxVersion).join(', ')} ${revision.state}`;

const stores = {
	chrome: {
		ready: () => process.env.CHROME_TOKEN,
		async status() {
			const it = await atChrome('fetchStatus');
			return `public: ${chromeVersion(it.publishedItemRevisionStatus) ?? 'nothing'}, submitted: ${chromeVersion(it.submittedItemRevisionStatus) ?? 'nothing'}${it.warned ? ', WARNED' : ''}${it.takenDown ? ', TAKEN DOWN' : ''}`;
		},
		async submit(folder) {
			const { publishedItemRevisionStatus: published, submittedItemRevisionStatus: submitted } = await atChrome('fetchStatus');
			if (published?.distributionChannels?.some((it) => it.crxVersion === version)) return `${version} is public already`;
			// Another upload could take the place of the version in the queue.
			if (['PENDING_REVIEW', 'STAGED'].includes(submitted?.state)) throw new Error(`Chrome still has ${chromeVersion(submitted)}. Wait for it, or cancel it first.`);
			const body = fs.readFileSync(path.join(folder, `knips-chrome-${version}.zip`));
			let { uploadState: state } = await atChrome('upload', { upload: '/upload', method: 'POST', body });
			if (state === 'IN_PROGRESS') ({ lastAsyncUploadState: state } = await until(() => atChrome('fetchStatus'), (it) => it.lastAsyncUploadState !== 'IN_PROGRESS', 'The upload'));
			if (state !== 'SUCCEEDED') throw new Error(`Chrome did not take the package: ${state}`);
			const { state: now, warningInfo } = await atChrome('publish', { method: 'POST' });
			return [`${version} ${now}`, ...(warningInfo?.warnings ?? []).map((it) => `warning: ${it.reason} ${it.description}`)].join('\n');
		},
		async cancel() {
			await atChrome('cancelSubmission', { method: 'POST' });
			return 'cancelled';
		},
	},
	firefox: {
		ready: () => process.env.AMO_KEY && process.env.AMO_SECRET,
		async status() {
			const it = await atFirefox(addon);
			const show = (one) => (one ? `${one.version} ${one.file.status}` : 'nothing');
			return `add-on: ${it.status}, current: ${show(it.current_version)}, newest: ${show(it.latest_listed_version)}`;
		},
		async submit(folder) {
			const there = await atFirefox(`${addon}versions/${version}/`, { missing: true });
			if (there) return `${version} is there already: ${there.file.status}`;
			const file = (name) => new File([fs.readFileSync(path.join(folder, name))], name);
			const form = (entries) => entries.reduce((all, [name, value]) => { all.append(name, value); return all; }, new FormData());
			const { uuid } = await atFirefox('/upload/', { method: 'POST', body: form([['upload', file(`knips-firefox-${version}.zip`)], ['channel', 'listed']]) });
			const { valid, validation } = await until(() => atFirefox(`/upload/${uuid}/`), (it) => it.processed, 'The check');
			if (!valid) throw new Error(`Firefox did not take the package: ${JSON.stringify(validation?.messages).slice(0, 2000)}`);
			// Package and source in one request, so that no version is ever without its source.
			const made = await atFirefox(`${addon}versions/`, { method: 'POST', body: form([['upload', uuid], ['source', file(`knips-source-${version}.zip`)]]) });
			await atFirefox(`${addon}versions/${made.id}/`, { method: 'PATCH', json: { approval_notes: 'How to build the package from the source, and how to try it: docs/STORES.md in the source.' } });
			return `${version} ${made.file.status}`;
		},
		async listing() {
			const description = fs.readFileSync(path.join(root, 'docs/store-firefox.txt'), 'utf8').trim();
			const now = await atFirefox(addon);
			const all = { name: firefox.name, summary: firefox.description, description };
			// A new name or summary makes Mozilla review the texts again, so only what is different is sent.
			const changed = Object.entries(all).filter(([field, text]) => now[field]?.['en-US'] !== text);
			if (!changed.length) return 'the texts are the same already';
			await atFirefox(addon, { method: 'PATCH', json: Object.fromEntries(changed.map(([field, text]) => [field, { 'en-US': text }])) });
			return `changed: ${changed.map(([field]) => field).join(', ')}`;
		},
	},
};

/** Does it in each store that knows how, and says what came out. One store that fails does not hold up the other. */
export async function run(action, only = 'both', folder) {
	const chosen = Object.entries(stores).filter(([name, store]) => (only === 'both' || only === name) && Object.hasOwn(store, action) && action !== 'ready');
	if (!chosen.length) throw new Error('Usage: stores.mjs status | submit STORE FOLDER | listing | cancel');
	let fine = true;
	for (const [name, store] of chosen) {
		try {
			// To look at one store is fine while the other is not set up yet.
			if (!store.ready() && action === 'status') console.log(`${name}: no access set up`);
			else if (!store.ready()) throw new Error('no access set up');
			else console.log(`${name}: ${await store[action](folder)}`);
		} catch (error) {
			fine = false;
			console.error(`${name}: ${error.message}`);
		}
	}
	return fine;
}

if (import.meta.main && !await run(...process.argv.slice(2))) process.exitCode = 1;
