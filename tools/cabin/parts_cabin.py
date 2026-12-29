from kit import *
import parts_dash as pd
from dash_core import smooth
from body_net import *
import body_seat as bs, body_door as bd_, body_cons as bc
MIR=np.diag([-1.,1,1,1]); SIDES=((1,None),(-1,MIR))
def bez(a,b,c,n): t=np.linspace(0,1,n)[:,None]; return (1-t)**2*a+2*t*(1-t)*b+t*t*c
from scipy.interpolate import PchipInterpolator
# rear edge of the pillar trim in the plane of the door glass, (depth, height): up behind the mirror triangle, round into a line parallel to the windscreen, flat into the roof rail
PEC=spl(A([(-.550,.880),(-.545,.920),(-.533,.955),(-.511,.990),(-.476,1.026),(-.426,1.062),(-.362,1.099),(-.290,1.139),(-.216,1.180),(-.140,1.220),(-.064,1.253),(.012,1.274),(.090,1.2838),(.170,1.2875)]),400)
PEC[:,0]+=np.interp(PEC[:,1],[.92,.955,1.026,1.099,1.18,1.253,1.274,1.29],[0,.006,.025,.040,.045,.045,.038,.020])   # a bit wider
PE=PchipInterpolator(PEC[:,1],PEC[:,0])
def pillar_rows(n=26,flare=False,vs=None):
    "rows of (A,B,C) for the right side: windscreen edge, door-glass edge, outer corner; pillar then roof rail"
    R=[]
    for v in np.linspace(-.05,1,n) if vs is None else vs:
        C=ws(1,v); half=.70-.155*v; A_=ws(1-.040/half,v)+[0,-.0045,.0025]; w=.064+.050*np.exp(-max(v,0)/.12); y=C[1]-.004; B=A([side_x(y)-.0045,y,C[2]+w]); R.append((A_,B,C+[0.004,.004,0]))
    if flare: # rear edge of the trim: slim, one clean curve from the belt to the roof (F32)
        o=[]
        for _,B,C in R: y=B[1]; a_,b_=B[2],float(PE(y)); o.append(A([B[0],y,max(a_+.012,b_)]))
        return o
    A1,B1,C1=R[-1]
    for k in np.linspace(0,1,16)[1:]:
        z=1.12*k; f=np.exp(-z/.07); g=1-f; R.append((A([(A1[0])*f+.462*g,(A1[1])*f+1.283*g,A1[2]+z]),A([B1[0]*f+.5155*g,B1[1]*f+1.2835*g,B1[2]+z*.94]),A([C1[0]*f+.545*g,C1[1]*f+1.318*g,C1[2]+z*.96])))
    return R
def build():
    R=pillar_rows(); pillars(R); pillar_foot(R); roof(); mirror(); bd_.doors(); bc.console(); bs.seats(); rear(); driver(); misc(); shell(R)
def pillars(R):
    rows=[]; ga=[];gb=[]; vs=np.r_[np.linspace(-.05,.06,5)[:-1],np.linspace(.06,.44,24)[:-1],np.linspace(.44,.80,13),1-.20*(1-np.linspace(0,1,15)[1:])**1.5]; R=pillar_rows(vs=vs); FL=pillar_rows(flare=True,vs=vs)      # closer rows where the edge turns into the roof
    for i,(A_,B0,C) in enumerate(R):
        m=(A_+B0)/2; o=nrm(m-C); mid=m+o*.020; B=FL[i] if i<len(FL) else A([B0[0],B0[1],max(B0[2]+.004,FL[-1][2]+.004*(i-len(FL)+1))]); k=np.linspace(0,1,7)[1:,None]; pu=.013*float(smooth(B0[1],1.045,1.12)); inn=np.concatenate([bez(A_,mid,B0,9),B0+(B-B0)*k-[pu*.9,pu*.43,0]*np.sin(np.pi*k**.8)]); e1=B+(C-B)*.12+[.010,0,0]; e2=C+[.006,.004,.004]; e3=A_+nrm(C-m)*.014+(C-A_)*.1
        rows.append(np.concatenate([inn,bez(B,B*.4+e1*.6,e1,3)[1:],bez(e1,(e1+e2)/2+[.004,0,0],e2,4)[1:],bez(e2,(e2+e3)/2+[0,.003,0],e3,4)[1:]])); ga.append(A_+(C-A_)*.02);gb.append(B+[.0035,0,.001])
    s=Surf(A(rows),cv=True); s.outward(s.P.mean(1,keepdims=True)); mf=lambda U,V,C:np.where(V<14.1,MI['suede'],MI['gloss'])
    for sg,M in SIDES:
        s.mesh('pillar','suede',M=M,matfn=mf); tube('seal_a',ga,.0030,'rubber',M=M,seg=6); tube('seal_b',gb,.0052,'rubber',M=M,seg=6)
