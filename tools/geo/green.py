"""The mountains above the green highland and the first moor, 480 to 2780 m along the road: laid over the finished maps (loop.py, relief.py and whatever other step came after them), so run it last and only once.
Great forms from a few points (KN, AB), then water cuts gullies, frost throws down the rubble and beds of old lava stand out as steps (green.c); masks, streams and snow follow the new ground.
Nothing nearer than 66 m to the road changes, nor anything outside those stretches, so roadmap.webp, strip.webp and route.js stay. Rewrites height.webp, shadow.webp, aux.jpg, maskA.jpg, maskB.jpg.
usage: green.py [git revision whose maps are the start; without it the files as they lie in assets/geo]"""
import numpy as np,subprocess,sys,os,io,re,base64
from PIL import Image
from scipy.ndimage import gaussian_filter as gf,zoom,distance_transform_edt as edt,map_coordinates
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));T_=R+'/tools/geo/';OUT=R+'/assets/geo/';DIR='/tmp/green/';os.makedirs(DIR,exist_ok=True);n=2048;L=8192.
rev=sys.argv[1] if len(sys.argv)>1 else '';raw=lambda f:subprocess.check_output(['git','-C',R,'show',rev+':assets/geo/'+f]) if rev else open(OUT+f,'rb').read();old={f:np.asarray(Image.open(io.BytesIO(raw(f))).convert('RGB')) for f in('height.webp','aux.jpg','maskA.jpg','maskB.jpg')}
o=old['height.webp'].astype(np.float32);H=-20+(o[...,0]*256+o[...,1])*1740/65535;F=np.frombuffer(base64.b64decode(re.search(r'F="([^"]+)"',open(OUT+'route.js').read()).group(1)),np.float32).reshape(-1,7);LEN=float(re.search(r'LEN=([0-9.]+)',open(OUT+'route.js').read()).group(1))
c_=(np.arange(n)+.5)*4;X_,Z_=np.meshgrid(c_,c_);d_,i_=cKDTree(np.mod(F[:,:2],L),boxsize=L).query(np.c_[X_.ravel(),Z_.ravel()],workers=2);dist=d_.reshape(n,n);near=(i_*LEN/len(F)).reshape(n,n)
X0,Z0,W,D=950,300,580,440;S1=2780 # window in cells of 4 m, end of the stretch
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
cut=(slice(Z0,Z0+D),slice(X0,X0+W));h=H[cut].astype(float);nr,ds=near[cut],dist[cut]
own=(nr>=480)&(nr<S1);w=sst(0,110,edt(own)*4)*sst(66,112,ds);e=np.minimum.reduce([*np.meshgrid(np.arange(W),np.arange(D))]+[W-1-np.arange(W)[None,:]+0*h,D-1-np.arange(D)[:,None]+0*h]);w=w*sst(2,30,e)
xx,zz=np.meshgrid((np.arange(W)+X0+.5)*4,(np.arange(D)+Z0+.5)*4)
KN=np.array([ # x z change in m: long lines, then a break, a shoulder, one crag. First mountain: two unequal tops on a long ridge; second: steep to the east, a long back to the west
 (4440,2280,0),(4500,2100,12),(4560,1980,4),(4640,1910,16),(4760,1850,-18),(4840,1740,-4),(4905,1640,12),(4960,1585,40),(5010,1572,30),(5052,1606,22),(5085,1650,-22),(5135,1690,-54),(5172,1712,-18),(5205,1742,18),(5240,1770,44),(5272,1796,70),(5296,1812,64),(5316,1842,30),(5335,1880,-6),(5345,1910,-24),(5245,1815,48),(5225,1850,26),
 (5120,1790,-38),(5090,1900,-24),(5078,1975,-9),(4940,1790,14),(4908,1930,13),(5212,1905,20),(5200,1985,9),(4830,1905,-22),(4850,1990,-8),(4745,2040,12),(5300,1960,-6),
 (4950,1350,0),(5150,1400,0),(5400,1500,0),(5520,1720,0),(5900,1900,0),(5930,2080,0),(5880,2250,0),(5820,2400,0),(5950,2300,0),(5740,1880,30),(4700,1500,0),(4300,1900,0),(4200,2400,0),(4000,2600,0)]+[(x,z,0) for x,z in zip(xx[(ds>66)&(ds<74)][::9],zz[(ds>66)&(ds<74)][::9])],float)
