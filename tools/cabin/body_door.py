"""Door trims after ref4. Panels are sheets over a (z,v) chart (z = car z, v = height, or arc length over the belt roll), each with rolled edges and a skirt,
so seams, cut-outs and creases are drawn as lines and never follow a grid. Right door is modelled, the left one mirrored."""
from body_net import *
from dash_core import zf,ZN,TA,YL,XE,xe,pchip,smooth
from scipy.spatial import cKDTree
MIR=np.diag([-1.,1,1,1]); SIDES=((1,None),(-1,MIR))
PF=np.array([[0,0,-1.,0],[0,1,0,0],[1,0,0,0],[0,0,0,1]]); Z0,Z1=-.572,.613
# --- shared small tools (cup and cr are also used by the console) ---------------------------------
def cr(P,cnt):
    "Catmull-Rom with a fixed number of samples per span: P[...,k,2] control points"
    P=A(P,float); q=np.concatenate([2*P[...,:1,:]-P[...,1:2,:],P,2*P[...,-1:,:]-P[...,-2:-1,:]],-2); o=[]
    for i,n in enumerate(cnt):
        t=(np.arange(n)/n)[:,None]; a,b,c,d=[q[...,i+k,None,:] for k in range(4)]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    return np.concatenate(o+[P[...,-1:,:]],-2)
def cup(q,M,part,depth=.013,proud=.0016,w=.0055,mat='satin',floor=None,rim=None):
    "sunk cup with a raised soft rim, outline q (ccw, local) = inner edge of the rim"
    o=ccw(q); at=lambda p,z:np.c_[p,np.full(len(p),z)]; off=lambda d:inset(o,-d)
    loft('cup_rim',[at(off(w),-.0015),at(off(w*.92),proud*.55),at(off(w*.70),proud*.95),at(off(w*.40),proud),at(off(w*.15),proud*.7),at(o,-.0004)],rim or mat,M,part,crease=50)
    c=o.mean(0); L=[at(o,-.0004)]
    for t in np.radians([20,45,70,90]): L.append(at(inset(o,.006*(1-np.cos(t))*1.0),-.0004-(depth-.0004)*np.sin(t)))
    q=inset(o,.006); 
    for f in (.7,.35): L.append(at(c+(q-c)*f,-depth-.0005))
    loft('cup_in',L,floor or mat,M,part,cap=(c[0],c[1],-depth-.0006),crease=60)
