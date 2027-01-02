// Compares knips with other extensions on pages of this computer: node tools/benchmark/run.mjs SUITE ...
// docs/BENCHMARKS.md explains the method and has the results. Needs Linux with systemd, chromium, Xvfb, python3 and
// openssl, and for the parts with a vault Obsidian. Throwaway profiles, HOME and vaults, no connection to the outside.
//
//   click      usual pages, from the action of the user to the finished note
//   sizes      made pages of 10 KB to 10 MB
//   phases     where the time of knips goes, and its program alone
//   cold       the first click after the start of the browser, and after its background script was stopped
//   series     100 different pages one after the other
//   idle       memory and processor time without a click
//   load       what an installed extension costs when a page loads
//   network    requests of the extension, idle and at a click
//   vault      knips in a folder that already has many notes
//   texts      one note of every page, for quality.mjs
//
//   --rivals=FOLDER    other extensions, unpacked, as NAME/chrome (names: rival in clippers.mjs)
//   --corpus=FOLDER    also real pages, stored by record.mjs
//   --only=A,B         only these clippers      --pages=A,B  only these pages
//   --before=FOLDER    another build of knips, to compare with --dist: each row of knips comes twice, as NAME and NAME-before
//   --asleep           in the suite click: Chromium stopped the background script before each click, as it does after 30 quiet seconds
//   --unpinned         the icon is only in the menu of the extensions, as after an installation: every window opens a quarter of a second later
//   --runs=30 --warm=5 --out=FOLDER --program=chromium --headless --trigger=button --name=NAME
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chance, now, processors, quiet, recorder, root, shuffle, sleep, surroundings } from './common.mjs';
import { launch } from './browser.mjs';
import { clippers } from './clippers.mjs';
import { local, series, serveVideo, stress, usual } from './pages.mjs';
import { serve } from './server.mjs';
import { session } from './session.mjs';

