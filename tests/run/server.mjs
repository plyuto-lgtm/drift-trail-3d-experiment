// The records server: which laps it takes and how it cleans a name. The rest runs in the website's worker.
import { check, cleanName } from '../../server/laps.js'; import { score } from '../../src/run.js';
let bad = 0; const ok = (what, v) => { console.log((v ? 'ok   ' : 'FAIL ') + what); if (!v) bad++; }, lap = (o, age = 700) => check({ time: 600, drift: 5000, drifts: 9, ...o }, age);
ok('a true lap, the same score as in the game', lap({})?.score === score(5000, 600).total); ok('faster than the clock', !lap({}, 500)); ok('faster than the car', !lap({ time: 200 }));
ok('impossible points', !lap({ drift: 59000 }) && !lap({ drift: -1 }) && !lap({ drift: 1.5 }) && !lap({ drift: '5' }) && !lap({ time: NaN })); ok('nothing', !check(null, 700));
ok('names', cleanName(' <b>Олександр</b>') === 'bОлександрb' && cleanName(7) === '' && [...cleanName('W'.repeat(50))].length === 12); 
const { default: server } = await import('../../server/index.js'), env = { ASSETS: { fetch: async () => new Response('page') }, LAPS: { idFromName: n => n, get: () => ({ fetch: async r => new Response(r.headers.get('X-Country')) }) } };
const ask = async (path, country, o) => { const r = new Request('https://lab.plyuto.design' + path, o); Object.defineProperty(r, 'cf', { value: { country } }); const a = await server.fetch(r, env); return [a.status, await a.text(), a.headers.get('location')]; };
for (const c of ['RU', 'BY', 'IR']) ok(c + ': closed, page and records', (await ask('/sundown-slide', c))[0] === 451 && (await ask('/sundown-slide/api', c))[0] === 451);
ok('everybody else: open', (await ask('/sundown-slide', 'PT'))[1] === 'page' && (await ask('/sundown-slide/api', 'PT'))[1] === 'PT'); ok('the short address leads to the game', (await ask('/', 'PT'))[2] === 'https://lab.plyuto.design/sundown-slide'); ok('a lap from another site', (await ask('/sundown-slide/api', 'PT', { method: 'POST', body: '{}', headers: { origin: 'https://x.example' } }))[0] === 403);
console.log(bad ? 'server: failed' : 'server: all checks passed'); process.exit(bad ? 1 : 0);
