// Turns the raw results into tables: node tools/benchmark/summary.mjs FOLDER
// Prints Markdown and writes FOLDER/summary.json. No value is left out: failures are counted next to the times.
import fs from 'node:fs';
import path from 'node:path';
import { median, ratio, records, stats } from './common.mjs';

const folder = process.argv[2];
const file = (name) => path.join(folder, `${name}.jsonl`);
const load = (name) => (fs.existsSync(file(name)) ? records(file(name)) : []);
const all = { about: {} };
const by = (list, ...keys) => {
	const groups = new Map();
	for (const it of list) { const key = keys.map((k) => it[k]).join('\u0000'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(it); }
	return [...groups.values()];
};
const ms = (x) => (x === undefined || Number.isNaN(x) ? '–' : x >= 100 ? String(Math.round(x)) : x.toFixed(x >= 10 ? 0 : 1));
const mb = (x) => (x === undefined || Number.isNaN(x) ? '–' : (x / 1e6).toFixed(Math.abs(x) < 1e7 ? 1 : 0));
const table = (title, head, rows) => { console.log(`\n### ${title}\n\n| ${head.join(' | ')} |\n|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`); };
const measured = (list) => list.filter((it) => !it.about && !it.warm);
const of = (list, key) => list.map((it) => it[key]).filter((x) => typeof x === 'number');

/** One row for each clipper and page. Only complete notes have a time, everything else counts as a failure. */
function clicks(list) {
	return by(list.filter((it) => it.outcome), 'who', 'page').map((group) => {
		const good = group.filter((it) => ['complete', 'saved'].includes(it.outcome));
		const outcomes = {};
		for (const it of group) outcomes[it.outcome] = (outcomes[it.outcome] ?? 0) + 1;
		return {
			who: group[0].who, page: group[0].page, tried: group.length, outcomes, ...stats(of(good, 'ms')),
			opened: of(good, 'opened').length ? median(of(good, 'opened')) : undefined, ready: of(good, 'ready').length ? median(of(good, 'ready')) : undefined,
			cpu: good.length ? median(good.map((it) => it.cpu + (it.cpuObsidian ?? 0))) : undefined, cpuBrowser: good.length ? median(of(good, 'cpu')) : undefined,
			extra: of(good, 'memoryPeak').length ? median(good.map((it) => it.memoryPeak - it.memoryBefore)) : undefined, bytes: good.length ? median(of(good, 'bytes')) : undefined, notes: new Set(good.map((it) => it.hash)).size,
		};
	});
}
const outcome = (o) => Object.entries(o).filter(([k]) => k !== 'complete').map(([k, n]) => `${n} ${k}`).join(', ') || 'all complete';
const clickTable = (title, rows) => {
	for (const group of by(rows, 'page')) {
		table(`${title}: ${group[0].page}`, ['clipper', 'n', 'median ms', 'P90', 'P95', 'min', 'max', 'IQR', 'processor ms', 'peak extra MB', 'outcome'],
			group.sort((a, b) => (a.median ?? 1e9) - (b.median ?? 1e9)).map((r) => [r.who, r.n, ms(r.median), ms(r.p90), ms(r.p95), ms(r.min), ms(r.max), ms(r.iqr), ms(r.cpu), mb(r.extra), outcome(r.outcomes)]));
	}
};

for (const name of ['texts', 'click', 'sizes', 'firefox', 'phases', 'vault', 'cold', 'load', 'series', 'idle', 'network', 'headless', 'huge', 'quick']) {
	const list = load(name);
	const [first, end] = [list.find((it) => it.date), list.find((it) => it.about === 'end')];
	if (first) all.about[name] = { ...first, seconds: end?.seconds, busy: end?.busy, finished: Boolean(end) };
}

for (const name of ['click', 'sizes', 'firefox', 'headless', 'huge', 'quick']) {
	const list = measured(load(name));
	if (!list.length) continue;
	all[name] = clicks(list);
	clickTable(name, all[name]);
	const waits = of(list, 'waited');
	console.log(`\nWaited for a quiet computer: median ${ms(median(waits))} ms, load before a click: median ${(median(of(list, 'busy')) * 100).toFixed(0)} %, over the limit ${list.filter((it) => it.busy > 0.25).length} of ${list.length}`);
	// How many times as long as knips, with the interval that the measured values allow.
	const mine = ['knips-program', 'knips-store'];
	all[`${name}Ratios`] = [];
	for (const me of mine) for (const page of new Set(list.map((it) => it.page))) {
		const times = (who) => of(list.filter((it) => it.who === who && it.page === page && ['complete', 'saved'].includes(it.outcome)), 'ms');
		const own = times(me);
		if (own.length < 5) continue;
		for (const who of new Set(list.map((it) => it.who))) { const other = times(who); if (who !== me && other.length >= 5) all[`${name}Ratios`].push({ me, who, page, ...ratio(other, own) }); }
	}
}

const phases = measured(load('phases'));
if (phases.length) {
	const click = phases.filter((it) => it.part === 'click' && it.marks);
	const when = (it, name) => it.marks.find(([n]) => n === name)?.[1];
	all.phases = by(click, 'who', 'page').map((group) => {
		const steps = {};
		for (const name of new Set(group.flatMap((it) => it.marks.map(([n]) => n)))) steps[name] = median(group.map((it) => when(it, name)).filter((x) => x !== undefined));
		return { who: group[0].who, page: group[0].page, n: group.length, ms: median(of(group, 'ms').length ? of(group, 'ms') : [NaN]), steps };
	});
	table('phases (milliseconds after the key)', ['clipper', 'page', 'done', 'steps'], all.phases.map((r) => [r.who, r.page, ms(r.ms), Object.entries(r.steps).sort((a, b) => a[1] - b[1]).map(([k, v]) => `${k} ${ms(v)}`).join(', ')]));
	all.program = by(phases.filter((it) => it.part === 'program'), 'what', 'page').map((g) => ({ what: g[0].what, page: g[0].page, sent: g[0].sent, failed: g.filter((it) => !it.ok).length, ...stats(of(g, 'ms')), peak: Math.max(...of(g, 'peak')), cpu: median(of(g, 'cpu')) }));
	table('the program alone', ['what', 'page', 'sent KB', 'median ms', 'P95', 'peak MB', 'failed'], all.program.map((r) => [r.what, r.page ?? '', ms((r.sent ?? 0) / 1000), ms(r.median), ms(r.p95), mb(r.peak), r.failed]));
}

const vault = measured(load('vault'));
if (vault.length) {
	all.vault = by(vault, 'notes').map((g) => ({ notes: g[0].notes, failed: g.filter((it) => it.outcome !== 'complete').length, ...stats(of(g, 'ms')) }));
	table('vault', ['notes in the folder', 'n', 'median ms', 'P95', 'failed'], all.vault.map((r) => [r.notes, r.n, ms(r.median), ms(r.p95), r.failed]));
}

const cold = measured(load('cold'));
if (cold.length) {
	all.cold = by(cold, 'who', 'state').map((g) => ({ who: g[0].who, state: g[0].state, failed: g.filter((it) => !['complete', 'saved'].includes(it.outcome)).length, tried: g.length, ...stats(of(g.filter((it) => it.outcome === 'complete'), 'ms')) }));
	table('cold', ['clipper', 'first', 'stopped', 'warm', 'failed'], by(all.cold, 'who').map((g) => { const at = (s) => ms(g.find((it) => it.state === s)?.median); return [g[0].who, at('first'), at('stopped'), at('warm'), g.map((it) => it.failed).join('/')]; }));
}

const loads = measured(load('load'));
if (loads.length) {
	const base = new Map(loads.filter((it) => it.who === 'none').map((it) => [`${it.page} ${it.round}`, it]));
	all.load = by(loads, 'who', 'page').map((g) => {
		const more = (key) => median(g.map((it) => it[key] - base.get(`${it.page} ${it.round}`)?.[key]).filter((x) => !Number.isNaN(x)));
		return { who: g[0].who, page: g[0].page, n: g.length, loaded: median(of(g, 'loaded')), paint: median(of(g, 'paint')), cpu: median(of(g, 'cpu')), moreLoaded: more('loaded'), morePaint: more('paint'), moreCpu: more('cpu') };
	});
	table('load (difference to a browser without extension in the same round)', ['clipper', 'page', 'loaded ms', 'more', 'paint ms', 'more', 'processor ms', 'more'], all.load.map((r) => [r.who, r.page, ms(r.loaded), ms(r.moreLoaded), ms(r.paint), ms(r.morePaint), ms(r.cpu), ms(r.moreCpu)]));
}

const series = measured(load('series'));
if (series.length) {
	all.series = by(series, 'who').map((g) => {
		const clicks = g.filter((it) => it.click);
		const part = (from, to) => { const list = of(clicks.filter((it) => it.click > from && it.click <= to), 'ms'); return list.length ? median(list) : undefined; };
		const memory = {};
		for (const m of by(g.filter((it) => it.clicks !== undefined), 'clicks')) memory[m[0].clicks] = median(of(m, 'memory'));
		return { who: g[0].who, clicks: clicks.length, failed: clicks.filter((it) => it.outcome !== 'complete').length, first: part(0, 10), middle: part(40, 60), last: part(90, 100), all: stats(of(clicks, 'ms')), cpu: median(of(clicks, 'cpu')), memory };
	});
	table('series of 100 pages', ['clipper', 'clicks', 'failed', 'clicks 1–10 ms', '41–60', '91–100', 'MB before', 'after 10', 'after 50', 'after 100', 'rested'], all.series.map((r) => [r.who, r.clicks, r.failed, ms(r.first), ms(r.middle), ms(r.last), ...['0', '10', '50', '100', 'rested'].map((k) => mb(r.memory[k]))]));
}

const idle = measured(load('idle'));
if (idle.length) {
	const none = (round) => idle.find((it) => it.who === 'none' && it.round === round);
	all.idle = by(idle, 'who').map((g) => ({ who: g[0].who, n: g.length, memory: median(of(g, 'memory')), more: median(g.map((it) => it.memory - none(it.round).memory)), low: Math.min(...g.map((it) => it.memory - none(it.round).memory)), high: Math.max(...g.map((it) => it.memory - none(it.round).memory)), cpu: median(of(g, 'cpu')), seconds: g[0].seconds, processes: median(of(g, 'processes')) }));
	table('idle, five tabs open', ['clipper', 'MB', 'more than without', 'lowest', 'highest', 'processor ms in 30 s', 'processes'], all.idle.sort((a, b) => a.more - b.more).map((r) => [r.who, mb(r.memory), mb(r.more), mb(r.low), mb(r.high), ms(r.cpu), r.processes]));
}

const network = load('network').filter((it) => !it.about);
if (network.length) {
	// Chromium itself asks Google for some things. Those also come without any extension.
	const own = (it) => it.url && !/^https?:\/\/([\w.-]+\.)?(google|googleapis|gstatic|gvt1)\.com\//.test(it.url);
	all.network = by(network, 'who').map((g) => ({ who: g[0].who, states: Object.fromEntries(by(g, 'state').map((s) => [s[0].state, s.filter(own).map((it) => it.url)])), browser: g.filter((it) => it.url && !own(it)).length }));
	table('network', ['clipper', 'at the start', 'idle for 60 s', 'click blog', 'click news', 'by Chromium itself'], all.network.map((r) => [r.who, ...['start', 'idle', 'click blog', 'click news'].map((s) => r.states[s]?.length ?? '–'), r.browser]));
}

fs.writeFileSync(path.join(folder, 'summary.json'), JSON.stringify(all, null, '\t'));
