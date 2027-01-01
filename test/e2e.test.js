// Real clicks in a real Chromium, with the real host, on pages that are made up here.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ARTICLE, attach, badge, call, choose, click, dir, extension, files, go, html, look, open, openPreview, options, pause, root, run, sleep, start, stop, targets, until, worker, youtube } from './chromium.js';

const LIST = 'https://www.youtube.com/playlist?list=PL1';

before(() => start(`${root}/extension`));
after(stop);

test('after the installation the setup page opens', options, async () => {
	await until(async () => (await targets('page')).some(({ url }) => url === `chrome-extension://${extension}/setup.html`), 'setup page');
});

test('save and undo; after a reload a click saves again', options, async () => {
	const tab = await open('https://a.test/one', () => html(ARTICLE));
	await click(tab);
	assert.match(await badge(tab, /^OK$/), /^Saved: Hello\.md\nTo undo, right-click the icon\.$/);
	assert.deepEqual(files('notes'), ['Hello.md']);
	await pause();
	// Only another address of the same page, as on X.
	await run(`history.replaceState(0, '', '#x'); history.replaceState(0, '', '/one')`, tab);
	await click(tab);
	assert.match(await badge(tab, /^=$/), /^Already saved: Hello\.md/);
	assert.deepEqual(files('notes'), ['Hello.md'], 'a second click deletes nothing');
	await choose('undo', tab);
	assert.match(await badge(tab, /^↶$/), /Moved to the trash: Hello\.md/);
	assert.deepEqual([files('notes'), files('data/Trash/files')], [[], ['Hello.md']]);
	await pause();
	await click(tab);
	await badge(tab, /^OK$/);
	await run('location.reload()', tab);
	await badge(tab, /^$/);
	await pause();
	await click(tab);
	assert.match(await badge(tab, /^=$/), /Already saved: Hello\.md/);
	assert.deepEqual(files('notes'), ['Hello.md']);
});

/** Opens the preview for a tab, waits for the note, and keeps Obsidian out of it. */
async function preview(tab) {
	const popup = await openPreview(tab);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	await run('chrome.tabs.update = async () => {}; 0', popup);
	return popup;
}

test('the preview saves the name and the text as they were changed', options, async () => {
	const tab = await open('https://a.test/preview', () => html(ARTICLE));
	await click(tab); // Gives access to the page.
	await badge(tab, /^OK$/);
	await choose('undo', tab);
	await badge(tab, /^↶$/);
	const earlier = files('notes');
	const popup = await preview(tab);
	assert.match(await run(`document.getElementById('text').value`, popup), /Some words here/);
	const key = (composing) => run(`document.getElementById('name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: ${composing} })); document.getElementById('save').disabled`, popup);
	await run(`document.getElementById('name').value = 'My name'; document.getElementById('text').value = 'My own text'; 0`, popup);
	assert.equal(await key(true), false, 'Enter that ends a word saves nothing');
	assert.equal(await key(false), true);
	await until(() => files('notes').includes('My name.md'), 'the note');
	assert.equal(fs.readFileSync(path.join(dir, 'notes/My name.md'), 'utf8'), 'My own text');
	assert.deepEqual(files('notes'), [...earlier, 'My name.md'].sort());
	fs.rmSync(path.join(dir, 'notes/My name.md'));
	// The program can put it into another folder below the usual one.
	const next = await preview(tab);
	assert.equal(await run(`document.getElementById('obsidian').hidden`, next), true);
	await run(`document.getElementById('name').value = 'My name'; document.getElementById('folder').value = 'Web/ Ferns'; document.getElementById('save').click()`, next);
	await until(() => files('notes').includes('Web/Ferns/My name.md'), 'the note in its folder');
	fs.rmSync(path.join(dir, 'notes/Web'), { recursive: true });
});

for (const next of ['https://www.youtube.com/other', 'https://a.test/two']) {
	test(`leaving a playlist for ${next} ends it, and the button works there`, options, async () => {
		const tab = await open(LIST, youtube({ count: 9, slow: 150 }));
		await click(tab);
		await badge(tab, /^\d$/);
		// YouTube changes the address all the time. That is no other page.
		await run(`history.replaceState(0, '', location.href + '&x=1')`, tab);
		await badge(tab, /^[2-9]$/);
		await go(tab, next);
		assert.match(await badge(tab, /^OK$/), /Stopped early: You left the page/);
		const saved = files('notes/My list').length;
		assert.ok(saved > 0 && saved < 9, `${saved} notes`);
		await pause();
		await click(tab);
		await until(async () => /^Saved: Hello/.test((await look(tab))[1]), 'the note of the next page');
		fs.rmSync(path.join(dir, 'notes/My list'), { recursive: true });
	});
}

