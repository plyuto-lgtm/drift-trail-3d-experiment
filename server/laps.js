// The records of the driving game Sundown Slide: one Durable Object with a small SQLite table, for everybody.
// The page asks for a ticket when a lap begins and hands it back with the result, so no lap can be faster than the time that has gone by.
// Names, countries and laps are kept. Addresses are only counted in memory, to stop floods.
// The source is server/laps.js in the game's repository; tests/run/server.mjs checks it.
const PAR = 900;
const SECOND = 10;
const MIN_TIME = 240;
const MAX_DRIFT = 60000;
const ROWS = 20;
const KEEP = 12 * 3600e3;
const BLOCKED = new Set(['RU', 'BY', 'IR']);

const json = (body, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
	});

export const cleanName = (name) =>
	[
		...(typeof name === 'string' ? name.slice(0, 200) : '')
			.normalize('NFC')
			.replace(/[\u115f\u1160\u3164\uffa0]|[^\p{L}\p{M}\p{Nd} ._-]/gu, '')
			.replace(/^[\s\p{M}]+/u, '')
			.replace(/ {2,}/g, ' ')
			.replace(/(\p{M}{2})\p{M}+/gu, '$1'),
	]
		.slice(0, 12)
		.join('')
		.trim();

// What can't be true isn't taken. The score is worked out here; age is how many seconds ago the lap began.
export const check = (lap, age) => {
	const { time, drift, drifts } = lap ?? {};
	const within = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
	if (!within(time, MIN_TIME, 7200) || !within(drift, 0, MAX_DRIFT) || !within(drifts, 0, 2000)) return null;
	if (!Number.isInteger(drift) || !Number.isInteger(drifts)) return null;
	if (time > age + 5 || drift > time * 60) return null;
	return {
		time: Math.round(time * 100) / 100,
		drifts,
		score: drift + SECOND * Math.max(0, PAR - Math.floor(time)),
	};
};

export class Laps {
	constructor(state) {
		this.sql = state.storage.sql;
		this.sql.exec(`CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, t INTEGER NOT NULL);
			CREATE TABLE IF NOT EXISTS laps (player TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL, c TEXT NOT NULL,
				score INTEGER NOT NULL, time REAL NOT NULL, drifts INTEGER NOT NULL, build TEXT NOT NULL, t INTEGER NOT NULL);
			CREATE INDEX IF NOT EXISTS by_score ON laps (score DESC, time ASC);`);
		this.seen = new Map();
		this.minute = 0;
	}

	flood(who, limit) {
		const minute = Math.floor(Date.now() / 60000);
		if (minute !== this.minute) {
			this.minute = minute;
			this.seen.clear();
		}
		const count = (this.seen.get(who) ?? 0) + 1;
		this.seen.set(who, count);
		return count > limit;
	}

	async fetch(request) {
		const now = Date.now();
		if (request.method === 'GET') {
			const best = 'SELECT id, name, c, score, time, drifts, build, t FROM laps ORDER BY score DESC, time ASC, t ASC LIMIT ?';
			return json({ laps: this.sql.exec(best, ROWS).toArray() });
		}
		if (this.flood(request.headers.get('X-Who'), 30)) return json({ error: 'slow-down' }, 429);
		if (new URL(request.url).pathname.endsWith('/start')) {
			const id = crypto.randomUUID();
			this.sql.exec('DELETE FROM tickets WHERE t < ?', now - KEEP);
			this.sql.exec('INSERT INTO tickets (id, t) VALUES (?, ?)', id, now);
			return json({ id });
		}
		const text = await request.text();
		let lap = null;
		try {
			if (text.length <= 1000) lap = JSON.parse(text);
		} catch {}
		if (typeof lap?.id !== 'string' || !/^[\w-]{16,40}$/.test(lap.player)) return json({ error: 'lap' }, 400);
		const [ticket] = this.sql.exec('SELECT t FROM tickets WHERE id = ?', lap.id).toArray();
		if (!ticket || now - ticket.t > KEEP) return json({ error: 'ticket' }, 403);
		const result = check(lap, (now - ticket.t) / 1000);
		if (!result) return json({ error: 'values' }, 422);
		const build = String(lap.build ?? '')
			.replace(/[^\w.-]/g, '')
			.slice(0, 12);
		const country = request.headers.get('X-Country') ?? '';
		// One lap for each player, the best. The same lap again only brings its new name.
		this.sql.exec(
			`INSERT INTO laps (player, id, name, c, score, time, drifts, build, t) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(player) DO UPDATE SET id = excluded.id, name = excluded.name, c = excluded.c, score = excluded.score,
				time = excluded.time, drifts = excluded.drifts, build = excluded.build, t = excluded.t
			WHERE excluded.id = laps.id OR excluded.score > laps.score
				OR (excluded.score = laps.score AND excluded.time < laps.time)`,
			...[lap.player, lap.id, cleanName(lap.name), country, result.score, result.time, result.drifts, build, now],
		);
		// Far more than the table shows, but it never grows without end
		this.sql.exec(
			'DELETE FROM laps WHERE player NOT IN (SELECT player FROM laps ORDER BY score DESC, time ASC LIMIT 1000)',
		);
		return json({ id: lap.id, score: result.score });
	}
}

// The worker's side: who may ask, and from where
export const laps = (request, env, country) => {
	const { origin, pathname } = new URL(request.url);
	if (BLOCKED.has(country)) return json({ error: 'country' }, 451);
	const start = pathname.endsWith('/start');
	if (request.method !== 'POST' && (request.method !== 'GET' || start)) return json({ error: 'method' }, 405);
	if (request.method === 'POST' && request.headers.get('Origin') !== origin) return json({ error: 'origin' }, 403);
	const headers = {
		'X-Who': request.headers.get('CF-Connecting-IP') ?? '',
		'X-Country': /^[A-Z]{2}$/.test(country ?? '') && country !== 'XX' ? country : '',
	};
	const body = request.method === 'POST' ? request.body : undefined;
	const world = env.LAPS.get(env.LAPS.idFromName('world'));
	return world.fetch(new Request(request.url, { method: request.method, headers, body }));
};
