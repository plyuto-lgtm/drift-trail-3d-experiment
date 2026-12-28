#!/usr/bin/env python3
"""Ground and rock bench: boots the game once on the software GPU, then renders the views of a command file whenever it changes.
bench.py W H cmd.json   env: ROOT (tree), SKIP (modules, default cockpit,glass,particles)
cmd: {"id":n,"reload":["terrain","props"],"views":[{"out":path,"s":2400,"d":3.2,"h":1.1,"ts":2408,"td":5,"th":0,"fov":60} | {"out":path,"s":2400,"drive":true,"yaw":0} | ...,"js":expr]}
flat: {"flat":1,"s":2400,"d":80,"size":60,"px":1024,"dist":30,"albedo":0}: the ground material alone from above. A view stands at s metres along the road, d metres right of the centre line, h above the drawn ground, and looks at ts, td, th. reload: the newest wgsl/terrain.js, props.js on the running game."""
import re,sys,json,fcntl,base64,threading,http.server,functools,os,time
from playwright.sync_api import sync_playwright
W,H_=int(sys.argv[1]),int(sys.argv[2]);ROOT=os.environ.get('ROOT') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));CMD=sys.argv[3];SKIP=[x for x in os.environ.get('SKIP','cockpit,glass,particles').split(',') if x]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def translate_path(s,p):return super().translate_path(re.sub(r'^/v\d+/','/',p)) # /v12/src/x.js: a fresh copy of x.js and of all it imports
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
LK=open('/tmp/ll-shot.lock','w');lock=lambda:fcntl.flock(LK,fcntl.LOCK_EX);free=lambda:fcntl.flock(LK,fcntl.LOCK_UN);lock();t0=time.time();print('got the renderer',flush=True)
JS='''globalThis.__view=async v=>{const G=__game,C=G.camera,R=G.road,T=G.terrain,{quat,wrapDelta}=await import('/src/math.js');
 const at=(s,d,h)=>{const p=R.sample(s,{}),sg=d<0?-1:1,w=sg>0?p.wr:p.wl,b=Math.abs(d)-w,x=p.x+p.rx*d,z=p.z+p.rz*d;let y=p.y;if(b<.3)y=R.surface?R.surface(s,d).y:R.height(s,d);else if(b<44&&T.standAt){const o={};y=T.standAt(s,sg,b,o).y}else y=T.heightAt(x,z);return [x,y+h,z]};
 const o={s:v.s,frames:v.frames||2,...(v.still||{})};if(v.drive){C.lock=false;if(v.yaw!==undefined)o.yaw=v.yaw;if(v.d!==undefined)o.d=v.d}else{G.car.reset(v.s);const S=G.car.state,e=at(v.s,v.d,v.h),q=at(v.ts??v.s,v.td??v.d,v.th??0),D=[wrapDelta(q[0]-e[0]),q[1]-e[1],wrapDelta(q[2]-e[2])],c=quat.conj(S.q),E=quat.rot(c,[wrapDelta(e[0]-S.x),e[1]-S.y,wrapDelta(e[2]-S.z)]);let L=quat.rot(c,D);const l=Math.hypot(...L);L=L.map(a=>a/l);o.cam={lock:true,eye:E,yaw:Math.atan2(-L[0],-L[2]),pitch:Math.asin(L[1]),roll:0,hfov:(v.fov||60)*Math.PI/180}}
 const b=await G.still(o);const u=new Uint8Array(await b.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
// a square of ground straight from above, size metres wide, drawn with the ground material alone (no plants, no stones): colour in soft light, or bare albedo
globalThis.__flat=async v=>{const G=__game,c=G.ctx,d=c.device,T=G.terrain,{roadWGSL}=await import('/src/road.js'),W=globalThis.__wg||await import('/src/wgsl/terrain.js'),n=v.px||1024;
 const code=W.groundWGSL(1)+roadWGSL(2)+W.MATERIAL_WGSL+`
@group(3) @binding(0) var<uniform> Q: array<vec4f, 2>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { gPx = p.xy; let e = Q[0].z / Q[0].w; let w = Q[0].xy + (p.xy / Q[0].w - 0.5) * Q[0].z; let uv = w / WORLD; let gr = textureSampleLevel(gTex, sRep, uv, 0.0).xy * 1.06; let a = textureSampleLevel(mATex, sRep, uv, 0.0); let b = textureSampleLevel(mBTex, sRep, uv, 0.0);
 var g: GIn; g.rel = vec3f(w.x - frame.camPos.x, hgt(w, 0) - frame.camPos.y, w.y - frame.camPos.z); g.N = normalize(vec3f(-gr.x, 1.0, -gr.y)); g.rock = a.r; g.scree = a.g; g.grass = a.b; g.forest = b.r; g.snow = b.g; g.wet = b.b; g.dist = Q[1].x; g.road = 99.0;
 let S = ground_mat(g, vec3f(e, 0.0, 0.0), vec3f(0.0, 0.0, e)); if (Q[1].y > 0.5) { return vec4f(pow(S.albedo * 2.0, vec3f(1.0 / 2.2)), 1.0); } let L = normalize(vec3f(-0.6, 0.55, -0.5)); return vec4f(pow(S.albedo * (1.7 * sat(dot(S.N, L)) + 0.8 * S.ao) * 1.5, vec3f(1.0 / 2.2)), 1.0); }`;
 const m=c.shader('flat',code),gl=c.layout([{binding:0,visibility:2,buffer:{}}]),u=c.buffer(new Float32Array([0,0,v.size||60,n,v.dist||30,v.albedo?1:0,0,0]),GPUBufferUsage.UNIFORM);
 const key=(globalThis.__wgn||0);const P=(globalThis.__flp||={})[key]||=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[c.G0,T.layout,T.rg.layout,gl]}),vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba8unorm'}]}});
 const p=G.road.sample(v.s,{}),x=p.x+p.rx*(v.d||0),z=p.z+p.rz*(v.d||0);d.queue.writeBuffer(u,0,new Float32Array([x,z]));const t=d.createTexture({size:[n,n],format:'rgba8unorm',usage:17}),bpr=Math.ceil(n*4/256)*256,rb=d.createBuffer({size:bpr*n,usage:9}),e=d.createCommandEncoder(),r=e.beginRenderPass({colorAttachments:[{view:t.createView(),loadOp:'clear',storeOp:'store'}]});
 r.setPipeline(P);r.setBindGroup(0,c.g0());r.setBindGroup(1,T.group);r.setBindGroup(2,T.rg.group);r.setBindGroup(3,c.group(gl,[{buffer:u}]));r.draw(3);r.end();e.copyTextureToBuffer({texture:t},{buffer:rb,bytesPerRow:bpr},[n,n]);d.queue.submit([e.finish()]);await rb.mapAsync(1);const a=new Uint8Array(rb.getMappedRange()),k=new OffscreenCanvas(n,n),q=k.getContext('2d'),im=q.createImageData(n,n);for(let y=0;y<n;y++)im.data.set(a.subarray(y*bpr,y*bpr+n*4),y*n*4);q.putImageData(im,0,0);
 const o=new Uint8Array(await (await k.convertToBlob({type:'image/png'})).arrayBuffer());let s="";for(let i=0;i<o.length;i+=32768)s+=String.fromCharCode(...o.subarray(i,i+32768));return btoa(s)};
globalThis.__reload=async(m,n)=>{const G=__game,c=G.ctx,out=[];for(const k of m){c.device.pushErrorScope('validation');if(k==='terrain'){const W=await import('/v'+n+'/src/wgsl/terrain.js');globalThis.__wg=W;globalThis.__wgn=n;await G.terrain.shaders(W)}else{const X=(await import('/v'+n+'/src/'+k+'.js')).default,q=new X(c);await q.init(G);const i=G.mods.indexOf(G[k]);if(i>=0)G.mods[i]=q;G[k]=q}const e=await c.device.popErrorScope();out.push(k+': '+(e?.message||'ok'))}return out.join(' | ')};0'''
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(5400*1000);g.on('console',lambda m:m.type in('error','warning') and 'powerPref' not in m.text and print(f'[{m.type}] {m.text}'[:1500],flush=True));g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(dict(manual=True,w=W,h=H_,shadow=2048,skip=SKIP,**json.loads(os.environ.get('OPT','{}')))));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html');g.wait_for_function('globalThis.__ready||globalThis.__fail');print('boot',g.evaluate('globalThis.__fail'),'%.0fs'%(time.time()-t0),flush=True);g.evaluate(JS);last=None;held=True
    while time.time()-t0<6*3600:
        try:t=os.path.getmtime(CMD)
        except OSError:t=None
        if t is None or t==last:
            if held:free();held=False
            g.wait_for_timeout(400);continue
        last=t
        try:c=json.load(open(CMD))
        except Exception:g.wait_for_timeout(200);last=None;continue
        if c.get('quit'):break
        t1=time.time();lock();held=False;tl=time.time() # one turn at the renderer: reload and views
        if c.get('reload'):
            t1=time.time()
            try:print('reload',g.evaluate('a=>__reload(a[0],a[1])',[c['reload'],c['id']]),'%.0fs'%(time.time()-t1),flush=True)
            except Exception as x:print('ERR reload',str(x)[:1500],flush=True)
        if c.get('js'):
            try:print('js',json.dumps(g.evaluate(c['js']))[:4000],flush=True)
            except Exception as x:print('ERR js',str(x)[:900],flush=True)
        for v in c.get('views',[]):
            t1=time.time()
            if t1-tl>300:free();time.sleep(1.5);lock();tl=time.time() # others wait as well
            try:
                d=g.evaluate('v=>v.flat?__flat(v):__view(v)',v);open(v['out'],'wb').write(base64.b64decode(d));print('done',v['out'],'%.0fs'%(time.time()-t1),flush=True)
                if v.get('js'):print('js',json.dumps(g.evaluate(v['js']))[:3000],flush=True)
            except Exception as x:print('ERR',v['out'],str(x)[:900],flush=True)
        free()
        print('ready',c.get('id'),flush=True)
    b.close()
