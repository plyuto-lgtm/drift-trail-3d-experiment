// Three synthetic people on arrow keys + Space, on the real route: BEGINNER, NORMAL, DRIFTER.
//   node players.mjs [beginner|normal|drifter|all] [km per run] [runs] [json tune]     PHYS=/path/physics.js compares another car model
// They see the car late (reaction time), press whole keys for a human minimum time, misjudge bends, and never read physics internals.
import { loadRoad } from '../../src/road.js'; import { Weather } from '../../src/weather.js';
const { Car } = await import(process.env.PHYS || '../../src/physics.js');
const wd = v => v - 8192 * Math.floor(v / 8192 + 0.5), clamp = (v, a, b) => v < a ? a : v > b ? b : v, ang = a => Math.atan2(Math.sin(a), Math.cos(a)), D = 57.2958;
export const road = await loadRoad(), wx = new Weather(road.length);
// bends: start, length, tightest radius, side (+ left), total angle
export const bends = (() => { const L = road.length, A = {}, K = s => road.sample(s, A).curvature, B = []; for (let s = 0; s < L; s += 3) { const k = K(s); if (Math.abs(k) < 1 / 110) continue; const g = Math.sign(k), a = s; let m = 0, th = 0, e = s; while (e < L && K(e) * g > 1 / 160) { m = Math.max(m, K(e) * g); th += K(e) * g * 3; e += 3; } B.push({ s: a, len: e - a, R: 1 / m, side: g, th, Rm: (e - a) / th }); s = e; } return B; })();
// a bend is worth a drift if it lasts about 3.5 s or more at sliding speed
export const suitable = bends.filter(b => b.len / Math.min(25, Math.sqrt(6.5 * b.Rm)) > 3.6 && b.Rm < 95);

