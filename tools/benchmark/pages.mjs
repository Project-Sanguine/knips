// The pages of the benchmark. The generated ones are the same on every computer, and because they are made
// here, it is known what has to be in a note of them: `truth`, which quality.mjs checks.
//
// truth: title, author, published (day), must: texts in this order, not: texts that do not belong there,
//        headings: [level, text], code: [language, text], tables: [[first cells], number of rows],
//        links: [text, address], images: [addresses], items: [depth from 0, text] of list entries
import fs from 'node:fs';
import path from 'node:path';
import { chance, root } from './common.mjs';

const WORDS = 'the river town and a small bridge of stone was built when people from both sides began to trade salt wool grain before winter closed roads that led north later maps show its harbour market tower while letters describe floods repairs new laws long journeys quiet years'.split(' ');
/** Text without meaning. Each sentence has a number, so that every one can be found again. */
function writer(seed) {
	const random = chance(seed);
	const some = (n) => Array.from({ length: n }, () => WORDS[random(WORDS.length)]).join(' ');
	let last = 0;
	const sentence = (more = '') => { const s = some(7 + random(14)); return `${s[0].toUpperCase()}${s.slice(1)} ${seed}x${++last}${more}.`; };
	return { random, some, sentence, mark: () => `${seed}x${last}` };
}
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const page = (title, head, body, lang = 'en') => `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${escape(title)}</title>${head}</head><body>${body}</body></html>`;
const meta = ({ title, author, published, site }) => `<meta property="og:title" content="${escape(title)}"><meta property="og:site_name" content="${escape(site)}"><meta name="author" content="${escape(author)}"><meta property="article:published_time" content="${published}T08:00:00Z">`;

/** A few hundred words, two links, a picture. */
function blog() {
	const w = writer(11);
	const must = [];
	const p = (more = '') => { const s = [w.sentence(), w.sentence(), w.sentence()]; must.push(w.mark()); return `<p>${s.join(' ')}${more}</p>`; };
	const body = `<header><a href="/">Ada's notes</a><nav><a href="/about">About</a> <a href="/feed">Feed</a></nav></header><main><article><h1>Notes on an old bridge</h1><p class="meta">By <a href="/about">Ada Example</a>, <time datetime="2026-03-04">4 March 2026</time></p>${p()}${p(' See <a href="https://example.org/plan">the first plan</a>.')}<h2>What is left</h2>${p()}<figure><img src="/img/bridge.jpg" width="800" height="500" alt="The bridge today"><figcaption>The bridge from the south</figcaption></figure>${p(' <em>Slowly</em> and <strong>carefully</strong>.')}${p()}</article></main><footer>Copyright Ada, all rights reserved-footer</footer>`;
	const about = { title: 'Notes on an old bridge', author: 'Ada Example', published: '2026-03-04', site: "Ada's notes" };
	return { body: page(about.title, meta(about), body), truth: { ...about, must, headings: [[2, 'What is left']], links: [['the first plan', 'https://example.org/plan']], images: ['https://blog.example.org/img/bridge.jpg'], not: ['reserved-footer', 'Feed'] } };
}

