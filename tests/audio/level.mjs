// Measures how loud the bare gas model is over engine speed and load (engine alone, through the cabin, before compressor and limiter)
// and writes the corrections LV into src/audio-worklet.js, so that the loudness follows the curves below while the timbre stays that of the model.
//   node tests/audio/level.mjs          measure and write      node tests/audio/level.mjs --show     only show what comes out now
import fs from 'node:fs'; import { SoundCore, MIX, LR, LV } from '../../src/audio-worklet.js'; import { render, car } from './render.mjs';
//               idle 1000  1500  2000  2500  3000  3750  4500  5250  6000  6750  7400     LUFS of the engine alone
const GOAL = {
  full:  [-29.5, -22.0, -20.0, -19.0, -18.2, -17.5, -16.6, -15.7, -14.9, -14.2, -13.6, -13.2],
  half:  [-29.5, -25.0, -24.0, -23.2, -22.5, -21.8, -20.8, -19.9, -19.0, -18.2, -17.5, -17.0],
  light: [-29.5, -28.5, -27.8, -27.2, -26.6, -26.0, -25.2, -24.4, -23.6, -22.8, -22.1, -21.6],
  over:  [-29.5, -30.0, -30.5, -30.8, -30.8, -30.6, -30.9, -31.0, -30.8, -30.4, -29.9, -29.4] };
const CASE = { full: [1, 1, 1, 0], half: [.45, .45, .35, 0], light: [.16, .14, .05, 0], over: [0, 0, 0, 1] };
const bq = (x, b0, b1, b2, a1, a2) => { let z1 = 0, z2 = 0; return x.map(v => { const y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; return y; }); };
export const lufs = o => { let e = 0; for (const x of [o.L, o.R]) { const y = bq(bq(Array.from(x), 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621); for (const v of y) e += v * v / o.L.length; } return -0.691 + 10 * Math.log10(e); };
export const SOLO = { road: 0, roadRec: 0, hiss: 0, wetHiss: 0, wind: 0, rain: 0, ticks: 0, wiper: 0, spray: 0, storm: 0, squeal: 0, scrub: 0, body: 0 };
if (process.argv[1].endsWith('level.mjs')) {
  Object.assign(MIX, SOLO, { pops: 0, burble: 0, bov: 0, comp: 0, ceiling: 50 }); const show = process.argv.includes('--show'); if (!show) for (const c in LV) LV[c] = null;
  const res = {}; console.log('rpm    ' + LR.map(r => String(r).padStart(6)).join(''));
  for (const c in CASE) {
    const [t, l, b, o] = CASE[c]; const y = LR.map((r, i) => { const a = i ? (LR[i - 1] + r) / 2 : r, z = i && i < LR.length - 1 ? (LR[i + 1] + r) / 2 : r; // a slow sweep over the whole cell: single resonances stay what they are
      const x = render(3, s => { const rpm = a + (z - a) * Math.max(0, (s - 1) / 2), id = r === 750; return [car({ rpm, throttle: id ? 0 : t, load: id ? 0 : l, boost: b * Math.min(1, Math.max(0, (rpm - 1000) / 900)), overrun: rpm < 1300 ? 0 : o, gear: 3, speed: .5 }), { rain: 0, wiper: 0 }]; }); return lufs({ L: x.L.slice(48000), R: x.R.slice(48000) }); });
    console.log(c.padEnd(7) + y.map(v => v.toFixed(1).padStart(6)).join('')); res[c] = y.map((v, i) => +(GOAL[c][i] - v).toFixed(1));
  }
  if (!show) { const f = new URL('../../src/audio-worklet.js', import.meta.url), s = fs.readFileSync(f, 'utf8'), q = s.replace(/^export const LR = .*$/m, `export const LR = [${LR.join(', ')}], LV = { ${Object.keys(res).map(c => `${c}: [${res[c].join(', ')}]`).join(', ')} };`); if (q === s && !s.includes('LV = { full: [')) throw new Error('LV not found'); fs.writeFileSync(f, q); console.log('written'); }
}
