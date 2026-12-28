# Architecture

Units, axes and what each module offers the others.

## Units and spaces
- Metres, seconds, kilograms, radians. Right-handed, Y up. Forward = -Z at yaw 0; yaw positive = turn left (CCW seen from above). Right = +X.
- World is a TORUS in x and z with period L = 8192 m (`WORLD=8192`). JS keeps wrapped positions as doubles in [0,L). Everything sent to the GPU is CAMERA-RELATIVE: `rel = wrapDelta(world - camPos)`, wrapDelta to [-L/2, L/2). Shaders receive `rel` positions; `frame.camPos` gives wrapped world camera position for texture lookups (world.xz = rel.xz + camPos.xz).
- Sun: FIXED for the whole game. Direction TO the sun = elevation 9 deg, azimuth 12 deg right of -Z: `SUN_DIR = [0.2054, 0.1564, -0.9661]` (src/config.js, `frame.sunDir`). The route's net travel direction is -Z, so the sun is often in the driver's face.
- Radiance units: scene-linear, sun irradiance on a perpendicular surface about (10.0, 6.2, 3.2)·, sky radiance ~0.2-3 near the sun. Rec.709 linear. Exposure happens in post only.
- Depth: depth32float, REVERSED Z, infinite far, near 0.05 for the exterior and for the cockpit. depthCompare 'greater', clear 0. Linear distance along view z = near / depth.
- Winding: counter-clockwise front faces.

## Car-local space
Origin: centre of wheelbase projected on the ground, X right, Y up, Z BACKWARD (forward -Z). Wheelbase 2.812, track 1.58. Body 1.82 wide, 4.67 long, 1.38 high. Left-hand drive: driver eye at rest (-0.37, 1.13, 0.22). Steering wheel centre (-0.37, 0.90, -0.33)±, radius 0.185, column tilt ~24 deg. Windscreen base about y 0.93 z -1.05, top y 1.31 z -0.20 (rake ~28 deg from horizontal). Side windows x ±0.70 at beltline y 0.92 leaning in to ±0.52 at y 1.29. Roof lining y 1.27..1.30. Bonnet top y ~0.86-0.95 from z -1.05 to z -2.2.

## Modules
`src/road.js`: route + surface queries (JS, used by physics, UI, rendering). .
```js
export async function loadRoad(base) -> Road
road.length                      // m, closed loop on the torus; s wraps
road.sample(s, out={}) -> out    // {x,y,z (wrapped), tx,ty,tz unit tangent (travel dir), rx,rz unit horizontal right,
                                 //  yaw, curvature (1/m, + = LEFT turn), grade (dy/ds), bank (rad, + = left side higher... i.e. rolls to the right),
                                 //  wl, wr (distance centre -> asphalt edge left/right, ~3.6),
                                 //  left:{d,type}, right:{d,type} }  // barrier lateral distance from centre and type 'rail'|'wall'|'none'
road.project(x,z,sHint) -> {s,d} // d lateral, + = right of centre
road.surface(s,d,out={}) -> out  // {y, nx,ny,nz, kind:'asphalt'|'paint'|'gravel'|'grass'|'rock', water (mm depth 0..8), rough (m bump amplitude)}
road.ahead(s, dist, n) -> Float32Array(n*3) // x,z relative (unwrapped) to sample(s) in world axes, + curvature: for minimap
```
Driving is on the right lane; two lanes 3.3 m each plus edge strips.

