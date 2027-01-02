"""Mesh kit for the cabin. Blender coords == car-local coords (X right, Y up, Z back), metres."""
import bpy
import numpy as np
from mathutils.geometry import delaunay_2d_cdt
from mathutils import Vector
MATS=['leatherB','leatherR','perf','suede','carbon','brushed','turned','satin','rubber','dial','glass','display',
 'threadR','threadB','paint','mirror','chrome','belt','carpet','needle','gloss','grille','leatherM','shell','lens','gearwin','knurl','icons','anod','led','glyph']
MI={n:i for i,n in enumerate(MATS)}
PARTS=['static','wheel','padL','padR','nRpm','nSpd','nFuel','nOil','ext','hidden']
PI_={n:i for i,n in enumerate(PARTS)}
OUT=[]   # dicts V,N,T,UV,F,mat,part,name
A=np.asarray
def nrm(v,axis=-1): return v/np.maximum(np.linalg.norm(v,axis=axis,keepdims=True),1e-12)
def frame(o,z,y=(0,1,0)):
    z=nrm(A(z,float)); x=nrm(np.cross(y,z)); y=np.cross(z,x); M=np.eye(4); M[:3,0]=x;M[:3,1]=y;M[:3,2]=z;M[:3,3]=o; return M
def rotm(axis,a,o=(0,0,0)):
    k=nrm(A(axis,float)); K=np.array([[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]]); R=np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
    M=np.eye(4); M[:3,:3]=R; o=A(o,float); M[:3,3]=o-R@o; return M
