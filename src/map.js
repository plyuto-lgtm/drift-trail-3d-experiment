// The full map in the pause menu: the whole loop to scale, coloured by landscape, over the relief of the real ground.
// Nothing here runs while driving: ui.js opens it with the page and closes it again; it draws once per opening and once per window size.
// Zones, storm, fog and snow are read from the tables the game itself uses, so the map can not go out of date.
import { KINDS, LAP, snowAt, stretches } from './regions.js';
import { LAKE, lakes } from './lake.js';
import { FOG_ROAD } from './sky.js';
import { STORMS } from './weather.js';

// where the weather changes: [middle, from, to] along the road
export function weatherMarks() {
  const M = [], near = (s, r) => s > r.a - 200 && s < r.b + 200;
  for (const z of STORMS) M.push({ is: 'storm', s: (z.a + z.b) / 2 });
  for (const f of FOG_ROAD) { if (f.veil) continue; const s = (f.core?.s || f.s).reduce((a, b) => a + b) / 2, st = STORMS.findIndex(z => near(s, z)); if (f.core && st >= 0) M[st].fog = true; else M.push({ is: 'fog', s }); } // fog under the storm cloud stands next to its sign
  for (let s = 0, a = -1; s <= LAP; s += 10) { const on = s < LAP && snowAt(s) > .5; if (on && a < 0) a = s; if (!on && a >= 0) { M.push({ is: 'snow', s: (a + s) / 2 }); a = -1; } }
  return M;
}
const CLOUD = 'M4.6 9.4a2.8 2.8 0 0 1-.3-5.58 4 4 0 0 1 7.55.95 2.35 2.35 0 0 1-.25 4.63', ICON = { // 16-unit box, stroke 1.2, round
  storm: CLOUD + 'M8.7 7.2 6.8 10.6h2.6L7.5 14', fog: CLOUD + 'h-7M3 12h7M6 14.6h7',
  snow: 'M8 14.6V1.4M2.28 11.3 13.72 4.7M2.28 4.7l11.44 6.6M9.48 13.38 8 11.9l-1.48 1.48M4.08 11.98l.54-2.03-2.03-.54M2.59 6.59l2.03-.54-.54-2.03M6.52 2.62 8 4.1l1.48-1.48M11.92 4.02l-.54 2.03 2.03.54M13.41 9.41l-2.03.54.54 2.03' };
