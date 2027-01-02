// Sky / environment / fog. SKY_WGSL is the public shader interface (part of COMMON); the other exports are the private
// generators used by src/sky.js (atmosphere LUTs, cloud noise, cloud panorama, froxel fog, environment prefilter).

import { CAPS } from '../crest.js';
const f1 = v => v.toFixed(1);
// Panorama mapping: azimuth relative to the sun (3x denser towards it), elevation -3..90 deg (denser at the horizon).
export const PANO_WGSL = /* wgsl */`
const SKY_EL0 = -0.0523599; const SKY_A = 0.35; const SKY_K = 0.5; const SUN_AZ = vec2f(0.207953, -0.978139);
fn pano_uv(d: vec3f) -> vec2f {
  let t = atan2(d.z * SUN_AZ.x - d.x * SUN_AZ.y, d.x * SUN_AZ.x + d.z * SUN_AZ.y + 1e-7) / 3.14159265;
  let x = clamp((asin(clamp(d.y, -1.0, 1.0)) - SKY_EL0) / (1.5707963 - SKY_EL0), 0.0, 1.0);
  return vec2f(0.5 + 0.5 * t * (1.0 + SKY_K * (1.0 - abs(t))), (sqrt(SKY_A * SKY_A + 4.0 * (1.0 - SKY_A) * x) - SKY_A) / (2.0 * (1.0 - SKY_A)));
}
fn pano_dir(uv: vec2f) -> vec3f {
  let g = clamp(uv.x * 2.0 - 1.0, -1.0, 1.0); let b = 1.0 + SKY_K;
  let t = sign(g) * (b - sqrt(b * b - 4.0 * SKY_K * abs(g))) / (2.0 * SKY_K);
  let el = SKY_EL0 + (1.5707963 - SKY_EL0) * uv.y * (SKY_A + (1.0 - SKY_A) * uv.y);
  let f = cos(t * 3.14159265); let r = sin(t * 3.14159265);
  return vec3f((f * SUN_AZ.x - r * SUN_AZ.y) * cos(el), sin(el), (f * SUN_AZ.y + r * SUN_AZ.x) * cos(el));
}
`;

export const SKY_WGSL = PANO_WGSL + /* wgsl */`
const FOG_N = 6.0; const FOG_LR = 11.0; // froxel slices: distance = FOG_N * 2^(FOG_LR * w), 6 m .. 12.3 km
fn sky_fallback(dir: vec3f) -> vec3f { // only while the sky module is absent
  let h = clamp(dir.y, 0.0, 1.0); let s = max(dot(dir, frame.sunDir), 0.0);
  return mix(mix(vec3f(0.42, 0.34, 0.42), vec3f(1.9, 0.85, 0.30), pow(s, 3.0)), vec3f(0.10, 0.17, 0.34), pow(h, 0.45)) + vec3f(3.0, 1.5, 0.5) * pow(s, 60.0);
}
fn env_ok() -> bool { return envSH[0].w > 0.5; }
fn ground_radiance() -> vec3f { return vec3f(envSH[1].w, envSH[2].w, envSH[3].w); }
// ---- fog stretches along the road (src/sky.js, FOG_ROAD). envSH[4].w: optical depth straight up from the eye, 0 in clear air.
// Amount of fog above a point that lies x upper edges below the top; the density eases in over one edge.
fn fog_above(x: f32) -> f32 { return select(x - 0.5, x * x * x * (1.0 - 0.5 * x), x < 1.0) * step(0.0, x); }
fn fog_sun(f: vec2f, y: f32) -> f32 { if (f.x < 1e-5 || y > f.y) { return 1.0; } return exp(-0.6 * f.x * 10.0 * fog_above((f.y - y) / 10.0) / 0.1564); } // 0.6: light bent by a few degrees still draws a soft shadow
fn fog_hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return 0.0795775 * (1.0 - g * g) / (k * sqrt(k)); }
// Sunlight leaving towards the eye below an optical depth t (measured along the sun ray), c = cos(view, sun): droplets throw light
// forward, so the first order is a hot glow round the sun, the later ones are wide, soft and reach deep.
// Every further order mixes more paths and turns paler.
fn fog_glow(c: f32, t: f32) -> vec3f { let E = frame.sunColor; let g = vec3f(luma(E));
  return E * ((0.80 * fog_hg(c, 0.84) + 0.20 * fog_hg(c, 0.10)) * exp(-t)) + mix(g, E, 0.82) * (1.30 * fog_hg(c, 0.62) * exp(-0.30 * t)) + mix(g, E, 0.15) * (0.55 * fog_hg(c, 0.25) * exp(-0.11 * t)); }
// Skylight in the fog below an optical depth t straight up: droplets pass it on forward too, so it stays warm towards the sunset and cold behind.
fn fog_sky(dir: vec3f, t: f32) -> vec3f { return mix(env_sh(vec3f(0.0, 1.0, 0.0)), env_sh(normalize(dir + vec3f(0.0, 0.55, 0.0))), 0.65) * (0.66 + 0.55 * exp(-0.65 * t)) * (0.86 + 0.14 * dir.y) * vec3f(0.80, 0.99, 1.28); }
// ---- the storm (src/weather.js: where; src/sky.js writes the numbers). The cloud deck is a band across the sun's azimuth: envSH[5].w and [6].w are
// its near and far edge in km from the eye (+ towards the sun), [7].w how much of it there is (0: no storm anywhere), [8].w its base above the eye in km.
fn deck_u(p: vec2f) -> f32 { let v = dot(p, vec2f(-SUN_AZ.y, SUN_AZ.x)); return dot(p, SUN_AZ) + 0.75 * (sqrt(v * v + 1.0) - 1.0); } // the front is bowed: it comes and opens from the sun's side and closes round the viewer
fn deck_band(u: f32, soft: f32) -> f32 { return smoothstep(envSH[5].w - soft, envSH[5].w + soft, u) * (1.0 - smoothstep(envSH[6].w - soft, envSH[6].w + soft, u)) * envSH[7].w; }
fn storm_sun(rel: vec3f) -> f32 { // sunlight that gets past the deck to a point: its shadow lies 3.8 km away from the sun, so the far ridges light up first when the storm ends
  if (envSH[7].w <= 0.0) { return 1.0; } let w = (rel.xz + frame.camPos.xz) * 0.00076699; // 2 pi / 8192: ragged edge, seamless on the torus
  let u = deck_u(rel.xz * 0.001 + SUN_AZ * (envSH[8].w - rel.y * 0.001) * 6.3138) + 0.16 * (sin(w.x * 5.0 + 1.3 * sin(w.y * 3.0)) + sin(w.y * 7.0 + 1.7 * sin(w.x * 4.0)));
  return 1.0 - deck_band(u, 0.55); }
// Skylight at a point as a multiple of the skylight at the eye: under the deck it is about a quarter of that outside. So the storm is a dark wall seen from outside, and the open land beyond it is bright seen from inside.
fn storm_sky(rel: vec3f) -> f32 { if (envSH[7].w <= 0.0) { return 1.0; } return (1.0 - 0.72 * deck_band(deck_u(rel.xz * 0.001) + 0.5, 1.4)) / (1.0 - 0.72 * deck_band(0.5, 1.4)); }
const FLASH_C = vec3f(0.70, 0.83, 1.12);
// Lightning: radiance of the cloud it lights up. spread 0: as a mirror sees it, 1: on a matt surface (irradiance / pi, brighter on the side of the strike).
fn flash_env(d: vec3f, spread: f32) -> vec3f { let f = frame.storm.z; if (f <= 0.0) { return vec3f(0.0); }
  let c = dot(d, frame.flashDir.xyz); let k = mix(22.0, 1.3, sat(spread)); return FLASH_C * f * (mix(2.2, 0.38, sat(spread)) * exp(-k * (1.0 - c)) + 0.055 * smoothstep(-0.6, 0.5, d.y)); }
// Fog and rain lit by lightning. Not part of the volume, which is averaged over an eighth of a second and would swallow the flash; the drifts in the fog keep their shape.
fn fog_flash(f: vec4f, dir: vec3f) -> vec4f { if (frame.storm.z <= 0.0) { return f; } let o = 1.0 - f.a; let body = clamp(luma(f.rgb) / max(o * luma(env_sh(vec3f(0.0, 1.0, 0.0))), 1e-4), 0.35, 1.9); return vec4f(f.rgb + flash_env(dir, 0.40) * o * body * 0.34, f.a); }
fn fog_env(clear: vec3f, dir: vec3f, spread: f32) -> vec3f { // what the sky looks like from inside the fog; spread 0 mirror .. 1 matt
  let t = envSH[4].w; if (t < 0.01) { return clear; }
  let h = textureSampleLevel(shadowHTex, sRep, frame.camPos.xz / WORLD, 0.0).rg; let lit = smoothstep(-max(h.g, 0.5), max(h.g, 0.5), frame.camPos.y - h.r) * storm_sun(vec3f(0.0));
  let a = exp(-min(t / (max(dir.y, 0.0) + 0.05 + 0.35 * spread), 30.0)); let c = dot(dir, frame.sunDir) * (1.0 - 0.45 * spread);
  let S = fog_glow(c, t / 0.1564) * lit + fog_sky(dir, t);
  return clear * a + S * (1.0 - a);
}
// Sky + clouds without the sun disc. Below the horizon it fades to a dim ground colour.
fn sky_clean(dir: vec3f) -> vec3f {
  if (!env_ok()) { return sky_fallback(dir); }
  let s = textureSampleLevel(skyPano, sRep, clamp(pano_uv(dir), vec2f(-1.0, 0.004), vec2f(2.0, 0.996)), 0.0).rgb;
  return mix(s, ground_radiance(), smoothstep(-0.03, -0.22, dir.y));
}
fn sky_radiance(dir: vec3f) -> vec3f { return fog_env(sky_clean(dir), dir, 0.0) + flash_env(dir, 0.0); }
// Cloud (and fog) transmittance in a direction (1 = clear)
fn sky_clear(dir: vec3f) -> f32 { return textureSampleLevel(skyPano, sRep, clamp(pano_uv(dir), vec2f(-1.0, 0.004), vec2f(2.0, 0.996)), 0.0).a * exp(-min(0.5 * envSH[4].w / max(dir.y, 0.05), 20.0)); }
fn env_sh(N: vec3f) -> vec3f { // irradiance / pi in clear air
  if (!env_ok()) { return mix(vec3f(0.10, 0.08, 0.07), mix(vec3f(0.24, 0.27, 0.40), vec3f(0.62, 0.42, 0.33), max(dot(N, frame.sunDir), 0.0)), N.y * 0.5 + 0.5); }
  return max(envSH[0].rgb + envSH[1].rgb * N.y + envSH[2].rgb * N.z + envSH[3].rgb * N.x + envSH[4].rgb * (N.x * N.y) + envSH[5].rgb * (N.y * N.z)
    + envSH[6].rgb * (3.0 * N.z * N.z - 1.0) + envSH[7].rgb * (N.x * N.z) + envSH[8].rgb * (N.x * N.x - N.y * N.y), vec3f(0.002));
}
fn env_diffuse(N: vec3f) -> vec3f { return fog_env(env_sh(N), N, 1.0) + flash_env(N, 1.0); } // irradiance / pi
fn env_specular(R: vec3f, rough: f32) -> vec3f {
  if (!env_ok()) { return mix(sky_fallback(vec3f(R.x, max(R.y, 0.01), R.z)), env_diffuse(R), rough * rough); }
  var c = textureSampleLevel(envCube, sClamp, R, rough * f32(textureNumLevels(envCube) - 1u)).rgb;
  if (rough < 0.16) { c = mix(sky_clean(R), c, smoothstep(0.04, 0.16, rough)); }
  return fog_env(c, R, rough) + flash_env(R, rough);
}
fn env_brdf(f0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1; let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw; return f0 * ab.x + ab.y;
}
// The fog volume holds two views: the road ahead, and below it (FOG_RV cells) the small rear view for the mirrors.
const FOG_RV = vec2f(48.0, 24.0); const FOG_RT = vec2f(0.33, 0.17); // cells and tangents of the half angles of the rear view
fn fog_uv(uv: vec2f, dim: vec2f, rear: bool) -> vec2f { let f = vec2f(dim.x, dim.y - FOG_RV.y); if (rear) { return (vec2f(0.0, f.y) + clamp(uv * FOG_RV, vec2f(0.5), FOG_RV - 0.5)) / dim; } return vec2f(uv.x, clamp(uv.y * f.y, 0.5, f.y - 0.5) / dim.y); }
// Fog between the eye and rel: rgb = in-scattered light, a = transmittance. Froxels reach 12 km, i.e. the whole visible landscape.
fn fog_at(rel: vec3f) -> vec4f {
  let d = length(rel);
  if (!env_ok()) { let t = exp(-d * 0.00022); let k = rel / max(d, 1e-3); return vec4f(sky_fallback(normalize(vec3f(k.x, max(k.y, 0.02), k.z))) * (1.0 - t), t); }
  let rear = frame.cascadeTexel.w > 0.5; let p = (frame.view * vec4f(rel, 0.0)).xyz; let iz = 1.0 / max(-p.z, 0.15 * d + 1e-4);
  let uv = vec2f(p.x, -p.y) * iz / select(frame.tanHalf, FOG_RT, rear) * 0.5 + 0.5; let dim = vec3f(textureDimensions(fogVol));
  let n = dim.z; let w = log2(max(d, 1e-3) / FOG_N) / FOG_LR * n;
  let f = textureSampleLevel(fogVol, sClamp, vec3f(fog_uv(uv, dim.xy, rear), (max(w, 1.0) - 0.5) / n), 0.0);
  if (rear && f.g <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); } // not filled yet
  return fog_flash(mix(vec4f(0.0, 0.0, 0.0, 1.0), f, sat(d / (FOG_N * exp2(FOG_LR / n)))), rel / max(d, 1e-3));
}
var<private> gT: f32 = 1.0; // transmittance of the last apply_fog
var<private> gFog: vec4f = vec4f(0.0, 0.0, 0.0, -1.0); // fog already read for this pixel (a below 0: not yet)
// A summit in cloud (src/crest.js). It is not hidden by a volume but goes out on its own surface: everything that stands up there, rock, grass and tree, takes the colour of the sky behind it, the more the higher it is.
// So there is nothing coarse, nothing that depends on the camera or the frame, and no edge: the border runs over the land in tongues of 400 and 120 m that drift slowly.
const CAP = array<vec4f, ${CAPS.length}>(${CAPS.map(([x, z, r, , deep, top]) => `vec4f(${f1(x)}, ${f1(z)}, ${f1(r)}, ${f1(top - deep)})`).join(', ')}); // x, z, reach, height where the cloud begins
fn cap_n(p: vec2f) -> f32 { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * f * (f * (f * 6.0 - 15.0) + 10.0) + 0.5) / 128.0, 0.0).r - 0.5; }
fn cap_at(w: vec3f) -> f32 { var h = -1.0e3; for (var i = 0; i < ${CAPS.length}; i++) { let c = CAP[i]; var q = w.xz - c.xy; q -= WORLD * round(q / WORLD); let r = length(q) / c.z; if (r < 1.0) { h = max(h, w.y - c.w - 190.0 * smoothstep(0.45, 1.0, r)); } } // towards its rim the cloud lies higher
  if (h < -95.0) { return 0.0; } let t = frame.time * 0.004; let n = cap_n(vec2f(w.x / 420.0 + t, w.y / 260.0)) + cap_n(vec2f(w.z / 420.0 - t + 31.0, w.y / 260.0 + 9.0)) + 0.55 * (cap_n(vec2f(w.x / 130.0 + 2.0 * t, w.y / 85.0 + 17.0)) + cap_n(vec2f(w.z / 130.0 + 53.0, w.y / 85.0 - t)));
  return smoothstep(-0.10, 1.0, h / 105.0 + 0.42 + n * 0.62); }
fn cap_mix(color: vec3f, rel: vec3f) -> vec3f { let d2 = dot(rel, rel); if (d2 < 90000.0 || rel.y + frame.camPos.y < 340.0 || !env_ok()) { return color; } let k = cap_at(rel + frame.camPos) * smoothstep(300.0, 520.0, sqrt(d2)); if (k <= 0.0) { return color; }
  let dir = rel * inverseSqrt(d2); let l = f32(textureNumLevels(envCube) - 1u); let sky = textureSampleLevel(envCube, sClamp, normalize(vec3f(dir.x, max(dir.y, 0.0) + 0.05, dir.z)), 0.34 * l).rgb; return mix(color, mix(vec3f(luma(sky)) * vec3f(0.98, 1.0, 1.03), sky, 0.70) * CAPL, k); }
override CAPL: f32 = 0.97;
fn apply_fog(color: vec3f, rel: vec3f) -> vec3f { var f = gFog; if (f.a < 0.0) { f = fog_at(rel); } gT = f.a; return cap_mix(color, rel) * f.a + f.rgb; }
`;

