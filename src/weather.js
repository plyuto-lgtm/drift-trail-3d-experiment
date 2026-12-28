// Weather along the road: where it pours, where lightning is, and what the other modules may read. One source of truth for picture, sound and driving.
// game.wx.rain   0 light drizzle .. 1 cloudburst (eased along the road and in time)
// game.wx.fall   0 no drop falls, the road is only wet .. 1 drizzle or more; game.wx.snow 0 .. 1 snow falls instead
// game.wx.storm  0 .. 1 how deep the car is in the storm stretch (dark sky, gusts)
// game.wx.flash  brightness of the lightning right now, 0 = none; game.wx.dir its direction (unit vector, world, from the car)
// game.wx.takeThunder() -> [{ delay s, dist m, power 0..1, pan -1..1 }] for the sound, each strike once
// game.wx.deck   the storm cloud for src/sky.js: [near edge, far edge] in km from the car towards the sun, amount, base above the eye in km
// game.wx.bolt   the visible bolt for src/particles.js, or null: { n, x, z (world), y (car height at the strike), az, dist, seed, a }
// For tests: game.wx.force = { flash: 1, dir: [...] } holds values, null lets go.
import { quat, wrap } from './math.js';
import { rainAt, snowAt } from './regions.js';
const L = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const STORMS = [{ a: 9400, b: 10700, in: 330, out: 420 }]; // metres along the road, behind the lake; the end lies where the road turns into the sun (10700 m)
const RAIN = { a: 9480, b: 10790, in: 240, out: 400 }; // it starts to pour when the cloud is overhead, and still rains when the sun is back
// The cloud against the car: distance of its two edges (km). At 3.8 km its shadow edge crosses the car, at 0 it is overhead.
const FRONT = [[7660, 18], [8700, 11], [9250, 5.6], [9430, 3.7], [9540, .4], [9640, -5], [9740, -13], [9880, -22]], BACK = [[9700, 90], [9830, 28], [9980, 17], [10190, 10], [10370, 6.6], [10510, 4.7], [10590, 3.6], [10730, 2.1], [10870, .4], [11070, -2.2], [11570, -8], [12070, -14]], BASE = .6;
const lin = (T, s) => { if (s <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (s < T[i][0]) { const [a, u] = T[i - 1], [b, v] = T[i]; return u + (v - u) * (s - a) / (b - a); } return T[T.length - 1][1]; };
const TAU = .10; // s, afterglow: gone after about 0.3 s
export class Weather {
  constructor(length) { this.len = length; this.rain = this.storm = this.flash = this.snow = 0; this.fall = 1; this.dir = [0, .3, -1]; this.thunder = []; this.next = 3; this.t = 0; this.deck = [30, 40, 0, BASE]; this.bolt = null; this.strokes = []; this.n = 0; this.seed = 7; this.s0 = null; this.force = null;
    const mq = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); this.calm = !!mq?.matches; mq?.addEventListener?.('change', e => { this.calm = e.matches; }); }
  at(s, Z = STORMS) { let k = 0; for (const z of Z) k = Math.max(k, L(z.a, z.a + z.in, s) * (1 - L(z.b - z.out, z.b, s))); return k; }
  update(dt, S) { const s = ((S.s || 0) % this.len + this.len) % this.len, jump = this.s0 === null || Math.abs(s - this.s0) > 60 && Math.abs(s - this.s0) < this.len - 60, e = jump ? 1 : 1 - Math.exp(-dt / 1.5); this.s0 = s; this.t += dt; this.jump = jump;
    const gust = .90 + .07 * Math.sin(this.t * .43) + .05 * Math.sin(this.t * 1.13 + 2), D = this.deck, ease = (a, b) => a + (b - a) * e;
    this.storm = ease(this.storm, this.at(s)); this.rain = ease(this.rain, Math.min(1, this.at(s, [RAIN]) * gust * 1.05));
    this.snow = ease(this.snow, snowAt(s)); this.fall = ease(this.fall, Math.min(1, Math.max(rainAt(s), this.rain * 3)));
    const am = L(7660, 8060, s) * (1 - L(11810, 12410, s)); if (am > 0 && D[2] <= 0) { D[0] = lin(FRONT, s); D[1] = lin(BACK, s); } D[0] = ease(D[0], lin(FRONT, s)); D[1] = ease(D[1], lin(BACK, s)); D[2] = am;
    // strikes: also seen from outside, far off and faint, while the storm is ahead or behind
    const act = L(9380, 9620, s) * (1 - L(10480, 11310, s)); if (jump) { this.strokes = []; this.bolt = null; this.next = 2.5; }
    if (act > .02 && dt > 0 && (this.next -= dt) <= 0) this.#strike(S, act);
    let f = 0; for (const k of this.strokes) { const t = this.t - k.t; if (t >= 0) f += k.a * (k.soft ? L(0, .35, t) * Math.exp(-Math.max(t - .35, 0) / .55) : t < k.len ? Math.min(1, .55 + t / .02) : Math.exp(-(t - k.len) / TAU)); }
    this.flash = f > .004 ? f : 0; if (this.strokes.length && !this.flash && this.t > this.strokes[this.strokes.length - 1].t + .5) { this.strokes = []; this.bolt = null; }
    if (this.force) Object.assign(this, this.force); }
  #r() { let h = this.seed = (this.seed + 0x6D2B79F5) | 0; h = Math.imul(h ^ h >>> 15, h | 1); h ^= h + Math.imul(h ^ h >>> 7, h | 61); return ((h ^ h >>> 14) >>> 0) / 4294967296; }
  // One discharge: one to three strokes at least 0.34 s apart (so never more than three flashes a second), each weaker than the first. Reduced motion: one slow glow, no bolt.
  #strike(S, act) { const r = () => this.#r(), far = act < .6, dist = far ? 4200 + 3500 * r() : 500 + 4800 * Math.pow(r(), 1.3), seen = !this.calm && r() < (far ? .5 : .55), fw = quat.rot(S.q || [0, 0, 0, 1], [0, 0, -1]), head = Math.atan2(fw[0], -fw[2]);
    const az = head + (seen ? (r() - .5) * 1.05 : (r() - .5) * 2 * Math.PI), el = seen ? Math.atan2(BASE * 1000 - 60, dist) : .18 + .5 * r(), c = Math.cos(el); this.dir = [Math.sin(az) * c, Math.sin(el), -Math.cos(az) * c];
    const power = (.5 + .5 * r()) * (far ? .45 : 1), a = power * Math.min(1.5, Math.max(.3, Math.sqrt(1500 / dist))) * (.25 + .75 * act), n = this.calm ? 1 : r() < .45 ? 1 : r() < .62 ? 2 : 3; this.strokes = []; let t = this.t;
    for (let i = 0; i < n; i++) { this.strokes.push({ t, len: .03 + .05 * r(), a: this.calm ? a * .30 : a * (i ? .35 + .45 * r() : 1), soft: this.calm }); t += .34 + .22 * r(); }
    this.bolt = seen && dist > 900 ? { n: ++this.n, x: wrap(S.x + Math.sin(az) * dist), z: wrap(S.z - Math.cos(az) * dist), y: S.y || 0, az, dist, seed: r() * 1e6 | 0, a: power } : null;
    this.thunder.push({ delay: dist / 340, dist, power: Math.min(1, power * Math.min(1, .35 + 900 / dist)), pan: Math.sin(az - head) }); this.next = t - this.t + 4 + 10 * Math.pow(r(), 1.2); }
  takeThunder() { const q = this.thunder; this.thunder = []; return q; }
}
