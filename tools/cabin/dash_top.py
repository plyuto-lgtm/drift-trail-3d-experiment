"""One continuous leather surface: dash top + instrument hood (image 5, 9, 10, 11). Height field y = TOP(x,z) = padded top (thin plate through measured points) + hood volume, both smooth.
Seam 1 runs along the front edge: left end, left flank, crest, right flank, rim of the pan round the screen foot. Seam 2 starts at the windscreen, bends and runs behind the screen across the passenger side.
CLOTH() meshes any such surface inside exact outlines (constrained triangulation, normals from the function itself): no stair steps, no intersections."""
from dash_core import *
from mathutils.geometry import delaunay_2d_cdt as _cdt
from mathutils import Vector as _V2
XH=-.391                                                      # middle of the hood volume
_T=A([[-.71,-.8536,.925],[-.55,-.8989,.929],[-.37,-.9362,.93],[-.23,-.9551,.9295],[-.1,-.9648,.93],[0,-.967,.93],[.15,-.9619,.9285],[.24,-.954,.927],[.32,-.944,.9245],[.4,-.931,.9205],[.48,-.9152,.9165],[.55,-.8989,.913],[.71,-.8536,.907],
 [-.70,-.83,.924],[-.62,-.83,.9275],[-.5,-.83,.929],[-.37,-.83,.93],[-.2,-.83,.931],[0,-.83,.932],[.15,-.83,.93],[.25,-.83,.927],[.35,-.83,.922],[.45,-.83,.916],[.55,-.83,.911],[.71,-.83,.904],
 [-.1572,-.87,.9313],[-.1469,-.82,.9315],[-.1186,-.80,.9319],[.1353,-.775,.9256],[.1762,-.755,.9221],[.2234,-.735,.9165],[.2732,-.72,.9119],[.3473,-.715,.9069],[.4224,-.713,.9019],[.4978,-.712,.8989],[.5676,-.712,.8973],[.71,-.708,.8945],
 [-.1436,-.688,.9183],[-.1272,-.70,.9188],[.1301,-.712,.9111],[.1434,-.702,.9105],[.156,-.688,.9063],[.1641,-.67,.9041],[0,-.728,.921],
 [.2333,-.668,.9022],[.2992,-.666,.8982],[.3742,-.668,.8862],[.4498,-.67,.8756],[.4868,-.671,.8665],[.56,-.673,.861],[.71,-.676,.855],
 [-.6741,-.698,.9114],[-.6336,-.70,.9148],[-.5833,-.70,.9179],[-.71,-.697,.9075],[-.52,-.70,.919],[-.37,-.70,.92],[-.25,-.70,.919],[-.175,-.69,.9155]])
def _tps(T,lam=6e-6):
    P=T[:,:2]; k=lambda d:d*d*np.log(d+1e-9); n=len(T); K=k(np.linalg.norm(P[:,None]-P[None],axis=2))+lam*n*np.eye(n); B=np.c_[np.ones(n),P]; w=np.linalg.solve(np.block([[K,B],[B.T,np.zeros((3,3))]]),np.r_[T[:,2],0,0,0])
    def f(x,z):
        x,z=np.broadcast_arrays(A(x,float),A(z,float)); X,Z=x.ravel(),z.ravel(); o=np.empty(len(X))
        for i in range(0,len(X),4000): q=np.c_[X[i:i+4000],Z[i:i+4000]]; o[i:i+4000]=k(np.linalg.norm(q[:,None]-P[None],axis=2))@w[:n]+np.c_[np.ones(len(q)),q]@w[n:]
        return o.reshape(x.shape)
    return f
