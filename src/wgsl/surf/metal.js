// Metal trim: brushed lines, micro scratches, handled edges
// Contract: see src/wgsl/surf/README.md. Only this file belongs to its author.
export const METAL_WGSL = /* wgsl */`
fn met_n(q: vec2f, e: f32) -> vec4f { let c = q - 0.5; let i = floor(c); let f = c - i; return noise2(i + vec2f(smoothstep(0.0, 1.0, f.x), smoothstep(e, 1.0 - e, f.y)) + 0.5) * 2.0 - 1.0; } // one fetch: value noise -1..1 with round steps, e makes the steps across steeper
fn met_run(uv: vec2f, len: f32, wid: f32, skew: f32, e: f32) -> vec4f { // noise drawn out along the brushing. Every row starts 0.62 of a cell later than the one before, so ends never line up and the noise tile (128 rows) comes back far away
  let y = (uv.y + uv.x * skew) / wid; return met_n(vec2f(uv.x / len + y * 0.618, y), e); }
fn met_soft(q: vec2f) -> vec2f { // the same without a fetch, for the broad things
  let i = floor(q); var f = q - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash22(i + 0.5), hash22(i + vec2f(1.5, 0.5)), f.x), mix(hash22(i + vec2f(0.5, 1.5)), hash22(i + 1.5), f.x), f.y) * 2.0 - 1.0; }
fn met_stroke(uv: vec2f, row: f32, len: f32, fv: f32, seed: f32) -> vec2f { // single straight grooves of the brush, at most one per row: 0.03 to 0.14 mm wide, soft at both ends. x: tilt across, y: body
  let y = uv.y / row; let r = floor(y); let x = uv.x / len + hash12(vec2f(r, seed)) * 7.0; let c = floor(x); let h = hash22(vec2f(c * 3.1 + seed, r)); let g = hash22(vec2f(r + seed * 5.3, c * 1.7 + 9.0));
  let hl = 0.13 + 0.35 * h.x * h.x; let u = (x - c - 0.5 - (h.y - 0.5) * (0.98 - 2.0 * hl)) / hl; if (abs(u) > 1.0) { return vec2f(0.0); }
  let w0 = 0.000015 + 0.000050 * g.x * g.x * (0.35 + 0.65 * h.x); let w = max(w0, fv * 0.62); let d = (y - r - 0.5 - (g.y - 0.5) * 0.5) * row / w; let t = 1.0 - u * u; let b = exp(-d * d) * t * t * w0 / w; return vec2f(b * d * 1.6, b * select(-1.0, 1.0, fract(g.y * 9.7) > 0.45)); }
fn met_scr(p: vec2f, cell: f32, fp: f32, dens: f32, seed: f32) -> vec3f { // at most one short scratch in a cell: tilt across it (xy) and its body (z)
  let q = p / cell; let c = floor(q); let h = hash22(c + seed); if (h.x > dens) { return vec3f(0.0); } let g = hash22(c * 1.7 + seed + 31.7); let k = fract(h * vec2f(57.3, 7.3));
  let a = (g.x - 0.5) * 2.5; let d = vec2f(sin(a), cos(a)); let L = 0.05 + 0.38 * g.y * g.y; let f = q - c - 0.5 - (vec2f(k.x, h.y) - 0.5) * (0.9 - 2.0 * L); let t = dot(f, d) / L; if (abs(t) > 1.0) { return vec3f(0.0); }
  let w0 = 0.000013 / cell; let w = max(w0, fp / cell * 0.62); let x = (dot(f, vec2f(d.y, -d.x)) + (k.y - 0.5) * 0.05 * L * t * t) / w; let e = 1.0 - t * t; let b = exp(-x * x) * e * w0 / w * (0.25 + 0.75 * k.y); return vec3f(vec2f(d.y, -d.x) * b * x, b); }
fn surf_metal(m: ptr<function, Mt>, s: Sin) { // brushed and satin metal: lines run along T
  if (s.fp > 0.006) { return; } let fv = length(vec2f(s.dx.y, s.dy.y)) + 0.01 * s.fp; // pixel size across the lines
  let wob = vec2f(s.uv.x, s.uv.y + 0.00005 * sin(s.uv.x * 113.0 + s.uv.y * 310.0));
  let kp = 1.0 - smoothstep(0.0025, 0.006, s.fp); let edge = smoothstep(150.0, 900.0, s.curv) * kp;
  // how much of each width the pixel can still show
  let k3 = 1.0 - smoothstep(0.0010, 0.0021, fv); let k2 = 1.0 - smoothstep(0.00030, 0.00060, fv); let k1 = 1.0 - smoothstep(0.00009, 0.00019, fv); let k0 = 1.0 - smoothstep(0.000026, 0.000054, fv);
  // broad: patches of 10 to 40 mm for grease and oxidation, silky bands 3 mm wide
  let rp = vec2f(s.uv.x * 0.97 + s.uv.y * 0.24, s.uv.y * 0.97 - s.uv.x * 0.24); let ks2 = 1.0 - smoothstep(0.0004, 0.0016, s.fp);
  let pt = met_n(rp * vec2f(27.0, 49.0) + 0.22 * sin(rp.yx * vec2f(140.0, 97.0)), 0.0) * kp; let p2 = met_soft(rp * vec2f(61.0, 118.0) + pt.zw * 0.5) * ks2;
  var tilt = 0.0; var lum = 0.0; var ro = 0.0; var brk = 1.0;
  if (k3 > 0.0) { let y = wob.y / 0.0029; let n = met_soft(vec2f(wob.x / 0.047 + y * 0.618, y)) * k3 * (1.0 - 0.55 * k1); tilt += n.x * 0.013; lum += n.y * 0.085; ro += n.x * 0.010; }
  if (k2 > 0.0) { let n = met_run(wob, 0.034, 0.00083, 0.004, 0.12); let a = k2 * (1.0 - 0.5 * k1); tilt += n.x * 0.026 * a; lum += n.y * 0.11 * a; ro += n.w * 0.012 * a; }
  if (k1 > 0.0) { let n = met_run(wob + 0.137, 0.019, 0.00023, -0.006, 0.22); tilt += n.x * 0.036 * k1; lum += (n.y * 0.09 + n.z * abs(n.z) * 0.14) * k1; ro += n.w * 0.014 * k1; brk = sat(0.75 + n.y * 0.9);
    let q = met_stroke(wob, 0.00031, 0.041, fv, 3.0) + met_stroke(vec2f(wob.x, wob.y + wob.x * 0.009), 0.00047, 0.027, fv, 11.0); tilt += q.x * 0.07 * k1; lum += q.y * select(0.36, 0.24, q.y < 0.0) * k1; }
  if (k0 > 0.0) { let n = met_run(wob + 0.291, 0.011, 0.000068, 0.002, 0.15); tilt += n.x * 0.045 * k0; lum += n.y * 0.17 * k0; }
  tilt *= 1.0 - 0.35 * edge; ro += (0.004 * (1.0 - k2) + 0.006 * (1.0 - k1) + 0.004 * (1.0 - k0)) * kp; lum -= 0.027 * kp; // lines too fine for the pixel become roughness
  // finger grease: a little duller and softer; oxidation: a breath of warm and cold
  let gr = smoothstep(-0.60, 0.80, pt.x * 0.85 + p2.x * 0.30) - 0.42; ro += gr * 0.036 * (1.0 - edge); lum -= gr * 0.09 * (1.0 - edge);
  let tint = vec3f(1.0) + vec3f(0.020, 0.002, -0.028) * (pt.y * 0.8 + p2.y * 0.3 + 0.4 * gr);
  // micro scratches across the brushing, in loose groups, broken by the grooves
  var sc = vec3f(0.0); let ks = 1.0 - smoothstep(0.00013, 0.00032, s.fp); if (ks > 0.0) { let dn = 0.46 * smoothstep(-0.5, 0.6, pt.z + p2.y * 0.4) + 0.05; sc = (met_scr(s.uv, 0.0061, s.fp, dn, 3.0) + met_scr(vec2f(s.uv.x * 0.8 - s.uv.y * 0.6, s.uv.x * 0.6 + s.uv.y * 0.8), 0.0093, s.fp, dn, 47.0)) * ks * brk; }
  (*m).N = normalize(s.N + s.B * (tilt + sc.y * 0.20) + s.T * sc.x * 0.20);
  (*m).rough = clamp((*m).rough * (1.0 - 0.15 * edge) + ro, 0.10, 1.0);
  (*m).f0 *= tint * (1.0 + 0.16 * edge);
  (*m).spec *= max(1.0 + lum + sc.z * 0.42, 0.3); (*m).aniso *= 1.0 - 0.7 * sat(sc.z);
}
`;
