// Atmosphere, raymarched clouds (cached in a panorama), froxel fog with sun shafts, environment light.
import { clearAt, blueAt, lakeAt, mistAt, LAP } from './regions.js';
import { SKY_RASTER, TRANS_CS, MS_CS, SKYLUT_CS, NOISE_CS, DETAIL_CS, MIP3_CS, WEATHER_CS, CLOUD_CS, COMPOSE_CS, FOG_SCATTER, FOG_INTEGRATE, FOG_MERGE_CS, ENV_SRC_CS, ENV_GGX_CS, ENV_SH_CS } from './wgsl/sky.js';
import { WORLD } from './config.js';
import { quat, mat4 } from './math.js';
import { landMaps } from './trees.js';
import { crestMap } from './crest.js';
const U = GPUTextureUsage, B = GPUBufferUsage, F16 = 'rgba16float', SB = U.TEXTURE_BINDING | U.STORAGE_BINDING;
const WIND = [0.0090, -0.0042]; // km/s, cloud drift
const SUN_COLOR = [10.4, 6.2, 2.7]; // golden, not orange: the last light through clean air after rain
const GROUND = [0.080, 0.078, 0.070]; // radiance of the land as seen by the lower half of the environment
const RV = [48, 24], RT = [.33, .17]; // rear view for the mirrors: fog cells and tangents of the half angles (same numbers in wgsl/sky.js)

/* Where the road runs through fog. s: from, to with full density (m along the road), in/out: length of the ramps, sig: extinction per metre
   (contrast is gone after about 3 / sig metres), w: reach to the sides, soft: thickness of the upper edge, torn: 0 even .. 1 single veils.
   core: a wall inside the stretch, s: from, to (it reaches about w / 2 further), in/out: ramps, sig: here you see 30 to 45 m (three to four divided by sig), enough to make out the edge of the road, w: reach to the sides.
   Level: `top` = metres above sea, cold air that fills a hollow like water, the road dives into it; `h` = height above the ground, cloud lying on the slope. */
export const FOG_ROAD = [
  { name: 'pass', s: [2120, 2640], in: 260, out: 180, sig: .0075, h: 30, w: 170, soft: 22, torn: 1 },      // rags of cloud on the pass, blue sky between them
  { name: 'floor', s: [7420, 8250], in: 200, out: 200, sig: .0085, h: 6, w: 520, soft: 6, torn: .8 },      // cold air on the floor of the valley, knee high, the slopes stand clear above
  { name: 'storm', s: [9700, 10310], in: 280, out: 300, sig: .0065, h: 55, w: 420, soft: 26, torn: .9, core: { s: [9830, 9960], in: 110, out: 90, sig: .052, w: 78 } }, // torn cloud under the thunderstorm; the road runs through its core
  { name: 'lake', s: [8840, 9360], in: 90, out: 90, sig: .0050, top: 266.2, w: 330, soft: 3, torn: 1, veil: true },    // a torn veil one to three metres deep that drifts over the water, only there (veil)
  { name: 'far lake', s: [12880, 13440], in: 90, out: 90, sig: .0045, top: 266.2, w: 380, soft: 3, torn: 1, veil: true },
  { name: 'ghosts', s: [10560, 10820], in: 160, out: 160, sig: .016, h: 24, w: 420, soft: 12, torn: .70 }, // low mist between dead trunks
  { name: 'sunbank', s: [11020, 11460], in: 180, out: 200, sig: .023, h: 25, w: 480, soft: 11, torn: .45 } ];   // thin drifting veils
