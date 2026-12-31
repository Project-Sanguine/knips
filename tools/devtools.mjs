// Talks to a Chromium that was started with --remote-debugging-port=0 and whose stderr can be read.

/** { call(method, params, sessionId), listeners: a Set of functions that get each event, log(): what it wrote, socket }. */
export async function connect(chromium, ms = 20_000) {
	let log = '';
	const address = await new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(`Chromium did not start: ${log.slice(-500)}`)), ms);
		const end = (settle, what) => { clearTimeout(timer); settle(what); };
		chromium.on('error', (error) => end(reject, error));
		chromium.stderr.on('data', (data) => {
			log += data;
			const found = /ws:\/\/\S+/.exec(log);
			if (found) end(resolve, found[0]);
		});
	});
	const socket = new WebSocket(address);
	await new Promise((resolve) => { socket.onopen = resolve; });
	const waiting = new Map();
	const listeners = new Set();
	let closed = false;
	let last = 0;
	socket.onmessage = ({ data }) => {
		const { id, result, error, ...event } = JSON.parse(data);
		if (!id) return listeners.forEach((f) => f(event));
		const [resolve, reject] = waiting.get(id);
		waiting.delete(id);
		if (error) reject(new Error(error.message));
		else resolve(result);
	};
	socket.onclose = () => {
		closed = true;
		for (const [, reject] of waiting.values()) reject(new Error('The browser is gone'));
		waiting.clear();
	};
	const call = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
		if (closed) return reject(new Error('The browser is gone'));
		waiting.set(++last, [resolve, reject]);
		socket.send(JSON.stringify({ id: last, method, params, sessionId }));
	});
	return { call, listeners, log: () => log, socket };
}
