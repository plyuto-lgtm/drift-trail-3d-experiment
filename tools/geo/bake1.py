# line.npz + nat.f32 -> assets/geo/route.js, /tmp/geo/road.npz (all per-sample road data, natural strip)
import numpy as np, base64, os
from scipy.ndimage import gaussian_filter, map_coordinates, gaussian_filter1d, maximum_filter1d, minimum_filter1d
from scipy.spatial import cKDTree
D='/tmp/geo/';L=8192.;SH=np.array([L,-2*L]);OUT='assets/geo/'
src=open(os.path.dirname(os.path.abspath(__file__))+'/smooth.py').read();ns={};exec(src[:src.index("P=np.fromfile(D+'path.f32'")],ns);exec(src[src.index("def resample"):src.index("rng=np.random")],ns)
curv,profile,resample=ns['curv'],ns['profile'],ns['resample']
H=np.fromfile(D+'nat.f32',np.float32).reshape(2048,2048);z=np.load(D+'line.npz');p,y0=z['p'],z['y'];n=len(p)
def S(A,x,zz,o=1): return map_coordinates(A,[np.mod(zz/4-.5,2048),np.mod(x/4-.5,2048)],order=o,mode='grid-wrap',prefilter=False)
G=lambda a,s: gaussian_filter1d(a,s,axis=0,mode='wrap')
# exact 2 m-ish spacing
for _ in range(3): p,ds=resample(p,2.)
n=len(p)
def right(p): e=np.vstack([p[-1:]-SH,p,p[:1]+SH]);t=e[2:]-e[:-2];t/=np.hypot(*t.T)[:,None];return np.c_[-t[:,1],t[:,0]],t
r,t=right(p);k=G(curv(p,ds,3),1.5);yaw=np.unwrap(np.arctan2(-t[:,0],-t[:,1]))
turn=np.abs(G(k,18))*72;hp=np.clip((maximum_filter1d(np.abs(G(k,14)),24,mode='wrap')-1/34.)/(1/24.-1/34.),0,1);hp=G(hp,8)
gm=.077-.037*hp
# target height: centre of the platform keeps an uphill cut of 1-6 m: mean of terrain under -1..+1 m minus a little
hc=np.mean([S(H,p[:,0]+r[:,0]*d,p[:,1]+r[:,1]*d) for d in (-3,0,3)],0)-.5
y=np.interp(np.arange(n)/n,np.arange(len(y0))/len(y0),y0)
y=profile(.5*G(hc,3)+.5*y,ds,np.ones(n)*.5,gm,160);y=np.maximum(y,15.5);y=G(y,3)
g=G((np.roll(y,-1)-np.roll(y,1))/(2*ds),1)
bank=-.06*np.tanh(G(k,9)*75);bank*=1-.35*hp     # + = left side higher
cr=np.abs(k);ins=np.clip((cr-1/70.)/(1/25.-1/70.),0,1);ins=G(ins,6);w0=3.6+.12*G(np.random.default_rng(3).standard_normal(n),60)*12
wl=w0+ins*np.where(G(k,6)>0,1.5,.9);wr=w0+ins*np.where(G(k,6)<0,1.5,.9);wl,wr=G(wl,5),G(wr,5)
# natural ground across the road, relative to the centre line height; 95 offsets of 1.5 m
off=np.arange(-47,48)*1.5;hb=gaussian_filter(H,.6,mode='wrap')
strip=np.stack([S(hb,p[:,0]+r[:,0]*d,p[:,1]+r[:,1]*d) for d in off],1)-y[:,None]
strip=G(strip,1.2)
at=lambda d: strip[:,int(round(d/1.5))+47]
info={}
from numpy import abs as A
tree=cKDTree(np.mod(p,L),boxsize=L)
near=np.full((n,2),200.)
for i in range(n):
    c=np.asarray(tree.query_ball_point(np.mod(p[i],L),110.));dd=np.abs(c-i);dd=np.minimum(dd,n-dd);c=c[dd*ds>90]
    if len(c):
        v=np.mod(p[c]-p[i]+L/2,L)-L/2;lat=v@r[i];d=np.hypot(*v.T)
        for sd in (0,1):
            m=(lat>0)==(sd==1)
            if m.any(): near[i,sd]=d[m].min()
