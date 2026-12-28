// Gloss black: hairline scratches, finger marks, dust
// Contract: see src/wgsl/surf/README.md. Only this file belongs to its author.
//
// All haze is added as the fourth power of the coat roughness (alpha squared). For a thin scratch that is the exact filter: a pixel
// that is 10% scratch glows like 10% of the scratch, and far away the layers melt into one even haze with the same light in it.
export const GLOSS_WGSL = /* wgsl */`
fn glo_n(q: vec2f) -> vec4f { let i = floor(q); let f = q - i; return noise2(i + 0.5 + f * f * f * (f * (f * 6.0 - 15.0) + 10.0)); } // four smooth random fields in one fetch, no bilinear facets
fn glo_rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x + s * p.y, c * p.y - s * p.x); }
fn glo_print(uv: vec2f, e: vec4f, n: vec4f, fp: f32) -> vec2f { // finger marks: cover 0..1, ridge pattern -1..1 (only very close)
  let far = sat(2.0 - fp / 0.0030); if (far <= 0.0) { return vec2f(0.0); } let q = glo_rot(uv, 0.41) / 0.042; let row = floor(q.y); let c = vec2f(floor(q.x + hash12(vec2f(row, 3.7)) * 7.0), row); let h = hash22(c + 17.3); if (h.x > 0.40) { return vec2f(0.0); }
  let g = hash22(c + 91.7); let i = vec2f(q.x + hash12(vec2f(row, 3.7)) * 7.0, q.y) - c - 0.5; let o = i - (g - 0.5) * 0.30; let a = 0.5 + (h.y - 0.5) * 2.0; var v = glo_rot(o * 0.042, a); // the hand comes from the driver's side, so they lean alike
  v.x += v.y * v.y * 14.0; let drag = step(0.6, g.x); let r = vec2f(0.0058, 0.0074 + 0.0022 * drag) * (0.90 + 0.25 * g.y); let d = length(v / r) + (e.z - 0.5) * 0.62 + (n.z - 0.5) * 0.22;
  let press = 0.25 + 0.75 * sq(h.x / 0.40); let m = (1.0 - smoothstep(0.35, 1.15, d)) * (0.40 + 0.60 * smoothstep(0.15, 0.70, e.w * 0.7 + n.w * 0.4 + v.x * 25.0)) * press * far * sat((0.5 - max(abs(i.x), abs(i.y))) * 12.0); /* pressed harder on one side */ let k = sat(1.6 - fp / 0.00012) * (1.0 - drag); var w = 0.0;
  if (k > 0.0 && m > 0.0) { let y = v.y + 0.0012; let u = v.x + 0.0005 + 45.0 * sq(min(y, 0.0)) + (e.w - 0.5) * 0.0009; // a loop: arches over the core, legs that run out to one side
    w = sin(length(vec2f(u, max(y, 0.0) * 0.82)) * 6.2832 / 0.00047 + (n.z + n.w) * 3.4 + e.z * 4.0) * k * smoothstep(0.25, 0.65, n.z * 0.6 + n.w * 0.5); }
  return vec2f(m, w);
}
fn surf_gloss(m: ptr<function, Mt>, s: Sin) { // piano black, lacquered trim: (*m).coat is the mirror layer, coatR its roughness
  let uv = s.uv; let fp = s.fp; var tilt = vec2f(0.0); var a2 = sq(sq((*m).coatR)); var dull = 0.0; var cut = 0.0;
  if (fp > 0.006) { (*m).coatR = min(sqrt(sqrt(a2 + 1.3e-5)), 0.30); (*m).rough = max((*m).rough, (*m).coatR); return; } // too far away for anything but the mean haze
  let wide = glo_n(glo_rot(uv, 0.3) / 0.047 + 5.2); let e = glo_n(glo_rot(uv, 1.1) / 0.0071);
  // lacquer: a very slight orange peel, two sizes
  let k0 = sat(1.7 - fp / 0.0012); tilt += (e.xy - 0.5) * 0.0042 * sat(1.7 - fp / 0.0022); var fine = vec4f(0.5); if (k0 > 0.0) { fine = glo_n(glo_rot(uv, 0.62) / 0.0029); tilt += (fine.xy - 0.5) * 0.0020 * k0; }
  // wiping scratches: three families of long thin cells, one little bundle of hairlines in each; the slow warp bends them into arcs
  let kd = sat(1.8 - fp / 0.00042); let kl = sat(1.7 - fp / 0.00075); let mask = smoothstep(vec3f(0.36), vec3f(0.86), wide.xyz) * 0.93 + 0.07;
  a2 += dot(mask, vec3f(1.0)) * (1.0 - kd) * 0.8e-5;
  if (kl > 0.0) {
    let ph = uv.yx * vec2f(37.0, 29.0) + vec2f(1.3, 4.1); let q0 = uv + 0.0065 * sin(ph); let j = 0.0065 * vec2f(37.0, 29.0) * cos(ph);
    for (var i = 0u; i < 9u; i++) {
      let f = i % 3u; let fi = f32(i); let k = select(kd, kl, i < 3u); let ms = mask[f]; if (k * ms < 0.02) { continue; }
      let cell = vec2f(0.026 - 0.0016 * fi, select(0.0017, 0.0040, i < 3u)); let an = vec3f(0.16, -0.36, 0.82)[f] + (fi - 4.0) * 0.045;
      let ca = cos(an); let sa = sin(an); var q = vec2f(ca * q0.x + sa * q0.y, ca * q0.y - sa * q0.x) / cell + fi * 13.7; let row = floor(q.y); q.x += hash12(vec2f(row, fi + 0.5)) * 9.0; let c = floor(q); let h = hash22(c + fi * 31.0); let g = hash22(c.yx + fi * 57.0 + 7.0); if (g.x > 0.80) { continue; }
      let o = (q - c - 0.5) * cell; let L = cell.x * (0.20 + 0.28 * h.x); let x = o.x - (g.y - 0.5) * (cell.x - 2.0 * L); let t = x / L; if (abs(t) >= 1.0) { continue; }
      let sl = (h.y - 0.5) * 0.09; let cv = (fract(h.x * 17.0) - 0.5) * cell.y * 0.7 / (L * L); let y = o.y - (g.x - 0.4) * cell.y * 0.7 - sl * x - cv * (x * x - 0.33 * L * L);
      let n1 = -sl - 2.0 * cv * x; let nr = vec2f(ca * n1 - sa, ca + sa * n1); let nu = nr + nr.yx * j.yx; let wp = length(vec2f(dot(s.dx, nu), dot(s.dy, nu)));
      let r1 = fract(h.y * 23.0); let w = mix(0.000018, 0.000055, r1 * r1); let hw = max(w * 0.5, wp * mix(1.05, 1.50, smoothstep(0.00015, 0.0006, fp))); let gp = cell.y * (vec3f(0.05, 0.10, 0.16) + vec3f(0.10, 0.18, 0.22) * fract(vec3f(g.y * 11.0, g.x * 19.0, h.y * 31.0))); let br = sat(gp.x / (wp * 1.5) - 1.0);
      let d = vec4f(y, y - gp.x + 0.02 * x, y + gp.y - 0.015 * x, y - gp.x - gp.z - 0.03 * x) / hw; let p = max(1.0 - d * d, vec4f(0.0)); let tp = max(vec4f(1.0) - sq(t) * vec4f(1.0, 1.9, 1.4, 2.6), vec4f(0.0)); let cov = dot(p * p * tp, vec4f(1.0, 0.40 * br, 0.55 * br, 0.30 * br)) * w / hw * k * ms * sat((0.5 - abs(o.y / cell.y)) * 14.0);
      a2 += cov * mix(0.00010, 0.0014, r1 * r1 * r1); tilt += nu * cov * (h.x - 0.5) * mix(0.07, 0.17, r1); cut += cov;
    } }
  // finger marks
  let pr = glo_print(uv, e, fine, fp); a2 += pr.x * (1.0 + 0.65 * pr.y) * 3.4e-5; dull += pr.x * (1.0 + 0.6 * pr.y) * 0.0002; cut += pr.x * (0.16 + 0.12 * pr.y);
  (*m).coatR = min(sqrt(sqrt(a2)), 0.30); (*m).rough = max((*m).rough, (*m).coatR); (*m).alb += vec3f(1.0, 0.97, 0.92) * dull; (*m).coat *= 1.0 - 0.6 * min(cut, 0.6);
  (*m).N = normalize(s.N + s.T * tilt.x + s.B * tilt.y);
  // dust: grains in cells of 2.3 mm, a few lint fibres; more of it where nobody wipes
  let kf = sat(1.8 - fp / 0.0004); if (kf > 0.0) {
    let corner = 1.0 - smoothstep(0.25, 0.85, s.ao); let q = glo_rot(uv, 0.77) / 0.0023; let c = floor(q); let h = noise2(c + 0.5); var dc = 0.0;
    if (h.w > 0.985 - 0.09 * wide.w - 0.35 * corner) { let r = 0.000022 + 0.00010 * sq(sq(h.z)); let w = max(r, fp * 1.10); let v = (q - c - 0.25 - 0.5 * h.xy) * 0.0023 * vec2f(1.0 + 0.8 * h.x, 1.0); dc = sq(max(1.0 - dot(v, v) / (w * w * 1.6), 0.0)) * min(sq(r / w) * 1.6, 1.0); }
    let fq = glo_rot(uv, 1.9) / 0.031; let fc = floor(fq); let g = hash22(fc + 7.7); if (g.x < 0.22 + 0.3 * corner) { let b = hash22(fc + 53.0); let v = glo_rot((fq - fc - 0.5 - (b - 0.5) * 0.6) * 0.031, b.x * 40.0); let L = 0.0012 + 0.0022 * g.y; let t = v.x / L;
      if (abs(t) < 1.0) { let y = v.y - L * (0.35 * (b.y - 0.5) * 4.0 * t * t + 0.10 * sin(t * 4.0 + b.x * 9.0)); let w = max(0.000011, fp * 0.7); dc = max(dc, sq(max(1.0 - sq(y / w), 0.0)) * 0.000022 / w * (1.0 - t * t * t * t)); } }
    dc *= kf; (*m).alb += vec3f(0.040, 0.0385, 0.036) * dc; (*m).sheen += 0.5 * dc; (*m).coat *= 1.0 - 0.7 * dc; }
}
`;