/** Built like an article of a newspaper, with things around it that do not belong into the note. */
function news(clutter = 1) {
	const w = writer(clutter > 1 ? 23 : 21);
	const [must, headings, links, images] = [[], [], [], []];
	const teaser = () => `<li><a href="/${w.some(3).replaceAll(' ', '-')}"><img src="/t.jpg" width="120" height="80" alt=""><span>Teaser-junk ${w.some(8)}</span></a></li>`;
	const advert = (i) => `<div class="ad ad-slot" id="ad-${i}" aria-label="Advertisement"><p>Sponsored-junk: ${w.some(10)}</p><a href="https://ads.example.net/${i}"><img src="https://ads.example.net/${i}.png" width="300" height="250" alt="Ad"></a></div>`;
	const parts = Array.from({ length: 100 }, (_, i) => {
		let html = '';
		if (i % 12 === 0) { const h = `${w.some(4)} part ${i}`; headings.push([2, h]); html += `<h2>${h}</h2>`; }
		if (i % 25 === 9) { images.push(`https://news.example.org/p${i}.jpg`); html += `<figure><img src="/p${i}.jpg" width="900" height="600" alt="Picture ${i}"><figcaption>${w.sentence()}</figcaption></figure>`; }
		if (i % 30 === 14) html += `<aside class="related"><h3>More on this</h3><ul>${teaser()}${teaser()}${teaser()}</ul></aside>`;
		if (clutter > 1 && i % 6 === 3) html += advert(i);
		const link = w.some(2);
		links.push([link, `https://news.example.org/topic/${i}`]);
		const text = [w.sentence(), w.sentence(), w.sentence(), w.sentence()].join(' ');
		must.push(w.mark());
		return `${html}<p>${text} <a href="/topic/${i}">${link}</a>.</p>`;
	}).join('\n');
	const about = { title: clutter > 1 ? 'The market that never closes' : 'The bridge that outlived its town', author: 'Ada Example', published: '2026-11-02', site: 'Example News' };
	const wrap = clutter > 1 ? `<div class="mega-menu">${Array.from({ length: 30 }, () => `<div class="menu-col"><h4>${w.some(2)}</h4><ul>${teaser().repeat(12)}</ul></div>`).join('')}</div>` : '';
	const side = clutter > 1 ? `<aside class="sidebar">${Array.from({ length: 40 }, (_, i) => advert(1000 + i)).join('')}<div class="newsletter"><h3>Newsletter-junk</h3><form><input type="email"><button>Subscribe-junk</button></form></div></aside>` : '';
	const body = `<header><nav>${`<a href="/s">${w.some(1)}</a>`.repeat(40)}</nav>${wrap}</header><div class="cookie">We use cookies-junk.</div><main><article><h1>${about.title}</h1><p class="byline">By <a href="/ada">Ada Example</a></p><time datetime="2026-11-02T08:00:00Z">2 November 2026</time><div class="share"><button>Share-junk</button></div>${parts}</article>${side}<section class="comments"><h2>Comments</h2>${Array.from({ length: 30 }, () => `<div class="comment"><b>${w.some(1)}</b><p>Comment-junk ${w.some(12)}</p></div>`).join('')}</section></main><footer><ul>${teaser().repeat(20 * clutter)}</ul></footer>`;
	return { body: page(about.title, `${meta(about)}<style>nav a{margin:4px}.cookie{display:none}</style>`, body), truth: { ...about, must, headings, links, images, not: ['Teaser-junk', 'cookies-junk', 'Comment-junk', 'Share-junk', 'Sponsored-junk', 'Subscribe-junk'] } };
}

/** Built like an article on Wikipedia: links, references, tables, pictures. `sections` makes it as long as wanted. */
export function encyclopedia(sections = 40, seed = 31) {
	const w = writer(seed);
	const [must, headings, tables] = [[], [], []];
	let notes = 0;
	const link = () => ` <a href="/wiki/${w.some(2).replaceAll(' ', '_')}" title="${w.some(2)}">${w.some(2)}</a>`;
	const ref = () => `<sup id="cite_ref-${++notes}" class="reference"><a href="#cite_note-${notes}"><span class="cite-bracket">[</span>${notes}<span class="cite-bracket">]</span></a></sup>`;
	const p = () => { const html = `<p>${Array.from({ length: 5 }, () => w.sentence(link()) + (w.random(2) ? ref() : '')).join(' ')}</p>`; must.push(w.mark()); return html; };
	const table = (n) => { tables.push([['Year', 'Event', 'Place'], 12]); return `<table class="wikitable"><tbody><tr><th>Year</th><th>Event</th><th>Place</th></tr>${Array.from({ length: 12 }, (_, i) => `<tr><td>${1500 + i}</td><td>${w.some(5)} ${n}</td><td>${link()}</td></tr>`).join('')}</tbody></table>`; };
	const figure = () => `<figure typeof="mw:File/Thumb"><a href="/wiki/File:A.jpg" class="mw-file-description"><img src="//upload.wikimedia.org/${w.random(1e6)}.jpg" width="250" height="180" class="mw-file-element"></a><figcaption>${w.sentence()}</figcaption></figure>`;
	const all = Array.from({ length: sections }, (_, i) => { const h = `${w.some(3)} ${i}`; headings.push([2, h]); return `<div class="mw-heading mw-heading2"><h2 id="s${i}">${h}</h2><span class="mw-editsection">[<a href="/w/index.php?action=edit&amp;section=${i}">edit-junk</a>]</span></div>${figure()}${Array.from({ length: 7 }, p).join('')}${i % 5 ? '' : table(i)}<ul>${Array.from({ length: 4 }, () => `<li>${w.sentence(link())}</li>`).join('')}</ul>`; });
	const intro = p();
	must.unshift(must.pop());
	const list = Array.from({ length: notes }, (_, i) => `<li id="cite_note-${i + 1}"><span class="mw-cite-backlink"><b><a href="#cite_ref-${i + 1}">^</a></b></span> <span class="reference-text"><cite class="citation web"><a rel="nofollow" class="external text" href="https://example.org/${i}">${w.some(5)}</a></cite></span></li>`).join('');
	const body = `<div id="mw-navigation">${link().repeat(40)}</div><main id="content"><h1 id="firstHeading">Stone bridge</h1><div id="bodyContent"><div id="mw-content-text" class="mw-body-content"><div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">${intro}${all.join('\n')}<h2 id="References">References</h2><div class="reflist"><ol class="references">${list}</ol></div></div></div></div></main><footer>${link().repeat(20)}</footer>`;
	return { body: page('Stone bridge - Wikipedia', '<meta property="og:title" content="Stone bridge - Wikipedia">', body.replace(/^/, '')), truth: { title: 'Stone bridge', must, headings, tables, not: ['edit-junk'] } };
}

