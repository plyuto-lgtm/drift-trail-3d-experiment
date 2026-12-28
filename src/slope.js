// The hillside to the right of the road between 4.65 and 7 km: ribs, gullies, ledges and knolls laid over the smooth ground of the maps. The same numbers for the picture (FORM_WGSL, called by strip_pos in
// wgsl/terrain.js) and for everything that stands on it (slopeForm, called by standAt and heightAt in terrain.js). s along the road, b metres from the asphalt; nothing nearer than 2.8 m changes.
export const FROM = 4612, TO = 7040;
const fin = h => { h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const n2 = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), X = Math.imul(i, 0x9E3779B1), X1 = Math.imul(i + 1, 0x9E3779B1), k = Math.imul(s, 0xC2B2AE3D), Y = Math.imul(j, 0x85EBCA77) ^ k, Y1 = Math.imul(j + 1, 0x85EBCA77) ^ k; return (fin(X ^ Y) * (1 - u) + fin(X1 ^ Y) * u) * (1 - v) + (fin(X ^ Y1) * (1 - u) + fin(X1 ^ Y1) * u) * v; };
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// ground of its own in single places (metres along the road, from the asphalt): a stream that falls over the bank, an outcrop with a steep front
export const FALL = 5384, CRAG = [6548, 13.5];
export const streamAt = b => FALL + (b < 8 ? .5 * Math.sin(b * .9) : .5 * Math.sin(b * .9) + (b - 8) * .30 + 1.6 * Math.sin((b - 8) * .23)); // the way the water takes
// returns the height to add, metres; o.crag 0..1: bare rock, o.light as in the shader
export function slopeForm(s, b, o) { if (s <= FROM || s >= TO || b <= 2.6) { if (o) { o.crag = 0; o.light = 1; } return 0; } const on = sst(FROM, FROM + 64, s) * (1 - sst(TO - 90, TO, s));
  const q = n2(s / 23, b / 17, 101), x = s + b * .5 + (q - .5) * 15, a = Math.abs(2 * n2(x / 8.5, b / 21, 102) - 1), c = Math.abs(2 * n2(x / 19, b / 47, 103) - 1), up = sst(6, 15, b);
  const P = sst(.34, .66, n2(s / 39, b / 26, 104)), lam = Math.min(b / 2.2, 9), v = 2.2 * Math.log(b) + (q - .5) * 1.5 + s * .021, f = v - Math.floor(v), A = .46 * lam * P, st = A * (sst(.52, .92, f) - f + .30);
  let h = (a - .40) * .95 * sst(2.8, 5.5, b) * (1 - .45 * up) + (c - .38) * 2.5 * up + st * sst(2.8, 4.2, b) + 3.6 * sst(.46, .82, n2(s / 43, b / 23 + .3, 105)) * sst(11, 23, b); if (h < 0) h = h / (1 - .6 * h);
  let k = on * P * sst(.44, .62, f) * (1 - sst(.86, 1, f)), r = .5 + (c * up + a * (1 - up) - .5) * on, d = Math.abs(s - CRAG[0]); h *= on;
  if (d < 15) { const e = (1 - sst(6, 13, d + (a - .5) * 7)), y = b - CRAG[1] - (a - .4) * 2.6 - d * d * .018, t = .58 * sst(-.3, 1.7, y) + .42 * sst(2.7, 4.7, y + (c - .5) * 1.5), w = e * sst(-2, 0, y) * (1 - sst(7, 17, y)); h += (5.4 * t + .5 * (a - .5) - .7 * h) * w; k = Math.max(k * (1 - w), e * Math.max(sst(-.6, 0, y) * (1 - sst(1.6, 2.3, y)), sst(2.3, 2.9, y) * (1 - sst(4.5, 5.2, y)))); r += (.85 - r) * w * .8; }
  d = s - streamAt(b); if (d > -9 && d < 14) { const e = sst(-9, -5, d) * (1 - sst(8, 14, d)), lo = 1 - sst(10, 15, b), z = (b - 2.9) / 2.6, y = z - Math.floor(z), m = Math.exp(-(d / 1.3) * (d / 1.3)); h += (lo * sst(2.7, 4, b) * (2.3 * sst(-2.4, 1.7, d) - .5 + 2.3 * (sst(.55, .92, y) - y + .2)) - (.1 + .25 * (1 - lo)) * m - h) * e; k = Math.max(k * (1 - e), e * lo); r += (.80 - .55 * m - r) * e; }
  if (o) { o.crag = k; o.light = 1 + (-.64 + .25 * (1 - up) * (1 - r) + 1.25 * r) * on * (1 - sst(27, 38, b)); } return h; }
