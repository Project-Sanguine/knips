// Fetches the other extensions for run.mjs and firefox.mjs from their official places: node tools/benchmark/rivals.mjs FOLDER
// The Chrome Web Store only has the newest version. When a checksum differs, the versions differ from docs/BENCHMARKS.md.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const store = (id) => `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=159.0&acceptformat=crx3&x=id%3D${id}%26uc`;
const addon = (rest) => `https://addons.mozilla.org/firefox/downloads/file/${rest}`;
const release = 'https://github.com/obsidianmd/obsidian-clipper/releases/download/1.8.6/obsidian-web-clipper-1.8.6';
const all = [
	['owc', 'chrome', `${release}-chrome.zip`, '45cce91f'], ['owc', 'firefox', `${release}-firefox.zip`, '62bbb9d4'],
	['marksnip', 'chrome', store('kcbaglhfgbkjdnpeokaamjjkddempipm'), 'd7d4e091'], ['marksnip', 'firefox', addon('4839376/marksnip_markdown_web_clipper-5.2.0.xpi'), '832bf125'],
	['mwc', 'chrome', store('dpkinbemdemheacegfjbbkclcpbfedif'), 'c4705d07'], ['mwc', 'firefox', addon('5334183/markdown_web_clipper_md-0.16.0.xpi'), 'eda16d98'],
	['mdthispage', 'chrome', store('banfcmclfmmlbkhionmemhibbjedhikm'), '02e3ca76'], ['mdthispage', 'firefox', addon('5082692/md_this_page-2.0.0.xpi'), 'af66fc59'],
	['llmfeeder', 'chrome', store('cjjfhhapabcpcokkfldbiiojiphbifdk'), '77a18df9'], ['llmfeeder', 'firefox', addon('4963096/llmfeeder-2.2.1.xpi'), 'ccd0c9d7'],
	['cpdown', 'chrome', store('knnaflplggjdedobhbidojmmnocfbopf'), '2578f486'],
	['singlefile', 'chrome', store('mpiodijhokgodhhofbcjdecpffjipkle'), '8268dc45'],
	['pagetomarkdown', 'firefox', addon('5312247/page_to_markdown-4.7.3.xpi'), '709e057c'],
];

const target = process.argv[2];
if (!target) throw new Error('Name a folder');
for (const [name, browser, url, known] of all) {
	const answer = await fetch(url);
	if (!answer.ok) { console.log(`${name} ${browser}: ${answer.status}, left out`); continue; }
	let data = Buffer.from(await answer.arrayBuffer());
	const sum = createHash('sha256').update(data).digest('hex');
	const size = data.length;
	// A package of the Chrome Web Store is a ZIP archive behind a signature.
	if (data.subarray(0, 4).toString() === 'Cr24') data = data.subarray(12 + data.readUInt32LE(8));
	const folder = path.join(target, name, browser);
	if (fs.existsSync(folder)) { console.log(`${name} ${browser}: is there already`); continue; }
	fs.mkdirSync(folder, { recursive: true });
	const file = path.join(target, name, `${browser}.zip`);
	fs.writeFileSync(file, data);
	const { status, stderr } = spawnSync('unzip', ['-q', file, '-d', folder], { encoding: 'utf8' });
	if (status) throw new Error(`${name}: ${stderr}`);
	// Chromium does not load an unpacked extension with the signatures of the store.
	fs.rmSync(path.join(folder, '_metadata'), { recursive: true, force: true });
	console.log(`${name} ${browser}: ${JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')).version}, ${size} bytes, ${sum.startsWith(known) ? 'the tested version' : `not the tested version (sha256 ${sum})`}`);
}