def pillar_foot(R):
    "the soft trim of the pillar sweeps out on to the dash top; small speaker panel in the corner of the door window (image 5)"
    from dash_top import TOP; E=spl(A([(.6792,-.7094),(.6711,-.7473),(.6568,-.7898),(.6388,-.8370),(.6221,-.8735),(.6073,-.9011)])[::-1],17); n=len(E); u=np.linspace(0,1,n)[:,None]
    def inn(r,d=0):
        i=int(r); f=r-i; A_,B,C=[R[i][k]*(1-f)+R[i+1][k]*f for k in range(3)]; m=(A_+B)/2; o=nrm(m-C); return (1-u)**2*A_+2*u*(1-u)*(m+o*.020)+u*u*B+o*d
    T=inn(8.5,.0004); Mm=inn(1.2,.0020); v=np.r_[0,.05,np.linspace(.12,.88,10),.94,.975,1][:,None,None]
    for sg,M in SIDES:
        e=np.stack([E[:,0],TOP(sg*E[:,0],E[:,1])+.0004,E[:,1]],1); P=(1-v)**2*T[None]+2*v*(1-v)*Mm[None]+v*v*e[None]; o=nrm(P[-1]-P[-2]); P=np.concatenate([P,[e+[-.0002,-.0012,.0010],e+[.004,-.006,-.001]]]); s=Surf(P).toward((0,1.3,.2)); s.mesh('pillar_foot','suede',M=M,crease=50)
    import parts_mirror; parts_mirror.sail()
def roof():
    "header, headliner, visors, overhead pod"
    us=np.linspace(-.985,.985,41); P=[]
    hy=lambda x:1.293-.047*x*x
    for u in us:
        a=ws(u,.992)+[0,-.004,0]; b=ws(u,.948)+[0,-.0045,0]; x=a[0]; c=b+[0,-.0095,.0085]; z0=b[2]; x2=min(abs(x),.535)*np.sign(x)*.90
        e=np.sign(x)*max(0,abs(x)-.45)/.085; pts=[a,b,b+[0,-.0065,.0022],c,[x,hy(x)-.010+.006*abs(e),z0+.040],[x*.4+x2*.6,hy(x2)-.003+.004*abs(e),z0+.090],[x2,hy(x2),z0+.17]]; p=spl(pts,26); q=np.linspace(z0+.20,1.06,16); P.append(np.concatenate([p,np.stack([np.full(16,x2),hy(x2)-.055*np.clip((q-.55)/.5,0,1)**2,q],1)]))
    HL=Surf(A(P),su=us).toward((0,1.0,.3)); HL.mesh('headliner','suede')
    # visors
    for sg,M in SIDES:
        F=frame((.262,1.2768,-.050),(0,-.985,.17),(0,0,-1)); ol=rrect(.335,.132,.022,5)
        def puff(V): V=V.copy(); e=np.minimum(.1675-np.abs(V[:,0]),.066-np.abs(V[:,1])); V[:,2]+=np.where(V[:,2]>-.006,.0035*(1-np.exp(-np.maximum(e,0)/.02)),0); return V
        plate('visor',ol,'suede',.012,bevel=.0045,segs=3,M=(MIR@F if sg<0 else F),grid=.022,bend=puff)
        kk=np.linspace(0,1,2); 
        tube('visor_rod',[(.10,1.2755,-.110),(.44,1.2715,-.110)],.0032,'satin',M=M,seg=10); rbox('visor_clip',(.018,.012,.014),.003,'satin',M=(MIR if sg<0 else np.eye(4))@trans(.090,1.2790,-.110),seg=1)
    # overhead pod
    F=frame((0,1.2885,.010),(0,-1,.05),(0,0,-1)); plate('pod',rrect(.118,.150,.024,8),'satin',.012,bevel=.004,segs=4,M=F@trans(0,0,.012),grid=.012)
    for x in (-.03,.03): plate('podlens',rrect(.040,.046,.008,6),'lens',.003,bevel=.0008,M=F@trans(x,.028,.0135)); rbox('podsw',(.026,.014,.004),.0015,'satin',M=F@trans(x,-.030,.0135),seg=1)
