// Starts Chromium or Brave with one extension, a throwaway profile and its own account of processor time and
// memory (a control group of Linux, which also counts the programs that the browser starts).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LIMIT, inTime, now, sleep, until } from './common.mjs';

const chromiums = new Set();
let count = 0;

/** What a group of programs has used: processor time in ms, memory in bytes. */
export class Group {
	constructor(name) { this.name = name; }
	/** The command that starts a program inside the group. */
	command(program, args, env) {
		return ['systemd-run', ['--user', '--scope', '--quiet', '--collect', `--unit=${this.name}`, '-p', 'MemoryAccounting=yes', '-p', 'CPUAccounting=yes', '-p', 'MemorySwapMax=0',
			'env', '-i', ...Object.entries(env).map(([k, v]) => `${k}=${v}`), program, ...args]];
	}
	get folder() {
		return this.found ??= (() => {
			const own = spawnSync('systemctl', ['--user', 'show', '-p', 'ControlGroup', '--value', `${this.name}.scope`], { encoding: 'utf8' }).stdout.trim();
			if (!own) throw new Error(`There is no group ${this.name}`);
			return `/sys/fs/cgroup${own}`;
		})();
	}
	cpu() { return Number(/usage_usec (\d+)/.exec(fs.readFileSync(`${this.folder}/cpu.stat`, 'utf8'))[1]) / 1000; }
	/** Memory that belongs to the programs alone or that they share with each other, without files. Nothing is swapped out. */
	memory() {
		const text = fs.readFileSync(`${this.folder}/memory.stat`, 'utf8');
		return Number(/^anon (\d+)/m.exec(text)[1]) + Number(/^shmem (\d+)/m.exec(text)[1]);
	}
	/** Looks at the memory every few milliseconds until `end` is called, which gives the highest value. */
	watch(pause = 4) {
		let peak = this.memory();
		const timer = setInterval(() => { peak = Math.max(peak, this.memory()); }, pause);
		return () => { clearInterval(timer); return Math.max(peak, this.memory()); };
	}
	processes() { return fs.readFileSync(`${this.folder}/cgroup.procs`, 'utf8').trim().split('\n').filter(Boolean).length; }
	stop() { spawnSync('systemctl', ['--user', 'kill', '--signal=KILL', `${this.name}.scope`], { stdio: 'ignore' }); }
}

