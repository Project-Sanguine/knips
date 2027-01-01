// Runs in the page after a click and returns what a template can use (Fields in host/template.blood),
// or { error }. On a playlist it returns the list instead, and clipVideo then reads one video at a time.
import Defuddle from 'defuddle';
// Not 'defuddle/full': that would bundle the extractor twice and add 200 KB for formula rendering.
import { createMarkdownContent } from '../node_modules/defuddle/dist/markdown.js';
import { TwitterExtractor } from '../node_modules/defuddle/dist/extractors/twitter.js';
import { YoutubeExtractor } from '../node_modules/defuddle/dist/extractors/youtube.js';
import { publishedDay } from './date.js';
import { isPlaylist, readPlaylist } from './playlist.js';

function selectedHtml() {
	const selection = getSelection();
	if (!selection || selection.isCollapsed) return '';
	const box = document.createElement('div');
	for (let i = 0; i < selection.rangeCount; i++) box.append(selection.getRangeAt(i).cloneContents());
	for (const name of ['href', 'src']) {
		for (const element of box.querySelectorAll(`[${name}]`)) {
			const address = element.getAttribute(name);
			const url = URL.parse(address, address.startsWith('#') ? document.URL : document.baseURI);
			if (url) element.setAttribute(name, url.href);
		}
	}
	return box.innerHTML;
}

const ARTICLE = '[data-article-part="body"] .x-article-body';

/**
 * Since December 2026 X shows articles without the names by which Defuddle finds their parts.
 * Returns a copy of the page that has them. host/x.blood does the same.
 */
function withArticleNames(page) {
	if (!page.querySelector(ARTICLE)) return page;
	const copy = page.cloneNode(true);
	const body = copy.querySelector(ARTICLE);
	const part = (name) => copy.querySelector(`[data-article-part="${name}"]`);
	const call = (element, name) => element?.setAttribute('data-testid', name);
	call(part('body').parentElement, 'twitterArticleReadView');
	call(body, 'twitterArticleRichTextView');
	call(part('title'), 'twitter-article-title');
	call(part('cover'), 'tweetPhoto');
	const posts = new TwitterExtractor(copy, page.URL);
	for (const frame of body.querySelectorAll('[data-slot="embedded-tweet-frame"]')) {
		// A post quoted in one of them went with it.
		if (frame.isConnected) frame.outerHTML = posts.extractQuotedTweet(frame);
	}
	for (const image of body.querySelectorAll('figure img')) call(image.parentElement, 'tweetPhoto');
	for (const block of body.querySelectorAll('.x-article-code')) {
		const pre = block.querySelector('pre');
		if (!pre) continue;
		const code = copy.createElement('code');
		const language = block.getAttribute('data-language');
		if (language) code.className = `language-${language}`;
		code.textContent = pre.textContent;
		pre.replaceChildren(code);
		block.replaceWith(pre);
	}
	// Bold and italics are marked twice.
	for (const outer of body.querySelectorAll('b:has(strong), i:has(em)')) outer.replaceWith(...outer.childNodes);
	return copy;
}

/** The sites where Defuddle may load more than the page has, like transcripts. It only looks for these names anywhere in the address. */
const LOADS_MORE = /(^|\.)(youtube\.com|youtu\.be|bilibili\.com|x\.com|twitter\.com|reddit\.com|wiki\.c2\.com)$/;

/** parseAsync may ask the network; parse takes only what is on the page. */
function readPage(page, online) {
	if (!online) return page.parse();
	const giveUp = new Promise((resolve) => setTimeout(resolve, 8000));
	return Promise.race([page.parseAsync(), giveUp])
		.catch(() => null)
		.then((result) => result || page.parse());
}

function fieldsOf(page, url, content) {
	const { title, author, published, description, site, image, language } = page;
	const fields = { title: title || document.title, url, author, published: publishedDay(published), description, site, image, language, content };
	// Broken Unicode would stop the browser from sending the message.
	for (const name in fields) fields[name] = String(fields[name] ?? '').toWellFormed();
	return fields;
}