/* ------------------------------------------------------------------ atmosphere (km) */
export const ATMO_WGSL = PANO_WGSL + /* wgsl */`
const PI = 3.14159265; const RG = 6360.0; const RT = 6460.0; const CAM_H = 0.85;
const SUN = vec3f(0.2054, 0.1564, -0.9661);
const SUNP = vec3f(0.207953 * 0.997801, 0.066274, -0.978139 * 0.997801); // sun as the air sees it: 3.8 deg, about half an hour before sunset
const E0 = vec3f(27.0, 25.0, 25.0);
const BR = vec3f(5.802e-3, 13.558e-3, 33.1e-3); const BM = 7.5e-3; const BO = vec3f(0.650e-3, 1.881e-3, 0.085e-3) * 1.4;
struct Med { r: vec3f, m: f32, ext: vec3f };
fn medium(h: f32) -> Med { var o: Med; let hr = exp(-h / 8.0); let hm = exp(-h / 1.25) + 0.045 * exp(-h / 9.0); let oz = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  o.r = BR * hr; o.m = BM * hm; o.ext = o.r + vec3f(o.m * 1.09) + BO * oz; return o; }
fn trans_uv(h: f32, mu: f32) -> vec2f { let r = RG + max(h, 0.0); let H = sqrt(RT * RT - RG * RG); let rho = sqrt(max(r * r - RG * RG, 0.0));
  let d = max(0.0, -r * mu + sqrt(max(r * r * (mu * mu - 1.0) + RT * RT, 0.0))); let a = RT - r; return vec2f((d - a) / (rho + H - a), rho / H); }
fn phase_r(c: f32) -> f32 { return 0.0596831 * (1.0 + c * c); }
fn hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return 0.0795775 * (1.0 - g * g) / (k * sqrt(k)); }
fn phase_m(c: f32) -> f32 { return 0.72 * hg(c, 0.76) + 0.2 * hg(c, 0.93) + 0.08 * hg(c, -0.1); }
`;
const LUTS = /* wgsl */`
@group(0) @binding(0) var sL: sampler;
@group(0) @binding(1) var tLut: texture_2d<f32>;
@group(0) @binding(2) var mLut: texture_2d<f32>;
fn T_sun(h: f32, mu: f32) -> vec3f { let mh = -sqrt(max(1.0 - sq0(RG / (RG + max(h, 0.0))), 0.0));
  return textureSampleLevel(tLut, sL, trans_uv(h, max(mu, mh)), 0.0).rgb * smoothstep(-0.012, 0.006, mu - mh); }
fn sq0(x: f32) -> f32 { return x * x; }
fn MS(h: f32, mu: f32) -> vec3f { return textureSampleLevel(mLut, sL, vec2f(mu * 0.5 + 0.5, clamp(h / 100.0, 0.0, 1.0)), 0.0).rgb; }
struct Atm { L: vec3f, T: vec3f };
fn atmosphere(dir0: vec3f, tmax: f32, n: i32) -> Atm {
  let dir = normalize(vec3f(dir0.x, max(dir0.y, 0.004), dir0.z)); let r0 = RG + CAM_H; let c = dot(dir, SUN);
  let top = -r0 * dir.y + sqrt(r0 * r0 * (dir.y * dir.y - 1.0) + RT * RT); let te = min(top, tmax);
  let pr = phase_r(c); let pm = phase_m(c);
  var o: Atm; o.L = vec3f(0.0); o.T = vec3f(1.0); var t0 = 0.0;
  for (var i = 0; i < n; i++) { let f = f32(i + 1) / f32(n); let t1 = te * f * f; let t = mix(t0, t1, 0.5); let dt = t1 - t0; t0 = t1;
    let p = vec3f(0.0, r0, 0.0) + dir * t; let r = length(p); let h = r - RG; let mu = dot(p, SUNP) / r; let m = medium(h);
    let S = E0 * (T_sun(h, mu) * (m.r * pr + m.m * pm) + MS(h, mu + 0.03) * (m.r + m.m)); let tr = exp(-m.ext * dt);
    o.L += o.T * S * (1.0 - tr) / m.ext; o.T *= tr; }
  // rain-washed evening air: gold at the sun, peach to rose along the horizon on its side, grey-blue above and behind
  let deep = smoothstep(0.06, 0.60, dir.y); let glow = pow(max(c, 0.0), 6.0);
  o.L = mix(vec3f(dot(o.L, vec3f(0.25, 0.60, 0.15))), o.L, mix(mix(0.90, 0.58, deep), 0.66, glow)) * (1.0 + 0.20 * glow) * mix(mix(vec3f(0.97, 1.0, 1.02), vec3f(0.90, 0.99, 0.98), deep), vec3f(1.04, 0.98, 0.86), glow);
  o.L *= mix(vec3f(1.0), vec3f(1.14, 0.93, 0.76), exp(-sq0((dir.y - 0.03) / 0.14)) * smoothstep(-0.1, 0.9, c) * (1.0 - glow * 0.5));
  o.L.g = max(o.L.g, mix(0.455, 0.488, smoothstep(0.08, 0.30, dir.y)) * (o.L.r + o.L.b)); // gold turns to blue through grey, never through violet
  return o;
}
`;
export const TRANS_CS = ATMO_WGSL + /* wgsl */`
@group(0) @binding(0) var o: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let s = vec2f(textureDimensions(o)); let uv = vec2f(id.xy) / (s - 1.0);
  let H = sqrt(RT * RT - RG * RG); let rho = H * uv.y; let r = sqrt(rho * rho + RG * RG); let a = RT - r; let d = a + uv.x * (rho + H - a);
  let mu = select((H * H - rho * rho - d * d) / (2.0 * r * d), 1.0, d < 1e-4); var od = vec3f(0.0); let dt = d / 60.0;
  for (var i = 0; i < 60; i++) { let t = (f32(i) + 0.5) * dt; od += medium(sqrt(r * r + t * t + 2.0 * r * mu * t) - RG).ext * dt; }
  textureStore(o, id.xy, vec4f(exp(-od), 1.0)); }
`;
export const MS_CS = ATMO_WGSL + LUTS + /* wgsl */`
@group(1) @binding(0) var o: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let uv = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)); let mus = uv.x * 2.0 - 1.0; let h0 = max(uv.y * 100.0, 0.01); let r0 = RG + h0;
  let sun = vec3f(sqrt(1.0 - mus * mus), mus, 0.0); var L2 = vec3f(0.0); var F = vec3f(0.0);
  for (var k = 0; k < 64; k++) { let z = 1.0 - (f32(k) + 0.5) / 32.0; let a = f32(k) * 2.399963; let q = sqrt(1.0 - z * z); let d = vec3f(cos(a) * q, z, sin(a) * q);
    let b = r0 * d.y; let dg = b * b - r0 * r0 + RG * RG; let hit = d.y < 0.0 && dg > 0.0; let te = select(-b + sqrt(b * b - r0 * r0 + RT * RT), -b - sqrt(max(dg, 0.0)), hit);
    var T = vec3f(1.0); let dt = te / 24.0;
    for (var i = 0; i < 24; i++) { let p = vec3f(0.0, r0, 0.0) + d * (f32(i) + 0.4) * dt; let r = length(p); let h = r - RG; let mu = dot(p, sun) / r; let m = medium(h); let sc = m.r + m.m; let tr = exp(-m.ext * dt); let w = T * (1.0 - tr) / m.ext;
      L2 += w * sc * T_sun(h, mu) * 0.0795775; F += w * sc * 0.0795775 * 4.0 * PI / (4.0 * PI) ; T *= tr; }
    if (hit) { let p = vec3f(0.0, r0, 0.0) + d * te; let n = normalize(p); L2 += T * T_sun(0.0, dot(n, sun)) * max(dot(n, sun), 0.0) * 0.12 / PI; } }
  L2 /= 64.0; F = F * 4.0 * PI / 64.0; textureStore(o, id.xy, vec4f(L2 / (1.0 - min(F, vec3f(0.95))), 1.0)); }
`;
export const SKYLUT_CS = ATMO_WGSL + LUTS + /* wgsl */`
@group(1) @binding(0) var o: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = pano_dir((vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)));
  let a = atmosphere(d, 1e6, 48); let below = smoothstep(0.0, -0.05, d.y); textureStore(o, id.xy, vec4f(a.L * mix(vec3f(1.0), vec3f(0.62, 0.66, 0.80), below), 1.0)); }
`;