`src/physics.js`: .
```js
export class Car { constructor(road, opts); reset(s); step(dt, input); state }   // step may be called with any dt, internally fixed 1/600..1/1000 s
input = { left, right, up, down, hand }  // booleans from keyboard (car.js smooths them)
state = { t, x,y,z (wrapped, car origin on ground), q:[x,y,z,w] body orientation, yaw,pitch,roll, vx,vy,vz, speed, yawRate, ax, ay (car-local accel m/s²: ax right, az forward positive as `alat`,`along`),
  slip (body slip angle rad), steerWheel (rad, + = left), throttle, brake, hand, gear(-1,0..7), rpm, load(0..1), boost(0..1), limiter, shifting,
  wheels:[FL,FR,RL,RR]{x,y,z (car-local hub), cx,cy,cz (contact, world wrapped), spin (rad angle), omega, steer, susp, load (N), slipRatio, slipAngle, slipSpeed (m/s), kind, water (mm), hydro (0..1)},
  impacts: [] // drained by consumers via car.takeImpacts(id): {t, power (J-ish 0..1 normalised), speed, side:'front'|'rear'|'left'|'right', kind:'rail'|'wall'|'ground'|'scrape', x,y,z local}
  damage(0..1), crashed (bool, stuck/rolled), s, d, distance (m driven), drift:{active, angle, time, points, combo, best} }
```
`src/audio.js`: : `export class Audio { async init(); resume(); update(state, dt, extra); setMuted(b) }`
`src/ui.js` + `src/ui.css`: .
Render modules (each `export default class X { constructor(ctx); async init(); ... }`, all hooks optional):
```
update(dt, game)         CPU work, uniform/instance uploads
compute(enc)             own compute passes
shadow(pass, cascade)    draw depth-only casters into sun cascade
opaque(pass)             exterior opaque -> targets [hdr rgba16float, velocity rg16float], depth
sky(pass)                same targets, depthCompare 'equal' 0 (drawn after opaque)
road(pass)               same targets; may read ctx.rt.copy (mip-mapped copy of hdr) and ctx.rt.depthCopy
blend(pass)              same targets, depth read-only: spray, rain, particles
glass(pass)              into ctx.rt.final (hdr rgba16float, velocity), cabin depth: windscreen + side windows; reads ctx.rt.hdr (finished exterior, mip-mapped as ctx.rt.copy)
cockpitShadow(pass)      depth-only, cabin sun shadow map
cockpit(pass)            cabin opaque into ctx.rt.final, velocity, cabin depth
```
Files: src/sky.js (atmosphere, clouds, env light, fog, SKY_WGSL), src/terrain.js (landscape), src/trees.js, src/props.js (rails, posts, rocks), src/roadsurface.js (wet asphalt, puddles, SSR), src/particles.js (spray, rain), src/cockpit.js, src/glass.js (drops, wipers), src/post.js (TAA, motion blur, DOF, bloom, glare, exposure, tone).

## Shader interface
`ctx.shader(label, code)` prepends COMMON (src/wgsl/common.js): `Frame` uniform, group(0) resources, helpers. Use group(1..3) for your own.
Vertex helpers: `clip_of(rel)`, `velocity_of(rel, prevRel)`. For static world geometry prevRel = rel + frame.camDelta.
Lighting helpers (implemented by core/sky): `sun_shadow(rel, N) -> f32`, `brdf(N,V,L,albedo,rough,f0) -> vec3f` (includes NdotL), `env_diffuse(N) -> vec3f` (irradiance/pi ready to multiply by albedo), `env_specular(R, rough) -> vec3f` (prefiltered radiance), `env_brdf(f0, rough, NoV) -> vec3f`, `sky_radiance(dir) -> vec3f` (sky+clouds without the sun disc), `apply_fog(color, rel) -> vec3f`, `shade(P: Surface) -> vec3f` (sun + env + fog in one call for normal exterior surfaces), `cockpit_shadow(carPos, N) -> f32`.
Exterior fragment output struct: `Out { @location(0) color: vec4f, @location(1) vel: vec2f }`.
Textures: `await ctx.tex('asphalt_a', {srgb:true})` loads assets/tex/<name>.webp with mips; `ctx.sRep` is aniso 8 repeat.
Texture sets in assets/tex: `_a` albedo (sRGB), `_n` normal (OpenGL Y+), `_m` (R=AO, G=roughness, B=height). See assets/CREDITS.md.
Tone: contrasty sunset. Warm key light, cool blue-violet ambient, deep shadows with detail.
