// In Safari the four-sample pipelines of the cabin are made behind the loading screen: made on first use they stop the picture in the middle of a drive. Elsewhere they wait until they are wanted.
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2, GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, GPUTextureUsage: {} });
const { Game } = await import('../../src/main.js');
const made = async slow => {
  const g = new Game(); g.bootMs = {}; g.tick = g.render = g.resize = () => { };
  g.ctx = { slow, cw: 16, ch: 16, done: async () => true, layout: () => ({}), shader: () => ({}), pipeline: async () => ({}), twin: async () => ({}), device: { createTexture: () => ({ createView: () => ({}), destroy() { } }) } };
  g.cockpit = { P: [{}] }; g.glass = { pG: {}, pW: {} }; await g.warm(); return !!g.ms?.ready;
};
const a = await made(true), b = await made(false);
if (!a || b) { console.log(`FAIL warm: Safari ${a}, Chrome ${b}`); process.exit(1); }
console.log('warm: all checks passed');
