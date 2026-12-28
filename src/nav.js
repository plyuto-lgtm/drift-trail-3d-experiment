// Navigation shared by the centre screen and the corner map: the bends of the route, one arrow for the next bend, contour lines of the land.
import { LAKE, lakes } from './lake.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lists = new WeakMap();
/* Every bend of the route, found once: start and end (m along the road), side (+1 left), whole turn in radians, tightest radius. */
export function bends(road) { let B = lists.get(road); if (B) return B; B = []; const L = road.length, n = Math.ceil(L / 4), st = L / n, a = road.ahead(0, L, n + 1), k = i => { i = (i + n) % n; return (a[((i + n - 1) % n) * 3 + 2] + 2 * a[i * 3 + 2] + a[((i + 1) % n) * 3 + 2]) / 4; };
  let c = null; for (let i = 0; i <= n; i++) { const v = i < n ? k(i) : 0, m = Math.abs(v), sg = Math.sign(v); if (c && (sg !== c.side || m < 1 / 230)) { B.push(c); c = null; } if (!c && m > 1 / 150) c = { s0: i * st, s1: 0, side: sg, turn: 0, k: 0 }; if (c) { c.turn += m * st; c.k = Math.max(c.k, m); c.s1 = (i + 1) * st; } }
  const M = []; for (const b of B) { const p = M[M.length - 1]; if (p && p.side === b.side && b.s0 - p.s1 < 14) { p.s1 = b.s1; p.turn += b.turn; p.k = Math.max(p.k, b.k); } else M.push(b); } // one bend with a short breath in the middle is one bend
  B = M.filter(b => b.turn > .28); B.forEach(b => { b.r = 1 / b.k; b.hard = clamp((1 / b.r - 1 / 150) / (1 / 26 - 1 / 150), 0, 1); }); lists.set(road, B); return B; }
/* The bend to prepare for: the one ahead, or the one we are in until its first half is nearly done. out.d: metres to its start, 0 inside. */
export function nextBend(road, s, out = {}) { const B = bends(road), L = road.length; if (!B.length) return null; s -= L * Math.floor(s / L); const end = b => b.s0 + (b.s1 - b.s0) * .4; let lo = 0, hi = B.length; while (lo < hi) { const m = lo + hi >> 1; if (end(B[m]) > s) hi = m; else lo = m + 1; }
  const at = i => B[i % B.length].s0 + (i >= B.length ? L : 0); { const b = B[lo % B.length], c = B[(lo + 1) % B.length]; if (c.turn > 2 * b.turn && c.hard > b.hard + .2 && at(lo + 1) - at(lo) - b.s1 + b.s0 < 45) lo++; } // a kink just before a hairpin is not worth an arrow
  out.b = B[lo % B.length]; out.d = Math.max(0, at(lo) - s); return out; }
export const metres = d => d < 995 ? String(Math.round(d / 10) * 10) : (d / 1000).toFixed(1);
/* Path of a strip along the points a..b; w(i): full width there. Sample b is shared with the next strip, so two strips in a row leave no gap. */
export function strip(g, X, Y, n, a, b, w) { const put = (i, k, first) => { const h = Math.max(0, i - 1), j = Math.min(n - 1, i + 1), dx = X[j] - X[h], dy = Y[j] - Y[h], l = k * w(i) / 2 / (Math.sqrt(dx * dx + dy * dy) || 1); first ? g.moveTo(X[i] - dy * l, Y[i] + dx * l) : g.lineTo(X[i] - dy * l, Y[i] + dx * l); };
  g.beginPath(); for (let i = a; i <= b; i++) put(i, 1, i === a); for (let i = b; i >= a; i--) put(i, -1); g.closePath(); }
