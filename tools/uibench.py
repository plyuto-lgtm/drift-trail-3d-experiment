#!/usr/bin/env python3
"""Pictures of every state of the interface without the 3D game. uibench.py [out prefix] [folder with pictures of the game] [WxH,...] [state,...]; keys are real, so the menu is tested as well."""
import json,sys,threading,http.server,functools,os,glob
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); A=sys.argv[1:]+['']*4; OUT=A[0] or '/tmp/ui-'; BG=A[1]; SIZES=(A[2] or '1440x900,1280x700,860x530,390x844').split(','); INTER=os.environ.get('INTER')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*x):pass
    def end_headers(s):s.send_header('Cache-Control','no-store');super().end_headers()
    def translate_path(s,p): return os.path.join(BG,os.path.basename(p.split('?')[0])) if p.startswith('/bg/') else super().translate_path(p)
H.extensions_map={**H.extensions_map,'.js':'text/javascript'}
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
pic=lambda n:(lambda L:'/bg/'+os.path.basename(L[0]) if L else '')(sorted(glob.glob(f'{BG}/*{n}*')) if BG else [])
GOLD,BLUE,GATE,DARK=(pic(n) for n in ('dfa4fbaf','df57aee9','537fbd0d','3877d406'))
SAVE='{best:6120,last:5480}'; GO="press('ArrowUp')"
# state: (picture, address, what is stored, steps: js, or key:Name, or wait:ms)
S={'loading-start':(GOLD,'hold=1','null',[]),'loading-early':(GOLD,'hold=1&at=.3','null',[]),'loading-late':(GOLD,'hold=1&at=.88&ua=firefox','null',[]),'loading-over':(GOLD,'at=.9&ua=firefox','null',[]),
 'start':(GOLD,'',SAVE,[]),'start-first':(BLUE,'','null',[]),'start-map':(GOLD,'',SAVE,['key:m','wait:500']),'start-settings':(BLUE,'',SAVE,['key:ArrowDown','key:ArrowDown','key:ArrowDown','key:Enter','wait:400']),
 'hud-start':(GOLD,'','null',['key:ArrowUp','drive(420)','wait:700']),
 'hud-middle':(BLUE,'','null',['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:1240,time:6}});drive(6980,18,{drift:{active:false}})','wait:1500']),
 'hud-drift':(BLUE,'','null',['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:1240,time:6}});drive(6980,18,{drift:{active:false}});drive(7700,20);drive(7760,18,{drift:{active:true,points:486,combo:3,time:4,angle:.54}})','wait:900']),
 'hud-lost':(BLUE,'','null',['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:486,combo:3,time:4,angle:.54}})','wait:600','state.drift=0','wait:420']),
 'crash':(BLUE,'','null',['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:486,combo:3,time:4,angle:.54}})','wait:300','Object.assign(state,{recovering:.3,crashed:true});Object.assign(state.drift,{active:false,points:0})','wait:330']),
 'hud-end':(GATE,'','null',['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:4240,time:6}});drive(6980,18,{drift:{active:false}});drive(13707.65-430,20)','wait:1500']),
 'pause':(BLUE,'',SAVE,['key:ArrowUp','drive(6900,20);drive(6960,18,{drift:{active:true,points:1240,time:6}});drive(6980,18,{drift:{active:false}})','key:Escape','wait:500']),
 'handling':(GOLD,'',SAVE,['key:ArrowUp','drive(6900,20)','key:Escape','wait:100','key:ArrowDown','key:ArrowDown','key:ArrowDown','key:ArrowDown','key:Enter','wait:100','key:Enter','wait:400']),
 'hud-pick':(BLUE,'','null',['key:ArrowUp','drive(6900,20)',"ui.root.querySelector('[data-a=pick][data-k=s]').click()",'wait:500']),
 'map':(BLUE,'',SAVE,['key:ArrowUp','drive(5200,20)','key:m','wait:700']),
 'finish-count':(GATE,'',SAVE,['FINISH','wait:430']),
 'name':(GATE,'','null',['FINISH','wait:2300']),'name-again':(GATE,'',SAVE,['FINISH','wait:2300']),'finish':(GATE,'',SAVE,['FINISH','wait:2300','key:Enter','wait:700']),
 'finish-lap2':(BLUE,'','{best:9900,last:9100}',['FINISH','wait:1600','key:Enter','wait:100','key:ArrowDown','key:Enter','wait:300','drive(9000,25);drive(9060,18,{drift:{active:true,points:2210,time:6}});drive(9080,18,{drift:{active:false}});drive(13707.654+4,26)','wait:2300','key:Enter','wait:700']),
 'records':(BLUE,'',SAVE,['key:ArrowDown','key:ArrowDown','key:Enter','wait:900']),'records-far':(GOLD,'',SAVE,['key:ArrowDown','key:ArrowDown','key:Enter','wait:900']),'records-empty':(BLUE,'','null',['key:ArrowDown','key:ArrowDown','key:Enter','wait:900']),
 'finish-record':(GATE,'',SAVE,['FINISH','wait:2300','key:Enter','wait:700']),'finish-out':(GATE,'',SAVE,['FINISH','wait:2300']),
 'block-country':('','gate=country','null',[]),'block-touch':('','gate=touch','null',[]),'block-refused':('','gate=touch','null',['REFUSE']),'block-small':('','gate=small','null',[]),
 'error':(BLUE,'hold=1&at=.3','null',["ui.fail(new Error('nogpu'))",'wait:300'])}
