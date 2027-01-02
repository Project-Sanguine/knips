// A screen that nobody sees, real keys on it, and a real Obsidian with an empty vault.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { root, sleep, until } from './common.mjs';
import { Group } from './browser.mjs';

const screens = new Set();
process.on('exit', () => { for (const it of screens) it.kill('SIGKILL'); });
let number = 80 + (process.pid % 100) * 10;

export async function screen() {
	while (fs.existsSync(`/tmp/.X11-unix/X${++number}`));
	const name = `:${number}`;
	const server = spawn('Xvfb', [name, '-screen', '0', '1300x920x24', '-nolisten', 'tcp'], { stdio: 'ignore' });
	screens.add(server);
	await until(() => fs.existsSync(`/tmp/.X11-unix/X${number}`), 'the screen');
	await sleep(200);
	const keys = spawn('python3', ['-I', path.join(root, 'tools/benchmark/keys.py'), name], { stdio: ['pipe', 'pipe', 'inherit'] });
	screens.add(keys);
	const lines = readline.createInterface({ input: keys.stdout });
	const waiting = [];
	lines.on('line', (line) => waiting.shift()?.(line));
	const ask = (line) => new Promise((r) => { waiting.push(r); keys.stdin.write(`${line}\n`); });
	const copies = spawn('python3', ['-I', path.join(root, 'tools/benchmark/keys.py'), name, 'clipboard'], { stdio: ['ignore', 'pipe', 'inherit'] });
	screens.add(copies);
	const it = {
		name,
		/** Called with the moment of each change of the clipboard. */
		copied: undefined,
		focus: (program) => until(async () => await ask(`focus ${program}`) === 'yes', `window of ${program}`),
		/** Returns the moment of the key press. */
		press: async (combination) => Number(await ask(`key ${combination}`)),
		click: (px, py) => ask(`click ${px} ${py}`),
		stop() { for (const one of [keys, copies, server]) { one.kill('SIGKILL'); screens.delete(one); } },
	};
	readline.createInterface({ input: copies.stdout }).on('line', (line) => it.copied?.(Number(line)));
	return it;
}

/** Makes the folders that both the browser and Obsidian need, so that an address obsidian:// ends in the throwaway vault. */
export function prepareObsidian(home) {
	const vault = path.join(home, 'Vault');
	for (const folder of ['Vault/.obsidian', '.config/obsidian', 'data/applications', 'run']) fs.mkdirSync(path.join(home, folder), { recursive: true, mode: 0o700 });
	fs.writeFileSync(path.join(home, '.config/obsidian/obsidian.json'), JSON.stringify({ updateDisabled: true, vaults: { aaaaaaaaaaaaaaaa: { path: vault, ts: Date.now(), open: true } } }));
	fs.writeFileSync(path.join(home, 'data/applications/obsidian.desktop'), '[Desktop Entry]\nType=Application\nName=Obsidian\nExec=/usr/bin/obsidian %u\nMimeType=x-scheme-handler/obsidian;\n');
	fs.writeFileSync(path.join(home, '.config/mimeapps.list'), '[Default Applications]\nx-scheme-handler/obsidian=obsidian.desktop\n');
	return vault;
}

let count = 0;
/** With `more` arguments for the program what it writes can be read, which `connect` of devtools.mjs needs. */
export async function obsidian(home, display, more = []) {
	const group = new Group(`knips-benchmark-obsidian-${process.pid}-${++count}`);
	const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, 'data'), XDG_CACHE_HOME: path.join(home, 'cache'), XDG_RUNTIME_DIR: path.join(home, 'run'), DISPLAY: display, XDG_SESSION_TYPE: 'x11', LANG: 'en_US.UTF-8', DBUS_SESSION_BUS_ADDRESS: 'disabled:' };
	const child = spawn(...group.command('/usr/bin/obsidian', ['--host-resolver-rules=MAP * ~NOTFOUND', ...more], env), { stdio: ['ignore', 'ignore', more.length ? 'pipe' : 'ignore'] });
	await until(() => fs.existsSync(path.join(home, 'Vault/.obsidian/workspace.json')), 'Obsidian with the vault', 60_000, 200);
	await sleep(3000);
	const stop = () => { group.stop(); child.kill('SIGKILL'); };
	process.on('exit', stop);
	return { group, child, stop };
}
