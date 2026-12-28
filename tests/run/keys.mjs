// WASD beside the arrows: both at once, and a pedal is up only when both of its keys are
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8'), i = s.indexOf('  #keys() {'), j = s.indexOf('  #shadowTargets()'); let bad = 0; const ok = (v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + t); if (!v) bad++; };
const on = {}, g = new (new Function('addEventListener', `return class { input = {}; emit() {} ${s.slice(i, j).replace('#keys', 'keys')} }`)((t, f) => { on[t] = f; }))(); g.keys();
const ev = (t, code, o = {}) => on[t]?.({ code, preventDefault() { }, ...o }), is = q => ['left', 'right', 'up', 'down', 'hand'].filter(k => g.input[k]).join() === q;
for (const [a, b, k] of [['KeyW', 'ArrowUp', 'up'], ['KeyS', 'ArrowDown', 'down'], ['KeyA', 'ArrowLeft', 'left'], ['KeyD', 'ArrowRight', 'right']]) { ev('keydown', a); const one = is(k); ev('keydown', b); ev('keyup', a); const both = is(k); ev('keyup', b); ok(one && both && is(''), `${a} and ${b}: ${k}`); }
ev('keydown', 'KeyW'); ev('keydown', 'ArrowLeft'); ev('keydown', 'Space'); ok(is('left,up,hand'), 'letters and arrows mixed'); ev('blur'); on.blur(); ok(is(''), 'nothing stays down when the window is left');
ev('keydown', 'KeyW', { metaKey: true }); ok(is(''), 'Command + W is not the gas'); ev('keydown', 'KeyD'); ev('keyup', 'MetaLeft'); ok(is(''), 'no key sticks after Command');
console.log(bad ? bad + ' failed' : 'keys: all checks passed'); process.exit(bad ? 1 : 0);
