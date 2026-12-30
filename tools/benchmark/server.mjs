// The internet of the benchmark: one server on this computer that answers for every name. It notes each
// request, so it also shows what a browser or an extension asks for on its own.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { connect } from 'node:net';
import path from 'node:path';

/** 800 x 500, because clippers leave out what is as small as an icon. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAyAAAAH0AQAAAADtO3TVAAAAxUlEQVR42u3NMQEAAAwCIPuX1hTbBQVIH0QikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikUgkEolEIpFIJBKJRCKRSCQSiUQikVwZyReYD18j2sEAAAAASUVORK5CYII=', 'base64');

/** `folder` is for the throwaway certificate. */
export async function serve(folder) {
	const [key, cert] = [path.join(folder, 'key.pem'), path.join(folder, 'cert.pem')];
	const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=benchmark'], { encoding: 'utf8' });
	if (made.status) throw new Error(`openssl: ${made.stderr}`);
	const pages = new Map();
	const asked = [];
	const answer = (request, response) => {
		// Firefox uses this server as its proxy and then sends whole addresses.
		const url = request.url.startsWith('http://') ? request.url : `${request.socket.encrypted ? 'https' : 'http'}://${request.headers.host}${request.url}`;
		const page = pages.get(url) ?? pages.get(url.replace(/#.*/, ''));
		asked.push({ at: Date.now(), url, method: request.method, page: Boolean(page), agent: request.headers['sec-fetch-dest'] ?? '', origin: request.headers.origin ?? request.headers.referer ?? '' });
		const { pathname } = new URL(url);
		if (page) {
			const head = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };
			// Stored pages stay as they were stored: their scripts would only fail.
			if (!page.scripts) head['content-security-policy'] = "script-src 'none'";
			response.writeHead(200, head);
			response.end(page.body);
		} else if (request.headers['sec-fetch-dest'] === 'image' || /\.(png|jpe?g|gif|webp|avif|ico)$/i.test(pathname)) {
			response.writeHead(200, { 'content-type': 'image/png' });
			response.end(PICTURE);
		} else {
			const found = extra.find((it) => it(new URL(url), request, response));
			if (found) return;
			response.writeHead(404, { 'content-type': 'text/plain' });
			response.end();
		}
	};
	const extra = [];
	const plain = http.createServer(answer);
	const secure = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, answer);
	for (const server of [plain, secure]) await new Promise((r) => server.listen(0, '127.0.0.1', r));
	plain.on('connect', (_, socket) => {
		const inner = connect(secure.address().port, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); inner.pipe(socket).pipe(inner); });
		for (const [one, other] of [[inner, socket], [socket, inner]]) one.on('error', () => other.destroy());
	});
	return {
		pages, asked, extra,
		plain: plain.address().port, secure: secure.address().port,
		/** Every name leads here. */
		rules: `MAP *:80 127.0.0.1:${plain.address().port}, MAP *:443 127.0.0.1:${secure.address().port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
		close() { for (const server of [plain, secure]) { server.closeAllConnections(); server.close(); } },
	};
}
