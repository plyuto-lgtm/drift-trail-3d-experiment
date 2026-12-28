// The mountain lakes (src/lake.js: where): one flat sheet, drawn after the land, when its finished picture can be mirrored. In the car's mirrors and in the belt a simpler one.
import { LAKE, sheet } from './lake.js';
import Probe from './probe.js';
import { WATER_WGSL, WATER_LITE_WGSL } from './wgsl/water.js';
export default class Water {
  constructor(ctx) { this.ctx = ctx; }
  async init(K, hTex) { const c = this.ctx, B = GPUBufferUsage, v = sheet(K); this.K = K; this.n = v.length / 2; this.vb = c.buffer(v, B.VERTEX, 'water'); this.u = new Float32Array(8); this.ub = c.buffer(32, B.UNIFORM, 'waterU'); this.hv = hTex.createView();
    const t = (binding, o = {}) => ({ binding, visibility: 2, texture: o }), u = { binding: 0, visibility: 3, buffer: {} }, buffers = [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }], o = { kind: 'ext', cull: 'none', buffers };
    this.l = c.layout([u, t(1), t(2), t(3), t(4, { sampleType: 'depth' }), { binding: 5, visibility: 2, buffer: { type: 'read-only-storage' } }], 'water'); this.l2 = c.layout([u, t(1), t(2, { sampleType: 'unfilterable-float' })], 'water lite');
    [this.p, this.p2] = await Promise.all([c.pipeline({ ...o, label: 'water', code: WATER_WGSL, groups: [this.l] }), c.pipeline({ ...o, label: 'water lite', code: WATER_LITE_WGSL, groups: [this.l2] })]); }
  update(game) { const cam = game.camWorld, { K, u } = this, mid = v => (v[0] + v[1] / 2) * 4, W = (a, m) => a - 8192 * Math.round((a - m) / 8192), t = game.time % 4096; u[0] = W(cam[0], mid([K.x0, K.w])); u[1] = W(cam[2], mid([K.z0, K.h])); u[2] = LAKE - cam[1]; u[3] = t; u[4] = game.wx?.rain || 0; u[5] = t * .55 % 8192; u[6] = -t * .31 % 8192;
    this.on = Math.hypot(u[0] - mid([K.x0, K.w]), u[1] - mid([K.z0, K.h])) < 6500 && u[2] < 0; if (this.on) this.ctx.queue.writeBuffer(this.ub, 0, u); }
  draw(p, road) { const c = this.ctx, r = c.shared.ripple; if (!this.on || !r || !road?.tv) return; if (this.gen !== c.rtGen || this.tv !== road.tv) { this.gen = c.rtGen; this.tv = road.tv; this.g = c.group(this.l, [{ buffer: this.ub }, r, Probe.shared(c).view, c.rtv.copy, c.rtv.depthCopy, road.tv]); } p.setPipeline(this.p); p.setBindGroup(1, this.g); p.setVertexBuffer(0, this.vb); p.draw(this.n); }
  lite(p) { const c = this.ctx, r = c.shared.ripple; if (!this.on || !r) return; this.g2 ||= c.group(this.l2, [{ buffer: this.ub }, r, this.hv]); p.setPipeline(this.p2); p.setBindGroup(1, this.g2); p.setVertexBuffer(0, this.vb); p.draw(this.n); }
}
