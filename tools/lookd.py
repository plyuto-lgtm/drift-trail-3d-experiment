#!/usr/bin/env python3
"""Look bench: renders one scene, then stays alive and develops it again whenever /tmp/lk/cmd.json changes, always with the newest src/post.js. cmd: {"out":prefix,"looks":[...]}"""
import sys,json,fcntl,base64,threading,http.server,functools,os,time
from playwright.sync_api import sync_playwright
W,H_,st=int(sys.argv[1]),int(sys.argv[2]),json.loads(sys.argv[3]); ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); CMD=sys.argv[4] if len(sys.argv)>4 else '/tmp/lk/cmd.json'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');os.environ.get('NOLOCK') or fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time();print('got the renderer',flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(1500*1000);g.on('console',lambda m:m.type in('error','warning') and 'powerPref' not in m.text and print(f'[{m.type}] {m.text}'[:900],flush=True));g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(dict(manual=True,w=W,h=H_,shadow=2048,aa='high',dump=3)));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html');g.wait_for_function('globalThis.__ready||globalThis.__fail');print('boot',g.evaluate('globalThis.__fail'),flush=True)
    J='const u=new Uint8Array(await b.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)'
    g.evaluate('async o=>{const b=await __game.still(o)}',st); print('scene %.0fs'%(time.time()-t0),flush=True); fcntl.flock(lk,fcntl.LOCK_UN); last=None; n=0
    while time.time()-t0<3.5*3600:
        try: t=os.path.getmtime(CMD)
        except OSError: t=None
        if t is None or t==last: g.wait_for_timeout(700); continue
        last=t; c=json.load(open(CMD)); n+=1
        if c.get('quit'): break
        try:
            g.evaluate('''async n=>{const P=(await import('/src/post.js?v='+n)).default,G=__game,h=G.post.hist,k=G.post.n&1,old=G.post;const q=new P(G.ctx);await q.init(G);G.dt=1/60;const e=G.ctx.device.createCommandEncoder();q.reset=false;const src=globalThis.__keep??=h[k];const t=G._cap;q.render(e,t.createView(),G);G.ctx.queue.submit([e.finish()]);const e2=G.ctx.device.createCommandEncoder();try{e2.copyTextureToTexture({texture:src},{texture:q.hist[q.n&1]},[src.width,src.height]);G.ctx.queue.submit([e2.finish()])}catch(x){console.error('copy '+x)}G.post=q}''',n)
            for L in c['looks']:
                m=L if isinstance(L,str) else L['name']
                if isinstance(L,str): L=g.evaluate('async a=>(await import("/src/look.js?v="+a[1])).LOOKS[a[0]]',[L,n])
                d=g.evaluate('async L=>{const b=await __game.relook(L);'+J+'}',L); open(f"{c['out']}_{m}.png",'wb').write(base64.b64decode(d))
            print('done',n,flush=True)
        except Exception as x: print('ERR',str(x)[:600],flush=True)
    b.close()
