"""Centre console after image 5: soft rail with a lit ledge, cup bay, roller lid, selector in its carbon frame, key field, carbon wing with the rotary controller, handbrake box, arm rest.
Plan coordinates (x, f): f = -z, forward. yd(z) = crest line of rail and wing; it climbs 12 % towards the dash. The deck lies 4.5 mm lower.
All contours below were read off image 5 pixel by pixel and put on the deck through the fitted camera m5."""
from body_net import *
from dash_core import SF
from scipy.interpolate import CubicSpline, splprep, splev
def cr(P,cnt):
    "Catmull-Rom with a fixed number of samples per span"
    P=A(P,float); q=np.concatenate([2*P[:1]-P[1:2],P,2*P[-1:]-P[-2:-1]]); o=[]
    for i,n in enumerate(cnt): t=(np.arange(n)/n)[:,None]; a,b,c,d=q[i:i+4]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    return np.concatenate(o+[P[-1:]])
_y=CubicSpline([-.80,-.62,-.50,-.40,-.30,-.22,-.14,-.06,.02,.10,.30,.46],[.6600,.6384,.6240,.6120,.6000,.5904,.5815,.5745,.5700,.5685,.5685,.5685])
def yd(z): return _y(np.clip(A(z,float),-.80,.46))
def slope(z): return (yd(z+.005)-yd(z-.005))/.01
def at(x,f,h=0.,a=0.): return frame((x,yd(-f)+h,-f),(0,1,-slope(-f)),(0,0,-1))@rotm((0,0,1),a)      # frame on the deck: +X right, +Y forward, +Z up
def bend(V,h=0.): return np.c_[V[:,0],yd(-V[:,1])+V[:,2]+h,-V[:,1]]
def bn(V,h=0.):
    "like bend, but the height goes along the surface normal"
    s=slope(-V[:,1]); k=1/np.sqrt(1+s*s); return np.c_[V[:,0],yd(-V[:,1])+(V[:,2]+h)*k,-V[:,1]-(V[:,2]+h)*k*s]
DK=-.0045
BD=lambda V:bend(V,DK)
def pnorm(p): t=nrm(np.gradient(p,axis=0)); return np.c_[t[:,1],-t[:,0]]      # right-hand normal of a path that runs to the rear = away from the deck on the left side
def cut(p,f0,f1): return p[(p[:,1]>=f0)&(p[:,1]<=f1)]
def grow(o,d): return inset(ccw(o),-d)
def sm(pts,n,s=.0004,g=0.,per=False):
    "smoothing spline through measured points, n samples by arc length, closer where it bends (g)"
    p=A(pts,float); p=np.concatenate([p,p[:1]]) if per else p; tck,_=splprep(p.T,s=len(p)*s*s,per=per,k=3); q=np.stack(splev(np.linspace(0,1,2400),tck),1); d=np.diff(q,axis=0); l=np.linalg.norm(d,axis=1); b=np.abs(np.diff(np.unwrap(np.arctan2(d[:,1],d[:,0])),append=np.nan)); b[-1]=b[-2]; b=np.convolve(np.pad(b,40,'wrap' if per else 'edge'),np.ones(81)/81,'valid')
    c=np.r_[0,np.cumsum(l+g*b)]; u=np.linspace(0,c[-1],n+per)[:n]; return np.stack([np.interp(u,c,q[:,i]) for i in range(q.shape[1])],1)
def _even(o,n,g=0.):
    "closed outline with n points, closer where it bends"
    q=np.concatenate([o,o[:1]]); d=np.diff(q,axis=0); l=np.linalg.norm(d,axis=1); t=np.arctan2(d[:,1],d[:,0]); b=np.abs((np.diff(np.r_[t[-1:],t])+np.pi)%(2*np.pi)-np.pi); b=(b+np.roll(b,-1))/2; b=(np.roll(b,1)+b+np.roll(b,-1))/3; c=np.r_[0,np.cumsum(l+g*b)]; u=np.linspace(0,c[-1],n,endpoint=False); return np.stack([np.interp(u,c,q[:,i]) for i in (0,1)],1)
# --- plan curves ------------------------------------------------------------------------------------------------------------------------
_G=[(-.1460,.780),(-.1376,.700),(-.1300,.632),(-.1243,.5822),(-.1192,.5356),(-.1141,.4936),(-.1106,.4531),(-.1064,.4200),(-.1032,.3899),(-.0971,.3588),(-.0919,.3364),(-.0862,.3168),(-.0798,.3038),(-.0690,.2941),(-.0557,.2845),(-.0325,.2734),(-.0084,.2613),(.0150,.2530),(.0260,.2494),(.0360,.2462)]       # groove between deck and rail
_E=[(-.1645,.780),(-.1555,.700),(-.1480,.632),(-.1418,.5824),(-.1362,.5391),(-.1307,.5001),(-.1255,.4600),(-.1200,.4190),(-.1141,.3854),(-.1048,.3392),(-.1010,.3200),(-.0940,.3010),(-.0822,.2865),(-.0702,.2759),(-.0464,.2573),(-.0224,.2444),(.0014,.2338),(.0140,.2277),(.0220,.2238),(.0285,.2207)]        # lit ledge under the rail, 22 mm lower
HE=lambda f:np.interp(f,[.30,.43],[-.0220,-.0320])                                                       # height of the ledge: 22 mm under the crest at the box, 32 mm along the flank
_E=[(x+.0006*k-.0062*np.clip((f+.0185*k-.550)/.080,0,1.4)**2,f+.0185*k) for x,f in _E for k in [np.clip((f-.29)/.13,0,1)]]
RP=sm([(*a,*b) for a,b in zip(_G,_E)],84,.0005,.05); G_,E_=RP[:,:2],RP[:,2:]
LQ=_E[:-4]+[(.0017,.2340),(.0076,.2312),(.0132,.2281),(.0172,.2255),(.0198,.2226),(.0212,.2190),(.0220,.2120),(.0224,.2033),(.0226,.1950),(.0227,.1800),(.0227,.1560),(.0224,.12),(.0218,.06),(.0215,-.05)]
LE=sm(LQ,100,.0002,.07)   # the ledge goes on along the wing: rim of the brake box
rise=lambda f,a:a*np.clip((A(f)-.530)/.100,0,1.25)**2                                                    # in front the cheek sweeps up into the dash
_SI=[(.1115,.668),(.1100,.640),(.1060,.602),(.1018,.5649),(.0975,.5217),(.0901,.4666),(.0832,.4270),(.0758,.4005),(.0684,.3741),(.0618,.3520),(.0522,.3226),(.0428,.2886),(.0338,.2547),(.0290,.2341),(.0271,.2150),(.0264,.1950),(.0257,.1624),(.0253,.1319),(.0252,.06),(.0252,-.05)]
_SO=[(.1306,.668),(.1290,.640),(.1271,.6090),(.1255,.5699),(.1243,.5350),(.1231,.4762),(.1227,.4074),(.1231,.3695),(.1240,.2803),(.1248,.2301),(.1255,.1811),(.1258,.1449),(.1260,.05),(.1260,-.050)]
SI=sm(_SI,74,.0004,.02); SO=sm(_SO,40,.0004)
xin=lambda f:np.interp(f,SI[::-1,1],SI[::-1,0]); xout=lambda f:np.interp(f,SO[::-1,1],SO[::-1,0]); xg=lambda f:np.interp(f,G_[::-1,1],G_[::-1,0])
wl=lambda f:np.interp(f,[.10,.20,.212,.222,.236,.30,.36,.43,.54,.60,.66],[.0027,.0028,.0042,.0046,.0032,.0033,.0033,.0030,.0030,.0034,.0036])   # lit lip of the carrier left of the carbon, over all
wr=lambda f:np.interp(f,[-.05,.36,.40,.4385,.476,.52,.56,.585,.61,.64],[.0012,.0012,.0014,.0022,.0043,.0067,.0090,.0092,.0066,.0050])   # fall on the right, widest under the dash
BO=_even(ccw(fillet([(-.1086,.5407),(-.0150,.5340),(.0774,.5262),(.0770,.4820),(.0712,.4212),(-.0160,.4247),(-.1062,.4342),(-.1076,.4870)],[.0135,.6,.0190,.3,.0175,.6,.0160,.5],14)),88,.030)     # cup bay
GA=sm([(-.1063,.4305),(-.1011,.4262),(-.0779,.4205),(-.0596,.4178),(-.0191,.4147),(.0160,.4128),(.0500,.4122),(.0650,.4128),(.0790,.4165)],40,.0003)   # groove under the bay
PR_=[(-.0768,.4205),(-.0675,.3528),(-.0609,.3157),(-.0546,.2836),(-.0526,.2740)]                                        # right edge of the key panel
def lip(name,o,w,mat,h0=0.,h=.0016,bendf=None,M=None,part='static'):
    "slim raised frame of width w outside outline o"
    o=ccw(o); q=lambda d,z:np.c_[inset(o,-d),np.full(len(o),z)]; L=[q(w+.0002,h0-.003),q(w,h0+h*.45),q(w*.86,h0+h*.86),q(w*.62,h0+h),q(w*.38,h0+h),q(w*.14,h0+h*.86),q(0,h0+h*.45),q(-.0002,h0-.004)]
    loft(name,[bendf(l) for l in L] if bendf else L,mat,M,part,crease=50)