/* Arrow for a bend in a 32-unit box: straight in, round by the angle the road really turns, small radius for a tight one. d: shaft (stroke w), h: head (fill), x: left edge. */
const arrows = new Map();
export function bendArrow(b) { const deg = clamp(Math.round(b.turn * 57.3 / 10) * 10, 30, 170), rad = clamp(Math.round(3.2 + b.r * .105), 5, 14), key = b.side * (deg * 100 + rad); let q = arrows.get(key); if (q) return q; const t = deg / 57.2958, sd = -b.side, P = [[0, 9 + (deg > 120 ? 3 : 0)], [0, 0]]; // canvas: x right, y down
  for (let i = 1; i <= 14; i++) { const f = t * i / 14; P.push([sd * rad * (1 - Math.cos(f)), -rad * Math.sin(f)]); } const e = P[P.length - 1], u = [sd * Math.sin(t), -Math.cos(t)], ex = deg > 120 ? 3.4 : 1.6; e[0] += u[0] * ex; e[1] += u[1] * ex; const H = [[e[0] + u[0] * 9, e[1] + u[1] * 9], [e[0] - u[1] * 6.2, e[1] + u[0] * 6.2], [e[0] + u[1] * 6.2, e[1] - u[0] * 6.2]];
  const all = P.concat(H), lim = i => [Math.min(...all.map(p => p[i])) - (i ? 0 : 2.3), Math.max(...all.map(p => p[i])) + (i ? 0 : 2.3)], [x0, x1] = lim(0), [y0, y1] = lim(1), sc = Math.min(1.25, 30 / Math.max(x1 - x0, y1 - y0)), f = p => `${((p[0] - (x0 + x1) / 2) * sc + 16).toFixed(2)} ${((p[1] - (y0 + y1) / 2) * sc + 16).toFixed(2)}`;
  P.push([e[0] + u[0], e[1] + u[1]]); /* the shaft ends inside the head: no seam */ q = { d: 'M' + P.map(f).join('L'), h: 'M' + H.map(f).join('L') + 'Z', w: 4.6 * sc, x: (x0 - (x0 + x1) / 2) * sc + 16 }; arrows.set(key, q); return q; }

/* Contour lines and lake shores of the 4 m height map (2048 x 2048, wraps round), one 256 m tile at a time and kept for the whole drive.
   A tile is a list of lines { lv: height, p: [x, z, ...] in metres from the tile corner } and a list of water polygons. */
