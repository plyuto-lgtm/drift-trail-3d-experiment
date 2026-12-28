// The door (src/gate.js: who may start) and the figures of the loading list (src/sizes.js, src/load.js)
import fs from 'node:fs'; import { decide, chromium, LIMIT } from '../../src/gate.js'; import { safari } from '../../src/config.js'; import { blocked } from '../../src/country.js'; import { FILES } from '../../src/sizes.js'; import { Load, PARTS, tap } from '../../src/load.js';
let bad = 0, n = 0; const is = (what, got, want) => { n++; if (got !== want) { bad++; console.log('FAIL', what, '-', JSON.stringify(got), 'expected', JSON.stringify(want)); } };

/* ---- who may start ---- */
const pc = { closed: false, touch: 0, fine: true, coarse: false, side: 900, w: 1440, h: 800, was: undefined }, phone = { touch: 5, fine: false, coarse: true, side: 390, w: 390, h: 844 }, pad = { touch: 5, fine: false, coarse: true, side: 820, w: 820, h: 1180 };
for (const [what, f, want] of [
  ['computer', {}, ''], ['computer without a mouse', { fine: false }, ''], ['laptop with a touch screen', { touch: 10 }, ''],
  ['phone', phone, 'touch'], ['phone on its side', { ...phone, w: 844, h: 390 }, 'touch'], ['phone with a pen', { ...phone, fine: true, side: 412, w: 412 }, 'touch'], ['phone asking for the desktop page', { ...phone, w: 980, h: 1700 }, 'touch'],
  ['iPad', pad, 'touch'], ['iPad on its side', { ...pad, w: 1180, h: 820 }, 'touch'], ['iPad with a trackpad', { ...pad, fine: true }, ''], ['iPad with a trackpad, half the screen', { ...pad, fine: true, w: 507 }, 'small'],
  ['narrow window', { w: LIMIT.w - 1 }, 'small'], ['low window', { h: LIMIT.h - 1 }, 'small'], ['just large enough', { w: LIMIT.w, h: LIMIT.h }, ''], ['no window yet', { w: 0, h: 0 }, 'small'],
  ['small touch laptop window', { touch: 10, w: 600 }, 'small'],
  // the country comes first, then the device, then the window
  ['closed country', { closed: true }, 'country'], ['closed country, phone', { ...phone, closed: true }, 'country'], ['closed country, small window', { closed: true, w: 300 }, 'country'], ['phone in a small frame', { ...phone, w: 300, h: 300 }, 'touch'],
  // once shut it takes a little more to open again
  ['shut, at the limit', { was: 'small', w: LIMIT.w, h: LIMIT.h }, 'small'], ['shut, nearly', { was: 'small', w: LIMIT.w + LIMIT.more - 1 }, 'small'], ['shut, wide enough but low', { was: 'small', h: LIMIT.h + LIMIT.more - 1 }, 'small'], ['open again', { was: 'small', w: LIMIT.w + LIMIT.more, h: LIMIT.h + LIMIT.more }, ''] ]) is(what, decide({ ...pc, ...f }), want);
{ let was, flips = 0; for (let i = 0; i < 200; i++) { const now = decide({ ...pc, w: LIMIT.w + Math.round(9 * Math.sin(i)), was }); if (now !== (was || '')) flips++; was = now; } is('changes while the width trembles round the limit', flips, 1); }
for (const [z, want] of [['Europe/Moscow', 'country'], ['Asia/Yekaterinburg', 'country'], ['Europe/Minsk', 'country'], ['Asia/Tehran', 'country'], ['Europe/Lisbon', ''], ['Europe/Kyiv', ''], ['UTC', '']]) { globalThis.LL_OPTS = { zone: z }; is(z, decide({ ...pc, closed: blocked() }), want); }
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ';
for (const [what, nav, want] of [['Chrome', { userAgentData: { brands: [{ brand: 'Not.A/Brand' }, { brand: 'Chromium' }, { brand: 'Google Chrome' }] } }, true], ['Edge by its name', { userAgent: UA + 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0' }, true], ['Safari', { userAgent: UA + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15' }, false], ['Firefox', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:147.0) Gecko/20100101 Firefox/147.0' }, false], ['nothing known', {}, false]]) is(what, chromium(nav), want);
for (const [what, ua, want] of [['Safari on a Mac', UA + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15', true], ['Chrome is not Safari', UA + 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36', false], ['Firefox is not Safari', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:147.0) Gecko/20100101 Firefox/147.0', false], ['nothing known is not Safari', '', false]]) is(what, safari({ userAgent: ua }), want);
is('Safari is sent to Chrome', decide({ ...pc, safari: true }), 'safari'); is('Safari, small window', decide({ ...pc, safari: true, w: 300 }), 'safari'); is('Safari on a phone', decide({ ...phone, safari: true }), 'touch'); is('Safari, closed country', decide({ ...pc, safari: true, closed: true }), 'country');

/* ---- the files ---- */
const root = new URL('../../', import.meta.url), all = Object.entries(FILES).flatMap(([k, o]) => Object.entries(o).map(([f, s]) => [k, f, s])), sum = all.reduce((a, q) => a + q[2], 0);
for (const [, f, s] of all) { let real = -1; try { real = fs.statSync(new URL('assets/' + f, root)).size; } catch { } is(`${f} (run tools/sizes.py)`, s, real); }
is('files listed twice', all.length - new Set(all.map(q => q[1])).size, 0); for (const k in FILES) is('part ' + k, PARTS.some(p => p[0] === k), true);
/* every step of the list is one that main.js or boot.js reports */
{ const src = ['src/main.js', 'src/boot.js'].map(f => fs.readFileSync(new URL(f, root), 'utf8')).join('\n'), mods = src.match(/RENDER = \[([^\]]*)\]/)[1]; for (const [, , steps] of PARTS) for (const s of steps) is('step ' + s, mods.includes(`'${s}'`) || src.includes(`step('${s}'`), true); for (const m of mods.match(/\w+/g)) is('module ' + m, PARTS.some(p => p[2].includes(m)), true); }

/* ---- the figures ---- */
{ const L = new Load(); is('total', L.total, sum); is('empty', L.p, 0); is('nothing begun', L.parts.some(q => q.on), false); let last = 0, back = 0; const look = () => { if (L.p < last) back++; last = L.p; };
  L.step('gi', 0); is('begun', L.parts.at(-1).on, true); is('begun is not done', L.p, 0);
  for (const [, f, s] of all) { L.got(f, s >> 1); look(); L.got(f, s >> 2); look(); L.got(f, 9e9); look(); L.got(f); look(); } is('bytes at the end', L.bytes, L.total); is('files alone are not all', L.p < .9, true);
  L.got('tex/unknown.webp'); L.step('unknown', 1); is('unknown names count nothing', L.bytes, L.total);
  L.step('warm', .4); look(); L.step('warm', .2); look(); for (const [, , steps] of PARTS) for (const s of steps) { L.step(s, 0); look(); L.step(s, 1); look(); } is('never backwards', back, 0); is('all', L.p, 1); is('every part', L.parts.every(q => q.p === 1), true); is('100 %', Math.floor(L.p * 100 + 1e-6), 100);
  const M = new Load(); M.got('cabin/cabin.js', 5e6); M.finish(); is('finished early', M.p, 1); is('finished early, bytes', M.bytes, M.total); }
{ const data = new Uint8Array(300000).map((_, i) => i * 7), r = tap(new Response(data, { headers: { 'content-type': 'image/webp' } }), 'x'), b = await r.blob(), c = new Uint8Array(await b.arrayBuffer()); is('counted on the way, type', b.type, 'image/webp'); is('counted on the way, bytes', c.length === data.length && c.every((v, i) => v === data[i]), true); const no = { ok: true }; is('no stream, no change', tap(no, 'x'), no); }
console.log(`${all.length} files, ${(sum / 1e6).toFixed(1)} MB`); console.log(bad ? `gate: ${bad} of ${n} failed` : `gate: all ${n} checks passed`); process.exit(bad ? 1 : 0);