def loftp(name,loops,mat):
    "loft whose texture lies in plan (carbon on gentle bevels)"
    L=A(loops,float); n,k=L.shape[:2]; i,j=np.meshgrid(np.arange(n-1),np.arange(k),indexing='ij'); F=np.stack([i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j],-1).reshape(-1,4); V=L.reshape(-1,3); add(name,V,F,mat,UV=np.c_[V[:,0],-V[:,2]],crease=60)
def fluted(name,r,z0,z1,M,n,mat='satin',part='static',dep=.0005,k=4):
    "knob side with fine straight flutes"
    a=np.arange(n*k)/(n*k)*2*np.pi; f=.5+.5*np.cos(a*n); b=(z1-z0)*.08; P=np.stack([np.stack([(r-dep*f*t)*np.cos(a),(r-dep*f*t)*np.sin(a),np.full(len(a),q)],1) for q,t in ((z0,0),(z0+b,1),(z1-b,1),(z1,0))],1); s=Surf(P,cu=True); s.outward(np.stack([0*P[...,0],0*P[...,0],P[...,2]],-1)); s.mesh(name,mat,part,M=M,crease=50)
def band(name,p,n,sec,mat,wf=None,hf=None,toward=(0,1.2,.3),crease=55,swap=True):
    "section [(d along the plan normal n, y over yd)] swept along the plan path p; wf/hf: per-row functions of the section index list"
    P=[]
    for i,(d,y) in enumerate(sec): d=d(p) if callable(d) else d; y=y(p) if callable(y) else y; q=p+n*(np.broadcast_to(d,(len(p),))[:,None]); P.append(np.c_[q[:,0],yd(-q[:,1])+y,-q[:,1]])
    S=Surf(np.stack(P,1)); S.toward(toward); S.mesh(name,mat,swap=swap,crease=crease); return S
def blind(name,P,face):
    "light blocker: not drawn, only keeps light away from a pocket that is black in the image; faces the point given"
    S=Surf(P).toward(face); S.mesh(name,'shell','hidden')
def console():
    body(); tub(); rail(); wing(); deck(); bay(); lid(); frame_(); selector(); controller(); handbrake(); armrest()
# --- body -------------------------------------------------------------------------------------------------------------------------------
def ytop(z): return np.interp(z,[-.80,-.36,-.26,-.10,.10,.46],[.5880,.5190,.5150,.5160,.5230,.5260])
def pan(x,k,D):
    "offset of the moulded wall from the ledge line, D under its upper edge, x: place on the ledge line; k: right wall of the box"
    q=np.clip((-x-.045)/.055,0,1); q=q*q*(3-2*q); u=np.maximum(D-.066,0)
    return (-.0014-(1-q)*.0095*np.clip((D-.0062)/.017,0,1)**.8-q*.32*u*u/(u+.008))*(1-k)+k*(-.0014+.0230*np.clip((D-.0062)/.046,0,1.3))
def body():
    "moulded side below the ledge: outer flank down to the carpet, front wall and right wall of the brake box in one piece; carpet on both sides of the tunnel"
    p=sm(LQ,58,.0003,.06); p=p[p[:,1]>-.045]; n=pnorm(p); x,f=p.T; y0=yd(-f)+HE(f)+rise(f,.021); k=np.clip((x-.0125)/.0085,0,1)*(f<.26); k=k*k*(3-2*k); q=np.clip((-x-.030)/.045,0,1); q=q*q*(3-2*q); yb=.505*(1-q)+.4625*q      # k: right wall, q: outer flank
    P=[]
    for t in (-.0036,-.0062,.02,.10,.22,.40,.62,.82,1.,1.02,1.03):
        y=y0+t if t<0 else y0-.0062-(y0-.0062-yb)*min(t,1.); D=y0-y; d=pan(x,k,D)+(.0022 if t==-.0036 else 0)-(.0016 if t==1.02 else .0140 if t==1.03 else 0); y=y-(.0016 if t>1 else 0); P.append(np.c_[p[:,0]+n[:,0]*d,y,-(p[:,1]+n[:,1]*d)])
    S=Surf(np.stack(P,1)); S.toward((-.1,.95,-.30)); S.mesh('panel','rubber',swap=True,crease=50)
    plate('corner',[(-.004,.2375),(.0085,.2310),(.0165,.2262),(.0205,.2215),(.0222,.2130),(.0300,.2130),(.0300,.2420),(-.004,.2450)],'rubber',.002,bevel=.0003,segs=1,bend=lambda V:bend(V,-.0222),back=False)
    zz=np.r_[-.80,-.68,-.56,-.46,-.36,-.26,-.10,.10,.40,.425,.442,.452,.458]; e=np.interp(zz,[.40,.425,.442,.452,.458],[1,.99,.95,.86,.70]); xl=np.interp(zz,[-.80,-.75,-.68,-.565,-.485,-.422,-.354,-.276,0,.46],[-.168,-.1585,-.1440,-.1250,-.1130,-.1045,-.0975,-.0930,-.0900,-.0940])+.0095; fl=np.interp(zz,[-.80,-.50,-.35,-.15,.46],[-.212,-.192,-.166,-.1285,-.1245]); xr=np.interp(zz,[-.80,-.62,-.5,-.36,-.10,0,.46],[.1330,.1325,.1262,.1218,.1235,.1060,.1040]); fr=np.interp(zz,[-.80,-.50,-.30,-.15,.46],[.160,.148,.140,.1350,.1235])
    for a,b,sg in ((xl,fl,-1),(xr,fr,1)):
        P=[np.stack([a+(b-a)*u],1) for u in ((0,.34,.66,.86,1.) if sg<0 else (0,.09,.30,.62,1.))]; top=np.where((sg>0)&(zz<.01),yd(zz)-.112,.4640); Surf(np.stack([np.c_[c[:,0]*(.6+.4*e),.234+(top-.234)*y*e,zz] for c,y in zip(P,(1.,.909,.70,.374,0.))],1),su=zz).toward((0,.40,-.2)).outward((0,.36,0)).mesh('tunnel','carpet',swap=True,crease=50)