def mirror():
    import parts_inmir; parts_inmir.build()
def misc():
    floor=lambda z:.235+.50*np.clip((-.50-A(z,float))/.40,0,1)**1.3
    for sg,M in SIDES:
        # belt: guide on the B-pillar, webbing down to the slot in the rear side trim
        ys=np.linspace(.90,1.29,14); s=Surf(np.stack([np.stack([side_x(ys)-.012*np.sin(k*np.pi)-.004,ys,np.full(14,.452+.10*k)],1) for k in np.linspace(0,1,9)],1)).toward((0,1.1,.5)); s.mesh('bpillar','suede',M=M)
        p=spl([(.5925,1.100,.505),(.6080,1.03,.525),(.6330,.92,.565),(.6400,.80,.610),(.6450,.66,.660),(.6520,.585,.690)],26); t=nrm(np.gradient(p,axis=0)); wd=nrm(np.cross(t,[1.,0,0])); no=nrm(np.cross(wd,t)); no*=np.sign(-no[:,:1]); w=.0235; f=np.linspace(-1,1,7)
        P=np.concatenate([p[:,None]+wd[:,None]*(f*w)[None,:,None]+no[:,None]*(.0006-.0004*f**4)[None,:,None],p[:,None]+wd[:,None]*(f[::-1]*w)[None,:,None]-no[:,None]*.0006],1); s=Surf(P,cv=True); s.outward(p[:,None]); s.mesh('belt','belt',M=M,crease=70)
        G=frame((.5965,1.112,.503),(-1,-.42,-.05),(0,1,.18)); plate('guide',fillet([(-.036,-.017),(.036,-.017),(.029,.020),(-.029,.020)],.009,6),'satin',.007,[rrect(.052,.0065,.003,3)+[0,-.006]],bevel=.0020,segs=2,M=(np.eye(4) if M is None else M)@G@trans(0,0,.003)); lathe('guide_b',[(.0095,-.001),(.0095,.0020),(.0080,.0034),(0,.0038)],'satin',M=(np.eye(4) if M is None else M)@G@trans(0,.0085,.003),seg=24)
        i=14; F=np.eye(4); F[:3,0]=wd[i]; F[:3,1]=np.cross(no[i],wd[i]); F[:3,2]=no[i]; F[:3,3]=p[i]; F=(np.eye(4) if M is None else M)@F
        plate('tongue',rrect(.056,.020,.005,4),'satin',.007,[rrect(.049,.0050,.002,2)],bevel=.0018,segs=2,M=F@trans(0,.0,.0035)); plate('tongue_m',fillet([(-.012,-.034),(.012,-.034),(.014,-.006),(-.014,-.006)],.003,3),'brushed',.0022,[rrect(.010,.007,.002,2)+[0,-.023]],bevel=.0005,segs=1,M=F@trans(0,0,.0010))
        plate('belt_slot',rrect(.066,.026,.008,6),'satin',.004,bevel=.0015,segs=3,M=(np.eye(4) if M is None else M)@frame((.6530,.590,.688),(-1,.10,-.06),(0,.9,-.40)))
    pedals(floor); mats(floor)
    x=np.linspace(-.72,.72,20); z=np.r_[np.linspace(-1.0,-.50,22),np.linspace(-.44,1.7,16)]; X,Z=np.meshgrid(x,z,indexing='ij'); Surf(np.stack([X,floor(Z),Z],-1)).toward((0,1,0)).mesh('floor','carpet')
    for sg,M in SIDES:
        q=spl([(.700,.890),(.690,.800),(.678,.70),(.669,.55),(.665,.40),(.672,.30),(.690,.225)],20); ze=np.interp(q[:,1],[.225,.70,.80,.89],[-.566,-.566,-.572,-.590]); zz=np.r_[np.linspace(0,1,13)]; K=[np.stack([q[:,0]-.02*np.clip((-.62-(-1.05+(ze+1.05)*w))/.2,0,1),q[:,1],-1.05+(ze+1.05)*w],1) for w in zz]; e_=K[-1]     # side of the footwell: runs up behind the dash and rolls outwards into the door opening
        K+=[e_+[dx,0,dz] for dx,dz in ((.0012,.0050),(.0045,.0090),(.0100,.0112),(.0200,.0120),(.0450,.0120),(.0800,.0100))]; Surf(np.stack(K)).toward((0,.5,-.8)).mesh('kick','carpet',M=M); tube('kick_seal',K[-3]+[.004,0,.004],.0062,'rubber',M=M,seg=8)
        q=spl([(.712,.40),(.700,.335),(.668,.322),(.655,.300),(.650,.225)],14); zz=np.linspace(-.60,1.1,24); Surf(np.stack([np.stack([q[:,0],q[:,1],np.full(14,w)],1) for w in zz])).toward((0,.8,0)).mesh('sill','satin',M=M)
        zz=np.linspace(.6195,1.66,14); q=spl([(.703,.922),(.690,.930),(.668,.924),(.655,.90),(.650,.70),(.66,.45),(.69,.23)],24); Surf(np.stack([np.stack([q[:,0]+.012*np.clip(1-(w-.6195)/.02,0,1)**2,q[:,1],np.full(24,w)],1) for w in zz])).toward((0,.7,1.0)).mesh('rearside','leatherB',M=M)
    X,Z=np.meshgrid(np.linspace(-.68,.68,8),np.linspace(1.33,1.70,6),indexing='ij'); Surf(np.stack([X,0*X+.925-.035*np.clip((1.37-Z)/.04,0,1),Z],-1)).toward((0,2,1.4)).mesh('shelf','suede')
