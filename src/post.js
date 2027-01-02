// The lens and the film: TAA -> bloom + sun glare -> dark cabin, motion blur and circle of confusion -> bokeh -> exposure, tone and grain.
import { LOOKS, LENSES } from './look.js';
const FS = /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: V; o.p = vec4f(q * 2. - 1., 0., 1.); o.uv = vec2f(q.x, 1. - q.y); return o; }
struct PU { a: vec4f /* reset, shutter/dt, exposure, frame */, b: vec4f /* canvas size, 1/canvas */, c: vec4f /* how large the whole scene would be, drawn as fine as the middle of the smoothed picture; how many times finer that is than what is drawn, its inverse */, d: vec4f /* barrel of the lens, 1 / (1 + barrel), height / width, 4 / (1 + (height / width) ^ 2) */ };
struct EX { ev: f32, logl: f32, vis: f32, off: f32, clear: f32, a: f32, b: f32, c: f32 };
struct LK { a: vec4f /* focal m, f-number, focus m, largest blur radius px */, b: vec4f /* dark, d0, d1, hot */, c: vec4f /* grain, grain size, bloom, halation */, d: vec4f /* vignette, near edge of a split sharp zone m, blur beyond it, bloom in the cabin */, e: vec4f /* contrast below and above the pivot, colour, clarity */, f: vec4f /* barrel, colour fringe, depth of the cabin gaps, spilled light */, g: vec4f /* extra motion blur at the sides, brightness of the dash light on film, soft corners px, sunbeams in the cabin */, h: vec4f /* light in the cabin, how strongly its bright parts are held back */, i: vec4f /* length of the zoom blur in the corners, how fast the car is 0..1, where it is heading */, j: vec4f /* black point */ };
`;
// The bend of a wide lens holds the middle straight and warps the edges, most of it in the outer third; the camera is opened by the same amount. The smoothed picture is stored as the film sees it, already bent:
// the middle gets every pixel it can show, the edges, which the bend squeezes, get no more than that, and what the bend pushes out of the picture gets none. Bloom, light shafts and depth stay in the straight picture of the scene.
const BEND = /* wgsl */`
fn bend(r2: f32) -> f32 { return 1. + P.d.x * r2 * mix(.3 + .7 * r2, r2 * r2, .55); }
fn rad2(q: vec2f) -> f32 { let a = q * vec2f(1., P.d.z); return dot(a, a) * P.d.w; } // 1 in the corners
fn slope(r2: f32) -> f32 { return (1. + P.d.x * r2 * (.405 + r2 * (1.575 + r2 * 3.85))) * P.d.y; } // how fast the straight picture runs by along the radius
fn to_scene(f: vec2f) -> vec2f { let q = f - .5; return .5 + q * bend(rad2(q)) * P.d.y; }
fn to_film(s: vec2f, near: f32, N: i32) -> vec2f { let q = s - .5; let t = sqrt(rad2(q)); var r = near; for (var i = 0; i < N; i++) { let r2 = r * r; r -= (r * bend(r2) * P.d.y - t) / slope(r2); } return .5 + q * (r / max(t, 1e-7)); } // near: radius of a place close by
`;
// A quarter of what is drawn lies beyond the edge of the bent picture. A frame right before the eye, drawn before everything else, keeps the machine from working on it. It ends a little outside, for what looks at its neighbours.
const HIDE = FS + BEND + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vh(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let c = array<vec2f, 6>(vec2f(0., 0.), vec2f(1., 0.), vec2f(0., 1.), vec2f(1., 0.), vec2f(1., 1.), vec2f(0., 1.))[i % 6u]; let n = i / 6u; let u = (f32(n % 16u) + c.x) / 8. - 1.; let p = array<vec2f, 4>(vec2f(u, -1.), vec2f(1., u), vec2f(-u, 1.), vec2f(-1., -u))[n / 16u]; return vec4f(p * mix(bend(rad2(p * .5)) * P.d.y + .014, 1.3, c.y), 1., 1.); }
@fragment fn fs() -> O { return O(vec4f(0.), vec4f(0.)); }
`;
const CR = /* wgsl */`
fn cr5(t: texture_2d<f32>, uv: vec2f) -> vec4f { let s = vec2f(textureDimensions(t)); let p = uv * s; let c = floor(p - .5) + .5; let f = p - c; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f);
  let w12 = w1 + w2; let a = (c - 1.) / s; let b = (c + w2 / w12) / s; let d = (c + 2.) / s; let m = w12.x * w12.y; let n = w12.x * w0.y; let o = w0.x * w12.y; let q = w3.x * w12.y; let r = w12.x * w3.y;
  return max((textureSampleLevel(t, sClamp, b, 0.) * m + textureSampleLevel(t, sClamp, vec2f(b.x, a.y), 0.) * n + textureSampleLevel(t, sClamp, vec2f(a.x, b.y), 0.) * o + textureSampleLevel(t, sClamp, vec2f(d.x, b.y), 0.) * q + textureSampleLevel(t, sClamp, vec2f(b.x, d.y), 0.) * r) / (m + n + o + q + r), vec4f(0.)); }
`;
const ENC = /* wgsl */`
fn enc(c: vec3f) -> vec3f { let t = c / (1. + luma(c)); return vec3f(dot(t, vec3f(.25, .5, .25)), dot(t, vec3f(.5, 0., -.5)), dot(t, vec3f(-.25, .5, -.25))); }
fn dec(y: vec3f) -> vec3f { let t = max(vec3f(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), vec3f(0.)); return t / max(1. - luma(t), 1e-3); }
`;
// Smoothing over time, in three steps. Two at the size of the drawn picture, where everything is worked out that is the same for all the finer pixels that look at one drawn pixel:
// ONE: its colour, with the light of the cabin, in a form in which light and colour can be averaged; alpha is the share of glass or cabin, below zero on the cabin itself.
// TWO: which colours stand around it (middle and half size of a box: what was seen before may not leave it) and how it moved. The sign of the box's sides tells whether the cabin is near: x no, y all around.
const ONE = FS + ENC + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var cur: texture_2d<f32>;
@group(1) @binding(2) var cdep: texture_depth_2d;
@group(1) @binding(3) var<storage, read> X: EX;
@group(1) @binding(4) var<uniform> K: LK;
// The cabin is a dark room with a bright window: darker the closer it is to the eye, burning sun spots stay, dials and screen are held to one level (whites back, dim parts up), and the glass of the
// inside mirror (im) shows the world outside, half as bright as the view through the windscreen. Done on every single look, before they are averaged: only so an outline against the bright land stays smooth.
fn room(c0: vec3f, a: f32, d: f32, im: f32) -> vec3f { let on = sat((a - 1.) * 45.); let ex = X.ev * P.a.z; let c = c0 * mix(K.h.x / (1. + K.h.y * luma(c0) * ex), 1., on); let l = luma(c); let hot = smoothstep(K.b.w, K.b.w * 6., l * X.ev);
  let k = mix(mix(K.b.x, 1., smoothstep(K.b.y, K.b.z, d)), 1., max(on, hot * .8)); return mix(c * k * mix(1., K.g.y / max(ex, .01) * .78 * pow(clamp(l * K.g.y / 1.4, .02, 4.), -.18), on), c0 * .085, im); }
@fragment fn fs(v: V) -> @location(0) vec4f { let px = vec2i(v.p.xy); let s = clean(textureLoad(cur, px, 0)); let z = textureLoad(cdep, px, 0); let lv = floor(max(s.a - .9, 0.)); let sa = min(s.a - lv, 1.2); /* lv: see LIVE in wgsl/cockpit.js */ var c = min(s.rgb, vec3f(4000.)); if (z > 0.) { var im = 0.; if (v.uv.y < .62) { let mp = (frame.relToCar * vec4f(rel_from_depth(v.uv, z), 1.)).xyz - vec3f(-.020, 1.216, -.262); im = smoothstep(.150, .140, length(mp)) * smoothstep(.0014, .0007, abs(dot(mp, vec3f(-.2064, -.1219, .9709)))); } c = room(c, sa, frame.near / z, im); }
  return vec4f(enc(c * max(X.ev, .02)), select(max(s.a, 0.), -max(sa + lv, .001), z > 0.)); }
