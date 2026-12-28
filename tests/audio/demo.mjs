// The sound demo: one uncut drive of the real car on the real road, driven by a synthetic player, through the shipping DSP.
//   node tests/audio/demo.mjs --scout            looks for a stretch with a straight, a long bend and a barrier -> prints the best starts
//   node tests/audio/demo.mjs out.wav 18657 19137   start, pull through the gears, long slide, lift-off, hit, cruise (45 s)
import { road, PEOPLE, Player, suitable } from '../physics/players.mjs';
import { Car } from '../../src/physics.js';
const none = () => ({ left: false, right: false, up: false, down: false, hand: false }), T = 46, SIDE = +(process.env.SIDE || 1), LAUNCH = 2.4;
export function drive(s0, bend, each) {
  const car = new Car(road), S = car.state; car.reset(s0, { speed: 0 }); const N = new Player(car, { ...PEOPLE.normal, lat: 7.8, vmax: 60 }, 3), D = new Player(car, PEOPLE.drifter, 3), C = new Player(car, { ...PEOPLE.normal, vmax: 27 }, 3);
  let ph = 'idle', t0 = 0, slideT = 0, duty = 0; const log = { full: 0, slide: 0, hit: 0, early: 0, vHit: 0, marks: {} };
  for (let i = 0; i < T * 60; i++) {
    const t = i / 60, to = bend.s - S.s; let k = none(); const go = p => { ph = p; t0 = t; log.marks[p] = +t.toFixed(1); };
    const n = N.keys(), d = ph === 'slide' || ph === 'pull' ? D.keys() : none(), c = C.keys(), sl = Math.abs(S.slip) > 0.2 && S.speed > 6;
    if (ph === 'idle') { if (t > LAUNCH) go('pull'); }
    else if (ph === 'pull') { const stop = (S.speed ** 2 - 21 ** 2) / (2 * 7.5); k = { ...n, up: to > stop + 14, down: to < stop + 8 && S.speed > 21, hand: false }; if (S.throttle > 0.9) log.full += 1 / 60; if (to < 0.55 * S.speed + 3) go('slide'); }
    else if (ph === 'slide') { k = d; if (sl) { log.slide += 1 / 60; slideT = t; } if ((t - t0 > 3 && t - slideT > 0.5) || t - t0 > 11) go('lift'); }
    else if (ph === 'lift') { k = { ...n, up: t - t0 > 0.15 && t - t0 < 1.5, down: false }; if (t - t0 > 3) go('hit'); }
    else if (ph === 'hit') { const out = SIDE * (S.d >= 0 ? 1 : -1); k = { ...none(), right: out > 0, left: out < 0, up: S.speed < 14 }; if (log.vHit || t - t0 > 3) go('cruise'); }
    else { duty += Math.max(0, Math.min(0.34, 0.10 + (22 - S.speed) * 0.06)); const on = duty >= 1; if (on) duty -= 1; k = { ...c, up: on, down: false }; } // a calm foot
    car.step(1 / 60, k); const imp = car.takeImpacts('demo');
    for (const m of imp) if (m.kind !== 'scrape') { if (ph === 'hit' || ph === 'cruise') { if (m.power > log.vHit) { log.vHit = m.power; log.kind = m.kind; } log.hit++; } else log.early++; }
    each?.(S, imp, t, ph, i);
  }
  log.end = S.speed; return log;
}
if (process.argv.includes('--scout')) {
  const R = []; for (const b of suitable) for (const X of [260, 330, 400, 480]) { const s0 = b.s - X; if (s0 < 5) continue; const l = drive(s0, b); if (l.early) continue; const m = l.marks; R.push({ s0: Math.round(s0), bend: Math.round(b.s), full: +l.full.toFixed(1), slide: +l.slide.toFixed(1), hits: l.hit, power: +l.vHit.toFixed(2), kind: l.kind, pull: m.slide - m.pull, cruise: m.cruise, end: Math.round(l.end * 3.6), score: Math.min(l.full, 7) + 1.2 * Math.min(l.slide, 8) + (l.vHit > 0.25 && l.vHit < 0.8 ? 3 : 0) - (m.cruise > 37 || !m.cruise ? 6 : 0) }); }
  R.sort((a, b) => b.score - a.score); console.table(R.slice(0, 14));
} else {
  const { SoundCore } = await import('../../src/audio-worklet.js'), { Telemetry } = await import('../../src/audio.js'), { loadBank, wav } = await import('./render.mjs');
  const [out, a, b] = process.argv.slice(2), bend = suitable.find(q => Math.abs(q.s - (+b || 0)) < 3), SR = 48000, F = SR / 60, n = T * SR, L = new Float32Array(n), R = new Float32Array(n), core = new SoundCore(SR), tm = new Telemetry(), bank = loadBank(); core.loadBank(bank.d, SR, bank.clips);
  let wipe = 0; const l = new Float32Array(F), r = new Float32Array(F);
  const log = drive(+a, bend, (S, impacts, t, ph, i) => {
    wipe = t % 1.9 / 1.4; const u = wipe > 1 ? 0 : wipe < 0.48 ? wipe / 0.48 : 1 - (wipe - 0.48) / 0.52, m = tm.pack(S, 1 / 60, { impacts, wiper: t < 2 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * u), rain: 0.7, view: 'driver' });
    if (i < 20) core.eng.run = core.eng.lvl = 0; else if (i === 20) core.event({ type: 'start' });
    core.set(m.p); if (m.e) for (const e of m.e) core.event(e); core.render(l, r); L.set(l, i * F); R.set(r, i * F);
    if (i % 60 === 0 || impacts.some(m => m.kind !== 'scrape')) console.log(t.toFixed(0).padStart(3), ph.padEnd(7), 'rpm', S.rpm.toFixed(0).padStart(5), 'gear', S.gear, 'km/h', (S.speed * 3.6).toFixed(0).padStart(4), 'thr', S.throttle.toFixed(2), 'slip', S.slip.toFixed(2).padStart(5), 'boost', S.boost.toFixed(2), impacts.map(m => m.kind + ' ' + m.power.toFixed(2)).join(', '));
  });
  for (let i = 0; i < SR * 0.05; i++) { L[i] *= i / (SR * 0.05); R[i] *= i / (SR * 0.05); } for (let i = 0, k = SR * 1.6; i < k; i++) { const g = 0.5 - 0.5 * Math.cos(Math.PI * i / k); L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
  wav(out, L, R); console.log(JSON.stringify(log));
}