def trans(*t): M=np.eye(4); M[:3,3]=t; return M
def xf(M,V): V=A(V,float); return V if M is None else V@M[:3,:3].T+M[:3,3]
def add(name,V,F,mat,part='static',UV=None,crease=38,M=None,cuv=None,mats=None,flat=False):
    """V verts, F tris or quads, UV per-vert or cuv per-corner (box projected if both None)."""
    V=xf(M,V); F=A(F,int)
    if M is not None and np.linalg.det(M[:3,:3])<0: F=F[:,::-1]; cuv=None if cuv is None else cuv[:,::-1]
    if len(F)==0: return
    if F.shape[1]==4:
        a=np.linalg.norm(V[F[:,0]]-V[F[:,2]],axis=1)<=np.linalg.norm(V[F[:,1]]-V[F[:,3]],axis=1)
        T1=np.where(a[:,None],F[:,[0,1,2]],F[:,[0,1,3]]); T2=np.where(a[:,None],F[:,[0,2,3]],F[:,[1,2,3]])
        if cuv is not None:
            i1=np.where(a[:,None],[[0,1,2]],[[0,1,3]]); i2=np.where(a[:,None],[[0,2,3]],[[1,2,3]]); r=np.arange(len(F))[:,None]
            cuv=np.concatenate([cuv[r,i1],cuv[r,i2]])
        F=np.concatenate([T1,T2]); 
        if mats is not None: mats=np.concatenate([mats,mats])
    P=V[F]; fn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); ar=np.linalg.norm(fn,axis=1); ok=ar>1e-13
    F=F[ok];P=P[ok];fn=fn[ok]/ar[ok][:,None];ar=ar[ok]
    if cuv is not None: cuv=cuv[ok]
    if mats is not None: mats=A(mats)[ok]
    n=len(F)
    if UV is not None: cuv=A(UV,float)[F]
    if cuv is None:
        ax=np.argmax(np.abs(fn),axis=1); i=np.array([[2,1],[0,2],[0,1]])[ax]; r=np.arange(n)[:,None,None]
        cuv=P[r,np.arange(3)[None,:,None],i[:,None,:]]
    # weld
    q=np.round(V*2e5).astype(np.int64); _,wid=np.unique(q,axis=0,return_inverse=True); wid=wid.reshape(-1); W=wid[F]
    e=[nrm(P[:,(k+1)%3]-P[:,k]) for k in range(3)]
    ang=np.stack([np.arccos(np.clip(np.sum(e[k]*-e[(k+2)%3],1),-1,1)) for k in range(3)],1)
    w=(ang*(ar**(2. if flat else 1.)/ar.max())[:,None]).reshape(-1)
    cv=W.reshape(-1); cf=np.repeat(np.arange(n),3); order=np.argsort(cv,kind='stable'); scv=cv[order]
    st=np.flatnonzero(np.r_[True,scv[1:]!=scv[:-1]]); cnt=np.diff(np.r_[st,len(scv)]); cc=np.cos(np.radians(crease))
    grp=np.repeat(np.arange(len(st)),cnt); pos=np.arange(len(scv))-st[grp]; mx=cnt.max(); pairs=[]
    for k in range(mx):
        m=(k<cnt[grp])&(k!=pos); me=order[m]; ot=order[st[grp[m]]+k]; d=np.sum(fn[cf[me]]*fn[cf[ot]],1)>cc; pairs.append((me[d],ot[d]))
    me=np.concatenate([p[0] for p in pairs]); ot=np.concatenate([p[1] for p in pairs]); lab=np.arange(3*n)
    for _ in range(6): # smooth groups = connected faces around the vertex
        l2=lab.copy(); np.minimum.at(l2,me,lab[ot]); 
        if (l2==lab).all(): break
        lab=l2
    N0=np.zeros((3*n,3)); np.add.at(N0,lab,fn[cf]*w[:,None]); N=N0[lab]
    N=nrm(N)
    # tangent
    d1=cuv[:,1]-cuv[:,0]; d2=cuv[:,2]-cuv[:,0]; det=d1[:,0]*d2[:,1]-d2[:,0]*d1[:,1]; s=np.where(det<0,-1.,1.)
    T=(P[:,1]-P[:,0])*d2[:,1:2]-(P[:,2]-P[:,0])*d1[:,1:2]; T=nrm(T*s[:,None]+1e-15); Tc=np.repeat(T,3,0)
    key=np.concatenate([cv[:,None],np.round(N*300),np.round(cuv.reshape(-1,2)*1e4),np.repeat(s,3)[:,None]],1).astype(np.int64)
    if mats is not None: key=np.concatenate([key,np.repeat(mats,3)[:,None]],1)
    _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
    TT=np.zeros((len(ix),3)); np.add.at(TT,inv,Tc); Nn=N[ix]; TT-=Nn*np.sum(TT*Nn,1,keepdims=True); bad=np.linalg.norm(TT,axis=1)<1e-6
    TT[bad]=np.cross(Nn[bad],[0.3,0.9,0.1]); TT=nrm(TT)
    mm=np.full(len(ix),MI[mat]) if mats is None else np.repeat(mats,3)[ix]
    OUT.append(dict(name=name,V=P.reshape(-1,3)[ix],N=Nn,T=TT,S=np.repeat(s,3)[ix],UV=cuv.reshape(-1,2)[ix],F=inv.reshape(-1,3),mat=mm.astype(np.uint8),part=PI_[part]))