def sp(d,r=.003): return .5*(d+np.sqrt(d*d+r*r))                       # soft max(d,0): a crease with a radius
def along(p,step):
    p=A(p,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; t=np.linspace(0,d[-1],max(2,int(np.ceil(d[-1]/step))+1)); return np.stack([np.interp(t,d,p[:,i]) for i in (0,1)],1)
def nrms(fn,q,e=3e-4):
    n=np.cross(fn(q+[e,0])-fn(q-[e,0]),fn(q+[0,e])-fn(q-[0,e])); return nrm(n)
def sheet(name,poly,fn,mat,M=None,holes=(),lines=(),g=.015,r=.0018,sk=.007,seg=3,rh=None,skh=None,crease=45,flip=False,part='static'):
    """panel over the chart outline poly: fn(q[k,2]) -> points. Edges roll over r and drop sk; lines = [(polyline, offsets)] are kept as mesh edges."""
    L=[ccw(densify(ccw(poly),g*.9))]+[ccw(densify(ccw(h),g*.6))[::-1] for h in holes]; Q=[];D=[];F=[];n=0;caps=[]
    for li,l in enumerate(L):
        rr,s=(r,sk) if li==0 else (r if rh is None else rh,sk if skh is None else skh); R=[(inset(l,rr*(1-np.sin(a))),rr*(1-np.cos(a))) for a in np.linspace(0,np.pi/2,seg+1)]; caps.append(R[0][0])
        if s: R.append((l,rr+s))
        k=len(l); i=np.arange(k)
        for a in range(len(R)-1): F.append(np.stack([n+a*k+i,n+(a+1)*k+i,n+(a+1)*k+(i+1)%k,n+a*k+(i+1)%k],1))
        for q,d in R: Q.append(q); D.append(np.full(k,d)); n+=k
    P=[];E=[];m=0
    for c in caps: i=np.arange(len(c)); E.append(np.stack([m+i,m+(i+1)%len(c)],1)); P.append(c); m+=len(c)
    B=np.concatenate(P); T=cKDTree(np.concatenate([densify(c,.003) for c in caps]))
    def ins(q):
        k=inpoly(caps[0],q)
        for c in caps[1:]: k&=~inpoly(c,q)
        return k
    for p,off in lines:
        p=along(p,g*.75); t=nrm(np.gradient(p,axis=0)); nn=np.stack([-t[:,1],t[:,0]],1)
        for o in off:
            q=p+nn*o; k=ins(q)&(T.query(q)[0]>.0016); j=np.flatnonzero(k); 
            if len(j)==0: continue
            ix=np.full(len(q),-1); ix[j]=m+np.arange(len(j)); e=np.stack([ix[:-1],ix[1:]],1); E.append(e[(e>=0).all(1)]); P.append(q[j]); m+=len(j)
    lo,hi=B.min(0),B.max(0); X,Y=np.meshgrid(np.arange(lo[0]+g/2,hi[0],g),np.arange(lo[1]+g/2,hi[1],g*.87),indexing='ij'); X=X+(np.arange(X.shape[1])%2)[None]*g/2; G=np.stack([X,Y],-1).reshape(-1,2); G=G[ins(G)]
    G=G[(cKDTree(np.concatenate(P)).query(G)[0]>g*.55)&(T.query(G)[0]>g*.45)]; P=np.concatenate(P+[G]); d=delaunay_2d_cdt([Vector(q) for q in P],[tuple(int(x) for x in e) for e in np.concatenate(E)],[],0,1e-7); V=A([tuple(v) for v in d[0]]); t=A([f for f in d[2] if len(f)==3]); t=t[ins(V[t].mean(1))]
    a=np.cross(np.c_[V[t[:,1]]-V[t[:,0]],np.zeros(len(t))],np.c_[V[t[:,2]]-V[t[:,0]],np.zeros(len(t))])[:,2]; t=t[np.abs(a)>1e-12]; a=a[np.abs(a)>1e-12]; t[a<0]=t[a<0][:,::-1]
    Q=np.concatenate(Q+[V]); D=np.r_[np.concatenate(D),np.zeros(len(V))]; sg=-1 if flip else 1; N=nrms(fn,Q)*sg; F=np.concatenate(F); F=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]],t+n]); W=fn(Q)-N*D[:,None]
    add(name,W,F[:,::-1] if flip else F,mat,part,UV=Q,M=M,crease=crease); exact(OUT[-1],fn,sg,M); return lambda q:(fn(A(q)),nrms(fn,A(q))*sg)
def exact(o,fn,sg,M):
    "true surface normals from the chart (UV) for all vertices of a sheet that lie on the surface itself"
    m=np.eye(4) if M is None else M; q=o['UV']; k=np.linalg.norm(xf(m,fn(q))-o['V'],axis=1)<2e-6; n=nrms(fn,q[k])@m[:3,:3].T*sg; k[np.flatnonzero(k)]&=np.sum(n*o['N'][k],1)>.80; n=nrm(nrms(fn,q[k])@m[:3,:3].T*sg); o['N'][k]=n; T=o['T'][k]; o['T'][k]=nrm(T-n*np.sum(T*n,1,keepdims=True))
def lines_(p,off): return (A(p,float),off)
CRS=(-.0070,-.0028,-.0009,.0009,.0028,.0070)
# --- layout in the chart ---------------------------------------------------------------------------
SD=[1]   # side that is being built (+1 right, -1 left): the dash stands 3 deg askew, so its two ends lie at different z
def front(y):
    "z of the front edge: upright below; beside the dash end it runs on 12-21 mm behind the face of the dash, so the dash end covers it"
    y=A(y,float); b=ZN+float(zf(SD[0]*XE))-.021+.009*smooth(y,.855,.880); a=np.interp(y,[.28,.44,.60,.66],[-.5720,-.5740,-.6420,-.6500]); k=smooth(y,.62,.75); return a*(1-k)+b*k
