// Starts Firefox with one extension and a throwaway profile, and drives it over Marionette, which has all rights in it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { sleep, until } from './common.mjs';
import { Group } from './browser.mjs';

let count = 0;
const stops = new Set();
process.on('exit', () => { for (const it of stops) it.stop(); });

/** `proxy`: port of the server that answers for every name. The extension may hand notes to Obsidian without a question. */
export async function launch({ folder, home, display, proxy }) {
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
