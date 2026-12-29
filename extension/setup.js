// The page for the first start: is the host program there, where do the notes go, how does it work.
import { explain, setup, status } from './common.js';

const RELEASES = 'https://github.com/Project-Sanguine/knips/releases';

const at = (id) => document.getElementById(id);
const input = at('input');
const details = document.querySelector('details');

function state(id, text, look = '') {
	at(id).textContent = text;
	at(id).className = `state ${look}`;
}

/** What is wrong with the host program, in two words. The whole sentence stands below. */
function short({ message }) {
	if (/not found|no such native/i.test(message)) return 'Missing';
	if (/forbidden/i.test(message)) return 'Not allowed';
	return /too old/i.test(message) ? 'Too old' : 'Not working';
}

function showVaults(vaults, current) {
	const folders = vaults.map((vault) => `${vault}/Clippings`).filter((folder) => folder !== current);
	at('suggested').hidden = !folders.length;
	at('vaults').replaceChildren(...folders.map((folder) => {
		const button = document.createElement('button');
		button.textContent = folder;
		button.addEventListener('click', () => choose(folder));
		return button;
	}));
}

/** The folder shown last. As long as it stays the same, a check leaves alone what the user opened or typed. */
let shown;

function show(reply, error) {
	const { ok = false, version, path = '', message = '', vaults = [] } = reply ?? {};
	state('host', error ? short(error) : `Found, version ${version}`, error ? 'error' : 'done');
	at('install').hidden = !error;
	// The rest of the text sends the user to this page.
	at('why').textContent = error ? /^.*?\.(?= |$)/.exec(explain(error))?.[0] ?? explain(error) : '';

	at('choose').hidden = Boolean(error);
	if (error) state('folder', 'After step 1');
	else if (ok) state('folder', 'Chosen', 'done');
	else state('folder', 'Not ready');
	// A file nobody has made yet is no fault to report to a new user.
	at('path').textContent = ok ? path : /^The settings are missing/.test(message) ? 'You have not chosen a folder yet.' : message;
	at('problem').textContent = '';
	if (!error) {
		showVaults(vaults, path);
		if (path !== shown) {
			details.open = !ok;
			input.value = path;
		}
		shown = path;
	}

	state('try', ok ? 'Ready' : 'After steps 1 and 2', ok ? 'done' : '');
	const missing = error && short(error) === 'Missing';
	// Before the first installation nothing went wrong yet.
	at('knips').src = `art/${ok ? 'celebrate' : missing ? 'sleep' : error ? 'mistake' : 'proud'}.png`;
	at('head').textContent = ok ? 'ready to operate.' : 'Set up knips';
	at('summary').className = ok ? 'done' : '';
	at('summary').textContent = ok ? 'knips is ready. Open a web page and click the knips icon.'
		: error ? 'knips needs its host program first, see step 1.' : 'Almost done, see step 2.';
}

let turn = 0;

async function check() {
	const mine = ++turn;
	const [result] = await Promise.allSettled([status()]);
	// An older answer must not replace a newer one.
	if (mine === turn) show(result.value, result.reason);
	at('pin').hidden = Boolean((await chrome.action.getUserSettings?.())?.isOnToolbar);
}

async function choose(folder) {
	at('problem').textContent = '';
	try {
		const { ok, message } = await setup(folder);
		if (!ok) throw new Error(message);
	} catch (error) {
		at('problem').textContent = `Not saved: ${explain(error)}`;
		return;
	}
	await check();
	// The button that was clicked is gone now.
	document.querySelector('summary').focus();
}

at('releases').href = RELEASES;
at('copy').addEventListener('click', async () => {
	await navigator.clipboard.writeText(at('command').textContent);
	at('copy').textContent = 'Copied';
});
at('again').addEventListener('click', () => {
	at('summary').textContent = 'Checking …';
	check();
});
document.querySelector('form').addEventListener('submit', (event) => {
	event.preventDefault();
	choose(input.value.trim());
});
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'visible') check();
});
await check();