// The last light. Where a mountain hides the sun, or the road turns its back to it, everything would be lit evenly from the front and lose its shape. There a low golden
// glow stands in the sky and in the fog ahead, never more than 17 degrees off the way the road runs, so that the land is always seen against the light.
const SHADE = []; // metres along the road in the shadow of a mountain that get this glow; since b21 the sky is blue there instead (blueAt in regions.js)
export function glowMap(road) { const ds = 20, n = Math.round(road.length / ds), hx = [], hz = [], p = {}; for (let i = 0; i < n; i++) { road.sample(i * ds, p); hx.push(-Math.sin(p.yaw)); hz.push(-Math.cos(p.yaw)); }
  const box = (a, r) => { const o = new Float32Array(n); let v = 0; for (let k = -r; k <= r; k++) v += a[(k + n) % n]; for (let i = 0; i < n; i++) { o[i] = v / (2 * r + 1); v += a[(i + r + 1) % n] - a[(i - r + n) % n]; } return o; }, X = box(box(hx, 4), 3), Z = box(box(hz, 4), 3), sun = Math.atan2(.2054, .9661);
  const gx = [], gz = [], bh = [], sh = [], sd = []; for (let i = 0; i < n; i++) { const h = Math.atan2(X[i], -Z[i]), d = Math.atan2(Math.sin(sun - h), Math.cos(sun - h)), a = h + Math.max(-.30, Math.min(.30, d)), s = i * ds; gx.push(Math.sin(a)); gz.push(-Math.cos(a)); bh.push(sst(.85, 1.35, Math.abs(d))); sd.push(.62 * sst(.32, .80, Math.abs(d))); /* sun from the side: half as much */ sh.push(SHADE.some(q => s > q[0] && s < q[1]) ? 1 : 0); }
  const A = box(gx, 3), C = box(gz, 3), B = box(bh, 5), S = box(sh, 6), D = box(sd, 5); return { ds, n, at(s) { const u = ((s / ds) % n + n) % n, i = Math.floor(u), k = (i + 1) % n, f = u - i, L = a => a[i] * (1 - f) + a[k] * f; return { az: Math.atan2(L(A), -L(C)), behind: L(B), shade: L(S), side: L(D) }; } }; }
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), half = v => { f32[0] = v; const u = u32[0], s = u >>> 16 & 0x8000, x = (u >>> 23 & 255) - 112; return x <= 0 ? s : s | x << 10 | u >>> 13 & 1023; };
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// The stretches as a map on the torus, K x K cells: extinction, upper level, edge thickness, tornness. land: {k, a} mean ground heights or null.
export function roadFogMap(road, land, K = 512) {
  const T = WORLD / K, W = v => ((v % K) + K) % K, o = new Float32Array(K * K * 4), ground = (x, z) => { const k = land.k, u = x * k / WORLD - .5, v = z * k / WORLD - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, m = (a, b) => land.a[(((b % k) + k) % k) * k + ((a % k) + k) % k]; return (m(i, j) * (1 - f) + m(i + 1, j) * f) * (1 - g) + (m(i, j + 1) * (1 - f) + m(i + 1, j + 1) * f) * g; };
  for (const F of FOG_ROAD) { const [a, b] = F.s, P = [], p = {}; let ox = 0, oz = 0; for (let s = a - F.in; s <= b + F.out; s += 16) { road.sample(s, p); let x = p.x, z = p.z; if (P.length) { const q = P[P.length - 1]; x += WORLD * Math.round((q[0] - x) / WORLD); z += WORLD * Math.round((q[1] - z) / WORLD); } const C = F.core; P.push([x, z, p.y, sst(a - F.in, a, s) * sst(b + F.out, b, s), 0, C ? sst(C.s[0] - C.in, C.s[0], s) * sst(C.s[1] + C.out, C.s[1], s) : 0]); } // unwrapped along the way
    for (let i = 0; i < P.length; i++) { let y = 0, n = 0; for (let k = -6; k <= 6; k++) if (P[i + k]) { y += P[i + k][2]; n++; } P[i][4] = y / n; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    for (let j = Math.floor((z0 - F.w) / T); j <= (z1 + F.w) / T; j++) for (let i = Math.floor((x0 - F.w) / T); i <= (x1 + F.w) / T; i++) { const x = (i + .5) * T, z = (j + .5) * T; if (F.veil && land?.lake && land.lake((x % WORLD + WORLD) % WORLD, (z % WORLD + WORLD) % WORLD) > 14) continue; let m = 1e18, q = null, ws = 0, ys = 0;
      for (const r of P) { const d = (r[0] - x) ** 2 + (r[1] - z) ** 2; if (d < m) { m = d; q = r; } } const d = Math.sqrt(m); if (d > F.w + 40) continue;
      let k = 0; if (F.core) for (const r of P) if (r[5] && Math.abs(r[0] - x) < F.core.w) { const e = Math.hypot(r[0] - x, r[1] - z); if (e < F.core.w) k = Math.max(k, r[5] * (1 - sst(F.core.w * .35, F.core.w, e))); }
      const g = land ? ground(x, z) : q[4], sig = F.sig * q[3] * (1 - sst(F.w * .4, F.w, d)) + (F.core ? F.core.sig - F.sig : 0) * k, top = F.top ?? (q[4] + (g - q[4]) * sst(30, 170, d)) + F.h, c = (W(j) * K + W(i)) * 4; if (o[c + 2] && sig <= o[c]) continue; o[c] = sig; o[c + 1] = top; o[c + 2] = F.soft; o[c + 3] = F.torn; } }
  for (let i = 0; i < o.length; i += 4) if (!o[i + 2]) { o[i + 1] = -99; o[i + 2] = 10; } // clear air
  return { K, o, at(x, z, k) { const u = x / T - .5, v = z / T - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, m = (a, b) => o[(W(b) * K + W(a)) * 4 + k]; return (m(i, j) * (1 - f) + m(i + 1, j) * f) * (1 - g) + (m(i, j + 1) * (1 - f) + m(i + 1, j + 1) * f) * g; },
    // optical depth straight up from a point, the same formula as in the shader without its billows
    above(x, y, z) { const s = this.at(x, z, 0); if (s < 1e-5) return 0; const e = this.at(x, z, 2), k = (this.at(x, z, 1) - y) / e; return k <= 0 ? 0 : s * e * (k > 1 ? k - .5 : k ** 3 * (1 - k / 2)) * (1 - .15 * this.at(x, z, 3)); },
    density(x, y, z) { const k = (this.at(x, z, 1) - y) / this.at(x, z, 2); return this.at(x, z, 0) * sst(0, 1, k); } };
}

export default class Sky {
  static waits = true; // init() waits for the landscape itself, right before the fog map
  constructor(ctx) { this.ctx = ctx; ctx.shared.sunColor = SUN_COLOR; ctx.shared.wind = [WIND[0] * 1000, WIND[1] * 1000]; }
  async init(game) {
    const c = this.ctx, d = c.device, O = globalThis.LL_OPTS || {}, info = c.adapter.info || {};
    const dbg = this.dbg = n => !!O.only?.includes(n); if (dbg('nomist')) this.mist = 0;
    const soft = this.soft = /swiftshader|llvmpipe|software/i.test([info.vendor, info.architecture, info.device, info.description].join()) && !O.only?.includes('skyhq');
    const Q = this.Q = soft ? { pano: [2048, 512], comp: [1024, 256], tile: 128, per: 8, steps: 40, noise: 64, det: 32, env: 64, ggx: 24, fog: [96, 60, 48] }
      : { pano: [4096, 1024], comp: [2048, 512], tile: 128, per: 1, steps: 72, noise: 128, det: 64, env: 128, ggx: 48, fog: [160, 90, 64] };
    if (dbg('skymid')) Object.assign(Q, { steps: 72, noise: 128, det: 64 });
    if (dbg('foghq')) Q.fog = [160, 90, 64];
    if (dbg('skylive')) { Object.assign(Q, { pano: [512, 128], per: 4 }); this.soft = false; }
    this.sRep = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.off = [(game.camWorld?.[0] || 0) / 1000, 0]; // cloud-space position of the viewer in km, never wrapped
    const tex = (label, size, o = {}) => d.createTexture({ label, size, format: F16, usage: SB, ...o });
    const C = 4, E = (list) => c.layout(list.map((e, binding) => ({ binding, visibility: C, ...e })));
    const t2 = { texture: {} }, t3 = { texture: { viewDimension: '3d' } }, tc = { texture: { viewDimension: 'cube' } }, sm = { sampler: {} }, ub = { buffer: {} };
    const st = (format, viewDimension = '2d') => ({ storageTexture: { format, viewDimension } });
    const pipe = async (label, code, groups, constants) => { const module = c.shader(label, code, false); return d.createComputePipelineAsync({ label, layout: d.createPipelineLayout({ bindGroupLayouts: groups }), compute: { module, entryPoint: 'main', constants } }); };
    const L16 = E([st(F16)]), L83 = E([st('rgba8unorm', '3d')]), L82 = E([st('rgba8unorm')]), Lm = E([t3, st('rgba8unorm', '3d')]), Lut = E([sm, t2, t2]);
    const Lc = E([ub, sm, t3, t3, t2, t2, st(F16)]), Lco = E([ub, sm, t2, t2, st(F16), t3]), Ls = E([sm, t2, st(F16, '2d-array'), ub]), Lg = E([sm, tc, st(F16, '2d-array')]), Lsh = E([{ texture: { viewDimension: '2d-array' } }, { buffer: { type: 'storage' } }, ub]);
    const Lf = E([ub, t3, st(F16, '3d'), t3, t2, t2, t2]), Lmg = E([sm, t2, t2, st(F16), t2, t3, ub]), Lfi = E([ub, t3, st(F16, '3d'), st(F16)]);
    const Lsky = this.Lsky = c.layout([{ binding: 0, visibility: 3, buffer: {} }, { binding: 1, visibility: 2, texture: {} }, { binding: 2, visibility: 2, texture: {} }, { binding: 3, visibility: 2, texture: {} }, { binding: 4, visibility: 2, texture: { viewDimension: '3d' } }]);
    this.Lf = Lf; this.Lfi = Lfi;
    const envMips = this.envMips = Math.log2(Q.env) - 1; // down to 4x4
    const P = this.P = {}, names = { trans: [TRANS_CS, [L16]], ms: [MS_CS, [Lut, L16]], skyl: [SKYLUT_CS, [Lut, L16]], noise: [NOISE_CS, [L83]], det: [DETAIL_CS, [L83]], mip3: [MIP3_CS, [Lm]], wea: [WEATHER_CS, [L82]], cloud: [CLOUD_CS, [Lut, Lc]], comp: [COMPOSE_CS, [Lco]], src: [ENV_SRC_CS, [Ls]], sh: [ENV_SH_CS, [Lsh]], merge: [FOG_MERGE_CS, [Lmg]] };
    const ggxMod = c.shader('envGGX', ENV_GGX_CS, false), ggxL = d.createPipelineLayout({ bindGroupLayouts: [Lg] });
    const jobs = Object.entries(names).map(async ([k, [code, g]]) => { P[k] = await pipe('sky-' + k, code, g); });
    P.ggx = []; for (let m = 0; m < envMips; m++) jobs.push(d.createComputePipelineAsync({ label: 'ggx' + m, layout: ggxL, compute: { module: ggxMod, entryPoint: 'main', constants: { ROUGH: Math.max(m / (envMips - 1), 0.02), COUNT: m ? Q.ggx : 1 } } }).then(p => P.ggx[m] = p));
    jobs.push(c.computePipeline('fogScatter', FOG_SCATTER, [Lf]).then(p => P.fs = p), c.computePipeline('fogIntegrate', FOG_INTEGRATE, [Lfi]).then(p => P.fi = p));
    jobs.push(c.pipeline({ label: 'sky', kind: 'ext', cull: 'none', depthCompare: 'equal', depthWrite: false, groups: [Lsky], constants: { DBG: dbg('skypano') ? 1 : dbg('fogdbg') ? 2 : 0 }, code: SKY_RASTER }).then(p => P.sky = p));
    await Promise.all(jobs);

    /* static tables */
    const black = d.createTexture({ size: [1, 1], format: F16, usage: SB }), bv = black.createView();
    const run = (p, groups, size) => { const e = d.createCommandEncoder(), q = e.beginComputePass(); q.setPipeline(p); groups.forEach((g, i) => q.setBindGroup(i, g)); q.dispatchWorkgroups(...size); q.end(); d.queue.submit([e.finish()]); };
    const T = this.T = {}; T.trans = tex('transmittance', [256, 64]); T.ms = tex('multiscatter', [32, 32]); T.skyl = tex('skylut', [512, 256]);
    run(P.trans, [c.group(L16, [T.trans.createView()])], [32, 8]);
    run(P.ms, [c.group(Lut, [c.sClamp, T.trans.createView(), bv]), c.group(L16, [T.ms.createView()])], [4, 4]);
    const lut = c.group(Lut, [c.sClamp, T.trans.createView(), T.ms.createView()]); run(P.skyl, [lut, c.group(L16, [T.skyl.createView()])], [64, 32]);
    const vol = (label, n, p) => { const mips = Math.log2(n) - 1, t = tex(label, [n, n, n], { dimension: '3d', format: 'rgba8unorm', mipLevelCount: mips }); const v = m => t.createView({ baseMipLevel: m, mipLevelCount: 1 }); run(p, [c.group(L83, [v(0)])], [n / 4, n / 4, n / 4]); for (let m = 1; m < mips; m++) { const k = Math.max(1, (n >> m) / 4); run(P.mip3, [c.group(Lm, [v(m - 1), v(m)])], [k, k, k]); } return t; };
    T.nA = vol('cloudNoise', Q.noise, P.noise); T.nD = vol('cloudDetail', Q.det, P.det); T.wea = tex('weather', [512, 512], { format: 'rgba8unorm' }); run(P.wea, [c.group(L82, [T.wea.createView()])], [64, 64]);

    /* cloud panoramas: two finished ones are cross-faded while the third is being painted */
    this.panos = [0, 1, 2].map(i => { const t = tex('pano' + i, Q.pano); return { view: t.createView(), off: [0, 0] }; }); this.cu = c.buffer(32, B.UNIFORM, 'cloudU'); this.pu = c.buffer(64, B.UNIFORM, 'panoU'); this.vA = T.nA.createView();
    for (const p of this.panos) p.bg = c.group(Lc, [{ buffer: this.cu }, this.sRep, T.nA.createView(), T.nD.createView(), T.wea.createView(), T.skyl.createView(), p.view]);
    this.lut = lut; this.tiles = Q.pano[0] * Q.pano[1] / Q.tile ** 2; this.tile = 0; this.cycle = 0; this.fade = 0;
    const p0 = this.panos[0]; for (const p of this.panos) p.blue = blueAt(game.car?.state?.s || 0); await this.#paintAll(p0, f => c.turn(f));
    this.A = p0; this.Bp = p0; this.Cp = this.panos[1]; this.spare = this.panos[2]; this.Cp.off = [...this.off];
    T.comp = tex('skyPano', Q.comp, { usage: SB | U.COPY_SRC }); const cv = T.comp.createView(); this.Lco = Lco; this.cv = cv; this.#pairs();

    /* environment */
    const n = Q.env; T.src = tex('envSrc', [n, n, 6], { mipLevelCount: Math.log2(n) - 1, usage: SB | U.RENDER_ATTACHMENT }); T.env = tex('envCube', [n, n, 6], { mipLevelCount: envMips });
    this.gb = c.buffer(new Float32Array([...GROUND, 0]), B.UNIFORM); const arr = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
    this.gSrc = c.group(Ls, [this.sRep, cv, arr(T.src, 0), { buffer: this.gb }]); this.gGgx = P.ggx.map((_, m) => c.group(Lg, [c.sClamp, T.src.createView({ dimension: 'cube' }), arr(T.env, m)])); this.gSh = c.group(Lsh, [arr(T.src, Math.log2(n) - 4), { buffer: c.shBuf }, { buffer: this.gb }]);
    this.envStep = 0;

    /* froxels */
    const f3 = (l, s = Q.fog) => tex(l, s, { dimension: '3d' }), [fx, fy, fz] = Q.fog; T.fog = f3('fogVol', [fx, fy + RV[1], fz]); T.f0 = f3('fogA'); T.f1 = f3('fogB'); T.fr = f3('fogRear', [...RV, fz]); T.mist = tex('mist', [fx, fy + RV[1]]); this.fu = c.buffer(336, B.UNIFORM, 'fogU'); this.fuR = c.buffer(336, B.UNIFORM, 'fogRearU'); this.fuD = new Float32Array(84);
    this.gFi = [T.f0, T.f1, T.fr].map(t => c.group(Lfi, [{ buffer: t === T.fr ? this.fuR : this.fu }, t.createView(), T.fog.createView(), T.mist.createView()])); this.ping = 0; this.hist = 0;
    this.black = c.texture({ size: [1, 1], format: 'rgba16float' }); await game.job?.terrain; const wood = (await landMaps(c))?.raw, gm = this.#fogMap(game, wood);
    { const m = this.rfog = roadFogMap(game.road, this.land || null), h = new Uint16Array(m.o.length); for (let i = 0; i < h.length; i++) h[i] = half(m.o[i]); const t = this.roadT = c.texture({ label: 'roadFog', size: [m.K, m.K], format: F16 }); c.queue.writeTexture({ texture: t }, h, { bytesPerRow: m.K * 8 }, [m.K, m.K]);
      const M = T.shadow = tex('shadowH+fog', [1024, 1024]); this.su = c.buffer(32, B.UNIFORM, 'sunMapU'); this.suD = new Float32Array([0, 0, 0, 0, 0, gm ? 1 : 0, 0, 0]); this.gSu = c.group(Lmg, [this.sRep, c.sharedViews.shadowH, t.createView(), M.createView(), gm || this.black.createView(), this.vA, { buffer: this.su }]); const e = d.createCommandEncoder(); this.#sunMap(e, 0, 1024); d.queue.submit([e.finish()]); c.setShared('shadowH', M.createView()); }
    this.setGround(gm || c.shared.groundMap || null); this.glowM = glowMap(game.road); this.#glow(game);
    this.#roadStats(game);
    c.setShared('skyPano', cv); c.setShared('envCube', T.env.createView({ dimension: 'cube' })); c.setShared('fogVol', T.fog.createView());
    const e = d.createCommandEncoder(); this.#uploadPano(); this.#compose(e, 0, Q.comp[0]); for (let i = 0; i < envMips + 2; i++) this.#env(e, i); await c.turn(() => d.queue.submit([e.finish()])); if (!c.slow) await d.queue.onSubmittedWorkDone();
  }
  // Optional: ground map on the torus, r = ground height, g = valley floor height (filterable float). null = use road level.
  setGround(view) { const c = this.ctx, T = this.T; this.ground = view; this.gFs = [[T.f0, T.f1], [T.f1, T.f0], [T.f0, T.fr]].map(([h, o]) => c.group(this.Lf, [{ buffer: o === T.fr ? this.fuR : this.fu }, h.createView(), o.createView(), T.nA.createView(), view || this.black.createView(), this.roadT.createView(), (this.levT || this.black).createView()])); }
  // Fog map on the torus, 8 m per texel: ground height, level of the cold air in the valleys, gully strength, distance from the road. With it, 32 m per texel: the hollows, and the cloud on the hill tops (crest.js).
  #fogMap(game, wood) {
    const c = this.ctx, t = c.shared.terrain, H = game.terrain?.H, N = Math.sqrt(H?.length || 0), lake = t?.lakeY ?? 0; if (!H || N % 1024) return;
    const K = 1024, k = 256, h = new Float32Array(K * K), a = new Float32Array(k * k), e = N / K, W = (v, n) => ((v % n) + n) % n;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) h[(z / e | 0) * K + (x / e | 0)] += H[z * N + x]; for (let i = 0; i < h.length; i++) h[i] /= e * e; for (let L = t.lakes, j = 0; L && j < L.h; j++) for (let i = 0; i < L.w; i++) if (L.wet[j * L.w + i]) { const q = ((L.z0 + j) / e | 0) * K + ((L.x0 + i) / e | 0); h[q] = Math.max(h[q], lake); } // over the lakes the ground of the fog is the water
    for (let z = 0; z < K; z++) for (let x = 0; x < K; x++) a[(z >> 2) * k + (x >> 2)] += h[z * K + x] / 16; this.land = { k, a, lake: t.lakes?.at };
    const row = (s, f) => { const o = new Float32Array(k * k); for (let z = 0; z < k; z++) for (let x = 0; x < k; x++) o[x * k + z] = f(s, z * k, x); return o; }, both = (s, f) => row(row(s, f), f); // one axis, then transposed
    const low = R => (s, o, x) => { let v = 1e9; for (let i = -R; i <= R; i++) v = Math.min(v, s[o + ((x + i) & 255)]); return v; }, box = R => (s, o, x) => { let v = 0; for (let i = -R; i <= R; i++) v += s[o + ((x + i) & 255)]; return v / (2 * R + 1); };
    const fl = both(both(both(a, low(12)), box(7)), box(5)), wide = both(both(a, box(5)), box(4)), lev = both(both(a, box(8)), box(6)), gul = new Float32Array(k * k), st = (x, y, v) => { v = Math.min(1, Math.max(0, (v - x) / (y - x))); return v * v * (3 - 2 * v); };
    for (let z = 0; z < k; z++) for (let x = 0; x < k; x++) { const i = z * k + x, sl = Math.hypot(a[z * k + ((x + 1) & 255)] - a[z * k + ((x - 1) & 255)], a[((z + 1) & 255) * k + x] - a[((z - 1) & 255) * k + x]) / 64; gul[i] = (.22 + .78 * st(-4, 26, wide[i] - a[i])) * st(.10, .30, sl); }
    const g2 = both(gul, box(1)), rd = new Float32Array(k * k).fill(1); const road = game.road, p = {}; for (let s = 0; s < road.length; s += 14) { road.sample(s, p); const cx = p.x / 32 - .5, cz = p.z / 32 - .5; for (let z = Math.floor(cz) - 7; z <= cz + 8; z++) for (let x = Math.floor(cx) - 7; x <= cx + 8; x++) { const i = W(z, k) * k + W(x, k), d = Math.hypot(x - cx, z - cz) * 32 / 220; if (d < rd[i]) rd[i] = d; } }
        const out = new Uint16Array(K * K * 4), at = (m, z, x) => { const Z = z / 4 - .375, X = x / 4 - .375, z0 = Math.floor(Z), x0 = Math.floor(X), u = X - x0, v = Z - z0, a0 = W(z0, k) * k, a1 = W(z0 + 1, k) * k, b0 = W(x0, k), b1 = W(x0 + 1, k); return (m[a0 + b0] * (1 - u) + m[a0 + b1] * u) * (1 - v) + (m[a1 + b0] * (1 - u) + m[a1 + b1] * u) * v; };
    for (let z = 0, o = 0; z < K; z++) for (let x = 0; x < K; x++, o += 4) { out[o] = half(h[o >> 2]); out[o + 1] = half(at(fl, z, x)); out[o + 2] = half(at(g2, z, x)); out[o + 3] = half(at(rd, z, x)); }
    { const u = new Uint16Array(k * k * 4); const w = new Float32Array(k * k), n = Math.sqrt(wood?.B.length || 0) / k; for (let z = 0; n && z < k * n; z++) for (let x = 0; x < k * n; x++) w[(z / n | 0) * k + (x / n | 0)] += wood.B[z * k * n + x] * (255 - wood.open[z * k * n + x]) / (65025 * n * n); const C = crestMap(a, w, game.road, k);
      for (let i = 0; i < k * k; i++) { u[i * 4] = half(lev[i]); u[i * 4 + 1] = half(C.base[i]); u[i * 4 + 2] = half(C.env[i]); u[i * 4 + 3] = half(C.amount[i]); } this.levT = c.texture({ label: 'hollows', size: [k, k], format: F16 }); c.queue.writeTexture({ texture: this.levT }, u, { bytesPerRow: k * 8 }, [k, k]); }
    const T = c.texture({ label: 'fogMap', size: [K, K], format: 'rgba16float' }); c.queue.writeTexture({ texture: T }, out, { bytesPerRow: K * 8 }, [K, K]); return T.createView();
  }
  #roadStats(game) { const r = game.road, y = []; for (let s = 0; s < r.length; s += 100) y.push(r.sample(s).y); y.sort((a, b) => a - b); this.mistY = y[Math.floor(y.length * 0.12)] - 60; }
  // Light and shadow that travel over the land with the clouds, part of the sun map (see FOG_MERGE_CS). A strip on every second frame: one round takes 32 frames, about 8 m of the way of a patch, which has edges of 60 m and more.
  #sunMap(e, row, n) { const u = this.suD, b = this.blue || 0, t = this.sunT || 0; u[0] = 1000 * 1.6 * WIND[0] * t % WORLD; u[1] = 1000 * 1.6 * WIND[1] * t % WORLD; u[2] = .30 * (1 - b); /* under the blue sky a pool of sun on a dark mountain is a lamp that wanders about */ u[3] = .30 + .70 * b; u[4] = row; this.ctx.queue.writeBuffer(this.su, 0, u);
    const q = e.beginComputePass({ label: 'sunMap', ...this.ctx.time('fog') }); q.setPipeline(this.P.merge); q.setBindGroup(0, this.gSu); q.dispatchWorkgroups(128, n / 8); q.end(); }
  /* run: how each piece is handed in; without it all at once */ #paintAll(p, run) { const d = this.ctx.device; p.off = [...this.off]; const part = t => { const e = d.createCommandEncoder(), q = e.beginComputePass(); this.#paint(q, p, t, 16); q.end(); d.queue.submit([e.finish()]); }, all = []; for (let t = 0; t < this.tiles; t += 16) if (run) all.push(run(() => part(t))); else part(t); return run && Promise.all(all); }
  #paint(q, p, tile0, n) { const c = this.ctx, Q = this.Q; this.ctx.queue.writeBuffer(this.cu, 0, new Float32Array([...p.off, this.cycle % 16, tile0, Q.tile, Q.steps, Math.log2(Q.noise / 128), p.blue])); q.setPipeline(this.P.cloud); q.setBindGroup(0, this.lut); q.setBindGroup(1, p.bg); q.dispatchWorkgroups(Q.tile / 8, Q.tile / 8, Math.min(n, this.tiles - tile0)); }
  #pairs() { const c = this.ctx; this.gCo = c.group(this.Lco, [{ buffer: this.pu }, this.sRep, this.A.view, this.Bp.view, this.cv, this.vA]); this.gSky = null; }
  #uploadPano(col = 0) { const o = this.off, a = this.A.off, b = this.Bp.off; const u = this.puD ||= new Float32Array(16), D = this.deck; u[0] = o[0] - a[0]; u[1] = o[1] - a[1]; u[2] = o[0] - b[0]; u[3] = o[1] - b[1]; u[4] = this.fade; u[5] = col; u[6] = this.last?.az || 0; u[7] = this.last?.k || 0; for (let i = 0; i < 4; i++) u[8 + i] = D ? D[i] : 0; u[12] = o[0]; u[13] = o[1]; u[14] = this.time || 0; u[15] = this.blue || 0; this.ctx.queue.writeBuffer(this.pu, 0, u); }
  #compose(e, col, w) { const q = e.beginComputePass({ label: 'skyCompose', ...this.ctx.time('sky') }); q.setPipeline(this.P.comp); q.setBindGroup(0, this.gCo); q.dispatchWorkgroups(w / 8, this.Q.comp[1] / 8); q.end(); }
  #env(e, i) { const P = this.P, n = this.Q.env, M = this.envMips; const go = (p, g, s) => { const q = e.beginComputePass({ label: 'env' }); q.setPipeline(p); q.setBindGroup(0, g); q.dispatchWorkgroups(...s); q.end(); };
    if (i === 0) { go(P.src, this.gSrc, [n / 8, n / 8, 6]); this.ctx.genMips(e, this.T.src); } else if (i <= M) { const k = Math.max(1, (n >> (i - 1)) / 8); go(P.ggx[i - 1], this.gGgx[i - 1], [k, k, 6]); } else go(P.sh, this.gSh, [1]); }
  update(dt, game) {
    const c = this.ctx, F = game.F, dx = F[132], dz = F[134]; this.off[0] += dx / 1000 - WIND[0] * dt; this.off[1] += dz / 1000 - WIND[1] * dt;
    const k = this.fuD; if (this.prevC) k.set(this.prevC, 0); else k.set(F.subarray(168, 216), 0); this.prevC = F.slice(168, 216);
    this.hist = game.cut ? 0 : this.hist; k[48] = Math.min(Math.exp(-dt / 0.13), 1 - 1 / (this.hist + 1)); this.hist++; const S = game.state; k[49] = (this.mist ?? 1) * mistAt(S.s || 0); k[50] = this.mistY; k[51] = (this.mist ?? 1) * (1 - Math.max(.88 * clearAt(S.s || 0), .60 * (this.blue || 0)));
    this.drift = [((this.drift?.[0] || 0) + 1.6 * dt) % WORLD, ((this.drift?.[1] || 0) - 0.7 * dt) % WORLD]; k[52] = this.drift[0]; k[53] = this.drift[1]; k[54] = this.ground ? 1 : 0; k[55] = this.Q.fog[2];
    k[78] = 1 / (1 + 1.2 * (this.blue || 0)); k[56] = 1; k[57] = 0; k[58] = this.last?.az || 0; k[59] = this.last?.k || 0; k.set(F.subarray(64, 80), 60); k[76] = F[160]; k[77] = F[161]; k[79] = this.blue || 0; k[80] = this.crest ?? 1; c.queue.writeBuffer(this.fu, 0, k); this.sunT = (this.sunT || 0) + dt;
    this.#glow(game); this.#storm(game); { const g = this.dusk ?? 1, b = this.blue || 0, key = g + b * 10; /* under the blue sky the shade is filled with light, more than the sky alone would give: open shade as a camera likes it */ if (Math.abs(key - (this.gKey ?? 1)) > .01) { this.gKey = key; c.queue.writeBuffer(this.gb, 0, new Float32Array([...GROUND.map(v => v * g * (1 + .9 * b)), 1.5 * b])); } } if (game.wx?.jump) this.jump = true; const w = game.camWorld; c.queue.writeBuffer(c.shBuf, 76, new Float32Array([this.fogUp = this.rfog.above(w[0], w[1], w[2])])); // the light functions look at the sky through this much fog
  }
  // last light: az where the glow stands (0 = -z, clockwise), k how strong it is, shade: how much sunlight leaks into the mountain's shadow, sun: what is left of the light that comes from behind
  #glow(game) { const s = game.state?.s || 0, q = this.glowM.at(s), on = sst(250, 560, s) * (1 - sst(game.road.length - 260, game.road.length - 60, s)) * (1 - (s > 4500 ? .945 : .98) * (this.blue = blueAt(s))) * (1 - .72 * lakeAt(s)); /* the first picture has the sun itself; only a breath of gold in a blue sky (it is strong: .06 of it already turns the mist to peach), little over the lake */ q.behind *= on; q.shade *= on; q.side *= on; const st = (game.wx?.deck?.[2] || 0) * (game.wx?.storm || 0), k = Math.max(q.behind, q.shade, q.side, .5 * on * sst(.9, 2.6, this.fogUp || 0) /* inside a wall of fog */) * (1 - .86 * st); this.last = { az: q.az, k, shade: q.shade, sun: 1 - Math.max(.78 * q.behind, .55 * q.side) }; this.ctx.shared.sunColor = SUN_COLOR.map(v => v * this.last.sun * (1 + .55 * this.blue)); /* open shade is lit above its true level, so the sun on the land beyond it is too */ game.leak = .30 * q.shade; }
  /* The thunderstorm. The deck of cloud is drawn over the painted sky (storm_deck in wgsl/sky.js), its shadow and the rain under it follow from the same four numbers,
     which reach every shader in the free places of the environment light. Light, reflections and mirrors then change by themselves with the environment cube. */
  #storm(game) { const c = this.ctx, W = game.wx, D = W?.deck; if (!D) return; const was = this.deck?.[2] || 0; this.deck = D[2] > 0 ? D : null; this.time = game.time % 4096; if (!D[2] && !was) return;
    const o = this.sent ||= [NaN, NaN, NaN, NaN], one = this.one ||= new Float32Array(1); for (let i = 0; i < 4; i++) if (Math.abs(o[i] - D[i]) > 1e-4 || !(o[i] === o[i])) { o[i] = one[0] = D[i]; c.queue.writeBuffer(c.shBuf, 92 + i * 16, one); }
    const over = D[2] * sst(D[0] - 1.5, D[0] + 1.5, 1.5) * (1 - sst(D[1] - 1.5, D[1] + 1.5, 1.5)), g = 1 - .72 * over; this.dusk = g;  }
  compute(e) {
    const c = this.ctx, Q = this.Q, P = this.P, g0 = c.game.state || {}; const n = this.frame = (this.frame || 0) + 1; const live = !this.soft;
    if (live && !(n & 1)) { // clouds: a few tiles on every second frame; the fade follows the painting progress
      const q = e.beginComputePass({ label: 'clouds', ...c.time('clouds') }); this.#paint(q, this.Cp, this.tile, Q.per); q.end(); this.tile += Q.per; this.fade = this.A === this.Bp ? 0 : Math.min(1, this.tile / this.tiles);
    }
    if (this.jump) { const e1 = c.device.createCommandEncoder(); this.#sunMap(e1, 0, 1024); c.device.queue.submit([e1.finish()]); } else if (n & 1) this.#sunMap(e, ((n >> 1) % 16) * 64, 64);
    const strips = live ? 8 : 1, w = Q.comp[0] / strips; this.#uploadPano(((n >> 1) % strips) * w); if (this.jump) { this.jump = false; const b = this.blue || 0;
      if (Math.abs(this.A.blue - b) > .04 || Math.abs(this.Bp.blue - b) > .04) { const p = this.A; p.blue = b; this.#paintAll(p); this.Bp = p; const q = this.panos.filter(x => x !== p); this.Cp = q[0]; this.spare = q[1]; this.Cp.off = [...this.off]; this.Cp.blue = b; this.tile = 0; this.fade = 0; this.fadeNext = 0; this.#pairs(); } // the sky of another stretch
      this.#uploadPano(0); this.#compose(e, 0, Q.comp[0]); for (let i = 0; i < this.envMips + 2; i++) this.#env(e, i); } // put down somewhere else on the road: the whole sky at once
    else if (live ? n & 1 : n < 3) { this.#compose(e, 0, w); } // in turn with the clouds
    if (live && n % 6 === 0) { this.#env(e, this.envStep); this.envStep = (this.envStep + 1) % (this.envMips + 2); }
    if (live && this.tile >= this.tiles) { const old = this.A; this.A = this.Bp; this.Bp = this.Cp; this.Cp = old === this.A ? this.spare : old; this.Cp.off = [...this.off]; this.Cp.blue = blueAt(((g0.s || 0) + (g0.speed || 0) * 11) % LAP); this.tile = 0; this.cycle++; this.fadeNext = 1; } // painted for the place where it will be seen; the same for all its tiles, so no tile ever shows an edge
    const g = c.game, S = g.state, rear = !!(g.mirTex && g.mirDue && S?.q); if (rear) { const k = this.fuD; k[48] = 0; k[56] = 0; k[57] = Q.fog[1]; k.set(mat4.fromQT(quat.conj(quat.mul(S.q, quat.ypr(Math.PI, 0, 0)))), 60); k[76] = RT[0]; k[77] = RT[1]; c.queue.writeBuffer(this.fuR, 0, k); } // the mirrors are drawn next frame
    const f = Q.fog, q = e.beginComputePass({ label: 'fog', ...c.time('fog') }); q.setBindGroup(0, c.g0('fogVol')); q.setPipeline(P.fs); q.setBindGroup(1, this.gFs[this.ping]); q.dispatchWorkgroups(Math.ceil(f[0] / 4), Math.ceil(f[1] / 4), Math.ceil(f[2] / 4));
    q.setPipeline(P.fi); q.setBindGroup(1, this.gFi[this.ping ^ 1]); q.dispatchWorkgroups(Math.ceil(f[0] / 8), Math.ceil(f[1] / 8));
    if (rear) { q.setPipeline(P.fs); q.setBindGroup(1, this.gFs[2]); q.dispatchWorkgroups(RV[0] / 4, RV[1] / 4, Math.ceil(f[2] / 4)); q.setPipeline(P.fi); q.setBindGroup(1, this.gFi[2]); q.dispatchWorkgroups(RV[0] / 8, RV[1] / 8); }
    q.end(); this.ping ^= 1;
  }
  // test helper: scene-linear sky radiance for a list of [azimuth from the sun, elevation] in degrees
  async probe(list) { const d = this.ctx.device, [w, h] = this.Q.comp, b = d.createBuffer({ size: w * h * 8, usage: 9 }), e = d.createCommandEncoder(); e.copyTextureToBuffer({ texture: this.T.comp }, { buffer: b, bytesPerRow: w * 8 }, [w, h]); d.queue.submit([e.finish()]); await b.mapAsync(1); const a = new Uint16Array(b.getMappedRange()).slice(); b.destroy();
    const f = v => { const s = v >> 10 & 31, m = v & 1023; return s ? 2 ** (s - 15) * (1 + m / 1024) : m * 2 ** -24; };
    const r = d.createBuffer({ size: 144, usage: 9 }), e2 = d.createCommandEncoder(); e2.copyBufferToBuffer(this.ctx.shBuf, 0, r, 0, 144); d.queue.submit([e2.finish()]); await r.mapAsync(1); const g = [...new Float32Array(r.getMappedRange())].map(x => +x.toFixed(3));
    const E = (x, y, z) => [0, 1, 2].map(i => +(g[i] + g[4 + i] * y + g[8 + i] * z + g[12 + i] * x + g[16 + i] * x * y + g[20 + i] * y * z + g[24 + i] * (3 * z * z - 1) + g[28 + i] * x * z + g[32 + i] * (x * x - y * y)).toFixed(3)).join(' ');
    return ['up ' + E(0, 1, 0), 'sunward ' + E(.2, 0, -.98), 'away ' + E(-.2, 0, .98), 'side ' + E(1, 0, 0), 'down ' + E(0, -1, 0), 'mean ' + g.slice(0, 3)].concat(list.map(([az, el]) => { const t = az / 180, u = .5 + .5 * t * (1.5 - .5 * Math.abs(t)), x = (el + 3) / 93, v = (Math.sqrt(.1225 + 2.6 * x) - .35) / 1.3, i = 4 * (Math.min(h - 1, v * h | 0) * w + Math.min(w - 1, u * w | 0)); return [az, el, ...[0, 1, 2, 3].map(k => +f(a[i + k]).toFixed(3))].join(' '); })); }
  shadow() { } cockpitShadow() { } // keep the shadow passes alive (they clear the maps) even when nothing casts
  sky(p, rear) { const c = this.ctx; if (!this.gSky) this.gSky = c.group(this.Lsky, [{ buffer: this.pu }, this.A.view, this.Bp.view, this.T.mist.createView(), this.vA]);
    p.setPipeline(this.P.sky); p.setBindGroup(1, this.gSky); p.draw(3);
    if (this.fadeNext && !rear) { this.fadeNext = 0; this.fade = 0; this.#pairs(); } }
}
