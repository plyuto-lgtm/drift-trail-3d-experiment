# path.f32 (lattice path) -> smooth closed centreline + vertical profile.  python3 smooth.py
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as sl
from scipy.ndimage import gaussian_filter, map_coordinates, gaussian_filter1d, maximum_filter1d
from scipy.spatial import cKDTree
D='/tmp/geo/';L=8192.;SH=np.array([L,-2*L])
H=np.fromfile(D+'nat.f32',np.float32).reshape(2048,2048);HB=gaussian_filter(H,2.2,mode='wrap')
GX=(np.roll(HB,-1,1)-np.roll(HB,1,1))/8;GZ=(np.roll(HB,-1,0)-np.roll(HB,1,0))/8
def S(A,x,z): return map_coordinates(A,[np.mod(z/4-.5,2048),np.mod(x/4-.5,2048)],order=1,mode='grid-wrap')
P=np.fromfile(D+'path.f32',np.float32).reshape(-1,2).astype(float)
def resample(P,ds):
    Q=np.vstack([P,P[0]+SH]) if np.hypot(*(P[-1]-P[0]-SH))>1e-3 else P
    l=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))];n=int(round(l[-1]/ds));t=np.arange(n)*l[-1]/n
    return np.c_[np.interp(t,l,Q[:,0]),np.interp(t,l,Q[:,1])],l[-1]/n
def ext(p,k): return np.vstack([p[-k:]-SH,p,p[:k]+SH])
def curv(p,ds,k=2):
    e=ext(p,k);a=e[2*k:]-e[:-2*k];b=e[2*k:]-2*e[k:-k]+e[:-2*k];h=k*ds
    d1=a/(2*h);d2=b/(h*h);n=np.hypot(*d1.T)
    return -(d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0])/n**3      # + = left turn (x right, z towards viewer)
def cyc(n,c):  # cyclic difference operator
    return sum(sp.diags([float(v),float(v)],[k if k>=0 else n+k,k-n if k>=0 else k],shape=(n,n)) if k!=0 else sp.eye(n)*float(v) for k,v in c.items()).tocsr()
def solve(q,wa,ds,ell):
    n=len(q);D3=cyc(n,{-1:-1,0:3,1:-3,2:1});ln=np.linspace(0,1,n,endpoint=False)[:,None]*SH
    lam=(ell/ds)**6;A=(D3.T@sp.diags(np.ones(n)*lam)@D3+sp.diags(wa)).tocsc()
    f=sl.splu(A);return f.solve(wa[:,None]*(q-ln))+ln
def profile(h,ds,w,gm=.076,it=60):
    n=len(h);D1=cyc(n,{0:-1,1:1})/ds;D2=cyc(n,{-1:1,0:-2,1:1})/ds**2;D3=cyc(n,{-1:-1,0:3,1:-3,2:1})/ds**3
    rho=2.5e4;A=(sp.diags(w)+D2.T@D2*2.2e5+D3.T@D3*2.5e7+D1.T@D1*rho).tocsc();f=sl.splu(A);z=np.zeros(n);u=np.zeros(n);gm=np.broadcast_to(gm,(n,))
    for _ in range(it): y=f.solve(w*h+rho*(D1.T@(z-u)));g=D1@y;z=np.clip(g+u,-gm,gm);u=u+g-z
    return y
rng=np.random.default_rng(7)
def band(n,Lr,lam,seed):   # smooth periodic noise with dominant wavelength lam
    r=np.random.default_rng(seed);m=int(round(Lr/lam));u=np.arange(n)/n*m;a=r.uniform(-1,1,m*2+0);i=np.floor(u*2).astype(int)%(2*m);f=(u*2)%1;f=f*f*(3-2*f);return a[i]*(1-f)+a[(i+1)%(2*m)]*f
