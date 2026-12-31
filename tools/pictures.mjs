// Makes the pictures for the README and the stores again: node tools/pictures.mjs
// Everything of knips in them is real: its pages, the badge with its times, and the note as the host program wrote it.
// The websites are made up here, and the window around them is drawn, because a browser without a screen has none.
// Needs build/knips-host and build/reader.wasm (npm test makes both), chromium, magick and the fonts IBM Plex Sans and Mono.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { manifestFor } from './manifests.mjs';
import { badge, call, catchTabs, click, dir, extension, files, html, open, root, run, skip, sleep, start, stop, targets, until } from '../test/chromium.js';

if (skip) throw new Error(skip);
const out = `${root}/docs/images`;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-pictures-'));
fs.mkdirSync(`${out}/store`, { recursive: true });

// ---------------------------------------------------------------------------------------------
// The made-up web

const FERN = 'https://garden.example/repotting-a-fern';
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Repotting a fern</title>
<meta name="author" content="Mara Field"><meta name="description" content="When a fern needs a bigger pot, and how to move it.">
<style>
	body { margin: 0; background: #fff; color: #24302a; font: 17px/1.55 'IBM Plex Sans', sans-serif; }
	nav { display: flex; gap: 24px; padding: 14px 32px; background: #dfe9df; font-size: 15px; } nav b { margin-right: auto; }
	#all { display: flex; gap: 32px; padding: 20px 32px; } article { flex: 1; }
	aside { flex: 0 0 150px; font-size: 14px; color: #5a675f; } aside p { padding: 10px; background: #f0f3f0; margin: 0 0 12px; }
	h1 { margin: 0 0 6px; font-size: 32px; line-height: 1.2; } h2 { margin: 20px 0 6px; font-size: 21px; }
	p { margin: 0 0 12px; } .by { color: #5a675f; font-size: 14px; } blockquote { margin: 12px 0; padding-left: 14px; border-left: 3px solid #9db8a1; }
</style>
<nav><b>The Garden Shed</b><a href="/plants">Plants</a><a href="/tools">Tools</a><a href="/about">About</a></nav>
<div id="all"><article><h1>Repotting a fern</h1><p class="by">By Mara Field, <time datetime="2026-03-14">14 March 2026</time></p>
<p>A fern that dries out within a day has usually filled its pot with roots. Spring is a good time to give it more room, because new leaves are about to grow.</p>
<h2>What you need</h2><ul><li>a pot about <strong>three centimetres</strong> wider than the old one</li><li>loose soil that holds water</li><li>a saucer</li></ul>
<h2>How to do it</h2><ol><li>Water the fern an hour before.</li><li>Turn the pot over and ease the plant out.</li><li>Loosen the outer roots with your fingers.</li><li>Set it as deep as it stood before, fill up with soil and water it again.</li></ol>
<blockquote><p>Keep it out of the sun for a week. It has enough to do.</p></blockquote>
<p>Some old leaves turn brown afterwards. Cut them off close to the soil, new ones follow within a few weeks.</p></article>
<aside><p>Newsletter: one plant every Sunday</p><p>Also read: Five herbs for a dark kitchen</p></aside></div></html>`;

const BOOKMARKS = {
	Garden: { '': [[FERN, 'Repotting a fern'], ['https://garden.example/dark-kitchen-herbs', 'Five herbs for a dark kitchen']], Balcony: [['https://balcony.example/tomatoes', 'Tomatoes in a bucket'], ['https://balcony.example/wind', 'Plants that stand the wind']] },
	Kitchen: { '': [['https://bread.example/rye', 'A slow rye bread'], ['https://bread.example/starter', 'Feeding a starter'], ['https://soup.example/lentils', 'Lentil soup for two days']], 'To try': [['https://soup.example/cold-cucumber', 'Cold cucumber soup']] },
	Workshop: { '': [['https://workshop.example/dovetail', 'Your first dovetail'], ['https://workshop.example/old-page', 'Sharpening a chisel'], ['https://workshop.example/plans.pdf', 'Plans for a stool']] },
};
const anchors = (links) => links.map(([url, title]) => `<DT><A HREF="${url}">${title}</A>`).join('\n');
const folders = (tree) => Object.entries(tree).map(([name, it]) => (name ? `<DT><H3>${name}</H3><DL><p>${Array.isArray(it) ? anchors(it) : folders(it)}</DL><p>` : anchors(it))).join('\n');
const EXPORT = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>${folders(BOOKMARKS)}<DT><A HREF="https://birds.example/swifts">Where swifts sleep</A></DL>`;
const TITLES = new Map([...EXPORT.matchAll(/HREF="([^"]*)">([^<]*)/g)].map(([, url, title]) => [url, title]));

function web({ href }) {
	if (href === FERN) return html(PAGE);
	const title = TITLES.get(href);
	if (!title || href.endsWith('/old-page')) return [404, 'text/html', '<title>Not found</title><p>There is nothing here.'];
	return html(`<title>${title}</title><article><h1>${title}</h1><p>${`This page about ${title.toLowerCase()} is made up. `.repeat(20)}</p></article>`);
}

// ---------------------------------------------------------------------------------------------
// Taking pictures

const data = (file) => `data:image/png;base64,${fs.readFileSync(file, 'base64')}`;
const art = (name) => data(`${root}/extension/art/${name}.png`);

const drawn = (it) => run('document.fonts.ready.then(() => Promise.all([...document.images].map((image) => image.decode()))).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => 0)', it);

/** A picture of what a tab shows. Without a height it is all of the page. */
async function shoot(it, { width, height, scale = 1, dark = false }) {
	await call('Target.activateTarget', { targetId: it.targetId }); // A tab in the background draws nothing.
	await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }, it.sessionId);
	await call('Emulation.setScrollbarsHidden', { hidden: true }, it.sessionId);
	const size = (h) => call('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: scale, mobile: false }, it.sessionId);
	await size(height ?? 100);
	if (!height) await size(await run('Math.ceil(document.documentElement.getBoundingClientRect().height)', it));
	await drawn(it);
	return Buffer.from((await call('Page.captureScreenshot', { format: 'png' }, it.sessionId)).data, 'base64');
}
const uri = (png) => `data:image/png;base64,${png.toString('base64')}`;

function magick(...args) {
	const { status, stderr } = spawnSync('magick', args, { encoding: 'utf8' });
	if (status !== 0) throw new Error(stderr);
}

/** Writes a PNG without transparency, which the stores ask for. */
function write(name, png) {
	const file = `${temp}/picture.png`;
	fs.writeFileSync(file, png);
	magick(file, '-alpha', 'off', '-strip', '-define', 'png:color-type=2', '-define', 'png:compression-level=9', `${out}/${name}`);
}

async function attachTo(address) {
	const { targetId } = await until(async () => (await targets()).find(({ url }) => url === address), address);
	return { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }) };
}

async function show(page) {
	const address = `chrome-extension://${extension}/${page}`;
	await call('Target.createTarget', { url: address });
	const it = await attachTo(address);
	await until(() => run('document.readyState === "complete"', it), page);
	await sleep(300);
	return it;
}

/** The size that the browser gives the preview. */
const POPUP = { width: 484, height: 582 };

/** The preview in a tab, because this browser cuts the real window off at its small screen. Only which tab it is about is told to it. */
async function popup() {
	const tab = await open(FERN, web);
	const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
	const it = { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }), tab };
	await call('Page.enable', {}, it.sessionId);
	await call('Page.addScriptToEvaluateOnNewDocument', { source: `if (globalThis.chrome?.tabs) chrome.tabs.query = async () => [{ id: ${tab.id}, url: ${JSON.stringify(FERN)} }];` }, it.sessionId);
	await call('Page.navigate', { url: `chrome-extension://${extension}/popup.html` }, it.sessionId);
	await until(() => run(`document.getElementById('head')?.textContent === 'ready to operate.'`, it), 'the preview');
	const height = await run('document.documentElement.getBoundingClientRect().height', it);
	if (Math.abs(height - POPUP.height) > 1) throw new Error(`The preview is ${height} pixels high now.`);
	// The ring around the button only shows with the keyboard.
	await run('document.activeElement.blur()', it);
	return it;
}

