"""Centre stack after image 8: black control panel with two instrument rows, screen, all vents (images 8, 10, 11) and the light switch panel (image 10).
The stack is laid out in SF: x from the stack centre, s = distance below the satin line (y=-s), z proud of the stack plane. Shared numbers (outlines shp, VC, VX, LSW): dash_core.py"""
import dash_core as _dc
from kit import _patch
globals().update({k:v for k,v in vars(_dc).items() if not k.startswith('__')})
def build(): vents(); panel(); audio(); climate(); lower_piece(); screen(); lights()
# --- helpers -----------------------------------------------------------------------------------------------------------------
def offs(P,d):
    "four-sided outline [BL,BR,TR,TL] with its sides moved inwards by d=[bottom,right,top,left]"
    P=A(P,float); e=nrm(np.roll(P,-1,0)-P); n=np.stack([-e[:,1],e[:,0]],1); o=[]
    for i in range(4): j=i-1; o.append(np.linalg.solve(np.stack([n[j],n[i]]),[n[j]@P[j]+d[j],n[i]@P[i]+d[i]]))
    return A(o)
def rloops(name,L,mat,M=None,step=.0095,crease=28,cap=None,matfn=None):
    "loft over loops of equal point count, long edges subdivided alike; the grain runs along the loop"
    a=A(L[0]); k=len(a); c=[max(1,int(np.ceil(np.linalg.norm(a[(i+1)%k]-a[i])/step))) for i in range(k)]; Q=[]
    for l in L: l=A(l); b=np.roll(l,-1,0); Q.append(np.concatenate([l[i]+(b[i]-l[i])*(np.arange(c[i])/c[i])[:,None] for i in range(k)]))
    if cap is not None: loft(name,Q,mat,M,cap=cap,crease=crease); return
    Q=A(Q); n,m=Q.shape[:2]; q=np.concatenate([Q,Q[:,:1]],1); u=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q[0],axis=0),axis=1))]; v=np.r_[0,np.cumsum(np.linalg.norm(np.diff(Q,axis=0),axis=2).mean(1))]
    i,j=np.meshgrid(np.arange(n-1),np.arange(m),indexing='ij'); k=m+1; F=np.stack([i*k+j,i*k+j+1,(i+1)*k+j+1,(i+1)*k+j],-1).reshape(-1,4); V=q.reshape(-1,3); add(name,V,F,mat,mats=None if matfn is None else matfn(V[F].mean(1)),UV=np.stack([np.broadcast_to(u,(n,k)),np.broadcast_to(v[:,None],(n,k))],-1).reshape(-1,2),M=M,crease=crease)
def clip(P,a,b):
    "part of a convex outline left of the line a->b"
    P=A(P); a=A(a,float); b=A(b,float); n=A([-(b-a)[1],(b-a)[0]]); d=(P-a)@n; o=[]
    for i in range(len(P)):
        j=(i+1)%len(P)
        if d[i]>=0: o.append(P[i])
        if d[i]*d[j]<0: o.append(P[i]+(P[j]-P[i])*d[i]/(d[i]-d[j]))
    o=A(o); return o[np.linalg.norm(o-np.roll(o,1,0),axis=1)>1e-5]
def bar(name,w,h,t,b,mat,M):
    "tiny chamfered bar, front side only"
    f=lambda a,c,z:[(-a,-c,z),(a,-c,z),(a,c,z),(-a,c,z)]; add(name,A(f(w/2,h/2,0)+f(w/2,h/2,t-b)+f(w/2-b,h/2-b,t)),[(k*4+i,k*4+(i+1)%4,k*4+4+(i+1)%4,k*4+4+i) for k in (0,1) for i in range(4)]+[(8,9,10,11)],mat,M=M,crease=50)
def z_(p,z): return np.c_[p,np.full(len(p),z)]
def T0(x,s,z=0): return SF@trans(x,-s,z)
def xs(p): "(x,s) corners -> ccw outline in the plane"; return ccw(A([(x,-s) for x,s in p],float))
# --- vents -------------------------------------------------------------------------------------------------------------------
# outlines [BL,BR,TR,TL] read out of image 5 (outer edge of the silver line), corner radii
VCN=[(-.1709,.0066),(.1709,.0066),(.1548,.0757),(-.1548,.0757)]; VCR=[.0040,.0040,.0165,.0165]
VON={-1:([(-.0787,.0066),(.0770,.0066),(.0635,.0680),(-.0504,.0680)],[.0035,.0035,.0110,.0110]),1:([(-.1131,.0066),(.1112,.0066),(.0862,.0654),(-.0972,.0654)],[.0040,.0035,.0110,.0140])}
PZ=-.0006                                                                 # front of the plates inside
BSEC=A([(.0000,-.0009),(-.0001,-.0003),(-.0004,.0002),(-.0009,.0006),(-.0016,.0008),(-.0050,.0009),(-.0090,.0008),(-.0138,.0004),(-.0142,-.0002),(-.0138,-.0008),(-.0080,-.0014),(-.0012,-.0014),(-.0003,-.0012)])     # blade section (depth, height): flat upper face, narrow chamfer at the front
def frame_(M,P,R,ch,sh=(.0006,)*4,crown=0,zs=-.0006,dep=.0640):
    "vent frame: silver line all round as a rounded bead, dark shoulder outside (widths sh), sloping channel inside (widths ch, both bottom right top left); returns the outline of the inside"
    seg=9; R=A(R); P=A(P); dn=lambda p:np.concatenate([p[:3*seg+3],p[3*seg+2]+(p[3*seg+3]-p[3*seg+2])*np.linspace(0,1,17)[1:-1,None],p[3*seg+3:]]) if crown else p; cr=lambda p:(lambda p:p+np.c_[0*p[:,0],crown*(1-(p[:,0]/.155)**2)*smooth(p[:,1],.050,.0750)])(dn(p))
    Oi=lambda d:cr(fillet(offs(P,[d]*4),np.maximum(R-d,.0012),seg)); Oo=lambda k:cr(fillet(offs(P,-A(sh)*k),R+A(sh).max()*k*.6,seg)); I=lambda k,e=0:cr(fillet(offs(P,.0017+(A(ch)-.0017)*k+e),np.maximum(R-(.0017+(np.mean(ch)-.0017)*k)-e,.0012),seg))
    rloops('v_skirt',[z_(Oo(1),-.0130),z_(Oo(1),zs-.0012),z_(Oo(.93),zs),z_(Oo(.6),zs*.45+.0006),z_(Oo(.25),.0013),z_(Oi(-.0001),.0012)],'satin',M,crease=45)
    rloops('v_rim',[z_(Oi(-.0003),.0002),z_(Oi(-.0002),.0022),z_(Oi(.0001),.0031),z_(Oi(.0005),.0035),z_(Oi(.0009),.0036),z_(Oi(.0013),.0034),z_(Oi(.0017),.0027),z_(Oi(.0018),.0012)],'brushed',M,crease=75,matfn=lambda c:np.where(c[:,1]<P[0,1]+.0021,MI['anod'],MI['brushed']))
    rloops('v_frame',[z_(I(0),.0014),z_(I(.10),.0007),z_(I(.55),-.0001),z_(I(.92),-.0004),z_(I(1),-.0008),z_(I(1,.0004),-.0018),z_(I(1,.0005),PZ-.0060)],'satin',M,crease=50)
    J=I(1,.0001); c=J.mean(0); loft('v_box',[z_(J,PZ-.0045),z_(I(1,.0012),-dep*.8),z_(c+(J-c)*.96,-dep)],'rubber',M,cap=(*c,-dep-.0010),crease=60); return I(1,.0002)
