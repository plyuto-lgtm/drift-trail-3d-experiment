"""Upholstery helpers: tensor-product ring surfaces from control loops, quilted inserts, cheap thread."""
from kit import *
from scipy.interpolate import CubicSpline, RBFInterpolator, Akima1DInterpolator, CubicHermiteSpline
def cum(P,ax):
    "arc length along axis ax"
    d=np.linalg.norm(np.diff(P,axis=ax),axis=-1); z=np.zeros_like(np.take(d,[0],axis=ax)); return np.concatenate([z,np.cumsum(d,axis=ax)],axis=ax)
OFF=(.0010,.0024,.0048,.0085)
def lines(L,step,fine=(),off=OFF,far=None,add=()):
    "parameter samples 0..L every ~step, refined with symmetric offsets around the values in fine"
    fo=[(f if isinstance(f,tuple) else (f,off)) for f in fine]; keep=[np.clip(f+A(sorted({0.,*q,*[-x for x in q]})),0,L) for f,q in fo]; g=np.linspace(0,L,max(2,int(round(L/step))+1)); g=g if far is None else np.r_[np.linspace(0,far,max(2,int(round(far/step))+1)),np.linspace(far,L,max(2,int(round((L-far)/step/2.6))+1))[1:]]; 
    for a,b,c in add: g=np.r_[g[(g<a-c*.6)|(g>b+c*.6)],np.linspace(a,b,int(round((b-a)/c))+1)]
    for f,q in fo: g=g[np.abs(g-f)>max(q,default=0)+min([step]+[c for a,b,c in add if a<=f<=b])*.45]
    g=np.r_[g,0,L,*keep]; g=np.unique(np.round(g,6)); return g[np.r_[True,np.diff(g)>3e-4]]