out={}
vn=lambda m,seed:(lambda a:np.interp(np.arange(n)/n*m,np.arange(m+1),np.r_[a,a[0]]))(np.random.default_rng(seed).uniform(0,1,m))
for sd,sg,w,nm in ((0,-1,wl,'L'),(1,1,wr,'R')):
    N10=G((at(sg*9)+at(sg*10.5)+at(sg*12))/3,4)-0
    edge=-sg*w*np.tan(bank)
    up=N10-edge
    # hysteresis-smoothed classes: 2 wall (cut), 1 rail (drop), 0 open
    T=np.where(G(up,5)>1.5,2,np.where(G(up,5)<-.9,1,0))
    def clean(T,m):
        T=T.copy();i=0;idx=np.flatnonzero(np.r_[True,T[1:]!=T[:-1]]);idx=np.r_[idx,n]
        for a,b in zip(idx[:-1],idx[1:]):
            if b-a<m and a>0: T[a:b]=T[a-1]
        return T
    T=clean(clean(T,8),16)
    # an inside edge directly above another branch always gets a rail
    b=np.where(T==2,w+2.65,np.where(T==1,w+.95,np.minimum(w+4.6,9.)));b=G(b,2)
    cs=1.25+1.9*np.clip(vn(int(n*ds/140),5+sd)*.75+vn(int(n*ds/45),9+sd)*.45-.1,0,1)
    inside=np.where(sg*k<0,np.abs(k),0) # curve centre on this side
    ext=np.minimum(np.minimum(58.,.80/np.maximum(maximum_filter1d(inside,7,mode='wrap'),1e-4)),near[:,sd]*.5)
    ext=np.maximum(G(minimum_filter1d(ext,17,mode='wrap'),6),11.)
    out[nm]=dict(w=w,b=b,T=T,N=N10,cs=G(cs,3),ext=ext)
    info[nm]=dict(wall=(T==2).mean().round(2),rail=(T==1).mean().round(2),open=(T==0).mean().round(2),cutmax=np.percentile(up,[50,90,99]).round(1).tolist())
# origin: a lit, fairly straight piece heading into the sun with open view
hd=np.stack([-np.sin(yaw),-np.cos(yaw)],1)@np.array([.2080,-.9781]);sc=G(hd,60)-60*G(np.abs(k),50)+.4*np.tanh((y-120)/100)-2*(hp>.05)
tt=np.arange(16,9000,8.);block=np.array([(S(H,p[i,0]+tt*.2080,p[i,1]-tt*.9781)-tt*.15835).max() for i in range(0,n,8)]);lit=(block<y[::8]+1.2);li=np.interp(np.arange(n),np.arange(0,n,8),G(lit.astype(float),12))
o=int(np.argmax(sc+li));
R=lambda a:np.roll(a,-o,axis=0)
pp=R(np.mod(p,L));yw=np.unwrap(R(yaw));yw-=2*np.pi*np.round(yw[0]/2/np.pi)
F=np.stack([pp[:,0],pp[:,1],R(y),yw,R(k),R(g),R(bank)],1).astype(np.float32)
q=lambda a,s:np.clip(np.round(R(a)*s),-32767,32767).astype(np.int16)
I=np.stack([q(out['L']['w'],1000),q(out['R']['w'],1000),q(out['L']['b'],1000),q(out['R']['b'],1000),q(np.clip(out['L']['N'],-15,15),1000),q(np.clip(out['R']['N'],-15,15),1000),q(out['L']['cs'],1000),q(out['R']['cs'],1000),q(out['L']['ext'],100),q(out['R']['ext'],100),q(out['L']['T']+4*out['R']['T'],1)],1)
os.makedirs(OUT,exist_ok=True)
open(OUT+'route.js','w').write('// generated by tools/geo/bake1.py\nexport const N=%d,LEN=%.6f;\nexport const F="%s";\nexport const I="%s";\n'%(n,n*ds,base64.b64encode(F.tobytes()).decode(),base64.b64encode(I.tobytes()).decode()))
np.savez(D+'road.npz',F=F,I=I,strip=R(strip).astype(np.float32),ds=ds,off=off)
print('len %.1f n %d lit(real) %.3f grade %.3f y %.0f..%.0f yaw end %.3f'%(n*ds,n,lit.mean(),np.abs(g).max(),y.min(),y.max(),yw[-1]-yw[0]),info)
print('cut at centre pct',np.percentile(y-S(H,p[:,0],p[:,1]),[1,5,50,95,99]).round(1),'origin h %.0f yaw %.2f'%(F[0,2],yw[0]),os.path.getsize(OUT+'route.js')//1024,'KB; ext<20 share',(out['L']['ext']<20).mean().round(3))
