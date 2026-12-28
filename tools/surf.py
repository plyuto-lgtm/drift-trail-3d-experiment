"""Fast look at one cabin material: python3 -I tools/surf.py KIND OUTDIR [views.json]. KIND leather|plastic|metal|gloss. Writes near.png (120 mm wide), mid.png (260 mm), far.png (600 mm, about the driving distance), plain.png (the material without its detail). Own views: [{"out":name,"mm":width,"w":px,"h":px,"az":sun angle 0..1.5,"lh":sun height,"u":m,"v":m,"plain":0}]"""
import sys,json,base64,threading,http.server,functools,os
from playwright.sync_api import sync_playwright
K,O=sys.argv[1],sys.argv[2]; os.makedirs(O,exist_ok=True); ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V=json.load(open(sys.argv[3])) if len(sys.argv)>3 else [dict(out='near',mm=120),dict(out='mid',mm=260),dict(out='far',mm=600),dict(out='plain',mm=120,plain=1)]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
Q.extensions_map={**Q.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome' if os.path.exists('/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome') else '/usr/bin/google-chrome',args=['--no-sandbox','--headless=new','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist'],timeout=0)
    g=b.new_page();g.set_default_timeout(300000);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:900],flush=True));g.goto(f'http://127.0.0.1:{srv.server_port}/surftest.html?kind={K}');g.wait_for_function('globalThis.__ready||globalThis.errs?.length')
    for x in g.evaluate('errs')[:6]: print('ERR',x)
    for v in V: open(f"{O}/{v['out']}.png",'wb').write(base64.b64decode(g.evaluate('s=>shot(s)',v)))
    for x in g.evaluate('errs')[:3]: print('ERR',x)
    b.close(); print('ok')