const SAY = { storm: 'thunderstorm', fog: 'fog', snow: 'snow' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, f1 = v => v.toFixed(1), f2 = v => v.toFixed(2), DEG = Math.PI / 180;
const STEP = 6; // m between two points of the drawn line

export class RoadMap {
  /* The shader is translated while the start page stands, beside everything else, so the first opening does not wait for it. */
  static prepare(game) { if (game.ctx?.shared?.terrain?.textures) Ground.pipe(game.ctx); }
  constructor(el, game) {
    this.el = el; this.game = game; this.svg = el.querySelector('svg'); this.cv = el.querySelector('canvas'); this.Z = stretches(); this.W = weatherMarks();
    const n = this.n = Math.ceil(LAP / STEP), road = game.road; this.L = road.length; this.P = road.ahead(0, road.length, n + 1); this.o = road.sample(0, {}); this.st = road.length / n;
    this.size = () => { clearTimeout(this.wait); this.wait = setTimeout(() => this.draw(), 60); };
    // one stretch is lifted by hover, by focus or by a tap; the rest steps back
    const of = e => e.target.closest?.('[data-z]')?.dataset.z, lift = z => { el.classList.toggle('lift', z !== undefined); for (const g of this.svg.querySelectorAll('.hot')) g.classList.remove('hot'); if (z !== undefined) this.svg.querySelector(`[data-z="${z}"]`)?.classList.add('hot'); };
    el.addEventListener('pointerover', e => lift(of(e) ?? this.held())); el.addEventListener('pointerleave', e => e.pointerType === 'mouse' && lift(this.held())); el.addEventListener('focusin', e => lift(of(e))); this.lift = lift;
  }
  held() { return this.el.contains(document.activeElement) ? document.activeElement.closest('[data-z]')?.dataset.z : undefined; }
  /* from: where this drive began (m along the road), dist: metres driven since */
  open(from, dist) { this.from = from; this.dist = dist; this.live = true; clearTimeout(this.gone); addEventListener('resize', this.size); this.draw(); }
  #density() { this.mq?.removeEventListener('change', this.size); this.mq = this.live ? matchMedia(`(resolution:${devicePixelRatio}dppx)`) : null; this.mq?.addEventListener('change', this.size); } // the window went to another screen
  close() { if (!this.live) return; this.live = false; clearTimeout(this.wait); removeEventListener('resize', this.size); this.#density(); this.gone = setTimeout(() => { this.svg.innerHTML = ''; this.ground?.free(); this.lift(); }, 400); } // after the menu has faded the page is empty: nothing to keep or to composite

  draw() {
    if (!this.live) return; const w = this.w = this.el.clientWidth, h = this.h = this.el.clientHeight, css = getComputedStyle(this.el), focus = this.held(); if (!w || !h) return;
    const F = this.F = clamp(Math.min(w, h) * .0105 + 4.6, 11, 17), small = this.S = Math.max(9.5, F * .8), pen = (this.pen ||= document.createElement('canvas').getContext('2d')), wide = (t, px, wt) => { pen.font = `${wt} ${px}px ${css.fontFamily}`; return pen.measureText(t).width; };
    for (const z of this.Z) { z.name = KINDS[z.kind][0]; z.km = `${((z.b - z.a) / 1000).toFixed(1)} km`; z.nw = wide(z.name, F, 500); z.kw = wide(z.km, small, 400); }
    const box = this.el.getBoundingClientRect(), solid = this.solid = [...this.el.parentNode.querySelectorAll('[data-solid]')].map(e => { const r = e.getBoundingClientRect(); return [r.left - box.left - 24, r.top - box.top - 16, r.right - box.left + 24, r.bottom - box.top + 16]; }); // title and Back keep their place
    this.pad = parseFloat(css.paddingLeft) || 24; const T = this.ms = [performance.now()], lap = () => T.push(performance.now()); 
    // as large as the labels allow: narrow margins first, wider ones where a label finds no good place. Found once for a window size; only the labels move out of the way of the car
    if (this.key !== w + 'x' + h) { let best = null; this.key = w + 'x' + h; for (const [l, r, t] of [[.3, .3, .6], [.7, .7, .8], [1.3, .1, .8], [.1, 1.3, .8], [1.2, .7, .8], [.7, 1.2, .8], [1.4, 1, .8], [1.2, 1.2, 1]]) { if (!this.#fit(solid, F * 5.4 * l, F * 5.4 * r, F * 2.8 * t)) continue; const bad = this.#place(small, false), v = this.M.k * (1 - bad); if (!best || v > best.v) best = { v, M: this.M, X: this.X, Y: this.Y, R: this.R }; if (bad <= 0) break; } if (best) Object.assign(this, best); }
    this.#place(small, true); lap(); this.#svg(small); lap(); this.#land(); lap(); this.#density();
    if (focus !== undefined) this.svg.querySelector(`[data-z="${focus}"]`)?.focus({ preventScroll: true });
  }
  /* The turn, the scale and the place at which the loop is largest. North stays in the upper half. */
  #fit(solid, left, right, top) {
    const { P, n, w, h } = this, x0 = this.pad + 8 + left, x1 = w - this.pad - 8 - right, y0 = this.pad + 8 + top, y1 = h - this.pad - 8 - top, m = Math.floor(n / 12), hit = (k, c, s, cx, cy) => { for (let i = 0; i < n; i += 12) { const x = cx + k * (P[i * 3] * c - P[i * 3 + 1] * s), y = cy + k * (P[i * 3] * s + P[i * 3 + 1] * c); for (const b of solid) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; } return false; };
    let best = null; for (let a = -88; a <= 88; a += 2) { const c = Math.cos(a * DEG), s = Math.sin(a * DEG); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < m; i++) { const j = i * 36, u = P[j] * c - P[j + 1] * s, v = P[j] * s + P[j + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      let k = Math.min((x1 - x0) / (u1 - u0), (y1 - y0) / (v1 - v0)); if (best && k * (1 - Math.abs(a) * 5e-4) <= best.q) continue; for (let t = 0; t < 14; t++, k *= .97) { const cx = (x0 + x1 - k * (u0 + u1)) / 2, cy = (y0 + y1 - k * (v0 + v1)) / 2, q = k * (1 - Math.abs(a) * 5e-4); if (best && q <= best.q) break; if (!hit(k, c, s, cx, cy)) { best = { q, k, a: a * DEG, c, s, cx, cy }; break; } } }
    if (!best) return false; this.M = best;
    const { k, c, s, cx, cy } = this.M, X = this.X = new Float32Array(n + 1), Y = this.Y = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { X[i] = cx + k * (P[i * 3] * c - P[i * 3 + 1] * s); Y[i] = cy + k * (P[i * 3] * s + P[i * 3 + 1] * c); }
    this.R = clamp(k * 17 + 1.2, 3.6, 8); return true; // width of the road line
  }
  /* point and unit normal (to the right of the driving direction) at s */
  at(s) { const { X, Y, n } = this, u = (s / this.st % n + n) % n, i = Math.floor(u), f = u - i, a = (i - 2 + n) % n, b = (i + 3) % n, dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1; return { x: X[i] + (X[i + 1] - X[i]) * f, y: Y[i] + (Y[i + 1] - Y[i]) * f, nx: -dy / l, ny: dx / l }; }
  /* Labels, signs and kilometre numbers look for their places together: every one has a list of possible boxes with a cost, and in turn each takes the cheapest one
     next to the others, until nobody moves any more. A box keeps clear of the road, of the edges and of its neighbours, and stays closer to its own stretch than to any other. */
  #place(small, car) {
    const { X, Y, n, w, h, F, R, solid, Z } = this, pad = this.pad * .7, C = 24, gw = Math.ceil(w / C) + 1, grid = new Map(), hop = Math.max(1, Math.round(4 / (this.st * this.M.k))), FAR = 36;
    for (let i = 0; i < n; i += hop) { const q = Math.floor(Y[i] / C) * gw + Math.floor(X[i] / C); (grid.get(q) || grid.set(q, []).get(q)).push(i); }
    const zone = s => Z.findIndex(z => s >= z.a && s < z.b), me = this.at(this.game.state?.s || 0), hold = [me.x - 14, me.y - 14, me.x + 14, me.y + 14];
    // distance from a box to the road: [to its own stretch, to the rest]
    const road = (b, z, r) => { let own = FAR, rest = FAR; for (let j = Math.floor((b[1] - FAR) / C), j1 = (b[3] + FAR) / C, i0 = Math.floor((b[0] - FAR) / C), i1 = (b[2] + FAR) / C; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = grid.get(j * gw + i); if (c) for (const p of c) { const dx = Math.max(b[0] + r - X[p], X[p] - b[2] + r, 0), dy = Math.max(b[1] + r - Y[p], Y[p] - b[3] + r, 0), d = Math.sqrt(dx * dx + dy * dy) - r, s = p * this.st; if (z && s >= z.a && s < z.b) { if (d < own) own = d; } else if (d < rest) rest = d; } } return [own, rest]; };
    const K = this.game.terrain?.H ? lakes(this.game.terrain.H) : null, { k: mk, c: mc, s: ms, cx: mx, cy: my } = this.M; // share of a box that lies on a lake
    const water = b => { if (!K) return 0; let q = 0; for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const u = (b[0] + (b[2] - b[0]) * i / 4 - mx) / mk, v = (b[1] + (b[3] - b[1]) * j / 2 - my) / mk; if (K.at(u * mc + v * ms + this.o.x, v * mc - u * ms + this.o.z) < 2) q++; } return q / 15; };
    const over = (a, b, m) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + m) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + m) > 0;
    const cand = (it, s, side, gap, slide, cost) => { const p = this.at(s), nx = p.nx * side, ny = p.ny * side, r = R / 2 + gap + it.r + Math.abs(nx) * (it.w / 2 - it.r) + Math.abs(ny) * (it.h / 2 - it.r), x = p.x + nx * r - ny * slide, y = p.y + ny * r + nx * slide, b = [x - it.w / 2, y - it.h / 2, x + it.w / 2, y + it.h / 2];
      if (b[0] < pad || b[1] < pad || b[2] > w - pad || b[3] > h - pad) return; for (const q of solid) { if (over(b, q, 0)) return; if (it.z && over(b, q, 50)) cost += 90; } // next to Back a name would read as a second button
      if (car && over(b, hold, 0)) cost += 400;
      const [own, rest] = road(b, it.z, it.r), low = Math.min(own, rest), free = R / 2 + it.free; if (low < free) cost += 900 + 90 * (free - low); if (it.z) { cost += 60 * water(b) + 1.2 * Math.max(0, own - free - 3); if (rest < own * 1.8 + 6) cost += 40 + 5 * (own * 1.8 + 6 - rest); } it.C.push({ b, cost, s, nx, ny, x: p.x, y: p.y }); };
    const T = this.items = []; for (const z of Z) { const it = { z, w: Math.max(z.nw, z.kw), h: F * 1.18 + small * 1.12, r: 0, free: 6, m: 9, C: [] }, len = z.b - z.a; for (const side of [1, -1]) for (let t = .12; t < .89; t += Math.max(.05, 9 / (len * this.M.k))) for (const gap of [8, 13, 20]) for (const sl of [0, -.45, .45]) cand(it, z.a + len * t, side, gap, sl * it.w, 46 * Math.abs(t - .5) + (gap - 8) * .8 + Math.abs(sl) * 9); T.push(it); }
    const e = this.I = clamp(F * 1.36, 15, 22); for (const m of this.W) { const it = { sky: m, w: m.fog ? e * 2.3 : e, h: e, r: e / 2, free: 6, m: 8, C: [] }; for (const side of [1, -1]) for (let d = -160; d <= 160; d += 20) for (const gap of [8, 12, 18]) cand(it, m.s + d, side, gap, 0, Math.abs(d) * .12 + (gap - 8)); T.push(it); }
    for (let k = 1; k * 1000 < LAP - 200; k++) { const it = { k, w: small * .62 * String(k).length + 1, h: small * .9, r: small * .3, free: 3.5, m: 6, C: [] }; for (const side of [1, -1]) for (const gap of [8.5, 11]) cand(it, k * 1000, side, gap, 0, (gap - 8.5) * 4 + (side < 0 ? 3 : 0)); T.push(it); }
    { const it = { k: 0, w: small * 2.3, h: small * .9, r: 0, free: 4, m: 7, C: [] }; for (const side of [1, -1]) for (const gap of [9, 12, 16]) for (const sl of [0, 6, -6]) cand(it, 0, side, gap, sl, gap - 9 + Math.abs(sl)); T.push(it); }
    const clash = (a, p, b, q) => over(p.b, q.b, (a.m + b.m) / 2) ? 700 : over(p.b, q.b, (a.m + b.m) / 2 + 9) ? 12 : 0;
    const O = T.filter(i => i.C.length).sort((a, b) => a.C.length - b.C.length); for (const i of O) i.C.sort((a, b) => a.cost - b.cost); for (let pass = 0, moved = true; pass < 24 && moved; pass++) { moved = false; for (const a of O) { let bq = 1e9, bp = null; for (const p of a.C) { let q = p.cost; if (q >= bq) break; for (const b of O) if (b !== a && b.p && (q += clash(a, p, b, b.p)) >= bq) break; if (q < bq) { bq = q; bp = p; } } if (bp !== a.p) { a.p = bp; moved = true; } a.q = bq; } }
    let bad = 0; for (const i of T) bad += !i.C.length ? .3 : Math.max(0, i.q - 55) / 500; return Math.min(.95, bad); // 0: everything has a good place
  }
  line(a, b) { const { X, Y, st, n } = this, p = this.at(a), q = this.at(Math.min(b, this.L - .01)); let d = `M${f2(p.x)} ${f2(p.y)}`; for (let i = Math.floor(a / st) + 1; i * st < b && i <= n; i++) d += `L${f2(X[i])} ${f2(Y[i])}`; return d + `L${f2(q.x)} ${f2(q.y)}`; }
  #svg(small) {
    const { Z, R, F, items, game, L } = this, S = game.state || { s: 0, yaw: 0 }, s = (S.s % L + L) % L, cut = 1.4 / this.M.k, zone = v => Math.max(0, Z.findIndex(z => v >= z.a && v < z.b));
    // what has been driven: from the start of this drive to the car, all of it after a full lap; nothing when the car went backwards over its start
    let run = ((s - this.from) % L + L) % L; if (this.dist >= L) run = L; else if (run > this.dist + 60) run = 0; const parts = run >= L ? [[0, L]] : this.from + run > L ? [[this.from, L], [0, this.from + run - L]] : [[this.from, this.from + run]];
    const G = Z.map(() => ''), tick = (v, side, a, b, cls) => { const p = this.at(v); return `<path class="${cls}" d="M${f1(p.x + p.nx * side * a)} ${f1(p.y + p.ny * side * a)}L${f1(p.x + p.nx * side * b)} ${f1(p.y + p.ny * side * b)}"/>`; };
    let ticks = ''; for (const it of items) { const p = it.p; if (!p || it.k && it.q >= 400) continue; // a number under the car is left out
      const x = (p.b[0] + p.b[2]) / 2, y = (p.b[1] + p.b[3]) / 2;
      if (it.z) { const an = p.nx > .35 ? 'start' : p.nx < -.35 ? 'end' : 'middle', tx = an === 'start' ? p.b[0] : an === 'end' ? p.b[2] : x; G[Z.indexOf(it.z)] += `<g class="tag" text-anchor="${an}"><rect x="${f1(p.b[0] - 6)}" y="${f1(p.b[1] - 4)}" width="${f1(it.w + 12)}" height="${f1(it.h + 8)}"/><text x="${f1(tx)}" y="${f1(p.b[1] + F * .92)}">${it.z.name}</text><text class="len" x="${f1(tx)}" y="${f1(p.b[3] - small * .16)}">${it.z.km}</text></g>`; }
      else if (it.sky) { const e = this.I, put = (is, x) => `<svg class="sign" x="${f1(x)}" y="${f1(p.b[1])}" width="${f1(e)}" height="${f1(e)}" viewBox="0 0 16 16"><path d="${ICON[is]}"/></svg>`; G[zone(it.sky.s)] += put(it.sky.is, p.b[0]) + (it.sky.fog ? put('fog', p.b[2] - e) : ''); }
      else { const side = p.nx * this.at(it.k * 1000).nx + p.ny * this.at(it.k * 1000).ny > 0 ? 1 : -1; ticks += (it.k ? tick(it.k * 1000, side, R / 2 + 2, R / 2 + 5.5, 'tick') : '') + `<text x="${f1(x)}" y="${f1(y + small * .35)}">${it.k || 'Start'}</text>`; } }
    const now = zone(s), order = Z.map((z, i) => (now + i) % Z.length), says = z => { const q = new Set(); for (const m of this.W) if (m.s >= z.a && m.s < z.b) { q.add(SAY[m.is]); if (m.fog) q.add(SAY.fog); } return [z.name, z.km, ...q].join(', '); }; // the keys go round the loop from where the car is
    const me = this.at(s), hx = -Math.sin(S.yaw || 0), hz = -Math.cos(S.yaw || 0), { c, s: sn } = this.M, turn = Math.atan2(hx * c - hz * sn, -(hx * sn + hz * c)) / DEG, big = clamp(R * .21, 1, 1.45);
    this.svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`); this.svg.style.setProperty('--r', R); this.svg.style.fontSize = F + 'px'; this.svg.style.setProperty('--small', small + 'px');
    this.svg.innerHTML = `<path class="case" d="${this.line(0, L)}Z"/><g class="kms">${ticks}</g>` + order.map(i => { const z = Z[i], a = z.a + cut, b = z.b - cut; return `<g data-z="${i}" tabindex="-1" role="img" aria-label="${says(z)}" style="--c:${KINDS[z.kind][1]}"><path class="hit" d="${this.line(a, b)}"/><path class="road" d="${this.line(a, b)}"/>${parts.map(([p, q]) => [Math.max(p, a), Math.min(q, b)]).filter(([p, q]) => q - p > 4).map(([p, q]) => `<path class="done${/snow$|meadow/.test(z.kind) ? ' dark' : ''}" d="${this.line(p, q)}"/>`).join('')}${G[i]}</g>`; }).join('')
      + tick(0, 1, -R / 2 - 4, R / 2 + 4, 'zero') + `<path class="me" transform="translate(${f1(me.x)} ${f1(me.y)}) rotate(${f1(turn)}) scale(${big.toFixed(2)})" d="M0-8.4 5.8 6.2 0 3.1-5.8 6.2Z"/>`;
  }

  /* The ground under the road: light from the upper left, a line every 40 m of height, the lakes, all of it fading out away from the road. Drawn once by the graphics chip, in the pixels of the
     screen, from the heights that lie there already: curved surfaces, not squares, so the shores and the lines are as smooth as the road at any size. */
  #land() {
    const dpr = this.dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(16e6 / (this.w * this.h))), { k, a, c, s, cx, cy } = this.M; if (!this.game.terrain?.H || !this.game.ctx?.device) return; const G = this.ground ||= new Ground(this.game, this.cv, this.P, this.n, this.o);
    G.draw(Math.round(this.w * dpr), Math.round(this.h * dpr), [c, s, cx * dpr, cy * dpr, 1 / (k * dpr), dpr, Math.cos(-2.2 - a), Math.sin(-2.2 - a)], () => this.live); // the light stands still on the screen, whatever way the map is turned
  }
}

const WGSL = /* wgsl */`
struct G { view: array<vec4f, 2> /* cos and sin of the turn, where the start of the road is (px); metres a pixel, pixels a CSS pixel, where the light comes from */, o: vec4f /* start of the road (world, m); corner of the lakes (cells) */, f: vec4f /* corner of the map of distances (m from the start), size of a cell */ };
@group(0) @binding(0) var<uniform> g: G; @group(0) @binding(1) var tH: texture_2d<f32>; @group(0) @binding(2) var tF: texture_2d<f32>; @group(0) @binding(3) var tL: texture_2d<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1., 0., 1.); }
fn w4(f: f32) -> vec4f { let u = 1. - f; return vec4f(u * u * u, 4. + f * f * (3. * f - 6.), 4. + u * u * (3. * u - 6.), f * f * f) / 6.; }
fn d4(f: f32) -> vec4f { let u = 1. - f; return vec4f(-u * u, f * (3. * f - 4.), -u * (3. * u - 4.), f * f) * .5; }
// a cubic B-spline through 4 x 4 cells: value and slope along x and y (a cell), both without a kink anywhere. n: cells a side, wraps round
fn spline(t: texture_2d<f32>, at: vec2f, l: i32) -> vec3f { let n = vec2i(textureDimensions(t, l)) - 1; let q = at - .5; let c = floor(q); let f = q - c; let i = vec2i(c) - 1; let wx = w4(f.x); let wy = w4(f.y); let dx = d4(f.x); let dy = d4(f.y); var o = vec3f(0.);
  for (var y = 0; y < 4; y++) { var r = vec4f(0.); for (var x = 0; x < 4; x++) { r[x] = textureLoad(t, (i + vec2i(x, y)) & n, l).r; } let v = dot(r, wx); o += vec3f(v * wy[y], dot(r, dx) * wy[y], v * dy[y]); } return o; }