def wiggle(n,Lr): env=np.clip(.75+.9*band(n,Lr,2200,3),0.05,1.25);return env*(19*band(n,Lr,260,1)+12*band(n,Lr,150,2))
def right(p): e=ext(p,1);t=e[2:]-e[:-2];t/=np.hypot(*t.T)[:,None];return np.c_[-t[:,1],t[:,0]]
O,ds=resample(P,4.);n=len(O);O=solve(O,np.ones(n),ds,11.);NR=right(O);off=np.zeros(n);wa=np.ones(n);psh=np.zeros((n,2));wg0=gaussian_filter1d(wiggle(n,n*ds),3,mode='wrap')
p=O.copy()
for it in range(46):
    seg=np.hypot(*(ext(p,1)[2:]-ext(p,1)[:-2]).T)/2;dsl=seg.mean();k=curv(p,1.,3);r=right(p)
    turn=np.abs(gaussian_filter1d(k*seg,12,mode='wrap'))*30
    kmax=gaussian_filter1d(np.where(maximum_filter1d(turn,25,mode='wrap')>1.9,1/17.,1/38.),6,mode='wrap')
    gm=gaussian_filter1d(np.where(kmax>1/28.,.045,.075),8,mode='wrap')
    wg=wg0*min(1,it/12)*np.where(gaussian_filter1d(turn,20,mode='wrap')>1.1,.25,1);wg=gaussian_filter1d(wg,5,mode='wrap')
    p0=p-r*wg[:,None];h=S(HB,p0[:,0],p0[:,1]);y=profile(h,dsl,np.ones(n),gm,40)
    gx,gz=S(GX,p0[:,0],p0[:,1]),S(GZ,p0[:,0],p0[:,1]);gr=gx*r[:,0]+gz*r[:,1]
    lat=np.clip(np.clip(y+.6-h,-30,30)*gr/(gr*gr+.03),-12,12)*(.5 if it<34 else .25)
    off=np.clip(gaussian_filter1d(off+lat*(r*NR).sum(1),1.5,mode='wrap'),-34,34)
    tree=cKDTree(np.mod(p,L),boxsize=L);cand=tree.query_ball_point(np.mod(p,L),52.);ps=np.zeros((n,2))
    for i,c in enumerate(cand):
        c=np.asarray(c);dd=np.abs(c-i);dd=np.minimum(dd,n-dd);c=c[dd*dsl>130]
        if len(c): v=np.mod(p[i]-p[c]+L/2,L)-L/2;dst=np.hypot(*v.T);j=dst.argmin();ps[i]=v[j]/max(dst[j],1)*(52-dst[j])*.3
    psh=psh*.97+gaussian_filter1d(ps,3,axis=0,mode='wrap')
    over=maximum_filter1d(np.abs(k)/kmax,7,mode='wrap');wa=np.clip(np.where(over>1,wa/over**1.5,wa*1.06),.004,1)
    q=O+NR*(off+wg)[:,None]+psh;q=q if it<0 else q
    p=solve(q,gaussian_filter1d(wa,3,mode='wrap'),4.,14.)
from scipy.optimize import minimize
def unloop(p):
    # cut out tiny wrong-way loops (self crossings within ~120 m of road)
    n=len(p);keep=np.ones(n,bool);i=0
    while i<n-3:
        a,b=p[i],p[i+1];j=np.arange(i+2,min(i+45,n-1));c,d=p[j],p[j+1]
        o=lambda a,b,c:(b[...,0]-a[...,0])*(c[...,1]-a[...,1])-(b[...,1]-a[...,1])*(c[...,0]-a[...,0])
        x=(o(a,b,c)*o(a,b,d)<0)&(o(c,d,a[None])*o(c,d,b[None])<0)
        if x.any(): e=j[np.where(x)[0][-1]];keep[i+1:e+1]=False;print('loop cut',i,e);i=e+1
        else: i+=1
    return p[keep]
def relax(p,ds0=3.,it=1500):
    p,ds=resample(p,ds0);n=len(p);k=curv(p,ds,3);ln=np.linspace(0,1,n,endpoint=False)[:,None]*SH
    turn=np.abs(gaussian_filter1d(k,16,mode='wrap'))*ds*40;tip=gaussian_filter1d(np.where(maximum_filter1d(turn,31,mode='wrap')>1.9,1.,0),6,mode='wrap')
    km=(1/38.)*(1-tip)+(1/17.5)*tip;bad=gaussian_filter1d(maximum_filter1d((np.abs(k)>km*1.02).astype(float),15,mode='wrap'),6,mode='wrap');a=.004*(1-bad)+2e-5;lim=km*ds*ds
    q=p-ln;c0=SH/n;f1=np.roll
    def fg(v):
        u=v.reshape(-1,2);e=u-q;E=(a[:,None]*e*e).sum();G=2*a[:,None]*e
        d1=f1(u,-1,0)-u+c0;l=np.hypot(*d1.T)+1e-9;s=l-ds;E+=2*(s*s).sum();t=(4*s/l)[:,None]*d1;G+=f1(t,1,0)-t
        d2=f1(u,-1,0)-2*u+f1(u,1,0);m=np.hypot(*d2.T)+1e-9;x=np.maximum(m-lim,0);E+=300*(x*x).sum();t=(600*x/m)[:,None]*d2;G+=f1(t,1,0)-2*t+f1(t,-1,0)
        d3=f1(u,-2,0)-3*f1(u,-1,0)+3*u-f1(u,1,0);E+=1.2*(d3*d3).sum();t=2.4*d3;G+=f1(t,2,0)-3*f1(t,1,0)+3*t-f1(t,-1,0)
        return E,G.ravel()
    r=minimize(fg,q.ravel(),jac=True,method='L-BFGS-B',options=dict(maxiter=it,maxfun=it*2,maxcor=20));return r.x.reshape(-1,2)+ln
