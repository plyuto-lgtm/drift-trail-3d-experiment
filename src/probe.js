/* One reflection source for everything that shines: the landscape round the car as a belt of four faces (north, east, south, west: fixed in the world, so a turning car changes
   nothing), 128 x 128 each, from 22 degrees below the horizon to 58 above. The faces are drawn with the coarse lists of the mirror view, one at a time, on the frames the mirrors
   leave free. Every frame a small pass moves all four to where the camera is now (each texel knows its distance), adds the fog and blends the result over a few frames: nobody can
   see the faces take turns. The belt holds land only (rgb times coverage, a: coverage); the sky comes from the environment cube, so it never waits for a face. */
import { SUN_DIR, NEAR } from './config.js';
import { mat4, quat, wrapDelta } from './math.js';
const N = 128, LO = -.4, HI = 1.6, MIPS = 6; // texels a face; tangent of the lowest and highest elevation
/* For shaders that bind the belt themselves: declare `tBelt: texture_2d<f32>` first. */
export const PROBE_WGSL = /* wgsl */`
fn belt_uv(d: vec3f) -> vec2f { let a = abs(d.xz); let m = 1.0 / max(max(a.x, a.y), 1e-5); var f = 0.0; var t = d.x * m;
  if (a.y >= a.x) { if (d.z > 0.0) { f = 2.0; t = -t; } } else { f = select(3.0, 1.0, d.x > 0.0); t = d.z * m * select(-1.0, 1.0, d.x > 0.0); }
  return vec2f((f + 0.5 + 0.5 * t) * 0.25, (${HI.toFixed(2)} - d.y * m) * ${(1 / (HI - LO)).toFixed(4)}); }
fn belt_at(d: vec3f, lod: f32) -> vec4f { let l = clamp(lod, 0.0, ${(MIPS - 1).toFixed(1)}); let uv = belt_uv(d); let h = 0.5 * exp2(l) / ${N}.0; return textureSampleLevel(tBelt, sRep, vec2f(uv.x, clamp(uv.y, h, 1.0 - h)), l); }
fn probe_mix(D: vec3f, R: vec3f, rough: f32) -> vec3f { let b = belt_at(D, log2(max(90.0 * rough * rough, 1.0))); return b.rgb + (1.0 - b.a) * env_specular(R, rough); }
// what a surface of this roughness sees along R (world): the landscape in front of the sky
fn probe(R: vec3f, rough: f32) -> vec3f { return probe_mix(R, R, rough); }
// the same from a point that is not at the camera (p relative to it): the landscape stands about as far away as the edge of the road's clearing
fn probe_from(p: vec3f, R: vec3f, rough: f32) -> vec3f { let q = dot(p.xz, p.xz); let r = max(18.0, sqrt(q) * 1.5); let a = max(dot(R.xz, R.xz), 1e-4); let b = dot(p.xz, R.xz); let t = (sqrt(max(b * b + a * (r * r - q), 0.0)) - b) / a; return probe_mix(normalize(p + R * t), R, rough); }
`;
const RESOLVE = /* wgsl */`
struct PU { off: array<vec4f, 4>, k: vec4f }; // where each face was drawn, from the camera of now; k.x: share of the new picture
@group(1) @binding(0) var<uniform> U: PU;
@group(1) @binding(1) var col: texture_2d_array<f32>;
@group(1) @binding(2) var dep: texture_depth_2d_array;
@group(1) @binding(4) var hd: texture_2d<f32>;     // last frame: 1 / distance along the axis of the face
const N = ${N}.0; const LO = ${LO.toFixed(2)}; const HI = ${HI.toFixed(2)};
struct F { f: i32, t: f32, y: f32 };
fn dir_of(f: i32, t: f32, y: f32) -> vec3f { switch f { case 0: { return vec3f(t, y, -1.0); } case 1: { return vec3f(1.0, y, t); } case 2: { return vec3f(-t, y, 1.0); } default: { return vec3f(-1.0, y, -t); } } }
fn on_face(d: vec3f, f: i32) -> F { var m = 0.0; var t = 0.0; switch f { case 0: { m = -d.z; t = d.x; } case 1: { m = d.x; t = d.z; } case 2: { m = d.z; t = -d.x; } default: { m = -d.x; t = -d.z; } } m = 1.0 / max(m, 1e-3); return F(f, t * m, d.y * m); }
fn face(d: vec3f) -> i32 { let a = abs(d.xz); if (a.y >= a.x) { return select(0, 2, d.z > 0.0); } return select(3, 1, d.x > 0.0); }
fn find(X: vec3f, g: i32) -> F { let f = face(X - U.off[g].xyz); return on_face(X - U.off[f].xyz, f); }
fn px_of(q: F) -> vec2f { return vec2f(q.t * 0.5 + 0.5, (HI - q.y) / (HI - LO)) * N; }
fn zat(q: F) -> f32 { let z = textureLoad(dep, vec2i(clamp(px_of(q), vec2f(0.0), vec2f(N - 1.0))), q.f, 0); return select(${NEAR} / max(z, 1e-9), 2e4, z <= 0.0); }
struct V { @builtin(position) p: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { return V(vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0)); }
struct O { @location(0) c: vec4f, @location(1) d: vec4f };
@fragment fn fs(v: V) -> O { let g = i32(v.p.x / N); let y = HI - v.p.y / N * (HI - LO); let d = dir_of(g, (v.p.x / N - f32(g)) * 2.0 - 1.0, y); let dd = dot(d, d);
  // where the ray of now meets the land as the faces remember it
  let i0 = textureLoad(hd, vec2i(v.p.xy), 0).r; var r = select(30.0, 1.0 / max(i0, 5e-5), i0 > 0.0); var q = find(d * r, g);
  for (var i = 0; i < 4; i++) { let X = dir_of(q.f, q.t, q.y) * zat(q) + U.off[q.f].xyz; r = mix(r, clamp(dot(X, d) / dd, 0.8, 2e4), select(1.0, 0.6, i > 1)); q = find(d * r, g); }
  let p = px_of(q) - 0.5; let b = floor(p); let f = p - b; var c = vec4f(0.0); var iz = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let t = clamp(vec2i(b) + o, vec2i(0), vec2i(i32(N) - 1)); let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1); let z = textureLoad(dep, t, q.f, 0); if (z > 0.0) { c += vec4f(min(textureLoad(col, t, q.f, 0).rgb, vec3f(30.0)), 1.0) * w; iz += z / ${NEAR} * w; } }
  // fog between here and there: how thick it is comes from the volume ahead, its colour from the sky low in this direction
  if (c.a > 0.0) { iz /= c.a; let l = sqrt(dd) / max(iz, 1e-5); let T = fog_at(normalize(vec3f(frame.camFwd.x, clamp(frame.camFwd.y, -0.06, 0.06), frame.camFwd.z)) * min(l, 9000.0)).a; c = vec4f(c.rgb * T + env_specular(normalize(vec3f(d.x, max(d.y, 0.035), d.z)), 0.30) * (1.0 - T) * c.a, c.a); } else { iz = 5e-5; }
  c *= smoothstep(HI, HI - 0.40, y); // tall things end softly in the sky, not at the edge of the picture
  let h = belt_at(d * r + frame.camDelta, 0.0); var o: O; o.c = mix(h, c, U.k.x); o.d = vec4f(iz, 0.0, 0.0, 1.0); return o; }
`;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const LR = norm(cross([0, 1, 0], SUN_DIR)), LU = cross(SUN_DIR, LR), AXIS = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
export default class Probe {
  constructor(ctx) { this.ctx = ctx; this.at = [null, null, null, null]; this.when = [0, 0, 0, 0]; this.blend = 1; this.count = 0; }
  // the belt exists at once (empty: only sky), so that other modules can bind it while this one is still getting ready
  static shared(ctx) { return ctx.probe ||= new Probe(ctx).#make(); }
  #make() { const d = this.ctx.device, T = GPUTextureUsage; this.belt = d.createTexture({ label: 'probe belt', format: 'rgba16float', size: [4 * N, N], mipLevelCount: MIPS, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC | T.COPY_DST }); this.view = this.belt.createView(); return this; }
  init() { return this.wait ||= this.#init(); }
  async #init() { const c = this.ctx, d = c.device, T = GPUTextureUsage, S = 2; const mk = (label, format, o = {}) => d.createTexture({ label: 'probe ' + label, format, size: [4 * N, N], usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC | T.COPY_DST, ...o }), arr = { size: [N, N, 4], usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT };
    this.col = mk('faces', 'rgba16float', arr); this.dep = mk('depth', 'depth32float', arr); this.vel = mk('vel', 'rg16float', { size: [N, N], usage: T.RENDER_ATTACHMENT }).createView(); this.dist = mk('distance', 'r16float'); this.A = mk('new', 'rgba16float'); this.B = mk('new distance', 'r16float'); this.va = this.A.createView(); this.vb = this.B.createView();
    const one = (t, i) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }); this.fc = [0, 1, 2, 3].map(i => one(this.col, i)); this.fd = [0, 1, 2, 3].map(i => one(this.dep, i));
    this.u = new Float32Array(20); this.ub = c.buffer(80, GPUBufferUsage.UNIFORM, 'probe'); const tx = (b, t = {}) => ({ binding: b, visibility: S, texture: t }), L = c.layout([{ binding: 0, visibility: S, buffer: {} }, tx(1, { viewDimension: '2d-array' }), tx(2, { sampleType: 'depth', viewDimension: '2d-array' }), tx(3), tx(4, { sampleType: 'unfilterable-float' })], 'probe');
    this.bg = c.group(L, [{ buffer: this.ub }, this.col.createView({ dimension: '2d-array' }), this.dep.createView({ dimension: '2d-array' }), this.belt.createView({ mipLevelCount: 1 }), this.dist.createView()]);
    this.P = await c.pipeline({ label: 'probe', code: '@group(1) @binding(3) var tBelt: texture_2d<f32>; // last frame\n' + PROBE_WGSL + RESOLVE, kind: 'custom', depth: null, cull: 'none', groups: [L], targets: [{ format: 'rgba16float' }, { format: 'r16float' }] });
    this.ready = true; }
  /* Called by the game before the modules prepare the main view. Draws the face that is most out of date: faces beside the way age with every metre, those ahead and behind slowly.
     A standing car draws nothing. After a jump all four are drawn at once. */
  draw(game) { if (!this.ready || this.bad) return; const c = this.ctx, S = game.state, cam = game.camWorld, maps = game.maps; if (game.cut) { this.at.fill(null); this.blend = 1; return; } if (game.quality === 'low' || !game.frame || !game.trees || !game.terrain?._sets || !maps || maps.some(q => Math.hypot(cam[0] - q.cam[0], cam[2] - q.cam[2]) > 40)) return;
    const all = this.at.some(a => !a); if (!all) { if (game.frame % 4 === 0) this.due = true; if (!this.due || game.rearAt === game.frame) return; this.due = false; } // never in the same frame as the mirrors
    const v = Math.hypot(S.vx || 0, S.vz || 0), hx = v > .5 ? S.vx / v : 0, hz = v > .5 ? S.vz / v : 0; let best = -1, most = game.lean ? 2 : 1;
    if (!all) for (let i = 0; i < 4; i++) { const a = this.at[i], m = Math.hypot(wrapDelta(cam[0] - a[0]), cam[1] - a[1], wrapDelta(cam[2] - a[2])), k = Math.abs(AXIS[i][0] * hz - AXIS[i][2] * hx), need = m * (.35 + .65 * k) / 1.6 + (m > .2 ? (game.time - this.when[i]) / 1.5 : 0); if (need > most) { most = need; best = i; } }
    try { if (all) { for (let i = 0; i < 4; i++) if (!this.at[i]) this.#face(game, i); this.blend = 1; } else if (best >= 0) this.#face(game, best); } catch (e) { console.error('probe: ' + (e.stack || e)); this.bad = true; } }
  #face(game, i) { const c = this.ctx, d = c.device, cam = game.camWorld, F = this.F ||= new Float32Array(260).fill(1, 256), f = AXIS[i], view = mat4.fromQT(quat.conj(quat.ypr(YAW[i], 0, 0))), p = new Float64Array(16), h = (HI - LO) / 2; p[0] = 1; p[5] = 1 / h; p[9] = (HI + LO) / 2 / h; p[11] = -1; p[14] = NEAR; const m = mat4.mul(p, view), O = game.roadsurface;
    F.set(game.F); for (const o of [0, 16, 32]) F.set(m, o); F.set(mat4.invert(m), 48); F.set(view, 64); const H = N * HI / h; F.set([N, H, 1 / N, 1 / H, 0, 0, 0, 0], 144); F.set([...f, NEAR, 1, HI], 156); F[223] = 1; F[242] = 0; // coarse plants; lightning would stay on the picture until the face is drawn again
    const l = [dot(cam, LR), dot(cam, LU), dot(cam, SUN_DIR)]; for (let k = 0; k < 3; k++) { const q = game.maps[k], R = game.F[216 + k], D = 320 + R * 2.3, o = 168 + k * 16; for (let a = 0; a < 3; a++) { F[o + a * 4] = LR[a] / R; F[o + a * 4 + 1] = LU[a] / R; F[o + a * 4 + 2] = -SUN_DIR[a] / D; F[o + a * 4 + 3] = 0; } F[o + 12] = (l[0] - q.x) / R; F[o + 13] = (l[1] - q.y) / R; F[o + 14] = (q.z - l[2] + 260 + R) / D; F[o + 15] = 1; } // the shadow maps are still those of the last frame
    const G = this.G ||= Object.assign(Object.create(game), { isRear: true, camera: Object.create(game.camera) }); G.F = F; G.camFwd = f; G.camera.hfov = Math.PI / 2; c.queue.writeBuffer(c.frameBuf, 0, F);
    game.terrain.update(0, G); game.trees.view(G); game.props?.view(G); for (const v of game.props?.vis || []) v.l = v.far || v.l; O?.viewLite?.(G); const e = d.createCommandEncoder({ label: 'probe face' }); game.trees.compute(e);
    const q = e.beginRenderPass({ label: 'probe face', colorAttachments: [{ view: this.fc[i], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }, { view: this.vel, loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: this.fd[i], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...c.time('mirrors') });
    q.setBindGroup(0, c.g0('fogVol')); /* without fog: it is added when the faces are put together */ this.#ground(q, game.terrain); game.trees.opaque(q); game.props?.opaque(q); O?.roadLite?.(q); q.end(); c.queue.submit([e.finish()]); this.at[i] = [...cam]; this.when[i] = game.time; this.last = game.frame; this.count++; }
  // the terrain with every strip one step coarser and a tenth of the points in the patches: a cell is still smaller than three texels here
  #ground(p, t) { if (!t.gS?.[2] || !t.sp?.[2] || !t.gP || !t.vis) return t.opaque(p); if (!this.ip) { const a = [], K = 4; for (let y = 0; y < 40; y += K) for (let x = 0; x < 40; x += K) { const i = y * 41 + x, j = i + 41 * K; a.push(i, j, i + K, i + K, j, j + K); } this.ipn = a.length; this.ip = this.ctx.buffer(new Uint16Array(a), GPUBufferUsage.INDEX, 'probe grid'); }
    t._sets(p, t.sG); for (let l = 0; l < 3; l++) { const a = t.runs[l * 2], n = t.runs[l * 2 + 1], k = Math.min(2, l + 1); if (!n) continue; p.setPipeline(t.sp[k]); p.setIndexBuffer(t.gS[k].buf, 'uint16'); p.drawIndexed(t.gS[k].n, n, 0, 0, a); }
    p.setBindGroup(3, t.pG); p.setPipeline(t.pp); p.setIndexBuffer(this.ip, 'uint16'); p.drawIndexed(this.ipn, t.nP); t.water?.lite(p); }
  /* Every frame, in the main command buffer: the belt as it looks from here. */
  resolve(enc, game) { if (!this.ready || this.bad || this.at.some(a => !a)) return; const c = this.ctx, cam = game.camWorld, u = this.u; for (let i = 0; i < 4; i++) { const a = this.at[i]; u[i * 4] = wrapDelta(a[0] - cam[0]); u[i * 4 + 1] = a[1] - cam[1]; u[i * 4 + 2] = wrapDelta(a[2] - cam[2]); } u[16] = this.blend; this.blend = 1 - Math.exp(-Math.min(.05, game.dt || .016) / .11); c.queue.writeBuffer(this.ub, 0, u);
    const p = enc.beginRenderPass({ label: 'probe', colorAttachments: [{ view: this.va, loadOp: 'clear', storeOp: 'store' }, { view: this.vb, loadOp: 'clear', storeOp: 'store' }], ...c.time('mirrors') }); p.setPipeline(this.P); p.setBindGroup(0, c.g0()); p.setBindGroup(1, this.bg); p.draw(3); p.end();
    enc.copyTextureToTexture({ texture: this.A }, { texture: this.belt }, [4 * N, N]); enc.copyTextureToTexture({ texture: this.B }, { texture: this.dist }, [4 * N, N]); c.genMips(enc, this.belt); }
}
