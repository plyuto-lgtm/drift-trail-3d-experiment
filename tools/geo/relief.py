"""The second scale of the land (8 to 60 m), after loop.py and in place of its round crags: relief.c grows beds, ribs, gullies and fans of rubble into the height map, the masks follow the new ground.
Everything nearer than 72 m to the road stays as it is, so route.js, strip.webp and roadmap.webp need not be made again; shadow.webp and aux.jpg (sky visibility) are made here.
After it, on top of the finished maps: green.py (mountains above 480 to 2780 m).
usage: relief.py [folder for the raw fields, 700 MB]   (loop.py is run up to its masks to get the land without crags; way.txt of the road is taken from /tmp/loop if it is there)"""
import numpy as np,subprocess,sys,os,re,shutil
from PIL import Image
from scipy.ndimage import gaussian_filter as gf,map_coordinates
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));T=R+'/tools/geo/';OUT=R+'/assets/geo/';D=(sys.argv[1] if len(sys.argv)>1 else '/tmp/relief').rstrip('/')+'/';n=2048;os.makedirs(D,exist_ok=True)
if not os.path.exists(D+'W.f32'): # the land before the crags, distances, noises, kinds of country
    s=open(T+'loop.py').read();s=re.sub(r"D='/tmp/loop/'","D=%r"%D,s,count=1).replace("R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))","R=%r"%R,1).replace("os.path.dirname(os.path.abspath(__file__))+'/smooth.py'","R+'/tools/geo/smooth.py'")
    s=s.replace("rg=np.random.default_rng(77)","H_nocr=H.copy();rg=np.random.default_rng(77)",1);i=s.index("\nB1[...,0]*=sst(9,17,dist)\n")+len("\nB1[...,0]*=sst(9,17,dist)\n")
    s=s[:i]+"for k_,v_ in dict(H0=H_nocr,dR=dR,n1=n1,n2=n2,n3=n3,moor=moor,ow=ow,dist=dist,A1=A1,B1=B1,W=np.dstack([W_[k] for k in('moor','stone','snow','green','meadow','spruce','gold','birch','dead','snowwood')])).items(): v_.astype(np.float32).tofile(D+k_+'.f32')\n"
    if os.path.exists('/tmp/loop/way.txt') and not os.path.exists(D+'way.txt'): shutil.copy('/tmp/loop/way.txt',D+'way.txt')
    open(D+'fields.py','w').write(s);subprocess.check_call([sys.executable,D+'fields.py'])
subprocess.check_call(f'gcc -w -O3 -march=native -ffast-math -o {D}relief {T}relief.c -lm && {D}relief {D[:-1]} 9000000',shell=True)
rd=lambda f,k=1:np.fromfile(D+f+'.f32','<f4').reshape((n,n) if k==1 else (n,n,k))
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)).astype(np.float32);g=lambda a,s:gf(a,s,mode='wrap')
H=rd('Hn');dep,fl,hd,rp=[rd(k) for k in('dep','flow','hard','rp')];n1,n2,n3,dist,moor,ow=[rd(k) for k in('n1','n2','n3','dist','moor','ow')];W=rd('W',10);A=rd('A1',3).copy();B=rd('B1',3).copy()
def sl_(a): gx=(np.roll(a,-1,1)-np.roll(a,1,1))/8;gz=(np.roll(a,-1,0)-np.roll(a,1,0))/8;return np.hypot(gx,gz),gx,gz
sl,gx,gz=sl_(g(H,.6));sb,bx,bz=sl_(g(H,4));rise=sl-sb;hol=g(H,5)-H;hol2=g(H,2.2)-H;fp=fl-g(fl,5);run=sst(.5,2.2,fp)*sst(2.5,5.5,fl)*sst(.18,.4,sb);fan=sst(.10,.9,g(dep,.6))
nl=(-gx*.2054+.1564+gz*.9661)/np.sqrt(1+sl*sl);shade=1-sst(-.10,.12,nl)
far=sst(72,130,dist) # the relief is new only out there
def supply(rk): # what breaks off above lies below: followed downhill for 25 cells
    s=rk*sst(12,20,dist);rk=s.copy();l=np.maximum(np.hypot(bx,bz),.04);ux,uz=(bx/l),(bz/l);Z,X=np.mgrid[0:n,0:n].astype(np.float32)
    for i in range(24): s=np.maximum(rk,.955*map_coordinates(s,[(Z+uz*1.1)%n,(X+ux*1.1)%n],order=1,mode='grid-wrap'))
    return s
hk=(hd-.45)*rp
zone=np.clip(W[...,0]+W[...,1]+W[...,2]+W[...,3]+W[...,4],0,1)
rkm=np.maximum(sst(.60,.88,sl+.32*hk+.05*n2),.95*rp*sst(.50,.72,hd)*sst(.34,.56,sl)*sst(-.25,.25,n1+.6*n2+.4*rise*4)*far)
rkg=np.maximum(sst(.66,.94,sl+.26*hk+.05*n2),.85*rp*sst(.60,.80,hd)*sst(.42,.62,sl)*sst(.0,.5,n1+.6*n2)*far)
rks=np.maximum(sst(.47,.74,sl+.34*hk+.06*n1),.95*rp*sst(.45,.68,hd)*sst(.28,.50,sl)*far)
def op(rk,base,gr,k):
    s=supply(rk);sc=np.clip(base+k*s*np.clip(.75*run+.45*fan+.55*sst(.15,1.2,hol)*sst(.2,.42,sb),0,1),0,1)*(1-rk);return np.dstack([rk,sc,(1-rk)*np.clip(gr*(1-.55*sc),0,1)])
