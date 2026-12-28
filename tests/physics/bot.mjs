// Scripted keyboard player: quantised presses, 150 ms reaction time, 60 ms shortest press.
const wd = v => { v = ((v % 8192) + 8192) % 8192; return v >= 4096 ? v - 8192 : v; };
export class Bot {
  constructor(car, road, o = {}) { this.c = car; this.r = road; this.o = { vmax: 70 / 3.6, lane: 1.65, grip: 0.45, delay: 0.15, ...o }; this.h = []; this.k = { left: false, right: false, up: false, down: false, hand: false }; this.t = 0; this.next = 0; this.A = {}; this.mode = 'lane'; this.us = 0; }
  see() { const S = this.c.state; this.h.push({ t: S.t, x: S.x, z: S.z, yaw: S.yaw, v: S.speed, r: S.yawRate, slip: S.slip, s: S.s, d: S.d, sw: S.steerWheel }); while (this.h.length > 1 && this.h[1].t <= S.t - this.o.delay) this.h.shift(); return this.h[0]; }
  speedFor(s, v) { let m = this.o.vmax; for (let a = 0; a < 70; a += 5) { const K = Math.abs(this.r.sample(s + a, this.A).curvature); if (K > 1e-3) m = Math.min(m, Math.sqrt(this.o.grip * 9.81 / K + 2 * 3.2 * Math.max(0, a - 0.35 * v))); } return m; }
  keys() {
    const o = this.see(), k = this.k; if (this.c.state.t < this.next) return k; this.next = this.c.state.t + 0.06;
    if (this.script && this.script(o, k)) return k;
    const Ld = 3 + 0.6 * o.v, P = this.r.sample(o.s + Ld, this.A), px = wd(P.x + P.rx * this.o.lane - o.x), pz = wd(P.z + P.rz * this.o.lane - o.z);
    let e = Math.atan2(-px, -pz) - (o.yaw - o.slip); e = Math.atan2(Math.sin(e), Math.cos(e));
    // a player feels how far the key has already turned the wheel (us) and taps towards the amount the bend needs
    const v = Math.max(o.v, 3), kd = 2 * Math.sin(e) / Math.hypot(px, pz), x = Math.max(-1, Math.min(1, (kd * v * v + 0.35 * (kd * v - o.r) * v) / 7)), want = 1.15 * x, th = 0.14, us = this.us;
    k.left = want - us > th; k.right = want - us < -th; this.us += Math.max(-1, Math.min(1, (k.left - k.right - us) / 0.06 / 2.8)) * 0.06 * 2.8;
    const vt = this.speedFor(o.s, o.v); k.up = o.v < vt - 0.3; k.down = o.v > vt + 1.2; k.hand = false; return k;
  }
}
