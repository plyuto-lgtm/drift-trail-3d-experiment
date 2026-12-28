// The whole lap on arrow keys, once in every mode of the menu: somebody who only taps (sees everything 0.2 to 0.3 s late, whole presses of 0.09 to 0.24 s and longer, no analogue input),
// with the weather of the game. How often is he off the road, how far does the tail come out, how much work are the hands?
//   node lap.mjs [who,...] [seeds] [mode,...] [km]     PHYS=/path/physics.js compares another car model
import { road, wx, Player, PEOPLE } from './players.mjs'; const { Car } = await import(process.env.PHYS || '../../src/physics.js');
import { MODES, AIDS } from '../../src/ui.js'; const D = 57.2958, L = road.length, A = {}, f = (v, n = 1) => +(+v).toFixed(n);
export const aidsOf = m => Object.fromEntries(AIDS.map((k, i) => [k, MODES[m][i]]));
const straight = (() => { const N = Math.ceil(L / 5), a = new Uint8Array(N); for (let i = 0; i < N; i++) { let k = 0; for (let s = -10; s <= 40; s += 10) k = Math.max(k, Math.abs(road.sample(i * 5 + s, A).curvature)); a[i] = k < 1 / 600 ? 1 : 0; } return s => a[Math.floor(s / 5) % N]; })();
export function lap(mode, { who = 'casual', seed = 1, km = L / 1000, s0 = 60, tune = {}, person = {}, aids = aidsOf(mode), rain = 'road', log = 0 } = {}) {
  const c = new Car(road, { aids, tune }), S = c.state, p = new Player(c, { ...PEOPLE[who], ...person }, seed), dt = p.dt = 1 / 60; c.reset(s0);
  const r = { mode, km: 0, t: 0, verge: 0, off: 0, offT: 0, slip: 0, at: 0, slide: 0, taps: 0, rev: 0, sway: 0, hits: 0, scrapes: 0, spins: 0, rec: 0, points: 0, L: [] }; let pk = 0, on = false, out = false, sp = false, rc = false, n = 0, md = 0, sw = 0, last = 0, wet = 0, touch = -9; const slips = [];
  while (S.distance < km * 1000 && r.t < km * 200) { const k = p.keys(), u = k.left - k.right; if (u && u !== pk) { r.taps++; if (last && u !== last) r.rev++; last = u; } pk = u;
    c.rain = rain === 'road' ? wx.at(S.s) : rain; c.step(dt, k); r.t += dt; const a = Math.abs(S.slip) * D, q = road.sample(S.s, A), w = Math.abs(S.d) - (S.d < 0 ? q.wl : q.wr);
    if (w > -.9) { if (!on) r.verge++; on = true; } else if (w < -1.1) on = false; // two wheels over the edge of the tarmac
    if (w > 0) { r.offT += dt; if (!out) { r.off++; if (log) r.L.push(`off s${S.s | 0} d${f(S.d)} v${f(S.speed * 3.6, 0)} R${f(1 / q.curvature, 0)} slip ${f(S.slip * D)}`); } out = true; } else if (w < -.6) out = false; // the middle of the car over it
    for (const i of c.takeImpacts('lap')) if (i.kind === 'scrape') r.scrapes++; else if (i.kind !== 'ground') { r.hits++; touch = r.t; if (log) r.L.push(`hit s${S.s | 0} ${i.side} ${f(i.speed)} v${f(S.speed * 3.6, 0)}`); }
    if (S.recovering > 0) { if (!rc) r.rec++; rc = true; touch = r.t; } else rc = false; if (a > 90 && S.speed > 3) { if (!sp) r.spins++; sp = true; } else if (a < 40) sp = false;
    if (S.speed > 5 && r.t - touch > 1.5) { slips.push(a); if (a > r.slip) { r.slip = a; r.at = S.s; } } if (a > 12 && S.speed > 5) r.slide += dt; if (S.drift.active) r.points = Math.max(r.points, 1);
    if (straight(S.s) && S.speed > 8) { md += (S.d - md) * dt / 2; sw += (S.d - md) ** 2; n++; } else md = S.d; }
  slips.sort((x, y) => x - y); r.p99 = slips[Math.floor(slips.length * .99)]; r.km = S.distance / 1000; r.sway = Math.sqrt(sw / Math.max(1, n)); r.drift = S.drift.total; r.row = { 'lap s': f(r.t, 0), 'km/h': f(r.km / r.t * 3600, 0), 'wheels off': r.verge, 'off road': r.off, 'off s': f(r.offT), 'max slip': f(r.slip), 'at s': f(r.at, 0), '99 % slip': f(r.p99), taps: r.taps, 'left-right': r.rev, 'sway m': f(r.sway, 2), hits: r.hits, scrapes: r.scrapes, spins: r.spins, 'put back': r.rec, 'drift pts': f(r.drift, 0) }; return r;
}
if (process.argv[1]?.endsWith('lap.mjs')) { const [, , who = 'casual', seeds = 1, modes = Object.keys(MODES).join(','), km = L / 1000] = process.argv, T = {}; for (const w of who.split(',')) for (const m of modes.split(',')) for (let i = 1; i <= +seeds; i++) { const r = lap(m, { who: w, seed: i, km: +km, log: +process.env.LOG || 0, tune: JSON.parse(process.env.TUNE || '{}') }); T[`${w} ${m} ${i}`] = r.row; if (process.env.LOG) console.log(r.L.join('\n')); } console.table(T); }
