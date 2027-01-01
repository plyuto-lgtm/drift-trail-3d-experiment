import { COMMON } from './wgsl/common.js';
import { chromium } from './config.js';
const G0_TEX = ['shadowTex','cabinShadowTex','skyPano','envCube','fogVol','noiseTex','shadowH']; // bindings 5..11
export class Ctx {
  static async create(canvas) {
    if (!navigator.gpu) throw new Error('nogpu');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('nogpu');
    const c = new Ctx(); c.canvas = canvas; c.adapter = adapter; c.slow = !chromium() || !!globalThis.LL_OPTS?.slow;
    const want = ['timestamp-query','float32-filterable','rg11b10ufloat-renderable','shader-f16','texture-compression-bc','indirect-first-instance','subgroups'];
    const L = adapter.limits, lim = {};
    for (const [k, v] of Object.entries({ maxSampledTexturesPerShaderStage: 32, maxColorAttachmentBytesPerSample: 64, maxStorageBuffersPerShaderStage: 10, maxBufferSize: 1 << 29, maxStorageBufferBindingSize: 1 << 29, maxTextureDimension2D: 8192, maxStorageTexturesPerShaderStage: 8, maxComputeInvocationsPerWorkgroup: 256 })) if (L[k] !== undefined) lim[k] = Math.min(v, L[k]);
    const d = c.device = await adapter.requestDevice({ requiredFeatures: want.filter(f => adapter.features.has(f) && (f !== 'timestamp-query' || chromium())) /* Safari's timers can keep the queue waiting for ever; without them the pace is judged from encoding to done */, requiredLimits: lim });
    if (c.slow) c.line(d);
    d.addEventListener('uncapturederror', e => { if ((c.errs = (c.errs || 0) + 1) < 12) console.error('GPU: ' + e.error.message.slice(0, 900)); });
    d.lost.then(i => { c.lost = true; console.error('device lost ' + i.reason + ' ' + i.message); c.onlost?.(i); });
    c.queue = d.queue; c.format = navigator.gpu.getPreferredCanvasFormat();
    if (canvas) { c.context = canvas.getContext('webgpu'); c.context.configure({ device: d, format: c.format, alphaMode: 'opaque' }); }
    c.shared = {}; c.rt = {}; c._tex = new Map(); c._g0 = new Map(); c.assetBase = new URL('../assets/', import.meta.url).href;
    c.#samplers(); c.#layout(); c.#defaults(); c.#timer();
    return c;
  }
  /* When all that was submitted is drawn. Safari (27.2) compiles shaders on the very thread that gives this answer, so while one is being made nothing is heard: that time does not count. False: it never came; should it come later after all, it is trusted again. */
  async done(ms = 4000) { const all = this.queue.onSubmittedWorkDone().then(() => { this.deaf = false; return true; }, () => false), t0 = performance.now(); let v = null;
    while (v === null) { const n = this.made || 0; let w; v = await Promise.race([all, new Promise(r => { w = setTimeout(r, ms, null); })]); clearTimeout(w); if (v === null && (this.lost || performance.now() - t0 > 6e4 || !this.making && n === (this.made || 0))) v = false; }
    if (!v) this.late = (this.late || 0) + 1; return v; }
  /* There shaders are made one after the other anyway, but all that are asked for stand in the way of the answers; so the next is asked for when the last is ready. */
  line(d) { let last = Promise.resolve(); for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const f = d[k].bind(d); d[k] = o => { this.making = (this.making || 0) + 1; const p = last.then(() => f(o)); last = p.catch(() => { }).then(() => { this.making--; this.made = (this.made || 0) + 1; }); return p; }; } }
  /* Safari ends all graphics of the page when a piece of work is not done 3 s after it was handed in, and standing in the queue counts. So there the loading hands in one piece, waits until it is done, and only then the next. */
  turn(f) { if (!this.slow) { try { return Promise.resolve(f()); } catch (e) { return Promise.reject(e); } } const p = (this._turn || Promise.resolve()).then(async () => { if (this.lost) throw new Error('lost'); const t = performance.now(), v = f(); if (!this.deaf && !await this.done(4000)) this.deaf = !this.lost; /* it does not tell: waiting would be for nothing */ this.worst = Math.max(this.worst || 0, performance.now() - t); return v; }); this._turn = p.catch(() => { }); return p; }
  #samplers() { const d = this.device;
    this.sRep = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
    this.sClamp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.sCmp = d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.sPoint = d.createSampler({}); }
  #layout() { const V = 7, d = this.device; // VERTEX|FRAGMENT|COMPUTE
    this.G0 = d.createBindGroupLayout({ label: 'G0', entries: [
      { binding: 0, visibility: V, buffer: {} }, { binding: 1, visibility: V, sampler: {} }, { binding: 2, visibility: V, sampler: {} },
      { binding: 3, visibility: V, sampler: { type: 'comparison' } }, { binding: 4, visibility: V, sampler: {} },
      { binding: 5, visibility: V, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: 6, visibility: V, texture: { sampleType: 'depth' } },
      { binding: 7, visibility: V, texture: {} }, { binding: 8, visibility: V, texture: { viewDimension: 'cube' } }, { binding: 9, visibility: V, texture: { viewDimension: '3d' } },
      { binding: 10, visibility: V, texture: {} }, { binding: 11, visibility: V, texture: {} }, { binding: 12, visibility: V, buffer: {} } ] }); }
  #defaults() { const d = this.device, T = GPUTextureUsage;
    this.frameBuf = d.createBuffer({ label: 'frame', size: 1040, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.shBuf = d.createBuffer({ label: 'envSH', size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    const mk = (o) => d.createTexture({ usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT, format: 'rgba8unorm', size: [1, 1], ...o });
    const dArr = mk({ format: 'depth32float', size: [1, 1, 3] }), d1 = mk({ format: 'depth32float' });
    const e = d.createCommandEncoder();
    for (let i = 0; i < 3; i++) e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: dArr.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }).end();
    e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: d1.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }).end(); this.queue.submit([e.finish()]);
    const n = new Uint8Array(128 * 128 * 4); let s = 1234567; for (let i = 0; i < n.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; n[i] = s >>> 24; }
    const noise = mk({ size: [128, 128] }); this.queue.writeTexture({ texture: noise }, n, { bytesPerRow: 512 }, [128, 128]);
    const sh = mk({ format: 'r16float' }); this.queue.writeTexture({ texture: sh }, new Uint16Array([0xF000]), { bytesPerRow: 2 }, [1, 1]); // -8192
    this.dummy = { shadowTex: dArr.createView({ dimension: '2d-array' }), cabinShadowTex: d1.createView(), skyPano: mk({}).createView(), envCube: mk({ size: [1, 1, 6] }).createView({ dimension: 'cube' }),
      fogVol: d.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: T.TEXTURE_BINDING }).createView(), noiseTex: noise.createView(), shadowH: sh.createView() };
    this.sharedViews = { ...this.dummy };
    const one = (r, g, b) => { const t = mk({}); this.queue.writeTexture({ texture: t }, new Uint8Array([r, g, b, 255]), { bytesPerRow: 4 }, [1, 1]); return t; };
    this.fallback = { a: one(128, 122, 115), n: one(128, 128, 255), m: one(255, 190, 128) }; }
  // Publish a texture VIEW into group 0: skyPano, envCube (cube view), fogVol, noiseTex, shadowH, shadowTex, cabinShadowTex
  setShared(name, view) { this.sharedViews[name] = view; this._g0.clear(); }
  // Bind group 0; names listed in `except` are replaced by 1x1 dummies (use it when the pass writes that texture)
  g0(...except) { const k = except.join(); let g = this._g0.get(k); if (g) return g;
    g = this.device.createBindGroup({ layout: this.G0, entries: [{ binding: 0, resource: { buffer: this.frameBuf } }, { binding: 1, resource: this.sRep }, { binding: 2, resource: this.sClamp }, { binding: 3, resource: this.sCmp }, { binding: 4, resource: this.sPoint },
      ...G0_TEX.map((n, i) => ({ binding: 5 + i, resource: except.includes(n) ? this.dummy[n] : this.sharedViews[n] })), { binding: 12, resource: { buffer: this.shBuf } }] });
    this._g0.set(k, g); return g; }
  shader(label, code, common = true) { const m = this.device.createShaderModule({ label, code: common ? COMMON + '\n' + code : code });
    m.getCompilationInfo().then(i => { const off = common ? COMMON.split('\n').length : 0; for (const x of i.messages.slice(0, 6)) if (x.type === 'error') console.error(`WGSL ${label}:${x.lineNum - off}: ${x.message} | ${(common ? COMMON + '\n' + code : code).split('\n')[x.lineNum - 1]?.trim().slice(0, 160)}`); }); return m; }
  layout(entries, label) { return this.device.createBindGroupLayout({ label, entries }); }
  group(layout, resources) { return this.device.createBindGroup({ layout, entries: resources.map((r, i) => ({ binding: i, resource: r })) }); }
  /* Render pipeline helper. o: {label, code|module, vs='vs', fs='fs', groups:[layouts for group 1..], kind:'ext'|'extBlend'|'final'|'finalBlend'|'shadow'|'cabinShadow'|'custom',
     targets, depth, buffers, cull='back', topology, blend, constants, depthCompare, depthWrite, alphaToCoverage} -> Promise<GPURenderPipeline> */
  async pipeline(o) { const module = o.module || this.shader(o.label, o.code); const sh = o.kind === 'shadow' || o.kind === 'cabinShadow';
    const alpha = o.blend || { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const isB = o.kind === 'extBlend' || o.kind === 'finalBlend';
    const targets = o.targets || (sh ? [] : [{ format: 'rgba16float', ...(isB ? { blend: alpha } : {}) }, { format: 'rg16float', ...(isB ? { writeMask: o.velocity ? 15 : 0 } : {}) }].slice(0, o.kind === 'extBlend' ? 1 : 2)); // the blend pass has colour only: spray and mist never write velocity
    const depth = o.depth !== undefined ? o.depth : { format: 'depth32float', depthCompare: o.depthCompare || (sh ? 'less-equal' : 'greater-equal'), depthWriteEnabled: o.depthWrite ?? !isB, ...(sh ? { depthBias: o.depthBias ?? 2, depthBiasSlopeScale: o.slopeBias ?? 2 } : {}) };
    const pipe = await this.device.createRenderPipelineAsync({ label: o.label, layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.G0, ...(o.groups || [])] }),
      vertex: { module, entryPoint: o.vs || 'vs', buffers: o.buffers || [], constants: o.constants }, ...(o.fs === null || (sh && !o.fs) ? {} : { fragment: { module, entryPoint: o.fs || 'fs', targets, constants: o.constants } }),
      primitive: { topology: o.topology || 'triangle-list', cullMode: o.cull ?? 'back', ...(o.topology?.includes('strip') ? { stripIndexFormat: o.stripIndexFormat } : {}) }, ...(depth ? { depthStencil: depth } : {}), ...(o.ms ? { multisample: { count: o.ms } } : {}) }); (this.recipe ||= new WeakMap()).set(pipe, { ...o, module }); return pipe; }
  twin(p, ms = 4) { return this.pipeline({ ...this.recipe.get(p), ms }); } // the same pipeline with four samples
  // Three pipelines, one per sun cascade (CASCADE override); use shadow_clip(rel) in the vertex shader
  shadowPipelines(o) { return Promise.all([0, 1, 2].map(c => this.pipeline({ ...o, kind: 'shadow', constants: { ...(o.constants || {}), CASCADE: c } }))); }
  computePipeline(label, code, groups = [], entryPoint = 'main', constants, common = true) { const module = typeof code === 'string' ? this.shader(label, code, common) : code;
    return this.device.createComputePipelineAsync({ label, layout: this.device.createPipelineLayout({ bindGroupLayouts: [...(common ? [this.G0] : []), ...groups] }), compute: { module, entryPoint, constants } }); }
  buffer(data, usage, label) { const u8 = ArrayBuffer.isView(data) ? data : null; const b = this.device.createBuffer({ label, size: Math.max(16, ((u8 ? u8.byteLength : data) + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST });
    if (u8) { if (u8.byteLength & 3) { const p = new Uint8Array((u8.byteLength + 3) & ~3); p.set(new Uint8Array(u8.buffer, u8.byteOffset, u8.byteLength)); this.queue.writeBuffer(b, 0, p); } else this.queue.writeBuffer(b, 0, u8); } return b; }
  texture(o) { return this.device.createTexture({ usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, ...o }); }
  // assets/tex/<name>.webp -> GPUTexture with mips. Missing files give a neutral 1x1 fallback. once: only read while loading (packed into another texture); freed after the
  // start unless somebody else asked for the same file without it.
  tex(name, { srgb = name.endsWith('_a'), mips = true, path = `tex/${name}.webp`, alphaMips = false, once = false } = {}) { const k = path + srgb; if (!once) (this._keep ||= new Set()).add(k); if (this._tex.has(k)) return this._tex.get(k);
    const p = (async () => { try { const r = await fetch(this.assetBase + path); if (!r.ok) throw 0; const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const t = await this.turn(() => this.fromImage(bmp, { srgb, mips, label: name })); bmp.close(); return t; }
      catch (e) { console.info('missing texture ' + path); return this.fallback[name.slice(-1)] || this.fallback.a; } })(); this._tex.set(k, p); return p; }
  freeOnce() { const F = Object.values(this.fallback); for (const [k, p] of this._tex) if (!this._keep?.has(k)) { this._tex.delete(k); p.then(t => { if (!F.includes(t)) t.destroy(); }); } }
  fromImage(bmp, { srgb = false, mips = true, label } = {}) { const w = bmp.width, h = bmp.height, T = GPUTextureUsage;
    const t = this.device.createTexture({ label, size: [w, h], format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', mipLevelCount: mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT | T.COPY_SRC });
    this.queue.copyExternalImageToTexture({ source: bmp }, { texture: t }, [w, h]); if (mips) { const e = this.device.createCommandEncoder(); this.genMips(e, t); this.queue.submit([e.finish()]); } return t; }
  // Fill mips 1.. of a 2D (array) texture from mip 0 with a box/tent filter
  genMips(enc, t, layers = t.depthOrArrayLayers) { const key = t.format; this._mip ??= new Map(); let P = this._mip.get(key);
    if (!P) { const m = this._mipMod ??= this.device.createShaderModule({ label: 'mips', code: `@group(0)@binding(0)var t:texture_2d<f32>;@group(0)@binding(1)var s:sampler;struct V{@builtin(position)p:vec4f,@location(0)uv:vec2f};
fn tap(uv:vec2f)->vec4f{let c=textureSampleLevel(t,s,uv,0.);return select(c,vec4f(0.),(bitcast<vec4u>(c)&vec4u(0x7f800000u))==vec4u(0x7f800000u));} // a broken pixel stays one pixel and does not spread through the smaller copies
@vertex fn vs(@builtin(vertex_index)i:u32)->V{let q=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:V;o.p=vec4f(q*2.-1.,0.,1.);o.uv=vec2f(q.x,1.-q.y);return o;}
@fragment fn fs(v:V)->@location(0)vec4f{let d=.5/vec2f(textureDimensions(t));return .25*(tap(v.uv+d*vec2f(-1.,-1.))+tap(v.uv+d*vec2f(1.,-1.))+tap(v.uv+d*vec2f(-1.,1.))+tap(v.uv+d));}` });
      P = this.device.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: key }] } }); this._mip.set(key, P); }
    let cache = t._mipBG; if (!cache) { cache = t._mipBG = []; for (let l = 0; l < layers; l++) for (let i = 1; i < t.mipLevelCount; i++) { const v = (k) => t.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 }); cache.push([this.device.createBindGroup({ layout: P.getBindGroupLayout(0), entries: [{ binding: 0, resource: v(i - 1) }, { binding: 1, resource: this.sClamp }] }), { colorAttachments: [{ view: v(i), loadOp: 'clear', storeOp: 'store' }] }]); } }
    for (let i = 0; i < cache.length; i++) { const p = enc.beginRenderPass(cache[i][1]); p.setPipeline(P); p.setBindGroup(0, cache[i][0]); p.draw(3); p.end(); } }
  #timer() { this.gpuMs = {}; if (!this.device.features.has('timestamp-query')) return; const N = 128, d = this.device;
    this._qs = d.createQuerySet({ type: 'timestamp', count: N }); this._qr = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }); this._qb = []; this._qn = 0; this._ql = []; }
  // timestampWrites for a pass descriptor: {...ctx.time('terrain')}
  time(label) { if (!this._qs || !this.profile || this._qn > 126) return {}; const i = this._qn; this._qn += 2; this._ql.push(label); return { timestampWrites: { querySet: this._qs, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } }; }
  markTimer() { this._q0 = this._qn; } // passes timed before this point were submitted earlier; the gap up to the main command buffer is not GPU time
  endTimer(enc) { if (!this._qs || !this._qn) return null; const n = this._qn, labels = this._ql, gen = this.rtGen, q0 = this._q0 || 0; this._qn = 0; this._ql = []; const b = this._qb.pop() || this.device.createBuffer({ size: 1024, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.resolveQuerySet(this._qs, 0, n, this._qr, 0); enc.copyBufferToBuffer(this._qr, 0, b, 0, 1024);
    return () => b.mapAsync(1).then(() => { const q = new BigInt64Array(b.getMappedRange()); let a = q[q0], z = a, early = 0; const m = {}; for (let i = 0; i < n / 2; i++) { const t0 = q[2 * i], t1 = q[2 * i + 1]; if (2 * i < q0) early += Number(t1 - t0); else { if (t0 < a) a = t0; if (t1 > z) z = t1; } m[labels[i]] = (m[labels[i]] || 0) + Number(t1 - t0) / 1e6; } m.total = (Number(z - a) + early) / 1e6; b.unmap(); this._qb.push(b);
      for (const k in m) this.gpuMs[k] = this.gpuMs[k] === undefined ? m[k] : this.gpuMs[k] * 0.9 + m[k] * 0.1; this.onTimes?.(m, gen); }).catch(() => {}); }
  resize(w, h, cw, ch) { const d = this.device, T = GPUTextureUsage, rt = this.rt; for (const k in rt) rt[k]?.destroy?.(); this.w = w; this.h = h; if (this.canvas) { this.canvas.width = cw; this.canvas.height = ch; } this.cw = cw; this.ch = ch;
    const mk = (label, format, extra = {}) => d.createTexture({ label, size: [w, h], format, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC | T.COPY_DST, ...extra }); const mips = Math.min(7, 1 + Math.floor(Math.log2(Math.max(w, h))));
    this.rt = { hdr: mk('hdr', 'rgba16float'), vel: mk('vel', 'rg16float'), depth: mk('depth', 'depth32float'), copy: mk('copy', 'rgba16float', { mipLevelCount: mips }), depthCopy: mk('depthCopy', 'depth32float'), cdepth: mk('cdepth', 'depth32float') }; this.rt.final = this.rt.hdr; // the cabin is drawn over the finished landscape in place
    this.rtv = Object.fromEntries(Object.entries(this.rt).map(([k, t]) => [k, t.createView()])); this.rtGen = (this.rtGen || 0) + 1; } // modules rebuild their bind groups when ctx.rtGen changes
}