const SNIPPETS = {
	js: ['const river = await open("north");', 'if (a < b && b > c) {', '\treturn `${a} & ${b}`;', '}', '', '// end'],
	python: ['def cross(bridge, load=3):', '    """Return the toll."""', '    if load > 3 and bridge["old"]:', '        raise ValueError("too heavy")', '', '    return load * 2'],
	bash: ['#!/usr/bin/env bash', 'for f in *.md; do', '  grep -c "bridge" "$f" | sort -n > /tmp/count', 'done'],
	rust: ['fn main() {', '    let v: Vec<u8> = vec![1, 2, 3];', "    let s: &'static str = \"stone\";", '    println!("{} {:?}", s, v);', '}'],
	html: ['<div class="note">', '  <p>Text &amp; more</p>', '</div>'],
};
/** Technical documentation: side navigation, all levels of headings, code with languages, tables, nested lists, boxes. */
function documentation(chapters = 8) {
	const w = writer(41);
	const [must, headings, code, tables, items] = [[], [], [], [], []];
	const p = () => { const html = `<p>${w.sentence()} Use <code>open(path)</code> here. ${w.sentence()}</p>`; must.push(w.mark()); return html; };
	const block = (lang, i) => { const text = [...SNIPPETS[lang], `${lang === 'python' || lang === 'bash' ? '#' : lang === 'html' ? '<!--' : '//'} block ${i}${lang === 'html' ? ' -->' : ''}`].join('\n'); code.push([lang, text]); return `<div class="highlight"><pre><code class="language-${lang}">${escape(text).split('\n').map((line) => line.replace(/^(\s*)(const|def|for|fn|let|return|if)\b/, '$1<span class="k">$2</span>')).join('\n')}</code></pre></div>`; };
	const list = (i) => { const entry = (depth, name) => { items.push([depth, name]); return name; }; return `<ul><li>${entry(0, `first ${i}`)}<ul><li>${entry(1, `inner ${i}`)}<ul><li>${entry(2, `deepest ${i}`)}</li></ul></li><li>${entry(1, `second inner ${i}`)}</li></ul></li><li>${entry(0, `last ${i}`)}</li></ul>`; };
	const table = (i) => { tables.push([['Option', 'Type', 'Meaning'], 4]); return `<table><thead><tr><th>Option</th><th>Type</th><th>Meaning</th></tr></thead><tbody>${Array.from({ length: 4 }, (_, n) => `<tr><td><code>opt${i}${n}</code></td><td>a | b</td><td>${w.some(6)}</td></tr>`).join('')}</tbody></table>`; };
	const head = (level, text) => { headings.push([level, text]); return `<h${level} id="${text.replaceAll(' ', '-')}">${text}<a class="headerlink" href="#${text.replaceAll(' ', '-')}" title="Link to this heading">¶</a></h${level}>`; };
	const langs = Object.keys(SNIPPETS);
	const body = Array.from({ length: chapters }, (_, i) => `<section>${head(2, `Chapter ${i}`)}${p()}${block(langs[i % langs.length], i)}${head(3, `Options ${i}`)}${p()}${table(i)}<div class="admonition note"><p class="admonition-title">Note</p>${p()}</div>${head(4, `Details ${i}`)}${list(i)}${block(langs[(i + 2) % langs.length], `${i}b`)}${p()}</section>`).join('');
	const side = `<nav class="sidebar" role="navigation"><ul>${Array.from({ length: 120 }, (_, i) => `<li><a href="/doc/${i}">Nav-junk ${i}</a></li>`).join('')}</ul></nav>`;
	return { body: page('Working with bridges — Example Docs', '<meta property="og:title" content="Working with bridges">', `${side}<main role="main"><article class="doc"><h1>Working with bridges</h1>${p()}${body}</article></main><footer>Built with Nav-junk</footer>`), truth: { title: 'Working with bridges', must: [must.pop(), ...must], headings, code, tables, items, not: ['Nav-junk'] } };
}

