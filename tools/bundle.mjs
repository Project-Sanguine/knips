// Builds extension/clip.js from src/clip.js: node tools/bundle.mjs
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const target = path.join(root, 'extension/clip.js');

/**
 * Defuddle takes coloured pieces of code (class "token") for the title bar or a whole line of the code block if they are
 * called header or line, so that HTTP headers get lost. host/code.blood has the same changes.
 */
const CHANGES = [['[class*="header"], [class*="toolbar"]', 1], ['span[class*="line"], .ec-line', 2]];
const keepTokens = {
	name: 'keep-tokens',
	setup: (build) => build.onLoad({ filter: /[\\/]defuddle[\\/]dist[\\/]index\.js$/ }, async ({ path: file }) => {
		let contents = await readFile(file, 'utf8');
		for (const [rule, times] of CHANGES) {
			const parts = contents.split(rule);
			if (parts.length !== times + 1) throw new Error(`Defuddle has changed its rule ${rule}`);
			contents = parts.join(rule.replace(',', ':not(.token),'));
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
		plugins: [keepTokens],
	});
	return { text: outputFiles[0].text, inputs: Object.keys(metafile.inputs) };
}

if (import.meta.main) {
	const { writeFileSync } = await import('node:fs');
	writeFileSync(target, (await bundle()).text);
}
