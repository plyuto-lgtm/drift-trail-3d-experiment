// Vegetation shaders: culling, meshes, impostors, bake, shadow casters.
export const VEG_TYPES = /* wgsl */`
struct TP { dims: vec4f, lod: vec4f, bark: vec4f, leaf: vec4f, x: vec4f }; // dims: vertex scale, height, radius, extinction 1/m; lod: near, mid, end, kind (0 tree, 1 shrub, 2 grass); bark rgb + roughness; leaf rgb + wind flex; x: has shadow proxy, transmission, tint spread, autumn colours (1 birch, 2 larch)
// far trees: fewer and wider, so that the stand keeps its cover with a third of the quads
fn keep_of(d: f32) -> f32 { return mix(1.0, 0.40, smoothstep(520.0, 1700.0, d)); }
// low plants thin out with the distance: beside the car every tuft, at sixty metres four of ten; the dither hides it
fn grass_keep(d: f32) -> f32 { return mix(1.0, 0.40, smoothstep(20.0, 62.0, d)); }
fn tree_width(seed: f32) -> f32 { return 0.88 + 0.30 * fract(seed * 5.31); }
`;
export const CULL = VEG_TYPES + /* wgsl */`
struct Chunk { o: vec3f, size: f32, base: u32, count: u32, flags: u32, pad: u32 };
struct Inst { p: u32, y: f32, a: u32, b: u32 };
@group(1) @binding(0) var<storage, read> chunks: array<Chunk>;
@group(1) @binding(1) var<storage, read> insts: array<Inst>;
@group(1) @binding(2) var<storage, read> tps: array<TP>;
@group(1) @binding(3) var<storage, read> lists: array<vec2u>; // base, capacity
@group(1) @binding(4) var<storage, read_write> cnt: array<atomic<u32>>;
@group(1) @binding(5) var<storage, read_write> outp: array<u32>;
fn emit(l: u32, rel: vec3f, a: u32, b: u32, fade: u32) {
  let i = atomicAdd(&cnt[l], 1u); let L = lists[l]; if (i >= L.y) { return; }
  let o = (L.x + i) * 6u; outp[o] = bitcast<u32>(rel.x); outp[o + 1u] = bitcast<u32>(rel.y); outp[o + 2u] = bitcast<u32>(rel.z); outp[o + 3u] = a; outp[o + 4u] = b; outp[o + 5u] = fade;
}
// fade byte: 0..127 incoming level (visible part = f), 128..255 outgoing (visible part = 1 - f)
fn fin(f: f32) -> u32 { return u32(sat(f) * 127.0); }
fn fout(f: f32) -> u32 { return 128u + u32(sat(f) * 127.0); }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let c = chunks[g.x]; let i = g.y * 64u + li; if (i >= c.count) { return; }
  let t = insts[c.base + i]; let rel = c.o + vec3f(f32(t.p & 0xffffu) / 65535.0 * c.size, t.y, f32(t.p >> 16u) / 65535.0 * c.size);
  let ty = (t.a >> 16u) & 127u; let T = tps[ty]; let s = 0.4 + f32((t.a >> 8u) & 255u) / 255.0; let h = T.dims.y * s; let rr = T.dims.z * s * 1.15;
  let cen = rel + vec3f(0.0, h * 0.5, 0.0); let rad = length(vec2f(h * 0.5, rr)) * 1.05; let dist = length(cen); let co = max(select(1.0, 1.8, frame.cascadeTexel.w > 0.5), frame.storm.w); let d1 = dist / mix(1.0, s, 0.6); let d = d1 * co; // the picture for the mirrors and a small screen get coarser plants
  let v = (frame.view * vec4f(cen, 0.0)).xyz; let z = -v.z; let q = sqrt(1.0 + frame.tanHalf * frame.tanHalf);
  let kind = u32(T.lod.w);
  if (z > -rad && abs(v.x) - frame.tanHalf.x * z < rad * q.x && abs(v.y) - frame.tanHalf.y * z < rad * q.y) {
    let f0 = select((d - T.lod.x * 0.84) / (T.lod.x * 0.16), 1.0, kind == 0u && frame.cascadeTexel.w > 0.5); /* no needles in the mirrors */ let f1 = (select(d, d1 * max(sqrt(frame.storm.w), select(1.0, 1.8, frame.cascadeTexel.w > 0.5)), kind > 0u) - T.lod.y * 0.86) / (T.lod.y * 0.14); let f2 = (d1 * select(1.0, 1.8, frame.cascadeTexel.w > 0.5) - T.lod.z * 0.8) / (T.lod.z * 0.2); // shrubs and grass end at f1, so they are cut less
    let gk = select(1.0, (grass_keep(dist) - f32((t.p * 2654435761u) >> 20u) / 4096.0) / 0.10, kind == 2u && dist > 20.0);
    var seen = true; if (kind == 0u && dist > 70.0) { seen = max(fog_at(cen).a, fog_at(rel + vec3f(0.0, h, 0.0)).a) > 0.015; } // what the fog hides altogether is not drawn
    if (seen) {
    if (f0 < 1.0) { emit(ty * 2u, rel, t.a, t.b, fout(f0)); }
    if (f0 > 0.0 && f1 < 1.0 && gk > 0.0) { emit(ty * 2u + 1u, rel, t.a, t.b, select(select(fout(f1), fin(gk), gk < 1.0 && f1 <= 0.0), fin(f0), f0 < 1.0)); }
    if (kind == 0u && f1 > 0.0 && f2 < 1.0) { let kp = (keep_of(dist) * 1.12 - f32((t.p * 2654435761u) >> 20u) / 4096.0) / 0.12; // hashed thinning, each tree comes in over a hundred metres
      if (kp > 0.0 || dist < 510.0) { emit(IMP, rel, t.a, t.b, select(select(fout(f2), fin(kp), kp < 1.0 && dist > 510.0), fin(f1), f1 < 1.0)); } } }
  }
  // ---- sun cascades. A caster counts only if its shadow can be seen: its top must stand in the sun and the strip it darkens must cross the view.
  if (c.flags == 0u || dist > 560.0) { return; }
  let w = rel.xz + frame.camPos.xz; let sh = textureSampleLevel(shadowHTex, sRep, w / WORLD, 0.0).rg; if (frame.flashDir.w < 0.01 && rel.y + h + frame.camPos.y < sh.r - max(sh.g, 0.5)) { return; }
  let v2 = (frame.view * vec4f(cen - frame.sunDir * (30.0 + 9.0 * h), 0.0)).xyz; let z2 = -v2.z; let mg = rad + 2.0; let mx = (mg + 0.05 * abs(z)) * q.x; let mx2 = (mg + 0.05 * abs(z2)) * q.x;
  if (z < -mg && z2 < -mg) { return; } if (v.x - frame.tanHalf.x * z > mx && v2.x - frame.tanHalf.x * z2 > mx2) { return; } if (-v.x - frame.tanHalf.x * z > mx && -v2.x - frame.tanHalf.x * z2 > mx2) { return; }
  let ahead = dot(cen, frame.sunDir); // the sun's penumbra swallows needles after 30 m and boughs after 90 m
  var inner = 9.0; // extent of the caster in the next finer cascade: fully inside means no pixel looks it up in this one
  for (var k = 0u; k < 3u; k++) {
    let R = frame.cascadeRadius[k]; let p = (frame.cascades[k] * vec4f(cen, 1.0)).xyz; let e = max(abs(p.x), abs(p.y)); let cov = inner < 0.82; inner = e + rad / R; if (cov) { break; }
    if (e > select(1.0, 0.87, k == 2u) + rad / R || p.z > 1.0 || p.z < -0.05) { continue; }
    if (k == 0u) { if (kind == 2u) { if (dist < 11.0 && h > 0.34) { emit(SH0 + ty, rel, t.a, t.b, 128u); } continue; } if (kind == 1u && dist > 34.0) { continue; }
      if (T.x.x > 0.5 && ahead > 12.0) { emit(select(P0, Q0, ahead > 85.0) + ty, rel, t.a, t.b, 128u); } else if (ahead < 70.0) { emit(SH0 + ty, rel, t.a, t.b, 128u); } }
    else if (k == 1u) { if (kind == 2u || (kind == 1u && dist > 42.0) || (T.x.x < 0.5 && dist > 60.0)) { continue; } emit(select(P1, Q1, T.x.x > 0.5 && ahead > 95.0) + ty, rel, t.a, t.b, 128u); }
    else if (T.x.x > 0.5 && h > 4.0) { emit(S2 + ty, rel, t.a, t.b, 128u); }
  }
}`;
export const FINAL = /* wgsl */`
@group(0) @binding(0) var<storage, read> cnt: array<u32>;
@group(0) @binding(1) var<storage, read> lists: array<vec2u>;
@group(0) @binding(2) var<storage, read> draws: array<vec4u>; // list, indexCount, firstIndex, baseVertex
@group(0) @binding(3) var<storage, read_write> args: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let i = g.x; if (i >= arrayLength(&draws)) { return; } let d = draws[i]; let o = i * 5u;
  args[o] = d.y; args[o + 1u] = min(cnt[d.x], lists[d.x].y); args[o + 2u] = d.z; args[o + 3u] = d.w; args[o + 4u] = 0u; }`;

