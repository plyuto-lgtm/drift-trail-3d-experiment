// How far the loading is, in real numbers: the bytes of the files (sizes.js) and the steps of setting up. Knows nothing of the page; loading.js draws it.
import { FILES } from './sizes.js';
// key, word on the screen, steps (names main.js and boot.js report). The light waits for all the others and comes last; its last step draws the first frames behind the screen
export const PARTS = [['road', 'Road', ['road', 'roadsurface']], ['mountains', 'Mountains', ['terrain', 'props']], ['forest', 'Forest', ['trees']], ['cabin', 'Cabin', ['cockpit']], ['sky', 'Sky', ['sky']], ['glass', 'Glass', ['glass', 'particles', 'post']], ['sound', 'Sound', ['sound']], ['light', 'Light', ['gi', 'warm']]];
const STEP = 1e6, LONG = { warm: 3 }; // a step weighs as much as a megabyte, so that a part without files moves too
export class Load {
  constructor(files = FILES, parts = PARTS) { this.bytes = this.total = this.weight = this.sum = 0; this.file = {}; this.steps = {};
    this.parts = parts.map(([key, name, steps]) => { const q = { key, name, on: false, sum: 0, weight: 0, get p() { return this.weight >= this.sum ? 1 : this.weight / this.sum; } }, add = (o, w) => { q.sum += w; this.sum += w; return { ...o, q }; };
      for (const [f, size] of Object.entries(files[key] || {})) { this.file[f] = add({ size, n: 0 }, size); this.total += size; } for (const s of steps) { const w = STEP * (LONG[s] || 1); this.steps[s] = add({ w, k: 0 }, w); } return q; }); }
  get p() { return this.weight >= this.sum ? 1 : this.weight / this.sum; }
  #more(q, w) { q.weight += w; this.weight += w; q.on = true; }
  /* n bytes of a file are here; without n all of it, whatever size the network reports for it. Never backwards. */
  got(f, n = Infinity) { const o = this.file[f]; if (!o) return; n = Math.min(n, o.size); if (n > o.n) { this.bytes += n - o.n; this.#more(o.q, n - o.n); o.n = n; } }
  /* k: 0 it begins, 1 it is done */
  step(s, k) { const o = this.steps[s]; if (!o) return; o.q.on = true; k = Math.min(1, k); if (k > o.k) { this.#more(o.q, (k - o.k) * o.w); o.k = k; } }
  finish() { for (const f in this.file) this.got(f); for (const s in this.steps) this.step(s, 1); }
  /* The browser itself says when a file has come, also those it had before this was asked and those from the cache. */
  watch(base = new URL('../assets/', import.meta.url).href) { try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name.startsWith(base)) this.got(e.name.slice(base.length).split('?')[0]); }).observe({ type: 'resource', buffered: true }); } catch { /* the steps still count */ } }
}
export const load = new Load();
/* The same response, counted on its way: for the few files that are large enough to show progress inside. */
export function tap(r, f) { if (!r.ok || !r.body || !globalThis.TransformStream) return r; let n = 0; return new Response(r.body.pipeThrough(new TransformStream({ transform(c, o) { n += c.byteLength; load.got(f, n); o.enqueue(c); } })), { headers: { 'content-type': r.headers.get('content-type') || '' } }); }
