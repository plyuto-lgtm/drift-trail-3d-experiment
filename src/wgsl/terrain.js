import { FORM_WGSL } from '../slope.js';
// Landscape shaders. group(1) = ground maps (layout from terrain.js), group(2) = road buffer.
import { BOG_WGSL } from '../bog.js';
export const PACK_WGSL = /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: V; o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }
@group(0) @binding(0) var tA: texture_2d<f32>; @group(0) @binding(1) var tB: texture_2d<f32>; @group(0) @binding(2) var tC: texture_2d<f32>; @group(0) @binding(3) var smp: sampler;
struct O2 { @location(0) a: vec4f, @location(1) n: vec4f };
@fragment fn layer(v: V) -> O2 { let m = textureSampleLevel(tC, smp, v.uv, 0.0); let n = textureSampleLevel(tB, smp, v.uv, 0.0); return O2(vec4f(textureSampleLevel(tA, smp, v.uv, 0.0).rgb, m.r), vec4f(n.xy, m.g, m.b)); }
@fragment fn copy(v: V) -> @location(0) vec4f { return textureSampleLevel(tA, smp, v.uv, 0.0); }
@fragment fn shadowH(v: V) -> @location(0) vec4f { let a = textureLoad(tA, vec2i(v.p.xy), 0); let p = textureLoad(tB, vec2i(v.p.xy), 0).g; return vec4f((a.r * 65280.0 + a.g * 255.0) / 65535.0 * 2060.0 - 340.0, p * p * 32.0, 0.0, 1.0); }
// spruce crowns seen from above, 22 x 22 trees per 128 m tile: slope xy, height, tree id
fn ch2(a: vec2i, k: u32) -> f32 { let q = vec2u((a % 22 + 22) % 22); var h = (q.x * 0x9E3779B1u) ^ (q.y * 0x85EBCA77u) ^ (k * 0xC2B2AE3Du); h ^= h >> 15u; h *= 0x2C1B3C6Du; h ^= h >> 12u; h *= 0x297A2D39u; h ^= h >> 15u; return f32(h & 0xffffu) / 65535.0; }
fn crown(p: vec2f) -> vec2f { let c = vec2i(floor(p)); var b = vec2f(0.0, 0.5); for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let q = c + vec2i(i, j); let o = vec2f(q) + 0.10 + 0.80 * vec2f(ch2(q, 1u), ch2(q, 2u)) - p; let id = ch2(q, 3u); if (ch2(q, 4u) < 0.10) { continue; } let R = 0.42 + 0.34 * id; let a = atan2(o.y, o.x); let r = length(o) / (R * (1.0 + 0.16 * sin(a * 5.0 + id * 40.0) + 0.09 * sin(a * 11.0 + id * 90.0))); let h = (0.50 + 0.50 * ch2(q, 5u)) * (1.0 - pow(r, 0.85)); if (h > b.x) { b = vec2f(h, id); } } } return b; }
@fragment fn canopy(v: V) -> @location(0) vec4f { let k = 22.0 / 1024.0; let p = v.p.xy * k; let c = crown(p); let dx = crown(p + vec2f(k, 0.0)).x - crown(p - vec2f(k, 0.0)).x; let dz = crown(p + vec2f(0.0, k)).x - crown(p - vec2f(0.0, k)).x; return vec4f(clamp(vec2f(dx, dz) * 4.4, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, c.x, c.y); }
// once at the start: the masks as they are, and in their free channel what follows the slope. A.a streaks one to three cells wide along the way water and stones take (noise smeared up and down the slope), B.a how much rock stands above, fading over 110 m: rubble comes from there
fn wh(p: vec2f, k: f32) -> f32 { let q = vec2u(vec2i(floor(p * k)) & vec2i(i32(2048.0 * k) - 1)); var h = (q.x * 0x9E3779B1u) ^ (q.y * 0x85EBCA77u) ^ (u32(k * 8.0) * 0xC2B2AE3Du); h ^= h >> 15u; h *= 0x2C1B3C6Du; h ^= h >> 12u; h *= 0x297A2D39u; h ^= h >> 15u; return f32(h >> 8u) / 16777216.0; }
fn wh2(u: vec2f) -> f32 { let p = u * 2048.0; let q = p * 0.25; let i = floor(q); let f = q - i; return wh(p, 1.0) * 0.42 + 0.58 * mix(mix(wh(i * 4.0 + 0.5, 0.25), wh(i * 4.0 + vec2f(4.5, 0.5), 0.25), f.x), mix(wh(i * 4.0 + vec2f(0.5, 4.5), 0.25), wh(i * 4.0 + 4.5, 0.25), f.x), f.y); }
@fragment fn rills(v: V) -> O2 { let A = textureLoad(tA, vec2i(v.p.xy), 0); let B = textureLoad(tB, vec2i(v.p.xy), 0); var s = wh2(v.uv); var n = 1.0; var feed = 0.0;
  for (var k = 0; k < 2; k++) { var p = v.uv; for (var i = 1; i <= select(14, 24, k == 1); i++) { let g = textureSampleLevel(tC, smp, p, 1.0).xy; let l = length(g); if (l < 0.03) { break; } p += g / l * (select(-1.15, 1.15, k == 1) / 2048.0); let w = 1.0 - f32(i) / 28.0; s += wh2(p) * w; n += w; if (k == 1) { feed = max(feed, textureSampleLevel(tA, smp, p, 0.0).r * w); } } }
  return O2(vec4f(A.rgb, clamp((s / n - 0.5) * 3.6 + 0.5, 0.0, 1.0)), vec4f(B.rgb, feed)); }
@group(0) @binding(4) var tD: texture_2d<f32>; // green highland, 64 m cells
// r sky visibility, g folds: hollows and ribs of the land from the divergence of the slope at two sizes (gullies dim, crests bright), b kind of land; a green highland; read once per pixel by stretch()
@fragment fn place(v: V) -> @location(0) vec4f { let u = v.uv; let e = vec2f(12.0, 44.0) / 8192.0; let x = vec2f(1.0, 0.0); let y = vec2f(0.0, 1.0); let q = textureSampleLevel(tB, smp, u, 0.0);
  let a = textureSampleLevel(tC, smp, u + x * e.x, 1.0).x - textureSampleLevel(tC, smp, u - x * e.x, 1.0).x + textureSampleLevel(tC, smp, u + y * e.x, 1.0).y - textureSampleLevel(tC, smp, u - y * e.x, 1.0).y;
  let b = textureSampleLevel(tC, smp, u + x * e.y, 3.0).x - textureSampleLevel(tC, smp, u - x * e.y, 3.0).x + textureSampleLevel(tC, smp, u + y * e.y, 3.0).y - textureSampleLevel(tC, smp, u - y * e.y, 3.0).y;
  return vec4f(q.r, clamp(1.0 - 0.95 * a / (0.35 + abs(a)) - 0.80 * b / (0.45 + abs(b)), 0.30, 1.45) / 1.5, q.b, textureSampleLevel(tD, smp, u, 0.0).r); }
@fragment fn grad(v: V) -> @location(0) vec4f { let p = vec2i(v.p.xy); let n = vec2i(textureDimensions(tA)) - 1; let h = vec2f(textureLoad(tA, (p + vec2i(1, 0)) & n, 0).r - textureLoad(tA, (p - vec2i(1, 0)) & n, 0).r, textureLoad(tA, (p + vec2i(0, 1)) & n, 0).r - textureLoad(tA, (p - vec2i(0, 1)) & n, 0).r); return vec4f(h / 8.0, 0.0, 1.0); }
`;
export const groundWGSL = (g = 1) => /* wgsl */`
struct GU { cam: vec4f, k: vec4f, s: vec4f }; // s: start of the route xz, direction to the sun xz; cam: camPos.xz mod 256, level of the lakes, strip range; k: canopy start, canopy end, far material start, far material end
@group(${g}) @binding(0) var<uniform> G: GU;
@group(${g}) @binding(1) var hTex: texture_2d<f32>;      // conformed height, r32float, mips
@group(${g}) @binding(2) var gTex: texture_2d<f32>;      // dh/dx, dh/dz with mips
@group(${g}) @binding(3) var mATex: texture_2d<f32>;     // rock, scree, grass
@group(${g}) @binding(4) var mBTex: texture_2d<f32>;     // forest, snow, wetness
@group(${g}) @binding(5) var rTex: texture_2d<f32>;      // distance to road /63.75 m, corridor coverage /63.75 m, kept free of trees, far from a lake
@group(${g}) @binding(6) var auxTex: texture_2d<f32>;    // sky visibility, folds of the land / 1.5, moor or autumn wood
@group(${g}) @binding(7) var arrA: texture_2d_array<f32>; // albedo + ao: 0 broken rock 1 bedded rock 3 autumn turf 4 gravel 5 spruce floor 6 woolly moss (its normals: layer 9); 25.6 m of open country, colour + height: 2 heath 7 moor (normals: 10) 8 blocks (normals: 11); 9 pebbles of the lakes (normals: 12)
@group(${g}) @binding(8) var arrN: texture_2d_array<f32>; // normal xy, roughness, height; 6 tree crowns (128 m tile): slope xy, height, tree id; 7 rock cutting, 8 earth cutting (24 x 16 m): normal xy, height (3 m range), occlusion; 2 10 11 open country: normal xy, outline of the stones, plants (tools/geo/land.c)
@group(${g}) @binding(9) var stripTex: texture_2d<f32>;  // natural ground across the road relative to the centre line
@group(${g}) @binding(10) var<storage, read> faceBuf: array<vec2f>;
fn hgt(w: vec2f, l: i32) -> f32 { // cubic B-spline, world xz -> height
  let n = 2048 >> u32(l); let c = w / WORLD * f32(n) - 0.5; let i = vec2i(floor(c)); let f = c - floor(c); let m = n - 1; let f2 = f * f; let f3 = f2 * f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0; let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0; let w3 = f3 / 6.0;
  let wx = vec4f(w0.x, w1.x, w2.x, w3.x); let wy = vec4f(w0.y, w1.y, w2.y, w3.y); var r = 0.0;
  for (var j = 0; j < 4; j++) { let y = (i.y + j - 1) & m; let v = vec4f(textureLoad(hTex, vec2i((i.x - 1) & m, y), l).r, textureLoad(hTex, vec2i(i.x & m, y), l).r, textureLoad(hTex, vec2i((i.x + 1) & m, y), l).r, textureLoad(hTex, vec2i((i.x + 2) & m, y), l).r); r += dot(v, wx) * wy[j]; }
  return r;
}
fn hgt_lod(w: vec2f, l: f32) -> f32 { let q = clamp(l, 0.0, 7.0); let i = i32(floor(q)); let f = q - floor(q); let a = hgt(w, i); if (f < 0.001) { return a; } return mix(a, hgt(w, i + 1), f); }
fn hgt_bl(w: vec2f, l: i32) -> f32 { let n = 2048 >> u32(l); let c = w / WORLD * f32(n) - 0.5; let i = vec2i(floor(c)); let f = c - floor(c); let m = n - 1; return mix(mix(textureLoad(hTex, vec2i(i.x & m, i.y & m), l).r, textureLoad(hTex, vec2i((i.x + 1) & m, i.y & m), l).r, f.x), mix(textureLoad(hTex, vec2i(i.x & m, (i.y + 1) & m), l).r, textureLoad(hTex, vec2i((i.x + 1) & m, (i.y + 1) & m), l).r, f.x), f.y); }
fn hgt_far(w: vec2f, l: f32) -> f32 { let q = clamp(l, 0.0, 7.0); let i = i32(floor(q)); return mix(hgt_bl(w, i), hgt_bl(w, i + 1), q - floor(q)); }
fn ground_height(w: vec2f) -> f32 { return hgt(w, 0); }   // world xz (any wrap) -> world y, valid outside the road corridor cuts
`;
export const MATERIAL_WGSL = BOG_WGSL + /* wgsl */`
struct Lay { a: vec4f, n: vec4f };
var<private> gPx: vec2f; // pixel, for dithers
var<private> MOOR: f32; // 0 .. 1: green highland of moss, grass and dark rock
var<private> GOLD: f32; // 0 .. 1: autumn wood, larch and birch: needles and leaves lie on everything
var<private> GREEN: f32; // 0 .. 1: the green highland, where grass and moss have kept their colour
var<private> WOOD: f32 = 0.0; // 0 .. 1: a wood that comes down to the road
var<private> BOG: f32 = 0.0; // 0 .. 1: wet moor with pools (pool_at in src/bog.js)
var<private> RIM: f32 = 0.0; // 1 at the edge of a pool
var<private> WATER: vec4f = vec4f(0.0); // colour of the water, how much of the pixel it takes
var<private> RILL: f32 = 0.5; // streaks down the slope, a few metres wide (mask A, alpha)
var<private> FEED: f32 = 0.0; // rock above this place: rubble comes from there (mask B, alpha)
var<private> PEB: bool = false; // on the beach of a lake: round pebbles (layer 9, normals 12) where the waves have sorted them, in bands and patches; between them the finer gravel
var<private> SKYV: f32; // open sky over this place
var<private> CRAG: f32 = 0.0; // the hillside of slope.js: bare rock of its ledges
var<private> LIT: f32 = 1.0; // the hillside of slope.js: .5 in a gully .. 1.7 on the back of a rib; 1 everywhere else
var<private> FOLD: f32; // below 1 a gully, above 1 a crest: without sun this is most of what gives a far slope its form
fn stretch_at(w: vec2f, l: f32) { let t = textureSampleLevel(auxTex, sRep, w / WORLD, l); let k = t.b * 2.0 - 1.004; MOOR = sat(k * 1.03 - 0.02); GOLD = sat(-k * 1.03 - 0.02); SKYV = t.r; FOLD = t.g * 1.5; GREEN = sat(t.a * 2.04 - 1.04); BOG = sat(0.96 - t.a * 2.0); WOOD = GREEN * (1.0 - smoothstep(0.1, 0.4, MOOR)); }
fn stretch(w: vec2f) { stretch_at(w, 0.0); }
fn fold_() -> f32 { return max(FOLD, 0.50 + 0.24 * FOLD); } // open land: a hollow under a wide sky is dim, never a black hole; before black the mist looks cut out
fn valley(N: vec3f) -> f32 { return mix(0.25 + 0.75 * SKYV, (0.50 + 0.50 * SKYV) * (1.30 + 1.0 * smoothstep(0.985, 0.72, N.y)), frame.fine.z); } // how much light a place gets: its share of the open sky; where the mountain hides the sun also what the valley full of pale mist throws back, most on steep ground and where little sky is left
// ground colours, dry, scene-linear. Photographs of wet limestone valleys in November: everything close to neutral, the sun brings the orange
const C_ROCK0 = vec3f(0.078, 0.077, 0.077); const C_ROCK1 = vec3f(0.205, 0.200, 0.193); const C_SCREE = vec3f(0.180, 0.174, 0.166); const C_EARTH = vec3f(0.080, 0.064, 0.050);
const C_STRAW = vec3f(0.122, 0.104, 0.071); const C_HEATH = vec3f(0.052, 0.036, 0.027); const C_OLIVE = vec3f(0.040, 0.045, 0.027); const C_FLOOR = vec3f(0.066, 0.052, 0.037); const C_GRAVEL = vec3f(0.140, 0.130, 0.119);
// Laid without a repeat: the land is cut into ragged islands (bands of a smooth noise), each island takes its own turn and its own piece of the tile. Two samples only in the
// seams, where the higher one wins; so a layer costs 2.6 reads on average. The turns keep whole tiles over the 256 m after which P starts again (tile counts divide by 5)
fn vn4(p: vec2f) -> vec4f { let i = floor(p); let f = p - i; return textureSampleLevel(noiseTex, sRep, (i + f * f * f * (f * (f * 6.0 - 15.0) + 10.0) + 0.5) / 128.0, 0.0); } // smooth noise, one read; p in cells
fn rot2(v: vec2f, r: vec2f) -> vec2f { return vec2f(r.x * v.x - r.y * v.y, r.y * v.x + r.x * v.y); }
struct Pose { r: vec2f, o: vec2f };
fn pose(i: f32) -> Pose { let h = hash22(vec2f(i * 1.37 + 3.1, i * 0.73 + 8.7)); var t = array<vec2f, 8>(vec2f(1.0, 0.0), vec2f(0.8, 0.6), vec2f(0.0, 1.0), vec2f(-0.6, 0.8), vec2f(-1.0, 0.0), vec2f(-0.8, -0.6), vec2f(0.0, -1.0), vec2f(0.6, -0.8)); return Pose(t[i32(h.x * 7.99)], fract(h.yx * 13.7)); }
fn rd_a(l: i32, uv: vec2f, p: Pose, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(arrA, sRep, rot2(uv, p.r) + p.o, l, rot2(dx, p.r), rot2(dy, p.r)); }
fn rd_n(l: i32, uv: vec2f, p: Pose, dx: vec2f, dy: vec2f) -> vec4f { let t = textureSampleGrad(arrN, sRep, rot2(uv, p.r) + p.o, l, rot2(dx, p.r), rot2(dy, p.r)); let g = vec2f(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0); return vec4f(p.r.x * g.x + p.r.y * g.y, p.r.y * g.x - p.r.x * g.y, t.zw); }
var<private> gDp: vec3f = vec3f(0.0); // relief of the next fine layer: how far a point moves on the map per unit of its height, and the mip for that; 0 none
var<private> gSeam: f32; // number of the island + how far to the next one; set once per pixel
fn sunk(ln: i32, uv: vec2f, p: Pose) -> vec2f { return uv + gDp.xy * (textureSampleLevel(arrN, sRep, rot2(uv, p.r) + p.o, ln, gDp.z).w - 0.62); }
fn lay(l: i32, uv0: vec2f, dx: vec2f, dy: vec2f, brk: f32) -> Lay { // one fine layer around its own mean (rgb about 1)
  var o: Lay; let ln = select(select(l, 9, l == 6), 12, l == 9); let av = max(textureLoad(arrA, vec2i(0), l, 10), vec4f(0.01)); let i = floor(gSeam); let f = gSeam - i;
  var uv = uv0; if (gDp.z > 0.0) { uv = sunk(ln, uv0, pose(floor(gSeam + 0.5))); }
  if (f < 0.64) { let p = pose(i); o.a = rd_a(l, uv, p, dx, dy); o.n = rd_n(ln, uv, p, dx, dy); }
  if (f > 0.36) { let p = pose(i + 1.0); let a = rd_a(l, uv, p, dx, dy); let n = rd_n(ln, uv, p, dx, dy); if (f >= 0.64) { o.a = a; o.n = n; } else { let k = sat((f - 0.5) * 3.6 + (n.w - o.n.w) * 1.6 + 0.5); o.a = mix(o.a, a, k); o.n = mix(o.n, n, k); } }
  let c = o.a.rgb / av.rgb; o.a = vec4f(mix(vec3f(luma(c)), c, select(0.6, 0.85, l == 3 || l >= 5)), o.a.a); return o;
}
struct Land { c: vec3f, h: f32, n: vec2f, o: f32, k: f32 }; // colour, height (0..1: 1.02 m), slope, outline of the stones (above 0.5: stone), plants (0 peat and grit, .25 moss, .5 grass, .8 heather)
const LA = vec3i(2, 7, 8); const LN = vec3i(2, 10, 11); const LTILE = 25.6;
fn land(m: i32, q: vec2f, dx: vec2f, dy: vec2f, seam: f32) -> Land {
  let i = floor(seam); let f = seam - i; var a: vec4f; var n: vec4f;
  if (f < 0.60) { let p = pose(i); a = rd_a(LA[m], q, p, dx, dy); n = rd_n(LN[m], q, p, dx, dy); }
  if (f > 0.40) { let p = pose(i + 1.0); let a1 = rd_a(LA[m], q, p, dx, dy); let n1 = rd_n(LN[m], q, p, dx, dy); if (f >= 0.60) { a = a1; n = n1; } else { let k = sat((f - 0.5) * 5.0 + (a1.a - a.a) * 3.0 + 0.5); a = mix(a, a1, k); n = mix(n, n1, k); } }
  return Land(a.rgb, a.a, n.xy, n.z, n.w); }
fn over(A: Land, B: Land, k: f32) -> Land { return Land(mix(A.c, B.c, k), mix(A.h, B.h, k), mix(A.n, B.n, k), mix(A.o, B.o, k), mix(A.k, B.k, k)); }
// how closely the trees stand here: the same groves as #stand() in trees.js, so the needles lie under the trees
fn tvn(w: vec2f, n: i32, s: u32) -> f32 { let p = w * (f32(n) / WORLD); let i = vec2i(floor(p)); var f = p - floor(p); f = f * f * (3.0 - 2.0 * f); let a = ((i % n) + n) % n; let b = (a + 1) % n; return mix(mix(rd_h(a.x, a.y, s), rd_h(b.x, a.y, s), f.x), mix(rd_h(a.x, b.y, s), rd_h(b.x, b.y, s), f.x), f.y); }
fn stand_of(w: vec2f, f: f32, road: f32) -> f32 { return stand_0(w, f, road) * (1.0 - smoothstep(0.15, 0.6, textureSampleLevel(rTex, sRep, w / WORLD, 0.0).b)); }
fn wood_edge(w: vec2f) -> f32 { stretch(w); if (WOOD < 0.01) { return 0.0; } return WOOD * 0.66 * (1.0 - 0.9 * smoothstep(0.64, 0.76, tvn(w, 84, 17u))) * (1.0 - smoothstep(0.15, 0.6, textureSampleLevel(rTex, sRep, w / WORLD, 0.0).b)); } // the trees stand up to the verge (wild edge in #cell() of trees.js)
fn stand_0(w: vec2f, f: f32, road: f32) -> f32 {
  let u = w - G.s.xy - WORLD * round((w - G.s.xy) / WORLD); let al = dot(u, G.s.zw); if (al > 40.0 && al < 620.0 && abs(u.x * G.s.w - u.y * G.s.z) < 14.0 + al * 0.07) { return 0.04; }
  let near = 1.0 - smoothstep(52.0, 62.0, road); let a = tvn(w, 116, 5u); let b = tvn(w, 310, 11u); let c = tvn(w, 38, 9u); let q = smoothstep(0.17, 0.60, f + (a - 0.5) * 0.50 + (b - 0.5) * 0.30) * (1.0 - 0.94 * smoothstep(0.63, 0.74, tvn(w, 84, 17u)));
  let g = c * 0.45 + a * 0.55; return max(q * smoothstep(0.0, 0.05, f + near), mix(smoothstep(0.60, 0.72, g) * 0.55, smoothstep(0.41, 0.53, g) * 0.9, near) * smoothstep(0.30, 0.52, b + a * 0.2)); }
// ---- moss seen close: a soft pile of fibres, not a smooth skin. Only near the eye, two reads (the fibres of the moss photograph again, three times finer, and one of noise)
const MOSS_NEAR = 12.0; const MOSS_FAR = 25.0; // metres: full, gone
const MOSS_ROUGH = 1.0; const MOSS_ROUGH_WET = 0.84; // at 1 the sky leaves no rim on it (env_brdf)
const MOSS_F0 = 0.001; const MOSS_F0_WET = 0.010; // reflectance, dry and rain-wet
const MOSS_BUMP = 0.75; // slope of the fibres
const MOSS_GRAIN = 0.30; // light tips, dark roots
const MOSS_HOLLOW = 0.62; // darkening between the clumps
const MOSS_VARY = 0.80; // patches of 30 cm, yellow-green to dull blue-green
const MOSS_FUZZ = 0.20; const MOSS_FUZZ_TINT = vec3f(0.085, 0.100, 0.030); // pale hairs seen along the surface, twice as strong towards the sun
const MOSS_TRANS = 0.34; const MOSS_TRANS_TINT = vec3f(0.95, 1.15, 0.50); // light through the tips
const MOSS_TILES = 1.171875; // of the fibre picture a metre: a whole number over 256 m
// k: how much of the pixel is moss; q, qx, qy: metres on the ground and their screen derivatives. Gives back what to add to the transmitted light, per unit of albedo
fn moss_soft(k: f32, q: vec2f, qx: vec2f, qy: vec2f, Ua: vec3f, Vn: vec3f, V: vec3f, W: f32, N: ptr<function, vec3f>, alb: ptr<function, vec3f>, ao: ptr<function, f32>, rough: ptr<function, f32>) -> vec3f {
  let t = textureSampleGrad(arrN, sRep, q.yx * MOSS_TILES, 9, qx.yx * MOSS_TILES, qy.yx * MOSS_TILES); let v = vn4(q * 3.0); // turned over, so it does not lie on the same fibres below
  *N = normalize(*N + (Ua * (t.y * 2.0 - 1.0) + Vn * (t.x * 2.0 - 1.0)) * (MOSS_BUMP * k));
  let tip = clamp((t.w - 0.56) * 3.0, -1.0, 1.0); let hol = 1.0 - smoothstep(0.34, 0.62, t.w);
  *alb *= mix(vec3f(1.0), mix(vec3f(0.78, 0.87, 0.92), vec3f(1.24, 1.14, 0.66), smoothstep(0.32, 0.68, v.r)), MOSS_VARY * k) * (1.0 + MOSS_GRAIN * k * tip) * (1.0 - 0.5 * MOSS_HOLLOW * k * hol);
  *ao *= 1.0 - MOSS_HOLLOW * k * hol;
  *alb *= mix(vec3f(1.0), vec3f(0.70, 0.80, 0.56), k); // a deep cushion swallows light: it never turns pale in the sun
  let e = 1.0 - sat(dot(*N, V)); let fw = sat(dot(-V, frame.sunDir));
  *alb += MOSS_FUZZ_TINT * (MOSS_FUZZ * k * e * e * e * (1.0 + fw * fw) * (1.0 + 0.6 * tip) * (1.0 - 0.6 * W));
  *rough = mix(*rough, mix(MOSS_ROUGH, MOSS_ROUGH_WET, W), k);
  return MOSS_TRANS_TINT * (MOSS_TRANS * k * (1.0 - 0.7 * hol));
}
struct GIn { rel: vec3f, N: vec3f, stand: f32, litter: f32, rock: f32, scree: f32, grass: f32, forest: f32, snow: f32, wet: f32, gravel: f32, cut: f32, dist: f32, road: f32 };
fn meadow(m: vec4f, a: f32, b: f32, wet: f32) -> vec3f { // late autumn: bleached straw, rusty dwarf shrubs, olive juniper and moss
  let h = sat((m.r - 0.5) * 1.5 + (a - 0.5) * 1.6 + 0.42); let o = sat((m.g - 0.5) * 1.3 + (b - 0.5) * 1.8 + wet * 0.6 + 0.22); let c = mix(mix(C_STRAW, C_HEATH, smoothstep(0.35, 0.75, h)), C_OLIVE, smoothstep(0.40, 0.85, o) * 0.85); if (GOLD > 0.0) { return mix(c, mix(vec3f(0.150, 0.078, 0.024), vec3f(0.205, 0.140, 0.052), h), GOLD * 0.62 * smoothstep(0.15, 0.6, a * 0.6 + b * 0.5)); } return c; }
fn rock_tone(y: f32, w: vec2f, m: vec4f, h: f32) -> vec3f { // beds a few metres to a hundred metres thick, water streaks down the faces, weathered patches
  let dip = (m.b - 0.5) * 60.0 + w.x * 0.012; let s1 = textureSampleLevel(noiseTex, sRep, vec2f((y + dip) / 900.0, 0.31), 0.0).r; let s2 = textureSampleLevel(noiseTex, sRep, vec2f((y + dip) / 5200.0, 0.77), 0.0).g; let st = textureSampleLevel(noiseTex, sRep, vec2f((w.x + w.y * 0.6) / 1400.0, (y + w.y * 0.2) / 4600.0), 0.0).b;
  let c = mix(C_ROCK0, C_ROCK1, sat(0.40 + (s1 - 0.5) * 0.36 + (s2 - 0.5) * 0.7 + (m.g - 0.5) * 0.6 + (h - 0.5) * 1.7)); return c * mix(vec3f(1.0), vec3f(1.10, 0.99, 0.86), sat((m.a - 0.45) * 2.2)) * (1.0 - 0.34 * smoothstep(0.62, 0.90, st)); }
// ---- open country, moor, green highland and stone field, from the wheel to the horizon: three pieces of land seen from above (colour, lumps, stones, plants) lie where water, crests and slope want them,
// ribs of rock grow out of them with their rubble below, fine layers add what is smaller than 5 cm near the eye. Reads: 6 for the place, 2.6 to 5.2 for the land, 1 for rock, 2.6 fine (to 45 m), up to 6 for the depth of the cushions (to 22 m, not on stones, not edge-on), 1 for the depth of the fine moss (to 14 m)
fn hill_grass(a: vec4f, b: vec4f) -> vec3f { return mix(vec3f(0.054, 0.052, 0.025), vec3f(0.092, 0.073, 0.039), smoothstep(0.30, 0.62, a.b * 0.55 + b.b * 0.45)) * (0.78 + 0.44 * b.g) * mix(vec3f(1.0), vec3f(1.26, 1.02, 0.84), frame.fine.z); } /* under the blue sky all light is blue: the eye takes that back, or straw turns to emerald */ // the grass of the green highland: sap still in it here, bleached there
fn moor_shade(g: GIn, px: vec3f, py: vec3f) -> Surface {
  let w = (g.rel + frame.camPos).xz; let d = g.dist; let V = -g.rel / d; let dit = ign_t(gPx + 9.0); let P = vec3f(g.rel.x + G.cam.x, g.rel.y + frame.camPos.y, g.rel.z + G.cam.y); let Pw = vec3f(w.x, P.y, w.y);
  let a = vn4(w / 64.0 + 0.5); let b = vn4(w.yx / 16.0 + 7.0); let c = vn4(w / 4.0 + 3.0);
  var Ua = vec3f(1.0, 0.0, 0.0); var Va = vec3f(0.0, 0.0, 1.0); var Vn = Va; let ny = select(g.N.y, min(g.N.y, abs(normalize(cross(px, py)).y) + 0.06), LIT != 1.0) /* the ledges of the hillside are sharper than its mesh */ + (c.a - 0.5) * 0.10 + (dit - 0.5) * 0.02; if (ny < 0.80) { Va = vec3f(0.0, select(-1.41, -1.08, ny < 0.56), 0.0); Vn = -normalize(vec3f(0.0, 1.0, 0.0) - g.N * g.N.y); let ax = abs(g.N.x); let az = abs(g.N.z); if (min(ax, az) > (0.414 + (c.b - 0.5) * 0.22) * max(ax, az)) { Ua = vec3f(0.75, 0.0, select(0.75, -0.75, g.N.x * g.N.z > 0.0)); } else if (ax > az) { Ua = vec3f(0.0, 0.0, 1.0); } }
  let Q = vec2f(dot(Pw, Ua), dot(Pw, Va)); let Qx = vec2f(dot(px, Ua), dot(px, Va)); let Qy = vec2f(dot(py, Ua), dot(py, Va)); var q = Q / LTILE; let dx = Qx / LTILE; let dy = Qy / LTILE; var q0 = vec2f(dot(P, Ua), dot(P, Va)); let seam = b.a * 8.0 + a.a * 9.0;
  // rock: where the map has crags and where the slope is steep, broken up by the relief itself, so its outline is never a drawn line
  let sl = length(g.N.xz); let steep = 1.0 - smoothstep(0.58, 0.86, g.N.y); let rp = g.rock * 1.05 + steep * 0.30 + ((a.b - 0.5) * 0.7 + (b.b - 0.5) * 0.7) * (0.40 + 0.5 * steep) - 0.14 + CRAG * 0.62; var E = vec4f(0.5, 0.5, 0.5, 1.0); var rk = 0.0;
  if (rp > 0.16) { let si = floor(seam + 0.5 + (dit - 0.5) * 0.12); let rs = vec2f(1.0 / 18.0, 1.0 / 12.0); E = textureSampleGrad(arrN, sRep, Q * rs + hash22(vec2f(si, 5.0)), 7, Qx * rs, Qy * rs); rk = sat((rp - 0.60 + (E.b - 0.5) * 1.1 - (E.g - 0.5) * 0.9 + (c.g - 0.5) * 0.35) * 4.5 + 0.5); }
  let ru = textureSampleLevel(mATex, sRep, (w - g.N.xz / max(sl, 0.02) * (6.0 + 9.0 * b.a)) / WORLD, 1.0).r; let deb = sat(ru * 1.15 - rk * 0.8) * smoothstep(0.08, 0.28, sl); // what broke off lies below
  let run = smoothstep(0.70, 0.98, g.wet + (c.r - 0.5) * 0.45 + (b.g - 0.5) * 0.25 + 0.7 * smoothstep(0.72, 0.50, LIT)); // where water runs down the slope
  let st = (g.scree * 1.12 + deb * 0.22 + (RILL - 0.5) * 0.55 * smoothstep(0.10, 0.45, sl) + (b.g - 0.5) * 0.26 + (a.g - 0.5) * 0.30 + (c.g - 0.5) * 0.14 - 0.56 - 0.10 * GREEN) * 3.2; // above 0 stones cover the ground
  let dr = ((a.r - 0.5) * 1.45 + (b.r - 0.5) * 1.00 + (c.r - 0.5) * 0.22 + (FOLD - 1.0) * 0.40 - (min(g.wet, 0.6) - 0.36) * 0.7 - run * 0.5 + clamp(LIT - 1.0, -0.4, 0.5) * 0.5) * 4.0; // above 0 heath, below 0 moss
  let sf = fract(seam); let near = (1.0 - smoothstep(13.0, 22.0, d)) * sat(1.0 - rk * 3.5) * sat(1.0 - g.gravel * 1.5) * sat(0.7 - st * 1.6); let vn = dot(V, g.N); let T = (V - g.N * vn) / max(vn, 0.55); /* more would draw the cushions out into streaks along the view */ let tq = vec2f(dot(T, Ua), dot(T, Va)); let lodq = 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-14) + 10.0;
  // cushions stand 4 to 12 cm over their gaps: walk along the view ray, 21 cm above the ground to 14 below, on a height without its small print, so there are no slices. It fades where two maps or two islands meet, so nothing jumps there, and where the ground is seen nearly edge-on
  let am = near * smoothstep(0.12, 0.45, vn) * smoothstep(0.02, 0.40, abs(dr)) * smoothstep(0.0, 0.07, abs(sf - 0.5)); if (am > 0.02) { let m = select(1, 0, dr > 0.0); let p = pose(floor(seam + 0.5)); let lod = clamp(max(lodq + 0.7, log2(length(tq) * am * 2.6 + 1e-3)), 1.3, 5.0); /* never finer than one step of the walk is long, or it steps over cushions and draws rows */
    var z1 = 0.21; var z = 0.21; var e1 = 0.21; for (var i = 0; i < 6; i++) { let u = 0.21 - 0.35 * (f32(i) + 0.35 + 0.65 * dit) / 6.0; let e = u - (textureSampleLevel(arrA, sRep, rot2(q + tq * (u * am / LTILE), p.r) + p.o, LA[m], lod).a * 1.02 - 0.30) * 0.44; if (e <= 0.0) { z = mix(z1, u, e1 / max(e1 - e, 1e-4)); break; } z1 = u; e1 = e; z = u; } q += tq * (z * am / LTILE); q0 += tq * z * am; }
  let gz = smoothstep(0.42, 0.10, vn); /* seen flat along the ground the tops hide the gaps */ let cal = mix(1.0, 2.3, smoothstep(18.0, 85.0, d)) * (1.0 + 0.7 * gz * (1.0 - smoothstep(20.0, 60.0, d))); let gl = max(vec2f(length(dx), length(dy)), vec2f(1.0e-7)); let gm_ = min(gl.x, gl.y) * cal; let cx = dx * max(1.0, gm_ / gl.x); let cy = dy * max(1.0, gm_ / gl.y); /* gaps between the cushions close with the distance, before they turn into a net; only the short side of the pixel is widened: with both the ground was drawn out into streaks along the view */
  var L: Land; if (st < 1.1) { if (abs(dr) < 0.8) { let A = land(1, q, cx, cy, seam); let B = land(0, q, cx, cy, seam); L = over(A, B, sat(dr + (B.h - A.h) * 2.0 + 0.5)); } else { L = land(select(1, 0, dr > 0.0), q, cx, cy, seam); } }
  if (st > -1.1) { let B = land(2, q, dx, dy, seam); if (st < 1.1) { L = over(L, B, sat(st + (B.h - L.h) * 2.4 + 0.5)); } else { L = B; } }
  var stone = sat((L.o - 0.5) * mix(26.0, 5.0, sat(d / 30.0)) + 0.5); let lodm = max(0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-14) + 10.0, 0.0);
  var alb = L.c * (0.76 + 0.50 * (a.a * 0.5 + b.g * 0.3 + c.r * 0.2)) * mix(vec3f(0.90, 0.98, 1.04), vec3f(1.12, 1.0, 0.84), smoothstep(0.30, 0.70, a.g * 0.6 + b.b * 0.4)); alb *= mix(vec3f(1.0), vec3f(0.50, 0.56, 0.46), run * 0.8 * (1.0 - stone)); // no two hills alike; rushes and wet moss along the water
  let far_ = smoothstep(18.0, 120.0, d); let mean = vec3f(0.074, 0.062, 0.035) * (0.86 + 0.28 * a.a); let bright = smoothstep(1.15, 2.3, luma(alb) / luma(mean)); alb = mix(alb, mean * mix(1.15, 1.45, stone), bright * mix(0.30, 0.72, far_)); alb *= mix(1.0, clamp(luma(mean) / max(luma(alb), 0.004), 0.5, 2.2), 0.60 * gz * (1.0 - stone)); // calm dark ground: pale stones and tips must not turn into noise at speed
  { let gm = mix(mix(textureLoad(arrA, vec2i(0), LA[1], 10).rgb, textureLoad(arrA, vec2i(0), LA[0], 10).rgb, sat(dr + 0.5)), textureLoad(arrA, vec2i(0), LA[2], 10).rgb * 0.8, sat(st * 0.5 + 0.1)) * (0.81 + 0.25 * a.a + 0.15 * b.g); let k = smoothstep(6.0, 40.0, d); alb = mix(alb, gm, 0.40 * k); let l = luma(alb); let top = luma(gm) * 1.4; alb *= mix(1.0, min(1.0, (top + 0.15 * l) / max(l, 1e-3)), k); } // at speed a single stone or tip is never much paler than the ground round it
  var gn = vec2f(0.0); var gg = 0.0; { let gk = GREEN * (1.0 - stone) * smoothstep(0.02, 0.14, L.k) * smoothstep(0.24, 0.60, b.b * 0.45 + a.r * 0.35 + c.b * 0.10 + 0.07 + 0.12 * run); if (gk > 0.02) { // hill grass: tufts of 30 cm and, seen from farther off, swathes of a few metres, both from the photographed turf; olive to straw, never the green of paint
      let p1 = pose(floor(seam + 0.5 + (dit - 0.5) * 0.12)); let p2 = pose(floor(seam * 0.5 + 0.5 + (dit - 0.5) * 0.12) + 9.0); let av = textureLoad(arrA, vec2i(0), 3, 10).rgb; let s1 = 1.0 / 2.7; let s2 = 1.0 / 9.7; var t1 = vec3f(1.0); let f1 = 1.0 - smoothstep(35.0, 110.0, d);
      if (f1 > 0.01) { let t = rd_a(3, Q * s1, p1, Qx * s1, Qy * s1).rgb / av; t1 = mix(vec3f(1.0), mix(vec3f(luma(t)), t, 0.5), f1); gn = rd_n(3, Q * s1, p1, Qx * s1, Qy * s1).xy * f1; } let u = rd_a(3, Q.yx * s2 + 0.37, p2, Qx.yx * s2, Qy.yx * s2).rgb / av; let t2 = mix(vec3f(1.0), mix(vec3f(luma(u)), u, 0.4), 0.85);
      alb = mix(alb, hill_grass(a, b) * t1 * t2, gk * 0.90); gg = gk * 0.90; } }
  if (BOG > 0.02) { let q = BOG * (1.0 - stone) * smoothstep(0.36, 0.62, b.b * 0.5 + c.g * 0.3 + a.r * 0.2) * (1.0 - 0.75 * RIM); alb = mix(alb, luma(alb) * mix(vec3f(2.05, 1.72, 1.05), vec3f(1.75, 1.05, 0.55), smoothstep(0.5, 0.7, c.b)), 0.62 * q); alb *= 1.0 - 0.45 * RIM; } // lawns of bleached sedge and red moss between dark cushions, wet and dark along the pools
  var n = (L.n * (1.0 - 0.6 * gg) + gn * gg) * mix(0.80, 0.80 + 0.06 * lodm, smoothstep(8.0, 40.0, d)) * (1.0 - 0.4 * gz); /* averaged slopes flatten with the distance: a part of it is given back */ var ao = mix(mix(0.42, 1.0, smoothstep(0.08, 0.38, L.h)), 0.86, max(0.6 * smoothstep(8.0, 45.0, d), 0.7 * gz)); var veg = (1.0 - stone) * smoothstep(0.08, 0.25, L.k); var rough = mix(0.90, 0.74, stone);
  if (rk > 0.0) { let lic = smoothstep(0.52, 0.80, c.b * 0.45 + b.g * 0.40 + E.b * 0.25); let tone = mix(C_ROCK0 * 0.80, C_ROCK1 * 0.92, sat(0.34 + (E.b - 0.5) * 1.5 + (b.r - 0.5) * 0.6 + (a.g - 0.5) * 0.5)) * mix(vec3f(1.0), vec3f(1.12, 0.98, 0.82), sat((b.b - 0.45) * 2.0)); alb = mix(alb, mix(tone, vec3f(0.205, 0.205, 0.170), lic * 0.5) * (0.30 + 0.75 * E.a), rk); n = mix(n, (E.xy * 2.0 - 1.0) * (1.15 + 0.12 * lodm), rk); ao = mix(ao, E.a, rk); veg *= 1.0 - rk; rough = mix(rough, 0.74, rk); }
  if (d < 45.0) { let fk = (1.0 - smoothstep(24.0, 45.0, d)) * (1.0 - 0.50 * gz); gSeam = c.a * 7.0 + b.a * 8.0; let hard = max(stone, rk) > 0.5; let lk = L.k + (dit - 0.5) * 0.10; let l = select(select(select(select(5, 3, lk < 0.66), 6, lk < 0.38), 4, lk < 0.05), 0, hard); let sz = array<f32, 7>(0.46875, 0.25, 0.390625, 0.46875, 0.625, 0.390625, 0.390625)[l]; if (d < 14.0 && l == 6) { gDp = vec3f(tq * min(1.0, 1.4 / max(length(tq), 0.01)) * sz * 0.050 * (1.0 - smoothstep(8.0, 14.0, d)), clamp(0.5 * log2(max(dot(Qx, Qx), dot(Qy, Qy)) * sz * sz + 1e-14) + 11.5, 3.3, 6.0)); } let F = lay(l, q0 * sz, Qx * sz, Qy * sz, 0.0); gDp = vec3f(0.0);
    let soft = select(select(1.0, 0.72, l == 6), 0.40, l == 3); /* straw: felt, not drawn lines */ alb *= mix(vec3f(1.0), F.a.rgb * (0.35 + 0.80 * F.a.a), 0.90 * fk * select(soft, 1.0, l == 6)); n += F.n.xy * select(1.0, 1.15, hard) * fk * soft; ao *= mix(1.0, F.a.a, 0.8 * fk); rough = mix(rough, F.n.z, 0.5 * fk);
    if (g.gravel > 0.03) { gSeam = c.a * 7.0 + b.g * 8.0; let G_ = lay(4, q0 / 1.6, Qx / 1.6, Qy / 1.6, 0.0); let k = sat((g.gravel * 1.7 - 0.35 + (G_.n.w - L.h) * 0.8) * 3.0); alb = mix(alb, G_.a.rgb * C_GRAVEL * 0.85, k); n = mix(n, G_.n.xy * 1.2, k); rough = mix(rough, max(G_.n.z, 0.8), k); ao = mix(ao, G_.a.a, k); veg *= 1.0 - k; stone *= 1.0 - k; } }
  else if (g.gravel > 0.03) { alb = mix(alb, C_GRAVEL * 0.85, g.gravel); veg *= 1.0 - g.gravel; }
  var N = normalize(g.N + Ua * n.x - Vn * n.y); let ro = max(stone, rk); var sn = 0.0;
  if (g.snow > 0.10) { sn = sat((g.snow * 1.5 - 0.42 + (0.36 - L.h) * 1.2 + (N.y - 0.75) * 0.8 + (b.r - 0.5) * 0.5) * 3.0) * smoothstep(0.34, 0.62, g.N.y * 0.7 + N.y * 0.3 + (c.b - 0.5) * 0.12) * (1.0 - 0.7 * rk * steep); alb = mix(alb, vec3f(0.66, 0.685, 0.72), sn); rough = mix(rough, 0.62, sn); N = normalize(mix(N, g.N, sn * 0.7)); ao = mix(ao, 1.0, sn); veg *= 1.0 - sn; }
  { let e = 1.0 - sat(dot(N, V)); alb *= 1.0 + vec3f(0.80, 0.76, 0.64) * (veg * e * e * e * e); } // velvet: the fine hairs of moss and grass shine when one looks along them
  let W = sat(frame.wet * 0.75 + g.wet * 0.35) * (1.0 - sn); alb *= mix(1.0, 0.56, W * (1.0 - 0.45 * veg)); rough = mix(rough, mix(0.60, 0.44, ro), W * (1.0 - 0.75 * veg)); rough = max(rough, 0.36 + 0.24 * smoothstep(50.0, 400.0, d));
  { let q = max(stone, rk) * smoothstep(6.0, 30.0, d); rough = mix(rough, max(rough, 0.72), q); N = normalize(mix(N, g.N, 0.45 * q * (1.0 - rk))); } // flat wet stones on a slope would all mirror the sky at once
  let film = (1.0 - smoothstep(0.13, 0.19, L.k)) * (1.0 - ro) * (1.0 - smoothstep(0.17, 0.25, L.h)) * smoothstep(0.93, 0.975, g.N.y) * sat(g.wet * 1.4 + frame.wet * 0.5 - 0.35) * (1.0 - sn) * (1.0 - sat(g.gravel * 4.0)) * step(abs(LIT - 1.0), 0.01); alb *= 1.0 - 0.6 * film; rough = mix(rough, 0.10, film); N = normalize(mix(N, vec3f(0.0, 1.0, 0.0), film * 0.94)); // black water between the tussocks
  // the moss itself (L.k about .25; creases and pools a little lower): not under stones, snow, water or painted grass
  var f0 = mix(mix(0.012, 0.030, ro), 0.03, sn); var mt = vec3f(0.0); let mk = smoothstep(0.09, 0.16, L.k) * (1.0 - smoothstep(0.30, 0.42, L.k)) * (1.0 - ro) * (1.0 - sn) * (1.0 - film) * (1.0 - gg) * (1.0 - sat(g.gravel * 3.0)) * (1.0 - smoothstep(MOSS_NEAR, MOSS_FAR, d));
  if (mk > 0.01) { mt = moss_soft(mk, q0, Qx, Qy, Ua, Vn, V, W, &N, &alb, &ao, &rough); f0 = mix(f0, mix(MOSS_F0, MOSS_F0_WET, W), mk); }
  let k = mix(1.0, fold_(), smoothstep(50.0, 240.0, d)); alb *= mix(1.0, k, 0.35); ao = min(ao * k, 1.0) * valley(g.N);
  if (g.road < 7.5) { let far = smoothstep(G.cam.w * 0.94, G.cam.w, d); let e = max(d * 0.0006, 0.3); let as_ = (1.0 - smoothstep(3.7 - e, 3.7 + e, g.road)) * far; alb = mix(alb, vec3f(0.09, 0.082, 0.072), (1.0 - smoothstep(5.2, 7.0, g.road)) * far * 0.7); alb = mix(alb, vec3f(0.032, 0.032, 0.034), as_); rough = mix(rough, 0.24, as_); N = normalize(mix(N, vec3f(0.0, 1.0, 0.0), as_)); }
  var S: Surface; S.rel = g.rel + vec3f(0.0, d * 0.0016 * smoothstep(420.0, 760.0, d), 0.0); S.N = N; S.albedo = alb; S.rough = rough; S.f0 = vec3f(f0); S.ao = ao; S.trans = alb * (veg * mix(0.22, 1.8, smoothstep(0.22, 0.55, L.h)) + mt); /* the tips are thin, the gaps are not */ return S;
}
// ---- hillsides and mountains, from about 100 m (open country) or 500 m on: the form comes from the height map (tools/geo/relief.c), this gives it its skin. Tiles of 82 m and 20 m are laid in turned
// islands like the near layers, so nothing repeats. Reads: 3 for the place, 2 for the skin, 1 for the beds of the rock (the last two only where the mist lets them through), forest as before
fn far_shade(g: GIn, px: vec3f, py: vec3f) -> Surface {
  let w = (g.rel + frame.camPos).xz; let y = g.rel.y + frame.camPos.y; let d = g.dist; let V = -g.rel / d; let gr = -g.N.xz / max(g.N.y, 0.05); let sl = length(gr); let dit = ign_t(gPx + 9.0) - 0.5;
  let up_ = vec3f(0.0, d * 0.0016 * smoothstep(420.0, 760.0, d), 0.0); gFog = fog_at(g.rel + up_); let seen = gFog.a > 0.34 + dit * 0.12; /* what drowns in mist goes without the fine grain and the beds; the fog is read once and kept for apply_fog */
  let a = vn4(w / 64.0 + 0.5); let b = vn4(w.yx / 16.0 + 7.0); var mac = a.gbra; if (MOOR < 0.98) { mac = textureSampleLevel(noiseTex, sRep, w / 32768.0 + 0.11, 0.0); }
  let ril = RILL - 0.5; let steep = smoothstep(0.10, 0.45, sl); let t1 = rd_n(0, w / 81.92, pose(floor(a.a * 5.0 + b.a * 1.5 + dit * 0.5)), px.xz / 81.92, py.xz / 81.92); let h1 = t1.w;
  // the smaller grain: in open country the same three pieces of land as moor_shade, lying the same way and softly out of focus, so the hand-over cannot be seen; elsewhere bedded rock
  let run = smoothstep(0.70, 0.98, g.wet + (b.g - 0.5) * 0.25); let dr = ((a.r - 0.5) * 1.45 + (b.r - 0.5) + (FOLD - 1.0) * 0.40 - (min(g.wet, 0.6) - 0.36) * 0.7 - run * 0.5) * 4.0; let st = (g.scree * 1.12 + ril * 0.55 * steep + (b.g - 0.5) * 0.26 + (a.g - 0.5) * 0.30 - 0.56 - 0.10 * GREEN) * 3.2;
  var t2 = vec4f(0.0, 0.0, 0.8, 0.5); var gc = textureLoad(arrA, vec2i(0), LA[1], 10).rgb; let open = MOOR > 0.5 && g.rock < 0.45 + dit * 0.4; /* bare rock keeps its own grain */
  if (!seen) { } else if (open) { let m = select(select(1, 0, dr + dit > 0.0), 2, st + dit > 0.0); let v = textureLoad(arrA, vec2i(0), LA[m], 10); let t = rd_a(LA[m], w / LTILE, pose(floor(b.a * 8.0 + a.a * 9.0 + 0.5 + dit * 0.12)), px.xz * (2.2 / LTILE), py.xz * (2.2 / LTILE)); gc = mix(v.rgb, t.rgb, 0.62) * select(1.0, 0.85, m == 2); t2.w = sat(0.5 + (t.a - v.a) * 1.3); }
  else { t2 = rd_n(1, w / 20.48, pose(floor(b.a * 6.0 + a.r * 3.0 + dit * 0.5) + 11.0), px.xz / 20.48, py.xz / 20.48); }
  let h2 = t2.w; let hh = h1 * 0.6 + h2 * 0.4; let br = (h1 - 0.5) * 0.8 + (h2 - 0.5) * 0.5;
  // which skin: rock on the steps, rubble in tongues below it, the rest is overgrown
  let rk = sat((g.rock - 0.46 + br * 0.55 + ril * 0.22 + (b.g - 0.5) * 0.22) * 3.6 + 0.5) * smoothstep(0.04, 0.24, g.rock);
  var frag = 0.0; if (open && abs(st) < 2.6) { let c = vn4(w / 13.0 + 11.0); let e = vn4(w.yx / 4.1 + 3.0); frag = (c.b - 0.5) * 3.4 + (e.g - 0.5) * 2.4 - 0.55; } /* rubble frays out into the grass: a mask alone draws it as an oval */
  let sc = select(sat((g.scree * 1.12 - 0.40 + br * 0.35 + ril * 0.95 * steep + (b.r - 0.5) * 0.30) * 2.6 + 0.5) * smoothstep(0.03, 0.22, g.scree), sat(st + 0.5 + (h2 - 0.5) * 1.2 + frag), open); let foot = sat(1.15 - FEED * 1.5); // the largest pieces roll furthest
  var alb = vec3f(0.0); var veg = 1.0;
  if (MOOR < 0.98) { let gs = sat((g.grass - 0.42 + (a.g - 0.5) * 0.6 - br * 0.4) * 2.2 + 0.5); alb = mix(C_EARTH, meadow(mac, a.g, a.b, g.wet), gs); veg = gs; }
  if (MOOR > 0.02) { // the same islands of moss and heath as moor_shade, with the mean colours of its maps
    var m = gc * (0.81 + 0.25 * a.a + 0.15 * b.g) * mix(vec3f(0.90, 0.98, 1.04), vec3f(1.12, 1.0, 0.84), smoothstep(0.30, 0.70, a.g * 0.6 + b.b * 0.4)); m *= mix(vec3f(1.0), vec3f(0.50, 0.56, 0.46), run * 0.8);
    let gk = GREEN * smoothstep(0.24, 0.60, b.b * 0.45 + a.r * 0.35 + 0.12 + 0.12 * run); m = mix(m, hill_grass(a, b) * (0.72 + 0.56 * h2), gk * 0.90);
    // what cannot stand there as plants is painted: bushes in the hollows and along the runs of water, bleached backs, and the narrow steps that sheep and frost tread into every steep meadow
    let nf = 1.0 - smoothstep(500.0, 1100.0, d); let c = vn4(w / 11.0 + 5.0); let e = vn4(w.yx / 3.6 + 2.0); let hol = (1.0 - FOLD) * 1.1 - ril * 0.7; let bu = smoothstep(0.64, 0.80, c.r * 0.42 + e.g * 0.42 * nf + 0.21 * (1.0 - nf) + a.b * 0.16 + clamp(hol, -0.25, 0.16)) * (0.30 + 0.70 * nf);
    m *= 1.0 + 0.40 * clamp(-hol, -0.35, 0.5); m = mix(m, vec3f(0.034, 0.034, 0.019) * (0.6 + 0.8 * e.b), 0.62 * bu * (1.0 - sc)); let tr = 1.0 - smoothstep(140.0, 420.0, d); if (tr > 0.0) { let q = (y + (c.g - 0.5) * 4.0 + (e.r - 0.5) * 0.9) / 1.6; let l = abs(fract(q) - 0.5) * 2.0; m *= 1.0 + 0.26 * tr * (smoothstep(0.35, 0.95, l) - 0.42) * smoothstep(0.22, 0.45, sl) * (1.0 - smoothstep(1.0, 1.5, sl)) * smoothstep(0.35, 0.60, c.b) * (1.0 - bu); }
    alb = mix(alb, m, MOOR); }
  alb *= (0.74 + 0.52 * select(hh, h1, open)) * (1.0 + ril * 0.42 * steep); veg *= 1.0 - sc; // tussocks and shrubs, bleached tongues and dark damp ones between them
  if (sc > 0.0) { let tone = select(C_SCREE, mix(C_SCREE, gc * 1.7, 0.7) * vec3f(0.80, 0.75, 0.68), open) * mix(0.40, 0.80, sat(0.42 + ril * 1.1 + (a.b - 0.5) * 0.5 + (h2 - 0.5) * mix(0.35, 0.90, foot))) * mix(vec3f(1.0), vec3f(0.86, 0.90, 0.80), smoothstep(0.45, 0.8, b.b * 0.6 + a.g * 0.5)); alb = mix(alb, tone, sc); }
  if (rk > 0.0) { var bd = vec4f(0.5); if (seen) { bd = textureSampleLevel(noiseTex, sRep, vec2f((y + (mac.b - 0.5) * 60.0 + w.x * 0.05) / 1000.0, (w.x * 0.6 - w.y) / 12000.0), 0.0); } let lic = smoothstep(0.52, 0.78, b.b * 0.45 + a.b * 0.25 + h1 * 0.35);
    var c = mix(C_ROCK0 * 0.80, C_ROCK1 * 0.80, sat(0.36 + (bd.r - 0.5) * 0.62 + (a.g - 0.5) * 0.45 + (hh - 0.5) * 1.0)) * mix(vec3f(1.0), vec3f(1.10, 0.99, 0.86), sat((mac.a - 0.45) * 2.2)); c = mix(c, vec3f(0.150, 0.153, 0.122) * (0.6 + 0.8 * hh), lic * 0.45); alb = mix(alb, c * (1.0 - 0.45 * smoothstep(0.10, 0.34, -ril)), rk); veg *= 1.0 - rk; } // beds, lichen in patches, dark runs of water
  { let wr = smoothstep(0.62, 0.95, g.wet + ril * 0.35) * steep; alb *= mix(vec3f(1.0), vec3f(0.52, 0.56, 0.58), wr * (1.0 - 0.4 * veg)); } // where the water runs
  let lf = clamp(log2(d * 2.0 * frame.tanHalf.x * frame.invRes.x / 0.02), 0.0, 9.0); let k = mix(mix(0.42, 0.55 + 0.35 * foot, sc), 1.0, rk); let n2 = t1.xy * k * (1.0 + 0.14 * max(lf - 2.0, 0.0)) + t2.xy * k * 0.7 * (1.0 + 0.22 * lf); /* averaged normals lose slope with the mip: give it back */ var ao = mix(mix(0.70, 1.0, sat(hh * 1.5)), mix(0.46, 1.0, smoothstep(0.12, 0.62, hh)), max(rk, sc * 0.6)); var rough = mix(0.88, 0.72, rk);
  { let fl = sat(g.stand * 1.3) * (1.0 - 0.8 * rk) * (1.0 - 0.5 * sc); alb = mix(alb, vec3f(0.036, 0.031, 0.019) * (0.55 + 0.9 * hh), fl * 0.78); veg *= 1.0 - 0.85 * fl; } // needles, litter and shade plants under the trees, no meadow
  var N = normalize(g.N + vec3f(n2.x, 0.0, -n2.y) * 0.8);
  var cfo = 0.0; // forest: march the view ray through a shell of crowns
  if (g.forest > 0.03 && d > G.k.x) { let fp = d * 2.0 * frame.tanHalf.x * frame.invRes.x; let cs = textureSampleLevel(arrN, sRep, w.yx / 409.6 + 0.37, 6, clamp(log2(fp / 0.4), 0.0, 7.0)); let edge = (cs.b - 0.36) * 0.9 + (a.b - 0.5) * 0.5; let cf = sat((g.forest - 0.42 + edge * 0.8) * 3.0 + 0.5) * smoothstep(0.03, 0.22, g.forest) * smoothstep(G.k.x, G.k.y, d);
  if (cf > 0.01) {
    let lod = clamp(log2(fp / 0.16), 0.0, 8.0); var c = vec4f(0.5, 0.5, 0.42, 0.5); var dep = 0.55;
    if (d < 3600.0) { let D = 13.0; let vz = max(V.y + dot(gr, -V.xz), 0.10); let tm = min(D / vz, 60.0); let j = ign_t(gPx); dep = 1.0;
      for (var i = 0; i < 6; i++) { let t = (f32(i) + j) / 6.0 * tm; let p = w - V.xz * t; c = textureSampleLevel(arrN, sRep, p / 128.0, 6, lod); let dd = t * vz / D; if (dd >= (1.0 - c.b) * 0.92) { dep = dd; break; } } }
    let fl = smoothstep(1800.0, 3600.0, d); let sp = sat((mac.b - 0.55) * 2.4 + (a.a - 0.5) * 1.6 + smoothstep(360.0, 580.0, y) * 0.28 - 0.30 + (c.a - 0.5) * 1.6 + GOLD * 1.3); // larch among the spruce, more of it high up
    var ca = mix(vec3f(0.015, 0.021, 0.012), vec3f(0.034, 0.041, 0.022), c.a) * mix(0.8 + 0.5 * cs.b, 1.0, 0.3); ca = mix(ca, mix(vec3f(0.070, 0.045, 0.020), vec3f(0.115, 0.076, 0.030), c.a), smoothstep(0.45, 0.8, sp) * 0.85);
    let q = (c.xy * 2.0 - 1.0) * 1.5 + (cs.xy * 2.0 - 1.0) * (0.6 + 0.9 * fl); let cn = normalize(g.N * 0.8 + vec3f(-q.x, 0.55, -q.y)); let cao = mix(mix(1.05, 0.18, sat(dep * 1.15)), 0.55, fl) * (0.6 + 0.8 * cs.b);
    alb = mix(alb, ca, cf); N = normalize(mix(N, cn, cf)); ao = mix(ao, min(cao, 1.0), cf); rough = mix(rough, 0.95, cf); veg = mix(veg, 0.55, cf); cfo = cf; STND *= 1.0 - cf; } }
  // thin new snow: the mask gives the amount, rock relief decides where it lies
  let sn = sat((g.snow - 0.40 - (h1 - 0.5) * 0.9 - (h2 - 0.5) * 0.7 + (b.r - 0.5) * 0.3 + (0.95 - FOLD) * 0.6) * 3.2 + 0.5) * smoothstep(0.02, 0.15, g.snow) * (1.0 - 0.6 * cfo);
  if (sn > 0.0) { alb = mix(alb, vec3f(0.66, 0.685, 0.72), sn * (0.72 + 0.28 * g.snow)); N = normalize(mix(N, g.N, sn * 0.6)); ao = mix(ao, 1.0, sn * 0.7); rough = mix(rough, 0.7, sn); veg *= 1.0 - sn; }
  let W = sat(frame.wet * 0.75 + g.wet * 0.5) * (1.0 - sn); alb *= mix(1.0, 0.58, W * (1.0 - 0.35 * veg));
  if (g.road < 7.5) { let far = smoothstep(G.cam.w * 0.94, G.cam.w, d); let e = max(d * 0.0006, 0.3); let as_ = (1.0 - smoothstep(3.7 - e, 3.7 + e, g.road)) * far; alb = mix(alb, vec3f(0.09, 0.082, 0.072), (1.0 - smoothstep(5.2, 7.0, g.road)) * far * 0.7); alb = mix(alb, vec3f(0.032, 0.032, 0.034), as_); rough = mix(rough, 0.24, as_); N = normalize(mix(N, vec3f(0.0, 1.0, 0.0), as_)); }
  var S: Surface; S.rel = g.rel + up_; S.N = N; S.albedo = alb; S.rough = rough; S.f0 = vec3f(mix(0.012, 0.03, rk)); S.ao = ao * (0.22 + 0.78 * SKYV) * (1.0 + frame.fine.z * (0.15 + 1.15 * smoothstep(0.52, 0.90, N.y))) /* treads and rubble lie open to the bright sky, the steps between them do not: in open shade this is what draws the beds */; S.trans = alb * veg * 0.8; return S;
}
fn near_shade(g: GIn, px: vec3f, py: vec3f) -> Surface {
  let P = vec3f(g.rel.x + G.cam.x, g.rel.y + frame.camPos.y, g.rel.z + G.cam.y); let w = (g.rel + frame.camPos).xz;
  let o1 = textureSampleLevel(arrN, sRep, w / 40.96, 2, 3.0); let o2 = textureSampleLevel(arrN, sRep, w.yx / 13.653333, 5, 3.0); let o3 = textureSampleLevel(arrN, sRep, w / 128.0, 4, 2.0); // organic patches from texture heights
  let m1 = saturate(vec3f((o1.w - 0.5) * 2.4 + 0.5, (o3.w - 0.5) * 2.6 + 0.5, (o3.x - 0.5) * 2.5 + 0.5)); let m2 = saturate(vec3f((o2.w - 0.5) * 2.4 + 0.5, (o2.x - 0.5) * 2.5 + 0.5, (o1.y - 0.5) * 2.5 + 0.5)); let mac = m1.r * 0.5 + m2.r * 0.5;
  // flat layers lie on the ground up to 35 degrees; steeper than that they are projected from the side, with the height stretched to the length of the slope, so nothing smears downhill. 0.75 on the diagonals keeps every tile whole over the 256 m of G.cam
  var Ua = vec3f(1.0, 0.0, 0.0); var Va = vec3f(0.0, 0.0, 1.0); var Vn = Va; let ny = g.N.y + (mac - 0.5) * 0.10; if (ny < 0.82) { Va = vec3f(0.0, select(-1.41, -1.08, ny < 0.56), 0.0); Vn = -normalize(vec3f(0.0, 1.0, 0.0) - g.N * g.N.y); let ax = abs(g.N.x); let az = abs(g.N.z); if (min(ax, az) > (0.414 + (m2.r - 0.5) * 0.22) * max(ax, az)) { Ua = vec3f(0.75, 0.0, select(0.75, -0.75, g.N.x * g.N.z > 0.0)); } else if (ax > az) { Ua = vec3f(0.0, 0.0, 1.0); } }
  var q0 = vec2f(dot(P, Ua), dot(P, Va)); let qx = vec2f(dot(px, Ua), dot(px, Va)); let qy = vec2f(dot(py, Ua), dot(py, Va));
  gSeam = vn4(w / 3.2).r * 8.0 + m1.g * 5.0;
  let mc = textureSampleLevel(noiseTex, sRep, w / 32768.0 + 0.11, 0.0); let slope = 1.0 - smoothstep(0.72, 0.93, g.N.y);
  let Pw = vec3f(w.x, g.rel.y + frame.camPos.y, w.y); let md = textureSampleGrad(arrN, sRep, vec2f(dot(Pw, Ua), dot(Pw, Va)) / 20.48, 1, qx / 20.48, qy / 20.48); let me = textureSampleGrad(arrN, sRep, vec2f(dot(Pw, Va), dot(Pw, Ua)) / 8.192, 0, qx.yx / 8.192, qy.yx / 8.192); // blocks and ledges of 1-8 m
  var rill = 0.0; var rtl = 0.0; if (slope > 0.05) { let ru = vec2f(dot(Pw, Ua) / 420.0, Pw.y / 1500.0) + vec2f((mc.b - 0.5) * 0.03 + (m1.r - 0.5) * 0.012, (m2.r - 0.5) * 0.004); let a = textureSampleLevel(noiseTex, sRep, ru, 0.0); let b = textureSampleLevel(noiseTex, sRep, ru + vec2f(0.0021, 0.0), 0.0); rill = (a.r * 0.65 + a.g * 0.35 - 0.5) * 2.0; rtl = (b.r * 0.65 + b.g * 0.35 - a.r * 0.65 - a.g * 0.35) * 1.3; }
  let cutk = 1.0 - 0.35 * g.cut; let wild = slope * cutk * (1.0 - g.gravel);
  let mh = md.w * 0.6 + me.w * 0.4; let ledge = sat((md.y - 0.5) * 2.0 + (me.x - 0.5) * 1.2); let mids = (Ua * ((md.x - 0.5) * 2.4 + (me.y - 0.5) * 1.5) - Vn * ((md.y - 0.5) * 2.4 + (me.x - 0.5) * 1.5)) * cutk * slope - Ua * rtl * wild;
  let stones = slope * smoothstep(0.60, 0.80, m1.r * 0.6 + m2.g * 0.3 + (mc.a - 0.5) * 0.5 + 0.08); // ribs of rock and rubble breaking the turf on steep ground
  let turf = cutk * smoothstep(0.16, 0.44, ledge * 0.9 + (0.55 - mh) * 1.2 + (m1.r - 0.5) * 0.45 + (m2.b - 0.5) * 0.30 + (mc.b - 0.5) * 0.4 - rill * 0.30); // grass and moss sit on ledges and in cracks
  let rock = max(g.rock * (1.0 - 0.92 * turf), stones * 0.75 * (1.0 - g.gravel)); let scree = max(g.scree, slope * smoothstep(0.50, 0.78, m2.r * 0.6 + m1.b * 0.5 - 0.05 + rill * 0.35 * wild) * 0.8);
  var leaf = 0.0; let solid = rock > 0.80; let gr = max(max(g.grass, 0.62 * sat(1.3 - scree - rock)), turf * g.rock) * (1.0 - g.gravel) * (1.0 - 0.55 * scree); let ff = max(sat(max(g.stand * 1.35, g.forest * 1.2) - 0.22 + (m2.b - 0.5) * 0.7) * (1.0 - g.gravel), g.litter);
  var alb = C_EARTH; var n = vec2f(0.0); var rough = 0.8; var h = 0.5; var ao = 1.0; var veg = 0.0; var moss = 0.0;
  if (!solid) { let L = lay(select(4, 9, PEB), q0 / 1.6, qx / 1.6, qy / 1.6, 0.0); alb = L.a.rgb * mix(C_EARTH, C_GRAVEL, sat(g.gravel * 2.0)); n = L.n.xy * select(1.1, 0.45, PEB) /* round stones in a low sun: with full relief every one of them is half black, and that reads as a pattern */; rough = max(L.n.z, 0.8); h = L.n.w; ao = L.a.a;
    if (scree > 0.12) { let B = land(2, vec2f(dot(vec3f(w.x, P.y, w.y), Ua), dot(vec3f(w.x, P.y, w.y), Va)) / LTILE, qx / LTILE, qy / LTILE, m2.g * 6.0 + m1.b * 7.0); let k = sat((scree * 1.5 - 0.62 + (B.h - 0.33) * 1.6 + (mac - 0.5) * 0.7) * 3.0) * (1.0 - g.gravel); alb = mix(alb, B.c * 1.35 * (0.5 + 0.5 * L.a.rgb), k); n = mix(n, B.n + L.n.xy * 0.5, k); rough = mix(rough, 0.76, k); h = mix(h, B.h + 0.2, k); ao = mix(ao, mix(0.45, 1.0, smoothstep(0.12, 0.42, B.h)), k); }
    if (gr > 0.05) { let q = lay(3, q0 / 3.2, qx / 3.2, qy / 3.2, 0.6); let k = sat((gr * 1.7 - 0.30 + (q.n.w - h) * 0.8 + (mac - 0.5) * 0.9) * 2.6);
      let tint = meadow(mc, m2.b * 0.6 + m1.r * 0.4, m2.g * 0.5 + m2.r * 0.5, g.wet + g.forest * 0.5) * (0.72 + 0.56 * m2.r); alb = mix(alb, q.a.rgb * tint, k); n = mix(n, q.n.xy * 1.2, k); rough = mix(rough, 0.85, k); h = mix(h, q.n.w, k); ao = mix(ao, q.a.a, k); veg = k;
    }
    if (ff > 0.05) { let ms = WOOD * smoothstep(0.40, 0.58, m1.b * 0.48 + m2.r * 0.32 + m2.g * 0.20 - 0.16 * GOLD) > ign_t(gPx + 3.0) * 0.96 + 0.02; /* cushions of moss between the needles */ let q = lay(select(5, 6, ms), q0 / 2.56, qx / 2.56, qy / 2.56, 0.5); let k = sat((ff * 1.6 - 0.3 + (q.n.w - h) * 0.6) * 2.8);
      let fc = select(mix(C_FLOOR, mix(vec3f(0.130, 0.074, 0.026), vec3f(0.230, 0.128, 0.036), WOOD), GOLD * 0.8) * mix(vec3f(1.0), vec3f(0.80, 1.12, 0.72), smoothstep(0.45, 0.75, m2.g)) * (1.0 + (0.20 + 0.8 * GOLD) * WOOD), mix(vec3f(0.112, 0.148, 0.046), vec3f(0.190, 0.186, 0.056), m2.b) * (0.45 + 0.75 * q.a.a), ms); alb = mix(alb, q.a.rgb * fc, k); if (ms) { veg = 0.8; moss = k; } else { leaf = k * WOOD; } n = mix(n, q.n.xy, k); rough = mix(rough, q.n.z, k); h = mix(h, q.n.w, k); ao = mix(ao, q.a.a, k); veg *= 1.0 - k; } }
  let clump = (1.0 - g.gravel) * (1.0 - smoothstep(250.0, 700.0, g.dist) * 0.6); let tuft = smoothstep(0.52, 0.74, m2.r * 0.55 + m2.b * 0.25 + m1.g * 0.25 - 0.02); alb *= mix(1.0, mix(1.15, 0.55, tuft), clump * (0.30 + 0.60 * slope) * (1.0 - 0.6 * ff)) * (1.0 - 0.26 * wild * smoothstep(0.05, 0.5, -rill)); // darker cushions of heather and juniper with bleached grass between
  let detail = 1.0 - 0.6 * smoothstep(60.0, 500.0, g.dist);
  let hum = ((o1.xy - 0.5) * 2.2 + (o2.yx - 0.5) * vec2f(1.6, -1.6)) * (1.0 - g.gravel) * (0.35 + 0.65 * slope); let Ng = normalize(g.N + vec3f(hum.x, 0.0, -hum.y) + mids * (0.25 + 0.75 * rock)); // hummocks, terracettes and rills between the 4 m relief and the grass
  var N = normalize(Ng + (Ua * n.x - Vn * n.y) * detail * 0.9);
  // rock: the same projection along the slope (it used to be three planes, and smeared between them)
  let rk = sat((rock * 1.5 - 0.25 + (0.5 - h) * 0.5 + (mac - 0.5) * 0.5) * 2.6);
  if (rk > 0.01) { let l = select(0, 1, m1.b > 0.66); let sc = 0.46875; let q = lay(l, q0 * sc, qx * sc, qy * sc, 0.75); var ca = q.a; let cr = q.n.zw; var on = Ua * q.n.x - Vn * q.n.y;
    if (g.dist < 60.0) { let e = textureSampleGrad(arrN, sRep, q0.yx * 1.875, 0, qx.yx * 1.875, qy.yx * 1.875); let k = 1.0 - smoothstep(22.0, 60.0, g.dist); on += (Ua * (e.y * 2.0 - 1.0) - Vn * (e.x * 2.0 - 1.0)) * 0.55 * k; ca = vec4f(ca.rgb * mix(1.0, 0.45 + 1.1 * e.w, 0.75 * k), ca.a); }
    let tone = rock_tone(g.rel.y + frame.camPos.y, w, mc, mix(m1.g * 0.5 + m2.r * 0.5, mh, 0.7 * cutk));
    alb = mix(alb, ca.rgb * tone, rk); rough = mix(rough, cr.x, rk); ao = mix(ao, ca.a, rk); N = normalize(mix(N, normalize(g.N + vec3f(hum.x, 0.0, -hum.y) * 0.4 + mids + on * 1.5 * detail), rk)); veg *= 1.0 - rk; }
  if (g.snow > 0.02) { let k = sat((g.snow * 1.5 - 0.3 + (0.5 - h) * 0.35 + (N.y - 0.75) * 0.8) * 3.0) * smoothstep(0.34, 0.62, g.N.y * 0.7 + N.y * 0.3 + (h - 0.5) * 0.30 + (m1.r - 0.5) * 0.12) /* it does not hold on steep rock */; alb = mix(alb, vec3f(0.66, 0.685, 0.72), k); rough = mix(rough, 0.62, k); N = normalize(mix(N, g.N, k * 0.7)); ao = mix(ao, 1.0, k); veg *= 1.0 - k; }
  // rain-wet: darker, glossier; thin gullies and the road verge hold more water
  let W = sat(frame.wet * 0.75 + g.wet * 0.5) * (1.0 - g.snow); alb *= mix(1.0, 0.52, W * (1.0 - 0.45 * veg)); rough = mix(rough, max(rough * 0.62, mix(0.56, 0.42, rk)), W * (1.0 - 0.6 * veg) * (0.55 + 0.45 * sat(1.0 - h * 1.4)));
  var f0 = mix(mix(0.012, 0.030, max(rk, leaf)), 0.03, g.snow); var mt = vec3f(0.0); let mk = moss * (1.0 - rk) * (1.0 - sat(g.snow * 2.0)) * (1.0 - smoothstep(MOSS_NEAR, MOSS_FAR, g.dist)); // cushions of moss in the woods
  if (mk > 0.01) { mt = moss_soft(mk, q0, qx, qy, Ua, Vn, -g.rel / g.dist, W, &N, &alb, &ao, &rough); f0 = mix(f0, mix(MOSS_F0, MOSS_F0_WET, W), mk); }
  rough = max(rough, 0.34 + 0.26 * smoothstep(50.0, 400.0, g.dist)); ao *= (0.72 + 0.28 * smoothstep(0.15, 0.6, mac)) * mix(1.0, 0.45 + 0.8 * smoothstep(0.2, 0.7, mh), slope * cutk * (0.4 + 0.6 * rk));
  var S: Surface; S.rel = g.rel; S.N = N; S.albedo = alb; S.rough = rough; S.f0 = vec3f(f0); S.rough = mix(S.rough, min(S.rough, 0.46), leaf * frame.wet * (1.0 - smoothstep(30.0, 90.0, g.dist))); /* wet needles shine against the light */ S.ao = ao * (1.0 - 0.32 * (1.0 - 0.7 * WOOD) * smoothstep(0.15, 0.7, g.stand)) * mix(0.25 + 0.75 * SKYV, 1.0, 0.5 * WOOD); S.trans = alb * (veg * mix(0.25, 1.7, smoothstep(0.35, 0.75, h)) + mt); return S;
}
fn cut_shade(rel: vec3f, N: vec3f, T: vec3f, B: vec3f, cuv: vec2f, cx: vec2f, cy: vec2f, rk: f32, dep: f32, up: f32, n: vec4f, nn: vec4f, drip: f32) -> Surface { // a road cutting: relief baked by tools/geo/ground.c, one planar projection along the face
  let w = (rel + frame.camPos).xz; let y = rel.y + frame.camPos.y; let d = length(rel); var e = textureSampleGrad(arrN, sRep, cuv, 7, cx, cy); var m = 1.0;
  if (rk < 0.97) { let q = textureSampleGrad(arrN, sRep, cuv, 8, cx, cy); m = sat((rk - 0.5) * 3.2 + (e.b - q.b) * 2.0 + 0.5); e = mix(q, e, m); }
  var r2 = e.xy * 2.0 - 1.0; let fin_ = 1.0 - 0.45 * smoothstep(80.0, 600.0, d); let bq = textureSampleGrad(arrN, sRep, cuv.yx * vec2f(3.0, 4.0) + 0.31, 0, cx.yx * vec2f(3.0, 4.0), cy.yx * vec2f(3.0, 4.0)); let bl = bq.w - 0.5; r2 = clamp(r2 * 1.12 + (bq.yx - 0.5) * 0.85 * (0.4 + 0.6 * m), vec2f(-0.96), vec2f(0.96)); /* blocks of about a metre, broken out along the joints */ let Nr = normalize(T * r2.x + B * r2.y + N * sqrt(max(1.0 - dot(r2, r2), 0.06)) * 0.85); let mac = textureSampleLevel(noiseTex, sRep, w / 32768.0 + 0.11, 0.0);
  gSeam = mac.a * 9.0 + n.b * 1.7 + nn.b * 0.25; /* turned pieces of a metre or two: smaller ones showed as a patchwork of blocks from close by */ let uv = cuv * vec2f(6.0, 4.0); let dx = cx * vec2f(6.0, 4.0); let dy = cy * vec2f(6.0, 4.0); var alb: vec3f; var n2: vec2f; var h: f32; var ao: f32; var rough: f32; let k0 = ign_t(gPx + 5.0);
  if (m > k0) { let bd = n.a * 0.6 + mac.r * 0.5 > 0.66; let us = select(2.4375, 1.3, bd); let q = lay(select(0, 1, bd), uv * us, dx * us, dy * us, 0.6); h = q.n.w; ao = q.a.a; rough = q.n.z; n2 = q.n.xy; alb = q.a.rgb * rock_tone(y, w, mac, e.b * 0.8 - 0.10 + h * 0.35 + bl * 0.55); }
  else { let q = lay(4, uv * 2.5, dx * 2.5, dy * 2.5, 0.6); h = q.n.w; ao = q.a.a; rough = q.n.z; n2 = q.n.xy * 0.8; alb = q.a.rgb * mix(C_EARTH * 1.05, C_SCREE * 0.78, sat(0.30 + (e.b - 0.5) * 3.0 + (n.g - 0.5) * 0.9 + smoothstep(0.5, 1.8, dep) * 0.35)); alb *= mix(0.45, 1.0, smoothstep(0.15, 0.75, dep + (nn.g - 0.5) * 0.4)); } // humus under the sod, paler stony earth below
  if (d < 45.0) { let q = textureSampleGrad(arrN, sRep, uv.yx * 4.3, 0, dx.yx * 4.3, dy.yx * 4.3); let k = 1.0 - smoothstep(18.0, 45.0, d); n2 += (q.yx * 2.0 - 1.0) * 0.5 * k; alb *= mix(1.0, 0.5 + 1.0 * q.w, 0.7 * k); }
  var N2 = normalize(Nr + (T * n2.x + B * n2.y) * 0.95 * fin_); var veg = 0.0;
  // sod on the lip, moss and grass on the ledges, more where it is damp
  let led = smoothstep(0.52, 0.80, Nr.y) * smoothstep(0.38, 0.60, n.r * 0.5 + nn.g * 0.3 + mac.g * 0.35 - 0.02); let tk = sat((max(led, smoothstep(0.42, 0.02, dep)) - 0.35 + (0.5 - h) * 0.5) * 2.8);
  if (tk > 0.02) { let q = lay(3, uv * 1.328125, dx * 1.328125, dy * 1.328125, 0.5); let c = mix(meadow(mac, nn.r, n.b, 0.5), vec3f(0.034, 0.046, 0.016), led * smoothstep(0.35, 0.65, nn.b)); alb = mix(alb, q.a.rgb * c, tk); N2 = normalize(mix(N2, Nr + (T * q.n.x + B * q.n.y) * 0.9, tk)); ao = mix(ao, q.a.a, tk); rough = mix(rough, 0.86, tk); veg = tk; }
  let oc = mix(0.80, e.a, fin_ * 0.35 + 0.65) * mix(1.0, 0.62 + 0.76 * sat(bq.w * 1.25), 0.75 * m); alb *= (0.42 + 0.72 * oc) * (1.0 - 0.45 * drip * (1.0 - veg)); let W = sat(frame.wet * 0.85 + drip * 0.5); alb *= mix(1.0, 0.56, W * (1.0 - 0.45 * veg)); rough = mix(rough, mix(0.62, 0.40, max(m * (1.0 - h) * 0.7, drip)), W * (1.0 - 0.75 * veg)); rough = max(rough, 0.40 + 0.22 * smoothstep(40.0, 300.0, d)); // wet limestone is satin: harder highlights turn a backlit face into foil
  var S: Surface; S.rel = rel; S.N = N2; S.albedo = alb; S.rough = rough; S.f0 = vec3f(mix(0.012, 0.024, m * (1.0 - veg)) * (0.45 + 0.55 * oc)); S.ao = ao * oc * mix(oc, 1.0, 0.5 * frame.fine.z) * (0.62 + 0.38 * smoothstep(0.0, 2.6, up)) * valley(N); S.trans = alb * veg * 0.9; return S;
}
// Black water of the moor, dead calm: the sky, and what stands on the far side, seen in a mirror that is nearly edge-on
fn bog_water(g: GIn, w: vec2f, pv: f32) -> vec3f {
  let d = g.dist; let V = -g.rel / d; let t = frame.time; let rp = (textureSampleLevel(noiseTex, sRep, (w + vec2f(0.5, 0.3) * t) / 62.0, 0.0).rg + textureSampleLevel(noiseTex, sRep, (w.yx - vec2f(0.2, 0.4) * t) / 23.0, 0.0).gb - 1.0) * 0.030 / (1.0 + d * 0.03); // a breath of wind
  let N = normalize(vec3f(rp.x, 1.0, rp.y)); var R = reflect(-V, N); R.y = max(abs(R.y), 0.012); var L = env_specular(R, 0.035); var q = 9.0; let E = env_diffuse(vec3f(0.0, 1.0, 0.0));
  for (var i = 0; i < 6; i++) { let p = g.rel + R * q; let u = p.xz + frame.camPos.xz; var gy = textureLoad(hTex, vec2i(floor(u / 16.0)) & vec2i(511), 2).r - frame.camPos.y - 1.9; if (p.y > gy && p.y < gy + 11.0) { gy += 11.0 * textureSampleLevel(mBTex, sRep, u / WORLD, 3.0).r; } if (p.y < gy) { /* the water lies that much below the map */ L = apply_fog(vec3f(0.030, 0.029, 0.018) * E, p); break; } q *= 2.15; } // hills and woods
  let tip = tvn(w * 13.0 + R.xz * 9.0, 7168, 177u); let bank = pool_at(w + R.xz * min((0.10 + 0.34 * tip * tip) / R.y, 6.0)); L = mix(L, vec3f(0.045, 0.040, 0.024) * E, 0.85 * smoothstep(0.10, -0.25, bank)); // the bank and its sedge mirror in the water before them
  let F = 0.02 + 0.98 * pow(1.0 - sat(V.y + 0.045), 5.0); /* a surface that is not quite flat never becomes a full mirror */ let body = mix(vec3f(0.040, 0.027, 0.013), vec3f(0.006, 0.006, 0.005), smoothstep(0.0, 0.5, pv)) * E; // peat below: brown at the rim, black further out
  return apply_fog(body * (1.0 - F), g.rel) + L * F * gT; }