/** Built like a README on GitHub, inside the page around it. */
function readme() {
	const w = writer(51);
	const [must, headings, code, links] = [[], [], [], []];
	const head = (level, text) => { headings.push([level, text]); return `<div class="markdown-heading" dir="auto"><h${level} tabindex="-1" class="heading-element" dir="auto">${text}</h${level}><a id="user-content-${text}" class="anchor" aria-label="Permalink: ${text}" href="#${text}"><svg class="octicon octicon-link" viewBox="0 0 16 16" width="16" height="16"><path d="m7 3"></path></svg></a></div>`; };
	const p = () => { const link = w.some(2); links.push([link, `https://github.com/ada/tool/blob/main/docs/${links.length}.md`]); const html = `<p dir="auto">${w.sentence()} ${w.sentence()} <a href="/ada/tool/blob/main/docs/${links.length - 1}.md">${link}</a></p>`; must.push(w.mark()); return html; };
	const block = (lang) => { const text = SNIPPETS[lang].join('\n'); code.push([lang, text]); return `<div class="highlight highlight-source-${lang === 'bash' ? 'shell' : lang} notranslate position-relative overflow-auto" dir="auto" data-snippet-clipboard-copy-content="${escape(text)}"><pre>${escape(text)}</pre><div class="zeroclipboard-container"><clipboard-copy aria-label="Copy-junk" value="${escape(text)}"></clipboard-copy></div></div>`; };
	const text = `${head(2, 'Install')}${p()}${block('bash')}${head(2, 'Use')}${p()}${block('python')}${p()}${head(3, 'More examples')}${block('js')}${p()}${head(2, 'Licence')}${p()}`;
	const files = Array.from({ length: 30 }, (_, i) => `<tr class="react-directory-row"><td><a href="/ada/tool/blob/main/file-junk-${i}">file-junk-${i}</a></td><td>commit message</td><td><relative-time datetime="2026-01-02T23:30:00Z">x</relative-time></td></tr>`).join('');
	return { body: page('GitHub - ada/tool: Counts bridges', '<meta property="og:title" content="GitHub - ada/tool: Counts bridges"><meta property="og:site_name" content="GitHub"><meta name="expected-hostname" content="github.com">', `<header class="AppHeader"><nav><a href="/">Home-junk</a><a href="/pulls">Pull requests-junk</a></nav></header><div class="application-main"><main id="js-repo-pjax-container"><div id="repository-container-header"><strong itemprop="name"><a href="/ada/tool">tool</a></strong></div><div id="repo-content-pjax-container"><table aria-labelledby="folders-and-files"><tbody>${files}</tbody></table><div class="Box"><article class="markdown-body entry-content container-lg" itemprop="text"><div class="markdown-heading" dir="auto"><h1 tabindex="-1" class="heading-element" dir="auto">tool</h1></div>${text}</article></div></div></main></div><footer>Terms-junk</footer>`), truth: { must, headings, code, links, not: ['Terms-junk', 'Home-junk', 'file-junk'] } };
}

