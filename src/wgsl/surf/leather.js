// Leather: hide, creases, two-scale grain, pores, wear, dry lines
// Contract: see src/wgsl/surf/README.md. Only this file belongs to its author.
export const LEATHER_WGSL = /* wgsl */`
fn lea_rot(p: vec2f, r: vec2f) -> vec2f { return vec2f(p.x * r.x - p.y * r.y, p.x * r.y + p.y * r.x); } // r = (cos, sin)
fn lea_back(p: vec2f, r: vec2f) -> vec2f { return vec2f(p.x * r.x + p.y * r.y, p.y * r.x - p.x * r.y); }
fn lea_vis(l: f32, fp: f32) -> f32 { return smoothstep(2.6, 5.5, l / fp); } // a layer with features of l metres is gone before they are 3 pixels wide
fn lea_soft(p: vec2f) -> vec4f { let i = floor(p); let f = p - i; return noise2(i + 0.5 + f * f * f * (f * (f * 6.0 - 15.0) + 10.0)); } // one fetch, round slopes without the kinks of the bilinear filter
fn lea_gn(p: vec2f) -> vec3f { // gradient noise: height, slope
  let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let ga = hash22(i) * 2.0 - 1.0; let gb = hash22(i + vec2f(1.0, 0.0)) * 2.0 - 1.0; let gc = hash22(i + vec2f(0.0, 1.0)) * 2.0 - 1.0; let gd = hash22(i + 1.0) * 2.0 - 1.0;
  let va = dot(ga, f); let vb = dot(gb, f - vec2f(1.0, 0.0)); let vc = dot(gc, f - vec2f(0.0, 1.0)); let vd = dot(gd, f - 1.0); let k = va - vb - vc + vd;
  return vec3f(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k, ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2f(vb, vc) - va));
}
fn lea_tex(uv: vec2f, dx: vec2f, dy: vec2f, k: f32, r: vec2f) -> vec4f { // the grain turned and scaled: slope in the frame of the surface, height, roughness
  let g = textureSampleGrad(tLea, sRep, lea_rot(uv, r) * k, lea_rot(dx, r) * k, lea_rot(dy, r) * k); return vec4f(lea_back(g.xy * 2.0 - 1.0, r), g.b, g.a);
}
fn lea_hair(p: vec2f, w0: f32, px: f32) -> vec3f { // one thin dry line in some of the cells: slope across it, strength; p, width and pixel in cells
  let c = floor(p); let h = hash22(c + 17.3); let k = hash22(c * 1.7 - 5.1); if (k.y < 0.52) { return vec3f(0.0); }
  let a = h.x * 6.2832; let d = vec2f(cos(a), sin(a)); let f = p - c - 0.5 - (k - 0.5) * 0.24; let t = dot(f, d); let n = dot(f, vec2f(-d.y, d.x)) - (h.y - 0.5) * 0.9 * t * t;
  let l = 0.16 + 0.22 * h.y; let w = max(w0, px * 0.8); let x = n / w; let e = exp(-x * x) * w0 / w * smoothstep(l, l * 0.2, abs(t)); return vec3f(vec2f(-d.y, d.x) * x * e, e);
}
fn surf_leather(m: ptr<function, Mt>, s: Sin) -> f32 { // returns the height 0..1 of the grain (0.5 when it is too far away to see)
  let r0 = (*m).rough; let fp = max(s.fp, 1e-6); let f0 = lea_vis(0.030, fp); if (f0 <= 0.0) { return 0.5; } let shut = sat((0.72 - s.ao) * 1.5);
  // the hide: slow undulation, and masks 30 mm wide that make every hand's breadth of it a little different
  let mk = lea_soft(s.uv * 31.0 + 3.7); let ur = vec2f(0.883, 0.469); let un = lea_gn(lea_rot(s.uv, ur) * 19.0 + mk.zw * 0.35);
  let loose = smoothstep(0.30, 0.70, mk.x + shut * 0.35); // relaxed hide shows coarser grain than hide under tension
  var sl = lea_back(un.yz, ur) * (0.026 + 0.018 * shut) * f0; var h = 0.0;
  // wear: hands polish the rim and the proud edges in soft patches, the rest stays matt
  let hand = max(s.wheel * 0.9, 0.55 * smoothstep(50.0, 240.0, s.curv)) * f0; let pol = hand * smoothstep(-0.22, 0.30, un.x + (mk.y - 0.5) * 0.55);
  // creases: soft folds that run one way, deepest along their middle, and die out; round the rim on the wheel
  let fv = lea_vis(0.0025, fp) * (0.06 + 0.94 * smoothstep(0.36, 0.84, mk.y + shut * 0.5)) * (1.0 - 0.45 * s.wheel);
  if (fv > 0.0) {
    let cr = select(vec2f(0.947, 0.322), vec2f(1.0, 0.0), s.wheel > 0.5); let cs = vec2f(138.0, 25.0); let g = lea_gn(lea_rot(s.uv, cr) * cs + (mk.zw - 0.5) * vec2f(1.3, 0.6) + un.x * 1.3 + 9.1);
    let e = min(exp(-3.8 * g.x - 0.5), 1.9) * fv * (0.75 + 0.45 * shut); sl -= lea_back(g.yz * vec2f(1.0, 0.181), cr) * e * 0.046; h -= (e - 0.4 * fv) * 0.05;
  }
  // grain
  let q = s.uv + (mk.zw - 0.5) * 0.0032; let fa = lea_vis(0.0013, fp); let fb = lea_vis(0.0010, fp); let fc = lea_vis(0.0038, fp); let am = (1.0 - 0.15 * s.wheel) * (1.0 - 0.72 * pol);
  if (fc > 0.0) { let c = lea_tex(q, s.dx, s.dy, 3.1, vec2f(-0.515, 0.857)); sl += c.xy * 0.38 * fc * (1.0 - 0.35 * s.wheel) * (1.0 - 0.4 * pol); h += (c.z - 0.337) * 0.3 * fc; }
  if (fa > 0.0) { let a = lea_tex(q, s.dx, s.dy, 9.7, vec2f(0.940, 0.342)); let w = fa * mix(0.15, 1.0, max(loose, 0.7 - 0.7 * fb)); sl += a.xy * 1.5 * w * am; h += (a.z - 0.337) * 1.3 * w; }
  if (fb > 0.0) { let b = lea_tex(q, s.dx, s.dy, 13.1, vec2f(0.454, -0.891)); let w = fb * mix(1.0, 0.15, loose); sl += b.xy * 1.32 * w * am; h += (b.z - 0.337) * 1.3 * w; }
  // pores and the fine skin on the cells, for a very close look
  let fd = lea_vis(0.00030, fp);
  if (fd > 0.0) {
    let d = lea_tex(q, s.dx, s.dy, 41.0, vec2f(0.788, 0.616)); sl += d.xy * 0.5 * fd * am;
    let u = lea_rot(q, vec2f(0.829, 0.559)) * 1500.0; let c = floor(u); let r = hash22(c + 3.3); let v = u - c - 0.5 - (r - 0.5) * 0.5; let k = hash12(c * 1.3 + 71.0); let x = v / (0.13 + 0.10 * k); let e = exp(-dot(x, x)) * step(k, 0.30 + 0.45 * mk.w) * fd * (1.0 - 0.5 * pol);
    sl -= lea_back(x, vec2f(0.829, 0.559)) * e * 0.30; h -= e * 0.45;
  }
  // a few dry lines and hair scratches: they run across the cells and burnish what they touch
  let fs = sat(1.6 - fp * 2200.0); var sc = 0.0;
  if (fs > 0.0) {
    let ra = vec2f(0.970, 0.242); let rb = vec2f(0.588, -0.809); let c1 = lea_hair(lea_rot(s.uv, ra) * 34.0, 0.0024, fp * 34.0); let c2 = lea_hair(lea_rot(s.uv, rb) * 53.0 + 0.37, 0.0030, fp * 53.0) * 0.7;
    sc = max(c1.z, c2.z) * fs; sl = sl * (1.0 - 0.55 * sc) + (lea_back(c1.xy, ra) + lea_back(c2.xy, rb)) * 0.30 * fs;
  }
  (*m).N = normalize(s.N + s.T * sl.x + s.B * sl.y);
  (*m).rough = clamp(r0 - 0.022 * fa + 0.02 * hand - pol * (0.105 + 0.10 * h) - h * 0.14 - sc * 0.06, 0.2, 0.8); (*m).ao = 1.0 + min(h, 0.0) * 0.45; (*m).spec *= 1.0 + 0.05 * fa;
  return sat(0.5 + h);
}
`;