`;
const TWO = FS + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var one: texture_2d<f32>;
@group(1) @binding(2) var vel: texture_2d<f32>;
@group(1) @binding(3) var dep: texture_depth_2d;
@group(1) @binding(4) var cdep: texture_depth_2d;
struct O { @location(0) mid: vec4f, @location(1) half: vec4f };
@fragment fn fs(v: V) -> O { let px = vec2i(v.p.xy); let mx = vec2i(frame.res) - 1; var m1 = vec3f(0.); var m2 = vec3f(0.); var lo = vec3f(9.); var hi = vec3f(-9.); var best = -1.; var bo = vec2i(0); var a0 = 0.; var de0 = 0.; var nc = 0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2i(x, y); let q = clamp(px + o, vec2i(0), mx); let s = textureLoad(one, q, 0); let c = s.rgb; m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
    if (((x + y) & 1) == 0) { var z: f32; if (s.a < 0.) { z = textureLoad(cdep, q, 0) + 16.; nc++; } else { z = textureLoad(dep, q, 0); } if (z > best) { best = z; bo = o; } if (x == 0 && y == 0) { a0 = s.a; de0 = select(z, 0., s.a < 0.); } } } }
  let mean = m1 / 9.; let sd = sqrt(max(m2 / 9. - mean * mean, vec3f(0.))); let cab = a0 < 0.; let up = sat((P.c.z - 1.) * 5.); let lens = smoothstep(.6, .9, 1. - abs(a0)); let useN = best >= 16. || (lens < .5 && best > de0 * 1.25); let ve = textureLoad(vel, clamp(px + select(vec2i(0), bo, useN), vec2i(0), mx), 0).xy; let sp = length(ve * P.c.xy);
  let still = up * sat(1. - sp * 2.); let g = mix(mix(1.35, .95, sat(sp * .15)) * mix(1., .85, lens), 2.6, still); /* what stands still may keep detail finer than one frame can show */ let xt = (hi - lo) * .35 * still * select(0., 1., cab && a0 >= -1.005); let bl = max(mean - sd * g, lo) - xt; let bh = min(mean + sd * g, hi) + xt; let ex = .5 * (bh - bl) + 1e-4;
  return O(vec4f(.5 * (bl + bh), ve.x), vec4f(ex * vec3f(select(1., -1., nc == 0), select(1., -1., nc == 5), 1.), ve.y)); }
`;
const TAA = FS + CR + BEND + ENC + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var one: texture_2d<f32>;
@group(1) @binding(2) var mid: texture_2d<f32>;
@group(1) @binding(3) var half: texture_2d<f32>;
@group(1) @binding(4) var hist: texture_2d<f32>;
@group(1) @binding(5) var<storage, read> X: EX;
// The smoothed picture is as fine as the screen, whatever size the scene is drawn at: every frame looks at other points (jitter), and what they saw is kept where it was seen. So the dials
// and everything else that stands still reach the full resolution of the display, and the land comes close to it.
@fragment fn fs(v: V) -> @location(0) vec4f { let mx = vec2i(frame.res) - 1; let k = max(X.ev, .02); let j = vec2f(-frame.jitter.x, frame.jitter.y) * .5 * frame.res; let r2 = rad2(v.uv - .5); let su = to_scene(v.uv); let ra = P.c.z / bend(r2); let up = sat((P.c.z - 1.) * 5.); let ip = su * frame.res; let px = clamp(vec2i(floor(ip - j)), vec2i(0), mx); let j0 = vec2f(px) + .5 + j - ip; let kk = 2.2 * ra * ra;
  let s0 = textureLoad(one, px, 0); let M = textureLoad(mid, px, 0); let D = textureLoad(half, px, 0); let cab = s0.a < 0.; let lv = select(0., floor(max(abs(s0.a) - .9, 0.)), cab); let a0 = abs(s0.a) - lv; let ctr = M.xyz; let ex = abs(D.xyz); let ve = vec2f(M.w, D.w); let none = D.x < 0.; let all5 = D.y < 0.;
  // the four drawn points next to this place: how much of each falls on this pixel
  let o = select(vec2i(-1), vec2i(1), j0 < vec2f(0.)); let w0 = exp(-kk * j0 * j0); let dn = j0 + vec2f(o); let w1 = exp(-kk * dn * dn); let ws = (w0.x + w1.x) * (w0.y + w1.y); let sum = s0.rgb * (w0.x * w0.y) + textureLoad(one, clamp(px + vec2i(o.x, 0), vec2i(0), mx), 0).rgb * (w1.x * w0.y) + textureLoad(one, clamp(px + vec2i(0, o.y), vec2i(0), mx), 0).rgb * (w0.x * w1.y) + textureLoad(one, clamp(px + o, vec2i(0), mx), 0).rgb * (w1.x * w1.y);
  let near = mix(1., clamp(ws * 1.25, .05, 1.), up); /* did a point of this frame fall on this pixel of the screen? */ let soft_c = textureSampleLevel(one, sClamp, (ip - j) * frame.invRes, 0.).rgb; let c = mix(soft_c, sum / max(ws, 1e-6), sat(near * 1.6));
  let lens = smoothstep(.6, .9, 1. - a0); let mask = select(lens, max(a0, 1.), cab); // drops and cabin are fixed to the camera
  let uv = to_film(su - ve, sqrt(r2), 2); if (P.a.x > .5 || any(uv < vec2f(0.)) || any(uv > vec2f(1.))) { return vec4f(dec(soft_c) / k, mask); }
  if (lv > .5) { let was = enc(clean(textureSampleLevel(hist, sClamp, v.uv, 0.)).rgb * k); return vec4f(dec(mix(was, soft_c, select(.5, 1., lv > 1.5))) / k, mask); } // pointers and figures that move over a still face: a pointer leaves a short even trail, a new figure is there at once
  var h0 = cr5(hist, uv); if (cab && h0.a < .97) { h0 = textureSampleLevel(hist, sClamp, v.uv, 0.); } /* what runs over the glass of a mirror came from beyond its rim: nothing of the bright land outside may follow it in */ h0 = clean(h0); var h = enc(h0.rgb * k); let sp = length(ve * P.c.xy);
  let d = h - ctr; let u = max(max(abs(d.x) / ex.x, abs(d.y) / ex.y), abs(d.z) / ex.z); h = select(h, ctr + d / u, u > 1.);
  let f = fract(abs(uv * vec2f(textureDimensions(hist)) - .5)); let soft = (f.x * (1. - f.x) + f.y * (1. - f.y)) * 2.; // resampling loss
  let dl = 1. - abs(c.x - h.x) / max(max(c.x, h.x), .12); var al = mix(.14, .045, dl * dl); al = max(al, .04 + .06 * soft * sat(sp)); al = mix(al, max(al, .16), lens); al = max(al, sat((sp - 30.) / 200.) * .3); al = max(al, up * .30 * step(1.005, a0) /* lit figures change at once */); if (!cab && lens < .5) { al = max(al, .45 * max(frame.storm.x, fract(P.a.w) * 1.6 /* snow falls */) * sat((c.x - h.x) / max(h.x, .03) * 2. - .3)); } al *= mix(1., near, up * sat(1.6 - sp * .1)); let bare = !cab && h0.a > .97 && lens < .5 && none; if (none && h0.a > lens + .1) { h0.a = lens; } /* no cabin anywhere near: nothing of it is left in the share either */ al = select(al, .75, bare); // just uncovered by the cabin: no trail of the mirror behind it. Not right beside its outline: there the looks fall on either side in turn, and starting again each time drew the rim of wheel and mirror as dots
  return vec4f(max(dec(mix(h, select(c, soft_c, bare), al)), vec3f(0.)) / k, select(select(mix(h0.a, mask, .35 * mix(1., max(near, .2), up)), mix(clamp(h0.a, select(0., 1., all5), 1.2), mask, al), !none), mask, bare)); } // along its outline the share of the cabin runs in at the pace of the colour, or both stop fitting together and the outline breaks up into dots
`;
const DOWN = FS + BEND + /* wgsl */`
@group(1) @binding(2) var<uniform> P: PU;
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var<storage, read> X: EX;
override FIRST: f32 = 0.;
fn s(uv: vec2f) -> vec3f { let c = textureSampleLevel(t, sClamp, uv, 0.); return select(c.rgb, min(c.rgb, vec3f(90.)) * (1. + 5. * max(c.a - 1., 0.)), FIRST > .5); } // lit instruments (alpha above 1) feed the glow more than their share, and keep their halo when the eye has closed down
fn wt(c: vec3f) -> f32 { return select(1., 1. / (1. + luma(c) * X.ev * .5), FIRST > .5); }
@fragment fn fs(v: V) -> @location(0) vec4f { var d = 1. / vec2f(textureDimensions(t)); var u = v.uv; if (FIRST > .5) { let r = sqrt(rad2(u - .5)); u = to_film(u, r, 4); d = 1. / P.c.xy / (bend(rad2(u - .5)) * P.d.y); } var o = vec3f(0.); var w = 0.;
  let a = s(u + d * vec2f(-2., -2.)); let b = s(u + d * vec2f(0., -2.)); let c = s(u + d * vec2f(2., -2.)); let e = s(u + d * vec2f(-2., 0.)); let f = s(u); let g = s(u + d * vec2f(2., 0.)); let h = s(u + d * vec2f(-2., 2.)); let i = s(u + d * vec2f(0., 2.)); let j = s(u + d * vec2f(2., 2.));
  let k = (s(u + d * vec2f(-1., -1.)) + s(u + d * vec2f(1., -1.)) + s(u + d * vec2f(-1., 1.)) + s(u + d)) * .25; let q = array(k, (a + b + e + f) * .25, (b + c + f + g) * .25, (e + f + h + i) * .25, (f + g + i + j) * .25);
  for (var n = 0; n < 5; n++) { let x = wt(q[n]) * select(.125, .5, n == 0); o += q[n] * x; w += x; } return vec4f(o / w, 1.); }
`;
const UP = (GL) => FS + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var<storage, read> X: EX;
override MIX: f32 = 1.; ${GL ? '@group(1) @binding(2) var rays: texture_2d<f32>;' : ''}
fn tent(uv: vec2f) -> vec3f { let d = 1. / vec2f(textureDimensions(t)); var o = vec3f(0.); for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { o += textureSampleLevel(t, sClamp, uv + d * vec2f(f32(x), f32(y)), 0.).rgb * f32((2 - abs(x)) * (2 - abs(y))); } } return o / 16.; }
fn n2(p: vec2f) -> f32 { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * (3. - 2. * f) + .5) / 128., 0.).g; }
// one reflection: d from its middle, r its size, rim: how much of it is only the edge, tint its colour; the edge lies a little further out for red than for blue
fn ghost(d: vec2f, r: f32, rim: f32, tint: vec3f) -> vec3f { let a = abs(d); let c = length(d); if (c > r * 1.3) { return vec3f(0.); } let x = mix(max(a.y, a.x * .866 + a.y * .5) * 1.06, c, .45) / r; let e = vec3f(x) / vec3f(1.035, 1., .965); return tint * smoothstep(vec3f(1.), vec3f(.90), e) * mix(vec3f(1.), smoothstep(vec3f(.35), vec3f(.95), e), rim); }
// sun light scattered inside the lens: wide veil, fine diffraction rays, reflections
fn glare(uv: vec2f) -> vec3f { let sc = frame.viewProjNJ * vec4f(frame.sunDir, 0.); let nd = vec3f((uv * 2. - 1.) * vec2f(1., -1.) * frame.tanHalf, -1.); let sv = (frame.view * vec4f(frame.sunDir, 0.)).xyz; let c = dot(normalize(nd), sv); if (sv.z > -.05) { return vec3f(0.); }
  let th2 = 2. * (1. - c); let E = frame.sunColor * X.clear; let on = X.vis; let any = max(on, X.off); var o = E * any * (vec3f(.00050, .00049, .00048) / (th2 + .0009) + vec3f(.00026, .00023, .00020) / (th2 + .09));
  if (on > .004) { let s = sv.xy / -sv.z; let p = nd.xy - s; let r = length(p) + 1e-5; let e = p / r; let e2 = vec2f(e.x * e.x - e.y * e.y, 2. * e.x * e.y);
    let fine = pow(n2(e * 21. + 40.), 3.5) * 1.1 + pow(n2(e2 * 5.3 + 11.), 5.) * 2.6; let len = .055 + .10 * n2(e * 6. + 70.); let ca = vec3f(1.12, 1., .86);
    o += E * on * (.00066 / (r * r + .00028)) * fine * exp(-vec3f(r) / (len * ca));
    if (X.b > 0.) { // lens flare: the sun once more on every pair of glass surfaces, mirrored through the middle of the picture. Each one is an image of the aperture (six blades, corners worn round), with a brighter rim and its own coating colour
      let q = nd.xy; let fade = smoothstep(1.35, .45, length(s)); let sl = length(s) + 1e-4; let ax = s / sl; let u = vec2f(dot(q, ax), dot(q, vec2f(-ax.y, ax.x))); // along the line through the sun, and across it
      var g = vec3f(.85, .46, .17) * .20 * smoothstep(.0130, .0055, length(q + s * .98));
      g += ghost(q + s * .55, .040, .55, vec3f(.95, .52, .22)) * .060 + ghost(q + s * .31, .020, .75, vec3f(.34, .46, .50)) * .085 + ghost(q + s * 1.34, .066, .80, vec3f(.85, .36, .20)) * .042 + ghost(q + s * 1.92, .120, .93, vec3f(.50, .44, .24)) * .020 + ghost(q - s * .36, .026, .70, vec3f(.95, .50, .34)) * .070 + ghost(q - s * .74, .014, .85, vec3f(.40, .44, .52)) * .090;
      { let h = length(q + s * .22); let w = (h - (.46 + .20 * sl)) / .030; let arc = exp(-vec3f(sq(w + .9), sq(w), sq(w - .9))); g += arc * vec3f(.62, .40, .34) * .014 * smoothstep(-.05, .42, -u.x) * smoothstep(.10, .40, sl); } // a piece of a ring on the far side, its colours apart
      { let l = abs(p.x) + 1e-3; let y = p.y / (.0021 + .0042 * exp(-l * 7.)); g += vec3f(1., .56, .27) * (.11 * exp(-l * 4.6) + .045 * exp(-l * 1.5)) / (1. + y * y * (1. + .5 * abs(y))); } // the streak of a wide film lens, thin and warm
      o += E * on * fade * g * X.b * 2.3; } }
  return o; }
@fragment fn fs(v: V) -> @location(0) vec4f { var c = tent(v.uv) * MIX; ${GL ? `let dir = normalize((transpose(frame.view) * vec4f((v.uv * 2. - 1.) * vec2f(1., -1.) * frame.tanHalf, -1., 0.)).xyz); let air = 1. - fog_at(dir * 90.).a; let r = textureSampleLevel(rays, sClamp, v.uv, 0.).rg; let see = sat(r.x / max(r.y, 1e-4)); c += (glare(v.uv) + frame.sunColor * X.clear * r.y * see * see * see * (.04 + .55 * air)) / .046;` : ''} return vec4f(c, 1.); }
`;
/* Light shafts. The bright sky round the sun is smeared away from the sun; whatever stands in front of it (trees, ridges, pillars, the mirror) leaves a dark streak.
   How strong they are follows from how thick the air is. Three small passes at a quarter of the size: mask, coarse smear, fine smear (64 steps in all). */
