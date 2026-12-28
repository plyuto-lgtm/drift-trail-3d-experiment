export default class BasicPost { constructor(ctx) { this.ctx = ctx; }
  async init() { const c = this.ctx; this.L = c.layout([{ binding: 0, visibility: 2, texture: {} }]);
    this.P = await c.pipeline({ label: 'basicpost', kind: 'custom', depth: null, targets: [{ format: c.format }], groups: [this.L], code: `@group(1)@binding(0)var t:texture_2d<f32>;
struct V{@builtin(position)p:vec4f,@location(0)uv:vec2f};@vertex fn vs(@builtin(vertex_index)i:u32)->V{let q=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:V;o.p=vec4f(q*2.-1.,0.,1.);o.uv=vec2f(q.x,1.-q.y);return o;}
@fragment fn fs(v:V)->@location(0)vec4f{let c=textureSampleLevel(t,sClamp,v.uv,0.).rgb*.75;let m=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return vec4f(pow(clamp(m,vec3f(0.),vec3f(1.)),vec3f(1./2.2)),1.);}` }); }
  render(enc, view) { const c = this.ctx; if (this.gen !== c.rtGen) { this.gen = c.rtGen; this.G = c.group(this.L, [c.rtv.final]); }
    const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(this.P); p.setBindGroup(0, c.g0()); p.setBindGroup(1, this.G); p.draw(3); p.end(); } }