AB=np.array([ # the same with heights above the sea, behind the slope at 2.2 to 2.7 km. Third mountain: a wall to the north-west, the back falls away slowly to the south; fourth: a table
 (5440,1885,508),(5500,1900,528),(5540,1915,556),(5578,1928,604),(5604,1936,648),(5625,1958,644),(5642,1990,626),(5652,2030,606),(5662,2080,580),(5672,2130,554),(5680,2180,540),(5700,2225,572),(5722,2262,594),(5735,2305,588),(5742,2350,556),(5748,2400,512),(5748,2445,492),(5650,2290,500),(5668,2370,488),(5545,2060,496),(5490,1985,486),(5600,2130,502),(5620,2230,488),(5790,1960,470),(5800,2100,460),(5640,1840,440),(5700,1800,390),(5800,2260,500)],float)
lo_=lambda x,z:map_coordinates(gf(h,5),[z/4-Z0-.5,x/4-X0-.5],order=1);KN=np.r_[KN,np.c_[AB[:,:2],AB[:,2]-lo_(AB[:,0],AB[:,1])]]
U=RBFInterpolator(KN[:,:2],KN[:,2],kernel='linear',smoothing=2.)(np.c_[xx.ravel(),zz.ravel()]).reshape(D,W);U=gf(U,3)
rg=np.random.default_rng(5);ns=lambda k,o,s:sum((.5**j)*zoom(np.random.default_rng(s+j).standard_normal((max(2,int(D*2/k*2**j)),max(2,int(W*2/k*2**j)))),(D*2/max(2,int(D*2/k*2**j)),W*2/max(2,int(W*2/k*2**j))),order=3,mode='nearest',grid_mode=True) for j in range(o))
f=lambda a:zoom(a,2,order=3,mode='nearest',grid_mode=True)
fit=lambda a:np.pad(a,((0,max(0,D*2-a.shape[0])),(0,max(0,W*2-a.shape[1]))),mode='edge')[:D*2,:W*2]
lo=gf(h*w,6)/np.maximum(gf(w,6),1e-3);lo=np.where(w>0,gf(h,5),h)
T=h*(1-w)+(lo+U)*w
hb=np.zeros((D*2,W*2));xf,zf=np.meshgrid((np.arange(W*2)+.5)*2+X0*4,(np.arange(D*2)+.5)*2+Z0*4);T1=f(T);wb=fit(ns(46,3,140))*5 # edges wander
def scarp(P,A,lam,sg): # along the line P the ground on one side drops by A metres and comes back over lam
    global T1,hb
    P=np.array(P,float);best=np.full(xf.shape,1e9);sd=np.zeros(xf.shape);tt=np.zeros(xf.shape)
    for i in range(len(P)-1):
        a,b=P[i],P[i+1];d=b-a;l=np.hypot(*d);t=np.clip(((xf-a[0])*d[0]+(zf-a[1])*d[1])/l/l,0,1);qx,qz=xf-a[0]-t*d[0],zf-a[1]-t*d[1];r=np.hypot(qx,qz);m=r<best;best[m]=r[m];sd[m]=(np.sign(d[0]*qz-d[1]*qx)*r)[m];tt[m]=((i+t)/(len(P)-1))[m]
    s=sd*sg+wb;fade=sst(0,.18,tt)*sst(1,.80,tt)*sst(-lam*1.4,0,-np.abs(s)+0*s);A_=A*(.65+.7*np.clip(fit(ns(70,2,141))*.6+.5,0,1));T1=T1-A_*fade*np.exp(-np.maximum(s,0)/lam)*(s>0)*(best<lam*3);hb=np.maximum(hb,(fade>.25)*(np.abs(s-A*.22)<A*.34+3)*(best<lam*2)*1.)
def notch(x,z,ang,wd,dp,ln=34): # a gap in the crest, steep on one side
    global T1
    c,s=np.cos(np.radians(ang)),np.sin(np.radians(ang));u=(xf-x)*c+(zf-z)*s;v=-(xf-x)*s+(zf-z)*c;T1=T1-dp*np.clip(1-np.where(u>0,u/wd,-u/(wd*.4)),0,1)*np.exp(-(v/ln)**2)
