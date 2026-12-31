// Builds extension/clip.js from src/clip.js: node tools/bundle.mjs
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const target = path.join(root, 'extension/clip.js');

/** Names of languages that Defuddle lacks, as in host/code.blood. */
const LANGUAGES_SAID = '" css diff fish go hcl http ini json5 jsonc less protobuf r sass scss svelte vim vue zsh console python3:python pycon:python pycon3:python ipython:python ipython3:python c++:cpp batchfile:batch viml:vim gfm:markdown html-basic:html css-scss:scss css-less:less json-comments:jsonc ".split(" ")';

/** Corrections to files of Defuddle: [file, text, how often it is there, new text]. The host has the same ones. */
/** Replaces what `pattern` finds, but not in code within a line. The pattern also has to find escaped signs and rows of backticks. */
function outsideCode(text, pattern, to) {
	const rows = new Map();
	for (const { 0: { length }, index } of text.matchAll(/`+/g)) {
		if (!rows.has(length)) rows.set(length, { at: 0, all: [] });
		rows.get(length).all.push(index);
	}
	let out = '', done = 0, lineEnd = -1;
	for (let found; (found = pattern.exec(text));) {
		const { 0: { 0: sign, length }, index } = found;
		if (sign === '`') {
			if (lineEnd < index) lineEnd = (text.indexOf('\n', index) + 1 || text.length + 1) - 1;
			const same = rows.get(length);
			while (same?.all[same.at] < pattern.lastIndex) same.at++;
			if (same?.all[same.at] < lineEnd) pattern.lastIndex = same.all[same.at] + length;
		} else if (sign !== '\\') {
			out += text.slice(done, index) + to;
			done = pattern.lastIndex;
		}
	}
	return out + text.slice(done);
}