const G = 16, STEP = 16, RISE = 40, E = 2 * G * (G + 1);
export class Relief {
  constructor(H) { this.H = H; this.n = Math.round(Math.sqrt(H.length)); this.tiles = new Map(); this.v = new Float32Array((G + 1) ** 2); this.w = new Float32Array((G + 3) ** 2); this.A = new Int16Array(E); this.B = new Int16Array(E); this.q = new Float32Array(E * 2); }
  static SIZE = G * STEP;
  key(ix, iz) { const m = this.n * 4 / Relief.SIZE; return ((iz % m + m) % m) * m + (ix % m + m) % m; }
  get(ix, iz) { return this.tiles.get(this.key(ix, iz)); }
  make(ix, iz) { const { H, n, v, A, B, q } = this, M = n - 1, W = G + 1, t = { lines: [], water: [] }; let lo = 1e9, hi = -1e9; // heights at the nodes: mean of 16 m x 16 m, the lines stay calm
    const w = this.w, D = G + 3; for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { let h = 0; const x = (ix * G + i - 1) * 4 - 2, z = (iz * G + j - 1) * 4 - 2; for (let b = 0; b < 4; b++) { const o = (z + b & M) * n; h += H[o + (x & M)] + H[o + (x + 1 & M)] + H[o + (x + 2 & M)] + H[o + (x + 3 & M)]; } w[j * D + i] = h / 16; }
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const o = (j + 1) * D + i + 1, h = (4 * w[o] + 2 * (w[o - 1] + w[o + 1] + w[o - D] + w[o + D]) + w[o - D - 1] + w[o - D + 1] + w[o + D - 1] + w[o + D + 1]) / 16; v[j * W + i] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
    const run = (lv, water) => { A.fill(-1); B.fill(-1); const put = (a, b) => { A[a] < 0 ? A[a] = b : B[a] = b; A[b] < 0 ? A[b] = a : B[b] = a; };
      const he = (i, j) => j * G + i, ve = (i, j) => G * W + j * W + i, cut = (a, b) => (lv - a) / (b - a);
      for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const h = v[j * W + i] >= lv; if (i < G && h !== v[j * W + i + 1] >= lv) { const e = he(i, j); q[e * 2] = (i + cut(v[j * W + i], v[j * W + i + 1])) * STEP; q[e * 2 + 1] = j * STEP; } if (j < G && h !== v[(j + 1) * W + i] >= lv) { const e = ve(i, j); q[e * 2] = i * STEP; q[e * 2 + 1] = (j + cut(v[j * W + i], v[(j + 1) * W + i])) * STEP; } }
      const cell = (i, j) => { const o = j * W + i; return (v[o] >= lv) + 2 * (v[o + 1] >= lv) + 4 * (v[o + W + 1] >= lv) + 8 * (v[o + W] >= lv); };
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const o = j * W + i, k = cell(i, j), T = he(i, j), R = ve(i + 1, j), D = he(i, j + 1), L = ve(i, j); if (k === 0 || k === 15) continue; const f = k > 7 ? 15 - k : k; if (f === 5) { if (((v[o] + v[o + 1] + v[o + W + 1] + v[o + W]) / 4 >= lv) === (k === 5)) { put(T, R); put(L, D); } else { put(T, L); put(R, D); } } else f === 1 ? put(T, L) : f === 2 ? put(T, R) : f === 4 ? put(R, D) : f === 3 ? put(L, R) : f === 6 ? put(T, D) : put(L, D); }
      // where the drawn curve crosses the side e of a cell: it runs on the middles of the pieces and is only held at the edge of the tile, where the next one goes on
      const on = (e, k) => B[e] < 0 ? q[e * 2 + k] : (2 * q[e * 2 + k] + q[A[e] * 2 + k] + q[B[e] * 2 + k]) / 4;
      if (water) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = cell(i, j); if (k === 15) continue; const p = [], C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], S = [he(i, j), ve(i + 1, j), he(i, j + 1), ve(i, j)]; let e0 = 0, was = -1; while (k >> e0 & 1) e0++;
        for (let n = 0; n < 4; n++) { const e = e0 + n & 3, u = k >> e & 1, w = k >> (e + 1 & 3) & 1, c = S[e]; if (!u) p.push(C[e][0] * STEP, C[e][1] * STEP); if (u === w) continue; const x = on(c, 0), z = on(c, 1); if (u) p.push((on(was, 0) + x + q[was * 2] + q[c * 2]) / 4, (on(was, 1) + z + q[was * 2 + 1] + q[c * 2 + 1]) / 4); p.push(x, z); was = c; } t.water.push(p); }
      const walk = (e, first) => { const p = []; let prev = -1; const c = first ? null : [on(e, 0), on(e, 1)]; while (e >= 0) { p.push(q[e * 2], q[e * 2 + 1]); const a = A[e], b = B[e]; A[e] = B[e] = -2; const nx = a !== prev && a >= 0 && A[a] !== -2 ? a : b >= 0 && b !== prev && A[b] !== -2 ? b : -1; prev = e; e = nx; } const l = p.length; if (l > (first ? 2 : 12)) { const o = c ? [...c] : [p[0], p[1]];
        for (let i = 0; i < l - (c ? 0 : 2); i += 2) o.push((p[i] + p[(i + 2) % l]) / 2, (p[i + 1] + p[(i + 3) % l]) / 2); c ? o.push(...c) : o.push(p[l - 2], p[l - 1]); t.lines.push({ lv, p: Float32Array.from(o) }); } }; // the middles of the pieces: even steps, no corner where a line passes close to a node; the drawing rounds them
      for (let e = 0; e < E; e++) if (A[e] >= 0 && B[e] === -1) walk(e, true); for (let e = 0; e < E; e++) if (A[e] >= 0) walk(e, false); };
    for (let lv = Math.max(RISE, Math.ceil(lo / RISE) * RISE); lv < hi; lv += RISE) run(lv, false); if (lo < LAKE) { const K = lakes(H); let wet = 0; for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) if (K.at((ix * G + i & 511) * STEP, (iz * G + j & 511) * STEP) > 30) v[j * W + i] = LAKE + 9; else wet++; if (wet) run(LAKE, true); } this.tiles.set(this.key(ix, iz), t); return t; }
}
Relief.LAKE = LAKE; Relief.RISE = RISE;
