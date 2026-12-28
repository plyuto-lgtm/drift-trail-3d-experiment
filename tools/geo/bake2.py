import numpy as np, subprocess, os
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
from scipy.spatial import cKDTree
D='/tmp/geo/';OUT='assets/geo/';L=8192.;n=2048
H=np.fromfile(D+'nat.f32',np.float32).reshape(n,n);R=np.load(D+'road.npz');F,I,ds=R['F'].astype(float),R['I'].astype(float),float(R['ds'])
q=(np.arange(n)+.5)*4;X,Z=np.meshgrid(q,q);T=np.c_[X.ravel(),Z.ravel()]
tree=cKDTree(np.mod(F[:,:2],L),boxsize=L);dd,ii=tree.query(T,distance_upper_bound=140,workers=2);m=np.isfinite(dd);i=ii[m]
W=lambda v:np.mod(v+L/2,L)-L/2
dx,dz=W(T[m,0]-F[i,0]),W(T[m,1]-F[i,1]);yaw=F[i,3];d=dx*np.cos(yaw)-dz*np.sin(yaw);sg=np.sign(d);r=(d>0).astype(int);a=np.maximum(np.abs(d),np.where(dd[m]>np.abs(d)+6,dd[m],0))
g=lambda k:I[i,k+r]*.001
w,N,cs,ext=g(0),g(4),g(6),I[i,8+r]*.01;tb=np.tan(F[i,6]);cr=.013*(1-np.minimum(1,np.abs(F[i,6])/.045))
sp=lambda x:.5*(x+np.sqrt(x*x+.09));e=np.minimum(a,w);y=-sg*e*tb-cr*(np.sqrt(e*e+.25)-.5);s0=np.clip(-sg*tb,-.05,.02)-.025;b=a-w;sh=y+s0*np.maximum(b,0)
yr=F[i,2];nat=H.ravel()[m]-yr
# conformed ground pushed a little behind the detailed corridor (cut 3 m further back, fill 2 m further in)
cut=sh+.1*np.maximum(0,b-1.3)+cs*sp(b-5.5)-.9*(b<6);fill=sh-.72*sp(b+.4)-.5
c=np.where(b<1.3,sh-1.1,np.minimum(np.maximum(nat,fill),cut))
bl=np.clip((a-45)/25,0,1);H2=H.copy().ravel();H2[m]=yr+c*(1-bl)+nat*bl;H2=H2.reshape(n,n).astype(np.float32)
dist=np.full(n*n,1e3);dist[m]=a;cov=np.zeros(n*n);cov[m]=np.clip(ext-a,0,60);dist=dist.reshape(n,n);cov=cov.reshape(n,n)
H2.tofile(D+'conf.f32')
subprocess.run('gcc -w -O3 -march=native -ffast-math -fopenmp maps.c -o /tmp/geo/maps -lm && /tmp/geo/maps /tmp/geo/conf.f32 /tmp/geo/sh.f32 /tmp/geo/svf.f32 /tmp/geo/shd.f32',shell=True,check=True)
S=np.fromfile(D+'sh.f32',np.float32).reshape(n,n);V=np.fromfile(D+'svf.f32',np.float32).reshape(n,n)
PW=np.maximum(.5,np.fromfile(D+'shd.f32',np.float32).reshape(n,n)*.0047);PW=np.minimum(gaussian_filter(PW,1.5,mode='wrap'),30)
half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8)
def hl(A,lo,hi,b=None): v=np.clip(np.round((A-lo)/(hi-lo)*65535),0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),b if b is not None else np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=60,method=4)
sv(hl(H2,-20,1720),'height.webp');sv(hl(half(S-PW),-340,1720),'shadow.webp');Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(half(PW)/32)*255),np.zeros((n//2,n//2),np.uint8)])).save(OUT+'aux.jpg',quality=90,subsampling=0);sv(np.dstack([u8(np.minimum(dist,63.7)*4),u8(cov*4),np.zeros((n,n),np.uint8)]),'roadmap.webp')
st=R['strip'][::2];sv(hl(st.T,-128,128),'strip.webp')
# ---- material masks
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def pnoise(k,seed,oct=4):
    rg=np.random.default_rng(seed);o=np.zeros((n,n));am=1;t=0
    for j in range(oct):
        kk=k*2**j;o+=am*zoom(rg.standard_normal((kk,kk)),n/kk,order=1 if kk>200 else 3,mode='grid-wrap',grid_mode=True);t+=am;am*=.55
    return o/t
B=gaussian_filter(H2,1.2,mode='wrap');gx=(np.roll(B,-1,1)-np.roll(B,1,1))/8;gz=(np.roll(B,-1,0)-np.roll(B,1,0))/8;sl=np.hypot(gx,gz)
curvS=gaussian_filter(H2,3,mode='wrap')-gaussian_filter(H2,9,mode='wrap')   # + ridge, - hollow
fl=np.log1p(np.fromfile(D+'flow.f32',np.float32).reshape(n,n));fl=gaussian_filter(fl,1,mode='wrap');flw=sst(np.percentile(fl,70),np.percentile(fl,98),fl)
tal=np.fromfile(D+'tal.f32',np.float32).reshape(n,n);tal=gaussian_filter(sst(.3,3,tal),1.2,mode='wrap')
n1,n2,n3=pnoise(24,1),pnoise(90,2),pnoise(9,3)
rock=sst(.55,.86,sl+.10*n1+.09*n2+.02*np.clip(curvS,-4,5)+.10*sst(500,1000,H2))
near=dist<30;rock=np.where(near,np.maximum(rock,sst(.8,1.3,sl)),rock)
scree=np.clip(tal*1.2+.55*sst(.42,.6,sl)*sst(420,800,H2+90*n1)+.35*sst(.4,1.2,n2-.3),0,1)*(1-rock)*(.35+.65*sst(150,600,H2))
grass=(1-rock)*(1-.8*scree)*(1-sst(560,860,H2+110*n1))*(1-.75*sst(.2,1.1,n2+.5*n1))*(1-.4*sst(.45,.75,sl))
tree=sst(18,40,H2)*(1-sst(400,620,H2+80*n1+60*n3))*(1-sst(.66,.95,sl))*sst(-.55,.35,.9*n3+.55*n1-.12*np.clip(curvS,-5,5)-.25*sst(.05,.2,.16-sl))*(1-.9*sst(.35,.8,rock))*(1-.75*sst(.4,.9,scree))
tree*=sst(9,17,dist)
asp=gz/np.maximum(sl,.05)  # + = falls towards -z?  gz>0: rises to +z, i.e. faces -z (sunny)
snow=sst(820,1180,H2+70*n1+50*n2-120*asp-90*np.clip(curvS,-3,3))*(1-sst(.95,1.45,sl+.12*n2))
wet=np.clip(.75*flw*sst(-.1,.6,-curvS/3+.4)+.5*sst(13,9,H2)*0+.35*sst(30,5,dist),0,1)
J=lambda c,nm:Image.fromarray(np.dstack([u8(x*255) for x in c])).save(OUT+nm,quality=86,subsampling=0,optimize=True)
J((rock,scree,grass),'maskA.jpg');J((tree,snow,wet),'maskB.jpg')
for f in sorted(os.listdir(OUT)): print(f,os.path.getsize(OUT+f)//1024,'KB',end='; ')
yy=F[:,2]+1.2;c=lambda v:(np.floor(v/4).astype(int))%n
print('\nroad lit by shadowH %.2f'%((S-PW)[c(F[:,1]),c(F[:,0])]+PW[c(F[:,1]),c(F[:,0])]<yy).mean(),'means rock %.2f scree %.2f grass %.2f forest %.2f snow %.2f'%tuple(x.mean() for x in (rock,scree,grass,tree,snow)))
# preview
lit=sst(-3,6,H2-S)[...,None];l=1/np.sqrt(gx*gx+gz*gz+1);ndl=np.clip((-gx*l)*.2054+l*.1564+(-gz*l)*-.9661,0,1)[...,None]
alb=np.array([.30,.27,.24])*rock[...,None]+np.array([.36,.33,.29])*scree[...,None]+np.array([.20,.19,.08])*grass[...,None]+np.array([.26,.21,.15])*np.clip(1-rock-scree-grass,0,1)[...,None]
alb=alb*(1-tree[...,None])+np.array([.05,.07,.035])*tree[...,None];alb=alb*(1-snow[...,None])+.85*snow[...,None];lake=(H2<10)[...,None]
rgb=alb*(ndl*lit*np.array([5,3.1,1.6])+np.array([.42,.55,.85])*V[...,None]*1.0);rgb=np.where(lake,[.55,.42,.40],rgb);rgb=rgb/(1+rgb)*1.25;rgb=np.clip(rgb,0,1)**(1/2.2)
rd=(dist<5)[...,None];rgb=np.where(rd,[1,.55,.2],rgb);Image.fromarray(u8(rgb*255)).save(D+'prev.png')
im=Image.open(D+'prev.png');o=Image.new('RGB',(1600,900));o.paste(im.resize((900,900),Image.LANCZOS),(0,0));o.paste(im.crop((1348,350,2048,1250)),(900,0));o.save(D+'pp.jpg',quality=88)
