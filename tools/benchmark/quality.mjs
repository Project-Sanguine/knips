// Grades the notes that run.mjs kept: node tools/benchmark/quality.mjs FOLDER [--corpus=FOLDER --references=FOLDER]
// Writes FOLDER/quality.json. For generated pages it is known what a note needs (`truth` in pages.mjs). For real
// pages somebody reads the page and writes that down, without seeing any note: NAME.json in the folder of references.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { local, usual } from './pages.mjs';

const { values: option, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { corpus: { type: 'string' }, references: { type: 'string' } } });

const flat = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
/** What a reader sees of Markdown: without signs, addresses and escapes. */
const seen = (text) => flat(text
	.replace(/!\[([^\]]*)\]\((?:\\.|[^()\\]|\([^()]*\))*\)/g, '$1')
	.replace(/\[((?:\\.|\[[^\]]*\]|[^\]\\])*)\]\((?:\\.|[^()\\]|\([^()]*\))*\)/g, '$1')
	.replace(/^\s*(?:>\s?)+/gm, '').replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '').replace(/^#{1,6}\s+/gm, '')
	.replace(/\\([\\`*_{}[\]()#+\-.!|<>~$&"'=:])/g, '$1').replace(/&(lt|gt|amp|nbsp|quot);/g, (_, n) => ({ lt: '<', gt: '>', amp: '&', nbsp: ' ', quot: '"' })[n]))
	.replace(/[*_`]/g, '');
const plain = (text) => flat(text).replace(/[*_`]/g, '');
const share = (list, ok) => (list?.length ? list.filter(ok).length / list.length : undefined);
/** Names for the same language. */
const ALIKE = (name) => ({ python3: 'python', pycon: 'python', 'python-repl': 'python', py: 'python', js: 'javascript', jsx: 'javascript', sh: 'shell', bash: 'shell', zsh: 'shell', console: 'shell', ts: 'typescript', tsx: 'typescript', yml: 'yaml' })[name] ?? name;
const address = (text) => { try { return decodeURIComponent(text).replace(/&amp;/g, '&').replace(/\/$/, ''); } catch { return text; } };

/** Where the text is, but not as a part of a longer word or number. */
function find(words, text, from = 0) {
	const edge = (a, b) => !(/[\p{L}\p{N}]/u.test(a ?? '') && /[\p{L}\p{N}]/u.test(b ?? ''));
	for (let at = words.indexOf(text, from); at >= 0; at = words.indexOf(text, at + 1)) {
		if (!/^\w+$/.test(text) || (edge(words[at - 1], text[0]) && edge(text.at(-1), words[at + text.length]))) return at;
	}
	return -1;
}

function grade(text, truth, url) {
	// cpdown puts the whole note into a block of code unless that is switched off.
	text = /^```md\n([\s\S]*)\n```\s*$/.exec(text)?.[1] ?? text;
	const [, yaml = '', body = text] = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text) ?? [];
	const words = seen(body);
	const found = truth.must.map((it) => find(words, plain(it)));
	const there = found.filter((at) => at >= 0);
	const lines = body.split('\n');
	// The other two ways of Markdown: headings that are underlined and code that is indented.
	for (let i = 1; i < lines.length; i++) {
		if (/^(=|-){3,}\s*$/.test(lines[i]) && lines[i - 1].trim() && !/^[|#>\s]/.test(lines[i - 1])) { lines[i - 1] = `${lines[i][0] === '=' ? '#' : '##'} ${lines[i - 1]}`; lines[i] = ''; }
	}
	const list = (i) => { while (i > 0 && (!lines[i].trim() || /^\s/.test(lines[i]))) i--; return /^\s*(?:[-*+]|\d+[.)])\s/.test(lines[i]); };
	for (let i = 1, inside = false; i < lines.length; i++) {
		if (/^\s*(`{3,}|~{3,})/.test(lines[i])) inside = !inside;
		if (inside || lines[i - 1].trim() || !/^ {4}\S/.test(lines[i]) || list(i - 1)) continue;
		let end = i;
		for (let j = i; j < lines.length && (/^ {4}/.test(lines[j]) || !lines[j].trim()); j++) if (lines[j].trim()) end = j;
		for (let j = i; j <= end; j++) lines[j] = lines[j].slice(4);
		lines[i - 1] = '```';
		lines[end] += '\n```';
		lines.splice(end, 1, ...lines[end].split('\n'));
		i = end + 1;
	}
	let fence;
	const [headings, blocks, rows] = [[], [], []];
	let block;
	let depth = 0;
	for (const raw of lines) {
		// Inside code only the quote marks that stood before the fence are quote marks: `>>>` is Python.
		const line = fence ? raw.replace(new RegExp(`^(?:>\\s?){0,${depth}}`), '') : raw.replace(/^(?:>\s?)+/, '');
		const mark = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
		if (fence) { if (mark && !mark[2] && mark[1].startsWith(fence)) { fence = undefined; blocks.push(block); } else block.lines.push(line); continue; }
		if (mark) { fence = mark[1]; depth = (/^(?:>\s?)+/.exec(raw)?.[0].match(/>/g) ?? []).length; block = { language: mark[2].toLowerCase(), lines: [] }; continue; }
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		if (heading) headings.push([heading[1].length, seen(line).replace(/\s*[¶#]$/, '')]);
		rows.push(/^\s*\|.*\|\s*$/.test(line) ? line : '');
	}
	const tables = rows.join('\n').split(/\n\n+/).map((t) => t.split('\n').filter(Boolean)).filter((t) => t.length > 1 && t.some((r) => /^\s*\|[\s:|-]+\|\s*$/.test(r))).map((t) => t.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map((r) => seen(r.replaceAll('\\|', '\u0001')).split('|').slice(1, -1).map((c) => c.replaceAll('\u0001', '|').trim())));
	// Obsidian also shows tables in HTML, and Markdown has none with cells over several rows.
	const html = [...body.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => seen(m[0].replace(/<[^>]*>/g, '')).replace(/\s/g, ''));
	// An address may have brackets, escaped or in pairs. `#part` means the page itself.
	const TARGET = String.raw`\(<?((?:\\.|\([^()\s]*\)|[^()\s>\\])+)`;
	const target = (it) => address(it.replace(/\\([()_*~\\])/g, '$1').replace(/^#/, `${url.replace(/#.*$/, '')}#`));
	// Obsidian also makes a link of an address that stands alone.
	const links = [...[...body.matchAll(new RegExp(`\\]${TARGET}`, 'g'))].map((m) => target(m[1])), ...[...body.matchAll(/(?<![(<\w])https?:\/\/[^\s)>\]]+/g)].map((m) => target(m[0]))];
	const linkSet = new Set(links);
	// A picture inside the address is a placeholder.
	const images = [...body.matchAll(new RegExp(`!\\[[^\\]]*\\]${TARGET}`, 'g'))].map((m) => target(m[1])).filter((it) => !it.startsWith('data:'));
	const entries = lines.map((l) => /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l.replace(/^(?:>\s?)+/, ''))).filter(Boolean).map((m) => ({ indent: m[1].replaceAll('\t', '    ').length, text: seen(m[2]) }));
	const depths = [...new Set(entries.map((e) => e.indent))].sort((a, b) => a - b);
	const tight = (l) => l.trim().replace(/\s+/g, ' ');
	const fields = Object.fromEntries([...yaml.matchAll(/^([\w-]+):[ \t]*(.*(?:\n[ \t]+-?.*)*)/gm)].map((m) => [m[1], m[2]]));
	const day = truth.published;
	// A tab may have become spaces, but the depth has to be there.
	const even = (l) => l.trimEnd().replaceAll('\t', '    ');
	const codeFound = (it) => {
		if (it.length === 2) return blocks.find((b) => b.lines.map(even).join('\n').trim() === it[1].split('\n').map(even).join('\n').trim());
		const [language, first, last, n] = it;
		return blocks.find((b) => { const l = b.lines.filter((x) => x.trim()); if (!l.length) return false;
			if (tight(l[0]) === tight(first) && tight(l.at(-1)) === tight(last) && Math.abs(b.lines.length - n) <= 2) return true;
			// The Rust book hides lines that belong to the code. Both is right, with and without them.
			const at = l.findIndex((x) => tight(x) === tight(first));
			return first !== '' && l[0] !== first && language === 'rust' && at >= 0 && l.slice(at).some((x) => tight(x) === tight(last)) && b.lines.length <= n + 12;
		});
	};
	const lost = truth.code?.filter((it) => !codeFound(it)) ?? [];
	return {
		lostCode: lost.slice(0, 3),
		bytes: Buffer.byteLength(text),
		complete: share(found, (at) => at >= 0), last: found.at(-1) >= 0, missing: truth.must.filter((_, i) => found[i] < 0),
		order: there.every((at, i) => !i || at >= there[i - 1]),
		junk: truth.not?.filter((it) => words.includes(plain(it))) ?? [], junkAsked: truth.not?.length ?? 0,
		twice: truth.must.filter((it) => { const p = plain(it); const at = find(words, p); return at >= 0 && find(words, p, at + 1) >= 0; }).length,
		headings: share(truth.headings, ([, h]) => headings.some(([, t]) => t === plain(h))),
		levels: share(truth.headings, ([level, h]) => headings.some(([l, t]) => t === plain(h) && l === level)),
		code: share(truth.code, codeFound), languages: share(truth.code?.filter(([l]) => l), (it) => { const b = codeFound(it); return b && ALIKE(b.language) === ALIKE(it[0].toLowerCase()); }),
		wrongLanguages: (truth.code ?? []).filter(([l]) => l).filter((it) => { const b = codeFound(it); return b?.language && ALIKE(b.language) !== ALIKE(it[0].toLowerCase()); }).length,
		tables: share(truth.tables, ([first, n]) => html.some((t) => first.every((c) => t.includes(plain(c).replace(/\s/g, '')))) || tables.some((t) => Math.abs(t.length - n) <= 1 && first.filter((c) => c).every((c) => t[0].some((x) => x.includes(plain(c)))))),
		links: share(truth.links, ([, to]) => linkSet.has(address(to))),
		images: typeof truth.images === 'number' ? (truth.images ? Math.min(1, images.length / truth.images) : undefined) : share(truth.images, (it) => images.some((i) => i.includes(address(it)))),
		imageCount: images.length,
		lists: share(truth.items?.map(([depth, it]) => [it, depth]) ?? truth.lists, ([it, depth]) => entries.some((e) => e.text.replace(/\s/g, '').startsWith(plain(it).slice(0, 40).replace(/\s/g, '')) && depths.indexOf(e.indent) >= (depth ? 1 : 0) && (depth > 0) === (e.indent > 0))),
		titleField: truth.title ? [truth.title, ...(truth.titles ?? [])].some((t) => seen(fields.title ?? '').toLowerCase().includes(plain(t).toLowerCase())) : undefined,
		heading: truth.title ? [truth.title, ...(truth.titles ?? [])].some((t) => seen(body.slice(0, 1500)).toLowerCase().includes(plain(t).toLowerCase())) : undefined,
		author: truth.author ? truth.author.split(', ').every((a) => (fields.author ?? '').includes(a)) : undefined,
		published: day ? yaml.includes(day) : undefined,
		source: address(yaml).includes(address(url)) || address(body.slice(0, 2000)).includes(address(url)) || address(body.slice(-2000)).includes(address(url)),
		permalinks: lines.filter((l) => /^#+ .*\[(?:¶|#)\]\(/.test(l)).length, properties: Boolean(yaml), openFence: Boolean(fence),
		broken: (text.match(/\uFFFD/g) ?? []).length,
		html: (body.replace(/(`{3,})[\s\S]*?\1/g, '').replace(/`[^`\n]*`/g, '').match(/<\/?(?:div|span|p|table|tr|td|button|svg|script|style|section|a)\b/gi) ?? []).length,
	};
}

const pages = [...usual(), ...(option.corpus ? local(option.corpus) : [])];
const result = {};
for (const page of pages) {
	const name = page.id.replace(/^local:/, '');
	const reference = option.references && path.join(option.references, `${name}.json`);
	const truth = page.truth ?? (reference && fs.existsSync(reference) ? JSON.parse(fs.readFileSync(reference, 'utf8')) : undefined);
	if (!truth) continue;
	// The title for search engines and links is as good as the one on the page.
	const meta = /property="og:title"[^>]*content="([^"]*)"|content="([^"]*)"[^>]*property="og:title"/.exec(page.body ?? '');
	if (reference && meta) truth.titles = [(meta[1] ?? meta[2]).replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')];
	result[page.id] = {};
	for (const who of fs.readdirSync(path.join(folder, 'texts')).sort()) {
		const file = path.join(folder, 'texts', who, `${page.id.replace(':', '-')}.md`);
		if (fs.existsSync(file)) result[page.id][who] = grade(fs.readFileSync(file, 'utf8'), truth, page.url);
	}
}
fs.writeFileSync(path.join(folder, 'quality.json'), JSON.stringify(result, null, '\t'));
const percent = (x) => (x === undefined ? '  –' : String(Math.round(x * 100)).padStart(3));
for (const [id, all] of Object.entries(result)) {
	console.log(`\n${id}\n${'who'.padEnd(24)}text last junk twice head level code lang table link image list title author date yaml html`);
	for (const [who, q] of Object.entries(all)) {
		const yes = (x) => (x === undefined ? '  –' : x ? 'yes' : ' NO');
		console.log(`${who.padEnd(24)}${percent(q.complete)}  ${yes(q.last)}  ${q.junk.length}/${q.junkAsked}  ${String(q.twice).padStart(3)}  ${percent(q.headings)}  ${percent(q.levels)}  ${percent(q.code)}  ${percent(q.languages)}  ${percent(q.tables)}  ${percent(q.links)}  ${percent(q.images)}  ${percent(q.lists)}  ${yes(q.titleField)}  ${yes(q.author)}  ${yes(q.published)}  ${yes(q.properties)}  ${q.html}${q.order ? '' : '  ORDER'}${q.broken ? `  BROKEN ${q.broken}` : ''}${q.openFence ? '  OPEN FENCE' : ''}`);
	}
}
