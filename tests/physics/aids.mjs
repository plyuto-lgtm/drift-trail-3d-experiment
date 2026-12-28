// Driving help on and off. Off must be exactly nothing; every combination must drive; and what does each one do for three kinds of people?
//   node aids.mjs            proofs, short     node aids.mjs loop [who]     all 32 combinations round the whole 30 km loop
//   node aids.mjs table [km per run] [runs] [who,...]     contacts, spins and speed per 10 km with the weather of the game
import { Pad } from './mockroad.mjs'; import { Arc } from './feel.mjs'; import { Player, PEOPLE, road, run, team } from './players.mjs';
import { Car } from '../../src/physics.js';
export const KEYS = ['steer', 'speed', 'drift', 'abs', 'tc'], ON = { steer: true, speed: true, drift: true, abs: true, tc: true }, OFF = { steer: false, speed: false, drift: false, abs: false, tc: false };
const f = (v, n = 2) => (+v).toFixed(n), D = 57.2958, name = a => KEYS.filter(k => a[k]).join('+') || 'none';
export const COMBOS = Array.from({ length: 32 }, (_, i) => Object.fromEntries(KEYS.map((k, j) => [k, !!(i >> j & 1)])));

// largest thing each aid gave in any single 1 ms step of a drive on the real road
export function given(aids, who = 'reckless', km = 3, s0 = 1500, rain = 1) {
  const c = new Car(road, { aids }), p = new Player(c, PEOPLE[who], 3), m = { path: 0, turn: 0, side: 0, slow: 0, grip: 0, gas: 0, brake: 0, slide: 0, abs: 0, hand: 0 }, S = c.state; c.reset(s0); c.rain = rain; p.dt = 1 / 60;
  const step = c.fixed.bind(c); c.fixed = (H, k) => { step(H, k); if (c.recov) return; for (const q in c.aid) m[q] = Math.max(m[q], Math.abs(c.aid[q])); m.slide = Math.max(m.slide, c.dr); m.hand = Math.max(m.hand, 1 - c.hk); m.abs = Math.max(m.abs, ...c.w.map(w => 1 - w.abs)); };
  while (S.distance < km * 1000 && S.t < km * 200) { const k = p.keys(); c.step(1 / 60, k); if (S.crashed) break; } return m;
}
// a flat pad that may lie: bends that are not there, rails that stay 3.4 m beside the car, so close that every help reacts and never touched. Only what the car KNOWS changes, not one bit of the ground
class Liar extends Pad { constructor(lie) { super(0.3, 0); this.lie = lie; } sample(s, o) { super.sample(s, o); if (this.lie) { o.curvature = 0.02 * Math.sin(s / 23); const d = this.car?.fr.d || 0; o.left.d = -Math.abs(3.4 - d); o.left.type = 'rail'; o.right.d = Math.abs(3.4 + d); o.right.type = 'rail'; } return o; } }
export function blind(aids, hand = true) { const [a, b] = [false, true].map(l => { const P = new Liar(l), c = P.car = new Car(P, { aids, tune: { rescue: 1e9, rescueStuck: 1e9 } }); /* being put back on the road is a rule of the game and may read it */ c.reset(0, { speed: 19, d: 0 }); return c; }); let e = 0, wide = 0;
  for (let i = 0; i < 60 * 14; i++) { const t = i / 60, u = t % 2.8, k = { up: t % 1.7 < 0.8, down: t % 5 > 4.6, left: u > .5 && u < .72, right: u > 1.7 && u < 1.92, hand: hand && t % 7 > 6.7 }; a.step(1 / 60, k); b.step(1 / 60, k); e = Math.max(e, Math.abs(a.px - b.px), Math.abs(a.pz - b.pz), Math.abs(a.wy - b.wy), Math.abs(a.del - b.del), Math.abs(a.thr - b.thr), Math.abs(a.brk - b.brk)); wide = Math.max(wide, Math.abs(a.state.d)); } return { e, wide }; }
// everything switched every 1.5 s while cornering with a held key: the hardest change of sideways acceleration and yaw between two frames
const S0 = c => c.state.d > -0.3; // taps along the middle of a long bend
export function jolt(sw) { const c = new Car(new Arc(60, 0.3, 12)); c.reset(0, { speed: 17, d: 0 }); let a = 0, r = 0, pa = 0, pr = 0; for (let i = 0; i < 60 * 9; i++) { if (sw && i % 90 === 60) for (const k of KEYS) c.aids[k] = !c.aids[k]; const S = c.step(1 / 60, { left: S0(c), up: c.state.speed < 17 }); if (i > 55) { a = Math.max(a, Math.abs(S.alat - pa)); r = Math.max(r, Math.abs(S.yawRate - pr)); } pa = S.alat; pr = S.yawRate; } return { a, r: r * D }; }

