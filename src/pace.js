/* Dynamic resolution and what is left out on a slow machine. Input: GPU time of single frames, or without timers the delay from submit to done, and the time between frames on the screen. Output: the scale and four switches.
   A graphics chip lowers its own clock while it keeps up, above all in Low Power Mode: a frame then takes about 14 ms however little there is to draw. So a long GPU time alone proves nothing;
   frames that come late do. Fast down: about a quarter of a second when frames are being missed. Up: while no frame is late a slightly larger picture is tried; a step that had to be
   taken back is not tried again for a while, each time longer.
   The way down: 4x in the cabin (spare) goes, then lean (rear view and far shadows are drawn less often, half the drops: nobody sees it) together with the resolution down to MID, then bare (no lens blur, no bounced light),
   then the resolution down to the lowest, last of all poor (what the setting "low" leaves out). The way up is the same backwards, so what makes the look comes back before pixels above MID do. "high" ends at MID and bare. */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), MID = .75;
const BARE = .98, POOR = .86; // what is left of a frame's time without these things (measured on an M5 Pro, 27 Dec after the lens and cabin passes got cheaper: bare 0.0 of 4.7 to 6.1 ms at 0.75, poor 0.5 to 0.8 of 3.8 to 4.9 ms at 0.5)
export class Pace {
  constructor() { this.spare = this.lean = this.bare = this.poor = false; this.cutAt = this.backAt = -99; this.backFor = 6; this.sh = .3; this.ban = 0; this.banFor = 20; this.flip = -99; this.flipFor = 5; this.up = null; this.calm = 1.6; this.clear(0); }
  clear(now) { this.g = []; this.q = []; this.iv = []; this.cpu = []; this.since = now; }
  #put(a, v, n = 90) { a.push(v); if (a.length > n) a.shift(); }
  gpu(ms, sh) { if (ms > 0 && ms < 500) { this.#put(this.g, ms); this.sh += (sh - this.sh) * .1; } } wait(ms) { this.#put(this.q, ms); } frame(iv, cpu) { this.#put(this.iv, iv); this.#put(this.cpu, cpu); }
  static mean(a, lo = .1, hi = .9) { const s = Float64Array.from(a).sort(), i = Math.floor(s.length * lo), j = Math.max(i + 1, Math.ceil(s.length * hi)); let v = 0; for (let k = i; k < j; k++) v += s[k]; return v / (j - i); }
  // scale at which a frame of g ms would take t ms
  fit(k, g, t, lo, hi) { const s = this.sh; return clamp(Math.round(k * Math.sqrt(clamp((t / g - s) / (1 - s), .1, 6)) * 20) / 20, lo, hi); }
  // during loading: the first measurement may move the scale either way, the ones after it only down. A machine that would not hold MID starts without the expensive things at once
  first(k, g, sh, lo, hi, i, low = true) { this.sh = sh; const at = v => g * (sh + (1 - sh) * (v / k) ** 2), mid = clamp(MID, lo, hi); if (at(mid) > 15) { if (!this.bare) { this.lean = this.bare = true; g *= BARE; } if (low && !this.poor && at(lo) > 14.5) { this.poor = true; g *= POOR; } } return g > 15.5 || (!i && g < 9.5) ? this.fit(k, g, 11.5, this.bare ? lo : mid, hi) : k; }
  /* low: whether poor is allowed */
  step(now, k, lo, hi, aa, low = true) { const n = this.iv.length; if (n < 8) return k; const raw = Pace.mean(this.iv), slow = this.capped = raw > 30 && raw < 36.5 && this.iv.filter(v => Math.abs(v - raw) < 5).length > .9 * n && (this.g.length ? Pace.mean(this.g) : this.q.length ? Pace.mean(this.q, .15, .4) : 99) < 15 /* the browser itself shows only every second picture (Safari in Low Power Mode or in an embedded page) while the chip is done early: that is no late frame */, off = slow ? 16.67 : 0, iv = raw - off, late = this.iv.filter(v => v > 21 + off).length / n, missed = iv > 19.2 || (n >= 40 && late > .07), even = late < .02 && iv < 17.6; let g, m = this.g.length;
    if (m) g = Pace.mean(this.g); else { m = this.q.length; if (!m || Pace.mean(this.cpu) > .7 * iv) return k; g = Math.min(Pace.mean(this.q, .15, .4), Math.max(iv, 16)); } // no timers: a queue that never empties takes at least the frame interval; a slow processor is not the resolution's fault
    if (m < 8) return k; const mid = clamp(MID, lo, hi), tried = this.up && now - this.up.t < 10; const go = v => { if (v > k) this.up = { t: now, k }; else if (tried) { this.ban = now + this.banFor; this.banFor = Math.min(300, this.banFor * 2.5); this.up = null; } if (v < k) this.calm = Math.min(20, this.calm * 1.5); this.clear(now); return v; };
    const over = (g > 17 && missed) || g > 19 || (m >= 40 && ((missed && g > 11) || g > 16.2)), age = now - this.since;
    if (over) { if (this.spare) { this.spare = false; this.flip = now; this.flipFor = Math.min(600, this.flipFor * 4); this.clear(now); return k; }
      const end = this.bare ? lo : mid, v = tried ? this.up.k : Math.min(k * .94, Math.max(k * .8 /* a chip needs a moment to raise its clock: one long look at the load is no reason for half the picture */, this.fit(k, Math.max(g, 13), 11.8, lo, hi))); if (k > end + .001) { if (!tried) this.lean = true; return go(Math.max(end, v)); }
      if (m >= 24 && !(this.bare && (this.poor || !low))) { if (now - this.backAt < 15) this.backFor = Math.min(600, this.backFor * 4); this.cutAt = now; if (!this.lean) this.lean = true; else if (!this.bare) this.bare = true; else this.poor = true; this.clear(now); } return k; }
    if (age > 60) this.calm = 1.6; if (m < 60 || age < this.calm || missed) return k;
    if (this.spare && !aa) { this.spare = false; this.clear(now); return k; }
    // the look comes back before the pixels do: first what "low" leaves out, from MID on light and lens
    const back = this.poor ? 'poor' : this.bare && k >= mid - .001 ? 'bare' : this.lean && !this.bare && k >= Math.min(hi, 1) - .051 ? 'lean' : '', need = { poor: 14 * POOR, bare: 14 * BARE, lean: 12.5 }[back];
    if (back && (g < need || (even && g < 15 && now - this.cutAt > 4 * this.backFor)) && now - this.cutAt > this.backFor) { this[back] = false; this.backAt = this.cutAt = now; this.clear(now); return k; }
    const top = this.poor ? lo : this.bare ? mid : hi; if (k < top - .001 && now > this.ban) { if (g < 9.2) { const v = this.fit(k, g, 10.6, lo, Math.min(top, k * (g < 7 ? 1.35 : 1.15))); if (v > k + .04 || (v === top && v > k)) return go(v); } else if (even && g < 15.2) return go(Math.min(top, Math.round(k * 1.09 * 20 + .3) / 20)); }
    if (!this.spare && aa && k >= hi - .05 && !this.lean && (g < 9 || (even && g < 14.8)) && now - this.flip > this.flipFor) { this.spare = true; this.flip = now; this.clear(now); }
    return k; }
}
