// Which links are found in a file, and which of them knips never loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pageKey, readLinks, refusal } from '../extension/links.js';

const BOOKMARKS = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. DO NOT EDIT! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://a.test/?x=1&amp;y=2" ADD_DATE="1" ICON="data:image/png;base64,a>b">Tom &amp; Jerry &lt;3 &#39;x&#x27; &#128512;</A>
        <DD>A description with <b>marks</b>
        <DT><H3>Read &amp; keep</H3>
        <DL><p>
            <DT><A HREF="https://b.test/one">One
              more</A>
            <DT><H3>Empty</H3>
            <DL><p>
            </DL><p>
        </DL><p>
        <DT><A HREF="https://c.test/">After the folder</A>
        <DT><A HREF="javascript:alert('%22>')">Tool</A>
        <DT><A HREF="place:sort=8">Newest</A>
    </DL><p>
    <DT><A HREF="https://d.test/">No folder</A>
</DL><p>`;

test('bookmarks keep their folders and names', () => {
	assert.deepEqual(readLinks(BOOKMARKS, 'bookmarks.html'), {
		links: [
			{ url: 'https://a.test/?x=1&y=2', title: `Tom & Jerry <3 'x' 😀`, folder: ['Bookmarks bar'] },
			{ url: 'https://b.test/one', title: 'One more', folder: ['Bookmarks bar', 'Read & keep'] },
			{ url: 'https://c.test/', title: 'After the folder', folder: ['Bookmarks bar'] },
			{ url: 'https://d.test/', title: 'No folder', folder: [] },
		],
		skipped: [
			{ url: `javascript:alert('%22>')`, why: 'This is a bookmarklet, not a page.' },
			{ url: 'place:sort=8', why: 'This is no web page (place:).' },
		],
	});
	assert.deepEqual(readLinks(BOOKMARKS), readLinks(BOOKMARKS, 'bookmarks.html'), 'pasted');
});

test('Markdown and plain text', () => {
	const text = `# Reading
- [A [b\\] c](https://a.test/x_(y) "Title") and https://b.test/end. (see https://c.test/w_(z)), **https://d.test/**
- <https://e.test/> \`https://f.test/code\` ![picture](https://g.test/p) [![logo](https://h.test/l)](https://i.test/)
| https://j.test/|table|
[ref]: https://k.test/ref
[a \\[b\\]](https://l.test/) [c](https://m.test/x_\\(y\\)\\_z) ftp://m.test/ www.n.test`;
	const { links, skipped } = readLinks(text, 'list.md');
	assert.deepEqual(links.map(({ url }) => url), ['https://a.test/x_(y)', 'https://b.test/end', 'https://c.test/w_(z)', 'https://d.test/', 'https://e.test/', 'https://f.test/code', 'https://i.test/', 'https://j.test/|table', 'https://k.test/ref', 'https://l.test/', 'https://m.test/x_(y)_z']);
	assert.equal(links.at(-2).title, 'a [b]');
	assert.deepEqual(skipped, []);
	assert.deepEqual(readLinks('nothing here'), { links: [], skipped: [] });
	assert.deepEqual(readLinks('https://a.test/list=x_ and _https://b.test/y_').links.map(({ url }) => url), ['https://a.test/list=x_', 'https://b.test/y'], 'the end of a number and of emphasis');
});

test('the same page counts once', () => {
	const same = ['https://a.test/x', 'http://www.a.test/x/', 'https://A.test/x#part', 'https://a.test/x?utm_source=b&fbclid=1'];
	const { links, skipped } = readLinks([...same, 'https://a.test/x?id=1', 'https://a.test/#/x', 'https://a.test/#/y'].join('\n'));
	assert.deepEqual(links.map(({ url }) => url), [same[0], 'https://a.test/x?id=1', 'https://a.test/#/x', 'https://a.test/#/y']);
	assert.deepEqual(skipped, same.slice(1).map((url) => ({ url, why: 'This page is already in the list.' })));
	assert.equal(pageKey('https://a.test:8443/x/?a=1&utm_id=2&b=2'), 'a.test:8443/x?a=1&b=2');
});

test('the program and this page agree on what the same page is', () => {
	const tests = fs.readFileSync(new URL('../host/vault_tests.blood', import.meta.url), 'utf8');
	const [, same, other] = /let same = \[([^]*?)\n    \][^]*?let other = \[([^]*?)\n    \]/.exec(tests);
	const pairs = (text) => [...text.matchAll(/\["([^"]+)", "([^"]+)"\]/g)].map(([, a, b]) => [a, b]);
	assert.ok(pairs(same).length > 5 && pairs(other).length > 8);
	for (const [a, b] of pairs(same)) assert.equal(pageKey(a), pageKey(b));
	for (const [a, b] of pairs(other)) assert.notEqual(pageKey(a), pageKey(b));
});