def tub():
    "floor of the brake box: soft moulded tray with a rolled left edge, hollow fillets up to the front and right wall; the raised collar round the lever; behind it the plateau under the arm rest"
    p=sm(LQ,240,.0003,.06); p=p[(p[:,1]<.42)&(p[:,0]<.0125)]; w=p+pnorm(p)*(pan(p[:,0],0,yd(-p[:,1])+HE(p[:,1])-.5290)-.0004)[:,None]; w=np.r_[w,[(.0140,w[-1,1]-.0014),(.0230,w[-1,1]-.0050)]]; ff=lambda x:np.minimum(np.interp(x,w[:,0],w[:,1]),.3270); fs=.3270; yt=lambda f:np.interp(f,[-.46,-.10,.0,.33],[.5260,.5235,.5215,.5200]); xe=lambda f:np.interp(f,[-.05,.0,.1659,.2104,.2609,.3270],[-.0885,-.0888,-.0903,-.0934,-.0963,-.0998])
    V=((-.0012,.0122),(.0000,.0120),(.0003,.0088),(.0016,.0053),(.0044,.0024),(.0088,.0007),(.0140,0),(.036,0),(.060,0),(.100,0),(.150,0),(.215,0),(.300,0)); L_=((.0065,-.058),(.0035,-.030),(.0004,-.0110),(.0003,-.0062),(.0016,-.0027),(.0044,-.0007),(.0090,0)); R_=((-.0100,0),(-.0050,.0005),(-.0012,.0021),(.0022,.0058),(.0054,.0118),(.0064,.0122)); LQ_=A(sorted((f,x) for x,f in LQ if x>.0190)).T; P=[]
    for v,h in V:
        row=[]; f0=fs-v; a=float(xe(f0)); fr=.2455-v; xq=float(np.interp(fr,LQ_[0],LQ_[1])); b=xq-float(pan(xq,1.,yd(-fr)-.0220-yt(fr)))+.0004
        X=[a+d for d,_ in L_]+[a+.0090+(b-.0110-a-.0090)*t for t in (.10,.22,.38,.56,.78)]+[b+d for d,_ in R_]; H=[y for _,y in L_]+[0]*5+[y for _,y in R_]
        for j,(x,y) in enumerate(zip(X,H)): f=float(ff(max(x,a)))-v*(1.+(.10 if v>.2 else 0)); row.append((x+(.0070*max(0.,1-v/.030) if j<3 else 0),float(yt(f))+y+h*(1.-.75*min(y/.0122,1.) if j>8 else (0,0,0,0,0,.10,.25,.55,.85)[j]),-f))
        P.append(row)
    Surf(A(P)).toward((-.03,.80,-.10)).mesh('tub','rubber',swap=True,crease=50)
    zz=A([.015,.10,.25,.40,.425,.442,.452,.458]); e=np.interp(zz,[.40,.425,.442,.452,.458],[1,.99,.95,.86,.70]); P=[]
    for z,k in zip(zz,e):
        a,b=float(np.interp(z,[0,.46],[-.0888,-.0925])),float(np.interp(z,[0,.46],[.1010,.0985])); t=float(yt(-z)); q=A([(a+d,t+y) for d,y in L_]+[(a*.3+b*.7-.03,t)]+[(b-d,t+y) for d,y in L_[::-1]]); P.append(np.c_[q[:,0]*(.6+.4*k),.234+(q[:,1]-.234)*k,np.full(len(q),z)])
    Surf(A(P),su=zz).toward((0,1.2,0)).mesh('tub_r','rubber',swap=True,crease=50)
    o=fillet([(-.0800,-.110),(-.0850,.0300),(-.0850,.2100),(-.0400,.2100),(-.0330,.0300),(-.0220,-.110)],[.016,.10,.0180,.0180,.10,.016],5); lp=lambda d,z:np.c_[inset(ccw(o),d)[:,0],float(yt(.1))+z+0*o[:,0],-inset(ccw(o),d)[:,1]]                          # collar round the lever
    loft('hb_collar',[lp(-.0022,-.0008),lp(-.0006,.0014),lp(.0002,.0060),lp(.0018,.0086),lp(.0044,.0094),lp(.0066,.0084),lp(.0078,.0056),lp(.0084,-.0010),lp(.0094,-.0100)],'rubber',crease=60); q=inset(ccw(o),.0070); plate('hb_well',q,'rubber',.002,bevel=.0004,segs=1,bend=lambda V:np.c_[V[:,0],float(yt(.1))+.0002+V[:,2],-V[:,1]],back=False)
def rail():
    "leather cheek round the deck: broad, nearly flat top, soft round edge, steep outer face; a thin dark joint and the lit round ledge under it"
    g,e=G_,E_; d=e-g; w=np.linalg.norm(d,axis=1); d=d/w[:,None]; f=g[:,1]; u0=np.interp(g[:,0],[-.10,-.075,-.045,-.01],[.50,.50,.70,.80])*w; up=rise(f,.0070); lo=rise(f,.021); H=HE(e[:,1]); o=0*w; sec=[(o+.0003,o-.0090),(o+.0003,DK-.0012+up),(o+.0006,DK-.0003+up),(o+.0014,DK+.0002+up)]
    B=(u0,-.0056+up); A0=(o+.0014,DK+.0002+up); C=(w*.985,H+.0022+lo); la=np.minimum(.0052/np.maximum(np.hypot(B[0]-A0[0],B[1]-A0[1]),1e-6),.75); lc=np.minimum(.0052/np.hypot(C[0]-B[0],C[1]-B[1]),.6)
    a=[B[i]+(A0[i]-B[i])*la for i in (0,1)]; c=[B[i]+(C[i]-B[i])*lc for i in (0,1)]; sec.append(((A0[0]+a[0])/2,(A0[1]+a[1])/2+.0005))
    for t in np.linspace(0,1,7): sec.append(tuple((1-t)**2*a[i]+2*t*(1-t)*B[i]+t*t*c[i] for i in (0,1)))
    sec+=[tuple(c[i]*.45+C[i]*.55 for i in (0,1)),C,(w*.96,H+.0010+lo),(w*.86,H+.0004+lo)]
    P=[]
    for u,y in sec: q=g+d*u[:,None]; P.append(np.c_[q[:,0],yd(-q[:,1])+y,-q[:,1]])
    S=Surf(np.stack(P,1)); S.toward((-.1,1.2,-.3)); S.mesh('rail','leatherB',swap=True,crease=55)
    r=lambda y:(lambda p:y+HE(p[:,1])+rise(p[:,1],.021))
    band('ledge',LE,pnorm(LE),[(-.0024,r(.0002)),(-.0014,r(.0008)),(.0002,r(.0009)),(.0016,r(.0003)),(.0025,r(-.0009)),(.0028,r(-.0023)),(.0023,r(-.0036)),(.0008,r(-.0044))],'anod',toward=(-.4,1.4,-.1))
def wing():
    "carbon wing: one S-curve from the dash cheek to the arm rest, rolled left shoulder, crisp right edge with a dark fall"
    f=np.unique(np.round(np.r_[np.linspace(-.05,.20,11),np.linspace(.20,.45,28),np.linspace(.45,.664,16)],6)); a,b=xin(f),xout(f); na=1/np.sqrt(1+np.gradient(a,f)**2); W=b-a; L=[]
    for d in (.0003,.0004,.0012,.0026,.0044,.0066,.0092): L.append((a+np.minimum(d/na,W*.42),-.0032*np.clip(1-d/.0085,0,1)**2.0-.0022*(d<.00035)))
    for k in (.33,.5,.67): L.append((a+W*(.20+.62*k),0*f))
    for d in (.0060,.0034,.0016,.0005,.0003): L.append((b-np.minimum(d,W*.2),-.0014*np.clip(1-d/.0075,0,1)**2-.0022*(d<.00035)))
    x=np.stack([l[0] for l in L],1); h=np.stack([l[1]+0*f for l in L],1)+.0014; o=np.argsort(x,axis=1); x=np.take_along_axis(x,o,1); h=np.take_along_axis(h,o,1); F_=np.broadcast_to(f[:,None],x.shape); V=np.stack([x,yd(-F_)+h,-F_],-1); n,m=x.shape; i,j=np.meshgrid(np.arange(n-1),np.arange(m-1),indexing='ij'); q=np.stack([i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1],-1).reshape(-1,4); V=V.reshape(-1,3)
    c=np.cross(V[q[0,1]]-V[q[0,0]],V[q[0,3]]-V[q[0,0]]); add('wing',V,q if c[1]>0 else q[:,::-1],'carbon',UV=np.c_[V[:,0],-V[:,2]],crease=60)
    p=SI; n=pnorm(p); w=wl(p[:,1]); ol=lambda v:np.where(p[:,1]>.232,.0026+w,v); hl=np.interp(p[:,1],[.210,.221,.250,.400,.460],[0,-.0030,-.0014,-.0014,0]); c=lambda u,y:(.0008+(w-.0008)*u,hl+y)     # left carrier: joint, lit round lip of 3 mm (lower beside the deck), then the wall down to the ledge
    band('wing_l',p,n,[(-.0034,-.0064),(.0005,-.0058),(.0007,hl-.0026),c(.10,-.0012),c(.32,-.0003),c(.62,-.0002),c(.86,-.0010),(w,hl-.0026),(ol(.0032+0*w),-.0085),(ol(.0034+0*w),-.0206)],'leatherB',toward=(-.2,1.2,-.1))
    p=SO; n=-pnorm(p); w=wr(p[:,1]); band('wing_r',p,n,[(.0001,-.0052),(.0002,-.0010),(.0007,.0000),(w*.30+.0009,-.0008),(w*.66+.0010,-.0024),(w+.0012,-.0052),(w+.0026,-.0094),(w+.0032,-.0160),(w+.0028,-.0400)],'rubber',toward=(.10,1.2,-.1))
    band('wing_s',p,n,[(w+.0028,-.0390),(w+.0024,-.0640),(w+.0026,-.0900),(w+.0060,-.1250)],'rubber',toward=(.6,.5,-.3))
