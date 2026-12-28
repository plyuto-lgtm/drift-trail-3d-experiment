"""Sport seats after image 4. The control loops are in the coordinates that image 4 gives when it is measured through the seat camera (mirror pairs of
seams and quilt crossings): x across from the seat centre, y up, z back. TS() puts them into the car, 6 % smaller, so that both seats clear console and doors."""
from body_net import *
from scipy.interpolate import RectBivariateSpline, UnivariateSpline
import body_door as bd_
CX=.376; SC=.94
def TS(p): p=A(p,float); return np.stack([p[...,0]*SC,SC*(p[...,1]-.475)+.477,SC*(p[...,2]+.155)-.155],-1)
LV=A([(.300,.495),(.334,.488),(.380,.484),(.433,.484),(.481,.488),(.532,.498),(.579,.508),(.625,.521),(.667,.533),(.712,.546),(.755,.560),(.798,.572),(.839,.584),(.880,.599),(.918,.615),(.960,.632)])   # middle of the backrest (y,z)
zb=CubicSpline(LV[:,0],LV[:,1])
def mixp(S,C,K):
    "points between seam S and crest C: K rows (share across, share of the rise)"
    S,C=A(S,float),A(C,float); return [(S[0]+(C[0]-S[0])*a,S[1]+(C[1]-S[1])*b,S[2]+(C[2]-S[2])*b) for a,b in K]
LOW=((.075,.26),(.27,.76),(.64,1.045)); WNG=((.09,.08),(.36,.34),(.70,.73))
def cl(S,C,F,G,E,B,K=LOW,N=None): return [tuple(S)]+mixp(S,C,K)+[C]+([N] if N else [])+[F,G,E,B]
# loops: 0 insert seam, 1 root, 2 inner flank, 3 top of the roll, 4 crest seam (twin rows), 5 shoulder (added below), 6 flank seam, 7 rear seam, 8 rear edge, 9 rear panel
BK=[
 [(0,.334,.487),(0,.326,.482),(0,.314,.474),(0,.304,.470),(0,.296,.474),(0,.290,.492),(0,.290,.530),(0,.305,.575),(0,.42,.612)],
 [(.165,.332,.486),(.174,.322,.470),(.196,.310,.452),(.224,.302,.442),(.247,.300,.446),(.262,.298,.466),(.255,.298,.520),(.232,.310,.585),(.150,.43,.616)],
 cl((.190,.425,.481),(.2545,.432,.414),(.2675,.437,.486),(.2580,.440,.598),(.240,.440,.626),(.160,.46,.634),LOW,(.2700,.436,.436)),
 cl((.1755,.540,.496),(.2600,.548,.3840),(.2715,.547,.474),(.2620,.549,.585),(.243,.552,.632),(.165,.55,.645),LOW,(.2735,.546,.4075)),
 cl((.1680,.655,.526),(.2535,.672,.4245),(.2710,.677,.503),(.2610,.679,.602),(.244,.685,.650),(.165,.67,.660),LOW,(.2720,.676,.444)),
 cl((.1610,.725,.547),(.2515,.752,.4700),(.2695,.757,.5270),(.2600,.761,.615),(.243,.765,.661),(.160,.74,.669),LOW,(.2695,.7565,.4920)),
 [(.1570,.7680,.561),(.1660,.7770,.550),(.1890,.8060,.538),(.2130,.8370,.534),(.2360,.8590,.545),(.2620,.8770,.577),(.2520,.9020,.645),(.232,.912,.678),(.150,.85,.684)],
 [(.1560,.7800,.565),(.1660,.7885,.549),(.1910,.8155,.533),(.2155,.8450,.528),(.2390,.8680,.538),(.2650,.8880,.574),(.2550,.9140,.642),(.234,.922,.677),(.150,.86,.685)],
 cl((.1500,.872,.596),(.2530,.942,.5575),(.2580,.952,.620),(.2460,.962,.660),(.230,.960,.683),(.140,.91,.690),WNG),
 cl((.1240,.919,.614),(.2250,1.028,.6050),(.2430,1.040,.640),(.2280,1.045,.668),(.210,1.034,.687),(.110,.95,.698),WNG),
 cl((.0700,.931,.620),(.1500,1.066,.6460),(.1560,1.081,.670),(.1500,1.080,.692),(.136,1.070,.702),(.060,.96,.702),WNG),
 cl((0,.934,.621),(0,1.070,.6540),(0,1.085,.676),(0,1.086,.696),(0,1.070,.704),(0,.96,.702),WNG)]
