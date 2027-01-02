// Saves many pages at once. Each one is opened in a background tab, saved as by a click, and closed again.
import { alone, toNote } from './obsidian.js';
import { able, pick, safeName, unlessKnown, writer } from './folder.js';
import { ALL_SITES, IMPORT_TABS, cleanUp, clip, clipPlaylist, explain, find, fromScript, giveBack, inPage, isPlaylist, needsSetup, save, saveVideo, status, undo } from './common.js';
import { pageKey, readLinks, refusal } from './links.js';

/** So many tabs at once, but only one of each website. */
const TABS = 3;
/** All times in milliseconds. Between two pages of one website: */
const PAUSE = 1000;
const LOADING = 30_000;
/** Many pages fetch their text after they are loaded. So long knips waits for more of it. */
const GROWING = 3000;
/** With fewer letters than this it waits the whole time: there may only be a sign that something is loading. */
const SHORT = 500;
/** Then the tab is closed, whatever the page is doing. */
const TOO_LONG = 90_000;
/** After so many failures in a row a website is left alone. */
const GIVE_UP = 3;
/** The host makes no more folders inside each other. */
const DEPTH = 8;

const at = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

function element(name, text = '') {
	const it = document.createElement(name);
	it.textContent = text;
	return it;
}

/** Shows addresses with a reason each. They come from files and pages, so they are only text. */
const list = (box, entries) => box.replaceChildren(...entries.map(({ url, why }) => element('li', why ? `${url}: ${why}` : url)));

// ---------------------------------------------------------------------------------------------
// Where the notes go: through the host program, or into a folder that the user picks.
// Both have: base (the folder names of the usual folder), find(url), store(tabId, url, folders)
// write(title, text), video(fields, folders) for one of a playlist, and undo({ path, into }): { why it is still there } or
// { missing: true }. undo throws only if it would be the same with all other notes. judge(error) tells the errors apart
// that would be the same with every other page.

/** An error that would be the same with every other page. */
class Fatal extends Error {}

async function throughHost() {
	const { ok, message, path } = await status();
	if (!ok) throw new Error(message);
	/** A failure that has nothing to do with this page. One folder below can be locked while all others are fine. */
	const hopeless = (error) => {
		if (needsSetup(error) || /^(?:There is no folder|The template is missing|Template: )/.test(error.message)) return true;
		const [, what, where, why] = /^Could not (save in|make) (.*): (.*)$/.exec(error.message) ?? [];
		return Boolean(what) && (why !== 'Permission denied' || path === (what === 'make' ? where.slice(0, where.lastIndexOf('/')) : where));
	};
	const judge = (error) => (hopeless(error) ? new Fatal(explain(error)) : error);
	/** The folders made for this import, as paths. */
	const made = [];
	const add = (note) => {
		made.push(...note.made ?? []);
		return note;
	};
	return {
		base: path.split('/'),
		judge,
		find: (url) => find(url).catch((error) => { throw new Fatal(explain(error)); }),
		video: (fields, into) => saveVideo(fields, into).then(add),
		store: (tabId, url, into) => clip(tabId, false, into).then(add, (error) => { throw judge(error); }),
		write: async (title, text) => (await save(undefined, { title, text, url: '', into: [] })).path,
		undo: async ({ path: note, into }) => {
			const { ok: done, message: why } = await undo(note, into, made);
			return /^The note is no longer there/.test(why) ? { missing: true } : { why: done ? '' : why };
		},
	};
}

/** The same without the host program. Files of others are never touched. */
async function intoFolder(root) {
	const place = writer(root);
	const notes = await place.list(() => stopped);
	const write = (title, text, into, url) => place.write(title, text, into, url).catch((error) => {
		// Only a name can be the fault of one page.
		if (error instanceof TypeError) throw error;
		console.warn(error);
		throw new Fatal(error.name === 'QuotaExceededError' ? 'The disk is full.' : `The browser could not write into the folder “${root.name}”. Check that it is still there and not read-only.`);
	});

	/** Saves what clip.js found at this address, unless there is a note of it by now. */
	async function add(url, fields, into) {
		const { title, text } = await toNote(fields);
		// Another link can have led to the same page in the meantime.
		return unlessKnown(notes, url, async () => ({ path: await write(title, text, into.map(safeName), url) }));
	}

	return {
		base: [],
		judge: (error) => error,
		find: async (url) => notes.get(pageKey(url)),
		write,
		// Not with reader.wasm: a page made for it could stop this page here, but clip.js runs in a tab that can be closed.
		store: async (tabId, url, into) => add(url, await fromScript(tabId), into),
		video: (fields, into) => add(fields.url, fields, into),
		undo: ({ path }) => place.undo(path),
	};
}

