// A pad with a fake navigator.getGamepads: dead zone, analog values in the car, keys and pad swapped, menu, rumble, disconnect.
import { Pad, dead, steering, kindOf } from '../../src/pad.js'; import { Car } from '../../src/physics.js'; import { Pad as Flat } from '../physics/mockroad.mjs';
let bad = 0; const ok = (what, v, info = '') => { console.log((v ? 'ok   ' : 'FAIL ') + what + (info !== '' ? '  ' + info : '')); if (!v) bad++; };
const dt = 1 / 120;

ok('dead zone 0.08, then a gentle curve up to full', steering(.07) === 0 && steering(-.08) === 0 && steering(.09) > 0 && steering(.5) < .4 && steering(1) === 1 && steering(-1) === -1 && dead(.03, .04) === 0 && dead(1, .04) === 1);
ok('which glyphs', kindOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)') === 'ps' && kindOf('Xbox 360 Controller') === 'xbox');

const rig = () => {
  const button = () => ({ pressed: false, value: 0 }), effects = [], log = [], on = {}, impacts = [];
  const pad = { index: 0, id: 'Xbox', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, button), vibrationActuator: { playEffect: (type, o) => { effects.push(o); return Promise.resolve(); }, reset: () => { effects.push('reset'); return Promise.resolve(); } } };
  let list = [], reads = 0, t = 0;
  const game = { input: { left: false, right: false, up: false, down: false, hand: false }, paused: false, state: { t: 0, speed: 20, wheels: [{ load: 3000, slipSpeed: 0, kind: 'asphalt' }] }, camera: { peek: (x, y) => { game.look = [x, y]; } }, car: { takeImpacts: () => impacts.splice(0) }, audio: { resume: () => log.push('sound') }, rekey: () => log.push('rekey') };
  const ui = { state: 'drive', driving: true, device: k => log.push('device ' + k), pause: () => { log.push('pause'); ui.driving = false; game.paused = true; }, press: c => log.push(c), drive: () => log.push('go') };
  const P = new Pad(game, ui, { addEventListener: (e, f) => { on[e] = f; } }, { getGamepads: () => { reads++; return list; } });
  const set = (i, v) => { pad.buttons[i] = { pressed: v > .5, value: v }; }, poll = (ms = 16) => P.poll(t += ms);
  return { P, pad, game, ui, on, set, poll, log, effects, impacts, reads: () => reads, connect: () => { list = [pad]; on.gamepadconnected({ gamepad: pad }); }, unplug: () => { list = [null]; on.gamepaddisconnected({ gamepad: pad }); } };
};

{ const r = rig(), I = r.game.input; r.poll(); r.poll(); ok('no pad: nothing is read', r.reads() === 0);
  r.connect(); r.poll(); ok('a pad lying there takes nothing over', !r.P.active && !('steer' in I) && !I.up);
  r.pad.axes[0] = .54; r.set(7, .52); r.set(6, .02); r.poll(); ok('stick and trigger are analog', I.right && !I.left && I.up && !I.down && Math.abs(I.steer - .354) < .01 && Math.abs(I.gas - .5) < 1e-9 && !('brake' in I), JSON.stringify(I));
  r.pad.axes[0] = .05; r.set(7, 0); r.poll(); ok('inside the dead zone it is as if nothing was there', !I.left && !I.right && !I.up && !('steer' in I) && !('gas' in I));
  r.set(14, 1); r.poll(); ok('the D-pad is a switch', I.left && !('steer' in I)); r.set(14, 0);
  r.set(0, 1); r.poll(); ok('A is the handbrake', I.hand); r.set(0, 0); r.set(5, 1); r.poll(); ok('and RB', I.hand); r.set(5, 0);
  r.pad.axes[2] = 1; r.poll(); ok('right stick looks', r.game.look[0] === 1); r.pad.axes[2] = 0;
  r.set(3, 1); r.poll(); r.set(3, 0); r.set(8, 1); r.poll(); r.set(8, 0); r.set(9, 1); r.poll(); r.poll(); ok('Y view, Back map, Start pause, once a press', r.log.filter(x => /Key|Escape/.test(x)).join() === 'KeyC,KeyM,Escape', r.log.join()); r.set(9, 0); }

{ const r = rig(), I = r.game.input; r.connect(); r.set(7, 1); r.pad.axes[0] = -1; r.poll(); ok('a press takes the car over', r.P.active && I.up && I.left && r.log.includes('device xbox') && r.log.includes('sound'));
  r.P.keys(); I.right = true; r.poll(); r.poll(); ok('a key takes it back, though the trigger is still held', !r.P.active && I.right && !I.up && !('gas' in I) && !('steer' in I) && r.log.includes('device ') && r.log.includes('rekey'), JSON.stringify(I));
  r.pad.axes[1] = .2; r.poll(); ok('a worn stick takes nothing back', !r.P.active);
  r.set(7, 0); r.poll(); r.set(7, .9); r.poll(); ok('the pad takes it again with the next pull', r.P.active && I.up && !I.right); }

