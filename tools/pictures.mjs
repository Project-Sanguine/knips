// Makes the pictures for the README and the stores again: node tools/pictures.mjs
// Only those for the stores: node tools/pictures.mjs stores [folder with the packages in chrome/ and firefox/], by default build/store.
// Everything of knips in them is real: its pages, the badge, and the notes as it saved them. So is Obsidian in the pictures for the stores.
// The websites are made up here, and the window around them is drawn, because a browser without a screen has none.
// Needs build/knips-host and build/reader.wasm (npm test makes both), chromium, magick and the fonts IBM Plex Sans and Mono.
// For the stores also npm run store, firefox, obsidian, Xvfb, python3 and openssl.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './benchmark/marionette.mjs';
import { obsidian, prepareObsidian, screen } from './benchmark/screen.mjs';
import { serve } from './benchmark/server.mjs';
import { connect } from './devtools.mjs';
import { badge, call, catchTabs, click, dir, extension, files, html, open, root, run, skip, sleep, start, stop, targets, until } from '../test/chromium.js';

if (skip) throw new Error(skip);
const out = `${root}/docs/images`;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-pictures-'));
for (const name of ['chrome', 'firefox']) fs.mkdirSync(`${out}/store/${name}`, { recursive: true });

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

const VIDEO = 'https://www.youtube.com/watch?v=repotfern01';
const SPOKEN = [[0, 'This fern dries out within a day.'], [4, 'Its pot is full of roots.'], [9, 'So today it gets a bigger one.'], [15, 'Water it an hour before you start.'], [21, 'Then turn the pot over and ease the plant out.'], [28, 'Loosen the outer roots with your fingers.'], [34, 'Set it as deep as it stood before.'], [41, 'Fill up with soil and press it down a little.'], [48, 'Water it again and wait for the saucer to fill.'], [56, 'Keep it out of the sun for a week.']];

/** A fern of squares, for the video. */
function fern() {
	const dot = (x, y, w, h, fill) => `<rect x="${Math.round(x)}" y="${Math.round(y)}" width="${w}" height="${h}" fill="${fill}"/>`;
	/** A curved stem with leaflets that get shorter to the tip. */
	const frond = (dx, up, fall, n, light) => Array.from({ length: n }, (_, i) => {
		const x = 79 + dx * i, y = 54 - up * i + fall * i * i;
		const long = Math.max(1, Math.round(7 * Math.sin(Math.PI * Math.min(1, (i + 4) / (n + 4))) ** 0.8));
		return `${i > 4 && i % 2 ? dot(x, y - long, 1, long, light) + dot(x, y + 1, 1, long, '#4f7a5a') : ''}${dot(x, y, 2, 1, '#6f9b78')}`;
	}).join('');
	const fronds = [-1, 1].map((d) => frond(d, 0.35, 0.018, 46, '#6f9b78') + frond(d, 1.05, 0.024, 40, '#7fae88') + frond(d * 0.8, 1.7, 0.03, 34, '#8fb996') + frond(d * 0.4, 1.9, 0.026, 28, '#9fc7a5')).join('');
	return `<svg viewBox="0 0 160 90" shape-rendering="crispEdges">${dot(0, 0, 160, 90, '#2c3a33')}${dot(0, 70, 160, 20, '#3a2f2a')}${fronds}${dot(66, 54, 28, 5, '#d98a6a')}${dot(68, 59, 24, 15, '#b96a4c')}${dot(86, 59, 6, 15, '#99543a')}</svg>`;
}