def pedals(floor):
    "satin plates with rubber-filled slots, two small pads with a metal rim (image 5)"
    def carrier(o,F,d,t): plate('pedal_b',inset(ccw(o),-d),'rubber',t,bevel=.0022,segs=3,M=F@trans(0,0,-.0032))
    def ribs(poly,F,pitch,a,w=.0022,h=.0016):
        "raised rubber ribs clipped to a convex slot"
        q=inset(ccw(poly),.0009); c,s=np.cos(a),np.sin(a); R=A([[c,s],[-s,c]]); r=q@R.T
        for y in np.arange(r[:,1].min()+pitch*.6,r[:,1].max()-pitch*.3,pitch):
            e=np.roll(r,-1,0); k=(r[:,1]>y)!=(e[:,1]>y); 
            if k.sum()<2: continue
            x=np.sort(r[k,0]+(y-r[k,1])/(e[k,1]-r[k,1])*(e[k,0]-r[k,0])); L=x[1]-x[0]-.0006
            if L>.003: plate('stud',rrect(L,w,w*.45,2)+[(x[0]+x[1])/2,0],'rubber',h+.001,bevel=.0006,segs=1,M=F@rotm((0,0,1),a)@trans(0,y,-.0026+h),back=False)
    def arm(F,p0,pts,r=(.0080,.0048)): s=spl([xf(F,A([p0]))[0]]+pts,14); S=Surf(sweep(s,sell(*r,3.2,14),(1,0,0)),cv=True); S.outward(s[:,None]); S.mesh('pedal_arm','satin')
    # foot rest
    F=frame((-.535,.400,-.668),(.0,.30,.95),(.085,.95,-.30)); o=fillet([(-.0305,0),(.0305,0),(.0275,.2150),(-.0275,.2150)],[.0035,.0035,.008,.008],5)
    sa=fillet([(-.0235,.0640),(-.0190,.0625),(-.0035,.0905),(-.0045,.2040),(-.0215,.2040)],[.0030,.0030,.006,.004,.004],4); sb=fillet([(-.0140,.0170),(-.0030,.0145),(.0152,.0740),(.0155,.2040),(.0045,.2040),(.0060,.0800),(-.0135,.0240)],[.0045,.0055,.012,.004,.004,.012,.005],4)
    carrier(o,F,.0065,.020); plate('pedal',o,'brushed',.0034,[sa,sb],bevel=.0009,segs=3,M=F,back=False); ribs(sa,F,.0085,.62)
    # two pads
    for c,n,top,bot,h in (((-.411,.540,-.650),(0,.40,.92),.0212,.0145,.0290),((-.3245,.545,-.650),(0,.40,.92),.0240,.0180,.0300)):
        F=frame(c,n); o=fillet([(-bot,-h),(bot,-h),(top,.004),(top-.001,h),(-top+.001,h),(-top,.004)],[.0085,.0085,.03,.009,.009,.03],6); q=inset(ccw(o),.0030); lip('pedal_rim',q,.0030,'brushed',h0=.0002,h=.0022,M=F); plate('pedal_b',o,'rubber',.010,bevel=.0015,M=F@trans(0,0,.0002)); g=inset(ccw(q),.0046)
        for i in range(-5,6):
            for j in range(-6,7):
                x,y=(i-j)*.0068,(i+j)*.0068
                if inpoly(g,A([[x,y]]))[0]: plate('stud',rrect(.0074,.0074,.0016,2),'rubber',.0036,bevel=.0011,segs=1,M=F@trans(x,y,.0026)@rotm((0,0,1),np.pi/4),back=False)
        arm(F,(0,.006,-.010),[A(c)+[0,.040,-.040],A(c)+[0,.080,-.055],A(c)+[.002,.130,-.075]])
    # accelerator, hinged at the floor
    F=frame((-.2560,.4120,-.6680),(0,.34,.94),(.02,.94,-.34)); o=fillet([(-.0205,0),(.0205,0),(.0285,.1560),(.0055,.1560)],[.0030,.0030,.0050,.0050],5)
    w=fillet([(.0030,.1000),(.0225,.0990),(.0253,.1515),(.0080,.1515)],[.0025,.0025,.0035,.0035],4); a_=fillet([(-.0085,.0175),(-.0010,.0175),(.0072,.0920),(.0005,.0920)],.0030,4); b_=fillet([(.0055,.0175),(.0130,.0175),(.0187,.0905),(.0120,.0905)],.0030,4)
    carrier(o,F,.0030,.011); plate('pedal',o,'brushed',.0032,[w,a_,b_],bevel=.0009,segs=3,M=F,back=False); 
    for x in np.linspace(.0075,.0215,6): plate('stud',fillet([(x-.0009,.1025),(x+.0009,.1025),(x*.93+.0042,.1488),(x*.93+.0024,.1488)],.0007,1),'rubber',.0026,bevel=.0005,segs=1,M=F@trans(0,0,-.0012),back=False)
    rbox('pedal_hinge',(.052,.020,.034),.006,'satin',M=F@trans(0,-.010,-.014),seg=2); arm(F,(.017,.120,-.012),[(-.238,.570,-.745),(-.237,.640,-.760)],(.0065,.0045))