def ramp(z,w=.022): "0 behind z -.375, straight flare forward of it, 1 where the dash begins"; t=(-.375-A(z,float)); r=w*np.logaddexp(0,t/w)/.285; return 1-.03*np.logaddexp(0,(1-r)/.03)
def flare(z,y):
    "the front part of the door swings out to the dash end: 5 mm shut line beside xe(y)"
    y=A(y,float); return np.maximum(ramp(z),0)*(xe(y)+.0050-.6550)*smooth(y,.40,.56)
def sh(z,y): return z+(front(np.minimum(y,.921))-Z0)*np.clip((-.34-z)/(-.34-Z0),0,1)**1.6
def to3(x,y,z):
    "chart to car; the last 22 mm at the front curl away softly beside the dash end"
    z=sh(z,y); x=A(x,float); y=A(y,float); e=np.clip(1-(z-front(np.minimum(y,.921)))/.022,0,1); e=(1-np.sqrt(np.clip(1-e*e,0,1)))*smooth(y,.56,.70); return np.stack([x+flare(z,y)*np.clip((.700-x)/.045,0,1)+.0040*e*np.clip((.7300-x)/.05,0,1),y,z],-1)
FRL=lambda y0,y1:[(np.array([(Z0+d,y0),(Z0+d,y1)]),(0,)) for d in (.0008,.0024,.0050,.0085,.0135)]
_z=A([-.62,-.37,-.05,.25,.62]); S=lambda z:pchip(z,_z,[.7825,.7910,.8020,.8085,.8110])                  # seam under the upper trim
YA=lambda z:np.interp(z,[Z0,Z1],[.6010,.6085])+.0034*smooth(-A(z,float),.172,.196); WG=lambda z:np.interp(z,[Z0,-.20,.10,Z1],[.0270,.0125,.0040,.0025]); YB=lambda z:np.interp(z,[Z0,Z1],[.5460,.5690]); HY=.0065   # carbon strip: silver line, lower edge (it widens to the front); lift of the handle group
YS=lambda z:pchip(z,A([-.62,-.20,.20,.62]),[.9015,.8945,.8790,.8580])                                   # swage in the upper trim
# upper trim: swage, then a soft roll over the window line
_r=spl([(.6545,.9125),(.6556,.9186),(.6592,.9240),(.6656,.9281),(.6750,.9299),(.6860,.9297),(.6942,.9266),(.6983,.9208),(.6990,.9140)],80); _rd=np.r_[0,np.cumsum(np.linalg.norm(np.diff(_r,axis=0),axis=1))]; _rc=CubicSpline(_rd,_r); VR=.9125; VT=VR+_rd[-1]
def fT(q):
    z,v=q[:,0],q[:,1]; y=np.minimum(v,VR); ys=YS(z); xw=.6545-.165*(VR-ys); d=y-ys; x=xw+.165*sp(d,.0028)+(.6550-xw)*(1-np.exp(-sp(-d,.0028)/.016)); k=np.clip(v-VR,0,None); xr,yr=(_rc(k)-_r[0]).T; P=to3(x+xr,y+yr,z)
    e=np.clip(1-(P[:,2]-front(np.minimum(y+yr,.921)))/.030,0,1); w=e**2.4*.62*smooth(v,.880,.912); ax=A([.7010,.9040]); P[:,:2]+=(ax-P[:,:2])*w[:,None]; return P      # the roll closes like the end of a bolster