# --- deck -------------------------------------------------------------------------------------------------------------------------------
_q=lambda P:A(P,float)
FO=_q([(-.0697,.4137),(.0550,.4045),(.0130,.2598),(-.0440,.2800)]); FC=_q([(-.0618,.3925),(.0372,.3862),(.0078,.2806),(-.0368,.2928)]); FI=_q([(-.0482,.3840),(.0305,.3790),(.0095,.3010),(-.0335,.3085)])   # carbon frame: foot, crest, opening of the boot (front left, front right, rear right, rear left)
RO,RC_,RI=(.0110,.0100,.0055,.0075),(.0090,.0080,.0034,.0042),(.0060,.0060,.0070,.0070)
def rq(q,r,d=0.,seg=6):
    "ring of the frame: same vertex count for every quad, starting at the rear left corner"
    p=q[::-1]; p=inset(p,d) if d else p; return fillet(p,[max(.0008,x-d) for x in r[::-1]],seg)
def deck():
    g=.00055; base=G_[(G_[:,1]>.2470)&(G_[:,1]<.66)]; gl=base+(-pnorm(base))*(g+.0003)          # rail side, already moved in
    sr=cut(SI,.2460,.652); sr=sr+pnorm(sr)*(wl(sr[:,1])+.0015)[:,None]                                                                    # wing side
    # A: panel round the cup bay with two legs beside the roller lid that run in under the stack
    a=gl[gl[:,1]>.4295]; a=np.r_[[(np.interp(.655,G_[::-1,1],G_[::-1,0])+g,.655)],a[a[:,1]<.654]]; lx=GA[(GA[:,0]>a[-1,0])&(GA[:,0]<np.interp(.4155,sr[::-1,1],sr[::-1,0])-.0015)]+[0,g]; b=sr[(sr[:,1]>.4180)][::-1]; lx=lx[lx[:,0]>a[-1,0]+.0015]
    o=np.concatenate([a,lx,b,[(b[-1,0]+.0005,.655)],fillet([(.0900,.655),(.0843,.5830),(.0826,.5392),(-.0968,.5534),(-.1019,.5784),(-.1073,.6024),(-.1135,.655)],[0,.02,.0035,.0035,.02,.02,0],4)]); plate('deck_a',ccw(o),'rubber',.004,[grow(BO,.0021)],bevel=.0006,segs=2,bend=BD,grid=.022,back=False)
    # B: key panel with the field of the three keys
    pr=cr(_q(PR_),(4,4,4,3)); pr=np.stack([pr[:,0],pr[:,1]],1); xp=lambda f:np.interp(f,pr[::-1,1],pr[::-1,0]); fr=lambda x:np.interp(x,gl[:,0],gl[:,1]); b=gl[(gl[:,1]<.4270)&(gl[:,0]<-.0560)]; l=GA[(GA[:,0]>b[0,0]+.003)&(GA[:,0]<-.0775)]-[0,g]; r=pr[(pr[:,1]<.4170)&(pr[:,1]>fr(pr[:,0]))]-[g,0]; r=np.r_[r,[(r[-1,0]+.0004,fr(r[-1,0]+.0004)+.0002)]]; b=b[b[:,0]<r[-1,0]-.0015]
    KF=fillet([(-.0990,.4106),(-.0774,.4146),(-.0645,.3206),(-.0826,.3189),(-.0876,.3282)],[.0030,.0030,.0030,.0050,.0120],5)
    plate('deck_b',ccw(np.concatenate([b,r[::-1],l[::-1]])),'rubber',.004,[KF],bevel=.0005,segs=2,bend=BD,grid=.024,back=False)
    # C: soft black round the frame, D: carbon right of it; both run in under the frame
    mid=rq(FO,RO,.0060); n=len(mid)//4; tl,bl,br_,tr=mid[3*n:],mid[:n],mid[n:2*n],mid[2*n:3*n]
    x1=.0095; b=np.r_[gl[(gl[:,0]>-.0545)&(gl[:,0]<x1-.0015)],[(x1-.0002,fr(x1))]]; r=pr[pr[:,1]<.4170]+[g,0]; r=r[r[:,1]>fr(r[:,0])]; r=np.r_[r,[(r[-1,0]+.0004,fr(r[-1,0]+.0004)+.0002)]]; b=b[b[:,0]>r[-1,0]+.0015]; l=GA[(GA[:,0]>-.0755)&(GA[:,0]<.0140)]-[0,g]; l=np.r_[l,[(.0150,GA[np.argmin(np.abs(GA[:,0]-.0150)),1]-g),(.0150,.4000)]]
    plate('deck_c',ccw(np.concatenate([r,b,[(br_[0][0]-.004,br_[0][1]+.004)],bl[::-1],tl[::-1],l[::-1]])),'rubber',.004,bevel=.0005,segs=2,bend=BD,grid=.024,back=False)
    b=np.r_[gl[(gl[:,0]>x1+.0004)&(gl[:,0]<.0258)],[(.0274,fr(.0274))]]; l=GA[(GA[:,0]>.0172)&(GA[:,0]<np.interp(.4130,sr[::-1,1],sr[::-1,0])-.0012)]-[0,g]; s=sr[(sr[:,1]<.4135)&(sr[:,1]>.2510)]; l=np.r_[[(.0161,.4000),(.0161,GA[np.argmin(np.abs(GA[:,0]-.0161)),1]-g)],l]
    plate('deck_d',ccw(np.concatenate([[(x1+.0004,fr(x1)+.0002)],b,s[::-1],l[::-1],tr[::-1],br_[::-1]])),'carbon',.004,bevel=.0005,segs=2,bend=BD,grid=.024,back=False)
    for q in (GA,pr,gl):                                                                                 # dark ground seen through the joints
        n_=np.stack([-np.gradient(q[:,1]),np.gradient(q[:,0])],1); n_=nrm(n_); S=Surf(np.stack([np.c_[(q+n_*d)[:,0],yd(-(q+n_*d)[:,1])+DK-.0022,-(q+n_*d)[:,1]] for d in (-.0022,.0022)],1)); S.toward((0,1.5,-.3)); S.mesh('joint','gloss')
    keys(KF)
def keys(KF):
    q=lambda *p:A(p,float)
    def ln(p,r): return fillet(p,r,4)
    K1=ln([(-.0982,.4098),(-.0777,.4137),(-.0757,.3935),(-.0962,.3916)],[.0025,.0025,.0008,.0008]); K3=ln([(-.0896,.3462),(-.0687,.3492),(-.0651,.3213),(-.0824,.3196),(-.0869,.3283)],[.0008,.0008,.0025,.0045,.0115])
    for K,ic,sz in ((K1,'esc',.0088),(K3,'damper',.0088)):
        K=ccw(inset(ccw(K),.0002)); c=(K.max(0)+K.min(0))/2; M=at(c[0],c[1],DK-.0006); btn(1,1,M,None,shape=K-c,H=.0014,dome=.0003,ring=None,bev=.0005); glyph(ic,sz,sz,M@trans(.0010 if ic=='damper' else 0,-.0010 if ic=='damper' else 0,.0021)@rotm((0,0,1),.10))
    B=lambda V:bend(V,DK); c4=q((-.0950,.3862),(-.0774,.3884),(-.0713,.3530),(-.0897,.3506))                                              # rocker key with raised ends
    t=A([0,.012,.03,.07,.12,.17,.30,.50,.68,.80,.86,.91,.95,.985,1.]); hh=A([-.0030,.0012,.0021,.0026,.0021,.0011,.0004,.0002,.0004,.0008,.0016,.0022,.0019,.0009,-.0030]); s=A([0,0,.03,.5,.97,1,1]); sh=A([-.0030,-.0004,0,0.0002,0,-.0004,-.0030]); S_,T_=np.meshgrid(s,t,indexing='ij'); P2=(c4[0]*(1-S_[...,None])+c4[1]*S_[...,None])*(1-T_[...,None])+(c4[3]*(1-S_[...,None])+c4[2]*S_[...,None])*T_[...,None]; Hh=np.minimum(hh[None]+np.maximum(sh,-.0004)[:,None],np.where(sh<-.002,-.003,9)[:,None])
    V=B(np.c_[P2.reshape(-1,2),Hh.reshape(-1)]).reshape(P2.shape[:2]+(3,)); Surf(V).toward((0,1.5,-.35)).mesh('key_r','satin',crease=60); M=at(*(c4.mean(0)),DK); glyph('mode',.0092,.0092,M@trans(.0004,.0006,.0006)@rotm((0,0,1),.10))
    o=[c4[3]+[-.0014,.0],c4[0]+[-.0014,.0014],c4[1]+[.0014,.0014],c4[2]+[.0014,.0]]; w=fillet(o,[0,.0028,.0032,0],6); w=np.roll(w,-int(np.argmin(np.linalg.norm(w-o[0],axis=1))),0); p=np.concatenate([np.linspace(w[i],w[i+1],4 if np.linalg.norm(w[i+1]-w[i])>.006 else 1,endpoint=False) for i in range(len(w)-1)]+[w[-1:]]); tt=nrm(np.gradient(p,axis=0)); nn=np.c_[-tt[:,1],tt[:,0]]; m=len(p); u=np.linspace(0,1,m); wd=.00100+.00030*np.sin(np.pi*u)**.6; ht=.0027*np.clip(np.minimum(u,1-u)/.05,.15,1)
    sec=[(-1,-.0030,0),(-1,0,.45),(-.7,0,.85),(-.2,0,1.),(.3,0,1.),(.75,0,.85),(1,0,.45),(1,-.0030,0)]; S=Surf(np.stack([B(np.c_[p+nn*(a*wd)[:,None],z0+ht*k]) for a,z0,k in sec],1)); S.toward((0,1.5,-.35)); S.mesh('key_rim','brushed',crease=60)