def lip(*a,**k): bc.lip(*a,**k)
def mats(floor):
    "plain black mats with a bound edge"
    for sg in (-1,1):
        c=.388*sg; o=fillet([(-.198,.140),(.205,.140),(.212,.500),(.196,.700),(-.172,.700),(-.194,.500)] if sg>0 else [(-.205,.140),(.198,.140),(.196,.500),(.184,.590),(-.080,.590),(-.120,.560),(-.205,.530)],.045,7)+[c,0]; o=ccw(o)
        bd=lambda V:np.c_[V[:,0],floor(-V[:,1])+.0085+V[:,2],-V[:,1]]
        plate('mat',o,'carpet',.007,bevel=.0030,segs=3,bend=bd,grid=.034,back=False)
        e=densify(inset(o,.002),.050); p=bd(np.c_[e,np.full(len(e),-.0005)]); s=Surf(sweep(p,sell(.0050,.0030,2.2,7),closed=True),cu=True,cv=True); s.outward(p[:,None]); s.mesh('mat_edge','carpet')
# rear bench: own copy of the control loops, so the front seats can change freely
RB=[ # half columns: A seam, A1 foot, B rise, C crest, D outer seam, E side, F rear edge, G rear panel, H rear middle   (x across, y up the back, z forward)
 [(0,.050,.000),(0,.030,.002),(0,.010,.000),(0,-.012,-.010),(0,-.030,-.028),(0,-.038,-.052),(0,-.030,-.085),(0,.03,-.098),(0,.28,-.098)],
 [(.112,.050,.008),(.138,.034,.022),(.162,.018,.040),(.188,.004,.044),(.208,-.006,.026),(.216,-.012,-.022),(.204,-.008,-.072),(.16,.04,-.096),(.03,.28,-.098)],
 [(.127,.130,.013),(.146,.128,.036),(.166,.126,.070),(.190,.124,.091),(.213,.122,.082),(.229,.121,.026),(.219,.122,-.056),(.17,.13,-.098),(.03,.28,-.098)],
 [(.135,.215,.015),(.154,.217,.040),(.174,.220,.076),(.198,.224,.097),(.221,.228,.087),(.236,.230,.028),(.226,.230,-.052),(.175,.22,-.098),(.03,.28,-.098)],
 [(.139,.290,.012),(.158,.298,.036),(.179,.310,.069),(.204,.323,.087),(.227,.335,.074),(.240,.341,.016),(.229,.338,-.051),(.18,.31,-.094),(.03,.28,-.098)],
 [(.141,.362,.008),(.162,.375,.025),(.188,.394,.051),(.218,.415,.066),(.243,.433,.050),(.254,.441,.000),(.238,.436,-.053),(.18,.38,-.090),(.03,.28,-.098)],
 [(.136,.436,.002),(.158,.452,.012),(.186,.478,.030),(.213,.503,.038),(.234,.522,.020),(.242,.530,-.018),(.226,.522,-.056),(.165,.46,-.084),(.03,.29,-.098)],
 [(.098,.478,-.001),(.113,.504,.002),(.134,.548,.007),(.152,.582,.006),(.167,.606,-.010),(.173,.615,-.036),(.163,.605,-.063),(.12,.52,-.080),(.02,.30,-.096)],
 [(0,.484,-.002),(0,.510,-.002),(0,.554,-.003),(0,.592,-.007),(0,.619,-.020),(0,.629,-.042),(0,.618,-.065),(0,.54,-.079),(0,.30,-.094)]]
