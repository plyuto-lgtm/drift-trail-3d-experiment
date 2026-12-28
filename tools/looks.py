#!/usr/bin/env python3
"""Same moment, several films. looks.py outprefix W H view.json 'look,look' [--js expr] : renders the scene once, develops it once per look (names of src/look.js or JSON objects in a JSON list)."""
import sys,json,fcntl,base64,threading,http.server,functools,os,time
from playwright.sync_api import sync_playwright
out,W,H_,st,looks=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),json.loads(sys.argv[4]),json.loads(sys.argv[5]); ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');os.environ.get('NOLOCK') or fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time()
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(1500*1000);seen=set()
    def log(m):
        t=f'[{m.type}] {m.text}'[:900]
        if t not in seen and len(seen)<25 and 'powerPreference' not in t:seen.add(t);print(t,flush=True)
    g.on('console',log);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(dict(manual=True,w=W,h=H_,shadow=2048,aa='high',**json.loads(os.environ.get('OPT','{}')))));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html')
    try:
        g.wait_for_function('globalThis.__ready||globalThis.__fail');t1=time.time();f=g.evaluate('globalThis.__fail')
        if f:print('FAIL',f);sys.exit(1)
        J='const u=new Uint8Array(await b.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)'
        first=looks[0]; g.evaluate('L=>{__game.post.look=L}',first if isinstance(first,str) else {k:v for k,v in first.items() if k!='name'})
        d=g.evaluate('async o=>{const b=await __game.still(o);'+J+'}',st); print('scene %.0fs'%(time.time()-t1),flush=True)
        for i,L in enumerate(looks):
            n=L if isinstance(L,str) else L['name']; d=g.evaluate('async L=>{const b=await __game.relook(L);'+J+'}',L); open(f'{out}_{n}.png','wb').write(base64.b64decode(d)); print('ok',n,'%.0fs'%(time.time()-t1),flush=True)
        print(g.evaluate('({speed:__game.state.speed,s:__game.state.s,hfov:__game.camera.hfov})'))
    finally:b.close()