class Ring:
    """Closed ring surface. cols[K][J]=(x,y,z): K half columns from the centre line (x=0) round to the centre line again, mirrored in x;
    J loops from the insert seam outwards, over the edge, to the back. s runs round, t runs across (both ~ metres)."""
    def __init__(R,cols,sstep=.011,tstep=.010,tfine=(),sfine=(),far=None,wob=.0010,seed=1,mirror=True,ak=False,off=OFF,sadd=(),pieces=()):
        R.ak=ak; R.pieces=pieces
        C=A(cols,float); K,J=C.shape[:2]
        if mirror: C=np.concatenate([C,(C[1:-1]*[-1,1,1])[::-1]])
        M=len(C); R.C=C; tk=np.r_[0,np.cumsum(np.maximum(np.linalg.norm(np.diff(C,axis=1),axis=2).mean(0),.004))]; R.tk=tk
        Cc=np.concatenate([C,C[:1]]); sk=np.r_[0,np.cumsum(np.maximum(np.linalg.norm(np.diff(Cc,axis=0),axis=2)[:,:max(3,J-3)].mean(1),.01))]; R.sk=sk; R.S=sk[-1]
        ix=lambda i,k:(ix(i[0],k),i[1]) if isinstance(i,tuple) else k[i] if isinstance(i,int) else i; tv=lines(tk[-1],tstep,[ix(i,tk) for i in tfine],off=off,far=None if far is None else tk[far]); sv=lines(sk[-1],sstep,[ix(i,sk) for i in sfine],off=off,add=[(ix(a,sk),ix(b,sk),c) for a,b,c in sadd])[:-1]; R.tv,R.sv=tv,sv
        R.ft=CubicSpline(tk,C,axis=1,bc_type='natural'); P=R.ev(sv,tv)
        if wob:
            rs=np.random.RandomState(seed); w=0
            for i in range(7): k=rs.normal(size=3); k=k/np.linalg.norm(k)*2*np.pi/rs.uniform(.07,.16); w=w+np.sin((P*[1,1,1])@k+rs.uniform(0,6.28))
            R.w=w/7**.5*wob
        else: R.w=0
        R.s=Surf(P,su=sv,sv=tv,cu=True); R.h=np.zeros(P.shape[:2])+R.w*np.clip(tv/.02,0,1)[None]
        R.P0=P; R.lt=cum(P,1); q=np.concatenate([P,P[:1]]); R.ls=cum(q,0)
    def ev(R,s,t):
        P=R.ft(t); Q=np.concatenate([P,P[:1]])
        if not R.ak: return CubicSpline(R.sk,Q,axis=0,bc_type='periodic')(s)
        k=R.sk; L=k[-1]; n=len(k)-1; w=4; kk=np.concatenate([k[n-w:n]-L,k,k[1:w+1]+L]); QQ=np.concatenate([Q[n-w:n],Q,Q[1:w+1]]); f=Akima1DInterpolator(kk,QQ,axis=0,method='makima')
        if not R.pieces: return f(s)
        d=f(k,1)   # smooth pieces (column ranges) get curvature-continuous splines; the gaps between them are joined with matching slopes
        for a,b in R.pieces: d[a:b+1]=CubicSpline(k[a:b+1],Q[a:b+1],axis=0,bc_type='natural')(k[a:b+1],1)
        d[-1]=d[0]; return CubicHermiteSpline(k,Q,d,axis=0)(np.mod(s,L))
    def orient(R,c): R.s.outward(c); return R
    def dt(R,j):
        "signed arc distance across the ring from loop j"
        t0=R.tk[j] if isinstance(j,int) else j; b=A([np.interp(t0,R.tv,l) for l in R.lt]); return R.lt-b[:,None]
    def seam(R,j,depth=.0022,w=.0014,bulge=.0010,bw=.008): R.h=R.h+seam(R.dt(j),depth,w,bulge,bw); return R
    def ds(R,k):
        s0=R.sk[k] if isinstance(k,int) else k; l=R.ls[:-1]; b=A([np.interp(s0,R.sv,l[:,j]) for j in range(l.shape[1])]); d=l-b[None]; L=R.ls[-1][None]; return (d+L/2)%L-L/2
    def cross(R,k,t0,t1,depth=.0020,**a):
        "seam across the ring at column k between t0 and t1"
        f=1/(1+np.exp(-(R.tv-t0)/.002))/(1+np.exp((R.tv-t1)/.002)); R.h=R.h+seam(R.ds(k),depth,**a)*f[None]; return R
    def done(R): R.s.disp(R.h); return R
    def loop(R,j,off=0.,rng=None,n=700):
        "polyline (points, normals) at arc distance off from loop j; rng=(s0,s1) in columns"
        d=R.dt(j); tq=A([np.interp(off,d[i],R.tv) for i in range(len(R.sv))]); s=np.linspace(0,R.S,n) if rng is None else np.linspace(rng[0],rng[1],n)
        sm=s%R.S; t=np.interp(sm,np.r_[R.sv,R.S],np.r_[tq,tq[0]]); return R.at(sm,t)
    def at(R,s,t):
        S=R.s; P=np.concatenate([S.P,S.P[:1]]); N=S.normals(); N=np.concatenate([N,N[:1]]); u=np.r_[R.sv,R.S]; s=A(s,float); t=A(t,float)
        i=np.clip(np.searchsorted(u,s,'right')-1,0,len(u)-2); fu=(s-u[i])/(u[i+1]-u[i]); j=np.clip(np.searchsorted(R.tv,t,'right')-1,0,len(R.tv)-2); fv=(t-R.tv[j])/(R.tv[j+1]-R.tv[j])
        def bl(Q): return Q[i,j]*((1-fu)*(1-fv))[:,None]+Q[i+1,j]*(fu*(1-fv))[:,None]+Q[i,j+1]*((1-fu)*fv)[:,None]+Q[i+1,j+1]*(fu*fv)[:,None]
        return bl(P),nrm(bl(N))
def thread(name,mid,ax,no,mat='threadR',part='static',M=None,L=.0039,r=.00044,lift=.0001,lite=True):
    "one stitch per row of mid (points), ax (directions), no (normals): 8 triangles, or 4 with lite"
    mid,ax,no=A(mid,float),nrm(A(ax,float)),nrm(A(no,float)); k=len(mid)
    if k==0: return
    sd=nrm(np.cross(no,ax)); e=ax*L/2; b=no*(lift-r*.9); f=ax*L*.30; tp=no*(lift+r*.95); lw=no*(lift-r*.35)
    if lite:
        # half-round dash: two long faces that meet in a ridge, the ridge a little shorter
        r=r*1.25; g=ax*L*.44; e=ax*L*.52; lw=no*(lift-r*.5); tp=no*(lift+r*.95); V=np.stack([mid-e+sd*r+lw,mid+e+sd*r+lw,mid+g+tp,mid-g+tp,mid-e-sd*r+lw,mid+e-sd*r+lw],1); T=A([(0,1,2),(0,2,3),(3,2,5),(3,5,4)]); F=(T[None]+(np.arange(k)*6)[:,None,None]).reshape(-1,3); q=V[0]; n0=np.cross(q[1]-q[0],q[2]-q[0])
        if np.dot(n0,no[0]+sd[0])<0: F=F[:,::-1]
        u=A([-.52,.52,.44,-.44,-.52,.52])*L; w=A([-1,-1,0,0,1,1])*r*1.4; add(name,V.reshape(-1,3),F,mat,part,UV=np.stack([np.tile(u,k),np.tile(w,k)],1),M=M,crease=175); return
    V=np.stack([mid-e+b, mid-f+sd*r+lw, mid-f+tp, mid-f-sd*r+lw, mid+f+sd*r+lw, mid+f+tp, mid+f-sd*r+lw, mid+e+b],1)
    T=A([(0,2,1),(0,3,2),(1,2,5),(1,5,4),(2,3,6),(2,6,5),(7,4,5),(7,5,6)]); F=(T[None]+(np.arange(k)*8)[:,None,None]).reshape(-1,3)
    q=V[0]; n0=np.cross(q[2]-q[1],q[5]-q[1]); 
    if np.dot(n0,no[0]+sd[0])<0: F=F[:,::-1]
    u=A([-.5,-.3,-.3,-.3,.3,.3,.3,.5])*L; w=A([0,-1,0,1,-1,0,1,0])*r*1.4; UV=np.stack([np.tile(u,k),np.tile(w,k)],1); add(name,V.reshape(-1,3),F,mat,part,UV=UV,M=M,crease=175)