RC=[ # x across, y forward from the hinge, z up
 [(0,.030,0),(0,.012,0),(0,-.005,-.004),(0,-.020,-.015),(0,-.030,-.035),(0,-.030,-.060),(0,-.020,-.095),(0,.05,-.112),(0,.25,-.112)],
 [(.113,.030,.008),(.137,.016,.020),(.162,.004,.036),(.188,-.006,.044),(.210,-.013,.030),(.224,-.014,-.014),(.216,-.010,-.085),(.17,.05,-.112),(.03,.25,-.112)],
 [(.127,.110,.012),(.146,.110,.034),(.168,.110,.067),(.195,.110,.087),(.219,.110,.076),(.236,.110,.018),(.228,.110,-.080),(.18,.11,-.112),(.03,.25,-.112)],
 [(.135,.220,.012),(.155,.220,.033),(.178,.221,.066),(.205,.222,.085),(.229,.223,.073),(.243,.223,.014),(.232,.222,-.080),(.18,.21,-.112),(.03,.25,-.112)],
 [(.140,.318,.010),(.161,.321,.026),(.187,.329,.052),(.214,.338,.068),(.235,.345,.054),(.246,.347,.004),(.233,.342,-.082),(.18,.30,-.112),(.03,.26,-.112)],
 [(.130,.376,.006),(.153,.392,.016),(.181,.416,.031),(.206,.439,.040),(.226,.457,.022),(.233,.464,-.018),(.221,.454,-.086),(.16,.37,-.112),(.03,.27,-.112)],
 [(.092,.392,.004),(.110,.420,.009),(.134,.462,.014),(.155,.500,.012),(.170,.526,-.008),(.176,.533,-.042),(.167,.515,-.090),(.12,.41,-.112),(.02,.28,-.112)],
 [(0,.396,.002),(0,.426,.006),(0,.472,.010),(0,.515,.006),(0,.546,-.015),(0,.553,-.048),(0,.534,-.092),(0,.42,-.112),(0,.28,-.112)]]
