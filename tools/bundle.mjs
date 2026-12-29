// Builds extension/clip.js from src/clip.js: node tools/bundle.mjs
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const target = path.join(root, 'extension/clip.js');

/** Corrections to files of Defuddle: [file, text, how often it is there, new text]. The host has the same ones. */
const CORRECTIONS = [
	// Coloured pieces of code (class "token") are no title bar and no whole line if they are called header or line.
	['index', '[class*="header"], [class*="toolbar"]', 1, '[class*="header"]:not(.token), [class*="toolbar"]'],
	['index', 'span[class*="line"], .ec-line', 2, 'span[class*="line"]:not(.token), .ec-line'],
	// "<!--" and "<?php" in the text of a page would hide the rest of the note.
	['markdown', String.raw`/<(?=\/?[A-Za-z][A-Za-z0-9-]*(?:\s|\/?>))/g`, 1, String.raw`/<(?=[!?]|\/?[A-Za-z][A-Za-z0-9-]*(?:\s|\/?>))/g`],
	// A line break in a heading must not glue two words together.
	['index', 'r.matches("math")||r.matches(o)?e.appendChild(r):a(r,e)', 1, 'r.matches("math")||r.matches(o)?e.appendChild(r):r.matches("br")?e.append(" "):a(r,e)'],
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
