// short traces for tuning: node trace.mjs launch|slide [water] [v]
import { Car } from '../../src/physics.js';
import { Pad } from './mockroad.mjs';
const [, , what, water = 0, v = 14] = process.argv, dt = 1 / 120, D = 57.3;
const c = new Car(new Pad(+water)); if (what === 'slide') c.reset(0, { speed: +v }); else for (let i = 0; i < 60; i++) c.step(dt, {});
let out = [];
for (let i = 0; i < 120 * (what === 'slide' ? 7 : 6); i++) {
  const t = i * dt; let k = { up: 1 };
  if (what === 'slide') k = { up: 1, left: t < 4, right: t > 4 && t < 4.4 };
  const S = c.step(dt, k);
  if (i % 30 === 0) out.push([t, S.speed, S.slip * D, S.yawRate * D, c.del * D, S.throttle, c.cap, S.boost, S.gear, S.rpm | 0, S.wheels[2].slipRatio, S.wheels[3].slipRatio, S.wheels[0].slipAngle * D, S.wheels[2].load, S.wheels[3].load].map(x => +(+x).toFixed(2)).join('\t'));
}
console.log('t\tv\tbeta\tyawr\tdel\tthr\tcap\tboost\tgear\trpm\tsRL\tsRR\taF\tFRL\tFRR\n' + out.join('\n'));