mix=lambda P,Q,w:P*(1-w[...,None])+Q*w[...,None]
# mountains further out: rock keeps its place, but only its steep steps are bare; rubble and grass lie on the treads
k=1.5*rise+.45*hk+.10*n2;r0=A[...,0];r1=sst(-.13,.13,k+.55*(r0-.72)+.30*(sst(.7,1.15,sb)-.35))*sst(.05,.25,r0+.5*sst(.66,.95,sl));tr=np.clip(r0-r1,0,1);A2=np.dstack([r1,np.clip(np.maximum(A[...,1],tr*(.45+.5*fan)+.6*run*sst(.15,.6,supply(r1)))*(1-r1),0,1),np.clip(A[...,2]+tr*.35*(1-fan),0,1)*(1-r1)])
A=mix(A,A2,far)
patch=sst(-.5,.6,n1+.5*n3)
A=mix(A,op(rkm,.03,1.05-.35*sst(.5,1.3,n2),.75),W[...,0]);A=mix(A,op(rkg,.0,1.05-.25*sst(.6,1.3,n2),.70),W[...,3])
A=mix(A,op(rks,.20+.42*patch,.66-.62*sst(-.4,.7,n1+.4*n2),.75),W[...,1]);A=mix(A,op(np.maximum(rkm,.8*rks),.08,.8,.8),W[...,2])
wm=W[...,4];A=mix(A,np.dstack([np.maximum(sst(.75,1.1,sl),A[...,0]*.6),.14*sst(.7,1.4,n1),.95+0*sl]),wm);A=mix(A,np.dstack([sst(.75,1.1,sl),.18*sst(.7,1.4,n1),.95+0*sl]),ow)
# snow: whole fields with borders that follow the ground, rests in the shaded hollows of the stone field
ws=np.clip(W[...,2]+W[...,9],0,1);old=B[...,1];soft=np.clip(ws*(.98+.20*n1+.16*n2-.35*sst(1.0,1.5,sl)),0,1)
rel=.55*sst(-.6,1.6,hol)-.5*sst(.45,.95,sl)+.30*shade-.18+.10*n2;s1=np.where(ws>.97,soft,sst(.30,.74,ws*1.05+rel*4*np.clip(ws*(1-ws),0,.25)*1.6)*np.clip(1.02-.35*sst(1.0,1.5,sl),0,1))
rest=.9*sst(.8,2.4,hol+.5*hol2)*shade*sst(400,470,H+22*n1)*sst(-.2,.5,n1+n3)*np.clip(W[...,1]+.5*W[...,2],0,1)*sst(110,170,dist)
base=np.where(soft>=old-1e-3,s1,np.maximum(old,s1));B[...,1]=np.clip(np.maximum(base,rest),0,1)
mt=sst(.04,.20,B[...,1])*(soft<old-1e-3);B[...,1]=np.clip(B[...,1]+mt*(.36*sst(-1.5,1.5,hol)-.18-.28*sst(.10,.40,rise))*far,0,1)*sst(.015,.06,B[...,1])
# water: runs down the new gullies
g(H,.7).astype('<f4').tofile(D+'hs.f32');subprocess.check_call('gcc -O3 -march=native -ffast-math -w -o '+D+'flow '+T+'flow.c -lm && '+D+'flow '+D+'hs.f32 '+D+'acc.f32',shell=True)
a=rd('acc');r=g(sst(3.8,8.0,a)*sst(.35,1.9,a-g(a,3.5)),.5)*1.25*sst(11.6,13.,H)*sst(5,14,dist);bw=np.minimum(B[...,2],.62);B[...,2]=np.clip(bw*(1-np.clip(r,0,1))+np.clip(r,0,1),0,1)
A.astype('<f4').tofile(D+'An.f32');B.astype('<f4').tofile(D+'Bn.f32');print('rock %.3f scree %.3f grass %.3f snow %.3f'%(A[...,0].mean(),A[...,1].mean(),A[...,2].mean(),B[...,1].mean()))
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8);half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
def hl(A,lo,hi,q=1): v=np.clip(np.round((A-lo)/(hi-lo)*65535/q)*q,0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=70,method=5)
H=rd('Hn');dist=rd('dist')
if not os.path.exists(D+'maps'): subprocess.check_call(f'gcc -w -O3 -march=native -ffast-math -I{T[:-1]} -o {D}maps {T[:-1]}/maps.c -lm',shell=True)
subprocess.check_call(f'{D}maps {D}Hn.f32 {D}sh.f32 {D}svf.f32 {D}shd.f32',shell=True)
a,b,c=hl(H,-20,1720),hl(H,-20,1720,2),hl(H,-20,1720,4);far=dist>150;sl=np.hypot(*np.gradient(gf(H,1.5,mode='wrap'),4.));q=np.where((far&(sl>.45))[...,None],c,np.where((dist>75)[...,None],b,a));sv(q,'height.webp') # 2.7 cm by the road, 5 beyond, 11 on steep far ground
Sh,V=rd('sh'),rd('svf');PW=np.minimum(gf(np.maximum(.5,rd('shd')*.0047),1.5,mode='wrap'),30);sv(hl(half(Sh-PW),-340,1720),'shadow.webp')
old=np.asarray(Image.open(OUT+'aux.jpg').convert('RGB')).astype(float);Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(half(PW)/32)*255),u8(old[...,2])])).save(OUT+'aux.jpg',quality=92,subsampling=0)
for M,nm,lim in((rd("An",3),"maskA.jpg",2240000),(rd('Bn',3),'maskB.jpg',2259125)):
    for ql in range(90,60,-1):
        Image.fromarray(u8(M*255)).save(OUT+nm,quality=ql,subsampling=0,optimize=True)
        if os.path.getsize(OUT+nm)<=lim: print(nm,'quality',ql);break
print({f:os.path.getsize(OUT+f)//1024 for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg')},'KB')