def run(name,p,n,mat='threadR',pitch=.0049,**k):
    "a row of stitches along a polyline"
    q,nn=resample(A(p),A(n),pitch); thread(name,(q[1:]+q[:-1])/2,q[1:]-q[:-1],nn[1:]+nn[:-1],mat,**k)
def col(R,s0,t,off=0.):
    "points on the ring along a column (parameter s0, metres) at arc distance off beside it; off may depend on t"
    l=R.ds(s0); s=[]; of=off if callable(off) else lambda t:off
    for j in range(len(R.tv)): i=np.argmin(np.abs(l[:,j])); a=np.arange(max(0,i-10),min(len(R.sv),i+11)); s.append(np.interp(of(R.tv[j]),l[a,j],R.sv[a]))
    return R.at(np.interp(t,R.tv,A(s)),t)
def twin(name,R,j,off=.0045,rng=None,mat='threadR',keep=None,**k):
    for o in (-off,off):
        p,n=R.loop(j,o,rng)
        if keep is not None: 
            m=keep(p); ed=np.flatnonzero(np.diff(np.r_[0,m.astype(int),0]))
            for a,b in zip(ed[::2],ed[1::2]):
                if b-a>3: run(name,p[a:b],n[a:b],mat,**k)
        else: run(name,p,n,mat,**k)
def sdist(poly,q):
    "signed distance (inside +) and nearest point on a closed polygon"
    a=poly; b=np.roll(poly,-1,0); d=b-a; w=q[:,None]-a[None]; t=np.clip(np.sum(w*d[None],2)/np.maximum(np.sum(d*d,1),1e-12)[None],0,1); c=a[None]+d[None]*t[...,None]; e=np.linalg.norm(q[:,None]-c,axis=2); i=np.argmin(e,1); r=np.arange(len(q))
    return np.where(inpoly(poly,q),1,-1)*e[r,i],c[r,i]