const { values: option, positionals: wanted } = parseArgs({
	allowPositionals: true,
	options: {
		rivals: { type: 'string' }, corpus: { type: 'string' }, only: { type: 'string' }, pages: { type: 'string' }, dist: { type: 'string', default: path.join(root, 'dist') },
		runs: { type: 'string' }, warm: { type: 'string' }, out: { type: 'string', default: path.join(root, 'build/benchmark') }, name: { type: 'string', default: '' },
		program: { type: 'string', default: 'chromium' }, headless: { type: 'boolean', default: false }, trigger: { type: 'string' }, seed: { type: 'string', default: '1' }, before: { type: 'string' }, asleep: { type: 'boolean', default: false }, unpinned: { type: 'boolean', default: false },
	},
});
const list = (text) => text?.split(',').filter(Boolean);
const random = chance(Number(option.seed));
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
// Not in /tmp: that is often no disk, and knips waits for the disk.
const base = fs.mkdtempSync(path.join(root, 'build/bench-'));
process.on('exit', () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const net = await serve(base);
net.extra.push(serveVideo);
const everything = [...usual(), ...(option.corpus ? local(option.corpus) : [])];
const add = (pages) => { for (const it of pages) net.pages.set(it.url, it); return pages; };
const pagesOf = (ids, all = everything) => add(ids ? all.filter((it) => ids.includes(it.id)) : all);
const selected = (ids) => clippers.filter((it) => (list(option.only) ?? ids).includes(it.id) && (!it.rival || (option.rivals && fs.existsSync(path.join(option.rivals, it.rival, 'chrome')))));
const chosen = (ids) => selected(ids).flatMap((it) => (option.before && !it.rival ? [it, { ...it, id: `${it.id}-before`, folder: (_, rivals, home) => it.folder(path.resolve(option.before), rivals, home) }] : [it]));
const settings = { base, net, dist: path.resolve(option.dist), rivals: option.rivals && path.resolve(option.rivals), program: option.program, headless: option.headless, trigger: option.trigger, pinned: !option.unpinned };
const count = (fallback) => Number(option.runs ?? fallback);
const warmUps = (fallback) => Number(option.warm ?? fallback);

const SAVERS = ['knips-program', 'knips-program-defuddle', 'knips-store', 'knips-store-defuddle', 'owc-file', 'owc-obsidian', 'owc-quick', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown'];

/** Keeps the note of each clipper and page once, and again when it differs. */
function keep(result, seen) {
	const { text, ...rest } = result;
	const key = `${result.who}/${result.page.replace(':', '-')}`;
	if (text !== undefined && !seen.has(key + result.hash)) {
		seen.add(key + result.hash);
		const folder = path.join(option.out, 'texts', result.who);
		fs.mkdirSync(folder, { recursive: true });
		const file = path.join(folder, `${result.page.replace(':', '-')}`);
		fs.writeFileSync(`${file}${fs.existsSync(`${file}.md`) && fs.readFileSync(`${file}.md`, 'utf8') !== text ? `.${result.hash}` : ''}.md`, text);
	}
	return rest;
}

/** All clippers on all pages in a new order each round, so that whatever else the computer does hits all of them alike. */
async function rounds(log, who, pages, { runs, warm, account = true, fewer = () => runs, ...more }) {
	const sessions = new Map();
	const seen = new Set();
	const failed = new Map();
	for (const it of who) sessions.set(it, await session(it, settings));
	for (let round = -warm; round < runs; round++) {
		for (const [it, page] of shuffle(who.flatMap((c) => pages.map((p) => [c, p])), random)) {
			if (round >= fewer(page)) continue;
			const key = it.id + page.id;
			// After three failures in a row at the full waiting time, more tries do not help.
			if (failed.get(key) >= 3 && it.id !== 'owc-quick') { if (round >= 0) log.add({ who: it.id, page: page.id, round, outcome: 'given up' }); continue; }
			const result = await sessions.get(it).measure(page, { account, ...more });
			log.add({ round, warm: round < 0, ...keep(result, seen) });
			failed.set(key, result.outcome === 'nothing' ? (failed.get(key) ?? 0) + 1 : 0);
			// Whoever was not done in time still works on that page. Without a fresh browser the next page would fail as well.
			if (result.outcome === 'nothing') { await sessions.get(it).stop().catch(() => {}); sessions.set(it, await session(it, settings)); }
		}
		console.error(`round ${round + 1} of ${runs}`);
	}
	for (const it of sessions.values()) await it.stop();
}

const suites = {
	async click(log) {
		const real = everything.filter((it) => it.kind === 'local').map((it) => it.id);
		await rounds(log, chosen(SAVERS), pagesOf(list(option.pages) ?? ['blog', 'news', 'encyclopedia', ...real]), { runs: count(30), warm: warmUps(5), ...(option.asleep && { before: (it) => it.browser.sleep() }) });
	},
	async sizes(log) {
		const pages = pagesOf(list(option.pages), stress());
		await rounds(log, chosen(['knips-program', 'knips-program-defuddle', 'knips-store', 'owc-file', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown']), pages, { runs: count(10), warm: warmUps(1), fewer: (page) => (page.bytes >= 5e6 ? Math.min(5, count(10)) : count(10)) });
	},
	async texts(log) {
		await rounds(log, chosen(SAVERS.filter((it) => it !== 'owc-quick')), pagesOf(list(option.pages)), { runs: 1, warm: 0, account: false });
	},

	async cold(log) {
		const [page] = pagesOf(list(option.pages) ?? ['news']);
		for (let round = 0; round < count(10); round++) {
			for (const it of shuffle(chosen(SAVERS.filter((id) => id !== 'owc-quick')), random)) {
				const s = await session(it, settings);
				const write = (state, { text, ...result }) => log.add({ round, state, ...result });
				write('first', await s.measure(page, { account: true, before: () => s.browser.sleep() }));
				write('stopped', await s.measure(page, { account: true, before: () => s.browser.sleep() }));
				write('warm', await s.measure(page, { account: true }));
				await s.stop();
			}
			console.error(`round ${round + 1}`);
		}
	},

	async series(log) {
		const pages = add(series(100));
		for (let round = 0; round < count(2); round++) {
			for (const it of shuffle(chosen(['knips-program', 'knips-store', 'owc-file', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown']), random)) {
				const s = await session(it, settings);
				const memory = () => s.browser.group.memory() + (s.obsidian?.group.memory() ?? 0);
				await sleep(3000);
				log.add({ who: it.id, round, clicks: 0, memory: memory(), browser: s.browser.group.memory(), processes: s.browser.group.processes() });
				for (const [i, page] of pages.entries()) {
					const { text, ...result } = await s.measure(page);
					log.add({ round, click: i + 1, ...result });
					if ([10, 50, 100].includes(i + 1)) { await sleep(3000); log.add({ who: it.id, round, clicks: i + 1, memory: memory(), browser: s.browser.group.memory(), processes: s.browser.group.processes() }); }
				}
				// Chromium stops a background script after 30 quiet seconds.
				await sleep(45_000);
				log.add({ who: it.id, round, clicks: 'rested', memory: memory(), browser: s.browser.group.memory(), processes: s.browser.group.processes() });
				await s.stop();
				console.error(`${it.id}, round ${round + 1}`);
			}
		}
	},

	async idle(log) {
		const pages = pagesOf(['blog', 'news', 'docs', 'readme', 'issue']);
		const REST = 45_000;
		const WATCH = 30_000;
		// One extension for each package, and a browser without any. All at once: they only wait.
		const who = [undefined, ...chosen(['knips-program', 'knips-store', 'owc-file', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown', 'singlefile'])];
		for (let round = 0; round < count(5); round++) {
			for (let i = 0; i < who.length; i += 5) {
				await Promise.all(shuffle(who, chance(round + 1)).slice(i, i + 5).map(async (it) => {
					const s = it ? await session({ ...it, obsidian: false }, settings) : await plain();
					for (const page of pages) await s.browser.open(page.url);
					await sleep(REST);
					const cpu = s.browser.group.cpu();
					await sleep(WATCH);
					log.add({ who: it?.id ?? 'none', round, tabs: pages.length, memory: s.browser.group.memory(), cpu: s.browser.group.cpu() - cpu, seconds: WATCH / 1000, processes: s.browser.group.processes() });
					await s.stop();
				}));
			}
			console.error(`round ${round + 1}`);
		}
	},

	async load(log) {
		const pages = pagesOf(list(option.pages) ?? ['blog', 'news', 'encyclopedia', 'issue']);
		const who = [undefined, ...chosen(['knips-program', 'knips-store', 'owc-file', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown', 'singlefile'])];
		const sessions = new Map();
		for (const it of who) sessions.set(it, it ? await session({ ...it, obsidian: false }, settings) : await plain());
		for (let round = -warmUps(3); round < count(30); round++) {
			for (const [it, page] of shuffle(who.flatMap((c) => pages.map((p) => [c, p])), random)) {
				const { browser } = sessions.get(it);
				const load = await quiet();
				const cpu = browser.group.cpu();
				const tab = await browser.open(page.url, { keep: true, settle: 400 });
				const times = await browser.run(tab.sessionId, `(() => { const [n] = performance.getEntriesByType('navigation'); return { ready: n.domContentLoadedEventEnd - n.responseEnd, loaded: n.loadEventEnd - n.responseEnd, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime }; })()`);
				log.add({ who: it?.id ?? 'none', page: page.id, round, warm: round < 0, ...load, ...times, cpu: browser.group.cpu() - cpu });
				await tab.close();
			}
		}
		for (const it of sessions.values()) await it.stop();
	},

	async network(log) {
		const pages = pagesOf(['blog', 'news']);
		const IDLE = 60_000;
		for (const it of [undefined, ...chosen(['knips-program', 'knips-store', 'owc-file', 'marksnip', 'mwc', 'mdthispage', 'llmfeeder', 'cpdown', 'singlefile'])]) {
			const note = (state, from) => { for (const { url, method, page, agent, origin } of net.asked.slice(from)) if (!page) log.add({ who: it?.id ?? 'none', state, method, url: url.slice(0, 200), agent, origin }); log.add({ who: it?.id ?? 'none', state, done: true }); };
			let from = net.asked.length;
			const s = it ? await session({ ...it, obsidian: false }, settings) : await plain();
			note('start', from);
			from = net.asked.length;
			await sleep(IDLE);
			note('idle', from);
			for (const page of pages) {
				const tab = await s.browser.open(page.url, { settle: 1000 });
				from = net.asked.length;
				if (it && !it.obsidian) await s.measure(page, { tab });
				else if (it) { await s.screen.focus('chrom'); await s.screen.press(it.key); await sleep(2000); await tab.close(); }
				await sleep(1000);
				note(`click ${page.id}`, from);
			}
			await s.stop();
			console.error(it?.id ?? 'none');
		}
	},

	async vault(log) {
		const [page] = pagesOf(['news']);
		const [it] = clippers.filter(({ id }) => id === 'knips-program');
		for (const notes of [0, 100, 1000, 5000, 20_000]) {
			const s = await session(it, settings);
			for (let i = 0; i < notes; i++) fs.writeFileSync(path.join(s.home, 'notes', `Old note ${i}.md`), `---\ntitle: "Old note ${i}"\nsource: "https://old.example.org/${i}"\ncreated: 2026-01-01\n---\n${'Some words of an old note. '.repeat(150)}\n`);
			for (let round = -warmUps(5); round < count(30); round++) { const { text, ...result } = await s.measure(page); log.add({ notes, round, warm: round < 0, ...result }); }
			await s.stop();
			console.error(`${notes} notes`);
		}
	},

	async phases(log) {
		const pages = pagesOf(list(option.pages) ?? ['blog', 'news', 'encyclopedia', 'local:github-readme', 'local:wikipedia-bridge', ...stress().map((it) => it.id)], [...everything, ...stress()]);
		const messages = path.join(base, 'messages');
		fs.mkdirSync(messages);
		for (const it of chosen(['knips-program', 'knips-program-defuddle', 'knips-store', 'knips-store-defuddle'])) {
			const s = await session(it, settings);
			const worker = await s.browser.wake();
			await s.browser.run(worker, `(${watchCalls})()`);
			const failed = new Map();
			for (let round = -warmUps(2); round < count(10); round++) {
				for (const page of shuffle(pages, random)) {
					if (failed.get(page.id) >= 2) continue;
					await s.browser.run(worker, 'globalThis.marks = []; 0');
					const { text, ...result } = await s.measure(page);
					const marks = await s.browser.run(worker, 'globalThis.marks');
					if (result.outcome === 'nothing') failed.set(page.id, (failed.get(page.id) ?? 0) + 1);
					log.add({ part: 'click', round, warm: round < 0, ...result, marks: marks.map(([what, at, size]) => [what, at - result.start, size]) });
				}
			}
			if (it.id === 'knips-program') {
				// Once more, unmeasured, to keep what the program is sent.
				for (const page of pages) {
					await s.browser.run(worker, 'globalThis.sent = undefined; 0');
					await s.measure(page);
					const sent = await s.browser.run(worker, 'JSON.stringify(globalThis.sent?.page)');
					if (sent) fs.writeFileSync(path.join(messages, page.id.replace(':', '-')), sent); else console.error(`${page.id}: the program was sent no page`);
				}
			}
			await s.stop();
			console.error(it.id);
		}
		await alone(log, pages.filter((page) => fs.existsSync(path.join(messages, page.id.replace(':', '-')))), messages);
	},
};

/** Runs in the background script of knips and notes when it calls what. */
function watchCalls() {
	globalThis.marks = [];
	const at = () => performance.timeOrigin + performance.now();
	const { action, scripting, runtime, tabs } = chrome;
	const { setBadgeText } = action;
	action.setBadgeText = (it) => { marks.push([`badge ${it.text}`, at()]); return setBadgeText.call(action, it); };
	const { executeScript } = scripting;
	scripting.executeScript = async (it) => {
		const name = it.files?.[0];
		if (name) marks.push([name, at()]);
		const all = await executeScript.call(scripting, it);
		if (name) marks.push([`${name} done`, at()]);
		return all;
	};
	const { update } = tabs;
	tabs.update = (...all) => { marks.push(['address', at(), all[1]?.url?.length]); return update.apply(tabs, all); };
	const { connectNative } = runtime;
	// The version from the store has no such function and knows itself by that.
	if (!connectNative) return;
	runtime.connectNative = (name) => {
		marks.push(['connect', at()]);
		const port = connectNative.call(runtime, name);
		port.onMessage.addListener(() => marks.push(['reply', at()]));
		const { postMessage } = port;
		port.postMessage = (it) => { const done = postMessage.call(port, it); marks.push(['posted', at()]); globalThis.sent = it; return done; };
		return port;
	};
}

/** The host program without a browser: start, reading and writing can be told apart. */
async function alone(log, pages, messages) {
	const home = fs.mkdtempSync(path.join(base, 'alone-'));
	const notes = path.join(home, 'notes');
	fs.mkdirSync(path.join(home, '.config/knips'), { recursive: true });
	fs.mkdirSync(notes);
	fs.writeFileSync(path.join(home, '.config/knips/config'), `folder = ${notes}\n`);
	const program = path.join(option.dist, 'knips-linux-x86_64/knips-host');
	const env = { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, 'data') };
	const ask = async (json) => {
		const body = Buffer.from(json);
		const size = Buffer.alloc(4);
		size.writeUInt32LE(body.length);
		const file = path.join(home, 'message');
		fs.writeFileSync(file, Buffer.concat([size, body]));
		const input = fs.openSync(file);
		const start = now();
		const child = spawn(program, [], { env, stdio: [input, 'pipe', 'ignore'] });
		let [peak, cpu, first] = [0, 0, 0];
		const watch = setInterval(() => {
			try {
				peak = Math.max(peak, Number(/VmHWM:\s+(\d+)/.exec(fs.readFileSync(`/proc/${child.pid}/status`, 'utf8'))?.[1] ?? 0) * 1024);
				cpu = Number(fs.readFileSync(`/proc/${child.pid}/schedstat`, 'utf8').split(' ')[0]) / 1e6 || cpu;
			} catch { /* It just ended. */ }
		}, 0);
		const parts = [];
		child.stdout.on('data', (data) => { first ||= now(); parts.push(data); });
		await new Promise((r) => { child.on('close', r); });
		clearInterval(watch);
		fs.closeSync(input);
		const all = Buffer.concat(parts);
		const reply = all.length > 4 ? JSON.parse(all.subarray(4, 4 + all.readUInt32LE(0))) : {};
		return { ms: first - start, ended: now() - start, peak, cpu, ok: Boolean(reply.ok || reply.text), message: reply.ok ? undefined : reply.message, path: reply.path };
	};
	for (let round = -warmUps(5); round < count(30); round++) {
		await quiet();
		const { path: _, ...status } = await ask(JSON.stringify({ v: 3, status: true }));
		log.add({ part: 'program', what: 'start', round, warm: round < 0, ...status });
		for (const page of shuffle(pages, random)) {
			const sent = fs.readFileSync(path.join(messages, page.id.replace(':', '-')), 'utf8');
			for (const save of shuffle([true, false], random)) {
				const { path: note, ...result } = await ask(`{"v":3,"page":${sent},"save":${save},"again":true}`);
				if (note && save) fs.rmSync(note, { force: true });
				log.add({ part: 'program', what: save ? 'read and save' : 'read', page: page.id, sent: Buffer.byteLength(sent), round, warm: round < 0, ...result });
			}
		}
	}
}

/** A browser without any extension, shaped like a session. */
async function plain() {
	const home = fs.mkdtempSync(path.join(base, 'plain-'));
	const { screen } = await import('./screen.mjs');
	const own = await screen();
	const browser = await launch({ home, rules: net.rules, display: own.name, program: option.program });
	return { browser, home, screen: own, stop: async () => { await browser.stop(); own.stop(); } };
}

for (const name of wanted) {
	if (!suites[name]) throw new Error(`There is no suite ${name}`);
	const log = recorder(path.join(option.out, `${option.name || name}.jsonl`));
	const began = processors();
	log.add({ about: name, options: { ...option, rivals: undefined, corpus: undefined, out: undefined, dist: undefined }, ...surroundings() });
	const start = Date.now();
	await suites[name](log);
	const ended = processors();
	log.add({ about: 'end', seconds: (Date.now() - start) / 1000, busy: (ended.busy - began.busy) / (ended.all - began.all) });
	log.close();
	console.error(`${name}: ${Math.round((Date.now() - start) / 1000)} s`);
}
process.exit();