/* ------------------------------------------------------------------ noise */
const NOISE = /* wgsl */`
fn h3(p: vec3i) -> vec3f { var v = vec3u(p + 4096) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v = v ^ (v >> vec3u(16u)); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3f(v >> vec3u(8u)) / 16777216.0; }
fn wrapi(p: vec3i, n: i32) -> vec3i { return ((p % n) + n) % n; }
fn perlin(p: vec3f, n: i32, sd: i32) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var r = 0.0;
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let g = normalize(h3(wrapi(i + o, n) + sd) * 2.0 - 1.0 + 1e-4); let w = mix(1.0 - u, u, vec3f(o)); r += w.x * w.y * w.z * dot(g, f - vec3f(o)); } return r; }
fn pfbm(p: vec3f, n: i32, oct: i32, sd: i32) -> f32 { var a = 1.0; var s = 0.0; var f = 1; for (var i = 0; i < oct; i++) { s += a * perlin(p * f32(f), n * f, sd + i * 17); a *= 0.5; f *= 2; } return s; }
fn worley(p: vec3f, n: i32, sd: i32) -> f32 { let i = vec3i(floor(p)); let f = fract(p); var m = 1.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec3i(x, y, z); let d = vec3f(o) + h3(wrapi(i + o, n) + sd) - f; m = min(m, dot(d, d)); } } } return 1.0 - clamp(sqrt(m), 0.0, 1.0); }
fn wfbm(p: vec3f, n: i32, sd: i32) -> f32 { return worley(p * f32(n), n, sd) * 0.625 + worley(p * f32(n * 2), n * 2, sd + 5) * 0.25 + worley(p * f32(n * 4), n * 4, sd + 9) * 0.125; }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
`;
// R: cloud shape (perlin-worley), G: smooth perlin fbm, B: worley fbm, A: wispy ridged fbm
export const NOISE_CS = NOISE + /* wgsl */`
@group(0) @binding(0) var o: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) { let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(o));
  let per = sat(pfbm(p * 4.0, 4, 6, 3) * 0.62 + 0.5); let w = wfbm(p, 4, 31); let w2 = wfbm(p, 8, 77);
  let pw = sat((per - (w - 1.0) * -0.55) / (1.0 - (1.0 - w) * 0.55)); // billowy perlin
  let ri = 1.0 - abs(pfbm(p * 6.0 + pfbm(p * 3.0, 3, 2, 55) * 0.9, 6, 4, 91)) * 2.4;
  textureStore(o, id, vec4f(sat(pw * 1.25), per, w2, sat(ri))); }
`;
export const DETAIL_CS = NOISE + /* wgsl */`
@group(0) @binding(0) var o: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) { let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(o));
  textureStore(o, id, vec4f(wfbm(p, 4, 131), sat(pfbm(p * 4.0, 4, 4, 143) * 0.7 + 0.5), wfbm(p, 6, 171), sat(1.0 - abs(pfbm(p * 4.0, 4, 4, 243)) * 2.2))); }
`;
export const MIP3_CS = /* wgsl */`
@group(0) @binding(0) var i: texture_3d<f32>; @group(0) @binding(1) var o: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) { var s = vec4f(0.0); for (var k = 0u; k < 8u; k++) { s += textureLoad(i, id * 2u + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u), 0); } textureStore(o, id, s * 0.125); }
`;
// 64 km tile. R: low cloud coverage, G: low cloud thickness, B: cirrus amount, A: altocumulus amount
export const WEATHER_CS = NOISE + /* wgsl */`
@group(0) @binding(0) var o: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let p = vec3f((vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)), 0.37);
  let wp = p + vec3f(pfbm(p * 4.0, 4, 3, 401), pfbm(p * 4.0, 4, 3, 433), 0.0) * 0.07;
  let c = pfbm(wp * 6.0, 6, 5, 211) * 0.9 + 0.5; let big = pfbm(p * 3.0, 3, 2, 233) * 0.9;
  let cov = sat((c + big * 0.55 - 0.20) * 1.55); let th = sat(c * 1.3 - 0.50 + big * 0.5);
  let ci = sat(pfbm(wp * vec3f(5.0, 5.0, 1.0), 5, 4, 301) * 1.5 + 0.55); let ac = sat(pfbm(wp * 5.0, 5, 4, 331) * 2.0 + 0.52);
  textureStore(o, id.xy, vec4f(cov, th, ci, ac)); }
`;

/* ------------------------------------------------------------------ cloud panorama */
// The evening sky where a mountain hides the sun, one long gradient: orange low down on the side of the sun, peach, a pale band, light blue, deeper blue overhead; on the far side a rose band
// over the dusky blue of the skyline. h: height (sine of the elevation), a: cosine of the azimuth from the sun. The far side is darker than the side of the sun.
export const EVENING_WGSL = /* wgsl */`
const BLUE_L = 0.60;
fn evening(h: f32, a: f32) -> vec3f { let e = array<vec3f, 5>(vec3f(1.18, 0.66, 0.34), vec3f(1.12, 0.80, 0.54), vec3f(0.86, 0.80, 0.73), vec3f(0.34, 0.53, 0.75), vec3f(0.094, 0.205, 0.390)); let f = array<vec3f, 5>(vec3f(0.36, 0.41, 0.52), vec3f(0.62, 0.52, 0.54), vec3f(0.50, 0.54, 0.63), vec3f(0.210, 0.365, 0.57), vec3f(0.070, 0.162, 0.330));
  let w = smoothstep(-0.75, 0.95, a); let u = h / mix(0.80, 1.10, w); let t = array<f32, 4>(smoothstep(0.0, 0.055, u), smoothstep(0.030, 0.130, u), smoothstep(0.070, 0.280, u), smoothstep(0.18, 0.80, u)); var c = mix(f[0], e[0], w); for (var i = 0; i < 4; i++) { c = mix(c, mix(f[i + 1], e[i + 1], w), t[i]); } return c * BLUE_L; }
`;
export const CLOUD_CS = ATMO_WGSL + LUTS + EVENING_WGSL + /* wgsl */`
struct CU { off: vec2f, seed: f32, tile0: f32, tile: f32, steps: f32, lodBias: f32, blue: f32 }; // blue: 0 sunset .. 1 the clear evening sky behind the mountain (blueAt in regions.js), the same for a whole panorama
@group(1) @binding(0) var<uniform> U: CU;
@group(1) @binding(1) var sR: sampler;
@group(1) @binding(2) var nA: texture_3d<f32>;
@group(1) @binding(3) var nD: texture_3d<f32>;
@group(1) @binding(4) var weather: texture_2d<f32>;
@group(1) @binding(5) var skyL: texture_2d<f32>;
@group(1) @binding(6) var outT: texture_storage_2d<rgba16float, write>;
const B0 = 2.25; const B1 = 4.15;              // low cloud layer, km above sea level
const LC = vec3f(0.2067, 0.1100, -0.9723);      // direction to the light as the clouds see it
const SIG = 36.0;                               // extinction per km at full density
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn alt(dir: vec3f, t: f32) -> f32 { return CAM_H + t * dir.y + t * t * (1.0 - dir.y * dir.y) / (2.0 * RG); }
fn hit(dy: f32, h: f32) -> f32 { let k = h - CAM_H; return RG * (-dy + sqrt(dy * dy + 2.0 * k / RG)); }
fn gap(q: vec2f) -> f32 { // clear window low towards the sun, moves with the viewer (it is >8 km away)
  let a = dot(q, SUN_AZ); let b = q.y * SUN_AZ.x - q.x * SUN_AZ.y;
  let core = length(vec2f((a - 13.5) / 8.5, b / (2.4 + 0.20 * max(a, 0.0)))); let wide = length(vec2f((a - 20.0) / 17.0, b / (5.0 + 0.55 * max(a, 0.0))));
  return smoothstep(0.75, 1.25, core) * mix(0.62, 1.0, smoothstep(0.55, 1.2, wide));
}
fn low(p: vec3f, lod: f32, fine: bool) -> f32 { // p: xz km from the viewer, y altitude
  let h = (p.y - B0) / (B1 - B0); if (h <= 0.0 || h >= 1.0) { return 0.0; } let bl = U.blue;
  let q = p.xz + U.off; let w = textureSampleLevel(weather, sR, q / 64.0, 0.0); let cov = mix(w.r, 0.30 + 0.46 * smoothstep(0.22, 0.88, w.r), bl) * mix(gap(p.xz), 1.0, 0.7 * bl); if (cov < 0.04) { return 0.0; }
  // under the blue sky heaps: a flat base, the threshold climbs with the height, so that a cloud narrows to a few round heads
  let th = mix(mix(0.22, 1.0, w.g * w.g), 0.42 + 0.58 * w.g, bl); let prof = smoothstep(0.0, mix(0.13, 0.16, bl), h) * mix(smoothstep(1.0, 0.35, h / th), sqrt(sat(1.0 - h / th)), bl);
  let s = vec3f(q.x + h * mix(1.1, 0.5, bl), p.y * mix(1.6, 1.15, bl), q.y + h * mix(0.35, 0.15, bl));
  let b = textureSampleLevel(nA, sR, s / mix(9.0, 6.6, bl), lod).r; let b2 = textureSampleLevel(nA, sR, s.zyx / mix(3.7, 2.7, bl), lod + mix(1.2, 0.3, bl)).b;
  let base = (b * mix(0.72, 0.62, bl) + b2 * mix(0.40, 0.48, bl)) * prof; var d = sat((base - (1.0 - cov) * 0.84 - 0.05) / mix(0.50, 0.30, bl));
  if (d > 0.0 && fine) { let n = textureSampleLevel(nD, sR, s / 1.15, max(lod - 1.7, 0.0)); let m = textureSampleLevel(nD, sR, s.yzx / 0.41, max(lod - 0.2, 0.0));
    let e = mix(n.a * 0.65 + m.a * 0.35, 1.0 - (n.r * 0.62 + m.r * 0.38), sat(h * mix(3.0, 8.0, bl))); d = sat((d - e * 0.86 * (1.0 - d * 0.55)) / (1.0 - e * 0.60) * 2.1) * smoothstep(mix(0.02, 0.06, bl), mix(0.22, 0.34, bl), d); } // no crumbs beside the heaps
  return d * mix(0.45, 1.0, sat(h * 2.2));
}
fn sun_od(p: vec3f, lod: f32) -> f32 { var od = 0.0; var a = 0.0; var st = 0.05; for (var i = 0; i < 7; i++) { let s = a + st * 0.6; od += low(p + vec3f(LC.x * s, LC.y * s + 0.0, LC.z * s), lod + f32(i) * 0.35, i < 3) * st; a += st; st *= 1.85; } return od * SIG; }
fn ms_phase(c: f32, od: f32) -> f32 { // energy-spreading octaves: forward silver lining + soft deep light
  return 0.95 * (0.80 * hg(c, 0.84) + 0.2 * hg(c, -0.18)) * exp(-od) + 0.36 * (0.7 * hg(c, 0.5) + 0.3 * hg(c, -0.15)) * exp(-od * 0.42) + 0.15 * hg(c, 0.18) * exp(-od * 0.16); }
struct Lay { L: vec3f, T: f32, t: f32 };
// Behind the mountain the clouds are still in the sun: warm white where they face it, blue-grey below, a bright rim when they stand before it.
const SUN_B = vec3f(1.04, 0.79, 0.545);
fn sun_b(c: f32, od: f32) -> f32 { return (0.62 + 0.55 * smoothstep(0.1, -1.0, c)) * (0.72 * exp(-od * 0.55) + 0.38 * exp(-od * 0.14)) + 2.4 * hg(c, 0.80) * exp(-od * 0.9); }
fn cream(E: vec3f) -> vec3f { let c = mix(vec3f(dot(E, vec3f(0.3, 0.6, 0.1))), E, 0.92); return vec3f(c.r, max(c.g, 0.47 * (c.r + c.b)), c.b); } // sunlight on cloud: pale, the droplets mix all paths
fn sky_at(d: vec3f) -> vec3f { return textureSampleLevel(skyL, sL, pano_uv(d), 0.0).rgb; }
fn thin(dir: vec3f, H: f32, kind: i32, c: f32) -> Lay { // thin high sheets with relief shading
  var o: Lay; o.L = vec3f(0.0); o.T = 1.0; let t = hit(dir.y, H); o.t = t; if (t > 130.0) { return o; }
  let q0 = dir.xz * t + U.off * 0.8; let foot = t * 0.0014 / max(dir.y + t / RG, 0.03); var od = 0.0; var sh = 0.0; let w = textureSampleLevel(weather, sR, q0 / 64.0 + 0.31, 0.0);
  for (var i = 0; i < 4; i++) { let s = f32(i * i) * 0.16; let q = q0 + SUN_AZ * s; var v = 0.0;
    if (kind == 0) { // altocumulus: rows of small puffs, melting into veils
      let r = vec2f(q.x * 0.82 + q.y * 0.57, (q.y * 0.82 - q.x * 0.57) * 0.85); let l0 = log2(max(foot * 128.0 / 7.0, 1.0)); let l1 = log2(max(foot * 64.0 / 2.3, 1.0));
      let n = textureSampleLevel(nA, sR, vec3f(r / 7.0, 0.21), l0); let m = textureSampleLevel(nD, sR, vec3f(r / 2.3, 0.4 + n.g * 0.2), l1); let k = textureSampleLevel(nA, sR, vec3f(r / 31.0, 0.77), l0 - 2.0).g;
      v = sat((n.r * 0.62 + m.r * 0.26 + m.g * 0.16 + k * 0.9 - 1.53 + w.a * 0.62) * 1.7); v = v * v * 1.3;
    } else { // cirrus: long torn fibres
      let a = vec2f(q.x * 0.96 + q.y * 0.28, q.y * 0.96 - q.x * 0.28); let k = textureSampleLevel(nA, sR, vec3f(a / 42.0, 0.13), 0.0); let b = a + (k.gb - 0.5) * vec2f(5.0, 1.2); let l0 = log2(max(foot * 128.0 / 12.0, 1.0));
      let n = textureSampleLevel(nA, sR, vec3f(b.x / 34.0, b.y / 9.0, 0.57), l0); let m = textureSampleLevel(nA, sR, vec3f(b.x / 11.0, b.y / 2.6, 0.31), l0 + 1.4);
      v = sat(n.a * 0.50 + m.a * 0.30 + m.g * 0.35 + w.b * 0.75 - 1.18) * 0.7; }
    if (i == 0) { od = v; } else { sh += v * 0.45; } if (od <= 0.002) { return o; } }
  od *= 1.0 - smoothstep(75.0, 128.0, t); let mu = 0.055 + dot(dir.xz, SUN_AZ) * t / RG; let E = cream(E0 * T_sun(H, mu)); let slant = od / max(dir.y + t / RG + 0.10, 0.12) * 0.55;
  o.T = exp(-slant); let ph = 0.62 * hg(c, 0.72) + 0.38 * hg(c, 0.12) + 0.03;
  let S = mix(E * ph * 1.25, SUN_B * (0.62 + 1.6 * hg(c, 0.72)), U.blue) * exp(-sh * 0.8) + (sky_at(vec3f(0.0, 1.0, 0.0)) * 0.55 + sky_at(normalize(vec3f(dir.x, 0.12, dir.z))) * 0.35) * 0.55; o.L = S * (1.0 - o.T); return o;
}
fn low_layer(dir: vec3f, c: f32, jit: f32) -> Lay {
  var o: Lay; o.L = vec3f(0.0); o.T = 1.0; o.t = 0.0; let ta = hit(dir.y, B0); let tb = min(hit(dir.y, B1), 95.0); if (ta > 90.0) { return o; }
  let n = U.steps; let ds = clamp((tb - ta) / n, 0.022, 0.35); let zen = sky_at(vec3f(0.0, 1.0, 0.0)); let hor = sky_at(normalize(vec3f(dir.x, 0.05, dir.z))); let anti = sky_at(normalize(vec3f(-SUN_AZ.x, 0.10, -SUN_AZ.y))); let front = sky_at(normalize(vec3f(SUN_AZ.x, 0.25, SUN_AZ.y)));
  let ambT = zen * 1.3 + anti * 0.25; let ambB = zen * 0.35 + anti * 0.18 + hor * 0.05;
  // long steps search for cloud, short ones (a quarter) resolve it: a single long step per sample showed up as dots and stairs
  let fs = ds * 0.25; var t = ta + ds * jit; var tw = 0.0; var wsum = 0.0; var near = 0; let az = dot(normalize(dir.xz), SUN_AZ); let warm = evening(0.05, az) / BLUE_L; var done = 0.0; var od = 0.0; var un = 0.0; var k = 0;
  for (var i = 0; i < i32(n * 3.0); i++) { if (t > tb || o.T < 0.012) { break; }
    let p = vec3f(dir.x * t, alt(dir, t), dir.z * t); let lod = max(log2(max(t * 0.0011 * 128.0 / 9.0, 0.001)), 0.0) + U.lodBias;
    if (near == 0) { if (low(p, lod + 0.5, false) <= 0.001) { t += ds; } else { t = max(t - ds + fs, done); near = 7; } continue; }
    let d = low(p, lod, true); if (d <= 0.0015) { near--; t += fs; done = t; k = 0; continue; } near = 7;
    let h = sat((p.y - B0) / (B1 - B0)); if (k % 2 == 0) { od = sun_od(p, lod); if (U.blue > 0.0) { un = low(p - vec3f(dir.x * 0.10, 0.09, dir.z * 0.10), lod, true); } } k++; let mu = 0.045 + dot(dir.xz, SUN_AZ) * t / RG; let E = cream(E0 * T_sun(p.y, mu));
    var S = E * ms_phase(c, od) * (1.0 - 0.35 * exp(-d * 7.0)) * 1.15 + ambT * (0.22 + 0.60 * h) * 0.80 + ambB * (1.0 - h * 0.7) * 0.95;
    if (U.blue > 0.0) { let open = exp(-un * 2.6); let up = vec3f(0.230, 0.310, 0.420) * (0.25 + 0.75 * sat(h * 1.7)) * (0.55 + 0.45 * exp(-od * 0.05)); let dn = (vec3f(0.088, 0.112, 0.148) + warm * 0.085) * (0.30 + 0.70 * open); S = mix(S, SUN_B * sun_b(c, od) * (1.0 - 0.45 * exp(-d * 6.0)) * 0.95 + up * 0.62 + dn * (1.0 - 0.5 * h), U.blue); }
    let fade = 1.0 - smoothstep(60.0, 92.0, t); let tr = exp(-d * SIG * fs * fade); let w = o.T * (1.0 - tr); o.L += S * w; o.T *= tr; tw += t * w; wsum += w; t += fs; done = t; }
  o.t = select(ta, tw / max(wsum, 1e-5), wsum > 1e-4); if (o.T < 0.012) { o.T = 0.0; } return o;
}
fn comp(bg: vec3f, l: Lay, dir: vec3f) -> vec3f { if (l.T > 0.999) { return bg; } var a: Atm; if (U.blue < 0.999) { a = atmosphere(dir, l.t, 10); }
  if (U.blue > 0.0) { let T = exp(-l.t * vec3f(0.0135, 0.0165, 0.0215)); a.T = mix(a.T, T, U.blue); a.L = mix(a.L, evening(max(dir.y, 0.0) * 0.6 + 0.025, dot(normalize(dir.xz), SUN_AZ)) * 0.92 * (1.0 - T), U.blue); }
  return l.L * a.T + bg * l.T + a.L * (1.0 - l.T); }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let dim = textureDimensions(outT); let ts = u32(U.tile); let nx = dim.x / ts; let k = u32(U.tile0) + wg.z; if (k >= nx * (dim.y / ts)) { return; }
  let px = vec2u(k % nx, k / nx) * ts + wg.xy * 8u + li.xy; let dir0 = pano_dir((vec2f(px) + 0.5) / vec2f(dim)); let dir = normalize(vec3f(dir0.x, max(dir0.y, 0.003), dir0.z));
  let c = dot(dir, SUN); let jit = fract(52.9829189 * fract(dot(vec2f(px) + U.seed * 5.588238, vec2f(0.06711056, 0.00583715))));
  let ev = evening(max(dir0.y, 0.0), dot(normalize(dir0.xz + vec2f(1e-5)), SUN_AZ)); var L = mix(sky_at(dir0), ev, max(U.blue, 0.34 * smoothstep(0.16, 0.62, dir0.y))); var T = 1.0; // in the sun only a breath of the blue high up
  if (dir0.y > -0.02) { let ci = thin(dir, 9.2, 1, c); L = comp(L, ci, dir); let ac = thin(dir, 5.9, 0, c); L = comp(L, ac, dir); let lo = low_layer(dir, c, jit); L = comp(L, lo, dir); T = ci.T * ac.T * lo.T; }
  textureStore(outT, px, vec4f(min(L, vec3f(60.0)), T));
}
`;