const STYLE = `
	* { box-sizing: border-box; margin: 0; }
	body { background: #161616; color: #ede7db; font-family: 'IBM Plex Sans', sans-serif; overflow: hidden; }
	.knips { image-rendering: pixelated; display: block; }
	.name { font-weight: 600; letter-spacing: -0.035em; line-height: 1; } .name i { color: #ec354b; font-style: normal; }
	.window { position: absolute; overflow: hidden; border-radius: 8px; border: 1px solid #45484c; background: #303030; }
	.bar { display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 12px; }
	.address { flex: 1; min-width: 0; height: 32px; padding: 0 14px; border-radius: 6px; background: #161616; color: #a6adb5; font: 14px/32px 'IBM Plex Mono', monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.icon { position: relative; width: 32px; height: 32px; flex: none; }
	.badge { position: absolute; right: -6px; bottom: -5px; min-width: 20px; padding: 0 4px; border-radius: 3px; color: #fff; font-size: 12px; line-height: 16px; font-weight: 600; text-align: center; box-shadow: 0 0 0 1px #45484c; }
	.over { position: absolute; box-shadow: 0 8px 30px #000a; border-radius: 6px; }`;
/** Puts pictures and texts together on a page of its own. */
async function compose(canvas, body, { width, height, scale = 1 }) {
	const { frameTree } = await call('Page.getFrameTree', {}, canvas.sessionId);
	await call('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8"><style>${STYLE}</style>${body}` }, canvas.sessionId);
	return shoot(canvas, { width, height, scale });
}
const newCanvas = async () => {
	const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
	return { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }) };
};