/** Adds what YouTube's own scripts add to an open page, and where Defuddle finds the whole description. Tells whether there are subtitles, undefined if the page is not about this video. */
function addVideoData(video, url) {
	const youtube = new YoutubeExtractor(video, url);
	const data = youtube.getValidatedPlayerResponse();
	if (!data?.videoDetails) return;
	const { title: name, author, shortDescription: description } = data.videoDetails;
	const { uploadDate, thumbnail } = data.microformat?.playerMicroformatRenderer ?? {};
	const script = video.createElement('script');
	script.type = 'application/ld+json';
	script.textContent = JSON.stringify({ '@type': 'VideoObject', '@id': url, name, author, description, uploadDate, thumbnailUrl: thumbnail?.thumbnails?.map((t) => t.url) });
	video.head.append(script);
	return youtube.getCaptionTracks(data).length > 0;
}

const TOO_MANY = 'YouTube answered with 429.';
const CHECK = 'YouTube asked for a check for robots.';

/** Whether a video is not for everybody: it has an age limit, is private or for paying members. */
const isClosed = (state) => Boolean(state?.desktopLegacyAgeGateReason || (state?.status === 'LOGIN_REQUIRED' && state.messages) || state?.errorScreen?.playerLegacyDesktopYpcOfferRenderer);
/** Whether YouTube wants a login for another reason, and that is a check for robots. */
const isCheck = (state) => state?.status === 'LOGIN_REQUIRED' && !isClosed(state);

/**
 * What Defuddle needs from the page of a video, as a page: title, author, description, date and picture. YouTube's own
 * script asks for the same when someone goes from one video to the next. The real page is a hundred times larger, and
 * YouTube refuses it after some 200 of them in a row. undefined if something is missing, and { silent, title } for a
 * video that is not for everybody, as no answer names subtitles for it.
 */
async function smallPage(url) {
	const { lang } = document.documentElement;
	const videoId = new URL(url).searchParams.get('v');
	const reply = await fetch('/youtubei/v1/player?prettyPrint=false', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20261222.00.00', hl: lang || 'en' } }, videoId }),
		signal: AbortSignal.timeout(20_000),
	});
	if (reply.status === 429) throw new Error(TOO_MANY);
	if (!reply.ok) return;
	const { playabilityStatus, videoDetails, microformat } = await reply.json();
	if (isCheck(playabilityStatus)) throw new Error(CHECK);
	// It can also be another video: that is one more way for YouTube to refuse.
	if (videoDetails && videoDetails.videoId !== videoId) return;
	if (isClosed(playabilityStatus)) return { silent: true, title: videoDetails?.title || url };
	if (!videoDetails?.title || !microformat?.playerMicroformatRenderer?.uploadDate) return;
	const data = JSON.stringify({ videoDetails, microformat }).replaceAll('<', '\\u003c');
	return `<html lang="${lang}"><script>var ytInitialPlayerResponse = ${data};</script>`;
}

/**
 * A fetch for Defuddle that leaves out what does not help. `page` is the text of the real page, if that was loaded.
 * Afterwards these tell what happened: `blocked` why nothing more was asked, `refused` why an answer did not count,
 * `subtitles` whether YouTube named some, `silent` whether it showed the video without any,
 * `failed` whether an answer about them is missing, and `noChapters` whether the one about the chapters is.
 */
function sparingFetch(page = '') {
	const ask = async (address, init) => {
		const { pathname, searchParams } = new URL(address, location.href);
		const chapters = pathname.endsWith('/next');
		const player = pathname.endsWith('/player');
		// The real page has the chapters too, and Defuddle has looked there.
		if (chapters && page.includes('var ytInitialData = ')) return Response.error();
		// Defuddle's last try is in the name of the website, and that answer never names subtitles.
		if (player && JSON.parse(init.body).context.client.clientName === 'WEB') return Response.error();
		// The address of the subtitles in the real page: YouTube answers it with nothing. The one from /player works.
		if (pathname === '/api/timedtext' && /^xp[ev]$/.test(searchParams.get('exp'))) return Response.error();
		if (ask.blocked) return Response.error();
		try {
			const reply = await fetch(address, init);
			if (reply.status === 429) ask.blocked = TOO_MANY;
			if (!reply.ok && (player || chapters)) throw new Error(`YouTube answered with ${reply.status}.`);
			if (chapters) await reply.clone().text(); // The rest of the answer can fail too.
			if (player) {
				const { captions, playabilityStatus, videoDetails } = await reply.clone().json();
				if (videoDetails && videoDetails.videoId !== JSON.parse(init.body).videoId) {
					ask.refused = 'YouTube answered with another video.';
					return Response.error();
				}
				if (captions?.playerCaptionsTracklistRenderer?.captionTracks?.length) ask.subtitles = true;
				else if (isCheck(playabilityStatus)) ask.refused = CHECK;
				else if (playabilityStatus?.status === 'OK') ask.silent = true;
			}
			return reply;
		} catch (error) {
			// YouTube leads to a page that the browser does not let us read. More questions would only make it last longer.
			if (error instanceof TypeError) ask.blocked = error.message;
			if (player) ask.failed = true;
			if (chapters) ask.noChapters = true;
			throw error;
		}
	};
	return ask;
}