process.on('exit', () => { for (const it of chromiums) it.group.stop(); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

/**
 * `folder`: the unpacked extension or nothing. `home`: throwaway HOME. `rules`: where names lead to.
 * `display`: number of an X server, otherwise there is no window. `prefs`: settings of the profile.
 */
export async function launch({ folder, home, rules, display, program = 'chromium', prefs = {}, more = [], env = {} }) {
	const profile = path.join(home, `profile-${++count}`);
	fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
	fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
	fs.writeFileSync(path.join(profile, 'Default/Preferences'), JSON.stringify(prefs));
	const group = new Group(`knips-benchmark-${process.pid}-${count}`);
	const environment = {
		PATH: process.env.PATH, HOME: home, LANG: 'en_US.UTF-8', XDG_DATA_HOME: path.join(home, 'data'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_CACHE_HOME: path.join(home, 'cache'),
		XDG_RUNTIME_DIR: path.join(home, 'run'), DBUS_SESSION_BUS_ADDRESS: 'disabled:', ...(display ? { DISPLAY: display, XDG_SESSION_TYPE: 'x11' } : {}), ...env,
	};
	fs.mkdirSync(environment.XDG_RUNTIME_DIR, { recursive: true, mode: 0o700 });
	const args = [
		...(display ? ['--ozone-platform=x11', '--window-position=0,0'] : ['--headless=new']),
		'--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,900', '--password-store=basic',
		`--host-resolver-rules=${rules}`, '--ignore-certificate-errors', '--disable-quic', '--disable-background-networking', '--disable-component-update', '--disable-sync',
		'--disable-features=DisableLoadExtensionCommandLineSwitch,Translate,HttpsUpgrades,LocalNetworkAccessChecks',
		...(folder ? [`--load-extension=${folder}`] : []), ...more, 'about:blank',
	];
	const child = spawn(...group.command(program, args, environment), { stdio: ['ignore', 'ignore', 'pipe'] });
	let log = '';
	child.stderr.on('data', (data) => { log += data; });
	const socket = new WebSocket(await until(() => /ws:\/\/\S+/.exec(log)?.[0], `${program}: ${log.slice(-500)}`));
	await new Promise((r) => { socket.onopen = r; });
	const waiting = new Map();
	const listeners = new Set();
	socket.onmessage = ({ data }) => {
		const { id, result, error, ...event } = JSON.parse(data);
		if (!id) return listeners.forEach((f) => f(event));
		const [resolve, reject] = waiting.get(id);
		waiting.delete(id);
		if (error) reject(new Error(error.message));
		else resolve(result);
	};
	let closed = false;
	socket.onclose = () => { closed = true; for (const [, reject] of waiting.values()) reject(new Error('The browser is gone')); waiting.clear(); };
	let last = 0;
	const call = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
		if (closed) return reject(new Error('The browser is gone'));
		waiting.set(++last, [resolve, reject]);
		socket.send(JSON.stringify({ id: last, method, params, sessionId }));
	});
	const attach = async (targetId) => (await call('Target.attachToTarget', { targetId, flatten: true })).sessionId;
	const detach = (sessionId) => call('Target.detachFromTarget', { sessionId }).catch(() => {});
	const targets = async (type) => (await call('Target.getTargets', { filter: [{ type }] })).targetInfos;
	const run = async (sessionId, expression, more = {}) => {
		const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, ...more }, sessionId);
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	const version = (await call('Browser.getVersion')).product;
	const it = { child, log: () => log, group, profile, home, call, attach, detach, targets, run, listeners, version, display };
	chromiums.add(it);
	await call('Target.setDiscoverTargets', { discover: true });

	if (folder) {
		const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
		it.manifest = manifest;
		const script = manifest.background?.service_worker;
		/** Connects to the background script. Chromium has extensions of its own. That keeps the script alive until `rest`. */
		it.wake = async () => {
			await until(async () => {
				for (const { url, targetId } of await targets('service_worker')) {
					if (!url.startsWith('chrome-extension://') || (it.id && new URL(url).host !== it.id)) continue;
					const sessionId = await attach(targetId);
					const ours = await run(sessionId, 'chrome.runtime.getManifest().version + location.pathname').catch(() => '');
					if (ours !== `${manifest.version}/${script}`) { await detach(sessionId); continue; }
					it.id = new URL(url).host;
					it.worker = { targetId, sessionId };
					return true;
				}
				// A script that was stopped comes back when something happens that it listens to.
				if (it.id) await call('Target.createTarget', { url: `chrome-extension://${it.id}/manifest.json`, background: true }).then(({ targetId }) => call('Target.closeTarget', { targetId })).catch(() => {});
			}, 'the background script', LIMIT, 50);
			return it.worker.sessionId;
		};
		it.rest = async () => { if (it.worker) await detach(it.worker.sessionId); it.worker = undefined; };
		/** Ends the background script, as Chromium does after 30 quiet seconds. */
		it.sleep = async () => {
			const old = (await targets('service_worker')).filter(({ url }) => it.id && new URL(url).host === it.id);
			for (const { targetId } of old) await call('Target.closeTarget', { targetId }).catch(() => {});
			it.worker = undefined;
			await until(async () => !(await targets('service_worker')).some(({ targetId }) => old.some((o) => o.targetId === targetId)), 'end of the background script');
		};
		await it.wake();
	}

	/** Opens an address in a new tab and waits until it is loaded. The debugger leaves the page before the click. */
	it.open = async (url, { settle = 80, keep = false } = {}) => {
		const { targetId } = await call('Target.createTarget', { url });
		const sessionId = await attach(targetId);
		await until(() => run(sessionId, `location.href !== 'about:blank' && document.readyState === 'complete'`).catch(() => false), url);
		await sleep(settle);
		// The number of the outer target, which the button belongs to.
		const address = await run(sessionId, 'location.href');
		const tab = (await targets('tab')).filter((t) => t.url === address).at(-1)?.targetId;
		if (!keep) await detach(sessionId);
		return { targetId, sessionId, tab, url: address, close: () => call('Target.closeTarget', { targetId }) };
	};
	it.press = (tab) => call('Extensions.triggerAction', { id: it.id, targetId: tab.tab });
	/** The next page of the extension that opens, for example its popup. */
	it.next = (match) => {
		let listener;
		const found = new Promise((resolve) => {
			listener = ({ method, params }) => {
				if (!/^Target\.target(Created|InfoChanged)$/.test(method) || !match(params.targetInfo)) return;
				listeners.delete(listener);
				resolve({ targetId: params.targetInfo.targetId, at: now() });
			};
			listeners.add(listener);
		});
		return inTime(found, 'the window').finally(() => listeners.delete(listener));
	};
	it.stop = async () => {
		chromiums.delete(it);
		const gone = new Promise((r) => { child.on('exit', r); });
		call('Browser.close').catch(() => {});
		await Promise.race([gone, sleep(3000)]);
		group.stop();
		fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	};
	return it;
}