test('a long playlist comes in parts, and a missing video says why', options, async () => {
	const plain = youtube({ count: 3 });
	const token = (name) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: name } } } });
	const video = (id) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
	const list = { contents: [{ itemSectionRenderer: { contents: [video('video000000'), token('videos')] } }], metadata: { playlistMetadataRenderer: { title: 'Long list' } } };
	const tokens = [];
	const tab = await open(LIST, async (url, body) => {
		if (url.pathname === '/playlist') return html(`<title>List</title><script>ytcfg.set({"INNERTUBE_CONTEXT":{"client":{}}});</script><script>var ytInitialData = ${JSON.stringify(list)};</script>`);
		if (url.pathname.endsWith('/browse')) {
			tokens.push(JSON.parse(body).continuation);
			// The first part has nothing new. As YouTube does it, the last part has no token for videos, but one for the comments.
			return [200, 'application/json', JSON.stringify(tokens.length > 2 ? { onResponseReceivedEndpoints: [{ reloadContinuationItemsCommand: { continuationItems: [token('more comments')] } }] } : {
				onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: tokens.length > 1 ? [video('video000001'), video('video000002')] : [video('video000000'), token('more videos')] } }],
				panels: [{ contents: [token('comments')] }],
			})];
		}
		if (url.searchParams.get('v') === 'video000002' || body?.includes('video000002')) return [500, 'text/plain', ''];
		return plain(url, body);
	});
	await click(tab);
	const title = await badge(tab, /^OK$/);
	assert.match(title, /2 notes from "Long list", 3 videos\nNot loaded: 1: \S+video000002 \(YouTube answered with 500\.\)/);
	assert.doesNotMatch(title, /whole list/);
	assert.deepEqual(tokens, ['videos', 'more videos']);
	fs.rmSync(path.join(dir, 'notes/Long list'), { recursive: true });
});

test('a playlist that the browser cut off says so', options, async () => {
	const tab = await open(LIST, youtube({ count: 9, slow: 150 }));
	await click(tab);
	await badge(tab, /^[1-9]$/);
	await call('Target.closeTarget', { targetId: worker.targetId });
	await until(async () => !(await targets('service_worker')).some(({ targetId }) => targetId === worker.targetId), 'end of the background script');
	// Any other tab that loads something wakes it up.
	await call('Target.createTarget', { url: `chrome-extension://${extension}/icon16.png` });
	await attach();
	assert.match(await badge(tab, /^!$/), /Interrupted after \d of 9 videos\. Click again for the rest/);
	fs.rmSync(path.join(dir, 'notes/My list'), { recursive: true, force: true });
});

test('transcripts that YouTube refuses are no videos without a transcript', options, async () => {
	const tab = await open(LIST, youtube({ count: 9, transcript: 429 }));
	await click(tab);
	assert.match(await badge(tab, /^!$/), /YouTube wants a break/);
	const loaded = tab.asked.filter((url) => url.includes('/timedtext')).length;
	assert.ok(loaded > 0 && loaded < 6, `${loaded} videos loaded`);
});

test('a video costs YouTube no whole page, and after a refusal no more follow for it', options, async () => {
	const count = (tab, part) => tab.asked.filter((url) => url.includes(part)).length;
	const parts = ['/watch', '/youtubei/v1/player', '/api/timedtext', '/youtubei/v1/next'];
	const tab = await open(LIST, youtube({ count: 4 }));
	await click(tab);
	await badge(tab, /^OK$/);
	assert.deepEqual(parts.map((part) => count(tab, part)), [0, 8, 4, 4]);
	assert.match(fs.readFileSync(path.join(dir, 'notes/My list/Title video000000.md'), 'utf8'), /author:\n {2}- "\[\[Ada\]\]"\npublished: 2026-02-03\n[^]*About it\.[^]*Hello there/);
	fs.rmSync(path.join(dir, 'notes/My list'), { recursive: true });

	// This is how YouTube refuses: it leads to a page that the browser does not let others read.
	const fake = youtube({ count: 9 });
	const refused = await open(LIST, (url, body) => (url.pathname.endsWith('/player') ? [302, 'text/html', '', [{ name: 'location', value: 'https://www.google.com/sorry/index' }]] : fake(url, body)));
	await click(refused);
	assert.match(await badge(refused, /^!$/), /YouTube wants a break.*Failed to fetch/s);
	assert.ok(count(refused, '/player') < 6);
	assert.deepEqual([count(refused, '/watch'), count(refused, '/next'), count(refused, '/api/timedtext')], [0, 0, 0]);
});

