// Soft-touch and hard black plastic: moulded grain, scuffs, polished wear
// Contract: see src/wgsl/surf/README.md. Only this file belongs to its author.
// All lengths inside are millimetres. Every layer has its own fade by the pixel footprint; the light a faded grain would have spread stays in the roughness, so the highlight is equally wide and bright near and far.
export const PLASTIC_WGSL = /* wgsl */`
fn pla_gn(p: vec2f, r: vec2f) -> vec3f { // gradient noise from ONE gather of the noise texture: slope xy, value. r = cos, sin of the turn of its lattice
  let q = vec2f(r.x * p.x - r.y * p.y, r.y * p.x + r.x * p.y); let i = floor(q); let f = q - i; let a = textureGather(0, noiseTex, sRep, (i + 1.0) / 128.0) * 6.2831853; let c = cos(a); let s = sin(a);
  let ga = vec2f(c.w, s.w); let gb = vec2f(c.z, s.z); let gc = vec2f(c.x, s.x); let gd = vec2f(c.y, s.y); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let va = dot(ga, f); let vb = dot(gb, f - vec2f(1.0, 0.0)); let vc = dot(gc, f - vec2f(0.0, 1.0)); let vd = dot(gd, f - 1.0); let k = va - vb - vc + vd;
  let g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2f(vb, vc) - va);
  return vec3f(r.x * g.x + r.y * g.y, r.x * g.y - r.y * g.x, va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k);
}
fn pla_pits(p: vec2f) -> vec3f { // spark-eroded grain: round craters of mixed size and depth with a few grains left standing between them. Slope xy, height round 0
  let i = floor(p); let f = p - i; var o = vec3f(0.0);
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let c = vec2f(f32(x), f32(y)); let h = hash22(i + c); let e = fract(h.x * 61.7 + h.y * 113.3); let r = 0.50 + 0.45 * h.y * e; let d = c + h - f; let t = 1.0 - dot(d, d) / (r * r);
    if (t > 0.0) { o -= vec3f(d * (6.0 * t * t / r), r * t * t * t) * select(0.55 + 0.6 * e, -0.80, e > 0.66); } } }
  return vec3f(o.xy / (1.0 + 0.22 * dot(o.xy, o.xy)), o.z); // no pinholes: the steepest flanks are eased
}
fn pla_hair(p: vec2f, r: vec2f, cell: f32, w: f32, seed: f32, lines: f32) -> vec3f { // short, slightly bent hairlines, at most one group per cell: slope across the line xy, strength
  let q = vec2f(r.x * p.x - r.y * p.y, r.y * p.x + r.x * p.y) / cell; let i = floor(q); let h = hash22(i + seed); if (h.x > 0.62) { return vec3f(0.0); }
  let j = hash22(i + seed + 17.3); let a = (h.y - 0.5) * 2.6 + step(0.5, j.x) * 1.5708; let c = cos(a); let s = sin(a); let d = (q - i - 0.5 - (j - 0.5) * 0.30) * cell; let len = cell * (0.12 + 0.26 * h.x / 0.62);
  let x = dot(d, vec2f(c, s)); var y = dot(d, vec2f(-s, c)) + (j.y - 0.5) * 0.35 * x * x / len; var l = len; var v = j.x; if (lines > 1.0) { let g = 0.55; let k = clamp(round(y / g), -lines, lines); let z = hash22(vec2f(k, h.y * 97.0)); y -= g * (k + (z.x - 0.5) * 0.7); l = len * (0.25 + 0.75 * z.y); v = z.x; }
  let u = (x + (v - 0.5) * (len - l)) / l; let e = y / w; let m = exp(-e * e) * smoothstep(-1.0, 0.2, u) * smoothstep(1.0, 0.6, u) * (0.35 + 0.65 * v); return vec3f(vec2f(-s, c) * e * m, m);
}
fn surf_plastic(m: ptr<function, Mt>, s: Sin) { // soft-touch black plastic of the dash, keys, pods, vents
  let fp = s.fp * 1000.0; if (fp > 4.0) { return; } let fs = sat(2.2 - fp * 0.55); let p = s.uv * 1000.0;
  // --- where hands have been: soft irregular patches, folded by the slow waves so that no lattice shows
  let w = pla_gn(p / 8.3, vec2f(0.829, 0.559)); let q = p / 17.0 + w.xy * 0.08; let qi = floor(q); let qf = q - qi; let n = noise2(qi + qf * qf * (3.0 - 2.0 * qf) + 0.5);
  let edge = smoothstep(40.0, 320.0, s.curv); let hand = smoothstep(0.30, 0.80, n.x * 0.75 + 0.25 * n.y + w.z * 0.30); let wear = sat(hand * 0.75 + edge * (0.45 + 0.5 * n.z)); let open = smoothstep(0.25, 0.75, s.ao);
  // --- soft unevenness of the moulding, waves of 3 to 12 mm, stronger here and weaker there: a highlight never runs perfectly straight
  var g = w.xy * 0.0050 * fs; var mot = 0.0; let fw = sat(2.2 - fp * 1.7); if (fw > 0.0) { let v = pla_gn(p / 2.6 + w.xy * 0.5, vec2f(-0.276, 0.961)) * fw * (0.4 + 1.2 * n.w); g += v.xy * 0.0026; mot = v.z; }
  // --- moulded grain: round pits; over them a mottling that packs the grain tighter here and looser there and still reads where single pits are too small
  var lost = 0.0; var hgt = 0.0; let fb = sat((0.38 - fp) / 0.14); let fa = sat((0.20 - fp) / 0.11); let k = 1.0 - 0.45 * wear;
  if (fb > 0.0) { let b = pla_gn(p / 0.74 + w.xy * 0.4, vec2f(0.454, -0.891)); g += b.xy * 0.014 * fb * k; hgt += b.z * 1.15 * fb * k;
    if (fa > 0.0) { let a = pla_pits(vec2f(p.x * 0.921 - p.y * 0.389, p.x * 0.389 + p.y * 0.921) / 0.43); let c = fa * k * (1.0 - 0.6 * b.z); g += vec2f(a.x * 0.921 + a.y * 0.389, a.y * 0.921 - a.x * 0.389) * 0.170 * c; hgt += a.z * 1.2 * c; lost = 0.0088 * c * c; } }
  // --- hairlines and one kind of light scuff
  let fh = sat(1.5 - fp * 1.5) * open; var line = 0.0;
  if (fh > 0.0) { let lw = max(0.055, fp * 0.55); let h = pla_hair(p, vec2f(0.966, 0.259), 23.0, lw, 3.0, 1.0) + pla_hair(p, vec2f(0.743, -0.669), 14.0, lw, 41.0, 1.0) * 0.7 + pla_hair(p, vec2f(0.559, 0.829), 47.0, lw, 77.0, 5.0) * 0.6; let c = 0.055 / lw * fh; line = h.z * c; g += h.xy * c * 0.08; }
  // --- together
  let r0 = (*m).rough; let r2 = r0 * r0; var rough = sqrt(sqrt(max(r2 * r2 - 2.0 * lost, 0.012))) + (0.027 - 0.068 * wear + (n.w - 0.5) * 0.034) * fs - hgt * 0.02 - line * 0.12;
  (*m).N = normalize((*m).N - s.T * g.x - s.B * g.y); (*m).spec *= 1.0 + hgt * 0.32 + mot * 0.12 + line * 0.45; (*m).alb *= 1.0 + hgt * 0.25;
  // --- a trace of dust down in the gaps
  let dust = (1.0 - smoothstep(0.15, 0.70, s.ao)) * (0.35 + 0.65 * n.y) * (1.0 - hgt * 0.6) * fs; (*m).alb += vec3f(0.0050, 0.0046, 0.0041) * dust; rough += 0.10 * dust; (*m).rough = clamp(rough, 0.25, 0.95);
}
`;