def shoulder(r):
    "every loop gets a point between crest and flank seam that keeps the roll round"
    if len(r)==10: return r
    p=A(r,float); k=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; return r[:5]+[tuple(CubicSpline(k,p)((k[4]+k[5])/2))]+r[5:]
BK=[shoulder(r) for r in BK]
# cushion after image 5 (front) and image 4 (rest): middle sheet = back strip, quilt, plain field with a piped strip, cross seam, front roll; one long seam on each side; side rolls with two twin seams
# stations along the middle: z,y of the centre line | side seam: x,y,z
CM=A([(.505,.314,.150,.312,.500),(.470,.334,.154,.333,.466),(.410,.355,.160,.3555,.408),(.350,.3725,.1665,.373,.350),(.250,.4015,.1740,.403,.250),(.146,.4330,.1770,.435,.146),(.080,.4540,.1765,.456,.080),(.040,.4660,.1755,.466,.040),
 (.004,.4845,.1755,.477,.005),(-.036,.4975,.1770,.4860,-.032),(-.078,.5045,.1805,.4900,-.070),(-.115,.5010,.1865,.4860,-.101),(-.146,.4860,.1920,.4745,-.1235),(-.1640,.4640,.1945,.4560,-.1365),(-.1700,.4360,.1950,.4310,-.1405),(-.1650,.4070,.1935,.4050,-.1365),(-.1500,.3890,.1890,.3890,-.1240)])
# side roll at the same stations: inner top (twin seam), outer shoulder (twin seam), flank, lower edge, under
CR=[[(.200,.318,.492),(.215,.312,.486),(.222,.296,.478),(.208,.270,.465),(.150,.262,.440)],[(.208,.350,.466),(.224,.340,.462),(.230,.318,.458),(.216,.286,.450),(.155,.275,.430)],[(.217,.384,.409),(.234,.371,.408),(.239,.343,.406),(.226,.306,.400),(.162,.291,.360)],
 [(.2240,.4180,.3520),(.2430,.404,.352),(.2470,.372,.350),(.236,.330,.345),(.170,.31,.30)],[(.2330,.4630,.2500),(.2560,.446,.250),(.2595,.408,.248),(.248,.362,.245),(.180,.34,.22)],[(.2380,.5030,.1430),(.2625,.486,.143),(.2660,.446,.142),(.254,.393,.140),(.185,.37,.12)],
 [(.2385,.5115,.0780),(.2640,.494,.078),(.2685,.454,.077),(.256,.401,.076),(.185,.377,.06)],[(.2370,.5130,.0380),(.2635,.495,.038),(.2680,.456,.037),(.256,.404,.036),(.185,.380,.03)],[(.2340,.5095,.0010),(.2595,.491,-.001),(.2645,.452,-.003),(.253,.404,-.003),(.183,.380,.0)],
 [(.2280,.5035,-.0350),(.2520,.485,-.041),(.2570,.448,-.043),(.247,.403,-.040),(.180,.380,-.03)],[(.2190,.4960,-.0730),(.2400,.477,-.079),(.2460,.444,-.083),(.237,.400,-.077),(.172,.380,-.06)],[(.2095,.4870,-.1010),(.2275,.470,-.106),(.2340,.439,-.108),(.2265,.398,-.102),(.163,.380,-.08)],
 [(.2070,.4745,-.1210),(.2200,.461,-.1210),(.2265,.434,-.1195),(.2205,.397,-.111),(.157,.380,-.088)],[(.2070,.4560,-.1330),(.2165,.448,-.1295),(.2220,.429,-.1250),(.2170,.396,-.1145),(.155,.380,-.090)],[(.2070,.4310,-.1365),(.2150,.429,-.1320),(.2195,.420,-.1265),(.2150,.395,-.1155),(.153,.380,-.091)],
 [(.2050,.4050,-.1330),(.2125,.4045,-.1285),(.2160,.402,-.1235),(.2125,.391,-.1160),(.152,.380,-.092)],[(.2010,.3890,-.1205),(.2080,.3890,-.1170),(.2110,.388,-.1130),(.2080,.382,-.1080),(.150,.378,-.092)]]
