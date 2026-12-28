// Records telemetry of the real car on the real road for the sound tests, so a sound change is judged on the same drive.
//   node tests/audio/trace.mjs      -> tests/audio/traces/{pull,drive,drift}.json   (re-run only when the physics changed a lot)
import fs from 'node:fs';
import { road, PEOPLE, Player, suitable } from '../physics/players.mjs';
const { Car } = await import(process.env.PHYS || '../../src/physics.js');
export const KINDS = ['asphalt', 'paint', 'gravel', 'grass', 'rock'];
const r = (v, k) => Math.round(v * k) / k;
const frame = S => [r(S.rpm, 1), r(S.throttle, 100), r(S.load, 100), r(S.overrun || 0, 100), r(S.boost, 100), S.gear, +S.shifting, +S.limiter, r(S.speed, 100), r(S.slip, 100),
  S.blowoff.n, r(S.blowoff.power, 100), S.shift.n, +S.shift.up, r(S.shift.power, 100), ...S.wheels.flatMap(w => [r(w.slipSpeed, 10), r(w.load, 0.1), KINDS.indexOf(w.kind), r(w.water, 10), r(w.hydro, 20), r(w.susp, 1e4), r(w.slipAngle, 100)])];
export function unpack(a, i, t) {
  const W = []; for (let k = 0; k < 4; k++) { const o = 15 + k * 7; W.push({ slipSpeed: a[o], load: a[o + 1], kind: KINDS[a[o + 2]], water: a[o + 3], hydro: a[o + 4], susp: a[o + 5], slipAngle: a[o + 6] }); }
  return { t, rpm: a[0], throttle: a[1], load: a[2], overrun: a[3], boost: a[4], gear: a[5], shifting: !!a[6], limiter: !!a[7], speed: a[8], slip: a[9], blowoff: { n: a[10], power: a[11], t: 0 }, shift: { n: a[12], up: !!a[13], power: a[14], t: 0 }, wheels: W, impacts: [] };
}
function record(name, T, s0, keys, speed = 0) {
  const car = new Car(road); car.reset(s0, { speed }); const f = [], imp = []; let mx = 0, dr = 0;
  for (let i = 0; i < T * 60; i++) { car.step(1 / 60, keys(car, i / 60)); const S = car.state; f.push(frame(S)); for (const m of car.takeImpacts('snd')) imp.push([i, r(m.power, 100), m.side, m.kind]); mx = Math.max(mx, S.speed); dr += Math.abs(S.slip) > 0.2 ? 1 / 60 : 0; }
  fs.writeFileSync(new URL(`./traces/${name}.json`, import.meta.url), JSON.stringify({ fps: 60, f, imp }));
  console.log(name, 'top', (mx * 3.6).toFixed(0), 'km/h, drifting', dr.toFixed(1), 's, impacts', imp.length, 'water avg', (f.reduce((a, x) => a + x[18], 0) / f.length).toFixed(2));
}
if (process.argv[1].endsWith('trace.mjs')) {
  // longest straight for the pull
  let best = 0, bs = 0; for (let s = 0; s < road.length; s += 20) { let L = 0; while (L < 900 && Math.abs(road.sample(s + L, {}).curvature) < 1 / 260) L += 10; if (L > best) { best = L; bs = s; } }
  let P; const as = p => (car, t) => { if (!t) { P = new Player(car, PEOPLE[p], 3); } return P.keys(); };
  record('pull', 14, bs, (car, t) => { const k = as('normal')(car, t); return t > 1 && t < 11 ? { ...k, up: true, down: false } : t < 1 ? { left: false, right: false, up: false, down: false, hand: false } : { ...k, up: false, down: false }; }, 0);
  record('drive', 45, 300, as('normal'), 14);
  record('drift', 40, suitable[2].s - 120, as('drifter'), 12);
}