XH=.6555; ZS=lambda z:-.215+(A(z,float)+.215)*1.10     # the handle group is stretched along the door as in image 4
ROUT=[0,HY]+fillet([(-.1210,.8070),(-.1765,.8525),(-.2040,.8595),(-.3600,.8680),(-.3920,.8660),(-.3480,.8165),(-.3080,.7985),(-.2790,.7945),(-.1275,.8025)],[.007,.030,.060,.060,.009,.060,.040,.040,.007],6)
RIN=[0,HY]+fillet([(-.1262,.8100),(-.1797,.8480),(-.1970,.8545),(-.3450,.8618),(-.3080,.8150),(-.2860,.8000),(-.1310,.8065)],[.0060,.020,.030,.0070,.030,.0100,.0060],6)
ROUT[:,0]=ZS(ROUT[:,0]); RIN[:,0]=ZS(RIN[:,0])
def fH(q):
    "handle plate: flat, with a facet that falls into the recess"
    d,_=sdist(ccw(ROUT),q); i,_=sdist(ccw(RIN),q); i=np.maximum(-i,0); d_=np.maximum(d,0); x=XH+.0062*np.where(d>0,d_/np.maximum(d_+i,1e-6),0); return to3(x,q[:,1],q[:,0])
def fG(q): e=np.maximum(q[:,1]-S(q[:,0]),0); return to3(.6545-.0010*np.exp(-((e-.035)/.03)**2),q[:,1],q[:,0])
def fM(q):
    "padded centre panel: full shoulder under the seam, hollow behind the arm, small ramp down to the carbon"
    z,y=q[:,0],q[:,1]; u=S(z)-y; w=1-smooth(-z,.40,.53); x=.6555-(.0060*(1-np.exp(-np.maximum(u,-.002)/.0080))-.0150*smooth(u,.012,.092))*w-.0010*(1-w)-.62*sp(np.minimum(YA(z)+WG(z)+.0425-y,.0300),.0030); return to3(x,y,z)
def fP(q): p=fM(q); k=smooth(q[:,1],.616,.672); p[:,0]=p[:,0]*k+.6440*(1-k); return p
# lower door: carbon border and pocket frame are one raised face, the panel behind it swells to a swage and tucks under
OPEN=fillet([(.1300,.5075),(.0220,.3700),(-.3250,.3630),(-.4320,.4430),(-.3980,.5030)],[.0180,.0750,.0600,.0340,.0360],7)
FR=np.concatenate([[(.660,.5335)],fillet([(.1800,.5250),(.0380,.3460),(-.3430,.3410),(-.5250,.5070),(-.70,.60),(.70,.60)],[.022,.090,.075,.045,.0,.0],7)[:32],[(-.660,.5040)]]); FC=ccw(np.concatenate([FR,[(-.660,.60),(.660,.60)]]))
YW=lambda z:np.interp(z,[-.60,-.346,.040,.62],[.3760,.3410,.3460,.4030])
def fL(q):
    z,y=q[:,0],q[:,1]; yw=YW(z); d=y-yw; xc=.6370; xB=xc+((.0100+.0030*smooth(z,-.45,.05))/(.525-yw))*sp(d,.004)+(.0125/(yw-.283))*sp(-d,.004)
    sd,_=sdist(FC,q); io,_=sdist(ccw(OPEN),q); io=np.maximum(-io,0); s_=np.maximum(sd,0); rho=s_/np.maximum(s_+io,1e-6); xl=np.interp(y,[.360,.400,.480,.5165],[xc+.0003,.6390,.6440,.6450]); k=1-smooth(y,.478,.504)
    xF=xl+(.6530-xl)*rho*k; t=smooth(sd,-.0026,.0026); return to3(xB+(xF-xB)*t,y,z)