test('this computer and private networks are left out in every notation', () => {
	for (const host of [
		'localhost', 'LOCALHOST.', 'x.localhost', 'nas', 'nas.local', 'a.internal', 'b.home.arpa', 'router.lan', 'fritz.box', 'printer.home', 'x.corp', 'nas.intranet', 'a.private', 'speedport.ip',
		'127.0.0.1', '127.1', '2130706433', '0x7f.0.0.1', '0177.0.0.1', '0', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1', '169.254.169.254',
		'100.64.0.1', '100.127.0.1', '192.0.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255', '１２７.0.0.1', '127.0.0.1.',
		'[::1]', '[::]', '[fc00::1]', '[fd12:3456::1]', '[fe80::1]', '[::ffff:127.0.0.1]', '[::ffff:192.168.0.1]', '[::7f00:1]', '[64:ff9b::a00:1]', '[2002:7f00:1::]', '[ff02::1]',
	]) assert.match(refusal(`http://${host}/x`), /own network/, host);
	for (const host of ['a.test', '1.1.1.1', '100.63.0.1', '172.32.0.1', '172.15.0.1', '192.169.0.1', '9.9.9.9', '[2606:4700::1111]', 'local.test', 'mylocal.test', '10.test']) {
		assert.equal(refusal(`http://${host}/x`), '', host);
	}
});

test('what is no page is left out', () => {
	for (const [url, why] of [
		['file:///etc/passwd', /no web page \(file:\)/], ['data:text/html,x', /\(data:\)/], ['JavaScript:x', /bookmarklet/], ['about:blank', /no web page/],
		['chrome://settings', /no web page/], ['ftp://a.test/x', /no web page/], ['blob:https://a.test/x', /no web page/], ['', /no valid address/], ['/relative', /no valid address/], ['https://', /no valid address/],
		['https://me:pass@a.test/', /password/], ['https://me@a.test/', /password/],
		['https://a.test/x.ZIP', /a file.*\(\.zip\)/], ['https://a.test/x.pdf?y=1#z', /a file/], ['https://a.test/x.tar.gz', /a file/], ['https://a.test/x.mp4', /a file/], ['https://a.test/x.jpeg', /a file/], ['https://a.test/x.dmg', /a file/],
	]) assert.match(refusal(url), why, url);
	for (const url of ['https://a.test/x.html', 'https://a.test/x.php?file=y.zip', 'https://a.test/zip', 'https://en.wikipedia.org/wiki/File:X.jpg', 'https://github.com/a/b/blob/main/x.png', 'https://a.test/v1.2']) assert.equal(refusal(url), '', url);
});

test('20,000 bookmarks take less than a second', () => {
	const icon = `data:image/png;base64,${'A'.repeat(1000)}`;
	const text = `<DL><p>${Array.from({ length: 200 }, (_, i) => `<DT><H3>Folder ${i}</H3><DL><p>${Array.from({ length: 100 }, (_, j) => `<DT><A HREF="https://site${i}.test/${j}" ICON="${icon}">Page ${j}</A>\n`).join('')}</DL><p>`).join('')}</DL>`;
	const start = performance.now();
	const { links } = readLinks(text, 'b.html');
	const took = performance.now() - start;
	assert.equal(links.length, 20_000);
	assert.deepEqual(links.at(-1).folder, ['Folder 199']);
	assert.ok(took < 1000, `${took} ms`);
	// Broken files must not take ages either.
	for (const broken of ['<a href="', '<a href=x>', '[', '[a](https://x', '<h3>', '<h3', 'https://x.test/(((((']) {
		const from = performance.now();
		readLinks(broken.repeat(broken.startsWith('<h3') ? 80_000 : 3000));
		assert.ok(performance.now() - from < 1000, `${broken}: ${performance.now() - from} ms`);
	}
	for (const [text, name] of [[`<h3>${'<'.repeat(100_000)}</h3>`, 'b.html'], [`[a](https://a.test/${'x'.repeat(100_000)}`], [`https://a.test/${')'.repeat(100_000)}`]]) {
		const from = performance.now();
		readLinks(text, name);
		assert.ok(performance.now() - from < 1000, `${text.slice(0, 20)}: ${performance.now() - from} ms`);
	}
});
