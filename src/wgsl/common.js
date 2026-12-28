import { SKY_WGSL } from './sky.js';
export const CORE_WGSL = /* wgsl */`
struct Frame {
  viewProj: mat4x4f,        // jittered; camera-relative position -> clip (reversed Z, infinite far)
  viewProjNJ: mat4x4f,      // no jitter
  prevViewProjNJ: mat4x4f,  // previous frame, takes positions relative to the PREVIOUS camera
  invViewProj: mat4x4f,     // inverse of viewProj
  view: mat4x4f,            // rotation only: rel -> view
  carToRel: mat4x4f, prevCarToRel: mat4x4f, relToCar: mat4x4f,
  camPos: vec3f, time: f32,
  camDelta: vec3f, dt: f32, // camPos - previous camPos
  sunDir: vec3f, frameIndex: f32,
  sunColor: vec3f, wet: f32,
  res: vec2f, invRes: vec2f,
  jitter: vec2f, prevJitter: vec2f, // in NDC
  carVel: vec3f, speed: f32,
  camFwd: vec3f, near: f32,
  tanHalf: vec2f, carS: f32, carD: f32,
  carAccel: vec4f,          // x right, y forward (m/s2), z yaw rate, w steering wheel angle
  cascades: array<mat4x4f, 3>, // rel -> shadow clip
  cascadeRadius: vec4f, cascadeTexel: vec4f, // metres; cascadeRadius.w: how bright the head lamps are; cascadeTexel.w = 1 while the rear view for the mirrors is drawn
  cabinShadow: mat4x4f,     // car-local -> cabin shadow clip
  storm: vec4f,             // x rain 0 drizzle .. 1 cloudburst, y depth of the storm 0..1, z lightning now (0 none), w 1 at full detail .. 2.5 for a small picture
  flashDir: vec4f,          // xyz where the lightning is, from the car
  mirTurn: vec4f, mirMove: vec4f, // how the car has turned (quaternion, car axes now -> then) and moved (xyz, car axes then) since the picture in the mirrors was drawn; mirMove.w: 1 there is such a picture
  fine: vec4f,              // x: width of an edge in the cabin against one drawn pixel (1, less when the finished picture is finer), y: size of a pixel of the finished picture against a drawn one, log2, z: 1 where the mountain hides the sun and the sky is blue, w: how much water stands on the road (1 while it rains, less where it is only damp)
};
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sRep: sampler;
@group(0) @binding(2) var sClamp: sampler;
@group(0) @binding(3) var sCmp: sampler_comparison;
@group(0) @binding(4) var sPoint: sampler;
@group(0) @binding(5) var shadowTex: texture_depth_2d_array;
@group(0) @binding(6) var cabinShadowTex: texture_depth_2d;
@group(0) @binding(7) var skyPano: texture_2d<f32>;
@group(0) @binding(8) var envCube: texture_cube<f32>;
@group(0) @binding(9) var fogVol: texture_3d<f32>;
@group(0) @binding(10) var noiseTex: texture_2d<f32>;   // 128x128 rgba white noise, repeat
@group(0) @binding(11) var shadowHTex: texture_2d<f32>; // r: height above which the sun is visible, g: penumbra, b: extinction of the road fog, a: its upper level; torus UV
@group(0) @binding(12) var<uniform> envSH: array<vec4f, 9>;
override CASCADE: u32 = 0u;
const PI = 3.14159265359;
const WORLD = 8192.0;
fn sq(x: f32) -> f32 { return x * x; }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// one broken pixel (not a number, infinite) would grow into blocks in the smaller copies of the picture that wet asphalt and glow read: looked for in the bits, because the compiler may assume that it never happens
fn clean(c: vec4f) -> vec4f { let b = (bitcast<vec4u>(c) & vec4u(0x7f800000u)) == vec4u(0x7f800000u); return select(clamp(c, vec4f(-8.0), vec4f(30000.0)), vec4f(0.0), b); }
fn hash12(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash22(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); } // interleaved gradient noise
fn ign_t(p: vec2f) -> f32 { return ign(p + 5.588238 * (frame.frameIndex % 64.0)); }
fn clip_of(rel: vec3f) -> vec4f { return frame.viewProj * vec4f(rel, 1.0); }
fn shadow_clip(rel: vec3f) -> vec4f { return frame.cascades[CASCADE] * vec4f(rel, 1.0); }
fn velocity_of(rel: vec3f, prevRel: vec3f) -> vec2f { // uv units, current - previous; call in the fragment stage
  let a = frame.viewProjNJ * vec4f(rel, 1.0); let b = frame.prevViewProjNJ * vec4f(prevRel, 1.0);
  return (a.xy / a.w - b.xy / b.w) * vec2f(0.5, -0.5);
}
fn rel_from_depth(uv: vec2f, depth: f32) -> vec3f { let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0); return h.xyz / h.w; }
fn dir_from_uv(uv: vec2f) -> vec3f { let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0); return normalize(h.xyz / h.w); }
fn terrain_sun(rel: vec3f) -> f32 {
  let w = rel + frame.camPos;
  let h = textureSampleLevel(shadowHTex, sRep, w.xz / WORLD, 0.0); let pw = max(h.g, 0.5); // g: penumbra half height, grows with blocker distance
  let open = smoothstep(-pw, pw, w.y - h.r); return max(open, frame.flashDir.w * (1.0 - smoothstep(180.0, 700.0, length(rel)))) * fog_sun(h.ba, w.y) * storm_sun(rel); // b, a: fog stretches along the road (extinction, upper level); then the shadow of the storm cloud
}
fn cascade_pcf(rel: vec3f, N: vec3f, c: u32, spread: f32, rot: f32) -> f32 {
  let NoL = sat(dot(N, frame.sunDir));
  let p = rel + N * frame.cascadeTexel[c] * (1.0 + 2.5 * (1.0 - NoL));
  let s = frame.cascades[c] * vec4f(p, 1.0);
  let uv = s.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  var sum = 0.0;
  for (var i = 0u; i < 10u; i++) {
    let r = sqrt((f32(i) + 0.5) / 10.0) * spread; let a = f32(i) * 2.39996 + rot;
    sum += textureSampleCompareLevel(shadowTex, sCmp, uv + vec2f(cos(a), sin(a)) * r / 2048.0, c, min(s.z, 0.9995) - 0.0002);
  }
  return sum / 10.0;
}
// Contact-hardening sun shadow: a few blocker taps find how far the caster is, the filter then widens with that
// distance like the real 0.53 deg sun. Bias grows with the filter radius, so low sun on flat asphalt neither acnes nor detaches.
fn cascade_pcss(s0: vec3f, NoL: f32, c: u32, rot: f32) -> f32 {
  let m = frame.cascades[c]; let range = 1.0 / length(vec3f(m[0].z, m[1].z, m[2].z)); // metres per unit depth
  let dim = f32(textureDimensions(shadowTex).x); let w2uv = 0.5 / frame.cascadeRadius[c]; let texel = 1.0 / (dim * w2uv); // metres
  let uv = s0.xy * vec2f(0.5, -0.5) + 0.5; let slope = min(sqrt(1.0 - NoL * NoL) / max(NoL, 0.02), 6.5); let b0 = 0.03 + texel * 1.2;
  let sr = max(0.34, texel * 1.6); var zb = 0.0; var n = 0.0;
  for (var i = 0u; i < 6u; i++) { let q = (f32(i) + 0.35) / 6.0; let r = q * sr; let a = f32(i) * 2.39996 + rot;
    let z = textureLoad(shadowTex, vec2i(clamp(uv + vec2f(cos(a), sin(a)) * r * w2uv, vec2f(0.0), vec2f(0.9999)) * dim), c, 0);
    if (z < s0.z - (b0 + r * slope) / range) { zb += z; n += 1.0; } }
  if (n < 0.5) { return 1.0; }
  let pen = clamp((s0.z - zb / n) * range * 0.0075, texel * 1.3, sr); var sum = 0.0;
  for (var i = 0u; i < 12u; i++) { let r = sqrt((f32(i) + 0.5) / 12.0) * pen; let a = f32(i) * 2.39996 + rot;
    sum += textureSampleCompareLevel(shadowTex, sCmp, uv + vec2f(cos(a), sin(a)) * r * w2uv, c, s0.z - (b0 + r * slope) / range); }
  return sum / 12.0;
}
fn sun_shadow_at(rel: vec3f, N: vec3f, px: vec2f) -> f32 {
  let t = terrain_sun(rel); if (t <= 0.0) { return 0.0; }
  let k = ign_t(px); let NoL = sat(dot(N, frame.sunDir)); let lim = 0.97 - 0.10 * k; // dithered hand-over between cascades
  for (var c = 0u; c < 3u; c++) {
    let p = rel + N * frame.cascadeTexel[c] * (1.0 + 2.0 * (1.0 - NoL)); var s = (frame.cascades[c] * vec4f(p, 1.0)).xyz; let m = max(abs(s.x), abs(s.y));
    if (m < lim && (s.z < 0.98 || c == 2u)) { s.z = min(s.z, 0.9995); /* what lies behind the depth of a map is not in its shade: land far away from the sun was cut off dark there, along an edge that ran with the car */ let v = cascade_pcss(s, NoL, c, k * 6.2831853); return t * select(v, mix(v, 1.0, smoothstep(0.72, 0.87, m)), c == 2u); }
  }
  return t;
}
fn sun_shadow(rel: vec3f, N: vec3f) -> f32 { let c = clip_of(rel); return sun_shadow_at(rel, N, (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * frame.res); }
fn cockpit_shadow(p0: vec3f, N: vec3f) -> f32 {
  let s = frame.cabinShadow * vec4f(p0 + N * 0.004, 1.0);
  let uv = s.xy * vec2f(0.5, -0.5) + 0.5; var sum = 0.0;
  let rot = ign_t(uv * 2048.0) * 6.2831853;
  for (var i = 0u; i < 12u; i++) {
    let r = sqrt((f32(i) + 0.5) / 12.0) * 2.4; let a = f32(i) * 2.39996 + rot;
    sum += textureSampleCompareLevel(cabinShadowTex, sCmp, uv + vec2f(cos(a), sin(a)) * r / 2048.0, s.z - 0.0008);
  }
  return sum / 12.0;
}
fn D_GGX(NoH: f32, a: f32) -> f32 { let a2 = a * a; let d = (NoH * a2 - NoH) * NoH + 1.0; return a2 / (PI * d * d + 1e-7); }
fn V_Smith(NoV: f32, NoL: f32, a: f32) -> f32 { let a2 = a * a; return 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2) + 1e-5); }
fn F_Schlick(f0: vec3f, VoH: f32) -> vec3f { return f0 + (max(vec3f(sat(50.0 * f0.g)), f0) - f0) * pow(1.0 - VoH, 5.0); }
fn spec_ggx(N: vec3f, V: vec3f, L: vec3f, rough: f32, f0: vec3f) -> vec3f { // includes NdotL
  let H = normalize(V + L); let a = max(rough * rough, 0.002); let NoL = sat(dot(N, L)); let NoV = abs(dot(N, V)) + 1e-4;
  return D_GGX(sat(dot(N, H)), a) * V_Smith(NoV, NoL, a) * F_Schlick(f0, sat(dot(V, H))) * NoL;
}
fn brdf(N: vec3f, V: vec3f, L: vec3f, albedo: vec3f, rough: f32, f0: vec3f) -> vec3f { // includes NdotL
  let NoL = sat(dot(N, L)); if (NoL <= 0.0) { return vec3f(0.0); }
  return spec_ggx(N, V, L, rough, f0) + albedo / PI * NoL * (1.0 - F_Schlick(f0, sat(dot(V, normalize(V + L)))));
}
// The exterior copy is empty (alpha 0) where the cabin hides it. rgb is alpha-normalised, a = how much of the footprint is valid.
fn scene_at(t: texture_2d<f32>, uv: vec2f, l: f32) -> vec4f { let c = textureSampleLevel(t, sClamp, uv, l); return vec4f(c.rgb / max(c.a, 0.02), smoothstep(0.02, 0.25, c.a)); }
struct Out { @location(0) color: vec4f, @location(1) vel: vec2f };
struct Surface { rel: vec3f, N: vec3f, albedo: vec3f, rough: f32, f0: vec3f, ao: f32, trans: vec3f }; // trans: transmitted sun tint (leaves, grass), 0 if none
`;
export const SHADE_WGSL = /* wgsl */`
// what part of the finished colour is skylight on a matt surface: the light pass (gi.js) takes its shadow away from and adds its bounce to that part only. Travels in alpha up to there.
var<private> gAmb: vec3f = vec3f(0.0);
fn amb_out(c: vec3f) -> vec4f { return vec4f(c, clamp(luma(gAmb) * gT / max(luma(c), 1e-5), 0.02, 1.0)); }
// Low beam: a flat fan of warm light with a sharp upper edge that climbs towards the kerb. N: normal, back: share thrown straight back (paint and signs with glass beads)
fn head_light(rel: vec3f, N: vec3f, back: f32) -> vec3f {
  let k = frame.cascadeRadius.w; if (k <= 0.0) { return vec3f(0.0); } let c = (frame.relToCar * vec4f(rel, 1.0)).xyz; let z = -c.z - 1.9; if (z < 0.3 || z > 120.0) { return vec3f(0.0); }
  let a = c.x / z; if (abs(a) > 1.6) { return vec3f(0.0); } let b = (c.y - 0.64) / z; let cut = 0.002 + 0.055 * smoothstep(0.03, 0.24, a); let v = smoothstep(cut + 0.014, cut - 0.016, b);
  let beam = exp(-sq(a / 0.46)) * (v * (0.30 + 0.70 * exp(min(b - cut, 0.0) * 8.0)) + 0.045 * exp(-sq(b / 0.22))) * smoothstep(0.3, 2.2, z);
  let n = (frame.relToCar * vec4f(N, 0.0)).xyz; let l = normalize(vec3f(clamp(c.x, -0.7, 0.7), 0.64, -1.9) - c); let face = sat(dot(n, l) * 0.78 + 0.22) + back;
  return vec3f(1.0, 0.885, 0.70) * (k * 19.0 * beam * face / (1.0 + 0.026 * z * z)); }
fn dusk_here() -> f32 { return 1.0 - 0.13 * smoothstep(5780.0, 5980.0, frame.carS) * (1.0 - smoothstep(6760.0, 6980.0, frame.carS)); } // the green side valley lies deeper in the shade than the rest
var<private> gSh: f32 = 1.0; // what the trees leave of the sun where no shadow map reaches
fn shade_nofog(P: Surface) -> vec3f {
  let V = normalize(-P.rel); let L = frame.sunDir; let sh = sun_shadow(P.rel, P.N) * gSh;
  var c = brdf(P.N, V, L, P.albedo, P.rough, P.f0) * frame.sunColor * sh;
  if (P.trans.g > 0.0) { // light that has passed through blades and moss: it glows against the sun, and it runs a little way round the edge into the shade; both in the colour of the plant, warmer
    let ndl = dot(P.N, L); let fw = sat(dot(-V, L)); let f2 = fw * fw; let w = sat((ndl + 0.5) / 1.5); c += P.trans * vec3f(1.34, 1.14, 0.42) * ((0.10 + 0.45 * f2 + 1.7 * f2 * f2 * fw) * sat(0.62 - 0.42 * ndl) + 1.2 * max(w * w - sat(ndl), 0.0)) * frame.sunColor * (sh / PI); }
  let NoV = sat(dot(P.N, V)); let R = reflect(-V, P.N);
  gAmb = (P.albedo * P.ao + P.trans * 0.06) * env_diffuse(P.N); c += gAmb; c += P.albedo * head_light(P.rel, P.N, 1.3 * smoothstep(0.30, 0.55, luma(P.albedo))) * (0.4 + 0.6 * P.ao); // white things by the road are made to shine back
  let so = sat(pow(NoV + P.ao, exp2(-16.0 * P.rough - 1.0)) - 1.0 + P.ao);
  c += env_specular(R, P.rough) * env_brdf(P.f0, P.rough, NoV) * so;
  let k = dusk_here(); gAmb *= k; return c * k;
}
fn shade(P: Surface) -> vec3f { return apply_fog(shade_nofog(P), P.rel); }
`;
export const COMMON = CORE_WGSL + SKY_WGSL + SHADE_WGSL;