const RAYS = FS + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var<storage, read> X: EX;
@group(1) @binding(2) var dep: texture_depth_2d;
@group(1) @binding(3) var cdep: texture_depth_2d;
override STEP: f32 = 0.;
fn sunuv() -> vec3f { let c = frame.viewProjNJ * vec4f(frame.sunDir, 0.); if (c.w < .05) { return vec3f(.5, .5, 0.); } let q = c.xy / c.w; let e = max(abs(q.x), abs(q.y)); return vec3f(q * vec2f(.5, -.5) + .5, smoothstep(2.6, 1.3, e)); }
@fragment fn mask(v: V) -> @location(0) vec4f { let su = sunuv(); if (su.z <= 0.) { return vec4f(0., 0., 0., 1.); } let nd = normalize(vec3f((v.uv * 2. - 1.) * vec2f(1., -1.) * frame.tanHalf, -1.)); let c = dot(nd, normalize((frame.view * vec4f(frame.sunDir, 0.)).xyz)); let th2 = 2. * (1. - c);
  var open = 0.; let px = vec2i(v.uv * frame.res); for (var i = 0; i < 4; i++) { let q = clamp(px + vec2i((i & 1) * 2 - 1, (i >> 1) * 2 - 1), vec2i(0), vec2i(frame.res) - 1); if (textureLoad(cdep, q, 0) <= 0.) { let z = textureLoad(dep, q, 0); open += select(smoothstep(300., 1500., frame.near / max(z, 1e-7)) * .5, 1., z <= 0.); } }
  let g = .020 / (th2 + .007) + .018 / (th2 + .10); let q = min(g, 2.6) * su.z; return vec4f(q * open * .25, q, 0., 1.); } // r: what gets through, g: what would without anything in the way
@fragment fn smear(v: V) -> @location(0) vec4f { let su = sunuv(); if (su.z <= 0.) { return vec4f(0., 0., 0., 1.); } let d = (su.xy - v.uv) * .92; let j = select(0., ign(v.p.xy + 5.588 * (frame.frameIndex % 32.)) - .5, STEP < .02); var o = vec3f(0.); var w = 0.; for (var i = 0; i < 8; i++) { let k = (f32(i) + .5 + j) * STEP; let g = exp(-k * 1.3); o += textureSampleLevel(t, sClamp, v.uv + d * k, 0.).rgb * g; w += g; } return vec4f(o / w, 1.); }
`;
const METER = BEND + /* wgsl */`
struct PU { a: vec4f, b: vec4f, c: vec4f, d: vec4f }; struct EX { ev: f32, logl: f32, vis: f32, off: f32, clear: f32, a: f32, b: f32, c: f32 };
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var<storage, read_write> X: EX;
@group(1) @binding(2) var t: texture_2d<f32>;
@group(1) @binding(3) var dep: texture_depth_2d;
@group(1) @binding(4) var cdep: texture_depth_2d;
@group(1) @binding(5) var fin: texture_2d<f32>;
var<workgroup> H: array<atomic<u32>, 64>;
@compute @workgroup_size(8, 8) fn hist(@builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let n = textureDimensions(t); let st = max((n + 47u) / 48u, vec2u(1u)); for (var y = l.y; y * st.y < n.y; y += 8u) { for (var x = l.x; x * st.x < n.x; x += 8u) { let c = textureLoad(t, vec2u(x, y) * st, 0).rgb; let uv = (vec2f(vec2u(x, y) * st) + .5) / vec2f(n); let zs = vec2f(textureDimensions(cdep)); var z = textureLoad(cdep, vec2u(uv * zs), 0); if (P.d.x > 0.) { let e = to_film(uv, sqrt(rad2(uv - .5)), 4); if (any(abs(e - .5) > vec2f(.498))) { z = textureLoad(cdep, vec2u(to_scene(clamp(e, vec2f(.002), vec2f(.998))) * zs), 0); } } /* beyond the edge of the picture: like the edge */ if (z > 0.) { continue; } /* the meter looks through the windows only: neither the size of the cabin nor its own glow moves the eye */ let w = 40. + 60. * exp(-dot((uv - vec2f(.5, .42)) * vec2f(1.6, 2.4), (uv - vec2f(.5, .42)) * vec2f(1.6, 2.4)));
    atomicAdd(&H[u32(clamp((log2(max(luma(c), 1e-5)) + 10.) * 3.7, 0., 63.))], u32(w)); } }
  workgroupBarrier(); if (li != 0u) { return; }
  var tot = 0.; for (var i = 0u; i < 64u; i++) { tot += f32(atomicLoad(&H[i])); } let a = tot * .20; let b = tot * .90; var acc = 0.; var s = 0.; var w = 0.;
  for (var i = 0u; i < 64u; i++) { let h = f32(atomicLoad(&H[i])); let k = max(min(acc + h, b) - max(acc, a), 0.); s += k * ((f32(i) + .5) / 3.7 - 10.); w += k; acc += h; } // neither the darkest ground nor the sun drives the exposure
  let lg = s / max(w, 1.); let want = (1. - .12 * frame.storm.y) * clamp(.39 / exp2(lg * select(.90, .92, lg > 0.) + max(lg - 1.2, 0.) * .34), .04, 7.); /* dim scenes stay a little dim, as on film */ let reset = P.a.x > .9; let sp = select(1.1, 2.2, want < X.ev); let ev = select(X.ev * pow(want / max(X.ev, 1e-4), 1. - exp(-frame.dt * sp)), want, reset || !(X.ev > 0.));
  // how much of the sun disc the lens sees
  let c = frame.viewProjNJ * vec4f(frame.sunDir, 0.); var vis = 0.; if (c.w > .02) { let uv = c.xy / c.w * vec2f(.5, -.5) + .5; let r = .0052 * frame.res.x / (2. * frame.tanHalf.x) + .5; for (var i = 0u; i < 40u; i++) { let q = sqrt((f32(i) + .5) / 40.) * r; let a = f32(i) * 2.39996; let p = vec2i(uv * frame.res + vec2f(cos(a), sin(a)) * q); if (all(p >= vec2i(0)) && all(p < vec2i(frame.res)) && textureLoad(cdep, p, 0) <= 0. && textureLoad(dep, p, 0) <= 0.) { vis += mix(.35, 1., textureLoad(fin, p, 0).a) / 40.; } } }
  // sun outside the frame but still on the glass in front of the lens
  let eye = frame.relToCar[3].xyz; let off = sun_shadow_at(vec3f(0., .0, 0.), frame.sunDir, vec2f(0.)) * cockpit_shadow(eye, vec3f(0., 0., -1.)); let edge = max(abs(c.x / max(c.w, .02)), abs(c.y / max(c.w, .02))); let offw = off * smoothstep(1.9, 1.0, edge) * step(.02, c.w) * smoothstep(.94, 1.02, edge) * .8;
  let q = select(1. - exp(-frame.dt * 28.), 1., reset); X.ev = ev; X.logl = lg; X.a = want; X.vis = mix(X.vis, vis, q); X.off = mix(X.off, offw, q); X.clear = sq(sky_clear(frame.sunDir)); }