/* ------------------------------------------------------------------ blending of the two latest panoramas */
export const WARP_WGSL = /* wgsl */`
fn cloud_warp(d: vec3f, off: vec2f) -> vec3f { // where was the cloud seen in direction d when the panorama was made (off: km moved since)
  let y = max(d.y, -0.02); let t = 6360.0 * (-y + sqrt(y * y + 2.0 * 2.1 / 6360.0)); return normalize(vec3f(d.x * t + off.x, d.y * t, d.z * t + off.y)); }
fn glow_lobe(d: vec3f, az: f32, wide: f32) -> f32 { let h = d.xz / max(length(d.xz), 0.02); let a = acos(clamp(dot(h, vec2f(sin(az), -cos(az))), -1.0, 1.0)) / wide; let e = asin(clamp(d.y, -1.0, 1.0)); return exp(-a * a) * exp(-max(e - 0.03, 0.0) / (0.17 * wide / 0.5)); }
fn glow_sky(d: vec3f, az: f32, k: f32) -> vec3f { if (k <= 0.001) { return vec3f(0.0); } return k * (vec3f(7.6, 4.30, 1.45) * glow_lobe(d, az, 0.24) + vec3f(2.7, 1.42, 0.46) * glow_lobe(d, az, 0.62) + vec3f(0.50, 0.27, 0.12) * glow_lobe(d, az, 1.30)); } // a gap under the clouds where the evening burns through
fn glow_dim(d: vec3f, az: f32, k: f32) -> f32 { return 1.0 - 0.58 * k * (1.0 - glow_lobe(vec3f(d.x, 0.0, d.z), az, 1.10)); } // away from it the sky steps back: what turns towards the driver falls dark
fn aureole(c: f32) -> vec3f { return vec3f(1.0, 0.76, 0.44) * (2.2 * exp(-acos(clamp(c, -1.0, 1.0)) * 34.0) + 5.0 * exp(-acos(clamp(c, -1.0, 1.0)) * 120.0)); }
`;
// The storm cloud from below: one flat base with rolls and torn edges in it, shaded by its thickness and by the light that comes in under the open side; rain hangs
// from it in shafts. Returned: its light, and what still shines through. D: near edge, far edge, amount, base (km); E: position over the clouds (km), time; pix: angle of a pixel.
export const DECK_WGSL = /* wgsl */`
fn deck_p(p: vec2f) -> f32 { let v = dot(p, vec2f(-SUN_AZ.y, SUN_AZ.x)); return dot(p, SUN_AZ) + 0.75 * (sqrt(v * v + 1.0) - 1.0); }
fn storm_deck(d: vec3f, D: vec4f, E: vec4f, nT: texture_3d<f32>, sR: sampler, pix: f32) -> vec4f {
  if (D.z <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let y = max(d.y, 0.0); let t = min(6360.0 * (sqrt(y * y + 2.0 * D.w / 6360.0) - y), 40.0); let p = d.xz * t; let q = p + E.xy; let foot = pix * t * f32(textureDimensions(nT).x) / max(y + 0.03, 0.05);
  let l = log2(max(vec3f(foot / 17.0, foot / 5.3, foot / 1.7), vec3f(1.0)));
  let a = textureSampleLevel(nT, sR, vec3f(q.x / 17.0, 0.13, q.y / 17.0), l.x); let b = textureSampleLevel(nT, sR, vec3f(q.y / 5.3, 0.47 + E.z * 0.0009, q.x / 7.9), l.y); let c = textureSampleLevel(nT, sR, vec3f(q.x / 1.7, 0.71 + E.z * 0.0025, q.y / 1.7), l.z);
  let b2 = textureSampleLevel(nT, sR, vec3f((q.y + SUN_AZ.y * 0.28) / 5.3, 0.47 + E.z * 0.0009, (q.x + SUN_AZ.x * 0.28) / 7.9), l.y + 0.6);
  // from outside one sees the side of the cloud, not its base: heaps that tower over the edge, up to three times as high
  let out0 = smoothstep(0.6, 2.6, max(D.x, -D.y)); var pe = p; var heap = vec4f(0.5); var heap2 = vec4f(0.5); let hd = d.xz / max(length(d.xz), 0.05);
  if (out0 > 0.0) { let w = vec3f(hd.x * 0.80 + E.x * 0.013, y * 0.55, hd.y * 0.80 + E.y * 0.013); heap = textureSampleLevel(nT, sR, w, 0.0); heap2 = textureSampleLevel(nT, sR, vec3f(w.x, y * 1.5, w.z) * 2.6 + 0.37, 0.0); // hardly any change with height in the first one: a skyline, not islands
    let ye = max(y * (1.0 - out0 * clamp(0.16 + (heap.g - 0.44) * 2.0 + (heap2.r - 0.40) * 0.42, -0.25, 0.66)), 0.0); pe = d.xz * min(6360.0 * (sqrt(ye * ye + 2.0 * D.w / 6360.0) - ye), 40.0); }
  let u = deck_p(pe) + ((a.g - 0.5) * 5.0 + (b.g - 0.5) * 2.4 + (c.g - 0.5) * 0.9) * (1.0 - 0.85 * out0); let es = max(D.x, 0.0) * 0.13; let cov = smoothstep(D.x - 0.4 - es, D.x + 0.7 + es, u) * (1.0 - smoothstep(D.y - 0.7, D.y + 0.4, u)) * D.z;
  let th = clamp(0.60 + (a.g - 0.5) * 1.5 + (b.r - 0.45) * 0.75 + (c.b - 0.5) * 0.36, 0.0, 1.0); let roll = clamp(0.5 + (b2.r - b.r) * 2.2 + (c.r - 0.5) * 0.35, 0.0, 1.0);
  var L = mix(vec3f(0.272, 0.304, 0.346), vec3f(0.046, 0.053, 0.065), smoothstep(0.06, 0.90, th)) * (0.62 + 0.76 * roll);
  if (out0 > 0.0) { L = mix(L, vec3f(0.060, 0.077, 0.104) * (0.55 + 1.0 * heap2.r * (0.5 + heap.r)) + vec3f(0.62, 0.36, 0.20) * step(D.y, 0.0) * (0.25 + 1.1 * heap2.r * heap.r) * smoothstep(0.02, 0.22, y), out0); }
  // the open side: low light creeps in under the cloud, its thin rim glows
  let cs = max(dot(d, normalize(vec3f(SUN_AZ.x, 0.14, SUN_AZ.y))), 0.0); let rim = max(D.y - u, 0.0); let open = exp(-rim / 3.2) * (1.0 - smoothstep(12.0, 26.0, D.y)); let fr = pow(cs, 4.0);
  L += vec3f(0.46, 0.27, 0.13) * open * (0.25 + 0.75 * fr) * (0.35 + roll) + vec3f(2.6, 1.7, 0.95) * out0 * exp(-max(u - D.x, 0.0) / (0.16 * max(D.x, 0.6))) * pow(cs, 7.0) * 0.8 * step(0.0, D.x) + vec3f(4.6, 2.7, 1.25) * exp(-rim / 0.55) * pow(cs, 14.0) * (1.0 - th * 0.7) * step(D.y, 25.0);
  // torn scraps hanging lower than the base: they slide against it and give it depth
  let t2 = min(6360.0 * (sqrt(y * y + 2.0 * D.w * 0.55 / 6360.0) - y), 30.0); let q2 = d.xz * t2 + E.xy; let f2 = foot * t2 / max(t, 1e-3); let m = textureSampleLevel(nT, sR, vec3f(q2.y / 4.1, 0.19 + E.z * 0.0013, q2.x / 5.6), log2(max(f2 / 4.1, 1.0))); let m2 = textureSampleLevel(nT, sR, vec3f(q2.x / 0.93, 0.55 + E.z * 0.004, q2.y / 0.93), log2(max(f2 / 0.93, 1.0)));
  let scud = smoothstep(0.52, 0.74, m.g * 0.62 + m.r * 0.18 + m2.g * 0.24 + (m2.a - 0.5) * 0.10) * cov * smoothstep(0.03, 0.12, y) * 0.85; L = mix(L, vec3f(0.060, 0.069, 0.084) * (0.7 + 0.9 * m2.r) + vec3f(0.24, 0.14, 0.07) * open * fr, scud);
  // rain in the air between here and the cloud: from where the ray enters the band to where it leaves it or meets the base
  var du = deck_p(p) / max(t, 1e-3); du = select(min(du, -0.03), max(du, 0.03), du >= 0.0); let t0 = D.x / du; let t1 = D.y / du; let len = max(min(max(t0, t1), min(t, 24.0)) - max(min(t0, t1), 0.0), 0.0);
  let az = d.xz / max(length(d.xz), 0.05) * 3.4 + E.xy; let sh = textureSampleLevel(nT, sR, vec3f(az.x / 6.1 + y * 0.12, 0.29, az.y / 6.1), 1.5).g * 0.68 + textureSampleLevel(nT, sR, vec3f(az.y / 2.3, 0.83, az.x / 2.3 + y * 0.30), 1.5).g * 0.32;
  let vt = exp(-len * D.z * (0.022 + 0.13 * smoothstep(0.42, 0.66, sh)));
  let V = vec3f(0.150, 0.169, 0.195) * (1.0 - 0.45 * smoothstep(0.40, 0.66, sh)) + vec3f(0.34, 0.20, 0.09) * exp(-max(D.y, 0.0) / 6.0) * fr;
  return vec4f(L * cov * vt + V * (1.0 - vt), (1.0 - cov) * vt);
}
`;
export const COMPOSE_CS = PANO_WGSL + WARP_WGSL + DECK_WGSL + /* wgsl */`
struct PU { offA: vec2f, offB: vec2f, fade: f32, col0: f32, a: f32, b: f32, D: vec4f, E: vec4f };
@group(0) @binding(0) var<uniform> U: PU; @group(0) @binding(1) var sR: sampler; @group(0) @binding(2) var A: texture_2d<f32>; @group(0) @binding(3) var B: texture_2d<f32>; @group(0) @binding(4) var o: texture_storage_2d<rgba16float, write>; @group(0) @binding(5) var nA: texture_3d<f32>;
fn at(t: texture_2d<f32>, d: vec3f, off: vec2f) -> vec4f { let uv = clamp(pano_uv(cloud_warp(d, off)), vec2f(-1.0, 0.002), vec2f(2.0, 0.998)); let e = 0.75 / vec2f(textureDimensions(t));
  return 0.25 * (textureSampleLevel(t, sR, uv + e, 0.0) + textureSampleLevel(t, sR, uv - e, 0.0) + textureSampleLevel(t, sR, uv + vec2f(e.x, -e.y), 0.0) + textureSampleLevel(t, sR, uv + vec2f(-e.x, e.y), 0.0)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let px = id.xy + vec2u(u32(U.col0), 0u); let d = pano_dir((vec2f(px) + 0.5) / vec2f(textureDimensions(o))); let c = mix(at(A, d, U.offA), at(B, d, U.offB), U.fade); let k = storm_deck(d, U.D, U.E, nA, sR, 0.0030);
  let bl = U.E.w; let sky = c.rgb;
  textureStore(o, px, vec4f((sky + (1.0 - bl) * aureole(dot(d, vec3f(0.2054, 0.1564, -0.9661))) * c.a) * k.a * glow_dim(d, U.a, U.b) + k.rgb + glow_sky(d, U.a, U.b) * (0.45 + 0.55 * c.a), c.a * k.a)); }
`;
export const SKY_RASTER = WARP_WGSL + DECK_WGSL + /* wgsl */`
struct PU { offA: vec2f, offB: vec2f, fade: f32, col0: f32, a: f32, b: f32, D: vec4f, E: vec4f };
@group(1) @binding(0) var<uniform> U: PU; @group(1) @binding(1) var A: texture_2d<f32>; @group(1) @binding(2) var B: texture_2d<f32>; @group(1) @binding(3) var mistT: texture_2d<f32>; @group(1) @binding(4) var nA: texture_3d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: V; o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }
fn cr(t: texture_2d<f32>, uv: vec2f) -> vec4f { // Catmull-Rom in 5 bilinear taps
  let s = vec2f(textureDimensions(t)); let p = uv * s; let c = floor(p - 0.5) + 0.5; let f = p - c; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let a = (c - 1.0) / s; let b = (c + w2 / w12) / s; let d = (c + 2.0) / s;
  let r = textureSampleLevel(t, sRep, b, 0.0) * (w12.x * w12.y) + textureSampleLevel(t, sRep, vec2f(b.x, a.y), 0.0) * (w12.x * w0.y) + textureSampleLevel(t, sRep, vec2f(a.x, b.y), 0.0) * (w0.x * w12.y) + textureSampleLevel(t, sRep, vec2f(d.x, b.y), 0.0) * (w3.x * w12.y) + textureSampleLevel(t, sRep, vec2f(b.x, d.y), 0.0) * (w12.x * w3.y);
  let k = w12.x * w12.y + w12.x * w0.y + w0.x * w12.y + w3.x * w12.y + w12.x * w3.y; return max(r / k, vec4f(0.0)); }
fn at(t: texture_2d<f32>, d: vec3f, off: vec2f) -> vec4f { return cr(t, clamp(pano_uv(cloud_warp(d, off)), vec2f(-1.0, 0.003), vec2f(2.0, 0.997))); }
fn soft4(t: texture_2d<f32>, uv: vec2f) -> vec4f { let s = vec2f(textureDimensions(t)); let p = uv * s - 0.5; let f = fract(p); let i = floor(p); let f2 = f * f; let f3 = f2 * f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; let w1 = 2.0 / 3.0 - f2 + 0.5 * f3; let w3 = f3 / 6.0; let w2 = 1.0 - w0 - w1 - w3; let g0 = w0 + w1; let g1 = w2 + w3; let a = (i - 0.5 + w1 / g0) / s; let b = (i + 1.5 + w3 / g1) / s;
  return (textureSampleLevel(t, sClamp, a, 0.0) * g0.x + textureSampleLevel(t, sClamp, vec2f(b.x, a.y), 0.0) * g1.x) * g0.y + (textureSampleLevel(t, sClamp, vec2f(a.x, b.y), 0.0) * g0.x + textureSampleLevel(t, sClamp, b, 0.0) * g1.x) * g1.y; }
override DBG: f32 = 0.0;
@fragment fn fs(v: V) -> Out { var d = dir_from_uv(v.uv);
  if (DBG > 1.5) { let k = min(floor(v.uv.x * 2.0), 1.0); let q = dir_from_uv(vec2f(fract(v.uv.x * 2.0), v.uv.y)); let f = fog_at(q * mix(180.0, 9000.0, k)); var o: Out; o.color = vec4f(select(f.rgb, vec3f(f.a), v.uv.y > 0.5), 1.0); return o; }
  if (DBG > 0.5) { let a = (v.uv.x - 0.5) * 2.0 * PI; let e = (1.0 - v.uv.y) * 1.13 - 0.04; d = vec3f((cos(a) * SUN_AZ.x - sin(a) * SUN_AZ.y) * cos(e), sin(e), (cos(a) * SUN_AZ.y + sin(a) * SUN_AZ.x) * cos(e)); } var c = at(A, d, U.offA) * (1.0 - U.fade); if (U.fade > 0.0) { c += at(B, d, U.offB) * U.fade; }
  let cs = dot(d, frame.sunDir); var L = c.rgb; let r = length(d - frame.sunDir) / 0.0050; let aa = min(fwidth(r), 1.0) + 0.02;
  if (cs > 0.9) { L += aureole(cs) * c.a; // sun disc, limb darkened
    let mu = sqrt(max(1.0 - r * r, 0.0)); L += frame.sunColor * 85.0 * (1.0 - vec3f(0.38, 0.56, 0.76) * (1.0 - mu)) * (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * c.a * c.a; }
  var kT = 1.0; if (U.D.z > 0.0) { let k = storm_deck(d, U.D, U.E, nA, sRep, 2.0 * frame.tanHalf.y * frame.invRes.y); L = L * k.a + k.rgb; kT = k.a;
    if (frame.storm.z > 0.0) { // lit from inside: hot round the strike, the thin parts of the cloud brighter than the thick ones
      let g = dot(d, frame.flashDir.xyz); let body = clamp(luma(k.rgb) / 0.19, 0.25, 2.2); L += FLASH_C * frame.storm.z * (1.0 - k.a) * body * (2.3 * exp(-(1.0 - g) * 80.0) + 0.50 * exp(-(1.0 - g) * 13.0) + 0.05); } }
  L = L * glow_dim(d, U.a, U.b) + glow_sky(d, U.a, U.b) * (0.45 + 0.55 * c.a);
  let rear = frame.cascadeTexel.w > 0.5; let mt = soft4(mistT, fog_uv(select(v.uv, (v.uv - 0.5) * frame.tanHalf / FOG_RT + 0.5, rear), vec2f(textureDimensions(mistT)), rear));
  if (!rear || mt.g > 0.0) { let m = fog_flash(mt, d); L = L * m.a + m.rgb;
    if (cs > 0.9 && envSH[4].w > 0.0) { let t = max(-log(max(m.a, 1e-6)) - 0.2, 0.0); L += frame.sunColor * c.a * kT * fog_hg(cs, 0.965) * 0.30 * t * exp(-0.8 * t); } } // through fog the disc swells into a soft burning spot
  L *= 1.0 + (hash12(v.p.xy + frame.frameIndex % 64.0) - 0.5) * 0.006; // breaks 16-bit float banding in smooth gradients
  var o: Out; o.color = vec4f(L, 1.0); o.vel = velocity_of(d * 1e5, d * 1e5); return o; }
`;

