#!/usr/bin/env python3
"""The real index.html behind its door: what each device asks the server for. gatecheck.py [out prefix] [door,play,boot]
door: phone, tablet, closed country, small window (which then grows). play: a light game (sky only, software GPU), the window shrinks and grows while driving. boot: the whole game for BOOT seconds (default 240), the loading list written down as it goes."""
import sys,os,time,json,fcntl,threading,http.server,functools
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); A=sys.argv[1:]+['']*2; OUT=A[0] or '/tmp/gate-'; DO=(A[1] or 'door,play').split(','); INTER=os.environ.get('INTER'); bad=0
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
H.extensions_map={**H.extensions_map,'.js':'text/javascript','.webp':'image/webp'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start(); URL=f'http://127.0.0.1:{srv.server_port}/'
GPU=['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog','--autoplay-policy=no-user-gesture-required']
LIGHT={'src/gate.js','src/country.js','src/config.js','src/ui.css','assets/poster.webp','assets/poster-tall.webp','favicon.ico'}
def ok(what,yes,more=''):
    global bad; bad+=not yes; print('ok  ' if yes else 'FAIL',what,more,flush=True)
def page(b,opts=None,**k):
    c=b.new_context(**k); g=c.new_page(); got=[]; g.on('request',lambda r:r.url.startswith(URL) and got.append(r.url[len(URL):].split('?')[0])); g.on('pageerror',lambda e:print('[pageerror]',str(e)[:400],flush=True))
    INTER and g.route('**/inter-latin-wght-normal.woff2',lambda r:r.fulfill(path=INTER,headers={'Access-Control-Allow-Origin':'*'}))
    if opts is not None: g.add_init_script('globalThis.LL_OPTS='+json.dumps(opts))
    g.goto(URL+'index.html'); return g,got
size=lambda F:sum(os.path.getsize(os.path.join(ROOT,f)) for f in F if os.path.isfile(os.path.join(ROOT,f)))
with sync_playwright() as p:
    if 'door' in DO:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); lis=dict(timezone_id='Europe/Lisbon'); hand=dict(is_mobile=True,has_touch=True,device_scale_factor=2)
        for n,want,k in [('phone','touch',dict(viewport=dict(width=390,height=844),**hand,**lis)),('phone-side','touch',dict(viewport=dict(width=844,height=390),**hand,**lis)),('tablet','touch',dict(viewport=dict(width=820,height=1180),**hand,**lis)),
          ('minsk','country',dict(viewport=dict(width=1440,height=900),timezone_id='Europe/Minsk')),('moscow-phone','country',dict(viewport=dict(width=390,height=844),timezone_id='Europe/Moscow',**hand)),('tehran','country',dict(viewport=dict(width=1440,height=900),timezone_id='Asia/Tehran')),('small','small',dict(viewport=dict(width=640,height=500),**lis))]:
            g,got=page(b,**k); g.wait_for_timeout(2500); why=g.evaluate("document.getElementById('gate')?.dataset.why||''"); more=sorted(set(got)-LIGHT-{'index.html'}); g.screenshot(path=f'{OUT}{n}.png')
            ok(f'{n}: {want}',why==want and not more and len([f for f in got if 'poster' in f])==1,f'{len(got)} requests, {size(got)/1e3:.0f} KB: {" ".join(got)}'+(f' | NOT WANTED {more}' if more else ''))
            if n=='phone':
                g.tap('#gate button'); g.wait_for_timeout(300); t=g.inner_text('#gate button'); a=g.locator('#gate output').is_visible(); ok('copy: label or address',t=='Copied' or a,f'label {t!r}, address shown {a}')
            if n=='small':
                g.set_viewport_size(dict(width=765,height=470)); g.wait_for_timeout(400); ok('a little larger: still shut',g.evaluate("!!document.getElementById('gate')") and 'src/boot.js' not in got)
                g.set_viewport_size(dict(width=1280,height=700)); g.wait_for_timeout(2500); ok('large: open, the game loads',g.evaluate("!document.getElementById('gate')") and {'src/boot.js','src/main.js','assets/cabin/cabin.js' }-{'assets/cabin/cabin.js'}<=set(got),f'{len(got)} requests'); order=[f for f in got if f in('assets/poster.webp','src/boot.js','src/main.js','src/ui.js','assets/veg/plants.js')]; print('     order',order)
                twice=sorted({f for f in got if got.count(f)>1}); print('     asked for twice:',twice or 'nothing')
            g.context.close()
        b.close()
    if 'play' in DO or 'boot' in DO:
        lk=open('/tmp/ll-shot.lock','w'); fcntl.flock(lk,fcntl.LOCK_EX); b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=GPU)
    if 'play' in DO:
        g,got=page(b,dict(shadow=256,only=['sky']),viewport=dict(width=800,height=500),timezone_id='Europe/Lisbon'); g.set_default_timeout(600000); g.wait_for_function('globalThis.__ready||globalThis.__fail'); ok('light game ready',not g.evaluate('globalThis.__fail'),str(g.evaluate('globalThis.__fail||""')))
        st=lambda:g.evaluate("({gate:document.getElementById('gate')?.dataset.why||'',state:ui.dataset.state,page:ui.dataset.page,dim:ui.classList.contains('dim'),paused:__game.paused,poster:!!document.querySelector('.poster'),focus:document.activeElement?.dataset?.a||''})")
        g.wait_for_timeout(1500); s=st(); ok('the picture of the loading is gone',not s['poster'] and s['state']=='start',str(s)); g.keyboard.press('ArrowUp'); g.wait_for_timeout(1500); s=st(); ok('driving',s['state']=='drive' and not s['paused'],str(s))
        g.set_viewport_size(dict(width=640,height=500)); g.wait_for_timeout(1500); s=st(); ok('small while driving: paused under the screen',s['gate']=='small' and s['paused'],str(s)); g.screenshot(path=OUT+'play-small.png')
        g.keyboard.press('Enter'); g.keyboard.press('Escape'); g.wait_for_timeout(800); s=st(); ok('keys do nothing there',s['gate']=='small' and s['paused'] and s['page']=='pause',str(s))
        g.set_viewport_size(dict(width=800,height=500)); g.wait_for_timeout(1500); s=st(); ok('large again: the pause menu',s['gate']=='' and s['paused'] and s['page']=='pause' and s['dim'] and s['focus']=='resume',str(s)); g.screenshot(path=OUT+'play-large.png')
        g.keyboard.press('Enter'); g.wait_for_timeout(800); s=st(); ok('and on',s['state']=='drive' and not s['paused'],str(s)); g.context.close()
    if 'boot' in DO:
        g,got=page(b,viewport=dict(width=1280,height=700),timezone_id='Europe/Lisbon'); g.set_default_timeout(600000); t0=time.time(); last=''; shot=0; g.on('console',lambda m:m.type=='error' and print('[error]',m.text[:300],flush=True))
        while time.time()-t0<float(os.environ.get('BOOT','240')):
            try: s=g.evaluate("({t:document.querySelector('.boot p')?.innerText.replace(/\\s+/g,' ')||'',on:[...document.querySelectorAll('.boot li.on')].map(e=>e.innerText),done:[...document.querySelectorAll('.boot li.done')].map(e=>e.innerText),state:document.getElementById('ui').dataset.state,fail:globalThis.__fail||''})")
            except Exception as x: print('    ',str(x)[:120],flush=True); break
            k=json.dumps(s)
            if k!=last: last=k; print(f'{time.time()-t0:6.1f} s  {s["t"]:26} running {" ".join(s["on"])} | done {" ".join(s["done"])} | {s["state"]} {s["fail"]}',flush=True)
            if s['done'] and not shot: shot=1; g.screenshot(path=OUT+'boot.png',timeout=120000)
            if s['state'] in('start','error'): break
            time.sleep(.5)
        if s['state']=='start': g.wait_for_timeout(1500); g.screenshot(path=OUT+'boot-start.png',timeout=300000); print(json.dumps(g.evaluate('__game.bootMs')))
        ok('parts begin and some are done',len(s['done'])>=3 or s['state']=='start',f'{len(got)} requests'); import re; F=re.findall(r"'([^']+)': \d",open(os.path.join(ROOT,'src/sizes.js')).read()); A_={f[7:] for f in got if f.startswith('assets/')}
        print('     listed but not asked for:',sorted(set(F)-A_) or 'nothing'); print('     asked for but not listed:',sorted(A_-set(F)) or 'nothing')
print('gatecheck:',f'{bad} failed' if bad else 'all passed'); sys.exit(bool(bad))