class Surf:
    """Grid surface P[n,m,3] with parameters su[n], sv[m]; closed directions wrap without duplicates."""
    def __init__(s,P,su=None,sv=None,cu=False,cv=False):
        s.P=A(P,float); s.n,s.m=s.P.shape[:2]; s.cu,s.cv=cu,cv
        s.su=np.arange(s.n,dtype=float) if su is None else A(su,float); s.sv=np.arange(s.m,dtype=float) if sv is None else A(sv,float); s.sg=1
    def normals(s):
        P=s.P
        def g(ax,c):
            if c: return np.roll(P,-1,ax)-np.roll(P,1,ax)
            return np.gradient(P,axis=ax)
        return nrm(np.cross(g(0,s.cu),g(1,s.cv)))*s.sg
    def outward(s,c):
        "choose sign so normals point away from point/callable c"
        d=s.P-A(c); s.sg=1; s.sg=1 if np.sum(s.normals()*d)>0 else -1; return s
    def toward(s,c): s.outward(c); s.sg*=-1; return s
    def disp(s,h): s.P=s.P+s.normals()*A(h)[...,None]; return s
    def uv(s,snap=(0,0)):
        P=s.P; Pu=np.concatenate([P,P[:1]],0) if s.cu else P; Pu=np.concatenate([Pu,Pu[:,:1]],1) if s.cv else Pu
        a=np.linalg.norm(np.diff(Pu,axis=0),axis=2).mean(1); b=np.linalg.norm(np.diff(Pu,axis=1),axis=2).mean(0)
        a=np.r_[0,np.cumsum(a)]; b=np.r_[0,np.cumsum(b)]
        if snap[0]: a*=max(1,round(a[-1]/snap[0]))*snap[0]/a[-1]
        if snap[1]: b*=max(1,round(b[-1]/snap[1]))*snap[1]/b[-1]
        return Pu,a,b
    def mesh(s,name,mat,part='static',M=None,mask=None,matfn=None,snap=(0,0),swap=False,crease=38,uvo=(0,0)):
        Pu,a,b=s.uv(snap); n,m=Pu.shape[:2]; i,j=np.meshgrid(np.arange(n-1),np.arange(m-1),indexing='ij')
        F=np.stack([i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1],-1)
        if s.sg<0: F=F[...,::-1]
        su=(s.su[:n-1]+np.r_[s.su,2*s.su[-1]-s.su[-2]][1:n])/2 if s.cu else (s.su[1:]+s.su[:-1])/2
        sv=(s.sv[:m-1]+np.r_[s.sv,2*s.sv[-1]-s.sv[-2]][1:m])/2 if s.cv else (s.sv[1:]+s.sv[:-1])/2
        SU,SV=np.meshgrid(su,sv,indexing='ij'); k=np.ones(SU.shape,bool)
        C=(Pu[:-1,:-1]+Pu[1:,1:]+Pu[1:,:-1]+Pu[:-1,1:])/4
        if mask is not None: k&=mask(SU,SV,C)
        mats=matfn(SU,SV,C)[k] if matfn else None
        U,W=np.meshgrid(a+uvo[0],b+uvo[1],indexing='ij'); UV=np.stack([W,U] if swap else [U,W],-1).reshape(-1,2)
        add(name,Pu.reshape(-1,3),F[k],mat,part,UV=UV,M=M,mats=mats,crease=crease); return s
    def at(s,u,v):
        u=A(u,float);v=A(v,float)
        def ix(p,g,c,n):
            f=np.interp(p,g,np.arange(n)); i=np.clip(np.floor(f).astype(int),0,n-2); return i,f-i
        i,fu=ix(u,s.su,s.cu,s.n); j,fv=ix(v,s.sv,s.cv,s.m); Nn=s.normals()
        def bl(Q): return (Q[i,j]*((1-fu)*(1-fv))[:,None]+Q[i+1,j]*(fu*(1-fv))[:,None]+Q[i,j+1]*((1-fu)*fv)[:,None]+Q[i+1,j+1]*(fu*fv)[:,None])
        return bl(s.P),nrm(bl(Nn))
    def stitch(s,name,u,v,mat='threadR',part='static',M=None,keep=None,**k):
        p,n=s.at(u,v)
        if keep is not None:
            kk=keep(p); 
            ed=np.flatnonzero(np.diff(np.r_[0,kk.astype(int),0])); 
            for a,b in zip(ed[::2],ed[1::2]):
                if b-a>2: stitches(name,p[a:b],n[a:b],mat,part,M,**k)
        else: stitches(name,p,n,mat,part,M,**k)
        return s
def resample(p,n,pitch,closed=False):
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; k=max(2,int(round(d[-1]/pitch))); t=np.linspace(0,d[-1],k+1)
    f=lambda q:np.stack([np.interp(t,d,q[:,i]) for i in range(3)],1); return f(p),nrm(f(n))
