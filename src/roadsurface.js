// Wet asphalt: streamed strips along the route, one water model (road.surface().water), film + aggregate lobes, screen-space reflections, tyre tracks.
import { wrap, wrapDelta, clamp } from './math.js';
import blue from '../assets/tex/blue64.js';
import Probe, { PROBE_WGSL } from './probe.js';
import { EDGE_WGSL, STRIPS, LINE, LINE_W, edgeGPU } from './edge.js';
import { snowAt } from './regions.js';
const MH = 2048, MW = 32, FX = 524288;            // surface map: rows (0.5 m) x columns (edge to edge); positions are 1/2^19 m fixed point, so u32 overflow is the torus
const TW = 256, TH = 2048, TD = 9.6, TPR = 4;     // track map: 3.75 cm across, 12.5 cm along
const OUT = [1.3, .75, .3], CO = OUT.length, COLS = MW + 2 * CO;  // the road goes on over the ground beside it: columns so many metres outside the edge of the carriageway
const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
const half = v => { _f[0] = v; const x = _u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff; return e <= 0 ? (e < -10 ? s : s | ((m | 0x800000) >>> (14 - e))) : e >= 31 ? s | 0x7bff : s | (e << 10) | (m >>> 13); };

/* ------------------------------------------------------------------ textures made once at start */
const GEN = /* wgsl */`
@group(0) @binding(0) var o: texture_storage_2d<rgba8unorm, write>;
fn h2(p: vec2i, s: i32) -> vec2f { var v = vec3u(vec3i(p, s) + 4096) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v = v ^ (v >> vec3u(16u)); v.x += v.y * v.z; v.y += v.z * v.x; return vec2f(v.xy >> vec2u(8u)) / 16777216.0; }
fn wr(p: vec2i, n: vec2i) -> vec2i { return ((p % n) + n) % n; }
fn vn(p: vec2f, n: vec2i, s: i32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var g: array<f32, 4>; for (var k = 0; k < 4; k++) { let c = vec2i(k & 1, k >> 1); let a = h2(wr(i + c, n), s).x * 6.2831853; g[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(c)); }
  return mix(mix(g[0], g[1], u.x), mix(g[2], g[3], u.x), u.y) * 1.4; }
fn fbm(p: vec2f, n: vec2i, oct: i32, s: i32) -> f32 { var a = 0.5; var r = 0.0; var f = 1; for (var i = 0; i < oct; i++) { r += a * vn(p * f32(f), n * f, s + i); a *= 0.5; f *= 2; } return r; }
fn edge(p: vec2f, n: vec2i, s: i32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); var m = 9.0; var mo = vec2f(0.0); var mg = vec2i(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let g = vec2i(x, y); let r = vec2f(g) + h2(wr(i + g, n), s) * 0.86 + 0.07 - f; let d = dot(r, r); if (d < m) { m = d; mo = r; mg = g; } } }
  var e = 9.0; for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let g = mg + vec2i(x, y); let r = vec2f(g) + h2(wr(i + g, n), s) * 0.86 + 0.07 - f; if (any(g != mg)) { e = min(e, dot(0.5 * (mo + r), normalize(r - mo))); } } } return e; }
// r: long cracks (1 at the crack, 0 at 6 cm), g: alligator cracks, b: broad noise, a: mid noise. 12 m tile
@compute @workgroup_size(8, 8) fn detail(@builtin(global_invocation_id) id: vec3u) { let u = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)); 
  let w = vec2f(fbm(u * 24.0, vec2i(24), 5, 11), fbm(u * 24.0, vec2i(24), 5, 31)); let big = edge(u * vec2f(4.0, 3.0) + w * 0.30, vec2i(4, 3), 7) * 3.4;
  let sm = edge(u * vec2f(54.0, 48.0) + w * 0.55, vec2i(54, 48), 19) * 0.23;
  textureStore(o, id.xy, vec4f(1.0 - clamp(big / 0.06, 0.0, 1.0), 1.0 - clamp(sm / 0.05, 0.0, 1.0), clamp(fbm(u * 4.0, vec2i(4), 6, 51) + 0.5, 0.0, 1.0), clamp(fbm(u * 20.0, vec2i(20), 5, 71) + 0.5, 0.0, 1.0))); }
// Crumbs of wet snow. r: height, gb: slope at 25 mm for the whole range (/ 1.6 + 0.5), a: broad noise (soaked, dirty). Clods of a hand's width down to grains of a centimetre, crowded in clusters. Tile 5.22 m
fn clod(p: vec2f, n: vec2i, s: i32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); var m = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let c = wr(i + vec2i(x, y), n); let h = h2(c, s); let g = h2(c, s + 40); let r = vec2f(f32(x), f32(y)) + h - f; let R = 0.30 + 0.66 * g.x * g.x; let d = 1.0 - dot(r, r) / (R * R); if (d > 0.0) { let v = pow(d, 0.7) * (0.25 + 0.75 * g.y); m = max(m, v) + 0.25 * min(m, v); } } } return m; }
fn crumbs(id: vec2i) -> f32 { let u = (vec2f(id) + 0.5) / vec2f(textureDimensions(o)); let w = vec2f(fbm(u * 20.0, vec2i(20), 4, 11), fbm(u * 20.0, vec2i(20), 4, 31)); let b = fbm(u * vec2f(12.0, 8.0), vec2i(12, 8), 4, 50); let c = fbm(u * vec2f(40.0, 30.0), vec2i(40, 30), 3, 90); let k = clamp(0.55 + 1.6 * b + 0.6 * c, 0.0, 1.2);
  return 0.27 + 0.6 * (0.34 * clod(u * vec2f(30.0, 22.0) + w * 0.8, vec2i(30, 22), 101) * k + 0.30 * clod(u * vec2f(74.0, 58.0) + w * 0.9, vec2i(74, 58), 102) * k + 0.16 * clod(u * vec2f(170.0, 140.0) + w * 1.2, vec2i(170, 140), 103) * (0.4 + 0.6 * k) + 0.07 * clod(u * vec2f(400.0, 360.0), vec2i(400, 360), 104) + 0.62 * b + 0.22 * c); }
var<workgroup> CH: array<f32, 100>;
@compute @workgroup_size(8, 8) fn slush(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) { let b = vec2i(wg.xy) * 8 - 1;
  for (var k = li; k < 100u; k += 64u) { CH[k] = crumbs(b + vec2i(i32(k % 10u), i32(k / 10u))); } workgroupBarrier(); let i = (l.y + 1u) * 10u + l.x + 1u; let g = vec2f(CH[i - 1u] - CH[i + 1u], CH[i - 10u] - CH[i + 10u]) * 0.025 * 0.5 * f32(textureDimensions(o).x) / 5.22;
  let u = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)); textureStore(o, id.xy, vec4f(CH[i], clamp(g / 1.6 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(fbm(u * 9.0, vec2i(9), 6, 151) + 0.5, 0.0, 1.0))); }
// rg: slope of small wind waves, b: height, a: streaky flow noise. Periodic
@compute @workgroup_size(8, 8) fn ripple(@builtin(global_invocation_id) id: vec3u) { let u = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(o)) * 6.2831853; var g = vec2f(0.0); var h = 0.0;
  for (var i = 0; i < 40; i++) { let r = h2(vec2i(i, 3), 5); let r2 = h2(vec2i(i, 9), 8); let a = (r.x - 0.5) * 3.6; let k = 3.0 + 26.0 * r.y * r.y; let kv = round(vec2f(sin(a), cos(a)) * k); let kl = max(length(kv), 1.0); let am = pow(kl, -1.35); let ph = dot(kv, u) + r2.x * 6.2831853; 
    g += kv * am * cos(ph) ; h += am * sin(ph); }
  let q = u / 6.2831853; textureStore(o, id.xy, vec4f(clamp(g * 0.055 + 0.5, vec2f(0.0), vec2f(1.0)), h * 0.3 + 0.5, clamp(fbm(q * vec2f(28.0, 5.0), vec2i(28, 5), 4, 91) + 0.5, 0.0, 1.0))); }
`;