PADF=_tps(_T)
_zc=tab([-1.0,-.967,-.92,-.87,-.82,-.78,-.74,-.71,-.684,-.64],[.9440,.9527,.9652,.9774,.9892,1.0003,1.0099,1.0177,1.0247,1.0360],.006); _wz=tab([-.967,-.90,-.87,-.786,-.72,-.684,-.66],[.130,.158,.172,.200,.2165,.2185,.2185],.012); _kz=lambda z:np.interp(z,[-.967,-.80,-.70],[.0035,.0070,.0100])
def HOOD(x,z):
    "hood volume over the pad: broad round back, long concave run-out into the top; lower and narrower towards the windscreen"
    x,z=np.broadcast_arrays(A(x,float),A(z,float)); w=_wz(z); w=np.where(x<XH,w*.838,w); s=np.abs(x-XH)/w; k=_kz(z)*np.where(x>XH,1.7,1.); w=np.where(x>XH,w*.955,w); s=np.abs(x-XH)/w; g=(_zc(z)-.930)*(1-s**3.17); return k*np.logaddexp(0,g/k)-k*.0
def ZR(x): "rear edge of the top, in front of the windscreen slot"; return -.967+.225*A(x,float)**2
ZE=tab([-.72,-.675,-.60,-.575,-.55,-.50,-.24,-.19,-.164,-.144,-.128,-.10,-.05,0,.05,.10,.128,.155,.180,.205,.230,.250,.262,.290],[-.697,-.698,-.699,-.692,-.686,-.684,-.684,-.682,-.680,-.688,-.700,-.716,-.727,-.730,-.7295,-.7300,-.7290,-.7235,-.7140,-.7020,-.6870,-.6745,-.6680,-.6650],.005)
XA,XL0,XL1=.2620,-.578,-.1700                                 # right end of the pan rim; left and right end of the hood front on seam 1
def ZB(x): "rear upper corner of the carbon band"; return ZN+zf(x)-(YB(x)-YL)*TA

def _zfr(x): return np.where(x<XA,ZE(x),ZE(XA)+(ZB(x)-ZB(XA)))
_zx=np.linspace(-.75,.75,3001); _zv=_zfr(_zx); _k=np.arange(-100,101)*.0005; _w=np.exp(-.5*(_k/.015)**2); _w/=_w.sum(); _zs=np.convolve(np.pad(_zv,100,mode='edge'),_w,'valid')
def BR(x): "how broadly the leather rolls over: tight over the shoulder of the trim, one wide sweep towards the right vent"; x=A(x,float); return smooth(x,.250,.430)*(1-.70*smooth(x,.455,.620))
def ZF(x):
    "front row of the top: seam 1, further right the line where the pad begins to roll down to the band; the turn beside the screen is rounded"
    x=A(x,float); a=smooth(x,.075,.115)*(1-smooth(x,.38,.44)); return _zfr(x)*(1-a)+np.interp(x,_zx,_zs)*a-.034*BR(x)
def pdist(q,l,chunk=3000):
    "distance of points q to the open polyline l"
    a=l[:-1]; e=l[1:]-a; n2=np.sum(e*e,1); o=np.empty(len(q))
    for i in range(0,len(q),chunk): w=q[i:i+chunk,None]-a[None]; t=np.clip(np.sum(w*e[None],2)/n2,0,1); o[i:i+chunk]=np.sqrt(np.min(np.sum((w-e[None]*t[...,None])**2,2),1))
    return o
_xs=np.linspace(-.70,XA,420); S1=np.c_[_xs,ZF(_xs)]
def G1(d): return seam(d,.0012,.0011,.0005)
def GRV(x,z):
    "pressed seam lines of the top"
    q=np.c_[np.ravel(x),np.ravel(z)]; o=np.zeros(len(q)); 
    m=(q[:,0]<XA+.01)&(q[:,1]>np.interp(q[:,0],S1[:,0],S1[:,1])-.035)
    if m.any(): o[m]+=G1(pdist(q[m],S1))*(1-smooth(q[m,0],.080,.122))
    return o.reshape(np.shape(x))