const COMMON_VEG = VEG_TYPES + /* wgsl */`
const NV = 8.0; const EL = array<f32, 2>(0.0, 0.5235988);
@group(1) @binding(0) var<storage, read> tps: array<TP>;
@group(1) @binding(1) var atlasA: texture_2d<f32>;
@group(1) @binding(2) var atlasN: texture_2d<f32>;
@group(1) @binding(3) var barkA: texture_2d<f32>;
@group(1) @binding(4) var barkN: texture_2d<f32>;
@group(1) @binding(5) var barkM: texture_2d<f32>;
@group(1) @binding(6) var impA: texture_2d_array<f32>;
@group(1) @binding(7) var impB: texture_2d_array<f32>;
struct VI { @location(0) pos: vec4f, @location(1) uv: vec2f, @location(2) nt: vec4f, @location(3) rel: vec3f, @location(4) a: vec4u, @location(5) b: vec4f, @location(6) fade: u32 };
fn unoct(e: vec2f) -> vec3f { var n = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (n.y < 0.0) { let k = (1.0 - abs(n.zx)) * select(vec2f(-1.0), vec2f(1.0), n.xz >= vec2f(0.0)); n = vec3f(k.x, n.y, k.y); } return normalize(n); }
fn roty(v: vec3f, cs: vec2f) -> vec3f { return vec3f(cs.x * v.x + cs.y * v.z, v.y, -cs.y * v.x + cs.x * v.z); }
fn yaw_cs(a: u32) -> vec2f { let y = f32(a) * 0.0245437; return vec2f(cos(y), sin(y)); }
fn gust(w: vec2f, t: f32) -> f32 { let u = dot(w, vec2f(0.031, 0.021)) - t * 0.55; return 0.55 + 0.45 * sin(u) * sin(u * 0.37 + 1.3 + dot(w, vec2f(-0.011, 0.017))); }
// p: object position after yaw and scale (metres), r: instance rel
fn wind(p: vec3f, r: vec3f, T: TP, h: f32, seed: f32, t: f32) -> vec3f {
  let w = r.xz + frame.camPos.xz; let g = gust(w, t); let ph = seed * 6.2831 + dot(w, vec2f(0.7, 0.9)); let y = sat(p.y / h); let dir = vec2f(0.86, 0.51); let fl = T.leaf.w;
  if (T.lod.w > 1.5) { let k = y * y * h * fl; return vec3f(dir * (g * (0.55 + 0.25 * sin(t * 3.1 + ph)) + 0.10 * sin(t * 7.3 + ph * 2.0)) * k, 0.0).xzy; }
  let rad = length(p.xz); let sw = y * y * h * 0.006 * fl * (g * 1.1 + 0.5 * sin(t * 1.1 + ph)); let b = 0.011 * fl * rad * g;
  return vec3f(dir.x * sw + b * sin(t * 2.3 + p.y * 2.1 + ph), b * 1.3 * sin(t * 1.9 + atan2(p.z, p.x + 1e-4) * 3.0 + p.y * 1.7 + ph), dir.y * sw + b * cos(t * 2.0 + p.y * 1.9 + ph));
}
fn self_chord(p: vec3f, L: vec3f, T: TP) -> f32 { // p in object metres (unscaled, from the root); path through an ellipsoidal crown toward L
  let rd = vec3f(T.dims.z * 0.80, T.dims.y * 0.66, T.dims.z * 0.80); let q = (p - vec3f(0.0, T.dims.y * 0.36, 0.0)) / rd; let l = L / rd; let a = dot(l, l); let b = dot(q, l); let c = dot(q, q) - 1.0;
  let D = b * b - a * c; if (D <= 0.0) { return 0.0; } let e = sqrt(D); return max(0.0, (-b + e) / a) - max(0.0, (-b - e) / a);
}
fn dith(px: vec2f, fade: u32) -> bool { let n = ign_t(px * vec2f(1.0, 1.31) + 17.0); let f = f32(fade & 127u) / 127.0; if (fade < 128u) { return n >= f && f < 0.999; } return n < f; } // true = discard
// 4 rotating taps instead of the 18 of sun_shadow_at: needles hide the difference, TAA smooths the rest
var<private> gSun: f32 = 0.0; // the sun without the shadow of the plants
fn veg_shadow(rel: vec3f, N: vec3f, px: vec2f) -> f32 {
  let t = terrain_sun(rel); gSun = t; if (t <= 0.0) { return 0.0; } let k = ign_t(px); let lim = 0.97 - 0.10 * k;
  for (var c = 0u; c < 3u; c++) { let tx = frame.cascadeTexel[c]; let m = frame.cascades[c]; let s = (m * vec4f(rel + N * tx * 1.5, 1.0)).xyz; let e = max(abs(s.x), abs(s.y)); if (e >= lim || (s.z > 0.98 && c < 2u)) { continue; }
    let r = max(0.15, tx * 1.3); let z = min(s.z, 0.9995) - (0.05 + tx * 1.5 + r * 0.8) * length(vec3f(m[0].z, m[1].z, m[2].z)); let uv = s.xy * vec2f(0.5, -0.5) + 0.5; let q = r * 0.5 / frame.cascadeRadius[c]; let a = k * 6.2831853; let u = vec2f(cos(a), sin(a)) * q; let w = vec2f(-u.y, u.x) * 0.6;
    let v = 0.25 * (textureSampleCompareLevel(shadowTex, sCmp, uv + u, c, z) + textureSampleCompareLevel(shadowTex, sCmp, uv - u, c, z) + textureSampleCompareLevel(shadowTex, sCmp, uv + w, c, z) + textureSampleCompareLevel(shadowTex, sCmp, uv - w, c, z));
    return t * select(v, mix(v, 1.0, smoothstep(0.72, 0.87, e)), c == 2u); }
  return t;
}
// Light on needles, leaves and blades. sh: 1 where they see the sun; through: the same for the light that shines through them (both already weakened by the crown on the way);
// ao: how open the place is, 1 the outer sprays, 0 at the trunk. Needles stand in clumps: the inside of a crown is far darker than its rim, and what is lit is lit by one bounce, not by many.
var<private> gVA: f32 = 1.62; // light that bounces on between the needles; a tuft of grass has less of it
var<private> gDeep: f32 = 1.0; // how much darker it gets towards the inside
var<private> gSheen: f32 = 1.0; // the shine of the sky on wax and water: needles have it, dry blades hardly
var<private> gFront: f32 = 0.0; // low plants: light of the bright sky behind them that comes through blade and leaf
var<private> gLeaf: f32 = 0.0; // thin leaves of birch and larch: the light of whatever sky stands behind them comes through
var<private> gSnow: f32 = 0.0; // share covered by snow: bright all through, no light comes through it
fn foliage(rel: vec3f, N: vec3f, alb: vec3f, ao: f32, thin: f32, sh: f32, through: f32, rough: f32, tt: vec3f) -> vec3f {
  let d2 = dot(rel, rel); let V = -rel * inverseSqrt(d2); let L = frame.sunDir; let ndl = dot(N, L); let w = sat((ndl + 0.25) / 1.25); let fw = sat(-dot(V, L)); let fw2 = fw * fw; let NoV = sat(dot(N, V));
  let occ = mix(sat(ao * mix(1.0, 0.345 + 0.805 * ao, gDeep)), pow(ao, 0.75), gSnow * 0.8); let th = thin * (1.0 - 0.85 * gSnow);
  var c = alb * 1.5 / PI * w * w * sh * sat(0.10 + 1.5 * ao) * frame.sunColor + spec_ggx(N, V, L, rough, vec3f(0.03)) * frame.sunColor * sh * sat(1.4 * ao) * (1.0 - 0.65 * fw2); // needles are no mirror at a grazing angle
  c += alb * tt / PI * th * (0.28 + 1.05 * fw2 * fw) * sat(0.6 - 0.4 * ndl) * through * sat(0.15 + 1.1 * ao) * frame.sunColor;
  let E = env_diffuse(N) * (1.0 + 0.45 * frame.fine.z)  /* open shade in front of a valley full of mist, as valley() in wgsl/terrain.js */; let g = 1.0 - NoV; let sheen = (0.010 + 0.030 * g * g * g * g) * mix(0.6, 1.3, frame.wet) * gSheen; // the wax on the needles, and water on it, carry the colour of the sky: that draws the boughs, not their green
  gAmb = alb * mix(gVA, 1.9, gSnow) * (E * occ + env_diffuse(-N) * occ * 0.22 * (0.2 + min(th, 0.8))) + E * sheen * occ; if (gLeaf > 0.0) { let u = normalize(vec3f(-V.x, max(0.03, -V.y), -V.z)); let f = fog_at(u * 500.0); var L1 = f.rgb; if (f.a > 0.08) { L1 += env_specular(u, 0.45) * f.a; } gAmb += alb * tt * L1 * (gLeaf * min(th, 1.0) * (0.10 + 0.90 * occ)); } c += gAmb; c += alb * 1.6 * head_light(rel, N, 0.25) * (0.25 + 0.75 * ao);
  let nr = 1.0 - smoothstep(28.0, 50.0, sqrt(d2)); if (gFront > 0.0) { if (nr > 0.0) { let u = normalize(vec3f(-V.x, 0.10, -V.z)); let f = fog_at(u * 500.0); var L1 = f.rgb; if (f.a > 0.08) { L1 += env_specular(u, 0.45) * f.a; } c += alb * L1 * (gFront * nr * (0.25 + min(th, 1.0)) * (0.15 + 0.85 * occ) * (1.0 - 0.85 * gSnow)); } } else if (nr > 0.0) { c += env_specular(reflect(-V, N), rough) * env_brdf(vec3f(0.03), rough, NoV) * occ * nr * 0.30 * gSheen; }
  let k = dusk_here(); gAmb *= k; return c * k;
}
// stand around the tree: x = share of ambient light at height y (0..1), y = direct sun over the neighbours' tops (used where no cascade reaches)
fn stand(b: vec2f, y: f32, d: f32, n: f32) -> vec2f { let line = b.y; return vec2f(mix(1.0, mix(0.32, 1.0, smoothstep(0.0, 0.8, y)), sat(b.x)), mix(1.0, smoothstep(line - 0.09, line + 0.13, y + (n - 0.5) * 0.10), smoothstep(150.0, 235.0, d))); }
// new snow on boughs and blades: thick where they face the sky, broken by the needles
fn snowed(alb: vec3f, up: f32, n: f32, k: f32) -> vec3f { gSnow = k * smoothstep(-0.05, 0.55, up + (n - 0.5) * 0.7); return mix(alb, vec3f(0.40, 0.415, 0.44), gSnow); }
// no two trees alike: age and vigour (brightness), blue-green to yellow-green, and some that are drying out
fn seedtint(sd: f32, k: f32) -> vec3f { let a = fract(sd * 7.13); let b = fract(sd * 3.77 + 0.13); let c = fract(sd * 11.9 + 0.4); var t = mix(vec3f(0.87, 0.97, 1.08), vec3f(1.13, 1.03, 0.84), b); t = mix(t, vec3f(1.38, 1.0, 0.70), smoothstep(0.84, 1.0, c) * 0.8); return mix(vec3f(1.0), t, k) * mix(0.66, 1.24, a); }
// and no two boughs of one tree: patches of a metre or two in p (metres in the crown), and older, browner needles inside
fn boughtint(p: vec3f, sd: f32, k: f32, ao: f32) -> vec3f { let f = sd * 40.0; let a = sin(p.x * 1.9 + f + 1.7 * sin(p.y * 1.3 + f)); let b = sin(p.z * 2.1 - p.y * 1.1 + f * 1.7 + 1.3 * a);
  return mix(vec3f(1.0), mix(vec3f(0.90, 0.99, 1.10), vec3f(1.13, 1.02, 0.84), 0.5 + 0.5 * b) * (1.0 + 0.22 * a * b) * mix(vec3f(1.06, 0.90, 0.80), vec3f(1.0), smoothstep(0.10, 0.55, ao)), k); }
// Birch and larch in October: gold, but one tree is still half green, the next one rusty or pale, and within a crown it goes on in patches. Bark and bare twigs (grey: little colour) keep their own.
// kind 1 birch, 2 larch. w: 1 leaf, 0 bark
const TT_FALL = vec3f(1.12, 1.20, 0.80); // gold leaves are gold through and through
fn leafness(alb: vec3f) -> f32 { let m = max(alb.r, max(alb.g, alb.b)); return smoothstep(0.48, 0.74, (m - alb.b) / max(m, 1e-4)); }
fn autumn(p: vec3f, sd: f32, kind: f32, ao: f32) -> vec3f { let a = fract(sd * 7.13); let b = fract(sd * 3.77 + 0.13); let c = fract(sd * 11.9 + 0.4); let f = sd * 40.0; let u = sin(p.x * 1.1 + f + 1.6 * sin(p.y * 0.8 + f)); let q = 0.5 + 0.5 * u * sin(p.z * 1.3 - p.y * 0.7 + f * 1.7 + 1.3 * u);
  let green = sat(smoothstep(0.58, 0.98, b) * 0.95 + (q - 0.55) * 0.75 + 0.30 * (0.5 - ao)); let rust = sat(smoothstep(0.66, 0.98, c) * 0.9 + (0.36 - q) * 0.7);
  var t = mix(vec3f(1.0), select(vec3f(0.58, 0.92, 1.05), vec3f(0.56, 0.86, 0.95), kind > 1.5), green); t = mix(t, select(vec3f(0.95, 0.76, 0.66), vec3f(0.90, 0.66, 0.50), kind > 1.5), rust); return t * mix(0.74, 1.18, a); }
// how much of the sun is left behind the crown: l metres of it; sprays that stand out of it lose less than what lies between them
// (the stand-ins that cast the shadows are solid: a thin crown lets a quarter of the light past them, see gSun)
fn crown_sun(l: f32, ext: f32, ao: f32) -> f32 { return exp(-l * ext * (1.55 - 1.1 * ao)); }
`;
export const MESH = COMMON_VEG + /* wgsl */`
struct V { @invariant @builtin(position) p: vec4f, @location(0) rel: vec3f, @location(1) uv: vec2f, @location(2) N: vec3f, @location(3) T: vec3f, @location(4) o: vec4f, @location(5) @interpolate(flat) i: vec4u, @location(6) prev: vec3f, @location(7) @interpolate(flat) g: vec4f };
// low plants on open land have the colour of the ground they stand on (hill_grass() and the mean of the moss in wgsl/terrain.js), rgb, and how much of it, a: a tuft is a piece of the meadow, not a thing put on it
fn vn_(p: vec2f) -> vec4f { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * f * (f * (f * 6.0 - 15.0) + 10.0) + 0.5) / 128.0, 0.0); }
fn ground_of(w: vec2f, k: f32) -> vec4f { if (k < 0.12) { return vec4f(0.0); } let a = vn_(w / 64.0 + 0.5); let b = vn_(w.yx / 16.0 + 7.0); let h = mix(vec3f(0.054, 0.052, 0.025), vec3f(0.092, 0.073, 0.039), smoothstep(0.30, 0.62, a.b * 0.55 + b.b * 0.45)) * (0.78 + 0.44 * b.g); let m = vec3f(0.074, 0.062, 0.035) * (0.86 + 0.28 * a.a);
  return vec4f(mix(m, h, smoothstep(0.30, 0.80, k)) * mix(vec3f(1.0), vec3f(1.26, 1.02, 0.84), frame.fine.z), smoothstep(0.12, 0.28, k)); }
fn place(v: VI, t: f32) -> vec3f { let T = tps[v.a.z & 127u]; let s = 0.4 + f32(v.a.y) / 255.0; let sd = f32(v.a.w) / 255.0; let cs = yaw_cs(v.a.x); let tree = T.lod.w < 0.5; var p = roty(v.pos.xyz * T.dims.x * s, cs); if (tree) { let k = tree_width(sd); p = vec3f(p.x * k, p.y, p.z * k); }
  let h = T.dims.y * s; p += wind(p, v.rel, T, h, sd, t); if (tree) { p += vec3f(v.b.x, 0.0, v.b.y) * 0.13 * p.y; } else { p.y += (p.x * v.b.x + p.z * v.b.y) * 1.5; } return v.rel + p; }
@vertex fn vs(v: VI) -> V { var o: V; let cs = yaw_cs(v.a.x); let T = tps[v.a.z & 127u]; o.rel = place(v, frame.time); o.prev = place(v, frame.time - frame.dt) + frame.camDelta; o.p = clip_of(o.rel); o.uv = v.uv; o.N = roty(unoct(v.nt.xy), cs); if (T.lod.w > 0.5) { o.N = normalize(o.N - vec3f(v.b.x, 0.0, v.b.y) * 1.5 * max(o.N.y, 0.0)); } o.T = roty(unoct(v.nt.zw), cs); o.o = vec4f(v.pos.xyz * T.dims.x, v.pos.w); o.i = vec4u(v.a.z & 127u, v.a.w | ((v.a.z >> 7u) << 8u) | (v.a.x << 9u), v.fade, pack4x8snorm(v.b)); o.g = vec4f(0.0); if (T.lod.w > 0.5) { o.g = ground_of(v.rel.xz + frame.camPos.xz, v.b.z); } return o; } // i.y: seed, snow, turn
struct VS { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vsShadow(v: VI) -> VS { var o: VS; o.p = shadow_clip(place(v, frame.time)); o.uv = v.uv; return o; }
@fragment fn fsShadow(v: VS) { if (textureSampleBias(atlasA, sClamp, v.uv, -0.7).a < 0.36) { discard; } }
// opaque stand-ins: position only
@vertex fn vsProxy(v: VI) -> @builtin(position) vec4f { return shadow_clip(place(v, frame.time)); }
@vertex fn vsSun(v: VI) -> @builtin(position) vec4f { let T = tps[v.a.z & 127u]; let s = (0.4 + f32(v.a.y) / 255.0) * T.dims.x; let L = frame.sunDir; let R = normalize(vec3f(-L.z, 0.0, L.x)); let sd = f32(v.a.w) / 255.0; let m = select(-1.0, 1.0, v.a.x > 127u); let p = v.pos.xyz * s; return shadow_clip(v.rel + R * (p.x * m * tree_width(sd)) + vec3f(v.b.x * 0.13 * p.y, p.y, v.b.y * 0.13 * p.y)); }
// cover of a leaf picture against the noise of the pixel: false = nothing here. The depth of all leaves is drawn first with this alone (fsLeafZ); their light is then worked out once a pixel (fsLeafC), however many twigs lie behind one another
fn leaf_cover(a: f32, fw: f32, lod: f32, uv: vec2f, nz: f32) -> bool { let ay = uv.y * 1.25; let late = ay > 1.0; let crisp = sat((a - 0.42) / max(fw, 0.02) + 0.5); let al = mix(crisp, 1.0 - pow(1.0 - a, 1.05 + 0.08 * min(lod, 5.0)), sat(lod * 0.8)); // the curve keeps the cover of thin twigs in the small mips
  let flat_ = select(ay > 0.875 && (uv.x < 0.1875 || uv.x > 0.875), uv.x > 0.65625 && uv.x < 0.78125, late); return select(al, a, flat_) >= 0.03 + 0.94 * nz; }
struct VZ { @invariant @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) fade: u32 };
@vertex fn vsZ(v: VI) -> VZ { var o: VZ; o.p = clip_of(place(v, frame.time)); o.uv = v.uv; o.fade = v.fade; return o; }
@fragment fn fsLeafZ(v: VZ) { let sz = vec2f(4096.0, 2560.0); let dx = dpdx(v.uv) * sz; let dy = dpdy(v.uv) * sz; let a = textureSampleBias(atlasA, sRep, v.uv, -0.6).a; if (!leaf_cover(a, fwidth(a), max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)), v.uv, ign_t(v.p.xy)) || dith(v.p.xy, v.fade)) { discard; } }
@fragment fn fsLeaf(v: V) -> Out { let sz = vec2f(4096.0, 2560.0); let dx = dpdx(v.uv) * sz; let dy = dpdy(v.uv) * sz; let a = textureSampleBias(atlasA, sRep, v.uv, -0.6); if (!leaf_cover(a.a, fwidth(a.a), max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)), v.uv, ign_t(v.p.xy)) || dith(v.p.xy, v.i.z)) { discard; } return leaf_light(v, a, max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)), textureSampleBias(atlasN, sRep, v.uv, -0.5).rgb); }
@fragment fn fsLeafC(v: V) -> Out { let sz = vec2f(4096.0, 2560.0); let dx = dpdx(v.uv) * sz; let dy = dpdy(v.uv) * sz; return leaf_light(v, textureSampleBias(atlasA, sRep, v.uv, -0.6), max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)), textureSampleBias(atlasN, sRep, v.uv, -0.5).rgb); }
fn leaf_light(v: V, a: vec4f, lod: f32, n: vec3f) -> Out {
  let ay = v.uv.y * 1.25; let late = ay > 1.0; /* the last rows of the atlas: birch and larch */ let white = late && v.uv.x > 0.25 && v.uv.x < 0.53125; /* bark of the birch */ let T = tps[v.i.x]; let nz = ign_t(v.p.xy);
  let flat_ = select(ay > 0.875 && (v.uv.x < 0.1875 || v.uv.x > 0.875), v.uv.x > 0.65625 && v.uv.x < 0.78125, late); // mats on the ground: their cover runs out softly, no outline
  let N0 = normalize(v.N); let T0 = normalize(v.T - N0 * dot(v.T, N0)); let B0 = cross(N0, T0); let m = n.xy * 2.0 - 1.0; let nk = 1.25 / (1.0 + 0.40 * lod); let N = normalize(T0 * m.x * nk + B0 * m.y * nk + N0 * 0.85);
  let d = length(v.rel); let tree = T.lod.w < 0.5; let grass = step(1.5, T.lod.w); let b = unpack4x8snorm(v.i.w); let sd = f32(v.i.y & 255u) / 255.0; let y = v.o.y / T.dims.y;
  let st = select(vec2f(1.0), stand(b.zw, y, d, nz), tree); let ao = select(select(v.o.w, 0.35 + 0.65 * v.o.w, white), mix(v.o.w, 1.0, smoothstep(0.10, 0.70, length(v.o.xz) / T.dims.z)), flat_) * st.x; /* dark under the tuft, open at the rim */ let snow = (v.i.y & 256u) != 0u; let cs = yaw_cs(v.i.y >> 9u); let wood = white || (!late && ay > 0.75 && v.uv.x > 0.1875 && v.uv.x < 0.25); let fall = T.x.w > 0.5; var lf = 1.0; var alb = a.rgb; var tt = mix(vec3f(1.45, 1.25, 0.60), vec3f(1.15, 1.10, 0.80), grass); if (white) { gVA = 3.0 - 1.2 * frame.fine.z; }
  if (wood) { alb *= T.bark.rgb * mix(1.0, select(0.55, 0.88, white), frame.wet); } else if (fall) { lf = leafness(alb); alb *= T.leaf.rgb * mix(vec3f(1.0), autumn(v.o.xyz, sd, T.x.w, v.o.w), lf) * mix(1.0, 0.90, frame.wet) * (1.0 - 0.22 * frame.fine.z); gLeaf = 0.90 - 0.60 * frame.fine.z; tt = TT_FALL; } else { alb *= T.leaf.rgb * seedtint(sd, T.x.z) * boughtint(v.o.xyz, sd, T.x.z * (1.0 - grass), v.o.w) * mix(1.0, 0.85, frame.wet); } if (snow) { /* small twigs face every way: on a tree the open outside of the crown carries the snow, not only what lies flat */ alb = snowed(alb, N0.y * 0.55 + N.y * 0.45 + select(0.15, 0.15 + 0.40 * v.o.w, tree && !wood) * v.o.w, fract(n.x * 7.0 + n.y * 5.0), select(0.90, 0.62, grass > 0.5)); }
  if (!tree) { let q = select(smoothstep(-0.05, 0.17, v.o.y), 1.0, flat_); gVA = mix(1.35, 1.32, grass); gFront = 0.95 * (1.0 - frame.fine.z); gSheen = 0.45; gDeep = mix(0.8, 0.35, grass); // the colour of the place: dark olive, dry grass, bleached or rusty; on green land duller green. Dark at the foot, so that it grows out of the ground
    alb *= mix(vec3f(1.0, 0.95, 0.83), select(vec3f(0.62, 0.66, 0.45), vec3f(1.20, 0.94, 0.66), b.w > 0.0), abs(b.w) * mix(0.5, 1.0, grass)) * mix(0.62, 1.0, q); if (v.g.a > 0.0) { let l = clamp(luma(alb) / 0.062, 0.30, 2.2); alb = mix(alb, v.g.rgb * l * (0.80 + 0.45 * sat(v.o.y * 2.6)), v.g.a * mix(0.40, 0.86, grass)); } alb *= 1.0 + 1.5 * (1.0 - exp(-9.0 * envSH[4].w)); /* as fog_lift() of the ground */ }
  let sh = veg_shadow(v.rel, N0, v.p.xy) * st.y * select(1.0, select(0.15 + 0.5 * v.o.w, 0.35 + 0.65 * v.o.w, white), wood); var self_ = 1.0; if (T.lod.w < 1.5) { self_ = crown_sun(self_chord(v.o.xyz, roty(frame.sunDir, vec2f(cs.x, -cs.y)), T), T.dims.w * mix(0.45, 0.9, smoothstep(30.0, 90.0, d)), v.o.w); }
  var o: Out; let rough = mix(mix(0.60, 0.48, frame.wet), mix(0.65, 0.42, frame.wet), grass); let vl = sat(dot(v.rel, frame.sunDir) / d); let q4 = vl * vl * vl * vl; // against the low sun the blades glow at their rims
  o.color = amb_out(apply_fog(foliage(v.rel, N, alb, ao, n.b * T.x.y * lf * (1.25 - a.a) * mix(1.0, 1.0 + 1.6 * q4, grass) * select(1.0, 0.25, flat_), sh * self_, select(sh, mix(gSun * st.y, sh, sat(0.66 + 0.40 * T.dims.w)), tree && !wood) * self_, rough, tt), v.rel)); o.vel = velocity_of(v.rel, v.prev); return o; }
@fragment fn fsBark(v: V) -> Out {
  if (dith(v.p.xy, v.i.z)) { discard; } let T = tps[v.i.x]; let uv = v.uv * vec2f(32.0, 32.0); let N0 = normalize(v.N); let T0 = normalize(v.T - N0 * dot(v.T, N0)); let B0 = cross(N0, T0);
  let a = textureSample(barkA, sRep, uv).rgb; let n = textureSample(barkN, sRep, uv).rgb * 2.0 - 1.0; let m = textureSample(barkM, sRep, uv).rgb; let hy = sat(v.o.y / T.dims.y);
  var s: Surface; s.rel = v.rel; s.N = normalize((B0 * n.x + T0 * n.y) * 3.0 + N0 * max(n.z, 0.3)); var alb = a * T.bark.rgb * mix(0.30, 1.12, m.r * m.r) /* deep, dark cracks */; if (v.i.x == PINE) { alb = mix(alb, a * vec3f(1.75, 0.98, 0.58), smoothstep(0.35, 0.75, hy)); }
  if (T.lod.w < 0.5) { let moss = sat(0.35 - dot(N0, frame.sunDir) * 0.75) * (1.0 - smoothstep(0.02, 0.30, hy)) * smoothstep(0.30, 0.70, m.b); alb = mix(alb, vec3f(0.050, 0.058, 0.026) * (0.5 + 0.5 * m.r), moss * 0.7); } // moss at the foot, on the side that never dries
  let wet = frame.wet * (0.6 + 0.4 * m.b); s.albedo = alb * mix(1.0, 0.45, wet); s.rough = mix(max(m.g, 0.6), 0.34, wet * 0.8); s.f0 = vec3f(0.035); s.ao = v.o.w * m.r * select(1.0, stand(unpack4x8snorm(v.i.w).zw, hy, 0.0, 0.5).x, T.lod.w < 0.5); s.trans = vec3f(0.0);
  s.albedo *= 0.30 + 0.70 * v.o.w; var o: Out; o.color = amb_out(shade(s)); o.vel = velocity_of(v.rel, v.prev); return o; }
`;
const IMPCOMMON = /* wgsl */`
fn imp_box(T: TP, el: f32) -> vec3f { let r = T.dims.z * 1.03; let h = T.dims.y * 0.515; return vec3f(r, h * cos(el) + r * sin(el), r * cos(el) + h * sin(el)); } // half width, half height, half depth
struct Basis { R: vec3f, U: vec3f, D: vec3f };
fn basis(th: f32, el: f32) -> Basis { var b: Basis; b.D = vec3f(cos(th) * cos(el), sin(el), sin(th) * cos(el)); b.R = vec3f(sin(th), 0.0, -cos(th)); b.U = cross(b.D, b.R); return b; }
fn tile_uv(xy: vec2f, view: f32, row: f32) -> vec2f { let q = clamp(xy * vec2f(0.5, -0.5) + 0.5, vec2f(0.012, 0.006), vec2f(0.988, 0.994)); return (q + vec2f(view, row)) / vec2f(NV, 2.0); }
`;
export const BAKE = COMMON_VEG + IMPCOMMON + /* wgsl */`
struct BV { ty: u32, view: f32, row: f32, pad: f32 };
@group(2) @binding(0) var<uniform> bv: BV;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) N: vec3f, @location(2) T: vec3f, @location(3) o: vec4f, @location(4) z: f32 };
struct BO { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@location(0) pos: vec4f, @location(1) uv: vec2f, @location(2) nt: vec4f) -> V { let T = tps[bv.ty]; let el = EL[u32(bv.row)]; let b = basis(bv.view * 6.2831853 / NV, el); let bx = imp_box(T, el); let q = pos.xyz * T.dims.x - vec3f(0.0, T.dims.y * 0.5, 0.0);
  var o: V; o.z = dot(q, b.D) / bx.z; o.p = vec4f(dot(q, b.R) / bx.x, dot(q, b.U) / bx.y, 0.5 - o.z * 0.48, 1.0); o.uv = uv; o.N = unoct(nt.xy); o.T = unoct(nt.zw); o.o = vec4f(pos.xyz * T.dims.x, pos.w); return o; }
fn put(alb: vec3f, N: vec3f, ao: f32, z: f32) -> BO { var o: BO; o.a = vec4f(sqrt(clamp(alb * 2.0, vec3f(0.0), vec3f(1.0))), 1.0); o.b = vec4f(N * clamp(ao, 0.06, 1.0) * 0.5 + 0.5, z * 0.5 + 0.5); return o; }
@fragment fn fsLeaf(v: V) -> BO { let a = textureSampleBias(atlasA, sRep, v.uv, -1.0); let n = textureSampleBias(atlasN, sRep, v.uv, -1.0).rgb; if (a.a * select(1.45, 1.25, tps[bv.ty].x.w > 0.5) < 0.05 + 0.9 * hash12(v.p.xy + v.z * 37.0)) { discard; } let N0 = normalize(v.N); let T0 = normalize(v.T - N0 * dot(v.T, N0)); let m = n.xy * 2.0 - 1.0; return put(a.rgb * select(tps[bv.ty].leaf.rgb, tps[bv.ty].bark.rgb, v.uv.y > 0.8 && v.uv.x > 0.25 && v.uv.x < 0.53125), normalize(T0 * m.x * 0.3 + cross(N0, T0) * m.y * 0.3 + N0), v.o.w, v.z); }
@fragment fn fsBark(v: V) -> BO { let T = tps[bv.ty]; var a = textureSampleBias(barkA, sRep, v.uv * 32.0, 1.0).rgb * T.bark.rgb * 0.7; if (bv.ty == PINE) { a = mix(a, a / T.bark.rgb * vec3f(1.75, 0.98, 0.58), smoothstep(0.35, 0.75, v.o.y / T.dims.y)); } return put(a, normalize(v.N), v.o.w, v.z); }
`;
export const IMPOSTOR = COMMON_VEG + IMPCOMMON + /* wgsl */`
struct V { @invariant @builtin(position) p: vec4f, @location(0) rel: vec3f, @location(1) q0: vec3f, @location(2) q1: vec3f, @location(3) @interpolate(flat) par: vec4f, @location(4) @interpolate(flat) k: vec4f, @location(5) @interpolate(flat) i: vec4u, @location(6) q: vec3f, @location(7) @interpolate(flat) d: vec3f, @location(8) @interpolate(flat) box: vec3f, @location(9) @interpolate(flat) b: vec2f };
struct II { @location(3) rel: vec3f, @location(4) a: vec4u, @location(5) b: vec4f, @location(6) fade: u32, @builtin(vertex_index) vi: u32 };
@vertex fn vs(v: II) -> V { var o: V; let T = tps[v.a.z & 127u]; let s = 0.4 + f32(v.a.y) / 255.0; let cs = yaw_cs(v.a.x); let cen = v.rel + vec3f(0.0, T.dims.y * 0.5 * s, 0.0); let dist = length(cen); let dw = -cen / dist;
  let el = clamp(asin(dw.y), -0.25, 1.2); let th = atan2(dw.z, dw.x) + f32(v.a.x) * 0.0245437; let bs = basis(th, el); // object space
  let row = select(0.0, 1.0, el > 0.2618); let bel = EL[u32(row)]; let box = imp_box(T, bel); var hb = imp_box(T, max(el, 0.0)); let c = vec2f(f32((v.vi & 1u) * 2u) - 1.0, f32(v.vi & 2u) - 1.0);
  let q = bs.R * c.x * hb.x + bs.U * c.y * hb.y; let wk = tree_width(f32(v.a.w) / 255.0) / sqrt(sqrt(keep_of(dist))); let f = fract(th / 6.2831853) * NV; let i0 = floor(f); let i1 = (i0 + 1.0) % NV; let b0 = basis(i0 * 6.2831853 / NV, bel); let b1 = basis(i1 * 6.2831853 / NV, bel);
  o.q0 = vec3f(dot(q, b0.R), dot(q, b0.U), dot(q, b0.D)); o.q1 = vec3f(dot(q, b1.R), dot(q, b1.U), dot(q, b1.D)); o.par = vec4f(dot(bs.D, b0.R), dot(bs.D, b0.U), dot(bs.D, b1.R), dot(bs.D, b1.U)) / vec4f(vec2f(dot(bs.D, b0.D)), vec2f(dot(bs.D, b1.D)));
  let w = f - i0; o.k = vec4f(i0, i1, smoothstep(0.12, 0.88, w), max(0.0, log2(0.5 * f32(textureDimensions(impA).y) * dist * frame.tanHalf.y / (box.y * s * frame.res.y)) - 0.35)); o.i = vec4u(v.a.z & 127u, v.a.w | ((v.a.z >> 7u) << 8u), v.fade | (u32(row) << 8u), v.a.x); o.q = q; o.d = bs.D; o.box = box;
  o.b = v.b.zw; let ds = q * s; var wq = roty(ds, vec2f(cs.x, cs.y)); wq = vec3f(wq.x * wk, wq.y, wq.z * wk); o.rel = cen + wq + vec3f(v.b.x, 0.0, v.b.y) * 0.13 * (wq.y + T.dims.y * 0.5 * s); o.p = clip_of(o.rel); return o; }
@fragment fn fsZ(v: V) { let nz = ign_t(v.p.xy); if (dith(v.p.xy, v.i.z & 255u)) { discard; } let T = tps[v.i.x]; let sec = fract(nz * 7.0 + 0.31) < v.k.z; let q = select(v.q0, v.q1, sec); let par = select(v.par.xy, v.par.zw, sec); let vw = select(v.k.x, v.k.y, sec); let row = f32(v.i.z >> 8u);
  let l0 = tile_uv(q.xy / v.box.xy, vw, row); let c0 = textureSampleLevel(impA, sClamp, l0, v.i.x, v.k.w + 1.0).a; let z0 = select(0.0, (textureSampleLevel(impB, sClamp, l0, v.i.x, v.k.w + 1.0).a / max(c0, 1e-3) * 2.0 - 1.0) * v.box.z, c0 > 0.06);
  let xy = (q.xy + par * (z0 - q.z)) / v.box.xy; if (any(abs(xy) > vec2f(1.0))) { discard; } let uv = tile_uv(xy, vw, row); let A = textureSampleLevel(impA, sClamp, uv, v.i.x, v.k.w); if (1.0 - pow(1.0 - A.a, select(1.22, 1.08, T.x.w > 0.5)) < 0.03 + 0.94 * nz) { discard; } }
@fragment fn fs(v: V) -> Out { let nz = ign_t(v.p.xy); if (dith(v.p.xy, v.i.z & 255u)) { discard; } let T = tps[v.i.x]; let sec = fract(nz * 7.0 + 0.31) < v.k.z; let q = select(v.q0, v.q1, sec); let par = select(v.par.xy, v.par.zw, sec); let vw = select(v.k.x, v.k.y, sec); let row = f32(v.i.z >> 8u);
  let l0 = tile_uv(q.xy / v.box.xy, vw, row); let c0 = textureSampleLevel(impA, sClamp, l0, v.i.x, v.k.w + 1.0).a; let z0 = select(0.0, (textureSampleLevel(impB, sClamp, l0, v.i.x, v.k.w + 1.0).a / max(c0, 1e-3) * 2.0 - 1.0) * v.box.z, c0 > 0.06);
  let xy = (q.xy + par * (z0 - q.z)) / v.box.xy; if (any(abs(xy) > vec2f(1.0))) { discard; } let uv = tile_uv(xy, vw, row); let A = textureSampleLevel(impA, sClamp, uv, v.i.x, v.k.w); if (1.0 - pow(1.0 - A.a, select(1.22, 1.08, T.x.w > 0.5)) < 0.03 + 0.94 * nz) { discard; } let B = textureSampleLevel(impB, sClamp, uv, v.i.x, v.k.w) / A.a;
  let nn = B.xyz * 2.0 - 1.0; let ln = length(nn); let ao = sat(ln * (1.04 + 0.08 * v.k.w) * select(1.0, 1.38, T.x.w > 0.5)); /* normals that disagree shorten their mean */ let cs = yaw_cs(v.i.w); let No = nn / max(ln, 1e-3); let N = roty(No, cs); let po = v.q + v.d * ((B.a * 2.0 - 1.0) * v.box.z) + vec3f(0.0, T.dims.y * 0.5, 0.0);
  let sd = f32(v.i.y & 255u) / 255.0; var alb = A.rgb / A.a; alb = alb * alb * 0.5; var lf = 0.22; var tt = vec3f(1.45, 1.25, 0.60); if (T.x.w > 0.5) { lf = leafness(alb); gVA = mix(3.0 - 1.2 * frame.fine.z, 1.62, max(lf, 1.0 - smoothstep(0.12, 0.30, alb.g))); tt = TT_FALL; alb *= mix(vec3f(1.0), autumn(po, sd, T.x.w, ao), lf) * mix(1.0, 0.90, frame.wet) * (1.0 - 0.22 * frame.fine.z); gLeaf = 0.90 - 0.60 * frame.fine.z; lf *= 1.0; } else { alb *= seedtint(sd, T.x.z) * boughtint(po, sd, T.x.z, ao) * mix(1.0, 0.85, frame.wet); } if (v.i.y > 255u) { alb = snowed(alb, No.y * 0.9 + (0.15 + 0.28 * ao) * ao, fract(nz * 5.0), 0.88); } let st = stand(v.b, po.y / T.dims.y, length(v.rel), fract(nz * 3.0));
  let Lo = roty(frame.sunDir, vec2f(cs.x, -cs.y)); let self_ = crown_sun(self_chord(po, Lo, T), T.dims.w * 0.9, ao); let sh = veg_shadow(v.rel, N, v.p.xy) * st.y;
  var o: Out; o.color = amb_out(apply_fog(foliage(v.rel, N, alb, ao * st.x, lf * T.x.y * (1.25 - A.a), sh * self_, mix(gSun * st.y, sh, sat(0.66 + 0.40 * T.dims.w)) * self_, 0.62 + 0.05 * v.k.w, tt), v.rel)); o.vel = velocity_of(v.rel, v.rel + frame.camDelta); return o; }
// the same where fsZ has already drawn the depth
@fragment fn fsC(v: V) -> Out { let nz = ign_t(v.p.xy); let T = tps[v.i.x]; let sec = fract(nz * 7.0 + 0.31) < v.k.z; let q = select(v.q0, v.q1, sec); let par = select(v.par.xy, v.par.zw, sec); let vw = select(v.k.x, v.k.y, sec); let row = f32(v.i.z >> 8u);
  let l0 = tile_uv(q.xy / v.box.xy, vw, row); let c0 = textureSampleLevel(impA, sClamp, l0, v.i.x, v.k.w + 1.0).a; let z0 = select(0.0, (textureSampleLevel(impB, sClamp, l0, v.i.x, v.k.w + 1.0).a / max(c0, 1e-3) * 2.0 - 1.0) * v.box.z, c0 > 0.06);
  let xy = (q.xy + par * (z0 - q.z)) / v.box.xy; let uv = tile_uv(xy, vw, row); let A = textureSampleLevel(impA, sClamp, uv, v.i.x, v.k.w); let B = textureSampleLevel(impB, sClamp, uv, v.i.x, v.k.w) / A.a;
  let nn = B.xyz * 2.0 - 1.0; let ln = length(nn); let ao = sat(ln * (1.04 + 0.08 * v.k.w) * select(1.0, 1.38, T.x.w > 0.5)); /* normals that disagree shorten their mean */ let cs = yaw_cs(v.i.w); let No = nn / max(ln, 1e-3); let N = roty(No, cs); let po = v.q + v.d * ((B.a * 2.0 - 1.0) * v.box.z) + vec3f(0.0, T.dims.y * 0.5, 0.0);
  let sd = f32(v.i.y & 255u) / 255.0; var alb = A.rgb / A.a; alb = alb * alb * 0.5; var lf = 0.22; var tt = vec3f(1.45, 1.25, 0.60); if (T.x.w > 0.5) { lf = leafness(alb); gVA = mix(3.0 - 1.2 * frame.fine.z, 1.62, max(lf, 1.0 - smoothstep(0.12, 0.30, alb.g))); tt = TT_FALL; alb *= mix(vec3f(1.0), autumn(po, sd, T.x.w, ao), lf) * mix(1.0, 0.90, frame.wet) * (1.0 - 0.22 * frame.fine.z); gLeaf = 0.90 - 0.60 * frame.fine.z; lf *= 1.0; } else { alb *= seedtint(sd, T.x.z) * boughtint(po, sd, T.x.z, ao) * mix(1.0, 0.85, frame.wet); } if (v.i.y > 255u) { alb = snowed(alb, No.y * 0.9 + (0.15 + 0.28 * ao) * ao, fract(nz * 5.0), 0.88); } let st = stand(v.b, po.y / T.dims.y, length(v.rel), fract(nz * 3.0));
  let Lo = roty(frame.sunDir, vec2f(cs.x, -cs.y)); let self_ = crown_sun(self_chord(po, Lo, T), T.dims.w * 0.9, ao); let sh = veg_shadow(v.rel, N, v.p.xy) * st.y;
  var o: Out; o.color = amb_out(apply_fog(foliage(v.rel, N, alb, ao * st.x, lf * T.x.y * (1.25 - A.a), sh * self_, mix(gSun * st.y, sh, sat(0.66 + 0.40 * T.dims.w)) * self_, 0.62 + 0.05 * v.k.w, tt), v.rel)); o.vel = velocity_of(v.rel, v.rel + frame.camDelta); return o; }
`;