export const FORM_WGSL = /* wgsl */`
fn slope_form(s: f32, b: f32) -> vec3f { // height, bare rock, light (1 as everywhere, .5 in a gully, 1.7 on the back of a rib); the same as slopeForm() in slope.js
  if (s <= ${FROM}.0 || s >= ${TO}.0 || b <= 2.6) { return vec3f(0.0, 0.0, 1.0); } let on = smoothstep(${FROM}.0, ${FROM + 64}.0, s) * (1.0 - smoothstep(${TO - 90}.0, ${TO}.0, s));
  let q = rd_n2(s / 23.0, b / 17.0, 101u); let x = s + b * 0.5 + (q - 0.5) * 15.0; let a = abs(2.0 * rd_n2(x / 8.5, b / 21.0, 102u) - 1.0); let c = abs(2.0 * rd_n2(x / 19.0, b / 47.0, 103u) - 1.0); let up = smoothstep(6.0, 15.0, b);
  let P = smoothstep(0.34, 0.66, rd_n2(s / 39.0, b / 26.0, 104u)); let lam = min(b / 2.2, 9.0); let v = 2.2 * log(b) + (q - 0.5) * 1.5 + s * 0.021; let f = fract(v); let A = 0.46 * lam * P; let st = A * (smoothstep(0.52, 0.92, f) - f + 0.30);
  var h = (a - 0.40) * 0.95 * smoothstep(2.8, 5.5, b) * (1.0 - 0.45 * up) + (c - 0.38) * 2.5 * up + st * smoothstep(2.8, 4.2, b) + 3.6 * smoothstep(0.46, 0.82, rd_n2(s / 43.0, b / 23.0 + 0.3, 105u)) * smoothstep(11.0, 23.0, b); if (h < 0.0) { h = h / (1.0 - 0.6 * h); }
  var k = on * P * smoothstep(0.44, 0.62, f) * (1.0 - smoothstep(0.86, 1.0, f)); var r = 0.5 + (c * up + a * (1.0 - up) - 0.5) * on; var d = abs(s - ${CRAG[0]}.0); h *= on;
  if (d < 15.0) { let e = 1.0 - smoothstep(6.0, 13.0, d + (a - 0.5) * 7.0); let y = b - ${CRAG[1]} - (a - 0.4) * 2.6 - d * d * 0.018; let t = 0.58 * smoothstep(-0.3, 1.7, y) + 0.42 * smoothstep(2.7, 4.7, y + (c - 0.5) * 1.5); let w = e * smoothstep(-2.0, 0.0, y) * (1.0 - smoothstep(7.0, 17.0, y)); h += (5.4 * t + 0.5 * (a - 0.5) - 0.7 * h) * w; k = max(k * (1.0 - w), e * max(smoothstep(-0.6, 0.0, y) * (1.0 - smoothstep(1.6, 2.3, y)), smoothstep(2.3, 2.9, y) * (1.0 - smoothstep(4.5, 5.2, y)))); r += (0.85 - r) * w * 0.8; }
  d = s - ${FALL}.0 - 0.5 * sin(b * 0.9) - select((b - 8.0) * 0.30 + 1.6 * sin((b - 8.0) * 0.23), 0.0, b < 8.0); if (d > -9.0 && d < 14.0) { let e = smoothstep(-9.0, -5.0, d) * (1.0 - smoothstep(8.0, 14.0, d)); let lo = 1.0 - smoothstep(10.0, 15.0, b); let z = (b - 2.9) / 2.6; let y = z - floor(z); let m = exp(-sq(d / 1.3)); h += (lo * smoothstep(2.7, 4.0, b) * (2.3 * smoothstep(-2.4, 1.7, d) - 0.5 + 2.3 * (smoothstep(0.55, 0.92, y) - y + 0.2)) - (0.1 + 0.25 * (1.0 - lo)) * m - h) * e; k = max(k * (1.0 - e), e * lo); r += (0.80 - 0.55 * m - r) * e; }
  return vec3f(h, k, 1.0 + (-0.64 + 0.25 * (1.0 - up) * (1.0 - r) + 1.25 * r) * on * (1.0 - smoothstep(27.0, 38.0, b)));
}
`;