def TOP0(x,z): return PADF(x,z)+HOOD(x,z)
def _TOP1(x,z): return TOP0(x,z)+np.interp(x,_rx,_rh)*smooth(A(z,float)-np.interp(x,_rx,_rz),-.038,-.001)
def ZF0(x): "line of the fold before it is opened up"; return ZF(x)+.034*BR(x)
_rx=np.linspace(.20,.72,105)
_ty=tab([.16,.22,.30,.38,.47,.56,.72],[.9042,.9032,.8998,.8950,.8915,.8905,.8905],.015)
_rh=tab(_rx[::4],(smooth(_rx,.22,.31)*np.maximum(0,_ty(_rx)-TOP0(_rx,ZF0(_rx))))[::4],.014)(_rx); _rh[0]=0; _rz=ZF0(_rx)     # the nose of the top falls evenly and is lifted to the upper edge of the right vent, which stands in the leather
# passenger side: the measured points leave waves of about 1 mm, which grazing light shows as smears; one low polynomial carries the whole field from the screen to the door
def _pb(x,z,nx=4,nz=3): u=(x-.44)/.28; v=(z+.80)/.13; return np.stack([u**i*v**j for i in range(nx+1) for j in range(nz+1)],-1)
def _pfit():
    X,W=np.meshgrid(np.linspace(.15,.715,90),np.linspace(0,1,50)); Z=ZF0(X)+(ZR(X)-ZF0(X))*W; B=_pb(X,Z); w=1+3*(W<.03)*(X>.40)+2*(X<.24)-.85*smooth(W,.03,.06)*(1-smooth(W,.16,.24))*(X>.24); return np.linalg.lstsq((B*w[...,None]).reshape(-1,B.shape[-1]),(_TOP1(X,Z)*w).ravel(),rcond=None)[0]
_pc=_pfit()
def TOP(x,z):
    x,z=np.broadcast_arrays(A(x,float),A(z,float)); k=smooth(x,.15,.33); return _TOP1(x,z)*(1-k)+(_pb(x,z)@_pc)*k
def TOPG(x,z): x,z=np.broadcast_arrays(A(x,float),A(z,float)); return TOP(x,z)+GRV(x,z)
def TP(q,g=True): "plan points (x,-z) -> surface"; q=A(q,float); x,z=q[:,0],-q[:,1]; return np.stack([x,TOPG(x,z) if g else TOP(x,z),z],1)
def TN(q,g=True,e=4e-4):
    q=A(q,float); f=lambda d:TP(q+d,g); return nrm(np.cross(f([e,0])-f([-e,0]),f([0,e])-f([0,-e])))
_ux=np.linspace(-.72,.72,721); _uy=TOP(_ux,np.full(721,-.72)); _us=np.r_[0,np.cumsum(np.hypot(np.diff(_ux),np.diff(_uy)))]-.72
def TUV(q): return np.c_[np.interp(q[:,0],_ux,_us),q[:,1]]
# --- mesh inside exact outlines ------------------------------------------------------------------------------------------------
def rs(p,h,closed=False):
    "polyline with steps of about h; corners (over 25 deg) are kept"
    p=A(p,float); 
    if closed: p=np.r_[p,p[:1]]
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; t=nrm(np.diff(p,axis=0)); c=[0]+[i for i in range(1,len(p)-1) if t[i-1]@t[i]<.906]+[len(p)-1]; o=[]
    for a,b in zip(c[:-1],c[1:]): n=max(1,int(np.ceil((s[b]-s[a])/h-.01))); u=np.linspace(s[a],s[b],n+1)[:-1]; o.append(np.stack([np.interp(u,s,p[:,i]) for i in (0,1)],1))
    return np.concatenate(o) if closed else np.concatenate(o+[p[-1:]])
def par(l,d):
    "parallel of an open polyline, d to its left"
    t=nrm(np.gradient(l,axis=0)); return l+np.stack([-t[:,1],t[:,0]],1)*d
def inside(q,loops):
    k=inpoly(loops[0],q)
    for l in loops[1:]: k&=~inpoly(l,q)
    return k
