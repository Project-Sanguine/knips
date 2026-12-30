// Stores real pages for the benchmark as a browser shows them: node tools/benchmark/record.mjs FOLDER ADDRESS ...
// Loads each address once, with scripts, in a throwaway profile. The texts belong to others: do not publish the files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep } from './common.mjs';
import { launch } from './browser.mjs';

const [folder, ...addresses] = process.argv.slice(2);
fs.mkdirSync(folder, { recursive: true });
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'knips-record-'));
const browser = await launch({ home, rules: 'MAP none.invalid ~NOTFOUND' });
for (const address of addresses) {
	try {
		const tab = await browser.open(address, { settle: 4000, keep: true });
		const { html, url } = await browser.run(tab.sessionId, '({ html: document.documentElement.outerHTML, url: location.href })');
		const name = url.replace(/^https?:\/\/(www\.)?/, '').replace(/[^\p{L}\p{N}.]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80);
		fs.writeFileSync(path.join(folder, `${name}.html`), `<!DOCTYPE html><!-- ${JSON.stringify({ url, recorded: new Date().toISOString().slice(0, 10) })} -->${html}`);
		console.log(`${Math.round(html.length / 1000)} KB  ${name}`);
		await tab.close();
		await sleep(1500);
	} catch (error) { console.log(`failed: ${address}: ${error.message}`); }
}
await browser.stop();
fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit();
