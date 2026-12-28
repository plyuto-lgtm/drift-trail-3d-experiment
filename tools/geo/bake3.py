# ROUND 3 bake: nat.f32 (reshape.c) -> height, shadowH, aux, masks in assets/geo. Ground, masks and sun near the road stay as shipped; route.js, strip.webp and roadmap.webp are never written.
# needs /tmp/geo/{ship,dist,nat,sed,flow,lith}.f32 and the first shipped set in /tmp/geo/orig_assets.  python3 bake3.py [--put]
import numpy as np, subprocess, sys, os
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, maximum_filter
D='/tmp/geo/';O=D+'orig_assets/';OUT='assets/geo/' if '--put' in sys.argv else D+'w/';n=2048;HERE=os.path.dirname(os.path.abspath(__file__))
rd=lambda f:np.fromfile(D+f,np.float32).reshape(n,n)
H=rd('nat.f32');dist=rd('dist.f32');ship=rd('ship.f32');sed=rd('sed.f32');flow=rd('flow.f32');lith=rd('lith.f32')
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8)
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
def hl(A,lo,hi): v=np.clip(np.round((A-lo)/(hi-lo)*65535),0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=80,method=5)
old=np.asarray(Image.open(O+'height.webp').convert('RGB'));q=hl(H,-20,1720);keep=dist<=122;q[keep]=old[keep];H=(-20+(q[...,0].astype(np.float32)*256+q[...,1])*1740/65535).astype(np.float32);H.tofile(D+'conf.f32');sv(q,'height.webp')
G=lambda a,s:gaussian_filter(a,s,mode='wrap')
if '--masks' not in sys.argv:
    subprocess.run(f'gcc -w -O3 -march=native -ffast-math -fopenmp {HERE}/maps.c -o {D}maps -lm && {D}maps {D}conf.f32 {D}sh.f32 {D}svf.f32 {D}shd.f32',shell=True,check=True)
    S=rd('sh.f32');V=rd('svf.f32');PW=np.maximum(.5,rd('shd.f32')*.0047);PW=np.minimum(G(PW,1.5),30)
    s1=half(S-PW);p1=half(PW);sv(hl(s1,-340,1720),'shadow.webp');Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(p1/32)*255),np.zeros((n//2,n//2),np.uint8)])).save(OUT+'aux.jpg',quality=90,subsampling=0)
    from scipy.ndimage import map_coordinates
    F=np.fromfile(D+'route.f32',np.float32).reshape(-1,7);sm=lambda A:map_coordinates(A,[F[:,1]/8-.5,F[:,0]/8-.5],order=1,mode='grid-wrap');h,p=sm(s1),np.maximum(sm(p1),.5);t=np.clip((F[:,2]+1.2-h+p)/(2*p),0,1);v=t*t*(3-2*t);v0=np.load(D+'lit0.npy')
    print('road in sun: was %.4f now %.4f; lost %.4f gained %.4f'%((v0>.5).mean(),(v>.5).mean(),((v0>.5)&(v<=.5)).mean(),((v0<=.5)&(v>.5)).mean()));np.save(D+'lit1.npy',v)
def pnoise(k,seed,oct=4):
    rg=np.random.default_rng(seed);o=np.zeros((n,n));am=1;t=0
    for j in range(oct):
        kk=k*2**j;o+=am*zoom(rg.standard_normal((kk,kk)),n/kk,order=1 if kk>200 else 3,mode='grid-wrap',grid_mode=True);t+=am;am*=.6
    return o/t
def slope(s): B=G(H,s);gx=(np.roll(B,-1,1)-np.roll(B,1,1))/8;gz=(np.roll(B,-1,0)-np.roll(B,1,0))/8;return gx,gz,np.hypot(gx,gz)
gx,gz,sl=slope(.8);bx,bz,sb=slope(5)
c1=(G(H,1.2)-G(H,5))/3.;c2=(G(H,4)-G(H,18))/9.          # + rib, - hollow; small and middle scale
A2=2.**flow;n1,n2,n3,n4=pnoise(24,1),pnoise(90,2),pnoise(9,3),pnoise(260,5,3)
# rock where the ground is too steep to hold soil: walls, bands, ribs
rock=sst(.79,1.05,sl+.10*n1+.07*n2+.16*lith+.05*np.clip(c1,-1,2)+.22*sst(560,1100,H)-.30*sst(620,250,H)-.22*sst(.4,2.5,sed))
# loose rubble: aprons under walls, couloir beds, high stony ground
up=G(maximum_filter(rock*sst(250,600,H),9,mode='wrap'),3)
scree=np.clip(sst(.5,2.6,G(sed,1.)+.5*n2)*sst(150,430,H)+.8*sst(.35,.9,-c1+.25*n4)*sst(.52,.75,sl)*sst(420,750,H)+.65*sst(700,1000,H+130*n1+60*n2)*sst(-.8,.6,n2)+.35*up*sst(.3,1.1,n2),0,1)*(1-rock)
# larch and spruce: closed belt up to a ragged line that climbs on ribs and is cut by gullies, rubble and avalanche tracks
track=sst(4.2,5.4,np.log10(np.maximum(A2,1)))*sst(.30,.55,sb)*sst(.1,.8,-c2+.2)*sst(180,420,H)
line=545+95*n1+70*n3+45*n2+55*np.clip(c2,-1,1.2)-70*np.clip(-bx/np.maximum(sb,.1)*-1,-1,1)*0
tree=sst(18,40,H)*(1-sst(-70,60,H-line))*(1-sst(.95,1.20,sl))*sst(-.75,.10,.85*n3+.55*n1+.35*n2-.10*np.clip(c2,-2,2)+.25*sst(.15,.45,sb)-.22)*(1-.95*sst(.35,.7,rock))*(1-.85*sst(.35,.75,scree))*(1-.9*track)
isl=sst(.75,1.35,n4+.5*n2+.35*np.clip(c2,-1,1))*(1-sst(40,190,H-line))*sst(-70,20,H-line)*(1-rock)*(1-sst(.5,.9,scree));tree=np.maximum(tree,.75*isl)  # groups of trees above the closed forest
grass=(1-rock)*(1-.9*scree)*(1-sst(720,980,H+120*n1+50*n2))*(1-.55*sst(.3,1.2,n2+.5*n1))*(1-.35*sst(.6,.85,sl))
# thin new snow: starts high, more on the north (+x) and lee (+z) sides, kept by hollows and ledges, blown off ribs, none on walls
asp=(-gx*.8-gz*.55)/np.maximum(sl,.15)
pot=H+105*np.clip(asp,-1,1)-150*np.clip(c1,-1.2,1.2)-75*np.clip(c2,-1,1.4)+75*n1+50*n2+35*n4
snow=sst(905,1190,pot)*(1-sst(.80,1.12,sl+.10*n4-.10*np.clip(-c1,0,1)))
snow=np.maximum(snow,.9*sst(800,960,pot)*sst(.25,.9,-c1+.1*n4)*(1-sst(.95,1.25,sl)))
wet=np.clip(.8*sst(3.3,5.2,np.log10(np.maximum(A2,1)))*sst(-.2,.7,-c1+.1)+.3*sst(12.5,9,H)+.35*sst(30,5,dist),0,1)
J=lambda c,nm:Image.fromarray(np.dstack([u8(x*255) for x in c])).save(OUT+nm,quality=86,subsampling=0,optimize=True)
w=(1-sst(95,230,dist))[...,None];M=[]
for c,nm in(((rock,scree,grass),'maskA.jpg'),((tree,snow,wet),'maskB.jpg')):
    a=np.dstack(c)*255;b=np.asarray(Image.open(O+nm).convert('RGB')).astype(float);a=a*(1-w)+b*w;im=u8(a);M.append(im);Image.fromarray(im).save(OUT+nm,quality=86,subsampling=0,optimize=True);im.tofile(D+'w/'+nm[:5]+'.raw')
ob=np.asarray(Image.open(O+'maskB.jpg').convert('RGB'))[...,0]/255.;nr=dist<600
print('means rock %.2f scree %.2f grass %.2f forest %.2f snow %.3f; forest within 600 m: was %.3f now %.3f'%(rock.mean(),scree.mean(),grass.mean(),tree.mean(),snow.mean(),ob[nr].mean(),(M[1][...,0]/255.)[nr].mean()))
print({f:os.path.getsize(OUT+f)//1024 for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg') if os.path.exists(OUT+f)})