def bframe(o,Y): Y=nrm(A(Y,float)); X=A([-1.,0,0]); Z=np.cross(X,Y); M=np.eye(4); M[:3,0]=X;M[:3,1]=Y;M[:3,2]=Z;M[:3,3]=o; return M
def rear():
    "two shaped rear seats, a padded bridge between them"
    for sg in (-1,1):
        cx=.325*sg; sc=np.diag([.98,.86,.62,1.]); B=bframe((cx,.440,1.145),(0,.52,.215)); Y=nrm(A([0,.075,-.50])); X=A([1.,0,0]); C=np.eye(4); C[:3,0]=X;C[:3,1]=Y;C[:3,2]=np.cross(X,Y);C[:3,3]=(cx,.412,1.165)
        for nm,cols,M,j,sd,oy in (('rear_b',RB,B@sc,4,11,.265),('rear_c',RC,C@sc,4,12,.21)):
            R=Ring(cols,.040,.046,tfine=(0,j),far=5,seed=sd); R.orient((0,.2,-.045)); R.seam(0,.0030,.0030,.0014,.010).seam(j,.0020,.0018,.0010,.007); R.done().s.mesh(nm,'leatherB',M=M,crease=60)
            L=R.ev(np.linspace(0,R.S,100,endpoint=False),A([0.]))[:,0]; quilt(nm+'i',L,[(0,.2,.006)],M,.059,.098,4,.0035,part='static',oy=oy,stitch=False); 
            for t in ((0,.0075),(j,.0045)): run(nm+'_st',*R.loop(*t,(R.sk[2],R.S-R.sk[2])),M=M,pitch=.0130,L=.0090)
    rbox('bridge',(.150,.150,.46),.030,'leatherB',M=trans(0,.405,.965)@rotm((1,0,0),.10),seg=3,sub=2,box=True); rbox('bridge_b',(.150,.46,.13),.030,'leatherB',M=trans(0,.660,1.290)@rotm((1,0,0),.392),seg=3,sub=2,box=True)