def cplate(name,q,holes,M,z=PZ,mat='satin',bevel=.0008,t=.0200): plate(name,ccw(q),mat,t,holes,bevel=bevel,segs=3,M=M@trans(0,0,z),grid=.0095,back=False)
def blades(M,L,ys,tabx,ang=17):
    "slim blades between the slanted ends L=(x0 at y=0, dx0/dy, x1 at y=0, dx1/dy); ys = heights of the front edges; the tab rides on the third"
    th=D2(ang); d,h=BSEC[:,0],BSEC[:,1]; zz=d*np.cos(th)-h*np.sin(th); yy=h*np.cos(th)-d*np.sin(th)
    for y in ys:
        q=np.linspace(L[0]+L[1]*y-.0012,L[2]+L[3]*y+.0012,10); P=np.stack([np.broadcast_to(q[:,None],(10,len(d))),np.broadcast_to(y+yy,(10,len(d))),np.broadcast_to(PZ-.0016+zz,(10,len(d)))],-1); s=Surf(P,cv=True); s.outward(P.mean(1,keepdims=True)); s.mesh('v_vane','satin',M=M,crease=50)
    tab(M@trans(tabx,ys[2],0))
def tab(M):
    "adjuster tab: wedge with a sloping upper face, wider at the back, silver bar with round ends on its front face"
    S=A([(.0070,-.0160),(.0084,-.0125),(.0085,-.0105),(.0062,-.0040),(.0037,.0012),(.0029,.0021),(.0021,.0024),(-.0034,.0024),(-.0042,.0020),(-.0045,.0010),(-.0044,-.0060),(-.0010,-.0160)])      # (y,z)
    c=S.mean(0); hw=.0152+np.clip(-S[:,1]*.16,-.0003,.0022); U=[(-1,.86,-.0004),(-1,.95,0),(-.985,1,0),(-.90,1,0),(-.45,1,0),(0,1,0),(.45,1,0),(.90,1,0),(.985,1,0),(1,.95,0),(1,.86,.0004)]
    P=A([np.c_[hw*u+e*0,c+(S-c)*k] for u,k,e in U]); s=Surf(P,cv=True); s.outward(P.mean(1,keepdims=True)); s.mesh('v_tab','satin',M=M,crease=40)
    for a,sg in ((P[0],-1),(P[-1],1)): m=len(a); V=np.r_[a,[a.mean(0)]]; F=A([(i,(i+1)%m,m) for i in range(m)]); n=np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,2]]-V[F[0,0]])[0]; add('v_tab',V,F if n*sg>0 else F[:,::-1],'satin',M=M)
    rbox('v_tabm',(.0282,.0039,.0044),.0014,'brushed',M=M@trans(0,-.0008,.0022),seg=2)
WW,WH=.0098,.0312                                                         # opening of the thumb wheels
def turn(p,x,y,lean): c,s=np.cos(lean),np.sin(lean); p=A(p); return np.c_[p[:,0]*c-p[:,1]*s+x,p[:,0]*s+p[:,1]*c+y]
def dish(e): "outline of the thumb-wheel recess, e 0 = the opening itself, 1 = upper edge of the soft slope round it, wide at its foot"; w=WW/2+.0009*e; return fillet([(-w-.0002*e,-WH/2-.0030*e),(w+.0002*e,-WH/2-.0030*e),(w,WH/2+.0005*e),(-w,WH/2+.0005*e)],[.0014+.0004*e]*4,4)
def thumb(M):
    "thumb wheel in its recess: dark wheel with rounded silver ribs"
    loft('v_wbox',[z_(dish(1),-.0006),z_(dish(.96),-.0010),z_(dish(.06),-.0032),z_(dish(0),-.0040),z_(dish(0),-.0160)],'satin',M,cap=(0,0,-.0160),crease=35); R=.0172; a=np.linspace(-.90,.90,31); P=[]
    for u,q in ((-.0040,.0024),(-.0038,.0009),(-.0031,.0001),(.0031,.0001),(.0038,.0009),(.0040,.0024)): P.append(np.stack([np.full(len(a),u),(R-q)*np.sin(a),.0012-R+(R-q)*np.cos(a)],1))
    s=Surf(np.stack(P,1)); s.outward((0,0,-R)); s.mesh('v_wheel','satin',M=M,crease=60)
    for t in np.linspace(-.58,.66,7): bar('v_rib',.0040,.0021,.0009,.0005,'brushed',M@trans(0,R*np.sin(t),.0010-R+R*np.cos(t))@rotm((1,0,0),-t))
