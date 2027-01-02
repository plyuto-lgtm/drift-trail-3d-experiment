import { PROBE_WGSL } from '../probe.js';
import { CLUSTER_WGSL } from './cluster.js';
import { LEATHER_WGSL } from './surf/leather.js'; import { PLASTIC_WGSL } from './surf/plastic.js'; import { METAL_WGSL } from './surf/metal.js'; import { GLOSS_WGSL } from './surf/gloss.js';
// Cabin shading. All vectors are in car-local space unless the name ends in W.
export const COCKPIT_CS = /* wgsl */`
struct CabLight { sun: f32, a: f32, b: f32, c: f32, w: array<vec4f, 3>, sky: vec4f, page: vec4f }; // w: light in the windscreen, left and right side window; sky: how bright the sky stands ahead (x) and behind the car (y)
@group(1) @binding(0) var<storage, read_write> L: CabLight;
@group(1) @binding(1) var tDisp: texture_2d<f32>;
@compute @workgroup_size(1) fn cs() { // how much of the cabin sees the sun past trees and mountains, smoothed in time
  var s = 0.0;
  for (var i = 0; i < 8; i++) { let p = vec3f(f32(i % 2) * 1.1 - 0.55, 1.05 + 0.12 * f32(i % 3), -1.0 + 0.24 * f32(i));
    let rel = (frame.carToRel * vec4f(p, 1.0)).xyz; s += terrain_sun(rel) * cascade_pcf(rel, frame.sunDir, 0u, 5.0, f32(i)); }
  s /= 8.0; let k = select(1.0 - exp(-frame.dt * 16.0), 1.0, frame.frameIndex < 3.0); L.sun = mix(L.sun, s, k);
  // the light sensor of the instruments: a touch stronger in shade and in fog (the film pass evens out the rest); slow, like the photocell in a real dash
  let r = frame.camFwd * 70.0; let clear = sat((apply_fog(vec3f(1.0), r) - apply_fog(vec3f(0.0), r)).g); let j = select(1.0 - exp(-frame.dt * 1.4), 1.0, frame.frameIndex < 3.0);
  L.a = mix(L.a, mix(1.10, 1.0, L.sun) * mix(1.12, 1.0, smoothstep(0.35, 0.92, clear)), j); L.b = mix(L.b, 1.0 - clear, j);
  let D = array<vec3f, 3>(vec3f(0.0, 0.30, -0.954), vec3f(-0.954, 0.30, 0.0), vec3f(0.954, 0.30, 0.0)); for (var i = 0; i < 3; i++) { L.w[i] = vec4f(env_specular((frame.carToRel * vec4f(D[i], 0.0)).xyz, 0.70), 1.0); }
  L.sky = max(vec4f(luma(env_specular((frame.carToRel * vec4f(0.0, 0.20, -0.98, 0.0)).xyz, 0.45)), luma(env_specular((frame.carToRel * vec4f(0.0, 0.20, 0.98, 0.0)).xyz, 0.45)), 0.0, 0.0), vec4f(1e-5)); L.page = textureSampleLevel(tDisp, sClamp, vec2f(0.5, 0.215), 7.0); // page: the light of the centre screen as a whole
}`;
export const WINDOW_WGSL = /* wgsl */`// ---- window openings: soft visibility of the outside along R from p
fn band(x: f32, a: f32, b: f32, s: f32) -> f32 { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
fn window_vis(p: vec3f, R: vec3f, a: f32) -> f32 {
  var m = 0.0; let nw = vec3f(0.0, 0.9129, -0.4082);
  let dn = dot(R, nw);
  if (dn > 0.01) { let d0 = dot(vec3f(0.0, 0.944, -1.055) - p, nw); var t = d0 / dn; let x1 = p.x + R.x * t; t = (d0 - 0.075 * min(x1 * x1 * 2.0, 1.2)) / dn;
    let h = p + R * t; let v = (h.y - 0.93) / 0.375; let s = max(t * a, 0.004); m += band(h.x / (0.70 - 0.155 * clamp(v, 0.0, 1.0)), -0.935, 0.935, s * 1.5) * band(v, 0.0, 0.952, s * 2.4); }
  let sx = select(-1.0, 1.0, R.x > 0.0); let q = vec3f(p.x * sx, p.yz); let r = vec3f(R.x * sx, R.yz); let ds = r.x * 0.8993 + r.y * 0.4375;
  if (ds > 0.01) { let t = ((0.70 - q.x) * 0.8993 + (0.92 - q.y) * 0.4375) / ds; let h = q + r * t; let s = max(t * a, 0.004); let zf = -0.78 + 2.083 * (h.y - 0.93);
    m += band(h.y, 0.926, 1.283, s) * (band(h.z, zf, 0.45, s) + 0.8 * band(h.z, 0.56, 1.2, s)); }
  let dr = R.y * 0.852 + R.z * 0.523;
  if (R.z > 0.02 && dr > 0.01) { let t = ((0.93 - p.y) * 0.852 + (1.64 - p.z) * 0.523) / dr; let h = p + R * t; let s = max(t * a, 0.004); m += band(h.x, -0.53, 0.53, s) * band(h.y, 0.95, 1.27, s); }
  return min(m, 1.0);
}
`;
export const COCKPIT_WGSL = WINDOW_WGSL + PROBE_WGSL + /* wgsl */`
/*BOX*/
override GRP: u32 = 0u;
// Every pipeline knows which materials it will meet (MASK, one bit each; ONLY if it is a single one), so that each gets a small shader of its own: a big one costs time even in the branches it does not take.
override MASK: u32 = 0xffffffffu; override ONLY: u32 = 255u;
fn is(id: u32, m: u32) -> bool { return ((MASK >> min(m, 31u)) & 1u) == 1u && id == m; }
fn idm(id: u32) -> u32 { if (ONLY < 255u) { return ONLY; } return id & 255u; }
struct U_ { m: array<mat4x4f, 10>, pm: array<mat4x4f, 10>, sun: vec4f, f1: vec4f, f2: vec4f, lamps: vec4f, misc: vec4f, eye: vec4f, road: array<vec4f, 10>, lamp2: vec4f, led: vec4f, ui: vec4f, ui2: vec4f, live: vec4f }; // live: where the two pointers were a moment ago, 1 if the speed or the gear has just changed, 1 if one of the other texts has
struct CabLight { sun: f32, a: f32, b: f32, c: f32, w: array<vec4f, 3>, sky: vec4f, page: vec4f }; // w: light in the windscreen, left and right side window; sky: how bright the sky stands ahead (x) and behind the car (y)
@group(1) @binding(0) var<uniform> U: U_;
@group(1) @binding(1) var<storage, read> CL: CabLight;
@group(1) @binding(2) var tLea: texture_2d<f32>; // grain: normal xy, height, roughness
@group(1) @binding(3) var tSue: texture_2d<f32>;
@group(1) @binding(4) var tDial: texture_2d<f32>;
@group(1) @binding(5) var tIcon: texture_2d<f32>;
@group(1) @binding(6) var tDisp: texture_2d<f32>;
@group(1) @binding(7) var tScene: texture_2d<f32>; // last frame's finished exterior, mip-mapped
@group(1) @binding(8) var tRear: texture_2d<f32>; // the landscape behind the car, for the mirrors
@group(1) @binding(9) var tBelt: texture_2d<f32>; // the landscape round the car (probe.js)
@group(1) @binding(10) var tCabin: texture_2d<f32>; // the inside of the car as the interior mirror shows it
const GLASS = 0.84;
struct VI { @location(0) p: vec4u, @location(1) n: vec2f, @location(2) uv: vec2i, @location(3) t: vec4f, @location(4) s0: vec4f, @location(5) s1: vec4f, @location(6) tb: vec4f, @location(7) ao: vec4f, @location(8) ch: vec4f };
struct VO { @invariant @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) t: vec4f, @location(3) uv: vec2f, @location(4) amb: vec4f, /* w: light from the windows on this side */ @location(5) ao: vec4f, @location(6) bent: vec3f, @location(7) @interpolate(flat, first) id: u32 }; // few interpolants: the vertex output is what a tile-based GPU has to store
fn car_vel(p: vec3f, part: u32) -> vec2f { return velocity_of((frame.carToRel * vec4f(p, 1.0)).xyz, (frame.prevCarToRel * (U.pm[part] * vec4f(p, 1.0))).xyz); } // pm: this frame's part position -> last frame's
fn oct(e: vec2f) -> vec3f { var v = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (v.z < 0.0) { let s = select(vec2f(-1.0), vec2f(1.0), v.xy >= vec2f(0.0)); v = vec3f((1.0 - abs(v.yx)) * s, v.z); } return normalize(v); }
fn dec(v: vec4f) -> vec4f { return v * abs(v); }
fn vpos(p: vec4u) -> vec3f { let e = select(0u, 2u, ((p.w >> 8u) & 127u) == P_ext); return BOX[e] + vec3f(p.xyz) / 65535.0 * BOX[e + 1u]; }
fn ext_sun(rel: vec3f) -> f32 { // sun past the outside world, per vertex: soft moving tree shadows
  let t = terrain_sun(rel); if (t <= 0.0) { return 0.0; }
  let s = frame.cascades[0] * vec4f(rel, 1.0); let uv = s.xy * vec2f(0.5, -0.5) + 0.5; var a = 0.0;
  for (var i = 0; i < 3; i++) { let r = f32(i) * 2.094; a += textureSampleCompareLevel(shadowTex, sCmp, uv + vec2f(cos(r), sin(r)) * 0.0028, 0, s.z - 0.0002); }
  return t * a / 3.0;
}
fn px_per_m(d: f32) -> f32 { return frame.res.x * 0.5 / (frame.tanHalf.x * max(d, 0.05)); } // internal pixels per metre at distance d
fn thread_far(d: f32) -> f32 { return 1.0 - smoothstep(8.0, 14.0, px_per_m(d) * 0.0048); } // 0: single stitches, 1: one stitch spacing is only a few pixels
fn lamp_of(i: u32) -> f32 { return select(select(U.lamp2[i & 1u], U.misc[i & 1u], i < 6u), U.lamps[min(i, 3u)], i < 4u); }
// Light that comes in through each window, as a real area light: how large it is from here, how far the surface turns to it, what hides it.
// This gives every part one soft lit side and one dark side, and it moves with the part.
fn win_light(p: vec3f, N: vec3f, bn: vec3f, ca: f32, k: f32) -> f32 { var o = 0.0; var m = 0.0; for (var i = 0; i < 3; i++) { let sx = f32(i) * 2.0 - 3.0; var c = vec3f(clamp(p.x * 0.7, -0.45, 0.45), 1.11, -0.65); var n = vec3f(0.0, 0.9129, -0.4082); var A = 1.10;
    if (i > 0) { c = vec3f(sx * 0.62, 1.09, clamp(p.z * 0.6, -0.45, 0.35) - 0.05); n = vec3f(sx * 0.8993, 0.4375, 0.0); A = 0.40; }
    let v = c - p; let r2 = dot(v, v); let d = v * inverseSqrt(max(r2, 1e-4)); let vis = mix(1.0, sat((dot(d, bn) - (1.0 - 1.65 * ca) + 0.20) / 0.55), k); let l = luma(CL.w[i].rgb); let cr = sat(dot(N, d));
    o += (0.5 * l + 0.5) * array<f32, 3>(1.10, 1.80, 0.45)[i] * A * sat(dot(d, n)) * cr * cr * sqrt(cr) / (PI * r2 + A) * vis; m += l / 3.0; } // the driver's own window counts most
  return o / (0.5 * m + 0.5); }
@vertex fn vs(v: VI) -> VO {
  var o: VO; let part = (v.p.w >> 8u) & 127u; let mat = idm(v.p.w); let isW = part == P_wheel || part == P_padL || part == P_padR;
  let p0 = vpos(v.p); let M = U.m[part]; var p = (M * vec4f(p0, 1.0)).xyz; let N = (M * vec4f(oct(v.n), 0.0)).xyz; let T0 = (M * vec4f(oct(v.tb.xy), 0.0)).xyz; o.uv = vec2f(v.uv) * 1e-4;
  if ((is(mat, M_threadR) || is(mat, M_threadB)) && abs(o.uv.x) < 0.02) { let d = distance(p, U.eye.xyz); p += T0 * o.uv.x * 0.95 * thread_far(d) + N * max(0.60 / px_per_m(d) - 0.00045, 0.0); } // stitches grow together into a line
  o.p = p; if (is(mat, M_icons) && lamp_of(u32(clamp(o.uv.x, 0.0, 0.999) * 8.0)) < 0.004) { o.pos = vec4f(0.0, 0.0, 2.0, 1.0); return o; } // a tell-tale that is off is not drawn at all
  let rel = (frame.carToRel * vec4f(p, 1.0)).xyz; o.pos = clip_of(rel);
  o.n = N; o.t = vec4f(T0, select(1.0, -1.0, (v.p.w >> 15u) == 1u)); o.bent = (M * vec4f(oct(v.tb.zw), 0.0)).xyz;
  o.id = mat | (part << 8u);
  // sky light: baked transfer (SH L1 through the windows, with interior bounces) x live sky SH
  var T = dec(v.t); if (isW) { let c = cos(U.f2.z); let s = sin(U.f2.z); T += dec(v.s0) * c + dec(v.s1) * s; }
  let w = (frame.carToRel * vec4f(T.yzw, 0.0)).xyz; let E = max(envSH[0].rgb * T.x + 1.5 * (envSH[3].rgb * w.x + envSH[1].rgb * w.y + envSH[2].rgb * w.z), envSH[0].rgb * T.x * 0.12);
  let cs = vec3f(v.ch.x * 4.0, 0.0, v.ch.y * 4.0); let cg = (1.0 - 0.2126 * cs.x - 0.0722 * cs.z) / 0.7152; let tint = select(vec3f(cs.x, max(cg, 0.05), cs.z), vec3f(1.0), isW);
  let sk = (E * tint + envSH[0].rgb * 0.13 * v.ao.x * v.ao.x * (0.55 + 0.75 * o.n.y)) * U.sun.w; let sky = select(mix(sk, vec3f(dot(sk, vec3f(0.2126, 0.7152, 0.0722))), 0.30), E * tint, part == P_ext); // black trim keeps neutral in coloured light
  // one- and two-bounce sun, as a function of the sun azimuth in the car frame
  let a = dec(v.s0) * SBMAX; let b = dec(v.s1) * SBMAX; var sb = a.x + a.y * U.f1.x + a.z * U.f1.y + a.w * U.f1.z + b.x * U.f1.w + b.y * U.f2.x + b.z * U.f2.y; if (isW) { sb = v.ao.w * v.ao.w * SBMAX; }
  let cb = vec3f(v.ch.z * 4.0, 0.0, v.ch.w * 4.0); let bg = max((1.0 - 0.2126 * cb.x - 0.0722 * cb.z) / 0.7152, 0.05);
  let S = win_light(p, N, o.bent, v.ao.z, select(1.0, 0.55, isW)); let shape = select(mix(0.05, 3.2, smoothstep(0.02, 0.70, S)) * mix(0.05, 1.0, smoothstep(0.64, 1.0, p.y)) * mix(1.0, 1.9, smoothstep(-0.55, -0.85, p.z)), 1.0, part == P_ext); // the light falls in from above: the top of the dash under the windscreen has most of it, what lies lower sinks into black, and with it what is less well made
  o.amb = vec4f(sky * shape + max(sb, 0.0) * vec3f(cb.x, bg, cb.z) * frame.sunColor * CL.sun, S);
  o.ao = vec4f(v.ao.x, v.ao.y * v.ao.y, v.ao.z, ext_sun(rel)); return o;
}
struct VP { @location(0) p: vec4u }; // lean position stream
struct MO { @invariant @builtin(position) pos: vec4f };
@vertex fn vsMask(v: VP) -> MO { var o: MO; let part = (v.p.w >> 8u) & 127u; let p0 = vpos(v.p); let M = U.m[part]; let p = (M * vec4f(p0, 1.0)).xyz; let rel = (frame.carToRel * vec4f(p, 1.0)).xyz; o.pos = clip_of(rel); return o; }
@fragment fn fsMask() { }
@vertex fn vsShadow(v: VP) -> @builtin(position) vec4f { let part = (v.p.w >> 8u) & 127u; return frame.cabinShadow * (U.m[part] * vec4f(vpos(v.p), 1.0)); }
fn toW(v: vec3f) -> vec3f { return (frame.carToRel * vec4f(v, 0.0)).xyz; }
fn cabin_rad(p: vec3f, R: vec3f) -> vec3f { // what the inside of the cabin looks like along R: black trim, lighter towards the windows, a trace of red thread
  let y = p.y + R.y * 0.55; let e = envSH[0].rgb * 0.16 * U.sun.w + frame.sunColor * CL.sun * 0.012; let up = smoothstep(0.35, 1.15, y);
  return e * mix(vec3f(0.030, 0.0285, 0.029), vec3f(0.056, 0.054, 0.056), up);
}
fn ridge(q: vec2f, k: f32, o: f32) -> f32 { let a = textureSampleLevel(noiseTex, sRep, (q * k + vec2f(o, o * 0.37)) / 128.0, 0.0).x; let b = textureSampleLevel(noiseTex, sRep, (q * k * 2.7 + vec2f(o, 5.0 + o)) / 128.0, 0.0).y; let c = textureSampleLevel(noiseTex, sRep, (q * k * 7.1 + vec2f(o, 11.0 + o)) / 128.0, 0.0).z; return a * 0.6 + b * 0.28 + c * 0.12; }
fn outside(dW: vec3f) -> vec3f { return probe(dW, 0.03); } // the landscape round the car in front of the sky
fn behind(p: vec3f, R: vec3f) -> vec3f { // road running away behind the car (ten real samples of the route)
  let dW = normalize(toW(R)); var c = outside(dW); let iz = 1.0 / max(R.z, 0.05); var h0 = p.y - U.road[0].y; var i0 = 0;
  for (var i = 1; i < 10; i++) { let q = U.road[i]; let h = p.y + R.y * iz * (q.z - p.z) - q.y; if (h <= 0.0) {
      let a = U.road[i0]; let f = sat(h0 / max(h0 - h, 1e-4)); let ce = mix(a, q, f); let x = p.x + R.x * iz * (ce.z - p.z) - ce.x; let aw = 0.02 + ce.z * 0.0022; let amb = env_diffuse(vec3f(0.0, 1.0, 0.0)); let up = normalize(vec3f(dW.x, max(-dW.y, 0.02), dW.z));
      let lit = frame.sunColor * frame.sunDir.y / PI * CL.sun; var g = vec3f(0.050, 0.047, 0.036) * (0.6 + 0.8 * ridge(vec2f(ce.w * 0.5, x * 0.8), 3.0, 0.0)) * (amb + lit); let onr = 1.0 - smoothstep(3.55 - aw, 3.65 + aw, abs(x)); let F = 0.03 + 0.80 * pow(1.0 - min(-dW.y * 2.0, 1.0), 6.0) * frame.wet;
      var r = vec3f(0.045, 0.044, 0.045) * (amb + lit) + F * outside(up) * 0.7; let ln = max(1.0 - smoothstep(0.06, 0.07 + aw, abs(abs(x) - 3.35)), (1.0 - smoothstep(0.06, 0.07 + aw, abs(x))) * step(fract(ce.w / 9.0), 0.42)) * min(1.0, 0.09 / aw + 0.25); r = mix(r, vec3f(0.62, 0.60, 0.55) * (amb + lit), ln * 0.8);
      g = mix(g, r, onr); return mix(g, c, sat(ce.z / 420.0)); }
    h0 = h; i0 = i; }
  return c;
}
fn rear(p: vec3f, R: vec3f, lod: f32) -> vec3f { // R in car space, looking back
  if (U.lamp2.z <= 0.0) { return behind(p, R); }
  var d = qrot(frame.mirTurn, R); if (frame.mirMove.w > 0.5) { let d0 = d; for (var i = 0; i < 2; i++) { d = d0 + frame.mirMove.xyz * rear_near(d); } } // the picture is a few frames old: look where this point of the land was then, near things have moved more than far ones
  let u = rear_uv(d); let e = vec2f(1.35 / 720.0, 1.35 / 360.0) * (1.0 + 0.5 * lod); let l = max(lod, 0.6); // a soft picture: four looks on a turned square, so that its few pixels never show
  return 0.25 * (textureSampleLevel(tRear, sClamp, u + e * vec2f(0.38, 0.92), l).rgb + textureSampleLevel(tRear, sClamp, u + e * vec2f(-0.92, 0.38), l).rgb + textureSampleLevel(tRear, sClamp, u + e * vec2f(-0.38, -0.92), l).rgb + textureSampleLevel(tRear, sClamp, u + e * vec2f(0.92, -0.38), l).rgb);
}
fn qrot(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
fn rear_pt(R: vec3f) -> vec2f { let z = max(R.z, 0.05); return vec2f(0.5 - 0.5 * R.x / z / 0.30, 0.5 - 0.5 * R.y / z / 0.15); }
fn rear_uv(R: vec3f) -> vec2f { return clamp(rear_pt(R), vec2f(0.004), vec2f(0.996)) * U.lamp2.zw; }
fn rear_near(R: vec3f) -> f32 { return textureSampleLevel(tRear, sClamp, rear_uv(R), 1.0).a; } // 1 / distance
// how what is seen in a mirror runs over the glass, so that the picture is smoothed along with it and not smeared. R, Rx, Ry: where this pixel and its neighbours to the right and below look, car axes; base: motion of the glass itself
fn mirror_vel(R: vec3f, Rx: vec3f, Ry: vec3f, base: vec2f) -> vec2f {
  if (U.lamp2.z <= 0.0 || frame.mirMove.w < 0.5) { return base; } let w = (frame.carToRel * vec4f(R, 0.0)).xyz + frame.camDelta * rear_near(qrot(frame.mirTurn, R)); let u0 = rear_pt(R); let e = rear_pt((vec4f(w, 0.0) * frame.prevCarToRel).xyz) - u0;
  let jx = rear_pt(Rx) - u0; let jy = rear_pt(Ry) - u0; let det = jx.x * jy.y - jx.y * jy.x; if (abs(det) < 1e-10) { return base; } let s = vec2f(e.x * jy.y - e.y * jy.x, e.y * jx.x - e.x * jx.y) / det; if (dot(s, s) > 900.0) { return base; } return base - s * frame.invRes; }
fn rbx(q: vec2f, h: vec2f, r: f32) -> f32 { let d = abs(q) - h + r; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - r; }
// The interior mirror: slightly domed (MG_K), set for the driver's eye. What of the cabin stands in it is a small still picture traced from the cabin mesh (tools/cabin/mirglass.py) on an upright plane behind the
// front seats: r, b = light that comes from the left and from the right windows, g = where the land is seen. e: the glass follows most of the movement of the head, as a driver would set it
fn mir_look(R: vec3f) -> vec3f { let e = mix(vec3f(-0.37, 1.15, 0.14), U.eye.xyz, 0.6); var d = (R - reflect(normalize(MG_C - e), MG_N)) * MG_K + MG_T; d.y += MG_ROLL * d.x; return normalize(d); }
fn mir_land(R: vec3f) -> vec3f { return normalize(R + vec3f(0.0, 0.055 * R.z, 0.0)); } // the land is looked at a little higher than the seats, so that the horizon stands in the middle of the rear screen with the sky over it
fn mirror_in(p: vec3f, R: vec3f) -> vec4f { // w: 1 where the land is seen
  let h = p + R * ((MG_Z - p.z) / max(R.z, 0.1)); let t = textureSampleLevel(tCabin, sClamp, vec2f(h.x - MG_B.x, MG_B.y - h.y) * MG_B.zw, clamp(log2(MG_PX / px_per_m(distance(p, U.eye.xyz))) + 0.6, 0.0, 4.0));
  let li = mix(CL.w[1].rgb, CL.w[0].rgb, 0.5); let re = mix(CL.w[2].rgb, CL.w[0].rgb, 0.5); var c = (li * t.r * t.r + re * t.b * t.b) * MG_FULL * 3.6; c = mix(c, vec3f(luma(c)), 0.45) * vec3f(0.98, 1.0, 1.03);
  if (t.g > 0.004) { var w = vec3f(0.0); if (abs(R.x) > 0.297 * R.z) { w = outside(normalize(toW(R + vec3f(0.0, 0.10 * R.z, 0.0)))); } else { w = rear(p, mir_land(R), 0.3); } // side windows: the land round the car; rear screen: the picture of the road behind
    let l = max(luma(w), 1e-6); c = mix(c, w / l * CL.sky.x * 0.62 * (min(sqrt(l / CL.sky.y), 1.35) + 0.04), t.g); } // like an eye that has got used to it: the sky behind the car stands about one and a half stops under the sky ahead, whatever the evening; what is darker there keeps half its contrast, and a trace of light always stays on the glass, so that in front of a black forest the windows can still be told from the seats. Seats and pillars are black shapes in front of it
  return vec4f(c, t.g);
}
// our own side in the door mirror: two convex bodies (door with shoulder, side windows under the roof), polished black
fn slab(o: vec3f, r: vec3f, n: vec3f, d: f32, h: ptr<function, vec4f>, x: ptr<function, f32>) { let k = dot(n, r); let t = (d - dot(n, o)) / select(k, -1e-5, abs(k) < 1e-5); if (k < 0.0) { if (t > (*h).w) { *h = vec4f(n, t); } } else { *x = min(*x, t); } }
fn flank(q: vec3f, r: vec3f, sx: f32) -> vec4f { // q, r mirrored to the right side; the head stands a hand clear of the door
  let o = vec3f(0.958 + (q.x - 0.9433) * 0.30, q.y + 0.03, q.z); var h = vec4f(0.0, 0.0, 1.0, -1.0); var x = 9.0; var g = vec4f(0.0, 0.0, 1.0, -1.0); var y = 9.0;
  slab(o, r, vec3f(1.0, 0.0, 0.0), 0.918, &h, &x); slab(o, r, vec3f(0.9285, 0.3714, 0.0), 1.176, &h, &x); slab(o, r, vec3f(0.6, 0.8, 0.0), 1.2705, &h, &x); slab(o, r, vec3f(0.9578, 0.0, 0.2873), 1.323, &h, &x); slab(o, r, vec3f(0.0, 0.0, 1.0), 2.35, &h, &x);
  slab(o, r, vec3f(0.862, 0.507, 0.0), 1.2145, &g, &y); slab(o, r, vec3f(0.0, 0.985, 0.174), 1.375, &g, &y); slab(o, r, vec3f(0.0, 0.857, 0.515), 1.80, &g, &y); slab(o, r, vec3f(0.80, 0.43, 0.418), 1.605, &g, &y);
  let gh = select(x - h.w, -1.0, h.w <= 0.0); let gg = select(y - g.w, -1.0, g.w <= 0.0 || o.y + r.y * g.w < 0.940); let ah = sat(gh / 0.05 + 0.5); let ag = sat(gg / 0.05 + 0.5); let win = ag > ah || (ag > 0.5 && g.w < h.w); let a = max(ah, ag);
  if (a <= 0.0) { return vec4f(0.0); }
  let p = o + r * select(h.w, g.w, win); var n = select(h.xyz, g.xyz, win); if (!win) { let e = sat((p.y - 0.70) / 0.245); n = normalize(mix(vec3f(1.0, -0.05, 0.0), vec3f(0.62, 0.78, 0.0), e * e * e)); n = normalize(n + vec3f(0.0, 0.0, 0.22 * smoothstep(0.95, 1.45, p.z))); }
  let rr = reflect(r, n); let F = 0.05 + 0.95 * pow(1.0 - sat(-dot(r, n)), 5.0); let k = envSH[0].rgb; var c = mix(outside(normalize(toW(vec3f(rr.x * sx, rr.yz)))) * 0.6, rear(vec3f(o.x * sx, o.yz), vec3f(rr.x * sx, rr.yz), 1.2), smoothstep(0.42, 0.28, abs(rr.x) / max(rr.z, 0.05))) * F * 0.62 + k * 0.005;
  let sky = outside(normalize(toW(vec3f(sx * 0.35, 0.75, 0.5))));
  if (win) { let top = dot(p, vec3f(0.0, 0.985, 0.174)); let trim = smoothstep(0.020, 0.012, p.y - 0.945) + smoothstep(0.022, 0.015, abs(p.z - 0.66)) + smoothstep(0.045, 0.035, abs(top - 1.375)); c = mix(c * 0.9 + sky * (0.06 + 0.16 * smoothstep(0.98, 1.30, p.y)), k * 0.004, sat(trim)); }
  else { let gap = smoothstep(0.009, 0.004, abs(p.z - 0.70)) * step(0.35, p.y) + smoothstep(0.010, 0.004, abs(p.y - 0.942)); c = c * 0.85 + sky * 0.035 + sky * 0.34 * exp(-sq((p.y - 0.900) / 0.020)) + k * vec3f(0.010, 0.011, 0.013); c *= 1.0 - 0.85 * sat(gap);
    let hd = rbx(vec2f(p.z - 0.545, p.y - 0.800), vec2f(0.115, 0.019), 0.016); c = mix(c, c * 0.25, smoothstep(0.024, 0.0, hd)); c = mix(c, k * 0.014 + sky * 0.40 * smoothstep(0.796, 0.814, p.y), smoothstep(0.004, -0.002, hd)); }
  return vec4f(c, a);
}
fn aim(p: vec3f, c: vec3f, n: vec3f, to: vec3f, R: vec3f, k: f32) -> vec3f { let r0 = reflect(normalize(c - vec3f(-0.37, 1.15, 0.14)), n); return normalize((R - r0) * k + to); } // set the glass the way a driver would
fn tell(i: u32) -> vec3f { return select(AMB * 1.25, vec3f(0.95, 0.028, 0.016), i == 2u || i == 4u || i == 5u); } // warning lamps red, everything else in the backlight colour
fn leak(p: vec3f, ao: f32) -> f32 { // light that escapes round the edges of the lit keys: only down in the gaps, uneven like the plastic behind them
  let x = abs(p.x + 0.0025); let k = band(p.y, 0.7275, 0.8095, 0.002) * step(x, 0.133) + band(p.y, 0.8310, 0.8900, 0.002) * step(x, 0.0150); if (k <= 0.0 || p.z < -0.70) { return 0.0; }
  let n = noise2(p.xy * vec2f(210.0, 330.0)); return k * smoothstep(0.20, 0.03, ao) * (0.25 + 1.1 * n.x * n.x);
}
// ---- the lit parts. dl: start-up fade times the light sensor
fn gloss(p: vec3f, uv: vec2f, R: vec3f, s: f32, dial: bool) -> f32 { // polished cover glass: a faint reflection with a clean edge along the top on the side of window s, everything under it stays black
  if (dial) { let x = p.x + 0.37; let t = p.y - 0.925 - 0.020 + 0.9 * x * x - 0.10 * x * s + (R.y - 0.30) * 0.010; return smoothstep(0.0, 0.0022, t) * (0.45 + 0.55 * smoothstep(0.0, 0.040, t)) * smoothstep(-0.17, 0.10, x * s); }
  let q = vec2f((uv.x - 0.5) * s, 0.215 - uv.y); let t = q.x * 0.62 + q.y - 0.16 + (R.x * s - 0.10) * 0.25; return smoothstep(0.0, 0.010, t) * (0.45 + 0.55 * smoothstep(0.0, 0.30, t)); }
fn dl() -> f32 { return U.misc.z * CL.a; }
fn dk() -> f32 { return select(1.0, 2.6 * clamp(pow(1.2 / max(CL.c, 0.02), 0.85), 0.7, 14.0), CL.c > 0.0); } // light thrown by the dash: like the lit parts themselves it keeps its strength on film when the eye closes down against the evening sun
const AMB = vec3f(0.720, 0.130, 0.034); // the one backlight colour of the cabin: muted red-amber (the canvases in cockpit-dials.js carry the same colour)
fn noise2(uv: vec2f) -> vec4f { return textureSampleLevel(noiseTex, sRep, uv / 128.0, 0.0); }
fn smudge(uv: vec2f) -> f32 { return noise2(uv * 23.0).x * 0.62 + noise2(uv * 83.0 + 7.3).y * 0.38; }
fn specks(uv: vec2f, fp: f32) -> f32 { // fine dust on a polished face, about one speck per square centimetre
  let q = uv / 0.0021; let c = floor(q); let h = noise2(c + 0.5); let k = step(0.955, h.w); if (k <= 0.0) { return 0.0; } let r = 0.035 + 0.075 * h.z * h.z; let w = max(fp / 0.0021 * 0.6, 0.012); let d = (q - c - 0.3 - 0.4 * h.xy) * vec2f(1.0 + 1.6 * h.x, 1.0); return smoothstep(r + w, r - w, length(d)) * min(1.0, sq(r / w) * 1.6);
}
struct Mt { alb: vec3f, rough: f32, f0: vec3f, sheen: f32, N: vec3f, aniso: f32, emi: vec3f, coat: f32, coatR: f32, ao: f32, spec: f32 };
fn spec_aniso(N: vec3f, T: vec3f, B: vec3f, V: vec3f, L: vec3f, rough: f32, k: f32, f0: vec3f) -> vec3f { // k 0..1: smooth along T, rough across
  let a = rough * rough; let at = max(a * (1.0 - 0.75 * k), 0.012); let ab = max(a * (1.0 + 0.8 * k), 0.012); let H = normalize(V + L); let NoL = sat(dot(N, L)); let NoV = abs(dot(N, V)) + 1e-4;
  let h = vec3f(dot(T, H) / at, dot(B, H) / ab, dot(N, H)); let d = dot(h, h); let D = 1.0 / (PI * at * ab * d * d); return min(D, 400.0) * V_Smith(NoV, NoL, a) * F_Schlick(f0, sat(dot(V, H))) * NoL;
}
fn perf(uv: vec2f) -> vec3f { let s = vec2f(1.0, 1.0) * 0.7071; let q = vec2f((uv.x + uv.y) * s.x, (uv.y - uv.x) * s.y); let d = fract(q) - 0.5; let c = vec2f(d.x - d.y, d.x + d.y) * 0.7071; return vec3f(c, length(d)); } // square grid standing on its corner: offset from the nearest hole, distance
struct Sin { uv: vec2f, dx: vec2f, dy: vec2f, fp: f32, N: vec3f, T: vec3f, B: vec3f, p: vec3f, ao: f32, wheel: f32, curv: f32 }; // what the surface detail in surf/*.js gets
${LEATHER_WGSL}${PLASTIC_WGSL}${METAL_WGSL}${GLOSS_WGSL}
fn hub_mark(q: vec2f, w: f32) -> f32 { // the symbol in the hub: a thin ring and a plus from edge to edge of it, one stroke width, one dim white; q runs to 94 at the edge of the cap, w: width of a pixel
  let a = abs(q); let e = max(w * 0.7, 0.25); let l = length(q); let d = min(max(min(a.x, a.y), l - 89.0), abs(l - 89.0)) - 1.7; return smoothstep(e, -e, d) * (1.0 - 0.18 * exp(-dot(q, q) / 7.0)); } // the lens blur adds the two bars up where they cross: less there, so the plus reads as one piece
fn in_cluster(p: vec3f) -> f32 { let hd = dot(p - RPMC, RPMN); return step(-0.03, hd) * step(hd, 0.050) * step(abs(p.x + 0.37), 0.192) * step(abs(p.y - 0.925), 0.095); }
fn soft_tap(t: texture_2d<f32>, uv: vec2f, lod: i32) -> vec3f { // a coarse mip read through a cubic filter: a round soft glow without the grid of the mip
  let s = vec2f(textureDimensions(t, lod)); let q = uv * s - 0.5; let f = fract(q); let b = q - f + 0.5; let g = 1.0 - f; let w0 = g * g * g / 6.0; let w3 = f * f * f / 6.0; let g0 = w0 + (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0; let g1 = 1.0 - g0; let a = (b - w0 / g0) / s; let c = (b + 1.0 + w3 / g1) / s; let l = f32(lod);
  return g0.y * (g0.x * textureSampleLevel(t, sClamp, a, l).rgb + g1.x * textureSampleLevel(t, sClamp, vec2f(c.x, a.y), l).rgb) + g1.y * (g0.x * textureSampleLevel(t, sClamp, vec2f(a.x, c.y), l).rgb + g1.x * textureSampleLevel(t, sClamp, c, l).rgb); }
fn fine_tap(t: texture_2d<f32>, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f { // four taps on a turned square, each for a quarter of the pixel: thin strokes stay crisp when the dial is only 100 pixels wide
  let a = dx * 0.125 + dy * 0.375; let b = dx * 0.375 - dy * 0.125; let gx = dx * 0.5; let gy = dy * 0.5; return 0.25 * (textureSampleGrad(t, sClamp, uv + a, gx, gy).rgb + textureSampleGrad(t, sClamp, uv - a, gx, gy).rgb + textureSampleGrad(t, sClamp, uv + b, gx, gy).rgb + textureSampleGrad(t, sClamp, uv - b, gx, gy).rgb); }
var<private> LIVE: f32 = 0.0; // tells the smoothing over time (post.js) to forget: 1 something moves over this still face, 2 the text has just changed. Travels in alpha
${CLUSTER_WGSL}
var<private> SEEN: vec2f = vec2f(0.0, 1.0); // x: what the lens blur wipes out at this depth (m), y: how much light there is to see fine structure by
fn material(id: u32, part: u32, uv: vec2f, dx: vec2f, dy: vec2f, p: vec3f, N: vec3f, T: vec3f, B: vec3f, V: vec3f, ao: f32, curv: f32) -> Mt {
  var m = Mt(vec3f(0.024), 0.5, vec3f(0.04), 0.0, N, 0.0, vec3f(0.0), 0.0, 0.05, 1.0, 1.0); let fp = max(length(dx), length(dy)); // footprint in metres
  let soft_ = is(id, M_satin) || GRP == 0u; let wide = sqrt(1.0 + sq((SEEN.x * 1.4 + select(0.0, 0.012 * (1.0 - SEEN.y), soft_)) / max(fp, 1e-6))); // surface detail is computed only as fine as it can be seen: its own fading does the rest
  let sf = Sin(uv, dx * wide, dy * wide, fp * wide, N, T, B, p, ao, f32(part == P_wheel), curv);
  if (GRP == 0u) {
    if (is(id, M_leatherB) || is(id, M_perf) || is(id, M_leatherM) || is(id, M_leatherR)) {
      let h = surf_leather(&m, sf); let top = select(0.0, smoothstep(0.55, 0.92, N.y) * (1.0 - smoothstep(-0.50, -0.42, p.z)) * step(0.80, p.y), part == P_static); // the dash top is matt: more scattered light, less gloss
      m.alb = vec3f(0.0094, 0.0093, 0.0097) * (0.80 + 0.40 * h) * (1.0 + 0.45 * top); m.f0 = vec3f(0.043); m.rough += 0.17 * top; m.sheen = 0.05; let fold = 1.0 - smoothstep(0.10, 0.85, ao); m.ao *= 1.0 - 0.5 * fold; m.spec = (0.86 + 0.14 * top) * (1.0 - 0.6 * fold); // black nappa: nearly all of its light is the long soft highlight
      if (is(id, M_perf)) { let w = 0.0041; let q = perf(uv / w); let e = max(fp / w, 0.03); let hole = (1.0 - smoothstep(0.180 - e, 0.180 + e, q.z)) * sat(1.7 - e * 3.0) + 0.10 * sat(e * 3.0 - 0.7); let rim = (1.0 - smoothstep(0.175, 0.30, q.z)) * (1.0 - hole) * sat(1.3 - e * 2.6);
        m.N = normalize(m.N + (T * q.x + B * q.y) / max(q.z, 1e-3) * rim * 0.45); m.alb *= 1.0 - 0.93 * hole; m.spec *= 1.0 - 0.96 * hole; m.ao *= 1.0 - 0.75 * hole; m.sheen *= 1.0 - hole; }
    } else if (is(id, M_suede)) { let k = 9.0; let g = textureSampleGrad(tSue, sRep, uv * k, dx * k, dy * k); let n = g.xy * 2.0 - 1.0; let br = noise2(uv * vec2f(34.0, 21.0)).x * 0.50 + noise2(uv * 7.0 + 3.0).y * 0.35 + g.b * 0.30 - 0.08; // the nap lies in brushed patches
      m.N = normalize(N + (T * n.x + B * n.y) * 0.30); m.alb = vec3f(0.0200, 0.0198, 0.0206) * (0.50 + 1.00 * br); m.rough = 0.95; m.sheen = 0.17 * (0.35 + 1.30 * br); m.spec = 0.35; }
    else if (is(id, M_threadR)) { let d = distance(p, U.eye.xyz); let k = thread_far(d); let thin = 0.00045 / max(0.60 / px_per_m(d), 0.00045); let tw = sin((uv.x + uv.y * 0.8) * 6283.0 / 0.55);
      m.alb = mix(vec3f(0.014, 0.012, 0.012), vec3f(0.135, 0.0085, 0.0100), max(thin, 0.55) * (1.0 - 0.22 * k)); let end = smoothstep(0.50, 1.0, abs(uv.x) / 0.0021) * (1.0 - k); m.alb *= (1.0 - 0.62 * end) * (1.0 + 0.30 * tw * sat(1.3 - fp / 0.0003)); m.ao = 1.0 - 0.75 * end; m.rough = 0.58; m.spec = (1.0 - 0.6 * k) * (1.0 - 0.7 * end); m.sheen = 0.04 * (1.0 - k); m.N = normalize(N + T * tw * 0.35 * sat(1.3 - fp / 0.0003)); }
    else if (is(id, M_threadB)) { let seat = p.y > 0.30 && p.y < 0.56 && p.z > -0.22 && p.z < 0.45 && abs(p.x) > 0.125; m.alb = select(vec3f(0.062, 0.062, 0.064), vec3f(0.27, 0.27, 0.265), seat); m.rough = 0.62; m.sheen = 0.05; }
    else if (is(id, M_rubber)) { m.alb = vec3f(0.0085); m.rough = 0.72; m.spec = 0.5; }
    else if (is(id, M_belt)) { let f = sat(1.4 - fp / 0.0011); let r = sin(uv.x * 6283.0 / 1.4); m.alb = vec3f(0.014) * (1.0 + 0.35 * r * f); m.rough = 0.7; m.N = normalize(N + T * r * 0.25 * f); m.sheen = 0.06; }
    else if (is(id, M_carpet)) { let r = noise2(uv * 700.0).x; m.alb = vec3f(0.0105) * (1.0 + (r - 0.5) * sat(1.3 - fp * 1700.0)); m.rough = 1.0; m.spec = 0.2; m.sheen = 0.05; }
    else { m.alb = vec3f(0.018); m.rough = 0.8; }
  }
  if (GRP == 1u) {
    m.alb = vec3f(0.0); m.f0 = vec3f(0.375, 0.375, 0.380);
    if (is(id, M_mirror)) { m.f0 = vec3f(0.80, 0.83, 0.82); m.rough = 0.0; }
    else if (is(id, M_chrome)) { m.f0 = vec3f(0.70, 0.70, 0.71); m.rough = 0.20; if (part == P_wheel) { m.alb = vec3f(0.0016); m.f0 = vec3f(0.030); m.rough = 0.30; } /* the rim of the hub cap: black, the ring itself is painted with the plus */ let k = in_cluster(p); if (k > 0.0) { m.alb = vec3f(0.006); m.f0 = vec3f(0.42, 0.41, 0.40); m.rough = 0.24; m.emi = ring_light(p) * dl(); } }
    else { m.rough = 0.36; m.aniso = 0.70; if (is(id, M_turned) && part != P_static) { m.alb = vec3f(0.14, 0.138, 0.134); m.rough = 0.42; m.aniso = 0.0; } /* satin silver of the wheel keys' bar and the paddle edges: it keeps some light of its own, a bare mirror of the dark cabin would read black */ if (is(id, M_knurl)) { m.aniso = 0.0; } if (is(id, M_anod)) { m.f0 = vec3f(0.098, 0.097, 0.101) * select(1.0, 0.30, part == P_nSpd || part == P_nRpm); m.rough = 0.36; }
      if (!is(id, M_knurl) && !is(id, M_grille) && !is(id, M_turned)) { surf_metal(&m, sf); } // brushed lines run along T
      if (is(id, M_grille)) { let cor = abs(p.x) > 0.60 && p.y > 0.932 && p.z > -0.62 && part != P_ext; let gs = select(0.0030, 0.0036, cor); let q = perf(uv / gs); let e = max(fp / gs, 0.03); let hole = 1.0 - smoothstep(0.30 - e, 0.30 + e, q.z); m.f0 = vec3f(0.10) * (1.0 - 0.97 * hole); m.ao = 1.0 - 0.9 * hole; m.spec = 1.0 - 0.9 * hole; m.aniso = 0.3; if (cor) { m.f0 *= 1.7; m.alb = vec3f(0.006 * (1.0 - hole)); } } }
    m.f0 *= 0.86 + 0.14 * sat(ao * 1.4);
  }
  if (GRP == 2u) {
    if (is(id, M_satin)) { let inC = in_cluster(p) * select(1.0, 0.0, part == P_nSpd || part == P_nRpm); // the funnel round the dials is as dark as the face
      let hub = part == P_nSpd || part == P_nRpm; m.alb = vec3f(0.0125, 0.0125, 0.0130) * select(1.0 - 0.72 * inC, 0.22, hub); m.spec = select(1.0 - 0.70 * inC, 0.55, hub); m.rough = 0.51; if (!hub) { surf_plastic(&m, sf); } if (part == P_static) { m.emi = AMB * 0.024 * leak(p, ao) * dl(); } if (hub) { m.emi = AMB * 0.075 * smoothstep(0.15, 0.80, 1.0 - dot(N, RPMN)) * dl(); } } // soft-touch black, very fine grain
    else if (is(id, M_gloss)) { m.alb = vec3f(0.0014); m.rough = 0.06; m.f0 = vec3f(0.0); m.coat = select(1.0, 0.0, part == P_ext && abs(p.x) < 0.70); m.coatR = 0.05; var sg = sf; if (part == P_wheel && uv.x > 2.4) { let q = (uv - vec2f(2.85, 0.0)) * 313.33; let mk = hub_mark(q, fp * 313.33); m.alb = mix(m.alb, vec3f(0.050), mk); m.emi = vec3f(0.044, 0.043, 0.041) * mk * dl(); let k = 0.0957; sg.uv = uv * k; sg.dx = dx * k; sg.dy = dy * k; sg.fp = fp * k; } if (part != P_ext) { surf_gloss(&m, sg); m.rough = m.coatR; } if (part == P_static) { m.emi = AMB * 0.018 * leak(p, ao) * dl(); } } // deep polish with old finger marks and a few specks of dust
    else if (is(id, M_dial)) { m = dial_face(m, uv, dx, dy); }
    else if (is(id, M_needle)) { m.alb = vec3f(0.17, 0.010, 0.007); m.rough = 0.5; m.emi = vec3f(0.62, 0.030, 0.014) * 0.34 * dl(); } // a light pipe: hot core, darker flanks, brightest where the light comes in
    else if (is(id, M_display)) { let c0 = fine_tap(tDisp, uv, dx, dy); let page = uv.y < 0.44; let c = c0 + soft_tap(tDisp, uv, 2) * (1.0 - max(c0.r, max(c0.g, c0.b))) * 0.34 + soft_tap(tDisp, uv, 4) * 0.22; let ed = min(min(uv.x, 1.0 - uv.x), min(uv.y, 0.43 - uv.y) * 1.0); let pr = smoothstep(0.50, 0.74, smudge(uv * 0.19 + 3.1));
      m.alb = vec3f(0.0022 + 0.0016 * pr) + vec3f(0.10, 0.095, 0.085) * specks(uv * 0.187, fp * 0.187); m.rough = 0.10 + 0.07 * pr; m.f0 = vec3f(0.0); m.coat = 0.35; m.coatR = 0.12; // the panel is never quite black: its backlight seeps through, a little more along the edge
      m.emi = (c * select(1.05, 0.66, page) + select(vec3f(0.0), vec3f(0.0017, 0.0021, 0.0027) * (0.75 + 1.1 * exp(-max(ed, 0.0) * 22.0)), page)) * dl(); } // the centre screen shows its picture as it is, the read-outs below stay amber
    else { m.alb = vec3f(0.012); m.rough = 0.25; }
  }
  if (GRP == 3u) {
    if (is(id, M_carbon)) { // 2x2 twill, tow 1.9 mm, under satin lacquer: every weft float is one small light dash, the warp between them stays dark
      let w = 0.0019; let q = uv / w; let c = floor(q); let f = q - c - 0.5; let k = ((c.x - c.y) % 4.0 + 4.0) % 4.0; let warp = k < 1.5; let pw = fp / w; let fd = sat(1.75 - pw * 1.9); let hs = hash12(c - vec2f(select(k - 2.0, 0.0, warp), 0.0) + select(vec2f(0.0), vec2f(71.0), warp));
      let al = select((k - 2.0 + f.x) - 0.5, (f.y - k) + 0.5, warp); let cr = select(f.y, f.x, warp); let body = (1.0 - 0.36 * al * al) * (1.0 - 2.7 * cr * cr); let fib = sin(select(q.y, q.x, warp) * 62.0) * sat(1.3 - pw * 16.0) * 0.10;
      m.N = normalize(N + (select(B, T, warp) * (cr * 0.34 + fib) + select(T, B, warp) * al * 0.20 + T * (fract(hs * 7.31) - 0.5) * 0.15 + B * (fract(hs * 3.17) - 0.5) * 0.15) * fd); let rib = 0.5 + 0.5 * cos((q.x - q.y - 2.5) * 1.5707963) * sat(1.9 - pw); let tone = mix(0.12 + 1.10 * rib, select(1.85, 0.34, warp) * body * (0.80 + 0.40 * hs) + 0.05, fd);
      m.alb = vec3f(0.0100, 0.0100, 0.0103) * tone; m.f0 = vec3f(0.066, 0.066, 0.068) * tone; m.rough = 0.40; m.aniso = select(0.6, -0.6, warp) * fd; m.coat = 0.38 + 0.24 * tone; m.coatR = 0.22; m.spec = 1.0 - 0.35 * smoothstep(0.60, 0.95, N.y); }
    else { // metallic paint, wet
      let f = sat(1.4 - fp * 2600.0); m.alb = vec3f(0.0045, 0.0042, 0.0040); m.f0 = vec3f(0.052, 0.046, 0.040); m.rough = 0.40; m.coat = 1.0; m.coatR = 0.03; if (f > 0.0) { let fl = noise2(uv * 2600.0) - 0.5; m.N = normalize(N + (T * fl.x + B * fl.y) * 0.22 * f); m.f0 *= 1.0 + 0.9 * fl.z * f; } }
  }
  return m;
}
// ---- light that the lit parts throw on their surroundings (car space)
const SC0 = vec3f(-0.0755, 1.0193, -0.6554); const SCU = vec3f(0.1887, 0.0, 0.0249); const SCV = vec3f(-0.0066, -0.1836, 0.0500); const SCN = vec3f(-0.1260, 0.2650, 0.9560); // the screen: corner, edges per unit of uv, normal
fn dash_glow(p: vec3f, N: vec3f) -> vec3f { // soft light, strongest right next to its source; the screen gives what its picture shows there, so black parts of the page throw nothing
  var g = vec3f(0.0); let a = p - SC0; let u = clamp(vec2f(dot(a, SCU), dot(a, SCV)) / 0.0362, vec2f(0.03), vec2f(0.97, 0.40)); let q = SCU * u.x + SCV * u.y - a; let d2 = dot(q, q);
  if (d2 < 0.120) { let d = q / sqrt(d2 + 1e-6); let pg = textureSampleLevel(tDisp, sClamp, u, 5.0).rgb * 0.55; let all_ = CL.page.rgb; g += (pg + vec3f(0.0034, 0.0041, 0.0052)) * sat(0.36 + 0.64 * dot(N, d)) * sat(0.25 - 0.95 * dot(SCN, d)) * exp(-d2 * 200.0) * 7.0; // the frame and the vents close by
    g += (all_ * 0.8 + vec3f(0.006, 0.007, 0.009)) * sat(0.30 + 0.70 * dot(N, d)) * sat(0.10 - 0.95 * dot(SCN, d)) * exp(-d2 * 26.0) * smoothstep(0.120, 0.070, d2) * 2.2; } // and a wide soft wash over console, wheel and knees
  let b = p - vec3f(0.0024, 0.7902, -0.496); let eb = max(abs(b) - vec3f(0.105, 0.012, 0.0), vec3f(0.0)); let db = dot(eb, eb); var wb = 0.0; if (db < 0.008) { wb = exp(-db * 900.0) * sat(0.5 + 0.5 * N.z); }
  let c = p - vec3f(0.0025, 0.8458, -0.510); let ec = max(abs(c) - vec3f(0.125, 0.008, 0.0), vec3f(0.0)); let dc = dot(ec, ec); var wc = 0.0; if (dc < 0.005) { wc = exp(-dc * 1500.0) * sat(0.5 + 0.5 * N.z); }
  let d = p - vec3f(-0.3548, 0.9440, -0.6085); let ed = max(abs(d) - vec3f(0.105, 0.030, 0.0), vec3f(0.0)); let dd = dot(ed, ed); var wd = 0.0; if (dd < 0.3) { let to = dot(N, normalize(vec3f(-0.3548, 0.944, -0.5685) - p)); wd = 0.130 * exp(-dd * 11.0) * sat(to); if (dd < 0.009) { wd += exp(-dd * 800.0) * sat(0.15 + 0.85 * to) * 0.46; } } // the second part reaches the hood, the column and the inner side of the rim
  // the little amber lamp in the roof console: a soft cone on the selector, the console and the lower dash, as in the real car after dark
  let r = vec3f(0.0, 1.235, -0.255) - p; let r2 = dot(r, r); var ov = vec3f(0.0); if (r.y > 0.0 && r.y * r.y > 0.42 * r2) { let rn = r / sqrt(r2 + 1e-5); let cone_ = smoothstep(0.72, 0.985, dot(rn, normalize(vec3f(0.0, 1.0, 0.10)))); ov = vec3f(0.86, 0.300, 0.105) * cone_ * sat(0.15 + 0.85 * dot(N, rn)) / (0.10 + r2) * 0.055; }
  return (g * dk() * 0.6 + AMB * (wb * 0.12 + wc * 0.06 + wd * 0.34) * sqrt(dk()) + ov * dk()) * dl();
}
fn halo_of(p: vec3f, c: vec3f, h: vec2f, w: f32) -> f32 { // how close the look towards p passes to a lit field (centre, half size; all of them face the driver)
  let e = U.eye.xyz; let t = (c.z - e.z) / min(p.z - e.z, -0.02); let q = e.xy + (p.xy - e.xy) * t; let d = max(abs(q - c.xy) - h, vec2f(0.0)); let r = length(d); return (0.62 * exp(-r / w) + 0.38 * exp(-r / (w * 3.6))) * smoothstep(0.20, 0.10, p.z - c.z); }
fn dash_halo(p: vec3f) -> vec3f { // the soft light that stands round everything lit in the dark: dust on the glass, haze in the eye. Same strength on film in any light
  if (p.z > -0.12) { return vec3f(0.0); } let k = dl() / clamp(CL.c, 0.03, 4.0); let sc = SC0 + SCU * 0.5 + SCV * 0.215; let hs = halo_of(p, sc, vec2f(0.090, 0.037), 0.011); var page = vec3f(0.0);
  if (hs > 0.02) { let u = clamp(vec2f(dot(p - SC0, SCU), dot(p - SC0, SCV)) / 0.0362, vec2f(0.05), vec2f(0.95, 0.38)); page = mix(CL.page.rgb, textureSampleLevel(tDisp, sClamp, u, 7.0).rgb, 0.35); }
  return k * ((page * 0.30 + vec3f(0.022, 0.027, 0.036)) * hs + AMB * 0.014 * halo_of(p, vec3f(-0.3548, 0.944, -0.6085), vec2f(0.120, 0.036), 0.012)); }
fn screen_ref(p: vec3f, R: vec3f, a: f32) -> vec3f { // the lit page mirrored in lacquer and piano black
  let k = dot(R, SCN); if (k > -0.02) { return vec3f(0.0); } let t = dot(SC0 - p, SCN) / k; if (t < 0.0 || t > 0.9) { return vec3f(0.0); }
  let h = p + R * t - SC0; let u = vec2f(dot(h, SCU), dot(h, SCV)) / 0.0362; let s = t * a * 5.3 + 0.010; return textureSampleLevel(tDisp, sClamp, clamp(u, vec2f(0.0), vec2f(1.0, 0.43)), clamp(log2(s * 700.0), 0.0, 5.0)).rgb * band(u.x, 0.0, 1.0, s) * band(u.y, 0.0, 0.43, s) * 0.55 * dl();
}
fn cab_shadow(p: vec3f, N: vec3f, px: vec2f) -> f32 { // four bilinear taps on a square that turns from pixel to pixel and frame to frame
  let L = U.sun.xyz; let s = frame.cabinShadow * vec4f(p + N * (0.0022 + 0.003 * (1.0 - sat(dot(N, L)))), 1.0); let uv = s.xy * vec2f(0.5, -0.5) + 0.5; let a = ign_t(px) * 1.5707963; let d = vec2f(cos(a), sin(a)) * 1.45 / f32(textureDimensions(cabinShadowTex).x); let z = s.z - 0.0005; let e = vec2f(-d.y, d.x);
  return 0.25 * (textureSampleCompareLevel(cabinShadowTex, sCmp, uv + d * 1.25, z) + textureSampleCompareLevel(cabinShadowTex, sCmp, uv + e * 0.75, z) + textureSampleCompareLevel(cabinShadowTex, sCmp, uv - d * 1.25, z) + textureSampleCompareLevel(cabinShadowTex, sCmp, uv - e * 0.75, z));
}
@fragment fn fs(i: VO) -> Out {
  let Rg = reflect(normalize(i.p - U.eye.xyz), normalize(i.n)); let Rgx = Rg + dpdx(Rg); let Rgy = Rg + dpdy(Rg); var ve = car_vel(i.p, i.id >> 8u);
  let px_ = dpdx(i.p); let py_ = dpdy(i.p); let curv = (dot(dpdx(i.n), px_) + dot(dpdy(i.n), py_)) / max(dot(px_, px_) + dot(py_, py_), 1e-10); // 1/m, above 0 on convex edges
  let dx = dpdx(i.uv) * frame.fine.x; let dy = dpdy(i.uv) * frame.fine.x; let id = idm(i.id); let part = i.id >> 8u; let N0 = normalize(i.n); let T = normalize(i.t.xyz - N0 * dot(N0, i.t.xyz) + vec3f(1e-6)); let B = cross(N0, T) * i.t.w; let V = normalize(U.eye.xyz - i.p); let L = U.sun.xyz;
  let ndl0 = dot(N0, L); let sunE = frame.sunColor * GLASS * i.ao.w * U.led.z; var sh = 0.0; if (ndl0 > -0.05 && i.ao.w > 0.001) { sh = cab_shadow(i.p, N0, i.pos.xy) * smoothstep(-0.02, 0.06, ndl0); }
  SEEN = vec2f(max(U.f2.w * (U.led.y - 1.0 / i.pos.w), 0.0), max(smoothstep(0.22, 0.60, luma(i.amb.rgb) * CL.c), sat(sh * 40.0)));
  var m = material(id, part, i.uv, dx, dy, i.p, N0, T, B, V, i.ao.x, curv); if (GRP == 0u || GRP == 3u || (GRP == 2u && !is(id, M_dial) && !is(id, M_display) && !is(id, M_needle) && !is(id, M_gloss))) { let wa = glo_n(glo_rot(i.uv, 0.5) * 11.0 + 3.1); let wb = glo_n(glo_rot(i.uv, 1.2) * 38.0 + wa.xy * 1.5); let hand = (wa.x - 0.5) * 0.65 + (wb.x - 0.5) * 0.35; m.rough = clamp(m.rough + hand * 0.30, 0.16, 0.95); m.spec *= clamp(1.0 - hand * 0.7, 0.6, 1.5); } /* roughness at arm's length: patches polished by hands, duller ones with a film of dust; the fine grain is gone from this distance, this is what is left to see */ let N = m.N; let NoV = clamp(abs(dot(N, V)), 0.02, 1.0);
  if (GRP < 3u) { let fw = 1.0 - select(0.86, 0.45, GRP == 1u) * (1.0 - smoothstep(-0.34, -0.04, i.p.z)) * (1.0 - smoothstep(0.44, 0.585, i.p.y)) * (1.0 - smoothstep(0.55, 0.62, abs(i.p.x))); m.ao *= fw; m.spec *= fw; } // the footwell sinks into black
  // dust settles on surfaces that look up, more of it in corners
  if (GRP == 0u || GRP == 2u) { let d = sat(N0.y * 1.3 - 0.3); if (d > 0.0 && part == P_static && m.emi.g < 0.02) { m.alb += vec3f(0.0017, 0.0015, 0.0013) * d * (0.3 + noise2(i.p.xz * 31.0).w) * (1.6 - i.ao.x); } }
  let amb = i.amb.rgb; let mao = m.ao; let NoL = sat(dot(N, L)); let bn = normalize(i.bent); let gk = select(0.9, 2.4, GRP == 0u); var c = m.alb * amb * mao * (1.0 + gk * dot(N - N0, bn)) + m.emi; // the grain also shades the soft light
  // sun; on leather, suede and soft-touch plastic the grain breaks the highlight up and most of the light is lost in it
  let soft = GRP == 0u || (GRP == 2u && is(id, M_satin)); let Ns = select(N, normalize(N0 + (N - N0) * 2.0), GRP == 0u); let kd = select(1.0, 0.78, soft && !is(id, M_threadR)); let sunS = mix(sunE, vec3f(luma(sunE)), select(0.0, 0.06, soft)); let c0 = c;
  if (sh > 0.0) { let Fd = 1.0 - F_Schlick(vec3f(0.04), sat(dot(V, normalize(V + L)))); c += sunS * sh * m.alb * kd / PI * sat(dot(Ns, L)) * Fd * mao;
    if (m.aniso != 0.0) { let T2 = normalize(T - m.N * dot(m.N, T)); let B2 = cross(m.N, T2) * select(-1.0, 1.0, dot(cross(m.N, T2), B) > 0.0); c += sunE * sh * m.spec * select(spec_aniso(N, B2, T2, V, L, m.rough, -m.aniso, m.f0), spec_aniso(N, T2, B2, V, L, m.rough, m.aniso, m.f0), m.aniso > 0.0); } else { c += sunS * sh * m.spec * select(1.0, 0.38, soft) * spec_ggx(Ns, V, L, max(m.rough + select(0.0, 0.08, soft), 0.06), m.f0); }
    if (GRP == 0u && !is(id, M_suede) && !is(id, M_carpet)) { c += sunS * sh * mao * m.spec * 0.13 * spec_ggx(normalize(N0 + (N - N0) * 1.3), V, L, 0.30, m.f0); }
    if (m.sheen > 0.0) { let H = normalize(V + L); let sn = sqrt(max(1.0 - sq(dot(N, H)), 0.0)); c += sunS * sh * NoL * (m.alb * 0.6 + 0.02) * m.sheen * 1.2 * sn * sn * sn / max(4.0 * (NoL + NoV - NoL * NoV), 0.2); } }
  let cs = c - c0;
  if (m.sheen > 0.0) { c += amb * (m.alb * 1.5 + 0.02) * m.sheen * 2.2 * pow(1.0 - NoV, 3.0) * mao; }
  // window reflections, masked by the real openings and by nearby geometry
  var Nr = N; if (m.aniso != 0.0) { let g = select(B, T, m.aniso > 0.0); let at = cross(g, V); Nr = normalize(mix(N, normalize(cross(at, g)), 0.42 * abs(m.aniso))); }
  let R = reflect(-V, Nr); let a = m.rough * m.rough; let ca = i.ao.z; let cone = sat((dot(R, bn) - (1.0 - 1.65 * ca) + a * 0.8) / (0.35 + a)); let so = cone * mix(sat(i.ao.x * 1.35), 1.0, 0.15);
  let vis = window_vis(i.p, R, a * (1.7 + 2.2 * abs(m.aniso)) + 0.01) * so * GLASS; let fr = env_brdf(m.f0, max(m.rough, 0.04), NoV);
  if (is(id, M_mirror) && GRP == 1u) { let mi = mirror_in(i.p, mir_look(R)); if (mi.w > 0.5) { ve = mirror_vel(mir_land(mir_look(Rg)), mir_land(mir_look(Rgx)), mir_land(mir_look(Rgy)), ve); }
    c = m.f0 * mi.rgb * 8.5 /* the film pass takes this much away from the glass of this mirror (im in post.js) */ + amb * 0.004 * smudge(i.p.xy * 1.7); let e = i.uv.y; if (e > 0.0) { let g = (CL.w[0].rgb + CL.w[1].rgb) * (0.30 + 0.35 * sat(-(i.p.y - MG_C.y) * 40.0 + 0.4)); c = mix(mix(c, g, smoothstep(0.05, 0.45, e) * 0.8), vec3f(0.0), smoothstep(0.62, 0.90, e)); } } // the ground edge of the glass: a fine line of window light, then the dark gap to the frame
  else { var env0 = vec3f(0.0); if (vis > 0.002) { env0 = probe(toW(R), m.rough); } let env =  mix(env0, vec3f(luma(env0)), select(0.28, 0.20, GRP == 1u)); let box = smoothstep(-0.10, 0.95, R.y); // the headliner glows softly with the light in the cabin: a large overhead soft box that draws the long highlights on leather, plastic and metal
    let kb = select(select(0.05 + 0.95 * box, 0.22 + 0.70 * box, GRP == 1u), 0.08 + 0.62 * box, GRP == 3u); let gz = pow(1.0 - NoV, 3.0); c += fr * m.spec * (env * vis * (1.35 + 2.6 * gz) + (cabin_rad(i.p, R) + amb * kb * select(0.75, 0.38, GRP == 0u || GRP == 2u)) * (1.0 - vis) * i.ao.x);
}
  let wcol = (CL.w[0].rgb + CL.w[1].rgb + CL.w[2].rgb) / 3.0; let wside = mix(CL.w[1].rgb, CL.w[2].rgb, smoothstep(-0.35, 0.45, i.p.x)); let wmix = mix(wcol, CL.w[0].rgb * 0.5 + wside * 0.5, 0.55); let wc = mix(wmix, vec3f(luma(wmix)), 0.30) * (1.18 + 2.1 * CL.sun + 0.8 * CL.b); // each side in the colour of its own window
  if (!(GRP == 2u && (is(id, M_dial) || is(id, M_display) || is(id, M_needle) || is(id, M_gloss))) && !is(id, M_mirror)) { // the lit side: a broad satin lobe that slides over round parts; what turns away stays black. Parts far from the eye need less, the camera pass takes light from the near ones
    let far = 1.0 - 0.90 * smoothstep(0.55, 1.0, distance(U.eye.xyz, i.p)); let side = smoothstep(0.03, 0.42, i.amb.w); let k = select(select(select(0.60, 0.60, GRP == 1u), 0.36, GRP == 3u), 0.30 + 3.0 * smoothstep(0.95, 1.08, i.p.y), GRP == 0u && (is(id, M_suede) || is(id, M_carpet)));
    c += wc * (far * k * (0.95 - 0.85 * m.rough) * side * sqrt(sqrt(side)) * (0.20 + 1.35 * pow(1.0 - NoV, 2.4)) * m.spec * mao * sat(i.ao.x * 1.3) * (1.0 + gk * dot(N - N0, bn)));
    c += wc * (far * smoothstep(45.0, 240.0, curv) * smoothstep(0.03, 0.24, i.amb.w) * sat(i.ao.x * 1.4) * m.spec * select(0.22, 0.38, GRP == 1u) * (0.4 + 0.6 * (1.0 - NoV))); } // rounded edges that look at a window carry a thin line of its light
  let pod = GRP == 2u && is(id, M_satin) && (part == P_wheel || part == P_padL || part == P_padR); if (GRP == 3u || pod || (GRP == 2u && (is(id, M_display) || is(id, M_gloss) || is(id, M_dial)))) { var Nc = select(N0, m.N, GRP == 2u && is(id, M_gloss)); let dial = GRP == 2u && is(id, M_dial);
    if (dial) { let g = i.p - vec3f(-0.3548, 0.944, -0.6085); Nc = normalize(vec3f(g.x * 2.3, 0.150 + g.y * 1.9, 1.0)); } // the cover glass is a gently bowed pane in front of the flat face
    let Rc = reflect(-V, Nc); let f0 = select(0.04, 0.020, GRP == 2u && (dial || is(id, M_display))); let nv = clamp(dot(Nc, V), 0.0, 1.0); let F = (f0 + (1.0 - f0) * pow(1.0 - nv, 5.0)) * select(select(1.0, m.coat, GRP == 3u || is(id, M_gloss)), select(0.55, 0.06, dial), dial || pod); let r = select(select(m.coatR, m.rough, GRP != 3u), select(0.27, 0.16, dial), dial || pod);
    let cc = select(sat((dot(Rc, bn) - (1.0 - 1.7 * ca)) / 0.3) * sat(i.ao.x * 1.5), 0.85, dial); let v1 = window_vis(i.p, Rc, r * r * 1.7 + 0.006) * GLASS * cc;
    var ec = vec3f(0.0); if (v1 > 0.002) { ec = probe(toW(Rc), r); } c = c * (1.0 - F) + F * (select(mix(ec, vec3f(luma(ec)), 0.65), luma(ec) * select(vec3f(1.0), vec3f(1.05, 0.985, 0.90), dial), GRP == 2u && (dial || is(id, M_display))) * v1 * select(4.0, 6.5, pod) + cabin_rad(i.p, Rc) + screen_ref(i.p, Rc, r * r)); if (sh > 0.0) { c += sunE * sh * spec_ggx(Nc, V, L, max(r, 0.05), vec3f(f0)) * select(1.0, 0.20, GRP == 2u && (dial || is(id, M_display))); }
    if (GRP == 2u && (dial || is(id, M_display))) { // light on the cover glass: a very light gloss from the side windows. It follows the light outside as the car turns, is measured against the lit figures and leaves them alone
      let lw = CL.w[1].rgb; let rw = CL.w[2].rgb; let k = smoothstep(0.30, 0.70, luma(rw) / max(luma(lw) + luma(rw), 1e-6)); let gc = mix(lw, rw, k); let hue = mix(gc / max(luma(gc), 1e-6), vec3f(1.0), 0.45);
      let live = clamp(luma(probe(toW(normalize(Rc + vec3f(0.0, 0.25, 0.0))), 0.45)) / max(luma(envSH[0].rgb), 1e-6), 0.35, 1.7);
      let g = mix(gloss(i.p, i.uv, Rc, -1.0, dial), gloss(i.p, i.uv, Rc, 1.0, dial), k); let dark = 4.5 * (1.0 - sat(max(m.emi.r, max(m.emi.g, m.emi.b)) / max(dl(), 1e-6) * 12.0)); /* the film dims what is not lit */ c += hue * (g * live * dl() * dark * select(0.038, 0.004, dial)); } }
  { if (part == P_wheel && GRP != 3u) { let up = sat(dot(N0, vec3f(0.0, 0.80, -0.60)) * 1.3 + 0.35) * smoothstep(0.84, 1.02, i.p.y); c += CL.w[0].rgb * (pow(1.0 - NoV, 2.6) * up * 0.85 * m.spec * (1.2 - m.rough)); } /* the rim stands against the windscreen: a soft edge of sky along its top */ let gl = dash_glow(i.p, N) * 2.2; c += gl * (m.alb * 5.5 + (m.f0 + select(0.0, 0.03, GRP == 3u || is(id, M_gloss))) * (0.10 + 0.75 * pow(1.0 - NoV, 3.0))) * i.ao.x * select(1.0, 0.12, part == P_nSpd || part == P_nRpm) * select(1.0, 0.0, GRP == 2u && (is(id, M_dial) || is(id, M_display) || is(id, M_needle) || is(id, M_gloss))); } // glow of the lit parts
  if (!is(id, M_mirror) && !(GRP == 2u && (is(id, M_dial) || is(id, M_display)))) { // dark cabin, aggressive low sun: soft light keeps deep blacks and readable edges, what the sun reaches burns warm
    let b = max(c - m.emi - cs, vec3f(0.0)); let l = luma(b) / max(luma(envSH[0].rgb), 1e-5); let upw = select(N0.y, 0.35, part != P_static);
    c = b * mix(mix(0.50, 1.12, smoothstep(0.0015, 0.016, l)), 0.92, smoothstep(0.05, 0.40, l)) * mix(0.82, 1.08, smoothstep(-0.35, 0.95, upw)) * mix(0.72, 1.0, CL.sun) + cs * select(vec3f(5.20, 4.45, 3.65), vec3f(3.10, 2.60, 2.12), (GRP == 0u && is(id, M_suede)) || (GRP == 2u && is(id, M_satin))) + m.emi; } // matt black trim stays black in the sun, leather, metal and lacquer may burn
  if (GRP == 2u && is(id, M_satin) && part == P_static) { let q = i.p - MG_C; if (dot(q, q) < 0.0225) { c *= 2.2; } } // frame and housing of the mirror hang in the window: a little lighter than the trim in the dark of the cabin, the grain stays readable
  if (!(GRP == 2u && (is(id, M_dial) || is(id, M_display)))) { c += dash_halo(i.p); }
  var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 1.0 + LIVE + 0.14 * sat(max(m.emi.r, max(m.emi.g, m.emi.b)) * 1.6)); o.vel = ve; return o;
}
fn glyph_col(id: u32, uv: vec2f, part: u32) -> vec4f { let q = vec2u(clamp(uv, vec2f(0.0), vec2f(0.999)) * 8.0); let i = q.x; // colour and how much of it glows
  if (is(id, M_icons)) { return vec4f(tell(i), 0.62); }
  if (i == 5u && q.y == 3u) { return vec4f(0.76, 0.026, 0.015, 0.66); } // hazard switch, red
  return vec4f(AMB, select(0.52, 0.86, part == P_wheel || part == P_padL || part == P_padR)); } // marked as lit for the film (cockpit.js, blend constant), so they keep their strength in any light; more on the wheel, where the lens spreads them
fn glyph(i: VO) -> Out { // printed icons and tell-tales: blended over whatever is under them, so the quad itself never shows
  let fw = max(length(dpdx(i.uv)), length(dpdy(i.uv))) * 1024.0 * frame.fine.x; let sd = (textureSampleGrad(tIcon, sClamp, i.uv, dpdx(i.uv) * 0.45, dpdy(i.uv) * 0.45).r - 0.5) * 28.0; let c = sat((sd + 0.12 * fw) / max(fw, 0.7) + 0.5); let cell = fract(i.uv * 8.0); let rim = sat(min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y)) * 14.0); let halo = sq(sat(1.0 + sd / 8.0)) * (1.0 - c) * rim; // crisp edge from the distance field, soft light round it
  let id = idm(i.id); let g = glyph_col(id, i.uv, i.id >> 8u); let a = c * select(1.0, sat(lamp_of(u32(clamp(i.uv.x, 0.0, 0.999) * 8.0))), is(id, M_icons)); let N = normalize(i.n);
  let sun = frame.sunColor * GLASS * i.ao.w * CL.sun * sat(dot(N, U.sun.xyz)) / PI; let on = select(1.0, sat(lamp_of(u32(clamp(i.uv.x, 0.0, 0.999) * 8.0))), is(id, M_icons)); let lit = g.a * dl(); let col = mix(g.rgb, vec3f(luma(g.rgb)), 0.35) * 0.45 * (i.amb.rgb + sun) + g.rgb * lit; var o: Out; o.color = vec4f(col * a + g.rgb * lit * 0.12 * halo * on, a); o.vel = vec2f(0.0); let q = vec2u(clamp(i.uv, vec2f(0.0), vec2f(0.999)) * 8.0); if (is(id, M_glyph) && q.y == 1u && (q.x == 3u || q.x == 4u)) { o.color = vec4f(0.0, 0.0, 0.0, sat(sd / (max(fw, 0.7) * 1.8) + 0.5) * 0.45); } // MODE and RES pressed into the metal of the wheel: the bar under them a little darker, never lit
  return o;
}
@fragment fn fsGlass(i: VO) -> Out { if (GRP == 6u) { return glyph(i); } // dial glass: anti-glare, a little dust
  let N = normalize(i.n); let V = normalize(U.eye.xyz - i.p); let L = U.sun.xyz; let R = reflect(-V, N); let NoV = clamp(dot(N, V), 0.0, 1.0); let F = 0.016 + 0.98 * pow(1.0 - NoV, 5.0); // anti-reflection coated
  let vis = window_vis(i.p, R, 0.05) * GLASS * sat(i.ao.x * 1.4); var c = F * cabin_rad(i.p, R); if (vis > 0.002) { c += F * vis * probe(toW(R), 0.22); } let sp = noise2(i.uv * 1900.0).x; let dust = 0.0012 + 0.022 * smoothstep(0.975, 1.0, sp);
  c += i.amb.rgb * dust * 0.6; let nl = sat(dot(N, L)); if (nl > 0.0 && i.ao.w > 0.001) { let s = cab_shadow(i.p, N, i.pos.xy) * i.ao.w; c += frame.sunColor * GLASS * s * (dust * (0.35 + 0.65 * nl) / PI + spec_ggx(N, V, L, 0.14, vec3f(0.02))); }
  var o: Out; o.color = vec4f(c, F + dust); o.vel = vec2f(0.0); return o;
}
fn beads(uv: vec2f, fp: f32) -> vec3f { // water beads standing on the lacquer, three sizes: slope of the dome, coverage
  const SZ = array<f32, 3>(0.0036, 0.0074, 0.0165); var o = vec3f(0.0); for (var l = 0; l < 3; l++) { let s = SZ[l]; if (fp > s * 0.72) { continue; }
    let q = uv / s; let c = floor(q); let h = noise2(c + 0.5 + f32(l) * 37.0); let ctr = 0.5 + (h.xy - 0.5) * 0.42; let r = 0.14 + 0.25 * h.z * h.z; let v = q - c - ctr; let d = v * vec2f(1.0 + 0.30 * (h.x - 0.5), 1.0 + 0.30 * (h.y - 0.5)); let e = length(d) / r; let k = step(0.52, h.w) * sat(1.9 - fp / (s * r));
    if (e < 1.0) { let w = clamp(fp / (s * r) * 0.8, 0.06, 0.6); let a = smoothstep(1.0, 1.0 - w, e) * k; o = mix(o, vec3f(d / r * (0.30 + 1.0 * e * e), 1.0), a); } } return o;
}
@fragment fn fsExt(i: VO) -> Out {
  let Rg = reflect(normalize(i.p - U.eye.xyz), normalize(i.n)); let Rgx = Rg + dpdx(Rg); let Rgy = Rg + dpdy(Rg); var ve = car_vel(i.p, i.id >> 8u);
  let dx = dpdx(i.uv) * frame.fine.x; let dy = dpdy(i.uv) * frame.fine.x; let id = idm(i.id); let N0 = normalize(i.n); let T = normalize(i.t.xyz - N0 * dot(N0, i.t.xyz) + vec3f(1e-6)); let B = cross(N0, T) * i.t.w; let V = normalize(U.eye.xyz - i.p); let L = U.sun.xyz;
  var m = material(id, P_ext, i.uv, dx, dy, i.p, N0, T, B, V, i.ao.x, 0.0); let NoV = clamp(dot(m.N, V), 0.02, 1.0); let sunE = frame.sunColor * i.ao.w; let sh = cab_shadow(i.p, N0, i.pos.xy) * smoothstep(-0.02, 0.06, dot(N0, L));
  let ao = sat(i.ao.x); let sv = sat(i.ao.y * 1.15); let R = reflect(-V, m.N); var c = m.alb * i.amb.rgb * m.ao + sunE * sh * select(1.0, 0.36, GRP == 3u || GRP == 0u) * brdf(m.N, V, L, m.alb, m.rough, m.f0);
  if (is(id, M_mirror)) { // door mirror: outside world, with a slice of our own flank on the inner side
    let sx = sign(i.p.x); let n = vec3f(-0.5240 * sx, 0.0199, 0.8515); let Rm = aim(i.p, vec3f(sx * 0.9433, 0.9573, -0.5491), n, vec3f(sx * 0.044, 0.012, 1.0), R, 2.0); let q = vec3f(i.p.x * sx, i.p.yz); let r = vec3f(Rm.x * sx, Rm.yz); var w = rear(i.p, Rm, 0.5);
    let fl = flank(q, r, sx); w = mix(w, fl.rgb, fl.a); if (fl.a < 0.5) { let mc = vec3f(sx * 0.9433, 0.9573, -0.5491); let mt = vec3f(sx * 0.044, 0.012, 1.0); ve = mirror_vel(aim(i.p, mc, n, mt, Rg, 2.0), aim(i.p, mc, n, mt, Rgx, 2.0), aim(i.p, mc, n, mt, Rgy, 2.0), ve); } c = w * vec3f(0.98, 1.05, 1.12); }
  else if (is(id, M_brushed) && abs(i.p.x) > 0.80) { let sx = sign(i.p.x); let Rr = aim(i.p, vec3f(sx * 0.9433, 0.9573, -0.5491), vec3f(-0.5240 * sx, 0.0199, 0.8515), vec3f(sx * 0.044, 0.012, 1.0), reflect(-V, vec3f(-0.5240 * sx, 0.0199, 0.8515)), 2.0); c = rear(i.p, Rr, 1.6) * vec3f(0.72, 0.77, 0.82) + envSH[0].rgb * vec3f(0.030, 0.034, 0.037); } // frosted rim of the mirror glass
  else { c += probe(toW(R), m.rough) * env_brdf(m.f0, m.rough, NoV) * ao * sv; }
  if (m.coat > 0.0) { let bd = beads(i.uv, max(length(dx), length(dy))) * sat(N0.y * 2.0) * smoothstep(0.1, 0.5, frame.wet); let film = (noise2(i.uv * vec2f(60.0, 24.0)).xy - 0.5) * 0.010; let Nc = normalize(N0 + T * (bd.x * 0.8 + film.x) + B * (bd.y * 0.8 + film.y)); let Rc = reflect(-V, Nc); let nv = clamp(dot(Nc, V), 0.0, 1.0); let F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
    let dW = normalize(toW(Rc)); let cr = mix(m.coatR, 0.09, sat(length(dx) * 60.0)); var er = probe(dW, cr); let mh = abs(i.p.x) > 0.70 && i.p.z > -0.80 && i.p.z < -0.30; if (mh && U.lamp2.z > 0.0) { er = mix(er, rear(i.p, Rc, 1.5) * 1.6, smoothstep(0.25, 0.55, Rc.z) * smoothstep(0.55, 0.30, abs(Rc.y) / max(Rc.z, 0.05))); }
    if (N0.y > 0.25) { let q = frame.viewProjNJ * vec4f(dW, 0.0); if (q.w > 0.02) { let uv = q.xy / q.w * vec2f(0.5, -0.5) + 0.5; let e = min(min(uv.x, 1.0 - uv.x) * 7.0, min(uv.y * 9.0, (0.60 - uv.y) * 12.0)); if (e > 0.0) { let sc = scene_at(tScene, uv, 1.6); er = mix(er, sc.rgb, smoothstep(0.0, 1.0, e) * sc.a); } } } // ahead the picture itself is sharper than the belt; both show the same trees, so the change-over is not seen
    er = er / (1.0 + max(luma(er) - 1.0, 0.0) * 0.55); // keep the glare below clipping
    let bl = length(bd.xy); let Lt = normalize(vec2f(dot(L, T), dot(L, B)) + vec2f(1e-4)); let foc = bd.z * sat(-dot(bd.xy, Lt)) * smoothstep(0.25, 0.9, bl) * smoothstep(1.35, 0.95, bl); c += sunE * sh * vec3f(0.050, 0.046, 0.040) * foc; c = c * (1.0 - F) * (1.0 - 0.45 * bd.z * sat(bl - 0.55)) + F * er * select(mix(ao, 1.0, 0.3) * sv * 0.70, 1.5 * mix(sv, 1.0, 0.5), mh) + min(sunE * sh * spec_ggx(Nc, V, L, 0.05, vec3f(0.04)) * 0.6, vec3f(3.0, 2.3, 1.5)); }
  var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 0.25); o.vel = ve; return o;
}
`;