/** A YouTube with one video. Its page is drawn here and does not look like the real one. */
function tube({ pathname }, body) {
	const title = 'Repotting a fern, step by step';
	if (pathname === '/watch') {
		return html(`<title>${title}</title><style>body { margin: 0; padding: 24px; background: #1d1d1d; color: #ede7db; font: 15px 'IBM Plex Sans', sans-serif; } svg { display: block; } i { display: block; height: 6px; background: linear-gradient(90deg, #ec354b 14%, #45484c 14%); } h1 { margin: 18px 0 6px; font-size: 22px; } p { margin: 0 0 14px; color: #a6adb5; line-height: 1.5; }</style>${fern()}<i></i><h1>${title}</h1><p>Mara Field</p><p>When a fern needs a bigger pot, and how to move it without breaking the young leaves. With a list of what you need.</p>`);
	}
	if (pathname.endsWith('/player')) {
		const video = { videoDetails: { videoId: 'repotfern01', title, author: 'Mara Field', shortDescription: 'When a fern needs a bigger pot, and how to move it.' } };
		// As the real one: only the request in the name of an app gets the subtitles.
		return [200, 'application/json', JSON.stringify(JSON.parse(body).context.client.clientName === 'WEB'
			? { ...video, microformat: { playerMicroformatRenderer: { uploadDate: '2026-03-14T09:00:00Z' } } }
			: { ...video, captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=repotfern01', languageCode: 'en', name: { simpleText: 'English' } }] } } })];
	}
	if (pathname === '/api/timedtext') return [200, 'text/xml', `<transcript>${SPOKEN.map(([at, text]) => `<text start="${at}" dur="4">${text}</text>`).join('')}</transcript>`];
	return [200, 'application/json', '{}'];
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
	await until(() => run(`document.getElementById('status')?.textContent === 'Ctrl+Enter saves'`, it), 'the preview');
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
function copy(from = `${root}/extension`) {
	const folder = fs.mkdtempSync(`${temp}/extension-`);
	fs.cpSync(from, folder, { recursive: true });
	const { optional_host_permissions: host_permissions, ...manifest } = JSON.parse(fs.readFileSync(`${folder}/manifest.json`));
	fs.writeFileSync(`${folder}/manifest.json`, JSON.stringify({ ...manifest, host_permissions }));
	return folder;
}

const act = (expression, it) => call('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true }, it.sessionId);

/** The import page after it got the bookmarks. */
async function importPage(links = EXPORT, count = 11) {
	const it = await show('import.html');
	await act(`{
		const data = new DataTransfer();
		data.items.add(new File([${JSON.stringify(links)}], 'bookmarks.html'));
		const input = document.getElementById('file');
		input.files = data.files;
		input.dispatchEvent(new Event('change'));
	}`, it);
	await until(() => run(`document.getElementById('count').textContent === '${count} pages'`, it), 'the links');
	return it;
}

async function runImport(it, answer = web) {
	const end = await catchTabs(answer);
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
// The stores, with their versions and the real Obsidian

const READ_LATER = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>${folders({ 'Read later': {
	Garden: { '': [[FERN, 'Repotting a fern'], ['https://garden.example/dark-kitchen-herbs', 'Five herbs for a dark kitchen']], Balcony: [['https://balcony.example/tomatoes', 'Tomatoes in a bucket'], ['https://balcony.example/wind', 'Plants that stand the wind']] },
	Kitchen: [['https://bread.example/rye', 'A slow rye bread'], ['https://bread.example/starter', 'Feeding a starter'], ['https://soup.example/lentils', 'Lentil soup for two days']],
	Workshop: [['https://workshop.example/dovetail', 'Your first dovetail'], ['https://workshop.example/chisel', 'Sharpening a chisel']],
} })}</DL>`;
const TOMATOES = `<title>Tomatoes in a bucket</title><meta name="author" content="Jon Reed"><article><h1>Tomatoes in a bucket</h1>
<p>A ten litre bucket with holes in the bottom is enough for one plant. Put it where the sun reaches it for half the day.</p>
<h2>Before you plant</h2><ul><li>Drill five holes as wide as a pencil.</li><li>Fill in a hand of gravel, then soil.</li><li>Push in a stick before the roots need the room.</li></ul>
<h2>In summer</h2><p>Water in the morning and do not wet the leaves. On hot days the bucket dries out twice.</p></article>`;
const TIDY = `---
source: {{url}}
author: {{author|wikilink}}
saved: {{date}}
tags: {{tags}}
---
{{content}}`;
/** The settings of the fifth picture. */
const RULES = { name: '{{date}} {{title}}', tags: 'garden, spring', template: TIDY };

/** What both browsers show. YouTube plays itself. */
const site = (url, body) => {
	if (url.host === 'www.youtube.com') return tube(url, body);
	if (url.pathname === '/tomatoes') return html(TOMATOES);
	if (url.pathname === '/chisel') return html(`<title>Sharpening a chisel</title><article><h1>Sharpening a chisel</h1><p>${'Flat side first, then the edge, and only then a finer stone. '.repeat(20)}</p></article>`);
	return web(url);
};

const homes = [];
/** The real Obsidian with an empty vault, on a screen that nobody sees. */
async function vault() {
	// Its socket lies in this folder and allows no long path.
	const home = fs.mkdtempSync(`${os.tmpdir()}/k-`);
	homes.push(home);
	const folder = prepareObsidian(home);
	fs.writeFileSync(`${folder}/.obsidian/appearance.json`, JSON.stringify({ theme: 'obsidian', showRibbon: false }));
	// These would only fill the bar at the bottom.
	fs.writeFileSync(`${folder}/.obsidian/core-plugins.json`, JSON.stringify(Object.fromEntries(['backlink', 'editor-status', 'sync', 'word-count'].map((it) => [it, false]))));
	const own = await screen();
	const app = await obsidian(home, own.name, ['--remote-debugging-port=0', '--ozone-platform=x11']);
	const { call: ask } = await connect(app.child);
	let sessionId;
	const tell = async (expression) => {
		const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	// It replaces its first window while it starts.
	await until(async () => {
		const found = (await ask('Target.getTargets')).targetInfos.find(({ type, url }) => type === 'page' && url.startsWith('app://'));
		if (found) ({ sessionId } = await ask('Target.attachToTarget', { targetId: found.targetId, flatten: true }));
		return found && tell('!!globalThis.app?.workspace?.layoutReady').catch(() => false);
	}, 'the vault', 30_000);
	return {
		home, folder, display: own.name, tell,
		/** The text of a note as soon as it is complete. */
		async note(name) {
			let size = 0;
			await until(async () => { await sleep(200); const before = size; size = fs.existsSync(`${folder}/${name}.md`) ? fs.statSync(`${folder}/${name}.md`).size : 0; return size && size === before; }, name);
			return fs.readFileSync(`${folder}/${name}.md`, 'utf8');
		},
		/** A picture of Obsidian with this note as it is read. `side` is the width of the list of files, `then` is done before the picture. */
		async look(name, { width, height, zoom = 1, side = 0, then = '' }) {
			await ask('Emulation.setDeviceMetricsOverride', { width: Math.round(width / zoom), height: Math.round(height / zoom), deviceScaleFactor: 2 * zoom, mobile: false }, sessionId);
			await tell(`(async () => {
				const { workspace } = app;
				const pause = (ms) => new Promise((r) => setTimeout(r, ms));
				for (let i = 0; i < 50 && !app.vault.getAbstractFileByPath(${JSON.stringify(`${name}.md`)}); i++) await pause(100);
				await workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(${JSON.stringify(`${name}.md`)}), { state: { mode: 'preview' } });
				workspace.rightSplit.collapse();
				${side ? `workspace.leftSplit.expand(); workspace.leftSplit.setSize(${side});` : 'workspace.leftSplit.collapse();'}
				await pause(500);
				${then}
				document.activeElement?.blur();
				await pause(700);
			})()`);
			return `data:image/png;base64,${(await ask('Page.captureScreenshot', { format: 'png' }, sessionId)).data}`;
		},
		stop() { app.stop(); own.stop(); },
	};
}
/** Folds or unfolds the properties, as a click on their heading does. Obsidian remembers it. */
const properties = (open) => `{ const box = document.querySelector('.workspace-leaf.mod-active .metadata-container'); if (box.classList.contains('is-collapsed') === ${open}) box.querySelector('.metadata-properties-heading').click(); }`;
const TREE = `{ const { view } = workspace.getLeavesOfType('file-explorer')[0]; workspace.revealLeaf(view.leaf); for (const it of Object.values(view.fileItems)) it.setCollapsed?.(false); await pause(300); }`;
/** Searches the vault and opens the first place. */
const search = (words) => `app.internalPlugins.getPluginById('global-search').instance.openGlobalSearch(${JSON.stringify(words)}); await pause(1500); document.querySelector('.search-result-file-match').click(); await pause(600);`;

// Sizes on the picture. All windows begin below the words and go on below the edge.
const TOP = 184;
const TALL = 800 - TOP + 60;
const LEFT = { x: 44, y: TOP, width: 572, height: TALL };
const RIGHT = { x: 640, y: TOP, width: 596, height: TALL };
const WIDE = { x: 44, y: TOP, width: 1192, height: TALL };
const BAR = 52;
/** The part of a page that fits into a window, in its own pixels. */
const part = ({ width, height }, zoom = 1) => ({ width: Math.round((width - 2) / zoom), height: Math.round((height - BAR - 2) / zoom), scale: 2 * zoom });

const SEARCHED = '"press it down"';
const VIDEO_NOTE = 'Repotting a fern, step by step';
const today = () => new Date().toLocaleDateString('sv');

/** What Chrome shows. Its notes go into a folder that the browser keeps for the extension, because nobody can answer the dialog for a real one. */
async function inChrome(packages) {
	const own = await vault();
	await start(copy(`${packages}/chrome`));
	const choose = (name) => `navigator.storage.getDirectory().then((all) => all.getDirectoryHandle('${name}', { create: true }))`;
	/** Takes the notes out of that folder and puts them into the vault. */
	const keep = async (name) => {
		const notes = await run(`(async () => {
			const all = {};
			const walk = async (folder, at) => { for await (const [name, it] of folder.entries()) { if (it.kind === 'directory') await walk(it, at + name + '/'); else all[at + name] = await (await it.getFile()).text(); } };
			await walk(await ${choose(name)}, '${name}/');
			await (await navigator.storage.getDirectory()).removeEntry('${name}', { recursive: true });
			await ${choose(name)};
			return all;
		})()`);
		for (const [file, text] of Object.entries(notes)) { fs.mkdirSync(path.dirname(`${own.folder}/${file}`), { recursive: true }); fs.writeFileSync(`${own.folder}/${file}`, text); }
		return notes;
	};
	const settings = async (name) => {
		// The settings want to be the only page of knips for this.
		for (const { targetId, url } of await targets('page')) if (url.startsWith('chrome-extension:')) await call('Target.closeTarget', { targetId });
		const old = await show('options.html');
		await run(`globalThis.showDirectoryPicker = () => ${choose(name)}; 0`, old);
		await act(`document.getElementById('pick').click()`, old);
		// knips replaces the page with a new one.
		const { targetId } = await until(async () => (await targets('page')).find((it) => it.targetId !== old.targetId && it.url.includes('/options.html')), 'the new settings');
		const it = { targetId, ...await call('Target.attachToTarget', { targetId, flatten: true }) };
		await until(() => run(`document.getElementById('picked').textContent === '${name}'`, it), 'the folder');
		return it;
	};
	const mark = async ({ id }) => ({ text: await run(`chrome.action.getBadgeText({ tabId: ${id} })`), color: await run(`chrome.action.getBadgeBackgroundColor({ tabId: ${id} }).then((it) => \`rgb(\${it.slice(0, 3)})\`)`) });
	const all = {};

	// The page of the first start comes a moment later.
	await until(async () => (await targets('page')).some(({ url }) => url.endsWith('options.html?first')), 'the page of the first start');
	await sleep(500);
	await settings('Clippings');
	const preview = await popup();
	all.article = uri(await shoot(preview.tab, part(LEFT, 0.8)));
	all.behind = uri(await shoot(preview.tab, part({ ...LEFT, width: 664 }, 0.9)));
	all.beside = uri(await shoot(preview.tab, part({ ...LEFT, width: 504 }, 0.9)));
	all.preview = uri(await shoot(preview, { ...POPUP, scale: 2 }));
	await run('window.close = () => {}; 0', preview); // It would be gone after three seconds.
	await act(`document.getElementById('save').click()`, preview);
	all.mark = await badge(preview.tab, /^OK$/).then(() => mark(preview.tab));
	all.saved = uri(await shoot(preview, { width: POPUP.width, scale: 2 }));
	await keep('Clippings');
	all.note = await own.look('Clippings/Repotting a fern', { ...RIGHT, then: properties(false) });

	const video = await open(VIDEO, site);
	all.video = uri(await shoot(video, part({ ...LEFT, width: 500 })));
	await click(video);
	await badge(video, /^OK$/);
	await keep('Clippings');
	all.found = await own.look(`Clippings/${VIDEO_NOTE}`, { width: 668, height: TALL, side: 250, then: search(SEARCHED) });

	fs.rmSync(`${own.folder}/Clippings`, { recursive: true });
	const page = await importPage(READ_LATER, 9);
	await run(`globalThis.showDirectoryPicker = () => ${choose('Clippings')}; 0`, page);
	await act(`document.getElementById('pick').click()`, page);
	await until(() => run(`document.getElementById('picked').textContent === 'Clippings'`, page), 'the folder');
	await shoot(page, part(LEFT, 0.9));
	await run(`document.activeElement.blur(); document.getElementById('choose').scrollIntoView(); scrollBy(0, 2)`, page);
	all.links = uri(await shoot(page, part(LEFT, 0.9)));
	await runImport(page, site);
	if (Object.keys(await keep('Clippings')).length !== 9) throw new Error('The import did not save every page.');
	all.shelf = await own.look('Clippings/Read later/Garden/Balcony/Tomatoes in a bucket', { ...RIGHT, side: 280, then: TREE + properties(false) });

	const options = await settings('Garden');
	await act(`${fill('window', RULES)}`, options);
	await until(() => run(`chrome.storage.local.get().then((it) => it.tags?.includes('spring') ?? JSON.stringify(it).includes('spring'))`), 'the settings');
	all.options = { image: uri(await shoot(options, { width: RULE, scale: 2 })), ...await run(spots('window'), options) };
	const fern = await open(FERN, site);
	await click(fern);
	await badge(fern, /^OK$/);
	await keep('Garden');
	all.ruled = await own.look(`Garden/${today()} Repotting a fern`, { ...RIGHT, then: properties(true) });
	await own.stop();
	return all;
}

/** Where the parts of the settings are that the fifth picture shows. */
const RULE = 640;
const spots = (window) => `(() => {
	const at = (id) => ${window}.document.getElementById(id).getBoundingClientRect();
	const top = (id) => at(id).top + ${window}.scrollY;
	return { how: ${window}.document.querySelector('legend').getBoundingClientRect().top + ${window}.scrollY, ready: top('place-status') + at('place-status').height, folder: top('folder'), folderHint: top('folder-hint') + at('folder-hint').height, format: top('format') };
})()`;
/** Writes into the fields of the settings and saves them. */
const fill = (window, values) => `{
	const { document, Event } = ${window};
	for (const [id, value] of Object.entries(${JSON.stringify(values)})) { const field = document.getElementById(id); field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); }
	document.querySelector('details').open = true;
	document.querySelector('form button.main').click();
}`;

/** What Firefox shows, in its own window and with its own small window. It hands the notes to Obsidian, which saves them. */
async function inFirefox(packages) {
	const own = await vault();
	const net = await serve(own.home);
	net.extra.push((url, request, response) => {
		let body = '';
		request.on('data', (more) => { body += more; }).on('end', () => {
			const [status, type, text] = site(url, body);
			response.writeHead(status, { 'content-type': `${type}; charset=utf-8` });
			response.end(text);
		});
		return true;
	});
	const firefox = await launch({ folder: `${packages}/firefox`, home: own.home, display: own.display, proxy: net.plain });
	/** A picture of the tab in front or of the small window. With a `width` the page gets this size first. */
	const snap = async (where, { width = 0, height = 0, scale = 2 } = {}) => firefox.run(`
		const target = args[0] === 'popup' ? document.querySelector('browser.webextension-popup-browser') : gBrowser.selectedBrowser;
		const [width, height, scale] = args.slice(1);
		if (width) { target.style.cssText = 'flex:none;width:' + width + 'px;' + (height ? 'height:' + height + 'px' : ''); await new Promise((r) => setTimeout(r, 400)); }
		const picture = await target.browsingContext.currentWindowGlobal.drawSnapshot(null, scale, 'white');
		const canvas = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		Object.assign(canvas, { width: picture.width, height: picture.height });
		canvas.getContext('2d').drawImage(picture, 0, 0);
		return canvas.toDataURL();`, where, width, height, scale);
	const bare = () => firefox.inside('page', `content.document.documentElement.style.scrollbarWidth = 'none'`); // No bar at the edge.
	const preview = async () => {
		const word = () => firefox.inside('popup', `return content.document.getElementById('status')?.textContent`);
		// A small window that is still closing swallows the click.
		for (let i = 0; i < 3 && await word() !== 'Ctrl+Enter saves'; i++) {
			await firefox.press();
			await until(async () => await word() === 'Ctrl+Enter saves', 'the preview', 4000).catch(async () => console.error(`No preview: ${await word()}`));
		}
		await firefox.inside('popup', 'content.document.activeElement.blur()');
		await sleep(300);
	};
	const save = async (name) => {
		await firefox.inside('popup', `const input = content.windowUtils.setHandlingUserInput(true); try { content.document.getElementById('save').click(); } finally { input.destruct(); }`);
		return own.note(name);
	};
	const all = {};

	let tab = await firefox.open(FERN);
	await bare();
	all.article = await snap('page', part(LEFT, 0.8));
	all.behind = await snap('page', part(WIDE));
	await preview();
	all.preview = await snap('popup');
	await save('Clippings/Repotting a fern');
	all.note = await own.look('Clippings/Repotting a fern', { ...RIGHT, then: properties(false) });
	await tab.close();

	fs.rmSync(`${own.folder}/Clippings/Repotting a fern.md`);
	tab = await firefox.open(FERN);
	await firefox.inside('page', `content.getSelection().selectAllChildren(content.document.querySelector('article p:not(.by)'))`);
	await bare();
	all.marked = await snap('page', part(LEFT, 0.8));
	await preview();
	await save('Clippings/Repotting a fern');
	all.piece = await own.look('Clippings/Repotting a fern', { ...RIGHT, then: properties(true) });
	await tab.close();

	tab = await firefox.open(VIDEO);
	all.video = await snap('page', part({ ...LEFT, width: 500 }));
	await preview();
	await save(`Clippings/${VIDEO_NOTE}`);
	all.found = await own.look(`Clippings/${VIDEO_NOTE}`, { width: 668, height: TALL, side: 250, then: search(SEARCHED) });
	await tab.close();

	const host = await firefox.run('return WebExtensionPolicy.getByID(args[0]).mozExtensionHostname', firefox.id);
	tab = await firefox.open(`moz-extension://${host}/options.html`);
	await firefox.inside('page', fill('content', { ...RULES, folder: 'Garden' }));
	await until(() => firefox.inside('page', `return content.document.getElementById('status').textContent === 'Saved.'`), 'the settings');
	await bare();
	await snap('page', { width: RULE });
	all.options = { ...await firefox.inside('page', `return ${spots('content')}`), image: await snap('page', { width: RULE, height: 1400 }) };
	await tab.close();
	tab = await firefox.open(FERN);
	await preview();
	await save(`Garden/${today()} Repotting a fern`);
	all.ruled = await own.look(`Garden/${today()} Repotting a fern`, { ...RIGHT, then: properties(true) });
	await firefox.stop();
	net.close();
	own.stop();
	return all;
}

/** How much is empty below Dr. Knips in these drawings, on the picture. */
const BELOW = { extract: 9, sleep: 3 };

async function stores(packages = `${root}/build/store`) {
	const [chrome, firefox] = await Promise.all([inChrome(packages), inFirefox(packages)]);
	const canvas = await newCanvas();
	const picture = async (name, { pose, title, small }, body) => {
		const png = await compose(canvas, `
			<p class="name" style="position:absolute;left:44px;top:26px;font-size:32px">knips<i>.</i></p>
			<h1 style="position:absolute;left:44px;top:66px;font-size:48px;line-height:56px;font-weight:600;letter-spacing:-0.02em;white-space:nowrap">${title}</h1>
			<p style="position:absolute;left:44px;top:128px;font-size:24px;line-height:32px;color:#a6adb5;white-space:nowrap">${small}</p>
			${body}
			<img class="knips" src="${art(pose)}" style="position:absolute;left:1016px;top:${TOP - 168 + (BELOW[pose] ?? 0)}px;width:216px;height:168px">`, { width: 1280, height: 800 });
		const end = await run(`Math.max(...[...document.querySelectorAll('h1, h1 + p')].map((it) => it.getBoundingClientRect().right))`, canvas);
		if (end > 1000) throw new Error(`The words of ${name} reach Dr. Knips.`);
		write(name, png);
	};
	const plain = ({ x, y, width, height }, image) => `<div class="window" style="left:${x}px;top:${y}px;width:${width}px;height:${height}px"><img src="${image}" style="display:block;width:${width}px"></div>`;
	const over = (image, { x, y, width }) => `<img class="over" src="${image}" style="left:${x}px;top:${y}px;width:${width}px">`;
	/** A strip of the settings from one height to another. */
	const strip = (image, { x, y, width }, from, to) => { const zoom = width / RULE; return `<div class="window" style="left:${x}px;top:${y}px;width:${width}px;height:${(to - from) * zoom}px"><img src="${image}" style="display:block;width:${width}px;margin-top:${-from * zoom}px"></div>`; };
	const address = FERN.replace('https://', '');
	const film = VIDEO.replace('https://www.', '');

	for (const [name, it] of Object.entries({ chrome, firefox })) {
		const draw = (file, text, body) => picture(`store/${name}/${file}`, text, body);
		await draw('1-note.png', { pose: 'cut', title: 'Save a web page as an Obsidian note.', small: 'Keep the headings, lists and links. Leave the menus behind.' },
			browser({ ...LEFT, address, inside: it.article }) + plain(RIGHT, it.note));
		await draw('3-video.png', { pose: 'celebrate', title: 'Find the part you remember.', small: 'Save a YouTube transcript when available. Search it in Obsidian.' },
			browser({ ...LEFT, width: 500, address: film, inside: it.video }) + plain({ x: 568, y: TOP, width: 668, height: TALL }, it.found));
	}
	await picture('store/chrome/2-preview.png', { pose: 'extract', title: 'Check the note before you save it.', small: 'Save to a folder and knips shows you where the file went.' }, `
		${browser({ ...WIDE, width: 664, address, inside: chrome.behind })}${over(chrome.preview, { x: 256, y: TOP + BAR + 4, width: 440 })}
		${browser({ ...WIDE, x: 732, width: 504, address, inside: chrome.beside, mark: chrome.mark })}${over(chrome.saved, { x: 756, y: TOP + BAR + 4, width: 468 })}`);
	await picture('store/firefox/2-preview.png', { pose: 'extract', title: 'Check the note before you save it.', small: 'Edit the name, text or folder. Click Save to send the note to Obsidian.' },
		browser({ ...WIDE, address, inside: firefox.behind }) + over(firefox.preview, { x: 784, y: TOP + BAR + 4, width: 440 }));
	await picture('store/chrome/4-links.png', { pose: 'sleep', title: 'About that “Read later” folder.', small: 'Turn exported bookmarks into notes and keep your folder structure.' },
		browser({ ...LEFT, address: 'Save many links with knips', inside: chrome.links }) + plain(RIGHT, chrome.shelf));
	await picture('store/firefox/4-selection.png', { pose: 'cut', title: 'Keep just the paragraph you need.', small: 'Select it, click the red drop, then Save. The note links back to the page.' },
		browser({ ...LEFT, address, inside: firefox.marked }) + plain(RIGHT, firefox.piece));
	const rules = { pose: 'proud', title: 'Your vault. Your rules.', small: 'Choose the folder, file name, tags and template.' };
	for (const [name, { options, ruled }, from, to] of [['chrome', chrome, chrome.options.how, chrome.options.ready], ['firefox', firefox, firefox.options.folder - 30, firefox.options.folderHint]]) {
		const zoom = LEFT.width / RULE;
		const next = TOP + (to - from + 32) * zoom + 20;
		await picture(`store/${name}/5-settings.png`, rules, strip(options.image, LEFT, from - 16, to + 16) + strip(options.image, { ...LEFT, y: next }, options.format + 12, options.format + 12 + (812 - next) / zoom) + plain(RIGHT, ruled));
	}
	write('store/tile.png', await compose(canvas, `<img class="knips" src="${art('extract')}" style="position:absolute;left:-20px;top:24px;width:216px;height:168px">
		<p class="name" style="position:absolute;left:182px;top:88px;font-size:84px">knips<i>.</i></p>
		<p style="position:absolute;left:28px;top:216px;font:500 18px/24px 'IBM Plex Mono',monospace">Web Clipper for Obsidian</p>`, { width: 440, height: 280 }));
	write('store/marquee.png', await compose(canvas, `<img class="knips" src="${art('cut')}" style="position:absolute;left:72px;top:84px;width:504px;height:392px">
		<p class="name" style="position:absolute;left:640px;top:150px;font-size:180px">knips<i>.</i></p>
		<p style="position:absolute;left:652px;top:356px;font:500 30px/44px 'IBM Plex Mono',monospace">Web Clipper for Obsidian</p>`, { width: 1400, height: 560 }));
	await stop();
}

try {
	if (process.argv[2] !== 'stores') await readme();
	await stores(process.argv[3]);
} finally {
	await stop();
	for (const folder of [temp, ...homes]) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