const escape = (text) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt()};`);
const ICON = data(`${root}/extension/icon32.png`);
/** The drawn window of a browser. `inside` is a picture below the bar. */
const browser = ({ x, y, width, height, address, inside, mark, pressed }) => `<div class="window" style="left:${x}px;top:${y}px;width:${width}px;height:${height}px">
	<div class="bar"><div class="address">${escape(address)}</div><div class="icon" style="${pressed ? 'outline:6px solid #53595f;border-radius:1px;background:#53595f' : ''}"><img src="${ICON}">${mark?.text ? `<span class="badge" style="background:${mark.color}">${mark.text}</span>` : ''}</div></div>
	<img src="${inside}" style="display:block;width:${width - 2}px"></div>`;

// ---------------------------------------------------------------------------------------------
// The README, with the host program

/** Copies the extension. The question for the access to all websites cannot be answered here, so it has it already. */
function copy(change = (it) => it) {
	const folder = fs.mkdtempSync(`${temp}/extension-`);
	fs.cpSync(`${root}/extension`, folder, { recursive: true });
	const { optional_host_permissions: host_permissions, ...manifest } = change(JSON.parse(fs.readFileSync(`${folder}/manifest.json`)));
	fs.writeFileSync(`${folder}/manifest.json`, JSON.stringify({ ...manifest, host_permissions }));
	return folder;
}

const act = (expression, it) => call('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true }, it.sessionId);

/** The import page after it got the bookmarks. */
async function importPage() {
	const it = await show('import.html');
	await act(`{
		const data = new DataTransfer();
		data.items.add(new File([${JSON.stringify(EXPORT)}], 'bookmarks.html'));
		const input = document.getElementById('file');
		input.files = data.files;
		input.dispatchEvent(new Event('change'));
	}`, it);
	await until(() => run(`document.getElementById('count').textContent === '11 pages'`, it), 'the links');
	return it;
}

async function runImport(it) {
	const end = await catchTabs(web);
	await act(`document.getElementById('start').click()`, it);
	await until(() => run(`document.getElementById('state').textContent === 'Done'`, it), 'the import', 60_000)
		.catch(async (error) => { throw new Error(`${error.message}: ${await run('document.body.innerText', it)}`); });
	await end();
	await run(`document.getElementById('failures').open = true; document.activeElement.blur()`, it);
}

async function demo() {
	const size = { width: 1200, height: 675 };
	const window = { x: 24, y: 24, width: 700, height: 627, address: FERN.replace('https://', '') };
	const tab = await open(FERN, web);
	const inside = uri(await shoot(tab, { width: window.width - 2, height: window.height - 54 }));
	// Notes when the click arrives and when the badge changes. Everything else is as always.
	await run(`globalThis.log = [];
		chrome.action.onClicked.addListener(() => { log.push({ at: Date.now(), click: true }); });
		for (const name of ['setBadgeText', 'setBadgeBackgroundColor', 'setTitle']) {
			const real = chrome.action[name].bind(chrome.action);
			chrome.action[name] = (it) => { log.push({ at: Date.now(), ...it }); return real(it); };
		}; 0`);
	await click(tab);
	await badge(tab, /^OK$/);
	const log = await run('log');
	const [file] = files('Clippings');
	const note = fs.readFileSync(`${dir}/Clippings/${file}`, 'utf8');
	const clicked = log.find((it) => it.click).at;
	const after = (text) => {
		const i = log.findIndex((it) => it.text === text);
		return { text, at: log[i].at - clicked, color: log.slice(0, i).findLast((it) => it.color && !('text' in it) && it.color !== '#ffffff').color };
	};
	const working = after('…');
	const ok = after('OK');
	const tooltip = log.findLast((it) => it.title).title;
	console.log(`Demo: OK ${ok.at} ms after the click. ${JSON.stringify(tooltip)}`);

	const canvas = await newCanvas();
	const target = [window.x + window.width - 49, window.y + 24]; // Beside the badge.
	const from = [430, 420];
	const frames = [];
	/** `t` is how far the pointer is, from 0 to 1. */
	const frame = async (ms, { t = 1, mark, pressed, done, tip } = {}) => {
		const [x, y] = from.map((start, i) => start + (target[i] - start) * (t * t * (3 - 2 * t)));
		const body = `${browser({ ...window, inside, mark, pressed })}
			<div class="window" style="left:748px;top:24px;width:428px;height:627px;background:#232323">
				<div class="bar" style="background:#303030;font:14px 'IBM Plex Mono',monospace;color:#a6adb5">Clippings${done ? `/<b style="color:#ede7db;margin-left:-12px;font-weight:600">${escape(file)}</b>` : ''}</div>
				${done ? `<pre style="padding:14px 16px;font:12.5px/18px 'IBM Plex Mono',monospace;white-space:pre-wrap">${escape(note)}</pre>` : ''}
			</div>
			${tip ? `<div class="over" style="right:${size.width - target[0] - 24}px;top:${target[1] + 36}px;padding:8px 12px;background:#ede7db;color:#161616;font-size:14px;line-height:20px;white-space:pre-line">${escape(tooltip)}</div>` : ''}
			<svg style="position:absolute;left:${x}px;top:${y}px" width="18" height="24" viewBox="0 0 12 16"><path d="M.7.7v12l3-2.700 2 4.600 2-.9-2-4.400h4z" fill="#161616" stroke="#fff"/></svg>`;
		const name = `${temp}/${String(frames.length).padStart(3, '0')}.png`;
		fs.writeFileSync(name, await compose(canvas, body, size));
		frames.push([name, ms]);
	};
	await frame(1200, { t: 0 });
	for (let i = 1; i < 16; i++) await frame(40, { t: i / 16 });
	await frame(400);
	// This is as long as it really took. The badge changes within the first milliseconds. Browsers show no frame for less than 11.
	await frame(Math.max(ok.at, 11), { pressed: true, mark: working });
	await frame(1000, { mark: ok, done: true });
	await frame(3500, { mark: ok, done: true, tip: true });
	magick(...frames.flatMap(([name, ms]) => ['-delay', `${ms}x1000`, name]), '-loop', '0', '-define', 'webp:lossless=true', '-define', 'webp:method=6', `${out}/demo.webp`);
}

async function readme() {
	await start(copy());
	fs.mkdirSync(`${dir}/Clippings`);
	fs.writeFileSync(`${dir}/.config/knips/config`, 'folder = ~/Clippings\n');
	await demo();
	fs.rmSync(`${dir}/Clippings/${files('Clippings')[0]}`);

	const preview = await popup();
	for (const dark of [false, true]) write(`popup-${dark ? 'dark' : 'light'}.png`, await shoot(preview, { ...POPUP, scale: 2, dark }));

	const page = await importPage();
	write('import.png', await shoot(page, { width: 760, scale: 2 }));
	await runImport(page);
	console.log(`Import: ${files('Clippings').join(', ')}`);
	// Only the result, the rest of the page is in the other picture.
	await run(`document.getElementById('input').hidden = document.getElementById('choose').hidden = true`, page);
	write('import-result.png', await shoot(page, { width: 760, scale: 2 }));
	await stop();
}

// ---------------------------------------------------------------------------------------------
// The stores, with their version

async function stores() {
	const folder = copy((manifest) => manifestFor('chrome', manifest));
	fs.copyFileSync(`${root}/build/reader.wasm`, `${folder}/reader.wasm`);
	await start(folder);
	const canvas = await newCanvas();
	const big = { width: 1280, height: 800 };
	const window = { x: 392, y: 40, width: 848, height: 720 };
	const view = { width: window.width - 2, height: window.height - 54 };
	const words = (picture, text, small = '') => `<img class="knips" src="${art(picture)}" style="position:absolute;left:40px;top:52px;width:288px;height:224px">
		<p style="position:absolute;left:44px;top:316px;width:312px;font-size:32px;line-height:40px;font-weight:600;letter-spacing:-0.01em">${text}<span style="display:block;margin-top:20px;color:#a6adb5;font-size:20px;line-height:28px;font-weight:400;letter-spacing:0">${small}</span></p>
		<p class="name" style="position:absolute;left:44px;bottom:44px;font-size:44px">knips<i>.</i></p>`;

	const preview = await popup();
	const box = await shoot(preview, POPUP);
	const article = uri(await shoot(preview.tab, view));
	write('store/1-preview.png', await compose(canvas, `${words('cut', 'Saves the current page as a Markdown note in your Obsidian vault.', 'With the preview on, you can change the name and the text first.')}
		${browser({ ...window, address: FERN.replace('https://', ''), inside: article })}
		<img class="over" src="${uri(box)}" style="right:${1280 - window.x - window.width + 12}px;top:${window.y + 58}px;width:${POPUP.width}px">`, big));

	const page = await importPage();
	// The dialog for the folder cannot be answered here either. This is a folder that the browser keeps for the extension.
	await run(`globalThis.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Clippings', { create: true }); 0`, page);
	await act(`document.getElementById('pick').click()`, page);
	await until(() => run(`document.getElementById('picked').textContent === 'Clippings'`, page), 'the folder');
	await shoot(page, view);
	await run(`document.activeElement.blur(); document.getElementById('choose').scrollIntoView(); scrollBy(0, 2)`, page);
	write('store/2-links.png', await compose(canvas, `${words('extract', 'Save many links at once.', 'From exported bookmarks or a list. Each page becomes a note.')}
		${browser({ ...window, address: 'Save many links with knips', inside: uri(await shoot(page, view)) })}`, big));

	const options = await show('options.html');
	await shoot(options, view);
	await run(`document.activeElement.blur(); document.querySelector('form').scrollIntoView(); scrollBy(0, 8)`, options);
	write('store/3-options.png', await compose(canvas, `${words('proud', 'Choose where your notes go and what they look like.')}
		${browser({ ...window, address: 'Options of knips', inside: uri(await shoot(options, view)) })}`, big));

	write('store/tile.png', await compose(canvas, `<img class="knips" src="${art('extract')}" style="position:absolute;left:-20px;top:24px;width:216px;height:168px">
		<p class="name" style="position:absolute;left:182px;top:88px;font-size:84px">knips<i>.</i></p>
		<p style="position:absolute;left:28px;top:216px;font:500 18px/24px 'IBM Plex Mono',monospace">An irresponsibly fast web clipper.</p>`, { width: 440, height: 280 }));
	write('store/marquee.png', await compose(canvas, `<img class="knips" src="${art('cut')}" style="position:absolute;left:72px;top:84px;width:504px;height:392px">
		<p class="name" style="position:absolute;left:640px;top:150px;font-size:180px">knips<i>.</i></p>
		<p style="position:absolute;left:652px;top:356px;font:500 30px/44px 'IBM Plex Mono',monospace">An irresponsibly fast web clipper.<br><span style="color:#ff6275">Written in Blood.</span></p>`, { width: 1400, height: 560 }));
	await stop();
}

try {
	await readme();
	await stores();
} finally {
	await stop();
	fs.rmSync(temp, { recursive: true, force: true });
}