scarp([(5288,1786),(5312,1812),(5330,1850),(5338,1890)],46,60,-1);notch(5262,1788,42,17,15);notch(5236,1768,40,11,9);notch(5300,1822,60,12,12)
scarp([(5548,1906),(5584,1914),(5618,1926),(5644,1952)],60,70,-1);scarp([(5598,1950),(5572,1945),(5548,1932)],26,50,-1);notch(5628,1966,60,15,17);notch(5645,2004,78,10,9);notch(5658,2062,80,20,12)
tb=590+.05*(xf-5715)-.075*(zf-2262);nr_=np.hypot((xf-5716)/46+.25*(zf-2268)/66,(zf-2268)/66)+wb*.035;T1=np.where(nr_<1.,tb+wb*.3,np.where(nr_<2.2,np.maximum(T1-16*np.exp(-(nr_-1)*3.),tb-26-52*(nr_-1)),T1));hb=np.maximum(hb,(np.abs(nr_-1.05)<.16)*1.) # flat top, cliffs all round, a skirt of rubble
notch(4992,1574,10,16,11);notch(5034,1590,45,12,13);scarp([(4968,1604),(5012,1592),(5050,1622)],30,60,1)
hb=(gf(hb,.8)*np.clip(f(w),0,1)).astype(np.float32)
RG=fit(ns(34,3,90));RG=(np.abs(RG)-.6)*.7*np.clip(fit(ns(120,2,97))+.4,0,1.5)+(np.abs(fit(ns(13,2,95)))-.6)*.7;RG.astype('<f4').tofile(DIR+'rg.f32')
T2=T1+(fit(ns(170,2,30))*10+fit(ns(88,2,35))*(4.2+.05*np.clip(np.abs(f(U)),0,140))+fit(ns(40,3,40))*1.2)*f(w)*np.clip(f(np.hypot(*np.gradient(lo+U,4.)))*2.2,.15,1);CJ=np.abs(fit(ns(56,2,120)));CJ2=np.abs(fit(ns(30,2,121)));T2+=((.75-CJ)*4+(.75-CJ2)*2)*f(w*sst(500,575,lo+U))*(T2>0);w2=np.clip(f(w),0,1);w2[w2<.004]=0
n1=np.clip(fit(ns(85,3,60))*.8,-1,1);dip=f(-.075*(xx-4900)+.03*(zz-1900))+fit(ns(300,2,80))*5+fit(ns(64,3,84))*2.2+400
for k,a in dict(T=T2,wg=w2,dip=dip,n1=n1,hb=hb).items(): a.astype('<f4').tofile(DIR+k+'.f32')
subprocess.check_call(f'gcc -w -O3 -march=native -ffast-math -o {DIR}green {T_}green.c -lm && {DIR}green {DIR[:-1]} {W*2} {D*2} 2 90 .05 2.5 1500 .05',shell=True)
r=lambda k:np.fromfile(DIR+k+'.f32','<f4').reshape(D*2,W*2);q=lambda a:a.reshape(D,2,W,2).mean((1,3))
E=q(r('E')+0);d1=E-gf(E,1.25);E=E+w*3.5*np.tanh(1.15*d1/3.5) # the far mesh is made of cells of 6 m and a smooth curve through them: what it takes from the edges is given to them here
N=H.copy();N[cut]=h*(1-(w>0))+E*(w>0);N=N.astype(np.float32)
sl=np.hypot(*np.gradient(E,4.));print('slope in the area p50 p90 p99',np.percentile(sl[w>.5],[50,90,99]).round(2),'change min max',(N-H).min().round(1),(N-H).max().round(1))
SPR=[] # each in the gully with the most water within a box: x0 z0 x1 z1
for a_,b_,c_,d_ in((5150,1815,5225,1860),(4760,1880,4860,1925),(5575,1995,5630,2050)): i_,j_=[int(v/4) for v in(a_-X0*4,b_-Z0*4)];q_=q(r('Q'))[j_:int((d_-Z0*4)/4),i_:int((c_-X0*4)/4)];k_=np.unravel_index(q_.argmax(),q_.shape);SPR.append(((i_+k_[1]+X0+.5)*4,(j_+k_[0]+Z0+.5)*4))
# masks in the new ground
A,B=[old[f].astype(np.float32)/255 for f in('maskA.jpg','maskB.jpg')]
Q,Dp,HD=[q(r(k)) for k in('Q','D','HD')];Qm=r('Q').reshape(D,2,W,2).max((1,3));n2=ns(90,3,70);n2=np.clip(zoom(fit(n2),.5,order=1),-2,2)[:D,:W]
E2=gf(E,.6);sl=np.hypot(*np.gradient(E2,4.));rib=E-gf(E,3)
rk=np.maximum(sst(.86,1.22,sl+.05*n2),sst(.62,.95,sl+.10*n2)*sst(.45,.7,HD)*.95)
fan=sst(.05,.8,gf(Dp,.8));below=np.zeros_like(E);gz,gx=np.gradient(gf(E,2),4.);l=np.maximum(np.hypot(gx,gz),.04);s=rk.copy();Z,X=np.mgrid[0:D,0:W].astype(float)
for i in range(14): s=np.maximum(rk,.93*map_coordinates(s,[Z+gz/l*1.1,X+gx/l*1.1],order=1,mode='nearest'))
sc=np.clip(s*sst(.42,.60,sl)*(1-sst(.80,.95,sl))*(.35+.9*fan+.5*sst(.2,1.2,-rib))*(.75+.35*n2),0,1)*(1-rk)
gr=np.clip(1.05-.8*sc,0,1)*(1-rk);ch=gf(sst(11.2,13.2,Qm)*sst(.10,.25,sl),.5)
fall=(sst(12.3,14.2,Qm)*.16+.14*(Qm>12.6))*sst(.22,.45,gf(sl,1))
# streams that show: from a spring straight down the steepest way, white where they fall, the rock beside them wet
strm=np.zeros_like(E);bed=np.zeros_like(E);gz2,gx2=np.gradient(gf(E,1.1),4.)
for x,z in SPR:
    u,v=x/4-X0-.5,z/4-Z0-.5;dx=dz=0.
    for i in range(420):
        a,b=[float(map_coordinates(G_,[[v],[u]],order=1)[0]) for G_ in(gx2,gz2)];dx,dz=.45*dx-a,.45*dz-b;m=np.hypot(dx,dz)
        if m<.05 or w[int(v),int(u)]<.02: break
        dx/=m;dz/=m;u+=.5*dx;v+=.5*dz;s_=np.hypot(a,b);k0=.10+.66*sst(.50,.92,s_)*sst(-.25,.35,np.sin(i*.105+1.3*np.sin(i*.041)))
        for c,r in((int(u+.5),int(v+.5)),):
            strm[r,c]=max(strm[r,c],k0);bed[r-1:r+2,c-1:c+2]=np.maximum(bed[r-1:r+2,c-1:c+2],.96)