/** What clipVideo returns, from this text of a page. undefined if YouTube did not show the video and this is not the `last` try. */
async function readVideo(text, url, ask, last = false) {
	const video = new DOMParser().parseFromString(text, 'text/html');
	const subtitles = addVideoData(video, url);
	const page = await new Defuddle(video, { url, fetch: ask }).parseAsync();
	if (ask.blocked) return { error: ask.blocked };
	if (page.variables?.transcript && subtitles === undefined) return { error: 'YouTube did not send the page of the video.' };
	if (page.variables?.transcript) return fieldsOf(page, url, createMarkdownContent(page.content, url).trim());
	if (ask.refused) return { error: ask.refused };
	if (subtitles || ask.subtitles || (last && ask.failed && !ask.silent)) return { error: 'YouTube did not send the transcript.' };
	if (last || (ask.silent && !ask.failed)) return { silent: true, title: page.title || url };
}

/** The same as clip for a video that is not open, or { silent, title } if it has no transcript. */
export async function clipVideo(url) {
	let note;
	try {
		const small = await smallPage(url);
		if (small?.silent) return small;
		if (small) {
			const ask = sparingFetch();
			const video = await readVideo(small, url, ask);
			if (video && !(video.content && ask.noChapters)) return video;
			note = video; // Better without the chapters than not at all, should the real page fail too.
		}
		const reply = await fetch(url, { signal: AbortSignal.timeout(20_000) });
		if (!reply.ok) return note ?? { error: `YouTube answered with ${reply.status}.` };
		const text = await reply.text();
		const full = await readVideo(text, url, sparingFetch(text), true);
		return full.content ? full : note ?? full;
	} catch (error) {
		return note ?? { error: error.message };
	}
}

/**
 * Wikipedia now writes the source of a formula only into an attribute of its own, and Defuddle would make wrong text of
 * the rest. Puts it where Defuddle looks and returns what takes it away again. host/math.blood does the same.
 */
function giveSources() {
	const given = [];
	for (const math of document.querySelectorAll('math[data-mw]:not([data-latex])')) {
		try {
			const source = JSON.parse(math.getAttribute('data-mw')).body.extsrc.trim();
			if (!source) continue;
			math.setAttribute('data-latex', source);
			given.push(math);
		} catch { /* Then there is none. */ }
	}
	return () => given.forEach((math) => math.removeAttribute('data-latex'));
}

export async function clip() {
	const takeBack = giveSources();
	try {
		if (isPlaylist(location)) return await readPlaylist(location.href);
		const url = document.URL.replace(/#?:~:text=.*$/, '');
		// A selection of nothing but blank space is a stray click, so it counts as none.
		const selected = createMarkdownContent(selectedHtml(), url).trim();
		// On X the replies are mostly strangers and spam. The author's own thread stays.
		const onX = /(^|\.)(x|twitter)\.com$/.test(location.hostname);
		const options = { url: document.URL, ...(onX && { includeReplies: false }) };
		const readable = onX ? withArticleNames(document) : document;
		// Defuddle takes a copy for a page without a browser and would rather ask a third party for the article.
		const online = !selected && readable === document && LOADS_MORE.test(location.hostname);
		const page = await readPage(new Defuddle(readable, options), online);
		const markdown = selected || createMarkdownContent(page.content, url).trim();
		if (!markdown) return { error: 'knips found no text on this page. Select the text you want, then click again.' };
		return { ...fieldsOf(page, url, markdown), selected: Boolean(selected) };
	} catch (error) {
		// The others are faults in the code, which tell a user nothing.
		if (/^YouTube/.test(error.message)) return { error: error.message };
		console.warn(error);
		return { error: 'knips could not read this page. Select the text you want, then click again.' };
	} finally { takeBack(); }
}
