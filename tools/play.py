#!/usr/bin/env python3
"""Run the real page (UI, audio, loop) on the software GPU: python3 tools/play.py out_prefix [w h] [seconds]"""
import sys,json,fcntl,threading,http.server,functools,os,time
from playwright.sync_api import sync_playwright
out=sys.argv[1];w=int(sys.argv[2]) if len(sys.argv)>2 else 480;h=int(sys.argv[3]) if len(sys.argv)>3 else 300;sec=int(sys.argv[4]) if len(sys.argv)>4 else 60
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
lk=open('/tmp/ll-shot.lock','w');fcntl.flock(lk,fcntl.LOCK_EX);t0=time.time()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog','--autoplay-policy=no-user-gesture-required'])
    g=b.new_page(viewport={'width':w,'height':h});g.set_default_timeout(900000);seen=set()
    def log(m):
        t=f'[{m.type}] {m.text}'[:500]
        if t not in seen and len(seen)<30 and 'powerPreference' not in t:seen.add(t);print(t,flush=True)
    g.on('console',log);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:700],flush=True))
    g.add_init_script('globalThis.LL_OPTS={nogate:true,shadow:256,only:["sky"]}')
    g.goto(f'http://127.0.0.1:{srv.server_port}/index.html');g.wait_for_function('globalThis.__ready||globalThis.__fail');print('boot',round(time.time()-t0),'fail',g.evaluate('globalThis.__fail||""'))
    g.evaluate('__game.quality="low";__game.scale=1')
    time.sleep(12);g.screenshot(path=out+'_start.png');g.keyboard.down('ArrowUp');time.sleep(sec);g.screenshot(path=out+'_drive.png')
    print(json.dumps(g.evaluate('({f:__game.frame,sp:__game.state.speed,s:__game.state.s,d:__game.state.d,dmg:__game.state.damage,started:__game.started,paused:__game.paused,gpu:__game.ctx.gpuMs,errs:__game.ctx.errs||0,audio:__game.audio&&(__game.audio.ctx||__game.audio.ac||{}).state})')))
    g.keyboard.up('ArrowUp');g.keyboard.press('Escape');time.sleep(6);g.screenshot(path=out+'_pause.png');b.close()
