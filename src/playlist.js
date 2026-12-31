// Reads a playlist of YouTube: which videos are in it. They are not opened; clipVideo in clip.js
// asks YouTube for each one in the background.
export const isPlaylist = ({ hostname, pathname }) => hostname === 'www.youtube.com' && pathname === '/playlist';

/** Every value with this name, however deep: YouTube moves things around often. */
function* find(value, name) {
	if (!value || typeof value !== 'object') return;
	for (const [key, inner] of Object.entries(value)) {
		if (key === name) yield inner;
		yield* find(inner, name);
	}
}

/** The videos in a part of the list, and the token for the next part. */
function readPart(part) {
	const ids = [];
	for (const { contentType, contentId } of find(part, 'lockupViewModel')) if (/VIDEO|SHORT/.test(contentType)) ids.push(contentId);
	// The older form, which YouTube still sends to some people.
	for (const { videoId } of find(part, 'playlistVideoRenderer')) ids.push(videoId);
	const next = [...find(part, 'continuationCommand')].find(({ token }) => token)?.token;
	return { ids, next };
}

/** The settings YouTube's own scripts send with each request. */
function readContext(html) {
	for (const [, text] of html.matchAll(/ytcfg\.set\((\{.+?\})\);/gs)) {
		try {
			const { INNERTUBE_CONTEXT: context } = JSON.parse(text);
			if (context) return context;
		} catch { /* one of the small ones that are no JSON */ }
	}
}

/** { title, urls, complete } of the playlist at this address; complete is false if YouTube stopped halfway. */
export async function readPlaylist(url) {
	// Not from the open page: after a click inside YouTube its data is still that of the page before.
	const html = await (await fetch(url, { signal: AbortSignal.timeout(20_000) })).text();
	const text = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html)?.[1];
	if (!text) throw new Error('YouTube sent no playlist.');
	const data = JSON.parse(text);
	// Below the list there can be suggestions with a next part of their own.
	const list = find(data.contents, 'itemSectionRenderer').next().value;
	let { ids, next } = readPart(list);
	const videos = new Set(ids);
	const context = readContext(html);
	const asked = new Set();
	while (next && context) {
		asked.add(next);
		const answer = await fetch('/youtubei/v1/browse?prettyPrint=false', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ context, continuation: next }),
			signal: AbortSignal.timeout(20_000),
		}).then((reply) => reply.ok && reply.json()).catch(() => {}); // What is known by now is worth keeping.
		// Only this holds videos. Beside it there is the token for the comments on the playlist.
		const more = [...find(answer, 'appendContinuationItemsAction')];
		if (!more.length) break;
		const part = readPart(more);
		for (const id of part.ids) videos.add(id);
		// The same videos can come twice, the same part must not.
		if (!part.ids.length || asked.has(part.next)) break;
		next = part.next;
	}
	const title = data.metadata?.playlistMetadataRenderer?.title || 'Playlist';
	return { title, urls: Array.from(videos, (id) => `https://www.youtube.com/watch?v=${id}`), complete: !next };
}