def ldist(q,loops): return np.min([pdist(q,np.r_[l,l[:1]]) for l in loops],0)
def CLOTH(name,loops,fn,nf,mat,h,lines=(),uvf=None,fine=None,part='static',M=None):
    """loops: outline (ccw seen from the normal side) and holes in the parameter plane, already sampled; lines: open polylines that become mesh edges; h spacing;
    fine: callable(q) -> spacing factor < 1 where the surface bends more; fn(q)->points, nf(q)->normals"""
    loops=[A(l,float) for l in loops]; pts=[];E=[];n=0
    for l in loops: k=len(l); pts.append(l); E+=[(n+i,n+(i+1)%k) for i in range(k)]; n+=k
    for l in lines:
        l=A(l,float); ok=inside(l,loops)&(ldist(l,loops)>.0011); e=np.flatnonzero(np.diff(np.r_[0,ok.astype(int),0]))
        for a,b in zip(e[::2],e[1::2]):
            if b-a<2: continue
            pts.append(l[a:b]); E+=[(n+i,n+i+1) for i in range(b-a-1)]; n+=b-a
    B=np.concatenate(pts); lo,hi=loops[0].min(0),loops[0].max(0); g=[]
    for f in ((1.,) if fine is None else (1.,.62)):
        s=h*f; ys=np.arange(lo[1]+s*.4,hi[1],s*.866); 
        q=np.concatenate([np.c_[np.arange(lo[0]+(s*.5 if i%2 else 0),hi[0],s),np.full(len(np.arange(lo[0]+(s*.5 if i%2 else 0),hi[0],s)),y)] for i,y in enumerate(ys)])
        if fine is not None: w=fine(q); q=q[(w>.8) if f==1. else (w<=.8)]
        g.append(q[inside(q,loops)]); 
        c=np.floor(B/(s*.5)).astype(int); d=pdist_pts(g[-1],B,s*.55); g[-1]=g[-1][d]
    Q=np.concatenate([B]+g); r=_cdt([_V2(q) for q in Q],E,[],0,1e-7); vo=A([tuple(v) for v in r[0]]); tr=A([f for f in r[2] if len(f)==3]); c=vo[tr].mean(1); tr=tr[inside(c,loops)]
    a=vo[tr]; ar=(a[:,1,0]-a[:,0,0])*(a[:,2,1]-a[:,0,1])-(a[:,1,1]-a[:,0,1])*(a[:,2,0]-a[:,0,0]); tr[ar<0]=tr[ar<0][:,::-1]; tr=tr[np.abs(ar)>1e-10]
    setn(name,fn(vo),tr,nf(vo),mat,uvf(vo) if uvf else vo,part,M)
def pdist_pts(q,B,r):
    "True where no point of B lies within r"
    o=np.ones(len(q),bool)
    for i in range(0,len(q),2000): o[i:i+2000]=(np.sum((q[i:i+2000,None]-B[None])**2,2)>r*r).all(1)
    return o
def setn(name,V,F,N,mat,UV,part='static',M=None):
    "add a mesh with given normals"
    F=A(F); a=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); F=np.where((np.sum(a*N[F].mean(1),1)<0)[:,None],F[:,::-1],F); add(name,V,F,mat,part,UV=UV,M=M,crease=179); o=OUT[-1]
    if M is not None: V=xf(M,V); N=N@M[:3,:3].T
    k=np.round(V*2e5).astype(np.int64); kd={tuple(a):i for i,a in enumerate(k)}; ix=A([kd.get(tuple(a),-1) for a in np.round(o['V']*2e5).astype(np.int64)]); ok=ix>=0; o['N'][ok]=N[ix[ok]]; t=o['T']; t-=o['N']*np.sum(t*o['N'],1,keepdims=True); o['T']=nrm(t)
def strip_mesh(name,P,mat,N0=None,out=None,N1=None,crease=70,matfn=None,uvo=(0,0)):
    "grid P[n,m,3]; N0/N1 = given normals of the first / last row (joined surfaces shade as one)"
    s=Surf(P); s.sg=1
    if N0 is not None: s.sg=1 if np.sum(s.normals()[:,0]*N0)>0 else -1
    else: s.toward(out)
    s.mesh(name,mat,crease=crease,matfn=matfn,uvo=uvo); o=OUT[-1]
    for N,c in ((N0,0),(N1,-1)):
        if N is None: continue
        k={tuple(a):i for i,a in enumerate(np.round(P[:,c]*2e5).astype(np.int64))}; ix=A([k.get(tuple(a),-1) for a in np.round(o['V']*2e5).astype(np.int64)]); ok=ix>=0; o['N'][ok]=N[ix[ok]]
    return s