/** A long discussion with the marks GitHub puts into its page, as in test/pages/gh-issue.html. */
function issue(comments = 150) {
	const w = writer(61);
	const [must, code] = [[], []];
	const post = (i) => { const html = `<p>${w.sentence()} ${w.sentence()}</p>`; must.push(w.mark()); if (i % 10 !== 5) return html; const text = `${SNIPPETS.js.join('\n')} ${i}`; code.push(['js', text]); return `${html}<div class="highlight highlight-source-js notranslate" data-snippet-clipboard-copy-content="${escape(text)}"><pre>${escape(text)}</pre></div>`; };
	const first = post(1);
	const all = Array.from({ length: comments }, (_, i) => { const who = `user${i % 17}`; return `<div data-wrapper-timeline-id="c${i}"><div class="react-issue-comment"><a data-testid="avatar-link" href="/${who}"><img src="/${who}.png" alt="${who}"></a><a class="ActivityHeader-module__AuthorLink--iofTU" href="/${who}">${who}</a><relative-time datetime="2026-01-03T10:00:00Z">x</relative-time><div class="markdown-body">${post(i)}</div><div class="reactions"><button>Reaction-junk</button></div></div></div>`; }).join('');
	return { body: page('Crash on start · Issue #8 · ada/tool', '<meta name="expected-hostname" content="github.com">', `<nav><a href="/">Home-junk</a></nav><h1 data-testid="issue-title">Crash on start</h1><div data-testid="issue-viewer-issue-container"><a data-testid="issue-body-header-author" href="https://github.com/ada">ada</a><relative-time datetime="2026-01-02T12:30:00Z">x</relative-time><div data-testid="issue-body-viewer"><div class="markdown-body">${first}</div></div></div>${all}`), truth: { must, code, not: ['Reaction-junk', 'Home-junk'] } };
}

/** A thread with the elements Reddit uses, as in test/pages/rd-tree.html. */
function reddit(comments = 200) {
	const w = writer(71);
	const must = [];
	const text = () => { const html = `<p>${w.sentence()}</p>`; must.push(w.mark()); return html; };
	const post = text();
	const all = Array.from({ length: comments }, (_, i) => `<shreddit-comment author="user${i % 23}" depth="${i % 4}" score="${i}" permalink="/r/bridges/comments/abc123/c${i}/" created="2026-01-15T11:00:00.123000+0000"><div slot="comment">${text()}</div><div slot="actionRow"><button>Upvote-junk</button></div></shreddit-comment>`).join('');
	return { body: page('Which bridge is the oldest? : r/bridges', '', `<header><nav><a href="/">Popular-junk</a></nav></header><h1>Which bridge is the oldest?</h1><shreddit-post author="ada" score="42" permalink="/r/bridges/comments/abc123/which/"><div slot="text-body">${post}</div></shreddit-post>${all}`), truth: { must, not: ['Upvote-junk', 'Popular-junk'] } };
}

/** A page whose text only comes with a script, some of it a moment later. */
function dynamic() {
	const w = writer(81);
	const must = [];
	const parts = Array.from({ length: 20 }, () => { const s = `${w.sentence()} ${w.sentence()}`; must.push(w.mark()); return s; });
	const about = { title: 'Built by a script', author: 'Ada Example', published: '2026-05-06', site: 'App' };
	return { scripts: true, body: page(about.title, meta(about), `<div id="app">Loading-junk</div><script>const parts = ${JSON.stringify(parts)}; const app = document.getElementById('app');
document.addEventListener('DOMContentLoaded', () => { app.innerHTML = '<main><article><h1>Built by a script</h1></article></main>'; const box = app.querySelector('article'); for (const text of parts) { const p = document.createElement('p'); p.textContent = text; box.append(p); } });</script>`), truth: { ...about, must, not: ['Loading-junk'] } };
}