/* ------------------------------------------------------------------ road shader */
const ROAD = /* wgsl */`
struct Row { x: u32, y: i32, z: u32, curv: f32, rx: f32, rz: f32, tb: f32, grade: f32, wl: f32, wr: f32, snow: f32 /* how much slush lies here, 0 outside the snow */, lie: u32 /* snorm: how far the wheel tracks of the left and the right lane wander (0.6 m), on which side drifting cars have wiped it off, 1 where the middle has two lines, -1 where it has dashes */ };
struct RU { cam: vec3u, nr: u32, lo: i32, hi: i32, time: f32, rain: f32, line: vec4f /* edge offset, half width, centre offset, half width */, wind: vec4f };
@group(1) @binding(0) var<uniform> U: RU;
@group(1) @binding(1) var<storage, read> rows: array<Row>;
@group(1) @binding(2) var<storage, read> segs: array<u32>;
@group(1) @binding(3) var smap: texture_2d<f32>;   // x: height over the banked plane, y: water mm, z: shoulder material, w: free
@group(1) @binding(4) var track: texture_2d<f32>;  // r: water pressed away, g: rubber, b: churned water, a: ridge beside the tyre
@group(1) @binding(5) var<storage, read> trackRow: array<vec2f>; // row number, time
@group(1) @binding(6) var<storage, read> blue: array<u32>;
@group(1) @binding(7) var<storage, read> edgeBuf: array<vec2u>; // src/edge.js
@group(2) @binding(0) var tA: texture_2d<f32>;     // asphalt: linear albedo * 4, height, normal xy (slopes / 2.4 + 0.5)
@group(2) @binding(2) var dT: texture_2d_array<f32>; // 0: cracks and noise, 1: crumbs of wet snow, 2: ripples of the water
@group(2) @binding(3) var tE: texture_2d_array<f32>; // photographs of the edge, 2 m across (the end of the asphalt in the middle, the road to the left), 7.38 m along: colour (root) + height; slopes (/ 2.4 + 0.5), bare asphalt, how matt
@group(2) @binding(4) var sE: sampler;
@group(3) @binding(0) var sceneC: texture_2d<f32>;
@group(3) @binding(1) var sceneZ: texture_depth_2d;
@group(3) @binding(2) var<storage, read> tiles: array<vec2f>;  // nearest and farthest depth in squares of 8, 16, 32 and 64 pixels, one level after the other
@group(3) @binding(3) var tBelt: texture_2d<f32>;
/*PROBE*/
struct V { @builtin(position) p: vec4f, @location(0) rel: vec3f, @location(1) sd: vec4f /* s in the 96 m period, d, row inside the segment, u */, @location(2) slope: vec4f /* ds, dd, wl, wr */, @location(3) t: vec4f /* tx tz rx rz */, @location(4) @interpolate(flat) row: u32, @location(5) snow: vec4f, @location(6) @interpolate(flat) two: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let seg = segs[ii]; let st = seg >> 24u; let r0 = seg & 0xffffffu; let e = (vi / ${COLS}u) * st; let c = i32(vi % ${COLS}u); let ru = r0 + e; let i = ru % U.nr;
  let R = rows[i]; let P = rows[(i + U.nr - 1u) % U.nr]; let Q = rows[(i + 1u) % U.nr];
  let k = clamp(c - ${CO}, 0, ${MW - 1}); let u = f32(k) / ${(MW - 1).toFixed(1)}; var d = mix(-R.wl, R.wr, u); var h = 0.0;
  if (i32(ru) >= U.lo && i32(ru) <= U.hi) { h = textureLoad(smap, vec2i(k, i32(ru & ${MH - 1}u)), 0).x; } else { h = -0.018 * abs(d); }
  var y = h - R.tb * d; let off = max(${CO} - c, c - ${CO + MW - 1}); var sy = -R.tb; if (off > 0) { let sg = select(1.0, -1.0, c < ${CO}); let w = array<f32, ${CO}>(${OUT.slice().reverse().map(v => v.toFixed(2)).join(', ')})[off - 1]; let so = clamp(-sg * R.tb, -0.05, 0.02) - 0.025; let base = -0.013 * (1.0 - min(1.0, abs(R.tb) / 0.045)) * (sqrt(d * d + 0.25) - 0.5); y -= (h - base) * min(w, 1.0); d += sg * w; y += so * w; sy = sg * so; } // the shoulder falls away as in road.js, and the bumps of the road fade out over its first metre: else the ground comes through where the road dips
  let o = vec3f(vec3i(i32(R.x - U.cam.x), R.y - i32(U.cam.y), i32(R.z - U.cam.z))) / ${FX}.0;
  var v: V; v.rel = o + vec3f(R.rx * d, y, R.rz * d); v.p = clip_of(v.rel);
  let far = length(v.rel); v.p.z *= 1.0 + 0.006 * smoothstep(350.0, 1600.0, far) + select(0.0, 0.004 + 0.014 * smoothstep(6.0, 50.0, far), off > 0); // over the coarser distant terrain
  v.sd = vec4f(f32(r0 % 192u) * 0.5 + f32(e) * 0.5, d, f32(e), u); v.slope = vec4f(R.grade - d * (Q.tb - P.tb), sy, R.wl, R.wr); v.t = vec4f(R.rz, -R.rx, R.rx, R.rz); v.row = r0; let lie = unpack4x8snorm(R.lie); v.snow = vec4f(R.snow, lie.xyz); v.two = lie.w; return v;
}
${EDGE_WGSL}fn bn(p: vec2f) -> vec2f { let q = vec2u(p) & vec2u(63u); return fract(unpack2x16unorm(blue[q.y * 64u + q.x]) + vec2f(0.7548777, 0.5698403) * (frame.frameIndex % 256.0)); }
fn hash1(p: f32) -> f32 { return hash12(vec2f(p, p * 0.731 + 3.1)); }
fn vnoise1(x: f32) -> f32 { let i = floor(x); let f = fract(x); return mix(hash1(i), hash1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
struct Hit { uv: vec2f, conf: f32, dist: f32 };
fn zat(p: vec2f) -> f32 { return textureLoad(sceneZ, vec2i(clamp(p, vec2f(0.0), frame.res - 1.0)), 0); }
fn tile(c: vec2f, lv: i32, n: vec2u) -> vec2f { let w = n.x * (8u >> u32(lv)); return tiles[n.x * n.y * array<u32, 4>(0u, 64u, 80u, 84u)[lv] + u32(c.y) * w + u32(c.x)]; }
fn on_screen(uv: vec2f) -> f32 { return smoothstep(0.0, 0.08, min(uv.x, 1.0 - uv.x)) * smoothstep(0.0, 0.06, uv.y); }
// The road is not in the depth copy, so a ray starts free. Depth (near/z) is linear in screen space along the ray, k = 1 is infinity. The ray leaps over squares in
// which everything lies behind it (the larger the longer it stays free) and only looks at single pixels where something can be in its way: no start offset, no noise.
fn march(rel: vec3f, R: vec3f) -> Hit {
  var H: Hit; H.uv = vec2f(0.5); H.conf = 0.0; H.dist = 6000.0;
  let c0 = frame.viewProj * vec4f(rel, 1.0); let c1 = frame.viewProj * vec4f(R, 0.0); let far = c1.w >= 0.04;
  if (frame.cascadeTexel.w > 0.5) { if (far) { H.uv = c1.xy / c1.w * vec2f(0.5, -0.5) + 0.5; H.conf = on_screen(H.uv) * step(0.0, H.uv.y); } return H; } // in the mirrors everything counts as far away
  var e = c1; if (!far) { let t = (c0.w - 0.12) / max(0.04 - c1.w, 0.04); e = c0 + c1 * min(t, 60.0); if (e.w < 0.05) { return H; } }
  let a = c0.xyz / c0.w; let b = e.xyz / e.w; let q0 = vec3f((a.xy * vec2f(0.5, -0.5) + 0.5) * frame.res, a.z); let D = vec3f((b.xy * vec2f(0.5, -0.5) + 0.5) * frame.res, b.z) - q0; // pixels, depth
  let sg = select(vec2f(-1.0), vec2f(1.0), D.xy >= vec2f(0.0)); let iD = sg / max(abs(D.xy), vec2f(1e-4)); let up = sg * 0.5 + 0.5; let kb = (up * frame.res - q0.xy) * iD; let km = min(1.0, min(kb.x, kb.y)); let ek = 0.06 / max(length(D.xy), 0.1); let ne = frame.near; let nt = (vec2u(frame.res) + 63u) / 64u;
  var k = 0.0; var hit = false; var ka = 0.0; var kz = km;
  let ml = select(0, 1, frame.res.x > 1240.0); let ns = select(3, 5, ml > 0); var lv = ml + 1; // on a big picture the same ray crosses more pixels: its smallest square is 16 then, or the ray would run out of steps half way
  for (var i = 0; i < 34; i++) { let cs = f32(8u << u32(lv)); let c = floor((q0.xy + D.xy * (k + ek)) / cs); let kk = ((c + up) * cs - q0.xy) * iD; let k2 = min(max(min(kk.x, kk.y), k + ek), km);
    let T = tile(max(c, vec2f(0.0)), lv, nt); let zf = q0.z + D.z * k2; let zn = q0.z + D.z * k;
    if (min(zf, zn) >= T.x) { k = k2; lv = min(lv + 1, 3); }
    else if (T.y > 0.0 && ne / T.y < 45.0 && ne / max(max(zf, zn), 1e-6) - ne / T.y > 2.0) { k = k2; } // behind everything that stands here
    else if (lv > ml) { lv--; }
    else { var kp = k; for (var j = 1; j <= ns; j++) { let m = mix(k, k2, f32(j) / f32(ns)); let q = q0 + D * m; let zs = zat(q.xy);
        if (zs > q.z * 1.002) { let ds = ne / zs; let dr = ne / max(q.z, 1e-6); let st = dr - ne / max(q0.z + D.z * kp, 1e-6); if (ds > 45.0 || dr - ds < 0.7 + abs(st) * 1.3) { hit = true; ka = kp; kz = m; break; } } kp = m; }
      if (hit) { break; } k = k2; /* nothing here: only every second time worth a look at the bigger square */ if ((i & 1) == 0) { lv = ml + 1; } }
    if (k >= km - 1e-6) { break; } } // out of steps: it has met nothing so far, so it sees what lies far away in its direction. (Taking the place where it stopped as a hit showed the light ground under the asphalt: white squares on the wet road)
  if (!hit) { H.uv = (q0.xy + D.xy * km) * frame.invRes; if (far && km >= 1.0) { H.conf = on_screen(H.uv); } return H; }
  for (var i = 0; i < 2; i++) { let m = 0.5 * (ka + kz); let q = q0 + D * m; if (zat(q.xy) > q.z * 1.002) { kz = m; } else { ka = m; } }
  let q = q0 + D * kz; H.uv = q.xy * frame.invRes; let w = ne / max(q.z, 1e-6); H.dist = clamp(length(rel) * abs(w - c0.w) / max(c0.w, 0.01), 0.05, 6000.0); H.conf = on_screen(H.uv); return H;
}
// The picture round the hit, drawn out the way a rough wet surface does it: long up and down, hardly any wider. Up to six soft taps on one line; j only shifts them inside their own spacing.
fn mirrored(H: Hit, R: vec3f, sy: f32, sx: f32, j: f32) -> vec4f { let n = clamp(i32(ceil(sy * 0.45)), 1, 6); let gap = 3.0 * sy / f32(n); let lod = clamp(log2(max(max(sx * 2.0, gap * 0.60), 1.0)), 0.0, 5.0);
  let h = frame.viewProj * vec4f(R.x, 0.0, R.z, 0.0); let low = max(H.uv.y, 0.5 - 0.5 * h.y / max(h.w, 0.02)); let up = frame.viewProj * vec4f(R + vec3f(0.0, 0.05, 0.0), 0.0); let c1 = frame.viewProj * vec4f(R, 0.0); var ax = (up.xy / max(up.w, 0.02) - c1.xy / max(c1.w, 0.02)) * vec2f(1.0, -1.0) * frame.res; ax = select(vec2f(0.0, -1.0), normalize(ax), dot(ax, ax) > 1e-6 && c1.w > 0.03);
  var c = vec4f(0.0); var ws = 0.0; for (var i = 0; i < n; i++) { let u = ((f32(i) + 0.5 + (j - 0.5) * 0.8) / f32(n) - 0.5) * 3.0 * step(1.5, f32(n)); let w = exp(-0.5 * u * u); let uv = H.uv + ax * u * sy * frame.invRes; let s = textureSampleLevel(sceneC, sClamp, vec2f(uv.x, min(uv.y, low)), lod); c += vec4f(min(s.rgb, vec3f(40.0)), s.a) * w; ws += w; }
  return vec4f(c.rgb / max(c.a, 0.02 * ws), smoothstep(0.02, 0.25, c.a / ws)); }
fn rings(p: vec2f, cell: f32, seed: f32, amount: f32) -> vec2f { // sparse drops: expanding capillary rings
  let g = floor(p / cell); let t0 = U.time * 0.9 + hash12(g + seed) * 7.0; let n = floor(t0); let r = hash22(g * 1.37 + seed + n * 17.3); if (hash12(g + n * 3.1 + seed) > amount) { return vec2f(0.0); }
  let c = (g + 0.25 + 0.5 * r) * cell; let v = p - c; let l = length(v) + 1e-4; let age = fract(t0); let R = age * cell * 0.42; let w = 0.012 + 0.02 * age; let x = (l - R) / w;
  return v / l * sin(x * 3.0) * exp(-x * x) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.05, age); }
// Sparkle of single wet stones in the low sun. Every cell of a grid on the road carries one facet; cells are always a little larger than a pixel (their size steps with the
// distance, two steps are blended), so a spark belongs to its stone and does not crawl. The mean over many cells is the smooth highlight: nothing is added.
fn glint1(P: vec2f, h: vec2f, c: vec2f, seed: f32, s2: f32) -> f32 { let q = P / c; let g = floor(q); let a = hash22(g + seed); let b = hash22(g * 1.31 + seed + 57.0); let r = sqrt(-2.0 * s2 * log(max(a.x, 1e-4))); let m = vec2f(cos(a.y * 6.2831853), sin(a.y * 6.2831853)) * r; let w2 = 0.0095; let e = q - g - 0.30 - 0.40 * b; let spot = 3.3 * smoothstep(0.30, 0.12, length(e));
  let dv = h - m; return spot * min((s2 + w2) / w2 * exp(-dot(dv, dv) / (2.0 * w2) + dot(h, h) / (2.0 * (s2 + w2))), 40.0); }
fn glint(P: vec2f, h: vec2f, dist: f32, s2: f32) -> f32 { let px = exp2(ceil(log2(2.0 * frame.tanHalf.y * frame.invRes.y) - 0.35)); let eye = 1.15; /* steps only: cells that changed size with every small move would swim */ let k = max(log2(dist * px * 1.7 / 0.006), 0.0); let i = floor(k); let f = smoothstep(0.30, 0.70, k - i); let c0 = 0.006 * exp2(i); let l0 = max(c0 * c0 / (px * 1.7 * eye), c0); 
  let a = glint1(P, h, vec2f(c0, l0), i * 13.0, s2); if (f <= 0.0) { return a; } let c1 = c0 * 2.0; let l1 = max(c1 * c1 / (px * 1.7 * eye), c1); return mix(a, glint1(P, h, vec2f(c1, l1), i * 13.0 + 13.0, s2), f); }
// Wet snow. The crumbs at p with the light to one side: x height above the middle (-0.5 .. 1), yz slope for 25 mm of relief, w broad noise. Turned against the road (17 and 7 tiles in 96 m), so it only comes again after 96 m
const SM = mat2x2f(17.0 / 96.0, -7.0 / 96.0, 7.0 / 96.0, 17.0 / 96.0);
fn crumb(p: vec2f, gx: vec2f, gy: vec2f) -> vec4f { let c = textureSampleGrad(dT, sRep, SM * p, 1, gx, gy); let n = (c.yz - 0.5) * 1.6; let k = vec2f(17.0, 7.0) / 18.385; return vec4f((c.x - 0.37) * 1.7, n.x * k.x - n.y * k.y, n.x * k.y + n.y * k.x, c.w); }
fn crumb_h(p: vec2f, gx: vec2f, gy: vec2f) -> f32 { return (textureSampleGrad(dT, sRep, SM * p, 1, gx, gy).x - 0.37) * 1.7; }
fn bias_lod(footpx: f32) -> f32 { return clamp(log2(max(footpx, 1.0)), 0.0, 6.0); }
@fragment fn fs(v: V, @builtin(front_facing) ff: bool) -> Out {
  let sL = v.sd.x; let d = v.sd.y; let P = vec2f(d, sL); let dx = dpdx(P); let dy = dpdy(P); let foot = max(length(dx), length(dy)); let dist = length(v.rel); let Vd = -v.rel / dist; let px = v.p.xy;
  let rowF = f32(v.row & ${MH - 1}u) + v.sd.z; let rowAbs = v.row % U.nr; let rowG = f32(rowAbs) + v.sd.z; let wl = v.slope.z; let wrr = v.slope.w;
  let inMap = i32(v.row) >= U.lo + 2 && i32(v.row) + 10 <= U.hi;
  // --- the surface everybody agrees on
  let mu = vec2f((v.sd.w * ${(MW - 1).toFixed(1)} + 0.5) / ${MW}.0, (rowF + 0.5) / ${MH}.0); let tx = vec2f(1.0 / ${MW}.0, 1.0 / ${MH}.0); let ux = clamp(mu.x, 1.5 * tx.x, 1.0 - 1.5 * tx.x);
  let m0 = textureSampleLevel(smap, sRep, vec2f(ux - tx.x, mu.y), 0.0); let m1 = textureSampleLevel(smap, sRep, vec2f(ux + tx.x, mu.y), 0.0); let m2 = textureSampleLevel(smap, sRep, vec2f(ux, mu.y - tx.y), 0.0); let m3 = textureSampleLevel(smap, sRep, vec2f(ux, mu.y + tx.y), 0.0); let mm = textureSampleLevel(smap, sRep, vec2f(clamp(mu.x, 0.5 * tx.x, 1.0 - 0.5 * tx.x), mu.y), 0.0);
  let du = (wl + wrr) / ${(MW - 1).toFixed(1)}; var sl = v.slope.xy; var water = 0.55; if (inMap) { sl += vec2f((m3.x - m2.x), (m1.x - m0.x) / (2.0 * du)); water = (m0.y + m1.y + m2.y + m3.y) * 0.125 + mm.y * 0.5; } else { sl.y -= 0.018 * sign(d); }
  let Ts = vec3f(v.t.x, 0.0, v.t.y); let Td = vec3f(v.t.z, 0.0, v.t.w); let up = vec3f(0.0, 1.0, 0.0); let N0 = normalize(up - Ts * sl.x - Td * sl.y);
  // --- the edge (src/edge.js). X: metres from the end of the asphalt in the large, minus on the road; al: how much of the pixel is ours, the rest is the ground that is already in the picture
  let dt = textureSampleGrad(dT, sRep, P / 12.0, 0, dx / 12.0, dy / 12.0); let dt2 = textureSampleGrad(dT, sRep, vec2f(P.x + P.y * 0.0, P.y) / 48.0 + 0.37, 0, dx / 48.0, dy / 48.0);
  let ed = min(d + wl, wrr - d); var E = Edge(0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0u, 0u); var X = -9.0; var al = 1.0; var pw = 0.0; var as_ = 1.0; var pA = vec4f(0.0); var pB = vec4f(0.5, 0.5, 1.0, 0.0); let fx = abs(dx.x) + abs(dy.x);
  if (ed < 2.0) { let sg = select(-1.0, 1.0, d > 0.0); E = edge_at(rowG, select(0u, 1u, d > 0.0)); X = -(ed + E.out + E.bite * mix(1.0, 0.6, smoothstep(4.0, 16.0, foot)));
    let xi = -0.22 - 0.36 * min(E.cov, 1.6); if (X > max(-0.98, xi - 0.55)) { let uv = vec2f(X * 0.5 + 0.5, P.y * ${(13 / 96).toFixed(6)} + select(0.0, 0.37, d > 0.0)); let ex = vec2f(sg * dx.x * 0.5, dx.y * ${(13 / 96).toFixed(6)}); let ey = vec2f(sg * dy.x * 0.5, dy.y * ${(13 / 96).toFixed(6)});
      pA = textureSampleGrad(tE, sE, uv, E.a * 2u, ex, ey); pB = textureSampleGrad(tE, sE, uv, E.a * 2u + 1u, ex, ey);
      if (E.w > 0.01 && E.b != E.a) { let a = textureSampleGrad(tE, sE, uv, E.b * 2u, ex, ey); let b = textureSampleGrad(tE, sE, uv, E.b * 2u + 1u, ex, ey); let k = sat(E.w * 3.0 - 1.0 + ((a.a - pA.a) * 1.4 + (dt.b - 0.5) * 1.6) * 4.0 * E.w * (1.0 - E.w)); pA = mix(pA, a, k); pB = mix(pB, b, k); }
      let fine = (dt.a - 0.5) * 0.5 + (pA.a - 0.5) * 0.4; al = smoothstep(0.30, -0.30, X - min(E.land, 0.84) + min(fine + (dt.b - 0.5) * 0.9 + (dt2.b - 0.5) * 1.0, 0.62)) * smoothstep(1.24, 0.80, -ed + fine); if (al < 0.01) { return Out(vec4f(textureLoad(sceneC, vec2i(px), 0).rgb, 1.0), velocity_of(v.rel, v.rel + frame.camDelta)); } /* the ground as it is; no discard: that would cost the early depth test in every pixel of the road. The 0.62 is a promise to the strip (wgsl/terrain.js): further in than 0.92 m from the hand-over nothing of it is ever seen */
      let cut = smoothstep(0.012 + fx * 0.7, -0.012 - fx * 0.7, X + (dt.a - 0.5) * 0.10); let old = smoothstep(0.10, 0.40, E.rag); as_ = mix(cut, pB.b, old); // new asphalt has an edge of its own, the old one that of the photograph
      pw = smoothstep(xi - 0.16, xi + 0.20, X + (dt.a - 0.5) * 0.40 + (dt2.a - 0.5) * 0.30 + (pA.a - 0.5) * 0.30) * max(old, 1.0 - cut); }
    }
  var alb = vec3f(0.045); var tn = vec3f(0.0, 0.0, 1.0); let ar2 = length(dx) * length(dy); let lost = ar2 / (ar2 + 1.76e-5); /* what the mips have averaged away: half of it at 4 mm, all of it at 2 cm */ var tvar = 0.0288 * lost; var ao = 1.0; var mh = 0.0; var bump = 1.0; var rA = 0.62; var path = 0.0; var tar = 0.0; var fresh = 0.0; var crack = 0.0; var hc = vec2f(0.0); let cell = floor(rowG / 96.0); let cs = (rowG / 96.0 - cell) * 48.0; let cw = foot * 0.45;
  if (pw < 0.996) { // our own asphalt; where the photograph covers it nothing of it is worked out
  let k1 = 1.0 / 1.5; let M2 = mat2x2f(59.0 / 96.0, 23.0 / 96.0, -23.0 / 96.0, 59.0 / 96.0); let uA = vec2f(P.x, -P.y) * k1; let gx = vec2f(dx.x, -dx.y); let gy = vec2f(dy.x, -dy.y); let uB = M2 * vec2f(P.x, -P.y);
  let q1 = textureSampleGrad(tA, sRep, uA, gx * k1, gy * k1); let q2 = textureSampleGrad(tA, sRep, uB, M2 * gx, M2 * gy); let rc = vec2f(59.0, 23.0) / 63.32; let n2r = (q2.zw - 0.5) * 2.4;
  let bm = smoothstep(0.44, 0.56, dt.b + (q2.y - q1.y) * 0.35); let qm = mix(q1, q2, bm); alb = vec3f(qm.x / 4.0); tn = vec3f(mix((q1.zw - 0.5) * 2.4, vec2f(n2r.x * rc.x - n2r.y * rc.y, n2r.x * rc.y + n2r.y * rc.x), bm), 1.0);
  ao = mix(0.62 + 0.38 * smoothstep(0.30, 0.66, qm.y), 0.92, lost); mh = (qm.y - 0.659) / 0.165; // micro height in standard deviations
  alb *= (0.84 + 0.36 * dt2.b) * (0.86 + 0.28 * dt.a); alb *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.94), dt2.a);
  // --- traffic: polished wheel paths, oil line, grit in the middle and at the edges
  let lane = abs(abs(d) - 1.70); path = exp(-sq((lane - 0.76) / 0.26)); let oil = exp(-sq(lane / 0.30)); let grey = smoothstep(0.30, 0.72, dt2.b * 0.6 + dt.b * 0.4); alb *= mix(0.86, 1.16, grey) * (1.0 - 0.26 * path * (0.6 + 0.8 * dt.b) - 0.20 * oil * dt.b); bump = 1.0 - 0.42 * path; rA = 0.64 - 0.05 * clamp(mh, -1.5, 1.2) - 0.12 * path;
  // --- repairs with tar seams, one possible patch per 48 m
  hc = hash22(vec2f(cell, 7.0)); let hd = hash22(vec2f(cell, 23.0)); 
  if (hc.x < 0.62 && dist < 400.0) { let hs = vec2f(0.55 + 1.05 * hd.x * hd.x, 1.2 + 9.0 * hd.y * hd.y); let ctr = vec2f((hc.y - 0.5) * 4.2, 12.0 + 24.0 * hash1(cell + 0.5)); let q = abs(vec2f(d, cs) - ctr) - hs; let wob = (dt.a - 0.5) * 0.10; let sd = max(q.x, q.y) + wob; let aa = foot * 0.7 + 0.004;
    fresh = smoothstep(aa, -aa, sd); tar = smoothstep(0.034 + aa, 0.034 - aa, abs(sd + 0.01)) * smoothstep(0.24, 0.4, dt.b + 0.12); alb = mix(alb, alb * mix(0.62, 1.25, step(0.6, hd.x)), fresh); }
  // sealed joints and cracks
  let ez = E.rag * smoothstep(-0.95, -0.15, X); /* it breaks from the edge inwards */ let crackZone = max(smoothstep(0.50, 0.62, dt2.b + (dt.a - 0.5) * 0.2), 0.55 * ez) * (1.0 - fresh); let seal = smoothstep(0.52, 0.40, dt2.b) * (1.0 - fresh);
  let cd = (1.0 - dt.r) * 0.06; let ca = (1.0 - dt.g) * 0.05; let crFade = smoothstep(0.045, 0.012, foot);
  crack = smoothstep(0.0045 + cw, 0.0015, cd) * crackZone * crFade; crack = max(crack, smoothstep(0.003 + cw, 0.001, ca) * smoothstep(0.60, 0.70, dt2.b + path * 0.08 + ez * 0.10) * (1.0 - fresh) * crFade * (0.9 - 0.45 * ez));
  tar = max(tar, smoothstep(0.026 + cw, 0.020, cd + (dt.a - 0.5) * 0.02) * seal);
  alb = mix(alb, vec3f(0.012, 0.012, 0.013), tar * 0.9); rA = mix(rA, 0.33, tar); bump *= 1.0 - 0.8 * tar; tvar *= 1.0 - 0.7 * tar; alb *= 1.0 - 0.72 * crack; mh -= crack * 5.0; mh += tar * 0.25;
  // old skid marks, most of them in bends, where they drift to the outside
  let kb = rows[rowAbs].curv; let hk = hash22(vec2f(cell, 51.0)); if (hk.x < 0.16 + 0.75 * smoothstep(0.004, 0.018, abs(kb))) { let ln = 9.0 + 17.0 * fract(hk.x * 7.3); let x = (cs - 3.0 - 16.0 * hk.y) / ln; if (x > 0.0 && x < 1.0) { let sg = sign(fract(hk.y * 9.1) - 0.42); let out_ = select(sg, sign(kb), abs(kb) > 0.003); let c0 = sg * 1.72 + out_ * (0.95 * x * x - 0.35 * x) * (0.5 + 0.9 * fract(hk.y * 5.7)); let sq1 = abs(d - c0 - 0.76); let sq2 = abs(d - c0 + 0.76 - 0.10 * x);
    let e = smoothstep(0.0, 0.16, x) * smoothstep(1.0, 0.55, x) * 0.55; let rib = 0.82 + 0.18 * cos(sq1 * 150.0) * smoothstep(0.03, 0.01, foot); let sk = (smoothstep(0.125, 0.085, sq1) * rib + 0.65 * smoothstep(0.115, 0.075, sq2)) * e * mix(0.35 + 0.65 * sat(mh * 0.5 + 0.6), 0.75, lost) * (0.55 + 0.9 * dt.b); alb *= 1.0 - min(sk, 1.0) * 0.82; rA -= sk * 0.16; } }
  }
  // --- the photograph over it: grit, mud and needles on the asphalt, the broken outline, the shoulder
  let lodw = sat(foot * 40.0); let matt = pw * pB.a; var gr = pw * (1.0 - as_);
  if (pw > 0.0) { let sg = select(-1.0, 1.0, d > 0.0); let sl2 = (pB.xy - 0.5) * mix(2.4, 1.7, gr); alb = mix(alb, pA.rgb * pA.rgb, pw); tn = mix(tn, vec3f(sl2.x * sg, sl2.y, 1.0), pw); rA = mix(rA, mix(0.66, 0.90, matt), pw); bump = mix(bump, 1.0, pw); mh = mix(mh, clamp((pA.a - 0.5) * 7.0, -2.5, 3.0), pw); ao = mix(ao, 0.72 + 0.45 * pA.a, pw); let q = 1.0 - pw; crack *= q; tar *= q; fresh *= q; path *= q; tvar *= 1.0 - 0.5 * pw; }
  let dull = smoothstep(-1.15, -0.10, X) * (0.35 + 0.65 * E.rag); // towards the edge no wheel polishes it: the shine of the road fades out over a metre
  // --- paint
  let wob = (dt.a - 0.5) * 0.014; let la = foot * 0.5 + 0.003; let xe = abs(ed - U.line.x + wob); // the middle: two yellow lines in bends, on straight road one line of dashes, three metres long, one every nine: they run at you and show how fast you go
  let two = v.two > 0.0; let xc = select(abs(d + wob * 0.6), abs(abs(d + wob * 0.6) - U.line.z), two); let dn = max(1.0, round(f32(U.nr) * 0.5 / 9.0)); let dash = select(smoothstep(-0.03 - foot, 0.03 + foot, 1.55 - abs(fract(rowG / f32(U.nr) * dn) - 0.5) * f32(U.nr) * 0.5 / dn), 1.0, two);
  let lw = smoothstep(U.line.y + la, U.line.y - la, xe) * min(1.0, 2.0 * U.line.y / max(foot * 0.6, 0.001)) * smoothstep(0.0, 0.25, E.line); let ly = smoothstep(U.line.w + la, U.line.w - la, xc) * dash;
  let wearN = dt.b * 0.55 + dt.a * 0.45; let wearK = mix(mh * 0.34 + (wearN - 0.5) * 3.4, (wearN - 0.5) * 2.0, lodw); let keep = (1.0 - smoothstep(0.72, 1.30, wearK + select(ly * 0.10, 0.30 + (1.0 - E.line) * 1.5 + (dt2.a - 0.5) * 1.3, lw > ly)) * select(0.80, 0.97, lw > ly)) * mix(1.0, as_, pw); var paint = max(lw, ly) * keep * (1.0 - crack * 0.8) * (1.0 - fresh * 0.75 * hc.y) * (1.0 - 0.85 * tar);
  let pcol = mix(vec3f(0.66, 0.65, 0.61), vec3f(0.86, 0.46, 0.035), step(lw, ly)) * (0.72 + 0.30 * dt.a + 0.30 * smoothstep(0.25, 0.70, dt.b)) * (0.90 + 0.12 * clamp(mh, -1.8, 1.0)); alb = mix(alb, pcol, paint); bump *= 1.0 - 0.50 * paint; rA = mix(rA, 0.42, paint); mh += paint * 0.55;
  { let sF = select(rowG, rowG - f32(U.nr), rowG > f32(U.nr) * 0.5) * 0.5; if (abs(sF) < 0.90) { // the finish: two rows of squares right across the road
      let q = vec2f(d, sF) / 0.45; let e = clamp(foot / 0.45, 0.004, 0.5); let w = vec2f(smoothstep(-e, e, sin(q.x * PI) / PI), smoothstep(-e, e, sin(q.y * PI) / PI)); let k = abs(w.x - w.y); let on = smoothstep(0.90, 0.90 - e * 0.45, abs(sF)) * smoothstep(0.0, 0.05, min(d + wl, wrr - d) - 0.12) * keep; alb = mix(alb, mix(vec3f(0.016), vec3f(0.80, 0.79, 0.75), k), on * 0.94); paint = max(paint * (1.0 - on), on); rA = mix(rA, 0.45, on); } }
  { let we = select(select(-1.0, U.line.w - xc, dash > 0.5), U.line.y - xe, lw > ly); let lip = exp(-sq(we / 0.007)) * smoothstep(0.012, 0.004, foot) * keep; let sd = select(sign(abs(d) - U.line.z) * sign(d), sign(d) * sign(U.line.x - ed), lw > ly); tn += vec3f(sd * lip * 0.55, 0.0, 0.0); alb *= 1.0 - 0.45 * exp(-sq((we + 0.010) / 0.010)) * smoothstep(0.014, 0.005, foot) * (1.0 - paint); } // the coat is two millimetres thick: a lit edge, and dirt that gathers along it
  let mud = select(0.0, smoothstep(1.7, 0.15, -X) * smoothstep(0.62 - 0.12 * min(E.cov, 1.2), 0.74, dt.b * 0.45 + dt2.a * 0.55) * (0.75 - 0.25 * clamp(mh, -1.0, 1.0)) * (1.0 - pw), ed < 2.0); alb = mix(alb, vec3f(0.092, 0.070, 0.050) * (0.75 + 0.5 * dt.a), mud * 0.62); rA = mix(rA, 0.66, mud); /* earth that rain and wheels carry over the line */ var tu = matt;
  // leaves and needles, mostly along the edges
  var leaf = 0.0; if (dist < 38.0 && ed < 1.6) { let lp = P / 0.34; let g = floor(lp); let r = hash22(g + 91.0); let r2 = hash22(g * 1.7 + 11.0); let prob = 0.012 + (0.10 + 0.10 * E.cov) * smoothstep(1.5, 0.2, ed); let r1 = hash12(g + 5.5);
    if (r1 < prob) { let c = (g + 0.28 + 0.44 * r) * 0.34; let an = r2.x * 6.2831853; var q = P - c; q = vec2f(q.x * cos(an) + q.y * sin(an), q.y * cos(an) - q.x * sin(an)); let L = 0.028 + 0.030 * r2.y; let needle = r2.y < 0.52; let hw = select(L * 0.46 * (1.0 - sq(q.x / L)) * (1.0 + 0.25 * sin(q.x * 260.0)), 0.0016, needle); let LL = select(L, 0.05, needle); 
      leaf = smoothstep(la, -la * 0.5, abs(q.y) - hw) * step(abs(q.x), LL) * min(1.0, hw * 2.4 / max(foot * 0.5, 1e-4)); let lc = mix(vec3f(0.20, 0.085, 0.025), vec3f(0.34, 0.20, 0.045), r.x) * (0.7 + 0.6 * smoothstep(0.0, 0.002, abs(q.y))); alb = mix(alb, lc, leaf); rA = mix(rA, 0.30, leaf); mh += leaf * 3.0; tn = normalize(mix(tn, vec3f((r - 0.5) * 0.5, 1.0), leaf)); } }
  // --- tyre tracks of the car
  let trF = (f32(v.row % ${TH / TPR}u) + v.sd.z) * ${TPR}.0; let trI = v.row * ${TPR}u + u32(v.sd.z * ${TPR}.0); let ti = trackRow[trI % ${TH}u]; var pressed = 0.0; var churn = 0.0; var ridge = 0.0; var trk = vec4f(0.0);
  if (ti.x == f32(trI)) { let t = textureSampleLevel(track, sRep, vec2f(clamp(d / ${TD.toFixed(1)} + 0.5, 0.004, 0.996), (trF + 0.0) / ${TH}.0), 0.0); let age = max(U.time - ti.y, 0.0); trk = vec4f(t.r, t.a, t.g, age); let fill = 5.0 + 5.0 * dt.a; pressed = t.r * exp(-age / fill); churn = t.b * exp(-age * 1.6); ridge = t.a * exp(-age / 1.6); alb *= 1.0 - t.g * 0.72 * (0.55 + 0.45 * sat(mh * 0.5 + 0.6)); rA -= t.g * 0.12; }
  // --- wet snow. Thickness in mm: least where the wheels run, a strip between them and along the middle, a low bank at the edge; streaky noise tears it into pieces, crumbs give it a surface. Matt and light where it lies, so it stands against the mirror of the wet tracks from every side
  var slu = 0.0; var melt = 0.0; var slSh = 1.0; var thin = 0.0;
  if (v.snow.x > 0.004) {
    let am = min(v.snow.x, 1.0); let a = abs(d - mix(v.snow.y, v.snow.z, smoothstep(-0.6, 0.6, d)) * 0.6); let ruts = min(exp(-sq((a - 0.94) / 0.34)) + exp(-sq((a - 2.42) / 0.36)), 1.0); let wipe = v.snow.w; let wiped = abs(wipe) * smoothstep(-0.3, 1.6, d * sign(wipe)) * smoothstep(0.15, 0.7, ed);
    let ds = textureSampleGrad(dT, sRep, vec2f(P.x / 6.0 + 0.13, P.y / 48.0 + 0.61), 0, dx * vec2f(1.0 / 6.0, 1.0 / 48.0), dy * vec2f(1.0 / 6.0, 1.0 / 48.0)); // drawn out along the road, eight to one
    let rim = smoothstep(0.66, 0.08, ed + E.out + 1.3 * E.bite + (ds.a - 0.5) * 0.45 + (dt.a - 0.5) * 0.2); let strip = max(smoothstep(0.66, 0.20, a), smoothstep(0.58, 0.16, abs(a - 1.69)));
    let F = max(1.3 * strip - mix(1.80, 0.92, am) - 0.45 * ruts - 0.50 * wiped, 1.25 * rim - mix(2.10, 0.45, min(am * 1.5, 1.0))) + (dt2.b - 0.5) * 0.30 + (dt.b - 0.5) * 0.25 + (ds.b - 0.5) * 0.85 + (ds.a - 0.5) * 0.70 + (dt.a - 0.5) * 0.40; // over 0: snow
    melt = min(am * 1.6, 1.0) * (0.35 + 0.65 * ruts);
    if (F > -0.75) {
      let base = min(F, 0.55) * 24.0 + 22.0 * rim * sat(F * 2.0); let nearK = smoothstep(26.0, 14.0, dist); let vt = vec2f(dot(Vd, Td), dot(Vd, Ts)) / max(dot(Vd, N0), 0.05); let gx = SM * dx; let gy = SM * dy; const CR = 14.0; // mm of relief
      // the eye sees the crumbs from the side: four steps down through them
      var q = P; if (nearK > 0.0) { let Z = clamp(base + 12.0, 4.0, 42.0) * nearK; var zp = Z; var dp = -1.0; var z = 0.0; for (var i = 1; i <= 4; i++) { z = Z * (1.0 - f32(i) * 0.25); let hh = base + CR * crumb_h(P + vt * z * 0.001, gx, gy); if (hh >= z) { z = mix(z, zp, sat((hh - z) / max(hh - z - dp, 0.01))); break; } dp = hh - z; zp = z; } q = P + vt * z * 0.001; }
      let c = crumb(q, gx, gy); let clear = smoothstep(0.10, 0.42, trk.x) * exp(-trk.w / 70.0); let heap = trk.y * exp(-trk.w / 40.0) * (1.0 - clear);
      var t = base + CR * c.x + 9.0 * heap * smoothstep(-14.0, 2.0, base); t = mix(t, min(t, -2.6 + 3.4 * c.w), clear); // a tyre squeezes it away and leaves a film
      // what the filter of the texture has averaged away softens the border; it filters eight times finer across the road than along it, so the strips stay strips far away
      let fc = max(min(length(dx), length(dy)), foot * 0.125); let lc = sat(log2(max(fc, 1e-4) / 0.012) / 3.2); let w = 2.4 + 11.0 * lc; slu = smoothstep(-0.5 * w, 0.5 * w, t - 0.6 - mh * 0.9 * (1.0 - lodw)); let soak = sat(1.02 - t / 15.0 + (c.w - 0.5) * 1.5); let k = 1.0 - exp(-max(t, 0.0) / 5.0); thin = exp(-max(t, 0.0) / 30.0);
      let grey = mix(vec3f(0.66, 0.675, 0.70), vec3f(0.40, 0.41, 0.425), soak) * mix(vec3f(1.0), vec3f(0.86, 0.83, 0.79), smoothstep(0.42, 0.72, dt2.a * 0.5 + c.w * 0.5) * (1.0 - 0.7 * rim)) * (0.90 + 0.45 * clamp(c.x, -0.3, 0.5)); let cover = slu * (0.60 + 0.40 * k);
      alb = mix(alb * (1.0 - 0.3 * slu), grey, cover); tn = mix(tn, vec3f(c.yz * mix(1.0, 0.55, soak) * CR / 25.0, 1.0), slu); bump = mix(bump, 1.0, slu); rA = mix(rA, mix(0.80, 0.48, soak), slu); mh *= 1.0 - slu; ao = mix(ao, 0.82 + 0.22 * smoothstep(-0.35, 0.35, c.x), slu); tvar *= 1.0 - 0.6 * slu; paint *= 1.0 - cover; gr *= 1.0 - slu; tu *= 1.0 - slu; leaf *= 1.0 - slu; crack *= 1.0 - slu;
      if (nearK > 0.0) { let lt = vec2f(dot(frame.sunDir, Td), dot(frame.sunDir, Ts)); let rise = max(dot(frame.sunDir, N0), 0.02); let z0 = max(t, 0.0); var occ = 0.0; for (var i = 1; i <= 3; i++) { let r = 0.012 * exp2(f32(i) * 1.2); occ = max(occ, (base + CR * crumb_h(q + lt * r, gx, gy) - z0 - r * rise * 1000.0) / (2.0 + 60.0 * r)); } slSh = 1.0 - sat(occ) * nearK * 0.8; }
    }
  }
  // --- water: level against the micro relief (mm)
  let meso = (dt.a - 0.5) * mix(1.1, 0.7, lost) + (dt.b - 0.5) * 1.5 + (dt2.a - 0.5) * 1.0 + 0.10 * path; let pool = E.pool * smoothstep(0.75, 0.05, abs(X - 0.05 + (dt2.a - 0.5) * 1.5 + (dt.b - 0.5) * 0.8)); mh *= 1.0 - 0.75 * pool; /* one sheet of water over stones and asphalt */ var wd = max(water, 0.0) * mix(0.40, 1.0, frame.fine.w) + (4.5 + 2.5 * gr) * pool; wd = wd + meso * (0.26 + 0.55 * smoothstep(0.2, 2.0, wd)); wd = mix(wd, min(wd, 0.12), pressed * 0.85) + ridge * 0.9; 
  let g0 = sl.x; let flowS = abs(g0); let ft = U.time * sign(g0) * (0.35 + 4.0 * flowS);
  let fl = textureSampleGrad(dT, sRep, vec2f(P.x / 1.5, (P.y + ft) / 3.0), 2, dx / 1.5, dy / 3.0); let flowing = smoothstep(0.015, 0.06, flowS) * smoothstep(0.15, 0.9, wd); wd += (fl.a - 0.5) * 1.1 * flowing;
  wd += mix(-0.66, (frame.wet - 0.5) * 0.45 + 0.20, frame.fine.w) + melt * 0.62 + (0.75 - 0.5 * matt) * smoothstep(-0.55, 0.05, X); /* the shoulder lies lower and stays soaked; */ /* where no rain falls the road is damp: dark asphalt with its grain, water only in the ruts and hollows, and lines that can be seen */ let relief = mh * mix(0.30 + 0.35 * pw, 0.30 - 0.20 * pw, lodw); /* from afar the stones do not break the shine into a net */ let film = wd - relief; let soft = 0.22 + 0.60 * lodw + 0.5 * pool; let damp = max(smoothstep(-0.35, 0.10, wd), 0.55 * frame.wet) * (1.0 - 0.35 * gr); 
  let dry = 1.0 - 0.72 * paint; /* the thick, rough coat of the lines sheds water: it stays pale where the asphalt round it mirrors the sky */ let cov = dry * smoothstep(-soft, soft, film) * (1.0 - 0.55 * gr) * (1.0 - 0.75 * crack) * (1.0 - 0.85 * tu) * (1.0 - 0.38 * dull * (1.0 - pool)) * (1.0 - slu); let thick = smoothstep(-0.10, 1.10, film); let pud = dry * smoothstep(0.55, 1.7, film + 0.35 * min(wd, 1.0) - 0.35 - leaf * 2.0) * (1.0 - 0.7 * gr * (1.0 - pool)) * (1.0 - crack) * (1.0 - 0.8 * tu) * (1.0 - slu);
  // --- shading inputs
  let por = (1.0 - 0.80 * paint) * (1.0 - slu) /* its grey is that of soaked snow already */; alb *= mix(1.0, mix(0.50, 0.42, cov), damp * por); alb = mix(alb, alb * 0.72 + vec3f(0.006, 0.005, 0.004) * pud, pud); alb = mix(alb, vec3f(0.26, 0.27, 0.29), churn * 0.45);
  let mic = 1.0 - smoothstep(8.0, 160.0, dist) * 0.5; let nA = tn.xy * bump; let w1 = textureSampleGrad(dT, sRep, (P + U.wind.xy * U.time) / 1.5, 2, dx / 1.5, dy / 1.5).xy - 0.5; let w2 = textureSampleGrad(dT, sRep, (P.yx * vec2f(1.0, -1.0) - U.wind.zw * U.time) / 4.0, 2, dx.yx / 4.0, dy.yx / 4.0).xy - 0.5;
  var rip = (w1 * 0.035 + w2.yx * 0.022) * (0.35 + 0.9 * smoothstep(0.3, 0.7, dt2.a)); let ripW = smoothstep(1.0, 6.0, foot * 40.0); rip += (fl.xy - 0.5) * 0.16 * flowing; if (dist < 28.0 && cov > 0.05) { rip += (rings(P, 0.46, 1.0, 0.26 * U.rain) + rings(P + 0.21, 0.29, 5.0, 0.18 * U.rain)) * 0.22 * (1.0 - dist / 28.0) * mix(0.3, 1.0, pud); }
  let kF = mix(0.24, 0.09, thick) * (1.0 - pud); let nf = nA * kF + rip * mix(0.35, 1.0, pud) * cov + churn * (vec2f(dt.a, dt.b) - 0.5) * 0.5;
  let Nf = normalize(N0 + Td * nf.x + Ts * nf.y); let Na = normalize(N0 + Td * nA.x * 0.95 + Ts * nA.y * 0.95);
  // roughness of the film: thin film still carries the aggregate, distance folds the lost relief into it
  let aF = sqrt(sq(mix(mix(0.046, 0.016, thick), 0.0035, pud)) + 2.0 * tvar * kF * kF + sq(0.018) * ripW * cov + sq(0.10 * churn) + sq(0.075 * dull * (1.0 - pud)) + sq(mix(0.09, 0.20, sat(matt * 2.2)) * gr * (1.0 - pud))); let rD = max(rA * mix(1.0, 0.60, damp), 0.26); let sv = tvar * bump * bump * mix(1.0, 0.55, damp); let aD = sqrt(sq(rD * rD) + 2.0 * sv); // water closes the pits of damp asphalt: a smoother stone
  let L = frame.sunDir; let NoVf = max(dot(Nf, Vd), 0.012); let NoVa = max(dot(Na, Vd), 0.03);
  // --- reflections: one ray along the mean of the film, its lobe is a filter in the picture; what the picture does not hold comes from the belt round the car
  let xi = bn(px); let fil = cov; var R = reflect(-Vd, Nf); let rn = dot(R, N0); if (rn < 0.012) { R = normalize(R + N0 * (0.012 - rn) * 1.6); } let aFr = sqrt(aF); let sinV = clamp(dot(N0, Vd), 0.03, 1.0);
  let Ra = normalize(reflect(-Vd, Na) + N0 * 0.12); var skya = probe(vec3f(Ra.x, max(Ra.y, 0.03), Ra.z), sqrt(aD)); var skyc = skya; var hitD = 6000.0;
  if (fil > 0.02) { skyc = probe_from(v.rel, vec3f(R.x, max(R.y, 0.004), R.z), min(aFr * 0.8, 0.4));
    if (dist < 900.0 && (as_ > 0.4 || pud > 0.04)) { /* rough wet gravel only sees the sky and the land in the large */ let H = march(v.rel + N0 * (0.004 + dist * 0.0004), R); hitD = H.dist;
      if (H.conf > 0.0) { let sy = min(1.41 * aF * H.dist / (H.dist + dist) * 0.5 * frame.res.y / frame.tanHalf.y, 0.10 * frame.res.y); let m = mirrored(H, R, sy, sy * sinV + 0.35, xi.x); skyc = mix(skyc, m.rgb, H.conf * m.a);
        let sb = scene_at(sceneC, H.uv, clamp(log2(max(sy, 1.0)) + 1.5, 3.0, 6.0)); skya = mix(skya, min(sb.rgb, vec3f(40.0)), H.conf * 0.6 * sb.a); } } }
  // --- light
  let sh0 = sun_shadow_at(v.rel, N0, px); let sh = sh0 * slSh; let NoL = sat(dot(Na, L)); let H0 = normalize(Vd + L);
  let Fv = env_brdf(vec3f(0.02), aFr, NoVf); let under = 1.0 - luma(Fv) * fil;
  var Ed = env_diffuse(normalize(Na + N0)) * ao; var Es = NoL * sh;
  if (slu > 0.0) { // wet snow lets light through: a low sun comes out of the lumps on the side of the eye, and the bright sky ahead is thrown on more than back. To the edge it takes over the light of the snow beside the road, so the two meet without a line
    let mid = smoothstep(0.0, 0.60, ed); let fwd = sq(1.0 - sat(dot(N0, Vd))) * mid; let wrap = sat((dot(Na, L) + 0.42 * mid) / (1.0 + 0.42 * mid)); let through = (0.20 + 0.45 * pow(sat(-dot(Vd, L)), 3.0)) * thin * mid;
    Ed = mix(Ed, max(Ed * mix(0.78, 1.0, mid), mix(Ed, skya * ao, 0.62 * fwd)), slu); Es = mix(Es, sh0 * (mix(slSh, 1.0, 0.45) * wrap * mix(1.0, 0.85, mid) + through), slu); }
  var col = alb * (Ed + frame.sunColor * Es / PI) * under;
  col += (1.0 - fil) * (1.0 - 0.8 * max(tu, slu)) * skya * env_brdf(vec3f(0.035), sqrt(aD), NoVa) * mix(0.35, 0.85, damp) * mix(ao, 1.0, 0.3);
  col += alb * head_light(v.rel, Na, 3.2 * paint) * mix(1.0, 0.75, fil); // the beams of the car itself, thrown back by the painted lines
  let mir = fil * skyc * Fv; col += mir;
  if (sh > 0.0) { let fa = max(aF, 0.0060); let NoLf = sat(dot(Nf, L)); let sF = D_GGX(sat(dot(normalize(Vd + L), Nf)), fa) * V_Smith(NoVf, NoLf, fa) * F_Schlick(vec3f(0.02), sat(dot(Vd, H0))) * NoLf; let NoLa = sat(dot(Na, L)); var sA = D_GGX(sat(dot(H0, Na)), aD) * V_Smith(NoVa, NoLa, aD) * F_Schlick(vec3f(0.035), sat(dot(Vd, H0))) * NoLa;
    if (dist < 60.0 && fil < 0.98) { let hn = max(dot(H0, N0), 0.05); sA *= mix(1.0, glint(P, vec2f(dot(H0, Td), dot(H0, Ts)) / hn, dist, max(sq(rD * rD) * 0.5 + sv, 0.004)), 0.60 * (1.0 - smoothstep(18.0, 60.0, dist)) * smoothstep(2.0, 5.0, dist) * (1.0 - gr) * (1.0 - 0.6 * paint) * (1.0 - 0.9 * slu)); }
    col += frame.sunColor * sh * min(sF * fil + sA * (1.0 - fil) * mix(0.45, 1.0, damp), vec3f(45.0)); }
  var o: Out; o.color = vec4f(min(apply_fog(col, v.rel), vec3f(900.0)), 1.0); if (al < 0.995) { o.color = vec4f(mix(textureLoad(sceneC, vec2i(px), 0).rgb, o.color.rgb, al), 1.0); }
  // a mirror image moves like the thing mirrored, not like the asphalt: where it makes up most of the light, the smoothing over time follows the image
  let isMir = al > 0.9 && pressed < 0.4 && gr < 0.5 && churn < 0.2 && luma(mir) > 0.55 * luma(col); let q = select(v.rel, v.rel - Vd * hitD, isMir); o.vel = velocity_of(q, q + frame.camDelta);
  return o;
}
// the road in the faces of the belt: a hundred pixels wide, seen from the side or far away
@fragment fn fsLite(v: V) -> Out { let up = vec3f(0.0, 1.0, 0.0); let N = normalize(up - vec3f(v.t.x, 0.0, v.t.y) * v.slope.x - vec3f(v.t.z, 0.0, v.t.w) * v.slope.y); let Vd = normalize(-v.rel); let R = reflect(-Vd, N); let F = 0.02 + 0.98 * pow(1.0 - sat(dot(N, Vd)), 5.0);
  let c = vec3f(0.046, 0.045, 0.045) * (env_diffuse(N) + frame.sunColor * sun_shadow_at(v.rel, N, v.p.xy) * sat(dot(N, frame.sunDir)) / PI) + env_specular(vec3f(R.x, max(R.y, 0.01), R.z), 0.30) * F * 0.75 * frame.wet; var o: Out; o.color = vec4f(c, 1.0); o.vel = vec2f(0.0); return o; }
`;
// the ray through the picture and the soft picture round its hit, for other water (wgsl/water.js); needs sceneC, sceneZ and tiles
export const MARCH_WGSL = ROAD.slice(ROAD.indexOf('struct Hit'), ROAD.indexOf('fn rings('));
/* Nearest (r) and farthest (g) depth in squares of 8, 16, 32 and 64 pixels, all in one dispatch. Things closer than 1.6 m are our own car: a ray from the road never meets them. */
const TILES = /* wgsl */`
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var s: sampler;
@group(0) @binding(2) var<storage, read_write> o: array<vec2f>;
var<workgroup> m: array<vec2f, 64>;
fn four(i: u32, d: u32) -> vec2f { let a = m[i]; let b = m[i + d]; let c = m[i + 8u * d]; let e = m[i + 9u * d]; return vec2f(max(max(a.x, b.x), max(c.x, e.x)), min(min(a.y, b.y), min(c.y, e.y))); }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) i: u32) {
  let n = (textureDimensions(z) + 63u) / 64u; let nn = n.x * n.y; let id = 1.0 / vec2f(textureDimensions(z)); let b = vec2f(g.xy * 64u + l.xy * 8u); var hi = 0.0; var lo = 9.0;
  for (var k = 0u; k < 16u; k++) { let v = textureGather(z, s, (b + vec2f(f32(k & 3u), f32(k >> 2u)) * 2.0 + 1.0) * id); let q = select(v, vec4f(0.0), v > vec4f(0.03125)); hi = max(hi, max(max(q.x, q.y), max(q.z, q.w))); lo = min(lo, min(min(v.x, v.y), min(v.z, v.w))); }
  m[i] = vec2f(hi, lo); o[(g.y * 8u + l.y) * n.x * 8u + g.x * 8u + l.x] = m[i]; workgroupBarrier();
  if (all((l.xy & vec2u(1u)) == vec2u(0u))) { let r = four(i, 1u); o[nn * 64u + (g.y * 4u + l.y / 2u) * n.x * 4u + g.x * 4u + l.x / 2u] = r; m[i] = r; } workgroupBarrier();
  if (all((l.xy & vec2u(3u)) == vec2u(0u))) { let r = four(i, 2u); o[nn * 80u + (g.y * 2u + l.y / 4u) * n.x * 2u + g.x * 2u + l.x / 4u] = r; m[i] = r; } workgroupBarrier();
  if (i == 0u) { o[nn * 84u + g.y * n.x + g.x] = four(0u, 4u); } }
`;

