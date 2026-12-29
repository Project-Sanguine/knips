// Shows which files of the original changed since they were carried over to the host, and which
// parts of knips to look at: node tools/port.mjs. Once that is done, --accept notes it down in
// port.json. There a file has either the parts that carry it and its checksum, or the reason why
// it is not carried over. Parts without an ending are host/NAME.blood.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { bundle, root } from './bundle.mjs';

const ledgerFile = path.join(import.meta.dirname, 'port.json');
const modules = path.join(root, 'node_modules');
const read = (file) => fs.readFileSync(path.join(modules, file));
const sum = (file) => createHash('sha256').update(read(file)).digest('hex').slice(0, 12);
const ledger = () => JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));

/**
 * The files clip.js is made of. Defuddle ships itself in one piece, index.js, but also file by file.
 * Only elements/math.core.ts is just in index.js, so that one stands for the formulas.
 */
async function originals() {
	const dist = 'defuddle/dist';
	const parts = fs.readdirSync(path.join(modules, dist), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `${dist}/${f}`);
	const others = (await bundle()).inputs.filter((f) => f.startsWith('node_modules/') && !f.includes(dist)).map((f) => f.slice('node_modules/'.length));
	return [...parts, ...others].sort();
}

/** What has to be looked at, one line per file; empty if all is carried over. */
export async function changes() {
	const known = ledger();
	const there = await originals();
	const found = there.flatMap((file) => {
		const entry = known[file];
		if (!entry) return [`new: ${file}`];
		return typeof entry === 'string' || entry.sum === sum(file) ? [] : [`changed: ${file} -> ${entry.parts.join(', ')}`];
	});
	return [...found, ...Object.keys(known).filter((file) => !there.includes(file)).map((file) => `gone: ${file}`)];
}

/** The parts named in the ledger, as paths. */
export const parts = () => Object.values(ledger()).flatMap((entry) => entry.parts ?? []).map((p) => path.join(root, p.includes('.') ? p : `host/${p}.blood`));

if (import.meta.main) {
	if (process.argv.includes('--accept')) {
		const known = ledger();
		for (const [file, entry] of Object.entries(known)) if (entry.parts && fs.existsSync(path.join(modules, file))) entry.sum = sum(file);
		fs.writeFileSync(ledgerFile, `{\n${Object.entries(known).map(([k, v]) => `\t${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
	}
	// New and gone files need a decision, so they stay in the list until port.json names them or not.
	console.log((await changes()).join('\n') || 'Nothing to carry over.');
}
