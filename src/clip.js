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

/** Adds what YouTube's own scripts add to an open page, and where Defuddle finds the whole description. Tells whether there are subtitles. */
function addVideoData(video, url) {
	const youtube = new YoutubeExtractor(video, url);
	const data = youtube.getValidatedPlayerResponse();
	if (!data?.videoDetails) return false;
	const { title: name, author, shortDescription: description } = data.videoDetails;
	const { uploadDate, thumbnail } = data.microformat?.playerMicroformatRenderer ?? {};
	const script = video.createElement('script');
	script.type = 'application/ld+json';
	script.textContent = JSON.stringify({ '@type': 'VideoObject', '@id': url, name, author, description, uploadDate, thumbnailUrl: thumbnail?.thumbnails?.map((t) => t.url) });
	video.head.append(script);
	return youtube.getCaptionTracks(data).length > 0;
}

/** The same as clip for a video that is not open, or { silent, title } if it has no transcript. */
export async function clipVideo(url) {
	try {
		const reply = await fetch(url, { signal: AbortSignal.timeout(20_000) });
		if (!reply.ok) return { error: `YouTube answered with ${reply.status}.` };
		const video = new DOMParser().parseFromString(await reply.text(), 'text/html');
		const subtitles = addVideoData(video, url);
		const page = await new Defuddle(video, { url }).parseAsync();
		if (!page.variables?.transcript && subtitles) return { error: 'YouTube did not send the transcript.' };
		if (!page.variables?.transcript) return { silent: true, title: page.title || url };
		return fieldsOf(page, url, createMarkdownContent(page.content, url).trim());
	} catch (error) {
		return { error: String(error) };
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
		if (!markdown) return { error: 'No content was found on this page.' };
		return { ...fieldsOf(page, url, markdown), selected: Boolean(selected) };
	} catch (error) {
		return { error: String(error) };
	} finally { takeBack(); }
}