def twheel(M,R=.0150,hy=.0039):
    "the lying thumb wheel under the lock key: ribbed drum in its slot, seven coloured bars from warm to cold on it"
    a=np.linspace(-.80,.80,33); P=np.stack([np.stack([(R-q)*np.sin(a),np.full(len(a),u),.0010-R+(R-q)*np.cos(a)],1) for u,q in ((-hy-.0004,.0026),(-hy,.0010),(-hy+.0008,.0001),(hy-.0008,.0001),(hy,.0010),(hy+.0004,.0026))],1); s=Surf(P); s.outward((0,0,-R)); s.mesh('v_wheel','satin',M=M,crease=60)
    for t in np.linspace(-.66,.66,12): bar('v_rib',.0060,.0006,.0005,.0002,'satin',M@trans(R*np.sin(t),0,.0010-R+R*np.cos(t))@rotm((0,1,0),t)@rotm((0,0,1),np.pi/2))
    x,y,w,h=ATLAS['display']['vtemp']; S=ATLAS['display']['size']; b=np.linspace(-.56,.56,17); r=R+.00055; V=np.concatenate([np.stack([r*np.sin(b),np.full(17,q),.0010-R+r*np.cos(b)],1) for q in (-.0012,.0012)]); i=np.arange(16); u=(b+.56)/1.12
    add('v_scale',V,np.stack([i,i+1,i+18,i+17],1),'display',UV=np.concatenate([np.stack([(x+u*w)/S[0],np.full(17,(y+q*h)/S[1])],1) for q in (1,0)]),M=M,crease=80)
def vanes(M,xs_,y0,y1,sg):
    "thin upright vanes in the shadow behind the blades"
    for x in xs_: rbox('v_vert',(.0009,y1-y0,.0150),.0003,'satin',M=M@trans(x,(y0+y1)/2,PZ-.0330)@rotm((0,1,0),.10*sg),seg=1,crease=40)
def outer_vent(sg):
    M=side_vent(sg); P,R=VON[sg]; P=A(P); H=P[3,1]-P[0,1]; k0,k1=((P[3]-P[0])[0]/H,(P[2]-P[1])[0]/H); y0,y1=P[0,1]-.02,P[2,1]+.02
    In=frame_(M,P,R,[.0042,.0034,.0046,.0024] if sg<0 else [.0042,.0034,.0040,.0024],(.0008,.0008,.0012,.0008) if sg<0 else (.0006,.0010,.0068,.0022),zs=-.0006 if sg<0 else -.0040,dep=.0640 if sg<0 else .0180)
    # end plates: slim one at the door, wide one with the thumb wheel at the inner end
    eL,eR=((lambda y:-.0672+.470*(y-.0076)),(lambda y:P[1,0]+k1*(y-P[1,1])-.0232)) if sg<0 else ((lambda y:-.0878+.170*(y-.0076)),(lambda y:P[1,0]+k1*(y-P[1,1])-.0140))
    x,y,ln=(.0550,.0370,.10) if sg<0 else (-.0917,.0371,-.145); w=ccw(turn(dish(1),x,y,ln))
    cplate('v_panel',clip(In,(eL(y0),y0),(eL(y1),y1)),[w] if sg>0 else [],M,z=PZ if sg>0 else PZ+.0014,bevel=.0008 if sg>0 else .0014); cplate('v_panel',clip(In,(eR(y1),y1),(eR(y0),y0)),[w] if sg<0 else [],M); thumb(M@trans(x,y,PZ)@rotm((0,0,1),ln))
    blades(M,(eL(0),eL(1)-eL(0),eR(0),eR(1)-eR(0)),[.0528,.0416,.0302,.0185],-.0112 if sg<0 else -.0385)
def vents():
    # centre unit: two outlets, wide dark column with the keys
    M=CV; In=frame_(M,VCN,VCR,[.0040,.0062,.0052,.0062],crown=.0010); X0=-.0019
    for sg in (-1,1):
        e=lambda y:sg*(.1364-.030*(y-.0110)); y0,y1=-.02,.10; a,b=((e(y0),y0),(e(y1),y1)) if sg<0 else ((e(y1),y1),(e(y0),y0)); x,y,ln=sg*.1474,.0413,sg*.11
        cplate('v_panel',clip(In,a,b),[ccw(turn(dish(1),x,y,ln))],M); thumb(M@trans(x,y,PZ)@rotm((0,0,1),ln))
        L=(-.1364-.030*.0110,.030,X0-.0258,0) if sg<0 else (X0+.0258,0,.1364+.030*.0110,-.030); blades(M,L,[.0583,.0465,.0341,.0208],-.0823 if sg<0 else .0805)
    # column, a little left of the middle as in the image
    zc=PZ+.0016; hw=lambda y:.01315-.0023*((y-.0474)/.0190)**2
    def barrel(y0,y1,d,r):
        q=np.linspace(y0,y1,9); return fillet([(-hw(y0)+d,y0),(hw(y0)-d,y0)]+[(hw(t)-d,t) for t in q[1:-1]]+[(hw(y1)-d,y1),(-hw(y1)+d,y1)]+[(-hw(t)+d,t) for t in q[1:-1][::-1]],[r[0]]*2+[0]*7+[r[1]]*2+[0]*7,6)+[X0,0]
    slot=barrel(.0284,.0664,0,(.0034,.0034)); k3=rrect(.0252,.0110,.0022,5)+[X0+.0004,.0204]
    cplate('v_mid',[(X0-.0267,.0104),(X0+.0275,.0104),(X0+.0257,.0708),(X0-.0270,.0708)],[slot,k3],M,zc,t=.0220)
    for o in (slot,k3): c=o.mean(0); loft('v_kbox',[z_(ccw(o),zc-.0006),z_(inset(ccw(o),.0002),zc-.0050)],'rubber',M,cap=(*c,zc-.0050))
    btn(0,0,M@trans(0,0,zc-.0012),'hazard',shape=barrel(.0482,.0653,.0011,(.0008,.0026)),H=.0022,dome=.0001,isz=.0112,ring=None); btn(0,0,M@trans(0,0,zc-.0012),'carlock',shape=barrel(.0295,.0469,.0011,(.0026,.0008)),H=.0022,dome=.0001,isz=.0098,ring=None)
    twheel(M@trans(X0+.0004,.0204,zc))
    for sg,x0,x1 in ((-1,-.1335,X0-.0300),(1,X0+.0300,.1335)): vanes(M,np.linspace(x0,x1,9)[1:-1],.0110,.0700,sg)
    for sg in (-1,1): outer_vent(sg)