def stitches(name,p,n,mat,part='static',M=None,pitch=.0048,L=.0038,r=.00042,lift=.00025,sides=4,slant=0,width=0):
    """thread run along polyline p with surface normals n; width>0 = cross stitches over a seam"""
    q,nn=resample(A(p),A(n),pitch); a=q[:-1]; b=q[1:]; no=nrm(nn[:-1]+nn[1:]); t=nrm(b-a); mid=(a+b)/2; sd=np.cross(no,t)
    if width: 
        sg=np.where(np.arange(len(a))%2==0,1,-1)[:,None] if slant==2 else 1
        ax=nrm(sd*width+t*pitch*.45*sg); L=np.hypot(width,pitch*.45*1)
    else: ax=nrm(t+sd*slant)
    sd=np.cross(no,ax); ts=A([0,.17,.83,1.])-.5; hs=A([-r*1.9,r*.65,r*.65,-r*1.9])+lift; rs=A([.8,1,1,.8])*r
    an=np.arange(sides)/sides*2*np.pi+.3; k=len(a)
    c=mid[:,None]+ax[:,None]*(ts*L)[None,:,None]+no[:,None]*hs[None,:,None]
    V=c[:,:,None]+(sd[:,None,None]*np.cos(an)[None,None,:,None]+no[:,None,None]*np.sin(an)[None,None,:,None])*rs[None,:,None,None]
    i,j=np.meshgrid(np.arange(3),np.arange(sides),indexing='ij'); f=np.stack([i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j],-1).reshape(-1,4)
    F=(f[None]+(np.arange(k)*4*sides)[:,None,None]).reshape(-1,4); UV=np.stack([np.broadcast_to(ts*L,(k,4))[:,:,None]+np.zeros(sides),np.broadcast_to(an*r,(k,4,sides))],-1).reshape(-1,2)
    V=V.reshape(-1,3); fn=np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,3]]-V[F[0,0]])
    if np.dot(fn,V[F[0,0]]-c[0,0])<0: F=F[:,::-1]
    add(name,V,F,mat,part,UV=UV,M=M,crease=175)
def sweep(path,prof,up=(0,1,0),closed=False,X=None,Y=None):
    """profile [m,2] or [n,m,2] in (X=side,Y=up') frame along path"""
    p=A(path,float); t=nrm(np.roll(p,-1,0)-np.roll(p,1,0)) if closed else nrm(np.gradient(p,axis=0))
    if X is None: X=nrm(np.cross(t,np.broadcast_to(A(up,float),p.shape))) 
    if Y is None: Y=np.cross(X,t)
    pr=A(prof,float); pr=np.broadcast_to(pr,(len(p),)+pr.shape) if pr.ndim==2 else pr
    return p[:,None]+X[:,None]*pr[...,0:1]+Y[:,None]*pr[...,1:2]
def lathe(name,prof,mat,M=None,part='static',seg=64,crease=32,swap=False,arc=None,uvf=None):
    """prof [(r,z)] from outer/back to front; axis +Z"""
    pr=A(prof,float); a=np.arange(seg)/seg*2*np.pi; P=np.stack([pr[None,:,0]*np.cos(a)[:,None],pr[None,:,0]*np.sin(a)[:,None],np.broadcast_to(pr[:,1],(seg,len(pr)))],-1)
    Pu=np.concatenate([P,P[:1]]); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pr,axis=0),axis=1))]; m=len(pr); rr=max(pr[:,0].max(),1e-4)
    i,j=np.meshgrid(np.arange(seg),np.arange(m-1),indexing='ij'); F=np.stack([i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1],-1).reshape(-1,4)
    U=np.broadcast_to((np.arange(seg+1)/seg*2*np.pi*rr)[:,None],(seg+1,m)); W=np.broadcast_to(s,(seg+1,m)); add(name,Pu.reshape(-1,3),F,mat,part,UV=np.stack([U,W],-1).reshape(-1,2) if uvf is None else uvf(Pu.reshape(-1,3)),M=M,crease=crease)
