// A real Chromium for tests. No request leaves the computer, and nothing is saved outside a folder
// that is deleted at the end.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
/** On a Mac no browser is called "chromium", so its path can be given. */
const program = process.env.CHROMIUM || 'chromium';
export const skip = spawnSync(program, ['--version']).error ? 'chromium is not installed' : false;
/** A browser that stops answering must not hold up the other tests. */
export const options = { skip, timeout: 30_000 };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits until `look` gives something. */
export async function until(look, what, ms = 8000) {
	for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
		const found = await look();
		if (found) return found;
	}
	throw new Error(`Waited in vain: ${what}`);
}

export const ARTICLE = `<title>Hello</title><article><h1>Hello</h1><p>${'Some words here, and more. '.repeat(40)}</p></article>`;
export const html = (body) => [200, 'text/html', body];

export let dir, call, extension, worker;
let chromium, on;

/** Starts a Chromium with the extension in this folder. `rules` can lead names to a server of the test on this computer. `prefs` are settings of the profile. */
export async function start(folder, rules = 'MAP * ~NOTFOUND', { window = false, prefs } = {}) {
	if (skip) return;
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-e2e-'));
	for (const name of ['notes', 'data', '.config/knips', 'profile/NativeMessagingHosts']) fs.mkdirSync(path.join(dir, name), { recursive: true });
	fs.writeFileSync(path.join(dir, '.config/knips/config'), 'folder = ~/notes\n');
	if (prefs) {
		fs.mkdirSync(path.join(dir, 'profile/Default'));
		fs.writeFileSync(path.join(dir, 'profile/Default/Preferences'), JSON.stringify(prefs));
	}
	chromium = spawn(program, [
		...(window ? [] : ['--headless=new']), '--no-first-run', '--use-mock-keychain', '--remote-debugging-port=0', `--user-data-dir=${dir}/profile`,
		`--host-resolver-rules=${rules}`, '--disable-background-networking', '--disable-component-update',
		'--disable-features=DisableLoadExtensionCommandLineSwitch', `--load-extension=${folder}`, 'about:blank',
	], { env: { ...process.env, HOME: dir, XDG_DATA_HOME: `${dir}/data`, XDG_CONFIG_HOME: `${dir}/.config` }, stdio: ['ignore', 'ignore', 'pipe'] });
	let log = '';
	chromium.stderr.on('data', (data) => { log += data; });
	const socket = new WebSocket(await until(() => /ws:\/\/\S+/.exec(log)?.[0], 'Chromium', 20_000));
	await new Promise((r) => { socket.onopen = r; });
	const waiting = new Map();
	const listeners = [];
	on = (f) => listeners.push(f);
	socket.onmessage = ({ data }) => {
		const { id, result, error, ...event } = JSON.parse(data);
		if (!id) return listeners.forEach((f) => f(event));
		const [resolve, reject] = waiting.get(id);
		waiting.delete(id);
		if (error) reject(new Error(error.message));
		else resolve(result);
	};
	let last = 0;
	call = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
		waiting.set(++last, [resolve, reject]);
		socket.send(JSON.stringify({ id: last, method, params, sessionId }));
	});
	await attach();
	const host = { name: 'knips', description: 'knips', type: 'stdio', path: `${root}/build/knips-host`, allowed_origins: [`chrome-extension://${extension}/`] };
	fs.writeFileSync(`${dir}/profile/NativeMessagingHosts/knips.json`, JSON.stringify(host));
}

