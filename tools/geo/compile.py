#!/usr/bin/env python3
"""compile.py [ROOT]: compiles the ground, stones and props shaders on the software GPU, without a scene, and prints every message (seconds)."""
import sys,os,threading,http.server,functools
from playwright.sync_api import sync_playwright
ROOT=sys.argv[1] if len(sys.argv)>1 else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def do_GET(s):
        if s.path=='/blank.html': s.send_response(200);s.send_header('Content-Type','text/html');s.end_headers();s.wfile.write(b'<canvas id=view></canvas>');return
        super().do_GET()
H.extensions_map={**H.extensions_map,'.js':'text/javascript'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(timeout=0,executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist'])
    g=b.new_page();g.set_default_timeout(300000);g.on('pageerror',lambda e:print('[pageerror]',str(e)[:900]));g.goto(f'http://127.0.0.1:{srv.server_port}/blank.html')
    for l in g.evaluate('''async()=>{globalThis.LL_OPTS={manual:true,w:320,h:200};const out=[];const {Ctx}=await import('/src/gpu.js');const {COMMON}=await import('/src/wgsl/common.js');const c=await Ctx.create(document.getElementById('view'));const W=await import('/src/wgsl/terrain.js'),R=await import('/src/road.js'),head=W.groundWGSL(1)+R.roadWGSL(2)+W.MATERIAL_WGSL;const L={patch:head+W.PATCH_WGSL,strip:head+W.STRIP_WGSL,lake:W.groundWGSL(1)+W.LAKE_WGSL,pack:[W.PACK_WGSL]};
      try{const S=await import('/src/stones.js');if(S.STONES_WGSL)L.stones=S.STONES_WGSL;if(S.APRON_WGSL)L.aprons=S.APRON_WGSL}catch(e){out.push('stones.js: '+e)} try{const P=await import('/src/props.js');if(P.PROPS_WGSL)L.props=P.PROPS_WGSL}catch(e){out.push('props.js: '+e)}
      for(const k in L){const code=Array.isArray(L[k])?L[k][0]:COMMON+'\\n'+L[k],m=c.device.createShaderModule({code}),i=await m.getCompilationInfo(),E=i.messages.filter(x=>x.type==='error');out.push(k+': '+(E.length?'':'ok'));for(const x of E.slice(0,8))out.push('  '+x.message+' | '+code.split('\\n')[x.lineNum-1].slice(Math.max(0,x.linePos-70),x.linePos+90))}return out}'''):print(l)
    b.close()