fall=strm;ch=np.maximum(ch,bed)
hol=gf(E,2.2)-E;snw=sst(535,585,E+10*n2)*sst(.8,1.9,hol+.5*n2)*sst(-.2,.5,n2)*sst(1.8,1.2,sl)*.80
wt=np.clip(np.maximum(B[cut][...,2]*(1-.6*w)+ch*w*1.1,w*rk*(.88+.10*n2)),0,1);k=w[...,None]
An=A.copy();An[cut]=A[cut]*(1-k)+np.dstack([rk,sc,gr])*k;Bn=B.copy();Bn[cut]=B[cut]*(1-k)+np.dstack([B[cut][...,0],np.maximum(B[cut][...,1]*0,np.maximum(fall,snw)),wt])*k
print('rock %.2f scree %.2f water %.3f falls %.4f'%tuple(float(v[w>.5].mean()) for v in(rk,sc,ch,fall)))
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8);half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
def hl(A,lo,hi,q=1): v=np.clip(np.round((A-lo)/(hi-lo)*65535/q)*q,0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=70,method=5)
ch=np.abs(N-H)>.02;sl=np.hypot(*np.gradient(gf(N,1.5,mode='wrap'),4.));q=np.where((sl>.45)[...,None],hl(N,-20,1720,4),hl(N,-20,1720,2));q=np.where(ch[...,None],q,old['height.webp']);sv(q,'height.webp')
N.tofile(DIR+'Hn.f32')
if not os.path.exists(DIR+'maps'): subprocess.check_call(f'gcc -w -O3 -march=native -ffast-math -fopenmp -I{T_[:-1]} -o {DIR}maps {T_}maps.c -lm',shell=True)
subprocess.check_call(f'{DIR}maps {DIR}Hn.f32 {DIR}sh.f32 {DIR}svf.f32 {DIR}shd.f32',shell=True)
r=lambda f:np.fromfile(DIR+f+'.f32','<f4').reshape(n,n);Sh,V=r('sh'),r('svf');PW=np.minimum(gf(np.maximum(.5,r('shd')*.0047),1.5,mode='wrap'),30);sv(hl(half(Sh-PW),-340,1720),'shadow.webp')
Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(half(PW)/32)*255),old['aux.jpg'][...,2]])).save(OUT+'aux.jpg',quality=92,subsampling=0)
for M,nm,lim in((An,"maskA.jpg",2240000),(Bn,'maskB.jpg',2259125)):
    for ql in range(92,60,-1):
        Image.fromarray(u8(M*255)).save(OUT+nm,quality=ql,subsampling=0,optimize=True)
        if os.path.getsize(OUT+nm)<=lim: print(nm,'quality',ql);break
print({f:os.path.getsize(OUT+f)//1024 for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg')},'KB')