def bay():
    "cup bay: fine outer lip, dark shoulder, bright rolled step, satin wall, black floor with the arc of the cup opening"
    o=BO; e=nrm(np.roll(o,-1,0)-np.roll(o,1,0)); k=(.35+.65*np.clip(-e[:,0],0,1)**2)[:,None]; L=lambda d,z:BD(np.c_[inset(o,min(d,.0031)+0.)+(inset(o,.0131)-inset(o,.0031))*100*k*max(d-.0031,0),np.full(len(o),z)])
    w=1-.52*np.clip((-e[:,0]-.35)/.5,0,1)*(o[:,1]>.45); R=lambda d,z:(lambda q:BD(np.c_[q,np.full(len(o),z)]))(o+nrm(inset(o,1e-3)-o)*((.0013+(d-.0013)*w)[:,None]))
    loft('bay_rim',[R(-.0020,-.0030),R(-.0018,.0002),R(-.0012,.0011),R(-.0003,.0015),R(.0006,.0012),R(.0012,.0003),R(.0013,-.0008)],'brushed',crease=60)
    loft('bay_sh',[L(.0013,-.0004),L(.0016,-.0010),L(.0023,-.0028),L(.0028,-.0052),L(.0031,-.0070)],'anod',crease=60)
    loft('bay_step',[L(.0031,-.0068),L(.0032,-.0072),L(.0035,-.0077),L(.0041,-.0082),L(.0046,-.0089),L(.0049,-.0099)],'brushed',crease=60)
    loft('bay_wall',[L(.0049,-.0099),L(.0060,-.0125),L(.0078,-.0155),L(.0083,-.0166)],'anod',crease=60)
    HF=-.0168; loft('bay_fil',[L(.0083,-.0160),L(.0086,-.0166),L(.0094,-.0169),L(.0104,-.0168)],'rubber',crease=60)
    c=A([-.0205,.4245]); q=inset(o,.0100); fl=q[:,1].min(); r=.0702; 
    def arc(r,n=45): # part of the circle inside the floor
        t=np.linspace(0,np.pi,721); p=c+r*np.c_[np.cos(t),np.sin(t)]; k=np.flatnonzero(inpoly(inset(q,-.0004),p)); t=np.linspace(t[k[0]],t[k[-1]],n); return c+r*np.c_[np.cos(t),np.sin(t)]
    a=arc(r); plate('bay_floor',q,'rubber',.003,[ccw(a)],bevel=.0004,segs=1,bend=lambda V:bend(V,DK+HF),grid=.02,back=False)
    b=_even(inset(o,.0150),24); m=b.mean(0); blind('bay_shade',np.stack([np.c_[(m+(b-m)*k)[:,0],yd(-(m+(b-m)*k)[:,1])+DK-.0085,-(m+(b-m)*k)[:,1]] for k in (1.,.55,.02)],1),(m[0],.40,-m[1]))
    def ring(name,mat,rr,crease=60):
        P=[]
        for d,z in rr: w=arc(d); P.append(np.c_[w[:,0],yd(-w[:,1])+DK+HF+z,-w[:,1]])
        S=Surf(np.stack(P,1)); S.outward((c[0],.40,-c[1])); S.mesh(name,mat,crease=crease)
    ring('bay_ring','rubber',[(.0700,-.0030),(.0692,-.0030),(.0689,-.0010),(.0684,-.0002),(.0668,.0003),(.0648,.0002),(.0646,-.0006)])
    ring('bay_arc','brushed',[(.0646,-.0010),(.0643,.0006),(.0635,.0014),(.0625,.0013),(.0617,.0003),(.0614,-.0008)]); ring('bay_arc2','anod',[(.0614,-.0012),(.0606,-.0002),(.0598,.0003),(.0591,-.0001),(.0588,-.0012),(.0587,-.0026)]); ring('bay_cup','gloss',[(.0588,-.0014),(.0582,-.0160),(.0570,-.0200)]); plate('bay_bot',ccw(arc(.0590)),'gloss',.002,bevel=.0003,segs=1,bend=lambda V:bend(V,DK+HF-.0195),back=False)
def lid():
    "roller lid: plain black, runs in under the stack; over it the sill with a double lip"
    f=A([.5300,.5360,.5380,.5440,.5620,.5800,.6000,.6300,.6900]); h=A([-.0040,-.0040,-.0075,-.0082,-.0080,-.0078,-.0078,-.0079,-.0079]); u=np.linspace(0,1,5)[:,None]; xl,xr=np.interp(f,[.5392,.5534,.5784,.6024,.655],[-.0998,-.1000,-.1050,-.1105,-.1165]),np.interp(f,[.5392,.583,.655],[.0858,.0875,.0935]); X=xl+(xr-xl)*u; Fs=f[None]-.0060*np.clip((X+.0070)/.0855,-1.2,1.); Surf(np.stack([X,yd(-Fs)+DK+h[None],-Fs],-1)).toward((0,1.4,.3)).mesh('lid','rubber',crease=60)
    # sill under the foot of the stack
    x=np.r_[-.1266,-.1256,-.04,.04,.1256,.1266]; e=np.r_[.0030,0,0,0,0,.0030]
    ap=[(.1238,-.0140),(.1242,-.0086),(.1254,-.0058),(.1276,-.0037),(.1306,-.0027),(.1380,-.0021),(.1480,-.0020),(.1600,-.0023),(.1700,-.0027),(.1742,-.0030),(.1767,-.0040),(.1783,-.0062),(.1790,-.0100),(.1788,-.0360)]     # the leather piece under the panel in one sheet down to s .179
    si=[(.1812,-.0400),(.1819,-.0110),(.1826,-.0088),(.1840,-.0077),(.1900,-.0074),(.1932,-.0077),(.1945,-.0088),(.1950,-.0108),(.1952,-.0170),(.1963,-.0170),(.1964,-.0104),(.1971,-.0091),(.1984,-.0089),(.1995,-.0099),(.1999,-.0122),(.1990,-.0400)]
    for nm,sec,mt,wx in (('apron',ap,'leatherB',1.),('sill',si,'rubber',1.034)): S=Surf(xf(SF,np.stack([[(a*wx,-q,z-k) for q,z in sec] for a,k in zip(x,e)]).reshape(-1,3)).reshape(len(x),len(sec),3)); S.outward((0,.66,-.75)); S.mesh(nm,mt,crease=60)
    X,Z=np.meshgrid([-.172,-.06,.05,.150],[-.785,-.700,-.640,-.590,-.560],indexing='ij'); blind('lid_shade',np.stack([X,yd(Z)+.0075+.0100*(Z>-.57),Z],-1),(0,.40,-.62))