W0=.175; TL='threadB'     # half width of the middle in the chart; TL: light thread of the cushion (image 5)
class Cushion:
    "smooth body of the cushion: mid(q) and side(q) over the charts (x,s) and (t,s), s = way along the middle from the back to the nose"
    def __init__(c):
        C=CM[:,[1,0]]; c.k=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; c.L=c.k[-1]; c.C=CubicSpline(c.k,C); P=[]
        for g,r in zip(CM[:,2:],CR): P.append([tuple(g)]+mixp(g,r[0],((.10,.26),(.32,.74),(.68,1.03)))+r)
        P=A(P); w=np.ones(len(P)); w[[0,-1]]=4; P=np.stack([np.stack([UnivariateSpline(c.k,P[:,j,i],w=w,s=len(P)*.0013**2)(c.k) for i in range(3)],1) for j in range(P.shape[1])],1); c.t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[2:12],axis=1),axis=2).mean(0))]; c.T=c.t[-1]; c.sp=[RectBivariateSpline(c.k,c.t,P[...,i],s=0) for i in range(3)]; c.s=lambda z:float(np.interp(-z,-CM[:,0],c.k))
        n=np.linspace(0,c.L,1200); c.sz=lambda z,n=n,Z=c.C(n)[:,1]:float(np.interp(-z,-Z[:900],n[:900]))
    def B(c,q): t,s=np.clip(q[:,0],-.01,c.T+.004),np.clip(q[:,1],-.004,c.L+.004); return np.stack([f.ev(s,t) for f in c.sp],1)
    def Cn(c,q):
        s=np.clip(q[:,1],-.004,c.L+.004); u=q[:,0]/W0; a=np.minimum(np.abs(u),1.03); G=c.B(np.c_[0*s,s]); y,z=c.C(s).T; f=a**2.4; return np.stack([np.sign(u)*a*G[:,0],y+(G[:,1]-y)*f,z+(G[:,2]-z)*f],1)
def rol(d,R,h): "edge that rolls down by h over the width R"; k=np.clip(1-d/R,0,1.05); return -h*(1-np.sqrt(np.clip(1-k*k,0,1)))
def rl2(d,R,h): "the same without the steep end"; return -h*np.clip(1-d/R,0,1.1)**2.6
def pdist(p,q):
    "distance of points q from the open polyline p"
    a,b=p[:-1],p[1:]; e=b-a; o=np.empty(len(q))
    for i in range(0,len(q),4000): w=q[i:i+4000,None]-a[None]; t=np.clip(np.sum(w*e[None],2)/np.maximum(np.sum(e*e,1),1e-14)[None],0,1); o[i:i+4000]=np.linalg.norm(w-e[None]*t[...,None],axis=2).min(1)
    return o
PB=((2,6),(7,11))
JC,JF,JR=4,6,7      # crest, flank and rear seam loops
WLT=(.0012,.0034); OF=(.0012,.0031,.0068); SK=.0022
sg_=lambda x,w:1/(1+np.exp(-x/w))
inv=np.linalg.inv
def bframe(o,Y): Y=nrm(A(Y,float)); X=A([-1.,0,0]); Z=np.cross(X,Y); M=np.eye(4); M[:3,0]=X;M[:3,1]=Y;M[:3,2]=Z;M[:3,3]=o; return M
def insert(name,R,F,M,part,inner,oy,st,W,H,keep=None,fade=None,**k):
    "quilted panel in the frame F, shares its rim with the ring; inner = points of the base surface in seat coordinates"
    Fi=inv(F); quilt(name,None,xf(Fi,inner),M@F,W=W,H=H,part=part,oy=oy,stitch=st,keep=keep,fade=fade,edge=xf(Fi,R.s.P[:,0]),sink=SK,D=.0042,**k)
