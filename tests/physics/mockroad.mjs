// Stand-in for src/road.js with the same API: a closed mountain loop (two point-symmetric halves) and an endless flat pad.
const WORLD = 8192, wrap = v => ((v % WORLD) + WORLD) % WORLD, wd = v => { v = wrap(v); return v >= 4096 ? v - WORLD : v; };
const sm = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
// [radius (+ left), angle deg]  or [0, straight length]
const HALF = [[0, 160], [70, 60], [-55, 70], [0, 60], [40, 95], [0, 50], [-15, 175], [0, 45], [16, 170], [0, 90], [-90, 60], [120, 70], [-45, 100], [0, 70], [40, 180], [0, 60], [-110, 50], [0, 40]];
export class MockRoad {
  constructor(o = {}) {
    this.o = { wet: true, puddles: true, ...o };
    const segs = HALF.map(a => a.slice()); let sum = 0; for (const [r, a] of segs) if (r) sum += Math.sign(r) * a;
    segs.push([60, 180 - sum], [0, 80]); // net turn of a half is +180 deg, so two halves close exactly
    const h = 0.05, K = [];
    for (let rep = 0; rep < 2; rep++) for (const [r, a] of segs) {
      if (!r) { for (let i = 0; i < a / h; i++) K.push(0); continue; }
      const k = Math.sign(a) / r, th = Math.abs(a) * Math.PI / 180, R = Math.abs(r), arc = th * R, tr = Math.min(arc * 0.45, 6 + R * 0.25), n = Math.round((arc + tr) / h);
      let q = 0; const t0 = K.length; for (let i = 0; i < n; i++) { const s = (i + .5) * h, v = Math.min(1, s / tr, (arc + tr - s) / tr); K.push(k * v); q += v * h / R; }
      const f = th / q; for (let i = t0; i < K.length; i++) K[i] *= f; // exact angle
    }
    const n = K.length, N = Math.floor(n / 10); this.ds = 0.5; this.N = N; this.length = N * 0.5;
    this.X = new Float64Array(N + 1); this.Z = new Float64Array(N + 1); this.Yw = new Float64Array(N + 1); this.K = new Float64Array(N + 1);
    let x = 4000, z = 4000, y = 0;
    for (let i = 0; i <= N * 10; i++) {
      if (i % 10 === 0) { const j = i / 10; this.X[j] = x; this.Z[j] = z; this.Yw[j] = y; this.K[j] = K[i % n]; }
      const k = K[i % n]; y += k * h / 2; x -= Math.sin(y) * h; z -= Math.cos(y) * h; y += k * h / 2;
    }
    this.gap = Math.hypot(this.X[N] - this.X[0], this.Z[N] - this.Z[0]);
    this.w = 2 * Math.PI / this.length; this.pud = [];
    if (this.o.puddles) for (let s = 90; s < this.length; s += 310) this.pud.push([s, 2.4, 9, 0.9, 6.5]);
  }
  _y(s) { const w = this.w; return 300 + 0.045 / (2 * w) * Math.sin(2 * w * s) + 0.025 / (9 * w) * Math.sin(9 * w * s); }
  _g(s) { const w = this.w; return 0.045 * Math.cos(2 * w * s) + 0.025 * Math.cos(9 * w * s); }
  sample(s, o = {}) {
    const L = this.length; s = ((s % L) + L) % L; const f = s / this.ds, i = Math.min(this.N - 1, Math.floor(f)), t = f - i;
    const yaw = this.Yw[i] + (this.Yw[i + 1] - this.Yw[i]) * t, k = this.K[i] + (this.K[i + 1] - this.K[i]) * t, g = this._g(s), c = 1 / Math.sqrt(1 + g * g);
    o.x = wrap(this.X[i] + (this.X[i + 1] - this.X[i]) * t); o.z = wrap(this.Z[i] + (this.Z[i + 1] - this.Z[i]) * t); o.y = this._y(s);
    o.tx = -Math.sin(yaw) * c; o.ty = g * c; o.tz = -Math.cos(yaw) * c; o.rx = Math.cos(yaw); o.rz = -Math.sin(yaw);
    o.yaw = yaw; o.curvature = k; o.grade = g; o.bank = -Math.max(-0.07, Math.min(0.07, k * 2.2)); o.wl = o.wr = 3.6;
    const l = o.left || (o.left = {}), r = o.right || (o.right = {}), seg = Math.floor(s / 240) % 2, wob = 0.25 * Math.sin(s * 0.05);
    l.d = 4.7 + wob; r.d = 4.6 - wob; l.type = this.o.left || (seg ? 'rail' : 'wall'); r.type = this.o.right || (seg ? 'wall' : 'rail');
    return o;
  }
  project(x, z, h = 0, o = {}) {
    const S = this._p || (this._p = {}); let s = h, d = 0;
    for (let i = 0; i < 6; i++) { this.sample(s, S); const dx = wd(x - S.x), dz = wd(z - S.z), u = dx * S.rz - dz * S.rx; d = dx * S.rx + dz * S.rz; const st = u / Math.max(.3, 1 + S.curvature * d); s += Math.max(-8, Math.min(8, st)); if (Math.abs(st) < 1e-3) break; }
    const L = this.length; o.s = ((s % L) + L) % L; o.d = d; return o;
  }
  surface(s, d, o = {}) {
    const S = this._q || (this._q = {}); this.sample(s, S); const b = S.bank, a = Math.abs(d);
    o.y = S.y - b * d - (a > 3.75 ? 0.02 : 0);
    let nx = -S.grade * S.rz + b * S.rx, nz = S.grade * S.rx + b * S.rz; const l = 1 / Math.sqrt(1 + nx * nx + nz * nz); o.nx = nx * l; o.ny = l; o.nz = nz * l;
    const onA = a <= 3.75; o.kind = onA ? ((a > 3.3 && a < 3.45) || (a < 0.07 && s % 9 < 3) ? 'paint' : 'asphalt') : 'gravel'; o.rough = onA ? 0.0022 : 0.012;
    let w = this.o.wet ? 0.25 : 0;
    if (onA) for (const p of this.pud) { const ds = Math.abs(s - p[0]); if (ds < p[2] * 1.6) w = Math.max(w, p[4] * sm(1.4, 0.5, Math.hypot((s - p[0]) / p[2], (d - p[1]) / p[3]))); }
    o.water = w; return o;
  }
  ahead(s, dist, n) { const a = new Float32Array(n * 3), A = this.sample(s); for (let i = 0; i < n; i++) { const B = this.sample(s + dist * i / (n - 1)); a[i * 3] = wd(B.x - A.x); a[i * 3 + 1] = wd(B.z - A.z); a[i * 3 + 2] = B.curvature; } return a; }
}
export class Pad { // flat plane; straight road along -Z
  constructor(water = 0, rough = 0) { this.edge = 1e3; this.length = WORLD; this.water = water; this.rough = rough; this.barrier = 1e9; this.type = 'none'; }
  sample(s, o = {}) { o.x = 4096; o.z = wrap(-s); o.y = 0; o.tx = 0; o.ty = 0; o.tz = -1; o.rx = 1; o.rz = 0; o.yaw = 0; o.curvature = 0; o.grade = 0; o.bank = 0; o.wl = o.wr = this.edge; (o.left ||= {}).d = this.barrier; (o.right ||= {}).d = this.barrier; o.left.type = o.right.type = this.type; return o; }
  project(x, z, h, o = {}) { o.s = wrap(-z); o.d = wd(x - 4096); return o; }
  surface(s, d, o = {}) { o.y = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.kind = 'asphalt'; o.water = this.water; o.rough = this.rough; return o; }
}