# --- control panel ----------------------------------------------------------------------------------------------------------
F0=.0012; Z=F0-.0030                                                      # face of the panel, floor of the two rows
def hw_(s): "half width of the glossy panel, both edges of image 5 averaged"; return pchip(s,[0,.010,.030,.055,.085,.1000,.1080,.1140,.1185,.1212,.1226,.20],[.1692,.1668,.1612,.1553,.1463,.1418,.1388,.1350,.1298,.1240,.1185,.1185])
def pout(d=0,up=0):
    "outline of the panel moved inwards by d; up lifts the lower edge further"
    q=np.r_[.0012,.0090,np.linspace(.020,.095,9),.1000,.1035,.1065,.1093,.1118,.1140,.1160,.1178,.1194,.1207,.1217,.1225]; r=np.stack([hw_(q),-q],1); p=np.concatenate([r[::-1],r*[-1,1]])
    p=inset(ccw(p),d) if d else ccw(p); p=p.copy(); p[:,1]+=up*smooth(-p[:,1],.088,.1225-d); return p
AUD=[(-.1438,.0152),(.1438,.0152),(.1386,.0494),(-.1386,.0494)]; CLI=[(-.1352,.0620),(.1352,.0620),(.1268,.1064),(-.1268,.1064)]      # outer outline of the two rows, (x,s) clockwise from the upper left
RA,RC=(.0032,.0090),(.0034,.0105)
def rowout(R,r,d=0): p=fillet(xs(R),[r[1],r[1],r[0],r[0]],8); return inset(p,d) if d else p
def panel():
    c=pout(-.0035); plate('stack',c,'rubber',.012,bevel=.0010,segs=1,M=SF@trans(0,0,-.0068),grid=.016,back=False)
    a,b=rowout(AUD,RA),rowout(CLI,RC); D=.0034; ridge=pout(D,.0040)
    plate('st_face',ridge,'gloss',.0050,[a,b],bevel=.0004,segs=2,M=SF@trans(0,0,F0),grid=.0110,back=False)
    o=lambda t:pout(D*t,.0040*t); rloops('st_edge',[z_(o(0),-.0110),z_(o(0),-.0030),z_(o(.06),-.0022),z_(o(.20),-.0013),z_(o(.45),-.0002),z_(o(.75),F0-.0005),z_(o(1),F0-.0002)],'gloss',SF,crease=50)
    for p in (a,b): plate('st_well',inset(p,-.0010),'gloss',.0010,bevel=.0002,segs=1,M=SF@trans(0,0,Z),grid=.016,back=False)
    # satin line on the shoulder of the panel at both sides, a rounded bead that runs out downwards
    q=np.linspace(.0070,.1060,28); t=(q-q[0])/np.ptp(q); w=.00125*np.minimum(1,np.minimum(t/.07,(1-t)/.60))**.8+.00005; x=hw_(q)-np.interp(q,[.010,.036,.070,.105],[.0016,.0021,.0025,.0032])
    for sg in (-1,1):
        zc=np.interp(.0021,[0,.0007,.0015,.0025],[-.0022,-.0013,-.0002,F0-.0005]); n=A([.42,.907]); P=np.stack([np.stack([sg*(x+k*w*n[1]+h*n[0]),-q,zc-k*w*n[0]+h*n[1]*np.minimum(1,w/.0005)],1) for k,h in ((-1.15,-.0003),(-.95,.0003),(-.45,.0007),(.1,.0008),(.6,.0006),(1.0,.0001),(1.15,-.0006))],1); s=Surf(P); s.outward((0,-.06,-.05)); s.mesh('st_line','brushed',M=SF,crease=70)
def bracket(sg,R,r,I,ends):
    """satin silver bracket round one end of a row: one continuous rounded bead, 3 mm wide and 1 mm proud of the panel, that widens to the sloping end face. R, r = outer outline of the row and its radii; I = x of the key block's edge at the top and at the bottom; ends = x where the upper and the lower arm run out"""
    X=abs(A(R)[1,0]); s0=R[1][1]; X1=abs(R[2][0]); s1=R[2][1]; wr=.0021; m=11
    def path(P,rr):
        P=A(P,float); f=fillet(np.r_[P,[[P[-1,0]-.05,P[-1,1]],[P[0,0]-.05,P[0,1]]]],[0,rr[0],rr[1],0,0,0],m-1); i=int(np.argmin(np.linalg.norm(f-P[0],axis=1))); return np.roll(f,-i,0)[:2*m+2]
    O=path([(ends[0],s0),(X,s0),(X1,s1),(ends[1],s1)],r); N=path([(ends[0],s0+wr),(I[0],s0+wr),(I[1],s1-wr),(ends[1],s1-wr)],[.0014,.0050])
    k=[14]+[1]*(m-1)+[12]+[1]*(m-1)+[14]; dn=lambda p:np.concatenate([p[i]+(p[i+1]-p[i])*(np.arange(k[i])/k[i])[:,None]**(1.6 if i==0 else 1) if i<len(p)-2 else p[i]+(p[i+1]-p[i])*(1-(1-np.arange(k[i])/k[i])**1.6)[:,None] for i in range(len(p)-1)]+[p[-1:]]); O,N=dn(O),dn(N); n=len(O); l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(O,axis=0),axis=1))]
    D=N-O; L_=np.linalg.norm(D,axis=1,keepdims=True); D=D/L_; e=np.minimum(1,np.minimum(l,l[-1]-l)/.0060); tp=(.02+.98*np.sqrt(1-(1-e)**2))[:,None]; e=np.clip((L_-.0023)/.0035,0,1); e=e*e*(3-2*e)      # tp: rounded ends of the arms, e: share of the end face
    mid=(wr-.0008)/2; g=lambda d,z:np.stack([sg*(O+D*d)[:,0],-(O+D*d)[:,1],np.broadcast_to(z,(n,1))[:,0]],1); c=lambda d:mid+(d-mid)*tp; hz=lambda z:F0+(z*tp)
    f=lambda a,b_:c(.0010)+(L_-c(.0010)-(wr-c(wr))*(1-e))*(a*(1-e)+b_*e)          # inner flank of the arms / the end face
    P=[g(c(-.0009),F0-.0008),g(c(-.0008),hz(.0003)),g(c(-.0005),hz(.0008)),g(c(0),hz(.00105)),g(c(.0005),hz(.0011)),g(c(.0010),hz(.00102)),g(f(.42,.20),hz(.00080)*(1-e)+(F0+.0003)*e),g(f(.76,.36),hz(.00030)*(1-e)+(F0-.0003)*e),g(f(.96,.92),hz(-.0005)*(1-e)+(F0-.0010)*e),g(f(1,1),(F0-.0014)*(1-e)+(F0-.0016)*e),g(f(1,1),Z-.0004)]; P=np.stack(P,1)
    s=Surf(P); s.sg=1; s.sg=1 if np.sum(s.normals()[:,4,2])>0 else -1; s.mesh('st_brk','brushed',M=SF,crease=42)