// ---------------------------------------------------------------------------------------------
// One page

/** The tabs that are open now, and what to show for them. */
const tabs = new Map();
let stopped = false;

/** Whether this page is saving links and has the access to all websites. */
let running = false;

/** A page that asks whether it may be left can hold up the first call for ever, so there is a second one. */
async function close(tabId) {
	for (let i = 0; i < 5; i++) {
		if (await Promise.race([chrome.tabs.remove(tabId).then(() => true, () => true), sleep(1000)])) return;
	}
}

/** background.js closes these if this page crashes. */
const remember = () => chrome.storage.session.set({ [IMPORT_TABS]: [...tabs.keys()] });

/** An error that speaks for a website that is down or blocks. */
const siteError = (message, more) => Object.assign(new Error(message), { site: true, ...more });

/** Runs in the page. */
const probe = () => ({
	code: performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0,
	type: document.contentType,
	parsing: document.readyState === 'loading',
	length: document.body?.innerText.length ?? 0,
});

/** Waits until the page is loaded and its text stays the same, and returns { url, code, type }. */
async function ready(tabId) {
	const end = Date.now() + LOADING;
	let calm = 0;
	let before;
	for (;;) {
		// For a download the browser can also close the tab, if that was still quite new.
		const { url, pendingUrl, status: loading } = await chrome.tabs.get(tabId).catch(() => { throw new Error('There is no page at this address, or its tab was closed.'); });
		const late = Date.now() > end;
		if (late || (loading === 'complete' && !pendingUrl)) {
			// The browser keeps a tab without an address if it got a download instead of a page.
			if (!/^https?:/.test(url ?? '')) throw late ? siteError('The website did not answer.') : new Error('There is no page at this address.');
			const page = await inPage(tabId, { func: probe, injectImmediately: true }).catch((error) => {
				if (/error page/i.test(error.message)) throw siteError('The website cannot be reached.');
				if (/cannot access|cannot be scripted/i.test(error.message)) throw new Error('The browser does not allow access to this page.');
				// The page led on to another one just now.
			});
			if (page) {
				calm ||= Date.now() + GROWING;
				// A page that still waits for some picture is good enough.
				if (late && page.parsing) throw siteError(`The page was not loaded after ${LOADING / 1000} seconds.`);
				if (late || (page.length > SHORT && page.length === before) || Date.now() > calm) return { url, ...page };
			}
			before = page?.length;
		}
		await sleep(300);
	}
}