/** Why the player shows nothing, as seen on YouTube. */
const json = (value) => [200, 'application/json', JSON.stringify(value)];
const CHECK = { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' };
const AGE = { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm your age', desktopLegacyAgeGateReason: 1 };
const PRIVATE = { status: 'LOGIN_REQUIRED', reason: 'Private video', messages: ['This is a private video.'] };
const MEMBERS = { status: 'UNPLAYABLE', reason: 'Members only', errorScreen: { playerLegacyDesktopYpcOfferRenderer: {} } };

/** Clicks on a list of `count` videos where `special(number, kind, id)` answers for some; kind is the client of the player or the path. Returns [tooltip, asked(number)]. */
async function clickList(count, special, pattern = /^OK$/) {
	const fake = youtube({ count });
	const asked = Array.from({ length: count }, () => []);
	const tab = await open(LIST, async (url, body) => {
		const id = /video\d{6}/.exec(url.search + body)?.[0];
		if (!id) return fake(url, body);
		const number = Number(id.slice(5));
		const kind = url.pathname.endsWith('/player') ? JSON.parse(body).context.client.clientName : url.pathname;
		asked[number].push(kind);
		return await special(number, kind, id) || fake(url, body);
	});
	await click(tab);
	return [await badge(tab, pattern), (number) => asked[number].sort()];
}
const tidy = () => fs.rmSync(path.join(dir, 'notes/My list'), { recursive: true, force: true });
const NEXT = '/youtubei/v1/next';

test('videos with an age limit or without subtitles do not stop the list and cost no whole page', options, async () => {
	const [title, asked] = await clickList(8, (number, kind, id) => {
		if (number === 7) return ['IOS', 'ANDROID'].includes(kind) && json({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId: id } });
		if (number < 1 || number > 4) return;
		// The website gets title and date all the same.
		const details = { videoDetails: { videoId: id, title: `Limit ${number}` }, microformat: { playerMicroformatRenderer: { uploadDate: '2026-02-03T04:05:06-08:00' } } };
		return ['WEB', 'IOS', 'ANDROID'].includes(kind) && json({ playabilityStatus: AGE, ...details });
	});
	assert.match(title, /3 notes from "My list", 8 videos/);
	for (const name of ['Limit 1', 'Limit 4', 'Title video000007']) assert.ok(title.includes(name), title);
	assert.ok(!/Not loaded/.test(title), title);
	assert.deepEqual([asked(1), asked(7)], [['WEB'], [NEXT, 'ANDROID', 'IOS', 'WEB']]);
	tidy();
});

test('private videos and those for members do not stop the list', options, async () => {
	const [title, asked] = await clickList(9, (number) => number > 0 && number < 8 && json({ playabilityStatus: number < 5 ? PRIVATE : MEMBERS }));
	assert.match(title, /2 notes from "My list", 9 videos/);
	assert.deepEqual([asked(1), asked(5)], [['WEB'], ['WEB']]);
	assert.ok(!/Not loaded/.test(title), title);
	tidy();
});

test('a check for robots is no video without a transcript', options, async () => {
	// The answers can differ from one kind of app to the next.
	const [title] = await clickList(3, (number, kind, id) => {
		if (number !== 2) return;
		return kind === 'IOS' ? json({ playabilityStatus: CHECK }) : kind === 'ANDROID' && json({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId: id } });
	});
	assert.match(title, /2 notes from "My list", 3 videos\nNot loaded: 1: \S+video000002 \(YouTube asked for a check for robots\.\)/);
	tidy();

	const [stopped, asked] = await clickList(9, (number, kind) => json({ playabilityStatus: CHECK }), /^!$/);
	assert.match(stopped, /YouTube wants a break.*check for robots/s);
	assert.deepEqual(asked(0), ['WEB']);
});

test('after "too many requests" nothing more is asked for a video', options, async () => {
	const [first, asked] = await clickList(9, () => [429, 'text/plain', ''], /^!$/);
	assert.match(first, /YouTube wants a break.*answered with 429/s);
	assert.deepEqual(asked(0), ['WEB']);
	const [later, askedLater] = await clickList(9, (number, kind) => kind === 'IOS' && [429, 'text/plain', ''], /^!$/);
	assert.match(later, /YouTube wants a break.*answered with 429/s);
	assert.deepEqual(askedLater(0), [NEXT, 'IOS', 'WEB']);
});