# laps that are stored in the browser before the page opens
LAPS=[('Oleksandr','PT',12480,583),('Mira','JP',11935,601),('Wolfgang Maximilian','DE',11210,617),('Ґанна','UA',10640,596),('Łukasz','PL',9875,640),('J_P','US',9310,655),('Ines','BR',8890,662),('','NO',8240,671),('Søren','DK',7715,688),('Chloé','FR',7105,702),('Kim','KR',6560,731),('Tama','NZ',5980,749)]
rec=lambda T:[dict(id=f'lap{i}',name=n,c=c,score=s,time=t,drifts=9,t=1798000000000+i,build='b22') for i,(n,c,s,t) in enumerate(T)]
STORED={'name-again':dict(name='Oleksandr',last='',laps=[]),'finish-lap2':dict(name='Oleksandr',last='',laps=[]),'records':dict(name='Oleksandr',last='lap3',laps=rec(LAPS)),'records-far':dict(name='Kim',last='lap13',laps=rec([(n if i-4 else 'WWWWWWWWWWWW',c if i-6 else '',s*13//10,t) for i,(n,c,s,t) in enumerate(LAPS+[(n,c,s-6000,t+90) for n,c,s,t in LAPS[:6]])])),'finish-record':dict(name='Oleksandr',last='',laps=rec([LAPS[0],LAPS[7],*LAPS[10:]])),'finish-out':dict(name='Oleksandr',last='',laps=rec([(n,c,s+3000,t) for n,c,s,t in LAPS+LAPS[:8]]))}
FIN='let n=0;for(const [s,p] of [[1300,640],[2900,310],[4100,1548],[6500,220],[9400,880],[11800,522]]){drive(s,22);drive(s+70,19,{drift:{active:true,points:p,time:4}});drive(s+80,20,{drift:{active:false}})}drive(13500,23);drive(13707.654+3,39)'
want=A[3].split(',') if A[3] else list(S)
with sync_playwright() as p:
    b=p.chromium.connect_over_cdp(os.environ['CDP']) if os.environ.get('CDP') else p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'],ignore_default_args=['--enable-unsafe-swiftshader']) # no 3D here: it needs no place in the queue for the renderer
    for Z in SIZES:
        w,h=map(int,Z.split('x'))
        for n in want:
            bg,q,save,steps=S[n]; c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=float(os.environ.get("DPR",0)) or (2 if w<1000 else 1.5)); g=c.new_page(); g.on('console',lambda m:m.type in('error','warning') and 'ERR_' not in m.text and '404' not in m.text and print(f'{n} [{m.type}] {m.text}'[:400])); g.on('pageerror',lambda e:print(n,'[pageerror]',str(e)[:600]))
            INTER and g.route('**/inter-*-wght-normal.woff2',lambda r:r.fulfill(path=os.path.join(os.path.dirname(INTER),r.request.url.split('/')[-1]),headers={'Access-Control-Allow-Origin':'*'}))
            g.add_init_script(f"const v={save};v&&!sessionStorage.x&&localStorage.setItem('lastlight.v1',JSON.stringify(v));v||localStorage.clear();const r={json.dumps(STORED.get(n))};r&&!sessionStorage.x&&localStorage.setItem('lastlight.records.v1',JSON.stringify(r));sessionStorage.x=1")
            g.goto(f'http://127.0.0.1:{srv.server_port}/tools/uibench.html?{q}&bg={bg}'); g.wait_for_function('globalThis.ok'); g.wait_for_timeout(700)
            for t in steps:
                if t=='REFUSE': g.evaluate("()=>{navigator.clipboard.writeText=()=>Promise.reject();document.execCommand=()=>false;document.querySelector('#gate button').click()}"); g.wait_for_timeout(200)
                elif t=='FINISH': g.keyboard.press('ArrowUp'); g.evaluate(FIN)
                elif t.startswith('key:'): g.keyboard.press(t[4:]); g.wait_for_timeout(60)
                elif t.startswith('wait:'): g.wait_for_timeout(int(t[5:]))
                elif t=='state.drift=0': g.evaluate("()=>{Object.assign(game.state.drift,{active:false,points:0});frames(2)}")
                else: g.evaluate(t if t.startswith('ui.') else '()=>{'+t+';frames(6)}')
            g.screenshot(path=f'{OUT}{n}-{Z}.png'); c.close()
        print(Z,'done',flush=True)
    b.close() if not os.environ.get('CDP') else None