/** Saves the page of a link. Returns whether it had to be loaded. */
async function one(link, run) {
	const { url, title } = link;
	const into = run.keep ? link.folder.slice(0, DEPTH) : [];
	const earlier = await run.place.find(url);
	if (earlier) {
		run.known.push({ link, url, title, path: earlier });
		return false;
	}
	await leaving;
	const { id } = await chrome.tabs.create({ url: 'about:blank', active: false });
	let late = false;
	const timer = setTimeout(() => { late = true; close(id); }, TOO_LONG);
	try {
		tabs.set(id, url);
		remember();
		if (stopped) throw new Error('Stopped.');
		show(run);
		// In this order no page can make a sound first.
		await chrome.tabs.update(id, { muted: true });
		await chrome.tabs.update(id, { url });
		const page = await ready(id);
		const why = refusal(page.url);
		if (why) throw new Error(`The address leads to ${page.url}. ${why}`);
		if (page.code >= 400) {
			// A page that is gone says nothing about the rest of the website.
			const gone = page.code === 404 || page.code === 410;
			throw siteError(`The website answered with error ${page.code}.`, { site: !gone, busy: page.code === 429 || page.code === 503 });
		}
		if (!/html|xml|^text\/plain/.test(page.type)) throw new Error(`This is a file, not a page (${page.type}).`);
		if (isPlaylist(page.url)) {
			clearTimeout(timer); // It has hundreds of pages.
			const folders = into.slice(0, DEPTH - 1);
			const all = await clipPlaylist(id, (done, total) => {
				tabs.set(id, `${url} (video ${done} of ${total})`);
				show(run);
			}, folders, run.place).catch((error) => { throw run.place.judge(error); });
			for (const path of all.saved) run.saved.push({ link, url, title: path.split('/').pop().slice(0, -3), path, into: [...folders, all.title], savedAt: new Date() });
			if (all.known && !all.saved.length && ![...run.saved, ...run.known].some((note) => note.link === link)) run.known.push({ link, url, title: all.title });
			const missing = [
				all.stopped,
				all.failed.length && `${count(all.failed.length, 'video')} could not be loaded.`,
				!all.complete && 'YouTube did not send the whole list.',
			].filter(Boolean);
			// Another try would not change that.
			if (all.silent.length) run.silent.set(url, all.silent);
			const failure = all.failure && run.place.judge(all.failure);
			if (failure instanceof Fatal) throw failure;
			if (missing.length) throw siteError(`Playlist, ${count(all.saved.length, 'note')} saved. ${missing.join(' ')}`, { busy: all.busy });
			return true;
		}
		// The address can lead to a page that is already there.
		const there = await run.place.find(page.url);
		const store = async () => {
			// By now the page can have gone on to another address by itself.
			const { url: now } = await chrome.tabs.get(id);
			const no = refusal(now);
			if (no) throw new Error(`The address leads to ${now}. ${no}`);
			return run.place.store(id, page.url, into);
		};
		const note = there ? { known: there } : await store().catch(async (error) => {
			// A page with a long menu looks loaded, but its text can still be on the way.
			if (!/^knips found no text/.test(error.message) || stopped) throw error;
			await sleep(GROWING);
			return store();
		});
		if (note.known) run.known.push({ link, url, title, path: note.known });
		else run.saved.push({ link, url, title, path: note.path, into, savedAt: new Date() });
		return true;
	} catch (error) {
		throw late ? siteError(`The page was not done after ${TOO_LONG / 1000} seconds.`) : error;
	} finally {
		clearTimeout(timer);
		await close(id);
		tabs.delete(id);
		remember();
		show(run);
	}
}

/** Saves the pages of one website, one after the other. */
async function site(links, run) {
	let inARow = 0;
	const { hostname } = new URL(links[0].url);
	for (const [i, link] of links.entries()) {
		const rest = (why, from = i + 1) => {
			for (const later of links.slice(from)) run.failed.push({ link: later, why, untried: true });
			run.done += links.length - from;
		};
		if (stopped) return rest('Stopped before this page was loaded.', i);
		let loaded = true;
		let leave = '';
		try {
			loaded = await one(link, run);
			if (loaded) inARow = 0;
		} catch (error) {
			run.failed.push({ link, why: stopped && !(error instanceof Fatal) ? 'Stopped while this page was loading.' : explain(error), untried: stopped });
			if (error instanceof Fatal) {
				run.problem ||= error.message;
				stop();
			} else inARow = error.site ? inARow + 1 : 0;
			if (error.busy) leave = `${hostname} asks for a break. Try this page again later.`;
			else if (inARow >= GIVE_UP) leave = `${GIVE_UP} pages of ${hostname} failed in a row. Try this page again later.`;
		}
		run.done++;
		show(run);
		if (leave && !stopped) return rest(leave);
		if (loaded && i < links.length - 1 && !stopped) await sleep(PAUSE);
	}
}

/** Saves all these links and adds what happened to `run`. */
async function all(links, run) {
	const sites = Map.groupBy(links, ({ url }) => new URL(url).hostname.replace(/^www\./, ''));
	// The website with the most pages takes longest, so it comes first.
	const queue = [...sites.values()].sort((a, b) => b.length - a.length);
	const work = async () => {
		while (queue.length) {
			await site(queue.shift(), run);
			show(run);
		}
	};
	await Promise.all(Array.from({ length: TABS }, work));
	const order = new Map(run.links.map((link, i) => [link, i]));
	for (const notes of [run.saved, run.known]) notes.sort((a, b) => order.get(a.link) - order.get(b.link));
	// Those nobody tried come first the next time. Otherwise the same failures could keep them out forever.
	run.failed.sort((a, b) => Boolean(b.untried) - Boolean(a.untried));
}

// ---------------------------------------------------------------------------------------------
// The list of contents

/** The way from the usual folder to a note. */
function relative(base, path) {
	const names = path.split('/');
	let same = 0;
	while (same < base.length && base[same] === names[same]) same++;
	return [...base.slice(same).map(() => '..'), ...names.slice(same)].join('/');
}