export default class RoadSurface {
  constructor(ctx) { this.ctx = ctx; }
  async init(game) {
    const c = this.ctx, d = c.device, G = GPUTextureUsage, B = GPUBufferUsage; this.game = game; const road = this.rd = game.road;
    // --- centre line of the whole loop
    const nr = this.nr = 192 * Math.max(2, Math.round(road.length / 96)); this.ds = road.length / nr; const rb = new ArrayBuffer(nr * 48), f = new Float32Array(rb), u = new Uint32Array(rb), n = new Int32Array(rb); this.X = new Float64Array(nr); this.Y = new Float64Array(nr); this.Z = new Float64Array(nr); this.R = f; const o = {}; let bi = 0, bm = 0;
    for (let i = 0; i < nr; i++) { road.sample(i * this.ds, o); const k = i * 12; this.X[i] = wrap(o.x); this.Y[i] = o.y; this.Z[i] = wrap(o.z); u[k] = Math.floor(this.X[i] * FX) >>> 0; n[k + 1] = Math.round(o.y * FX); u[k + 2] = Math.floor(this.Z[i] * FX) >>> 0; f[k + 3] = o.curvature || 0; f[k + 4] = o.rx; f[k + 5] = o.rz; f[k + 6] = Math.tan(o.bank || 0); f[k + 7] = o.grade || 0; f[k + 8] = o.wl || 3.6; f[k + 9] = o.wr || 3.6;  if (Math.abs(o.bank || 0) > bm) { bm = Math.abs(o.bank); bi = i; } }
    if (bm > .01) { const s = bi * this.ds, a = road.surface(s, -1.5, {}).y - road.surface(s, 1.5, {}).y; if (a * f[bi * 12 + 6] < 0) for (let i = 0; i < nr; i++) f[i * 12 + 6] *= -1; } // plane follows the surface whatever the sign convention
    this.#snow(f, u); for (let i = 0; i < nr; i++) { let b = 0; for (const q of [-80, -40, 0, 40, 80]) b = Math.max(b, Math.abs(f[((i + q + nr) % nr) * 12 + 3])); u[i * 12 + 11] |= (b > .0052 ? 127 : 129) << 24; } this.rowBuf = c.buffer(new Uint8Array(rb), B.STORAGE, 'roadRows'); this.lines = [LINE, LINE_W, .12, .055];
    this.segs = new Uint32Array(8192); this.segBuf = c.buffer(this.segs, B.STORAGE, 'roadSegs'); this.ub = new ArrayBuffer(64); this.uF = new Float32Array(this.ub); this.uI = new Int32Array(this.ub); this.uU = new Uint32Array(this.ub); this.uni = c.buffer(64, B.UNIFORM, 'roadU');
    this.map = c.texture({ label: 'roadMap', size: [MW, MH], format: 'rgba16float' }); this.mapRow = new Uint16Array(MW * 4 * 64);
    this.trk = c.texture({ label: 'tracks', size: [TW, TH], format: 'rgba8unorm' }); this.trkData = new Uint8Array(TW * TH * 4); this.trkInfo = new Float32Array(TH * 2).fill(-1); this.trkBuf = c.buffer(this.trkInfo, B.STORAGE, 'trackRows'); this.last = [null, null, null, null];
    // index lists: full cross-section and a light one for the distance
    const idx = cols => { const a = []; for (let i = 0; i < cols.length - 1; i++) { const p = cols[i], q = cols[i + 1]; a.push(p, q, p + COLS, q, q + COLS, p + COLS); } return new Uint16Array(a); }; const full = idx([...Array(COLS).keys()]), lite = idx([0, 4, 8, 12, 15, 16, 19, 23, 27, 31].map(k => k + CO));
    this.i0 = c.buffer(full, B.INDEX); this.i1 = c.buffer(lite, B.INDEX); this.c0 = full.length; this.c1 = lite.length;
    // --- textures
    const gen = async (size, ...entries) => { const t = d.createTexture({ label: entries[0], size: [size, size, entries.length], format: 'rgba8unorm', mipLevelCount: Math.log2(size) + 1, usage: G.TEXTURE_BINDING | G.STORAGE_BINDING | G.RENDER_ATTACHMENT }); this.gl ??= c.layout([{ binding: 0, visibility: 4, storageTexture: { format: 'rgba8unorm' } }]); this.gm ??= c.shader('roadGen', GEN, false); const P = await Promise.all(entries.map(n => c.computePipeline('roadGen', this.gm, [this.gl], n, undefined, false))); const e = d.createCommandEncoder(), q = e.beginComputePass(); P.forEach((p, i) => { q.setPipeline(p); q.setBindGroup(0, c.group(this.gl, [t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1, mipLevelCount: 1 })])); q.dispatchWorkgroups(size / 8, size / 8); }); q.end(); c.genMips(e, t); await c.turn(() => c.queue.submit([e.finish()])); return t; };
    const [detail, strips, ...T] = await Promise.all([gen(1024, 'detail', 'slush', 'ripple'), this.#strips(), ...['asphalt_c', 'asphalt_h'].map(k => c.tex(k, { once: true }))]);
    c.shared.ripple = detail.createView({ dimension: '2d', baseArrayLayer: 2, arrayLayerCount: 1 });
    const pack = async (label, src, expr) => { const w = src[0].width, t = d.createTexture({ label, size: [w, w], format: 'rgba8unorm', mipLevelCount: Math.floor(Math.log2(w)) + 1, usage: G.TEXTURE_BINDING | G.RENDER_ATTACHMENT }); const m = c.shader(label, `@group(0)@binding(0)var a:texture_2d<f32>;@group(0)@binding(1)var n:texture_2d<f32>;@group(0)@binding(2)var m:texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);}
fn hh(q:vec2i)->f32{let s=vec2i(textureDimensions(n));return textureLoad(n,(q+s)%s,0).r;}
fn asph(q:vec2i)->vec2f{let k=3.6*f32(textureDimensions(n).x)/3000.;let g=vec2f(hh(q-vec2i(1,0))-hh(q+vec2i(1,0)),hh(q+vec2i(0,1))-hh(q-vec2i(0,1)))*k;return clamp(g/2.4+.5,vec2f(0.),vec2f(1.));} // height range 3.6 mm, tile 1.5 m
@fragment fn fs(@builtin(position)p:vec4f)->@location(0)vec4f{let q=vec2u(p.xy);let C=textureLoad(a,q%textureDimensions(a),0).r;let N=textureLoad(n,q%textureDimensions(n),0);let M=textureLoad(m,q%textureDimensions(m),0);return ${expr};}`, false); const p = await d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: 'rgba8unorm' }] } }), e = d.createCommandEncoder(), r = e.beginRenderPass({ colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] }); r.setPipeline(p); r.setBindGroup(0, c.group(p.getBindGroupLayout(0), src.map(x => x.createView()))); r.draw(3); r.end(); c.genMips(e, t); await c.turn(() => c.queue.submit([e.finish()])); return t; };
    const S = [await pack('asphaltA', [T[0], T[1], T[1]], 'vec4f(C*C,N.r,asph(vec2i(q)))')];
    const VF = 3, tx = b => ({ binding: b, visibility: 2, texture: {} }), tl = b => ({ binding: b, visibility: 2, texture: { viewDimension: '2d-array' } });
    this.l1 = c.layout([{ binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: VF, buffer: { type: 'read-only-storage' } }, { binding: 3, visibility: VF, texture: {} }, tx(4), { binding: 5, visibility: VF, buffer: { type: 'read-only-storage' } }, { binding: 6, visibility: 2, buffer: { type: 'read-only-storage' } }, { binding: 7, visibility: 2, buffer: { type: 'read-only-storage' } }], 'road1');
    this.l2 = c.layout([tx(0), tl(2), tl(3), { binding: 4, visibility: 2, sampler: {} }], 'road2'); this.l3 = c.layout([tx(0), { binding: 1, visibility: 2, texture: { sampleType: 'depth' } }, { binding: 2, visibility: 2, buffer: { type: 'read-only-storage' } }, tx(3)], 'road3'); this.probe = Probe.shared(c); this.noTiles = { buffer: c.buffer(16, B.STORAGE) }; // (a buffer: the road already uses all 16 textures that every machine has)
    this.g1 = c.group(this.l1, [{ buffer: this.uni }, { buffer: this.rowBuf }, { buffer: this.segBuf }, this.map.createView(), this.trk.createView(), { buffer: this.trkBuf }, { buffer: c.buffer(Uint8Array.from(atob(blue), k => k.charCodeAt(0)), B.STORAGE, 'blue') }, edgeGPU(c, road)]); { const v = t => t.createView({ dimension: '2d-array' }); this.g2 = d.createBindGroup({ layout: this.l2, entries: [[0, S[0].createView()], [2, v(detail)], [3, v(strips)], [4, d.createSampler({ addressModeU: 'mirror-repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 })]].map(([binding, resource]) => ({ binding, resource })) }); }
    this.P = await c.pipeline({ label: 'road', kind: 'ext', cull: 'none', groups: [this.l1, this.l2, this.l3], module: this.mod = c.shader('road', ROAD.replace('/*PROBE*/', PROBE_WGSL)) });
    this.PL = await c.pipeline({ label: 'road lite', kind: 'ext', cull: 'none', groups: [this.l1], module: this.mod, fs: 'fsLite' });
    this.lt = c.layout([{ binding: 0, visibility: 4, texture: { sampleType: 'depth' } }, { binding: 1, visibility: 4, sampler: { type: 'non-filtering' } }, { binding: 2, visibility: 4, buffer: { type: 'storage' } }], 'tiles'); this.PT = await c.computePipeline('road tiles', TILES, [this.lt], 'main', undefined, false);
    this.lo = 0; this.hi = -1; this.U = null;
  }
  /* Between the landscape and the road, in the main command buffer: what the reflected rays need to leap. */
  roadTiles(enc) { const c = this.ctx; if (!this.PT) return; const x = Math.ceil(c.w / 64), y = Math.ceil(c.h / 64); if (this.tgen !== c.rtGen) { this.tgen = c.rtGen; this.tt?.destroy(); this.tt = c.buffer(x * y * 85 * 8, GPUBufferUsage.STORAGE, 'road tiles'); this.tv = { buffer: this.tt }; this.gt = c.group(this.lt, [c.rtv.depthCopy, this.sN ||= c.device.createSampler({}), this.tv]); this.gen = null; }
    const p = enc.beginComputePass({ label: 'road tiles', ...c.time('road') }); p.setPipeline(this.PT); p.setBindGroup(0, this.gt); p.dispatchWorkgroups(x, y); p.end(); }
  /* What lies on the road in the snow, one value for every row: how much (with stretches of ten metres that are nearly clear), where the traffic has run, and where cars that drift have wiped it off. */
  #snow(f, u) { const n = this.nr, ds = this.ds, sb = v => Math.round(clamp(v, -1, 1) * 127) & 255, sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }; const H = (i, k) => { let h = Math.imul(i, 0x9E3779B1) ^ Math.imul(k, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }, N = (x, k) => { const i = Math.floor(x), t = x - i, q = t * t * (3 - 2 * t); return H(i, k) * (1 - q) + H(i + 1, k) * q; };
    const bend = i => { let c = 0; for (let j = -12; j <= 12; j += 3) c += f[((i + j + n) % n) * 12 + 3]; return c / 9; };
    for (let i = 0; i < n; i++) { const s = i * ds, k = i * 12, on = snowAt(s); f[k + 10] = 0; u[k + 11] = 0; if (on < .004) continue; const c = bend(i), a = .50 * N(s / 41, 1) + .32 * N(s / 14.7, 2) + .18 * N(s / 5.3, 3);
f[k + 10] = sst(0, .66, on) * (.80 + .20 * sst(.30, .60, a)) * (1 - .45 * sst(.64, .80, N(s / 15, 6))); // a gap of ten metres here and there; to the ends it runs out over a hundred metres
      const wipe = Math.sign(c) /* the outside of the bend: + in a left turn */ * sst(.0045, .0125, Math.abs(c)) * (.55 + .45 * N(s / 23, 4)), cut = clamp(-c * 26, -.30, .30), w = (q, m) => (N(s / 47, m) - .5) * .34 + (N(s / 13, m + 1) - .5) * .16 + q; // in bends everybody runs a little to the inside
      u[k + 11] = (sb(w(cut, 10) / .6) | sb(w(cut, 20) / .6) << 8 | sb(wipe) << 16) >>> 0; } }
  /* The photographs of the edge (assets/tex/edge_c.webp and edge_m.webp, all strips side by side; tools/geo/edge.py): one layer of colour and height, one of slopes, bare asphalt and mattness for each. */
  async #strips() { const c = this.ctx, d = c.device, U = GPUTextureUsage, W = 512, H = 2048, n = STRIPS.length, [A, M] = await Promise.all(['edge_c', 'edge_m'].map(k => c.tex(k, { once: true, mips: false }))), t = d.createTexture({ label: 'edge strips', size: [W, H, n * 2], format: 'rgba8unorm', mipLevelCount: 10, usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT }); if (A.width < W * n || M.width < W * n) return t;
    const m = c.shader('strips', `@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var m: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) k: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { return V(vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1., 0., 1.), k); }
fn h(q: vec2i, k: i32) -> f32 { return textureLoad(m, vec2i(clamp(q.x, 0, ${W - 1}) + k * ${W}, (q.y + ${H}) % ${H}), 0).r; }
@fragment fn fs(v: V) -> @location(0) vec4f { let q = vec2i(v.p.xy); let k = i32(v.k / 2u); let o = vec2i(q.x + k * ${W}, q.y); let e = textureLoad(m, o, 0); if ((v.k & 1u) == 0u) { return vec4f(textureLoad(a, o, 0).rgb, e.r); }
  let g = vec2f(h(q - vec2i(1, 0), k) - h(q + vec2i(1, 0), k), h(q - vec2i(0, 1), k) - h(q + vec2i(0, 1), k)) * 3.1; /* 45 mm of height, 3.8 mm a pixel, half of it: the stones are worn */ return vec4f(clamp(g * .8 / 2.4 + .5, vec2f(0.), vec2f(1.)), e.gb); }`, false), p = await d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: 'rgba8unorm' }] } }), e = d.createCommandEncoder(), g = c.group(p.getBindGroupLayout(0), [A.createView(), M.createView()]);
    for (let k = 0; k < n * 2; k++) { const r = e.beginRenderPass({ colorAttachments: [{ view: t.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] }); r.setPipeline(p); r.setBindGroup(0, g); r.draw(3, 1, 0, k); r.end(); } c.genMips(e, t); await c.turn(() => c.queue.submit([e.finish()])); return t; }
  // unwrapped row of the car: grows over laps, always positive
  #row(s) { const r = s / this.ds, n = this.nr; if (this.U === null) return this.U = r + n * 4; let dl = (r - this.U) % n; if (dl > n / 2) dl -= n; if (dl < -n / 2) dl += n; return this.U += dl; }
  #fill(a, b) { // surface rows a..b (unwrapped, b exclusive) into the ring texture
    const n = this.nr, R = this.R, o = this.so ||= {}, surf = this.rd; for (let i = a; i < b;) { const t = i & (MH - 1), cnt = Math.min(64, b - i, MH - t), D = this.mapRow; let w = 0;
      for (let k = 0; k < cnt; k++) { const r = (i + k) % n, q = r * 12, s = r * this.ds, wl = R[q + 8], wr = R[q + 9], tb = R[q + 6], y = this.Y[r], bank = R[q + 10] > 0 ? .045 * Math.min(1, R[q + 10] * 1.3) * (.55 + .45 * Math.sin(s * .9 + 2 * Math.sin(s * .37)) * Math.cos(s * .23)) : 0 /* the low bank of slush at the edge */; for (let j = 0; j < MW; j++) { const d = -wl + (wl + wr) * j / (MW - 1), e = clamp(d, -wl + .004, wr - .004); surf.surface(s, e, o); D[w++] = half(o.y - y + tb * e + bank * (j === 0 || j === MW - 1 ? .5 : j === 1 || j === MW - 2 ? 1 : j === 2 || j === MW - 3 ? .25 : 0)); D[w++] = half(o.water || 0); D[w++] = o.kind === 'gravel' ? 0x3c00 : 0; D[w++] = half(o.rough || 0); } }
      this.ctx.queue.writeTexture({ texture: this.map, origin: [0, t] }, D, { bytesPerRow: MW * 8 }, [MW, cnt]); i += cnt; } }
  #stream(row, jump) { const a = row - 300, b = row + 1720; if (jump || this.hi < a || this.lo > b) { this.lo = row - 60; this.hi = this.lo - 1; this.#fill(this.lo, this.lo + 960); this.hi = this.lo + 959; }
    if (this.lo < a) this.lo = a; if (this.hi > b) this.hi = b; const t0 = performance.now(), lim = this.first ? 1e9 : this.hi - row < 500 ? 1.2 : .7 * (this.game.slice ?? 1); this.first = false; // less than a millisecond per frame, nearest first
    while (performance.now() - t0 < lim && (this.hi < b || this.lo > a)) { if (this.hi < b && (this.hi - row < 700 || this.lo <= a)) { const e = Math.min(this.hi + 9, b + 1); this.#fill(this.hi + 1, e); this.hi = e - 1; } else if (this.lo > a) { const e = Math.max(this.lo - 8, a); this.#fill(e, this.lo); this.lo = e; } else break; } }
  /* tyre marks: rows of 12.5 cm, each remembers its own row number and time */
  #tracks(S, now, cut) { const q = this.ctx.queue, D = this.trkData, I = this.trkInfo, n = this.nr, tr = n * TPR, dirty = new Set(); const rowOf = s => { let r = s / this.ds, dl = (r - this.U) % n; if (dl > n / 2) dl -= n; if (dl < -n / 2) dl += n; return (this.U + dl) * TPR; };
    for (let w = 0; w < 4; w++) { const W = S.wheels?.[w]; if (!W) continue; let x = W.cx, z = W.cz; if (x === undefined || (!x && !z)) { const cy = Math.cos(S.yaw), sy = Math.sin(S.yaw); x = S.x + W.x * cy + W.z * sy; z = S.z - W.x * sy + W.z * cy; }
      const p = this.rd.project(wrap(x), wrap(z), S.s), r = rowOf(p.s), d = p.d, L = this.last[w]; this.last[w] = [r, d]; if (cut || !L || Math.abs(r - L[0]) > 40 || !(W.load > 60) || (W.kind !== 'asphalt' && W.kind !== 'paint')) continue; const dr = r - L[0], dd = d - L[1], steps = Math.ceil(Math.max(Math.abs(dr) * 1.5, Math.abs(dd) / .03)); if (!steps) continue; if (Math.hypot(dr * this.ds / TPR, dd) < .004) { this.last[w] = L; continue; }
      const wet = clamp(W.water || 0, 0, 3), slide = clamp((Math.abs(W.slipSpeed || 0) - 1.2) / 6, 0, 1), sa = Math.abs(Math.sin(W.slipAngle || 0)), hw = (.118 + .10 * sa) , press = 255 * clamp(.35 + wet * .6 + slide * .3, 0, 1) * (1 - .8 * (W.hydro || 0)), rub = 255 * slide * clamp(1.15 - wet * .55, .08, 1) * clamp((W.load || 0) / 4500, .2, 1.2) * .75, ch = 255 * clamp(wet * .35 * Math.min(1, S.speed / 14) + slide * wet * .5, 0, 1), hp = Math.max(ch * .8, 180 * Math.min(1, this.R[(Math.floor(r / TPR) % n + n) % n * 12 + 10])) /* slush is pushed aside and stays there */;
      for (let i = 1; i <= steps; i++) { const y = L[0] + dr * i / steps, c = L[1] + dd * i / steps, ry = Math.floor(y), k = ((ry % TH) + TH) % TH; if (I[k * 2] !== ry) { D.fill(0, k * TW * 4, (k + 1) * TW * 4); I[k * 2] = ry; I[k * 2 + 1] = now; } else if (now - I[k * 2 + 1] > .25) { const g = Math.exp(-(now - I[k * 2 + 1]) / 7), a = k * TW * 4; for (let j = 0; j < TW * 4; j += 4) { D[a + j] *= g; D[a + j + 2] = 0; D[a + j + 3] = 0; } I[k * 2 + 1] = now; } dirty.add(k);
        const f = (c / TD + .5) * TW - .5, h = hw / TD * TW, j0 = Math.max(0, Math.floor(f - h - 3)), j1 = Math.min(TW - 1, Math.ceil(f + h + 3)); for (let j = j0; j <= j1; j++) { const e = Math.abs(j - f) - h, a = (k * TW + j) * 4, m = clamp(.5 - e, 0, 1), rg = Math.exp(-sqr((e - 1) / .9)); if (m > 0) { D[a] = Math.max(D[a], m * press); D[a + 1] = Math.min(255, D[a + 1] + (m * rub - D[a + 1]) * (m * rub > D[a + 1] ? .8 : 0)); D[a + 2] = Math.max(D[a + 2], m * ch); D[a + 3] *= 1 - m; } if (rg > .05) D[a + 3] = Math.max(D[a + 3], rg * hp); } } }
    if (!dirty.size) return; const k = [...dirty].sort((a, b) => a - b); for (let i = 0; i < k.length;) { let j = i; while (j + 1 < k.length && k[j + 1] === k[j] + 1) j++; q.writeTexture({ texture: this.trk, origin: [0, k[i]] }, D, { offset: k[i] * TW * 4, bytesPerRow: TW * 4 }, [TW, k[j] - k[i] + 1]); q.writeBuffer(this.trkBuf, k[i] * 8, I, k[i] * 2, (k[j] - k[i] + 1) * 2); i = j + 1; } }
  update(dt, game) { const S = game.state, q = this.ctx.queue; if (!S) return; const prev = this.U, car = this.#row(S.s || 0), jump = prev === null || Math.abs(car - prev) > 120, row = Math.floor(car); if (prev === null) this.first = false; this.#stream(row, jump); if (jump) this.last = [null, null, null, null]; this.#tracks(S, game.time % 4096, jump); this.view(game); }
  // true when nothing of a 256 m block of road can pass the test in view(): block = 512 rows inside a sphere
  #hidden(b, cam, F, cosA) { const B = (this.blocks ||= (() => { const o = []; for (let a = 0; a < this.nr; a += 512) { const m = Math.min(a + 256, this.nr - 1), c = [this.X[m], this.Y[m], this.Z[m]]; let r = 0; for (let i = a; i < Math.min(a + 512, this.nr); i += 8) r = Math.max(r, Math.hypot(wrapDelta(this.X[i] - c[0]), this.Y[i] - c[1], wrapDelta(this.Z[i] - c[2]))); o.push([...c, r]); } return o; })())[b];
    const x = wrapDelta(B[0] - cam[0]), y = B[1] - cam[1], z = wrapDelta(B[2] - cam[2]), r = B[3]; if (Math.abs(x) + r > 4095 || Math.abs(z) + r > 4095) return false; const l = Math.sqrt(x * x + y * y + z * z); return l > 24 + r && x * F[0] + y * F[1] + z * F[2] + 10 + r * (1 + cosA) < cosA * l; }
  // what a camera sees; also called for the mirrors
  view(game) { const S = game.state, q = this.ctx.queue; if (!S) return; const row = Math.floor(this.#row(S.s || 0));
    // --- visible segments: 0.5 m, 2 m, 4 m long; the last list covers the whole loop
    const cam = game.camWorld, F = game.camFwd, s = this.segs, n = this.nr; let k = 0; const cosA = Math.cos(Math.min(1.5, Math.atan(Math.hypot(Math.tan(game.camera.hfov / 2), .62)) + .06)); const see = (r, m) => { r %= n; const x = wrapDelta(this.X[r] - cam[0]), y = this.Y[r] - cam[1], z = wrapDelta(this.Z[r] - cam[2]), l = Math.sqrt(x * x + y * y + z * z); return Math.abs(x) < 4070 && Math.abs(z) < 4070 && (l < 24 || (x * F[0] + y * F[1] + z * F[2]) + m > cosA * l); };
    const a = (row - 44) & ~7, b = a + 192, e = b + 640, z = a - 320; for (let r = a; r < b; r++) if (see(r, 6)) s[k++] = r | 1 << 24; for (let r = b; r < e; r += 4) if (see(r, 6)) s[k++] = r | 4 << 24; for (let r = z; r < a; r += 4) if (see(r, 6)) s[k++] = r | 4 << 24; this.n0 = k; for (let r = e; r < z + n;) { const j = r % n, b = j >> 9, end = Math.min(r + 512 - (j & 511), r + n - j, z + n); if (this.#hidden(b, cam, F, cosA)) { r = end; continue; } for (; r < end; r += 8) if (k < 8192 && see(r, 10)) s[k++] = r | 8 << 24; } this.n1 = k - this.n0; q.writeBuffer(this.segBuf, 0, s, 0, k);
    const u = this.uU, f = this.uF; u[0] = Math.floor(wrap(cam[0]) * FX) >>> 0; this.uI[1] = Math.round(cam[1] * FX); u[2] = Math.floor(wrap(cam[2]) * FX) >>> 0; u[3] = n; this.uI[4] = this.lo; this.uI[5] = this.hi; f[6] = game.time % 4096; f[7] = clamp(game.wet ?? .7, 0, 1) * (game.wx?.fall ?? 1); f.set(this.lines, 8); f.set([.05, .11, .04, .16], 12); q.writeBuffer(this.uni, 0, this.ub); }
  // the few hundred metres of road that the faces of the belt can show, in long pieces
  viewLite(game) { const S = game.state, cam = game.camWorld, F = game.camFwd, s = this.segs, n = this.nr, q = this.ctx.queue; if (!S) return; const row = Math.floor(this.#row(S.s || 0)); let k = 0; for (let r = ((row - 320) & ~7), e = r + 640; r < e; r += 8) { const j = r % n, x = wrapDelta(this.X[j] - cam[0]), z = wrapDelta(this.Z[j] - cam[2]), l = Math.hypot(x, z); if (l < 16 || x * F[0] + z * F[2] > .6 * l) s[k++] = r | (Math.abs(r - row) < 32 ? 4 : 8) << 24, Math.abs(r - row) < 32 && (s[k++] = (r + 4) | 4 << 24); }
    this.nL = k; q.writeBuffer(this.segBuf, 0, s, 0, k); const u = this.uU, f = this.uF; u[0] = Math.floor(wrap(cam[0]) * FX) >>> 0; this.uI[1] = Math.round(cam[1] * FX); u[2] = Math.floor(wrap(cam[2]) * FX) >>> 0; u[3] = n; this.uI[4] = this.lo; this.uI[5] = this.hi; f.set(this.lines, 8); q.writeBuffer(this.uni, 0, this.ub); }
  roadLite(p) { if (!this.nL || !this.PL) return; p.setPipeline(this.PL); p.setBindGroup(1, this.g1); p.setIndexBuffer(this.i1, 'uint16'); p.drawIndexed(this.c1, this.nL); }
  road(p) { const c = this.ctx; if (!this.n0) return; if (this.gen !== c.rtGen) { this.gen = c.rtGen; this.g3 = c.group(this.l3, [c.rtv.copy, c.rtv.depthCopy, this.tgen === c.rtGen ? this.tv : this.noTiles, this.probe.view]); } p.setPipeline(this.P); p.setBindGroup(1, this.g1); p.setBindGroup(2, this.g2); p.setBindGroup(3, this.g3); p.setIndexBuffer(this.i0, 'uint16'); p.drawIndexed(this.c0, this.n0); if (this.n1) { p.setIndexBuffer(this.i1, 'uint16'); p.drawIndexed(this.c1, this.n1, 0, 0, this.n0); } }
}
const sqr = x => x * x;
// 64x64 blue noise (void and cluster), two independent channels packed as 2x16 unorm
function blueNoise() { const N = 64, M = N * N, out = new Uint32Array(M), G = new Float32Array(M); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = Math.min(x, N - x), b = Math.min(y, N - y); G[y * N + x] = Math.exp(-(a * a + b * b) / 4.2); }
  let seed = 7; const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let c = 0; c < 2; c++) { const E = new Float32Array(M), on = new Uint8Array(M); for (let i = 0; i < M; i++) E[i] = rnd() * 1e-3; const add = (p, s) => { const px = p % N, py = p / N | 0; for (let y = 0; y < N; y++) { const g = ((y - py) & 63) * N, r = y * N; for (let x = 0; x < N; x++) E[r + x] += s * G[g + ((x - px) & 63)]; } }; const ext = (v, s) => { let b = -1, m = 1e9; for (let i = 0; i < M; i++) if (on[i] === v && s * E[i] < m) { m = s * E[i]; b = i; } return b; };
    const n0 = 400; for (let i = 0; i < n0;) { const p = rnd() * M | 0; if (!on[p]) { on[p] = 1; add(p, 1); i++; } } for (let k = 0; k < 600; k++) { const a = ext(1, -1); on[a] = 0; add(a, -1); const b = ext(0, 1); on[b] = 1; add(b, 1); if (a === b) break; }
    const on0 = on.slice(), E0 = E.slice(), rank = new Uint16Array(M); for (let k = n0 - 1; k >= 0; k--) { const a = ext(1, -1); on[a] = 0; add(a, -1); rank[a] = k; } on.set(on0); E.set(E0); for (let k = n0; k < M; k++) { const b = ext(0, 1); on[b] = 1; add(b, 1); rank[b] = k; }
    for (let i = 0; i < M; i++) out[i] |= rank[i] * 16 << (c * 16); } return out; }