fn pale(c: vec3f, k: f32) -> vec3f { return mix(c, luma(c) * vec3f(2.75, 2.25, 1.40), 0.75 * k); }
// inside fog light comes from everywhere: the ground below it is not as dark as in clear air
fn fog_lift() -> f32 { return 1.0 + 2.0 * (1.0 - exp(-9.0 * envSH[4].w)); }
var<private> FILL: vec3f = vec3f(0.0);
// grass, moss and needles seen towards a bright sky or bright fog let its light through at their tips: without it the ground before the light is a black cut-out
fn tips(g: GIn, S: Surface, k: f32) { if (k > 0.004) { let v = g.rel / g.dist; let u = normalize(vec3f(v.x, 0.10, v.z)); let f = fog_at(u * 500.0); var L1 = f.rgb; if (f.a > 0.08) { L1 += env_specular(u, 0.45) * f.a; } FILL = S.albedo * L1 * (k * (1.0 - frame.fine.z) * (0.35 + 0.65 * S.ao)); } }
// Beyond the last shadow map the woods still have to shade their own floor: without it every wooded slope between 200 m and the painted forest lay in full sun, and that bright band moved along with the car.
var<private> STND: f32 = 0.0;
fn wood_sun(S: Surface) -> f32 { if (STND < 0.02) { return 1.0; } let c = (frame.cascades[2] * vec4f(S.rel, 1.0)).xyz; let k = max(smoothstep(0.68, 0.87, max(abs(c.x), abs(c.y))), smoothstep(0.86, 0.98, c.z)); return mix(1.0, exp(-1.05 * STND / max(dot(S.N, frame.sunDir), 0.16)), k); }
fn lit(S: Surface) -> vec4f { gSh = wood_sun(S); if (WATER.a > 0.998) { return vec4f(WATER.rgb, 0.05); } var c = amb_out(shade(S)); if (FILL.x > 0.0) { let l = luma(c.rgb); c = vec4f(c.rgb + FILL * gT, c.a); c.a *= l / max(luma(c.rgb), 1e-5); } return mix(c, vec4f(WATER.rgb, 0.05), WATER.a); }
fn ground_shade(g: GIn) -> Surface { return ground_mat(g, dpdx(g.rel), dpdy(g.rel)); }
// beside the lakes (src/lake.js): gravel and stones instead of turf up to a metre above the water, wet and dark at its edge, brown algae below it. One read, and only for ground that lies low enough
fn ground_mat(g0: GIn, px: vec3f, py: vec3f) -> Surface { STND = g0.stand; let y = g0.rel.y + frame.camPos.y - G.cam.z; if (y > 2.2) { return ground_dry(g0, px, py); } let w = (g0.rel + frame.camPos).xz; let k = 1.0 - textureSampleLevel(rTex, sRep, w / WORLD, 0.0).a; if (k < 0.02) { return ground_dry(g0, px, py); }
  let a = vn4(w / 6.0 + 2.0); let b = vn4(w.yx / 1.3 + 7.0); let up = y + (a.r - 0.5) * 1.1 + (b.r - 0.5) * 0.35; let beach = k * (1.0 - smoothstep(0.55, 1.25, up)); var g = g0; let st = smoothstep(0.36, 0.60, a.g * 0.65 + b.g * 0.35 - 0.10 * y);
  PEB = beach > 0.02 && a.a * 0.55 + b.a * 0.45 + 0.35 * exp(-sq((y - 0.05) / 0.35)) - 0.10 * y + (ign_t(gPx + 61.0) - 0.5) * 0.12 > 0.58; g.gravel = max(g.gravel, beach * (1.0 - 0.55 * st)); g.scree = max(g.scree, 0.8 * beach * st); g.grass *= 1.0 - beach; g.stand *= 1.0 - beach; g.litter *= 1.0 - beach; g.forest *= 1.0 - beach; g.wet = max(g.wet, k * (1.0 - smoothstep(0.3, 1.4, up)));
  var S = ground_dry(g, px, py); S.albedo *= mix(1.0, 0.72 + 0.60 * (a.b * 0.6 + b.g * 0.4), beach); let soak = k * (1.0 - smoothstep(0.05, 0.42, y + (b.b - 0.5) * 0.22)); S.albedo *= mix(1.0, 0.44, soak); if (y > 0.0) { S.rough = mix(S.rough, max(S.rough * 0.5, 0.20), soak); S.f0 = mix(S.f0, vec3f(0.024), soak); } else { S.albedo *= mix(vec3f(1.0), vec3f(1.05, 0.98, 0.66), k * smoothstep(0.0, -0.9, y)); S.rough = 0.95; S.f0 = vec3f(0.0); S.trans = vec3f(0.0); } return S; }
