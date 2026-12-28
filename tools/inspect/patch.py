p='src/wgsl/cockpit.js';s=open(p).read()
F='''override CLAY: f32 = 0.0;
fn studio(R: vec3f, r: f32) -> vec3f { let w = 0.06 + r * 0.9; var c = mix(0.16, 0.42, smoothstep(-1.0, 1.0, R.y)); c += 1.7 * smoothstep(0.66 - w, 0.66 + w, R.y); c += 0.9 * smoothstep(0.62 - w, 0.62 + w, abs(R.x)) * smoothstep(-0.25 - w, 0.1 + w, R.y); return vec3f(c); }
fn inspect(m0: Mt, N0: vec3f, V: vec3f, ao: f32, clay: f32) -> vec3f {
  var m = m0; if (clay > 0.5) { m.alb = vec3f(0.17); m.f0 = vec3f(0.03); m.rough = 0.55; m.N = N0; m.coat = 0.0; m.emi = vec3f(0.0); m.spec = 0.6; m.ao = 1.0; m.sheen = 0.0; }
  let N = m.N; let NoV = clamp(dot(N, V), 0.03, 1.0); let L1 = normalize(vec3f(0.35, 0.80, 0.50)); let L2 = normalize(vec3f(-0.6, 0.45, -0.55)); let a = mix(0.30, 1.0, sat(ao)) * m.ao;
  var c = m.alb * (mix(0.42, 0.95, N.y * 0.5 + 0.5) + 0.95 * sat(dot(N, L1)) + 0.40 * sat(dot(N, L2))) * a;
  c += (env_brdf(m.f0, max(m.rough, 0.05), NoV) * studio(reflect(-V, N), m.rough) * mix(0.35, 1.0, sat(ao)) + 1.6 * spec_ggx(N, V, L1, max(m.rough, 0.12), m.f0)) * m.spec;
  if (m.coat > 0.0) { let F = 0.04 + 0.96 * pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 5.0); c = c * (1.0 - F) + F * studio(reflect(-V, N0), m.coatR) * sat(ao * 1.3); }
  return c * 1.45 + m.emi * 1.2;
}
'''
s=s.replace("@fragment fn fs(i: VO) -> Out {",F+"@fragment fn fs(i: VO) -> Out {",1)
a=s.index("@fragment fn fs(i: VO)");b=s.index("@fragment fn fsGlass")
f=s[a:b].replace("var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 1.0);","if (id == M_mirror && GRP == 1u) { m.spec = 1.0; } c = inspect(m, N0, V, i.ao.x, U.f2.x * 0.0 + CLAY_);\n  var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 1.0);")
s=s[:a]+f+s[b:]
a=s.index("@fragment fn fsGlass");b=s.index("fn beads(")
g=s[a:b].replace("o.color = vec4f(c, F + dust);","o.color = vec4f(studio(R, 0.05) * F * 0.6 * (1.0 - CLAY_), F * 0.6 * (1.0 - CLAY_));")
s=s[:a]+g+s[b:]
a=s.index("@fragment fn fsExt");e=s[a:].replace("var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 1.0);","c = inspect(m, N0, V, i.ao.x, CLAY_); var o: Out; o.color = vec4f(max(c, vec3f(0.0)), 1.0);",1)
s=s[:a]+e
s=s.replace("override CLAY: f32 = 0.0;","const CLAY_ = CLAYVAL;")
open(p,'w').write(s)
p='src/cockpit.js';t=open(p).read()
t=t.replace("const module = c.shader('cockpit', code);","const module = c.shader('cockpit', code.replace('CLAYVAL', globalThis.LL_CLAY ? '1.0' : '0.0'));")
open(p,'w').write(t)
p='src/fallback.js';t=open(p).read()
i=t.index("o.color=vec4f(sky_radiance(d)");j=t.index(";",i)
t=t[:i]+"o.color=vec4f(vec3f(mix(.34,.52,smoothstep(-.3,.6,d.y))),1.)"+t[j:]
open(p,'w').write(t)