`;
// 1. what the lens sees: the cabin gets darker the closer it is, the shutter smears the road, alpha = signed blur radius in pixels (minus = in front of the focus)
const LENS = FS + BEND + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var<uniform> K: LK;
@group(1) @binding(2) var src: texture_2d<f32>;
@group(1) @binding(3) var velT: texture_2d<f32>;
@group(1) @binding(4) var cdep: texture_depth_2d;
@group(1) @binding(5) var dep: texture_depth_2d;
@group(1) @binding(6) var<storage, read> X: EX;
@group(1) @binding(7) var gC: texture_2d<f32>;
@group(1) @binding(8) var gZ: texture_2d<f32>;
@group(1) @binding(9) var pre: texture_2d<f32>;
struct VL { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) ts: f32 /* sun on the car, the same for the whole picture */ };
@vertex fn vl(@builtin(vertex_index) i: u32) -> VL { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return VL(vec4f(q * 2. - 1., 0., 1.), vec2f(q.x, 1. - q.y), terrain_sun(vec3f(0.))); }
fn gaps(uv: vec2f, d: f32) -> vec4f { let ih = 1. / vec2f(textureDimensions(gC)); var s = vec4f(0.); var w = 1e-5; for (var i = 0; i < 4; i++) { let q = uv + (vec2f(f32(i & 1), f32(i >> 1)) * 2. - 1.) * ih; let z = textureSampleLevel(gZ, sClamp, q, 0.).r; let g = exp(-abs(z - d) / d * 60.) * step(1e-4, z); s += textureSampleLevel(gC, sClamp, q, 0.) * g; w += g; } return select(s / w, vec4f(0., 0., 0., 1.), w < 1e-3); }
// sunbeams in the cabin air and the dust that floats in them; z: distance of what the pixel shows, seen along the view axis
fn sun_in(p: vec3f) -> f32 { let c = frame.cabinShadow * vec4f(p, 1.); let q = c.xy * vec2f(.5, -.5) + .5; if (any(q < vec2f(0.)) || any(q > vec2f(1.))) { return 0.; } return textureSampleCompareLevel(cabinShadowTex, sCmp, q, c.z - .004); }
fn ray_of(uv: vec2f) -> vec3f { return (transpose(frame.view) * vec4f((uv * 2. - 1.) * vec2f(1., -1.) * frame.tanHalf, -1., 0.)).xyz; } // reaches one metre deep
fn beams(uv: vec2f, z: f32, ts: f32) -> vec3f { if (ts < .02 || K.g.w <= 0.) { return vec3f(0.); } let ip = .75 / vec2f(textureDimensions(pre)); let part = .25 * (textureSampleLevel(pre, sClamp, uv + ip * vec2f(-1., -1.), 0.).r + textureSampleLevel(pre, sClamp, uv + ip * vec2f(1., -1.), 0.).r + textureSampleLevel(pre, sClamp, uv + ip * vec2f(-1., 1.), 0.).r + textureSampleLevel(pre, sClamp, uv + ip, 0.).r); if (part < .002) { return vec3f(0.); }
  let w = ray_of(uv); let cs = dot(normalize(w), frame.sunDir); let ph = .0796 * .64 / pow(max(1.36 - 1.2 * cs, .02), 1.5) + .02; var s = part * max(min(z, 1.35) - .12, 0.) * .030; let o = (frame.relToCar * vec4f(0., 0., 0., 1.)).xyz; let d = (frame.relToCar * vec4f(w, 0.)).xyz; // car space
  for (var l = 0; l < 3; l++) { let t = .46 + .17 * f32(l); if (t > z) { break; } let p = o + d * t; let g = (p.xy + vec2f(.011, -.006) * frame.time + vec2f(sin(frame.time * .31 + f32(l) * 2.), cos(frame.time * .23)) * .012) / .05 + f32(l) * 17.3; let c = floor(g); let h = hash22(c + f32(l) * 31.7); let h2 = hash22(c.yx + 9.1);
    if (h2.x > .72) { let r = length(g - c - .2 - .6 * h) * .05; let rr = .0009 + .0012 * h2.y; if (r < rr) { s += .10 * h2.y * smoothstep(rr, 0., r) * sun_in(p) * (.6 + .4 * sin(frame.time * (1. + 2. * h.x) + h.y * 6.3)); } } }
  return frame.sunColor * ts * ph * s * K.g.w; }
fn coc(d: f32) -> f32 { let A = K.a.x * K.a.x / (K.a.y * max(K.a.z - K.a.x, .01)) / .036 * .5 * P.c.x; var c = A * (d - K.a.z) / d; if (K.d.y > 0.) { c = select(max(c, 0.) * K.d.z, A * (d - K.d.y) / d * .50 /* the wheel stays soft, its symbols can still be read */, d < K.d.y); } else if (c < 0.) { c *= K.d.z * mix(.055, 1., smoothstep(.60, .42, d)) /* one plane of focus: what is nearer blurs less than a real lens would, and dials and screen, an arm's length away, hardly at all: they have to be read */; } else { c += P.c.x * .00195 * smoothstep(38., 460., d); /* and the land far away melts more than this lens alone would let it */ } return clamp(c, -K.a.w, K.a.w); }
// Before it, at a quarter of the size of the scene: r: how much of the way through the cabin air lies in the sun, g: the widest blur of anything near that reaches this place (16 pixels = 1)
@fragment fn prep(v: VL) -> @location(0) vec4f { let mx = vec2i(frame.res) - 1; let c = vec2i(v.uv * frame.res); var near = 0.; for (var y = -9; y <= 9; y += 6) { for (var x = -9; x <= 9; x += 6) { let z = textureLoad(cdep, clamp(c + vec2i(x, y), vec2i(0), mx), 0); near = max(near, select(z, 0., z > .999)); } }
  var r = 0.; if (near > 0.) { r = max(-coc(frame.near / near), 0.); } var a = 0.; if (v.ts >= .02 && K.g.w > 0.) { let z = textureLoad(cdep, clamp(c, vec2i(0), mx), 0); let far = min(select(9., frame.near / max(z, 1e-6), z > 0.), 1.35); let o = (frame.relToCar * vec4f(0., 0., 0., 1.)).xyz; let d = (frame.relToCar * vec4f(ray_of(v.uv), 0.)).xyz;
    let j = ign(v.p.xy + 5.588238 * (P.a.w % 64.)); for (var i = 0; i < 12; i++) { a += sun_in(o + d * (.12 + (far - .12) * (f32(i) + j) / 12.)); } } return vec4f(a / 12., r / 16., 0., 1.); }
@fragment fn fs(v: VL) -> @location(0) vec4f { let mxp = vec2i(frame.res) - 1; let r2 = rad2(v.uv - .5); let su = to_scene(v.uv); let lm = 1. / bend(r2); /* how large things are here against the middle */ let px = clamp(vec2i(su * frame.res), vec2i(0), mxp); /* in the picture as it was drawn */ let s0 = textureLoad(src, vec2i(v.p.xy), 0); var c = s0.rgb; var z = textureLoad(cdep, px, 0); let z0 = z; // one frame's depth is jagged, the resolved picture is not: along the outline the share of the cabin comes from the resolved alpha
  if (z0 <= 0. || s0.a < .97) { for (var i = 0; i < 4; i++) { z = max(z, textureLoad(cdep, clamp(px + vec2i(select(0, 1, i == 0) - select(0, 1, i == 1), select(0, 1, i == 2) - select(0, 1, i == 3)), vec2i(0), mxp), 0)); } }
  let cov = select(sat(s0.a), 1., s0.a >= .97); let raw = c;
  if (z > 0. && (z0 > 0. || cov > .04)) { let d = frame.near / z; if (K.f.z > 0.) { let k = K.h.x * mix(K.b.x, 1., smoothstep(K.b.y, K.b.z, d)); /* what room() leaves of the light here */ let g = gaps(su, length(rel_from_depth(su, z))); let lit = sat((s0.a - 1.) * 45.); let sunny = smoothstep(.10, .60, luma(c) * X.ev / k); c = c * mix(1., pow(g.a, K.f.z), (1. - lit) * (1. - .7 * sunny)) + g.rgb * K.f.w * k * (1. - lit); }
    return vec4f(min(mix(raw, c, cov) + beams(su, d, v.ts), vec3f(200.)), coc(d) * lm); }
  let w = textureLoad(dep, px, 0); var d = 5000.; if (w > 0.) { d = frame.near / w; } let lens = smoothstep(.55, .9, s0.a); // resolved alpha: 0 landscape, up to 1 drops on the glass, from 1 on cabin
  var m = textureLoad(velT, px, 0).xy * P.a.y; let sd = (su - .5) * 2. * vec2f(1., .55); let nd = (transpose(frame.view) * vec4f((su * 2. - 1.) * vec2f(1., -1.) * frame.tanHalf, -1., 0.)).xyz; let cd = (frame.relToCar * vec4f(nd, 0.)).xz; let sw = smoothstep(.22, .74, abs(cd.x) / max(length(cd), 1e-4)); /* how far to the side of the car this looks */ m *= 1. + K.g.x * (smoothstep(.05, .80, dot(sd, sd)) + 1.9 * sw); let l = length(m * P.c.xy); let cap = (.05 + .070 * smoothstep(.2, 1., dot(sd, sd)) + .130 * sw) * P.c.x; m *= min(1., cap / max(l, 1e-3)); // the shutter stays open longer towards the sides: calm road ahead, speed in the corners of the eye, and what rushes past the side window smears even in town
  if (l > 1.) { let as2 = vec2f(1., P.d.z); let ax = (v.uv - .5) * as2; let ma = m * as2; let tg = lm / P.d.y; let mw = (ma * tg + ax * (dot(ma, ax) / max(dot(ax, ax), 1e-9)) * (1. / slope(r2) - tg)) / as2; /* the same way on the bent picture */ let n = clamp(i32(min(l, cap) * .45 * P.c.w) + 3, 4, 56); let di = ign(v.p.xy) - .5; var s = s0.rgb * .5; var ws = .5; // the cabin and drops on the glass do not move with the road
    for (var i = 0; i < n; i++) { let t = (f32(i) + .5 + di) / f32(n) - .5; let g = textureSampleLevel(src, sClamp, v.uv + mw * t, 0.); let q = clamp(vec2i((su + m * t) * frame.res), vec2i(0), vec2i(frame.res) - 1); let k = (1. - smoothstep(.15, .6, g.a)) * smoothstep(.08, .35, length(textureLoad(velT, q, 0).xy * P.c.xy) * P.a.y / l); s += min(g.rgb, vec3f(120.)) * k; ws += k; } // what stands still beside it (the bonnet) keeps its edge
    c = mix(c, mix(s / ws, s0.rgb, lens), smoothstep(1., 2.5, l)); }
  let qq = su - .5; let cr = sq(sat(dot(qq, qq) * 2.6 - .25)); return vec4f(min(c + beams(su, 1.2, v.ts) * .6, vec3f(200.)), (select(coc(d), select(coc(.86), coc(.86) * .6, K.d.y > 0.), lens > .8) + K.g.z * cr) * lm); } // no lens is as sharp in the corners
`;
// 2. half size: what lies in front of the focus and the rest apart
const HALF = FS + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
struct O { @location(0) n: vec4f, @location(1) f: vec4f };
@fragment fn fs(v: V) -> O { let b = vec2i(v.p.xy) * 2; let mx = vec2i(textureDimensions(t)) - 1; var nc = vec3f(0.); var nw = 0.; var nr = 0.; var fc = vec3f(0.); var fw = 0.; var fr = 0.;
  for (var i = 0; i < 4; i++) { let s = textureLoad(t, min(b + vec2i(i & 1, i >> 1), mx), 0); if (s.a < -.6) { nc += s.rgb; nw += 1.; nr = max(nr, -s.a); } else { fc += s.rgb; fw += 1.; fr += max(s.a, 0.); } }
  var o: O; o.n = vec4f(nc / max(nw, 1.), select(0., nr * .5, nw > 1.5)); o.f = select(vec4f(nc / max(nw, 1.), -1.), vec4f(fc / max(fw, 1.), fr / max(fw, 1.) * .5), fw > 0.); return o; }
