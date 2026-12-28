// The loop in stretches of about 800 m, each a landscape of its own: [from, to (m along the road), kind]. tools/geo/region.py reads this table and shapes the ground,
// the forest and the crags after it; the plants, the stones and the air ask it while driving. Change it, then run region.py again.
export const ZONES = [
  [0, 480, 'mixed'], [480, 1250, 'green'], [1250, 2080, 'moor'], [2080, 2780, 'moor'], [2780, 3440, 'snow'], [3440, 4380, 'stone'], [4380, 5600, 'moor'], [5600, 6500, 'moor'], [6500, 7350, 'green'], [7350, 8350, 'moor'],
  [8350, 8700, 'meadow'], [8700, 9480, 'lake'], [9480, 10150, 'spruce'], [10150, 10850, 'dead'], [10850, 11620, 'birch'], [11620, 12220, 'gold'], [12220, 12980, 'snowwood'], [12980, 14300, 'meadow']];
// moor: green highland, green: the same with hardly a stone, stone: grey rubble, snow: white open pass, snowwood: spruces under snow, gold: larch, birch, dead: dead trunks, meadow: grassland, lake: open shore of a mountain lake (src/lake.js), spruce: dense dark wood, mixed: as the land was made
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// value of a kind table at s, eased over r metres on either side of a border
export const LAP = 13708; // length of the loop, m
// name and colour of every landscape; the only place that has them
export const KINDS = {
  mixed: ['Valley', '#b47a99'], green: ['Green highland', '#468f67'], moor: ['Moss moor', '#a3a548'], snow: ['Snow pass', '#eef3f6'], stone: ['Stone field', '#8a8fa0'],
  meadow: ['Meadow', '#dcc8a4'], lake: ['Mountain lake', '#5f8fd0'], spruce: ['Spruce forest', '#2f7680'], dead: ['Dead wood', '#a0634c'], birch: ['Birch', '#e6c04c'], gold: ['Larch', '#d2703a'], snowwood: ['Snow forest', '#8db4d6'] };
// neighbours of one kind are one stretch; the table runs a little past the start line, the loop does not
export function stretches() { const T = []; for (const [a, b, kind] of ZONES) { if (a >= LAP) break; const p = T[T.length - 1], to = Math.min(b, LAP); if (p?.kind === kind) p.b = to; else T.push({ a, b: to, kind }); } return T; }
const along = (T, r) => { const at = s => { let v = 0; for (const [a, b, k] of ZONES) if (s > a - r && s < b + r && T[k]) v += T[k] * (a <= 0 ? 1 : sst(a - r, a + r, s)) * (b >= LAP ? 1 : 1 - sst(b - r, b + r, s)); return v; };
  return s => s < r ? at(LAP + s) * (1 - sst(0, r, s)) + at(s) * sst(0, r, s) : at(s); }; // eased over the start line as well
export const stonesAt = along({ moor: 1, green: .10, stone: 1.3, snow: .7, meadow: .07, spruce: .22, lake: .09, dead: .20, birch: .18, gold: .14, snowwood: .15 }, 50); // boulders beside the road
export const clearAt = along({ moor: .92, green: .96, stone: .92, snow: .9, meadow: 1, lake: 1, gold: .35, birch: .45, snowwood: .55 }, 170); // clean air: what fog there is stands far away in the mountains
export const mistAt = along({ moor: 1, stone: 1, green: 1, snow: .45 }, 170); // open country in layers of mist: clear close by, banks in the hollows and at the foot of the slopes, every ridge paler than the one before it (highland() in wgsl/sky.js)
export const BOG = [[7400, 8160, 1], [8210, 8720, .28]]; // where the land beside the road is a bog: pools and channels in all that lies flat (bog.js); below .3 a pale fen of sedge without open water
export const lakeAt = along({ lake: 1 }, 150); // open water beside the road: the sun stands behind, so the sky keeps its blue and the far shore its gold (no glow in the haze ahead, sky.js)
export const rainAt = along({ mixed: 1, spruce: 1, dead: 1 }, 60); // where it drizzles; elsewhere the road is only wet
export const snowAt = along({ snow: 1, snowwood: 1 }, 70); // snow on the ground, and falling
// where the mountain hides the sun: clear light blue sky, blue light on moss and rock, sun only on the peaks far away
const BLUE = [[470, 2790], [3560, 4090], [4900, 8120]]; // between the last two the sun comes over the ridge once
export const blueAt = s => { let v = 0; for (const [a, b] of BLUE) v = Math.max(v, sst(a - 190, a + 360, s) * (1 - sst(b - 380, b + 210, s)) /* over half a kilometre: evening gold turns into blue and back */); return v; };
