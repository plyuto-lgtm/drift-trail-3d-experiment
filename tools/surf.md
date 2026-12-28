# Surface detail (cabin materials)

One file per material: leather.js, plastic.js, metal.js, gloss.js. Each exports one WGSL string with one entry function and any helpers it needs (prefix every helper with the material's name: `lea_`, `pla_`, `met_`, `glo_`).

    fn surf_leather(m: ptr<function, Mt>, s: Sin) -> f32   // height 0..1
    fn surf_plastic(m: ptr<function, Mt>, s: Sin)
    fn surf_metal(m: ptr<function, Mt>, s: Sin)
    fn surf_gloss(m: ptr<function, Mt>, s: Sin)

    struct Sin { uv: vec2f /* metres on the surface */, dx: vec2f, dy: vec2f /* screen derivatives of uv */, fp: f32 /* metres per pixel */, N: vec3f, T: vec3f, B: vec3f, p: vec3f /* car space, metres */, ao: f32 /* baked occlusion, 1 open */, wheel: f32 /* 1 on the steering wheel */, curv: f32 /* 1/m, above 0 on convex edges */ };
    struct Mt { alb: vec3f, rough: f32, f0: vec3f, sheen: f32, N: vec3f, aniso: f32, emi: vec3f, coat: f32, coatR: f32, ao: f32, spec: f32 };

The function gets `m` with the plain material already set (colour, roughness, f0) and N = s.N, and refines N, rough, alb, ao, spec, (gloss: coatR, coat). Keep average brightness and colour as they come in: the cabin stays near black, detail shows in the highlights.

Available: textures tLea (rgba8, leather grain: normal xy, height, roughness), tSue (suede, same layout), noiseTex (128x128 rgba8 white noise); samplers sRep, sClamp; `noise2(uv) -> vec4f` (one fetch of noiseTex at uv/128, value noise with bilinear steps), `sat`, `sq`, `hash12(vec2f) -> f32`, `hash22(vec2f) -> vec2f`, `luma`, PI. Use textureSampleGrad with s.dx/s.dy for textures, textureSampleLevel for noise. No new textures, no new bindings, no `dpdx` inside branches.

Rules
- Budget per pixel: leather 5 texture fetches, plastic 4, metal 4, gloss 5, plus cheap maths. Loops at most 9 short steps. Leave early when s.fp says that nothing of it can be seen.
- Every layer fades out before its period falls under about 3 pixels (use s.fp). Nothing may shimmer or alias at the driving distance (s.fp about 0.25 to 0.6 mm on the Mac, 1.0 to 1.5 mm on a phone).
- No visible tiling or grid. No bright specks: scratches and dust are faint, seen mostly where the light grazes.
- A car that is a few years old and well kept: used, not damaged.