/** Text of others that shall stay text in a note, also for plugins that run commands. */
const plain = (text) => text.replace(/[\\[\]<>`*_#$|%!]/g, '\\$&');

async function writeContents(run) {
	const notes = [...run.saved, ...run.known].filter(({ path }) => path);
	if (!notes.length) return;
	const lines = [];
	for (const [folder, inside] of Map.groupBy(notes, ({ link }) => link.folder.join(' / '))) {
		if (folder) lines.push('', `## ${plain(folder)}`, '');
		for (const { title, path } of inside) {
			const text = plain(title || path.split('/').pop().slice(0, -3));
			lines.push(`- [${text}](${encodeURI(relative(run.place.base, path)).replace(/[()#?&]/g, (c) => `%${c.charCodeAt().toString(16)}`)})`);
		}
	}
	// After another try there is a second list with everything. The first one may have been changed since.
	run.contents.push({ path: await run.place.write(`Saved links ${new Date().toLocaleDateString('sv')}`, `${lines.join('\n').trim()}\n`), into: [] });
}

// ---------------------------------------------------------------------------------------------
// The page

let found;
let tree;
let folder;
let current;
let busy = false;

/** The folders as { on, links: directly in it, children, box }. `on` counts for its own links. */
function grow(links) {
	const node = () => ({ on: true, links: [], children: new Map() });
	const root = node();
	for (const link of links) {
		let here = root;
		for (const name of link.folder) {
			if (!here.children.has(name)) here.children.set(name, node());
			here = here.children.get(name);
		}
		here.links.push(link);
	}
	return root;
}

const below = (node) => [...node.links, ...[...node.children.values()].flatMap(below)];
const chosen = (node) => [...(node.on ? node.links : []), ...[...node.children.values()].flatMap(chosen)];

function turn(node, on) {
	node.on = on;
	for (const child of node.children.values()) turn(child, on);
}

function check(node) {
	for (const child of node.children.values()) check(child);
	if (!node.box) return;
	const some = chosen(node).length;
	node.box.checked = some > 0;
	node.box.indeterminate = some > 0 && some < below(node).length;
}

function branch(name, node, own = false) {
	const item = element('li');
	const label = element('label');
	const box = element('input');
	box.type = 'checkbox';
	label.append(box, ` ${name} `, Object.assign(element('span', String(own ? node.links.length : below(node).length)), { className: 'quiet' }));
	item.append(label);
	if (own) {
		// Links outside of all folders.
		box.checked = true;
		box.addEventListener('change', () => { node.on = box.checked; choice(); });
		return item;
	}
	node.box = box;
	box.addEventListener('change', () => { turn(node, box.checked); choice(); });
	if (node.children.size) {
		const inside = element('ul');
		inside.append(...[...node.children].map((child) => branch(...child)));
		item.append(inside);
	}
	return item;
}

function choice() {
	check(tree);
	const n = chosen(tree).length;
	at('count').textContent = n === found.links.length ? count(n, 'page') : `${n} of ${count(found.links.length, 'page')}`;
	at('replaces').hidden = !current?.saved.length;
	at('start').disabled = busy || !n || (alone() && !folder);
}

function read(text, name) {
	if (busy) return;
	found = readLinks(text, name);
	const { links, skipped } = found;
	at('choose').hidden = !links.length && !skipped.length;
	at('input-problem').textContent = links.length ? '' : skipped.length ? 'There is no link here that knips can save.' : 'There are no links here.';
	at('problem').textContent = '';
	tree = grow(links);
	at('folders').hidden = !tree.children.size;
	at('keep').closest('p').hidden = !tree.children.size;
	at('tree').replaceChildren(...[...tree.children].map((child) => branch(...child)), ...(tree.links.length ? [branch('Not in a folder', tree, true)] : []));
	at('skipped').hidden = !skipped.length;
	at('skipped').open = false;
	at('skipped').querySelector('summary').textContent = `Left out: ${skipped.length}`;
	list(at('skipped').querySelector('ul'), skipped);
	choice();
}

/** What is going on right now. */
function show(run) {
	at('done').textContent = `${run.done} of ${count(run.total, 'page')}`;
	at('bar').max = run.total;
	at('bar').value = run.done;
	list(at('current'), [...tabs.values()].map((url) => ({ url })));
}