def frame_():
    "carbon frame round the boot: foot in a joint, one slanted facet per side, rounded crest; inside a soft black collar that sinks to the boot"
    F=lambda V:bn(V,DK); R=lambda q,r,d,z,s=6:np.c_[rq(q,r,d,s),np.full(4*(s+1),z)]; a=R(FO,RO,.0005,.0009); b=R(FC,RC_,0,.0074); mx=lambda t,e:np.c_[a[:,:2]*(1-t)+b[:,:2]*t,a[:,2]*(1-t)+b[:,2]*t+e]
    loftp('frm',[F(l) for l in (R(FO,RO,-.0002,-.0030),R(FO,RO,.0,.0002),a,mx(.10,.0003),mx(.5,.0007),mx(.88,.0004),b,R(FC,RC_,.0007,.0078),R(FC,RC_,.0014,.0076),R(FC,RC_,.0017,.0068))],'carbon')
    c=R(FC,RC_,.0026,.0062); d=R(FI,RI,0,.0042); mx=lambda t,e:np.c_[c[:,:2]*(1-t)+d[:,:2]*t,c[:,2]*(1-t)+d[:,2]*t+e]
    loft('collar',[F(l) for l in (R(FC,RC_,.0017,.0064),R(FC,RC_,.0020,.0052),R(FC,RC_,.0022,.0060),c,mx(.12,.0005),mx(.35,.0012),mx(.65,.0016),mx(.88,.0011),d,R(FI,RI,.0009,.0026),R(FI,RI,.0014,-.0010),R(FI,RI,.0018,-.0080),R(FI,RI,.0040,-.0125))],'rubber',crease=60)
# --- selector ---------------------------------------------------------------------------------------------------------------------------
SC=(-.0115,.3385); SA=.105                                                                              # axis on the deck; turned a little towards the driver
def _se(a,rx,ry,n,o=0.): return np.c_[rx*np.sign(np.cos(a))*np.abs(np.cos(a))**(2/n),ry*np.sign(np.sin(a))*np.abs(np.sin(a))**(2/n)+o]
_T=CubicSpline([0,.0073,.0200,.0326,.0450,.0540,.0600],A([(.0152,.0160,0),(.0152,.0165,-.0002),(.0163,.0187,-.0010),(.0179,.0208,-.0020),(.0195,.0226,-.0030),(.0209,.0236,-.0034),(.0216,.0238,-.0034)]))
HZ0,HH=.0605,.0250
def head(a,zs,ws):
    "drop-shaped head: rings at the angles a, first at the heights zs, then over the dome (ws 0..1, share of its height); broad across, round from front to rear; the lower end is cut square to the line of sight"
    nn=lambda z:np.interp(z,[0,.02,.045,.06],[2.5,2.5,2.5,2.5]); tl=lambda P:np.c_[P[:,:2],P[:,2]+np.clip((P[:,2]-.030)/.04,0,1)**1.3*(.08*P[:,1])-.24*P[:,1]*np.clip(1-P[:,2]/.03,0,1)**2]
    L=[tl(np.c_[_se(a,*_T(z)[:2],nn(z),_T(z)[2]),np.full(len(a),z)]) for z in zs]; rx,ry,oy=_T(HZ0)
    for w in ws: L.append(tl(np.c_[_se(a,max(rx*(1-w**3.5)**(1/3.5),1e-4),max(ry*(1-w**2.05)**(1/2.05),1e-4),2.5-.35*w,oy),np.full(len(a),HZ0+HH*w)]))
    return np.stack(L)
def selector():
    G=at(*SC,DK,SA); k=60; ds=-.040; a=np.arange(k)/k*2*np.pi+ds; Gi=np.linalg.inv(G)
    # boot: soft skirt that runs up from the collar, lumps over the rear corners, hollows beside the seam, folds up to the neck, pressed front seam with a double row
    o=xf(Gi,bn(np.c_[rq(FI,RI,.0002),np.full(28,.0004)],DK)); an=np.unwrap(np.arctan2(o[:,1],o[:,0])); i=np.argsort(an%(2*np.pi)); O=np.stack([np.interp(a,(an%(2*np.pi))[i],o[i,j],period=2*np.pi) for j in range(3)],1); da=lambda q:np.angle(np.exp(1j*(a-q))); rear=np.exp(-(da(1.5*np.pi)/.75)**4)[:,None]
    O[:,2]+=.0010*(1-rear[:,0]); B0=_se(a,.0208,.0204,2.6); L=[O,np.c_[O[:,:2]*.45+B0*.55,O[:,2]*rear[:,0]-.0130*(1-rear[:,0])]]; q=lambda t:np.c_[O[:,:2]*(1-t)*.97+B0*t*1.12,-.0030-.0100*rear[:,0]]; blind('sel_shade',xf(G,np.stack([q(t) for t in (0.,.4,.85)],1).reshape(-1,3)).reshape(k,3,3),(SC[0],.50,-SC[1]))
    z_=[-.0020,.0010,.0040,.0070,.0100,.0130,.0165,.0205,.0250,.0300,.0350,.0400,.0440,.0466]; zk=[-.002,.004,.0100,.0165,.025,.035,.0466]; rx=CubicSpline(zk,[.0210,.0223,.0232,.0214,.0182,.0163,.0155]); ry=CubicSpline(zk,[.0202,.0208,.0214,.0204,.0182,.0168,.0161])
    for z in z_:
        h=np.clip((z+.002)/.049,0,1); q=_se(a,float(rx(z)),float(ry(z)),2.6); d=nrm(q); f=0*a
        for q0,s in ((1.25*np.pi+ds,1),(1.75*np.pi+ds,-1)):
            e=da(q0); f+=.0034*np.exp(-(e/.40)**2)*np.exp(-((z-.0105)/.0062)**2)-.0050*np.exp(-((e-s*.42)/.24)**2)*np.exp(-((z-.0035)/.0050)**2)+.0018*np.exp(-((e-s*(.16+(z-.012)*20))/.17)**2)*np.exp(-((z-.021)/.010)**2)-.0018*np.exp(-((e-s*(.48+(z-.012)*20))/.16)**2)*np.exp(-((z-.019)/.009)**2)
        f+=(.0007*np.sin(5*a+190*z)+.0006*np.sin(9*a-260*z+1.))*np.clip(1-h,0,1)**.8*np.clip(h*6,0,1)*(np.abs(da(1.5*np.pi+ds))>.20); q=q+d*f[:,None]; L.append(np.c_[q,z-.24*q[:,1]*h**4])
    S=Surf(np.stack(L),cv=True); S.outward((0,0,.01)); jr=3*k//4; g=np.zeros(S.P.shape[:2]); g[2:,jr]-=.0011; g[2:,[jr-1,jr+1]]+=.0002; S.disp(g); S.mesh('sel_boot','leatherB',M=G,crease=80)
    for o in (-.46,.46): run('sel_st',*S.at(np.linspace(1.4,len(z_)+.8,80),np.full(80,jr+o)),M=G,mat='threadB',pitch=.0027,L=.0021,r=.00040,lift=.0003,lite=False)
    K=G@trans(0,0,.0462)@rotm((1,0,0),.05)@rotm((0,1,0),-.040); zs=np.r_[0,.0010,.0035,.0080,.0140,.0200,.0265,.0330,.0395,.0455,.0510,.0560,.0600]; s=head(a,zs,[.22,.42,.58,.71,.81,.89,.945,.98,.996,1.]); GS=Surf(s,cv=True); GS.outward(np.stack([0*s[...,0],0*s[...,1]-.002,np.clip(s[...,2],0,.05)],-1)); GS.mesh('sel_grip','anod',M=K,crease=60)
    loft('sel_neck',[(lambda q:np.c_[q,z-.24*q[:,1]])(_se(a,.0153+d,.0161+d,2.5)) for d,z in ((-.0010,-.0012),(.0003,-.0010),(.0006,-.0004),(.0005,.0003),(.0001,.0006),(-.0005,.0006))],'brushed',K,crease=60)
    # inlay and silver contour are drawn in a view 43 deg from above and laid on the head along that direction
    from scipy.interpolate import CloughTocher2DInterpolator as CT
    ca,sa=np.cos(np.radians(43)),np.sin(np.radians(43)); D_=head(np.linspace(np.pi+.03,2*np.pi-.03,121),np.linspace(.004,HZ0,60)[:-1],np.sin(np.radians(np.linspace(0,88,46)))); D2_=head(np.linspace(.0,np.pi,60),[],np.sin(np.radians(np.linspace(10,88,36)))); Q=[]
    for d in (D_,D2_): S_=Surf(d); S_.outward((0,0,.03)); n_=S_.normals(); k_=(-n_[...,1]*ca+n_[...,2]*sa)>.04; Q.append(np.c_[d[k_],n_[k_]])
    Q=np.concatenate(Q); uv=np.c_[Q[:,0],Q[:,1]*sa+Q[:,2]*ca]; _,ui=np.unique(np.round(uv*3e3),axis=0,return_index=True); fw=CT(uv[ui],np.c_[(-Q[:,1]*ca+Q[:,2]*sa),Q[:,3:]][ui],rescale=True)
    def on(U,V,h): r=fw(np.c_[U,V]); assert np.isfinite(r).all(),(U[~np.isfinite(r[:,0])],V[~np.isfinite(r[:,0])]); n=nrm(r[:,1:]); return np.c_[U,V*sa-r[:,0]*ca,V*ca+r[:,0]*sa]+n*np.asarray(h).reshape(-1,1),n
    ol=ccw(sm(_IN,120,.00015,.012,True)); plate('sel_inlay',ol,'satin',.0016,bevel=.0004,segs=2,M=K,bend=lambda V:on(V[:,0],V[:,1],V[:,2]+.0007)[0],grid=.0036,back=False,crease=50)
    v=ol[:,1]; side=np.clip((v-_IV[0])/.012,0,1)*np.clip((_IV[1]-v)/.012,0,1); w=.00075+.00105*side**1.2*np.where(ol[:,0]<0,1.15,1.10); e=ol+(grow(ol,1e-3)-ol)*1e3*(w*.75)[:,None]; p,n=on(e[:,0],e[:,1],.0003+0*w); t=nrm(np.roll(p,-1,0)-np.roll(p,1,0)); X=nrm(np.cross(t,n)); q=A([(-1,-.55),(-.85,.30),(-.35,.62),(.35,.62),(.85,.30),(1,-.55)]); P=p[:,None]+X[:,None]*(q[None,:,:1]*w[:,None,None])+n[:,None]*(q[None,:,1:]*np.minimum(w,.0009)[:,None,None]); S=Surf(P,cu=True); S.outward(p[:,None]-n[:,None]*.002); S.mesh('sel_line','brushed',M=K,crease=70)