const CORRECTIONS = [
	// Coloured pieces of code (class "token") are no title bar and no whole line if they are called header or line.
	['index', '[class*="header"], [class*="toolbar"]', 1, '[class*="header"]:not(.token), [class*="toolbar"]'],
	['index', 'span[class*="line"], .ec-line', 2, 'span[class*="line"]:not(.token), .ec-line'],
	// "<!--" and "<?php" in the text of a page would hide the rest of the note.
	['markdown', String.raw`/<(?=\/?[A-Za-z][A-Za-z0-9-]*(?:\s|\/?>))/g`, 1, String.raw`/<(?=[!?]|\/?[A-Za-z][A-Za-z0-9-]*(?:\s|\/?>))/g`],
	// Between two "%%" Obsidian hides everything.
	['markdown', 'const baseEscape = turndownService.escape.bind(turndownService);', 1, String.raw`const plainEscape = turndownService.escape.bind(turndownService), baseEscape = (s) => plainEscape(s).replace(/(?<=%)%/g, '\\%');
${outsideCode}`],
	// In code within a line, "[](int a)" is no empty link and "!![]" no picture.
	// Without ^ the search would begin anew at every sign.
	['markdown', String.raw`.replace(/(?<!!)\[]\([^)]+\)/g, '')`, 1, String.raw`.replace(/^[^]*\[]\([^]*/, (all) => outsideCode(all, /\\[^]|\x60+|(?<!!)\[]\([^)]+\)/g, ''))`],
	['markdown', String.raw`.replace(/!(?=!\[|\[!\[)/g, '! ')`, 1, String.raw`.replace(/^[^]*!\[?!\[[^]*/, (all) => outsideCode(all, /\\[^]|\x60+|!(?=!\[|\[!\[)/g, '! '))`],
	// The blanks before the first line of code belong to it, but not the layout before a single <code>, see without_layout in host/code.blood.
	['markdown', 'const cleanCode = code.trim();', 1, String.raw`const cleanCode = code.replace(/^\s*\n/, '').trimEnd();`],
	['index', String.raw`h=h.replace(/^\s+|\s+$/g,"")`, 1, String.raw`h=h.replace(/^\s*\n|\s+$/g,"")`],
	['index', 'n&&(e=n)}h=d(e)}', 1, String.raw`n&&(e=n)}h=d(e);const q=e.querySelectorAll("code"),w=e.firstChild;if(1===q.length&&3===w?.nodeType&&!w.data.trim()){const t=q[0].textContent,e=t=>/^\s*/.exec(t)[0].split("\n").pop(),r=h.trimStart(),n=e(h),o=e(t);h=(t.trimStart().startsWith(r.split("\n",1)[0])?o.length<n.length?o:n:"")+r}}`],
	// A line break in a heading must not glue two words together.
	['index', 'r.matches("math")||r.matches(o)?e.appendChild(r):a(r,e)', 1, 'r.matches("math")||r.matches(o)?e.appendChild(r):r.matches("br")?e.append(" "):a(r,e)'],
	// "See also" and "Further reading" are part of the article in encyclopedias and documentation.
	['index', '|further reading|see also|', 1, '|'],
	// U+200D joins emoji and the letters of some scripts; in those of India it also changes the last one of a word.
	['index', String.raw`.replace(/[\u200B\u200D\u200E\u200F\uFEFF]+/g,"")`, 1, String.raw`.replace(/[\u200B\u200E\u200F\uFEFF]|(?<![^\x00-\xA0\u200B-\u200F\uFEFF])\u200D|(?<![\u0900-\u0DFF])\u200D(?![^\x00-\xA0\u200B-\u200F\uFEFF])/g,"")`],
	// How GitHub, Sphinx (the documentation of Python) and Sandpack (that of React) name a language, and names that Defuddle lacks.
	['index', 'for(const t of n)if(i.has(t.toLowerCase()))return t.toLowerCase();return""', 1, String.raw`for(const t of n){const e=/^(?:highlight-source|highlight-text|highlight|language|lang|sp)-([\w+-]+)$/.exec(t.toLowerCase())?.[1];if(!e)continue;const r=${LANGUAGES_SAID}.find((t=>t.split(":")[0]===e));if(r)return r.split(":").at(-1);if(i.has(e))return e}for(const t of n)if(i.has(t.toLowerCase()))return t.toLowerCase();return""`],
	['index', String.raw`r=e.className.match(/highlight-source-(\w+)/),n=(null==r?void 0:r[1])||""`, 1, String.raw`r=e.className.match(/highlight-source-([\w+-]+)/)?.[1]??"",n=${LANGUAGES_SAID}.find((t=>t.split(":")[0]===r))?.split(":").at(-1)??r`],
	// A link within the page needs the address of the page in a note. Those of footnotes are known by their short form, and drawings need theirs.
	['index', 'const e=t.getAttribute("href");e&&t.setAttribute("href",o(e))', 1, 'let e=t.getAttribute("href");e&&(e=o(e),/^#(?!fn:|fnref|$)/.test(e)&&/^a$/i.test(t.tagName)&&(e=new URL(e,this.options.url||this.doc.URL).href),t.setAttribute("href",e))'],
	// After a dash a title may go on, so only the name in the address, or what the headings do not end with, counts as the name of the site.
	['index', 'this.cleanTitle(this.getBestTitle(t,e,r,s,l),l)', 1, 'this.cleanTitle(this.getBestTitle(t,e,r,s,l),l,s,Array.from(t.querySelectorAll("h1"),(t=>this.joined(t.textContent))).filter(Boolean))'],
	['index', 'static cleanTitle(t,e){', 1, String.raw`static joined(t){return t.replace(/\s+/g," ").toLowerCase().replace(/\s*[#¶§]\s*$/,"").trim()}static namesHost(t,e){const r=t=>t.toLowerCase().replace(/[^a-z0-9]/g,""),n=r(t),o=e.split(".").map(r),i=o.at(-2)??"";return!!n&&(o.includes(n)||i.length>3&&n.includes(i))}static cleanTitle(t,e,k,h){`],
	['index', 'return i||{title:t.trim(),detectedSiteName:""}', 1, 'return i&&(this.namesHost(i.detectedSiteName,k)||h.length&&!h.some((t=>(e=>t.length>e.length&&t.endsWith(e))(this.joined(i.detectedSiteName)))))?i:{title:t.trim(),detectedSiteName:""}'],
	// The caption of a figure and the frame around its first picture are no clutter, whatever they link to.
	['index', 'if(v.isLikelyContent(t))return;', 1, 'if((e=>e&&(t.closest("figcaption")||t.contains(e.querySelector("img"))))(t.closest("figure")))return;if(v.isLikelyContent(t))return;'],
];

const correct = {
	name: 'correct',
	setup: (build) => build.onLoad({ filter: /[\\/]defuddle[\\/]dist[\\/].*\.js$/ }, async ({ path: file }) => {
		const name = file.replaceAll('\\', '/').split('/defuddle/dist/')[1].slice(0, -3);
		let contents = await readFile(file, 'utf8');
		for (const [where, old, times, now] of CORRECTIONS) {
			if (where !== name) continue;
			const parts = contents.split(old);
			if (parts.length !== times + 1) throw new Error(`Defuddle has changed ${name}: ${old}`);
			contents = parts.join(now);
		}
		return { contents, loader: 'js' };
	}),
};

/** The bundle without writing it: { text, inputs }, inputs being the files it is made of. */
export async function bundle() {
	const { outputFiles, metafile } = await build({
		absWorkingDir: root,
		entryPoints: ['src/clip.js'],
		bundle: true,
		minify: true,
		format: 'iife',
		globalName: 'knips',
		footer: { js: 'knips.clip()' },
		outfile: target,
		metafile: true,
		write: false,
		plugins: [correct],
	});
	const inputs = Object.keys(metafile.inputs);
	for (const [name] of CORRECTIONS) if (!inputs.includes(`node_modules/defuddle/dist/${name}.js`)) throw new Error(`Defuddle no longer uses ${name}.js`);
	return { text: outputFiles[0].text, inputs };
}

if (import.meta.main) {
	const { writeFileSync } = await import('node:fs');
	writeFileSync(target, (await bundle()).text);
}
