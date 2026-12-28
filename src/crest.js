// Cloud on the hill tops: where it lies, for the fog volume (crest() in wgsl/sky.js). Everything belongs to a place in the world: a mountain that has lost its top in cloud has lost it from every side,
// for the whole lap. Three numbers for every 32 m of land: base = height above sea where the cloud begins, env = the crest as the cloud feels it, drawn out a little on the lee side, amount 0..1.
import { WORLD } from './config.js';
/* Mountains without their top: x, z (m), reach (m), amount, how far the cloud comes down from the summit (m), height of the summit (m). All others are free.
   The summit itself goes out in the colour of the sky on its own surface (cap_mix() in wgsl/sky.js), so nothing there depends on the coarse cells of the fog volume; the volume only carries a thin soft cloud over it, against the sky. */
export const CAPS = [
  [5080, 1650, 640, 1, 125, 678],   // the round mountain north of the moor, 1000 to 1750
  [5530, 3500, 420, .95, 120, 715], // the long ridge south of the snow pass
  [6660, 3560, 460, 1, 130, 579],   // above the stone field
  [4620, 3270, 420, .9, 90, 531],   // straight ahead at 6700
  [4500, 3960, 380, .95, 110, 631], // left of the meadows, 8300 to 8750
  [6300, 5850, 460, .95, 150, 1401], // the left one of the two sunlit summits behind the pass, 2100 to 2500
  [3536, 432, 620, .9, 130, 871],   // far ridge on the side of the sun
  [4144, 16, 520, .8, 110, 771],
  [6576, 8176, 700, .9, 140, 773] ];
const WIND = [1.6, -.7]; // the way the clouds drift, as in sky.js
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const hash = (x, y) => { let h = Math.imul(x, 0x9E3779B1) ^ Math.imul(y, 0x85EBCA77) ^ 0x51ED270B; h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const soft = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), H = (a, b) => hash(((a % n) + n) % n, ((b % n) + n) % n); return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; };
// a: ground, wood: 0..1 how densely the trees stand, both k x k over the torus; road: {length, sample}
export function crestMap(a, wood, road, k = 256) {
  const T = WORLD / k, m = k - 1, n = k * k, F = () => new Float32Array(n), line = f => s => { const o = F(); for (let z = 0; z < k; z++) for (let x = 0; x < k; x++) o[x * k + z] = f(s, z * k, x); return o; }, both = f => { const g = line(f); return s => g(g(s)); };
  const box = R => both((s, o, x) => { let v = 0; for (let i = -R; i <= R; i++) v += s[o + ((x + i) & m)]; return v / (2 * R + 1); }), high = R => both((s, o, x) => { let v = -1e9; for (let i = -R; i <= R; i++) v = Math.max(v, s[o + ((x + i) & m)]); return v; });
  const wide = box(9)(box(11)(a)), round = box(5)(a), top = box(3)(high(5)(a)), near = box(2)(high(2)(a)), w = box(1)(high(2)(wood)), base = F(), amt = F(), env = F(), l = Math.hypot(...WIND), wx = WIND[0] / l, wz = WIND[1] / l;
  const at = (s, x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, p = (j & m) * k, q = ((j + 1) & m) * k; return (s[p + (i & m)] * (1 - f) + s[p + ((i + 1) & m)] * f) * (1 - g) + (s[q + (i & m)] * (1 - f) + s[q + ((i + 1) & m)] * f) * g; };
  // distance from the road, m, up to 400
  const D = F().fill(400), p = {}; for (let s = 0; s < road.length; s += 16) { road.sample(s, p); const cx = p.x / T - .5, cz = p.z / T - .5; for (let z = Math.floor(cz) - 12; z <= cz + 13; z++) for (let x = Math.floor(cx) - 12; x <= cx + 13; x++) { const i = (z & m) * k + (x & m), d = Math.hypot(x - cx, z - cz) * T; if (d < D[i]) D[i] = d; } }
  for (let z = 0; z < k; z++) for (let x = 0; x < k; x++) { const i = z * k + x, h = a[i]; let e = h; for (let t = 1; t < 11; t++) e = Math.max(e, at(a, x - wx * t, z - wz * t) - 5 * t - 2.6 * t * t); env[i] = e; // behind the crest the cloud goes on nearly level and sinks slowly at first
    const out = Math.max(sst(12, 46, h - wide[i]), sst(9, 24, h - round[i])), on = sst(-62, -18, h - near[i]) * out, spur = sst(-95, -34, h - near[i]) * out; // on a crest, and one that stands out of the land
    let A = 0, B = near[i] - 26, W = 1e-3, S = B * W;
    for (const [cx, cz, r, v, deep] of CAPS) { let dx = (x + .5) * T - cx, dz = (z + .5) * T - cz; dx -= WORLD * Math.round(dx / WORLD); dz -= WORLD * Math.round(dz / WORLD); const c = v * (1 - sst(r * .45, r, Math.hypot(dx, dz))); if (c > 0) { const q = c * sst(90, 260, D[i]) * sst(-190, -70, h - top[i]); A = Math.max(A, q); S += (top[i] - deep) * q * 6; W += q * 6; } }
    amt[i] = A; base[i] = S / W; }
  return { base: box(2)(base), env: box(1)(env), amount: box(1)(box(1)(amt)).map(v => Math.min(1, v * 1.3)) };
}