# --- arm rest --------------------------------------------------------------------------------------
_a=A([(.540,.6495,.0305,.6400),(.360,.6512,.0322,.6290),(.220,.6525,.0328,.6060),(.080,.6525,.0330,.5885),(-.060,.6525,.0335,.5860),(-.150,.6548,.0335,.5866),(-.215,.6695,.0325,.5890),(-.290,.7050,.0296,.5960),(-.342,.7335,.0258,.6050),(-.382,.7515,.0206,.6135),(-.414,.7605,.0162,.6200),(-.446,.7655,.0125,.6260)])
_as=spl(_a*[1,1,1,1],240); _al=np.r_[0,np.cumsum(np.linalg.norm(np.diff(_as[:,:2],axis=0),axis=1))]; AL=_al[-1]; XP=.6680; _ac=CubicSpline(_al[::8] if (len(_al)-1)%8==0 else np.r_[_al[:-1:8],_al[-1]],_as[::8] if (len(_al)-1)%8==0 else np.r_[_as[:-1:8],_as[-1:]])
_sec=spl(A([(.0820,1.42),(.0600,1.36),(.0400,1.22),(.0200,1.02),(.0075,.80),(.0010,.45),(.0,.08),(.0030,-.38),(.0110,-.76),(.0260,-.98),(.0460,-1.0),(.0820,-.90)])*[1,.033],200)/[1,.033]
_sd=np.r_[0,np.cumsum(np.linalg.norm(np.diff(_sec*[1,.033],axis=0),axis=1))]; AT=_sd[-1]; _sc=CubicSpline(np.r_[_sd[:-1:6],_sd[-1]],np.r_[_sec[:-1:6],_sec[-1:]]); TS=float(np.interp(.42,-_sec[:,1][::-1]*0+np.linspace(0,1,200),_sd)) if 0 else float(_sd[np.argmin(np.abs(_sec[:,1]-.46)+(_sec[:,0]>.02))])
def arm_x(s): return np.interp(s,_al,_as[:,3])
def fA0(q):
    s,t=np.clip(q[:,0],0,AL),q[:,1]; z,yc,hh,xi=_ac(s).T; dz,dy=_ac(s,1).T[:2]; l=np.hypot(dz,dy); nz,ny=dy/l,-dz/l
    a,b=_sc(np.clip(t,-.001,AT+.001)).T; r0,r1=.034,.0200; XP_=XP+flare(z,yc); er=np.sqrt(np.clip(1-np.clip((r0-s)/r0,0,1)**2,0,1)); ef=np.sqrt(np.clip(1-np.clip((r1-(AL-s))/r1,0,1)**2.4,0,1))
    X=xi+a/.082*(XP_-xi); X=XP_+(X-XP_)*er*ef**.8; h=b*hh*er**.45*ef**.75; return np.stack([X,yc+ny*h,z+nz*h],-1)
def fA(q):
    f=np.clip(np.minimum(q[:,0]-.014,AL-.008-q[:,0])/.02,0,1); return fA0(q)+nrms(fA0,q)*(seam(q[:,1]-TS,.0015,.0012,.0008,.0070)*f)[:,None]
def arm_s(z): return float(np.interp(-z,-_as[:,0],_al))
def arm_t(x,s): "chart t on the top side at car x"; xi=arm_x(s); k=_sd<TS; return np.interp(-(x-xi)/(XP-xi)*.082,-_sec[k,0],_sd[k])
def armrest(sg,M):
    zq=[(.0330,.6180),(-.1130,.6180),(-.1380,.6550),(.0210,.6550)]; h=[(arm_s(z),float(arm_t(x,arm_s(z)))) for z,x in zq]; ho=fillet(h,[.009,.012,.009,.009],6)
    rows=[lines_([(0,t),(AL,t)],(0,)) for t in np.r_[np.linspace(.004,TS-.014,8),np.linspace(TS+.014,AT-.004,9)]]+[lines_([(0,TS),(AL,TS)],(-.0080,-.0030,-.0010,.0010,.0030,.0080))]+[lines_([(s,0),(s,AT)],(0,)) for s in np.r_[.034*(1-np.cos(np.radians([14,28,42,56,70,84]))),AL-.020*(1-np.cos(np.radians([14,28,42,56,70,84])))]]
    at=sheet('arm','x' and [(0.0002,0),(AL-.0002,0),(AL-.0002,AT),(.0002,AT)],fA,'leatherB',M,[ho],rows,g=.019,r=.0002,sk=0,seg=1,rh=.0016,skh=.001,crease=70)
    s=np.linspace(.012,AL-.006,260)
    for o in (-.0048,.0048): p,n=at(np.c_[s,np.full(260,TS+o)]); run('arm_st',p,n,M=M,lite=sg>0,r=.00056)
    # grip recess in the top, behind the leather edge: thin bezel, dark well
    c=ccw(densify(ho,.012)); p,n=at(c); u=A([0,-1.,0]); ring=lambda d,z:(lambda P:P[0]+P[1]*z)(at(inset(c,d))); L=[ring(-.0030,-.0006),ring(-.0027,.0006),ring(-.0018,.0010),ring(-.0004,.0008),ring(.0006,.0001),ring(.0009,-.0020)]; b=ring(.0012,0)
    loft('grip_rim',L[::1],'satin',M,crease=50) if 0 else loft_(  'grip_rim',L,'satin',M); W=[ring(.0009,-.0020),b+u*.008]
    yb=.6440
    for d,f in ((.0016,.35),(.0026,.80),(.0048,.97),(.0085,1.)): q=ring(d,0).copy(); q[:,1]+=(yb-q[:,1])*f; W.append(q)
    loft_('grip_in',W,'rubber',M,cap=W[-1].mean(0))