def fillet(pts,r,seg=6):
    "closed polygon with rounded corners; r scalar or list"
    p=A(pts,float); n=len(p); r=np.broadcast_to(r,(n,)); o=[]
    for i in range(n):
        a,b,c=p[i-1],p[i],p[(i+1)%n]; u=nrm(a-b); v=nrm(c-b); h=np.arccos(np.clip(u@v,-1,1))/2; 
        if r[i]<=0 or h>1.56: o.append(b); continue
        d=min(r[i]/np.tan(h),.49*np.linalg.norm(a-b),.49*np.linalg.norm(c-b)); rr=d*np.tan(h); ce=b+nrm(u+v)*rr/np.sin(h); s=b+u*d-ce; e=b+v*d-ce
        w=np.pi-2*h; 
        for k in range(seg+1):
            t=k/seg; o.append(ce+(np.sin((1-t)*w)*s+np.sin(t*w)*e)/np.sin(w))
    o=A(o); k=np.linalg.norm(o-np.roll(o,1,0),axis=1)>1e-6; return o[k]
def rrect(w,h,r,seg=6): return fillet([(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)],r,seg)
def area2(p): return .5*np.sum(p[:,0]*np.roll(p[:,1],-1)-np.roll(p[:,0],-1)*p[:,1])
def ccw(p): p=A(p,float); return p if area2(p)>0 else p[::-1]
def inset(p,d):
    "inset ccw polygon by d"
    e=nrm(np.roll(p,-1,0)-p); n=np.stack([-e[:,1],e[:,0]],1); m=n+np.roll(n,1,0); m=nrm(m); c=np.maximum(np.sum(m*n,1,keepdims=True),.35); return p+m*d/c
def inpoly(p,q):
    x,y=q[:,0:1],q[:,1:2]; a=p; b=np.roll(p,-1,0); c=((a[:,1]>y)!=(b[:,1]>y))&(x<(b[:,0]-a[:,0])*(y-a[:,1])/(b[:,1]-a[:,1]+1e-30)+a[:,0]); return c.sum(1)%2==1
def densify(p,d):
    o=[]
    for i in range(len(p)):
        a,b=p[i],p[(i+1)%len(p)]; k=max(1,int(np.ceil(np.linalg.norm(b-a)/d))); o+= [a+(b-a)*t/k for t in range(k)]
    return A(o)