def folds(R,rng,seed,amp=.0006,reach=.024,pitch=.026,t0=.004):
    "fine tension folds that run out of the insert seam into the roll, uneven in spacing, length and strength"
    rs=np.random.RandomState(seed); s=rng[0]+.01; d=R.dt(0); h=0
    while s<rng[1]:
        l=reach*rs.uniform(.5,1.35); a=amp*rs.uniform(.35,1.2); sl=rs.uniform(-.7,.7); c=R.ds(s)-sl*np.clip(d,0,.05); w=.0052*rs.uniform(.8,1.4); e=np.exp(-(np.maximum(d-t0,0)/l)**2)*(d>-.001)
        h=h+a*(.5*np.exp(-((c-w*1.4)/w)**2)-np.exp(-(c/w)**2)+.5*np.exp(-((c+w*1.4)/w)**2))*e; s+=pitch*rs.uniform(.55,1.6)
    R.h=R.h+h
def smooth_run(name,segs,part,M,k=21,**a):
    "stitches along several joined (points, normals) pieces with the corners rounded"
    p=np.concatenate([a_ for a_,_ in segs]); n=np.concatenate([b for _,b in segs]); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; t=np.arange(0,d[-1],.0025); f=lambda q:np.stack([np.interp(t,d,q[:,i]) for i in range(3)],1); p,n=f(p),f(n)
    w=np.hanning(k+2)[1:-1]; w/=w.sum(); g=lambda q:np.stack([np.convolve(np.pad(q[:,i],k//2,mode='edge'),w,'valid') for i in range(3)],1); s=g(p); s[:k//2]=p[:k//2]; s[-(k//2):]=p[-(k//2):]; run(name,s,nrm(g(n)),part=part,M=M,**a)
def back(M,part,q,st):
    "backrest: stuffed side rolls tucked under the shoulder wings, broad quilted shield between them"
    hi_=q>.9; T=TS(BK); R0=Ring(T,.5,.5,ak=True); S0=R0.S; k5,k6=R0.sk[6],R0.sk[7]; sj=(k5+k6)/2; sw=k6+.0075; js=(sj,sw,S0-sw,S0-sj)
    R=Ring(T,.0190/q,.0150/q,far=JR,tfine=(0,JC,(JF,WLT),(JR,WLT[1:])),sfine=js if hi_ else tuple((j,(.0014,.0055)) for j in js),seed=3,wob=.0004,ak=True,pieces=PB,off=OF if hi_ else (.0015,.0055),sadd=((7,15,.0115/q**.5),)); R.orient(TS((0,.7,.60))); T4=R.tk[JC]; T6=R.tk[JR]
    for s in js[::3]: R.cross(s,.003,T6+.05,.0024,w=.0011,bulge=.0004,bw=.005)
    R.seam(0,SK,.0020,.0012,.010).seam(JF,.0030,.0013,.0010,.007)
    lo=(R.sv<sj)|(R.sv>S0-sj); hi=(R.sv>sw)&(R.sv<S0-sw); R.h=R.h+seam(R.dt(JC),.0020,.0013,.0010,.007)*(lo|hi)[:,None]
    for s in js[1:3]: R.cross(s,.006,T4+.001,.0011,w=.0009,bulge=.0003,bw=.005)
    R.h=R.h+seam(R.dt(JR),.0019,.0013,.0008,.007)*lo[:,None]
    for m in (0,1): f=(lambda a:S0-a) if m else (lambda a:a); folds(R,sorted((f(R.sk[2]-.04),f(sj-.012))),5+m)
    R.done().s.mesh('back','leatherB',part,M=M,crease=82)
    a,b=TS((0,.334,.486)),TS((0,.932,.6215)); F=bframe(a,b-a); inner=TS([(x,y,z) for y,z in LV[2:-1] for x in (-.125,-.065,0,.065,.125)])
    oy=xf(inv(F),TS([(0,.917,.6145)]))[0,1]; insert('backq',R,F,M,part,inner,oy,st,.0590,.0868,keep=lambda Q:Q[:,1]>.020,fade=(-.01,.035),n=12 if hi_ else 6,pitch=.0049 if hi_ else .0062)
    if not st: return
    top=R0.sk[10]+.045
    for m in (0,1):
        f=(lambda a:S0-a) if m else (lambda a:a)
        for o in (-.0052,.0052):
            run('back_s2',*R.loop(JC,o,(f(R.sk[1]+.03),f(sj-.006)),300),part=part,M=M)
            smooth_run('back_s3',[col(R,f(sw),np.linspace(.007,T4+o,50),lambda t,o=o,m=m:(o if m else -o)*np.clip(.40+.60*(t-.01)/(T4-.02),.40,1)),R.loop(JC,o,(f(sw-o),f(top)),300)],part,M)
CUS=Cushion()
def cushion(M,part,q,st):
    "cushion: broad plain front roll, straight cross seam, plain field with a flat piped strip, quilt behind it; high side rolls"
    c=CUS; L=c.L; sc,sq,sb,sn=c.sz(.040),c.sz(.110),c.sz(.404),c.k[-4]+.009; xp=.0350; hz=[sc-d for d in (.0175,.0350,.0525)]; WQ,HQ=.0590,.0808; oy=c.sz(.191)
    U=lambda t:1-(1-np.clip(t,0,1))**2.2; ln=bd_.lines_
    def quilt_h(x,s):
        p=x/WQ+(s-oy)/HQ; r=x/WQ-(s-oy)/HQ; a=np.abs(p-np.round(p))*2; b=np.abs(r-np.round(r))*2; m=np.minimum(a,b)*WQ*HQ/np.hypot(WQ,HQ)/2; sd=np.minimum(np.minimum(W0-np.abs(x),sq-s),s-sb); e=np.where(sd>0,1-np.exp(-(sd/.0085)**2),0); return (.0042*(U(a)*U(b)-.10)-.0008*np.exp(-(m/.0016)**2))*e
    def hm(q_):
        x,s=q_[:,0],q_[:,1]; d=np.maximum(W0-np.abs(x),0); f=np.clip((s-sc)/.055,0,1); f=f*f*(3-2*f); h=rl2(d,.024,.0062)*f+rl2(d,.013,.0034)*(1-f); h=h-.0017*np.exp(-(d/.0022)**2)
        e=s-sc; h=h+np.where(e>0,rol(e,.016,.0060),rol(-e,.012,.0034))-.0018*np.exp(-(e/.0018)**2)
        fz=sg_(s-sq,.0010)*sg_(sc-s,.0010); ip=sg_(xp-np.abs(x),.0008); h=h+seam(np.abs(x)-xp,.0011,.0011,.0005,.006)*fz
        for a in hz: h=h+seam(s-a,.0008,.0010,.0004,.006)*ip*fz
        h=h+seam(s-sq,.0022,.0013,.0012,.007)+seam(s-sb,.0022,.0013,.0012,.007)+seam(s-sn,.0016,.0011,.0008,.006); return h+quilt_h(x,s)
    N=lambda f,q_:bd_.nrms(f,q_,6e-4); fm=lambda q_:(lambda q_:TS(c.Cn(q_)+N(c.Cn,q_)*hm(q_)[:,None]))(A(q_,float)); lo=True; g=.0155 if q>.9 else .0165
    R1=(-.0120,-.0050,-.0018,0,.0018,.0055,.0165) if lo else (-.0085,-.0030,-.0008,.0010,.0040,.0105); R2=(-.0065,-.0028,-.0010,.0010,.0028,.0065) if lo else (-.0040,0.,.0040); R3=(.0026,.0075,.0170) if lo else (.0040,.0140)
    We=W0-.0022; ls=[ln([(-We,sc),(We,sc)],R1)]+[ln([(-We,a),(We,a)],R2) for a in (sq,sb,sn)]+[ln([(w*W0,.004),(w*W0,L-.004)],[w*d for d in R3]) for w in (1,-1)]
    if st: ls+=[ln([(w*xp,sq+.001),(w*xp,sc-.001)],R2) for w in (1,-1)]+[ln([(-xp+.001,a),(xp-.001,a)],(-.0024,0,.0024) if lo else (0,)) for a in hz]
    dia=[]; k=12
    for w in (1,-1):
        for i in range(-k,k+1):   # x = w*(WQ*i - (s-oy)*WQ/HQ)
            f=lambda s:w*(WQ*i-(s-oy)*WQ/HQ); s1=sorted((oy+HQ*(i-(W0-.003)/WQ),oy+HQ*(i+(W0-.003)/WQ))); a,b=max(s1[0],sb+.003),min(s1[1],sq-.003)
            if b-a>.012: dia.append([(f(a),a),(f(b),b)])
    ls+=[ln(d,(-.0050,0,.0050) if lo else (-.0040,0,.0040)) for d in dia]
    at=bd_.sheet('cush_m',[(-W0-.0012,.0),(W0+.0012,.0),(W0+.0012,L),(-W0-.0012,L)],fm,'leatherB',M,lines=ls,g=g,r=.0006,sk=.0030,seg=1,crease=50,part=part)
    # side roll: inner twin seam leaves the side seam on the front roll, the outer one runs round the corner into the seam of the nose
    n=np.linspace(0,c.T,400)
    def on(z,x): s=c.sz(z); X=c.B(np.c_[n,0*n+s])[:,0]; m=int(np.argmax(X)); return float(np.interp(x,np.maximum.accumulate(X[:m+1]),n[:m+1])),s
    i1=[on(z,x) for z,x in ((.40,.206),(.35,.215),(.25,.2235),(.15,.2260),(.08,.2215),(.03,.2150),(-.010,.2070),(-.038,.1970),(-.054,.1860))]; i1=[(i1[0][0]-.004,.004)]+i1+[(0,c.sz(-.0600))]; i1=spl(i1,140)
    tf=c.t[4]+.60*(c.t[5]-c.t[4]); sa=c.k[-6]-.004; v=np.linspace(.004,sa,110); A0,A1,G1=c.B(np.array([[tf,sa],[tf,sa+.004],[0,sn]])); D=nrm(A1-A0); l=np.linalg.norm(G1-A0); w=np.linspace(0,1,24)[1:,None]      # round the corner on a straight-hanging curve, laid on to the surface
    H=(2*w**3-3*w**2+1)*A0+(w**3-2*w**2+w)*D*l+(3*w**2-2*w**3)*G1+(w**3-w**2)*A([-.90,-.12,-.35])*l; g_=np.stack(np.meshgrid(np.linspace(0,c.t[5],160),np.linspace(sa,c.k[-3],200),indexing='ij'),-1).reshape(-1,2); near=bd_.cKDTree(c.B(g_)); i2=spl(np.r_[np.c_[0*v+tf,v],g_[near.query(H)[1]][3:-1:3],[(0,sn)]],170)
    v=np.linspace(0,L,120); ne=CubicSpline(v,N(c.Cn,np.c_[0*v+W0*.90,v]))     # both sides of the long seam sink in the same direction, so no gap opens
    sm=lambda p,q_:seam(pdist(p,q_),.0024,.0014,.0012,.0062)
    def fs(q_):
        q_=A(q_,float); d=np.maximum(q_[:,0],0); f=np.clip((q_[:,1]-sc)/.055,0,1); f=f*f*(3-2*f); h=rl2(d,.018,.0034+.0028*f)-.0017*np.exp(-(d/.0022)**2); return TS(c.B(q_)+N(c.B,q_)*(sm(i1,q_)+sm(i2,q_))[:,None]+ne(np.clip(q_[:,1],0,L))*h[:,None])
    R4=(-.0102,-.0042,-.0016,0,.0016,.0042,.0102) if lo else (-.0070,-.0022,0.,.0022,.0070)
    for w in (1,-1):
        Mw=M if w>0 else M@bd_.MIR; ats=bd_.sheet('cush_s',[(0,0),(c.T-.02,0),(c.T-.02,L),(0,L)],fs,'leatherB',Mw,lines=[ln(i1[i1[:,0]>.0024],R4),ln(i2[i2[:,0]>.0024],R4),ln([(0,0),(0,L)],[-d for d in R3])],g=g,r=.0006,sk=.0030,seg=1,crease=50,part=part)
        if not st: continue
        for p,e in ((i1,.010),(i2,.012)):
            t=nrm(np.gradient(p,axis=0)); nn=np.stack([-t[:,1],t[:,0]],1); s_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
            for o in (-.0046,.0046): r=p+nn*o; r=r[(r[:,0]>.0030)&(r[:,1]>.10)]; run('cush_s2',*ats(r),TL,part=part,M=Mw,r=.00042)
    if st:
        for w in (1,-1): v=np.linspace(sq+.004,sc-.004,60); run('cush_c',*at(np.c_[0*v+w*(xp+.0016),v]),TL,part=part,M=M,r=.00042)
        for a in hz: v=np.linspace(-xp+.003,xp-.003,40); run('cush_c',*at(np.c_[v,0*v+a]),TL,part=part,M=M,r=.00036)
        for d in dia: d=A(d); l=np.linalg.norm(d[1]-d[0]); v=np.linspace(0,1,max(8,int(l/.004)))[:,None]; run('cushq_st',*at(d[0]+(d[1]-d[0])*v),part=part,M=M)
def headrest(M,part,q,st,w=.1285):
    "full loaf that sits down on the shoulders: one section swept across, soft ends, twin rows at the front corners, seamed side panels"
    pr=A([(.600,1.130),(.601,1.100),(.612,1.072),(.636,1.050),(.672,1.040),(.704,1.043),(.728,1.062),(.738,1.095),(.739,1.140),(.730,1.185),(.710,1.215),(.685,1.225),(.648,1.215),(.617,1.185),(.604,1.155)]); pr=TS(np.c_[0*pr[:,0],pr[:,1],pr[:,0]])[:,1:]   # y,z
    k=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[pr,pr[:1]],axis=0),axis=1))]; m=int(36*q**.5); v=np.arange(m)/m*k[-1]; F=CubicSpline(k,np.r_[pr,pr[:1]],bc_type='periodic')(v); c=TS((0,1.135,.682))[1:]
    x1=.1075; fo=A([-.0068,-.0031,-.0012,0,.0012,.0031,.0068]); an=np.radians([0,18,36,54,70,84]); r=.015; g=np.r_[0,.045,.088,w-r+r*np.sin(an)]; k_=np.abs(g-x1)>.0088; g=np.unique(np.round(np.r_[g[k_],x1+fo],5)); g=np.r_[-g[:0:-1],g]
    a=np.clip((np.abs(g)-(w-r))/r,0,1); ins=r*.95*(1-np.sqrt(np.clip(1-a*a,0,1)))       # the edge rolls over with radius r
    Fc=F-c; L=np.linalg.norm(Fc,axis=1,keepdims=True); P=[np.c_[np.full(m,x),c+Fc*(1-d/L)] for x,d in zip(g,ins)]
    en=[(ins[-1]+d,w+h) for d,h in ((.0024,.0006),(.0046,.0006),(.0060,-.0010),(.0074,.0006),(.0100,.0012),(.0330,.0030),(.0999,.0040))]     # side panel with its pressed seam
    E=[np.c_[np.full(m,x),c+Fc*np.maximum(1-d/L,.002)] for d,x in en]; f=lambda Q:Q*[-1,1,1]
    P=np.concatenate([[f(e) for e in E[::-1]],P,E]); lf=np.clip(np.abs(P[...,0])/w,0,1.05); P[...,1]+=.010*lf**5*(1/(1+np.exp((P[...,1]-c[0]+.030)/.018))); ne=len(E); g2=np.r_[-w-np.arange(ne,0,-1)*1e-3,g,w+np.arange(1,ne+1)*1e-3]; S=Surf(P,su=g2,sv=v,cv=True); S.outward((0,*c))
    h=sum(seam(g2-x1*s_,.0019,.0012,.0009,.007) for s_ in (-1,1))[:,None]*np.ones(m)[None]; S.disp(h); S.mesh('head','leatherB',part,M=M,crease=70,swap=True)
    if not st: return
    N=S.normals(); vq=np.r_[v,k[-1]]; row=lambda pl,nl,vv:(lambda f_:(f_(pl),nrm(f_(nl))))(lambda q_:np.stack([np.interp(vv,vq,np.r_[q_[:,j],q_[:1,j]]) for j in range(3)],1)); vv=np.linspace(-.30,.42,200)*k[-1]%k[-1]
    for s_ in (-1,1):
        for o in (-.0043,.0043):
            u=s_*(x1+o); i=np.clip(np.searchsorted(g2,u)-1,0,len(g2)-2); t=(u-g2[i])/(g2[i+1]-g2[i]); run('head_s1',*row(S.P[i]*(1-t)+S.P[i+1]*t,N[i]*(1-t)+N[i+1]*t,vv),part=part,M=M)
        i=len(g2)-3 if s_>0 else 2; run('head_s1',*row(S.P[i],N[i],np.linspace(0,1,160,endpoint=False)*k[-1]),part=part,M=M)
