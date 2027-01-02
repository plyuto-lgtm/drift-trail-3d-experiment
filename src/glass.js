// Windscreen and side glass: rain, running drops, wipers, film, dust. Everything lives in glass space (metres on the pane):
// windscreen g=(x to the right, up along the slope), side panes g=(z backwards, up along the pane).
import { clamp, quat } from './math.js';
import Probe, { PROBE_WGSL } from './probe.js';
import { WINDOW_WGSL } from './wgsl/cockpit.js';
const N = 3072, NM = 128, NR = 256;           // drops, movers per step, bead requests per step
const AW = 2048, AH = 1664;                   // atlas: windscreen on top, two side panes below
// two arms, tandem: pivot x, y, inner and outer radius of the rubber; park and end angle
const WIPERS = [{ p: [-.60, -.045], r0: .17, r1: .815, a0: .035, a1: 1.465 }, { p: [.055, -.05], r0: .15, r1: .70, a0: .025, a1: 1.52 }];
const GEO = /* wgsl */`
struct Drop { p: vec2f, v: vec2f, r: f32, seed: f32, trail: f32, surf: f32 };
// A wet flake is a drop with ice in it. surf: pane + .9 * ice left (whole number: water only). r: the drop it will melt to. v: its long axis, length 0..1.
// trail: 0 as it fell; 1 + k + .25 or .75: pushed along by blade k, down or up; 3 + k: slush left where blade k turned; 5: slush on the lower edge or in the corner of a side pane; 6: a wet lump that has come loose from the ridge and slides down
fn ice_of(d: Drop) -> f32 { return fract(d.surf) * 1.1111; }
fn foot(r: f32, ice: f32) -> f32 { return r * mix(1.2, 4.1, smoothstep(.0, .42, ice)); } // what it covers: flat and wide as ice, then drawn together
struct GU { a: vec4f /* dt, time, step, wet */, b: vec4f /* speed, splash, splash side, rain per s */, f: array<vec4f,3> /* accel xy, air xy */, wip: array<vec4f,2> /* pivot, r0, r1 */, ang: vec4f /* now0, before0, now1, before1 */, sw: vec4f /* rad/s 0, 1, end angle 0, 1 */, lit: vec4f /* brightness of the instruments, drops per s that a melting ridge lets go */, ice: vec4f /* snow 0..1, flakes that land per s, speed of melting, share of the slush that a blade carries along */, rid: vec4f /* slush at the turn and on the lower edge 0..1, and the shape of both */ };
const ATLAS = vec2f(${AW}.0, ${AH}.0);
const REG = array<vec4f,3>(vec4f(0.,0.,2048.,1280.), vec4f(0.,1280.,1024.,384.), vec4f(1024.,1280.,1024.,384.));
const GMIN = array<vec2f,3>(vec2f(-.76,-.01), vec2f(-.6,-.01), vec2f(-.6,-.01));
const GSCL = array<f32,3>(1347.37, 853.33, 853.33);
fn g_px(g: vec2f, s: u32) -> vec2f { let a = REG[s]; let m = GMIN[s]; return a.xy + (g - m) * GSCL[s]; }
fn px_g(p: vec2f) -> vec3f { var s = 0u; if (p.y >= 1280.) { s = select(1u, 2u, p.x >= 1024.); } let a = REG[s]; let m = GMIN[s]; return vec3f((p - a.xy) / GSCL[s] + m, f32(s)); }
const LEN = 0.931; const LOW = .060; // LOW: as far down as the driver sees the glass, right above the dash
struct GP { p: vec3f, n: vec3f, t: vec3f, b: vec3f };
fn half_w(y: f32) -> f32 { return .70 - .155 * y / LEN; }
fn side_front(y: f32) -> f32 { return -.612 + 1.884 * y + .05 * exp(-21. * max(y, 0.)); } // the side pane starts behind the sloping pillar
// same surfaces as ws() and side_x() in tools/cabin/kit.py
fn glass_at(g: vec2f, s: u32) -> GP { var o: GP;
  if (s == 0u) { let v = g.y / LEN; let h = half_w(g.y); let u = g.x / h; let uv = u * .155 / h; let b = .014 * sin(PI * v); let db = .014 * PI * cos(PI * v);
    o.p = vec3f(g.x, .93 + .38 * v - .022 * u * u * v + b * .91, -1.05 + .85 * v + u * u * (.20 - .10 * v) - b * .41);
    o.t = normalize(vec3f(1., -.044 * u * v / h, 2. * u * (.20 - .10 * v) / h)); o.b = normalize(vec3f(0., .38 - .022 * u * u - .044 * u * v * uv + .91 * db, .85 - .10 * u * u + 2. * u * (.20 - .10 * v) * uv - .41 * db)); o.n = normalize(cross(o.b, o.t)); return o; }
  let k = select(-1., 1., s == 2u); let U = vec3f(-k * .4374, .8992, 0.); o.b = U; o.t = vec3f(0., 0., 1.); o.n = vec3f(k * .8992, .4374, 0.); o.p = vec3f(k * .768, .92, -.2 + g.x) + U * g.y; return o; }
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3. - 2. * f); return mix(mix(hash12(i), hash12(i + vec2f(1., 0.)), u.x), mix(hash12(i + vec2f(0., 1.)), hash12(i + 1.), u.x), u.y); }
fn vt(p: vec2f) -> f32 { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * (3. - 2. * f) + .5) / 128., 0.).r; } // cheap value noise
`;
const SIM = GEO + /* wgsl */`
struct Movers { n: atomic<u32>, a: u32, b: u32, c: u32, l: array<vec4f, ${NM * 2}> };
struct Lists { nf: atomic<u32>, nr: atomic<u32>, a: u32, b: u32, free: array<u32, ${N}>, req: array<Drop, ${NR}> };
@group(1) @binding(0) var<uniform> U: GU;
@group(1) @binding(1) var<storage, read_write> drops: array<Drop>;
@group(1) @binding(2) var<storage, read_write> gain: array<atomic<u32>>;
@group(1) @binding(3) var<storage, read_write> mv: Movers;
@group(1) @binding(4) var<storage, read_write> ls: Lists;
var<private> rs: u32;
fn rnd() -> f32 { rs = rs * 747796405u + 2891336453u; let w = ((rs >> ((rs >> 28u) + 4u)) ^ rs) * 277803737u; return f32(((w >> 22u) ^ w) >> 8u) / 16777216.; }
fn swept(g: vec2f, k: u32) -> bool { let w = U.wip[k]; let d = g - w.xy; let r = length(d); if (r < w.z || r > w.w) { return false; } let a = atan2(d.y, d.x); let c = select(U.ang.xy, U.ang.zw, k == 1u); if (abs(c.x - c.y) < 1e-5) { return false; } return a > min(c.x, c.y) - .012 && a < max(c.x, c.y) + .012; }
fn off_pane(p: vec2f, s: u32) -> bool { if (s == 0u) { return abs(p.x) > half_w(p.y) + .002 || p.y < -.005 || p.y > .935; } return abs(p.x) > .6 || p.x < side_front(p.y) - .02 || p.y < -.005 || p.y > .43; }
fn land() -> Drop { var d: Drop; let v = sat(U.b.x / 28.); let u = rnd(); var s = 0u; if (u > .90) { s = 1u; } if (u > .965) { s = 2u; } let k = rnd(); d.seed = rnd(); d.trail = 0.;
  d.r = mix(.50, 1.85, pow(k, 1.35)) * 1e-3 * mix(1., .86, v); var ice = 1.;
  if (s == 0u) { d.p = vec2f((rnd() * 2. - 1.) * .72, pow(rnd(), 1.12) * .93); let a = (rnd() - .5) * mix(1.9, 1.0, v) + d.p.x * .8 * v; d.v = vec2f(sin(a), cos(a)) * mix(.25, .85, rnd()); ice = mix(1., .82, v * rnd()); } // the long axis lies up the sloping glass, so from the seat a clump looks about as wide as high
  else { let y = rnd(); if (rnd() < .30) { let c = rnd(); d.p = vec2f(side_front(.045) + .035 + .075 * c * c, .020 + .030 * y * y * (1. - c)); d.trail = 5.; } else { d.p = vec2f(mix(side_front(y * .40) + .03, .5, rnd()), .02 + y * .38); } let a = (rnd() - .5) * 1.4 + 1.57; d.v = vec2f(sin(a), cos(a)) * .25; }
  d.surf = f32(s) + .9 * ice * .999; return d; }
fn shed() -> Drop { var d: Drop; let w = U.wip[0]; let e = U.sw[2]; let up = vec2f(cos(e), sin(e)); let q = rnd(); d.p = w.xy + up * mix(w.z + .02, w.w * .9, q * q) + vec2f(-up.y, up.x) * (.004 + .010 * rnd()); d.v = vec2f(0., .3); d.r = mix(.9, 1.7, rnd()) * 1e-3; d.seed = rnd(); d.trail = 6.; d.surf = .9 * mix(.18, .40, rnd()); return d; }
// One step of a flake: it sticks, melts from the edge, creeps on its own water, is swept off or pushed into the slush where the blade turns
fn melt(i: u32, d0: Drop, gn: f32) { var d = d0; let dt = U.a.x; let s = u32(d.surf); var ice = ice_of(d); let r = d.r * 1e3; d.r = pow(r * r * r + gn, 1. / 3.) * 1e-3; let h = fract(d.seed * 7.31); let h2 = fract(d.seed * 23.7);
  let f = U.f[s]; var air = f.zw; if (s == 0u) { air.x += f.w * d.p.x * 1.1; } let push = f.xy + air / 1.6; let wet = sq(1. - ice); let old = d.trail >= 3.; var life = mix(1.1, 4.4, h * h) * (.55 + .30 * r); if (old) { life = mix(5., 15., h); } if (d.trail == 6.) { life = 3. * U.ice.z; }
  ice -= dt / life * U.ice.z; let p0 = d.p; var gone = false;
  if (d.trail >= 1. && d.trail < 3.) { let k = u32(d.trail) - 1u; let up = fract(d.trail) > .5; let w = U.wip[k]; let c = select(U.ang.xy, U.ang.zw, k == 1u); let q = d.p - w.xy; let rr = length(q) + dt * (.004 + .035 * h2 * h2); let lead = (.0030 + .0075 * h * h) / rr;
    let on = (c.x - c.y) * select(-1., 1., up) > 1e-5; let a = c.x + select(-lead, lead, up);
    if (!on) { d.trail = 3. + f32(k); if (!up) { gone = true; } } else { d.p = w.xy + vec2f(cos(a), sin(a)) * rr; d.v = vec2f(cos(a), sin(a)) * .55; if (rr > w.w + .001) { d.trail = 3. + f32(k); } if (!up && d.p.y < LOW + .016 * h) { d.trail = 5.; } }
  } else if (s == 0u) { let lo = d.trail == 5.; for (var k = 0u; k < 2u; k++) { if (lo || d.trail == 3. + f32(k) || !swept(d.p, k)) { continue; } let c = select(U.ang.xy, U.ang.zw, k == 1u); let t = rnd();
      if (t < U.ice.w * select(1., .55, k == 1u)) { d.trail = 1. + f32(k) + select(.25, .75, c.x > c.y); ice = max(ice, .5 + .4 * h); } else if (t > .965 && r > 1.) { d.r *= .45; ice *= .6; let e = normalize(d.p - U.wip[k].xy); d.v = vec2f(-e.y, e.x) * .9; } else { gone = true; } break; } }
  if (d.trail == 0. || d.trail >= 3.) { let slow = select(1., .22, old); var m = push * select(.0030, .0007, s == 0u) * (.15 + wet) * slow * (.5 + h2); let l = length(m); m *= min(1., .16 / max(l, 1e-5)); let wob = (vn(d.p * 60. + d.seed * 30.) - .5) * 1.5; let cw = cos(wob); let sw = sin(wob); if (d.trail == 6.) { m = vec2f(0., -.05 - .10 * h2); } m = vec2f(m.x * cw - m.y * sw, m.x * sw + m.y * cw); d.p += m * dt;
    if (((l > .008 && !old && s > 0u) || d.trail == 6.) && ice > 0.) { let k = atomicAdd(&mv.n, 1u); if (k < ${NM}u) { mv.l[2u * k] = vec4f(d.p, d.r * .9, f32(i)); mv.l[2u * k + 1u] = vec4f(p0, d.surf, l); } }
    if (ice <= .02) { ice = 0.; d.v = m; d.trail = 0.; d.r *= .66; } } // part of the water stays behind as a film
  d.surf = f32(s) + .9 * clamp(ice, 0., .999); if (gone || off_pane(d.p, s)) { d.r = 0.; } drops[i] = d; }
@compute @workgroup_size(64) fn update(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; var d = drops[i]; let gn = f32(atomicExchange(&gain[i], 0u)) * 1e-3; let dt = U.a.x; rs = (i * 1973u + 9277u) ^ (u32(U.a.z) * 26699u + 1u); _ = rnd();
  if (d.r > 0. && fract(d.surf) > 0.) { melt(i, d, gn); return; }
  if (d.r <= 0.) {
    if (U.ice.y > 0. && rnd() < U.ice.y * dt * 2.6 / ${N}.) { drops[i] = land(); return; } if (U.lit.y > 0. && rnd() < U.lit.y * dt * 2.6 / ${N}.) { drops[i] = shed(); return; }
    let sp = U.b.y; let isSplash = rnd() < sp * .5;
    if (isSplash || rnd() < U.b.w * dt * 2. / ${N}.) {
      var s = 0u; let u = rnd(); if (u > .82) { s = 1u; } if (u > .94) { s = 2u; }
      var g = vec2f(rnd() * 2. - 1., rnd()); if (s == 0u) { g = vec2f(g.x * .74, g.y * .94); } else { g = vec2f(g.x * .6, g.y * .42); }
      let heavy = sat((U.b.w - 70.) / 400.); var r = mix(.9, 2.7 + 1.7 * heavy, pow(rnd(), 2.4 - 1.1 * heavy)); if (rnd() < .05) { r = 3.1; } var v = vec2f(0.);
      if (isSplash) { r = mix(1.2, 5.2, pow(rnd(), 2.2)); if (s == 0u) { g.x = clamp(mix(g.x, U.b.z * .5 + g.x * .55, abs(U.b.z)), -.74, .74); g.y = g.y * (.45 + .5 * rnd()); v = vec2f(g.x * .4, .2 + rnd() * .3); } }
      if (s != 0u && rnd() < .85 && length((g - select(vec2f(-.21, .07), vec2f(-.05, .11), s == 1u)) * vec2f(.8, 1.)) < .095) { return; } d.p = g; d.v = v; d.r = r * 1e-3; d.seed = rnd(); d.trail = 0.; d.surf = f32(s); drops[i] = d; return;
    }
    let k = atomicAdd(&ls.nf, 1u); ls.free[k] = i; return;
  }
  let s = u32(d.surf); var rm = d.r * 1e3; rm = pow(rm * rm * rm + gn, 1. / 3.); let still = 1. - smoothstep(1., 9., U.b.x); rm += ((.035 + .085 * still) * U.a.w - select(0., .05, rm < 1.0) - .14 * (1. - sat(U.a.w * 2.))) * dt; /* where nothing falls the pane dries */ rm = min(rm, 6.5);
  let f = U.f[s]; var air = f.zw; if (s == 0u) { air.x += f.w * d.p.x * 1.1; air *= .55 + .45 * smoothstep(0., .25, d.p.y); }
  let a = f.xy + air / max(rm, .8); let am = length(a); var sp = length(d.v);
  var crit = mix(62., select(28., 18., s == 0u), still) / (rm * rm) /* standing, a drop of some 2 mm radius lets go and runs down, taking others with it; at speed the wind holds it up */ * (.55 + .9 * vn(d.p * 85. + d.seed * 9.)); if (sp > .006) { crit *= .3; }
  if (am > crit) { d.v += (a * (1. - crit / am) - d.v * 24.) * dt / (1. + 24. * dt); } else { d.v *= exp(-dt * 16.); if (sp < .004) { d.v = vec2f(0.); } }
  sp = length(d.v); if (sp > .5) { d.v *= .5 / sp; sp = .5; }
  let p0 = d.p; let th = (vn(d.p * vec2f(52., 60.) + d.seed * 37.) - .5) * 1.9 + (vn(d.p * 210. + d.seed * 11.) - .5) * .7; let c = cos(th); let n = sin(th); d.p += vec2f(d.v.x * c - d.v.y * n, d.v.x * n + d.v.y * c) * dt;
  d.trail += sp * dt; rm -= sp * dt * 1.6; // the track keeps some water
  if (rm > 1.25 && sp > .01 && d.trail > (.004 + .02 * fract(d.seed * 7.7 + d.p.y * 31.)) ) { d.trail = 0.; let rb = rm * (.2 + .3 * rnd()); if (rb > .38) { let k = atomicAdd(&ls.nr, 1u); if (k < ${NR}u) { var b: Drop; let dir = normalize(d.p - p0 + vec2f(1e-7)); b.p = d.p - dir * rm * 2.0e-3 + vec2f(dir.y, -dir.x) * (rnd() - .5) * rm * .7e-3; b.v = vec2f(0.); b.r = rb * 1e-3; b.seed = rnd(); b.trail = 0.; b.surf = d.surf; ls.req[k] = b; rm = pow(max(rm * rm * rm - rb * rb * rb, .05), 1. / 3.); } } }
  d.r = rm * 1e-3;
  if (rm < .32) { d.r = 0.; }
  if (s == 0u) { if (abs(d.p.x) > half_w(d.p.y) + .002 || d.p.y < -.005 || d.p.y > .935 || swept(d.p, 0u) || swept(d.p, 1u)) { d.r = 0.; } } else if (abs(d.p.x) > .6 || d.p.x < side_front(d.p.y) - .02 || d.p.y < -.005 || d.p.y > .43) { d.r = 0.; }
  if (d.r > 0. && sp > .008) { let k = atomicAdd(&mv.n, 1u); if (k < ${NM}u) { mv.l[2u * k] = vec4f(d.p, d.r, f32(i)); mv.l[2u * k + 1u] = vec4f(p0, d.surf, sp); } }
  drops[i] = d;
}
@compute @workgroup_size(64) fn collide(@builtin(global_invocation_id) id: vec3u) { let i = id.x; let d = drops[i]; if (d.r <= 0.) { return; } let n = min(atomicLoad(&mv.n), ${NM}u);
  for (var k = 0u; k < n; k++) { let m = mv.l[2u * k]; let q = mv.l[2u * k + 1u]; let j = u32(m.w); if (j == i || u32(q.z) != u32(d.surf)) { continue; }
    let ab = m.xy - q.xy; let t = sat(dot(d.p - q.xy, ab) / max(dot(ab, ab), 1e-12)); if (distance(d.p, q.xy + ab * t) < (d.r + m.z) * .8 && (m.z > d.r || (m.z == d.r && j < i))) { let r = d.r * 1e3; atomicAdd(&gain[j], u32(r * r * r * 1000.)); drops[i].r = 0.; return; } } }
@compute @workgroup_size(64) fn beads(@builtin(global_invocation_id) id: vec3u) { if (id.x < min(min(atomicLoad(&ls.nf), atomicLoad(&ls.nr)), ${NR}u)) { drops[ls.free[id.x]] = ls.req[id.x]; } }
`;
// State map: r = condensation (0 wiped .. 1 fully beaded), g = water film, b = fresh drop track, a = old smear
const STATE = GEO + /* wgsl */`
struct Movers { n: u32, a: u32, b: u32, c: u32, l: array<vec4f, ${NM * 2}> };
@group(1) @binding(0) var<uniform> U: GU;
@group(1) @binding(1) var<storage, read> mv: Movers;
struct V { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) k: f32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: V; o.p = vec4f(q * 2. - 1., 0., 1.); return o; }
@fragment fn grow(v: V) -> @location(0) vec4f { let g = px_g(v.p.xy * 2.); let dt = U.a.x; let eq = .82 + .18 * vt(g.xy * 40.); var o = vec4f((1. - exp(-dt * (.12 - .07 * sat(U.a.w * 2.) + .09 * U.a.w))) * eq * sat(U.a.w * 2.), 0., 0., (1. - exp(-dt / 14.)) * .25);
  if (U.b.y > 0. && g.z < .5) { let e = exp(-sq((g.x - U.b.z * .4) / (.34 + .5 * (1. - abs(U.b.z))))); o.g = 4.0 * U.b.y * e * smoothstep(.75, .3, vt(vec2f(g.x * 46., g.y * 7.) + U.a.y) + (g.y - .3) * .5); }
  return o; }
@fragment fn wipe(v: V) -> @location(0) vec4f { let g = px_g(v.p.xy * 2.); if (g.z > .5) { discard; } var hit = false; var o = vec4f(0.);
  for (var k = 0u; k < 2u; k++) { let w = U.wip[k]; let d = g.xy - w.xy; let r = length(d); let a = atan2(d.y, d.x); let c = select(U.ang.xy, U.ang.zw, k == 1u);
    if (abs(c.x - c.y) > 1e-5 && r > w.z && r < w.w && a > min(c.x, c.y) && a <= max(c.x, c.y)) { hit = true;
      let st = vt(vec2f(r * 260. + f32(k) * 31., a * 1.3)); let fine = vt(vec2f(r * 900., a * 5. + f32(k) * 7.)); let end = smoothstep(.02, .004, abs(a - U.sw[2u + k])) + smoothstep(.012, .003, w.w - r) * .7;
      o = vec4f(.34 * smoothstep(.72, .95, st) * smoothstep(.25, .7, fine) + mix(.55, .10, U.ice.x) * end * fine, .35 + .65 * st, end * .5, .35 + .65 * fine * st); } }
  if (!hit) { discard; } return o; }
@vertex fn vsm(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { var o: V; o.p = vec4f(2., 2., 0., 1.); if (k >= min(mv.n, ${NM}u)) { return o; } let m = mv.l[2u * k]; let q = mv.l[2u * k + 1u]; let s = u32(q.z);
  let c = array(vec2f(-1., -1.), vec2f(1., -1.), vec2f(-1., 1.), vec2f(1., 1.))[i]; var d = m.xy - q.xy; let l = length(d); d = select(vec2f(0., 1.), d / l, l > 1e-6); let w = m.z * 1.05; let g = mix(q.xy, m.xy, c.y * .5 + .5) + vec2f(d.y, -d.x) * c.x * w;
  o.p = vec4f(g_px(g, s) / ATLAS * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.); o.q = c; return o; }
@fragment fn mover(v: V) -> @location(0) vec4f { let m = smoothstep(1., .45, abs(v.q.x)); return vec4f(0., 0., m, m); }
`;
// Height map of the large drops: r = height, gb = gradient (per drop radius)
const HEIGHT = GEO + /* wgsl */`
@group(1) @binding(0) var<storage, read> drops: array<Drop>;
@group(1) @binding(1) var<uniform> U: GU;
// The slush that the blades have pushed together: a torn band behind the turning point of each blade and one along the lower edge. Clean on the side the rubber cut it, ragged on the other,
// thick below, thin above. U.rid: how much lies there (turn, lower edge), and how often it was pressed (a quarter of a new shape each time).
struct R { @builtin(position) p: vec4f, @location(0) t: vec2f /* along, across (m) */, @location(1) @interpolate(flat) k: vec4f /* amount, shape, seed, far end */ };
@vertex fn vr(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> R { var o: R; let c = array(vec2f(0., -1.), vec2f(1., -1.), vec2f(0., 1.), vec2f(1., 1.))[i]; var g: vec2f;
  if (k < 2u) { let w = U.wip[k]; let e = U.sw[2u + k]; let up = vec2f(cos(e), sin(e)); let sd = vec2f(-up.y, up.x); let a = select(w.z - .10, .455, k == 1u); let b = w.w + .006; let y = .019 * (c.y + 1.); g = w.xy + up * mix(a, b, c.x) + sd * (.0035 + y); o.t = vec2f(mix(a, b, c.x), y); o.k = vec4f(U.rid.x * select(1., .45, k == 1u), U.rid.z, 13. + 40. * f32(k), b); }
  else { let y = .012 * (c.y + 1.); g = vec2f(mix(-.66, .66, c.x), LOW - .012 + y); o.t = vec2f(g.x + 2., y); o.k = vec4f(U.rid.y, U.rid.w, 91., 9.); }
  o.p = vec4f(g_px(g, 0u) / ATLAS * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.); return o; }
fn shape(p: vec2f, s: vec2f) -> f32 { let i = floor(s.x); return mix(vn(p + (i + s.y) * 7.31), vn(p + (i + 1. + s.y) * 7.31), s.x - i); }
@fragment fn fr(v: R) -> @location(0) vec4f { let t = v.t; if (v.p.y > 1280.) { discard; } let s = vec2f(v.k.y, v.k.z); let low = v.k.w > 5.; let n1 = shape(vec2f(t.x * 17., .5), s); let n2 = shape(vec2f(t.x * 74., t.y * 60.), s + vec2f(0., 3.)); let n3 = shape(t * vec2f(210., 260.), s + vec2f(0., 5.)); let n4 = shape(t * vec2f(430., 470.), s + vec2f(0., 8.));
  let thaw = 1. - U.ice.x; let h = select(sat((v.k.w - t.x) / (v.k.w - .2)), .40, low); let lump = smoothstep(.42, .85, n1); var w = v.k.x * (mix(.0036, .0120, h) * (1. - .7 * thaw) + mix(.0040, .0170, h) * lump) * (.42 + 1.15 * n2) * (1. + .25 * smoothstep(.34, .20, t.x) * f32(!low)); w *= smoothstep(.0, .30, n1 + n2 * .45 - .46 * (1. - v.k.x) - .04 - .24 * thaw); // it tears where it is thin and as it melts, until only the lumps are left
  let x = select(t.y, t.y - .004 - .006 * n1, low); let cut = smoothstep(-.0006, .0022, x + (n4 - .5) * .0014); let edge = smoothstep(w, w * .25 - .0012, x + (n3 - .5) * min(.0100, w * .8) + (n4 - .5) * .0030); let body = cut * edge * smoothstep(.0016, .0075, w); let end = select(smoothstep(v.k.w, v.k.w - .05, t.x) * smoothstep(.07, .19, t.x + (n2 - .5) * .08), 1., low); // the rubber cuts its side clean, the other one is ragged
  let hole = smoothstep(.18, .52, n3 * .6 + n2 * .35 + lump * .5); let a = body * end * hole * (.10 + 1.25 * n3 * n3 + .45 * n4 + .70 * lump) * mix(1., .14 + .26 * v.k.x, sat(thaw * 1.6)); return vec4f(0., 0., 0., a); }
fn flake(d: Drop, ice: f32, pxm: f32, i: u32) -> V { var o: V; let R = foot(d.r, ice); let seen = smoothstep(1.2, 2.2, R / pxm); if (seen <= 0.) { o.p = vec4f(2., 2., 0., 1.); return o; } let l = length(d.v); let dir = select(vec2f(sin(d.seed * 40.), cos(d.seed * 40.)), d.v / max(l, 1e-6), l > 1e-6);
  let c = array(vec2f(-1., -1.), vec2f(1., -1.), vec2f(-1., 1.), vec2f(1., 1.))[i]; let st = 1. + 1.2 * min(l, 1.); let q = c * 1.5; let e = q * R * vec2f(1. / sqrt(st), sqrt(st)); let g = d.p + dir * e.y + vec2f(dir.y, -dir.x) * e.x; let s = floor(d.surf);
  o.p = vec4f(g_px(g, u32(s)) / ATLAS * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.); o.q = q; o.d = vec4f(dir, select(0., 1., d.trail >= 1.), d.seed); o.s = vec2f(s, R * 1e3); o.k = seen; o.ice = ice; return o; }
// a clump of crystals: branches and flakes hooked into each other, no two alike, ragged and full of holes at the rim; the water it has lost stands round it and draws it together
fn clump(v: V) -> vec4f { let q = v.q; let sa = v.d.w * 251.; let m = vec2f(q.x * cos(sa) - q.y * sin(sa), q.x * sin(sa) + q.y * cos(sa)); let w = vec2f(v.d.w * 91.7, v.d.w * 53.1); let sc = clamp(v.s.y * .60, 1.5, 4.2); // finest lumps about 1.7 mm, two texels
  let n1 = vn(m * 1.25 + w); let n2 = vn(m * .56 * sc + w.yx + 17.); let n3 = vn(m.yx * sc + w + 41.); let l = length(q); let solid = smoothstep(.0, .5, v.ice);
  let rag = l * 1.02 + ((n1 - .5) * .85 + (n2 - .5) * .62) * mix(.35, 1., solid); let k = 1. - rag; if (k <= -.05) { discard; }
  let edge = mix(.08, .98, smoothstep(0., .85, v.ice)); let a = smoothstep(edge, edge - .55, rag + (n3 - .5) * .50) * mix(.55, 1.2, n2 * .4 + n3 * .6) * smoothstep(0., .22, v.ice);
  let kw = sat(k * 1.5); let h = kw * kw * (2. - kw) * mix(1., .16, solid) /* no lens as long as it is ice: only what has melted bends the light */; return vec4f(h, (v.d.xy * (-2. * q.y) + vec2f(v.d.y, -v.d.x) * (-2. * q.x)) * kw * (1. - solid), a) * v.k; }
struct V { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) d: vec4f, @location(2) @interpolate(flat) s: vec2f, @location(3) @interpolate(flat) k: f32, @location(4) @interpolate(flat) ice: f32 };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { var o: V; let d = drops[k]; let pxm = 1.8 * frame.tanHalf.x / frame.res.x; let ice = ice_of(d); if (ice > 0. && d.r > 0.) { return flake(d, ice, pxm, i); } let seen = smoothstep(1.7, 2.7, d.r / pxm); if (d.r <= 0. || seen <= 0.) { o.p = vec4f(2., 2., 0., 1.); return o; } // pxm: a screen pixel measured on the pane; drops of less than four pixels only read as dirt
  let c = array(vec2f(-1., -1.), vec2f(1., -1.), vec2f(-1., 1.), vec2f(1., 1.))[i]; let sp = length(d.v); let mvn = smoothstep(.006, .12, sp); let dir = select(vec2f(sin(d.seed * 40.), cos(d.seed * 40.)), d.v / max(sp, 1e-6), sp > .006);
  let st = mix(1. + .25 * fract(d.seed * 13.), 1.55, mvn); let q = c * 1.45 * d.r * vec2f(1. / sqrt(st), sqrt(st) * mix(1., 1.12, mvn)); let g = d.p + dir * q.y + vec2f(dir.y, -dir.x) * q.x;
  o.p = vec4f(g_px(g, u32(d.surf)) / ATLAS * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.); o.q = c; o.d = vec4f(dir, mvn, d.seed); o.s = vec2f(d.surf, st); o.k = seen; return o; }
@fragment fn fs(v: V) -> @location(0) vec4f { if (px_g(v.p.xy).z != v.s.x) { discard; } if (v.ice > 0.) { return clump(v); } var q = v.q; let tail = sat(-q.y * .8 + .1) * v.d.z; q.x *= 1. + 1.1 * tail; let l = length(q); let e = q / max(l, 1e-4); let c2 = vec2f(e.x * e.x - e.y * e.y, 2. * e.x * e.y); let c3 = vec2f(c2.x * e.x - c2.y * e.y, c2.x * e.y + c2.y * e.x); let s = v.d.w * 6.283;
  let am = 1. - .7 * v.d.z; let r = l * (1. + am * (.10 * dot(c2, vec2f(cos(s), sin(s))) + .07 * dot(c3, vec2f(cos(s * 5.), sin(s * 5.))))); if (r >= 1.) { discard; } let k = 1. - r * r; let gr = -4. * k * q; let g = v.d.xy * gr.y + vec2f(v.d.y, -v.d.x) * gr.x; return vec4f(k * k, g, 0.) * v.k; }
`;
const DRAW = GEO + WINDOW_WGSL + PROBE_WGSL + /* wgsl */`
@group(1) @binding(0) var<uniform> U: GU;
@group(1) @binding(1) var hmap: texture_2d<f32>;
@group(1) @binding(2) var smap: texture_2d<f32>;
@group(1) @binding(3) var scene: texture_2d<f32>;
@group(1) @binding(4) var tDisp: texture_2d<f32>; // picture of the centre screen
@group(1) @binding(5) var tBelt: texture_2d<f32>; // the landscape round the car (probe.js)
// Tinted side glass: neutral with a breath of green, 5 mm thick. What the driver sees through it and what the inner face mirrors.
const TINT = vec3f(.578, .620, .588);
// the cabin as the side glass mirrors it from p along R (car space): lining and seats, the ledge of the door, the dash top, the lit dials, the other windows, and the driver himself as a dark shape
fn cabin_in(p: vec3f, R: vec3f) -> vec3f { let k = envSH[0].rgb; let dn = max(-R.y, .02); let down = f32(R.y < -.02); var c = k * mix(.006, .055, sq(smoothstep(-.45, .80, R.y)));
  let tl = (p.y - .925) / dn; let ax = abs(R.x) * tl; c += k * .055 * down * smoothstep(.150, .105, ax) * smoothstep(.0, .012, ax) * (.35 + .65 * exp(-tl * 5.)); // top of the door, right under the pane
  let td = (p.y - .950) / dn; let h = p + R * td; let da = down * smoothstep(-.37, -.43, h.z) * smoothstep(-1.08, -1., h.z) * smoothstep(.64, .60, abs(h.x)); c = mix(c, k * .036 * (.45 + .55 * smoothstep(-.45, -.95, h.z)), da);
  let W = window_vis(p, R, .010); if (W > .002) { c = mix(c, probe((frame.carToRel * vec4f(R, 0.)).xyz, .20) * select(vec3f(.84), TINT, R.z > -.35 * abs(R.x)), W); } // the windscreen is clear, the windows across are tinted like this one
  let D0 = vec3f(-.37, .9079, -.6954); let Dn = vec3f(0., .2079, .9781); let kd = dot(R, Dn); if (kd < -.05) { let t = dot(D0 - p, Dn) / kd; let q = p + R * t - D0; let m = vec2f((abs(q.x) - .0735) * sign(q.x), dot(q, vec3f(0., .9781, -.2079)) + .003); let r = length(m); // the two dials: numbers and marks run together into a soft open arc
    if (t > 0. && r < .075) { let an = atan2(m.x, m.y); let tk = .55 + .45 * smoothstep(.2, .9, cos(an * 13.9)); c *= 1. - .75 * smoothstep(.075, .060, r); c += vec3f(.720, .130, .034) * .30 * U.lit.x * smoothstep(2.25, 2.05, abs(an)) * (.55 * exp(-sq((r - .0425) / .0050)) * tk + .16 * exp(-sq((r - .034) / .010)) * tk + .05 * smoothstep(.058, .030, r)); } }
  let v = vec3f(-.37, 1.15, .22) - p; let b = v - R * max(dot(v, R), 0.); let u = vec3f(-.37, .70, .28) - p; let e = (u - R * max(dot(u, R), 0.)) * vec3f(1., .62, 1.); let me = max(smoothstep(.135, .100, length(b * vec3f(1., .82, 1.))), smoothstep(.235, .175, length(e))); return mix(c, k * .0045, me); }
fn pane(p: vec3f, n0: vec3f, up: vec3f, g: vec2f, V: vec3f, px: vec2f) -> vec4f { // light to add, share of the landscape that is lost
  let nv = max(abs(dot(V, n0)), .03); let f = .042 + .958 * pow(1. - nv, 5.); let F = 2. * f / (1. + f); // both faces of the pane
  let T = pow(TINT, vec3f(1. / sqrt(1. - (1. - nv * nv) / 2.31))) * (1. - F); let Ta = max(dot(T, vec3f(.3333)), .41); /* alpha also tells the film pass what is water on the glass: a clear pane stays below that mark, the rest is made up in the colour */ let bg = textureLoad(scene, vec2i(px), 0); // the exterior right behind this pixel takes the colour of the glass
  // the mirror image: a bowed pane that leans less than the real one, so that it holds the other windows and not the floor; an eye sees it far better than a film does, hence the gain, held back where it would cover the view
  let n = normalize(vec3f(sign(n0.x) * .996, .09, 0.) + up * (g.y - .19) * .5 + vec3f(0., 0., (g.x + .05) * .10)); let side = abs(n0.x) > .5; let R = reflect(V, select(n0, n, side)); var m = cabin_in(p, R) * F * select(6., 9., side); var cap = .17 * luma(envSH[0].rgb);
  if (side) { // clean, polished glass: the land and the sky across the car run over it as a second, soft picture, brighter towards the edges where the eye looks along the pane, under one wide even sheen
    let Rs = normalize(vec3f(R.x, abs(R.y) * .75 + .03, R.z)); let far = probe((frame.carToRel * vec4f(Rs, 0.)).xyz, .05); let open = .30 + .70 * window_vis(p, R, .070); let sheen = smoothstep(-.10, .42, g.y) * (.55 + .45 * smoothstep(-.35, .55, g.x + .8 * (g.y - .19)));
    let low = mix(.15, 1., smoothstep(-.34, .06, V.y)); /* looking down through it the pane holds the dark door, not the sky */ m = m * mix(.5, 1., low) + far * (F * 3.4 * open + .006 * sheen) * low; cap = .42 * luma(envSH[0].rgb); }
  return vec4f(m / (1. + luma(m) / cap) + bg.rgb * (T - Ta), 1. - Ta); }
// the lit centre screen seen in the pane: shows only when it is dark outside
fn screen_in(p: vec3f, R: vec3f) -> vec3f { let N = vec3f(-.1054, .1897, .9762); let c = vec3f(-.0950, .9841, -.7006); let k = dot(R, N); if (k > -.05 || U.lit.x <= 0.) { return vec3f(0.); } let t = dot(c - p, N) / k; if (t < 0. || t > 1.2) { return vec3f(0.); }
  let h = p + R * t - c; let u = vec2f(dot(h, vec3f(.1869, 0., .0202)), dot(h, vec3f(-.0038, -.1845, .0354))) / .0353; let e = vec2f(smoothstep(-.02, .02, u.x) * smoothstep(1.02, .98, u.x), smoothstep(-.02, .02, u.y) * smoothstep(.45, .41, u.y)); return (textureSampleLevel(tDisp, sClamp, clamp(u, vec2f(0.), vec2f(1., .43)), 1.6).rgb * 1.25 + vec3f(.0030, .0006, .0002)) * e.x * e.y * U.lit.x; }
struct V { @builtin(position) p: vec4f, @location(0) g: vec2f, @location(1) @interpolate(flat) s: u32, @location(2) sun: f32, @location(3) rel: vec3f, @location(4) prel: vec3f };
fn plain_at(f: vec2f, s: u32) -> GP { var o: GP; if (s == 5u) { o.b = vec3f(0., .523, -.852); o.n = vec3f(0., .852, .523); o.t = vec3f(-1., 0., 0.); o.p = vec3f(0., .93, 1.64) + o.b * (f.y * .66 - .02) + vec3f((f.x - .5) * 1.16, 0., 0.); return o; }
  let k = select(-1., 1., s == 4u); o.b = vec3f(-k * .4374, .8992, 0.); o.t = vec3f(0., 0., 1.); o.n = vec3f(k * .8992, .4374, 0.); o.p = vec3f(k * .768, .92, .52 + .76 * f.x) + o.b * f.y * .41; return o; } // rear side windows (3, 4) and rear screen (5): tint and mirror image only
fn eye_car() -> vec3f { return frame.relToCar[3].xyz; }
const NX = 24u; const NY = 12u;
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) s: u32) -> V { let c = i / 6u; let k = array(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u), vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u))[i % 6u]; let f = vec2f(vec2u(c % NX, c / NX) + k) / vec2f(f32(NX), f32(NY));
  if (s > 2u) { let P = plain_at(f, s); var o: V; o.g = vec2f(f.x - .5, f.y * .41); o.s = s; o.rel = (frame.carToRel * vec4f(P.p, 1.)).xyz; o.prel = o.rel; o.p = clip_of(o.rel); return o; }
  var g = vec2f(f.x * 2. - 1., f.y); if (s == 0u) { g.y = g.y * (LEN + .004) - .004; g.x *= half_w(g.y); } else { g.y = g.y * .408 - .004; g.x = mix(side_front(g.y), .66, f.x); }
  let P = glass_at(g, s); var o: V; o.g = g; o.s = s; o.rel = (frame.carToRel * vec4f(P.p, 1.)).xyz; o.prel = (frame.prevCarToRel * vec4f(P.p, 1.)).xyz; o.p = clip_of(o.rel); o.sun = sun_shadow_at(o.rel, (frame.carToRel * vec4f(P.n, 0.)).xyz, vec2f(0.)); return o; }
struct GO { @location(0) color: vec4f, @location(1) vel: vec4f };
fn state(g: vec2f, s: u32) -> vec4f { return textureSampleLevel(smap, sClamp, g_px(g, s) / ATLAS, 0.); }
// one layer of condensed beads: (slope, coverage)
fn beads(g: vec2f, s: u32, pitch: f32, r0: f32, r1: f32, k: f32, blur: f32) -> vec3f { let q = g / pitch + vec2f(0., .5 * floor(fract(g.x / pitch * .5) * 2.)); let c = floor(q); let h = hash22(c + k); let h2 = hash22(c * 1.7 + k + 41.3); if (h2.x > min(clr * 1.7, .5)) { return vec3f(0.); } let ctr = (.5 + (h - .5) * .5 - (q - c)) * pitch; let W = state(g + ctr, s).r * mix(.45, 1., clr);
  let gr = sat((W - h2.x * .9 - .03) * 2.6); if (gr <= 0.) { return vec3f(0.); } let r = mix(r0, r1, h2.y * h2.y) * sqrt(gr); let seen = smoothstep(1.7, 2.7, r / (blur - .00042)); if (seen <= 0.) { return vec3f(0.); } let e = -ctr * vec2f(1. + .3 * (h.x - .5), 1. + .3 * (h.y - .5)); let re = r + blur * .5; let rho = length(e) / re; let aa = sat(blur / re);
  let cov = (1. - smoothstep(1. - aa, 1. + aa * .4, rho)) * min(1., sq(r / re) * 1.25) * seen; let sn = min(rho, 1.) * .60; return vec3f(-e / max(length(e), 1e-7) * sn / sqrt(1. - sn * sn), cov); }
fn look(d: vec3f, lod: f32, cap: f32) -> vec3f { let e = probe(normalize(d), .22); /* what the picture does not show, or the car hides: the belt round the car */ let c = frame.viewProjNJ * vec4f(d, 0.); if (c.w <= .02) { return e; } let uv = c.xy / c.w * vec2f(.5, -.5) + .5; let o = max(max(-uv.x, uv.x - 1.), max(-uv.y, uv.y - 1.)); let l = min(lod, f32(textureNumLevels(scene)) - 1.); let sc = scene_at(scene, uv, l); let t0 = sc.rgb; let t = t0 * min(1., cap / max(luma(t0), 1e-4)); return mix(e, t, sc.a * (1. - smoothstep(0., .22, o))); }
fn plain(v: V) -> GO { let P = plain_at(vec2f(v.g.x + .5, v.g.y / .41), v.s); let q = pane(P.p, P.n, P.b, v.g, normalize(P.p - eye_car()), v.p.xy); var r: GO; r.color = vec4f(q.rgb + env_diffuse(vec3f(0., 1., 0.)) * .0025, q.a); r.vel = vec4f(0.); return r; }
const PEDGE = array<f32, 17>(-.300, -.298, -.294, -.287, -.279, -.269, -.252, -.214, -.166, -.116, -.063, -.009, .046, .106, .178, .275, .400); // rear edge of the pillar trim every 25 mm up the pane (measured on the mesh)
var<private> clr: f32 = 1.; // side panes: air from the pillar keeps the view of the mirror nearly dry
// Dirt on the windscreen, 0..1. Road spray dries wherever no blade comes: a grey-brown film, washed into stripes, with splashes in it, thickest in the corners, and pushed into a bank along the end of each arc.
// Where the blades run they leave fine arcs, a few broad smears and one stripe that the worn rubber always misses.
fn grime(g: vec2f, fw: f32) -> f32 { let n = vt(g * 5. + 3.) * .45 + vt(g * 19. + 11.) * .33 + vt(g * 77. + 29.) * .22; let fine = smoothstep(.0045, .0015, fw); var clean = 0.; var bank = 0.; var arcs = 0.;
  for (var k = 0u; k < 2u; k++) { let w = U.wip[k]; let d = g - w.xy; let r = length(d); let a = atan2(d.y, d.x); let e = U.sw[2u + k]; let rag = (vt(vec2f(a * 26., r * 3. + f32(k) * 9.)) - .5) * .010; let past = (a - e) * r;
    let c = smoothstep(w.z - .004, w.z + .012, r) * smoothstep(w.w + .004 + rag, w.w - .005 + rag, r) * smoothstep(.006 + rag, -.008 + rag, past); clean = max(clean, c);
    bank = max(bank, (exp(-sq((r - w.w - .007 - rag) / .0065)) * step(a, e + .02) + exp(-sq((past - .010 - rag) / .0080)) * step(r, w.w) * step(w.z, r)) * (.35 + .65 * vt(vec2f(a * 60. + r * 40., f32(k) * 5.))));
    let s = f32(k) * 37.; let thin = smoothstep(.66, .92, vt(vec2f(r * 190. + s, a * .8))) * smoothstep(.15, .60, vt(vec2f(r * 60. + s, a * 4.))) * fine; let broad = smoothstep(.50, .95, vt(vec2f(r * 21. + s, a * .9 + 4.))); let miss = exp(-sq((r - mix(w.z, w.w, .63) - .004 * vt(vec2f(a * 7., s))) / .0042)) * smoothstep(.2, .7, vt(vec2f(a * 5., s + 3.)));
    arcs = max(arcs, c * (.46 * thin + .30 * broad * (.5 + .5 * n) + .42 * miss)); }
  let run = smoothstep(.42, .90, vt(vec2f(g.x * 64. + vt(g * 9.) * 2., g.y * 2.6))); let spot = smoothstep(.80, .93, vt(g * 150. + 7.)) * fine; let corner = smoothstep(.30, .72, abs(g.x)) * .25 + smoothstep(.62, .92, g.y) * .12;
  return sat((1. - clean) * ((.26 + .62 * n * n + corner) * (.72 + .55 * run) + .30 * spot * n) + bank * .80 * (1. - clean * .6) + arcs + .035 * clean * n); }
@diagnostic(off, derivative_uniformity) /* s is the same for a whole pane */ @fragment fn fs(v: V) -> GO { let g = v.g; let s = v.s; if (s > 2u) { return plain(v); } let G = glass_at(g, s); let eye = eye_car(); let Vc = normalize(G.p - eye); if (s != 0u) { let md = normalize(vec3f(sign(G.p.x) * .9433, .950, -.560) - eye); clr = mix(.05, .24, smoothstep(.10, .24, length(cross(Vc, md)))); } let cosv = dot(Vc, G.n); let fw = fwidth(g); let pix = max(length(fw) * .5, 1e-5); let wfocus = .00042; let blur = pix + wfocus;
  let dg = v.rel; let vis = v.sun; let E = frame.sunColor * vis; let st = state(g, s);
  // --- beads and drops
  var sl = vec2f(0.); var cov = 0.;
  var b = beads(g + .013, s, .0043, .0005, .0016, 17.7, blur); sl = b.xy; cov = b.z;
  b = beads(g + .031, s, .0083, .0007, .0026, 29.3, blur); sl = mix(sl, b.xy, b.z); cov += (1. - cov) * b.z;
  var hm = textureSampleLevel(hmap, sClamp, g_px(g, s) / ATLAS, 0.); hm = vec4f(hm.r * mix(.18, 1., sat((clr - .05) / .30)), hm.gba); let gl = length(hm.gb); let hfw = fwidth(hm.r);
  if (hm.r > .02) { let w = .07 + .5 * hfw; let c = smoothstep(.25 - w, .25 + w, hm.r); let rho = sqrt(sat(2.02 * (1. - sqrt(hm.r)))); let sn = pow(min(rho, 1.), 1.25) * .66; let d = -hm.gb / (gl + .12); sl = mix(sl, d * sn / sqrt(1. - sn * sn), c); cov = max(c, cov * (1. - c)); }
  // --- film: wiper smear, splash sheet, drop tracks
  var film = 0.; var fs2 = vec2f(0.); let F = st.g; let Tr = st.b;
  let k = select(1u, 0u, g.x < .06); let wd = g - U.wip[k].xy; let wr = length(wd); let er = wd / max(wr, 1e-3); let wa = atan2(wd.y, wd.x); let inside = f32(s == 0u) * smoothstep(U.wip[k].z - .005, U.wip[k].z + .01, wr) * smoothstep(U.wip[k].w + .002, U.wip[k].w - .006, wr) * smoothstep(U.sw[2u + k] + .01, U.sw[2u + k] - .01, wa);
  if (F > select(.015, .07, U.ice.x > .02)) { let n1 = vt(vec2f(wr * 95., wa * 5.)); let n2 = vt(vec2f(wr * 520., wa * 16.) + 9.); let n3 = vt(g * vec2f(70., 26.) + vec2f(0., -U.a.y * 2.)); film = smoothstep(.02, .5, F * (.55 + .9 * n1)); let run = sat(F - 1.) + .35 * smoothstep(.75, 1., U.a.w) * smoothstep(8., 22., U.b.x); let seen2 = smoothstep(.0019, .0009, max(fw.x, fw.y)); fs2 = (er * ((n1 - .5) * (.0004 + .0016 * run) + (n2 - .5) * .0005 * run * seen2) + (vec2f(n3 - .5, (vt(g * vec2f(24., 11.) + vec2f(7., -U.a.y * 1.6)) - .5) * .8) * .011 + (vec2f(vt(g * vec2f(190., 60.) + vec2f(3., -U.a.y * 5.)), vt(g * vec2f(120., 80.) + vec2f(11., -U.a.y * 4.))) - .5) * .009) * sat(F - 1.)) * film; }
  if (Tr > .02 && clr > .08) { let e = .0011; let gx = state(g + vec2f(e, 0.), s).b - state(g - vec2f(e, 0.), s).b; let gy = state(g + vec2f(0., e), s).b - state(g - vec2f(0., e), s).b; let br = smoothstep(.10, .55, Tr * (.45 + .9 * vt(g * 330.))) * sat((clr - .08) * 4.); let thin = inside * (1. - sat(F - 1.)); fs2 += vec2f(gx, gy) * mix(.22, .015, thin) * br; film = max(film, br * (1. - .7 * thin)); } // on the swept part only a skin of water is left: it shines, it does not bend the picture
  // --- wet snow: clumps from the height map, and the skin of slush a blade leaves behind it for half a second
  let rise = dpdy(hm.a); var ia = 0.; if (hm.a > .004) { let gr = vt(g * 430. + 3.) * .6 + vt(g * 1150.) * .4; ia = (1. - exp(-2.7 * hm.a * (.50 + 1.0 * gr))) * .94; cov *= 1. - .9 * smoothstep(.02, .35, hm.a); } // crystals stand in the water: it bends nothing there
  if (U.ice.x > .02 && F > .05 && s == 0u && abs(U.sw[k]) > .05) { let back = (select(U.ang.x, U.ang.z, k == 1u) - wa) * sign(U.sw[k]); if (back > 0. && back < .5) { let n = vt(vec2f(wr * 74., wa * 7.)) * .55 + vt(vec2f(wr * 330., wa * 22.) + 5.) * .45; ia = max(ia, .22 * U.ice.x * inside * smoothstep(.5, .03, back) * smoothstep(.30, .90, n)); } }
  let slope = mix(-fs2, -sl, sat(cov * 1.6)); // sl points down the dome; the outward surface normal leans that way
  // --- refraction through flat side and dome
  var o = Vc; var tir = 0.; var tr = 1.; let wetA = max(cov, film);
  if (wetA > .004) { let dw = refract(Vc, -G.n, .7502); let Nd = normalize(G.n - G.t * slope.x - G.b * slope.y); let r = refract(dw, -Nd, 1.333); let ok = dot(r, r) > .5; o = select(reflect(dw, -Nd), r, ok); tir = select(1., 0., ok); let ci = sat(dot(o, Nd)); tr = select(.0, 1. - pow(1. - ci, 5.) - .02, ok); }
  let od = (frame.carToRel * vec4f(o, 0.)).xyz; let spread = clamp(length(fwidth(od)), 1e-4, 1.2);
  var col = vec3f(0.);
  if (wetA > .004) { let lod = clamp(log2(spread * frame.res.x / (2. * frame.tanHalf.x)) - 1.6, 0., 6.); col = look(od, lod, mix(900., 9., sat(cov * 2.))) * mix(.34, max(tr, .30), 1. - tir);
    let s2 = 2.2e-5 + sq(spread * .34) + sq(.012 * (1. - cov)); let th = 2. * (1. - dot(od, frame.sunDir)); col += min(E / (6.2832 * s2) * exp(-th / (2. * s2)) * tr, vec3f(42., 30., 19.)) * cov; }
  // --- light caught by the pane itself: dust, smear, scratches, water glow
  let Vr = normalize(dg); let cs = dot(Vr, frame.sunDir); let hg = .36 / (12.566 * pow(max(1.64 - 1.6 * cs, .02), 1.5)); let hgw = .75 / (12.566 * pow(max(1.25 - cs, .02), 1.5));
  let mott = vt(g * 9.) * .5 + vt(g * 31. + 5.) * .3 + vt(g * 170.) * .2; let speck = smoothstep(.93, .99, vt(g * 420.)); var dust = .0045 + .006 * mott * mott + .02 * speck * mott; if (s == 0u) { dust *= mix(1.5, 1. - .35 * st.a, inside); } else { // side glass: rain runs back in the wind and dries in long tails, the seal wipes upright stripes when the window is lowered, dirt gathers along the belt
    let run = vt(vec2f(g.x * 9. + g.y * 5., g.y * 95. - g.x * 38. + (vt(g * 14.) - .5) * 5.)); let str = vt(vec2f(g.x * 150., g.y * 2.5)) * .6 + vt(vec2f(g.x * 46. + 9., g.y * 1.7)) * .4; dust = dust * (.55 + 1.1 * str * smoothstep(.36, .10, g.y)) + .013 * smoothstep(.60, .92, run) * (.35 + .65 * mott) + .016 * mott * smoothstep(.075, .018, g.y); dust *= .62; /* washed not long ago */ } dust += .010 * sat(st.r) * .6 + .012 * min(F, 1.) + .030 * sat(F - 1.) * vt(g * vec2f(60., 9.) + vec2f(0., -U.a.y * 2.)) + .010 * st.a * inside * vt(vec2f(wr * 700., wa * 3.));
  var haze = E * (dust * hg + .010 * cov * hgw);
  let Sc = normalize((frame.relToCar * vec4f(frame.sunDir, 0.)).xyz); let den = dot(Sc, G.n);
  if (s == 0u && den > .02 && vis > .01) { let hit = eye + Sc * (dot(G.p - eye, G.n) / den); let dv = vec2f(dot(hit - G.p, G.t), dot(hit - G.p, G.b)); let L = length(dv) + 1e-3; let tang = vec2f(-er.y, er.x); let al = abs(dot(dv / L, tang)); let line = pow(vt(vec2f(wr * 1300., wa * 2.) + f32(k) * 50.), 3.); haze += E * inside * exp(-sq(al / .11)) * line * (.0016 / (L * L + .012)) * (.4 + .6 * st.a); }
  haze *= 1.45; // a windscreen nobody has cleaned: it catches the low sun
  // sky light on the dirt keeps the pane from being perfectly black against dark ground
  haze += env_diffuse((frame.carToRel * vec4f(G.n, 0.)).xyz) * (dust * .35);
  // --- the dash top mirrored in the pane
  let fr = .02 + .98 * pow(1. - sat(cosv), 5.);
  if (s == 0u) { let R = reflect(Vc, G.n); if (R.y < -.02) { let y0 = .955; let t = (G.p.y - y0) / -R.y; let h = G.p + R * max(t, 0.); if (h.z < -.38) { let sc = frame.cabinShadow * vec4f(h + vec3f(0., .03, 0.), 1.); let sh = textureSampleCompareLevel(cabinShadowTex, sCmp, sc.xy * vec2f(.5, -.5) + .5, sc.z - .003); let ribs = 1. - .5 * smoothstep(.4, .5, abs(fract(h.z * 55.) - .5)) * smoothstep(.05, .0, abs(h.z + .9)) * smoothstep(.55, .5, abs(h.x)); let upN = (frame.carToRel * vec4f(0., 1., 0., 0.)).xyz; haze += fr * 1.7 * .045 * ribs * (env_diffuse(upN) * .55 + frame.sunColor * vis * sat(dot(upN, frame.sunDir)) * sh / PI) * smoothstep(-.38, -.5, h.z); } } }
  if (s == 0u) { haze += (fr + .02) * screen_in(G.p, reflect(Vc, G.n)) * mix(.40, .24, vis); }
  // --- pane colour, shade band and ceramic border
  var ab = .10; var tint = vec3f(0.);
  if (s == 0u) { ab += .10 * smoothstep(LEN - .070, LEN - .02, g.y); } else { let q = pane(G.p, G.n, G.b, g, Vc, v.p.xy); ab = q.a; tint = q.rgb + .9 * screen_in(G.p, reflect(Vc, normalize(vec3f(sign(G.n.x) * .996, .09, 0.) + G.b * (g.y - .19) * .5))) * (fr + .08); }
  let body = env_diffuse(vec3f(0., 1., 0.)) * .012 * ab;
  var out = col * wetA * (1. - ab * select(.95, .6, s == 0u)) + haze + body + tint * (1. - .8 * cov); var al = wetA + (1. - wetA) * ab;
  if (s == 0u) { let q = grime(g, max(fw.x, fw.y)) * (1. - .55 * sat(cov)) * .80; if (q > .004) { // it hides a part of what is behind it and glows in the light that falls on it: pale against dark ground, brown before the bright sky, and blazing near the sun
    let bk = scene_at(scene, v.p.xy * frame.invRes, 4.5).rgb; let up = env_diffuse(normalize((frame.carToRel * vec4f(G.n, 0.)).xyz)); let L = (min(bk, vec3f(5.)) * .50 + up * .13) * vec3f(1., .93, .84) + E * (.0060 + .100 * hgw); out = mix(out, L, q); al = mix(al, 1., q); } }
  if (ia > .003) { // a clump is a small lampshade: it glows with all the light that falls on it from outside, whatever stands behind it. So it is grey before the bright sky and white before dark ground; thin at the rim it lets more through, and the low sun most of all
    let bk = scene_at(scene, v.p.xy * frame.invRes, 5.).rgb; let up = env_diffuse(normalize((frame.carToRel * vec4f(G.n + Vc * .8, 0.)).xyz)); let L = min(bk, vec3f(6.)) * .24 + up * .66 + E * (.030 + .55 * hgw * (1. - .55 * ia)); var k2 = mix(1.15, .90, ia) * (1. + clamp(rise * 2.2, -.24, .30)); /* the side that looks up is lighter */ if (U.ice.x < .98) { let b2 = scene_at(scene, v.p.xy * frame.invRes, 2.5).rgb; k2 *= min(1., (1.5 + 9. * pow(U.ice.x, 7.)) * (luma(b2) + .002) / max(luma(L), 1e-4)); } /* what thaws is grey and glassy: at most some 1.7 times the ground behind it */ out = mix(out, L * k2, ia); al = mix(al, 1., ia); cov = max(cov, ia); }
  var ed = 1.; if (s == 0u) { ed = min(half_w(g.y) - .006 - abs(g.x), min(.978 * LEN - g.y, g.y + .001)); let m = length(max(abs(g - vec2f(0., .86)) - vec2f(.045, .05), vec2f(0.))) - .012; ed = min(ed, m + .012); } else { ed = 1.; // side pane: rubber channel along the pillar and the belt, then the polished edge of the glass, 5 mm thick
    let q = clamp(g.y / .025, 0., 15.99); let i0 = u32(q); let e0 = PEDGE[i0]; let e1 = PEDGE[i0 + 1u]; let e_1 = PEDGE[max(i0, 1u) - 1u]; let e2 = PEDGE[min(i0 + 2u, 16u)]; let sl2 = mix(e1 - e_1, e2 - e0, fract(q)) / .05; let d = (g.x - mix(e0, e1, fract(q))) / sqrt(1. + sl2 * sl2); let db = g.y - .0135; let dm = min(d - .0075, db);
    if (dm < .0065) { let aw = pix * .8 + .0002; let edge = smoothstep(-aw, aw, dm) * smoothstep(.0036 + aw, .0036 - aw, dm) * smoothstep(.0, .006, db - dm); /* along the belt the glass goes down into the door: no edge there */ let rub = smoothstep(aw, -aw, dm); let sky = env_specular((frame.carToRel * vec4f(normalize(vec3f(-G.n.x * .4, .75, .55)), 0.)).xyz, .3);
      let hl = smoothstep(.0013, .0002, abs(dm - .0027)); let ec = sky * (vec3f(.62, .86, .72) * .13 + vec3f(.92, 1., .95) * .42 * hl) + vec3f(.002); out = mix(out, ec, edge * .86); al = mix(al, 1., edge * .86); out = mix(out, vec3f(.0022) + sky * .004, rub); al = mix(al, 1., rub); cov = max(cov * (1. - rub), rub); } }
  if (ed < .012) { // the black printed border ends in a few rows of fine dots, 3 mm in all: from the seat it reads as a clean edge
    let DP = .0012; let pm = max(fw.x, fw.y); let q = g / DP; let rw = floor(q.y / .866); let c = vec2f(fract(q.x + .5 * rw) - .5, (fract(q.y / .866) - .5) * .866); let rr = mix(.66, .12, smoothstep(.0075, .0108, ed)); let aa = pm * .6 / DP + .10; let fd = smoothstep(rr + aa, rr - aa, length(c)) * step(ed, .0110); let fav = min(3.6 * rr * rr, 1.) * smoothstep(.0114, .0090, ed); let big = smoothstep(3.5, 6., DP / pm);
    let fr2 = max(mix(fav, fd, big), smoothstep(.0084, .0074, ed)); /* dots smaller than about three pixels would beat against the pixel grid */ out = mix(out, vec3f(.0035) + haze * .15, fr2); al = mix(al, 1., fr2); cov = max(cov, fr2); }
  var r: GO; r.color = vec4f(out, al); let ve = velocity_of(v.rel, v.prel); let va = step(.45, max(cov, film * .8 * sat(length(fs2) * 60.))); r.vel = vec4f(ve * va, 0., va); return r; }
// --- wipers: silhouettes projected on the pane from the eye, with exact motion blur across the exposure
struct W { @builtin(position) p: vec4f, @location(0) t: f32, @location(1) @interpolate(linear) lo: f32, @location(2) hi: f32, @location(3) sw: f32, @location(4) r: vec2f, @location(5) rel: vec3f, @location(6) prel: vec3f, @location(7) @interpolate(flat) arm: f32 };
@vertex fn vsw(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> W { let k = n & 1u; let arm = f32(n >> 1u); let w = U.wip[k]; let q = array(vec2f(0., 0.), vec2f(1., 0.), vec2f(0., 1.), vec2f(0., 1.), vec2f(1., 0.), vec2f(1., 1.))[i % 6u]; let f = (f32(i / 6u) + q.y) / 16.;
  let mid = mix(w.z, w.w, .5); let r = select(mix(w.z, w.w, f), mix(.0, mid + .015, f), arm > .5); let c = select(U.ang.xy, U.ang.zw, k == 1u); let a = c.x; let e = vec2f(cos(a), sin(a)); let nn = vec2f(-e.y, e.x);
  // section: half width and height range above the pane
  let u = abs(f - .5) * 2.; var hw = mix(.0042, .0022, u * u); var h0 = 0.; var h1 = mix(.0095, .0045, u * u); if (arm > .5) { let jn = smoothstep(.86, .99, f); hw = mix(.0075, .0036, f) + .0012 * jn * (1. - smoothstep(.985, 1., f)); h0 = mix(.002, .0085, f) * (1. - .75 * jn); h1 = h0 + mix(.0075, .0042, f) + .003 * jn; }
  let off = select(0., .006 * sin(f * 3.14), arm > .5); let g0 = w.xy + e * r + nn * off; let P = glass_at(g0, 0u); let V1 = normalize(P.p - eye_car()); let vn1 = max(dot(V1, P.n), .12); let sh = -vec2f(dot(V1, P.t), dot(V1, P.b)) / vn1; let dp = dot(sh, nn);
  let lo = min(-hw + dp * h0, -hw + dp * h1); let hi = max(hw + dp * h0, hw + dp * h1); let s = abs(U.sw[k]) * r * .0045 + .0004; let t = mix(lo - s - .0015, hi + s + .0015, q.x);
  let g = g0 + nn * t + e * dot(sh, e) * mix(h0, h1, .5); let G = glass_at(g, 0u); var o: W; o.rel = (frame.carToRel * vec4f(G.p, 1.)).xyz; o.prel = (frame.prevCarToRel * vec4f(G.p, 1.)).xyz; o.p = clip_of(o.rel); o.t = t; o.lo = lo; o.hi = hi; o.sw = s; o.r = vec2f(f, g.y); o.arm = arm; return o; }
@fragment fn fsw(v: W) -> GO { let px = fwidth(v.t) * .6; let s = v.sw + px; let c = sat((min(v.t + s, v.hi) - max(v.t - s, v.lo)) / (2. * s)) * smoothstep(-.012, .004, v.r.y) * smoothstep(0., .01, v.r.x) * smoothstep(1., .985, v.r.x); if (c < .002) { discard; }
  let q = (v.t - v.lo) / max(v.hi - v.lo, 1e-4); let up = env_diffuse(vec3f(0., 1., 0.)); let back = env_diffuse(-frame.camFwd); var col = back * .018 + up * .05 * smoothstep(.72, .96, q) * smoothstep(1.02, .97, q); col += back * .03 * smoothstep(.06, .0, abs(q - .34)) * (1. - v.arm);
  var r: GO; r.color = vec4f(col * c, c); r.vel = vec4f(velocity_of(v.rel, v.prel), 0., 1.) * step(.5, c); return r; }
`;
export default class Glass {
  constructor(ctx) { this.ctx = ctx; this.wiper = 0; this.phase = 0; this.wait = .5; this.moving = false; this.step = 0; this.time = 0; this.splashes = []; this.ang = WIPERS.map(w => w.a0); this.prevAng = [...this.ang]; this.rate = [0, 0]; this.warm = globalThis.LL_OPTS?.warm ?? 160; this.pending = 0; this.ridge = [0, 0, 0, 0]; }
  async init(game) { this.game = game; const c = this.ctx, U = GPUBufferUsage, T = GPUTextureUsage, f16 = 'rgba16float';
    this.STEPS = 8; this.uSize = 256; this.ubuf = c.buffer(this.uSize * this.STEPS, U.UNIFORM, 'glassU'); this.udata = new Float32Array(64);
    const SC = U.STORAGE | U.COPY_SRC /* tests put the drops of a moment back */; this.drops = c.buffer(N * 32, SC, 'drops'); this.gain = c.buffer(N * 4, SC, 'gain'); this.mv = c.buffer(16 + NM * 32, SC, 'movers'); this.ls = c.buffer(16 + N * 4 + NR * 32, SC, 'lists');
    this.hmap = c.texture({ label: 'dropHeight', size: [AW, AH], format: f16, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING }); this.smap = c.texture({ label: 'glassState', size: [AW / 2, AH / 2], format: f16, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC | T.COPY_DST }); this.hv = this.hmap.createView(); this.sv = this.smap.createView();
    const u = (v) => ({ visibility: v, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 192 } }), st = (v, t = 'storage') => ({ visibility: v, buffer: { type: t } }), tx = v => ({ visibility: v, texture: {} }), b = a => a.map((e, i) => ({ binding: i, ...e }));
    this.LS = c.layout(b([u(4), st(4), st(4), st(4), st(4)]), 'glassSim'); this.LM = c.layout(b([u(3), st(1, 'read-only-storage')]), 'glassState'); this.LH = c.layout(b([st(1, 'read-only-storage'), u(3)]), 'glassHeight'); this.LD = c.layout(b([u(3), tx(2), tx(2), tx(2), tx(2), tx(2)]), 'glassDraw'); this.probe = Probe.shared(c);
    const ub = { buffer: this.ubuf, size: 192 }; this.GS = c.group(this.LS, [ub, ...[this.drops, this.gain, this.mv, this.ls].map(x => ({ buffer: x }))]); this.GM = c.group(this.LM, [ub, { buffer: this.mv }]); this.GH = c.group(this.LH, [{ buffer: this.drops }, ub]); this.ub = ub;
    const sim = c.shader('glassSim', SIM), sm = c.shader('glassState', STATE), dr = c.shader('glassDraw', DRAW), hm = c.shader('glassHeight', HEIGHT), one = { srcFactor: 'one', dstFactor: 'one' }, over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, keep = { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' };
    const S = (label, vs, fs, t, top = 'triangle-list') => c.pipeline({ label, module: sm, vs, fs, kind: 'custom', depth: null, cull: 'none', topology: top, groups: [this.LM], targets: [{ format: f16, ...t }] });
    // alpha of the final target is kept as "exterior seen directly": 1 = plain exterior, 0 = drop, wiper, border
    const tg = [{ format: f16, blend: { color: over, alpha: keep } }, { format: 'rg16float', blend: { color: over, alpha: over } }], depth = { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: false };
    [this.pU, this.pC, this.pB, this.pGrow, this.pWipe, this.pMove, this.pH, this.pR, this.pG, this.pW] = await Promise.all([c.computePipeline('glassUpdate', sim, [this.LS], 'update'), c.computePipeline('glassCollide', sim, [this.LS], 'collide'), c.computePipeline('glassBeads', sim, [this.LS], 'beads'),
      S('glassGrow', 'vs', 'grow', { blend: { color: { srcFactor: 'one', dstFactor: 'constant' }, alpha: { srcFactor: 'one', dstFactor: 'constant' } } }), S('glassWipe', 'vs', 'wipe', {}), S('glassMove', 'vsm', 'mover', { blend: { color: over, alpha: over }, writeMask: 5 }, 'triangle-strip'),
      ...[['glassHeight', 'vs', 'fs'], ['glassRidge', 'vr', 'fr']].map(([label, vs, fs]) => c.pipeline({ label, module: hm, vs, fs, kind: 'custom', depth: null, cull: 'none', topology: 'triangle-strip', groups: [this.LH], targets: [{ format: f16, blend: { color: one, alpha: one } }] })),
      c.pipeline({ label: 'glass', module: dr, kind: 'custom', cull: 'none', groups: [this.LD], targets: tg, depth }), c.pipeline({ label: 'wipers', module: dr, vs: 'vsw', fs: 'fsw', kind: 'custom', cull: 'none', groups: [this.LD], targets: tg, depth })]);
    const e = c.device.createCommandEncoder(); e.beginRenderPass({ colorAttachments: [{ view: this.sv, loadOp: 'clear', storeOp: 'store', clearValue: [.75, 0, 0, .4] }] }).end(); c.queue.submit([e.finish()]);
    // the car has been standing in the rain for a while
    for (let i = 0; i < this.warm; i += this.STEPS) await c.turn(() => { const enc = c.device.createCommandEncoder(); for (let k = 0; k < this.STEPS; k++) { this.#wipers(1 / 14, .9); this.#uniform(k, 1 / 14, i / 14); this.#step(enc, k, 1 / 14); } c.queue.submit([enc.finish()]); }); }
  // amount 0..1, side -1 (left) .. 1 (right) or 'left' | 'right'
  splash(amount = .5, side = 0) { if (typeof side === 'string') side = side === 'left' ? -1 : side === 'right' ? 1 : 0; this.pending = Math.min(1.2, this.pending + amount); this.side = clamp(side || 0, -1, 1); if (amount > .35) this.wait = Math.min(this.wait, .25); }
  #fall() { const g = this.game, w = g.wx; return clamp(g.wet ?? .7, 0, 1) * (w?.fall === undefined ? 1 : Math.max(w.fall, .42 * w.snow)); } // what lands on the panes: rain, or snow that melts there
  #wipers(dt, wet) { this.prevAng = [...this.ang]; const fast = wet > .85 || this.boostWipe > 0; const T = this.game.wx?.rain > .5 ? .95 : fast ? 1.15 : 1.4; this.boostWipe = Math.max(0, (this.boostWipe || 0) - dt);
    if (!this.moving) { this.wait -= dt; if (this.wait <= 0 && (wet > .05 || this.boostWipe > 0)) { this.moving = true; this.phase = 0; } } else { this.phase += dt / T; if (this.phase >= 1) { this.phase = 0; this.moving = false; this.wait = fast ? .02 : Math.min(clamp(7.5 - 6.2 * wet, .6, 6.5), 8 - 5.3 * (this.game.wx?.snow || 0)); } }
    const x = this.phase, up = x < .48 ? x / .48 : 1 - (x - .48) / .52; this.wiper = .5 - .5 * Math.cos(Math.PI * clamp(up, 0, 1)); WIPERS.forEach((w, i) => { this.ang[i] = w.a0 + (w.a1 - w.a0) * this.wiper; this.rate[i] = (this.ang[i] - this.prevAng[i]) / Math.max(dt, 1e-3); }); }
  // slush at the turn of the blades and on the lower edge: each stroke brings some, it melts slowly on the warm glass. Where the snow ends it is gone after 150 m at any speed (or some seconds, standing), and rain takes it away
  #slush(dt, v) { const W = this.game.wx || {}, sn = W.snow > .02 ? W.snow : 0, R = this.ridge, t = 1 - sn; this.shed = 0; if (!sn && R[0] + R[1] < .03) { R[0] = R[1] = 0; return; } const k = t * Math.max(.25, v / 42), m = Math.exp(-dt * (1 / 13 + k + .7 * (W.rain || 0))), q = .10 * k * dt; this.shed = 26 * k * R[0]; for (const i of [0, 1]) R[i] = Math.max(0, R[i] * m - q); if (!this.moving) { this.met = 0; return; }
    if (this.wiper > .985 && this.met !== 1) { this.met = 1; R[0] = Math.min(1, R[0] + .34 * sn); R[2] = (R[2] + .27) % 64; } else if (this.phase > .9 && this.met === 1) { this.met = 2; R[1] = Math.min(1, R[1] + .34 * sn); R[3] = (R[3] + .27) % 64; } }
  #uniform(k, dt, time, splash = 0) { this.#slush(dt, Math.max(0, this.game.state?.speed || 0)); const S = this.game.state || {}, W = this.game.wx || {}, sn = W.snow > .02 ? W.snow : 0, u = this.udata, wet = this.#fall(), v = Math.max(0, S.speed || 0), c = quat.conj(S.q || [0, 0, 0, 1]), g = quat.rot(c, [0, -9.81, 0]);
    const a = [g[0] - (S.alat || 0), g[1], g[2] + (S.along || 0)], q = v * v / 625; // force felt by a drop in car space; airflow pressure relative to 25 m/s
    u.set([dt, time % 1000, this.step++ % 65536, wet, v, splash, this.side || 0, (15 + 48 * wet) * (1 + 2.6 * clamp(1 - (v - 1) / 8, 0, 1)) * Math.min(1, wet * 4) * (1 - .92 * sn * (1 - (W.fall ?? 1))) + 430 * (W.rain || 0)], 0); // where it snows the water comes from the flakes
    u.set([sn, sn * Math.min(150, 62 + 3.2 * v), 1 + (1 - sn) * (2 + .2 * v) + 3 * (W.rain || 0), .38, ...this.ridge], 40);
    u.set([a[0], a[1] * .4081 + a[2] * .9129, 0, 26 * q, a[2], a[0] * .4374 + a[1] * .8992, 30 * q, 5 * q, a[2], -a[0] * .4374 + a[1] * .8992, 30 * q, 5 * q], 8);
    WIPERS.forEach((w, i) => { u.set([w.p[0], w.p[1], w.r0, w.r1], 20 + i * 4); u[28 + 2 * i] = this.ang[i]; u[29 + 2 * i] = this.prevAng[i]; u[32 + i] = this.rate[i]; u[34 + i] = w.a1; }); u[36] = this.game.cockpit?.lit ?? 0; u[37] = this.shed || 0; this.ctx.queue.writeBuffer(this.ubuf, k * this.uSize, u, 0, 48); }
  #step(enc, k, dt) { const c = this.ctx, o = [k * this.uSize]; enc.clearBuffer(this.mv, 0, 16); enc.clearBuffer(this.ls, 0, 16);
    let p = enc.beginComputePass({ label: 'glassSim', ...c.time('glassSim') }); p.setBindGroup(0, c.g0()); p.setBindGroup(1, this.GS, o); p.setPipeline(this.pU); p.dispatchWorkgroups(N / 64); p.setPipeline(this.pC); p.dispatchWorkgroups(N / 64); p.setPipeline(this.pB); p.dispatchWorkgroups(NR / 64); p.end();
    p = enc.beginRenderPass({ label: 'glassState', colorAttachments: [{ view: this.sv, loadOp: 'load', storeOp: 'store' }], ...c.time('glassState') }); p.setBindGroup(0, c.g0()); p.setBindGroup(1, this.GM, o); const wet = this.#fall();
    p.setPipeline(this.pGrow); p.setBlendConstant([Math.exp(-dt * (.12 - .07 * Math.min(1, wet * 2) + .09 * wet)), Math.exp(-dt / .32), Math.exp(-dt / .8), Math.exp(-dt / 14)]); p.draw(3); if (this.ang[0] !== this.prevAng[0]) { p.setPipeline(this.pWipe); p.draw(3); } p.setPipeline(this.pMove); p.draw(4, NM); p.end(); }
  update(dt, game) { this.game = game; dt = Math.min(dt, .05); this.dt = game.paused ? 0 : dt; if (!this.dt) return; this.time += dt; const s = this.pending; this.pending = s > .01 ? s * Math.exp(-dt / .07) : 0; if (s > .5) this.boostWipe = 3; this.#wipers(dt, this.#fall()); this.#uniform(0, dt, this.time, s * Math.min(1, dt * 14)); }
  compute(enc) { const c = this.ctx; if (this.dt) this.#step(enc, 0, this.dt);
    if (this.game?.camera?.view === 'bonnet') return; // no glass in that view
    const p = enc.beginRenderPass({ label: 'dropHeight', colorAttachments: [{ view: this.hv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], ...c.time('glassHeight') }); p.setBindGroup(0, c.g0()); p.setBindGroup(1, this.GH, [0]); p.setPipeline(this.pH); p.draw(4, N); if (this.ridge[0] + this.ridge[1] > .02) { p.setPipeline(this.pR); p.draw(4, 3); } p.end(); }
  glass(p) { const c = this.ctx; if (this.game?.camera?.view === 'bonnet') return; if (this.gen !== c.rtGen) { this.gen = c.rtGen; this.GD = c.group(this.LD, [this.ub, this.hv, this.sv, c.rtv.copy, (this.game?.cockpit?.disp?.tex || (this.noTex ||= c.texture({ size: [1, 1], format: 'rgba8unorm', usage: 4 }))).createView(), this.probe.view]); }
    p.setBindGroup(1, this.GD, [0]); p.setPipeline(this.pG); p.draw(24 * 12 * 6, 6); p.setPipeline(this.pW); p.draw(96, 4); }
}
