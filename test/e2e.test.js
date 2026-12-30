// Real clicks in a real Chromium, with the real host, on pages that are made up here.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ARTICLE, attach, badge, call, click, dir, extension, files, go, html, look, open, options, pause, root, run, sleep, start, stop, targets, until, worker } from './chromium.js';

const LIST = 'https://www.youtube.com/playlist?list=PL1';

/** A YouTube with a playlist of `count` videos. Each answer takes `slow` milliseconds, and a transcript has this status. */
function youtube({ count = 3, slow = 0, transcript = 200 } = {}) {
	const lockup = (_, i) => ({ lockupViewModel: { contentId: `video00000${i}`, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO' } });
	const list = {
		contents: [{ itemSectionRenderer: { contents: Array.from({ length: count }, lockup) } }],
		metadata: { playlistMetadataRenderer: { title: 'My list' } },
	};
	const player = (id) => ({
		videoDetails: { videoId: id, title: `Title ${id}`, author: 'Ada', shortDescription: 'About it.' },
		captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: `https://www.youtube.com/api/timedtext?v=${id}`, languageCode: 'en', name: { simpleText: 'English' } }] } },
	});
	return async ({ pathname, searchParams }, body) => {
		if (pathname === '/playlist') return html(`<title>List</title><script>var ytInitialData = ${JSON.stringify(list)};</script>`);
		await sleep(slow);
		if (pathname === '/watch') return html(`<title>Video</title><script>var ytInitialPlayerResponse = ${JSON.stringify(player(searchParams.get('v')))};</script><p>x`);
		if (pathname.endsWith('/player')) return [200, 'application/json', JSON.stringify(player(JSON.parse(body).videoId))];
		if (pathname === '/api/timedtext') return [transcript, 'text/xml', '<transcript><text start="0" dur="3">Hello there, this is a sentence.</text></transcript>'];
		return html(ARTICLE);
	};
}

before(() => start(`${root}/extension`));
after(stop);

test('after the installation the setup page opens', options, async () => {
	await until(async () => (await targets('page')).some(({ url }) => url === `chrome-extension://${extension}/setup.html`), 'setup page');
});

test('save and undo; after a reload a click saves again', options, async () => {
	const tab = await open('https://a.test/one', () => html(ARTICLE));
	await click(tab);
	assert.match(await badge(tab, /^OK$/), /Saved: Hello\.md\nFast way/);
	assert.deepEqual(files('notes'), ['Hello.md']);
	await pause();
	// Only another address of the same page, as on X.
	await run(`history.replaceState(0, '', '#x'); history.replaceState(0, '', '/one')`, tab);
	await click(tab);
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

/** Opens the preview for a tab, in a tab of its own, and waits for the note. */
async function openPreview(tab) {
	const { targetId } = await call('Target.createTarget', { url: 'about:blank', background: true });
	const popup = await call('Target.attachToTarget', { targetId, flatten: true });
	await call('Page.enable', {}, popup.sessionId);
	// In a tab of its own the popup would show itself.
	await call('Page.addScriptToEvaluateOnNewDocument', { source: `if (globalThis.chrome?.tabs) { const { get } = chrome.tabs; chrome.tabs.query = async () => [await get.call(chrome.tabs, ${tab.id})]; chrome.tabs.update = async () => {}; }` }, popup.sessionId);
	await call('Page.navigate', { url: `chrome-extension://${extension}/popup.html` }, popup.sessionId);
	await until(() => run(`document.getElementById('save')?.disabled === false`, popup).catch(() => false), 'the preview');
	return popup;
}

test('the preview saves the name and the text as they were changed', options, async () => {
	const tab = await open('https://a.test/preview', () => html(ARTICLE));
	// A click gives access to the page, a second one takes the note back.
	await click(tab);
	await badge(tab, /^OK$/);
	await pause();
	await click(tab);
	await badge(tab, /^↶$/);
	const earlier = files('notes');
	const popup = await openPreview(tab);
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
	const next = await openPreview(tab);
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
		if (url.searchParams.get('v') === 'video000002') return [500, 'text/plain', ''];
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
	const loaded = tab.asked.filter((url) => url.includes('/watch')).length;
	assert.ok(loaded < 6, `${loaded} videos loaded`);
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
