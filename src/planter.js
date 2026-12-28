// A worker that plants: which plants grow in a cell of the world or beside a piece of road, and where. The same code as trees.js runs on the page, which does this work itself where workers are not allowed.
import Trees, { mapsOf } from './trees.js';
import { groundOf } from './terrain.js';
import { loadRoad } from './road.js';
let trees = null;
const start = async d => { const road = await loadRoad(), T = groundOf(road, d.ground); trees = new Trees({ shared: { terrain: T } }); trees.bed(road, mapsOf({ ...d.maps, H: T.H })); };
self.onmessage = async e => { const d = e.data; try { if (d.ground) { await start(d); return self.postMessage({ ready: true }); }
  const r = trees.plant(d.kind, d.k), b = r.data.slice().buffer; self.postMessage({ kind: d.kind, k: d.k, n: r.n, ox: r.ox, oz: r.oz, y: r.y, b }, [b]); } catch (err) { self.postMessage({ error: String(err?.stack || err) }); } };