def plate(name,outer,mat,t,holes=(),bevel=.0008,segs=3,part='static',M=None,bend=None,grid=0,back=True,crease=30,wall=None):
    """bevelled plate, front face at z=0, thickness t (to -t). bend(V)->V deforms local coords. wall: material for the hole/edge band"""
    loops=[ccw(outer)]+[ccw(h)[::-1] for h in holes]
    if grid: loops=[densify(l,grid) for l in loops]
    an=np.linspace(0,np.pi/2,segs+1); rings=[(bevel*(1-np.sin(a)),-bevel*(1-np.cos(a))) for a in an]   # inset, z
    V=[];F=[];n=0; cap=[]
    for l in loops:
        rs=[np.c_[inset(l,d),np.full(len(l),z)] for d,z in rings]; rs.append(np.c_[l,np.full(len(l),-t+bevel)])
        if back: rs+= [np.c_[inset(l,d),np.full(len(l),-t-z)] for d,z in rings[::-1][1:]]
        k=len(l); i=np.arange(k); V+=rs
        for a in range(len(rs)-1): F.append(np.stack([n+a*k+i,n+(a+1)*k+i,n+(a+1)*k+(i+1)%k,n+a*k+(i+1)%k],1))
        cap.append((n,n+(len(rs)-1)*k,k)); n+=k*len(rs)
    V=np.concatenate(V); F=np.concatenate(F)
    ptsi=np.concatenate([np.arange(c[0],c[0]+c[2]) for c in cap]); P2=V[ptsi][:,:2]; e=[];o=0
    for c in cap: e+=[(o+i,o+(i+1)%c[2]) for i in range(c[2])]; o+=c[2]
    ex=np.zeros((0,2))
    if grid:
        lo,hi=P2.min(0),P2.max(0); gx=np.arange(lo[0]+grid/2,hi[0],grid); gy=np.arange(lo[1]+grid/2,hi[1],grid); g=np.stack(np.meshgrid(gx,gy),-1).reshape(-1,2)
        L0=[P2[a:b] for a,b in zip(np.cumsum([0]+[c[2] for c in cap])[:-1],np.cumsum([c[2] for c in cap]))]; k=inpoly(L0[0],g)
        for h in L0[1:]: k&=~inpoly(h,g)
        g=g[k]; 
        if len(g): d=np.min(np.linalg.norm(g[:,None]-P2[None],axis=2),1); ex=g[d>grid*.45]
    Q=np.concatenate([P2,ex]); r=delaunay_2d_cdt([Vector(q) for q in Q],e,[],0,1e-7); vo=np.array([tuple(v) for v in r[0]]); tr=np.array([f for f in r[2] if len(f)==3])
    c=vo[tr].mean(1); a=0; k=None
    for cc in cap:
        L=P2[a:a+cc[2]]; a+=cc[2]; ins=inpoly(L,c); k=ins if k is None else k&~ins
    tr=tr[k]; ar=np.cross(np.c_[vo[tr[:,1]]-vo[tr[:,0]],np.zeros(len(tr))],np.c_[vo[tr[:,2]]-vo[tr[:,0]],np.zeros(len(tr))])[:,2]; tr[ar<0]=tr[ar<0][:,::-1]
    V=np.concatenate([V,np.c_[vo,np.zeros(len(vo))]]); FF=[np.c_[tr+n]] 
    if back: V=np.concatenate([V,np.c_[vo,np.full(len(vo),-t)]]); FF.append(tr[:,::-1]+n+len(vo))
    tri=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]]+FF); UV=V[:,:2].copy(); 
    # side walls: uv by z
    nw=n; ms=None
    if wall is not None: ms=np.full(len(tri),MI[mat]); ms[:2*len(F)]=MI[wall]
    if bend is not None: V=bend(V)
    cu=UV[tri]; add(name,V,tri,mat,part,M=M,cuv=cu,crease=crease,mats=ms,flat=True)
def tube(name,path,r,mat,part='static',M=None,seg=16,up=(0,1,0),caps=True,crease=60):
    p=A(path,float); r=np.broadcast_to(r,(len(p),)).astype(float)
    if caps:
        t0=nrm(p[0]-p[1]); t1=nrm(p[-1]-p[-2]); a=np.linspace(0,np.pi/2,5)[1:]
        p=np.concatenate([[p[0]+t0*r[0]*np.sin(x)*.999 for x in a[::-1]],p,[p[-1]+t1*r[-1]*np.sin(x)*.999 for x in a]]); r=np.r_[[r[0]*max(np.cos(x),.002) for x in a[::-1]],r,[r[-1]*max(np.cos(x),.002) for x in a]]
    an=np.arange(seg)/seg*2*np.pi; pr=np.stack([np.cos(an),np.sin(an)],1)[None]*r[:,None,None]; s=Surf(sweep(p,pr,up),cv=True); c=p[:,None]; s.outward(c); s.mesh(name,mat,part,M=M,crease=crease); return s