p=unloop(resample(p,3.)[0])
for _ in range(3): p=unloop(relax(p))
p,ds=resample(p,2.);p=solve(p,np.ones(len(p)),ds,6.);p,ds=resample(p,2.);n=len(p)
k=curv(p,ds,3);kk=gaussian_filter1d(np.abs(k),10,mode='wrap')
hp=np.clip((maximum_filter1d(np.abs(gaussian_filter1d(k,18,mode='wrap')),20,mode='wrap')-1/34.)/(1/24.-1/34.),0,1);gm=gaussian_filter1d(.077-.035*hp,20,mode='wrap')
H0=gaussian_filter(H,.8,mode='wrap');e=ext(p,1);t=e[2:]-e[:-2];t/=np.hypot(*t.T)[:,None];r=np.c_[-t[:,1],t[:,0]];wg=gaussian_filter1d(wiggle(n,n*ds)*np.where(gaussian_filter1d(np.abs(k),40,mode='wrap')*240>1.5,.25,1),10,mode='wrap');p0=p-r*wg[:,None]*.8;y=profile(S(H0,p0[:,0],p0[:,1])-.5,ds,np.ones(n)*.5,gm,120)
y=np.maximum(y,14.5)
SHD=np.fromfile(D+'shnat.f32',np.float32).reshape(2048,2048)
g=(np.roll(y,-1)-np.roll(y,1))/(2*ds);tree=cKDTree(np.mod(p,L),boxsize=L);mind=[]
for i in range(0,n,4):
    c=np.asarray(tree.query_ball_point(np.mod(p[i],L),60.));dd=np.abs(c-i);dd=np.minimum(dd,n-dd);c=c[dd*ds>120]
    if len(c): v=np.mod(p[i]-p[c]+L/2,L)-L/2;j=np.hypot(*v.T).argmin();mind.append((np.hypot(*v[j]),abs(y[i]-y[c[j]]),i*ds))
dh=y-S(H0,p[:,0],p[:,1]);R=1/np.maximum(np.abs(k),1e-5)
hair=(np.abs(gaussian_filter1d(k,15,mode='wrap'))>1/33.)
print('len %.0f lit %.2f y %.0f..%.0f gmax %.3f g>.05 %.2f cut/fill %s Rmin %.1f shareR<25/60/150/400/inf %s hairpins %d closest %s'%(n*ds,(S(SHD,p[:,0],p[:,1])<y+1).mean(),y.min(),y.max(),np.abs(g).max(),(np.abs(g)>.05).mean(),np.percentile(dh,[1,5,50,95,99]).round(1).tolist(),R.min(),[round(float(((R>=a)&(R<b)).mean()),2) for a,b in [(0,25),(25,60),(60,150),(150,400),(400,1e9)]],(np.diff(hair.astype(int))==1).sum(),[[round(float(v)) for v in m] for m in sorted(mind)[:1]]))
# what blocks the sun where the road is shaded
sh=np.where(S(SHD,p[:,0],p[:,1])>=y+1)[0][::6];tt=np.arange(20,9000,20.);bd=[]
for i in sh:
    hh=S(H,p[i,0]+tt*.2080,p[i,1]-tt*.9781)-tt*.15835;bd.append(tt[hh.argmax()])
print('blocker distance share <300/<800/<2000/more',[round(float(((np.array(bd)>=a)&(np.array(bd)<b)).mean()),2) for a,b in [(0,300),(300,800),(800,2000),(2000,1e5)]])
bi=np.argsort(-np.abs(k))[:1];print('grade share',end=' ');print('tightest at',bi[0]*ds,np.mod(p[bi[0]],L)/4)
np.savez(D+'line.npz',p=p,y=y,k=k,ds=ds)
