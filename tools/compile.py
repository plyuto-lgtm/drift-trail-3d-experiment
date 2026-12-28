#!/usr/bin/env python3
"""compile.py ROOT: builds only the post pipelines on the software GPU and prints shader errors (seconds, no scene)."""
import sys,threading,http.server,functools
from playwright.sync_api import sync_playwright
ROOT=sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def do_GET(s):
        if s.path=='/blank.html': s.send_response(200);s.send_header('Content-Type','text/html');s.end_headers();s.wfile.write(b'<canvas id=view></canvas>');return
        super().do_GET()
H.extensions_map={**H.extensions_map,'.js':'text/javascript'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist'])
    g=b.new_page();g.set_default_timeout(300000);g.on('console',lambda m:'powerPref' not in m.text and '404' not in m.text and print(f'[{m.type}] {m.text}'[:1200],flush=True));g.on('pageerror',lambda e:print('[pageerror]',str(e)[:900]))
    g.goto(f'http://127.0.0.1:{srv.server_port}/blank.html')
    print(g.evaluate('''async()=>{globalThis.LL_OPTS={manual:true,w:320,h:200,aa:'high'};const {Ctx}=await import('/src/gpu.js');const c=await Ctx.create(document.getElementById('view'));c.game={aa:'high',quality:'auto',on(){},camera:{hfov:1.2}};c.device.pushErrorScope('validation');c.resize?.(320,200,320,200);const P=(await import((globalThis.PJ||'/src/post.js'))).default;const q=new P(c);let e1='';try{await q.init(c.game);const g=new (await import('/src/gi.js')).default(c);await g.init()}catch(e){e1=String(e.stack||e)}const e=await c.device.popErrorScope();return {init:e1||'ok',scope:e?.message||'none'}}'''));b.close()