fn over(a: vec4f, c: vec3f, k: f32) -> vec4f { return vec4f(c * k, k) + a * (1. - k); }
fn line(d: f32, w: f32) -> f32 { return clamp(w * .5 + .5 - d, 0., min(w, 1.)); } // how much of the pixel a line of w pixels covers, d from its middle
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { let q = (p.xy - g.view[0].zw) * g.view[1].x; let c = g.view[0].x; let s = g.view[0].y; let m = vec2f(q.x * c + q.y * s, q.y * c - q.x * s); // metres from the start of the road
  let far = spline(tF, (m - g.f.xy) / g.f.z, 0).x; let fade = 1. - smoothstep(180., 1000., far); if (fade <= 0.) { return vec4f(0.); }
  let W = m + g.o.xy; let px = g.view[1].x; let dpr = g.view[1].y; let calm = spline(tH, W / 16., 2) / vec3f(1., 16., 16.); let fine = spline(tH, W / 4., 0).yz / 4.;
  let sl = mix(calm.yz, fine, .45); let l = -dot(sl, g.view[1].zw) / sqrt(1. + dot(sl, sl)) * 1.25; var o = select(vec4f(0., 0., 0., min(-l, 1.) * .588), vec4f(1., .745, .573, 1.) * min(l, 1.) * .2275, l > 0.);
  let k = round(calm.x / 40.); let cs = length(calm.yz); let ln = abs(calm.x - k * 40.) / max(cs, 1e-4) / px; let big = i32(k) % 5 == 0; var ink = line(ln, select(.7, .8, big) * dpr) * select(.10, .19, big) * smoothstep(.004, .03, cs);
  let e = vec2i(floor(W / 4.) - g.o.zw); let near = all(e >= vec2i(0)) && all(e < vec2i(textureDimensions(tL))); if (near && textureLoad(tL, e, 0).r <= 12u) { let b = spline(tH, W / 8., 1) / vec3f(1., 8., 8.); let wet = clamp(.5 - (b.x - LAKE - .2) / max(length(b.yz), .02) / px, 0., 1.); ink *= 1. - wet; o = mix(o, vec4f(.241, .366, .513, .667), wet); }
  o = over(o, vec3f(1., .839, .698), ink) * fade;
  let u = vec2u(p.xy); var h = (u.x * 1664525u) ^ (u.y * 22695477u + 1013904223u); h = (h ^ (h >> 15u)) * 2246822519u; h = (h ^ (h >> 13u)) * 3266489917u; h ^= h >> 16u; // a grain of one step in the last bit: the soft shade has no rings
  return clamp(o + (f32(h & 65535u) + f32(h >> 16u) - 65535.) / 65535. / 255. * step(.002, o.a), vec4f(0.), vec4f(1.)); }`;

/* What the picture needs besides the heights: how far every place is from the road and which hollows hold water. Made once at the first opening. */
class Ground {
  constructor(game, cv, P, n, o) {
    const c = this.ctx = game.ctx, d = c.device, U = GPUBufferUsage, T = GPUTextureUsage, H = game.terrain.H; this.cv = cv; this.el = cv.getContext('webgpu'); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const K = 128, E = 64; x0 = (x0 + x1 - K * E) / 2; z0 = (z0 + z1 - K * E) / 2; // cells of 64 m around the loop. Every cell takes the nearest place on the road from its neighbours: two sweeps
    const to = new Int32Array(K * K).fill(-1), F = new Float32Array(K * K).fill(1e6), take = (i, j, e) => { if (e < 0) return; const q = j * K + i, v = Math.hypot(P[e * 3] - x0 - (i + .5) * E, P[e * 3 + 1] - z0 - (j + .5) * E); if (v < F[q]) { F[q] = v; to[q] = e; } }, of = (i, j) => i < 0 || j < 0 || i >= K || j >= K ? -1 : to[j * K + i];
    for (let i = 0; i < n; i += 2) take(Math.floor((P[i * 3] - x0) / E), Math.floor((P[i * 3 + 1] - z0) / E), i); for (let r = 0; r < 2; r++) for (const v of [1, -1]) for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) { const i = v > 0 ? a : K - 1 - a, j = v > 0 ? b : K - 1 - b; for (const [x, y] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) take(i, j, of(i + x * v, j + y * v)); }
    const L = lakes(H), wet = Uint8Array.from(L.far), tex = (label, size, format, data, bytesPerRow) => { const t = c.texture({ label, size, format }); d.queue.writeTexture({ texture: t }, data, { bytesPerRow }, size); return t; }, tf = tex('map far', [K, K], 'r32float', F, K * 4), tl = tex('map lakes', [L.w, L.h], 'r8uint', wet, L.w);
    this.U = new Float32Array(16); this.U.set([o.x, o.z, L.x0, L.z0, x0, z0, E, 0], 8); this.ub = c.buffer(64, U.UNIFORM, 'map'); const [Y, pipe] = Ground.pipe(c);
    this.pipe = pipe.then(p => this.p = p); this.group = c.group(Y, [{ buffer: this.ub }, c.shared.terrain.textures.height.createView(), tf.createView(), tl.createView()]);
  }
  static pipe(c) { if (Ground.made) return Ground.made; const d = c.device, V = GPUShaderStage.FRAGMENT, t = (binding, sampleType) => ({ binding, visibility: V, texture: { sampleType } }), Y = c.layout([{ binding: 0, visibility: V, buffer: {} }, t(1, 'unfilterable-float'), t(2, 'unfilterable-float'), t(3, 'uint')], 'map'), module = c.shader('map', WGSL.replace('LAKE', LAKE.toFixed(1)), false);
    const p = d.createRenderPipelineAsync({ label: 'map', layout: d.createPipelineLayout({ bindGroupLayouts: [Y] }), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: c.format }] } }); p.catch(e => console.error('map: ' + e.message)); return Ground.made = [Y, p]; }
  draw(w, h, view, live) { const go = () => { if (!live()) return; const c = this.ctx, d = c.device; this.cv.width = w; this.cv.height = h; this.el.configure({ device: d, format: c.format, alphaMode: 'premultiplied' }); this.U.set(view); d.queue.writeBuffer(this.ub, 0, this.U);
      const e = d.createCommandEncoder({ label: 'map' }), p = e.beginRenderPass({ label: 'map', colorAttachments: [{ view: this.el.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); p.setPipeline(this.p); p.setBindGroup(0, this.group); p.draw(3); p.end(); d.queue.submit([e.finish()]); };
    if (this.p) go(); else this.pipe.then(go, () => { }); }
  free() { this.el.unconfigure(); this.cv.width = this.cv.height = 0; }
}
