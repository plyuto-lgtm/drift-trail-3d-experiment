// Safari's rule: a piece of work that is not done 3 s after it was handed in ends the graphics, and the queue counts. A made-up slow chip: the loading has to stay below, and the driving too.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../src/gpu.js', import.meta.url), 'utf8'), pick = n => { const i = src.indexOf('\n  ' + n + '('), j = src.indexOf('\n  ', i + 4); return src.slice(i, j); };
const Ctx = new Function(`return class { ${pick('done')} ${pick('turn')} }`)(); let bad = 0; const ok = (v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + t); if (!v) bad++; };
const chip = ms => { let free = 0, worst = 0, last = Promise.resolve(); return { get worst() { return worst; }, submit() { const now = performance.now(), end = Math.max(now, free) + ms; free = end; worst = Math.max(worst, end - now); last = new Promise(r => setTimeout(r, end - now)); }, onSubmittedWorkDone: () => last }; };
const load = async slow => { const c = new Ctx(), q = c.queue = chip(30); c.slow = slow; const order = []; await Promise.all(Array.from({ length: 40 }, (_, i) => c.turn(() => { q.submit(); order.push(i); return i; }))); return [q.worst, order.every((v, i) => v === i), c]; };
{ const [w, o] = await load(true); ok(w < 60 && o, `40 pieces of 30 ms, one at a time and in order: none waits longer than ${w.toFixed(0)} ms`); }
{ const [w] = await load(false); ok(w > 1000, `all at once (Chrome, no such rule): ${w.toFixed(0)} ms`); }
{ const c = new Ctx(); c.slow = true; c.queue = chip(5); const e = await c.turn(() => { throw new Error('x'); }).catch(e => e.message), v = await c.turn(() => 7); ok(e === 'x' && v === 7, 'a piece that fails does not stop the next'); }
{ const c = new Ctx(); c.slow = true; c.lost = true; c.queue = chip(5); ok(await c.turn(() => 1).catch(e => e.message) === 'lost', 'nothing is handed in once the graphics are gone'); }
console.log(bad ? bad + ' failed' : 'turn: all checks passed'); process.exit(bad ? 1 : 0);