/** Many scripts of the world, emoji with joints, right to left, signs that mean something in Markdown. */
function unicode() {
	const texts = [
		['日本語', '石橋は川の両岸の人々が塩と羊毛を交換し始めたときに建てられました。冬になると北への道は閉ざされます。橋渡しの記録は町の古い手紙に残っています。'],
		['中文', '这座石桥建于两岸居民开始交易盐和羊毛的时候。冬天来临之前，通往北方的道路就会关闭。古老的信件描述了洪水和修理。'],
		['한국어', '돌다리는 강 양쪽 사람들이 소금과 양털을 거래하기 시작했을 때 지어졌습니다. 겨울이 오기 전에 북쪽 길은 닫혔습니다.'],
		['العربية', 'بُني الجسر الحجري عندما بدأ الناس من الضفتين يتاجرون بالملح والصوف. وقبل الشتاء كانت الطرق المؤدية إلى الشمال تُغلق.'],
		['עברית', 'גשר האבן נבנה כאשר אנשים משתי הגדות החלו לסחור במלח ובצמר. לפני החורף נסגרו הדרכים צפונה.'],
		['Русский', 'Каменный мост построили, когда жители обоих берегов начали торговать солью и шерстью. До зимы дороги на север закрывались.'],
		['Ελληνικά', 'Η πέτρινη γέφυρα χτίστηκε όταν οι άνθρωποι και από τις δύο όχθες άρχισαν να εμπορεύονται αλάτι και μαλλί.'],
		['Deutsch', 'Die Brücke aus Stein wurde gebaut, als Menschen von beiden Ufern Salz und Wolle tauschten – „für alle“, wie es heißt: größer, schöner, älter.'],
		['हिन्दी', 'पत्थर का पुल तब बनाया गया जब दोनों किनारों के लोग नमक और ऊन का व्यापार करने लगे।'],
		['Emoji', 'Crossing 👩‍👩‍👧‍👦 with flags 🇪🇺 and 👍🏽, then 𝒞𝓊𝓇𝓁𝓎 math letters and e\u0301 with a loose accent.'],
	];
	const about = { title: 'Brücken – 橋 – الجسور 🌉', author: 'Zoë Müller-Łukasz', published: '2026-07-08', site: 'Welt' };
	const headings = texts.map(([name]) => [2, name]);
	return { body: page(about.title, meta(about), `<main><article><h1>${about.title}</h1>${texts.map(([name, text]) => `<h2>${name}</h2><p>${text}</p>`).join('')}<p>Price: 5 * 3 * 2 = 30, snake_case_name, [not a link], # no heading</p></article></main>`, 'mul'), truth: { ...about, must: texts.map(([, text]) => text), headings, not: [] } };
}

/** A short text in a page with very many elements around it. */
function bigDom(elements = 60_000) {
	const w = writer(91);
	const must = [];
	const p = () => { const html = `<p>${w.sentence()} ${w.sentence()} ${w.sentence()}</p>`; must.push(w.mark()); return html; };
	const text = Array.from({ length: 30 }, p).join('');
	const grid = Array.from({ length: elements / 60 }, (_, r) => `<div class="row">${Array.from({ length: 28 }, (_, c) => `<div class="cell"><i data-x="${c}"></i></div>`).join('')}<span>Grid-junk ${r}</span></div>`).join('');
	const about = { title: 'A text next to a board', author: 'Ada Example', published: '2026-02-03', site: 'Boards' };
	return { body: page(about.title, meta(about), `<nav class="board" aria-hidden="true">${grid}</nav><main><article><h1>${about.title}</h1>${text}</article></main>`), truth: { ...about, must, not: ['Grid-junk'] } };
}

