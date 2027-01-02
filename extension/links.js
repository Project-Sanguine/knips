// Finds the links in an export of bookmarks, in Markdown and in plain text, and leaves out what is no public page.

/** Files that are no pages, by the ending of the address. */
const FILES = /\.(?:zip|rar|7z|tar|gz|tgz|bz2|xz|zst|pdf|epub|mobi|docx?|xlsx?|pptx?|od[tsp]|csv|exe|msi|dmg|pkg|deb|rpm|apk|appimage|jar|iso|img|bin|torrent|mp[34]|m4[av]|mkv|webm|avi|mov|wmv|flac|wav|og[gv]|opus|aac|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|psd|ttf|otf|woff2?)$/i;
/** There such an address is a page about the file. */
const ABOUT_FILES = /\/(?:wiki|blob)\//;
/** Names that only mean something in the own network. */
const OWN_NAMES = /(?:^|\.)(?:localhost|local|internal|home\.arpa|lan|home|corp|intranet|private|fritz\.box|speedport\.ip)$/;

/** IPv4 as the URL parser gives it: it turns all other notations into four decimal numbers. */
function privateV4([a, b, c]) {
	return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
		|| (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && c === 0))) || (a === 198 && (b === 18 || b === 19));
}

/** Whether this URL leads to this computer or the own network, as far as its name tells. */
export function isLocal({ hostname }) {
	const host = hostname.replace(/\.+$/, '');
	if (host.startsWith('[')) {
		// All public addresses begin with 2 or 3. Those with 2002 can contain a private IPv4.
		const first = parseInt(host.slice(1), 16);
		return !(first >= 0x2000 && first < 0x4000 && first !== 0x2002);
	}
	if (/^\d+(?:\.\d+){3}$/.test(host)) return privateV4(host.split('.').map(Number));
	return !host.includes('.') || OWN_NAMES.test(host);
}

/** Why this address is not loaded, or '' if it is one of a public page. */
export function refusal(address) {
	let url;
	try { url = new URL(address); } catch { return 'This is no valid address.'; }
	if (url.protocol === 'javascript:') return 'This is a bookmarklet, not a page.';
	if (!/^https?:$/.test(url.protocol)) return `This is no web page (${url.protocol}).`;
	if (url.username || url.password) return 'The address contains a user name or a password.';
	if (isLocal(url)) return 'This is an address in your own network or on this computer.';
	const file = !ABOUT_FILES.test(url.pathname) && FILES.exec(url.pathname);
	return file ? `This is a file, not a page (${file[0].toLowerCase()}).` : '';
}

/** Marks in an address that only say where the reader came from, as in host/vault.blood. */
const TRACKING = /^(?:utm_.*|fbclid|gclid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|ref_src|ref_url)?$/;

/** What two addresses of the same page have in common, by the same rules as page_key in host/vault.blood. */
export function pageKey(address) {
	const { host: full, pathname, search, hash } = new URL(address);
	let host = full.replace(/^www\./, '');
	if (/^(?:mobile\.)?(?:twitter|x)\.com$/.test(host)) host = 'x.com';
	const shares = ['youtube.com', 'youtu.be', 'open.spotify.com'].includes(host);
	// A video opened from a playlist also has the list in its address.
	const video = host === 'youtube.com' && pathname === '/watch';
	const marks = search.slice(1).split('&').filter((part) => {
		const [name] = part.split('=');
		return !(TRACKING.test(name) || (host === 'x.com' && /^[st]$/.test(name)) || (shares && name === 'si') || (video && name !== 'v'));
	}).join('&');
	// Some sites keep the page itself after the #.
	return `${host}${pathname.replace(/\/$/, '')}${marks && `?${marks}`}${/^#[/!]/.test(hash) ? hash : ''}`;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Undoes what browsers do to names and addresses in their exports. */
function decode(text) {
	return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos|nbsp));/gi, (all, hex, decimal, name) => {
		if (name) return NAMED[name.toLowerCase()];
		const code = hex ? parseInt(hex, 16) : Number(decimal);
		return code <= 0x10ffff ? String.fromCodePoint(code) : all;
	});
}

/** The text of an element on one line. */
const inner = (html) => decode(html.replace(/<[^<>]*>/g, '')).replace(/\s+/g, ' ').trim();

/** Text without further headings, lists and links: that way each part of the file is only looked at once. */
const TEXT = String.raw`((?:(?!</?(?:h3|dl|a)\b)[^])*)`;
const HTML = new RegExp(String.raw`<h3\b[^<>]*>${TEXT}</h3>|(</dl\b)|(<dl\b)|<a\b((?:"[^"]*"|'[^']*'|[^"'<>])*)>${TEXT}</a>`, 'gi');

/** Bookmarks as all browsers export them: a list <DL> belongs to the heading <H3> before it. Also takes other HTML. */
function* fromHtml(text) {
	const folders = [];
	let name = '';
	for (const [, heading, close, open, attributes, title] of text.matchAll(HTML)) {
		if (heading !== undefined) name = inner(heading);
		else if (close) folders.pop();
		else if (open) {
			folders.push(name);
			name = '';
		} else {
			const href = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/i.exec(attributes);
			if (href) yield { url: decode(href[1] ?? href[2] ?? href[3]).trim(), title: inner(title), folder: folders.filter(Boolean) };
		}
	}
}

/** An address in running text without what belongs to the sentence around it. `before` is the sign in front of it. */
function trim(url, before) {
	const count = (sign) => url.split(sign).length;
	// So many brackets were opened before the address.
	const extra = { ')': count(')') - count('('), ']': count(']') - count('[') };
	let end = url.length;
	for (; /[.,;:!?'*_`|)\]]/.test(url[end - 1]); end--) {
		// The numbers of videos and playlists can end with this one.
		if (url[end - 1] === '_' && before !== '_') break;
		if (url[end - 1] in extra && extra[url[end - 1]]-- <= 0) break;
	}
	return url.slice(0, end);
}

/** Links [text](address) and bare addresses. Pictures are no links. */
function* fromText(text) {
	for (const { index, 1: picture, 2: title, 3: target, 4: bare } of text.matchAll(/(!?)\[((?:[^[\]\\]|\\[^])*)\]\(\s*<?(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)(?:[\s>][^)\n]*)?\)|(https?:\/\/[^\s<>"]+)/gi)) {
		if (picture) continue;
		if (bare) yield { url: trim(bare, text[index - 1]), title: '', folder: [] };
		// Obsidian Web Clipper and knips write \( for a bracket in an address.
		else yield { url: target.replace(/\\([!-/:-@[-`{-~])/g, '$1'), title: title.replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim(), folder: [] };
	}
}

/**
 * The links in a file with this name, or in pasted text without one: { links: [{ url, title, folder: names }],
 * skipped: [{ url, why }] }. The folder is the list of names from the outermost on.
 */
export function readLinks(text, name = '') {
	const html = /\.html?$/i.test(name) || (!/\.(?:txt|md|markdown)$/i.test(name) && /<a\s[^>]*\bhref\s*=/i.test(text));
	const links = [];
	const skipped = [];
	const seen = new Set();
	for (const link of html ? fromHtml(text) : fromText(text)) {
		const why = refusal(link.url);
		const key = why || pageKey(link.url);
		if (why || seen.has(key)) skipped.push({ url: link.url, why: why || 'This page is already in the list.' });
		else {
			seen.add(key);
			links.push({ ...link, url: new URL(link.url).href });
		}
	}
	return { links, skipped };
}