/* ------------------------------------------------------------------ froxel fog */
const FOGU = /* wgsl */`
struct FU { casc: array<mat4x4f, 3>, a: vec4f, b: vec4f, c: vec4f, view: mat4x4f, tan: vec4f, d: vec4f }; // a: history weight, how much of the open highland air there is (mistAt in regions.js), mist level, mist strength; b: drift xz (m), hasGround, slice count; c: jitter (1 or 0), first row of this view in the fog volume; view, tan: the camera of this view; tan.w: how blue the sky is (0 sunset .. 1); d.x: how much of the cloud on the hill tops there is, 1 as drawn
`;
const AIR = /* wgsl */`
// Clear mountain air. The land is a scale model of the Alps (8 km instead of 40), so the air is about 2.4 times denser than real: ridges separate at the right rate.
const AIR_R = vec3f(12.0e-6, 27.0e-6, 60.0e-6); const AIR_M = 9.0e-6;
fn air(y: f32) -> vec2f { return vec2f(exp(-y / 8000.0), exp(-y / 1100.0)); }
fn air_ext(y: f32) -> f32 { let a = air(y); return 29.0e-6 * a.x + AIR_M * 1.1 * a.y; }
`;
export const FOG_SCATTER = FOGU + AIR + /* wgsl */`
@group(1) @binding(0) var<uniform> U: FU; @group(1) @binding(1) var hist: texture_3d<f32>; @group(1) @binding(2) var o: texture_storage_3d<rgba16float, write>; @group(1) @binding(3) var nA: texture_3d<f32>;
@group(1) @binding(4) var groundT: texture_2d<f32>; // fog map: r ground height, g level of the cold air in the valley, b gully strength, a distance from the road (0 on it, 1 beyond 220 m)
@group(1) @binding(5) var roadT: texture_2d<f32>; // fog stretches: r extinction per metre, g upper level, b thickness of the upper edge, a how torn it is (0 even, 1 single veils)
@group(1) @binding(6) var levT: texture_2d<f32>; // r the land smoothed over 600 m: what lies below it is a hollow; g, b, a the cloud on the hill tops (src/crest.js): where it begins, the crest it lies on, amount
fn hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return 0.0795775 * (1.0 - g * g) / (k * sqrt(k)); }
fn casc_sun(dir: vec3f, d0: f32, d1: f32, jit: f32) -> f32 { // sunlight in the piece d0..d1 of a ray: four taps, so that shafts have clean edges without any noise from cell to cell
  let d = 0.5 * (d0 + d1); if (d > 200.0 || textureDimensions(shadowTex).x < 8u) { return 1.0; } let c = select(select(2u, 1u, d < 48.0), 0u, d < 12.0); var sum = 0.0;
  for (var i = 0; i < 4; i++) { let s = U.casc[c] * vec4f(dir * mix(d0, d1, (f32(i) + jit) * 0.25) + frame.camDelta, 1.0); let uv = s.xy * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { sum += 1.0; } else { sum += textureSampleCompareLevel(shadowTex, sCmp, uv, c, s.z - 0.0006); } }
  return mix(sum * 0.25, 1.0, smoothstep(150.0, 200.0, d)); }
fn n3(p: vec3f, l: f32) -> vec4f { return textureSampleLevel(nA, sRep, p, l); }
// Water droplets at a point: x extinction per metre, y how much of the sunlight gets that deep. Everything is tied to the ground, nothing to the camera.
fn droplets(w: vec3f, d: f32, g: vec4f, P: vec4f) -> vec2f {
  let op = U.a.y; let y = w.y; let hr = max(y - g.r, 0.0); let q = (w - vec3f(U.b.x, 0.0, U.b.y)) / 8192.0; let lod = max(log2(d / 900.0), 0.0); let clear = g.a;
  let wetland = sat((P.g - 0.36) * 3.6); // where this evening is misty and where it is clear, 1-2 km patches
  var m = 0.0; var sun = 1.0;
  // 1. cold air lake: fog lying in the valley floor, soft uneven top
  let bl = U.tan.w; let top = g.g + 8.0 + 105.0 * wetland * mix(0.45, 1.0, clear);
  if (bl < 0.999 && y < top + 70.0 && wetland > 0.0) { let n = n3(vec3f(q.x * 8.0, y / 700.0, q.z * 8.0), lod); let n2 = n3(vec3f(q.z * 27.0, y / 260.0, q.x * 27.0), lod + 1.0);
    let k = (top - y) / 42.0 + (n.r - 0.55) * 2.1 + (n2.b - 0.55) * 1.1; let v = smoothstep(0.0, 1.5, k); m += (1.0 - bl) * 0.0046 * v * v * mix(0.16, 1.0, clear); sun *= mix(1.0, exp(-max(k, 0.0) * 0.75), v * (1.0 - bl)); }
  // under the blue sky instead: banks with a clear upper edge that fill the hollows between the ridges, away from the road. Ridge stands behind ridge, the air above and in front is clean
  if (bl > 0.0 && op < 0.999 && clear > 0.55 && d > 260.0 && hr < 130.0) { let lv = textureSampleLevel(levT, sRep, w.xz / WORLD, 0.0).r; let t2 = min(lv + 10.0, g.r + 72.0);
    if (y < t2 + 45.0) { let n = n3(vec3f(q.x * 8.0, y / 700.0, q.z * 8.0), lod); let n2 = n3(vec3f(q.z * 27.0, y / 260.0, q.x * 27.0), lod + 1.0); let k = (t2 + (n.r - 0.55) * 34.0 - y) / 13.0 + (n2.b - 0.55) * 1.4; let v = smoothstep(0.0, 1.5, k);
      m += bl * (1.0 - op) * 0.0060 * v * v * smoothstep(0.55, 1.0, clear) * smoothstep(260.0, 900.0, d) * smoothstep(0.0, 0.45, wetland); sun *= mix(1.0, exp(-max(k, 0.0) * 0.30), v * bl * (1.0 - op)); } }
  // 2. torn wisps that rise from gullies and wet forest
  let cl = g.b * mix(0.25, 1.0, clear);
  if (hr < 190.0 && cl > 0.02 && op < 0.999) { let lean = hr * 0.55; let a = vec3f((w.x - U.b.x * 0.5 + lean) / 8192.0, y / 1100.0 - frame.time * 0.0011, (w.z - U.b.y * 0.5 - lean * 0.3) / 8192.0);
    let n = n3(vec3f(a.x * 9.0, a.y, a.z * 9.0), lod); let n2 = n3(vec3f(a.z * 31.0, a.y * 3.6 + 0.37, a.x * 31.0), lod + 0.7);
    let H = 45.0 + 130.0 * cl * n.g; let e = cl * 0.62 + (n.r - 0.5) * 1.15 + (n2.b - 0.55) * 0.55 + (n2.a - 0.5) * 0.45 + (P.b - 0.5) * 0.5 - hr / H * 0.95 - 0.42;
    let v = smoothstep(0.0, 0.85, e) * (1.0 - op); m += 0.0135 * v * sqrt(v); sun *= mix(1.0, 0.60, v); }
  // 3. low cloud banks hanging in front of the slopes, flat and long
  let yc = 325.0 + 170.0 * (P.r - 0.5); let b0 = (y - yc) / 60.0;
  if (abs(b0) < 1.8 && clear > 0.6 && g.r < yc + 70.0 && op < 0.999) { let n = n3(vec3f(q.x * 8.0 + 0.4, y / 2600.0, q.z * 5.0), lod); let n2 = n3(vec3f(q.x * 31.0, y / 230.0, q.z * 19.0), lod);
    let b = b0 + (n.b - 0.48) * 3.4; let v = smoothstep(0.0, 1.25, (n.g - 0.5) * 3.2 + (n.r - 0.4) * 0.4 + (n2.b - 0.48) * 0.8 + (n2.a - 0.55) * 0.8 - b * b * mix(0.75, 0.42, step(0.0, b)) - 0.46 + (P.g - 0.5) * 0.9) * smoothstep(0.6, 1.0, clear) * (1.0 - op); m += 0.0100 * v * sqrt(v); sun *= mix(1.0, 0.55, v * sat(0.7 - b0)); }
  // 4. ground mist over wet meadows, river and lake; a thin breath of it also crosses the road
  if (hr < 30.0 && d < 3000.0 && op < 0.999) { let flat_ = smoothstep(75.0, 8.0, g.r - g.g); let n = n3(vec3f(q.x * 53.0, y / 60.0 + frame.time * 0.003, q.z * 53.0), max(lod - 1.0, 0.0)).g; let pt = sq(sat(n * 2.3 - 0.72));
    m += (1.0 - op) * pt * (0.0085 * exp(-hr / 3.2) * flat_ * mix(0.30, 1.0, clear) + 0.0044 * wetland * exp(-hr / 13.0)); }
  return vec2f(m, sun);
}
// The light haze of the whole evening: it lies on the ground (tree tops and ridges stand out of it), in drifts of 20 to 90 m inside patches
// of half a kilometre, thinner away from the road so that the far mountains keep their shape, and leaves the first metres before the eye clear.
fn light_haze(w: vec3f, d: f32, g: vec4f) -> f32 {
  let hr = max(w.y - g.r, 0.0); if (hr > 190.0 || w.y > 760.0) { return 0.0; }
  let q = (w - vec3f(U.b.x, 0.0, U.b.y)) / 8192.0; let px = 0.065 * d * f32(textureDimensions(nA).x);
  let n = n3(vec3f(q.x * 23.0, w.y / 210.0 - frame.time * 0.0012, q.z * 23.0), log2(max(px / 356.0, 1.0))).g; let big = n3(vec3f(q.z * 3.0, 0.63, q.x * 3.0), 0.0).g;
  return 0.0040 * exp(-hr / 42.0) * mix(0.35, 1.75, smoothstep(0.28, 0.72, n)) * mix(0.60, 1.45, smoothstep(0.30, 0.70, big)) * mix(1.0, 0.45, g.a) * smoothstep(9.0, 55.0, d);
}
// The air over open country (moss, rubble, green slopes), x: extinction per metre, y: how much light gets that deep (over 1 on the side of the sun). The first 35 m are clear. Behind them
// the land stands in layers: lv is the land smoothed over 600 m, so what lies below it, hollows and the foot of every slope, drowns in banks with a soft uneven top, and what stands above it
// rises out of them; flat drifts at a height of the air, not of the ground, cut across the slopes; torn wisps creep over the moss. a: drifts 500 m long and 45 m thick, b: their torn edges and the wisps.
fn highland(w: vec3f, d: f32, g: vec4f, P: vec4f) -> vec2f {
  if (d < 28.0) { return vec2f(0.0, 1.0); }
  let lv = textureSampleLevel(levT, sRep, w.xz / WORLD, 0.0).r; let hr = max(w.y - g.r, 0.0); let h = w.y - lv; let hv = max(w.y - g.g, 0.0); if (h > 125.0) { return vec2f(0.0, 1.0); } // above the banks: only the thin veil
  let q = (w - vec3f(U.b.x, 0.0, U.b.y)) / 8192.0; let px = 0.065 * d * f32(textureDimensions(nA).x); let la = log2(max(px / 2048.0, 1.0));
  let a = n3(vec3f(q.x * 4.0, w.y / 190.0, q.z * 4.0), la); let b = n3(vec3f(q.z * 31.0, w.y / 120.0 - frame.time * 0.0016, q.x * 31.0), log2(max(px / 264.0, 1.0)));
  let patchy = smoothstep(0.30, 0.68, P.g); let off = mix(0.30, 1.0, smoothstep(0.04, 0.60, g.a)); // thinner over the road itself
  let k = (mix(-34.0, 4.0, patchy) - h) / 17.0 + (a.g - 0.5) * 6.5 + (b.g - 0.5) * 3.4; let v = smoothstep(0.0, 1.9, k);
  let s = smoothstep(0.54, 0.72, a.g + (b.g - 0.5) * 0.45) * exp(-sq((h - 40.0) / 46.0)) * smoothstep(125.0, 100.0, h);
  let t = smoothstep(-0.12, 1.25, (b.g - 0.5) * 3.6 + (a.g - 0.5) * 2.6 - hr / 26.0 + 0.06); /* wide soft edges: a wisp that ends within two cells of the volume looks cut out, and jumps when the car moves */ let p = t * t * smoothstep(110.0, 20.0, h) * (1.0 - 0.75 * smoothstep(220.0, 700.0, d));
  let haze = mix(0.00115, 0.00042, smoothstep(180.0, 1300.0, d)) * max(exp(-hv / 80.0), 0.70 * exp(-max(h, 0.0) / 62.0)) * mix(0.25, 1.75, smoothstep(0.32, 0.68, a.g)) * smoothstep(125.0, 85.0, h);
  let bank = (mix(0.0072, 0.0030, sat((k - 1.2) * 0.4)) * v * v + 0.0036 * s) /* thickest under its upper edge */ * smoothstep(60.0, 240.0, d) * off; let m = haze * smoothstep(32.0, 150.0, d) + bank + mix(0.0300, 0.0165, smoothstep(70.0, 260.0, d)) * p * smoothstep(28.0, 66.0, d) * mix(0.22, 1.0, smoothstep(0.02, 0.15, g.a));
  var y = mix(1.0, exp(-0.42 * max(k, 0.0)), v) * (1.0 - 0.25 * p) * mix(0.70, 1.22, smoothstep(0.36, 0.64, b.g)); // darker below, uneven inside
  if (bank > 2.0e-4) { let r = 70.0 / 8192.0; let a2 = n3(vec3f((q.x + frame.sunDir.x * r) * 4.0, (w.y + 11.0) / 190.0, (q.z + frame.sunDir.z * r) * 4.0), la).g; // how much of the bank stands in the way of the light: the side of the sun is bright, the other one dark
    y *= clamp(1.0 + (a.g - a2) * 6.0 * max(v, s), 0.45, 1.6); }
  return vec2f(m, y); }
// The thin cloud over a summit that has gone out (cap_mix() above; where: src/crest.js), against the sky. A cell of the volume is up to 300 m deep there: the density is the mean over the whole cell, taken at five places of it,
// always the same ones, and its shapes are never finer than a cell. Nothing in it can jump from frame to frame. x: extinction per metre, y: optical depth on the way of the sunlight, z: 0 at its foot .. 1 at its top.
override CLOUD: f32 = 0.95;
fn crest(dir: vec3f, z: f32, n: f32) -> vec3f { // dir: through the middle of the cell, z: which cell
  let d = FOG_N * exp2(FOG_LR * (z + 0.5) / n); let far_ = smoothstep(150.0, 420.0, d) * U.d.x; let w = dir * d + frame.camPos; var s = 0.0; var hh = 0.0;
  let q0 = (w - vec3f(U.b.x, 0.0, U.b.y)) / 8192.0; let c = 0.045 * d * f32(textureDimensions(nA).x); let m = (n3(vec3f(q0.x * 7.0 + q0.z * 3.0, w.y / 620.0, q0.z * 10.0 - q0.x * 4.0), log2(max(c / 900.0, 1.0))).g - 0.5) * 2.0;
  for (var i = 0; i < 5; i++) { let p = dir * FOG_N * exp2(FOG_LR * (z + 0.1 + 0.2 * f32(i)) / n) + frame.camPos; let g = textureSampleLevel(levT, sRep, p.xz / WORLD, 0.0); if (g.a < 0.01) { continue; } let hb = p.y - g.g; let hr = p.y - g.b;
    let v = smoothstep(-0.8, 1.4, hb / 70.0 + m * 1.2) * smoothstep(0.0, 1.0, (120.0 - hr) / 120.0 + m * 0.5) * smoothstep(0.0, 0.9, g.a); s += v; hh += v * sat((hr + 60.0) / 160.0); }
  if (s <= 0.0) { return vec3f(0.0); } let k = 0.0085 * far_ * s * 0.2; return vec3f(k, k * 110.0, hh / s); }
// Falling rain under the storm cloud, extinction per metre. Curtains 100 to 700 m wide hang from the deck, lean with the wind and drift across the land.
fn rain_air(w: vec3f, rel: vec3f, d: f32) -> f32 { if (envSH[7].w <= 0.0 || d < 14.0) { return 0.0; }
  let k = deck_band(deck_u(rel.xz * 0.001), 0.8) * smoothstep(envSH[8].w * 1000.0 + 60.0, envSH[8].w * 1000.0 - 160.0, rel.y); if (k <= 0.0) { return 0.0; }
  let q = (w.xz - U.b.xy + vec2f(0.9, 1.6) * (w.y - 300.0) * 0.35) / 8192.0; let l = max(log2(d / 1400.0), 0.0); let a = n3(vec3f(q.x * 3.0, 0.37, q.y * 3.0), l).g; let b = n3(vec3f(q.y * 17.0, 0.11 + w.y / 9000.0, q.x * 17.0), l + 0.5).g;
  let c = smoothstep(0.40, 0.68, a * 0.55 + b * 0.45); return k * (1.9e-4 + 2.1e-3 * c * c) * smoothstep(14.0, 70.0, d); }
// Fog stretch at a point: x extinction, y optical depth along the sun ray, z optical depth straight up, w light and dark inside a dense core. The top heaves in billows
// of 200 m and 35 m, the inside is made of flat drifts, all of it slides with the wind; f: roadT, hr: height above the ground.
fn road_fog(w: vec3f, d: f32, f: vec4f, hr: f32) -> vec4f {
  let k = (f.g - w.y) / f.b; if (f.r < 1e-5 || k < -2.2) { return vec4f(0.0); }
  let q = (w - vec3f(U.b.x, 0.0, U.b.y)) / 8192.0; let px = 0.065 * d * f32(textureDimensions(nA).x); let la = log2(max(px / 745.0, 1.0)); let lb = log2(max(px / 134.0, 1.0));
  let a = n3(vec3f(q.x * 11.0, w.y / 520.0 + frame.time * 0.0007, q.z * 11.0), la); let b = n3(vec3f(q.z * 61.0, w.y / 80.0 - frame.time * 0.0040, q.x * 61.0), lb);
  let r = min(max(f.g - w.y, 0.0) * 3.2, 110.0) / 8192.0; let a2 = n3(vec3f((q.x + frame.sunDir.x * r) * 11.0, f.g / 520.0 + frame.time * 0.0007, (q.z + frame.sunDir.z * r) * 11.0), la + 0.5).g; // the billow that stands in the way of the sun
  let x = k + (a.g - 0.5) * 3.4 + (b.g - 0.5) * 1.5; let e = sat(x); let v = sat((a.g * 0.45 + b.g * 0.55 - 0.5) * 4.2 + 0.5); let drift = max(1.0 + (b.g - 0.5) * 5.5 + (a.g - 0.5) * 2.5, 0.2); // drifts shade each other: without it dense fog is one flat tone
  var m = f.r * e * e * (3.0 - 2.0 * e) * mix(1.0, 2.6 * v * v, f.a) * mix(1.0, mix(0.38, 1.0, smoothstep(10.0, mix(46.0, 85.0, smoothstep(0.030, 0.045, f.r)), d)), smoothstep(0.009, 0.015, f.r)); var fine = 1.0; // where it is thick, the trunks and stones beside the road stay readable
  if (f.r > 0.045 && d < 160.0) { // a dense core: you see 15 to 25 m, so the shapes have to be that small, wisps of 4 to 12 m that open and close the view; darker down by the road
    let s = smoothstep(0.045, 0.11, f.r); let c = n3(vec3f(q.z * 211.0 + a.g * 0.5, w.y / 26.0 - frame.time * 0.013, q.x * 211.0), max(log2(px / 38.8), 0.0)); let z = sat((c.g * 0.50 + c.b * 0.15 + b.g * 0.35 - 0.5) * 4.6 + 0.5);
    m *= mix(1.0, 0.24 + 1.45 * z * z, s) * mix(1.0, 0.45, s * smoothstep(16.0, 3.0, d)); // the few metres round a moving car are stirred up: the road in front of the bonnet stays readable
    fine = mix(1.0, (1.45 - 0.85 * z) * mix(0.40, 1.12, smoothstep(-1.0, 11.0, hr)), s); }
  return vec4f(m, f.r * f.b * vec2f(fog_above(k + (a2 - 0.5) * 3.4) / 0.1564, fog_above(x)) * drift * (1.0 - 0.15 * f.a), fine);
}
// what far mist looks like: the skylight close by, the pale sky low over the horizon far away (blurred, without the clouds), so that it never outshines the sky behind it and is warm on the side of the sun
fn far_sky(dir: vec3f, amb: vec3f, d: f32, lit: f32) -> vec3f { let k = smoothstep(90.0, 1500.0, d); let c = textureSampleLevel(envCube, sClamp, normalize(vec3f(dir.x, max(dir.y, 0.0) + 0.16, dir.z)), 0.5 * f32(textureNumLevels(envCube) - 1u)).rgb; let f = mix(amb, c * 0.68, 0.85 * k); return mix(mix(vec3f(luma(f)), f, 0.42) * vec3f(0.85, 0.97, 1.16), f, max(lit, smoothstep(1500.0, 5000.0, d))); } // in the shade cold, warm where the sun reaches
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = vec3f(textureDimensions(o)); let fi = u32(frame.frameIndex) % 16u; let j = mix(vec3f(0.0, 0.0, 0.5), vec3f(fract(vec2f(0.7548777, 0.5698403) * f32(fi)) - 0.5, 0.2 + 0.6 * fract(0.5 + f32(fi) * 0.61803399)), U.c.x); // the same for all cells: a jitter that differs from cell to cell shows as a grid of dots in thick fog
  let uv = (vec2f(id.xy) + 0.5 + j.xy) / dim.xy; let e = vec3f((uv * 2.0 - 1.0) * vec2f(1.0, -1.0) * U.tan.xy, -1.0);
  let V = transpose(mat3x3f(U.view[0].xyz, U.view[1].xyz, U.view[2].xyz)); let dir = V * normalize(e);
  // where this cell was in the last frame. Every other block of four layers only takes that over, the next frame it is the turn of the others: fog drifts slowly, and the light is the dear part
  var old = vec4f(0.0); var known = false; if (U.a.x > 0.0) { let c2 = V * normalize(vec3f(((vec2f(id.xy) + 0.5) / dim.xy * 2.0 - 1.0) * vec2f(1.0, -1.0) * frame.tanHalf, -1.0)) * FOG_N * exp2(FOG_LR * (f32(id.z) + 0.5) / dim.z) + frame.camDelta;
    let p2 = frame.prevViewProjNJ * vec4f(c2, 1.0); let huv = vec3f(p2.xy / p2.w * vec2f(0.5, -0.5) + 0.5, log2(max(length(c2), 0.01) / FOG_N) / FOG_LR);
    if (p2.w > 0.0 && all(huv > vec3f(0.0)) && all(huv < vec3f(1.0))) { known = true; old = textureSampleLevel(hist, sClamp, huv, 0.0); } }
  if (known && U.a.x > 0.5 && frame.flashDir.w < 0.01 && ((id.z >> 2u) + u32(frame.frameIndex)) % 2u == 1u) { textureStore(o, id, old); return; }
  let d = FOG_N * exp2(FOG_LR * (f32(id.z) + j.z) / dim.z) * select(1.0, (f32(id.z) + j.z), id.z == 0u); let rel = dir * d; let w = rel + frame.camPos; let y = w.y;
  let g = textureSampleLevel(groundT, sRep, w.xz / WORLD, 0.0); let a = air(max(y, 0.0));
  if (y - g.r < -30.0 - 0.14 * d) { textureStore(o, id, vec4f(0.0, 0.0, 0.0, air_ext(max(y, 0.0)))); return; } // deep inside the mountain: nobody will ever see it
  let mk = select(mix(U.a.w, 1.0, smoothstep(500.0, 2400.0, d)), 0.0, U.a.w <= 0.0); /* clean air near the road, haze only far away */ let gk = U.c.w; let bl = U.tan.w; var lh = 0.0; if (U.a.y < 0.999) { lh = (1.0 - U.a.y) * mk * light_haze(w, d, g) * (1.0 + 2.4 * gk) * (1.0 - 0.70 * bl); } let haze = mk * 7.0e-5 * exp(-max(y - U.a.z, -100.0) / 300.0) * (1.0 - 0.4 * bl) * (1.0 - U.a.y); /* in the blue stretches the air is clean between the banks */ var dr = vec2f(0.0, 1.0); var hl = vec2f(0.0, 1.0); let op = U.a.y; let P = n3(vec3f((w.x - U.b.x) / 4096.0, 0.31, (w.z - U.b.y) / 4096.0), 0.0); if (y < 560.0 && U.a.w > 0.0) { dr = droplets(w, d, g, P); if (op > 0.001) { hl = highland(w, d, g, P); hl.x *= op; } } let mist = dr.x * max(mk, 0.6 * bl);
  let rf = road_fog(w, d, textureSampleLevel(roadT, sRep, w.xz / WORLD, 0.0), y - g.r); let sh = textureSampleLevel(shadowHTex, sRep, w.xz / WORLD, 0.0).rg; let pw = max(sh.g, 0.5);
  var lit = max(smoothstep(-pw, pw, y - sh.r), frame.flashDir.w * (1.0 - smoothstep(180.0, 700.0, d))) * storm_sun(rel); let rn = rain_air(w, rel, d); var ct = vec3f(0.0); if (d > 130.0 && y - g.r < 460.0 && U.d.x > 0.0) { let uc = (vec2f(id.xy) + 0.5) / dim.xy; ct = crest(V * normalize(vec3f((uc * 2.0 - 1.0) * vec2f(1.0, -1.0) * U.tan.xy, -1.0)), f32(id.z), dim.z); } if (lit > 0.0 && d < 200.0) { let z0 = FOG_N * exp2(FOG_LR * f32(id.z) / dim.z); lit *= casc_sun(dir, select(z0, 0.3, id.z == 0u), FOG_N * exp2(FOG_LR * (f32(id.z) + 1.0) / dim.z), j.z); }
  let c = dot(dir, frame.sunDir); let pr = 0.0596831 * (1.0 + c * c); let pm = 0.62 * hg(c, 0.70) + 0.38 * hg(c, 0.05);
  let L1 = envSH[1].rgb * dir.y + envSH[2].rgb * dir.z + envSH[3].rgb * dir.x; let amb0 = max(envSH[0].rgb + L1 * 0.75, vec3f(0.01)); // valley air sees mostly the upper sky, not the bright horizon
  let up = env_sh(vec3f(0.0, 1.0, 0.0)); let ws = storm_sky(rel) * U.tan.z; /* z: takes back the extra light that open shade gets on the ground, or the mist would outshine the sky behind it */ let amb = mix(up, amb0, 0.30 + 0.35 * lit) * ws;
  let sigR = AIR_R * a.x; let sigM = AIR_M * a.y; let E = frame.sunColor * lit * exp(-0.4 * rf.y);
  // open country: haze that climbs in uneven clouds up to the ridges and into the lowest part of the sky, so that the skyline is lost in places
  let soft = smoothstep(-pw - 34.0, pw + 34.0, y - sh.r) * storm_sun(rel); // the edge of the mountain's shadow in the mist is wide, not a line
  var veil = 0.0; var far = vec3f(0.0); if (op > 0.001) { veil = op * 2.6e-4 * exp(-max(y - U.a.z - 60.0, 0.0) / 340.0) * mix(0.25, 1.9, smoothstep(0.34, 0.66, P.b)) * smoothstep(300.0, 1800.0, d); } if (hl.x + veil + ct.x > 1.0e-6) { far = far_sky(dir, amb, d, lit); }
  // the cloud on the hill tops: with the sun behind us it is pale gold where the light falls on it, else the colour of the sky round it, paler, a little darker towards its foot
  var cs = vec3f(0.0); if (ct.x > 0.0) { let Es = frame.sunColor * soft * exp(-0.4 * rf.y); let pale = mix(vec3f(luma(Es)), Es, 0.62); let k0 = 0.42 * f32(textureNumLevels(envCube) - 1u); let sk = textureSampleLevel(envCube, sClamp, normalize(vec3f(dir.x, max(dir.y, 0.0) + 0.12, dir.z)), k0).rgb; let l0 = luma(sk); let base = mix(vec3f(l0) * vec3f(0.97, 1.0, 1.05), sk, 0.45); /* a cloud is as bright as the sky round it: a summit goes out in it, nothing dark hangs in the air */
    cs = base * CLOUD * mix(0.80, 1.08, sat(ct.z)) + pale * 0.032 * smoothstep(0.35, -0.8, c) * (0.66 * exp(-0.60 * ct.y) + 0.34 * exp(-0.14 * ct.y)) + fog_glow(c, 1.6 + ct.y) * 0.05 * soft; cs *= min(1.0, 1.35 * CLOUD * l0 / max(luma(cs), 1.0e-5)); } // and never a lamp: the sun behind it only warms it
  // air and fine haze scatter blue, fog droplets are white
  let S = (E * pr + amb) * sigR + (E * pm + amb * vec3f(0.80, 0.95, 1.18)) * (sigM + haze) + (fog_glow(c, 0.6 - log(max(dr.y, 1e-3))) * lit * exp(-0.4 * rf.y) + amb * (0.60 + 0.40 * dr.y)) * mist
    + (fog_glow(c, rf.y) * lit + fog_sky(dir, rf.z) * rf.w * ws) * rf.x
    + (E * (0.30 * hg(c, 0.76) + 0.21 * hg(c, 0.50) + 0.008) + fog_sky(dir, 0.0) * 0.50 * ws) * lh
    + (fog_glow(c, 0.5 - 1.2 * log(max(hl.y, 1e-3))) * min(0.10 + 0.55 * hl.y, 0.85) * soft * exp(-0.4 * rf.y) + far * (0.38 + 0.52 * hl.y) * mix(0.80, 1.14, smoothstep(0.32, 0.66, P.b))) * hl.x + (E * pm + far) * veil + cs * ct.x
    + (E * (0.55 * hg(c, 0.88) + 0.30 * hg(c, 0.55)) + fog_sky(dir, 0.6) * 0.92 * ws) * rn; let ext = air_ext(max(y, 0.0)) + haze + veil + mist + hl.x + ct.x + rf.x + lh + rn; // haze: warm towards the sun, cold and dark in the shade
  var r = vec4f(S, ext);
  if (gk > 0.001) { let h = dir.xz / max(length(dir.xz), 0.02); let a = acos(clamp(dot(h, vec2f(sin(U.c.z), -cos(U.c.z))), -1.0, 1.0)); let el = max(asin(clamp(dir.y, -1.0, 1.0)), 0.0); // the fog drinks the glow: brightest low over the road ahead
    let L = vec3f(7.4, 4.15, 1.40) * exp(-a * a / 0.075) * exp(-el / 0.13) + vec3f(2.9, 1.53, 0.49) * exp(-a * a / 0.42) * exp(-el / 0.24) + vec3f(0.40, 0.21, 0.085) * exp(-a * a / 2.2) * exp(-el / 0.5); r = vec4f(r.rgb + gk * L * (rf.x * clamp(rf.w * 0.5, 0.35, 1.2) + lh + mist + hl.x + 0.6 * ct.x + rn * 0.6), ext); }
  if (known) { r = mix(r, old, select(U.a.x, U.a.x * U.a.x, U.a.x > 0.5)); } // seen half as often, it follows twice as fast
  textureStore(o, id, r); }
`;
export const FOG_INTEGRATE = FOGU + AIR + /* wgsl */`
@group(1) @binding(0) var<uniform> U: FU; @group(1) @binding(1) var i: texture_3d<f32>; @group(1) @binding(2) var o: texture_storage_3d<rgba16float, write>; @group(1) @binding(3) var m: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let n = i32(textureDimensions(i).z); let dim = vec2f(textureDimensions(i).xy);
  if (any(id.xy >= textureDimensions(i).xy)) { return; } let at = vec2u(id.x, id.y + u32(U.c.y));
  let V = transpose(mat3x3f(U.view[0].xyz, U.view[1].xyz, U.view[2].xyz)); let dy = (V * normalize(vec3f(((vec2f(id.xy) + 0.5) / dim * 2.0 - 1.0) * vec2f(1.0, -1.0) * U.tan.xy, -1.0))).y;
  var L = vec3f(0.0); var T = 1.0; var ML = vec3f(0.0); var MT = 1.0; var z0 = 0.0;
  for (var k = 0; k < n; k++) { let z1 = FOG_N * exp2(FOG_LR * f32(k + 1) / f32(n)); let dz = z1 - z0; let s = textureLoad(i, vec3i(vec2i(id.xy), k), 0); let e = max(s.a, 1e-8); let t = exp(-e * dz); L += T * s.rgb * (1.0 - t) / e; T *= t;
    let em = max(e - air_ext(max(frame.camPos.y + dy * (z0 + z1) * 0.5, 0.0)), 0.0); let tm = exp(-em * dz); ML += MT * s.rgb * (1.0 - tm) / e; MT *= tm; z0 = z1;
    textureStore(o, vec3u(at, u32(k)), vec4f(L, T)); }
  textureStore(m, at, vec4f(ML, MT)); }
`;

