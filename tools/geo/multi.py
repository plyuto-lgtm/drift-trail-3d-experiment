#!/usr/bin/env python3
"""Render a still on the software GPU. Example:
python3 tools/shot.py out.png --w 640 --h 360 --only sky,terrain --state '{"s":1200,"d":1.7,"yaw":0.1}' --frames 3 --js '__game.ctx.gpuMs'
state keys: s, d, yaw, frames, dt, sim (seconds simulated first), speed, keys {left,up,hand..}, cam {eye,yaw,pitch,hfov}, state {any car state}, move"""
import argparse,json,fcntl,base64,threading,http.server,functools,os,sys,time
from playwright.sync_api import sync_playwright
a=argparse.ArgumentParser();a.add_argument('out');a.add_argument('--w',type=int,default=640);a.add_argument('--h',type=int,default=360);a.add_argument('--only');a.add_argument('--skip');a.add_argument('--state',default='{}');a.add_argument('--frames',type=int,default=2);a.add_argument('--js');a.add_argument('--shadow',type=int,default=1024);a.add_argument('--timeout',type=int,default=400);a.add_argument('--root',default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))));A=a.parse_args()
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=A.root));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time()
opts=dict(manual=True,w=A.w,h=A.h,shadow=A.shadow)
if A.only:opts['only']=A.only.split(',')
if A.skip:opts['skip']=A.skip.split(',')
st=json.load(open(A.state[1:])) if 0 else {};st.setdefault('frames',A.frames);st.setdefault('s',60);st.setdefault('d',1.7)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    g=b.new_page();g.set_default_timeout(A.timeout*1000);seen=set()
    def log(m):
        t=f'[{m.type}] {m.text}'[:700]
        if t not in seen and len(seen)<25 and 'powerPreference' not in t:seen.add(t);print(t,flush=True)
    g.on('console',log);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True));g.on('response',lambda r:r.status>=400 and 'favicon' not in r.url and print('[http]',r.status,r.url.split('/',3)[3],flush=True))
    g.add_init_script('globalThis.LL_OPTS='+json.dumps(opts));g.goto(f'http://127.0.0.1:{srv.server_port}/index.html')
    try:
        g.wait_for_function('globalThis.__ready||globalThis.__fail');t1=time.time();f=g.evaluate('globalThis.__fail')
        if f:print('FAIL',f);sys.exit(1)
        VS=json.load(open(A.state[1:]))
        for nm,o in VS.items():
            o.setdefault('frames',A.frames);o.setdefault('d',1.7);t1=time.time()
            if 'cam' in o:g.evaluate('()=>{__game.camera.update=()=>{}}')
            d=g.evaluate('async o=>{const b=await __game.still(o);const u=new Uint8Array(await b.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}',o)
            open('/tmp/geo/'+nm+'.png','wb').write(base64.b64decode(d));print(f'ok {'/tmp/geo/'+nm+'.png'} boot {t1-t0:.0f}s render {time.time()-t1:.0f}s')
        if A.js:print('js:',json.dumps(g.evaluate(A.js))[:3000])
    finally:b.close()