def quilt(name,loop,inner,M,W=.059,H=.098,n=12,D=.0034,mat='leatherB',part='static',sink=.0030,oy=0.,stitch=True,pitch=.0049,keep=None,eps=.0085,edge=None,fade=None):
    """pillowed diamonds inside loop [(x,y,z)] in local coordinates (z = towards the viewer). inner = extra (x,y,z) points that shape the base.
    The mesh follows the diamond lattice (p,r), dense at the stitch creases; the rim is triangulated onto the loop.
    fade=(y0,y1): the relief grows from 0 at y0 to full at y1.
    edge = vertices of the surrounding ring at the seam: the insert then shares them (watertight) and rises by sink from there."""
    if edge is not None: edge=A(edge,float); edge=edge if area2(edge[:,:2])>0 else edge[::-1]; loop=edge+[0,0,sink]
    O=ccw(loop[:,:2]); k=max(1,len(loop)//70); pts=np.concatenate([loop[::k],A(inner,float).reshape(-1,3)]); f=RBFInterpolator(pts[:,:2]*10,pts[:,2],kernel='thin_plate_spline',smoothing=1e-4)
    lo,hi=O.min(0),O.max(0); pm=int(np.ceil(max(abs(lo[0]),abs(hi[0]))/W+max(abs(lo[1]-oy),abs(hi[1]-oy))/H))+1
    fr=A([0,.045,.17,.5,.83,.955]) if n>=8 else A([0,.09,.5,.91]); ll=(np.arange(-pm,pm+1)[:,None]+fr).ravel(); ll=ll[ll<=pm]; g=len(ll); P_,R_=np.meshgrid(ll,ll,indexing='ij'); X=np.stack([(P_+R_)/2*W,(P_-R_)/2*H+oy],-1).reshape(-1,2)
    def hgt(q,sd):
        p=q[:,0]/W+(q[:,1]-oy)/H; r=q[:,0]/W-(q[:,1]-oy)/H; a=np.abs(p-np.round(p))*2; b=np.abs(r-np.round(r))*2; u=lambda t:1-(1-np.clip(t,0,1))**2.2; m=np.minimum(a,b)*W*H/np.hypot(W,H)/2
        e=1-np.exp(-(sd/eps)**2)
        if fade: w=np.clip((q[:,1]-fade[0])/(fade[1]-fade[0]),0,1); e=e*w*w*(3-2*w)
        return D*(u(a)*u(b)-.10)*e-.0007*np.exp(-(m/.0016)**2)*e-sink*np.exp(-(sd/.0042)**2)
    def pt(q,h):
        e=1e-3; z=f(q*10); zx=(f((q+[e,0])*10)-z)/e; zy=(f((q+[0,e])*10)-z)/e; N=nrm(np.stack([-zx,-zy,np.ones(len(q))],1)); return np.c_[q,z]+N*h[:,None],N
    bx=(X>lo-.01).all(1)&(X<hi+.01).all(1); sd=np.full(len(X),-1.); sd[bx]=sdist(O,X[bx])[0]; In=sd>.0030; idx=np.full(len(X),-1); idx[In]=np.arange(In.sum()); id_=idx.reshape(g,g)
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[O,O[:1]],axis=0),axis=1))]; nb=int(round(d[-1]/(.0085 if n>=8 else .016))); t=np.arange(nb)/nb*d[-1]; Oc=np.r_[O,O[:1]]; B=np.stack([np.interp(t,d,Oc[:,i]) for i in (0,1)],1); 
    if edge is not None: B=O; nb=len(B)
    k0=In.sum(); E=[(k0+i,k0+(i+1)%nb) for i in range(nb)]
    for a,b in ((id_[:-1],id_[1:]),(id_[:,:-1],id_[:,1:])): m=(a>=0)&(b>=0); E+=list(zip(a[m].tolist(),b[m].tolist()))
    Q=np.concatenate([X[In],B]); r=delaunay_2d_cdt([Vector(q) for q in Q],E,[],0,1e-7); vo=A([tuple(v) for v in r[0]]); T=A([t for t in r[2] if len(t)==3]); T=T[inpoly(O,vo[T].mean(1))]
    ar=np.cross(np.c_[vo[T[:,1]]-vo[T[:,0]],np.zeros(len(T))],np.c_[vo[T[:,2]]-vo[T[:,0]],np.zeros(len(T))])[:,2]; T[ar<0]=T[ar<0][:,::-1]; sv=np.maximum(sdist(O,vo)[0],0); V,_=pt(vo,hgt(vo,sv))
    if edge is not None: i=np.flatnonzero(sv<1e-5); dd=np.linalg.norm(vo[i][:,None]-edge[None,:,:2],axis=2); V[i]=edge[np.argmin(dd,1)]
    add(name,V,T,mat,part,UV=vo,M=M,crease=60)
    if stitch:
        seg=np.hypot(W,H)/2; ns=int(round(seg/pitch)); fr=(np.arange(ns)+.5)/ns; Q=[];Dn=[];Sg=[]
        c0=np.arange(-pm,pm+1); P_,R_=np.meshgrid(c0,c0,indexing='ij'); P_=P_.ravel()[:,None];R_=R_.ravel()[:,None]
        for p,r,s in ((P_+0*fr,R_+fr,(W,-H)),(P_+fr,R_+0*fr,(W,H))): q=np.stack([(p+r)/2*W,(p-r)/2*H+oy],-1).reshape(-1,2); Q.append(q); Sg.append(np.repeat(np.arange(len(P_)),ns)+len(Sg)*len(P_)); Dn.append(np.broadcast_to(nrm(A(s,float)),q.shape))
        Q=np.concatenate(Q);Dn=np.concatenate(Dn);Sg=np.concatenate(Sg); k=np.all((Q>lo)&(Q<hi),1); Q,Dn,Sg=Q[k],Dn[k],Sg[k]; sd,_=sdist(O,Q); k=sd>.0022; k&=(np.bincount(Sg[k],minlength=Sg.max()+1)>=2)[Sg]; Q,Dn,sd=Q[k],Dn[k],sd[k]
        if keep is not None: k=keep(Q); Q,Dn,sd=Q[k],Dn[k],sd[k]
        p,N=pt(Q,hgt(Q,sd)); p2,_=pt(Q+Dn*1e-3,hgt(Q,sd)); thread(name+'_st',p,p2-p,N,part=part,M=M)