def driver():
    "driver's body, for shadow and bounce only"
    for c,r in (((-.37,.69,.285),(.17,.20,.10)),((-.37,.95,.40),(.20,.13,.09)),((-.37,1.13,.315),(.075,.105,.080))):
        a=np.linspace(0,np.pi,10); b=np.arange(16)/16*2*np.pi; P=np.stack([c[0]+r[0]*np.sin(a)[None]*np.cos(b)[:,None],c[1]+r[1]*np.broadcast_to(np.cos(a),(16,10)),c[2]+r[2]*np.sin(a)[None]*np.sin(b)[:,None]],-1); s=Surf(P,cu=True); s.outward(c); s.mesh('driver','shell','hidden')
    for sg in (-1,1): tube('thigh',[(-.37+sg*.08,.60,.25),(-.37+sg*.10,.61,-.17),(-.37+sg*.10,.39,-.44)],[.062,.055,.040],'shell','hidden',seg=10); tube('armh',[(-.37+sg*.20,.98,.36),(-.37+sg*.24,.80,.08),(-.37+sg*.175,.92,-.27)],.038,'shell','hidden',seg=10)
def shell(R):
    def q(name,a,b,c,d,mat='shell',part='hidden',n=2,M=None):
        a,b,c,d=map(lambda v:A(v,float),(a,b,c,d)); u,v=np.meshgrid(np.linspace(0,1,n),np.linspace(0,1,n),indexing='ij'); u=u[...,None];v=v[...,None]; P=a*(1-u)*(1-v)+b*u*(1-v)+c*u*v+d*(1-u)*v
        for sg in ((1,-1) if part=='static' else (1,)): S_=Surf(P); S_.sg=sg; S_.mesh(name,mat,part,M=M)
    for sg,M in SIDES:
        q('sk',(.88,.24,-1.10),(.88,.24,1.70),(.88,.79,1.70),(.88,.79,-1.10),M=M,part='static',n=5); q('sk',(.88,.79,-1.10),(.88,.79,1.70),(.703,.921,1.70),(.703,.921,-1.10),M=M,part='hidden',n=5)
        q('cp',(.70,.92,1.62),(.70,.92,1.30),(.515,1.29,.98),(.515,1.29,1.06),M=M); q('cp',(.70,.92,1.62),(.515,1.29,1.06),(.42,1.29,1.06),(.58,.93,1.66),M=M)
        q('dend',(.742,.900,-.88),(.742,.900,-.590),(.742,.40,-.590),(.742,.40,-1.05),M=M,part='static',n=5)
        q('fire',(.640,.915,-.812),(.790,.915,-.812),(.790,.30,-.812),(.640,.30,-.812),M=M)                                    # bulkhead behind the ends of the dash: no low sun through from the front
        q('gapf',(.655,.9165,-.752),(.745,.9165,-.752),(.745,.74,-.752),(.655,.74,-.752),M=M,part='static',n=3)            # dark filler behind the corner of pad, band and door
        q('bpo',(.705,.92,.45),(.705,.92,.56),(.522,1.29,.56),(.522,1.29,.45),M=M)
    q('fire',(-.70,.905,-.815),(.70,.905,-.815),(.70,.30,-.815),(-.70,.30,-.815)); q('fl',(-.88,.20,-1.10),(.88,.20,-1.10),(.88,.20,1.70),(-.88,.20,1.70),part='static',n=5); q('fw',(-.70,.20,-1.09),(.70,.20,-1.09),(.70,.905,-1.09),(-.70,.905,-1.09),part='static',n=5); q('rb',(-.88,.20,1.70),(.88,.20,1.70),(.88,.93,1.70),(-.88,.93,1.70),part='static',n=5)
    q('fr',(-.88,.20,-1.10),(-.70,.20,-1.10),(-.70,.90,-1.10),(-.88,.90,-1.10)); q('fr',(.70,.20,-1.10),(.88,.20,-1.10),(.88,.90,-1.10),(.70,.90,-1.10))
    u=np.linspace(-1,1,17); z=np.linspace(0,1,14); P=[]
    for a in u: w0=ws(a,.985); P.append(np.stack([np.full(14,a*.545),1.332-.030*a*a-.045*np.clip(z-.55,0,1)**2*4+0*z,w0[2]*(1-z)+1.07*z],1))
    Surf(A(P)).toward((0,3,0)).mesh('roof','paint','hidden')