export const PEOPLE = {
  //          reaction, shortest press, looks ahead s, steering dead band, vmax, lateral g he dares, misjudges by, brakes with, tolerates over target
  beginner: { delay: 0.275, press: 0.16, look: 0.95, dead: 0.050, rel: 0.012, lead: 0.10, vmax: 95 / 3.6, lat: 6.3, err: 0.22, dec: 5.5, over: 2.2, lane: 1.0 },
  normal:   { delay: 0.18, press: 0.08, look: 0.80, dead: 0.026, rel: 0.004, lead: 0.16, vmax: 135 / 3.6, lat: 7.4, err: 0.08, dec: 5.5, over: 0.8, lane: 0.9 },
  // brakes late and too little, wants more than the road gives; and one who never lifts at all
  reckless: { delay: 0.25, press: 0.12, look: 0.85, dead: 0.040, rel: 0.010, lead: 0.12, vmax: 150 / 3.6, lat: 9.5, err: 0.25, dec: 7, over: 3, lane: 0.6 },
  floored:  { delay: 0.25, press: 0.12, look: 0.85, dead: 0.040, rel: 0.010, lead: 0.12, vmax: 1e3, lat: 1e6, err: 0, dec: 7, over: 3, lane: 0.6 },
  // late (250 to 400 ms), turns too far, holds every key too long, panics in a slide; clumsydrift also pulls the hand brake in half of the bends
  clumsy:   { delay: [0.25, 0.40], press: [0.18, 0.48], look: 0.95, dead: 0.055, rel: -0.022, lead: 0.07, vmax: 105 / 3.6, lat: 7.0, err: 0.30, dec: 5.5, over: 3, lane: 1.0, panic: 14 },
  clumsydrift: { delay: [0.25, 0.40], press: [0.18, 0.48], look: 0.95, dead: 0.055, rel: -0.022, lead: 0.07, vmax: 95 / 3.6, lat: 6.6, err: 0.30, dec: 5.5, over: 3, lane: 0.8, panic: 14, play: 0.5 },
  // most people: 200 to 300 ms, presses of a tenth to a quarter of a second, judges a bend within 15 %, carries a bit too much speed in
  casual:   { delay: [0.20, 0.30], press: [0.09, 0.24], look: 0.88, dead: 0.036, rel: -0.004, lead: 0.12, vmax: 125 / 3.6, lat: 7.2, err: 0.15, dec: 5.5, over: 1.4, lane: 0.9 },
  // no slides, quick and exact, taps the gas and the brake by ear
  skilled:  { delay: 0.15, press: 0.06, look: 0.80, dead: 0.022, rel: 0.004, lead: 0.16, vmax: 135 / 3.6, lat: 7.0, err: 0.04, dec: 5.5, over: 0.6, lane: 0.9 },
  drifter:  { delay: 0.18, press: 0.08, look: 0.80, dead: 0.026, rel: 0.004, lead: 0.16, vmax: 95 / 3.6, lat: 6.0, err: 0.06, dec: 5, over: 0.8, lane: 0.6, drift: true },
};
export class Player {
  constructor(car, p, seed = 1) { this.c = car; this.p = p; this.R = seed * 7919 + 17; this.h = []; this.k = { left: false, right: false, up: false, down: false, hand: false }; this.A = {}; this.steer = 0; this.tS = -9; this.gas = 1; this.tG = -9; this.bias = 0; this.nb = -1; this.ph = 0; this.T = 0; }
  rnd() { return (this.R = (this.R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; }
  see() { const S = this.c.state; this.h.push({ t: this.T, x: S.x, z: S.z, v: S.speed, r: S.yawRate, slip: S.slip, s: S.s, d: S.d, yaw: S.yaw, spin: Math.max(0, ...[2, 3].map(i => S.wheels[i].slipSpeed > 1 ? S.wheels[i].slipRatio : 0)), lock: Math.max(0, ...[0, 1].map(i => S.wheels[i].slipSpeed > 1 ? -S.wheels[i].slipRatio : 0)) }); const p = this.p.delay; if (p[0]) { if (!(this.T < this.dn)) { this.dl = p[0] + (p[1] - p[0]) * this.rnd(); this.dn = this.T + 0.8 * this.rnd() + 0.3; } } else this.dl = p; while (this.h.length > 1 && this.h[1].t <= this.T - this.dl) this.h.shift(); return this.h[0]; }
  // shortest time a key stays as it is; the clumsy one draws a new one for every press
  hold(n) { const p = this.p.press; if (!p[0]) return p; const a = this.pr ||= [0.3, 0.3]; return a[n]; }
  redraw(n) { const p = this.p.press; if (p[0]) (this.pr ||= [0.3, 0.3])[n] = p[0] + (p[1] - p[0]) * this.rnd(); }
  // speed the player thinks is right here: remembers one misjudgement per bend
  target(o, lat) { const P = this.p; let m = P.vmax; const j = Math.floor(o.s / 90); if (j !== this.nb) { this.nb = j; this.bias = 1 + P.err * (2 * this.rnd() - 1); } for (let a = 0; a < 110; a += 6) { const K = Math.abs(road.sample(o.s + a, this.A).curvature); if (K > 2e-3) m = Math.min(m, Math.sqrt(lat * this.bias / K + 2 * P.dec * Math.max(0, a - 0.1 * o.v))); } return m; }
  keys() {
    this.T += this.dt || 1 / 60; const P = this.p, o = this.see(), k = this.k, t = this.T; k.hand = false;
    // steering: where do I want to be in `look` seconds, and does the car go there? keys are on or off
    const A = this.c.aids || {}, own = !(A.steer ?? true), drifting = P.drift && this.drift(o, k, t); if (drifting) return k;
    if (own && this.lost(o, k, t)) return k;
    if (P.panic && !own && this.fright(o, k, t)) return k;
    const Ld = 5 + P.look * o.v, Q = road.sample(o.s + Ld, this.A), px = wd(Q.x + Q.rx * P.lane - o.x), pz = wd(Q.z + Q.rz * P.lane - o.z), aim = Math.atan2(-px, -pz);
    let e = ang(aim - (o.v > 3 ? o.yaw - o.slip : o.yaw)) - P.lead * (o.r - road.sample(o.s + 0.3 * o.v, this.A).curvature * o.v);
    // fast: small errors matter more
    const f = clamp(16 / Math.max(o.v, 8), 0.6, 1.4), on = P.dead * f, off = P.rel * f;
    let want = this.steer; if (e > on) want = 1; else if (e < -on) want = -1; else if (this.steer * e < off) want = 0;
    if (own) this.hands(o, k, t); else if (want !== this.steer && t - this.tS >= this.hold(0)) { this.steer = want; this.tS = t; this.redraw(0); }
    k.left = this.steer > 0; k.right = this.steer < 0;
    const vt = this.target(o, P.lat * (own ? P.learn || 0.88 : !(A.speed ?? true) ? P.learn || 0.8 : 1));/* nobody slows the car for them: they brake a little earlier */ let g = this.gas; if (o.v > vt + P.over) g = -1; else if (o.v > vt + 0.2 && g >= 0) g = P.over > 2 ? 1 : 0; else if (o.v < vt - 0.4) g = 1; else if (g < 0 && o.v < vt + 0.3) g = 0;
    if (g !== this.gas && t - this.tG >= this.hold(1)) { this.gas = g; this.tG = t; this.redraw(1); } k.up = this.gas > 0; k.down = this.gas < 0;
    if (own || !(A.tc ?? true) && !(A.drift ?? true)) this.feet(o, k, t, A);
    return k;
  }
  // ---- the same people in a car that does not help: nobody holds a key until the car is where it should be, they tap
  // hands: they know where the rim points and tap it towards the angle the road needs, against the tail when it comes round
  hands(o, k, t) {
    const P = this.p, v = Math.max(o.v, 3), Ld = 4 + 0.62 * o.v, Q = road.sample(o.s + Ld, this.A), px = wd(Q.x + Q.rx * P.lane - o.x), pz = wd(Q.z + Q.rz * P.lane - o.z);
    const e = ang(Math.atan2(-px, -pz) - (o.v > 3 ? o.yaw - o.slip : o.yaw)), kd = 2 * Math.sin(e) / Math.hypot(px, pz), b = o.slip + (P.panic ? 0.06 : P.delay + 0.13) * (o.r - kd * v), tail = Math.abs(b) > 0.07 ? b - Math.sign(b) * 0.07 : 0; // the tail as it will be when the key acts; the clumsy one sees it only when it is there
    const want = Math.atan(2.81 * kd) + 0.0045 * kd * v * v - tail - (Math.abs(b) > 0.07 ? 0 : 0.7 * P.lead * (o.r - kd * v)), now = this.c.state.steerWheel / 14.5, th = P.hand || 0.7 * P.dead;
    let w = this.steer; if (want - now > th) w = 1; else if (want - now < -th) w = -1; else if (w * (want - now) <= 0) w = 0; // stop as soon as the rim is there
    if (w !== this.steer && t - this.tS >= this.hold(0)) { this.steer = w; this.tS = t; this.redraw(0); } this.put(k);
  }
  // feet: hears the rear wheels spin or the fronts lock and comes off the pedal for a moment; no gas while the tail is out
  feet(o, k, t, A) {
    const P = this.p;
    const q = !(A.tc ?? true); if (q && k.up && !P.panic && Math.abs(o.r * o.v) > 3.2 && t - this.tG > 0.15) k.up = (t * 2.6) % 1 < 0.45; // in a bend the gas is tapped, not held
    if (k.up) { if (this.lift ? o.spin > 0.10 || Math.abs(o.slip) > 0.16 || t - this.tL < this.hold(1) : q && o.spin > 0.16 || Math.abs(o.slip) > 0.24) { if (!this.lift) this.tL = t; this.lift = true; k.up = false; } else this.lift = false; }
    if (k.down && !(A.abs ?? true)) { if (this.ease ? o.lock > 0.12 : o.lock > 0.3) { this.ease = true; k.down = false; } else this.ease = false; }
  }
  // spun: both feet in, wait, drive on
  lost(o, k, t) { if (Math.abs(o.slip) > 1.1 && o.v > 2) this.sad = t; if (!(t - (this.sad ?? -9) < 0.35)) return false; this.steer = 0; this.put(k); k.up = false; k.down = o.v > 2.5; return true; }
  // start a slide with a handbrake tap, then steer the angle with the arrow keys and hold the gas
  drift(o, k, t) {
    const b = suitable.find(b => o.s > b.s - 0.55 * o.v - 3 && o.s < b.s + b.len - 6); let ph = this.ph;
    if (!ph) { if (!b || o.v < 7 || b === this.last) return false; this.last = b; this.b = b; this.ph = ph = 1; this.t0 = t; this.n = (this.n || 0) + 1; this.steer = 0; }
    const B = this.b, a = o.slip * B.side * D, dt = t - this.t0; const ka = road.sample(o.s + 0.35 * o.v, this.A).curvature * B.side;
    if (ph === 1) { this.set(B.side, t); k.hand = dt < 0.32; k.up = !k.hand; k.down = false; if (dt > 0.55) this.ph = 2; this.put(k); return true; }
    if (ph === 2) {
      if (ka < 1 / 170 || o.s > B.s + B.len) { this.ph = 3; this.t0 = t; }
      if (o.v < 4 || (dt > 1.2 && a < 6)) { if (dt > 1.2 && a < 6 && o.v > 7 && o.s < B.s + B.len - 25 && !this.re) { this.ph = 1; this.t0 = t; this.re = 1; } else { this.ph = 0; this.re = 0; return false; } }
      const wide = -B.side * -1 * o.d * 1; // + = towards the outside of the bend
      const lo = 25 + clamp(4 * wide, -4, 6), hi = 38 + clamp(3 * wide, -6, 4);
      if (this.c.aids?.steer === false || this.c.aids?.steer === 0) { // by hand: the rim goes where the car travels, a little less to open the angle, a little more to close it; the gas is tapped to keep the wheels spinning
        const ap = a + (this.p.delay + 0.10) * D * (o.r * B.side - ka * o.v), aim = this.p.angle || 24, want = -ap / D + 0.05 + 0.9 * (aim - ap) / D, now = this.c.state.steerWheel / 14.5 * B.side, free = this.c.aids.tc !== false;
        let w = want - now > 0.05 ? 1 : want - now < -0.05 ? -1 : 0; this.set(w * B.side, t); this.put(k); const vt = Math.sqrt(6.6 * Math.min(120, 1 / Math.max(ka, 1e-3)));
        k.up = ap < aim + 10 && o.v < vt + 2 && (free || (ap < aim - 4 ? o.spin < 0.5 : o.spin < 0.3)); k.down = false; if (a > 75) this.ph = 0; return true; }
      this.set(a < lo ? 1 * B.side : a > hi ? -B.side : 0, t); this.put(k);
      const vt = Math.sqrt(7.2 * Math.min(120, 1 / Math.max(ka, 1e-3))); k.up = o.v < vt + 1.5; k.down = false; return true;
    }
    this.set(a > 9 ? -B.side : 0, t); this.put(k); k.up = o.v < 20; k.down = false; if (Math.abs(a) < 9 || dt > 1.4) { this.ph = 0; this.re = 0; } return true;
  }
  // somebody who is no good at it: pulls Space for a random time in some bends, then fights the slide with whole late presses; the same fight when the car slides by itself
  fright(o, k, t) {
    const P = this.p, a = o.slip * D, ka = road.sample(o.s + 0.35 * o.v, this.A).curvature;
    if (this.sp) { // Space is down
      k.hand = t < this.sp; this.set(this.side, t); this.put(k); k.up = !k.hand; k.down = false; if (t > this.sp + 0.2) { this.sp = 0; this.fr = 1; this.tF = t; this.foot = 1; } return true; }
    if (P.play && !this.fr && Math.abs(ka) > 1 / 90 && o.v > 9) { const j = Math.floor(o.s / 130); if (j !== this.pj) { this.pj = j; if (this.rnd() < P.play) { this.sp = t + 0.2 + 0.7 * this.rnd(); this.side = Math.sign(ka); this.n = (this.n || 0) + 1; return this.fright(o, k, t); } } }
    if (!this.fr && Math.abs(a) > P.panic + 10 * !!P.play && o.v > 4) { this.fr = 1; this.tF = t; const q = this.rnd(); this.foot = q < 0.45 ? 0 : q < 0.7 ? -1 : 1; }
    if (!this.fr) return false;
    if (Math.abs(a) < 5 && t - this.tF > 0.3 || o.v < 3 || t - this.tF > 6) { this.fr = 0; return false; }
    const s = Math.sign(a) || 1, hi = P.play ? 40 : P.panic, lo = P.play ? 22 : -99; // counter-steers when it is already too much, lets go when it is already gone
    const want = Math.abs(a) > hi ? -s : Math.abs(a) < lo ? (Math.abs(ka) > 1 / 200 ? Math.sign(ka) : -s) : this.steer; if (want !== this.steer && t - this.tS >= this.hold(0)) { this.steer = want; this.tS = t; this.redraw(0); } this.put(k);
    k.up = this.foot > 0 && o.v < this.target(o, P.lat) + 4; k.down = this.foot < 0 && t - this.tF < 0.8; return true;
  }
  set(w, t) { if (w !== this.steer && t - this.tS >= (this.p.press[0] || this.p.press)) { this.steer = w; this.tS = t; } }
  put(k) { k.left = this.steer > 0; k.right = this.steer < 0; }
}
// one run; hard = wrecked, or a hit faster than 6 m/s square to the barrier
// aids = { steer: false, ... } switches help off; rain = 0..1 everywhere, or 'road' for the cloudburst where the game has it
export function run(name, { s0 = 60, km = 10, seed = 1, tune = {}, log = 0, dt = 1 / 60, aids, rain = 0 } = {}) {
  const car = new Car(road, { tune, aids }), S = car.state, pl = new Player(car, PEOPLE[name], seed); car.reset(s0); pl.dt = dt;
  const r = { name, km: 0, t: 0, hard: 0, wreck: 0, hits: 0, scrape: 0, spins: 0, rec: 0, off: 0, out: 0, nan: 0, press: 0, bends: 0, held: 0, holds: [], maxv: 0, slipT: 0, stop: 0, slow: 0, L: [] }; let hot = -9, sp = false, rc = false, cr = false, last = '', dist = 0, pd = 0, hist = [], cb = null, run0 = 0, best = 0;
  while (dist < km * 1000 && r.t < km * 240) {
    const k = pl.keys(), key = (k.left ? 'L' : '') + (k.right ? 'R' : '') + (k.up ? 'U' : '') + (k.down ? 'D' : '') + (k.hand ? 'H' : ''); if (key !== last) { r.press++; last = key; }
    car.rain = rain === 'road' ? wx.at(S.s) : rain; car.step(dt, k); r.t += dt; if (!Number.isFinite(S.x + S.z + S.speed + S.rpm + S.yaw)) { r.nan = 1; break; } dist += Math.max(0, Math.min(3, S.distance - pd)); pd = S.distance; r.maxv = Math.max(r.maxv, S.speed);
    const a = Math.abs(S.slip) * D; if (a > 12 && S.speed > 5) r.slipT += dt; if (Math.abs(S.d) > 3.6) r.off += dt; if (S.speed < 1.2 && r.t > 5) r.stop += dt;
    if (log) { hist.push(`${S.s | 0} v${(S.speed * 3.6) | 0} d${S.d.toFixed(1)} b${(S.slip * D) | 0} ${key}`); if (hist.length > 200) hist.shift(); }
    if (a > 90 && S.speed > 3) { if (!sp) { r.spins++; if (log) r.L.push('SPIN ' + [150, 110, 80, 50, 25].map(i => hist.at(-i)).join(' | ')); } sp = true; } else if (a < 40) sp = false;
    if (S.recovering > 0) { if (!rc) r.rec++; rc = true; } else rc = false;
    for (const i of car.takeImpacts('t')) { if (i.kind === 'scrape') r.scrape++; else if (i.kind !== 'ground') { r.hits++; if (S.speed < 8 && Math.abs(road.sample(S.s, pl.A).curvature) > 1 / 32) { r.slow++; if (log) r.L.push(`SLOW ${i.side} ${i.speed.toFixed(1)} s${S.s | 0} R${(1 / road.sample(S.s, {}).curvature) | 0} ` + [150, 110, 80, 50, 25, 1].map(j => hist.at(-j)).join(' | ')); } if (i.speed > 6 && r.t - hot > 2) { hot = r.t; r.hard++; if (log) r.L.push(`HARD ${i.kind} ${i.speed.toFixed(1)} R${(1 / road.sample(S.s, {}).curvature) | 0} ` + [150, 110, 80, 50, 25, 1].map(j => hist.at(-j)).join(' | ')); } } }
    if (S.crashed && !cr) { r.wreck++; if (r.t - hot > 2) r.hard++; hot = r.t; } if (cr && !S.crashed) { pl.h.length = 0; pl.ph = 0; pl.steer = 0; pl.gas = 1; pl.fr = pl.sp = 0; } cr = S.crashed; // the car puts itself back on the road; the player starts afresh
    if (name === 'drifter') { const b = suitable.find(b => S.s > b.s - 15 && S.s < b.s + b.len + 15); if (b !== cb) { if (cb) { r.bends++; r.holds.push(+best.toFixed(1)); if (best > 3) r.held++; else if (log) r.L.push(`short ${best.toFixed(1)}s @${cb.s | 0} R${cb.Rm | 0} len ${cb.len | 0}: ` + [200, 170, 140, 110, 80, 50, 20].map(i => hist.at(-i)).join(' | ')); } cb = b; best = run0 = 0; } if (b) { run0 = a > 20 && a < 40 ? run0 + dt : 0; best = Math.max(best, run0); } }
  }
  r.km = dist / 1000; r.kmh = dist / r.t * 3.6; r.drifts = pl.n || 0; return r;
}
export function team(name, km, runs, tune, log, dt = 1 / 60, seed0 = 0, more = {}) { const o = { name, km: 0, t: 0, hard: 0, wreck: 0, hits: 0, scrape: 0, spins: 0, rec: 0, off: 0, press: 0, bends: 0, held: 0, drifts: 0, nan: 0, slipT: 0, stop: 0, slow: 0, maxv: 0 }, L = [], H = [];
  for (let i = 0; i < runs; i++) { const r = run(name, { s0: 60 + seed0 * 137 + i * road.length / runs, km, seed: seed0 + i + 1, tune, log, dt, ...more }); for (const q in o) if (q === 'maxv') o[q] = Math.max(o[q], r[q]); else if (typeof o[q] === 'number') o[q] += r[q]; L.push(...r.L); H.push(...r.holds); }
  const f = (v, n = 1) => +v.toFixed(n); o.L = L; o.H = H; o.avg = o.km / o.t * 3600; o.kmPerHard = o.hard ? o.km / o.hard : Infinity;
  o.row = { player: name, km: f(o.km), 'km/h': f(o.avg), max: f(o.maxv * 3.6, 0), hard: o.hard, 'km/hard': o.hard ? f(o.kmPerHard) : '-', wrecks: o.wreck, hits: o.hits, scrapes: o.scrape, spins: o.spins, recover: o.rec, 'off %': f(100 * o.off / o.t), 'keys/s': f(o.press / o.t), 'slide %': f(100 * o.slipT / o.t), 'drift s/10km': f(o.slipT / o.km * 10, 0), stopped: f(o.stop), slowhits: o.slow, ...(o.drifts ? { drifts: o.drifts, held: `${o.held}/${o.bends} ${f(100 * o.held / Math.max(1, o.bends), 0)}%`, 'spins/10': f(10 * o.spins / o.drifts, 2) } : {}) }; return o; }
if (process.argv[1]?.endsWith('players.mjs')) {
  const [, , who = 'all', km = 10, runs = 3, tune = '{}', log = 0] = process.argv, t0 = performance.now();
  const R = (who === 'all' ? Object.keys(PEOPLE) : who.split(',')).map(n => team(n, +km, +runs, JSON.parse(tune), +log, +(process.env.DT || 1 / 60), +(process.env.SEED || 0)));
  for (const r of R) { console.log(JSON.stringify(r.row).replace(/"/g, '')); if (r.H.length && +log) console.log('holds', r.H.join(' ')); if (+log) console.log(r.L.slice(0, +log).join('\n')); }
  console.log(`${suitable.length} bends worth a drift, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