def key(p,icon=None,isz=.008,h=.0024,prof='flat',c=.70,up=.0014,mat='satin',iv=None,ix=.5,gap=.00028,nx=5,r=.0007):
    "key with four corners p=[(xL,s0),(xR,s0),(xR',s1),(xL',s1)] (upper edge first); prof scoop: hollow upper part rising to a crease at c, then a chamfer that turns away"
    p=A(p,float); w=np.linalg.norm(p[1]-p[0]); H=p[3,1]-p[0,1]
    def zv(v):
        v=A(v,float)
        if prof=='flat': return h+.00022*(1-(2*v-1)**2)
        return np.where(v<c,h+up*(np.clip(v/c,0,1))**1.9,h+up-(up+.0004)*(np.clip((v-c)/(1-c),0,1))**.92)
    ed=A([0,0,.12,.40,1.])*r; dz=lambda d:r-np.sqrt(np.maximum(r*r-(r-np.minimum(d,r))**2,0))
    ax=lambda L,mid:np.unique(np.round(np.r_[ed[1:],mid*L,L-ed[1:]],7)); mu=np.linspace(0,1,nx+2)[1:-1]; mv=np.linspace(0,1,6)[1:-1] if prof=='flat' else np.r_[np.linspace(.12,c-.02,6),c,c+.02,(1+c)/2]
    du,dv=ax(w-2*gap,mu),ax(H-2*gap,mv); U=(du+gap)/w; V=(dv+gap)/H; U=np.r_[U[0],U,U[-1]]; V=np.r_[V[0],V,V[-1]]
    uu,vv=np.meshgrid(U,V,indexing='ij'); xy=(p[0]*(1-uu)[...,None]+p[1]*uu[...,None])*(1-vv)[...,None]+(p[3]*(1-uu)[...,None]+p[2]*uu[...,None])*vv[...,None]
    e=np.minimum(np.minimum(uu,1-uu)*w,np.minimum(vv,1-vv)*H)-gap; zz=zv(vv)-dz(e); zz[[0,-1]]=0; zz[:,[0,-1]]=0; P=np.stack([xy[...,0],-xy[...,1],zz],-1)
    s=Surf(P); s.sg=1; n=s.normals()[len(U)//2,len(V)//2]; s.sg=1 if n[2]>0 else -1; s.mesh('st_key',mat,M=SF@trans(0,0,Z),crease=20 if prof=='scoop' else 32)
    if icon:
        v0=iv if iv is not None else (.5 if prof=='flat' else c*.62); m=(p[0]*(1-ix)+p[1]*ix)*(1-v0)+(p[3]*(1-ix)+p[2]*ix)*v0; _patch(icon,isz,SF@trans(m[0],-m[1],Z),'static','glyph',lambda x,y:zv(np.clip(v0-y/H,0,1))+.00008,6)
def knob(M,r0,r1,r2,r3,h,icon=None,isz=.0135,dy=0,grip=40):
    "round knob: dark smooth body, satin ring (r2 outer, r3 inner), black cap; dy = the top sits higher than the foot"
    S=np.eye(4); S[1,2]=dy/h; M=M@S
    lathe('kn_side',[(r0+.0010,-.0002),(r0+.0009,.0007),(r0+.0003,.0010),(r0,.0006),(r0-.0001,.0016),(r0-(r0-r1)*.35,h*.45),(r1+.0004,h-.0032),(r1-.0002,h-.0017),(r2+.0003,h-.0009),(r2,h-.0011)],'satin',M=M,seg=64,crease=40)
    t=np.arange(grip*4)/(grip*4)*2*np.pi; rb=np.tile([0,.00022,.00030,.00022],grip); lathe_=[(r0+.00005,.0022,0),(r0+.0001,.0028,1),(r0-(r0-r1)*.30,h*.42,1),(r1+.0005,h-.0040,1),(r1+.0003,h-.0033,0)]; loft('kn_grip',[np.stack([(q+k*rb)*np.cos(t),(q+k*rb)*np.sin(t),0*t+z],1) for q,z,k in lathe_],'satin',M,crease=30)      # fluted grip
    w=r2-r3; lathe('kn_ring',[(r2,h-.0012),(r2-.0001,h-.0003),(r2-w*.22,h+.0003),(r2-w*.5,h+.0004),(r2-w*.78,h+.0003),(r3+.0001,h-.0003),(r3,h-.0012)],'brushed',M=M,seg=72,crease=80)
    a=np.linspace(0,2*np.pi,73); q=np.stack([np.cos(a),np.sin(a)],1); V=np.concatenate([np.c_[q*(r3+w*.10),np.full(73,h+.00042)],np.c_[q*(r2-w*.10),np.full(73,h+.00042)]]); i=np.arange(72); u0,v0=cell('bar'); add('kn_light',V,np.stack([i,i+73,i+74,i+1],1),'glyph',UV=np.full((146,2),[u0+.0625,v0+.0625])+V[:,:2]*.05,M=M,crease=80)
    lathe('kn_top',[(r3,h-.0010),(r3-.0005,h-.0004),(r3*.6,h-.0005),(0,h-.0006)],'satin',M=M,seg=40)
    if icon: glyph(icon,isz,isz,M@trans(0,0,h-.00020))
def arcs(M,r,w,L):
    "raised coloured arcs round a knob: (material, start, end) in degrees"
    x0,y0,ww,hh=ATLAS['display']['blue']; S=ATLAS['display']['size']
    for mt,a0,a1 in L:
        a=np.radians(np.linspace(a0,a1,30)); P=np.stack([np.stack([q*np.cos(a),q*np.sin(a),0*a+z],1) for q,z in ((r-w/2,.00020),(r-w*.3,.00045),(r+w*.3,.00045),(r+w/2,.00020))],1).reshape(-1,3); F=A([(i*4+j,i*4+j+1,i*4+j+5,i*4+j+4) for i in range(29) for j in range(3)]); n=np.cross(P[F[4,1]]-P[F[4,0]],P[F[4,2]]-P[F[4,0]])[2]
        add('kn_arc',P,F if n>0 else F[:,::-1],mt,UV=np.tile([(x0+ww/2)/S[0],(y0+hh/2)/S[1]],(len(P),1))+P[:,:2]*.2,M=M,crease=80)
def ln(s,s0,x0,s1,x1): return x0+(x1-x0)*(s-s0)/(s1-s0)
def ic(*n): "first icon that the atlas has"; return next(i for i in n if i in ICONS)
def audio():
    e=lambda s:ln(s,.0180,.1362,.0452,.1322); bracket(-1,AUD,RA,(.1372,.1325),(.0800,.0338)); bracket(1,AUD,RA,(.1372,.1325),(.0872,.0452))
    kl=lambda s:ln(s,.0165,.1112,.0484,.1062); kr=lambda s:ln(s,.0165,.0786,.0484,.0712); m0,m1=.0315,.0323
    key([(-e(.0176),.0176),(-kl(.0176),.0176),(-kl(m0),m0),(-e(m0),m0)],'tmode',.0118,ix=.50,iv=.52); key([(-e(m1),m1),(-kl(m1),m1),(-kl(.0455),.0455),(-e(.0455)+.0010,.0455)],'fmam',.0122,ix=.50)
    key([(-kl(.0162),.0162),(-kr(.0162),.0162),(-kr(.0482),.0482),(-kl(.0482),.0482)],prof='scoop',c=.50,up=.0007,h=.0026,nx=7)
    K=T0(-.0925,.0296,Z+.0029); knob(K,.0113,.0094,.0082,.0068,.0140,dy=.0030); arcs(K,.0122,.0006,[('needle',205,335)]); glyph('power',.0050,.0050,T0(-.1040,.0440,Z+.0029))
    X=np.r_[0,-.0547,-.0342,-.0130,.0083,.0298,.0508,.0718,.0928,.1138,.1365]
    for i in range(10):
        l=lambda s:-kr(s)+.0004 if i==0 else X[i]; r=lambda s:e(s) if i==9 else X[i+1]; t0=.0177 if i>7 else .0163; key([(l(t0),t0),(r(t0),t0),(r(.0327),.0327),(l(.0327),.0327)],ic('n%d'%(i+1),'dot') if i<8 else ('triR' if i==9 else 'triL'),.0070 if i<8 else .0062,prof='scoop',c=.80,up=.0010,nx=2,iv=.46)
    # slot unit: a narrow bright-edged ledge under the keys, the disc slot, two keys at its right end
    s0,s1=.0336,.0457; o=xs([(-kr(s0)+.0004,s0),(.0900,s0),(.0893,s1),(-kr(s1)+.0004,s1)]); sl=ccw(xs([(-.0592,.0374),(.0846,.0374),(.0820,.0441),(-.0582,.0441)]))
    plate('sl_plate',o,'satin',.0030,[sl],bevel=.0007,segs=2,M=SF@trans(0,0,Z+.0023),grid=.0120,back=False); loft('sl_box',[z_(sl,.0016),z_(inset(sl,.0003),-.004),z_(inset(sl,.0010),-.020)],'gloss',SF@trans(0,0,Z),cap=(.0126,-.0408,-.020))
    key([(.0905,s0),(.1130,s0),(.1115,.0455),(.0898,.0455)]); key([(.1133,s0),(e(s0),s0),(e(.0455)-.0010,.0455),(.1118,.0455)],'eject',.0070)
def climate():
    e=lambda s:ln(s,.0660,.1279,.1022,.1190)
    for sg in (-1,1): bracket(sg,CLI,RC,(.1288,.1196),(.0690,.0206))
    ko=lambda s:ln(s,.0630,.1053,.1052,.1002); ki=lambda s:ln(s,.0630,.0690,.1058,.0597); KX,KS=.0838,.0828
    for sg,k1,k2,kn in ((-1,'heatL','defrostF','auto'),(1,'heatR','ac','maxac')):
        f=(lambda p:[(-x,s) for x,s in (p[1],p[0],p[3],p[2])]) if sg<0 else (lambda p:p)
        key(f([(ko(.0644),.0644),(e(.0660)-.0010,.0644),(e(.0674)-.0004,.0674),(ko(.0674),.0674)]),h=.0010); key(f([(ko(.0850),.0850),(e(.0850)-.0004,.0850),(e(.0864)-.0004,.0864),(ko(.0864),.0864)]),h=.0012,nx=2)      # dark ledges over and between the keys
        key(f([(ko(.0680),.0680),(e(.0680),.0680),(e(.0845),.0845),(ko(.0845),.0845)]),k1,.0084); key(f([(ko(.0870),.0870),(e(.0870),.0870),(e(.1024)-.0008,.1024),(ko(.1024),.1024)]),k2,.0084)
        key(f([(ki(.0632),.0632),(ko(.0632),.0632),(ko(.1052),.1052),(ki(.1052),.1052)]),h=.0030,nx=7)
        K=T0(sg*KX,KS,Z+.0032); knob(K,.0149,.0141,.0131,.0108,.0145,kn,.0150,dy=.0014,grip=54); arcs(K,.0166,.0015,[('display',93,184),('needle',-4,87)])
        glyph('waves',.0058,.0058,T0(sg*.0975,.0990,Z+.0033))
    # glass strip with the read-outs, a step with two fine edges, six keys under it
    kj=lambda s:ki(s)-.0004; g=lambda a,b_,z,h,**k:plate('cl_glass',xs([(-kj(a),a),(kj(a),a),(kj(b_),b_),(-kj(b_),b_)]),'gloss' if h is None else h,.0030,bevel=.0005,segs=2,M=SF@trans(0,0,Z+z),grid=.016,back=False); g(.0624,.0836,.0024,None); g(.0841,.0876,.0016,'satin')
    cx,cy,cw,ch=ATLAS['display']['climate']; S=ATLAS['display']['size']
    grid_quad('td',.1160,.0145,T0(0,.0735,Z+.0025),'display',ATLAS['display']['clim'],S,24,4,z=.00004)
    X=[-.0620,-.0386,-.0188,.0004,.0194,.0400,.0620]
    for i,n in enumerate(('rearwin','airfeet','fanoff','fan','airface','autom')):
        l=lambda s:-kj(s) if i==0 else X[i]; r=lambda s:kj(s) if i==5 else X[i+1]; key([(l(.0880),.0880),(r(.0880),.0880),(r(.1052),.1052),(l(.1052),.1052)],n,.0100,h=.0025,nx=3)
def lower_piece():
    "plain dark leather under the panel: it comes out from under the glossy edge, runs down and rolls away under the stack"
    w=.1262; q=w-A([0,.0002,.0009,.0022,.0040]); x=np.r_[-q,np.linspace(-w+.010,w-.010,18),q[::-1]]; d=np.r_[.0110,.0022,.0011,.0004,0]; d=np.r_[d,np.zeros(18),d[::-1]]; e=SL
    pr=[(.1200,-.0110),(.1206,-.0074),(.1222,-.0060),(.1246,-.0052),(.1280,-.0045),(.1320,-.0038)]+[(s,-.0033+.0006*np.sin(np.pi*(s-.1315)/(e-.143))) for s in np.linspace(.1370,e-.0120,6)]+[(e-.0120+.0120*np.sin(t),-.0153+.0120*np.cos(t)) for t in np.linspace(.2,np.pi/2,7)]+[(e,-.0300),(e-.001,-.0460)]
    pr=A(pr); P=np.stack([np.broadcast_to(x[:,None],(len(x),len(pr))),np.broadcast_to(-pr[:,0],(len(x),len(pr))),pr[None,:,1]-d[:,None]],-1); s=Surf(P); s.outward((0,-.145,-.05)); s.mesh('st_low','leatherB',M=SF,crease=60)
# --- screen ------------------------------------------------------------------------------------------------------------------
def screen():
    "upright display after image 5: 252 mm wide at the foot, 228 at the top, dark metal edge with a bright satin line that runs over the top and thins out down the sides"
    M=SCF; h=SH; P=[(-.1298,-h/2),(.1228,-h/2),(.1110,.0456),(-.1180,.0456)]; R=A([.0040,.0040,.0120,.0120]); cr=lambda p:p+np.c_[0*p[:,0],.0010*(1-((p[:,0]+.0035)/.116)**2)*smooth(p[:,1],.020,.046)]
    o=lambda d:cr(fillet(offs(P,[d]*4),np.maximum(R-d*.8,.001),9)); aw,ah=ATLAS['display']['screenSize']; k=.1880/aw; aw*=k; ah*=k
    rloops('scr_edge',[z_(o(.0030),-.0090),z_(o(.0010),-.0086),z_(o(.0002),-.0072),z_(o(0),-.0054),z_(o(.0002),-.0030),z_(o(.0006),-.0016)],'satin',M,step=.014,crease=60)
    rloops('scr_rim',[z_(o(.0006),-.0016),z_(o(.0012),-.0008),z_(o(.0019),-.0003),z_(o(.0025),-.0003),z_(o(.0029),-.0010)],'anod',M,step=.014,crease=70)
    plate('scr_body',o(.0027),'gloss',.0030,bevel=.0005,segs=2,M=M@trans(0,0,-.0004),grid=.020,back=False)
    # bright line: from the right foot over the top to the left foot
    f=lambda d:(lambda p:np.concatenate([p[19:],p[:1]]))(o(d)); c=f(.0010); n=len(c); l0=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]; g=np.unique(np.r_[l0[:-1],np.linspace(0,l0[-1],64)]); at=lambda d:(lambda p:np.stack([np.interp(g,l0,p[:,i]) for i in (0,1)],1))(f(d)); y=at(.001)[:,1]; w=.00105+.00090*smooth(y,-.010,.034)
    H=[(-.02,-.0021),(.10,-.0009),(.30,-.0002),(.55,.0002),(.80,.0001),(1.0,-.0005)]; B=at(0); D=at(.0020)-B; D/=np.linalg.norm(D,axis=1,keepdims=True); e=.0019-w; s=Surf(np.stack([np.c_[B+D*(np.maximum(e,0)*.55+w*u)[:,None],np.full(len(g),z)] for u,z in H],1)); s.outward((0,0,-.05)); s.mesh('scr_line','brushed',M=M,crease=80)
    grid_quad('screen',aw,ah,M@trans(-.0037,.0328-ah/2,0),'display',ATLAS['display']['screen'],ATLAS['display']['size'],26,14,z=.00002)
    lp=lambda k,ky,dy,z:np.c_[(o(.0030)+[.0035,0])*[k,ky]+[-.0035,dy],np.full(len(o(.0030)),z)]; rloops('scr_back',[lp(.52,.50,-.026,-.062),lp(.60,.58,-.020,-.052),lp(.80,.78,-.009,-.034),lp(.93,.92,-.003,-.018),lp(.985,.98,0,-.0110),lp(1,1,0,-.0090)],'satin',M,step=.018,crease=50)
