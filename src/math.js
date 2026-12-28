import { WORLD } from './config.js';
export const wrap = v => ((v % WORLD) + WORLD) % WORLD;
export const wrapDelta = v => { v = ((v % WORLD) + WORLD) % WORLD; return v >= WORLD / 2 ? v - WORLD : v; };
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const mat4 = {
  mul(a, b, o = new Float64Array(16)) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  fromQT(q, t = [0, 0, 0], o = new Float64Array(16)) { const [x, y, z, w] = q; o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + z * w); o[2] = 2 * (x * z - y * w); o[3] = 0; o[4] = 2 * (x * y - z * w); o[5] = 1 - 2 * (x * x + z * z); o[6] = 2 * (y * z + x * w); o[7] = 0; o[8] = 2 * (x * z + y * w); o[9] = 2 * (y * z - x * w); o[10] = 1 - 2 * (x * x + y * y); o[11] = 0; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o; },
  invert(m, o = new Float64Array(16)) { const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], r === 0 ? 1 : 0, r === 1 ? 1 : 0, r === 2 ? 1 : 0, r === 3 ? 1 : 0]);
    for (let i = 0; i < 4; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; for (let k = 0; k < 8; k++) a[i][k] /= d; for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r][i]; if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[i][k]; } }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o; },
  point(m, p, o = [0, 0, 0]) { const [x, y, z] = p; o[0] = m[0] * x + m[4] * y + m[8] * z + m[12]; o[1] = m[1] * x + m[5] * y + m[9] * z + m[13]; o[2] = m[2] * x + m[6] * y + m[10] * z + m[14]; return o; } };
export const quat = {
  mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
  conj(q) { return [-q[0], -q[1], -q[2], q[3]]; },
  axis(x, y, z, a) { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; },
  ypr(y, p, r) { return quat.mul(quat.mul(quat.axis(0, 1, 0, y), quat.axis(1, 0, 0, p)), quat.axis(0, 0, 1, r)); },
  rot(q, v) { const [x, y, z, w] = q, [a, b, c] = v; const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]; } };
