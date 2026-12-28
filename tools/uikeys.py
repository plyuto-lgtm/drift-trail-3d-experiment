# The finish and the picture panel with real keys and mouse. python3 tools/uikeys.py
import http.server,threading,json,os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright

class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Q); threading.Thread(target=srv.serve_forever,daemon=True).start()
FIN=[l for l in open(ROOT+'/tools/uibench.py') if l.startswith('FIN=')][0].split("'",1)[1].rsplit("'",1)[0]
bad=0
def ok(n,v,x=''):
    global bad; bad+=not v; print('ok ' if v else 'BAD',n,'' if v else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    def page(stored=None,hold=False):
        c=b.new_context(viewport=dict(width=1280,height=800)); g=c.new_page(); g.on('pageerror',lambda e:ok('no error',False,str(e)))
        if stored: g.add_init_script("sessionStorage.x||localStorage.setItem('lastlight.records.v1',%s);sessionStorage.x=1"%json.dumps(json.dumps(stored)))
        g.goto(f'http://127.0.0.1:{srv.server_port}/tools/uibench.html?'); g.wait_for_function('globalThis.ok'); g.wait_for_timeout(500)
        if hold: g.keyboard.down('ArrowUp')
        else: g.keyboard.press('ArrowUp')
        g.evaluate(FIN if FIN.startswith('()') else '()=>{'+FIN+';frames(6)}'); return g
    P=lambda g:g.evaluate("document.querySelector('#ui').dataset.page"); F=lambda g:g.evaluate("document.activeElement.tagName+(document.activeElement.dataset.a||'')"); S=lambda g:g.evaluate("JSON.parse(localStorage.getItem('lastlight.records.v1'))"); V=lambda g:g.evaluate("document.querySelector('.who input').value")
    g=page(hold=True); ok('the name is asked',P(g)=='name' and F(g)=='INPUT',P(g)+F(g)); g.keyboard.press('Enter'); ok('Enter within the first moment does nothing',P(g)=='name'); g.wait_for_timeout(1000); g.keyboard.up('ArrowUp')
    g.keyboard.type('Oleksandr c m'); ok('letters are written, no shortcuts',P(g)=='name' and V(g)=='Oleksandr c ',V(g)); g.keyboard.press('Enter'); g.wait_for_timeout(100)
    s=S(g); ok('stored on the lap',s['name']=='Oleksandr c' and s['laps'][0]['name']=='Oleksandr c',str(s)); ok('then the result, Drive again marked',P(g)=='finish' and F(g)=='BUTTONrestart',P(g)+F(g))
    g.keyboard.press('ArrowUp'); ok('the name is not in the list any more',F(g)=='BUTTONon',F(g)); g.keyboard.press('Enter'); g.wait_for_timeout(100); ok('keep driving',g.evaluate("document.querySelector('#ui').dataset.state")=='drive')
    g=page(dict(name='Kim',last='',laps=[])); g.wait_for_timeout(1000); ok('the last name stands there',V(g)=='Kim'); g.keyboard.press('Enter'); ok('one Enter keeps it',P(g)=='finish' and S(g)['laps'][0]['name']=='Kim')
    g=page(dict(name='Kim',last='',laps=[])); g.wait_for_timeout(1000); g.keyboard.type('Zoë'); ok('typing replaces it',V(g)=='Zoë',V(g)); g.click('[data-a=named]'); ok('Save by mouse',P(g)=='finish' and S(g)['laps'][0]['name']=='Zoë',P(g))
    g=page(); g.wait_for_timeout(1000); g.keyboard.type('A'); g.keyboard.press('ArrowDown'); ok('down goes to Save',F(g)=='BUTTONnamed',F(g)); g.keyboard.type('b'); ok('a letter goes back into the name',V(g)=='Ab' and F(g)=='INPUT',V(g)+F(g)); g.mouse.move(60,640); g.mouse.move(70,700); ok('the mouse does not take the name away',F(g)=='INPUT'); g.mouse.click(700,300); ok('nor a click beside it',F(g)=='INPUT',F(g)); g.keyboard.press('Escape'); ok('Escape goes on, the name is kept',P(g)=='finish' and S(g)['name']=='Ab')
    g=page(); g.wait_for_timeout(1000); g.evaluate('document.activeElement.blur()'); g.keyboard.type('Q'); ok('focus lost: a letter still goes into the name',V(g)=='Q'); g.evaluate('document.activeElement.blur()'); g.keyboard.press('Enter'); ok('focus lost: Enter saves',P(g)=='finish' and S(g)['name']=='Q',P(g)); g.evaluate('document.activeElement.blur()'); g.keyboard.press('Enter'); g.wait_for_timeout(100); ok('focus lost: Enter drives again',g.evaluate("document.querySelector('#ui').dataset.state")=='drive')
    g=page(); g.wait_for_timeout(1000); g.keyboard.press('Enter'); ok('no name is fine',P(g)=='finish' and S(g)['laps'][0]['name']=='')
    g.click('.rows.finish [data-a=restart]'); g.wait_for_timeout(100); ok('drive again',g.evaluate("document.querySelector('#ui').dataset.state")=='drive')
    # Handling lives in the settings: Back and Esc lead there first, with its row marked
    c=b.new_context(viewport=dict(width=1280,height=800)); g=c.new_page(); g.on('pageerror',lambda e:ok('no error',False,str(e))); g.add_init_script("localStorage.setItem('lastlight.v1','{\"base\":3,\"tune\":{\"con\":1.5}}')"); g.goto(f'http://127.0.0.1:{srv.server_port}/tools/uibench.html?'); g.wait_for_function('globalThis.ok'); g.wait_for_timeout(400)
    for page,downs in (('start',3),('pause',4)):
        if page=='pause': g.click('.rows.start [data-a=drive]'); g.wait_for_timeout(100); g.keyboard.press('Escape'); g.wait_for_timeout(450)
        ok(page+': no Handling there',P(g)==page and not g.query_selector(f'.rows.{page} [data-a=aids]')); [g.keyboard.press('ArrowDown') for _ in range(downs)]; ok(page+': Settings is the last row',F(g)=='BUTTONset',F(g)); g.keyboard.press('Enter'); ok('settings, Handling first',P(g)=='set' and F(g)=='BUTTONaids',P(g)+F(g))
        ok('its mode stands beside it',g.inner_text('.rows.set [data-a=aids] span')=='Natural'); g.keyboard.press('Enter'); ok('handling',P(g)=='aids'); g.keyboard.press('Escape'); ok('Esc: back to the settings',P(g)=='set' and F(g)=='BUTTONaids',P(g)+F(g)); g.keyboard.press('Enter'); g.click('.rows.aids [data-a=back]'); ok('Back as well',P(g)=='set',P(g)); g.keyboard.press('Escape'); ok('then home',P(g)==page and F(g)=='BUTTONset',P(g)+F(g))
    g.keyboard.press('Escape'); g.wait_for_timeout(450); g.evaluate("()=>{globalThis.got=[];addEventListener('keydown',e=>got.push(e.code))}"); q=lambda:g.evaluate("[document.querySelector('.pick b').textContent,ui.save.quality,ui.save.aa].join()"); up=lambda:g.evaluate("document.querySelectorAll('.pick.open').length")
    ok('auto is where everybody starts',q()=='Auto,auto,auto',q()); g.click('[data-a=pick][data-k=q]'); ok('the list opens',up()==1); g.keyboard.press('ArrowUp'); ok('the car keeps the keyboard',g.evaluate("got.join()")=='ArrowUp' and not F(g).startswith('BUTTON'),F(g)); g.click('.pick li [data-k=high]'); ok('quality chosen, list shut',q()=='High,high,auto' and up()==0,q())
    g.click('[data-a=pick][data-k=q]'); g.click('[data-a=pick][data-k=s]'); ok('one list at a time',up()==1); g.click('.pick li [data-k="4x"]'); ok('anti-aliasing',q()=='High,high,4x',q()); g.click('[data-a=pick][data-k=s]'); g.keyboard.press('Escape'); ok('Esc shuts the list, no pause',up()==0 and P(g)!='pause' or not g.evaluate("ui.root.classList.contains('dim')")); g.click('[data-a=pick][data-k=s]'); g.mouse.click(700,500); ok('so does a click beside it',up()==0)
    c=b.new_context(viewport=dict(width=1280,height=800)); w=c.new_page(); w.goto(f'http://127.0.0.1:{srv.server_port}/tools/uibench.html?'); w.wait_for_function('globalThis.ok'); w.wait_for_timeout(500); w.keyboard.press('s'); one=F(w); w.keyboard.press('s'); two=F(w); w.keyboard.press('w'); ok('S and W go through the list',one!=two and F(w)==one,one+two+F(w)); w.keyboard.press('w'); w.wait_for_timeout(50); w.keyboard.press('w'); w.wait_for_timeout(100); ok('W drives off',w.evaluate("document.querySelector('#ui').dataset.state")=='drive')
    ok('no picture settings',g.evaluate("!document.querySelector('.tune,[data-a=look]') && !('tune' in ui.save)")); b.close()
print('bad',bad); raise SystemExit(bool(bad))
