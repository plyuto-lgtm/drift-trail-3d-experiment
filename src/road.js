// Route + road surface. One closed 30 km loop on the 8192 m torus (class +x,-2z), sampled every ~2 m.
// JS (physics, UI) and WGSL (ROAD_WGSL) evaluate the SAME profile, micro relief and water functions.
import { Edge, LINE, LINE_W, EDGE_WGSL, edgeGPU } from './edge.js';
const WORLD = 8192, wrapD = (v) => v - WORLD * Math.floor(v / WORLD + 0.5), wrap = (v) => v - WORLD * Math.floor(v / WORLD);
const b64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const TYPES = ['none', 'rail', 'wall'], NF = 7, NI = 11;
const sat = (x) => x < 0 ? 0 : x > 1 ? 1 : x, sst = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
const h2 = (x, y, s) => { let h = Math.imul(x, 0x9E3779B1) ^ Math.imul(y, 0x85EBCA77) ^ Math.imul(s, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const fin = h => { h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const n1 = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), k = Math.imul(s, 0xC2B2AE3D), a = fin(Math.imul(i, 0x9E3779B1) ^ k); return a + (fin(Math.imul(i + 1, 0x9E3779B1) ^ k) - a) * u; };
const n2 = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), X = Math.imul(i, 0x9E3779B1), X1 = Math.imul(i + 1, 0x9E3779B1), k = Math.imul(s, 0xC2B2AE3D), Y = Math.imul(j, 0x85EBCA77) ^ k, Y1 = Math.imul(j + 1, 0x85EBCA77) ^ k, a = fin(X ^ Y), c = fin(X ^ Y1), p = a + (fin(X1 ^ Y) - a) * u; return p + (c + (fin(X1 ^ Y1) - c) * u - p) * v; };
const gs = (x, w) => { x /= w; return Math.exp(-x * x); };

export async function loadRoad() { return new Road(await import('../assets/geo/route.js')); }

