// The instrument cluster: one black face, painted here in millimetres (q: x right, y up, origin midway between the dials).
// U.ui:  x seconds since the ignition, y seconds since the last gear change, z load 0..1, w fuel 0..1
// U.ui2: x tilt of the horizon (rad), y distance driven (m, wraps), z how high the sun stands 0..1, w oil 0..1
// U.eye.w, U.led.w: angles of the two pointers; U.led.x: where the red zone begins; U.misc.w: flashes at the limiter
export const CLUSTER_WGSL = /* wgsl */`
fn ease3(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t); }
const CLD = 0.50; // how bright the whole instrument is in the dark cabin
fn wrapA(a: f32) -> f32 { return a - 6.2831853 * floor(a / 6.2831853 + 0.5); }
fn ring_wake(T: f32, a: f32) -> f32 { return smoothstep(-0.35, 0.10, ease3(0.05, 0.85, T) * 3.6 - abs(a)); } // the rings light up from the top round both sides
fn live_at(q: vec2f, r: vec4f, uv0: vec2f, z: f32) -> vec2f { let c = r.xy + vec2f(r.z, -r.w) * 0.5; let p = c + (q - c) / z - r.xy; if (p.x > 0.0 && p.x < r.z && p.y < 0.0 && p.y > -r.w) { return uv0 + vec2f(p.x, -p.y) * PNL; } return vec2f(-1.0); }
fn band_col(t: f32) -> vec3f { return mix(vec3f(0.55, 0.004, 0.002), vec3f(1.05, 0.034, 0.012), smoothstep(0.40, 1.0, t)); } // deep red inside, amber at the rim
fn seg(p: vec2f, a: vec2f, b: vec2f, w0: f32, w1: f32, e: f32) -> f32 { let d = b - a; let t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); let w = mix(w0, w1, t); return 1.0 - smoothstep(w - e, w + e, length(p - a - d * t)); }
fn segd(p: vec2f, a: vec2f, b: vec2f) -> f32 { let d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
fn near_glow(d: f32) -> f32 { return 0.34 * exp(-max(d, 0.0) / 0.62) + 0.030 * exp(-max(d, 0.0) / 1.9); } // a short, tight glow: d in mm from the lit edge
fn horizon(c: vec2f, e: f32) -> vec3f { // c from the middle of the face: a bar of red light between the dials, brightest where it leaves them, with a hot upper edge and light that streams outwards while driving
  let T = U.ui.x; let k = ease3(0.30, 1.05, T); if (k <= 0.0) { return vec3f(0.0); } let ax = abs(c.x); let h = c.y - c.x * U.ui2.x * 0.45; let run = smoothstep(k * 40.0, k * 40.0 - 9.0, ax); let flash = exp(-sq((T - 0.75) / 0.20)); let load = U.ui.z;
  let sd = sq(sat(ax / 27.5)); let side = 0.70 + 0.30 * sd; let y = h + 0.6; let hw = 3.9 + 3.6 * sd; let body = exp(-pow(abs(y) / hw, 2.0)); let soft = exp(-abs(y) / (hw * 1.7)); let lw = max(0.18, e);
  let s1 = fract(ax * 0.045 - U.ui2.y * 0.050 + 0.30 * sin(h * 0.55 + 1.3)); let flow = 1.0 + 0.16 * smoothstep(0.0, 0.25, s1) * smoothstep(1.0, 0.45, s1);
  var o = vec3f(0.98, 0.038, 0.014) * body * side * flow * (0.78 + 0.36 * load + flash * 1.1) + vec3f(0.74, 0.014, 0.006) * soft * (0.20 + 0.16 * sd) * (0.8 + 0.5 * load + flash * 1.5);
  o += vec3f(1.15, 0.150, 0.055) * exp(-sq((h + 2.6) / lw)) * (0.18 / lw) * side * (0.60 + 0.35 * load + flash); return o * run * smoothstep(27.0, 13.0, abs(c.y)); }
fn small_gauge(c: vec2f, v: f32, low: f32, e: f32) -> vec3f { // black face. Printed ticks lie in the dial atlas; here: thin inner arc, coloured blocks at the ends, the needle with its ring
  let rl = length(c); let an = atan2(c.x, c.y); let R1 = PSD.z; let A = PSD.w; if (rl > R1 + 1.2) { return vec3f(0.0); } let va = A * (2.0 * v - 1.0); var o = vec3f(0.0);
  o += vec3f(0.92, 0.070, 0.024) * (1.0 - smoothstep(0.17 - e * 0.7, 0.17 + e, abs(rl - R1 + 4.3))) * (1.0 - smoothstep(-e, e, (abs(an) - A - 0.10) * rl)) * 0.80;
  let blk = smoothstep(-e, e, 0.92 - abs(rl - R1 + 1.25)) * smoothstep(-e, e, (abs(an) - A * 0.785) * rl) * (1.0 - smoothstep(-e, e, (abs(an) - A * 0.955) * rl)); let left = an < 0.0; let fuel = low < 0.5;
  o += blk * select(select(vec3f(0.030, 0.050, 0.150), vec3f(0.0), fuel), select(vec3f(1.05, 0.095, 0.022), vec3f(0.0), fuel), !left) + blk * select(0.0, 1.0, fuel && left) * vec3f(1.05, 0.095, 0.022);
  let nd = vec2f(sin(va), cos(va)); let ns = c.x * nd.y - c.y * nd.x; let nt = dot(c, nd); let hot = vec3f(1.05, 0.46, 0.25); let cap = 1.0 - smoothstep(-e, e, abs(nt - 2.6) - 7.0); let cap2 = 1.0 - smoothstep(-e, e, abs(nt + 1.7) - 2.9);
  let line = max((1.0 - smoothstep(0.34 - e * 0.7, 0.34 + e, abs(ns))) * cap, (1.0 - smoothstep(0.24 - e * 0.7, 0.24 + e, abs(ns - 1.05))) * cap2); let hub = 1.0 - smoothstep(0.26 - e * 0.7, 0.26 + e, abs(rl - 2.7));
  o += vec3f(0.95, 0.080, 0.024) * (exp(-max(abs(ns) - 0.3, 0.0) / 0.55) * cap * 0.42 + exp(-max(abs(rl - 2.7) - 0.25, 0.0) / 0.5) * 0.28); return max(o, hot * max(line, hub) * 1.15); }
fn dial_face(m0: Mt, uv: vec2f, dx: vec2f, dy: vec2f) -> Mt {
  var m = m0; let q = PN0 + vec2f(uv.x, -uv.y) * PNS; let gx = dx * PNS; let gy = dy * PNS; let e = max(max(length(gx), length(gy)) * 0.6, 0.02); let T = U.ui.x;
  let sx = select(-1.0, 1.0, q.x > 0.0); let r = q - vec2f(sx * PND.x, PND.y); let rl = length(r); let an = atan2(r.x, r.y); var em = vec3f(0.0); var paint = vec3f(0.0);
  let R0 = PNH; let R1 = PNR; let va = select(U.eye.w, U.led.w, sx > 0.0); let load = U.ui.z; let up = ease3(0.55, 1.25, T);
  if (rl < R1 + 7.0) {
    let t = sat((rl - R0) / (R1 - R0)); let open = 1.0 - smoothstep(-e, e, (abs(an) - PNA) * rl); let ring = smoothstep(R0 - e, R0 + e, rl) * (1.0 - smoothstep(R1 - e, R1 + e, rl)) * open;
    let on = smoothstep(-e, e, (va - an) * rl); let tail = exp(-max(va - an, 0.0) * 3.2) * on; let k = exp(-(1.0 - t) * 2.0) * smoothstep(0.02, 0.46, t); let rim = exp(-sq((1.0 - t) / 0.16)); let sheen = 0.88 + 0.12 * cos(an * 2.0 + 0.7 * sx);
    var b = sheen * (0.76 * k + 0.12 * rim + on * (0.26 * k + 0.12 * rim) * (0.85 + 0.45 * load) + tail * (0.10 + 0.50 * k) * (0.55 + 0.55 * load)); // the whole scale glows from its rim inwards into black, behind the pointer it burns
    let steps = select(24.0, 16.0, sx > 0.0); let st = 2.0 * PNA / steps; let sd = abs(fract((an + PNA) / st + 0.5) - 0.5) * st * rl; let major = step(0.5, fract(round((an + PNA) / st) * 0.5 + 0.25)); let sw = mix(0.10, 0.16, major) + e * 0.35; b *= 1.0 - 0.66 * (1.0 - smoothstep(sw - e * 0.6, sw + e, sd)); // dark hairlines between the segments
    var col = band_col(t); if (sx > 0.0) { let red = smoothstep(-e, e, (an - U.led.x) * rl); col = mix(col, vec3f(1.05, 0.020, 0.016), red); b = max(b, red * (0.16 + 0.62 * k) * mix(1.0, U.misc.w, on)); }
    em += col * b * ring * up;
    { let was = select(U.live.x, U.live.y, sx > 0.0); let m = 3.2 / max(rl, 8.0); if (abs(va - was) > 0.0015 && rl > R0 - 3.0 && an > min(va, was) - m && an < max(va, was) + m) { LIVE = 1.0; } } // the pointer runs over this place
    // rim line and the edge of the inner disc
    em += vec3f(1.0, 0.060, 0.022) * up * exp(-sq((rl - R1 - 0.35) / max(0.17, e * 0.8))) * min(1.0, 0.2 / e) * mix(0.62, 0.45, open);
    em += vec3f(1.0, 0.045, 0.016) * up * near_glow(abs(rl - R1 - 0.35) - 0.2) * step(R1 - 0.6, rl) * smoothstep(R1 + 4.2, R1 + 2.4, rl) * 0.85;
    // a gear change sends one wave of light through the band
    if (sx > 0.0) { let g = U.ui.y; if (g < 0.55) { let rp = mix(R0 - 6.0, R1 + 4.0, sqrt(g / 0.55)); em += vec3f(1.15, 0.085, 0.032) * exp(-sq((rl - rp) / 2.4)) * sq(1.0 - g / 0.55) * 0.55 * smoothstep(R0 - 7.0, R0, rl) * (1.0 - smoothstep(R1, R1 + 2.0, rl)) * mix(0.22, 1.0, open); } }
    // pointer: a short pale wedge at the rim of the band
    let nd = vec2f(sin(va), cos(va)); let nt = dot(r, nd); let ns = r.x * nd.y - r.y * nd.x; let nq = sat((nt - R0) / (R1 - R0)); let nw = mix(0.16, 1.05, nq); let nr = smoothstep(R0 - e, R0 + e, nt) * (1.0 - smoothstep(R1 + 1.0 - e, R1 + 1.0 + e, nt));
    em += vec3f(1.0, 0.110, 0.040) * exp(-max(abs(ns) - nw, 0.0) / 0.9) * smoothstep(R0, R0 + 5.0, nt) * (1.0 - smoothstep(R1 - 1.0, R1 + 2.0, nt)) * 0.45 * up; em = mix(em, vec3f(1.0, 0.94, 0.90) * 1.15, (1.0 - smoothstep(nw - e, nw + e, abs(ns))) * nr * up);
    // shift lights in the dark gap outside the band: ten lamps, one for every 250 rpm from 5500; amber, then red
    if (sx > 0.0 && rl > R1 + 0.9 && rl < R1 + 3.6) { let kk = ((an / PNA + 1.0) * 4.0 - 5.5) * 4.0; if (kk > -0.4 && kk < 10.4) { let i = clamp(floor(kk), 0.0, 9.0); let len = PNA * rl / 16.0; let d = rbx(vec2f((kk - i - 0.5) * len, rl - R1 - 2.15), vec2f(len * 0.5 - 0.42, 0.62), 0.32);
      let at = 5.5 + 0.25 * i; let lon = sat(((va / PNA + 1.0) * 4.0 - at) * 14.0) * U.misc.w; let hot = smoothstep(-0.13, 0.0, at - (U.led.x / PNA + 1.0) * 4.0); let lc = mix(vec3f(0.95, 0.230, 0.040), vec3f(1.0, 0.030, 0.016), hot); let c = 1.0 - smoothstep(-e, e, d); em += lc * (c * (0.006 + lon * (1.25 + 0.55 * sat(-d / 0.6))) + lon * 0.10 * (1.0 - c) * exp(-max(d, 0.0) * 1.2)); } }
    // the bar goes on behind the figures, faint
    if (rl < R0) { let y = (r.y - r.x * U.ui2.x * 0.45 + 3.6) / 3.0; em += vec3f(0.80, 0.022, 0.009) * exp(-y * y) * (0.09 + 0.05 * sq(rl / R0)) * ease3(0.9, 1.6, T) * (1.0 - smoothstep(R0 - 1.5, R0, rl)) * (0.8 + 0.5 * load); }
  }
  let mid = vec2f(q.x, q.y - PND.y); let gate = 1.0 - smoothstep(PRG.w - 0.05, PRG.w + 0.01, abs(atan2(r.y, -sx * r.x))); // gate: the opening of the ring, 29 degrees up and down
  if (abs(q.x) < 41.0 && abs(mid.y) < 34.0) { let out = mix(smoothstep(R1 + 5.4, R1 + 7.2, rl), smoothstep(R1 - 0.6, R1 + 0.6, rl), gate); em += (horizon(mid, e) + vec3f(0.0022, 0.0031, 0.0050) * up * smoothstep(30.0, 20.0, abs(mid.y))) * out; let c = vec2f(abs(mid.x), mid.y); // the open ends of the rings run on as lines that frame the middle
    let gd = min(min(segd(c, vec2f(31.0, 27.4), vec2f(27.2, 21.6)) - 0.7, segd(c, vec2f(27.2, 21.6), vec2f(17.0, 18.8)) - 0.3), min(segd(c, vec2f(31.0, -27.4), vec2f(27.4, -22.6)) - 0.7, segd(c, vec2f(27.4, -22.6), vec2f(14.0, -18.2)) - 0.3));
    em += vec3f(0.90, 0.88, 0.87) * near_glow(gd) * 0.80 * smoothstep(33.5, 29.0, abs(mid.y)) * ease3(0.35, 1.0, T) * out; em += vec3f(0.92, 0.90, 0.89) * 0.88 * ease3(0.35, 1.0, T) * max(max(seg(c, vec2f(31.0, 27.4), vec2f(27.2, 21.6), 0.80, 0.66, e), seg(c, vec2f(27.2, 21.6), vec2f(17.0, 18.8), 0.64, 0.10, e)), max(seg(c, vec2f(31.0, -27.4), vec2f(27.4, -22.6), 0.80, 0.66, e), seg(c, vec2f(27.4, -22.6), vec2f(14.0, -18.2), 0.64, 0.10, e))); }
  if (q.y < -28.0 && q.y > -50.0 && abs(q.x) < 42.0) { let c = vec2f(abs(q.x), q.y); let ln = max(seg(c, vec2f(0.0, -32.0), vec2f(29.5, -32.0), 0.20, 0.20, e), max(seg(c, vec2f(29.5, -32.0), vec2f(33.2, -33.2), 0.20, 0.20, e), seg(c, vec2f(33.2, -33.2), vec2f(39.0, -39.0), 0.20, 0.08, e))); let fld = smoothstep(-32.0, -32.8, c.y) * smoothstep(-47.5, -45.5, c.y) * smoothstep(-6.0, 6.0, 39.0 - c.x + (c.y + 39.0) * 0.6) * smoothstep(R1 + 5.4, R1 + 7.0, rl);
    em += ((vec3f(0.84, 0.84, 0.87) * ln * 0.85 + vec3f(0.70, 0.72, 0.80) * near_glow(min(segd(c, vec2f(0.0, -32.0), vec2f(29.5, -32.0)), segd(c, vec2f(29.5, -32.0), vec2f(33.2, -33.2))) - 0.2) * 0.45 * smoothstep(R1 + 5.4, R1 + 7.0, rl)) + vec3f(0.0035, 0.0048, 0.0078) * fld) * up; }
  let ss = vec2f(abs(q.x) - PSD.x, q.y - PSD.y); if (dot(ss, ss) < 420.0) { let left = q.x < 0.0; em += small_gauge(vec2f(q.x - select(PSD.x, -PSD.x, left), ss.y), select(U.ui2.w, U.ui.w, left), select(0.86, 0.16, left), e) * up; }
  // print and live figures
  let ln_ = max(length(gx), length(gy)); let bl = sqrt(1.0 + sq(select(select(0.26, 0.15, q.y < -28.0 || abs(q.y - 15.7) < 3.0), 0.15, abs(q.x) > 117.0) / max(ln_, 0.01))); // figures and letters a touch soft, as if seen through the cover glass
  let art = fine_tap(tDial, uv, dx * bl, dy * bl); let halo = soft_tap(tDial, uv, 2) * 0.40 + soft_tap(tDial, uv, 3) * 0.38 + soft_tap(tDial, uv, 4) * 0.22; let print = ease3(0.75, 1.35, T); em = max(em * (1.0 - 0.55 * print * max(art.r, max(art.g, art.b))), art * (1.45 + 1.35 * art.b) * print) + halo * (1.0 - art.r) * 0.95 * print; paint += art;
  if (U.live.z > 0.0 && (live_at(q, IN_speed, IU_speed, 1.0).x >= 0.0 || live_at(q, IN_gear, IU_gear, 1.3).x >= 0.0)) { LIVE = 2.0; } if (U.live.w > 0.0 && (live_at(q, IN_trip, IU_trip, 1.0).x >= 0.0 || live_at(q, IN_warn, IU_warn, 1.0).x >= 0.0 || live_at(q, IN_mode, IU_mode, 1.0).x >= 0.0)) { LIVE = 2.0; }
  { let g = U.ui.y; let pop = exp(-g * 8.0); if (pop > 0.03 && LIVE < 1.0 && live_at(q, IN_gear, IU_gear, 1.3).x >= 0.0) { LIVE = 1.0; } var t = live_at(q, IN_speed, IU_speed, 1.0); var k = 1.0; var rr = IN_speed; if (t.x < 0.0) { t = live_at(q, IN_gear, IU_gear, 1.0 + 0.30 * pop); k = 1.0 + 0.9 * pop; rr = IN_gear; } if (t.x < 0.0) { t = live_at(q, IN_trip, IU_trip, 1.0); rr = IN_trip; } if (t.x < 0.0) { t = live_at(q, IN_warn, IU_warn, 1.0); rr = IN_warn; } if (t.x < 0.0) { t = live_at(q, IN_mode, IU_mode, 1.0); rr = IN_mode; }
    let ed = rr.zw * 0.5 - abs(q - rr.xy - vec2f(rr.z, -rr.w) * 0.5); let fd = smoothstep(0.0, 1.7, min(ed.x, ed.y)); // the glow has faded before the field of the figure ends
    if (t.x >= 0.0) { let c = fine_tap(tDisp, t, gx * PNL * bl, gy * PNL * bl) * ease3(0.85, 1.5, T); let hl = (soft_tap(tDisp, t, 2) * 0.40 + soft_tap(tDisp, t, 3) * 0.38 + soft_tap(tDisp, t, 4) * 0.22) * ease3(0.85, 1.5, T); em = max(em * (1.0 - 0.8 * c.r), c * (1.45 + 1.35 * c.b) * k) + hl * (1.0 - c.r) * 0.95 * k * fd; paint += c; } }
  // tell-tales in an arch between the dials: beam, brake, traction, damage, shift
  if (abs(q.x) < 29.0 && abs(q.y - 35.0) < 5.4) { let i = i32(clamp(floor(q.x / 11.4 + 2.5), 0.0, 4.0)); let w = array<u32, 5>(6u, 2u, 3u, 5u, 4u)[i]; let on = sat(lamp_of(w)); if (on > 0.004) { let u = (q - vec2f(f32(i - 2) * 11.4, 35.0)) / 8.6; if (max(abs(u.x), abs(u.y)) < 0.5) {
    let sd = (textureSampleLevel(tIcon, sClamp, vec2f((f32(w) + 0.5 + u.x) / 8.0, (0.5 - u.y) / 8.0), 0.0).r - 0.5) * 28.0; let fw = e * 14.0; let c = sat(sd / max(fw, 0.7) + 0.5); em += tell(w) * on * c * 0.95; } } }
  m.alb = paint * 0.26 + 0.0020; m.rough = 0.45; m.f0 = vec3f(0.0); m.emi = em * CLD * dl(); m.coat = mix(0.42, 0.05, smoothstep(8.0, 56.0, q.y)); m.coatR = 0.26; return m;
}
fn ring_light(p: vec3f) -> vec3f { // backlight along the inner slope of the metal rings: pale, brighter at the top, wakes up at the ignition
  let n = RPMN; let ex = vec3f(1.0, 0.0, 0.0); let ey = normalize(cross(n, ex)); let d = p - RPMC; let q = vec2f(dot(d, ex), dot(d, ey)) * 1000.0 + vec2f(PND.x, PND.y); let sx = select(-1.0, 1.0, q.x > 0.0); let side = abs(q.x) > PRG.z;
  let c = q - select(vec2f(sx * PND.x, PND.y), vec2f(sx * PSD.x, PSD.y), side); let rl = length(c); let a = atan2(c.x, c.y); let k = (rl - select(PRG.x, PRG.y, side)) / select(1.9, 1.5, side);
  return vec3f(0.88, 0.87, 0.87) * 0.46 * CLD * (0.10 + 1.00 * exp(-sq((k + 0.22) / 0.26))) * (0.80 + 0.20 * c.y / max(rl, 1.0)) * ring_wake(U.ui.x, a) * (1.0 + 0.9 * exp(-sq((U.ui.x - 0.85) / 0.18))); }
`;