def rbox(name,size,r,mat,M=None,part='static',seg=4,sub=1,crease=50,box=None):
    "box with fully rounded edges, centred"
    h=A(size,float)/2; r=min(r,h.min()*.999); a=np.linspace(0,np.pi/2,seg+1); k=[]
    def ax(H): 
        c=H-r; q=[-c-r*np.cos(x) for x in a]; m=list(np.linspace(-c,c,sub+2)[1:-1]) if c>1e-6 else []; return A(q+m+[-x for x in q[::-1]])
    V=[];F=[];n=0
    for d in range(3):
        for sg in (-1,1):
            e=[(d+1)%3,(d+2)%3]; g0,g1=np.meshgrid(ax(h[e[0]]),ax(h[e[1]]),indexing='ij'); P=np.zeros(g0.shape+(3,)); P[...,e[0]]=g0;P[...,e[1]]=g1;P[...,d]=sg*h[d]
            c=np.clip(P,-(h-r),(h-r)); 
            # project on rounded box
            dd=P-c; dd=dd/np.maximum(np.linalg.norm(dd,axis=-1,keepdims=True),1e-9); P=c+dd*r
            a0,b0=g0.shape; i,j=np.meshgrid(np.arange(a0-1),np.arange(b0-1),indexing='ij'); f=np.stack([i*b0+j,(i+1)*b0+j,(i+1)*b0+j+1,i*b0+j+1],-1).reshape(-1,4)
            V.append(P.reshape(-1,3)); F.append((f if sg>0 else f[:,::-1])+n); n+=a0*b0
    V=np.concatenate(V); UV=None if (max(size)>.06 if box is None else box) else np.stack([V[:,0]+.7*V[:,2],V[:,1]+.5*V[:,2]],1)
    add(name,V,np.concatenate(F),mat,part,UV=UV,M=M,crease=crease)
def sell(a,b,n,k,ph=0):
    t=np.arange(k)/k*2*np.pi+ph; c,s=np.cos(t),np.sin(t); return np.stack([a*np.sign(c)*np.abs(c)**(2/n),b*np.sign(s)*np.abs(s)**(2/n)],1)
def seam(d,depth=.0016,w=.0012,bulge=.0006,bw=.006):
    "leather seam cross-section: groove + pillow shoulders; d = signed distance (m)"
    d=np.abs(d); return -depth*np.exp(-(d/w)**2)+bulge*np.exp(-((d-bw*.7)/(bw*.6))**2)
def spl(pts,n):
    "Catmull-Rom through pts (k,d), n samples by arc length"
    p=A(pts,float); q=np.concatenate([[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]); o=[]
    for i in range(1,len(q)-2):
        t=np.linspace(0,1,40,endpoint=False)[:,None]; a,b,c,d=q[i-1],q[i],q[i+1],q[i+2]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    o=np.concatenate(o+[p[-1:]]); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(o,axis=0),axis=1))]; t=np.linspace(0,s[-1],n); return np.stack([np.interp(t,s,o[:,i]) for i in range(o.shape[1])],1)
def ws(u,v):
    "windscreen inner surface, u -1..1 across, v 0 (base) .. 1 (top). Shared with src/cockpit.js"
    u,v=np.broadcast_arrays(A(u,float),A(v,float)); b=.014*np.sin(np.pi*v)
    return np.stack([u*(.70+(.545-.70)*v),.93+.38*v-.022*u*u*v+b*.91,-1.05+.85*v+u*u*(.20-.10*v)-b*.41],-1)
def side_x(y): return .768-.18*(A(y,float)-.92)/.37
def cat():
    "concatenate all parts"
    o={}; b=0; F=[]
    for d in OUT: F.append(d['F']+b); b+=len(d['V'])
    o['F']=np.concatenate(F).astype(np.uint32)
    for k in 'V','N','T','S','UV','mat': o[k]=np.concatenate([d[k] for d in OUT])
    o['part']=np.concatenate([np.full(len(d['V']),d['part'],np.uint8) for d in OUT]); return o
