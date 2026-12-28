// What the edge of the road is like, every half metre of the lap, left and right by itself. One table for all: the asphalt shader and the ground shader read it as a buffer
// (EDGE_WGSL), the plants, the stones and the physics ask edge.at(). All lengths in metres, measured from the edge of the carriageway in route.js (wl, wr); minus: towards the middle.
//   out   where the asphalt ends in the large, waves of 15 to 40 m            bite  what has broken away of it, 1 to 6 m long, up to 45 cm (always minus)
//   veg   where moss, grass and forest floor begin: 1.2 behind a wide shoulder, -.6 far in on the asphalt    line  what is left of the edge line, 0 .. 1, with gaps
//   cov   how far grit, earth or needles lie over the asphalt                 land  where the material of the edge hands over to the ground behind it
//   pool  how readily water stands at the edge, on both sides of it, 0 .. 1    rag   how ragged and cracked the outline is, 0 cut clean .. 1
//   pics  which two photographic strips (assets/tex/edge_*.webp) lie here: a, b and the share w of b
import { ZONES, snowAt } from './regions.js';
export const LINE = .36, LINE_W = .06; // the edge line: its middle inside the edge of the carriageway, half its width
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, sst = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
const h1 = (i, s) => { let h = Math.imul(i, 0x9E3779B1) ^ Math.imul(s, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
export const TYPES = ['clean', 'broken', 'gravel', 'grown', 'washed', 'flooded'];
//            out  wave  bite  veg  line  cov  land pool  rag
const T = [[ .13, .03, .02,  .62, 1.00, .08, .70, .08, .04],   // clean: new asphalt that runs on 45 cm behind the line
           [-.03, .19, .36,  .62,  .52, .55, .80, .34, 1.0],   // broken: bites and loose pieces, gravel behind
           [ .00, .17, .18, 1.05,  .55, .85, 1.00, .30, .75],  // gravel: a wide shoulder, grit in fans
           [-.05, .20, .16,  .02,  .34, .70, .60, .14, .85],   // grown: moss and grass come in from the side in tongues
           [-.04, .20, .10,  .42,  .16, 1.10, .85, .24, .85],  // washed: earth, or needles in the forest, lies over it: the edge can hardly be seen
           [-.02, .18, .24,  .80,  .38, .60, .90, 1.0, .85]];  // flooded: puddles half on the road, half on the shoulder
export const STRIPS = ['broken', 'gravel', 'grown', 'needles', 'earth']; // the pictures; each 7.38 m long and 2 m wide, the edge of the asphalt in the middle
// how often each of them comes, by the kind of landscape
const W = { mixed: [.3, 3, 3, 2, 1.4, 1.2], green: [.3, 2.4, 2.4, 4, .8, 1.2], moor: [.2, 3, 3, 2.4, .9, 1.7], snow: [.2, 2, 3, .3, .2, .6], stone: [.2, 3, 4.5, .4, 1.3, 1], meadow: [.3, 2.2, 2.4, 3.6, .6, 2], lake: [.3, 2.4, 3.6, 2.6, .5, 1.6],
  spruce: [.1, 1.8, .9, 1.7, 5, 1.2], dead: [.1, 2.2, 1, 1.8, 3.6, 2], birch: [.2, 1.8, 1.2, 2, 3.6, 1.2], gold: [.2, 1.8, 1.2, 1.7, 4, 1.2], snowwood: [.2, 2, 2, .8, 1, .6] };
const NEEDLES = new Set(['spruce', 'dead', 'birch', 'gold', 'snowwood']), LINES = { stone: .5, spruce: .45, dead: .5, birch: .7, gold: .8, moor: .85 }; // in the old narrow parts nobody has painted for a long time
const line = (n, ds, l, k) => { const o = new Float32Array(n), m = Math.ceil(n * ds / l) + 2, V = new Float32Array(m); for (let i = 0; i < m; i++) V[i] = h1(i, k); for (let i = 0, q = ds / l; i < n; i++) { const x = i * q, j = x | 0, f = x - j, a = V[j]; o[i] = a + (V[j + 1] - a) * f * f * (3 - 2 * f); } return o; }; // value noise with cells of l metres, all rows at once
const zone = s => { let k = ZONES[0][2]; for (const z of ZONES) if (s >= z[0] && s < z[1]) k = z[2]; return k; };
const NP = 9, KEYS = ['out', 'bite', 'veg', 'line', 'cov', 'land', 'pool', 'rag'];
export class Edge {
  constructor(road) { const L = this.len = road.length, n = this.n = 192 * Math.max(2, Math.round(L / 96)), ds = this.ds = L / n; this.D = [new Float32Array(n * 8), new Float32Array(n * 8)]; this.P = [new Uint8Array(n * 2), new Uint8Array(n * 2)]; this.M = [new Float32Array(n), new Float32Array(n)]; this.stretch = [[], []]; const p = {}, K = new Float32Array(n), Kb = new Float32Array(n), bar = [new Uint8Array(n), new Uint8Array(n)];
    for (let i = 0; i < n; i++) { road.sample(i * ds, p); K[i] = p.curvature || 0; bar[0][i] = p.barL || 0; bar[1][i] = p.barR || 0; } { let v = 0; const r = 14; for (let i = -r; i < n; i++) { v += K[(i + r + n) % n]; if (i - r - 1 >= -r) v -= K[(i - r - 1 + n) % n]; if (i >= 0) Kb[i] = v / (2 * r + 1); } }
    // short places with a clean edge on both sides: the start, and new asphalt here and there
    const clean = [[L - 45, L + 50]]; for (let c = 1; c < 9; c++) { const s = L * (c + .7 * (h1(c, 301) - .5)) / 9; if (snowAt(s) < .05) clean.push([s, s + 26 + 26 * h1(c, 302)]); } this.clean = clean;
    for (let q = 0; q < 2; q++) { const side = q ? 1 : -1, S = this.stretch[q], D = this.D[q], P = this.P[q], M = this.M[q]; let s = 0, last = -1, j = 0; const tight = i => -side * Kb[i % n] > .0115 /* the inside of a real bend */, run = s => { let i = Math.floor(s / ds), k = 0; const t = tight(i); while (k < 400 && tight(i + k) === t) k++; return [t, k * ds]; }; while (s < L) { const [cut, to] = run(s); let l = cut ? Math.max(30, to + 6) : 30 + 150 * h1(j, 310 + q) ** 1.7; if (!cut && to < l + 24) l = Math.max(30, to - 4); if (L - s - l < 30) l = L - s; const i = Math.floor((s + l / 2) / ds) % n, w = [...(W[zone(s + l / 2)] || W.mixed)], inn = sst(.003, .012, -side * Kb[i]), b = bar[q][i];
        w[1] *= 1 + inn; w[2] *= 1 + 3 * inn; w[3] *= 1 - .96 * inn; w[4] *= 1 - .4 * inn; /* the inside of bends is cut by wheels: gravel */ if (b === 2) w[4] *= 1.9; if (b === 1) { w[2] *= 1.4; w[4] *= .6; } if (last >= 0) w[last] *= .12; let r = h1(j, 312 + q) * w.reduce((a, c) => a + c, 0), t = 0; while (t < 5 && (r -= w[t]) > 0) t++; if (cut) t = h1(j, 318 + q) < .72 ? 2 : 1; S.push({ a: s, b: s + l, type: t, pic: t === 4 ? (NEEDLES.has(zone(s + l / 2)) ? 3 : 4) : t === 5 ? (h1(j, 316 + q) < .5 ? 0 : 1) : t === 0 ? 1 : t - 1 }); last = t; s += l; j++; }
      const V = new Float64Array(NP), E = 9, N_ = (l, c) => line(n, ds, l, c + q), A1 = N_(11, 320), A2 = N_(2.6, 322), A3 = N_(3.3, 324), A4 = N_(1.25, 326), A5 = N_(37, 328), A6 = N_(14, 330), A7 = N_(1.7, 332), A8 = N_(1.6, 334), A9 = N_(13, 336), B1 = N_(.9, 338), B2 = N_(170, 340), B3 = N_(23, 342), B4 = N_(5.5, 344), B5 = N_(7.7, 346), B6 = N_(17, 348), B7 = N_(2.1, 350), B8 = N_(6.3, 352), B9 = N_(10, 354), C1 = N_(4, 356), C2 = N_(9.4, 358), C3 = N_(21, 360); let m = 0, zi = 0; for (let i = 0; i < n; i++) { const s = i * ds; while (m < S.length - 1 && s >= S[m].b) m++; const A = S[m], B = S[(m + 1) % S.length], C = S[(m + S.length - 1) % S.length], kb = s > A.b - E ? .5 * sst(A.b - E, A.b + E, s) * 2 : 0, kc = s < A.a + E ? (1 - sst(A.a - E, A.a + E, s)) : 0; let kn = 0; for (const [a, b] of clean) for (let x = s; x <= s + L; x += L) if (x > a - 6 && x < b + 6) kn = Math.max(kn, sst(a - 5, a + 3, x) * (1 - sst(b - 3, b + 5, x)));
        for (let k = 0; k < NP; k++) { let v = T[A.type][k]; if (kb > 0) v = mix(v, T[B.type][k], kb); if (kc > 0) v = mix(v, T[C.type][k], kc); V[k] = mix(v, T[0][k], kn); }
        P[i * 2] = kc > 0 ? C.pic : A.pic; P[i * 2 + 1] = kc > 0 ? A.pic : B.pic; M[i] = kc > 0 ? 1 - kc : kb; if (P[i * 2] === P[i * 2 + 1]) M[i] = 0;
        while (zi < ZONES.length - 1 && s >= ZONES[zi][1]) zi++; const z = ZONES[zi][2], inn = sst(.003, .013, -side * Kb[i]) * (1 - kn), sn = snowAt(s), o = i * 8;
        const rag = V[8], g = A1[i] * .55 + A2[i] * .45, m1 = A3[i], m2 = A4[i];
        D[o] = V[0] + V[1] * (1.3 * A5[i] + .7 * A6[i] - 1) - .05 * inn;
        D[o + 1] = -V[2] * (1 + .4 * inn) * (.80 * sst(.46, .86, m1) + .38 * sst(.52, .92, m2)) + rag * .09 * (A7[i] - .5) - (1 - kn) * .24 * sst(.58, .84, C2[i]); // long shallow ones can still be seen a hundred metres ahead
        D[o + 1] = Math.max(D[o + 1], -.58);
        const tongue = sst(.34, .82, g) * (.35 + .65 * A8[i]); D[o + 2] = Math.max(-.62, Math.min(1.2, V[3] + .22 * inn + .40 * (1 - kn) * (A9[i] - .5) + (1 - kn) * (.20 - .66 * tongue) * sst(.9, .1, V[3]) + .16 * (B1[i] - .5)));
        const lk = Math.min(1, 2.0 * V[4]) * (LINES[z] || 1) * (1 - .45 * inn) * (kn > .5 ? 1 : 1 - .8 * sst(.60, .72, B2[i])), gap = B3[i] * .55 + B4[i] * .45; D[o + 3] = mix(sst(.76 - .56 * lk, .92 - .56 * lk, .12 + .76 * gap) * (.32 + .40 * lk), 1, kn * kn); // stretches of some metres are gone, others only worn
        const fan = B5[i], wash = sst(.60, .84, B6[i]) * (bar[q][i] === 2 || inn > .4 ? 1 : .55); D[o + 4] = Math.min(1.9, (V[5] + .5 * inn) * (.18 + 1.35 * fan * fan + .45 * B7[i]) + 1.1 * wash * (1 - kn) * (.35 + V[5]));
        D[o + 5] = Math.min(1.08, V[6] + .10 * inn + .30 * (B8[i] - .5) + .34 * (C3[i] - .5)); D[o + 6] = sat(V[7] * (.30 + 1.05 * sst(.36, .62, B9[i]))); D[o + 7] = rag;
        if (D[o + 3] > .25) { const l = sst(.25, .5, D[o + 3]); D[o] = Math.max(D[o], mix(-.4, -.04, l)); D[o + 1] = Math.max(D[o + 1], mix(-.62, -.22, l)); } // where the line is left there is asphalt beyond it
        if (sn > 0) { D[o + 5] = mix(D[o + 5], .45, sn); D[o + 2] = mix(D[o + 2], .30 + .2 * (C1[i] - .5), sn); D[o + 3] *= 1 - sn; D[o + 4] = mix(D[o + 4], .25, sn); D[o + 6] *= 1 - sn; } } } 
    // one side always shows the way, also in fog and in a cloudburst: where neither has a line nor pale gravel, the better one keeps a worn line
    const need = new Float32Array(n), pale = (q, i) => this.D[q][i * 8 + 3] > .35 || (this.P[q][i * 2] % 3 === 1 && this.D[q][i * 8 + 2] > .8); for (let i = 0; i < n; i++) need[i] = pale(0, i) || pale(1, i) || snowAt(i * ds) > .3 ? 0 : 1; let v = 0; const r = 8, m = new Float32Array(n); for (let i = -r; i < n; i++) { v += need[(i + r) % n]; if (i - r - 1 >= -r) v -= need[(i - r - 1 + n) % n]; if (i >= 0) m[i] = Math.min(1, 2 * v / (2 * r + 1)); }
    for (let i = 0, q = 1; i < n; i++) { if (m[i] <= 0) { q = this.stretch[1].find(t => i * ds < t.b)?.type === 4 ? 0 : 1; continue; } const D = this.D[q], o = i * 8, l = m[i] * (.42 + .16 * h1(i >> 3, 370)); if (l > D[o + 3]) { D[o + 3] = l; D[o] = Math.max(D[o], mix(D[o], -.02, m[i])); D[o + 1] = Math.max(D[o + 1], mix(-.6, -.18, m[i])); } } }
  // the eight values at s, side < 0 left
  at(s, side, o = {}) { const n = this.n, D = this.D[side > 0 ? 1 : 0]; let u = s / this.ds; u -= n * Math.floor(u / n); const i = Math.min(n - 1, Math.floor(u)), f = u - i, a = i * 8, b = (i + 1 === n ? 0 : i + 1) * 8; for (let k = 0; k < 8; k++) o[KEYS[k]] = D[a + k] + (D[b + k] - D[a + k]) * f; return o; }
  // how far the asphalt really reaches (without the fine grain of the outline), and where the plants begin
  asphalt(s, side) { const n = this.n, D = this.D[side > 0 ? 1 : 0]; let u = s / this.ds; u -= n * Math.floor(u / n); const i = Math.min(n - 1, Math.floor(u)), f = u - i, a = i * 8, b = (i + 1 === n ? 0 : i + 1) * 8; return (D[a] + D[a + 1]) * (1 - f) + (D[b] + D[b + 1]) * f; }
  get(s, side, k) { const n = this.n, D = this.D[side > 0 ? 1 : 0]; let u = s / this.ds; u -= n * Math.floor(u / n); const i = Math.min(n - 1, Math.floor(u)), f = u - i, b = i + 1 === n ? 0 : i + 1; return D[i * 8 + k] * (1 - f) + D[b * 8 + k] * f; }
  name(s, side) { const S = this.stretch[side > 0 ? 1 : 0]; for (const [a, b] of this.clean) if ((s >= a && s < b) || (s + this.len >= a && s + this.len < b)) return 'clean'; return TYPES[S.find(t => s >= t.a && s < t.b)?.type ?? 0]; }
  // for the shaders: two u32 a side and row, first the left side
  gpuData() { const n = this.n, A = new Uint32Array(n * 4), sb = v => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255, ub = (v, k = 255) => Math.round(sat(v) * k); for (let q = 0; q < 2; q++) for (let i = 0, D = this.D[q], P = this.P[q], M = this.M[q]; i < n; i++) { const o = i * 8, w = i * 4 + q * 2; A[w] = (sb(D[o] / .6) | sb(D[o + 1] / .6) << 8 | sb(D[o + 5] / 1.2) << 16 | sb(D[o + 3]) << 24) >>> 0;
      A[w + 1] = (ub(D[o + 4] / 2) | ub(D[o + 6], 15) << 8 | ub(D[o + 7], 15) << 12 | ub(M[i]) << 16 | P[i * 2] << 24 | P[i * 2 + 1] << 28) >>> 0; } return A; }
}
// declare `edgeBuf: array<vec2u>` first; row: place along the road in half metres, q: 0 left, 1 right
export const EDGE_WGSL = /* wgsl */`
struct Edge { out: f32, bite: f32, land: f32, line: f32, cov: f32, pool: f32, rag: f32, w: f32, a: u32, b: u32 };
fn edge_at(row: f32, q: u32) -> Edge { let n = arrayLength(&edgeBuf) / 2u; let r = floor(row); let f = row - r; let i = u32(i32(r) + i32(n)) % n; let j = (i + 1u) % n; let A = edgeBuf[i * 2u + q]; let B = edgeBuf[j * 2u + q];
  let a = mix(unpack4x8snorm(A.x), unpack4x8snorm(B.x), f); let u = vec2f(vec2u(A.y, B.y) & vec2u(255u)); let p = vec2f((vec2u(A.y, B.y) >> vec2u(8u)) & vec2u(15u)); let g = vec2f((vec2u(A.y, B.y) >> vec2u(12u)) & vec2u(15u)); let w = vec2f((vec2u(A.y, B.y) >> vec2u(16u)) & vec2u(255u)) / 255.0;
  return Edge(a.x * 0.6, a.y * 0.6, a.z * 1.2, max(a.w, 0.0), mix(u.x, u.y, f) / 127.5, mix(p.x, p.y, f) / 15.0, mix(g.x, g.y, f) / 15.0, select(w.x, mix(w.x, w.y, f), (A.y >> 24u) == (B.y >> 24u)), (A.y >> 24u) & 15u, A.y >> 28u); }
`;
// the table as a buffer, made once for all who read it
export const edgeGPU = (ctx, road) => ctx.shared.edgeBuf ||= { buffer: ctx.buffer(road.edge.gpuData(), GPUBufferUsage.STORAGE, 'edge') };