_IN=[(.0020,.0653),(-.0060,.0650),(-.0125,.0629),(-.0170,.0592),(-.0188,.0530),(-.0186,.0457),(-.0167,.0311),(-.0138,.0206),(-.0109,.0142),(-.0068,.0112),(-.0011,.0101),(.0056,.0107),(.0098,.0146),(.0125,.0240),(.0154,.0362),(.0171,.0455),(.0172,.0530),(.0148,.0597),(.0092,.0637)]; _IV=(.012,.062)
# --- controller -------------------------------------------------------------------------------------------------------------------------
_CO=[(.0635,.3250),(.0689,.3307),(.0823,.3330),(.0920,.3322),(.1050,.3286),(.1115,.3240),(.1138,.3170),(.1143,.2995),(.1165,.2779),(.1177,.2538),(.1138,.2298),(.1070,.2040),(.1028,.1964),(.0949,.1934),(.0844,.1926),(.0696,.1956),(.0568,.2010),(.0535,.2080),(.0508,.2259),(.0489,.2461),(.0499,.2633),(.0545,.2874),(.0593,.3087)]
def controller():
    c=A([.0838,.2556]); F=at(*c,0.,0.)@trans(0,0,.0012); o=ccw(sm(_CO,76,.0005,.030,True))-c; H=F@trans(0,0,.0010); q=lambda d,z:np.c_[inset(o,d),np.full(len(o),z)]
    loft('ctl_rim',[q(-.0006,-.0030),q(-.0006,-.0006),q(-.0003,.0004),q(.0004,.0011),q(.0012,.0013),q(.0019,.0010),q(.0023,.0002),q(.0025,-.0010),q(.0029,-.0024)],'satin',H,crease=60); plate('ctl_plate',inset(o,.0030),'gloss',.002,bevel=.0003,segs=1,M=H@trans(0,0,-.0020),back=False)
    # keys: three and two at the front, two at the rear; cut from the outline of the plate and by the circle of the knob
    r=.0318; g=.0006; i=inset(o,.0044); b0=A([.0004,.0004])
    def cell(poly):
        q=densify(ccw(A(poly,float)-c),.0034); sd,n=sdist(i,q); q=np.where((sd<0)[:,None],n,q); d=np.linalg.norm(q-b0,axis=1); q=np.where((d<r)[:,None],b0+(q-b0)/np.maximum(d,1e-6)[:,None]*r,q); k=np.linalg.norm(q-np.roll(q,1,0),axis=1)>3e-4; return q[k]
    A_,B_=.0812,.0954; fl=.3075
    for P,ic,sz,ps in (([(.056,fl+g),(A_-g,fl+g),(A_+.0008-g,.340),(.056,.340)],'media',.0086,(.0715,.3180)),([(A_-.0014+g,.2900),(B_-g,.2900),(B_-g,.340),(A_+.0010+g,.340)],'menu',.0086,(.0887,.3225)),([(B_+g,fl+g),(.118,fl+g),(.118,.340),(B_+g,.340)],'nav',.0086,(.1035,.3170)),
        ([(.046,.2790),(A_-.0014-g,.2790),(A_-g,fl-g),(.046,fl-g)],'phone',.0074,(.0640,.3010)),([(B_+g,.2790),(.122,.2790),(.122,fl-g),(B_+g,fl-g)],'radio',.0074,(.1085,.3000)),
        ([(.0520,.1880),(.0800-g,.1880),(.0803-g,.2420),(.0490,.2420)],'back',.0100,(.0695,.2125)),([(.0800+g,.1880),(.1110,.1880),(.1180,.2420),(.0803+g,.2420)],'option',.0100,(.0915,.2115))):
        q=ccw(cell(P)); hk=.0016; plate('ctl_key',q,'rubber',hk+.0022,bevel=.0005,segs=2,M=H@trans(0,0,hk),back=False,crease=40); glyph(ic,sz,sz,H@trans(ps[0]-c[0],ps[1]-c[1],hk+.00009)@rotm((0,0,1),.05))
    # rotary knob: base ring, satin skirt that tapers to a fine ring, black shoulder, bevelled turned ring round the black cap
    N=H@trans(b0[0],b0[1],0); L=lambda n,p,m,s=64:lathe(n,p,m,M=N,seg=s)
    L('ctl_base',[(.0306,-.0010),(.0306,.0012),(.0302,.0020)],'satin'); L('ctl_ring1',[(.0302,.0018),(.0303,.0023),(.0300,.0028),(.0294,.0030)],'brushed'); L('ctl_skirt',[(.0294,.0029),(.0291,.0036),(.0290,.0050),(.0283,.0118),(.0279,.0136)],'anod')
    L('ctl_ring2',[(.0279,.0136),(.0280,.0141),(.0276,.0146),(.0270,.0147)],'brushed'); L('ctl_neck',[(.0270,.0147),(.0264,.0150),(.0263,.0162)],'gloss'); L('ctl_band',[(.0263,.0160),(.0266,.0168),(.0266,.0186),(.0262,.0198)],'anod')
    L('ctl_edge',[(.0262,.0198),(.0258,.0207),(.0248,.0220),(.0241,.0226),(.0234,.0228),(.0229,.0226),(.0227,.0221)],'turned',80); L('ctl_top',[(.0227,.0222),(.0222,.0224),(.0214,.0225),(.0120,.0222),(.0040,.0221),(0,.0221)],'satin')
    for x,y in ((-.0018,.0150),(.0150,.0006)): lathe('ctl_dot',[(.0010,-.0002),(.0009,.0001),(0,.00015)],'brushed',M=N@trans(x,y,.0224),seg=10)
    for a0,a1 in ((140,206),(-44,14)):                                                                  # silver wings beside the knob: broad blades with a cut end at the rear
        a_=np.radians(np.linspace(a0,a1,19)); t=np.linspace(0,1,19); t=t if a0>90 else 1-t; wd=np.clip(t/.30,0,1)**.6*np.clip((1-t)/.02,.25,1)**.5; P=np.stack([np.stack([(.0322+d*wd)*np.cos(a_),(.0322+d*wd)*np.sin(a_),z*(.3+.7*wd)-.0004],1) for d,z in ((-.0008,.0010),(-.0006,.0034),(.0004,.0043),(.0020,.0042),(.0032,.0031),(.0036,.0014),(.0036,-.0010))],1); S=Surf(P); S.outward((0,0,-.01)); S.mesh('ctl_wing','brushed',M=N,crease=60)