/** An article with everything in it, as large as wanted: text, links, headings, lists, code and tables. Bytes of HTML. */
export function scaled(bytes) {
	const w = writer(101);
	const [must, headings, code, tables] = [[], [], [], []];
	const parts = [];
	let size = 700;
	for (let i = 0; size < bytes; i++) {
		const kind = i % 12;
		let html;
		if (kind === 0) { const h = `Section ${i} ${w.some(3)}`; headings.push([2, h]); html = `<h2>${h}</h2>`; }
		else if (kind === 6 && i % 24 === 6) { const text = `${SNIPPETS.python.join('\n')}\n# ${i}`; code.push(['python', text]); html = `<pre><code class="language-python">${escape(text)}</code></pre>`; }
		else if (kind === 9 && i % 36 === 9) { tables.push([['Year', 'Event'], 3]); html = `<table><thead><tr><th>Year</th><th>Event</th></tr></thead><tbody>${[1, 2, 3].map((n) => `<tr><td>${1500 + n}</td><td>${w.some(5)}</td></tr>`).join('')}</tbody></table>`; }
		else if (kind === 4) html = `<ul>${[1, 2, 3].map(() => `<li>${w.sentence()}</li>`).join('')}</ul>`;
		else { html = `<p>${w.sentence()} ${w.sentence(` <a href="/topic/${i}">${w.some(2)}</a>`)} ${w.sentence()} ${w.sentence()}</p>`; must.push(w.mark()); }
		parts.push(html);
		size += Buffer.byteLength(html) + 1;
	}
	const about = { title: `A long text of ${Math.round(bytes / 1000)} KB`, author: 'Ada Example', published: '2026-09-10', site: 'Scale' };
	return { body: page(about.title, meta(about), `<nav><a href="/">Nav-junk</a></nav><main><article><h1>${about.title}</h1>\n${parts.join('\n')}</article></main>`), truth: { ...about, must, headings, code, tables, not: ['Nav-junk'] } };
}

/** A video with a transcript. The page has the player's data like YouTube, `serveVideo` answers what clippers then ask for. */
const VIDEO = 'dQbridge001';
const lines = (() => { const w = writer(111); return Array.from({ length: 80 }, () => w.sentence()); })();
const player = {
	playabilityStatus: { status: 'OK' },
	videoDetails: { videoId: VIDEO, title: 'How the bridge was built', author: 'Ada Example', shortDescription: 'A short film about a bridge.\nMore at https://example.org/film', lengthSeconds: '320' },
	microformat: { playerMicroformatRenderer: { externalVideoId: VIDEO, uploadDate: '2026-03-01T10:00:00-08:00', thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${VIDEO}/hq.jpg` }] } } },
	captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO}&lang=en`, languageCode: 'en', name: { simpleText: 'English' } }] } },
};
function video() {
	const { title } = player.videoDetails;
	const head = `<meta property="og:url" content="https://www.youtube.com/watch?v=${VIDEO}"><meta property="og:title" content="${title}"><meta property="og:description" content="A short film about a bridge."><meta itemprop="datePublished" content="2026-03-01T10:00:00-08:00">`;
	const body = `<script>var ytcfg={set(){}};ytcfg.set({"INNERTUBE_CONTEXT":{"client":{"clientName":"WEB","clientVersion":"2.2026"}}});</script><script>var ytInitialPlayerResponse = ${JSON.stringify(player).replaceAll('<', '\\u003c')};var after = 1;</script><div id="title"><h1>${title}</h1></div><ytd-channel-name><a href="/@ada">Ada Example</a></ytd-channel-name><div id="description">A short film about a bridge.</div><div id="secondary">${Array.from({ length: 20 }, (_, i) => `<a href="/watch?v=other${i}">Suggested-junk ${i}</a>`).join('')}</div>`;
	return { body: page(`${title} - YouTube`, head, body), scripts: true, truth: { title, author: 'Ada Example', must: [0, 20, 40, 60, 79].map((i) => /\d+x\d+/.exec(lines[i])[0]), not: ['Suggested-junk'] } };
}
export function serveVideo({ pathname, host, searchParams }, request, response) {
	if (host !== 'www.youtube.com') return false;
	const json = (it) => { response.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); response.end(JSON.stringify(it)); return true; };
	if (pathname.endsWith('/player')) return json(player);
	if (pathname.endsWith('/next')) return json({});
	if (pathname !== '/api/timedtext') return false;
	if (searchParams.get('fmt') === 'srt') {
		const time = (s) => `${new Date(s * 1000).toISOString().slice(11, 19)},000`;
		response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
		response.end(lines.map((text, i) => `${i + 1}\n${time(i * 4)} --> ${time(i * 4 + 4)}\n${text}\n`).join('\n'));
		return true;
	}
	response.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' });
	response.end(`<?xml version="1.0"?><transcript>${lines.map((text, i) => `<text start="${i * 4}" dur="4">${text}</text>`).join('')}</transcript>`);
	return true;
}

