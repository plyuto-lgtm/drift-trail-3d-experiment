// The menu map reads the tables of the game: this fails when a landscape gets no name or colour, or when the stretches stop covering the loop.
import { KINDS, LAP, ZONES, stretches } from '../../src/regions.js'; import { loadRoad } from '../../src/road.js';
globalThis.GPUTextureUsage = globalThis.GPUBufferUsage = {}; const { weatherMarks } = await import('../../src/map.js'); // sky.js, where the fog is, names graphics constants while it loads
let bad = 0; const ok = (what, v) => { console.log((v ? 'ok   ' : 'FAIL ') + what); if (!v) bad++; };
const T = stretches(), M = weatherMarks(), road = await loadRoad();
ok('every landscape has a name and a colour', ZONES.every(z => /^#[0-9a-f]{6}$/.test(KINDS[z[2]]?.[1]) && KINDS[z[2]][0]));
ok('no name and no colour twice', new Set(Object.values(KINDS).flat()).size === 2 * Object.keys(KINDS).length);
ok('stretches cover the loop once', T[0].a === 0 && T.at(-1).b === LAP && T.every((z, i) => z.b > z.a && (!i || z.a === T[i - 1].b && z.kind !== T[i - 1].kind)));
ok('the loop of the table is the loop of the road', Math.abs(road.length - LAP) < 1);
ok('weather signs lie on the road', M.length > 0 && M.every(m => m.s >= 0 && m.s < LAP));
/* The land on the centre screen: tiles of 256 m that must meet. Made up heights: hills, and three round lakes where the real ones are. */
{ const { Relief } = await import('../../src/nav.js'), N = 2048, H = new Float32Array(N * N), S = [[3718, 4578], [3869, 3908], [3316, 4896]], Z = Relief.SIZE; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * 4 + 2, z = j * 4 + 2, d = Math.min(...S.map(([a, b]) => Math.hypot(x - a, z - b))); H[j * N + i] = Math.min(330 + 60 * Math.sin(x / 163) * Math.cos(z / 131), 250 + d * .1); }
  const R = new Relief(H), T = new Map(), at = (i, j) => { const k = i + ',' + j; if (!T.has(k)) T.set(k, R.make(i, j)); return T.get(k); }, near = (t, lv, x, z) => t.lines.some(l => l.lv === lv && [0, l.p.length - 2].some(o => Math.hypot(l.p[o] - x, l.p[o + 1] - z) < .01)); let open = 0, meet = 0, area = 0, turn = 0;
  for (let j = 14; j < 20; j++) for (let i = 11; i < 16; i++) { const t = at(i, j); for (const { lv, p } of t.lines) { for (const o of [0, p.length - 2]) { const x = p[o], z = p[o + 1], a = x < .01 ? -1 : x > Z - .01 ? 1 : 0, b = z < .01 ? -1 : z > Z - .01 ? 1 : 0; if (!a && !b) continue; open++; meet += near(at(i + a, j + (a ? 0 : b)), lv, x - a * Z, z - (a ? 0 : b) * Z); }
      for (let o = 2; o + 3 < p.length; o += 2) { const u = Math.atan2(p[o + 1] - p[o - 1], p[o] - p[o - 2]), v = Math.atan2(p[o + 3] - p[o + 1], p[o + 2] - p[o]); if (Math.hypot(p[o + 2] - p[o], p[o + 3] - p[o + 1]) > 1 && Math.hypot(p[o] - p[o - 2], p[o + 1] - p[o - 1]) > 1) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)))); } }
    for (const p of t.water) { let a = 0; for (let o = 0; o < p.length; o += 2) { const q = (o + 2) % p.length; a += p[o] * p[q + 1] - p[q] * p[o + 1]; } area += a / 2; } }
  ok(`lines go on in the next tile (${meet} of ${open})`, open > 40 && meet === open); ok('and have no sharp corners', turn < 1.3); ok('the water is as large as the lakes', Math.abs(area / (3 * Math.PI * 140 ** 2) - 1) < .02); }
if (bad) process.exit(1); console.log('map: all checks passed');
