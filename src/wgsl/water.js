// Still, cold mountain water. A mirror first: calm water shows the far shore line by line, a breeze roughens it in patches, and there the picture is drawn out up and down until only the
// tone of it is left. At your feet, where one looks into the water and not along it, the stones of the bottom.
import { MARCH_WGSL } from '../roadsurface.js';
import { PROBE_WGSL } from '../probe.js';
const HEAD = /* wgsl */`
struct WU { cam: vec4f /* camera xz on the lake's copy of the world, level of the water from the camera, time */, k: vec4f /* rain, wind drift xz (m), free */ };
@group(1) @binding(0) var<uniform> U: WU;
@group(1) @binding(1) var ripT: texture_2d<f32>; // rg: slope of small wind waves (roadsurface.js)
struct V { @builtin(position) p: vec4f, @location(0) rel: vec3f };
@vertex fn vs(@location(0) w: vec2f) -> V { var o: V; o.rel = vec3f(w.x - U.cam.x, U.cam.z, w.y - U.cam.y); o.p = clip_of(o.rel); return o; }
fn vn(p: vec2f) -> vec4f { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * f * (f * (f * 6.0 - 15.0) + 10.0) + 0.5) / 128.0, 0.0); }
struct W { s: vec2f, v: f32 }; // slope of the surface, and the variance of the slopes that are too small for this pixel
fn rip(p: vec2f, dx: vec2f, dy: vec2f, t: f32) -> vec2f { return (textureSampleGrad(ripT, sRep, p / t, dx / t, dy / t).xy - 0.5) / 0.085; } // rms 1
fn waves(w: vec2f, dx: vec2f, dy: vec2f) -> W { let t = U.cam.w; let o = U.k.yz;
  let a = vn((w + o * 1.7) * vec2f(0.0078, 0.0190) + 5.3); let b = vn((w.yx + o) * vec2f(0.052, 0.031) + 1.7); let g = smoothstep(0.50, 0.66, a.r * 0.62 + b.g * 0.38 - 0.02); // where the breeze touches down: long patches with ragged edges
  let s1 = 0.0030 + 0.034 * g * (0.45 + 0.55 * b.b) + 0.020 * U.k.x; let s2 = 0.0022 + 0.016 * g + 0.006 * U.k.x; let s3 = 0.0026 + 0.0030 * a.b; // ripples of a hand, wavelets of half a metre, slow swell that bends the picture
  let f = max(dot(dx, dx), dot(dy, dy)); let q = f / vec3f(0.045, 0.42, 9.0); let k = 1.0 / (1.0 + q * q); // what of each the pixel can still show
  var s = vec2f(0.0); if (k.x > 0.02) { s += rip(w + vec2f(0.21, 0.34) * t, dx, dy, 1.9) * s1; } if (k.y > 0.02) { let p = vec2f(0.8 * w.x + 0.6 * w.y, 0.8 * w.y - 0.6 * w.x); let r = rip(p + vec2f(-0.17, 0.42) * t, vec2f(0.8 * dx.x + 0.6 * dx.y, 0.8 * dx.y - 0.6 * dx.x), vec2f(0.8 * dy.x + 0.6 * dy.y, 0.8 * dy.y - 0.6 * dy.x), 7.3); s += vec2f(0.8 * r.x - 0.6 * r.y, 0.6 * r.x + 0.8 * r.y) * s2; } s += rip(w.yx + vec2f(0.30, 0.22) * t, dx.yx, dy.yx, 41.0).yx * s3;
  return W(s, dot(vec3f(s1 * s1, s2 * s2, s3 * s3), 1.0 - k)); }
struct Look { R: vec3f, F: f32, e: f32, sig: f32, N: vec3f }; // mirrored ray, how much is mirrored, sine of the angle one looks down at, spread of the small slopes
fn look(rel: vec3f, w: W) -> Look { let d = length(rel); let V = -rel / d; let e = max(V.y, 0.002); let sig = sqrt(w.v); let hv = V.xz / max(length(V.xz), 1e-3); // looking along the water one sees the sides of the ripples that face us: they mirror what stands higher
  let s = w.s - hv * (w.v / (e + 1.2 * sig)); let N = normalize(vec3f(-s.x, 1.0, -s.y)); var R = reflect(-V, N); R = normalize(vec3f(R.x, max(R.y, 0.003), R.z)); return Look(R, 0.02 + 0.98 * pow(1.0 - min(max(dot(N, V), 0.0) + 0.45 * sig, 1.0), 5.0), e, sig, N); }
fn sun_on(rel: vec3f, L: Look) -> vec3f { let V = normalize(-rel); if (dot(V.xz, frame.sunDir.xz) > 0.2) { return vec3f(0.0); } return min(spec_ggx(L.N, V, frame.sunDir, sqrt(1.41 * max(L.sig, 0.006)), vec3f(0.02)), vec3f(12.0)) * frame.sunColor * terrain_sun(rel); }
fn deep() -> vec3f { return env_diffuse(vec3f(0.0, 1.0, 0.0)) * vec3f(0.0085, 0.0165, 0.0175); } // what comes back out of forty metres of clear cold water
`;
export const WATER_WGSL = HEAD + /* wgsl */`
@group(1) @binding(2) var tBelt: texture_2d<f32>;
@group(1) @binding(3) var sceneC: texture_2d<f32>;
@group(1) @binding(4) var sceneZ: texture_depth_2d;
@group(1) @binding(5) var<storage, read> tiles: array<vec2f>;
` + PROBE_WGSL + MARCH_WGSL + /* wgsl */`
fn bed_y(uv: vec2f) -> f32 { return rel_from_depth(uv, textureLoad(sceneZ, vec2i(clamp(uv * frame.res, vec2f(0.0), frame.res - 1.0)), 0)).y; }
@fragment fn fs(v: V) -> Out { let d = length(v.rel); let w = v.rel.xz + U.cam.xy; let S = waves(w, dpdx(v.rel.xz), dpdy(v.rel.xz)); let L = look(v.rel, S); let uv0 = v.p.xy * frame.invRes; let V0 = -v.rel / d;
  // the far shore and the sky: a ray through the picture; what the picture does not hold comes from the belt round the car
  let rf = sqrt(1.41 * L.sig); var env = probe_from(v.rel, L.R, clamp(rf, 0.21, 0.42)); /* the belt is coarse: only its soft tones */ var mir = vec4f(0.0); let H = march(v.rel + vec3f(0.0, 0.02 + d * 0.0003, 0.0), L.R);
  if (H.conf > 0.0) { let sy = min(2.0 * L.sig * H.dist / (H.dist + d) * 0.5 * frame.res.y / frame.tanHalf.y, 0.09 * frame.res.y); mir = mirrored(H, L.R, sy, sy * L.e + 0.35, ign_t(v.p.xy)); mir = vec4f(min(mir.rgb, vec3f(40.0)), mir.a * H.conf * smoothstep(0.0, 0.16, H.uv.y)); }
  // into the water: the ray breaks and goes steeply down, so the bottom that shows lies nearly under the place one looks at
  let h0 = v.rel.y - bed_y(uv0); var body = deep(); if (h0 < 14.0) { let T = refract(-V0, L.N, 0.75); var h = min(h0, 1.0); var q = uv0; for (var i = 0; i < 2; i++) { let c = clip_of(v.rel + T * (h / max(-T.y, 0.3))); q = c.xy / c.w * vec2f(0.5, -0.5) + 0.5; let e = v.rel.y - bed_y(q); if (e < 0.0) { h = 9.0; break; } /* something that stands out of the water, not the bottom: its foot is dark */ h = mix(h, e, 0.75); }
    if (h < 4.5) { let b = scene_at(sceneC, q, 0.0); let top = 0.66 * luma(env_diffuse(vec3f(0.0, 1.0, 0.0))) + 0.02; let l = luma(b.rgb); body = mix(body, b.rgb * min(1.0, (top + 0.25 * l) / max(l, 1e-4)), exp(-h * vec3f(2.30, 1.65, 1.55)) * b.a * (1.0 - smoothstep(3.0, 4.5, h))); /* a low sun hardly gets down there: no stone may shine up */ } }
  let f = fog_at(v.rel); let k = L.F * mir.a; var c = (body * (1.0 - L.F) + env * (L.F - k) + sun_on(v.rel, L)) * f.a + f.rgb * (1.0 - k) + mir.rgb * k; // the mirrored picture has all the haze of its way already
  c = mix(scene_at(sceneC, uv0, 0.0).rgb, c, smoothstep(0.0, 0.05, h0)); // it runs out over the gravel, no cut line
  let far = v.rel - V0 * select(0.0, min(H.dist, 4000.0), k > 0.45); return Out(vec4f(c, 1.0), velocity_of(far, far + frame.camDelta)); } // a mirror image moves like the thing mirrored
`;
// for the mirrors of the car and the belt: sky, and the land from the height map
export const WATER_LITE_WGSL = HEAD + /* wgsl */`
@group(1) @binding(2) var hTex: texture_2d<f32>;
@fragment fn fs(v: V) -> Out { let w = v.rel.xz + U.cam.xy; let d = length(v.rel); let L = look(v.rel, waves(w, dpdx(v.rel.xz), dpdy(v.rel.xz))); var m = env_specular(L.R, clamp(sqrt(1.41 * L.sig), 0.05, 0.4)); var t = 24.0;
  for (var i = 0; i < 12; i++) { let p = v.rel + L.R * t; let q = vec2i(floor((p.xz + U.cam.xy) / 16.0)) & vec2i(511); let y = textureLoad(hTex, q, 2).r; if (p.y + frame.camPos.y < y) { let gx = textureLoad(hTex, (q + vec2i(1, 0)) & vec2i(511), 2).r - y; let gz = textureLoad(hTex, (q + vec2i(0, 1)) & vec2i(511), 2).r - y; let n = normalize(vec3f(-gx, 16.0, -gz)); let P = vec3f(p.x, y - frame.camPos.y + 2.0, p.z); m = apply_fog(vec3f(0.055, 0.048, 0.030) * (env_diffuse(n) + frame.sunColor * sat(dot(n, frame.sunDir)) * terrain_sun(P) / PI), P); break; } t *= 1.42; }
  return Out(vec4f(apply_fog(m * L.F + deep() * (1.0 - L.F) + sun_on(v.rel, L), v.rel), 1.0), vec2f(0.0)); }
`;