function showResult(run) {
	at('after').hidden = false;
	for (const name of ['saved', 'known', 'failed']) at(name).textContent = run[name].length;
	at('failures').hidden = at('again').hidden = !run.failed.length;
	list(at('failures').querySelector('ul'), run.failed.map(({ link, why }) => ({ url: link.url, why })));
	at('undo').hidden = !run.saved.length && !run.contents.length;
	at('silent').hidden = !run.silent.size;
	list(at('silent').querySelector('ul'), [...run.silent].map(([url, names]) => ({ url, why: names.join(', ') })));
}

/** Locks everything that would get in the way while something runs. */
function setBusy(on) {
	busy = on;
	for (const control of document.querySelectorAll('#input :is(input, textarea, button), #choose :is(input, button), #buttons button')) control.disabled = on;
	if (tree) choice();
}

function stop() {
	stopped = true;
	at('stop').disabled = true;
	for (const id of tabs.keys()) close(id);
}

let leaving;
/** The page goes on for a moment after the answer "Leave". It must not open another tab then, nobody would close it. */
const askFirst = (event) => {
	event.preventDefault();
	// The dialog holds up the first of the two.
	leaving = sleep(0).then(() => sleep(500));
};

/** Whether the pictures of the notes need the access as well, and so keep it. */
let keepAccess = false;
chrome.storage.onChanged.addListener(({ pictures }) => { if (pictures) keepAccess = pictures.newValue; });

/** Loads these links. `run` holds what an earlier try of the same import did. */
async function go(links, run) {
	at('problem').textContent = '';
	setBusy(true);
	try {
		// First of all, the browser only asks right after a click.
		if (!await chrome.permissions.request(ALL_SITES)) throw new Error('knips needs this access to open your links. Click Start again and allow it. knips gives it back when it is done.');
		// The access is the same for all pages like this one, so only one of them may run.
		await navigator.locks.request('import', { ifAvailable: true }, async (lock) => {
			if (!lock) throw new Error('Another knips tab is saving links already. Wait until it is done.');
			running = true;
			keepAccess = (await chrome.storage.local.get('pictures')).pictures;
			try {
				// Another page of knips may have given it back a moment ago.
				if (!await chrome.permissions.contains(ALL_SITES)) throw new Error('The access to the websites is gone again. Click Start once more.');
				stopped = false;
				if (!run.place) {
					at('looking').hidden = !alone();
					at('cancel').disabled = false;
					const place = alone() ? await intoFolder(folder) : await throughHost();
					// It would not know all notes.
					if (stopped) throw new Error('Stopped before anything was loaded.');
					run.place = place;
				}
				at('looking').hidden = true;
				Object.assign(run, { done: 0, total: links.length, problem: '', failed: run.failed.filter(({ link }) => !links.includes(link)) });
				current = run;
				for (const id of ['run', 'stop', 'keep-open', 'current']) at(id).hidden = false;
				at('after').hidden = true;
				at('undone').textContent = '';
				at('stop').disabled = false;
				at('result').textContent = '3. Saving';
				at('state').textContent = 'Running';
				at('state').className = 'state';
				show(run);
				at('stop').focus();
				addEventListener('beforeunload', askFirst);
				const before = run.saved.length;
				await all(links, run);
				if (run.list && (run.saved.length > before || !run.contents.length)) await writeContents(run).catch((error) => { run.problem ||= `The list of the saved pages is missing: ${explain(error)}`; });
			} finally {
				removeEventListener('beforeunload', askFirst);
				await giveBack();
				running = false;
			}
		});
		run.ended = new Date();
		for (const id of ['stop', 'keep-open', 'current']) at(id).hidden = true;
		at('result').textContent = '3. Result';
		at('state').textContent = run.problem ? `Stopped: ${run.problem}` : stopped ? 'Stopped' : 'Done';
		at('state').className = `state ${run.problem ? 'error' : 'done'}`;
		showResult(run);
		at('result').focus();
	} catch (error) {
		at('problem').textContent = explain(error);
		if (needsSetup(error)) chrome.runtime.openOptionsPage();
		at('problem').scrollIntoView({ block: 'center' });
	} finally {
		at('looking').hidden = true;
		setBusy(false);
	}
}