fn ground_dry(g: GIn, px: vec3f, py: vec3f) -> Surface { // the hand-over is dithered, so a pixel pays for one material only
  stretch_at((g.rel + frame.camPos).xz, clamp(log2(g.dist / 2600.0), 0.0, 3.0));
  let open = MOOR > 0.12 + 0.76 * ign_t(gPx + 23.0); let away = select(smoothstep(G.k.z, G.k.w, g.dist), smoothstep(70.0, 210.0, g.dist), open);
  if (BOG > 0.3 && open && g.N.y > 0.958 && g.gravel < 0.6 && g.rel.y + frame.camPos.y > G.cam.z + 2.2) { let w = (g.rel + frame.camPos).xz; let pv = pool_at(w) - (1.0 - BOG) * 1.3 - sat(3.0 - BOG * 6.0) * 2.0 - sat((0.993 - g.N.y) * 40.0) * 2.5 - g.gravel * 2.0; let k = sat(pv / clamp(0.05 + g.dist * 0.0022, 0.05, 0.5) + 0.5); RIM = BOG * (1.0 - smoothstep(0.05, 0.45, abs(pv)));
    if (k > 0.002) { WATER = vec4f(bog_water(g, w, pv), k); if (k > 0.998) { return Surface(g.rel, vec3f(0.0, 1.0, 0.0), vec3f(0.004), 0.5, vec3f(0.02), 0.5, vec3f(0.0)); } } }
  let fen = smoothstep(0.08, 0.22, BOG) * (1.0 - smoothstep(0.32, 0.60, BOG)); // bleached sedge, no pools
  if (open && away <= ign_t(gPx + 17.0) * 0.98 + 0.01) { var S = moor_shade(g, px, py); if (fen > 0.0) { S.albedo = pale(S.albedo, fen); tips(g, S, 1.1 * fen); } return S; }
  if (away > ign_t(gPx + 17.0) * 0.98 + 0.01) { var S = far_shade(g, px, py); let k = mix(1.0, select(FOLD, fold_(), open), smoothstep(50.0, 240.0, g.dist)); S.ao = min(S.ao * k, 1.0); S.albedo *= mix(1.0, k, mix(0.35, 0.50, smoothstep(200.0, 500.0, g.dist))); return S; }
  var S = near_shade(g, px, py); S.albedo *= fog_lift(); if (fen > 0.0) { S.albedo = pale(S.albedo, fen); } tips(g, S, max(1.1 * fen, 0.45 * WOOD) * (1.0 - g.gravel)); if (g.dist > 60.0) { let k = mix(1.0, FOLD, smoothstep(60.0, 260.0, g.dist)); S.ao = min(S.ao * k, 1.0); S.albedo *= mix(1.0, k, 0.35); } return S;
}
`;
export const PATCH_WGSL = /* wgsl */`
@group(3) @binding(0) var<storage, read> inst: array<vec4f>; // rel x, rel z, size, level
fn lod_range(l: f32) -> f32 { return select(3.9, 2.8, l < 1.5); } // same numbers in terrain.js
struct V { @builtin(position) p: vec4f, @location(0) rel: vec3f, @location(1) uv: vec2f, @location(2) st: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = inst[ii]; let g0 = vec2f(f32(vi % 41u), f32(vi / 41u)); let r = I.z * lod_range(I.w); let d0 = length(I.xy + g0 / 40.0 * I.z); let k = sat((d0 / r - 0.70) / 0.27) * select(1.0, 0.0, I.w > 5.5);
  let m = select(2.0, 4.0, frame.storm.w > 1.65); let g = g0 - fract(g0 / m) * m * k; /* a small picture draws every second point (terrain.js) */ let xz = I.xy + g / 40.0 * I.z; let w = xz + frame.camPos.xz; let uv = w / WORLD; let d = length(xz);
  let lv = I.w + k - select(1.3, 0.3, m > 3.0); var y = 0.0; if (I.w < 2.5) { y = hgt_lod(w, lv); if (I.w > 1.5 && k > 0.0) { y = mix(y, hgt_far(w, lv), k); } } else { y = hgt_far(w, lv); } // smooth cubic near, plain filtering where a cell is wider than the texel
  let cov = textureSampleLevel(rTex, sRep, uv, 0.0).g * 63.75; y -= smoothstep(1.0, 7.0, cov) * (1.6 + d * 0.006) * (1.0 - smoothstep(G.cam.w * 0.93, G.cam.w, d));
  if (cov > 2.0) { stretch(w); y -= BOG * 0.9 * smoothstep(2.0, 8.0, cov); } // under the sunken bog of the corridor
  y += textureSampleLevel(mBTex, sRep, uv, 0.0).r * smoothstep(G.k.x, G.k.y, d) * (3.0 + 7.0 * textureSampleLevel(noiseTex, sRep, w / 2600.0, 0.0).r) * smoothstep(8.0, 20.0, textureSampleLevel(rTex, sRep, uv, 0.0).r * 63.75);
  var o: V; o.st = 0.0; if (d < 3200.0) { o.st = stand_of(w, textureSampleLevel(mBTex, sRep, uv, 0.0).r, textureSampleLevel(rTex, sRep, uv, 0.0).r * 63.75); } o.rel = vec3f(xz.x, y - frame.camPos.y, xz.y); o.p = clip_of(o.rel); o.uv = uv; return o;
}
@fragment fn fs(v: V) -> Out {
  gPx = v.p.xy; let d = length(v.rel); let gr = textureSampleBias(gTex, sRep, v.uv, -0.6).xy * mix(1.06, 1.38, smoothstep(120.0, 500.0, d)); /* from afar the light has to do what the eye does with two eyes nearby */ let a = textureSample(mATex, sRep, v.uv); let b = textureSample(mBTex, sRep, v.uv); let r = textureSample(rTex, sRep, v.uv);
  var g: GIn; g.rel = v.rel; g.N = normalize(vec3f(-gr.x, 1.0, -gr.y)); g.rock = a.r; g.scree = a.g; g.grass = a.b; g.forest = b.r; g.snow = b.g; g.wet = b.b; g.gravel = 0.0; g.cut = 0.0; g.dist = d; g.road = r.r * 63.75; g.stand = v.st; g.litter = 0.0; RILL = a.a; FEED = b.a;
  let S = ground_shade(g); return Out(lit(S), velocity_of(v.rel, v.rel + frame.camDelta));
}
`;
export const STRIP_WGSL = FORM_WGSL + /* wgsl */`
@group(3) @binding(0) var<storage, read> inst: array<vec4f>; // s0, length, side, lod
override ROWS: f32 = 64.0; override COLS: f32 = 84.0;
struct SP { rel: vec3f, b: f32, cut: f32, up: f32, n10: f32, dep: f32, rk: f32, tal: f32, uv: vec2f, f: vec3f };
fn strip_nat(s: f32, d: f32) -> f32 { let n = vec2i(textureDimensions(stripTex)); let u = s / (roadInfo.y * 2.0); let x = i32(floor(u)); let fx = u - floor(u); let q = clamp(d / 1.5 + 47.0, 0.0, 93.99); let y = i32(q); let fy = q - f32(y); let x0 = ((x % n.x) + n.x) % n.x; let x1 = (x0 + 1) % n.x;
  return mix(mix(textureLoad(stripTex, vec2i(x0, y), 0).r, textureLoad(stripTex, vec2i(x1, y), 0).r, fx), mix(textureLoad(stripTex, vec2i(x0, y + 1), 0).r, textureLoad(stripTex, vec2i(x1, y + 1), 0).r, fx), fy); }
