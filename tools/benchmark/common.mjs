// Shared by the parts of the benchmark: waiting, numbers, the load of the computer, raw results.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '../..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Milliseconds since 1970 with fractions, comparable between programs on the same computer. */
export const now = () => performance.timeOrigin + performance.now();
/** So long an answer is waited for, in milliseconds. */
export const LIMIT = 30_000;

export async function until(look, what, ms = LIMIT, pause = 10) {
	for (const end = Date.now() + ms; Date.now() < end; await sleep(pause)) {
		const found = await look();
		if (found) return found;
	}
	throw new Error(`Waited in vain: ${what}`);
}
export const inTime = (promise, what, ms = LIMIT) => {
	let timer;
	return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Waited in vain: ${what}`)), ms); })]).finally(() => clearTimeout(timer));
};

// Numbers.

const sorted = (list) => [...list].sort((a, b) => a - b);
/** The value that this share of all values does not exceed (nearest rank). */
export const quantile = (list, share) => sorted(list)[Math.max(0, Math.ceil(list.length * share) - 1)];
export const median = (list) => (sorted(list)[(list.length - 1) >> 1] + sorted(list)[list.length >> 1]) / 2;
export const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
export function stats(list) {
	if (!list.length) return { n: 0 };
	const m = median(list);
	const average = mean(list);
	return {
		n: list.length, median: m, p90: quantile(list, 0.9), p95: quantile(list, 0.95), min: Math.min(...list), max: Math.max(...list), mean: average,
		sd: Math.sqrt(list.reduce((sum, x) => sum + (x - average) ** 2, 0) / Math.max(1, list.length - 1)),
		mad: median(list.map((x) => Math.abs(x - m))), iqr: quantile(list, 0.75) - quantile(list, 0.25),
	};
}
/** Chance that is the same in every run. */
export function chance(seed) {
	return (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
}
/** 95 % interval of median(a) / median(b), by drawing again 2000 times from the measured values. */
export function ratio(a, b, seed = 7) {
	const random = chance(seed);
	const draw = (list) => median(list.map(() => list[random(list.length)]));
	const all = sorted(Array.from({ length: 2000 }, () => draw(a) / draw(b)));
	return { ratio: median(a) / median(b), low: all[50], high: all[1949] };
}
export function shuffle(list, random) {
	const all = [...list];
	for (let i = all.length - 1; i > 0; i--) { const j = random(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
	return all;
}

// The load of the computer.

/** Hundredths of a second of processor time, used and in all, since the start of the computer. */
export function processors() {
	const t = fs.readFileSync('/proc/stat', 'utf8').split('\n', 1)[0].trim().split(/\s+/).slice(1, 9).map(Number);
	const all = t.reduce((a, b) => a + b, 0);
	return { busy: all - t[3] - t[4], all };
}
/** Waits until other programs leave the processor mostly alone. Returns the busy share it began with and how long it waited. */
export async function quiet(limit = 0.25, patience = 20_000) {
	const start = Date.now();
	for (;;) {
		const a = processors();
		await sleep(60);
		const b = processors();
		const busy = (b.busy - a.busy) / Math.max(1, b.all - a.all);
		if (busy <= limit || Date.now() - start > patience) return { busy, waited: Date.now() - start };
		await sleep(200);
	}
}

// The surroundings and the raw results.

const output = (...command) => { const r = spawnSync(command[0], command.slice(1), { encoding: 'utf8' }); return r.error ? '' : r.stdout.trim(); };
const read = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };
export const surroundings = () => ({
	date: new Date().toISOString(),
	commit: output('git', '-C', root, 'rev-parse', 'HEAD'),
	/** Changed or new files of the product itself. Files of the benchmark do not count. */
	changed: output('git', '-C', root, 'status', '--porcelain', '--', 'extension', 'host', 'src').split('\n').filter(Boolean),
	processor: os.cpus()[0].model, threads: os.cpus().length, memory: Math.round(os.totalmem() / 2 ** 20),
	governor: read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'), preference: read('/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference'),
	model: read('/sys/class/dmi/id/product_name'), system: /^ID_LIKE="?([^"\n]+)/m.exec(read('/etc/os-release'))?.[1] ?? /PRETTY_NAME="?([^"\n]+)/.exec(read('/etc/os-release'))?.[1], kernel: os.release(), node: process.version,
	files: output('stat', '-f', '-c', '%T', root), load: os.loadavg(),
});

/** Writes one line of JSON for each measurement, so that nothing is lost if a run breaks off. */
export function recorder(file) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const handle = fs.openSync(file, 'w');
	const add = (it) => fs.writeSync(handle, `${JSON.stringify(it, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v))}\n`);
	return { add, close: () => fs.closeSync(handle) };
}
export const records = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
export const sizeOf = (folder) => (fs.statSync(folder).isFile() ? fs.statSync(folder).size : fs.readdirSync(folder, { recursive: true }).map((name) => fs.statSync(path.join(folder, name))).filter((it) => it.isFile()).reduce((sum, it) => sum + it.size, 0));
