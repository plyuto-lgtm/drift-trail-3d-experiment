// One drive: from the start to the finish line, what counts on the way, and the result. No DOM and no car in here, it reads car.state once a frame.
export const PAR = 900, SECOND = 10; // s, and points for every second below it
/* The score of a lap: the points of its drifts, and ten for every second under fifteen minutes. */
export function score(drift, time) { const d = Math.round(drift), t = SECOND * Math.max(0, PAR - Math.floor(time)); return { drift: d, time: t, total: d + t }; }

export class Run {
  constructor(length) { this.L = length; this.reset(0); }
  // s: where the car stands. The finish is the place where the loop closes, s = 0 = length
  reset(s) { this.at = this.far = this.last = s; this.goal = this.L; this.lap = 1; this.before = 0; this.t = this.dist = null; this.#clear(); }
  #clear() { this.done = null; this.time = this.driven = this.top = this.drift = this.drifts = this.best = this.chain = 0; this.held = 0; this.skip = false; this.banked = this.lost = 0; }
  /* another lap; the score goes on */
  next() { this.before += this.done.total; this.goal += this.L; this.lap++; this.#clear(); this.skip = true; }
  get left() { return Math.max(0, this.goal - this.far); }               // m to the finish; never grows, whatever the car does
  get share() { return Math.min(1, 1 - this.left / this.L); }           // part of the lap that is done
  get total() { return this.before + (this.done?.total ?? Math.round(this.drift)); }
  /* S: car.state. True in the one step in which the car crosses the line. banked, lost: points of a drift that ended in this step */
  step(S) {
    const { L } = this; this.banked = this.lost = 0;
    let d = S.s - this.last; d -= L * Math.round(d / L); this.last = S.s; // the way along the road, also over the seam of the loop
    if (Math.abs(d) > 100) this.at = this.far = this.goal - L + S.s; else this.at += d; // somebody has put the car elsewhere
    if (this.at > this.far) this.far = this.at; // forward only: what was driven back has to be driven again before it counts
    const dt = this.t === null ? 0 : S.t - this.t, m = this.dist === null ? 0 : S.distance - this.dist; this.t = S.t; this.dist = S.distance;
    if (this.done) return false;
    if (dt > 0 && dt < 1) { this.time += dt; if (m > 0) this.driven += m; } if (S.speed > this.top) this.top = S.speed;
    const D = S.drift; if (this.skip) this.skip = D.active; else if (D.active) { this.chain = D.points; this.held = D.time; } else if (this.chain) { if (D.points) this.#bank(); else this.lost = this.chain; this.chain = 0; } // no points at the end: the car took them back after a hit
    if (this.far < this.goal) return false;
    if (this.chain) this.#bank(); this.chain = 0; this.done = score(this.drift, this.time); return true;
  }
  #bank() { const p = Math.round(this.chain); this.banked = p; this.drift += p; if (p > this.best) this.best = p; if (this.held > 1) this.drifts++; } // shorter than a second is a wobble, not a drift
}
