"""Dash, instrument cluster, centre stack (round 3b, measured from the reference five images). Car-local metres.
JOINTS for the neighbours: silver line y YL=.8208 (one piece, YL-.0012..YL+.0057); its front runs along z=ZN+zf(x) in a flat arc: x -.72 -.690, -.60 -.683, -.30 -.666, 0 -.6485, .17 -.639, .30 -.638, .50 -.647, .72 -.657.
The dash ends at |x|=xe(y): XE=.720 at the line, narrower upwards. Carbon band above the line up to YB(x), leaning back 12 deg; the vents stand in it on the line. Lower dash = surface FZ(x,s).
SY0/SY1 = bottom/top of the band at the door joint. Stack: centre x CX, frame SF turned with the arc (STACKYAW)."""
from kit import *
D2=np.radians
def pchip(x,X,Y):
    X,Y=A(X,float),A(Y,float); h=np.diff(X); d=np.diff(Y)/h; m=np.zeros(len(X)); a,b=d[:-1],d[1:]; w1=2*h[1:]+h[:-1]; w2=h[1:]+2*h[:-1]; ok=a*b>0; m[1:-1][ok]=((w1+w2)[ok])/(w1[ok]/a[ok]+w2[ok]/b[ok])
    x=A(x,float); i=np.clip(np.searchsorted(X,x)-1,0,len(X)-2); t=np.clip((x-X[i])/h[i],0,1); return (2*t**3-3*t**2+1)*Y[i]+(t**3-2*t**2+t)*h[i]*m[i]+(3*t**2-2*t**3)*Y[i+1]+(t**3-t**2)*h[i]*m[i+1]
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def tab(X,Y,sg=.012):
    "smooth curve through points (Gaussian rounded pchip), constant slope outside"
    g=np.linspace(X[0]-.1,X[-1]+.1,1601); y=pchip(np.clip(g,X[0],X[-1]),X,Y); h=g[1]-g[0]; k=np.arange(-int(4*sg/h),int(4*sg/h)+1)*h; w=np.exp(-.5*(k/sg)**2); w/=w.sum(); y=np.convolve(np.pad(y,len(k)//2,mode='edge'),w,'valid'); return lambda x:np.interp(x,g,y)
ZN=-.646; YL=.8208; CX=-.0025; XE=.720; TA=np.tan(D2(12)); CY=.912      # line front z (x 0), satin line y, stack centre x, dash end at the line, face lean, dial centre y
SY0,SY1=YL+.0070,.9000                                       # carbon band at the door joint
STACKYAW=.108                                                # image 5, read column by column: the stack is turned 6 deg towards the driver
_zf=tab([-.72,-.634,-.40,-.215,.215,.234,.286,.338,.390,.442,.495,.549,.72],[-.0447,-.0392,-.0335,-.0274,.0143,.0135,.0112,.0093,.0070,.0044,.0004,-.0043,-.0200],.018)
def zf(x): "line front z minus ZN, read out of image 5 column by column: slope .06 at the left end, straight .105 across the stack (it is turned 6 deg towards the driver), falling back to the right"; return _zf(A(x,float))
def xe(y): "half width of the dash end at height y: it grows downwards (image 10)"; return XE-.5*np.clip(A(y,float)-YL,0,.112)
_yb=tab([-0.72,-0.68,-0.6,-0.4,-0.3,-0.21,-0.15,0,0.12,0.165,0.23,0.297,0.371,0.447,0.485,0.6,0.72],[0.8999,0.9008,0.9037,0.9071,0.9083,0.9092,0.9097,0.9108,0.9097,0.9080,0.9034,0.8972,0.8861,0.8745,0.8667,0.8570,0.8519])
def YB(x): "top edge of the carbon band, image 5: 15 mm of carbon over the left vent, S-curve down to the right vent"; return _yb(A(x,float))
CF=frame((-.37,CY,-.700),(0,np.sin(D2(12)),np.cos(D2(12)))); CIv=np.linalg.inv(CF)      # cluster frame: midway between the dials
DX,DY,DR=.0685,-.0050,.0465                                                             # two open dials: centres (+-DX,DY), radius of the silver arc
CO=A([-.37,.90,-.33]); WF=frame(CO,(0,np.sin(D2(24)),np.cos(D2(24)))); WI=np.linalg.inv(WF)
SF=frame((CX,YL,ZN+zf(CX)),(-STACKYAW*np.cos(D2(12)),np.sin(D2(12)),np.cos(D2(12))))                                  # stack face, local y = -s below the line
SL=.1715                                                                                # stack length below the line
def shp(s): "half width of the black control panel (image 8): straight slanted sides, round lower corners, ends at s .1225; below it the leather piece"; return pchip(s,[0,.009,.047,.082,.1035,.1130,.1180,.1212,.1225,.1240,.40],[.1722,.1704,.1621,.1520,.1448,.1405,.1360,.1300,.1275,.1272,.1272])
def shw(s): "half width of the opening in the lower dash: its edge lies 1 mm under the edge of the panel"; return shp(s)-.0034
def xseam(s): "gap between the stack cheek and the glovebox side, unprojected from image 5: bulging out to s .045, then sweeping in to the console"; return CX+pchip(s,[-.02,0,.0124,.0282,.0445,.0692,.0941,.1157,.1405,.1606,.235,.40],[.2225,.2225,.2238,.2283,.2302,.2285,.2231,.2168,.2095,.2020,.1680,.1560])
LEAN=np.tan(D2(21))                                                                     # driver side: nearly upright to the knee joint at s .0975, then falling back 34 deg; passenger side one flat plane
def FZ(x,s):
    "z of the lower dash at x, s below the line (y=YL-.978 s): stack plane minus 3.5 mm beside the stack, flat and falling back elsewhere"
    x,s=np.broadcast_arrays(A(x,float),A(s,float)); q=np.maximum(s,0); d=np.where(x<CX,CX-shw(q)-x-.008,x-CX-shw(q)-.008); w=1-smooth(d,0,np.where(x<CX,.300,.140)); a=ZN-.0035+.978*s*TA; b=ZN-.0045-.978*np.where(x<CX,.12*q+.56*.009*np.logaddexp(0,(q-.101)/.009),q*LEAN*(1-.35*np.exp(-q/.03))); return a*w+b*(1-w)+zf(x)
def FN(x,s,e=1.5e-3):
    n=np.stack([-(FZ(x+e,s)-FZ(x-e,s))/(2*e),(FZ(x,s+e)-FZ(x,s-e))/(2*e*.978),np.ones(np.broadcast(x,s).shape)],-1); return nrm(n)
def FS(V): "flat (x,-s,height) -> on the lower dash"; V=A(V,float); x,s,h=V[...,0],-V[...,1],V[...,2]; return np.stack([x,YL-.978*s,FZ(x,s)],-1)+FN(x,s)*h[...,None]
def in_col(C,r=.040):
    q=xf(WI,C.reshape(-1,3)); return ((q[:,0]**2+q[:,1]**2)<r*r).reshape(C.shape[:-1])
def strip(prof,x,dz=zf):
    "sweep a (y,z) profile across x"
    p=A(prof); return np.stack([np.broadcast_to(x[:,None],(len(x),len(p))),np.broadcast_to(p[:,0],(len(x),len(p))),p[None,:,1]+dz(x)[:,None]],-1)
def xs_with(*extra,step=.0085):
    e=XE-.010+.010*np.sin(np.linspace(0,np.pi/2,6)); x=np.arange(-.660,.6605,step); return np.unique(np.round(np.r_[-e,x,e,extra],6))
def endround(P,x,c,r=.010):
    "roll the two ends of a cross-dash surface towards the inside point c(y,z)"
    e=np.clip((np.abs(x)-(XE-r))/r,0,1); k=r*(1-np.sqrt(np.clip(1-e*e,0,1))); d=A(c)-P[...,1:]; d=nrm(d); P=P.copy(); P[...,1:]+=d*k[:,None,None]; return P
def cspl(pts,k):
    "closed Catmull-Rom, k points by arc length, ccw"
    p=A(pts,float); q=np.concatenate([p[-1:],p,p[:2]]); o=[]
    for i in range(1,len(q)-2):
        t=np.linspace(0,1,40,endpoint=False)[:,None]; a,b,c,d=q[i-1],q[i],q[i+1],q[i+2]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    o=np.concatenate(o); c=np.r_[o,o[:1]]; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]; t=np.linspace(0,s[-1],k,endpoint=False); return ccw(np.stack([np.interp(t,s,c[:,i]) for i in (0,1)],1))
def nout(p): e=nrm(np.roll(p,-1,0)-np.roll(p,1,0)); return np.stack([e[:,1],-e[:,0]],1)
def snap(P,cut,Mi,poly,zlo=-.07,zhi=9):
    "cut a hole along a polygon: vertices inside it move on to its edge, wholly inside cells are dropped"
    c=ccw(poly); q=xf(Mi,P.reshape(-1,3)); ins=inpoly(c,q[:,:2])&(q[:,2]>zlo)&(q[:,2]<zhi); e=np.roll(c,-1,0)-c; I=ins.reshape(P.shape[:2]); near=np.zeros_like(I); O=np.pad(~I,1,constant_values=False)
    for a in (0,1,2):
        for b in (0,1,2): near|=O[a:a+I.shape[0],b:b+I.shape[1]]
    k=np.flatnonzero((I&near).reshape(-1)); 
    if len(k): w=q[k,None,:2]-c[None]; t=np.clip(np.sum(w*e[None],2)/np.sum(e*e,1)[None],0,1); pr=c[None]+e[None]*t[...,None]; j=np.argmin(np.linalg.norm(q[k,None,:2]-pr,axis=2),1); q[k,:2]=pr[np.arange(len(k)),j]
    M=np.linalg.inv(Mi); P2=P.reshape(-1,3).copy(); P2[k]=xf(M,q[k]); return P2.reshape(P.shape),cut|(I[:-1,:-1]&I[1:,:-1]&I[:-1,1:]&I[1:,1:])
# --- instrument hood after image 6 (= image 2), contours unprojected with the fitted camera m2; cluster frame, m, right half from the top down
_hl=[(0,.0970),(.0300,.0964),(.0540,.0948),(.0800,.0917),(.0970,.0878),(.1100,.0833),(.1220,.0776),(.1400,.0671),(.1555,.0552),(.1690,.0427),(.1795,.0307),(.1860,.0185),(.1884,.0060),(.1880,-.0060),(.1862,-.0190),(.1834,-.0310),(.1796,-.0425),(.1742,-.0540),(.1684,-.0640),(.1622,-.0705),(.1545,-.0750),(.1455,-.0771),(.1340,-.0777),(.1000,-.0778),(.0500,-.0778)]   # inner edge of the leather lip, z .044
_hp=[(0,.0772),(.0300,.0762),(.0560,.0735),(.0840,.0685),(.1100,.0602),(.1350,.0460),(.1535,.0300),(.1655,.0150),(.1704,.0020),(.1702,-.0070),(.1680,-.0160),(.1636,-.0280),(.1588,-.0400),(.1522,-.0535),(.1444,-.0645),(.1360,-.0697),(.1250,-.0720),(.0900,-.0725),(.0450,-.0725)]                 # fine silver line in the funnel, z .018
_hf=[(0,.0640),(.0280,.0633),(.0530,.0612),(.0800,.0572),(.1050,.0498),(.1290,.0360),(.1465,.0210),(.1570,.0080),(.1614,-.0030),(.1605,-.0110),(.1583,-.0190),(.1530,-.0345),(.1455,-.0510),(.1385,-.0615),(.1300,-.0683),(.1190,-.0708),(.0900,-.0714),(.0450,-.0714)]                                       # edge of the glossy panel, z 0
_hb=[(0,.1278),(.0330,.1270),(.0600,.1245),(.0820,.1206),(.1000,.1158),(.1170,.1100),(.1320,.1033),(.1460,.0954),(.1620,.0852),(.1750,.0758),(.1870,.0645),(.1960,.0520),(.2020,.0390),(.2050,.0220),(.2050,.0060),(.2025,-.0100),(.1957,-.0305),(.1880,-.0495),(.1804,-.0645),(.1718,-.0795),(.1642,-.0900),(.1550,-.0970),(.1430,-.1013),(.1290,-.1030)]
_hb0=_hb+[(.0900,-.1032),(.0450,-.1032)]                                                                  # leather body without the arch over the column: outline for the cuts in the neighbours
_ha=[(.1185,-.1026),(.1115,-.0990),(.1030,-.0930),(.0880,-.0874),(.0620,-.0846),(.0300,-.0838)]             # the arch
HS=.0050                                                                                                  # the leather body sits this much to the right of the dials, as image 2 shows it
def _sym(h,sx=0): return [(x+sx,y) for x,y in h+[(0,h[-1][1])]+[(-x,y) for x,y in h[:0:-1]]]
def _bend(p,k,g=.020):
    "same closed curve with k points, closer together where it bends"
    d=np.roll(p,-1,0)-p; l=np.linalg.norm(d,axis=1); t=np.unwrap(np.arctan2(d[:,1],d[:,0])); q=np.abs(np.diff(np.r_[t,t[0]+2*np.pi])); q=np.convolve(np.r_[q[-9:],q,q[:9]],np.ones(19)/19,'valid'); c=np.r_[0,np.cumsum(l+g*q)]; u=np.linspace(0,c[-1],k,endpoint=False); r=np.r_[p,p[:1]]; return np.stack([np.interp(u,c,r[:,i]) for i in (0,1)],1)
def _soft(p,n): 
    for _ in range(n): p=(np.roll(p,1,0)+2*p+np.roll(p,-1,0))/4
    return p
def _ray(P,N,c):
    "first hit of the rays P+t N with the closed polygon c"
    a=c[None]; e=(np.roll(c,-1,0)-c)[None]; d=a-P[:,None]; k=N[:,None,0]*e[...,1]-N[:,None,1]*e[...,0]; k=np.where(np.abs(k)<1e-12,1e-12,k); t=(d[...,0]*e[...,1]-d[...,1]*e[...,0])/k; u=(d[...,0]*N[:,None,1]-d[...,1]*N[:,None,0])/k; t=np.where((u>=-1e-6)&(u<=1+1e-6)&(t>0),t,9.); return P+N*t.min(1)[:,None]
OO=_bend(_soft(cspl(_sym(_hl),1600),60),220); _no=_soft(nout(OO),4); _no=nrm(_no)
OP=_ray(OO,-_no,_soft(cspl(_sym(_hp),900),20)); OF=_ray(OO,-_no,_soft(cspl(_sym(_hf),900),20)); OB=_ray(OO,_no,_soft(cspl(_sym(_hb+_ha,HS),1400),12)); OC=_soft(cspl(_sym(_hb0,HS),240),2)
HZ=-.0185; HX=.1590                                                                                       # height where the leather body meets the dash top; distance of its left edge from CF at the satin line (right: HX+2 HS)
def _mkh():
    t=OC[OC[:,1]>.0]-[HS,0]; t=t[np.argsort(t[:,0])]; k=[0,.03,.060,.085,.110,.130,.150,.168,.180]; Y=np.interp(k,t[:,0],t[:,1]); v=CY+Y*.978+HZ*.208-.9272-.0010; q=np.linspace(0,.30,300); return q,pchip(q,k+[.192,.202,.212,.225,.242,.262,.285,.30],list(v)+[.0330,.0160,.0098,.0052,.0019,.0004,0,0])
HQ,HV=_mkh()
def hump(x): "extra height of the pad over the flat dash, following the hood"; return np.interp(np.abs(x-CF[0,3]-HS),HQ,HV)
SW,SH=.2550,.0985; SCF=frame((CX+.0040,.9035+SH/2*np.cos(D2(11)),-.6745-SH/2*np.sin(D2(11))),(-STACKYAW*np.cos(D2(11)),np.sin(D2(11)),np.cos(D2(11))))        # SW = width at the foot
# --- vent frames after images 8, 10, 11: outlines [BL,BR,TR,TL] in the plane of the band, x, y up from the line; all stand on the silver line (its upper edge is at .0058)
VY0,VY1,VY2=.0076,.0750,.0666                                                           # foot, top of the centre frame, top of the outer frames
VC=[(-.1703,VY0),(.1703,VY0),(.1566,VY1),(-.1566,VY1)]; VRC=[.0045,.0045,.0150,.0150]
VX=lambda sg:[(-(XE-.008),VY0),(-.5580,VY0),(-.5715,VY2),(-(XE-.008)+.0250,VY2)] if sg<0 else [(.5375,VY0),(XE-.022,VY0),(XE-.047,VY2),(.5520,VY2)]       # world x
VRS=lambda sg:[.0040,.0040,.0110,.0080] if sg<0 else [.0040,.0040,.0080,.0120]
CV=SF@trans(0,0,.0010); CVO=fillet(VC,VRC,9)
def side_vent(sg):
    "frame of an outer vent: x from its middle, y up from the line, in the chord plane of the band"
    P=VX(sg); xa,xb=P[0][0],P[1][0]; xm=(xa+xb)/2; za,zb=float(zf(xa)),float(zf(xb)); t=(zb-za)/(xb-xa); c,s=np.cos(D2(12)),np.sin(D2(12)); return frame((xm,YL,ZN+(za+zb)/2+.0010),nrm(A([-t*c,s,c])))
def side_out(sg): "outline of an outer vent in side_vent(sg), four corners"; P=A(VX(sg)); return P-[(P[0,0]+P[1,0])/2,0]
SVO={sg:fillet(side_out(sg),VRS(sg),9) for sg in (-1,1)}
LSX=max(-(XE-.012),-.6970); LSW=ccw(fillet([(LSX+.0100,-.0800),(LSX+.0830,-.0845),(LSX+.0880,-.0260),(LSX,-.0260)],[.0150,.0100,.0080,.0060],7))                     # light switch panel: hole in the lower dash, flat (x,-s)
def cuts(P,cut,what):
    if 'hood' in what: P,cut=snap(P,cut,CIv,inset(OC,.0030 if 'band' in what else .0025))
    if 'vents' in what:
        P,cut=snap(P,cut,np.linalg.inv(CV),inset(ccw(CVO),.0030),-.05,.05)
        for sg in (-1,1): P,cut=snap(P,cut,np.linalg.inv(side_vent(sg)),inset(ccw(SVO[sg]),.0030),-.05,.05)
    return P,cut
PIV={}
def knurl(name,r,z0,z1,M,n,part='static',dep=.00055,k=4,mat='knurl'):
    seg=n*k; rows=int(round((z1-z0)/(2*np.pi*r/n)*k)); a=np.arange(seg)/seg; z=np.linspace(0,1,rows+1); tri=lambda v:np.abs((v%1)*2-1)
    g=(z1-z0)/(2*np.pi*r/n); h=np.minimum(tri(a[:,None]*n+z[None]*g),tri(a[:,None]*n-z[None]*g)); h=np.minimum(h*1.6,1)*np.minimum(1,np.minimum(z,1-z)*rows/2)[None]
    rr=r-dep*(1-h); Z=np.broadcast_to(z0+(z1-z0)*z,rr.shape); P=np.stack([rr*np.cos(a*2*np.pi)[:,None],rr*np.sin(a*2*np.pi)[:,None],Z],-1); s=Surf(P,cu=True); s.outward(np.stack([0*Z,0*Z,Z],-1)); s.mesh(name,mat,part,M=M,crease=179)
def fluted(name,r,z0,z1,M,n,mat='satin',part='static',dep=.0005,k=6):
    "knob side with straight flutes"
    a=np.arange(n*k)/(n*k)*2*np.pi; f=.5+.5*np.cos(a*n); rr=lambda t:r-dep*f**2*t; b=min(.0008,(z1-z0)*.2); z=[(z0,0),(z0+b,1),(z1-b*1.2,1),(z1-b*.4,.4),(z1,0)]; P=np.stack([np.stack([rr(t)*np.cos(a),rr(t)*np.sin(a),np.full(len(a),q)],1) for q,t in z],1); s=Surf(P,cu=True); s.outward(np.stack([0*P[...,0],0*P[...,0],P[...,2]],-1)); s.mesh(name,mat,part,M=M,crease=50)
def disc(name,r,mat,M,uv,z=0,nr=10,seg=72,dome=0,part='static'):
    rr=np.linspace(0,1,nr+1)[1:]*r; a=np.arange(seg)/seg*2*np.pi; V=[(0,0,z+dome)]+[(q*np.cos(b),q*np.sin(b),z+dome*(1-(q/r)**2)) for q in rr for b in a]; F=[(0,1+i,1+(i+1)%seg) for i in range(seg)]
    for k in range(nr-1): 
        for i in range(seg): p,q=1+k*seg,1+(k+1)*seg; j=(i+1)%seg; F+=[(p+i,q+i,q+j),(p+i,q+j,p+j)]
    V=A(V); add(name,V,F,mat,part,UV=uv(V),M=M)
def grid_quad(name,w,h,M,mat,rect,size,nx=24,ny=10,z=0):
    gx,gy=np.meshgrid(np.linspace(-.5,.5,nx+1),np.linspace(-.5,.5,ny+1),indexing='ij'); m=ny+1; i,j=np.meshgrid(np.arange(nx),np.arange(ny),indexing='ij'); F=np.stack([i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1],-1).reshape(-1,4)
    x0,y0,rw,rh=rect; add(name,np.stack([gx*w,gy*h,0*gx+z],-1).reshape(-1,3),F,mat,UV=np.stack([(x0+(gx+.5)*rw)/size[0],(y0+(.5-gy)*rh)/size[1]],-1).reshape(-1,2),M=M)
def rloop(w,h,r,z,c=(0,0),k=5): q=rrect(w,h,r,k)+A(c); return np.c_[q,np.full(len(q),z)]
