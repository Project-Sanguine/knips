// The same comparison in Firefox: node tools/benchmark/firefox.mjs --rivals=FOLDER
// In Firefox knips has no host program, so every extension runs as it comes from the store. Real keys on a screen of its
// own, notes go to a real Obsidian or to the folder for downloads. Options as in run.mjs: --runs --warm --only --pages --corpus --out
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chance, inTime, now, processors, recorder, root, shuffle, sleep, surroundings, until } from './common.mjs';
import { expectFile } from './clippers.mjs';
import { local, serveVideo, usual } from './pages.mjs';
import { launch } from './marionette.mjs';
import { serve } from './server.mjs';
import { session } from './session.mjs';

const note = async (o, folders) => {
	const wait = expectFile(folders.map((it) => path.join(o.home, it)));
	try { const start = await o.fire(); const it = await wait.done; return { start, end: it.end, text: it.text }; } finally { wait.cancel(); }
};
const inVault = (o) => note(o, ['Vault', 'Vault/Clippings']);
const downloaded = (o) => note(o, ['downloads']);
const FULL = `content.document.getElementById('note-content-field')?.value && content.document.getElementById('clip-btn')?.textContent.trim()`;
const KNIPS = `content.document.getElementById('save')?.disabled === false && content.document.getElementById('text').value`;
const inWindow = (ready, button) => async (o) => {
	const wait = expectFile([path.join(o.home, 'Vault'), path.join(o.home, 'Vault/Clippings')]);
	try {
		const start = await o.fire();
		// The robot presses the button in the moment it can be used.
		const at = await inTime(o.browser.run(`
			const code = "(async () => { for (let i = 0; i < 25000 && !(" + args[0] + "); i++) await new Promise((r) => content.setTimeout(r, 1)); sendAsyncMessage('bench-ready', Date.now()); const input = content.windowUtils.setHandlingUserInput(true); try { content.document.getElementById('" + args[1] + "').click(); } finally { input.destruct(); } })()";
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
			});`, ready, button), 'the window');
		const it = await wait.done;
		return { start, ready: at, end: it.end, text: it.text };
	} finally { wait.cancel(); }
};
const clippers = [
	{ id: 'knips-store', dist: 'firefox', key: 'alt+shift+k', obsidian: true, setup: (o) => o.browser.store('options.html', 'local', { seen: true, preview: false }), click: inVault },
	{ id: 'knips-store-button', dist: 'firefox', key: 'alt+shift+k', obsidian: true, click: inWindow(KNIPS, 'save') },
	{ id: 'owc-obsidian', rival: 'owc', key: 'alt+shift+o', obsidian: true, click: inWindow(FULL, 'clip-btn') },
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
	const folder = it.rival ? path.resolve(option.rivals, it.rival, 'firefox') : path.resolve(option.dist, it.dist);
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