export function proofs(ok) {
  const on = given(ON), who = { steer: ['path'], speed: ['slow', 'grip', 'brake'], drift: ['slide', 'hand'], abs: ['abs'] }, show = m => Object.entries(m).map(([k, v]) => `${k} ${f(v, v > 9 ? 0 : 3)}`).join(', ');
  ok('all on: every aid gives something', ['path', 'turn', 'side', 'slow', 'grip', 'gas', 'brake', 'slide', 'abs'].every(k => on[k] > 0), show(on));
  for (const k in who) { const m = given({ ...ON, [k]: false }); ok(`${k} off: its share is exactly 0`, who[k].every(q => m[q] === 0), who[k].map(q => `${q} ${m[q]} (on: ${f(on[q], 3)})`).join(', ')); }
  const sd = given({ ...ON, steer: false, drift: false, tc: false }), td = given({ ...ON, tc: false, drift: false, speed: false }), no = given(OFF), left = Object.entries(no).filter(([, v]) => v !== 0);
  ok('steer, drift and traction off: no hidden turning, no hidden push', sd.turn === 0 && sd.side === 0, `turn ${sd.turn} Nm (on: ${f(on.turn, 0)}), side ${sd.side} N (on: ${f(on.side, 0)})`); ok('tc, drift and speed off: the gas is never held back', td.gas === 0, `gas ${td.gas} (on: ${f(on.gas)})`);
  ok('all off: nothing given in any step of 3 km', !left.length, left.length ? show(Object.fromEntries(left)) : 'path, turn, side, slow, grip, gas, brake, slide, abs, hand all 0');
  const a = blind(OFF), b = blind(ON), c = blind({ ...OFF, abs: true, tc: true }); ok('a road that lies about bends and rails: the bare car does not notice', a.e === 0 && c.e === 0 && b.e > 0.1, `difference off ${a.e}, with abs and tc ${c.e}, all on ${f(b.e)}, stays within ${f(a.wide, 1)} m`);
  const j = jolt(true), q = jolt(false); ok('switched in a bend: no jolt', j.a < 0.8 && j.r < 6, `between two frames ${f(j.a)} m/s2 and ${f(j.r)} deg/s (untouched ${f(q.a)}, ${f(q.r)})`);
}
export function combos(ok, km = 1, who = 'normal,clumsy,skilled'.split(','), log) { let nan = 0, stop = [], v = [], t0 = performance.now(); COMBOS.forEach((a, i) => { const p = who[i % who.length], r = run(p, { s0: 60 + i * 937 % road.length, km, seed: i + 1, aids: a, rain: 'road' }); nan += r.nan; if (r.km < km * 0.98) stop.push(name(a)); v.push(r.kmh); if (log) console.log(name(a).padEnd(26), p.padEnd(8), `${f(r.km, 1)} km ${f(r.kmh, 0)} km/h, hits ${r.hits}, spins ${r.spins}, put back ${r.rec}${r.nan ? ' NaN' : ''}`); });
  ok(`32 combinations, ${km} km each`, !nan && !stop.length, `not a number ${nan}, not finished ${stop.join(' ') || 0}, ${f(Math.min(...v), 0)} to ${f(Math.max(...v), 0)} km/h, ${f((performance.now() - t0) / 1000, 0)} s`); }
export function table(km = 10, runs = 3, who = ['clumsy', 'normal', 'skilled']) { const T = {}; for (const n of who) for (const [l, a] of [['all on', {}], ...KEYS.map(k => [k + ' off', { [k]: false }]), ['all off', OFF]]) { const r = team(n, km, runs, {}, 0, 1 / 60, 0, { aids: { ...ON, ...a }, rain: 'road' }), q = v => +f(v / r.km * 10, 1); T[`${n}, ${l}`] = { 'km/h': +f(r.avg, 0), contacts: q(r.hits), 'hard hits': q(r.hard), spins: q(r.spins), 'put back': q(r.rec), wrecks: q(r.wreck), 'off road %': +f(100 * r.off / r.t, 1) }; } return T; }

if (process.argv[1]?.endsWith('aids.mjs')) { let bad = 0; const ok = (n, c, i) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + '  ' + i); }, [, , what, a, b, c] = process.argv;
  if (what === 'table') console.table(table(+a || 10, +b || 3, c?.split(','))); else if (what === 'loop') combos(ok, road.length / 1000, a?.split(','), 1); else { proofs(ok); combos(ok); } process.exitCode = bad ? 1 : 0; }