export class Road {
  constructor(R) {
    this.n = R.N; this.length = R.LEN; this.ds = R.LEN / R.N; this.F = new Float32Array(b64(R.F)); this.I = new Int16Array(b64(R.I)); this.count = R.N;
    this._p = {}; this._q = {}; this._r = {};
  }
  get edge() { return this._e ||= new Edge(this); } // what the edge is like along the lap; made when it is first asked for
  // interpolated raw parameters at s
  _at(s, o) {
    const { F, I, n, ds } = this; let u = s / ds; u -= n * Math.floor(u / n); let i = Math.floor(u); if (i >= n) i = 0; const f = u - Math.floor(u), j = i + 1 === n ? 0 : i + 1, a = i * NF, b = j * NF, c = i * NI, e = j * NI;
    let y1 = F[b + 3]; const y0 = F[a + 3]; y1 -= 2 * Math.PI * Math.round((y1 - y0) / (2 * Math.PI));
    const f2 = f * f, f3 = f2 * f, h1 = 3 * f2 - 2 * f3, g0 = (f3 - 2 * f2 + f) * ds, g1 = (f3 - f2) * ds;
    o.x = wrap(F[a] + wrapD(F[b] - F[a]) * h1 - Math.sin(y0) * g0 - Math.sin(y1) * g1); o.z = wrap(F[a + 1] + wrapD(F[b + 1] - F[a + 1]) * h1 - Math.cos(y0) * g0 - Math.cos(y1) * g1);
    o.y = F[a + 2] + (F[b + 2] - F[a + 2]) * h1 + F[a + 5] * g0 + F[b + 5] * g1;
    o.yaw = mix(y0, y1, f); o.curvature = mix(F[a + 4], F[b + 4], f); o.grade = mix(F[a + 5], F[b + 5], f); o.bank = mix(F[a + 6], F[b + 6], f);
    o.wl = (I[c] + (I[e] - I[c]) * f) * .001; o.wr = (I[c + 1] + (I[e + 1] - I[c + 1]) * f) * .001; o.bl = (I[c + 2] + (I[e + 2] - I[c + 2]) * f) * .001; o.br = (I[c + 3] + (I[e + 3] - I[c + 3]) * f) * .001; o.nl = (I[c + 4] + (I[e + 4] - I[c + 4]) * f) * .001; o.nr = (I[c + 5] + (I[e + 5] - I[c + 5]) * f) * .001;
    o.cl = (I[c + 6] + (I[e + 6] - I[c + 6]) * f) * .001; o.cr = (I[c + 7] + (I[e + 7] - I[c + 7]) * f) * .001; o.el = (I[c + 8] + (I[e + 8] - I[c + 8]) * f) * .001 * 10; o.er = (I[c + 9] + (I[e + 9] - I[c + 9]) * f) * .001 * 10; o.ty = I[c + 10]; o.s = u * ds; o.s0 = s; return o;
  }
  _on(s, o) { return o.s0 === s ? o : this._at(s, o); } // asked again for the same place: only with objects nobody else writes to
  sample(s, out = {}) {
    const o = this._at(s, out), c = Math.sqrt(1 + o.grade * o.grade), sn = Math.sin(o.yaw), cs = Math.cos(o.yaw);
    o.tx = -sn / c; o.ty = o.grade / c; o.tz = -cs / c; o.rx = cs; o.rz = -sn;
    const l = o.left || (o.left = {}), r = o.right || (o.right = {}); l.d = o.bl; l.type = TYPES[o.barL = I_T(this, s) & 3]; r.d = o.br; r.type = TYPES[o.barR = I_T(this, s) >> 2]; return o;
  }
  project(x, z, sHint, out = {}) {
    let s = sHint; const p = this._q, { F, n, ds } = this;
    const scan = () => { let m = 1e18, k = 0; for (let i = 0; i < n; i += 4) { const dx = wrapD(x - F[i * NF]), dz = wrapD(z - F[i * NF + 1]), d = dx * dx + dz * dz; if (d < m) { m = d; k = i; } } s = k * ds; };
    if (s === undefined || s === null || !(s === s)) scan();
    for (let t = 0; t < 2; t++) { let e = 0, d = 0;
      for (let i = 0; i < 12; i++) { this._at(s, p); const dx = wrapD(x - p.x), dz = wrapD(z - p.z), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw); d = dx * cs - dz * sn; e = -(dx * sn + dz * cs); const q = Math.max(.35, 1 + p.curvature * d); let st = e / q; if (st > 12) st = 12; if (st < -12) st = -12; s += st; if (Math.abs(st) < 1e-5) break; }
      if ((Math.abs(d) > 45 || Math.abs(e) > 1) && !t) { scan(); continue; }
      out.d = d; break; }
    out.s = s - this.length * Math.floor(s / this.length); return out;
  }
  // height relative to the centre line; p = raw params at s
  _y(p, s, d) {
    const R = d > 0, a = Math.abs(d), w = R ? p.wr : p.wl, tb = Math.tan(p.bank), cr = .013 * (1 - Math.min(1, Math.abs(p.bank) / .045)), e = Math.min(a, w), sg = R ? 1 : -1;
    let y = -sg * e * tb - cr * (Math.sqrt(e * e + .25) - .5);
    if (a <= w) return y + micro(s, d, this.length);
    const s0 = Math.min(.02, Math.max(-.05, -sg * tb)) - .025, sh = y + s0 * (a - w), N = R ? p.nr : p.nl, cs = R ? p.cr : p.cl, b = a - w, up = N - (y + s0 * 1.3);
    const nat = mix(y + s0 * 1.3, N, (b - 1.3) / Math.max(1, 10.5 - w - 1.3)), cut = sh + .10 * Math.max(0, b - 1.3) + cs * softp(b - 2.5), fill = sh - .72 * softp(b - 1.9);
    const base = b < 1.3 ? sh : Math.min(Math.max(nat, fill), cut);
    return base - .26 * gs(b - 1.9, .42) * sst(.4, 1.4, up) + micro(s, d, this.length) * Math.max(0, 1 - b);
  }
  height(s, d) { const p = this._on(s, this._p); return p.y + this._y(p, s, d); }
  water(s, d) { return water(this._on(s, this._p), s, d, this.length, this.edge.get(s, d, 6)); }
  surface(s, d, out = {}) {
    const p = this._on(s, this._p), a = Math.abs(d), w = d > 0 ? p.wr : p.wl, y0 = this._y(p, s, d), gd = (this._y(p, s, d + .06) - this._y(p, s, d - .06)) / .12;
    const yc = p.y, q = 1 + p.curvature * d, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw); const bw = d > 0 ? p.nr : p.nl, wat = a < w + 1 ? water(p, s, d, this.length, a > w - 2.2 ? this.edge.get(s, d, 6) : 0) : 0;
    const r = this._on(s + .25, this._r), y1 = r.y + this._y(r, s + .25, d), g = (y1 - yc - y0) / (.25 * Math.max(.3, q));
    // up - right*gd - forward*g ; right=(cs,-sn), forward=(-sn,-cs)
    let nx = -cs * gd + sn * g, nz = sn * gd + cs * g; const l = 1 / Math.sqrt(nx * nx + nz * nz + 1);
    out.y = yc + y0; out.nx = nx * l; out.ny = l; out.nz = nz * l; out.water = wat;
    const b = a - w, up = bw > .8;
    if (b <= -.65 || b <= this.edge.asphalt(s, d)) /* the asphalt ends where it is drawn */ { const ln = (Math.abs(b + LINE) < LINE_W + .005 && this.edge.get(s, d, 3) > .3) || Math.abs(a - .12) < .055; out.kind = ln ? 'paint' : 'asphalt'; out.rough = ln ? .0008 : .0016; }
    else if (b < 1.5) { out.kind = 'gravel'; out.rough = .012; } else if (b < 2.6 || !up) { out.kind = 'grass'; out.rough = .03; } else { out.kind = 'rock'; out.rough = .07; }
    return out;
  }
  ahead(s, dist, n, out = new Float32Array(n * 3)) {
    const p = {}; this._at(s, p); let x = 0, z = 0, px = p.x, pz = p.z; const st = dist / (n - 1), sub = Math.max(1, Math.ceil(Math.abs(st) / 1500));
    for (let i = 0; i < n; i++) { if (i) for (let j = 1; j <= sub; j++) { this._at(s + (i - 1 + j / sub) * st, p); x += wrapD(p.x - px); z += wrapD(p.z - pz); px = p.x; pz = p.z; } out[i * 3] = x; out[i * 3 + 1] = z; out[i * 3 + 2] = p.curvature; }
    return out;
  }
  // packed samples for the GPU: 5 vec4 per sample, see ROAD_WGSL
  gpuData() { const { F, I, n } = this, A = new Float32Array(n * 20); for (let i = 0; i < n; i++) { const a = i * NF, c = i * NI, o = i * 20; for (let k = 0; k < 7; k++) A[o + k] = F[a + [0, 1, 2, 3, 4, 5, 6][k]]; A[o + 7] = I[c + 10]; for (let k = 0; k < 8; k++) A[o + 8 + k] = I[c + k] * .001; A[o + 16] = I[c + 8] * .01; A[o + 17] = I[c + 9] * .01; } return A; }
}
const I_T = (r, s) => { let u = s / r.ds; u -= r.n * Math.floor(u / r.n); return r.I[Math.min(r.n - 1, Math.floor(u)) * NI + 10]; };
const softp = (x) => .5 * (x + Math.sqrt(x * x + .09));                 // smooth max(0,x)
const seam = (s, L) => { s -= L * Math.floor(s / L); return sat(Math.min(s, L - s) / 8); };
// long waves (2-3 cm over 20 m), patches (mm), wheel ruts
function micro(s, d, L) {
  const e = seam(s, L), r = d > 4.5 || d < -4.5 ? 0 /* less than a rounding error */ : gs(d - .9, .30) + gs(d - 2.45, .30) + gs(d + .9, .30) + gs(d + 2.45, .30);
  return e * ((n2(s / 19, d / 6, 1) - .5) * .030 + (n2(s / 4.3, d / 1.7, 2) - .5) * .008) - r * .0045;
}
// standing water depth in mm
function water(p, s, d, L, edge = 0 /* how readily it stands at the edge here (edge.js) */) {
  const R = d > 0, w = R ? p.wr : p.wl, a = Math.abs(d), sg = R ? 1 : -1, side = R ? 1 : 0, dry = 1 - .72 * sst(.025, .07, Math.abs(p.grade));
  const film = .22 + .22 * n2(s * .7, d * 1.2, 11), rl = gs(a - .9, .27) + gs(a - 2.45, .27);
  const rut = rl * (.35 + 2.7 * sst(.38, .8, n1(s / 27, 21 + side))) * (.55 + .45 * n2(s / 1.9, d * 2.2, 23)) * (.35 + .65 * dry);
  const fall = sg * p.bank + .012, low = .18 + .82 * sst(-.012, .022, fall);                 // water collects on the low edge
  const nn = n2(s / 11, side * 7.3 + d * .22, 31) * .72 + n2(s / 2.1, d * .9, 32) * .28, pool = (9 - 3 * (1 - edge) * (1 - edge)) * sst(.60 - .20 * edge, .86 - .16 * edge, nn) * sst(w - 2.1, w - .5, a) * (1 - sst(w + .5, w + 1, a)) * low * dry;
  const m = n2(s / 9, d / 2.4, 41) * .75 + n2(s / 1.7, d * 1.1, 42) * .25, mid = 7 * sst(.70, .90, m) * dry * (1 - .7 * sst(.02, .05, Math.abs(p.bank)));
  return Math.min(8, seam(s, L) * (rut + pool + mid) + film);
}

