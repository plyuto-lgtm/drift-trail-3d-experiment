// Real 4x multisampling for the cabin pass only: thin silver lines, seams and needles. The landscape keeps the temporal smoothing.
// Nothing is created until the mode is used; pipelines are twins of the normal ones with sampleCount 4.
const BG = `@group(1)@binding(0)var c:texture_2d<f32>;@group(1)@binding(1)var v:texture_2d<f32>;struct O{@location(0)c:vec4f,@location(1)v:vec4f};
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);}
@fragment fn fs(@builtin(position)p:vec4f)->O{let q=vec2i(p.xy);return O(textureLoad(c,q,0),textureLoad(v,q,0));}`;
const DR = `@group(1)@binding(0)var d:texture_depth_multisampled_2d;
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);}
@fragment fn fs(@builtin(position)p:vec4f)->@builtin(frag_depth)f32{let q=vec2i(p.xy);return max(max(textureLoad(d,q,0),textureLoad(d,q,1)),max(textureLoad(d,q,2),textureLoad(d,q,3)));}`;
export default class CabinMS {
  constructor(ctx) { this.ctx = ctx; this.gen = -1; }
  async prepare(list) { const c = this.ctx, F = GPUShaderStage.FRAGMENT; if (this.ready || this.busy) return; this.busy = true;
    try { const LB = c.layout([{ binding: 0, visibility: F, texture: { sampleType: 'unfilterable-float' } }, { binding: 1, visibility: F, texture: { sampleType: 'unfilterable-float' } }], 'ms bg'), LD = c.layout([{ binding: 0, visibility: F, texture: { sampleType: 'depth', multisampled: true } }], 'ms depth');
      const [tw, bg, dr] = await Promise.all([Promise.all(list.map(p => c.twin(p))), c.pipeline({ label: 'ms bg', module: c.shader('ms bg', BG, false), kind: 'final', depthCompare: 'always', depthWrite: false, groups: [LB], ms: 4 }), c.pipeline({ label: 'ms depth', module: c.shader('ms depth', DR, false), kind: 'final', targets: [], depthCompare: 'always', groups: [LD] })]);
      this.map = new Map(list.map((p, i) => [p, tw[i]])); Object.assign(this, { LB, LD, bg, dr }); this.ready = true; } catch (e) { console.error('4x: ' + e.message); this.failed = true; } this.busy = false; }
  drop() { for (const t of this.tex || []) t.destroy(); this.tex = null; this.gen = -1; }
  #targets() { const c = this.ctx, d = c.device, U = GPUTextureUsage; this.drop(); this.gen = c.rtGen; const mk = (label, format, n, usage) => d.createTexture({ label, size: [c.w, c.h], format, sampleCount: n, usage });
    const col = mk('ms colour', 'rgba16float', 4, U.RENDER_ATTACHMENT), vel = mk('ms vel', 'rg16float', 4, U.RENDER_ATTACHMENT), dep = mk('ms depth', 'depth32float', 4, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING), vc = mk('vel copy', 'rg16float', 1, U.TEXTURE_BINDING | U.COPY_DST); this.tex = [col, vel, dep, vc];
    this.v = [col, vel, dep].map(t => t.createView()); this.gb = c.group(this.LB, [c.rt.copy.createView({ mipLevelCount: 1 }), vc.createView()]); this.gd = c.group(this.LD, [this.v[2]]); }
  /* The cabin pass with four samples; draw(pass) must only use pipelines from the prepared list. */
  render(enc, draw, time) { const c = this.ctx, v = c.rtv; if (this.gen !== c.rtGen) this.#targets(); enc.copyTextureToTexture({ texture: c.rt.vel }, { texture: this.tex[3] }, [c.w, c.h]);
    const p = enc.beginRenderPass({ label: 'cabin 4x', colorAttachments: [{ view: this.v[0], resolveTarget: v.final, loadOp: 'clear', storeOp: 'discard' }, { view: this.v[1], resolveTarget: v.vel, loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view: this.v[2], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...time });
    const set = p.setPipeline; p.setPipeline = q => { const t = this.map.get(q); if (!t) throw new Error('4x: no twin for ' + q.label); set.call(p, t); }; p.setBindGroup(0, c.g0()); set.call(p, this.bg); p.setBindGroup(1, this.gb); p.draw(3); draw(p); p.end();
    const q = enc.beginRenderPass({ label: 'cabin depth', colorAttachments: [], depthStencilAttachment: { view: v.cdepth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } }); q.setPipeline(this.dr); q.setBindGroup(0, c.g0()); q.setBindGroup(1, this.gd); q.draw(3); q.end(); }
}