def seat(cx,part='static',q=1.,st=True):
    M=trans(cx,0,0); back(M,part,q,st); cushion(M,part,q,st); headrest(M,part,q,st)
def base(cx,part,full=True):
    "low rounded side shells with a broad soft shoulder, switches in a recess, rails"
    q_=lambda L:[(-TS((0,y,z))[2],TS((0,y,z))[1]) for y,z in L]
    ol=ccw(fillet(q_([(.392,.578),(.460,.560),(.478,.492),(.424,.408),(.396,.345),(.436,.095),(.462,-.045),(.440,-.105),(.330,-.095),(.262,-.020),(.232,.150),(.232,.480),(.290,.575)]),[.035,.034,.045,.060,.060,.20,.06,.035,.07,.10,.12,.08,.10],5))
    for sg in (-1,1):
        T=trans(cx,0,0)@(np.eye(4) if sg>0 else np.diag([-1.,1,1,1])); F=T@np.array([[0,0,1.,.2600],[0,1,0,0],[-1,0,0,0],[0,0,0,1]])
        def bend(V): V=V.copy(); y=V[:,1]; V[:,2]+=-.022*np.clip((.335-y)/.09,0,1)**2; return V
        q=densify(ol,.030); rim=[np.c_[inset(q,d),np.full(len(q),z)] for d,z in ((0,-.022),(.0010,-.0185),(.0055,-.0148),(.0140,-.0092),(.0230,-.0033),(.0330,0.))]
        loft('shield',[bend(l) for l in rim],'satin',F,part,crease=60); plate('shield',inset(q,.0330),'satin',.002,bevel=.0002,segs=1,part=part,M=F,grid=.05,bend=bend,back=False)
        if (sg>0)==(cx>0) and full:
            c=TS((0,.385,.140)); a=float(np.arctan2(.115,.30)); G=F@trans(-c[2],c[1],-.0004)@rotm((0,0,1),a); o=fillet([(-.150,-.028),(.140,-.030),(.160,.004),(.128,.027),(-.130,.027),(-.166,.006)],[.018,.020,.020,.022,.022,.016],6); bd_.cup(o,G,part,.0110,.0008,.0050)
            for x,w in ((-.098,.054),(-.022,.088),(.074,.084)): btn(w,.026,G@trans(x,-.001,-.0095),r=.0050,H=.0100,rw=.0008,part=part,bev=.0020,seg=2,ring=None)
        rbox('rail',(.034,.034,.52),.005,'satin',M=T@trans(.170,.262,.170),part=part,seg=1); rbox('rail_t',(.050,.012,.560),.003,'satin',M=T@trans(.170,.243,.170),part=part,seg=1)
    rbox('underbox',(.35,.060,.42),.014,'satin',M=trans(cx,.288,.170),part=part,seg=1)
    L=[(-.150,.300,-.030),(-.150,.355,-.118),(-.146,.377,-.144),(-.132,.383,-.152),(.132,.383,-.152),(.146,.377,-.144),(.150,.355,-.118),(.150,.300,-.030)]; tube('bar',A(L)+[cx,0,0],.0080,'satin',part,seg=8,up=(0,1,.3))
def buckle(cx,sg,part):
    "belt buckle on a short stalk, low on the tunnel side"
    a=A([cx+sg*.246,.315,.415]); b=A([cx+sg*.243,.420,.365])
    s=spl([a,(a+b)/2+[0,0,.004],b],6); tube('bkl_st',s,np.linspace(.0080,.0085,6),'satin',part,seg=8,up=(1,0,0)); X=nrm(A([0,.25,.97]));Y=nrm(b-a); X=nrm(X-Y*(X@Y)); Z=np.cross(X,Y); F=np.eye(4); F[:3,0]=X;F[:3,1]=Y;F[:3,2]=Z;F[:3,3]=b+Y*.014
    rbox('bkl',(.030,.050,.013),.005,'satin',M=F,part=part,seg=2,box=True); rbox('bkl_t',(.022,.0040,.008),.001,'gloss',M=F@trans(0,.0240,0),part=part,seg=1)
def seats():
    seat(CX); base(CX,'static'); buckle(CX,-1,'static')
    seat(-CX,q=.72); base(-CX,'static'); buckle(-CX,1,'static')
