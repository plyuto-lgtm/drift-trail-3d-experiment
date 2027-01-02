// Xbox and PlayStation pads (Gamepad API, "standard" mapping). Nothing is read until one is connected; game.run calls poll() once a frame.
// Driving writes game.input: the switches the keys write, plus steer -1..1 (+ = right), gas 0..1 and brake 0..1, which scale what the switches ask for.
// The last used device wins: any press takes the car over, a key (keys()) takes it back.
const DZ = .08, TRIG = .04, LOOK = .12, WAKE = .25;
const A = 0, B = 1, Y = 3, RB = 5, LT = 6, RT = 7, BACK = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
/* a dead zone, then the rest of the travel as 0..1 again */
export const dead = (v, z) => { const a = Math.abs(v || 0); return a <= z ? 0 : Math.sign(v) * Math.min(1, (a - z) / (1 - z)); };
export const steering = x => { const v = dead(x, DZ); return Math.sign(v) * Math.abs(v) ** 1.5; }; // gentle around the middle, full at the end
export const kindOf = id => /054c|dualsense|dualshock|playstation/i.test(id || '') ? 'ps' : 'xbox';
const value = (p, i) => p.buttons[i]?.value || 0, down = (p, i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > .5);

export class Pad {
  constructor(game, ui, win = globalThis, nav = globalThis.navigator) {
    this.game = game; this.ui = ui; this.nav = nav; this.on = false; this.active = false; this.index = -1; this.seen = new Map(); this.late = new Set(); this.dir = ''; this.next = 0; this.buzz = { until: 0, heavy: 0, motor: null };
    win.addEventListener('gamepadconnected', () => { this.on = true; });
    win.addEventListener('gamepaddisconnected', e => this.gone(e.gamepad?.index));
  }
  pads() { try { return [...(this.nav.getGamepads?.() || [])].filter(p => p && p.connected !== false && p.mapping === 'standard'); } catch { return []; } }
  /* the pad in use is pulled out or runs flat: the drive waits */
  gone(index) {
    this.seen.delete(index); this.on = this.pads().some(p => p.index !== index);
    if (index !== this.index) return;
    this.index = -1; if (!this.active) return; this.ui.pause(); this.release();
  }
  /* a key was pressed */
  keys() { if (this.active) this.release(); }
  release() {
    this.active = false; this.still(); this.game.camera?.peek?.(0, 0); const I = this.game.input; delete I.steer; delete I.gas; delete I.brake;
    if (this.ui.state !== 'finish') { for (const k in I) I[k] = false; if (this.ui.driving) this.game.rekey?.(); } // behind the finish the car steers itself
    this.ui.device('');
  }
  poll(now) {
    if (!this.on) return;
    const pads = this.pads(); if (this.index >= 0 && !pads.some(p => p.index === this.index)) this.gone(this.index);
    let used = null; const edges = new Set();
    for (const p of pads) {
      const was = this.seen.get(p.index) || { b: [], a: [0, 0, 0, 0], t: [0, 0] }, b = p.buttons.map((_, i) => down(p, i)), pressed = b.flatMap((v, i) => v && !was.b[i] ? [i] : []);
      // a stick or a trigger counts when it has moved, not while it rests somewhere: a worn stick takes nothing away from the keys
      const moved = p.axes.slice(0, 4).some((v, i) => Math.abs(v) > WAKE && Math.abs(v - was.a[i]) > .15), pulled = [LT, RT].some((i, j) => value(p, i) > WAKE && value(p, i) - was.t[j] > .15);
      const wake = pressed.length || moved || pulled;
      this.seen.set(p.index, { b, a: p.axes.slice(0, 4).map((v, i) => moved || Math.abs(v - was.a[i]) > .15 ? v : was.a[i]), t: [LT, RT].map((i, j) => pulled || Math.abs(value(p, i) - was.t[j]) > .15 ? value(p, i) : was.t[j]) });
      if (wake && (!used || p.index === this.index)) { used = p; edges.clear(); for (const i of pressed) edges.add(i); if (pulled && value(p, RT) > WAKE) edges.add('gas'); }
    }
    if (used) { const kind = kindOf(used.id); if (!this.active || used.index !== this.index || kind !== this.kind) { this.active = true; this.index = used.index; this.kind = kind; this.ui.device(kind); } if (edges.size) this.game.audio?.resume?.(); } // not every browser lets a pad start the sound; then the first key or click does
    const p = this.active && pads.find(q => q.index === this.index); if (!p) return;
    const ui = this.ui, driving = ui.driving;
    // menu: the stick and the D-pad move the focus, again and again while held
    const x = p.axes[0] || 0, y = p.axes[1] || 0, far = this.dir ? .35 : .55;
    const dir = down(p, UP) ? 'ArrowUp' : down(p, DOWN) ? 'ArrowDown' : down(p, LEFT) ? 'ArrowLeft' : down(p, RIGHT) ? 'ArrowRight' : Math.abs(y) > Math.max(far, Math.abs(x)) ? (y < 0 ? 'ArrowUp' : 'ArrowDown') : Math.abs(x) > far ? (x < 0 ? 'ArrowLeft' : 'ArrowRight') : '';
    const step = dir && (dir !== this.dir || now >= this.next); if (step) this.next = now + (dir !== this.dir ? 400 : 140); this.dir = dir;
    if (!driving) for (const i of [A, RB]) if (down(p, i)) this.late.add(i); // what chooses in the menu is no handbrake until it has been let go
    if (edges.has(START)) ui.press(driving ? 'Escape' : 'Resume');
    else if (edges.has(BACK)) ui.press('KeyM');
    else if (edges.has(Y)) ui.press('KeyC');
    else if (!driving && edges.has(A)) ui.press('Enter');
    else if (!driving && edges.has(B)) ui.press('Escape');
    else if (!driving && edges.has('gas')) ui.drive(); // on the start page the pedal drives off, as the key does
    else if (!driving && step) ui.press(dir);
    this.#drive(p); this.#rumble(p, now);
  }
  #drive(p) {
    const g = this.game, I = g.input;
    if (!this.ui.driving) { g.camera?.peek?.(0, 0); return; }
    for (const i of this.late) if (!down(p, i)) this.late.delete(i);
    const s = steering(p.axes[0]), digital = (down(p, RIGHT) ? 1 : 0) - (down(p, LEFT) ? 1 : 0), gas = dead(value(p, RT), TRIG), brake = dead(value(p, LT), TRIG);
    I.left = digital ? digital < 0 : s < 0; I.right = digital ? digital > 0 : s > 0; I.up = gas > 0; I.down = brake > 0;
    I.hand = [A, RB].some(i => down(p, i) && !this.late.has(i));
    if (!digital && s) I.steer = s; else delete I.steer; // the D-pad is a switch, like an arrow
    if (gas) I.gas = gas; else delete I.gas;
    if (brake) I.brake = brake; else delete I.brake;
    g.camera?.peek?.(dead(p.axes[2], LOOK), dead(p.axes[3], LOOK));
  }
  still() { const m = this.buzz.motor; this.buzz = { until: 0, heavy: 0, motor: null }; try { m?.reset?.()?.catch?.(() => {}); } catch { } }
  #play(motor, duration, strongMagnitude, weakMagnitude) { this.buzz.motor = motor; try { motor.playEffect('dual-rumble', { duration, strongMagnitude, weakMagnitude })?.catch?.(() => {}); } catch { } }
  /* light for sliding tyres, the limiter and gravel, short and strong for a hit */
  #rumble(p, now) {
    const g = this.game, S = g.state, hits = g.car?.takeImpacts?.('pad') || [], motor = p.vibrationActuator;
    if (!this.ui.driving || g.paused || !S) { if (this.buzz.motor) this.still(); return; }
    if (!motor?.playEffect) return;
    let hit = 0, scrape = 0; for (const h of hits) { if (S.t - h.t > .3) continue; if (h.kind === 'scrape') scrape = .3; else hit = Math.max(hit, h.power || 0); }
    const B_ = this.buzz;
    if (hit > .03 && now >= B_.heavy) { B_.heavy = now + 160; this.#play(motor, 140, Math.min(1, .5 + hit), Math.min(1, .4 + hit)); return; }
    if (now < B_.until || now < B_.heavy) return;
    let slip = 0, gravel = 0; for (const w of S.wheels || []) { if (w.load <= 50) continue; slip = Math.max(slip, Math.abs(w.slipSpeed || 0)); if (S.speed > 2 && w.kind === 'gravel') gravel += .25; }
    const strong = Math.min(.3, gravel * .3), weak = Math.max(scrape, Math.min(.35, Math.max(0, slip - 1.5) * .05), S.limiter ? .25 : 0, gravel * .35);
    if (strong > .02 || weak > .02) { B_.until = now + 90; this.#play(motor, 110, strong, weak); }
  }
}
