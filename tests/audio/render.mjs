// Offline render of the shipping DSP through the shipping telemetry path.
//   node tests/audio/render.mjs [outDir] [--src dir with audio.js + audio-worklet.js] [--only a,b] [--view bonnet]
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
import { unpack } from './trace.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, root = new URL('../../', import.meta.url).pathname;
const SR = 48000, FPS = 60, src = path.resolve(arg('src', root + 'src')), out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/ll-audio', only = arg('only', '').split(',').filter(Boolean);
const { SoundCore } = await import(pathToFileURL(src + '/audio-worklet.js')), { Telemetry } = await import(pathToFileURL(src + '/audio.js'));
export const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t)), smooth = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const wheel = o => ({ water: 0.45, hydro: 0, load: 4000, slipSpeed: 0.2, kind: 'asphalt', susp: 0, slipAngle: 0, ...o });
export const car = (o, w = {}) => ({ rpm: 750, throttle: 0, load: 0, overrun: 0, boost: 0, limiter: false, shifting: false, gear: 1, speed: 0, slip: 0, blowoff: { n: 0, power: 0 }, shift: { n: 0, up: true, power: 0 }, ...o, wheels: [0, 1, 2, 3].map(i => wheel(typeof w === 'function' ? w(i) : w)) });
const wipe = t => { const x = (t % 1.9) / 1.4; if (x > 1) return 0; const u = x < 0.48 ? x / 0.48 : 1 - (x - 0.48) / 0.52; return 0.5 - 0.5 * Math.cos(Math.PI * u); };
// full throttle through the gears: 4.8, 2.6, 1.7, 1.28 : 1, like the real box
const G = [[1.2, 3.0], [3.0, 5.6], [5.6, 9.4], [9.4, 14]], R0 = [2300, 4000, 4750, 5450], ratio = [4.806, 2.593, 1.701, 1.277];
const pull = t => {
  if (t < 1.2) return [car({}), { wiper: wipe(t) }];
  const g = t < 3 ? 0 : t < 5.6 ? 1 : t < 9.4 ? 2 : 3, [a, b] = G[g], x = (t - a) / (b - a); let rpm = lerp(R0[g], 7150, Math.pow(x, 0.85)); const sh = g > 0 && t - a < 0.12;
  if (g > 0 && t - a < 0.16) rpm = lerp(7150, R0[g], (t - a) / 0.16); if (g === 0) rpm = lerp(750, rpm, (t - 1.2) / 0.35);
  if (t > 12.2) return [car({ rpm: lerp(rpm, 3600, (t - 12.2) / 2), throttle: 0, load: 0, overrun: smooth(12.2, 12.4, t), gear: 4, speed: 38, shift: { n: 3, up: true, power: 1 }, blowoff: { n: 1, power: 0.95 } }), { wiper: wipe(t) }];
  return [car({ rpm, gear: g + 1, throttle: 1, load: sh ? 0.1 : lerp(0.3, 1, (t - 1.2) / 0.5), boost: lerp(0, 1, (t - 1.2) / 0.7), shifting: sh, speed: rpm / 60 * TAU / ratio[g] / 3.462 * 0.33, shift: { n: g, up: true, power: 1 } }), { wiper: wipe(t) }];
}, TAU = Math.PI * 2;
const trace = n => { const T = JSON.parse(fs.readFileSync(new URL(`./traces/${n}.json`, import.meta.url))); return [T.f.length / FPS, (t, i) => [unpack(T.f[Math.min(i, T.f.length - 1)], i, t), { wiper: wipe(t), impacts: T.imp.filter(m => m[0] === i).map(m => ({ t, power: m[1], side: m[2], kind: m[3] })) }]]; };
const hit = (t0, power, side, kind) => (t, i) => i === Math.round(t0 * FPS) ? [{ t, power, side, kind }] : [];
export const scenes = {
  idle: [8, t => [car({}), { wiper: wipe(t) }]],
  start: [6, (t, i) => [car({}), { wiper: 0, ev: i === 30 ? [{ type: 'start' }] : [] }]],
  sweep: [12, t => { const rpm = lerp(900, 7400, t / 12); return [car({ rpm, throttle: 1, load: 1, boost: 0.8, speed: 1, gear: 3 }), { rain: 0 }]; }],
  part: [12, t => { const rpm = lerp(900, 7400, t / 12); return [car({ rpm, throttle: 0.3, load: 0.2, boost: 0.1, speed: 1, gear: 3 }), { rain: 0 }]; }],
  pull: [14, pull],
  overrun: [7, t => { const on = t < 1.5; return [car({ rpm: on ? 6200 : lerp(6200, 1900, (t - 1.5) / 5.5), throttle: on ? 1 : 0, load: on ? 1 : 0, overrun: on ? 0 : smooth(1.5, 1.65, t) * lerp(1, 0.2, (t - 1.5) / 5), boost: on ? 0.9 : 0, gear: 3, speed: lerp(33, 14, (t - 1.5) / 5.5), blowoff: { n: +!on, power: 0.9 } }), {}]; }],
  cruise: [16, t => [car({ rpm: 1950, throttle: 0.16, load: 0.14, boost: 0.05, gear: 5, speed: 22.2 }), { wiper: wipe(t) }]],
  cruise120: [8, t => [car({ rpm: 2300, throttle: 0.2, load: 0.2, boost: 0.1, gear: 6, speed: 33.3 }), { wiper: wipe(t) }]],
  hand: [8, t => { const d = smooth(1.5, 2.1, t) * (1 - smooth(5.8, 6.8, t)), lock = t > 1.5 && t < 2.1; return [car({ rpm: lock ? 3000 : 3300 + 2300 * d + 350 * Math.sin(t * 4) * d, throttle: lock ? 0 : 0.35 + 0.5 * d, load: lock ? 0 : 0.25 + 0.55 * d, boost: 0.6 * d, gear: 2, speed: 18, slip: 0.55 * d }, i => ({ slipSpeed: i > 1 ? (lock ? 17 : 0.3 + 11 * d + 2 * Math.sin(t * 5) * d) : 0.4 + 2.2 * d, slipAngle: i > 1 ? 0.55 * d : 0.12 * d, load: i & 1 ? 4000 - 1500 * d : 4000 + 1700 * d, water: 0.35 + 0.25 * Math.sin(t * 3 + i) })), {}]; }],
  puddle: [6, t => { const a = (t > 1.5 && t < 2.1), b = t > 3.4 && t < 4.4; return [car({ rpm: 2600, throttle: 0.3, load: 0.25, gear: 4, speed: 24 }, i => ({ water: a && !(i & 1) ? 4.5 : b ? 6 : 0.5, hydro: b ? 0.7 : 0 })), {}]; }],
  scrape: [6, t => [car({ rpm: 3000, throttle: 0.2, load: 0.15, gear: 3, speed: lerp(24, 14, t / 6) }), { impacts: [...hit(1, 0.35, 'right', 'rail')(t, Math.round(t * FPS)), ...(t > 1.1 && t < 3.6 && Math.round(t * FPS) % 4 === 0 ? [{ t, power: 0.45, side: 'right', kind: 'scrape' }] : [])] }]],
  crash: [6, t => [car({ rpm: t < 1 ? 4000 : 1000, throttle: t < 1 ? 0.6 : 0, load: t < 1 ? 0.5 : 0, speed: t < 1 ? 26 : lerp(12, 0, (t - 1) / 1.5), gear: 3 }), { impacts: [...hit(1, 0.9, 'right', 'rail')(t, Math.round(t * FPS)), ...hit(3.6, 0.45, 'left', 'wall')(t, Math.round(t * FPS))] }]],
  gravel: [5, t => { const g = t > 1 && t < 4; return [car({ rpm: 2500, throttle: 0.2, load: 0.2, gear: 3, speed: 18 }, i => ({ kind: g && i & 1 ? 'gravel' : 'asphalt', slipSpeed: g && i & 1 ? 2 : 0.3, water: 0.5 })), {}]; }],
  rain: [12, t => [car({}), { wiper: wipe(t), rain: 1 }]],
  slowmo: [6, t => [car({ rpm: 5200, throttle: 0.8, load: 0.8, gear: 3, speed: 25 }, i => ({ slipSpeed: i > 1 ? 10 : 1 })), { slow: t > 2 && t < 4 ? 0.2 : 1 }]],
  pause: [6, t => [car({ rpm: 4200, throttle: 0.7, load: 0.7, gear: 3, speed: 25 }), { paused: t > 2 && t < 4 }]],
  limit: [6, t => { const c = t > 1 && t < 4.5, x = (t * 14) % 1; return [car({ rpm: t < 1 ? lerp(5200, 7500, t) : c ? 7600 - 170 * x : lerp(7500, 5000, (t - 4.5) / 1.5), throttle: t < 4.5 ? 1 : 0, load: c ? (x > 0.45 ? 0.35 : 0.8) : t < 1 ? 1 : 0, limiter: c && x > 0.45, overrun: smooth(4.5, 4.7, t), boost: t < 4.5 ? 0.9 : 0, gear: 2, speed: 25, blowoff: { n: +(t > 4.5), power: 0.9 } }), {}]; }],
  brake: [5, t => { const b = t > 1 && t < 3.6; return [car({ rpm: lerp(4500, 1500, t / 5), overrun: 0.5, brake: +b, abs: b, damage: 0.6, gear: 3, speed: b ? lerp(30, 8, (t - 1) / 2.6) : t < 1 ? 30 : 8 }, () => ({ slipSpeed: b ? 2.5 + 1.8 * Math.sin(t * 80) : 0.2, load: 4500 })), {}]; }],
  // cloudburst: standing while it comes in, cruising, full throttle and a slide in it; a near and a far strike; fog without rain
  stormIn: [16, t => [car({}), { wiper: wipe(t * 1.2), rain: 0.7 + 0.3 * smooth(1, 14, t), storm: smooth(1, 14, t) }]],
  storm: [12, t => [car({ rpm: 1950, throttle: 0.16, load: 0.14, boost: 0.05, gear: 5, speed: 22.2 }), { wiper: wipe(t * 1.2), rain: 1, storm: 1 }]],
  stormPull: [14, t => [pull(t)[0], { wiper: wipe(t * 1.2), rain: 1, storm: 1 }]],
  stormHand: [8, t => [scenes.hand[1](t)[0], { rain: 1, storm: 1 }]],
  strike: [11, (t, i) => [car({ rpm: 1950, throttle: 0.16, load: 0.14, boost: 0.05, gear: 5, speed: 22.2 }), { wiper: 0, rain: 1, storm: 1, thunder: i === 90 ? [{ delay: 0.5, dist: 180, power: 1, pan: 0.5 }] : [] }]],
  farStrike: [18, (t, i) => [car({ rpm: 1950, throttle: 0.16, load: 0.14, boost: 0.05, gear: 5, speed: 22.2 }), { wiper: 0, rain: 1, storm: 1, thunder: i === 30 ? [{ delay: 3, dist: 4000, power: 0.8, pan: -0.6 }] : [] }]],
  fog: [12, t => [car({ rpm: 1950, throttle: 0.16, load: 0.14, boost: 0.05, gear: 5, speed: 22.2 }), { wiper: wipe(t), fog: smooth(4, 7, t) }]],
  drive: trace('drive'), drift: trace('drift'), real: trace('pull'),
};
let bank = null; // the shipped mp3, decoded the way a browser does it
export function loadBank() { if (bank) return bank; const f = root + 'assets/audio/bank.mp3'; if (!fs.existsSync(f)) return null; const b = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }).stdout; return bank = { d: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), clips: JSON.parse(fs.readFileSync(root + 'assets/audio/bank.json')).clips }; }
// the recorded engine is licensed for the game only and not part of the repository: M4=folder with m4.mp3 and m4.json
let m4 = null; export function loadM4(core) { const d = process.env.M4; if (!d) return; m4 ||= (() => { const b = spawnSync('ffmpeg', ['-v', 'error', '-i', d + '/m4.mp3', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 29 }).stdout; return { d: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), runs: JSON.parse(fs.readFileSync(d + '/m4.json')).runs }; })(); core.loadEngine?.(m4.d, SR, m4.runs); }
export function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
export function render(dur, fn, view, patch) {
  const core = new SoundCore(SR), tm = new Telemetry(), n = dur * SR | 0, L = new Float32Array(n), R = new Float32Array(n), q = new Float32Array(128), q2 = new Float32Array(128); let f = 0, simT = 0, worst = 0;
  const u0 = process.cpuUsage().user; // time of this process, not of the busy machine
  if (patch) patch(core); if (core.loadBank && loadBank()) core.loadBank(bank.d, SR, bank.clips); loadM4(core);
  for (let i = 0; i + 128 <= n; i += 128) {
    if (i / SR >= f / FPS) { const [s, x] = fn(f / FPS, f); simT += (x.slow ?? 1) / FPS; s.t = simT; const m = tm.pack(s, 1 / FPS, { view, rain: 0.7, ...x }); core.set(m.p); if (m.e) for (const e of m.e) core.event(e); if (x.ev && core.loadBank) for (const e of x.ev) core.event(e); f++; }
    const a = process.hrtime.bigint(); core.render(q, q2); const c = Number(process.hrtime.bigint() - a) / 1e9; if (i > SR) worst = Math.max(worst, c); L.set(q, i); R.set(q2, i);
  }
  return { L, R, cpu: (process.cpuUsage().user - u0) / 1e6 / dur, worst };
}
if (process.argv[1].endsWith('render.mjs')) {
  fs.mkdirSync(out, { recursive: true });
  for (const [name, [dur, fn]] of Object.entries(scenes)) {
    if (only.length && !only.includes(name)) continue;
    const { L, R, cpu } = render(dur, fn, arg('view')); let bad = 0; for (const v of L) if (!Number.isFinite(v)) bad++;
    wav(`${out}/${name}.wav`, L, R); console.log(name.padEnd(10), 'cpu', (cpu * 100).toFixed(1) + '%', bad ? 'NAN ' + bad : '');
  }
}