{ const r = rig(), I = r.game.input; r.connect(); r.ui.driving = false; r.set(0, 1); r.poll(); ok('in the menu A confirms and drives nothing', r.log.includes('Enter') && !I.hand);
  r.ui.driving = true; r.poll(); ok('held on into the drive it is no handbrake', !I.hand); r.set(0, 0); r.poll(); r.set(0, 1); r.poll(); ok('pressed again it is', I.hand); r.set(0, 0);
  r.ui.driving = false; r.log.length = 0; r.pad.axes[1] = .9; r.poll(); r.poll(100); r.poll(100); const once = r.log.filter(x => x === 'ArrowDown').length; r.poll(300); ok('the stick moves the focus, and again while held', once === 1 && r.log.filter(x => x === 'ArrowDown').length === 2); r.pad.axes[1] = 0;
  r.set(1, 1); r.poll(); ok('B goes back', r.log.includes('Escape')); r.set(1, 0); r.set(9, 1); r.poll(); ok('Start resumes', r.log.includes('Resume')); r.set(9, 0); r.set(7, 1); r.poll(); ok('the trigger drives off', r.log.includes('go')); }

{ const r = rig(); r.connect(); r.ui.driving = false; r.ui.press = () => { r.ui.driving = true; }; r.set(0, 1); r.poll(); r.poll(); ok('A that resumed the drive does not pull the handbrake', r.ui.driving && !r.game.input.hand); }
{ const r = rig(); r.connect(); r.set(7, 1); r.poll(); r.unplug(); ok('pulled out while driving: pause, and the pedal is up', r.log.includes('pause') && !r.game.input.up && !('gas' in r.game.input) && !r.P.on); const n = r.reads(); r.poll(); ok('and nothing is read any more', r.reads() === n); }
{ const r = rig(); r.connect(); r.set(7, 1); r.poll(); r.P.keys(); r.unplug(); ok('pulled out while the keys drive: no pause', !r.log.includes('pause')); }

{ const r = rig(), w = r.game.state.wheels[0]; r.connect(); r.set(7, 1); r.poll(); ok('a quiet road does not shake', !r.effects.length);
  w.slipSpeed = 6; for (let i = 0; i < 30; i++) r.poll(); ok('sliding shakes lightly, not every frame', r.effects.length > 2 && r.effects.length <= 6 && r.effects.every(e => e.weakMagnitude <= .35 && !e.strongMagnitude), r.effects.length);
  r.effects.length = 0; r.impacts.push({ t: 0, power: .8, kind: 'rail' }); r.poll(); ok('a hit is strong and short', r.effects[0]?.strongMagnitude === 1 && r.effects[0].duration < 200);
  r.effects.length = 0; r.game.paused = true; r.poll(); r.poll(); ok('paused: off', r.effects.join() === 'reset'); }

/* ---- in the car ---- */
const car = (input, secs, speed = 0, aids) => { const c = new Car(new Flat(.5), aids ? { aids } : {}); c.reset(0, { speed }); for (let i = 0; i < secs / dt; i++) c.step(dt, input); return c.state; };
const raw = { steer: 0, speed: 0, drift: 0, abs: 0, tc: 0 };
for (const aids of [undefined, raw]) {
  const n = aids ? 'no help' : 'all help', turn = v => Math.abs(car({ left: true, up: true, ...(v && { steer: -v }) }, 1, 15, aids).yawRate), a = turn(.25), b = turn(.6), full = turn(1);
  ok(`${n}: the more stick, the more turn`, a > 0 && a < b * .8 && b < full * .95, `${a.toFixed(3)} ${b.toFixed(3)} ${full.toFixed(3)} rad/s`);
  const v = g => car({ up: true, ...(g && { gas: g }) }, 4, 0, aids).speed, g1 = v(.3), g2 = v(1); ok(`${n}: the more gas, the faster`, g1 > 1 && g1 < g2 * .75, `${g1.toFixed(1)} ${g2.toFixed(1)} m/s`);
  const s = p => car({ down: true, ...(p && { brake: p }) }, 1, 30, aids).speed, s1 = s(.3), s2 = s(1); ok(`${n}: the more brake, the slower`, s1 > s2 + 3 && s1 < 30, `${s1.toFixed(1)} ${s2.toFixed(1)} m/s`);
}
{ const same = k => { const a = car(k, 5, 20), b = car({ ...k, steer: undefined, gas: undefined, brake: undefined }, 5, 20); return JSON.stringify(a) === JSON.stringify(b); }; ok('without analog values the car is the same to the last bit', same({ left: true, up: true }) && same({ right: true, down: true })); }
console.log(bad ? bad + ' failed' : 'pad: all checks passed'); process.exit(bad ? 1 : 0);
