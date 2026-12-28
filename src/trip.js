// What the car knows about the journey: the clock, the fuel and how far it takes you, the temperature outside, and the speed as the wheels tell it.
import { mistAt, rainAt, snowAt } from './regions.js';
const START = 19 * 60 + 42, FAST = 4, TANK = 60; // min; minutes on the dash per minute of driving; litres
const IDLE = .00032, FULL = .027, MEMORY = 45000; // litres a second standing, and at full load at 7200 rpm; m: over how much road the consumption is averaged
const DRY = 12.5, LAPSE = .012, LOW = 268, LAG = 7; // degrees down in the valley; degrees per m of height; m; s: the sensor behind the bumper is slow
export class Trip {
  constructor() { this.clock = START; this.v = 0; this.reset(); }
  reset() { this.fuel = .75 * TANK; this.use = 10.9; this.range = this.#far(); this.km = this.range; this.held = 0; this.air = null; this.deg = null; this.at = 0; }
  #far() { return this.fuel / this.use * 100; }
  update(dt, S, started, wx) {
    const m = S.distance || 0, ds = m - this.at; if (ds < -5) this.reset(); this.at = m; // a new start: full of hope again
    // the wheels that drive tell the speed: more than the car really does when they spin, nothing when the hand brake holds them
    const w = S.wheels, v = w?.[3]?.omega === undefined ? Math.abs(S.speed || 0) : Math.abs(w[2].omega + w[3].omega) / 2 * (w[2].radius || R); this.v += (v - this.v) * Math.min(1, dt * 11); if (this.v < .15) this.v = 0;
    if (started) {
      this.clock += dt / 60 * FAST; const rev = (S.rpm || 0) / 7200, load = Math.max(0, Math.min(1, S.load || 0)), q = load < .02 && rev > .22 ? 0 : IDLE + FULL * load * rev; this.fuel = Math.max(2.4, this.fuel - q * dt);
      if (ds > 0 && ds < 50 && this.v > 1) this.use += (Math.min(60, q * dt / ds * 1e5) - this.use) * Math.min(1, ds / MEMORY); this.range += (this.#far() - this.range) * Math.min(1, dt * .5);
    }
    this.held += dt; if (this.held > 1.2 && Math.abs(this.range - this.km) > .7) { this.km += Math.sign(this.range - this.km) * Math.max(1, Math.round(Math.abs(this.range - this.km) * .5)); this.held = 0; }
    const s = S.s || 0, dry = DRY - Math.max(0, (S.y || LOW) - LOW) * LAPSE - 1.8 * rainAt(s) - 3.2 * (wx?.rain || 0) - 1.2 * mistAt(s) - (this.clock - START) * .02, snow = snowAt(s), air = dry + (.4 - dry) * snow;
    this.air = this.air === null ? air : this.air + (air - this.air) * Math.min(1, dt / LAG); if (this.deg === null || Math.abs(this.air - this.deg) > .32) this.deg = Math.round(this.air * 2) / 2; // half degrees, and no flicker between two of them
  }
  get level() { return this.fuel / TANK; }
}
const R = .33; // m, should a wheel not say its own
