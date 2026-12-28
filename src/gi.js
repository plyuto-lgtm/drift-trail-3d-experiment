/* Traced skylight and bounce. Every second pixel looks around itself in the depth picture, along two lines through its hemisphere, and marks which part of it is
   blocked (32 sectors per line, with a thickness, so a trunk or a rail does not block everything behind it). What is blocked loses its skylight and gets the light
   of the thing that blocks it instead: a sunlit cutting lights the shaded road side, grass tints the trunks. Collected over time, then spread along the surfaces.
   The landscape shaders leave the skylight share of their colour in alpha; only that part is touched. Afterwards alpha is 1 again (0 where the cabin hides the view).
   How it stays cheap: the looks do not read the full picture but one small one that holds colour and depth together (`near`, with three coarser levels for what is further away on the
   screen; each texel is a real pixel, never an average, another one every frame). Of the pixels that look, half do so in one frame and half in the next, like the fields of a chessboard;
   the resting half is moved along with the picture. The smoothing between neighbours happens on the way: a pixel takes its past from a spot just beside itself, another one every time. */
const FS = /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: V; o.p = vec4f(q * 2. - 1., 0., 1.); o.uv = vec2f(q.x, 1. - q.y); return o; }
`;
const CORE = /* wgsl */`
const ZB = .75; // the small picture keeps its depth as distance from here: half floats are finest around it, and the dash stands there
const NONE = -1000.; // nothing here: sky, or hidden by the cabin
fn ig(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
override CAB: f32 = 0.; // 1: the cabin: centimetres instead of metres, light is kept as radiance, and it looks in every second frame only
fn fi() -> i32 { return (i32(frame.frameIndex) >> u32(CAB)) & 0xffff; }
fn jit() -> vec2i { let f = fi(); return vec2i((f >> 1u) & 1, (f >> 2u) & 1); } // which pixel of each 2 x 2 stands for them; all four come up on the frames a field of the board is looking
fn pick() -> vec2i { let f = fi(); return vec2i((f * 5 + 3) & 7, (f * 3 + 1) & 7); } // the same for the coarser levels
`;
const PREP = CORE + /* wgsl */`
@group(1) @binding(0) var hdr: texture_2d<f32>;
@group(1) @binding(1) var dep: texture_depth_2d;
@group(1) @binding(2) var o0: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn cs(@builtin(global_invocation_id) id: vec3u) { let q = vec2i(id.xy); if (any(q >= vec2i(textureDimensions(o0)))) { return; } let px = min(q * 2 + jit(), vec2i(frame.res) - 1); let c = clean(textureLoad(hdr, px, 0)); let z = textureLoad(dep, px, 0);
  textureStore(o0, q, vec4f(min(c.rgb, vec3f(24.)), select(NONE, min(frame.near / max(z, 1e-7), 3e4) - ZB, z > 0. && c.a > 0.))); }
`;
const COARSE = CORE + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var o1: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var o2: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var o3: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn cs(@builtin(global_invocation_id) id: vec3u) { let q = vec2i(id.xy); let mx = vec2i(textureDimensions(t)) - 1; let k = pick(); textureStore(o1, q, textureLoad(t, min(q * 2 + (k & vec2i(1)), mx), 0));
  if (all((q & vec2i(1)) == vec2i(0))) { textureStore(o2, q / 2, textureLoad(t, min(q * 2 + (k & vec2i(3)), mx), 0)); if (all((q & vec2i(3)) == vec2i(0))) { textureStore(o3, q / 4, textureLoad(t, min(q * 2 + k, mx), 0)); } } }
`;
const TRACE = CORE + /* wgsl */`
@group(1) @binding(0) var near: texture_2d<f32>;
@group(1) @binding(1) var dep: texture_depth_2d;
@group(1) @binding(2) var vel: texture_2d<f32>;
@group(1) @binding(3) var hist: texture_2d<f32>;
@group(1) @binding(4) var histZ: texture_2d<f32>;
@group(1) @binding(5) var oc: texture_storage_2d<rgba16float, write>;
@group(1) @binding(6) var oz: texture_storage_2d<rgba16float, write>;
const PIX = 3.14159265; const SL = 2; const ST = 6;
// everything in view space: a pixel q at depth z stands at ray(q) * z
fn ray(q: vec2i) -> vec3f { return vec3f(((vec2f(q) + .5) * frame.invRes * vec2f(2., -2.) + vec2f(-1., 1.) - frame.jitter) * frame.tanHalf, -1.); }
fn at(q: vec2i, mx: vec2i) -> vec3f { let p = clamp(q, vec2i(0), mx); return ray(p) * (frame.near / max(textureLoad(dep, p, 0), 1e-7)); }
fn ac(x: vec2f) -> vec2f { let a = abs(x); let r = (1.5707963 - .156583 * a) * sqrt(max(1. - a, vec2f(0.))); return select(PIX - r, r, x >= vec2f(0.)); } // acos, half a degree off at most
fn look(hp: vec2i, px: vec2i, z: f32, mx: vec2i) -> vec4f { let P = ray(px) * z; let d = length(P); let V0 = -P / d; let hm = vec2i(textureDimensions(oc)) - 1;
  let l = at(px - vec2i(1, 0), mx) - P; let r = at(px + vec2i(1, 0), mx) - P; let u = at(px - vec2i(0, 1), mx) - P; let b = at(px + vec2i(0, 1), mx) - P;
  let hx = select(-l, r, dot(r, r) < dot(l, l)); let hy = select(-u, b, dot(b, b) < dot(u, u)); var N = normalize(cross(hy, hx)); if (dot(N, V0) < 0.) { N = -N; }
  let ex = d * frame.tanHalf.x * 2. * frame.invRes.x * 6.; if (CAB < .5 && max(dot(hx, hx), dot(hy, hy)) > ex * ex) { N = normalize(V0 + frame.view[1].xyz * .35); } // thin things: no surface to speak of
  let Rw = select(clamp(d * .20, .7, 40.), clamp(d * .20, .06, .22), CAB > .5); let H = frame.res.y; let Rp = clamp(Rw / (d * frame.tanHalf.y * 2.) * H, 6., .28 * H) * .5; let th = Rw * .10 + select(.10, .012, CAB > .5);
  let fr = f32(fi() & 63); let p0 = vec2f(hp) + .5; let n1 = ig(p0 + 5.588238 * fr); let n2 = ig(p0.yx + 47. + 3.17 * fr); var vis = 0.; var wv = 0.; var L = vec3f(0.); let k = pick(); let j2 = jit();
  for (var s = 0; s < SL; s++) { let ph = (f32(s) + n1) / f32(SL) * PIX; let dir = vec2f(cos(ph), sin(ph)); let D = vec3f(dir.x, -dir.y, 0.); let T = normalize(D - V0 * dot(D, V0)); let ax = cross(T, V0); let pn = N - ax * dot(N, ax); let ln = length(pn); if (ln < 1e-3) { continue; }
    let n = sign(dot(pn, T)) * ac(vec2f(clamp(dot(pn, V0) / ln, -1., 1.))).x; var occ = 0u;
    for (var sd = -1.; sd < 2.; sd += 2.) { for (var j = 0; j < ST; j++) { let t = (f32(j) + n2) / f32(ST); let rr = t * t * Rp + 1. + .5 * f32(j); let q0 = hp + vec2i(round(dir * sd * rr)); if (any(q0 < vec2i(0)) || any(q0 > hm)) { break; }
        let l = u32(clamp(log2(rr) - 3., 0., 3.)); let c = textureLoad(near, vec2u(q0) >> vec2u(l), l); if (c.a < -100.) { continue; } let q = ((q0 >> vec2u(l)) << vec2u(l)) + (k & vec2i((1 << l) - 1));
        let dl = ray(q * 2 + j2) * (c.a + ZB) - P; let fl = length(dl); if (fl < 1e-4) { continue; } let bk = dl - V0 * th * (1. + fl / Rw);
        let a = ac(clamp(vec2f(dot(dl, V0) / fl, dot(bk, V0) * inverseSqrt(max(dot(bk, bk), 1e-12))), vec2f(-1.), vec2f(1.))) * sd; let h = clamp((a - n) / PIX + .5, vec2f(0.), vec2f(1.)); let lo = min(h.x, h.y) * 32.; let hi = max(h.x, h.y) * 32.;
        let i0 = u32(floor(lo)); let cn = u32(clamp(ceil(hi - lo - .25), 0., 32.)); if (cn == 0u || i0 > 31u) { continue; } let bits = (0xffffffffu >> (32u - cn)) << i0; let nw = bits & ~occ; occ |= bits;
        L += c.rgb * (f32(countOneBits(nw)) / 32. * sat(dot(N, dl) / fl * 1.4 + .1) * 1.6); } }
    vis += (1. - f32(countOneBits(occ)) / 32.) * ln; wv += ln; }
  let ao = select(1., vis / wv, wv > 0.); var E = vec3f(1.); if (CAB < .5) { E = max(env_diffuse(vec3f(dot(frame.view[0].xyz, N), dot(frame.view[1].xyz, N), dot(frame.view[2].xyz, N))), vec3f(1e-3)); }
  return vec4f(min(L / f32(SL) / E, vec3f(select(6., 40., CAB > .5))), ao); }
// what this spot had before: colour, and how many looks are in it (-1: nothing)
struct Past { c: vec4f, n: f32 };
fn past(uv: vec2f, d: f32, hs: vec2f) -> Past { if (any(uv <= vec2f(0.)) || any(uv >= vec2f(1.))) { return Past(vec4f(0.), -1.); } let hz = textureLoad(histZ, vec2i(uv * hs), 0); if (hz.r <= 0. || abs(hz.r - d) > .08 * d) { return Past(vec4f(0.), -1.); } return Past(textureSampleLevel(hist, sClamp, uv, 0.), hz.g); }
@compute @workgroup_size(4, 8) fn cs(@builtin(global_invocation_id) id: vec3u) { let mx = vec2i(frame.res) - 1; let hs = vec2f(textureDimensions(oc)); let odd = i32(id.y + u32(fi())) & 1; let j2 = jit();
  let a = vec2i(i32(id.x) * 2 + odd, i32(id.y)); let b = vec2i(i32(id.x) * 2 + 1 - odd, i32(id.y)); if (id.y >= u32(hs.y)) { return; }
  var ca = vec4f(0., 0., 0., 1.); var da = 0.; var na = 0.; let pa = min(a * 2 + j2, mx); let ga = textureLoad(near, a, 0).a; // this one looks
  if (ga > -100. && a.x < i32(hs.x)) { let z = frame.near / max(textureLoad(dep, pa, 0), 1e-7); da = length(ray(pa)) * z; ca = look(a, pa, z, mx); let uv = (vec2f(a) + .5) / hs - textureLoad(vel, pa, 0).xy * (1. + CAB); let fr = f32(fi() & 63); let p0 = vec2f(a) + .5;
    var h = past(uv + (vec2f(ig(p0 + 2.31 * fr + 11.), ig(p0.yx + 7.77 * fr + 31.)) - .5) * 1.7 / hs, da, hs); if (h.n < 0.) { h = past(uv, da, hs); } if (h.n >= 0.) { na = min(h.n + 1., 7.); ca = mix(h.c, ca, 1. / (na + 1.)); } }
  textureStore(oc, a, ca); textureStore(oz, a, vec4f(da, na, 0., 0.));
  var cb = vec4f(0., 0., 0., 1.); var db = 0.; var nb = 0.; let pb = min(b * 2 + j2, mx); // this one rests
  if (b.x < i32(hs.x) && textureLoad(near, b, 0).a > -100.) { db = length(ray(pb)) * frame.near / max(textureLoad(dep, pb, 0), 1e-7); let h = past((vec2f(b) + .5) / hs - textureLoad(vel, pb, 0).xy * (1. + CAB), db, hs); if (h.n >= 0.) { cb = h.c; nb = h.n; } else if (abs(da - db) < .1 * db) { cb = ca; } }
  textureStore(oc, b, cb); textureStore(oz, b, vec4f(db, nb, 0., 0.)); }
`;
/* Reads the small light picture at uv for a surface d metres away: the four texels round it, each as far as it lies on the same surface. The usual case, all four on it, costs two reads. */
export const GI_UP = /* wgsl */`
fn gi_up(tc: texture_2d<f32>, tz: texture_2d<f32>, uv: vec2f, d: f32, k: f32) -> vec4f { let hs = vec2f(textureDimensions(tc)); let p = clamp(uv * hs, vec2f(1.), hs - 1.) - .5; let b = floor(p); let f = p - b; let z = textureGather(0, tz, sClamp, (b + 1.) / hs); let w = exp(-abs(z - d) / d * k) * step(vec4f(1e-4), z);
  if (min(min(w.x, w.y), min(w.z, w.w)) > .55) { return textureSampleLevel(tc, sClamp, (p + .5) / hs, 0.); }
  let g = w * (vec4f((1. - f.x) * f.y, f.x * f.y, f.x * (1. - f.y), (1. - f.x) * (1. - f.y)) + .04); let s = g.x + g.y + g.z + g.w; if (s < 1e-4) { return vec4f(0., 0., 0., 1.); } let q = vec2i(b);
  return (textureLoad(tc, q + vec2i(0, 1), 0) * g.x + textureLoad(tc, q + vec2i(1, 1), 0) * g.y + textureLoad(tc, q + vec2i(1, 0), 0) * g.z + textureLoad(tc, q, 0) * g.w) / s; }
`;
const COMPOSE = FS + CORE + GI_UP + /* wgsl */`
@group(1) @binding(0) var hdr: texture_2d<f32>;
@group(1) @binding(1) var dep: texture_depth_2d;
@group(1) @binding(2) var gi: texture_2d<f32>;
@group(1) @binding(3) var giZ: texture_2d<f32>;
override ON: f32 = 1.;
@fragment fn fs(v: V) -> @location(0) vec4f { let px = vec2i(v.p.xy); let c = clean(textureLoad(hdr, px, 0)); if (c.a <= 0.) { return vec4f(0.); } let z = textureLoad(dep, px, 0); if (ON < .5 || z <= 0.) { return vec4f(c.rgb, 1.); }
  let nd = (v.uv * vec2f(2., -2.) + vec2f(-1., 1.) - frame.jitter) * frame.tanHalf; let d = sqrt(1. + dot(nd, nd)) * frame.near / z; let fr = f32(fi() & 63); // the spot is shaken a little: the smoothing over time turns that into a wider, softer filter
  let s = gi_up(gi, giZ, v.uv + (vec2f(ig(v.p.xy + 5.588238 * fr), ig(v.p.yx + 47. + 3.17 * fr)) - .5) * 1.5 / vec2f(textureDimensions(gi)), d, 40.); let ao = pow(s.a, 1.25); // a little deeper than measured: the short reach misses the far blockers
  let m = max(vec3f(ao) + s.rgb, vec3f(.05)); return vec4f(c.rgb * (1. + c.a * (m - 1.)), 1.); }
`;
export default class Light {
  constructor(ctx) { this.ctx = ctx; this.gen = -1; this.n = 0; }
  async init() { const c = this.ctx, d = c.device, F = 2, C = 4, t = v => ({ visibility: v, texture: {} }), z = v => ({ visibility: v, texture: { sampleType: 'depth' } }), o = { visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float' } }, L = (l, a) => c.layout(a.map((e, i) => ({ binding: i, ...e })), l);
    this.L0 = L('giNear', [t(C), z(C), o]); this.Lm = L('giCoarse', [t(C), o, o, o]); this.L1 = L('giTrace', [t(C), z(C), t(C), t(C), t(C), o, o]); this.L2 = L('giCompose', [t(F), z(F), t(F), t(F)]); const b = c.shader('giCompose', COMPOSE), tr = c.shader('giTrace', TRACE);
    const P = (label, constants) => d.createRenderPipelineAsync({ label, layout: d.createPipelineLayout({ bindGroupLayouts: [c.G0, this.L2] }), vertex: { module: b, entryPoint: 'vs' }, fragment: { module: b, entryPoint: 'fs', targets: [{ format: 'rgba16float' }], constants } });
    const pr = c.shader('giNear', PREP), co = c.shader('giCoarse', COARSE), both = (l, m, g) => Promise.all([0, 1].map(CAB => c.computePipeline(l, m, [g], 'cs', { CAB })));
    [this.pn, this.pm, this.pt, this.p2, this.p0] = await Promise.all([both('giNear', pr, this.L0), both('giCoarse', co, this.Lm), both('giTrace', tr, this.L1), P('giCompose', { ON: 1 }), P('giOff', { ON: 0 })]); }
  #targets() { const c = this.ctx; if (this.gen === c.rtGen) return; this.gen = c.rtGen; for (const t of this.tx || []) t.destroy(); const s = this.s = [Math.ceil(c.w / 2), Math.ceil(c.h / 2)], mk = (label, mipLevelCount = 1, size = s) => c.device.createTexture({ label, size, format: 'rgba16float', mipLevelCount, usage: 4 | 8 }), v = c.rtv;
    this.tx = ['gi0', 'gi1', 'giZ0', 'giZ1', 'giC0', 'giC1', 'giCZ0', 'giCZ1'].map(l => mk(l)); const up = s.map(x => Math.ceil(x / 8) * 8), near = mk('giNear', 4, up); this.tx.push(near); const [a, b, za, zb, ca, cb, cza, czb] = this.tv = this.tx.map(t => t.createView({ label: t.label })), nv = this.tv[8], nl = [0, 1, 2, 3].map(i => near.createView({ baseMipLevel: i, mipLevelCount: 1 })); this.out = c.rt.copy.createView({ baseMipLevel: 0, mipLevelCount: 1 });
    this.gn = c.group(this.L0, [v.hdr, v.depth, nl[0]]); this.gnc = c.group(this.L0, [v.hdr, v.cdepth, nl[0]]); this.gm = c.group(this.Lm, nl);
    this.g1 = [[b, zb, a, za], [a, za, b, zb]].map(g => c.group(this.L1, [nv, v.depth, v.vel, ...g])); this.gc = [[cb, czb, ca, cza], [ca, cza, cb, czb]].map(g => c.group(this.L1, [nv, v.cdepth, v.vel, ...g])); this.pair = [[ca, cza], [cb, czb]]; this.cab = [this.pair[0], this.pair[0]]; this.cn = 0; this.g2 = [[a, za], [b, zb]].map(g => c.group(this.L2, [v.hdr, v.depth, ...g])); }
  #trace(enc, label, k, prep, g) { const c = this.ctx, [w, h] = this.s, p = enc.beginComputePass({ label, ...c.time('light') }), n = x => Math.ceil(x / 8); p.setBindGroup(0, c.g0()); p.setPipeline(this.pn[k]); p.setBindGroup(1, prep); p.dispatchWorkgroups(n(w), n(h)); p.setPipeline(this.pm[k]); p.setBindGroup(1, this.gm); p.dispatchWorkgroups(n(Math.ceil(w / 2)), n(Math.ceil(h / 2))); p.setPipeline(this.pt[k]); p.setBindGroup(1, g); p.dispatchWorkgroups(n(w), n(h)); p.end(); }
  // hdr (alpha = skylight share) -> rt.copy level 0 with the finished light and plain alpha
  render(enc, on) { this.#targets(); const c = this.ctx, i = this.i = this.n++ & 1; if (on) this.#trace(enc, 'giTrace', 0, this.gn, this.g1[i]);
    const r = enc.beginRenderPass({ label: 'giCompose', colorAttachments: [{ view: this.out, loadOp: 'clear', storeOp: 'store' }], ...c.time('light') }); r.setPipeline(on ? this.p2 : this.p0); r.setBindGroup(0, c.g0()); r.setBindGroup(1, this.g2[i]); r.draw(3); r.end(); }
  // after the cabin is drawn: the same for its small gaps and for the light that spills from lit and sunlit parts; the lens pass of post.js adds it (cab: colour and distance, both places the same).
  // The cabin hardly moves before the eye, so every second frame is enough, on the frames in which no mirror is drawn
  cabin(enc) { if (this.cn && this.ctx.game.frame & 1) return; const i = this.cn++ & 1; this.#trace(enc, 'giCabin', 1, this.gnc, this.gc[i]); this.cab = [this.pair[i], this.pair[i]]; }
}
