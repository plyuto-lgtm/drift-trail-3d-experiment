// Every tight bend of the real route, taken slowly by a normal player who then does one simple thing in it: does the car get round, does it touch, does it slide when asked?
//   node hairpins.mjs [log]     PHYS=/path/physics.js compares another car model
import { road, bends, Player, PEOPLE } from './players.mjs';
const { Car } = await import(process.env.PHYS || '../../src/physics.js');
const D = 57.2958, dt = 1 / 60, f = (v, n = 1) => (+v).toFixed(n);
export const tight = bends.filter(b => b.Rm < 34 && Math.abs(b.th) > 0.9 || b.R < 20);
// what the keys do from the start of the bend: t = seconds since, i = keys into the bend, S = car state, b = bend, left = metres to the end
const into = (k, b) => { k.left = b.side > 0; k.right = b.side < 0; }, away = (k, b) => { k.left = b.side < 0; k.right = b.side > 0; };
export const WAYS = {
  'normal driving': null,
  'hold arrow + Up': (k, t, S, b) => { into(k, b); k.up = true; },
  'arrow taps, coasting': (k, t, S, b) => { if ((t * 2) % 1 < .6) into(k, b); k.up = S.speed < 5; },
  'Space .3 s, hold both': (k, t, S, b) => { into(k, b); k.hand = t < .3; k.up = t > .3; },
  'Space .6 s, hold both': (k, t, S, b) => { into(k, b); k.hand = t < .6; k.up = t > .6; },
  'Space 1.2 s, hold both': (k, t, S, b) => { into(k, b); k.hand = t < 1.2; k.up = t > 1.2; },
  'Space .4 s, steer angle': (k, t, S, b) => { const a = S.slip * b.side * D; k.hand = t < .4; k.up = t > .4; if (a < 28 || t < .5) into(k, b); else if (a > 40) away(k, b); },
};
export function through(b, v0, way, tune, log) {
  const car = new Car(road, { tune }), S = car.state, L = road.length, p = new Player(car, { ...PEOPLE.normal, vmax: v0 }, b.s | 0); p.dt = dt; const s0 = (b.s - 25 + L) % L; car.reset(s0, { speed: v0, d: 1.2 });
  let t = 0, tb = -1, inner = 0, outer = 0, vm = 99, hold = 0, best = 0, pk = 0, wrong = 0, rec = 0, h = []; const end = b.s + b.len;
  while (t < 35) { let k = p.keys(); const on = S.s > b.s - .3 * S.speed && S.s < end - 4 && b.s > 30; if (on && way) { if (tb < 0) tb = t; k = p.k; k.left = k.right = k.up = k.down = k.hand = false; way(k, t - tb, S, b); }
    car.step(dt, k); t += dt; const a = S.slip * b.side * D; if (S.s > b.s && S.s < end) { vm = Math.min(vm, S.speed); hold = a > 14 && S.speed > 2.5 ? hold + dt : 0; best = Math.max(best, hold); pk = Math.max(pk, Math.abs(a)); }
    if (S.recovering) rec = 1; for (const i of car.takeImpacts('t')) if (i.kind !== 'ground' && i.kind !== 'scrape') { if (S.d * b.side < 0) inner++; else outer++; if (log) h.push(`${i.side} ${f(i.speed)} m/s @${f(S.s - b.s, 0)}/${f(b.len, 0)} v${f(S.speed * 3.6, 0)} d${f(S.d)} b${f(a, 0)}`); }
    if (S.s > end + 15 && S.s < end + 200) break; }
  return { t, inner, outer, vm: vm * 3.6, best, pk, rec, h, late: t >= 35 }; }
export function table(tune, log) { const out = {}; for (const [n, w] of Object.entries(WAYS)) for (const v of [20, 30, 42]) { const R = tight.map(b => [b, through(b, v / 3.6, w, tune, log)]), m = q => R.reduce((a, r) => a + q(r[1]), 0) / R.length;
    out[`${n}, ${v} km/h`] = { 'touch inside %': +f(100 * m(r => r.inner > 0), 0), 'outside %': +f(100 * m(r => r.outer > 0), 0), 'put back %': +f(100 * m(r => r.rec), 0), 'not round %': +f(100 * m(r => r.late), 0), 'slowest km/h': +f(m(r => r.vm)), 'slide s': +f(m(r => r.best)), 'peak deg': +f(m(r => r.pk), 0), 'seconds': +f(m(r => r.t)) };
    if (log) for (const [b, r] of R) if (r.h.length || r.late) console.log(n, v, `s${b.s} R${f(b.R, 0)}/${f(b.Rm, 0)} ${f(Math.abs(b.th) * D, 0)}deg`, r.late ? 'LATE' : '', r.h.slice(0, 3).join(' | ')); } return out; }
if (process.argv[1]?.endsWith('hairpins.mjs')) { console.log(`${tight.length} tight bends:`, tight.map(b => `${b.s}:R${f(b.R, 0)}/${f(b.Rm, 0)}x${f(Math.abs(b.th) * D, 0)}`).join(' ')); const L = +(process.argv[2] || 0), T = JSON.parse(process.argv[3] || '{}'); console.table(table(T, L)); }