def loft_(name,L,mat,M,cap=None,crease=55):
    "loft whose loops may run either way round: faces turned towards the cabin / up"
    L=[A(l) for l in L]; c=np.mean(L[0],0); a=np.sum(np.cross(L[0]-c,np.roll(L[0],-1,0)-c),0)
    if a@A([-1.,.8,0])<0: L=[l[::-1] for l in L]
    loft(name,L,mat,M,cap=None if cap is None else tuple(cap),crease=crease)
# --- handle ----------------------------------------------------------------------------------------
def rim(at,q,d):
    "edge of a rolled hole: where the well starts"
    p,n=at(q); return p-n*d
def handle(M,at):
    R=ccw(densify(ccw(RIN),.010)); q3=lambda d,x:to3(np.full(len(R),x),inset(R,d)[:,1],inset(R,d)[:,0]); L=[rim(at,R,.0009),q3(.0003,XH+.0090),q3(.0008,XH+.0170),q3(.0016,XH+.0260),q3(.0030,XH+.0290),q3(.0052,XH+.0300)]; loft_('cup_in',L,'satin',M,cap=(XH+.0300,.8320+HY,ZS(-.2350)))
    # blade: broad at the rear end, waist after a third, slim to the front
    zu=-A([.1335,.1360,.1420,.1503,.1675,.1845,.1925,.1975,.2025,.2090,.2165,.2260,.2407,.2646,.2881,.3050,.3125,.3150]); yu=HY+A([.8165,.8185,.8222,.8274,.8380,.8484,.8531,.8542,.8512,.8436,.8380,.8347,.8328,.8306,.8286,.8270,.8256,.8240])
    zl=-A([.1335,.1360,.1420,.1742,.2294,.2632,.3050,.3125,.3150]); yl=HY+A([.8150,.8130,.8122,.8134,.8164,.8172,.8174,.8184,.8208]); z=-np.unique(np.round(np.r_[np.linspace(.1335,.142,5),np.linspace(.142,.193,9),np.linspace(.193,.226,12),np.linspace(.226,.306,12),np.linspace(.306,.315,5)],5)); u=(-z-.1335)/.1815
    Yu=pchip(-z,-zu,yu); Yl=pchip(-z,-zl,yl); m=(Yu+Yl)/2; H=(Yu-Yl)/2; xf_=.6500+.0030*u**1.5; th=np.minimum(.0100-.0030*u,H*1.5+.0010); e=np.minimum(1,np.minimum(-z-.1335,.3150+z)/.006); th=th*np.sqrt(np.clip(1-(1-e)**2,.03,1))
    # section: flat front face that leans back towards its upper edge (it carries the light), tight edges, flat back
    s=A([(-1,.60),(-.985,.30),(-.95,.12),(-.88,.03),(-.78,0),(-.40,0),(0,0),(.40,0),(.80,0),(.90,.03),(.96,.14),(.99,.35),(1,.62),(.94,.92),(.6,1.),(0,1.),(-.6,1.),(-.94,.92)]); lean=lambda i:np.clip(s[:,0]+.8,0,1.8)*H[i]*.27
    P=np.stack([np.stack([xf_[i]-.0022+s[:,1]*th[i]+lean(i)*np.clip(1.2-s[:,1],0,1),m[i]+s[:,0]*H[i],np.full(len(s),ZS(z[i]))],1) for i in range(len(z))]); B=Surf(P,cv=True); B.outward(P.mean(1,keepdims=True)); B.mesh('pull','brushed',M=M,crease=50)
    for i in (0,len(z)-1): a=P[i]; add('pull',np.r_[a,[a.mean(0)]],[(j,(j+1)%len(a),len(a)) if (i==0)==(B.sg>0) else ((j+1)%len(a),j,len(a)) for j in range(len(a))],'brushed',M=M,crease=60)
    # hinge block behind the broad end
    rbox('pull_hinge',(.026,.017,.020),.004,'satin',M=(np.eye(4) if M is None else M)@trans(.6715,.8270+HY,ZS(-.1720))@rotm((1,0,0),-.42),seg=2)