`;
const TILE = FS + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@fragment fn fs(v: V) -> @location(0) f32 { let b = vec2i(v.p.xy) * 8; let mx = vec2i(textureDimensions(t)) - 1; var r = 0.; for (var y = 0; y < 8; y++) { for (var x = 0; x < 8; x++) { r = max(r, textureLoad(t, min(b + vec2i(x, y), mx), 0).a); } } return r; }
@fragment fn grow(v: V) -> @location(0) f32 { let b = vec2i(v.p.xy); let mx = vec2i(textureDimensions(t)) - 1; var r = 0.; for (var y = -5; y <= 5; y++) { for (var x = -5; x <= 5; x++) { let q = b + vec2i(x, y); if (any(q < vec2i(0)) || any(q > mx)) { continue; } let s = textureLoad(t, q, 0).r; if (s > (length(vec2f(f32(x), f32(y))) - 1.5) * 8.) { r = max(r, s); } } } return r; }
`;
// 3. bokeh: every point spreads over its own disc, nine soft blades; highlights keep their weight
const BOKEH = FS + /* wgsl */`
@group(1) @binding(0) var tn: texture_2d<f32>;
@group(1) @binding(1) var tf: texture_2d<f32>;
@group(1) @binding(2) var tt: texture_2d<f32>;
struct O { @location(0) n: vec4f, @location(1) f: vec4f };
fn blade(a: f32) -> f32 { let s = 6.2831853 / 9.; return mix(1., cos(s * .5) / cos(fract(a / s) * s - s * .5), .7); }
@fragment fn fs(v: V) -> O { let ih = 1. / vec2f(textureDimensions(tn)); let R = textureSampleLevel(tt, sClamp, v.uv, 0.).r; let f0 = textureSampleLevel(tf, sPoint, v.uv, 0.); let rot = ign(v.p.xy) * 6.2831853; // as many points as the disc needs: a small blur is even after a dozen
  var o: O; o.n = vec4f(f0.rgb, 0.) /* never black where nothing near lies: the next pass reads between the points */; o.f = f0;
  if (R > .4) { let N = i32(clamp(R * 4.5 + 9., 12., 56.)); var c = vec3f(0.); var w = 0.; for (var i = 0; i < N; i++) { let r = sqrt((f32(i) + .5) / f32(N)) * R; let a = f32(i) * 2.39996; let s = textureSampleLevel(tn, sPoint, v.uv + vec2f(cos(a + rot), sin(a + rot)) * r * blade(a + rot) * ih, 0.); if (s.a > .1) { let k = sat(s.a - r + 1.) / max(s.a * s.a, .3); c += s.rgb * k; w += k; } } if (w > 0.) { o.n = vec4f(c / w, sat(w * R * R / f32(N))); } }
  let near = f0.a < 0.; let F = select(f0.a, max(R, 2.), near); if (F > .35) { let N = i32(clamp(F * 4.5 + 9., 12., 56.)); var c = vec3f(0.); var w = 0.; for (var i = 0; i < N; i++) { let r = sqrt((f32(i) + .5) / f32(N)) * F; let a = f32(i) * 2.39996; let s = textureSampleLevel(tf, sPoint, v.uv + vec2f(cos(a + rot), sin(a + rot)) * r * blade(a + rot) * ih, 0.); if (s.a > -.5) { let k = select(sat(s.a - r + 1.), 1., near); c += s.rgb * k; w += k; } } if (w > .5) { o.f = vec4f(c / w, F); } }
  return o; }
// closes the gaps between the samples
@fragment fn fill(v: V) -> O { let ih = 1. / vec2f(textureDimensions(tn)); let R = textureSampleLevel(tt, sClamp, v.uv, 0.).r * .20; let F = abs(textureSampleLevel(tf, sPoint, v.uv, 0.).a) * .20; var n = vec4f(0.); var f = vec3f(0.);
  for (var i = 0; i < 9; i++) { let a = f32(i) * 2.39996; let r = sqrt(f32(i) / 9.); let d = vec2f(cos(a), sin(a)) * r * ih; let s = textureSampleLevel(tn, sClamp, v.uv + d * max(R, .6), 0.); n += vec4f(s.rgb * s.a, s.a); f += textureSampleLevel(tf, sClamp, v.uv + d * F, 0.).rgb; }
  var o: O; o.n = vec4f(select(f / 9., n.rgb / max(n.a, 1e-4), n.a > 1e-3), n.a / 9.) /* where nothing near lies the colour behind stands in: black there would draw a dark line round everything blurred */; o.f = vec4f(f / 9., 1.); return o; }
`;
const JOIN = FS + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var tn: texture_2d<f32>;
@group(1) @binding(2) var tf: texture_2d<f32>;
@fragment fn fs(v: V) -> @location(0) vec4f { let s = textureLoad(t, vec2i(v.p.xy), 0); let n = textureSampleLevel(tn, sClamp, v.uv, 0.); let f = textureSampleLevel(tf, sClamp, v.uv, 0.).rgb; let r = abs(s.a);
  let k = select(smoothstep(.7, 1.9, r), smoothstep(.6, 1.3, r), s.a < 0.); let a = smoothstep(.02, .96, n.a); var o = mix(mix(s.rgb, f, k), n.rgb, a);
  let near = smoothstep(.0006, .0012, -s.a / (f32(textureDimensions(t).x) * 1.3)); if (near > 0.) { let q = s.gb / max(s.r, 1e-4); let amber = smoothstep(.10, .14, q.x) * (1. - smoothstep(.24, .34, q.x)) * (1. - smoothstep(.08, .16, q.y)); o = max(o, s.rgb * amber * near * .85); } // the lit symbols on the wheel stand crisp in their own soft light
  return vec4f(o, 1. - max(k, a) - select(0., 2., s.a < 0.)); } // alpha: how sharp it is here, less 2 on the car itself
