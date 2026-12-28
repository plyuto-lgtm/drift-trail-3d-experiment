#!/usr/bin/env python3
"""Several stills in one boot. ad.py steps.json outdir [--w --h --frames --only --skip --dump]. A step: {"name":"a","js":"code run first", ...state for game.still}. --dump also saves the HDR image before the film pass (npz)."""
import argparse,json,fcntl,base64,threading,http.server,functools,os,sys,time
from playwright.sync_api import sync_playwright
a=argparse.ArgumentParser();a.add_argument('steps');a.add_argument('out');a.add_argument('--w',type=int,default=800);a.add_argument('--h',type=int,default=500);a.add_argument('--only');a.add_argument('--skip');a.add_argument('--frames',type=int,default=4);a.add_argument('--shadow',type=int,default=1024);a.add_argument('--dump',action='store_true');A=a.parse_args()
# shared 2-core renderer: tests are capped at 720x450 and 6 views per run; FINAL=1 lifts it (director only)
if not os.environ.get('FINAL') and 'cockpit'!=(A.only or ''):
    if A.w>720: print('size capped to 720 wide'); A.h=round(A.h*720/A.w/2)*2; A.w=720
    A.frames=min(A.frames,4)
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));S=json.load(open(A.steps));S=S if os.environ.get('FINAL') or (A.only or '')=='cockpit' else S[:6];os.makedirs(A.out,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=R));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time();o=dict(manual=True,w=A.w,h=A.h,shadow=A.shadow,dump=int(A.dump))
if A.only:o['only']=A.only.split(',')
if A.skip:o['skip']=A.skip.split(',')
B64='const b64=u=>{let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};'
DUMP='async()=>{'+B64+'''const g=__game,c=g.ctx,d=c.device,P=g.post,rd=async(t,m)=>{const w=Math.max(1,t.width>>m),h=Math.max(1,t.height>>m),b=Math.ceil(w*8/256)*256,q=d.createBuffer({size:b*h,usage:9}),e=d.createCommandEncoder();e.copyTextureToBuffer({texture:t,mipLevel:m},{buffer:q,bytesPerRow:b},[w,h]);c.queue.submit([e.finish()]);await q.mapAsync(1);const r=b64(new Uint8Array(q.getMappedRange()));q.destroy();return{w,h,b,r}};return[await rd(P.mb,0),await rd(P.bl,0),await rd(P.bl,Math.min(3,P.lv-1))]}'''
def arr(x):
    import numpy as np
    return np.frombuffer(base64.b64decode(x['r']),np.float16).reshape(x['h'],x['b']//8,4)[:,:x['w']]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(170000);seen=set()
    def log(m):
        t=f'[{m.type}] {m.text}'[:500]
        if t not in seen and len(seen)<25 and 'powerPreference' not in t and 'Failed to load' not in t:seen.add(t);print(t,flush=True)
    g.on('console',log);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(o));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html')
    try:
        g.wait_for_function('globalThis.__ready||globalThis.__fail');f=g.evaluate('globalThis.__fail');print(f'boot {time.time()-t0:.0f}s',flush=True)
        if f:print('FAIL',f);sys.exit(1)
        for q in S:
            t1=time.time();n=q.pop('name');js=q.pop('js',None);post=q.pop('after',None);st={'frames':A.frames,**q}
            if 'keep' not in q:st.setdefault('d',1.7)
            if js:r=g.evaluate('async()=>{const g=__game;'+js+'}');r is not None and print(n,'js',json.dumps(r)[:600],flush=True)
            open(f'{A.out}/{n}.png','wb').write(base64.b64decode(g.evaluate('async o=>{'+B64+'const b=await __game.still(o);return b64(new Uint8Array(await b.arrayBuffer()))}',st)))
            if A.dump:
                import numpy as np
                r=g.evaluate(DUMP);np.savez(f'{A.out}/{n}.npz',c=arr(r[0]),b=arr(r[1]),m=arr(r[2]))
            if post:print(n,'after',json.dumps(g.evaluate('()=>{const g=__game;'+post+'}'))[:900],flush=True)
            print(f'{n} {time.time()-t1:.0f}s',flush=True)
    finally:b.close()
