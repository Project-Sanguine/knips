// Writes host/mathml_tables.blood: node tools/mathml-tables.mjs. It asks the code of the installed
// mathml-to-latex for every key of its tables.
import { readFileSync, writeFileSync } from 'node:fs';
// The package keeps its tables to itself, so this loads a copy that exports them.
const source = readFileSync(new URL('../node_modules/mathml-to-latex/dist/index.mjs', import.meta.url), 'utf8')
	.replace(/(from\s*)['"]@xmldom\/xmldom['"]/, (_, from) => from + JSON.stringify(import.meta.resolve('@xmldom/xmldom')))
	.replace(/export \{[^}]*\};?/, 'export { allMathOperatorsByChar, allMathOperatorsByGlyph, allMathSymbolsByChar, allMathSymbolsByGlyph, mathNumberByGlyph, vowelsWithAccents, specialFontChars, MI, MO, MN };');
const m = await import('data:text/javascript,' + encodeURIComponent(source));
const keys = new Set();
for (const n of ['allMathOperatorsByChar', 'allMathOperatorsByGlyph', 'allMathSymbolsByChar', 'allMathSymbolsByGlyph', 'mathNumberByGlyph', 'vowelsWithAccents', 'specialFontChars']) for (const k of Object.keys(m[n])) keys.add(k);
const el = (name, value) => ({ name, value, attributes: {}, children: [] });
// Numbers of results; 0 means that the text stays as it is.
const ids = new Map(), results = [];
const id = (k, r) => { if (r === k) return 0; if (!ids.has(r)) ids.set(r, results.push(r)); return ids.get(r); };
const signs = [], words = [];
for (const k of keys) {
	if (k !== k.replace(/\s+/g, ' ').trim() || !k) { console.log('skipped key', JSON.stringify(k)); continue; }
	const f = [new m.MO(el('mo', k)).convert(), new m.MI(el('mi', k)).convert(), new m.MN(el('mn', k)).convert()].map(r => id(k, r));
	if (!f.some(Boolean)) continue;
	if (/^[a-z0-9]/i.test(k)) throw new Error('mml_look skips ' + k);
	if ([...k].length === 1) signs.push([k.codePointAt(0), f]);
	else { if (f[2]) throw new Error('word in mn ' + k); words.push([k, f.slice(0, 2)]); }
}
signs.sort((a, b) => a[0] - b[0]);
words.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
const text = list => '"' + list.join('').replace(/[\\"]/g, '\\$&').replaceAll('$', '$$$$').replaceAll('\b', '\\u{8}') + '"';
const ends = list => { let n = 0; return [0, ...list.map(x => n += Buffer.byteLength(x))]; };
const numbers = list => '[' + list.join(', ') + ']';
const out = `/// The tables of mathml.blood, made by tools/mathml-tables.mjs from mathml-to-latex 1.8.0 (MIT, Copyright (c)
/// 2020 Alexandre Nunes): what its own code answers for every key of its tables.
namespace knips

/// Single characters in order. MML_SIGN_TO has three numbers for each, what it becomes in mo, mi
/// and mn: a result, counted from 1, or 0 if it stays as it is.
const MML_SIGNS: Vec<u32> = ${numbers(signs.map(x => x[0]))}
const MML_SIGN_TO: Vec<u16> = ${numbers(signs.flatMap(x => x[1]))}

/// Longer texts in order, one after the other, and where each ends. Most are entities, for pages
/// that show them instead of the character. MML_WORD_TO has two numbers for each, for mo and mi.
const MML_WORDS: str = ${text(words.map(x => x[0]))}
const MML_WORD_ENDS: Vec<u16> = ${numbers(ends(words.map(x => x[0])))}
const MML_WORD_TO: Vec<u16> = ${numbers(words.flatMap(x => x[1]))}

/// Result n ends at MML_RESULT_ENDS[n] and starts where the one before ends.
const MML_RESULTS: str = ${text(results)}
const MML_RESULT_ENDS: Vec<u16> = ${numbers(ends(results))}
`;
writeFileSync(new URL('../host/mathml_tables.blood', import.meta.url), out);
console.log('signs', signs.length, 'words', words.length, 'results', results.length, 'bytes', out.length);
