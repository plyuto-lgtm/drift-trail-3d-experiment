"""shot.py with extra LL_OPTS: vshot.py '<json opts>' <shot.py args>. {"veg":"lineup","noroad":1} shows all plant types on the flat fallback road."""
import sys,json,os
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));x=json.loads(sys.argv.pop(1));s=open(R+'/tools/shot.py').read().replace('dict(manual=True','dict(**%r,manual=True'%x).replace("os.path.dirname(os.path.dirname(os.path.abspath(__file__)))",repr(R))
if x.get('noroad'):s=s.replace("g.add_init_script(","g.route('**/src/road.js',lambda r:r.abort());g.route('**/assets/geo/*',lambda r:r.abort());g.add_init_script(",1)
# {"more":[state,...]}: further stills in the same session, all stacked into the output picture
s=s.replace("print(f'ok {A.out}","import io;from PIL import Image as I;im=[I.open(A.out).convert('RGB')]\n        for q in x.get('more',[]):\n            q={'frames':A.frames,'d':1.7,**q};im.append(I.open(io.BytesIO(base64.b64decode(g.evaluate(J,q)))).convert('RGB'))\n        w=I.new('RGB',(A.w,A.h*len(im)));[w.paste(k,(0,A.h*n)) for n,k in enumerate(im)];w.save(A.out);print(f'ok {A.out}")
i=s.index("'async o=>");j=s.index(",st)",i);s=s[:i]+'J'+s[j:];s="J='async o=>{const b=await __game.still(o);const u=new Uint8Array(await b.arrayBuffer());let s=\"\";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}'\n"+s
exec(compile(s,'shot','exec'),{'x':x,'__name__':'shot'})