def zrow(a,b,step,r=.010): return np.unique(np.round(np.r_[a+r*(1-np.cos(np.linspace(0,np.pi/2,5))),np.arange(a+r+step*.6,b-r-step*.4,step),b-r*(1-np.cos(np.linspace(0,np.pi/2,5)))],6))
def bar(name,prof,z,mat,M,cv=False,r=.010,dep=.022,**k):
    "constant (x,y) profile along the door, both ends rolled into the door"
    p=A(prof,float); e=np.clip(np.minimum(z-z[0],z[-1]-z)/r,0,1); e=np.where(z<0,dep,.0060)*(1-np.sqrt(np.clip(1-(1-e)**2,0,1))); P=np.stack([to3(p[:,0]+d,YA(q)+np.where(p[:,1]>.604,(p[:,1]-.604)*(1+WG(q)/.0152),(p[:,1]-.604)*(YA(q)-YB(q))/.0505),np.full(len(p),q)) for q,d in zip(z,e)]); s=Surf(P,su=z,cv=cv)
    s.outward(P.mean(1,keepdims=True)) if cv else s.toward((0,.95,0)); s.mesh(name,mat,M=M,swap=True,**k)
def door(sg,M):
    SD[0]=sg
    zz=np.linspace(Z0,Z1,60); gap=.0006
    C=spl([(-.0480,float(S(-.048))+gap),(-.0900,.8290),(-.1300,.8530),(-.1550,.8632),(-.1850,.8694),(-.2700,.8755)],26)      # rear and upper edge of the handle plate
    sl=lambda a,b,n=20,o=0:[(z,float(S(z))+o) for z in np.linspace(a,b,n)]; dg=A([(-.3850,float(S(-.385))+gap),(-.5000,.8840)])
    T=[(Z1,VT-.0005),(Z1,float(S(Z1))+gap)]+sl(Z1,-.048,24,gap)[1:-1]+[tuple(q+[.0006,.0006]) for q in C[:-1]]+[(-.2700,.8762),(-.4900,.8843),(Z0,.8875)]+[(Z0,v) for v in np.linspace(.900,VT-.0005,10)]
    vr=[lines_([(Z0,v),(Z1,v)],(0,)) for v in np.linspace(VR,VT-.006,9)]+[lines_(np.c_[zz,YS(zz)+(VR-YS(zz))*f],(0,)) for f in (.55,.78)]; sheet('door_top',T,fT,'leatherB',M,lines=vr+[lines_(np.c_[zz,YS(zz)],(-.0140,-.0060,-.0020,.0015,.0050)),*FRL(.80,1.0)],g=.028,r=.0016,sk=.0030)
    H=[tuple(q) for q in C]+[(-.4900,.8836),(-.4994,.8840)]+[tuple(dg[0]+[.0006,0])]+sl(-.385,-.048,14,gap)[1:-1]
    at=sheet('door_plate',H,fH,'satin',M,[RIN],[lines_(np.r_[ROUT,ROUT[:1]],(-.0012,0,.0012))],g=.014,r=.0022,sk=.013,rh=.0009,skh=.0002); handle(M,at)
    sheet('door_tri',[tuple(dg[0]-[.0006,0]),(-.5006,.8840),(Z0,.8863)]+sl(Z0,-.385,10,gap)[:-1],fG,'leatherB',M,lines=FRL(.70,.95),g=.024,r=.0020)
    # centre panel, upright at the shut face, ledge
    mr=.5765; Mi=fillet([(mr,float(YA(mr))+.0095+float(WG(mr)))]+[(mr,float(S(mr))-gap)]+[(Z0,float(S(Z0))-gap)]+[(Z0+(mr-Z0)*f,float(YA(Z0+(mr-Z0)*f))+.0095+float(WG(Z0+(mr-Z0)*f))) for f in np.linspace(0,1,24)[:-1]],[0.001,.016,.001]+[0.]*23,5); k=np.flatnonzero((np.abs(Mi[:,1]-S(Mi[:,0])+gap)<2e-3)&(Mi[:,0]<mr-.012)&(Mi[:,1]>.7)); Mi=np.r_[Mi[:k[0]+1],sl(Mi[k[0],0]-.02,Z0+.02,26,-gap),Mi[k[-1]:]]
    sheet('door_mid',Mi,fM,'suede',M,lines=[lines_(np.c_[zz,S(zz)-gap],(-.0045,-.0090,-.0170,-.0280)),lines_(np.c_[zz,YA(zz)+WG(zz)+.0425],(-.0030,0,.0030)),*FRL(.62,.78)],g=.030,r=.0026)
    sheet('door_post',[(mr+.0016,float(YB(mr))+.0006),(Z1,float(YB(Z1))+.0006),(Z1,float(S(Z1))-gap),(mr+.0016,float(S(mr))-gap)],fP,'leatherB',M,g=.020,r=.0022)
    armrest(sg,M)
    z=zrow(Z0,mr,.052,.006); z=np.unique(np.round(np.r_[z[(z<-.215)|(z>-.150)],np.linspace(-.205,-.162,6)],6)); bar('door_carbon',cr([(.6560,.6192),(.6505,.6190),(.6484,.6177),(.6474,.6150),(.6446,.6075),(.6436,.6035)],(1,2,2,3,1)),z,'carbon',M,crease=50); bar('door_carbon',cr([(.6428,.6046),(.6403,.6012),(.6404,.5850),(.6414,.5640),(.6424,.5575),(.6450,.5545),(.6550,.5535)],(1,3,3,3,3,2)),z,'carbon',M,crease=50)
    bar('door_alu',sell(.0019,.0019,5,16)@A([(.7071,.7071),(-.7071,.7071)])+[.6416,.6041],z,'brushed',M,cv=True)
    lw=[lines_(FR,CRS),lines_(np.c_[zz[zz>.045],YW(zz[zz>.045])],(-.0060,-.0020,.0020,.0060)),lines_(np.c_[zz[zz<-.350],YW(zz[zz<-.350])],(-.0060,-.0020,.0020,.0060))]
    at=sheet('door_low',fillet([(Z0,.2830),(Z1,.2830),(Z1,float(YB(Z1))-.0009),(Z0,float(YB(Z0))-.0009)],[.030,.030,.001,.001],6),fL,'satin',M,[OPEN],lw,g=.027,r=.0034,sk=.010,rh=.0026,skh=.001)
    O=ccw(densify(ccw(OPEN),.012)); q3=lambda d,x:to3(np.full(len(O),x),inset(O,d)[:,1],inset(O,d)[:,0]); loft_('pocket',[rim(at,O,.0026),q3(.0006,.6640),q3(.0014,.6880),q3(.0032,.6970),q3(.0068,.7022),q3(.0120,.7040)],'rubber',M,cap=(.7040,.4450,-.0750))
def doors():
    for sg,M in SIDES: door(sg,M)