# --- light switch panel ------------------------------------------------------------------------------------------------------
def fl_frame(x,s,h=0): V=FS(A([[x,-s,h],[x+.004,-s,h]])); n=FN(A([x]),A([s]))[0]; X=nrm(V[1]-V[0]); X=nrm(X-n*(X@n)); M=np.eye(4); M[:3,0]=X; M[:3,1]=np.cross(n,X); M[:3,2]=n; M[:3,3]=V[0]; return M
def cut(P,a,b,side):
    "half of P cut by the line a-b that contains the point side"
    q=clip(P,a,b) if (b[0]-a[0])*(side[1]-a[1])-(b[1]-a[1])*(side[0]-a[0])>0 else clip(P,b,a); return ccw(q)
def lights():
    "light switch after images 5 and 10: large flat surround with round corners and a groove, inside it the panel with a fine lip: two stacked keys at the left, large round dial with an upright silver grip"
    X=lambda P:ccw(A(P)+[LSX,0]); L=lambda p,d,h:FS(z_(inset(p,d),h)); b=lambda dz:(lambda V:FS(V+[0,0,dz])); Fl=.0014; far=.02
    S=X(fillet([(-.0030,-.0845),(.0985,-.0890),(.0985,-.0150),(-.0128,-.0162)],[.0150,.0120,.0100,.0110],7)); o=X(fillet([(.0046,-.0768),(.0890,-.0800),(.0890,-.0252),(-.0024,-.0276)],[.0110,.0100,.0080,.0065],7)); In=inset(o,.0020)
    rloops('ls_groove',[L(S,-.0020,-.0010),L(S,-.0018,.0002),L(S,-.0002,.0003),L(S,-.0001,-.0010)],'rubber',step=.02,crease=60)
    S1=inset(S,.0016); plate('ls_plate',S1,'satin',.0030,[inset(o,-.0010)],bevel=.0004,segs=1,bend=b(Fl),grid=.0110,back=False); rloops('ls_plate',[L(S,0,-.0010),L(S,.0001,Fl-.0012),L(S,.0005,Fl-.0004),L(S,.0010,Fl-.0001),L(S,.0016,Fl)],'satin',step=.012,crease=60)
    rloops('ls_lip',[L(o,-.0012,Fl-.0004),L(o,-.0009,Fl+.0006),L(o,-.0003,Fl+.0011),L(o,.0004,Fl+.0010),L(o,.0009,Fl+.0003),L(o,.0011,-.0030)],'anod',step=.02,crease=70); rloops('ls_well',[L(o,.0010,-.0010),L(o,.0024,-.0014),L(o,.0030,-.0040)],'rubber',step=.02); far=.03; ys=-.0530
    q0,q1=(LSX+.0309,0.),(LSX+.0299,-.1); LK=cut(In,(q0[0]-.0007,q0[1]),(q1[0]-.0007,q1[1]),(LSX+.012,ys)); RP=cut(In,(q0[0]+.0007,q0[1]),(q1[0]+.0007,q1[1]),(LSX+.060,ys)); LK=cut(LK,(LSX,-.0344),(LSX+.03,-.0322),(LSX+.012,ys)); up=cut(LK,(LSX,ys+.0010),(LSX+.03,ys-.0002),(LSX+.015,0)); lo=cut(LK,(LSX,ys+.0002),(LSX+.03,ys-.0010),(LSX+.015,-1))
    for k in (up,lo): plate('ls_key',inset(k,.0002),'satin',.0050,bevel=.0010,segs=3,bend=b(.0004),grid=.0080,back=False)
    c=(lo.max(0)+lo.min(0))/2; glyph('lamp',.0070,.0070,fl_frame(c[0]+.0010,-c[1],.0005))
    K0=A([LSX+.0560,-.0565]); hole=np.stack([K0[0]+.0200*np.cos(np.linspace(0,2*np.pi,48,endpoint=False)),K0[1]+.0200*np.sin(np.linspace(0,2*np.pi,48,endpoint=False))],1)
    plate('ls_panel',inset(RP,.0002),'satin',.0050,[hole],bevel=.0008,segs=2,bend=b(.0001),grid=.0100,back=False); K=fl_frame(K0[0],-K0[1],-.0002)
    lathe('ls_ring',[(.0202,-.0008),(.0199,-.0040),(.0188,-.0040),(.0187,.0012),(.0184,.0026),(.0177,.0034),(.0165,.0036),(.0120,.0030),(0,.0027)],'satin',M=K,seg=64,crease=40)
    for a_,i,z in ((126,'dot',.0036),(101,'lamp',.0054),(76,'beam',.0050)): t=D2(a_); glyph(i,z,z,K@trans(.0234*np.cos(t),.0234*np.sin(t),.0005))
    B=[(-.0043,-.0156),(.0043,-.0156),(.0037,.0150),(-.0037,.0150)]; G=K@trans(-.0024,.0024,.0022)@rotm((0,0,1),-.03); at=lambda d,z,r:(lambda p:np.c_[p,z+(.0024*smooth(-p[:,1],.0095,.0150) if z>.004 else 0*p[:,0])])(fillet(offs(B,d),r,5))                    # d = bottom right top left
    rloops('ls_grip',[at([-.0010,-.0012,-.0004,-.0012],0,.0030),at([-.0008,-.0008,-.0002,-.0008],.0030,.0028),at([-.0003,-.0002,0,-.0002],.0050,.0026),at([.0004,.0003,.0002,.0003],.0058,.0022),at([.0014,.0008,.0006,.0008],.0061,.0018),at([.0046,.0014,.0012,.0014],.0060,.0012),at([.0049,.0017,.0015,.0017],.0053,.0010)],'brushed',G,crease=45); plate('ls_inlay',fillet(offs(B,[.0046,.0014,.0012,.0014]),.0010,4),'gloss',.0020,bevel=.0002,segs=1,M=G@trans(0,0,.0055),back=False)