fn strip_pos(s: f32, sg: f32, u: f32, det: f32) -> SP {
  let P = road_at(s); let R = sg > 0.0; let w = select(P.w.x, P.w.y, R); let ext = select(P.e.x, P.e.y, R); let nf = f32(arrayLength(&faceBuf)); var fu = s / (roadInfo.y * 2.0); fu -= nf * floor(fu / nf); let fi = u32(fu) % u32(nf); let fc = mix(faceBuf[fi], faceBuf[(fi + 1u) % u32(nf)], fract(fu));
  let rest = ext - w - 2.6; let fw = min(select(fc.x, fc.y, R), rest * 0.6); var a = w - 0.15 + u * 13.75; if (u > 0.2) { a = w + 2.6 + (u - 0.2) / 0.44 * fw; } if (u > 0.64) { let t = (u - 0.64) / 0.36; a = w + 2.6 + fw + (t * 0.4 + 0.6 * t * t) * (rest - fw); }
  let d = sg * a; let b = a - w; let nat = strip_nat(s, d); let wn = smoothstep(9.0, 13.0, a); var y = road_y_nat(P, s, d, nat, wn) - 0.02 * (1.0 - smoothstep(0.75, 1.30, b)) /* the edge of the road lies over it (roadsurface.js) */;
  // is the profile on the cut line here?
  let tb = tan(P.bank); let cr = 0.013 * (1.0 - min(1.0, abs(P.bank) / 0.045)); let ye = -sg * w * tb - cr * (sqrt(w * w + 0.25) - 0.5); let s0 = clamp(-sg * tb, -0.05, 0.02) - 0.025; let N10 = select(P.n.x, P.n.y, R); let cs = select(P.c.x, P.c.y, R);
  let lin = mix(ye + s0 * 1.3, N10, (b - 1.3) / max(1.0, 10.5 - w - 1.3)); let cutl = ye + s0 * b + 0.10 * max(0.0, b - 1.3) + cs * rd_softp(b - 2.5); let dep = mix(lin, nat, wn) - cutl; let cut = smoothstep(-0.25, 0.9, dep) * smoothstep(2.2, 3.0, b);
  var rel = P.rel + vec3f(P.right.x * d, y, P.right.y * d); let W = rel.xz + frame.camPos.xz;
  let t = smoothstep(ext - 9.0, ext - 1.5, a); if (t > 0.0) { rel.y = mix(rel.y, hgt(W, 0) - frame.camPos.y, t); }
  let y0 = rel.y; rel.y += (1.0 - cut) * (1.0 - t) * smoothstep(1.4, 5.0, b) * ((rd_n2(W.x / 2.1, W.y / 2.1, 61u) - 0.5) * 0.26 + (rd_n2(W.x / 0.7, W.y / 0.7, 62u) - 0.5) * 0.09 * det * (1.0 - smoothstep(6.0, 10.0, b))); // the fine part only where the mesh is fine enough for it
  { let k = (1.0 - cut) * (1.0 - t) * smoothstep(1.9, 5.5, b); if (k > 0.001) { stretch(W); if (MOOR > 0.001) { rel.y += k * MOOR * (1.0 - 0.62 * BOG) * (abs(2.0 * rd_n2(W.x / 3.7, W.y / 3.7, 63u) - 1.0) * 0.62 + abs(2.0 * rd_n2(W.x / 1.45, W.y / 1.45, 64u) - 1.0) * 0.24 - 0.30); if (BOG > 0.02) { rel.y = mix(rel.y, y0 - 0.17, k * BOG * smoothstep(-0.35, 0.05, pool_at(W))); let yr = y0 - P.rel.y; rel.y -= BOG * (1.0 - cut) * (1.0 - t) * smoothstep(2.6, 6.2, b) * max(0.85 + 0.65 * yr, 0.0) * (1.0 - smoothstep(0.9, 2.2, yr)); } } } } // lumps of moss over old lava: round tops, creases between them (same in terrain.js hum); in the bog they are low, its pools lie flat, and the road runs on a dam a metre above it
  var o: SP; o.f = vec3f(0.0, 0.0, 1.0); if (R) { o.f = slope_form(s, b); rel.y += o.f.x * (1.0 - t); }
  let run = sqrt(1.0 + 1.0 / max(cs * cs, 0.36)); o.uv = vec2f(s / 24.0, -(P.rel.y + frame.camPos.y + y * run) / 16.0 - 1.5 * rd_n1(s / 90.0, 91u)); // measured along the face (same in terrain.js cutAt); the beds dip as the noise climbs; no stretch of rock comes twice
  o.rk = smoothstep(1.25, 1.75, cs + (rd_n1(s / 31.0, 77u) - 0.5) * 0.7) * smoothstep(0.35, 1.5, dep + (rd_n1(s / 2.3, 78u) - 0.5) * 0.6); o.tal = 0.0;
  if (cut > 0.001 || (dep > -0.8 && b > 2.2 && cs > 0.5)) { let ny = 1.0 / sqrt(1.0 + cs * cs); let hr = textureSampleLevel(arrN, sRep, o.uv, 7, 5.2 - det).b; let hs = textureSampleLevel(arrN, sRep, o.uv, 8, 5.2 - det).b;
    let lip = smoothstep(2.4, 3.4, b) * step(1.0, N10 - ye) * (0.24 * exp(-sq((dep - 0.12) / 0.26)) - 0.26 * exp(-sq((dep - 0.80) / 0.42))); // the sod hangs over, the earth below it has crumbled away
    let D = clamp((mix(hs, hr, o.rk) - 0.5) * mix(1.7, 2.7, o.rk) * cut * smoothstep(0.0, 1.2, y - ye) + lip, -1.2, 0.35 + smoothstep(3.5, 5.5, b) * 0.6); rel += vec3f(-sg * P.right.x * cs * ny, ny, -sg * P.right.y * cs * ny) * D;
    // scree at the foot, in fans
    let fan = smoothstep(0.30, 0.78, rd_n1(s / 11.0, 81u)); let ty = P.rel.y + ye + s0 * b + min(0.70 * max(0.0, b - 2.75 + 0.95 * fan), (0.25 + 1.5 * fan) * smoothstep(0.8, 2.5, N10 - ye)) + (rd_n2(s / 0.55, b / 0.5, 82u) - 0.5) * 0.12 * det; let over = ty - rel.y; if (b < 7.0 && over > -0.4 && N10 - ye > 0.8) { o.tal = smoothstep(-0.10, 0.12, over) * smoothstep(1.9, 2.5, b); rel.y = max(rel.y, ty); } }
  if (u >= 0.999) { rel.y -= 0.5; }
  o.rel = rel; o.b = b; o.cut = cut; o.up = y - ye; o.n10 = N10 - ye; o.dep = dep; return o;
}
struct V { @builtin(position) p: vec4f, @location(0) rel: vec3f, @location(1) N: vec3f, @location(2) q: vec4f, @location(3) s: vec4f, @location(4) t: vec4f, @location(5) f: vec2f, @location(6) e: vec3f /* the edge of the road (edge.js): how far the asphalt reaches beyond the edge of the carriageway, where its gravel ends and plants begin, where the road shader hands over */ };
fn st(vi: u32, I: vec4f) -> vec2f { let c = u32(COLS) + 1u; return vec2f(I.x + f32(vi / c) / ROWS * I.y, f32(vi % c) / COLS); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let I = inst[ii]; let q = st(vi, I); let det = select(1.0, 0.0, I.w > 1.5); let A = strip_pos(q.x, I.z, q.y, det); let es = 0.6 * I.y / ROWS; let eu = 0.6 / COLS; let ub = min(q.y, 0.998 - eu);
  let B = strip_pos(q.x + es, I.z, q.y, det); let C = strip_pos(q.x, I.z, ub + eu, det); let D = strip_pos(q.x, I.z, ub, det); var N = normalize(cross(B.rel - A.rel, C.rel - D.rel)) * -I.z; let PR = road_at(q.x); let cc = select(PR.c.x, PR.c.y, I.z > 0.0);
  let Nf = normalize(vec3f(-I.z * PR.right.x * cc, 1.0, -I.z * PR.right.y * cc)); N = normalize(mix(N, Nf, select(0.90, 0.55, A.f.x != 0.0) * A.cut * (1.0 - A.tal))); if (N.y < 0.05) { N = normalize(vec3f(N.x, 0.05, N.z)); } // the relief map holds the slopes of the face
  let W = A.rel.xz + frame.camPos.xz; let uv = W / WORLD; var o: V; o.rel = A.rel; o.f = A.f.yz; o.p = clip_of(A.rel); o.N = N; o.q = vec4f(A.b, A.cut, A.up, A.dep); o.s = vec4f(A.uv, A.n10, A.tal); o.t = vec4f(A.rk, max(stand_of(W, textureSampleLevel(mBTex, sRep, uv, 0.0).r, 20.0) * smoothstep(3.0, 7.0, A.b), wood_edge(W) * smoothstep(1.6, 3.6, A.b)), PR.fwd); o.e = vec3f(0.0, 1.4, 0.0); if (A.b < 5.0) { let E = edge_at(q.x / roadInfo.z * f32(arrayLength(&edgeBuf) / 2u), select(0u, 1u, I.z > 0.0)); let G4 = array<f32, 5>(0.80, 1.50, 0.15, 0.40, 1.20); o.e = vec3f(E.out + E.bite, mix(G4[min(E.a, 4u)], G4[min(E.b, 4u)], E.w), min(E.land, 0.84)); } return o;
}
@vertex fn vshadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let I = inst[ii]; let q = st(vi, I); return shadow_clip(strip_pos(q.x, I.z, q.y, 1.0).rel - vec3f(0.0, 0.03, 0.0)); }
@fragment fn fs(v: V) -> Out {
  gPx = v.p.xy; let W = v.rel.xz + frame.camPos.xz; let uv = W / WORLD; let a = textureSample(mATex, sRep, uv); let b = textureSample(mBTex, sRep, uv); let cx = dpdx(v.s.xy); let cy = dpdy(v.s.xy); let px = dpdx(v.rel); let py = dpdy(v.rel); let d = length(v.rel); let B = v.q.x; let cut = v.q.y; let gEnd = v.e.y; let X = B - v.e.x; let vs = v.s.x * 24.0;
  if (X < min(v.e.z, 0.84) - 1.06 && d < 400.0 && B < 0.9) { return Out(vec4f(apply_fog(vec3f(0.036, 0.033, 0.029) * env_diffuse(vec3f(0.0, 1.0, 0.0)), v.rel), 1.0), velocity_of(v.rel, v.rel + frame.camDelta)); } // the road lies over it for certain (roadsurface.js, al)
  let up = v.q.z; let N = normalize(v.N);
  RILL = a.a; FEED = b.a; CRAG = v.f.x; LIT = v.f.y; let n = textureSampleLevel(noiseTex, sRep, vec2f(vs, B) / 190.0, 0.0); let nn = textureSampleLevel(noiseTex, sRep, vec2f(vs, B) / 40.0, 0.0); let bank = smoothstep(1.2, 3.0, v.s.z); // cut side
  let y = v.rel.y + frame.camPos.y; let drip = 0.62 * smoothstep(0.58, 0.90, textureSampleLevel(noiseTex, sRep, vec2f((vs + (nn.a - 0.5) * 0.9) / 150.0, y / 900.0), 0.0).r * 0.72 + textureSampleLevel(noiseTex, sRep, vec2f((vs + (nn.a - 0.5) * 0.5) / 34.0, y / 420.0), 0.0).g * 0.28) * cut; var S: Surface;
  stretch(W); let over = MOOR * smoothstep(0.36, 0.62, n.g * 0.55 + nn.a * 0.35 + textureSampleLevel(noiseTex, sRep, vec2f(vs, y * 2.2) / 420.0, 0.0).b * 0.35 - 0.10) * 1.15; /* on green land the moss has grown down over the rock in tongues */
  let ck = sat((cut - 0.34 + (nn.b - 0.5) * 0.45 - v.s.w * 1.1 - over + (nn.r - 0.5) * 0.5 * v.s.w) * 3.5 + 0.5);
  let fl = abs(normalize(cross(px, py)).y); let ckf = ck * (1.0 - smoothstep(0.60, 0.80, fl + (nn.g - 0.5) * 0.16)); // the rock is laid along the face: on its flat foot and over its edge it would be drawn out into streaks
  if (ckf > ign_t(gPx + 31.0) * 0.98 + 0.01) { let T = normalize(vec3f(v.t.z, 0.0, v.t.w) - N * dot(N, vec3f(v.t.z, 0.0, v.t.w))); var Bt = cross(N, T); if (Bt.y < 0.0) { Bt = -Bt; } S = cut_shade(v.rel, N, T, Bt, v.s.xy, cx, cy, v.t.x, v.q.w, up, n, nn, drip); S.albedo *= fog_lift(); if (WOOD > 0.0) { var g: GIn; g.rel = v.rel; g.dist = d; tips(g, S, 0.40 * WOOD); } }
  else { var g: GIn; g.rel = v.rel; var gn_ = normalize(cross(px, py)); if (gn_.y < 0.0) { gn_ = -gn_; } g.N = normalize(mix(N, gn_, 0.9 * sat(cut * 2.0))); /* the smooth normal of the face says steep where its foot already lies flat, and what is laid on after it is drawn long there */ g.dist = d; g.road = 99.0; g.stand = v.t.y; let far = smoothstep(9.0, 26.0, B); let steep = smoothstep(0.80, 0.55, N.y); let toe = v.s.w * (0.7 + 0.6 * nn.a);
    g.rock = mix(a.r * steep, a.r, far); let wild = smoothstep(gEnd - 0.35, gEnd + 0.75, X + (n.r - 0.5) * 1.3 + (nn.g - 0.5) * 0.9);
    g.scree = max(mix(mix(0.30 + 0.5 * n.g, a.g, MOOR), a.g, far), toe); g.gravel = (1.0 - smoothstep(gEnd - 0.40, gEnd + 0.50, X + (nn.r - 0.5) * 0.9 + (n.b - 0.5) * 1.1)) * (1.0 - 0.6 * toe); g.grass = wild * (1.0 - 0.95 * toe) * mix(sat(0.55 + (n.r - 0.5) * 1.1 + (nn.g - 0.5) * 0.8), a.b, far);
    g.forest = b.r * smoothstep(6.0, 14.0, B); g.snow = b.g; g.cut = 0.0; g.litter = sat((textureSampleLevel(noiseTex, sRep, vec2f(vs, B * 1.6) / 105.0, 0.0).a - 0.42 + (nn.a - 0.5) * 0.7) * 2.6) * (1.0 - smoothstep(1.6, 3.6, B)) * (1.0 - 0.8 * toe) * 0.85; // leaves and needles that the wind leaves on the shoulder
    let ditch = exp(-sq((B - 1.9) / 0.6)) * bank * (1.0 - v.s.w); g.wet = sat(b.b * mix(0.6, 1.0, max(far, MOOR)) + (1.0 - smoothstep(1.0, 7.0, B)) * 0.22 + ditch * 0.5); S = ground_mat(g, px, py); S.ao *= 1.0 - 0.35 * ditch; S.ao *= mix(1.0, 0.75, v.s.w);
    // puddles: the ditch, and hollows that wheels and frost made in the shoulder
    let hol = smoothstep(0.62, 0.78, n.b * 0.62 + nn.r * 0.38) * smoothstep(0.15, 0.5, B) * (1.0 - smoothstep(1.2, 2.0, B)); let film = max(ditch * smoothstep(0.46, 0.70, n.b + (1.0 - S.ao) * 0.2) * 0.6, hol * 0.8 * sat(1.4 - S.ao)) * (1.0 - smoothstep(60.0, 200.0, d)); S.rough = mix(S.rough, 0.10, film); S.N = normalize(mix(S.N, vec3f(0.0, 1.0, 0.0), film * 0.92)); S.albedo *= 1.0 - 0.55 * film;
    S.albedo *= mix(vec3f(1.0), vec3f(0.46, 0.44, 0.41) * (0.60 + 0.80 * nn.g) * (0.80 + 0.40 * n.a), g.gravel * (1.0 - smoothstep(2.0, 4.0, X))); // the same wet gravel as in the pictures of the edge
    let carry = (1.0 - smoothstep(0.4, 2.6, X)) * (1.0 - film) * (1.0 - g.snow); S.rough = mix(S.rough, max(min(S.rough, 0.52), 0.40), carry * 0.8); S.f0 = max(S.f0, vec3f(0.030 * carry)); } // what the wheels throw out keeps the first metres wet: the shine of the road fades out over them instead of ending
  S.albedo = mix(vec3f(luma(S.albedo)), S.albedo, 1.0 - 0.28 * sat(abs(LIT - 1.0) * 6.0)) * mix(LIT, 1.0, 0.25 * sat(S.trans.g * 60.0)) * (1.0 + 0.20 * cut * sat(abs(LIT - 1.0) * 9.0)); S.ao *= min(mix(1.0, LIT, 0.5), 1.0); S.rough = mix(S.rough, min(S.rough, 0.34), CRAG * 0.6); S.f0 *= 1.0 + 0.7 * CRAG; // the hillside: what looks at the sky is pale, gullies are dark, bare rock is wet and shines
  return Out(lit(S), velocity_of(v.rel, v.rel + frame.camDelta));
}
`;