/* ------------------------------------------------------------------ environment light */
const FACE = /* wgsl */`
fn face_dir(f: u32, uv: vec2f) -> vec3f { let s = uv.x * 2.0 - 1.0; let t = uv.y * 2.0 - 1.0; switch (f) { case 0u: { return normalize(vec3f(1.0, -t, -s)); } case 1u: { return normalize(vec3f(-1.0, -t, s)); } case 2u: { return normalize(vec3f(s, 1.0, t)); } case 3u: { return normalize(vec3f(s, -1.0, -t)); } case 4u: { return normalize(vec3f(s, -t, 1.0)); } default: { return normalize(vec3f(-s, -t, -1.0)); } } }
`;
export const FOG_MERGE_CS = /* wgsl */`
// The sun map: r height above which the sun is seen, g its penumbra; b, a the fog stretches; one texture, so that every sunlit surface, the trees, the fog and the shadow casters get
// all of it with one read. The terrain's own shadow is fixed. Over it travel the holes and the shadows of the clouds: in a hole the height sinks below the ground, under a cloud it rises above it.
// Painted a strip per frame. Holes lie away from the road, where the mountain clearly shades it; only the strongest reach across it, with half the sun at most (about one per cent of the shaded road at a time).
struct SU { drift: vec2f, hole: f32, cloud: f32, row: f32, on: f32, p0: f32, p1: f32 };
@group(0) @binding(0) var sR: sampler; @group(0) @binding(1) var a: texture_2d<f32>; @group(0) @binding(2) var b: texture_2d<f32>; @group(0) @binding(3) var o: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var g: texture_2d<f32>; @group(0) @binding(5) var nA: texture_3d<f32>; @group(0) @binding(6) var<uniform> U: SU;
fn n(p: vec3f) -> f32 { return textureSampleLevel(nA, sR, p, log2(f32(textureDimensions(nA).x) / 16.0)).g; } // the coarse forms only: soft pools of light, no speckle
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let px = vec2u(id.x, id.y + u32(U.row)); let uv = (vec2f(px) + 0.5) / vec2f(textureDimensions(o)); var h = textureSampleLevel(a, sR, uv, 0.0).rg;
  if (U.on > 0.5) { let G = textureSampleLevel(g, sR, uv, 0.0); let q = uv - U.drift / 8192.0; let far = smoothstep(0.50, 0.95, G.a);
    let w = n(vec3f(q.x * 3.0, 0.17, q.y * 2.0)) * 0.70 + n(vec3f(q.y * 7.0, 0.53, q.x * 9.0)) * 0.30; let hole = max(smoothstep(0.47, 0.56, w) * far, 0.5 * smoothstep(0.61, 0.69, w)) * U.hole;
    let k = G.r + 70.0 * (1.0 - 2.0 * hole) / max(hole, 0.02); if (k < h.r) { h = vec2f(k, max(h.g, 45.0)); }
    let v = n(vec3f(q.y * 3.0 + 0.3, 0.71, q.x * 2.0)) * 0.65 + n(vec3f(q.x * 9.0, 0.29, q.y * 7.0)) * 0.35; let cl = smoothstep(0.50, 0.59, v) * smoothstep(0.5, 1.0, G.a) * U.cloud;
    let m = G.r + 70.0 * (2.0 * cl - 1.0) / max(1.0 - cl, 0.02); if (m > h.r) { h = vec2f(m, max(h.g, 45.0)); } }
  textureStore(o, px, vec4f(h, textureSampleLevel(b, sR, uv, 0.0).rg)); }
`;
export const ENV_SRC_CS = PANO_WGSL + FACE + /* wgsl */`
@group(0) @binding(0) var sR: sampler; @group(0) @binding(1) var pano: texture_2d<f32>; @group(0) @binding(2) var o: texture_storage_2d_array<rgba16float, write>; @group(0) @binding(3) var<uniform> G: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let n = f32(textureDimensions(o).x); var s = vec3f(0.0);
  for (var k = 0; k < 4; k++) { let d = face_dir(id.z, (vec2f(id.xy) + vec2f(f32(k & 1), f32(k >> 1)) * 0.5 + 0.25) / n); let c = textureSampleLevel(pano, sR, clamp(pano_uv(d), vec2f(-1.0, 0.004), vec2f(2.0, 0.996)), 0.0).rgb; s += mix(min(c, vec3f(24.0)), G.rgb, smoothstep(-0.03, -0.22, d.y)); }
  textureStore(o, id.xy, id.z, vec4f(s * 0.25, 1.0)); }
`;
export const ENV_GGX_CS = FACE + /* wgsl */`
@group(0) @binding(0) var sL: sampler; @group(0) @binding(1) var src: texture_cube<f32>; @group(0) @binding(2) var o: texture_storage_2d_array<rgba16float, write>;
override ROUGH: f32 = 0.5; override COUNT: u32 = 48u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let n = textureDimensions(o).x; if (id.x >= n || id.y >= n) { return; } let N = face_dir(id.z, (vec2f(id.xy) + 0.5) / f32(n)); let a = ROUGH * ROUGH; let sn = f32(textureDimensions(src).x);
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.9); let X = normalize(cross(up, N)); let Y = cross(N, X); var s = vec3f(0.0); var w = 0.0;
  for (var i = 0u; i < COUNT; i++) { let u = (f32(i) + 0.5) / f32(COUNT); let ph = f32(i) * 2.399963; let c2 = (1.0 - u) / (1.0 + (a * a - 1.0) * u); let ct = sqrt(c2); let st = sqrt(max(1.0 - c2, 0.0)); let H = X * (st * cos(ph)) + Y * (st * sin(ph)) + N * ct; let L = 2.0 * ct * H - N; let nl = dot(N, L);
    if (nl > 0.0) { let q = ct * ct * (a * a - 1.0) + 1.0; let D = a * a / (3.14159265 * q * q); let om = 1.0 / (f32(COUNT) * D * 0.25 + 1e-4); let lod = max(0.5 * log2(om / (4.0 * 3.14159265 / (6.0 * sn * sn))) + 0.7, 0.0); s += textureSampleLevel(src, sL, L, lod).rgb * nl; w += nl; } }
  textureStore(o, id.xy, id.z, vec4f(s / max(w, 1e-4), 1.0)); }
`;
export const ENV_SH_CS = FACE + /* wgsl */`
@group(0) @binding(0) var src: texture_2d_array<f32>; @group(0) @binding(1) var<storage, read_write> sh: array<vec4f, 9>; @group(0) @binding(2) var<uniform> G: vec4f;
@compute @workgroup_size(1) fn main() { let n = textureDimensions(src).x; var c: array<vec3f, 9>; var tw = 0.0; for (var i = 0; i < 9; i++) { c[i] = vec3f(0.0); }
  for (var f = 0u; f < 6u; f++) { for (var y = 0u; y < n; y++) { for (var x = 0u; x < n; x++) { let uv = (vec2f(f32(x), f32(y)) + 0.5) / f32(n); let q = uv * 2.0 - 1.0; let w = pow(1.0 + dot(q, q), -1.5); let d = face_dir(f, uv); let l0 = textureLoad(src, vec2u(x, y), f, 0).rgb; let L = mix(vec3f(dot(l0, vec3f(0.25, 0.60, 0.15))) * vec3f(0.96, 1.0, 1.10), l0, 0.72) * w * 0.87; // slightly calmer colour for diffuse light: no purple shadows; a little less of it: the shade stays deep
    tw += w;
    c[0] += L; c[1] += L * d.y; c[2] += L * d.z; c[3] += L * d.x; c[4] += L * d.x * d.y; c[5] += L * d.y * d.z; c[6] += L * (3.0 * d.z * d.z - 1.0); c[7] += L * d.x * d.z; c[8] += L * (d.x * d.x - d.y * d.y); } } }
  let k = 4.0 * 3.14159265 / tw; // radiance SH -> irradiance/pi polynomial, L2 band slightly windowed against ringing
  var b = array<f32, 9>(0.0795775, 0.238732 * 0.6667, 0.238732 * 0.6667, 0.238732 * 0.6667, 1.19366 * 0.21, 1.19366 * 0.21, 0.0994718 * 0.21, 1.19366 * 0.21, 0.298416 * 0.21);
  var g = vec4f(1.0 + G.w, G.rgb); /* first: how much the skylight is raised in open shade, for things that must not glow with it */ for (var i = 0; i < 9; i++) { sh[i] = vec4f(c[i] * k * b[i] * (1.0 + G.w) * select(1.0, 1.0 + 0.45 * min(G.w, 1.0), i > 0) /* in open shade the direction of the skylight is all that models a slope */, select(sh[i].w, g[min(i, 3)], i < 4)); } }
`;