/** The address of a stored page is in its first comment. */
export function stored(file) {
	const body = fs.readFileSync(file, 'utf8');
	const name = path.basename(file, '.html');
	return { body, url: (/<!--\s*\{"url":\s*"([^"]+)".*?\}\s*-->/.exec(body)?.[1] ?? `https://${name}.example.org/`).replace(/#.*/, '') };
}
const rebuilt = (name) => stored(path.join(root, 'test/pages', `${name}.html`));

/** Pages like those that people save. `kind`: generated or rebuilt. */
export const usual = () => [
	{ id: 'blog', name: 'Small blog article', url: 'https://blog.example.org/bridge', ...blog() },
	{ id: 'news', name: 'Long news article', url: 'https://news.example.org/world/the-bridge', ...news() },
	{ id: 'clutter', name: 'News with much navigation and advertising', url: 'https://news.example.org/world/the-market', ...news(8) },
	{ id: 'encyclopedia', name: 'Very long encyclopedia article', url: 'https://en.wikipedia.org/wiki/Stone_bridge', ...encyclopedia() },
	{ id: 'docs', name: 'Technical documentation', url: 'https://docs.example.org/guide/bridges.html', ...documentation() },
	{ id: 'readme', name: 'GitHub README', url: 'https://github.com/ada/tool', ...readme() },
	{ id: 'issue', name: 'GitHub issue, 150 comments', url: 'https://github.com/ada/tool/issues/8', ...issue() },
	{ id: 'reddit', name: 'Reddit thread, 200 comments', url: 'https://www.reddit.com/r/bridges/comments/abc123/which/', ...reddit() },
	{ id: 'youtube', name: 'YouTube video with transcript', url: `https://www.youtube.com/watch?v=${VIDEO}`, ...video() },
	{ id: 'dynamic', name: 'Page built by a script', url: 'https://app.example.org/story', ...dynamic() },
	{ id: 'unicode', name: 'Many languages and emoji', url: 'https://welt.example.org/bridges', ...unicode() },
	{ id: 'bigdom', name: 'Short text among 60,000 elements', url: 'https://boards.example.org/one', ...bigDom() },
	{ id: 'x-post', name: 'X post with replies (rebuilt)', kind: 'rebuilt', ...rebuilt('x-new'), truth: { author: 'examplename', must: ['Durable formats outlast', 'The original quoted post', 'A follow-up in the same thread'], images: ['media/N1', 'media/N2'], not: ['in_reply_to'] } },
	{ id: 'x-article', name: 'X article (rebuilt)', kind: 'rebuilt', ...rebuilt('xa-rich'), truth: { title: 'Ein Titel', author: 'testuser', must: ['Text mit', 'Punkt zwei', 'let x = 1 < 2;', 'Eingebetteter', 'Zitat', 'Schluss Schluss'], headings: [[2, 'Kapitel eins']], code: [['rust', 'fn main() {\n    let x = 1 < 2;\n}'], ['bash', 'echo "hi"']], images: ['media/COVER', 'media/A1', 'media/A2'], not: ['Copy'] } },
];

/** Made to be large, not to be like anything real. */
export const SIZES = [['10 KB', 1e4], ['100 KB', 1e5], ['500 KB', 5e5], ['1 MB', 1e6], ['5 MB', 5e6], ['10 MB', 1e7]];
export const stress = () => SIZES.map(([name, bytes]) => ({ id: `size-${name.replace(' ', '').toLowerCase()}`, name, bytes, url: `https://scale.example.org/${bytes}`, ...scaled(bytes) }));

/** Short articles that differ, for many clicks in a row. */
export const series = (n) => Array.from({ length: n }, (_, i) => {
	const it = encyclopedia(3, 1000 + i);
	return { id: `series-${i}`, name: `Series ${i}`, url: `https://series.example.org/page/${i}`, body: it.body.replaceAll('Stone bridge', `Stone bridge ${i}`), truth: { ...it.truth, title: `Stone bridge ${i}` } };
});
/** Real pages from a folder that is not in the repository. */
export const local = (folder, only) => fs.readdirSync(folder).filter((f) => f.endsWith('.html') && (!only || only.some((o) => f.startsWith(o)))).sort().map((f) => ({ id: `local:${f.slice(0, -5)}`, name: f.slice(0, -5), kind: 'local', ...stored(path.join(folder, f)) }));
