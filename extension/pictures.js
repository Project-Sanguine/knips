// The pictures of a note, loaded so that they can be saved next to it. Only if the options ask for that.
import { ALL_SITES } from './common.js';
import { isLocal } from './links.js';

/** So many milliseconds all pictures of a note have together, so many bytes, and there are so many at most. All others stay links. */
const LIMIT = 20_000;
const BYTES = 100_000_000;
const MOST = 500;
const AT_ONCE = 6;
const ENDINGS = new Map(Object.entries({
	'image/png': 'png', 'image/apng': 'png', 'image/x-png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/pjpeg': 'jpg', 'image/gif': 'gif',
	'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp',
}));
/** Videos and posts that Obsidian shows in a note look like pictures there, see md_embed in host/markdown.blood. */
const EMBED = /^https?:\/\/(?:www\.)?(?:youtube\.com\/watch|(?:x|twitter)\.com\/[^/]+\/status)/i;
/** The start of a picture and its address, as host/markdown.blood writes it or a user types it. What comes before it here stays as it is. */
const PICTURE = new RegExp([
	/(?<![^])---\r?\n[^]*?\n---(?=\r?\n)/, // The properties of the note.
	/^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(?<fence>`{3,20}|~{3,20})[^`\n]*\n(?:(?:[^]*?\n)??[ \t>]*\k<fence>[`~]*[ \t]*$|[^]*)/, // Code in lines of its own, to the end of the note if nothing closes it.
	/\\[^\n]/,
	/(?<!`)(?<span>`+)(?!`)(?:[^\n]|\n(?![ \t]*\n)){1,10000}?(?<!`)\k<span>(?!`)/, // Code in a line.
	/(?<start>!\[(?:\\[^\n]|\[[^\\[\]]{0,1000}\]|[^\\[\]]){0,2000}\]\()(?<address><https?:[^<>\n]{1,8000}>|https?:(?:\\[^\s]|\([^\s()]{0,1000}\)|[^\s\\()<>]){1,8000}(?=[\s)]))/,
].map(({ source }) => source).join('|'), 'gim');

/** What the address is without the signs of Markdown. */
const plain = (address) => address.replace(/^<|>$/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1').replaceAll('&amp;', '&');

/** Gives { ending, data }, or nothing if it is no picture. `room` has the bytes that are left for all. */
async function load(address, room, signal) {
	const url = plain(address);
	// A page could name any address here. So none in the network of the user, and no sign-ins.
	if (EMBED.test(url) || isLocal(new URL(url))) return undefined;
	const answer = await fetch(url, { credentials: 'omit', signal });
	const type = answer.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
	// Some servers do not say what it is.
	const ending = ENDINGS.get(type) ?? (/^(?:image\/.*|.*\/octet-stream)?$/.test(type) ? /\.(png|jpg|jpeg|gif|webp|avif|svg|bmp)$/i.exec(new URL(answer.url).pathname)?.[1].toLowerCase() : undefined);
	if (!answer.ok || !ending || isLocal(new URL(answer.url))) {
		answer.body?.cancel();
		return undefined;
	}
	const parts = [];
	let size = 0;
	let data;
	try {
		for await (const part of answer.body) {
			size += part.length;
			room.left -= part.length;
			if (room.left < 0) return undefined; // Leaving the loop ends the download.
			parts.push(part);
		}
		data = new Blob(parts);
	} finally {
		if (!data) room.left += size; // For the others that are still loading.
	}
	return size ? { ending, data } : undefined;
}

/** The pictures of this note as { address as it stands there: { ending, data } }, without those that cannot be loaded. */
export async function picturesOf(text) {
	if (!(await chrome.storage.local.get('pictures')).pictures || !await chrome.permissions.contains(ALL_SITES)) return new Map();
	const addresses = [...new Set(Array.from(text.matchAll(PICTURE), ({ groups }) => groups.address).filter(Boolean))].slice(0, MOST);
	const pictures = [];
	const signal = AbortSignal.timeout(LIMIT);
	const room = { left: BYTES };
	let next = 0;
	async function work() {
		while (next < addresses.length) {
			const i = next++;
			pictures[i] = await load(addresses[i], room, signal).catch(() => {});
		}
	}
	await Promise.all(Array.from({ length: AT_ONCE }, work));
	return new Map(addresses.map((address, i) => [address, pictures[i]]).filter(([, picture]) => picture));
}

/** The note with the paths of these files, { address: path from the note }, instead of the addresses. */
export function withFiles(text, files) {
	if (!files.size) return text;
	return text.replace(PICTURE, (all, ...more) => {
		const { start, address } = more.at(-1);
		// With ./ Obsidian looks next to the note first, and not at the top of the vault.
		return files.has(address) ? `${start}./${encodeURI(files.get(address)).replace(/[()]/g, (sign) => `%${sign.charCodeAt(0).toString(16)}`)}` : all;
	});
}