def bz2(a,m,b,n):
    "rows of quadratic Bezier curves, a,m,b [k,3] -> [k,n,3] without the first point"
    t=np.linspace(0,1,n+1)[1:][None,:,None]; return (1-t)**2*a[:,None]+2*t*(1-t)*m[:,None]+t*t*b[:,None]
# --- feet of the hood beside the instrument unit (cluster frame, m): outer edge from the top down, measured from the middle XF of the unit's housing ---------------------
XF=.0060; _ft=[(.1938,.0100),(.1918,-.0060),(.1860,-.0240),(.1793,-.0440),(.1727,-.0640),(.1672,-.0800),(.1640,-.0880),(.1595,-.0945),(.1520,-.0985),(.1420,-.1000),(.1245,-.1008)]
def FOOT(sg): p=spl(_ft,40); return np.c_[sg*p[:,0]+XF,p[:,1]]
_ha0=[(.1185,-.1006),(.1115,-.0998),(.1030,-.0980),(.0880,-.0952),(.0620,-.0932),(.0300,-.0926)]             # arch over the column, half
from dash_core import _sym,_bend,_soft,_ray,_hf
# --- front edge of the whole top: one rolled leather lip from the left end over the hood down to the pan ------------------------------------------------
def PANR(x):
    "roll into the pan round the screen foot: P, N, t (off the edge), room, control points m, b"
    e=np.c_[x,-ZE(x)]; P=TP(e); N=TN(e,False); t=np.cross(np.gradient(P,axis=0),N); t=nrm(t*np.sign(t[:,2:3])); t[:,1]*=.4; t=nrm(t); zq=ZB(x+np.where(x>.12,(x-.12)*.10,0))-.0045; room=np.clip((zq-P[:,2])/.012,.12,1)
    return P,N,t,room,P+t*(.0065*room)[:,None],P+t*(.0072*room)[:,None]-[0,.0078,0]
def LIP():
    "leather lip along seam 1 in front of the hood: 9 mm roll over the edge, then back underneath into the dark; its ends equal the roll of the left pad and of the pan"
    x=np.r_[np.linspace(XL0,-.50,26)[:-1],np.linspace(-.50,-.25,54)[:-1],np.linspace(-.25,-.1745,34)]; e=np.c_[x,-ZE(x)]; P=TP(e); N=TN(e,False); T=np.gradient(P,axis=0); t=np.cross(T,N); t=nrm(t*np.sign(t[:,2:3])); dn=nrm(-N*.75+A([0,-.25,0]))
    wl=(1-smooth(x,XL0,XL0+.045))[:,None]; wr=smooth(x,-.232,-.1745)[:,None]; wh=1-wl-wr
    ml=P+t*.0085; bl=np.stack([P[:,0],P[:,1]-.0098,P[:,2]+.0068],1); xr=np.r_[x[-12:],np.linspace(-.1745,-.128,14)[1:]]; q=PANR(xr); pr,tr,rr=P,q[2][11],q[3][11]; tt=nrm(t*(1-wr)+tr*wr); mr=P+tt*(.0065*rr); br=P+tt*(.0072*rr)-[0,.0078,0]
    mh=P+t*.0100; bh=P+t*.0092+dn*.0118; m=ml*wl+mr*wr+mh*wh; b=bl*wl+br*wr+bh*wh; G=bz2(P,m,b,9); G[:,0:3]+=N[:,None]*A([.0009,.0004,.0001])[None,:,None]*(wl+wh)[:,None]
    under=nrm(-t*.8+dn*.6); c=b+under*(.0050*(wh+wl)+.0012*wr); d=b+under*(.0220*(wh+wl)+.0060*wr); strip_mesh('lip',np.concatenate([P[:,None],G,c[:,None],d[:,None]],1),'leatherB',N0=TN(e)); return x,P,b
