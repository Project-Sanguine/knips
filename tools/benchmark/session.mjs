// One extension in one browser on its own screen, ready to be clicked again and again.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { now, quiet, root, sleep } from './common.mjs';
import { launch } from './browser.mjs';
import { obsidian, prepareObsidian, screen } from './screen.mjs';
import { folderOf, idOf } from './clippers.mjs';

export async function session(clipper, { base, net, dist, rivals, program, headless = false, trigger, pinned = true, more, extra, start = launch }) {
	const home = fs.mkdtempSync(path.join(base, `${clipper.id}-`));
	for (const name of ['downloads', 'Vault/Clippings']) fs.mkdirSync(path.join(home, name), { recursive: true });
	prepareObsidian(home);
	const folder = folderOf(clipper, { dist, rivals, home });
	const own = headless ? undefined : await screen();
	const reader = clipper.obsidian ? await obsidian(home, own.name) : undefined;
	const browser = await start({
		folder, home, rules: net.rules, display: own?.name, program, more,
		// Without a fixed place in the toolbar Chromium first moves the icon there, and every window opens a quarter of a second later.
		prefs: { extensions: { ...(pinned && { pinned_extensions: [idOf(folder)] }), ...(clipper.command && { commands: { [`linux:${clipper.command[1]}`]: { command_name: clipper.command[0], extension: idOf(folder), global: false } } }) }, download: { default_directory: path.join(home, 'downloads'), prompt_for_download: false }, protocol_handler: { allowed_origin_protocol_pairs: { [`chrome-extension://${idOf(folder)}`]: { obsidian: true } } }, ...extra },
	});
	if (headless) await browser.call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.join(home, 'downloads') });
	const o = { browser, home, screen: own, hostProgram: path.join(dist ?? path.join(root, 'dist'), 'knips-linux-x86_64/knips-host') };
	await clipper.setup?.(o);
	await browser.rest();
	await sleep(4000); // Nobody clicks at once after the installation. Until then Chromium keeps the optimised code of an extension.
	// Pages that some extensions open after they are installed.
	// One empty page has to stay, or the browser ends with the last page.
	await sleep(500);
	if (!browser.firefox) await browser.call('Target.createTarget', { url: 'about:blank' });
	for (const { targetId, url } of await browser.targets('page')) if (/^(https?|chrome-extension):/.test(url)) await browser.call('Target.closeTarget', { targetId }).catch(() => {});
	// With a shortcut of their own the others save at once, and their button opens a window.
	const key = (trigger === 'button' && clipper.group === 'knips') || headless ? undefined : clipper.key;

	const it = { clipper, browser, home, screen: own, obsidian: reader, folder };
	/** Loads the page, clicks and measures. Never fails: a failure is part of the result. */
	it.measure = async (page, { account = false, before, patience, keep = false, tab: open } = {}) => {
		const result = { who: clipper.id, page: page.id };
		let shot;
		let tab = open;
		let watch;
		try {
			tab ??= await browser.open(page.url);
			await before?.(it, tab);
			Object.assign(result, await quiet(undefined, patience));
			await own?.focus(browser.firefox ? 'firefox' : 'chrom');
			const groups = [browser.group, ...(reader ? [reader.group] : [])];
			const used = groups.map((g) => g.cpu());
			const memory = account ? groups.reduce((sum, g) => sum + g.memory(), 0) : 0;
			watch = account && groups.map((g) => g.watch());
			const fire = async () => { if (key) return own.press(key); const start = now(); await browser.press(tab); return start; };
			shot = await clipper.click({ ...o, tab, fire });
			result.start = shot.start;
			result.ms = shot.end - shot.start;
			if (shot.opened) result.opened = shot.opened - shot.start;
			if (shot.ready) result.ready = shot.ready - shot.start;
			// What still goes on belongs to the click: until all of it is quiet for a moment.
			for (let last = groups.map((g) => g.cpu()), i = 0; i < 30; i++) {
				await sleep(100);
				const next = groups.map((g) => g.cpu());
				if (next.every((x, n) => x - last[n] < 3)) break;
				last = next;
			}
			[result.cpu, result.cpuObsidian] = groups.map((g, i) => g.cpu() - used[i]);
			if (account) { result.memoryBefore = memory; result.memoryPeak = watch.reduce((sum, end) => sum + end(), 0); result.memoryAfter = groups.reduce((sum, g) => sum + g.memory(), 0); watch = undefined; }
			result.outcome = outcome(shot.text, page);
			result.bytes = Buffer.byteLength(shot.text);
			// Notes have the day in them, nothing else changes.
			result.hash = createHash('sha256').update(shot.text).digest('hex').slice(0, 12);
			result.text = shot.text;
		} catch (error) {
			result.outcome = 'nothing';
			result.error = error.message;
		} finally {
			watch && watch.forEach((end) => end());
			await shot?.finish?.();
			if (!keep) await tab?.close().catch(() => {});
			await it.tidy();
		}
		return result;
	};
	/** Removes what was saved and closes pages that an extension left open. */
	it.tidy = async () => {
		for (const name of ['downloads', 'Vault', 'Vault/Clippings', 'notes', 'documents/Clippings']) {
			const at = path.join(home, name);
			if (fs.existsSync(at)) for (const f of fs.readdirSync(at)) if (/\.(md|html|crdownload)$/.test(f) && !f.startsWith('Old note ')) fs.rmSync(path.join(at, f), { force: true });
		}
		for (const { targetId, url } of await browser.targets('page').catch(() => [])) if (url.startsWith('chrome-extension://')) await browser.call('Target.closeTarget', { targetId }).catch(() => {});
	};
	it.stop = async () => { await browser.stop(); reader?.stop(); own?.stop(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
	return it;
}

/** complete: the last piece of the text is there. empty: a note without text. incomplete: something is missing at the end. */
function outcome(text, { truth }) {
	const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
	if (!body) return 'empty';
	if (!truth?.must?.length) return 'saved';
	return truth.must.every((it) => text.includes(it)) ? 'complete' : 'incomplete';
}