// ---------------------------------------------------------------- GPU side
// const g = roadGPU(ctx, road)  -> { layout, group, buf }   shared by terrain.js, roadsurface.js, props.js...
// Use `groups:[..., g.layout]` and prepend roadWGSL(groupIndex) to your shader.
export function roadGPU(ctx, road) {
  if (ctx.shared.roadGPU) return ctx.shared.roadGPU;
  const data = road.gpuData(), buf = ctx.buffer(data, GPUBufferUsage.STORAGE, 'road'), info = ctx.buffer(new Float32Array([road.n, road.ds, road.length, 0]), GPUBufferUsage.UNIFORM, 'roadInfo');
  const V = 7, layout = ctx.layout([{ binding: 0, visibility: V, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: V, buffer: {} }, { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } }], 'road');
  return ctx.shared.roadGPU = { layout, buf, info, group: ctx.group(layout, [{ buffer: buf }, { buffer: info }, edgeGPU(ctx, road)]) };
}
export const roadWGSL = (g) => /* wgsl */`
@group(${g}) @binding(0) var<storage, read> roadBuf: array<vec4f>;
@group(${g}) @binding(1) var<uniform> roadInfo: vec4f; // count, ds, length
@group(${g}) @binding(2) var<storage, read> edgeBuf: array<vec2u>; // the edge of the asphalt, edge.js
${EDGE_WGSL}struct RoadP { rel: vec3f, yaw: f32, k: f32, g: f32, bank: f32, ty: f32, w: vec2f, b: vec2f, n: vec2f, c: vec2f, e: vec2f, right: vec2f, fwd: vec2f }; // .x = left, .y = right; ty = left + 4*right (0 none, 1 rail, 2 wall)
fn rd_wrap(v: vec2f) -> vec2f { return v - WORLD * floor(v / WORLD + 0.5); }
fn road_at(s: f32) -> RoadP { // centre line point relative to the camera + interpolated parameters
  let n = roadInfo.x; var u = s / roadInfo.y; u -= n * floor(u / n); let i = u32(min(floor(u), n - 1.0)); let f = u - floor(u); let j = select(i + 1u, 0u, i + 1u >= u32(n));
  let a0 = roadBuf[i * 5u]; let b0 = roadBuf[j * 5u]; let a1 = roadBuf[i * 5u + 1u]; let b1 = roadBuf[j * 5u + 1u]; let ds = roadInfo.y;
  let y1 = b0.w - 6.28318531 * round((b0.w - a0.w) / 6.28318531);
  let f2 = f * f; let f3 = f2 * f; let h1 = 3.0 * f2 - 2.0 * f3; let g0 = (f3 - 2.0 * f2 + f) * ds; let g1 = (f3 - f2) * ds;
  let A = rd_wrap(a0.xy - frame.camPos.xz); let D = rd_wrap(b0.xy - a0.xy);
  let xz = A + D * h1 - vec2f(sin(a0.w), cos(a0.w)) * g0 - vec2f(sin(y1), cos(y1)) * g1;
  let y = (a0.z - frame.camPos.y) + (b0.z - a0.z) * h1 + a1.y * g0 + b1.y * g1;
  let q2 = mix(roadBuf[i * 5u + 2u], roadBuf[j * 5u + 2u], f); let q3 = mix(roadBuf[i * 5u + 3u], roadBuf[j * 5u + 3u], f); let q4 = mix(roadBuf[i * 5u + 4u], roadBuf[j * 5u + 4u], f);
  let m1 = mix(a1, b1, f); var o: RoadP; o.rel = vec3f(xz.x, y, xz.y); o.yaw = mix(a0.w, y1, f); o.k = m1.x; o.g = m1.y; o.bank = m1.z; o.ty = a1.w;
  o.w = q2.xy; o.b = q2.zw; o.n = q3.xy; o.c = q3.zw; o.e = q4.xy; o.right = vec2f(cos(o.yaw), -sin(o.yaw)); o.fwd = vec2f(-sin(o.yaw), -cos(o.yaw)); return o;
}
fn rd_h(x: i32, y: i32, s: u32) -> f32 { var h = (bitcast<u32>(x) * 0x9E3779B1u) ^ (bitcast<u32>(y) * 0x85EBCA77u) ^ (s * 0xC2B2AE3Du); h ^= h >> 15u; h *= 0x2C1B3C6Du; h ^= h >> 12u; h *= 0x297A2D39u; h ^= h >> 15u; return f32(h >> 8u) / 16777216.0; }
fn rd_n1(x: f32, s: u32) -> f32 { let i = i32(floor(x)); let f = x - floor(x); return mix(rd_h(i, 0, s), rd_h(i + 1, 0, s), f * f * (3.0 - 2.0 * f)); }
fn rd_n2(x: f32, y: f32, s: u32) -> f32 { let i = i32(floor(x)); let j = i32(floor(y)); var f = vec2f(x - floor(x), y - floor(y)); f = f * f * (3.0 - 2.0 * f); return mix(mix(rd_h(i, j, s), rd_h(i + 1, j, s), f.x), mix(rd_h(i, j + 1, s), rd_h(i + 1, j + 1, s), f.x), f.y); }
fn rd_gs(x: f32, w: f32) -> f32 { let q = x / w; return exp(-q * q); }
fn rd_softp(x: f32) -> f32 { return 0.5 * (x + sqrt(x * x + 0.09)); }
fn rd_seam(s0: f32) -> f32 { let s = s0 - roadInfo.z * floor(s0 / roadInfo.z); return sat(min(s, roadInfo.z - s) / 8.0); }
fn road_micro(s: f32, d: f32) -> f32 {
  let r = rd_gs(d - 0.9, 0.30) + rd_gs(d - 2.45, 0.30) + rd_gs(d + 0.9, 0.30) + rd_gs(d + 2.45, 0.30);
  return rd_seam(s) * ((rd_n2(s / 19.0, d / 6.0, 1u) - 0.5) * 0.030 + (rd_n2(s / 4.3, d / 1.7, 2u) - 0.5) * 0.008) - r * 0.0045;
}
// height above the centre line at lateral d, natural ground outside 10 m given by nat (relative) with weight wn
fn road_y_nat(p: RoadP, s: f32, d: f32, natIn: f32, wn: f32) -> f32 {
  let R = d > 0.0; let a = abs(d); let w = select(p.w.x, p.w.y, R); let sg = select(-1.0, 1.0, R); let tb = tan(p.bank); let cr = 0.013 * (1.0 - min(1.0, abs(p.bank) / 0.045)); let e = min(a, w);
  let y = -sg * e * tb - cr * (sqrt(e * e + 0.25) - 0.5);
  if (a <= w) { return y + road_micro(s, d); }
  let s0 = clamp(-sg * tb, -0.05, 0.02) - 0.025; let b = a - w; let sh = y + s0 * b; let N = select(p.n.x, p.n.y, R); let cs = select(p.c.x, p.c.y, R); let up = N - (y + s0 * 1.3);
  let nat = mix(mix(y + s0 * 1.3, N, (b - 1.3) / max(1.0, 10.5 - w - 1.3)), natIn, wn);
  let cut = sh + 0.10 * max(0.0, b - 1.3) + cs * rd_softp(b - 2.5); let fill = sh - 0.72 * rd_softp(b - 1.9);
  let base = select(min(max(nat, fill), cut), sh, b < 1.3);
  return base - 0.26 * rd_gs(b - 1.9, 0.42) * smoothstep(0.4, 1.4, up) + road_micro(s, d) * max(0.0, 1.0 - b);
}
fn road_y(p: RoadP, s: f32, d: f32) -> f32 { return road_y_nat(p, s, d, 0.0, 0.0); } // identical to road.surface().y - centre height
fn road_rel(p: RoadP, s: f32, d: f32) -> vec3f { return p.rel + vec3f(p.right.x * d, road_y(p, s, d), p.right.y * d); }
`;