async function takeBack(run) {
	const notes = [...run.saved, ...run.contents].reverse();
	const edited = notes.length === 1 ? 'If you’ve edited it, it will be kept.' : 'Notes you’ve edited will be kept.';
	if (!confirm(alone() ? `Delete ${count(notes.length, 'note')} from this import? ${edited} This can’t be undone.` : `Move ${count(notes.length, 'note')} from this import to the trash?`)) return;
	setBusy(true);
	const left = new Set(notes);
	let missing = 0;
	let why = '';
	for (const note of notes) {
		at('undone').textContent = `Undo: ${notes.length - left.size} of ${notes.length}`;
		try {
			const problem = await run.place.undo(note);
			if (problem.missing) missing++;
			if (problem.why) why ||= problem.why;
			else left.delete(note);
		} catch (error) {
			// It would be the same with all others.
			why = explain(error);
			break;
		}
	}
	const gone = notes.length - left.size - missing;
	run.saved = run.saved.filter((note) => left.has(note));
	run.contents = run.contents.filter((note) => left.has(note));
	setBusy(false);
	showResult(run);
	at('undone').textContent = `${alone() ? 'Deleted' : 'Moved to the trash'}: ${count(gone, 'note')}.${missing ? ` Not found: ${missing}.` : ''}${left.size ? ` Still there: ${count(left.size, 'note')}. ${why}` : ''}`;
	at('result').focus();
}

function saveReport(run) {
	const note = ({ url, title, path, savedAt }) => ({ url, title, file: path && relative(run.place.base, path), savedAt });
	const report = {
		knips: chrome.runtime.getManifest().version,
		started: run.started,
		ended: run.ended,
		saved: run.saved.map(note),
		known: run.known.map(note),
		failed: run.failed.map(({ link, why }) => ({ url: link.url, why })),
		noTranscript: [...run.silent].map(([url, videos]) => ({ url, videos })),
		leftOut: run.leftOut,
	};
	const link = element('a');
	link.href = URL.createObjectURL(new Blob([`${JSON.stringify(report, null, '\t')}\n`], { type: 'application/json' }));
	link.download = `knips-import-${run.started.toLocaleDateString('sv')}.json`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

const readFile = async (file) => read(await file.text(), file.name);

at('file').addEventListener('change', () => { if (at('file').files[0]) readFile(at('file').files[0]); });
at('paste').addEventListener('submit', (event) => {
	event.preventDefault();
	read(at('text').value);
});
addEventListener('dragover', (event) => {
	event.preventDefault();
	document.body.classList.add('over');
});
addEventListener('dragleave', (event) => { if (!event.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', (event) => {
	event.preventDefault();
	document.body.classList.remove('over');
	const [file] = event.dataTransfer.files;
	if (file) readFile(file);
	else read(event.dataTransfer.getData('text'));
});
at('pick').addEventListener('click', async () => {
	try {
		folder = await pick() ?? folder;
	} catch ({ message }) {
		at('problem').textContent = message;
		return;
	}
	if (!folder) return;
	at('picked').textContent = folder.name;
	choice();
});
at('start').addEventListener('click', () => go(chosen(tree), {
	started: new Date(), saved: [], known: [], failed: [], contents: [], silent: new Map(), links: found.links, leftOut: found.skipped, keep: at('keep').checked, list: at('contents').checked,
}));
at('again').addEventListener('click', () => go(current.failed.map(({ link }) => link), current));
at('stop').addEventListener('click', stop);
at('cancel').addEventListener('click', stop);
at('undo').addEventListener('click', () => takeBack(current));
at('report').addEventListener('click', () => saveReport(current));
// Nobody would close them otherwise.
addEventListener('pagehide', () => {
	if (!running) return;
	for (const id of tabs.keys()) chrome.tabs.remove(id);
	if (!keepAccess) chrome.permissions.remove(ALL_SITES); // At once, this page is about to end.
});

if (alone()) {
	at('place').hidden = false;
	at('undo').textContent = 'Undo: delete the notes of this import';
	at('unable').hidden = able();
	at('input').hidden = !able();
}
cleanUp();
// A click on a playlist leads here if there is no folder for the notes yet.
const given = new URLSearchParams(location.search).get('link');
if (given && !at('input').hidden) {
	at('text').value = given;
	read(given);
	at('choose').scrollIntoView();
}
// The browser throws away tabs that nobody looks at for a while.
const { id } = await chrome.tabs.getCurrent();
await chrome.tabs.update(id, { autoDiscardable: false });