export async function stop() {
	if (!dir) return;
	const gone = new Promise((r) => { chromium.on('exit', r); });
	call?.('Browser.close').catch(() => {});
	await Promise.race([gone, sleep(3000)]);
	chromium.kill('SIGKILL');
	chromium.stderr.destroy(); // A program that the browser started can hold it open.
	fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

export const targets = async (type) => (await call('Target.getTargets', { filter: [{ type }] })).targetInfos;

/** Connects to the background script. Chromium has extensions of its own. */
export async function attach() {
	worker = await until(async () => {
		for (const { url, targetId } of await targets('service_worker')) {
			const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
			if (await run('globalThis.chrome?.runtime?.getManifest?.().name', { sessionId }) !== 'knips') continue;
			extension = new URL(url).host;
			return { targetId, sessionId };
		}
	}, 'the background script', 20_000);
}

export async function run(expression, { sessionId } = worker) {
	const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
	if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
	return result.value;
}

/** Opens a tab where `answer(url, body)` plays the internet: [status, type, text, more headers]. `asked` collects the addresses. */
export async function open(address, answer) {
	const ids = async () => (await run('chrome.tabs.query({}).then((tabs) => tabs.map(({ id }) => id))'));
	const earlier = await ids();
	const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
	const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
	const tab = { targetId, sessionId, asked: [], id: (await ids()).find((id) => !earlier.includes(id)) };
	on(async ({ method, params, sessionId: from }) => {
		if (method !== 'Fetch.requestPaused' || from !== sessionId) return;
		tab.asked.push(params.request.url);
		const [responseCode, type, text, more = []] = await answer(new URL(params.request.url), params.request.postData);
		const responseHeaders = [{ name: 'content-type', value: `${type}; charset=utf-8` }, ...more];
		// The page may be gone by now.
		call('Fetch.fulfillRequest', { requestId: params.requestId, responseCode, responseHeaders, body: Buffer.from(text).toString('base64') }, sessionId).catch(() => {});
	});
	await call('Fetch.enable', {}, sessionId);
	await go(tab, address);
	return tab;
}

/** Plays the internet, as in open, for all tabs that something else opens from now on. Returns a function that ends it. */
export async function catchTabs(answer) {
	const sessions = new Set();
	let over = false;
	on(async ({ method, params, sessionId: from }) => {
		if (over) return;
		if (method === 'Target.attachedToTarget' && params.waitingForDebugger) {
			sessions.add(params.sessionId);
			await call('Fetch.enable', {}, params.sessionId);
			call('Runtime.runIfWaitingForDebugger', {}, params.sessionId).catch(() => {});
		} else if (method === 'Fetch.requestPaused' && sessions.has(from)) {
			const [responseCode, type, text] = await answer(new URL(params.request.url), params.request.postData);
			const responseHeaders = [{ name: 'content-type', value: `${type}; charset=utf-8` }];
			call('Fetch.fulfillRequest', { requestId: params.requestId, responseCode, responseHeaders, body: Buffer.from(text).toString('base64') }, from).catch(() => {});
		}
	});
	await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'page' }] });
	return () => { over = true; return call('Target.setAutoAttach', { autoAttach: false, waitForDebuggerOnStart: false, flatten: true }); };
}

export async function go(tab, address) {
	await call('Page.navigate', { url: address }, tab.sessionId);
	await until(() => run(`location.href === ${JSON.stringify(address)} && document.readyState === 'complete'`, tab).catch(() => false), address);
	// The page can know its address before the browser does, and until then a click would mean the page before.
	await until(async () => (await targets('page')).some(({ targetId, url }) => targetId === tab.targetId && url === address), address);
}

/** A click on the icon like that of a user, with nothing but the permissions the extension asks for. */
export async function click({ targetId }) {
	await call('Target.activateTarget', { targetId });
	const { url } = (await targets('page')).find((page) => page.targetId === targetId);
	await call('Extensions.triggerAction', { id: extension, targetId: (await targets('tab')).find((tab) => tab.url === url).targetId });
}

export const look = async ({ id }) => run(`Promise.all([chrome.action.getBadgeText({ tabId: ${id} }), chrome.action.getTitle({ tabId: ${id} })])`);

/** Waits until the badge is like this and returns the tooltip. */
export const badge = (tab, pattern) => until(async () => {
	const [text, title] = await look(tab);
	return pattern.test(text) && title;
}, `badge ${pattern}`, 15_000).catch(async (error) => { throw new Error(`${error.message}, it is ${JSON.stringify(await look(tab))}`); });

export const files = (folder) => (fs.existsSync(path.join(dir, folder)) ? fs.readdirSync(path.join(dir, folder), { recursive: true }).filter((name) => name.endsWith('.md')).sort() : []);
export const pause = () => sleep(700); // Sooner it would be a double click.
