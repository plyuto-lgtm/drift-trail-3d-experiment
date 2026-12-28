// Private test hooks for the owner's own real-GPU checks. Not part of the release.
import { dev, upload } from './dev.js';
const g = globalThis.__game, O = globalThis.LL_OPTS; const sleep = ms => new Promise(r => setTimeout(r, ms));
const size = (w, h) => { if (w) { O.w = w; O.h = h; } else { delete O.w; delete O.h; } g.resize(); };
dev.on('still', async a => { g.hold = true; await sleep(50); const keep = [g.ctx.w, g.scale]; size(a.w || 1440, a.h || 900); if (a.uiScale) g.scale = a.uiScale; const ids = [];
  try { for (const s of a.shots || [a]) { const t = performance.now(); const b = await g.still({ frames: 24, type: 'image/jpeg', quality: .88, ...s }); ids.push({ id: await upload(b), ms: Math.round(performance.now() - t) }); } } finally { O.freeze = false; size(); g.hold = false; } return { ids, gpu: g.ctx.gpuMs, errs: g.ctx.errs || 0 }; });
dev.on('bench', async a => { g.hold = true; size(a.w || 1728, a.h || 1080); g.car.reset(a.s ?? 60); O.freeze = false; g.ctx.profile = true; g.ctx.gpuMs = {}; const n = a.n || 240, ts = []; let cpu = 0;
  try { for (let i = 0; i < n; i++) { const t0 = performance.now(); g.autopilot(a.speed ?? 22); if (a.keys) Object.assign(g.input, a.keys); g.tick(1 / 60); g.render(); cpu += performance.now() - t0; await g.ctx.queue.onSubmittedWorkDone(); ts.push(performance.now() - t0); } } finally { for (const k in g.input) g.input[k] = false; size(); g.hold = false; } ts.sort((x, y) => x - y);
  return { px: [a.w || 1728, a.h || 1080], cpu: cpu / n, p50: ts[n >> 1], p95: ts[Math.floor(n * .95)], gpu: g.ctx.gpuMs, s: g.state.s, speed: g.state.speed, dmg: g.state.damage, errs: g.ctx.errs || 0 }; });
dev.on('run', async a => { const u = URL.createObjectURL(new Blob([a.code], { type: 'text/javascript' })); try { return await (await import(u)).default(g, { upload, sleep, size }); } finally { URL.revokeObjectURL(u); } });
// Overnight: stop the live loop when nobody touches the page, so the Mac stays cool.
let idle = setTimeout(() => { g.hold = true; }, 25000); const wake = () => { clearTimeout(idle); g.hold = false; idle = setTimeout(() => { g.hold = true; }, 180000); }; addEventListener('keydown', wake, true); addEventListener('pointerdown', wake, true);