# --- handbrake --------------------------------------------------------------------------------------------------------------------------
def handbrake():
    "lever at rest, left of the arm rest, measured in image 5: boxy leather grip with a flat top between two pressed seams, soft ring, slim button in front"
    p=spl([(-.0697,.6215,-.1330),(-.0655,.6178,-.1030),(-.0603,.6120,-.0650),(-.0548,.6045,-.0280),(-.0494,.5940,.0100),(-.0465,.5760,.0480),(-.0450,.5420,.0850)],60); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; t=nrm(np.gradient(p,axis=0)); sd=nrm(np.cross(t,np.broadcast_to([0,1.,0],p.shape))); up=np.cross(sd,t); ring=.0945
    hw=lambda q:np.interp(q,[0,.05,ring,ring+.006,.23],[.0145,.0158,.0176,.0183,.0174]); hh=lambda q:np.interp(q,[0,.05,ring,ring+.006,.23],[.0116,.0122,.0128,.0136,.0132])
    def sec(w,h,r):
        c=lambda x,y,a0,n:[(x+r*np.cos(a),y+r*np.sin(a)) for a in np.radians(np.linspace(a0,a0+90,n))]; b=w-r+.0004; top=[(b+.0016,h-.0004),(b,h-.0012),(b-.0017,h+.0002)]; return A([(w+.0004,0)]+c(w-r,h-r,0,5)+top+[(b*.45,h+.0008),(-b*.45,h+.0008)]+[(-x,y) for x,y in top[::-1]]+c(-w+r,h-r,90,5)+[(-w-.0004,0)]+c(-w+r,-h+r,180,3)+c(w-r,-h+r,270,3))
    e=.0070; ss=np.unique(np.round(np.r_[e*(1-np.cos(np.linspace(0,np.pi/2,6))),.022,.045,.070,ring-.010,ring-np.r_[.0018,.0009,0],ring+np.r_[.0009,.0018,.0060],ring+.024,.150,.175,.200,s[-1]],6)); I=lambda q:np.stack([np.interp(ss,s,q[:,i]) for i in range(3)],1); P0,U,X=I(p),nrm(I(up)),nrm(I(sd)); f=np.clip(ss/e,0,1); kf=.62+.38*np.sqrt(1-(1-f)**2); gd=-.0016*np.exp(-((ss-ring)/.0009)**2)
    Q=np.stack([sec(float(hw(q)),float(hh(q)),float(np.interp(q,[0,ring],[.0048,.0064])))*k for q,k in zip(ss,kf)]); Q=Q+nrm(Q)*gd[:,None,None]; ro=-.15; Q=Q@A([[np.cos(ro),np.sin(ro)],[-np.sin(ro),np.cos(ro)]]); m=Q.shape[1]; P=P0[:,None]+X[:,None]*Q[...,:1]+U[:,None]*Q[...,1:]; S=Surf(P,su=ss,cv=True); S.outward(P0[:,None]); S.mesh('hb_grip','leatherB',crease=70)
    a=np.concatenate([P[0],P0[:1]]); add('hb_cap',a,[(i,(i+1)%m,m) for i in range(m)],'leatherB'); add_dir(a,-t[0])
    E=frame(P0[0]+U[0]*.0008,-t[0],(0,1,0)); lathe('hb_btn',[(.0075,-.0020),(.0075,.0088),(.0070,.0110),(.0055,.0127),(.0030,.0135),(0,.0136)],'satin',M=E,seg=24)
def add_dir(a,d):
    "flip the last added cap when it faces the wrong way"
    o=OUT[-1]; F=o['F']; V=o['V']; n=np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,2]]-V[F[0,0]])
    if n@d<0: o['F']=F[:,::-1]; o['N']=-o['N']
    return o
# --- arm rest ---------------------------------------------------------------------------------------------------------------------------
def armrest():
    z0,z1=-.046,.300; e=.030; zs=np.unique(np.round(np.r_[z0+e*(1-np.cos(np.linspace(0,np.pi/2,9))),np.linspace(z0+.042,z1-.045,9),z1-e+e*np.sin(np.linspace(0,np.pi/2,6))],6)); k=np.array([np.sqrt(max(1e-4,1-(1-min(1,min(z-z0,z1-z)/e))**2)) for z in zs]); y=np.interp(zs,[z0,.10,z1],[.6205,.6262,.6280]); W,Hh=.0935,.0235
    cx=lambda z:.0500-.0300*np.clip((A(z)-.06)/.24,0,1)**1.4; sh=lambda X,z:.062*np.abs(X)**2.0*np.clip((.15-z)/.18,0,1)     # round nose in plan
    q=_even(sell(W,Hh,4.0,720),44,.030); X,Y=q[:,0]/W,q[:,1]/Hh; th=np.arange(44)/44*2*np.pi
    f=lambda i:np.c_[cx(zs[i])+X*W*(.90+.10*k[i]),y[i]+(Y*Hh+.0045*(1-X**2)*(Y>0))*(.16+.84*k[i]),zs[i]+sh(X,zs[i])]
    P=A([f(i) for i in range(len(zs))]); c=P[len(zs)//2]; mx=cx(zs[len(zs)//2]); sl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.concatenate([c,c[:1]]),axis=0),axis=1))]; tc=np.r_[th,2*np.pi]; o=A([-.0070,-.0026,-.0010,0,.0010,.0026,.0070])
    i0=np.argmin(np.abs(c[:,0]-mx-.0893)+(c[:,1]<y.mean())*9); d0=sl[i0]; d1=2*np.interp(np.pi/2,tc,sl)-d0
    ga=np.unique(np.round(np.r_[th[(np.abs(np.interp(th,tc,sl)-d0)>.010)&(np.abs(np.interp(th,tc,sl)-d1)>.010)],np.interp(d0+o,sl,tc),np.interp(d1+o,sl,tc)],6)); P=CubicSpline(tc,np.concatenate([P,P[:,:1]],1),axis=1,bc_type='periodic')(ga); dg=np.interp(ga,tc,sl)
    S=Surf(P,su=zs,sv=ga,cv=True); S.outward(P.mean(1,keepdims=True)); fd=np.clip((k-.5)/.4,0,1); S.disp((seam(dg-d0,.0018,.0011,.0007,.006)+seam(dg-d1,.0018,.0011,.0007,.006))[None]*fd[:,None]); S.mesh('cons_arm','leatherB',crease=60)
    for g,flip in ((P[0],1),(P[-1],0)): V=np.concatenate([g,g.mean(0)[None]]); n=len(g); add('cons_arme',V,[((i+1)%n,i,n) if flip else (i,(i+1)%n,n) for i in range(n)],'leatherB'); add_dir(V,A([0,0,-1. if flip else 1.]))
    q=np.linspace(z0+.012,z1-.014,120)
    for d in (d0,d1):
        for e_ in (-.0034,.0034): run('ca_st',*S.at(q,np.full(120,np.interp(d+e_,sl,tc))),mat='threadB',lite=True)
    zb=np.r_[z0+.020,z0+.026,z0+.040,.06,.14,.24,z1-.02,z1-.008]; B=[]                                    # box under it
    for z in zb: w=(W-.012)*(1-.12*(z<z0+.022)); w0=min(w,.060) if z<.06 else w; b=ytop(z)-.004; ty=np.interp(z,[z0,.10,z1],[.6205,.6262,.6280])-.0165; g=np.sin(np.linspace(-1,1,9)*np.pi/2); x=np.where(g<0,g*w0,g*w); T=np.c_[cx(z)+x,np.full(9,ty),z+sh(g,z)*.8]; B.append(np.concatenate([T[:1]+[0,b-ty,0],T,T[-1:]+[0,b-ty,0]]))
    B=A(B); s=Surf(B,su=zb).toward((0,1.5,.2)); s.mesh('arm_box','rubber',crease=40)
    for g,sg in ((B[0],-1.),(B[-1],1.)): n=len(g)-2; V=np.concatenate([g[1:-1],np.c_[g[1:-1,0],np.full(n,g[0,1]),g[1:-1,2]]]); add('arm_boxe',V,[(i,i+1,n+i+1,n+i) for i in range(n-1)],'rubber'); add_dir(V,A([0,0,sg]))
