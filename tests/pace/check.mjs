// Does the resolution settle where it should, and do the steps for slow machines come and go without pumping? Machines with a fixed clock, one that lowers its clock while it keeps up (Low Power Mode), slow ones.
import { Pace } from '../../src/pace.js';
const run = ({ work, dvfs = 0, hi = 1.6, lo = .5, k = 1, T = 120, noise = .04, aa = true, low = true, start = false, slow = () => 1 }) => { const P = new Pace(); if (start) for (let i = 0; i < 3; i++) { const v = P.first(k, work(k, P), .4, lo, hi, i, low); if (Math.abs(v - k) < .08) break; k = v; } const k0 = k, look = () => [P.bare, P.poor].join() /* lean cannot be seen */; let was = look(), looks = 0, t = 0, sum = 0, late = 0, n = 0, moves = 0, beat = 0, r = 1; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  while (t < T) { const w = work(k, P) * slow(t) * (1 + (rnd() - .5) * noise * 2), g = Math.max(w, dvfs), iv = g > 16.4 ? (rnd() < Math.min(1, (g - 16.4) / 6 + .15) ? 33.3 : 16.7) : rnd() < .003 ? 33.3 : 16.7; t += iv / 1000; P.gpu(g, .3); P.frame(iv, 3); if (t > T * .6) { sum += k; n++; if (iv > 21) late++; }
    if (++beat % 10 === 0) { const v = P.step(t, k, lo, hi, aa, low); if (look() !== was) { was = look(); if (t > 5) looks++; } if (v !== k) { if (t > T * .6) moves++; k = v; } } }
  return { scale: sum / n, late: late / n, moves, looks, k0, spare: P.spare, lean: P.lean, bare: P.bare, poor: P.poor }; };
let bad = 0; const say = (name, r, ok) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.padEnd(46), 'scale', r.scale.toFixed(2), 'late', (r.late * 100).toFixed(1) + '%', 'moves', r.moves, r.spare ? '4x' : '', r.lean ? 'lean' : '', r.bare ? 'bare' : '', r.poor ? 'poor' : '', 'looks changed', r.looks, 'start', r.k0.toFixed(2)); };
const cost = (a, b) => (k, P) => a * (P?.lean ? .85 : 1) + b * k * k + (P?.spare ? 2 : 0);
let r = run({ work: cost(3, 2.2), k: 1 }); say('fast machine goes to the top, 4x on', r, r.scale > 1.55 && r.spare && r.late < .02);
r = run({ work: cost(4, 6), k: 1.6 }); say('middle machine finds its size', r, r.scale > 1.05 && r.scale < 1.5 && r.late < .05);
r = run({ work: cost(4, 7), dvfs: 14, k: .55 }); say('low power: climbs although a frame takes 14 ms', r, r.scale > 1.0 && r.late < .05);
r = run({ work: cost(5, 11), dvfs: 14, k: 1.4 }); say('low power, heavier: comes down, not to the floor', r, r.scale > .75 && r.scale < 1.05 && r.late < .06);
r = run({ work: cost(15, 14), dvfs: 14, k: 1 }); say('far too slow: lowest size and savings', r, r.scale < .56 && r.lean);
// frame times as measured on the reference M5 Pro, canvas 2974 x 2540 (27 Dec 15:20, all branches of round 25): at 2400 m 6.7 ms at 0.95, 5.9 lean, 5.8 lean on the canvas of 1.5, 4.7 at 0.75, 4.75 bare, 3.8 at 0.5, 3.4 poor; at 9800 m 8.5, 7.7, 7.4, 6.1, 6.2, 4.9, 4.1. This is the dearer place
const real = (f, x = 1) => (k, P) => { const cd = k < .7 ? 1.25 : k < 1 ? 1.5 : 2; return f * x * (4.1 + .17 * cd * cd + 4.1 * k * k - (P.lean ? .75 : 0) - (P.bare ? .05 : 0) - (P.poor ? .76 : 0) + (P.spare ? .3 : 0)); };
r = run({ work: real(1), dvfs: 13, start: true }); say('M5 Pro', r, r.scale > 1.2 && !r.bare && !r.poor && r.looks < 3);
r = run({ work: real(1, .75), dvfs: 13, start: true }); say('M5 Pro, a quarter less to do', r, r.scale > 1.25 && !r.bare && r.late < .04 && r.looks < 3);
r = run({ work: real(1), dvfs: 13, start: true, lo: .75, hi: 2, low: false }); say('the same on "high"', r, r.scale > 1.2 && !r.bare && r.late < .03);
r = run({ work: real(2), start: true }); say('half of it', r, r.scale >= .5 && r.late < .05 && r.looks < 3);
r = run({ work: real(2, .75), start: true }); say('half of it, a quarter less to do', r, r.scale >= .7 && !r.poor && r.late < .05 && r.looks < 3);
r = run({ work: real(4), start: true }); say('a quarter', r, r.scale >= .499 && r.late < .06 && r.looks < 3);
r = run({ work: real(4, .75), start: true }); say('a quarter, a quarter less to do', r, r.scale >= .499 && r.late < .04 && r.looks < 3);
r = run({ work: real(1), dvfs: 13, start: true, slow: t => t % 30 > 22 ? 1.35 : 1 }); say('every half minute a heavy stretch', r, r.scale > .74 && !r.bare && r.late < .05 && r.looks < 4);
r = run({ work: real(2, .75), start: true, slow: t => t % 30 > 22 ? 1.35 : 1 }); say('the same on half the chip', r, r.scale >= .5 && r.late < .06 && r.looks < 5);
// Safari: no timers, and in Low Power Mode or embedded only 30 pictures a second whatever the chip can do
const capped = f => { const P = new Pace(); Object.assign(P, { lean: true, bare: true, poor: true }); let k = .5, t = 0, beat = 0; while (t < 180) { const w = real(f)(k, P); t += .0333; P.wait(w + 1); P.frame(w > 31 ? 50 : 33.3 + (Math.random() - .5), 3); if (++beat % 10 === 0) k = P.step(t, k, .5, 1.6, true, true); } return { scale: k, late: 0, moves: 0, looks: 0, k0: .5, spare: P.spare, lean: P.lean, bare: P.bare, poor: P.poor }; };
r = capped(1); say('shown at 30 only: climbs out of the savings', r, r.scale > 1 && !r.bare && !r.poor); r = capped(5); say('really that slow: stays low', r, r.scale < .7);
if (bad) { console.log(bad + ' failed'); process.exit(1); } console.log('pace: all checks passed');