`;
// Print: the light blur of the lens, its colour fringe and zoom blur, bloom, exposure, tone. All of it at the size of the smoothed picture, in one go; what comes out is finished but for the grain.
const PRINT = FS + BEND + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var src: texture_2d<f32>;
@group(1) @binding(2) var bl: texture_2d<f32>;
@group(1) @binding(3) var<storage, read> X: EX;
@group(1) @binding(4) var<uniform> K: LK;
@group(1) @binding(5) var pre: texture_2d<f32>;
override SOFT: f32 = 0.; // 1: src comes straight from the lens pass, its alpha is the blur radius; 0: already blurred, alpha tells how sharp it is
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.), vec3f(1.)); }
// AgX-style film curve: highlights roll off to pale along their own hue. Colour stays close to what the eye sees; shade a little cool, light a little warm.
fn curve(x: vec3f) -> vec3f { let a = x * x; let b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }
// how clearly something is red to amber (0 grey or blue, 1 lamp light): such tones are left out of the cool shadows, or a dim red line turns blue
fn warmth(c: vec3f) -> f32 { return smoothstep(.45, .85, 1. - c.b / max(c.r, 1e-5)) * step(c.g, c.r); }
fn tone(c0: vec3f) -> vec3f { let IN = mat3x3f(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104); let OUT = mat3x3f(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
  let v = sat3((log2(max(IN * c0, vec3f(1e-7))) + 10.2) / 13.5); let c1 = pow(max(curve(v), vec3f(0.)), vec3f(1.66)); let l1 = dot(c1, vec3f(.2126, .7152, .0722));
  let c = (l1 + (c1 - l1) * mix(1.12, 1.08, smoothstep(.35, .85, l1))) * mix(mix(vec3f(.935, 1., 1.085), vec3f(1.012, 1., .982), smoothstep(.02, .5, l1)), vec3f(1.), warmth(c0)); return OUT * c; }
// The light blur of a normal drive, a few pixels at most: what is near spreads over what lies behind it by its own radius, what is far only softens itself.
// Every look counts the same and a look that does not reach this pixel counts as the pixel itself, so an outline becomes an even ramp, however jagged the depth under it is.
var<private> wide: f32;
fn soft(uv: vec2f, s: vec4f, ih: vec2f, su: vec2f, lm: f32) -> vec4f { let own = abs(s.a); let q = max(own, textureSampleLevel(pre, sClamp, su, 0.).g * 16. * lm); wide = q; let car = select(0., 2., s.a < 0.); if (q < .2) { return vec4f(s.rgb, 1. - car); } // always the same looks: turning them from pixel to pixel drew the outline of the wheel as a row of dots
  let N = i32(clamp(4.5 + q * 3., 6., 18.)); let g = q + .4; var c = s.rgb; for (var i = 0; i < N; i++) { let r = sqrt((f32(i) + .5) / f32(N)) * g; let a = f32(i) * 2.39996; let e = textureSampleLevel(src, sClamp, uv + vec2f(cos(a), sin(a)) * r * ih, 0.); c += mix(s.rgb, e.rgb, max(sat(-e.a - r + .8), sat(own - r + .8))); }
  c = mix(s.rgb, c / f32(N + 1), smoothstep(.2, .6, q));
  let near = smoothstep(.0006, .0012, -s.a / P.c.x); if (near > 0.) { let h = s.gb / max(s.r, 1e-4); let amber = smoothstep(.10, .14, h.x) * (1. - smoothstep(.24, .34, h.x)) * (1. - smoothstep(.08, .16, h.y)); c = max(c, s.rgb * amber * near * .85); } // the lit symbols stay crisp in their own soft light
  return vec4f(c, 1. - smoothstep(.5, 1.5, q) - car); }
@fragment fn half(v: V) -> @location(0) vec4f { return textureSampleLevel(src, sClamp, v.uv, 0.); } // smaller copies of the picture
@fragment fn fs(v: V) -> @location(0) vec4f { let ip = vec2i(v.p.xy); let s0 = textureLoad(src, ip, 0); let ih = 1. / vec2f(textureDimensions(src)); let r2 = rad2(v.uv - .5); let su = to_scene(v.uv); let q = su - .5; let asp = vec2f(1., P.d.z); let mx = vec2i(textureDimensions(src)) - 1;
  var s = s0; if (SOFT > .5) { s = soft(v.uv, s0, ih, su, 1. / bend(r2)); } var c = s.rgb; let al = s.a; let car = al < -.5; let cw = select(sat(-al), f32(car), SOFT > .5); /* the car */ let edge = select(-.5, 0., SOFT > .5);
  let sharp = select(sat(select(al, al + 2., car)), al, K.h.z > 0.); if (K.h.z > 0.) { let r0 = -sharp; if (r0 > .5) { var w = 1.; for (var i = 0; i < 8; i++) { let a = f32(i) * 2.39996 + .4; let e = textureSampleLevel(src, sClamp, v.uv + vec2f(cos(a), sin(a)) * sqrt((f32(i) + 1.) / 8.) * r0 * ih, 0.); let h = step(.4, -e.a); c += e.rgb * h; w += h; } c /= w; } } // the slow machine's lens: eight looks, only on what is close
  else if (sharp > .01) { let n = (s0.rgb * 2. + textureLoad(src, max(ip - vec2i(1, 0), vec2i(0)), 0).rgb + textureLoad(src, max(ip - vec2i(0, 1), vec2i(0)), 0).rgb + textureLoad(src, min(ip + vec2i(1, 0), mx), 0).rgb + textureLoad(src, min(ip + vec2i(0, 1), mx), 0).rgb) / 6.; c *= mix(1., clamp(pow((luma(c) + 1e-4) / (luma(n) + 1e-4), .40), .75, 1.3), sharp); }
  // colour fringe: red focuses a little wider than blue, more towards the edges
  let ca = K.f.y * (.03 + .37 * r2 + .60 * r2 * r2) * mix(1. + 2.6 * K.i.y, .30, cw); if (ca > 0.) { let sz = 1. / ih; let ow = q * ca / slope(r2) / 3.; let far = length(ow * sz) * 3.; let lod = clamp(log2(max(wide, .01)) + .4, 0., 2.); var fr = vec3f(0.); var sm = vec3f(0.);
    for (var i = 1; i < 4; i++) { let e = ow * f32(i); let a1 = textureSampleLevel(src, sClamp, v.uv - e, lod).rgb; let a2 = textureSampleLevel(src, sClamp, v.uv + e, lod).rgb; fr += vec3f(a1.r, .5 * (a1.g + a2.g), a2.b); sm += a1 + a2; } fr /= 3.; sm /= 6.;
    let full = smoothstep(.8, 3., far); let mg = .5 * smoothstep(0., .25, r2); let was = c; c = mix(c, sm, .70 * smoothstep(.55, 1., r2) * mix(1., .3, cw)); /* the edge of the glass draws softer, along the radius */ let add = mix((fr - sm) / (1. + max(wide - 1., 0.)), fr - was, full); c = max(c + add * vec3f(1., mg, 1.), vec3f(0.)); }
  { // zoom blur: at speed everything ahead runs outwards from the point the car is heading for, only that point itself stays clear; the car stays readable; far out each streak is red at one end and blue at the other
    let qz = q - K.i.zw; let rz = dot(qz * asp, qz * asp) * P.d.w; let zw = smoothstep(.012, .20, rz) * min(K.i.y * 2.2, 1.);
    if (K.i.x * zw > .0004 && cw < .98) { let z = K.i.x * mix(.42, 1., smoothstep(.06, .95, rz)); let tint = smoothstep(.12, .7, rz); let j = ign_t(v.p.xy); let r = sqrt(r2); let w0 = to_film(su + qz * z * .35, r, 2); let way = to_film(su - qz * z * .65, r, 2) - w0; var c0 = c * .05; var c1 = vec3f(.05);
      let taps = select(8, 12, rz > .22); let lz = clamp(log2(length(way / ih) / f32(taps)), 0., 2.); for (var i = 0; i < taps; i++) { let u = (f32(i) + j) / f32(taps); let e = textureSampleLevel(src, sClamp, w0 + way * u, lz); let h = mix(vec3f(1.), vec3f(.45 + 1.1 * u, 1., 1.55 - 1.1 * u), tint) * step(edge, e.a); c0 += e.rgb * h; c1 += h; } c = mix(c, c0 / c1, zw * (1. - cw)); } }
  let b = textureSampleLevel(bl, sClamp, su, 0.).rgb; let bk = K.c.z * mix(K.d.w, 1., smoothstep(.02, .30, luma(c) * X.ev)); c = mix(c, b, bk); let hb = textureSampleLevel(bl, sClamp, su, 1.5).rgb; c += max(hb - .55 / X.ev, vec3f(0.)) * vec3f(.050, .017, .006) * K.c.w; // halation: light that comes back through the film, a warm ring round the brightest spots
  let base = luma(textureSampleLevel(bl, sClamp, su, min(4., f32(textureNumLevels(bl)) - 1.)).rgb) * X.ev; c *= X.ev * P.a.z * clamp(pow((base + .05) / .36, -.05), .94, 1.15); // a little local exposure; the cabin stays a dark room with a bright window
  c *= max(1. - (.22 * r2 * r2 + .08 * r2) * K.d.x, 0.);
  { let nb = luma(textureSampleLevel(bl, sClamp, su, 2.5).rgb) * X.ev * P.a.z; c *= clamp(pow((luma(c) + .02) / (nb + .02), K.e.w), .80, 1.22); } // clarity: contrast between neighbours
  var o = max(tone(c), vec3f(0.)); { // print contrast around a pivot; the deepest tones, where the cabin lives, keep most of their steps
    let l = min(dot(o, vec3f(.2126, .7152, .0722)), 1.); let p = .48; let s = select(1. - (1. - p) * pow((1. - l) / (1. - p), K.e.y), p * pow(l / p, K.e.x), l < p); let l2 = mix(s, l, .55 * (1. - smoothstep(0., .13, l)));
    let w = smoothstep(.10, .62, l2); o = (l2 + (o * l2 / max(l, 1e-4) - l2) * K.e.z) * mix(mix(vec3f(.965, 1., 1.035), vec3f(1.018, 1., .976), w), vec3f(1.), warmth(c)); }
  return vec4f(sat3(o) + (ign_t(v.p.xy) - .5) / 1023., 1.); }
`;
// The last step, the only one at the size of the screen: the print is enlarged (Catmull-Rom in 5 looks) and gets its grain.
const FILM = FS + /* wgsl */`
@group(1) @binding(0) var<uniform> P: PU;
@group(1) @binding(1) var src: texture_2d<f32>;
@group(1) @binding(2) var<uniform> K: LK;
@group(1) @binding(3) var gr: texture_2d<f32>;
@fragment fn fs(v: V) -> @location(0) vec4f { let s = vec2f(textureDimensions(src)); let p = v.uv * s; let o0 = floor(p - .5) + .5; let f = p - o0; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f);
  let w12 = w1 + w2; let a = (o0 - 1.) / s; let b = (o0 + w2 / w12) / s; let d = (o0 + 2.) / s; let k = vec4f(w12.x * w0.y, w0.x * w12.y, w3.x * w12.y, w12.x * w3.y); let kc = w12.x * w12.y;
  let t0 = textureSampleLevel(src, sClamp, b, 0.).rgb; let t1 = textureSampleLevel(src, sClamp, vec2f(b.x, a.y), 0.).rgb; let t2 = textureSampleLevel(src, sClamp, vec2f(a.x, b.y), 0.).rgb; let t3 = textureSampleLevel(src, sClamp, vec2f(d.x, b.y), 0.).rgb; let t4 = textureSampleLevel(src, sClamp, vec2f(b.x, d.y), 0.).rgb;
  var o = clamp((t0 * kc + t1 * k.x + t2 * k.y + t3 * k.z + t4 * k.w) / (kc + k.x + k.y + k.z + k.w), min(min(min(t0, t1), min(t2, t3)), t4), max(max(max(t0, t1), max(t2, t3)), t4)); // never darker than its neighbours: no black specks beside the sun
  // film grain, blended like a layer in Darken mode through a mask of the shadows: full in dark tones, almost nothing from the middle up, so sky and lit road stay clean
  // crystals: random values on a grid of K.c.y pixels (at 1728 wide), so they stay single fine points; ready made in a small picture that lies somewhere else on every frame
  let fr = P.a.w; let off = floor(vec2f(fract(fr * .7548), fract(fr * .5698)) * 512.); let gp = v.p.xy / max(P.b.x / 1728. * K.c.y, 1.) + off; let gi = floor(gp); let g = textureSampleLevel(gr, sRep, (gi + clamp((gp - gi - .5) * 1.6 + .5, vec2f(0.), vec2f(1.)) + .5) / 512., 0.) * vec4f(1., 1., 1., 2.) - vec4f(.5, .5, .5, 1.);
  { let b = K.j.x; if (b != 0.) { let p = vec2f(max(-b, 0.), max(b, 0.)); let w = .195 - p.x; let s = (.195 - p.y) / w; let m = s - .27 * (1. - s); let t = clamp((o - p.x) / w, vec3f(0.), vec3f(1.)); let r = 1. - t; o = select(p.y * (1. + 2. * t) * r * r + w * m * t * r * r + .195 * t * t * (3. - 2. * t) - w * t * t * r, o, o >= vec3f(.195)); } } // the black point (look.js, lift; +-.12 at most), as on a curve with a second point at .195: from there up nothing changes, below it the curve runs smoothly down to the black point. Above 0 it goes up, black becomes grey; below 0 it goes along the bottom, more falls into black
  let lo = dot(o, vec3f(.3, .6, .1)); // mostly below zero: the layer covers the whole frame, not single dots
  let layer = o * (1. + (vec3f(g.w - .20) + g.xyz * .22) * K.c.x * mix(1.5, .10, smoothstep(.10, .55, lo))); o = min(o, layer);
  o += (g.xyz * .7 + g.w + .10) * K.h.w * (1. - smoothstep(.02, .30, lo)); // in the dark the layer above has nothing to take away: here the grain itself is faintly seen, so black surfaces do not look empty
  let w = hash22(v.p.xy + off); o += (w.x + w.y - 1.) / 255.;
  return vec4f(clamp(o, vec3f(0.), vec3f(1.)), 1.); }
`;
const H = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export default class Post {
  constructor(ctx) { this.ctx = ctx; this.reset = true; this.n = 0; this.tune = { con: 1, bri: 1, vig: 1, noise: 1, flare: 1 }; /* on top of every look, for the test pages: 1 is the look itself, 2 or 0 the most */ }
  // the fine picture needs smoothing over time: not without it, and not on a machine that is short of time
  // How many times finer the middle of the smoothed picture is than the drawn one. Above 1.5 not even the lettering on the dials gains anything that shows; W stays the measure for the fineness of textures (main.js)
  up_(g) { return this.fine(g) && g?.aa !== '1x' ? this.up || (g?.lean || !this.L.fish ? 1.3 : 1.5) /* a bent lens draws its middle larger and needs the finer picture; the straight one does not */ : 1; }
  fine(g) { return g?.aa !== 'off' && g?.quality !== 'low'; }
  jitter(f) { if (this.ctx.game?.aa === 'off') return [0, 0]; const i = f % (this.W > this.ctx.w * 1.05 ? 64 : 16) + 1; /* the finer the picture against what is drawn, the more different points it takes */ return [H(i, 2) - .5, H(i, 3) - .5]; }
  async init(game) { const c = this.ctx, U = GPUBufferUsage; this.fmt = 'rgba16float'; this.dump = +(globalThis.LL_OPTS?.dump ?? 0); this.small = !this.dump && c.device.features.has('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : 'rgba16float'; this.u = c.buffer(64, U.UNIFORM, 'postU'); this.x = c.buffer(32, U.STORAGE | 4 /* COPY_SRC */, 'exposure'); this.ud = new Float32Array(16); this.k = c.buffer(160, U.UNIFORM, 'look'); this.kd = new Float32Array(40);
    const ub = { visibility: 6, buffer: {} }, t = { visibility: 6, texture: {} }, z = { visibility: 6, texture: { sampleType: 'depth' } }, r = { visibility: 2, buffer: { type: 'read-only-storage' } }, w = { visibility: 4, buffer: { type: 'storage' } }, L = (l, a) => c.layout(a.map((e, i) => ({ binding: i, ...e })), l);
    this.L1 = L('taa', [ub, t, t, t, t, r]); this.La = L('taa one', [ub, t, z, r, ub]); this.Lb = L('taa two', [ub, t, t, z, z]); this.L3 = L('bloom', [t, r]); this.L3d = L('bloom down', [t, r, ub]); this.L3g = L('glare', [t, r, t]); this.LR = L('rays', [t, r, z, z]); this.L4 = L('meter', [ub, w, t, z, z, t]); this.L5 = L('print', [ub, t, t, r, ub, t]); this.L2 = L('film', [ub, t, ub, t]); this.L6 = L('lens', [ub, ub, t, t, z, z, r, t, t, t]); this.L7 = L('one', [t]); this.L8 = L('three', [t, t, t]);
    const ln = c.shader('lens', LENS), P = (label, code, g, format, constants, blend) => c.pipeline({ label, vs: code === ln ? 'vl' : 'vs', ...(typeof code === 'string' ? { code } : { module: code }), kind: 'custom', depth: null, groups: [g], targets: [{ format, ...(blend ? { blend: { color: blend, alpha: blend } } : {}) }], constants });
    const up = c.shader('up', UP(0)), ug = c.shader('glare', UP(1)), ry = c.shader('rays', RAYS), dn = c.shader('down', DOWN), add = { srcFactor: 'one', dstFactor: 'constant' }, fsP = (label, module, g, format, constants, blend, entryPoint = 'fs') => c.device.createRenderPipelineAsync({ label, layout: c.device.createPipelineLayout({ bindGroupLayouts: [c.G0, g] }), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint, constants, targets: [{ format, ...(blend ? { blend: { color: blend, alpha: blend } } : {}) }] } });
    const M2 = [{ format: this.fmt }, { format: this.fmt }], two = (label, module, g, entryPoint, targets) => c.device.createRenderPipelineAsync({ label, layout: c.device.createPipelineLayout({ bindGroupLayouts: [c.G0, g] }), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint, targets } }), bk = c.shader('bokeh', BOKEH), tl = c.shader('tile', TILE);
    [this.pLens, this.pPre, this.pHalf, this.pTile, this.pGrow, this.pBok, this.pFill, this.pJoin] = await Promise.all([P('lens', ln, this.L6, this.fmt), c.pipeline({ label: 'prep', module: ln, vs: 'vl', fs: 'prep', kind: 'custom', depth: null, groups: [this.L6], targets: [{ format: 'rg8unorm' }] }), two('half', c.shader('half', HALF), this.L7, 'fs', M2), two('tile', tl, this.L7, 'fs', [{ format: 'r16float' }]), two('grow', tl, this.L7, 'grow', [{ format: 'r16float' }]), two('bokeh', bk, this.L8, 'fs', M2), two('fill', bk, this.L8, 'fill', M2), P('join', JOIN, this.L8, this.fmt)]);
    const pr = c.shader('print', PRINT); [this.pT, this.pD0, this.pD, this.pUp, this.pGl, this.pF, this.pM, this.pP, this.pPS, this.pHf, this.pA, this.pB] = await Promise.all([P('taa', TAA, this.L1, this.fmt), fsP('down0', dn, this.L3d, this.small, { FIRST: 1 }), fsP('down', dn, this.L3d, this.small), fsP('up', up, this.L3, this.small, { MIX: .74 }, add), fsP('glare', ug, this.L3g, this.small, { MIX: .74 }, add), P('film', FILM, this.L2, c.format), c.computePipeline('meter', METER, [this.L4], 'hist'), fsP('print', pr, this.L5, 'rgb10a2unorm', { SOFT: 0 }), fsP('print soft', pr, this.L5, 'rgb10a2unorm', { SOFT: 1 }), fsP('smaller', pr, this.L5, this.fmt, undefined, undefined, 'half'), P('taa one', ONE, this.La, this.fmt), two('taa two', c.shader('taa two', TWO), this.Lb, 'fs', M2)]);
    this.Lh = c.layout([{ binding: 0, visibility: 1, buffer: {} }], 'hide'); { const module = c.shader('hide', HIDE), of = ms => c.pipeline({ label: 'hide', module, vs: 'vh', groups: [this.Lh], cull: 'none', kind: 'custom', depthCompare: 'always', depthWrite: true, targets: [{ format: 'rgba16float', writeMask: 0 }, { format: 'rg16float', writeMask: 0 }], ms }); this.pHd = await Promise.all([of(undefined), of(4)]); }
    const ray = (entryPoint, STEP) => c.device.createRenderPipelineAsync({ label: 'rays ' + entryPoint, layout: c.device.createPipelineLayout({ bindGroupLayouts: [c.G0, this.LR] }), vertex: { module: ry, entryPoint: 'vs' }, fragment: { module: ry, entryPoint, constants: { STEP }, targets: [{ format: this.small }] } }); [this.pR0, this.pR1, this.pR2] = await Promise.all([ray('mask', 0), ray('smear', .125), ray('smear', .015625)]);
    { const n = 512, q = new Uint8Array(n * n * 4); let r = 0x2545f491; const u = () => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (r >>> 0) / 4294967296; }; for (let i = 0; i < q.length; i += 4) { const a = u(), b = u(), e = u(); q[i] = a * 256; q[i + 1] = b * 256; q[i + 2] = e * 256; q[i + 3] = Math.min(255, Math.max(0, 127.5 + 127.5 * ((u() + u() + u()) / 1.5 - 1 + .35 * (u() - .5)))); } this.gr = c.texture({ label: 'grain', size: [n, n], format: 'rgba8unorm' }); c.queue.writeTexture({ texture: this.gr }, q, { bytesPerRow: n * 4 }, [n, n]); } }
  #targets() { const c = this.ctx, d = c.device, U = GPUTextureUsage, w = c.w, h = c.h, fine = this.fine(c.game), up = this.was = this.up_(c.game), W = this.Wf = Math.max(w, Math.min(c.cw, Math.round(w * up))), Hh = this.Hf = Math.max(h, Math.round(W * h / w)), bend = this.L.fish || 0, same = bend === this.bend, old = this.hist?.[this.n & 1]; this.gen = c.rtGen; this.bend = bend; this.W = fine ? Math.max(w, Math.min(c.cw, Math.round(w * 1.75))) : w;
    const S = this.size = [W, Hh].map(v => Math.max(8, Math.round(v / (1 + bend)))); /* as many pixels as its middle needs: see BEND */ const mk = (label, format, s = S, m = 1) => d.createTexture({ label, size: s, format, mipLevelCount: m, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | this.dump });
    const drop = [this.hist?.[1 - (this.n & 1)], same ? null : old, this.bl, ...(this.tx || []), ...(this.bk || [])]; this.hist = [mk('taaA', this.fmt), mk('taaB', this.fmt)]; const bw = Math.max(8, w >> 1), bh = Math.max(8, h >> 1); this.lv = Math.min(8, Math.floor(Math.log2(Math.min(bw, bh))) - 1); this.bl = mk('bloom', this.small, [bw, bh], this.lv); drop.forEach(t => t?.destroy()); this.bk = null;
    this.hv = this.hist.map(t => t.createView()); this.blv = Array.from({ length: this.lv }, (_, i) => this.bl.createView({ baseMipLevel: i, mipLevelCount: 1 })); this.old = old && same ? { t: old, v: old.createView() } : null; // the first frame after a resolution change resamples the old history
    const u = { buffer: this.u }, x = { buffer: this.x }, k = { buffer: this.k }, v = c.rtv; this.pre?.forEach(t => t.destroy()); this.pre = ['one', 'mid', 'half'].map(l => mk('taa ' + l, this.fmt, [w, h])); const [o1, md, hf] = this.pv = this.pre.map(t => t.createView()); this.gA = c.group(this.La, [u, v.final, v.cdepth, x, k]); this.gB = c.group(this.Lb, [u, o1, v.vel, v.depth, v.cdepth]);
    this.gT = [0, 1].map(i => c.group(this.L1, [u, o1, md, hf, this.hv[1 - i], x])); if (this.old) this.gOld = [0, 1].map(() => c.group(this.L1, [u, o1, md, hf, this.old.v, x]));
    this.gD0 = this.hv.map(h => c.group(this.L3d, [h, x, u])); this.gD = this.blv.map((_, i) => i ? c.group(this.L3d, [this.blv[i - 1], x, u]) : null); this.gUp = this.blv.map((b) => c.group(this.L3, [b, x])); const rs = [Math.max(4, w >> 2), Math.max(4, h >> 2)]; this.ray?.forEach(t => t.destroy()); this.ray = [mk('rays0', this.small, rs), mk('rays1', this.small, rs)]; this.rv = this.ray.map(t => t.createView()); this.gR = [this.rv[1], this.rv[0]].map(q => c.group(this.LR, [q, x, v.depth, v.cdepth])); this.gGl = c.group(this.L3g, [this.blv[1], x, this.rv[0]]); this.gM = c.group(this.L4, [u, x, this.blv[Math.min(3, this.lv - 1)], v.depth, v.cdepth, v.final]);
    this.tx = [mk('lens', this.fmt, S, 3), mk('print', 'rgb10a2unorm'), mk('prep', 'rg8unorm', rs)]; const [ln, pt, pr] = this.tv = this.tx.map(t => t.createView()); this.ln = [0, 1, 2].map(i => this.tx[0].createView({ baseMipLevel: i, mipLevelCount: 1 })); this.blAll = this.bl.createView(); this.gHf = [0, 1].map(i => c.group(this.L5, [u, this.ln[i], this.blAll, x, k, pr]));
    this.lensOf = (i, cab) => { const K = cab ? cab[0].label + i : i; return this.gLens[K] ||= c.group(this.L6, [u, k, i < 0 ? v.copy : this.hv[i], v.vel, v.cdepth, v.depth, x, ...(cab || [v.copy, v.copy]), i < 0 ? v.copy : pr]); }; this.gLens = {}; this.gP = c.group(this.L5, [u, ln, this.blAll, x, k, pr]); this.gF = c.group(this.L2, [u, pt, k, this.gr.createView()]); }
  // only a wide open lens needs these: a strong blur, in half size
  #wide() { if (this.bk) return this.bv; const c = this.ctx, d = c.device, S = this.size, hs = S.map(v => Math.max(4, v >> 1)), ts = hs.map(q => Math.max(1, Math.ceil(q / 8))), mk = (label, format, size) => d.createTexture({ label, size, format, usage: 20 | this.dump }), ln = this.ln[0];
    this.bk = [mk('joined', this.fmt, S), ...['n0', 'f0', 'n1', 'f1', 'n2', 'f2'].map(l => mk(l, this.fmt, hs)), mk('tile0', 'r16float', ts), mk('tile1', 'r16float', ts)]; const [jn, n0, f0, n1, f1, n2, f2, t0, t1] = this.bv = this.bk.map(t => t.createView());
    this.gHalf = c.group(this.L7, [ln]); this.gTile = c.group(this.L7, [n0]); this.gGrow = c.group(this.L7, [t0]); this.gBok = c.group(this.L8, [n0, f0, t1]); this.gFill = c.group(this.L8, [n1, f1, t1]); this.gJoin = c.group(this.L8, [ln, n2, f2]); this.gPJ = c.group(this.L5, [{ buffer: this.u }, jn, this.blAll, { buffer: this.x }, { buffer: this.k }, this.tv[2]]); return this.bv; }
  // 0 at a walk, 1 near 170 km/h: speed pulls at the edges of the picture. Follows the car slowly, so gear changes and bumps do not show
  /* where the car is heading, as seen in the picture (0,0 = its middle): in a slide it wanders to the side */
  #ahead(game) { const F = game.F, h = this.head ||= [0, 0]; if (!F) return h; const [x, y, z] = [0, 1, 2].map(i => F[64 + i] * F[152] + F[68 + i] * F[153] + F[72 + i] * F[154]), g = 1 - Math.exp(-Math.min(.1, game.dt || .1) * 5), lim = (v, m) => Math.max(-m, Math.min(m, v)); if (z < -2) { h[0] += (lim(x / -z / F[160] * .5, .32) - h[0]) * g; h[1] += (lim(y / z / F[161] * .5, .14) - h[1]) * g; } return h; }
  #rush(game) { const v = Math.max(0, game.state?.speed || 0), x = Math.min(1, Math.max(0, (v - 6) / 42)), k = x * (.35 + .65 * x) /* already there at 50 km/h, full near 170 */, dt = Math.min(.1, game.dt || 0); return this.rush = this.rush === undefined ? k : this.rush + (k - this.rush) * (1 - Math.exp(-dt * 2.2)); }
  get L() { if (typeof this.look === 'object') return this.look; const k = (this.look || 'play') + (this.lens || ''); return (this._L ||= {})[k] ||= { ...(LOOKS[this.look] || LOOKS.play), ...LENSES[this.lens] }; }
  mask(p) { this.hide(p, 1); } // called first in the pass of the landscape
  /* the same for the cabin: to be called first there (ms: how many samples that pass has) */
  hide(p, ms) { const q = this.pHd?.[ms > 1 ? 1 : 0]; if (!q || !this.bend || this.bend !== (this.L.fish || 0)) return; Object.getPrototypeOf(p).setPipeline.call(p, q); p.setBindGroup(1, this.gH ||= this.ctx.group(this.Lh, [{ buffer: this.u }])); p.draw(384); }
  render(enc, view, game) { const c = this.ctx; const fresh = this.gen !== c.rtGen || this.was !== this.up_(game) || this.bend !== (this.L.fish || 0); if (fresh) this.#targets(); const w = game.camWorld, q = this.lastCam, jump = q && Math.hypot(...w.map((x, i) => { const d = Math.abs(x - q[i]); return i === 1 ? d : Math.min(d, 8192 - d); })) > 12; this.lastCam = [...w]; const reset = this.reset || game.cut || jump || (fresh && !this.old); this.reset = false; const i = ++this.n & 1;
    const dt = Math.max(game.dt || 1 / 60, 1e-3); this.ud.set([reset ? 1 : game.aa === 'off' ? .75 : 0, Math.min(this.L.shutter / dt, 2.5), (this.L.expo ?? .76) * (1 + 1.10 * (game.sky?.blue || 0)) * this.tune.bri, game.frame % 1024 + .5 * (game.wx?.snow || 0), c.cw, c.ch, 1 / c.cw, 1 / c.ch, this.Wf, this.Hf, this.Wf / c.w, c.w / this.Wf, this.bend, 1 / (1 + this.bend), c.h / c.w, 4 / (1 + (c.h / c.w) ** 2)]); c.queue.writeBuffer(this.u, 0, this.ud); if (this.flared !== this.tune.flare) c.queue.writeBuffer(this.x, 24, new Float32Array([this.flared = this.tune.flare])); // EX.b
    const pass = (label, v, pipe, g, load, k) => { const p = enc.beginRenderPass({ label, colorAttachments: [].concat(v).map(view => ({ view, loadOp: load ? 'load' : 'clear', storeOp: 'store' })), ...(label === 'bloom' ? {} : c.time(label)) }); p.setPipeline(pipe); if (k !== undefined) p.setBlendConstant([k, k, k, k]); p.setBindGroup(0, c.g0()); p.setBindGroup(1, g); p.draw(3); p.end(); };
    pass('taa1', this.pv[0], this.pA, this.gA); pass('taa2', this.pv.slice(1), this.pB, this.gB); pass('taa', this.hv[i], this.pT, fresh && this.old && !reset ? this.gOld[i] : this.gT[i]); this.mb = this.hist[i]; this.glow(enc);
    this.develop(enc, view, game); if (this.old && fresh) { const o = this.old; this.old = null; c.queue.onSubmittedWorkDone().then(() => o.t.destroy()); } }
  // light that spreads in the lens and in the air: bloom, exposure, shafts, glare
  glow(enc) { const c = this.ctx, i = this.n & 1;
    const pass = (label, v, pipe, g, load, k) => { const p = enc.beginRenderPass({ label, colorAttachments: [].concat(v).map(view => ({ view, loadOp: load ? 'load' : 'clear', storeOp: 'store' })), ...(label === 'bloom' ? {} : c.time(label)) }); p.setPipeline(pipe); if (k !== undefined) p.setBlendConstant([k, k, k, k]); p.setBindGroup(0, c.g0()); p.setBindGroup(1, g); p.draw(3); p.end(); };
    for (let l = 0; l < this.lv; l++) pass('bloom', this.blv[l], l ? this.pD : this.pD0, l ? this.gD[l] : this.gD0[i]);
    const m = enc.beginComputePass({ label: 'meter' }); m.setPipeline(this.pM); m.setBindGroup(0, c.g0()); m.setBindGroup(1, this.gM); m.dispatchWorkgroups(1); m.end();
    pass('rays', this.rv[0], this.pR0, this.gR[0]); pass('rays', this.rv[1], this.pR1, this.gR[1]); pass('rays', this.rv[0], this.pR2, this.gR[0]);
    for (let l = this.lv - 2; l >= 0; l--) pass('bloom', this.blv[l], l ? this.pUp : this.pGl, l ? this.gUp[l + 1] : this.gGl, true, .26); }
  // from the resolved picture to the film
  develop(enc, view, game) { const c = this.ctx, L = this.L, U = this.tune, i = this.n & 1, sharp = L.f <= 0 || game.quality === 'low' || !!game.bare, soft = L.f > 0 && !L.split && game.quality !== 'low' && (L.f >= 4 || sharp), mm = 18 / Math.tan(game.camera.hfov / 2) * (1 + (L.fish || 0)); this.nearBlur = sharp && !soft ? 0 : (L.split ? 1 : 2 * (L.far ?? 1)) * (mm / 1000) ** 2 / ((L.f || 99) * Math.max(L.focus - mm / 1000, .01)) / .036 * .5 * Math.tan(game.camera.hfov / 2); /* for the cabin's surface detail: what the blur wipes out need not be computed */ this.kd.set([mm / 1000, L.f || 99, L.focus, L.f <= 0 ? 0 : (soft ? .0045 : sharp ? .0019 : .035) * this.Wf, L.dark * (1 - .40 * (game.sky?.blue || 0)) /* the cabin stays dark in the brighter picture */, L.d0, L.d1, L.hot ?? 1.1, L.grain * U.noise, L.size, L.bloom, L.hal, L.vig * U.vig * U.vig /* squared: 2 darkens the corners four times as much, or it would hardly show */, L.split || 0, L.near ?? L.far ?? 1, L.veil ?? .45, ...(q => [(q[0] + .24 * (game.sky?.blue || 0)) * U.con, (q[1] + .192 * (game.sky?.blue || 0)) * U.con])(L.con || [1.5, 1.2]), (L.sat ?? 1.08) * (1 + .08 * (game.sky?.blue || 0)) /* daylight colours under the blue sky */, (L.clar ?? .14) + .09 * (game.sky?.blue || 0) /* open shade is soft light: the film has to give back the contrast */, L.fish || 0, L.ca || 0, game.cabGI ? L.gap ?? 1.5 : 0, L.spill ?? .10, L.side ?? 1.4, L.glow ?? 1.7, sharp ? 0 : (L.edge ?? .0022) * this.Wf, sharp ? 0 : L.beam ?? 1, ...(L.cab || [.55, 1.7]), sharp && !soft && L.f > 0 ? 1 : 0, (L.black ?? 0) * U.noise, ...(k => sharp && !soft ? [0, 0, 0, 0] : [k * (L.zoom ?? 0), k, ...this.#ahead(game)])(L.rush ?? this.#rush(game)), L.lift || 0]); c.queue.writeBuffer(this.k, 0, this.kd);
    const pass = (label, vs, pipe, g) => { const p = enc.beginRenderPass({ label, colorAttachments: [].concat(vs).map(v => ({ view: v, loadOp: 'clear', storeOp: 'store' })), ...c.time('lens') }); p.setPipeline(pipe); p.setBindGroup(0, c.g0()); p.setBindGroup(1, g); p.draw(3); p.end(); }, [, pt, pr] = this.tv, blur = !sharp && !soft;
    if (soft || !sharp) pass('prep', pr, this.pPre, this.lensOf(-1)); pass('lens', this.ln[0], this.pLens, this.lensOf(i, game.cabGI ? game.gi.cab[game.gi.i] : null)); if (!blur) for (const l of [0, 1]) pass('half', this.ln[l + 1], this.pHf, this.gHf[l]); if (blur) { const [jn, n0, f0, n1, f1, n2, f2, t0, t1] = this.#wide(); pass('half', [n0, f0], this.pHalf, this.gHalf); pass('tile', t0, this.pTile, this.gTile); pass('grow', t1, this.pGrow, this.gGrow); pass('bokeh', [n1, f1], this.pBok, this.gBok); pass('fill', [n2, f2], this.pFill, this.gFill); pass('join', jn, this.pJoin, this.gJoin); }
    pass('print', pt, soft ? this.pPS : this.pP, blur ? this.gPJ : this.gP); pass('film', view, this.pF, this.gF); }
}