test('an answer about another video does not become a note', options, async () => {
	const other = (kind) => ({ videoDetails: { videoId: 'video000000', title: 'Other' }, captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=video000000', languageCode: 'en', name: { simpleText: 'English' } }] } }, ...(kind === 'WEB' && { microformat: { playerMicroformatRenderer: { uploadDate: '2026-02-03T04:05:06-08:00' } } }) });
	const [title] = await clickList(4, (number, kind) => {
		if (number === 3 && kind === 'WEB') return json(other(kind)); // Then the real page helps.
		if (number === 3 && kind === '/watch') return html(`<script>var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { videoId: 'video000003', title: 'Title video000003' } })};var ytInitialData = {};</script>`);
		// To the apps only, and to everybody.
		if ((number === 1 && ['IOS', 'ANDROID'].includes(kind)) || (number === 2 && ['WEB', 'IOS', 'ANDROID'].includes(kind))) return json(other(kind));
		if (number === 2 && kind === '/watch') return html(`<script>var ytInitialPlayerResponse = ${JSON.stringify(other('WEB'))};var ytInitialData = {};</script>`);
	});
	assert.match(title, /2 notes from "My list", 4 videos\nNot loaded: 2: \S+video00000[12] \(YouTube answered with another video\.\).*video00000[12] \(YouTube answered with another video\.\)/s);
	assert.deepEqual(files('notes/My list'), ['Title video000000.md', 'Title video000003.md']);
	tidy();
});

test('an app that does not answer is no proof that there are no subtitles', options, async () => {
	const [title] = await clickList(3, (number, kind, id) => {
		if (number === 1) return kind === 'IOS' ? [500, 'text/plain', ''] : kind === 'ANDROID' ? json({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId: id } })
			: kind === '/watch' && html(`<script>var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { videoId: id, title: 'V' }, captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?exp=xpe', languageCode: 'en', name: { simpleText: 'English' } }] } } })};var ytInitialData = {};</script>`);
		if (number === 2) return ['IOS', 'ANDROID'].includes(kind) && [500, 'text/plain', ''];
	});
	assert.match(title, /1 note from "My list", 3 videos\nNot loaded: 2: .*did not send the transcript.*did not send the transcript/s);
	tidy();
});

test('if the chapters do not come, the whole page has them', options, async () => {
	const chapters = { playerOverlays: { playerOverlayRenderer: { decoratedPlayerBarRenderer: { decoratedPlayerBarRenderer: { playerBar: { multiMarkersPlayerBarRenderer: { markersMap: [{ value: { chapters: [{ chapterRenderer: { title: { simpleText: 'First part' }, timeRangeStartMillis: 0 } }] } }] } } } } } } };
	const [title, asked] = await clickList(4, (number, kind, id) => {
		if (kind === NEXT) return number ? [500, 'text/plain', ''] : json(chapters);
		if (kind !== '/watch') return;
		if (number === 2) return [500, 'text/plain', ''];
		if (number === 3) return html(`<title>- YouTube</title><script>var ytInitialPlayerResponse = ${JSON.stringify({ playabilityStatus: CHECK })};</script>`);
		const player = { videoDetails: { videoId: id, title: `Title ${id}`, author: 'Ada', shortDescription: 'About it.' }, microformat: { playerMicroformatRenderer: { uploadDate: '2026-02-03T04:05:06-08:00' } } };
		return html(`<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: id } }, ...chapters })};</script>`);
	});
	assert.match(title, /4 notes from "My list"/);
	const read = (number) => fs.readFileSync(path.join(dir, `notes/My list/Title video00000${number}.md`), 'utf8');
	assert.match(read(0), /First part[^]*Hello there/);
	assert.match(read(1), /First part[^]*Hello there/);
	for (const number of [2, 3]) assert.match(read(number), /"\[\[Ada\]\]"[^]*Hello there/); // Better than nothing.
	assert.ok(!asked(0).includes('/watch'));
	tidy();
});

test('no other site gets to know an address', options, async () => {
	const address = 'https://intranet.fedex.com/jdoe/status/12345?token=SECRET';
	const empty = await open(address, () => html('<title>Incident</title><div></div>'));
	await click(empty);
	await badge(empty, /^!$/);
	assert.deepEqual(empty.asked.filter((url) => new URL(url).host !== 'intranet.fedex.com'), []);

	// An article on X whose text is in the page, the slow way.
	const page = fs.readFileSync(`${root}/test/pages/x-article-new.html`, 'utf8');
	const article = await open(JSON.parse(/"url":\s*("[^"]+")/.exec(page)[1]), () => html(page));
	const note = await run(fs.readFileSync(`${root}/extension/clip.js`, 'utf8'), article);
	assert.ok(note.content.length > 200, JSON.stringify(note));
	assert.deepEqual(article.asked.filter((url) => /fxtwitter|publish\.twitter/.test(url)), []);
});
