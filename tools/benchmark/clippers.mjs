// The extensions of the benchmark: how each is set up, what one action of the user is, and when it is done.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { LIMIT, inTime, now, root, sleep } from './common.mjs';

/** The number Chromium gives an unpacked extension: from its key, or else from its folder. */
export function idOf(folder) {
	const { key } = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
	const hash = createHash('sha256').update(key ? Buffer.from(key, 'base64') : folder).digest('hex');
	return [...hash.slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/**
 * Waits for a finished file in these folders: the first moment when it has its final name and its final size.
 * Call before the click, then await `done`.
 */
export function expectFile(folders, pattern = /\.md$/, limit = LIMIT) {
	let found;
	const seen = new Set();
	const file = new Promise((r) => { found = r; });
	const watchers = folders.map((folder) => fs.watch(folder, (_, name) => {
		if (!name || !pattern.test(name) || name.startsWith('.')) return;
		const full = path.join(folder, name);
		if (seen.has(full) || !fs.existsSync(full)) return;
		seen.add(full);
		found(full);
	}));
	const end = () => { for (const it of watchers) it.close(); };
	const done = (async () => {
		try {
			const full = await inTime(file, 'the file', limit);
			let [at, size] = [now(), 0];
			// Obsidian makes the file first and then fills it.
			for (const until = Date.now() + 3000; Date.now() < until; await sleep(1)) {
				size = fs.statSync(full).size;
				at = now();
				if (size) break;
			}
			await sleep(150);
			const after = fs.statSync(full);
			return { file: full, end: after.size === size ? at : after.ctimeMs, text: fs.readFileSync(full, 'utf8') };
		} finally { end(); }
	})();
	done.catch(() => {});
	return { done, cancel: end };
}

/** Runs in a popup: waits until this gives something and returns the time. */
const lookFor = (condition, start) => `new Promise((resolve) => { const look = () => {
	let it; try { it = ${condition}; } catch {}
	if (it) resolve(Date.now());
	else if (Date.now() - ${Math.round(start)} > ${LIMIT}) resolve(0);
	else setTimeout(look, 1);
}; look(); })`;

/** Opens the popup and waits until it can be used. */
async function openWindow({ browser, tab, fire }, page, condition) {
	const popup = browser.next(({ type, url }) => type === 'page' && url.startsWith(`chrome-extension://${browser.id}/${page}`));
	popup.catch(() => {});
	const start = await fire();
	const { targetId, at } = await popup;
	const sessionId = await browser.attach(targetId);
	let ready;
	while (ready === undefined) ready = await browser.run(sessionId, lookFor(condition, start)).catch((error) => { if (!/navigated|context|closed/i.test(error.message)) throw error; });
	if (!ready) { await browser.call('Target.closeTarget', { targetId }).catch(() => {}); throw new Error('no text in the window'); }
	return { start, opened: at, ready, sessionId, targetId, close: () => browser.call('Target.closeTarget', { targetId }).catch(() => {}) };
}

/** knips with a page script that always leaves the page to Defuddle. Nothing else is changed. */
function onlyDefuddle(folder, home) {
	const copy = path.join(home, 'only-defuddle');
	fs.cpSync(folder, copy, { recursive: true });
	fs.writeFileSync(path.join(copy, 'page.js'), "({ why: 'benchmark' })");
	return copy;
}

const file = (it, start) => ({ start, end: it.end, text: it.text, file: it.file });
/** One action, then a file in one of the folders. */
const toFile = (folder, pattern) => async (o) => {
	const wait = expectFile(folder(o), pattern);
	try { const start = await o.fire(); return file(await wait.done, start); } finally { wait.cancel(); }
};
const downloads = ({ home }) => [path.join(home, 'downloads')];
const vault = ({ home }) => [path.join(home, 'Vault'), path.join(home, 'Vault/Clippings')];
const notes = ({ home }) => [path.join(home, 'notes')];

/** Registers the host program for this browser, with a folder for notes of its own. */
async function connectHost(o) {
	const { browser, home, hostProgram } = o;
	const program = path.join(home, 'knips-host');
	if (!fs.existsSync(program)) fs.copyFileSync(hostProgram, program);
	fs.mkdirSync(path.join(home, '.config/knips'), { recursive: true });
	fs.mkdirSync(path.join(home, 'notes'), { recursive: true });
	fs.writeFileSync(path.join(home, '.config/knips/config'), `folder = ${home}/notes\n`);
	fs.writeFileSync(path.join(browser.profile, 'NativeMessagingHosts/knips.json'), JSON.stringify({ name: 'knips', description: 'knips', type: 'stdio', path: program, allowed_origins: [`chrome-extension://${browser.id}/`] }));
	await browser.run(await browser.wake(), 'chrome.storage.local.set({ seen: true, preview: false })'); // No window, neither before nor after the first note.
	await browser.rest();
}
/** Answers the question that knips asks after its installation with Obsidian, and closes its page. Versions before it have none. */
async function closeQuestion({ browser }) {
	await browser.run(await browser.wake(), 'chrome.storage.local.set({ direct: false, seen: true, preview: false })');
	await browser.rest();
	for (const end = Date.now() + 3000; Date.now() < end; await sleep(100)) {
		const page = (await browser.targets('page')).find(({ url }) => url.endsWith('/options.html?first'));
		if (page) return browser.call('Target.closeTarget', { targetId: page.targetId });
	}
}
/** Chooses the folder in the options as a user does, with real clicks on the dialogs of the browser. */
async function chooseFolder({ browser, screen, home }) {
	await closeQuestion({ browser });
	fs.mkdirSync(path.join(home, 'documents/Clippings'), { recursive: true });
	fs.writeFileSync(path.join(home, '.config/user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/documents"\n');
	const page = async (open) => {
		const { targetId } = open ? await browser.call('Target.createTarget', { url: `chrome-extension://${browser.id}/options.html` }) : (await browser.targets('page')).find(({ url }) => url.endsWith('/options.html'));
		const sessionId = await browser.attach(targetId);
		await sleep(1000);
		return { targetId, run: (expression) => browser.run(sessionId, expression, { userGesture: true, awaitPromise: false }) };
	};
	const first = await page(true);
	await first.run(`document.querySelector('[value=direct]').click(); document.getElementById('pick').click()`);
	await sleep(2000);
	await screen.click(217, 185); // The only folder in the list.
	await sleep(300);
	await screen.click(1178, 879); // Open
	await sleep(1200);
	await screen.click(807, 206); // Allow. The name of a build can take one line or two.
	await sleep(1500);
	const second = await page(false);
	await second.run(`document.getElementById('allow').click()`);
	await sleep(1500);
	await screen.click(281, 334); // Allow on every visit
	await sleep(1500);
	const last = await page(false);
	const state = await last.run(`document.getElementById('picked').textContent + ': ' + document.getElementById('place-status').textContent`);
	if (!/^Clippings: Ready/.test(state)) throw new Error(`The folder could not be chosen: ${state}`);
	await browser.call('Target.closeTarget', { targetId: last.targetId });
}
const preview = async (o) => { await o.browser.run(await o.browser.wake(), `chrome.storage.local.set({ preview: true }).then(() => chrome.action.setPopup({ popup: 'popup.html' }))`); await o.browser.rest(); };
/** Only the window. `ready`: its button can be used and text is there. The end: all of the text is there and drawn, which knips does after the start of a long note. */
const onlyWindow = (ready, field) => async (o) => {
	const it = await openWindow(o, 'popup.html', ready);
	const end = await o.browser.run(it.sessionId, `new Promise((done) => { const frame = (next) => requestAnimationFrame(() => setTimeout(next)); frame(() => frame(() => done(Date.now()))); })`);
	return { ...it, end, text: await o.browser.run(it.sessionId, `document.getElementById('${field}').value`), finish: it.close };
};
const CLIPPER_READY = `document.getElementById('note-content-field')?.value && document.getElementById('clip-btn')?.textContent.trim()`;
const KNIPS_READY = `document.getElementById('save').disabled === false && document.getElementById('text').value`;
/** A window with a robot that presses its button in the moment it can be used: no person is that fast. */
const pressButton = (folder, ready, button) => async (o) => {
	const it = await openWindow(o, 'popup.html', ready);
	const wait = expectFile(folder(o));
	try {
		await o.browser.call('Runtime.evaluate', { expression: `document.getElementById('${button}').click()`, userGesture: true }, it.sessionId);
		return { ...it, ...file(await wait.done, it.start), finish: it.close };
	} finally { wait.cancel(); }
};
const knipsWindow = onlyWindow(KNIPS_READY, 'text');
const clipperButton = (folder) => pressButton(folder, CLIPPER_READY, 'clip-btn');
const store = (area, value) => async ({ browser }) => { await browser.run(await browser.wake(), `chrome.storage.${area}.set(${JSON.stringify(value)})`); await browser.rest(); };
const wasm = (dist) => path.join(dist, 'chrome');
const linux = (dist) => path.join(dist, 'knips-linux-x86_64/extension');

/**
 * `folder(dist, rivals)`: the unpacked extension. `key`: the shortcut, else the button in the toolbar. `end`: what
 * "done" means. `command`: a shortcut that Chromium left unassigned and that a user would set by hand.
 * `obsidian`: whether a running Obsidian writes the file. `actions`: what a user has to do.
 */
export const clippers = [
	{ id: 'knips-program', name: 'knips with the program', group: 'knips', folder: linux, key: 'alt+shift+k', end: 'file', actions: 1, setup: connectHost, click: toFile(notes) },
	{ id: 'knips-program-defuddle', name: 'knips with the program, read by Defuddle', group: 'knips', folder: (dist, _, home) => onlyDefuddle(linux(dist), home), key: 'alt+shift+k', end: 'file', actions: 1, setup: connectHost, click: toFile(notes) },
	{ id: 'knips-store', name: 'knips from the store, with Obsidian', group: 'knips', folder: wasm, key: 'alt+shift+k', end: 'file', obsidian: true, actions: 1, setup: closeQuestion, click: toFile(vault) },
	{ id: 'knips-store-direct', name: 'knips from the store, saves directly', group: 'knips', folder: wasm, key: 'alt+shift+k', end: 'file', actions: 1, setup: chooseFolder, click: toFile(({ home }) => [path.join(home, 'documents/Clippings')]) },
	{ id: 'knips-store-defuddle', name: 'knips from the store, read by Defuddle', group: 'knips', folder: (dist, _, home) => onlyDefuddle(wasm(dist), home), key: 'alt+shift+k', end: 'file', obsidian: true, actions: 1, setup: closeQuestion, click: toFile(vault) },
	{ id: 'knips-program-preview', name: 'knips with the program, preview', group: 'knips', folder: linux, key: 'alt+shift+k', end: 'window', actions: 2, setup: async (o) => { await connectHost(o); await preview(o); }, click: knipsWindow },
	{ id: 'knips-store-preview', name: 'knips from the store, preview', group: 'knips', folder: wasm, key: 'alt+shift+k', end: 'window', actions: 2, setup: async (o) => { await closeQuestion(o); await preview(o); }, click: knipsWindow },
	{ id: 'knips-store-button', name: 'knips from the store, preview and Obsidian', group: 'knips', folder: wasm, key: 'alt+shift+k', end: 'file', obsidian: true, actions: 2, setup: async (o) => { await closeQuestion(o); await preview(o); }, click: pressButton(vault, KNIPS_READY, 'save') },
	{ id: 'knips-store-direct-button', name: 'knips from the store, preview, saves directly', group: 'knips', folder: wasm, key: 'alt+shift+k', end: 'file', actions: 2, setup: async (o) => { await chooseFolder(o); await preview(o); }, click: pressButton(({ home }) => [path.join(home, 'documents/Clippings')], KNIPS_READY, 'save') },
	{ id: 'owc-file', name: 'Obsidian Web Clipper, saves a file', group: 'rival', rival: 'owc', end: 'file', actions: 2, setup: store('sync', { general_settings: { saveBehavior: 'saveFile' } }), click: clipperButton(downloads) },
	{ id: 'owc-obsidian', name: 'Obsidian Web Clipper, button', group: 'rival', rival: 'owc', end: 'file', obsidian: true, actions: 2, click: clipperButton(vault) },
	{ id: 'owc-window', name: 'Obsidian Web Clipper, window', group: 'rival', rival: 'owc', end: 'window', actions: 2, click: onlyWindow(CLIPPER_READY, 'note-content-field') },
	{ id: 'owc-quick', name: 'Obsidian Web Clipper, shortcut', group: 'rival', rival: 'owc', key: 'alt+shift+o', end: 'file', obsidian: true, actions: 1, click: async (o) => {
		const wait = expectFile(vault(o), /\.md$/, 5000);
		const popup = o.browser.next(({ type, url }) => type === 'page' && url.endsWith('/popup.html')).catch(() => {});
		const start = await o.fire();
		const close = async () => { const it = await Promise.race([popup, sleep(1500)]); if (it) await o.browser.call('Target.closeTarget', { targetId: it.targetId }).catch(() => {}); };
		try { return { ...file(await wait.done, start), finish: close }; } catch (error) { await close(); throw error; } finally { wait.cancel(); }
	} },
	{ id: 'marksnip', name: 'MarkSnip', group: 'rival', rival: 'marksnip', key: 'alt+shift+d', end: 'file', actions: 1, setup: store('sync', { includeTemplate: true }), click: toFile(downloads) },
	{ id: 'mwc', name: 'Markdown Web Clipper', group: 'rival', rival: 'mwc', key: 'alt+shift+c', command: ['clip_default', 'Alt+Shift+C'], end: 'file', actions: 1, click: toFile(downloads) },
	{ id: 'mdthispage', name: '.MD this page', group: 'rival', rival: 'mdthispage', end: 'file', actions: 1, setup: store('sync', { settings: { oneClickEnabled: true, oneClickAction: 'download', format: { includeImages: true, includeLinks: true } } }), click: toFile(downloads) },
	{ id: 'llmfeeder', name: 'LLMFeeder', group: 'rival', rival: 'llmfeeder', key: 'alt+shift+d', end: 'file', actions: 1, click: toFile(downloads) },
	{ id: 'cpdown', name: 'cpdown', group: 'rival', rival: 'cpdown', end: 'clipboard', actions: 1, setup: async ({ browser }) => { await browser.call('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); }, click: async (o) => {
		const copied = new Promise((r) => { o.screen.copied = r; });
		try {
			const start = await o.fire();
			const end = await inTime(copied, 'the clipboard');
			const sessionId = await o.browser.attach(o.tab.targetId);
			const text = await o.browser.run(sessionId, 'navigator.clipboard.readText()');
			return { start, end, text };
		} finally { o.screen.copied = undefined; }
	} },
	{ id: 'singlefile', name: 'SingleFile (saves HTML)', group: 'other', rival: 'singlefile', end: 'file', actions: 1, click: toFile(downloads, /\.html$/) },
];
export const folderOf = (it, { dist = path.join(root, 'dist'), rivals, home }) => (it.rival ? path.join(rivals, it.rival, 'chrome') : it.folder(dist, rivals, home));
