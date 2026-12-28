// straight-line, braking and skidpad figures against the real car
import { Car } from '../../src/physics.js';
import { Pad } from './mockroad.mjs';
const K = (o = {}) => ({ left: false, right: false, up: false, down: false, hand: false, ...o }), dt = 1 / 120;
export function accel(water) { const c = new Car(new Pad(water)); for (let i = 0; i < 60; i++) c.step(dt, K()); const t0 = c.state.t; let t100 = 0, t200 = 0, sh = [], g = 1;
  while (c.state.t - t0 < 30) { c.step(dt, K({ up: 1 })); const S = c.state; if (S.gear !== g) { sh.push(`${g}>${S.gear}@${(S.speed * 3.6) | 0}`); g = S.gear; } if (!t100 && S.speed > 27.78) t100 = S.t - t0; if (!t200 && S.speed > 55.55) { t200 = S.t - t0; break; } } return { t100, t200, sh: sh.join(' '), d: c.state.d }; }
export function brake(water) { const c = new Car(new Pad(water)); c.reset(0, { speed: 28.5 }); while (c.state.speed > 27.78) c.step(dt, K({})); const d0 = c.state.distance; let t = 0; while (c.state.speed > 0.05 && t < 10) { c.step(dt, K({ down: 1 })); t += dt; if (c.gear < 0) break; } return { dist: c.state.distance - d0, yaw: c.state.yaw }; }
export function skid(water, v) { // hold left at constant speed, mean lateral g
  const c = new Car(new Pad(water)); c.reset(0, { speed: v }); let a = 0, n = 0, bm = 0;
  for (let i = 0; i < 120 * 6; i++) { const S = c.step(dt, K({ left: 1, up: c.state.speed < v })); if (i > 240) { a += Math.hypot(S.vx * 0 + S.alat, 0); n++; bm = Math.max(bm, Math.abs(S.slip)); } }
  return { g: a / n / 9.81, v: c.state.speed, beta: bm * 57.3 }; }
if (process.argv[1].endsWith('perf.mjs')) {
  const r = (o) => JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v);
  console.log('accel dry', r(accel(0)), '\naccel wet', r(accel(0.3)), '\nbrake dry', r(brake(0)), 'wet', r(brake(0.3)));
  for (const v of [12, 20, 28]) console.log('skid', v, 'dry', r(skid(0, v)), 'wet', r(skid(0.3, v)));
  // rest and idle
  const c = new Car(new Pad(0)); for (let i = 0; i < 360; i++) c.step(dt, K()); const S = c.state; console.log('rest', r({ v: S.speed, y: S.y, p: S.pitch, rpm: S.rpm, loads: S.wheels.map(w => w.load | 0) }));
}