# --- round 3 helpers: icons and buttons -------------------------------------------------
import json as _json, os as _os
ATLAS=_json.load(open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'atlas.json'))); ICONS=ATLAS['icons']
def cell(name):
    "(u0,v0) of an icon cell; cell size is 1/8, v runs down"
    i=ICONS[name] if isinstance(name,str) else int(name); return (i%8)/8.,(i//8)/8.
def _patch(name,s,M,part,mat,zfun,k,rot=0):
    u0,v0=cell(name); g=np.linspace(-.5,.5,k+1); X,Y=np.meshgrid(g,g,indexing='ij'); Z=zfun(X*s,Y*s) if zfun else 0*X
    i,j=np.meshgrid(np.arange(k),np.arange(k),indexing='ij'); m=k+1; F=np.stack([i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1],-1).reshape(-1,4); e=.004
    a,b=X*np.cos(rot)+Y*np.sin(rot),-X*np.sin(rot)+Y*np.cos(rot)
    add('glyph',np.stack([X*s,Y*s,Z],-1).reshape(-1,3),F,mat,part,UV=np.stack([u0+np.clip(a+.5,e,1-e)/8,v0+np.clip(.5-b,e,1-e)/8],-1).reshape(-1,2),M=M)
def glyph(name,w,h,M,part='static',mat='glyph',rot=0):
    "flat icon quad centred on frame M, +Z towards the viewer, +Y up; square of side min(w,h). Put it 0.05-0.1 mm above the surface."
    _patch(name,min(w,h),M,part,mat,None,1,rot)
def loft(name,loops,mat,M=None,part='static',cap=None,crease=32):
    "closed loops [(k,3)...] from the back/outside to the front/inside, each ccw seen from +Z; cap = apex point that closes the last loop"
    L=A(loops,float); n,k=L.shape[:2]; i,j=np.meshgrid(np.arange(n-1),np.arange(k),indexing='ij'); F=np.stack([i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j],-1).reshape(-1,4); V=L.reshape(-1,3)
    F=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]])
    if cap is not None: q=np.arange(k); F=np.concatenate([F,np.stack([(n-1)*k+q,(n-1)*k+(q+1)%k,np.full(k,len(V))],1)]); V=np.concatenate([V,[cap]])
    add(name,V,F,mat,part,UV=np.stack([V[:,0]+.7*V[:,2],V[:,1]+.5*V[:,2]],1),M=M,crease=crease)
def btn(w,h,M,icon=None,r=.0022,H=.0016,dome=.00035,isz=None,mat='satin',ring='brushed',rw=.0005,part='static',shape=None,rot=0,seg=4,bev=.0006):
    """Convex black button. Frame M: origin on the panel surface at the button centre, +Z out, +Y up. w,h outer size (round button: w==h, r=w/2).
    ring = material of the thin ring round it (None = no ring), rw = ring width, icon = atlas name, isz = icon side (default .62*min(w,h)).
    shape = own closed outline (k,2) instead of the rounded rectangle."""
    if shape is not None: o=ccw(shape)
    else: r=min(r,min(w,h)/2*.999); o=rrect(w,h,r,seg if r<min(w,h)*.45 else max(seg,8))
    mid=(o.max(0)+o.min(0))/2; hw,hh=np.ptp(o,axis=0)/2
    D=.72*min(hw,hh); zd=lambda d:H+dome*(1-(1-np.clip(d/D,0,1))**2); zt_=lambda x,y:zd(np.minimum(hw-np.abs(x-mid[0]),hh-np.abs(y-mid[1])))
    at=lambda p,z:np.c_[p,np.broadcast_to(z,(len(p),))]; L=[at(o,-.0012),at(o,H-bev)]
    for a in (30,60,90): t=np.radians(a); L.append(at(inset(o,bev*(1-np.cos(t))),zd(0)-bev*(1-np.sin(t))))
    for d in (bev+(D-bev)*.25,bev+(D-bev)*.55,D): L.append(at(mid+(o-mid)*[1-d/hw,1-d/hh],zd(d)))
    loft('btn',L,mat,M,part,cap=(mid[0],mid[1],H+dome),crease=40)
    if ring:
        g=.00025; of=lambda d:inset(o,-d); loft('btn_ring',[at(of(g+rw),-.0004),at(of(g+rw),.0006),at(of(g+rw*.72),.0009),at(of(g+rw*.28),.0009),at(of(g),.0006),at(of(g),-.0008)],ring,M,part,crease=50)
    if icon is not None: _patch(icon,isz or .62*2*min(hw,hh),(np.eye(4) if M is None else M)@trans(mid[0],mid[1],.00007),part,'glyph',lambda x,y:zt_(x+mid[0],y+mid[1]),6,rot)
