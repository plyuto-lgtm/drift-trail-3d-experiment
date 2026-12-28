#!/usr/bin/env python3
"""Live bench: boots the game once, then renders every view in the command file as soon as it changes. cmd: {"id":n,"views":[{"out":path,"still":{...},"looks":["play"]}]}; live.py W H cmd.json"""
import sys,json,fcntl,base64,threading,http.server,functools,os,time
from playwright.sync_api import sync_playwright
W,H_=int(sys.argv[1]),int(sys.argv[2]); ROOT=os.environ.get('ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__))); CMD=sys.argv[3]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');os.environ.get('NOLOCK') or fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time();print('got the renderer',flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(5400*1000);g.on('console',lambda m:m.type in('error','warning') and 'powerPref' not in m.text and print(f'[{m.type}] {m.text}'[:900],flush=True));g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(dict(manual=True,w=W,h=H_,shadow=2048,aa=os.environ.get('AA','high'),scale=float(os.environ.get('SCALE','1')),dump=3)));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html');g.wait_for_function('globalThis.__ready||globalThis.__fail');print('boot',g.evaluate('globalThis.__fail'),flush=True)
    J='const u=new Uint8Array(await b.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)'
    print('up %.0fs'%(time.time()-t0),flush=True); fcntl.flock(lk,fcntl.LOCK_UN); last=None
    while time.time()-t0<4*3600:
        try: t=os.path.getmtime(CMD)
        except OSError: t=None
        if t is None or t==last: g.wait_for_timeout(700); continue
        last=t; c=json.load(open(CMD))
        if c.get('quit'): break
        if c.get('reload'): # the newest post.js on the picture that is already there: a view without "still" is developed again in seconds
            try: print('reload',g.evaluate('''async n=>{const G=__game,A=G.post,P=(await import('/src/post.js?v='+n)).default,q=new P(G.ctx),dev=G.ctx.device,keep=A.hist[A.n&1];q.look=A.look;await q.init(G);let e=dev.createCommandEncoder();const cap=dev.createTexture({size:[G.ctx.cw,G.ctx.ch],format:G.ctx.format,usage:16});G.dt=1/60;q.render(e,cap.createView(),G);dev.queue.submit([e.finish()]);e=dev.createCommandEncoder();e.copyTextureToTexture({texture:keep},{texture:q.hist[q.n&1]},[keep.width,keep.height]);dev.queue.submit([e.finish()]);await dev.queue.onSubmittedWorkDone();cap.destroy();const i=G.mods.indexOf(A);if(i>=0)G.mods[i]=q;G.post=q;return 'ok'}''',c['id']),flush=True)
            except Exception as x: print('ERR reload',str(x)[:600],flush=True)
        for v in c['views']:
            try:
                t1=time.time(); L=v.get('looks',['play']); g.evaluate('L=>{__game.post.look=L}',L[0]); v.get('still') and g.evaluate('async o=>{const b=await __game.still(o)}',v['still'])
                for l in L:
                    d=g.evaluate('async L=>{const M=(await import("/src/look.js")).LOOKS;const b=await __game.relook(typeof L==="string"?L:{...M[L.base||"play"],...L});'+J+'}',l); open(v['out']+('' if len(L)==1 else '_'+(l if isinstance(l,str) else l['name']))+'.png','wb').write(base64.b64decode(d))
                if v.get('js'): print('js',json.dumps(g.evaluate(v["js"]))[:3000],flush=True)
                print('done',v['out'],'%.0fs'%(time.time()-t1),flush=True)
            except Exception as x: print('ERR',v['out'],str(x)[:600],flush=True)
        print('ready',c.get('id'),flush=True)
    b.close()
