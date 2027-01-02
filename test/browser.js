// The parts of the browser that the extension uses, for tests.
const event = () => {
	const listeners = [];
	const removeListener = (f) => listeners.splice(listeners.indexOf(f), 1);
	return { addListener: (f) => listeners.push(f), removeListener, fire: (...args) => Promise.all([...listeners].map((f) => f(...args))) };
};

/**
 * `run` gives the result of a script in the page, which is a file or a function with arguments,
 * `host` the replies to a message, the text of an error, or nothing if it hangs.
 * `session` is what an earlier background script left behind.
 */
export function browser({ run, host, session = {} }) {
	const badge = {};
	const local = {};
	const setups = [];
	const entries = [];
	const area = (data) => ({
		get: async () => ({ ...data }),
		set: async (more) => {
			Object.assign(data, more);
			await chrome.storage.onChanged.fire(Object.fromEntries(Object.entries(more).map(([key, newValue]) => [key, { newValue }])));
		},
		remove: async (keys) => {
			const gone = [keys].flat().filter((key) => key in data);
			for (const key of gone) delete data[key];
			await chrome.storage.onChanged.fire(Object.fromEntries(gone.map((key) => [key, {}])));
		},
	});
	const set = (name) => async ({ [name]: value }) => { badge[name] = value; };
	const chrome = {
		badge,
		session,
		/** What is in the menus. */
		entries,
		/** How often the setup page was opened. */
		setups,
		/** The document in the tab. Only the watch over the page asks for it, with a function without arguments. */
		document: 1,
		scripting: { executeScript: async ({ files, args }) => [files || args ? { result: await run(files?.[0], args) } : { result: chrome.document }] },
		permissions: { remove: async () => true, contains: async () => false, onRemoved: event() },
		tabs: { get: async (id) => ({ id, url: 'https://a.com/1' }), onUpdated: event(), onRemoved: event() },
		action: { onClicked: event(), setBadgeText: set('text'), getBadgeText: async () => badge.text ?? '', setTitle: set('title'), setBadgeTextColor: set('ink'), setBadgeBackgroundColor: set('color'), setPopup: set('popup') },
		contextMenus: { onClicked: event(), update: async (id, more) => void Object.assign(entries.find((entry) => entry.id === id) ?? {}, more), removeAll: (done) => { entries.length = 0; done(); }, create: (entry, done) => { entries.push(entry); done?.(); } },
		storage: { local: area(local), session: area(session), onChanged: event() },
		runtime: {
			onMessage: event(),
			onInstalled: event(),
			onStartup: event(),
			getManifest: () => ({ action: { default_title: 'Save page as a note' } }),
			getURL: (path) => `chrome-extension://knips/${path}`,
			openOptionsPage: () => setups.push(1),
			connectNative: () => {
				const port = { onMessage: event(), onDisconnect: event(), disconnect: () => { port.closed = true; } };
				chrome.port = port;
				port.postMessage = (message) => queueMicrotask(() => {
					const replies = host(message);
					if (!replies) return;
					if (Array.isArray(replies)) return replies.forEach((reply) => port.onMessage.fire({ v: 4, ...reply }));
					chrome.runtime.lastError = { message: replies };
					port.onDisconnect.fire();
				});
				return port;
			},
		},
	};
	/** The tab reports a change; with `other` it shows another document now. */
	chrome.change = async (id, other) => {
		if (other) chrome.document++;
		await chrome.tabs.onUpdated.fire(id, { status: 'loading' });
	};
	return chrome;
}
