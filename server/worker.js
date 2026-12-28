// The game's own server: serves the files, keeps the records of the whole world, closes the door for three countries. Runs on Cloudflare Workers with one D1 database.
// The country comes from the connection, not from the page, so a changed clock does not help; a VPN still does.
const BLOCKED = ['RU', 'BY', 'IR'], PAR = 900, SECOND = 10, MIN_TIME = 240, MAX_DRIFT = 60000, ROWS = 50;
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]);
const key = s => crypto.subtle.importKey('raw', new TextEncoder().encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const sign = async (s, text) => b64(await crypto.subtle.sign('HMAC', await key(s), new TextEncoder().encode(text)));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export const cleanName = s => (typeof s === 'string' ? s : '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Driver';

/* A lap as the page sends it: what can not be true is not taken. The score is worked out here from drift points and time; `age` is how long ago this lap was started, by this server's clock. */
export function check(b, age) {
  const n = (v, a, z) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= z;
  if (!b || typeof b !== 'object' || !n(b.time, MIN_TIME, 7200) || !n(b.drift, 0, MAX_DRIFT) || !n(b.drifts, 0, 2000) || !Number.isInteger(b.drift) || !Number.isInteger(b.drifts)) return null;
  if (b.time > age + 5) return null; // nobody drives longer than the time that has gone by
  if (b.drift > b.time * 60) return null; // more points a second than any drift gives
  return { time: Math.round(b.time * 100) / 100, drift: b.drift, drifts: b.drifts, score: b.drift + SECOND * Math.max(0, PAR - Math.floor(b.time)) };
}

export default { async fetch(req, env) {
  const url = new URL(req.url), c = String(req.cf?.country || env.COUNTRY || '').toUpperCase(), api = url.pathname.startsWith('/api/');
  if (BLOCKED.includes(c)) return api ? json({ error: 'country' }, 451)
    : new Response('<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Last Light</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;min-height:100vh;display:grid;align-content:end;gap:12px;padding:36px;box-sizing:border-box;background:#0b0908 url(/assets/poster.webp) center/cover;color:#f4efe6;font:300 18px Inter,system-ui,sans-serif}h1{font-weight:200;font-size:clamp(48px,9vw,112px);line-height:1;margin:0}</style><h1>Last Light</h1><p>Not available in your country.', { status: 451, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });
  if (!api) return env.ASSETS.fetch(req);
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) return json({ error: 'origin' }, 403);
  try {
    if (url.pathname === '/api/hello' && req.method === 'POST') { const t = Date.now(), id = crypto.randomUUID(), head = `${id}.${t}`; return json({ lap: `${head}.${await sign(env.SECRET, head)}`, country: /^[A-Z]{2}$/.test(c) && !['XX', 'T1'].includes(c) ? c : '' }); } // the ticket of one lap
    if (url.pathname === '/api/records' && req.method === 'GET') {
      const { results } = await env.DB.prepare(`SELECT id, name, c, score, time, drifts, t FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY player ORDER BY score DESC, time ASC) AS k FROM laps) WHERE k = 1 ORDER BY score DESC, time ASC LIMIT ${ROWS}`).all();
      return json(results, 200, { 'cache-control': 'public, max-age=10' });
    }
    if (url.pathname === '/api/records' && req.method === 'POST') {
      const text = await req.text(); if (text.length > 1000) return json({ error: 'size' }, 413); let b; try { b = JSON.parse(text); } catch { return json({ error: 'json' }, 400); }
      const [id, t, mac] = String(b?.lap || '').split('.'), now = Date.now(); if (!id || !mac || !same(mac, await sign(env.SECRET, `${id}.${t}`)) || now - t > 4 * 3600e3) return json({ error: 'lap' }, 403);
      const r = check(b, (now - t) / 1000); if (!r) return json({ error: 'values' }, 422);
      const player = /^[\w-]{16,40}$/.test(b.player) ? b.player : id, cc = /^[A-Z]{2}$/.test(c) && !['XX', 'T1'].includes(c) ? c : '';
      // the same ticket again only changes the name: that is how a name typed after the finish arrives
      await env.DB.prepare('INSERT INTO laps (id, player, name, c, score, time, drifts, build, t) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(id) DO UPDATE SET name = excluded.name').bind(id, player, cleanName(b.name), cc, r.score, r.time, r.drifts, String(b.build || '').slice(0, 8), now).run();
      const { n } = await env.DB.prepare('SELECT COUNT(DISTINCT player) AS n FROM laps WHERE player <> ?1 AND score > ?2').bind(player, r.score).first();
      await env.DB.prepare('DELETE FROM laps WHERE player = ?1 AND id NOT IN (SELECT id FROM laps WHERE player = ?1 ORDER BY score DESC, time ASC LIMIT 10)').bind(player).run();
      return json({ id, score: r.score, country: cc, place: n + 1 });
    }
    return json({ error: 'path' }, 404);
  } catch (e) { console.error(e.stack || e); return json({ error: 'server' }, 500); }
} };
