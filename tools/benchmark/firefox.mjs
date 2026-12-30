// The same comparison in Firefox: node tools/benchmark/firefox.mjs --rivals=FOLDER
// Firefox is driven over Marionette, which has all rights in it. In Firefox knips has no host program, so every
// extension runs as it comes from the store. Real keys on a screen of its own, notes go to a real Obsidian or to
// the folder for downloads. Options as in run.mjs: --runs --warm --only --pages --corpus --out
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chance, inTime, now, processors, recorder, root, shuffle, sleep, surroundings, until } from './common.mjs';
import { Group } from './browser.mjs';
import { expectFile } from './clippers.mjs';
import { local, serveVideo, usual } from './pages.mjs';
import { serve } from './server.mjs';
import { session } from './session.mjs';

let count = 0;
const stops = new Set();
process.on('exit', () => { for (const it of stops) it.stop(); });

async function launch({ folder, home, display, proxy }) {
	const profile = path.join(home, `firefox-${++count}`);
	fs.mkdirSync(profile, { recursive: true });
	const probe = net.createServer();
	await new Promise((r) => { probe.listen(0, '127.0.0.1', r); });
	const { port } = probe.address();
	await new Promise((r) => { probe.close(r); });
	const prefs = {
		'marionette.port': port, 'browser.shell.checkDefaultBrowser': false, 'datareporting.policy.dataSubmissionEnabled': false, 'app.update.enabled': false, 'browser.aboutwelcome.enabled': false,
		'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': proxy, 'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': proxy, 'dom.security.https_first': false,
		// Firefox knows that Wikipedia has to have a real certificate.
		'network.stricttransportsecurity.preloadlist': false, 'security.cert_pinning.enforcement_level': 0,
		'security.external_protocol_requires_permission': false, 'browser.download.dir': path.join(home, 'downloads'), 'browser.download.folderList': 2, 'browser.download.useDownloadDir': true,
		'browser.download.always_ask_before_handling_new_types': false, 'browser.download.alwaysOpenPanel': false, 'browser.tabs.warnOnClose': false, 'extensions.webextOptionalPermissionPrompts': false,
	};
	fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
	const group = new Group(`knips-benchmark-firefox-${process.pid}-${count}`);
	stops.add(group);
	const env = {
		PATH: process.env.PATH, HOME: home, LANG: 'en_US.UTF-8', XDG_DATA_HOME: path.join(home, 'data'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_CACHE_HOME: path.join(home, 'cache'), XDG_RUNTIME_DIR: path.join(home, 'run'),
		DBUS_SESSION_BUS_ADDRESS: 'disabled:', DISPLAY: display, XDG_SESSION_TYPE: 'x11', MOZ_ENABLE_WAYLAND: '0', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1',
	};
	const child = spawn(...group.command('firefox', ['--marionette', '--no-remote', '--profile', profile, '--width', '1280', '--height', '900', 'about:blank'], env), { stdio: 'ignore' });
	const socket = await until(() => new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => r(s)); s.on('error', () => r()); }), 'Firefox', 40_000, 100);
	let buffer = Buffer.alloc(0);
	let last = 0;
	const waiting = new Map();
	socket.on('data', (data) => {
		buffer = Buffer.concat([buffer, data]);
		for (;;) {
			const colon = buffer.indexOf(58);
			if (colon < 0) return;
			const length = Number(buffer.subarray(0, colon));
			if (buffer.length < colon + 1 + length) return;
			const message = JSON.parse(buffer.subarray(colon + 1, colon + 1 + length));
			buffer = buffer.subarray(colon + 1 + length);
			if (!Array.isArray(message)) continue;
			const [resolve, reject] = waiting.get(message[1]);
			waiting.delete(message[1]);
			if (message[2]) reject(new Error(message[2].message)); else resolve(message[3]);
		}
	});
	socket.on('close', () => { for (const [, reject] of waiting.values()) reject(new Error('The browser is gone')); });
	socket.on('error', () => {});
	const command = (name, params = {}) => new Promise((resolve, reject) => { waiting.set(++last, [resolve, reject]); const text = JSON.stringify([0, last, name, params]); socket.write(`${Buffer.byteLength(text)}:${text}`); });
	/** Runs a function with all rights in the window of the browser. */
	const run = async (script, ...args) => {
		const { value } = await command('WebDriver:ExecuteAsyncScript', { script: `const done = arguments[arguments.length - 1]; (async (...args) => { ${script} })(...[...arguments].slice(0, -1)).then((x) => done({ x: x ?? null }), (e) => done({ e: String(e) }));`, args });
		if (value.e) throw new Error(value.e);
		return value.x;
	};
	const { capabilities } = await command('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
	await command('WebDriver:SetTimeouts', { script: 40_000, pageLoad: 40_000 });
	await command('Marionette:SetContext', { value: 'chrome' });
	// The names of the benchmark have no real certificates.
	await run(`Cc['@mozilla.org/security/certoverride;1'].getService(Ci.nsICertOverrideService).setDisableAllSecurityChecksAndLetAttackersInterceptMyData(true);
		const h = Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService).getProtocolHandlerInfo('obsidian');
		h.preferredAction = Ci.nsIHandlerInfo.useSystemDefault; h.alwaysAskBeforeHandling = false; Cc["@mozilla.org/uriloader/handler-service;1"].getService(Ci.nsIHandlerService).store(h);`);
	const { value: id } = await command('Addon:Install', { path: folder, temporary: true });
	// As if the question had been answered with "always" once.
	await run(`Services.perms.addFromPrincipal(WebExtensionPolicy.getByID(args[0]).extension.principal, 'open-protocol-handler^obsidian', Services.perms.ALLOW_ACTION);`, id);
	/** Runs in the page of the selected tab or in the popup, with the rights of the browser. The last line gives the answer. */
	const inside = (where, code) => run(`
		const target = args[0] === 'popup' ? document.querySelector('browser.webextension-popup-browser') : gBrowser.selectedBrowser;
		if (!target?.messageManager) return null;
		const name = 'bench' + Math.random();
		return new Promise((ok) => {
			const got = ({ data }) => { target.messageManager.removeMessageListener(name, got); ok(data); };
			target.messageManager.addMessageListener(name, got);
			target.messageManager.loadFrameScript('data:,' + encodeURIComponent('(async () => { ' + args[1] + ' })().then((x) => sendAsyncMessage(' + JSON.stringify(name) + ', x ?? null), (e) => sendAsyncMessage(' + JSON.stringify(name) + ', String(e)));'), false);
			setTimeout(() => ok(null), 35000);
		});`, where, code);
	await sleep(1500);
	return {
		firefox: true, id, group, profile, version: `Firefox/${capabilities.browserVersion}`, run, inside, log: () => '', wake: async () => {}, rest: async () => {}, targets: async () => [],
		async open(url) {
			await run(`const tab = gBrowser.addTab(args[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); gBrowser.selectedTab = tab; const b = tab.linkedBrowser;
				for (let i = 0; i < 3000; i++) { if (b.currentURI.spec !== 'about:blank' && !b.webProgress.isLoadingDocument) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error('The page did not load');`, url);
			if (await run(`return gBrowser.selectedBrowser.documentURI?.spec.startsWith('about:')`)) throw new Error('Firefox shows an error instead of the page');
			await sleep(150);
			return { close: () => run(`for (const p of document.querySelectorAll('panel')) p.hidePopup?.(); while (gBrowser.tabs.length > 1) gBrowser.removeTab(gBrowser.tabs[gBrowser.tabs.length - 1]);`) };
		},
		press: () => run(`const { extension } = WebExtensionPolicy.getByID(args[0]); const action = extension.apiManager.global.browserActionFor(extension); action.action.triggerClickOrPopup ? action.triggerAction(window) : action.triggerAction(window);`, id),
		/** Settings of the extension, written from one of its own pages. */
		async store(page, area, value) {
			const host = await run(`return WebExtensionPolicy.getByID(args[0]).mozExtensionHostname`, id);
			const tab = await this.open(`moz-extension://${host}/${page}`);
			const answer = await inside('page', `await content.wrappedJSObject.browser.storage.${area}.set(Cu.cloneInto(${JSON.stringify(value)}, content)); return 'done';`);
			await tab.close();
			if (answer !== 'done') throw new Error(`Settings: ${answer}`);
		},
		async stop() {
			const gone = new Promise((r) => { child.on('exit', r); });
			command('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
			await Promise.race([gone, sleep(4000)]);
			group.stop();
			stops.delete(group);
		},
	};
}

const note = async (o, folders) => {
	const wait = expectFile(folders.map((it) => path.join(o.home, it)));
	try { const start = await o.fire(); const it = await wait.done; return { start, end: it.end, text: it.text }; } finally { wait.cancel(); }
};
const inVault = (o) => note(o, ['Vault', 'Vault/Clippings']);
const downloaded = (o) => note(o, ['downloads']);
const FULL = `content.document.getElementById('note-content-field')?.value && content.document.getElementById('clip-btn')?.textContent.trim()`;
const clippers = [
	{ id: 'knips-store', dist: 'firefox', key: 'alt+shift+k', obsidian: true, click: inVault },
	{ id: 'owc-obsidian', rival: 'owc', key: 'alt+shift+o', obsidian: true, click: async (o) => {
		const wait = expectFile([path.join(o.home, 'Vault'), path.join(o.home, 'Vault/Clippings')]);
		try {
			const start = await o.fire();
			// The robot presses the button in the moment it can be used.
			const ready = await inTime(o.browser.run(`
				const code = "(async () => { for (let i = 0; i < 25000 && !(" + args[0] + "); i++) await new Promise((r) => content.setTimeout(r, 1)); sendAsyncMessage('bench-ready', Date.now()); const input = content.windowUtils.setHandlingUserInput(true); try { content.document.getElementById('clip-btn').click(); } finally { input.destruct(); } })()";
				return new Promise((ok) => {
					const got = ({ data }) => { clearInterval(look); messageManager.removeMessageListener('bench-ready', got); ok(data); };
					messageManager.addMessageListener('bench-ready', got);
					// Firefox prepares the window in one place and moves it to another, so the watcher is set again in each new page.
					let last;
					const look = setInterval(() => {
						for (const it of document.querySelectorAll('browser.webextension-popup-browser')) {
							const page = it.browsingContext?.currentWindowGlobal;
							if (!it.messageManager || !page?.documentURI?.spec.startsWith('moz-extension:') || page.innerWindowId === last) continue;
							last = page.innerWindowId;
							it.messageManager.loadFrameScript('data:,' + encodeURIComponent(code), false);
						}
					}, 5);
				});`, FULL), 'the window');
			const it = await wait.done;
			return { start, ready, end: it.end, text: it.text };
		} finally { wait.cancel(); }
	} },
	{ id: 'marksnip', rival: 'marksnip', key: 'alt+shift+d', setup: (o) => o.browser.store('options/options.html', 'sync', { includeTemplate: true }), click: downloaded },
	{ id: 'mwc', rival: 'mwc', key: 'alt+shift+c', click: downloaded },
	{ id: 'mdthispage', rival: 'mdthispage', setup: (o) => o.browser.store('options.html', 'sync', { settings: { oneClickEnabled: true, oneClickAction: 'download', format: { includeImages: true, includeLinks: true } } }), click: downloaded },
	{ id: 'llmfeeder', rival: 'llmfeeder', key: 'alt+shift+d', click: downloaded },
	{ id: 'pagetomarkdown', rival: 'pagetomarkdown', click: downloaded },
];

const { values: option } = parseArgs({ options: { rivals: { type: 'string' }, corpus: { type: 'string' }, only: { type: 'string' }, pages: { type: 'string', default: 'blog,news,encyclopedia' }, runs: { type: 'string', default: '30' }, warm: { type: 'string', default: '5' }, out: { type: 'string', default: path.join(root, 'build/benchmark') }, dist: { type: 'string', default: path.join(root, 'dist') } } });
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
const base = fs.mkdtempSync(path.join(root, 'build/bench-'));
process.on('exit', () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const server = await serve(base);
server.extra.push(serveVideo);
const pages = [...usual(), ...(option.corpus ? local(option.corpus) : [])].filter((it) => option.pages.split(',').includes(it.id));
for (const it of pages) server.pages.set(it.url, it);
const log = recorder(path.join(option.out, 'firefox.jsonl'));
const began = processors();
log.add({ about: 'firefox', options: { runs: option.runs, warm: option.warm, pages: option.pages }, ...surroundings() });
const sessions = [];
for (const it of clippers) {
	if (option.only && !option.only.split(',').includes(it.id)) continue;
	if (it.rival && !(option.rivals && fs.existsSync(path.join(option.rivals, it.rival, 'firefox')))) continue;
	const folder = it.rival ? path.resolve(option.rivals, it.rival, 'firefox') : path.join(option.dist, it.dist);
	const begin = () => session({ ...it, folder: () => folder, rival: undefined }, { base, net: server, dist: option.dist, start: (all) => launch({ ...all, proxy: server.plain }) });
	const s = await begin().catch((error) => console.error(`${it.id}: ${error.message}`));
	if (s) s.begin = begin;
	if (s) sessions.push(s);
	if (s) log.add({ about: 'version', who: it.id, browser: s.browser.version });
}
const random = chance(3);
const failed = new Map();
for (let round = -Number(option.warm); round < Number(option.runs); round++) {
	for (const [s, page] of shuffle(sessions.flatMap((s) => pages.map((p) => [s, p])), random)) {
		const key = s.clipper.id + page.id;
		if (failed.get(key) >= 3) { if (round >= 0) log.add({ who: s.clipper.id, page: page.id, round, outcome: 'given up' }); continue; }
		const { text, ...result } = await s.measure(page, { account: true });
		if (text !== undefined) { const folder = path.join(option.out, 'texts', `firefox-${s.clipper.id}`); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, `${page.id.replace(':', '-')}.md`), text); }
		failed.set(key, result.outcome === 'nothing' ? (failed.get(key) ?? 0) + 1 : 0);
		// Work on a page that was not done in time would hold up the next one.
		if (result.outcome === 'nothing') { await s.stop(); Object.assign(s, await s.begin()); }
		log.add({ round, warm: round < 0, ...result });
	}
	console.error(`round ${round + 1} of ${option.runs}`);
}
for (const s of sessions) await s.stop();
const ended = processors();
log.add({ about: 'end', at: now(), busy: (ended.busy - began.busy) / (ended.all - began.all) });
process.exit();
