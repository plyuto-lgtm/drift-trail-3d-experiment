"""Dash: soft top with the hood volume, pan round the screen, carbon band, silver line, lower dash, column opening, demisters, glovebox. Shared layout: dash_core.py, surface of the top: dash_top.py
The lower dash is built flat in (x, -drop below the line, height), holes are cut there, then FS() lays it on the surface FZ of dash_core."""
import dash_top as _dt
globals().update({k:v for k,v in vars(_dt).items() if not k.startswith('__')})
def build(): pad(); rolls(); LIP(); pan(); slot(); demister(); band(); line(); lower(); column(); glovebox()
# --- soft top ---------------------------------------------------------------------------------------------------------------
def XD(z): "half width of the top at depth z; the pillar foot covers the rear part"; return .676+.030*smooth(-A(z,float),.715,.800)
def ytop(x,z): return TOP(x,z)
DG={-1:([(-.6400,-.7352),(-.6149,-.7328),(-.6005,-.7345),(-.5885,-.7455),(-.5796,-.7625),(-.5722,-.8075),(-.6179,-.7890)],[.0015,.030,.012,.030,.030,.0015,.022]),1:([(.4800,-.7930),(.4912,-.7490),(.5030,-.7366),(.5286,-.7328),(.5515,-.7322),(.5289,-.7725)],[.0015,.020,.016,.050,.0015,.026])}                 # demister recess: outline, corner radii (measured in image 5)
DO={-1:([(-.6293,-.7381),(-.6149,-.7351),(-.6021,-.7370),(-.5906,-.7472),(-.5814,-.7636),(-.5762,-.7933),(-.6041,-.7862),(-.6186,-.7752)],[.0020,.030,.012,.030,.030,.0020,.020,.012]),1:([(.4840,-.7771),(.4932,-.7505),(.5037,-.7391),(.5286,-.7354),(.5414,-.7346),(.5219,-.7618)],[.0020,.020,.016,.050,.0020,.022])}                 # the slatted opening in it: a flat flange stays along the rear edge
def dgrid(sg,d,h=.0035):
    "outline of a demister outlet (plan x,-z, ccw), moved inwards by d"
    p=A([(x,-z) for x,z in DG[sg][0]]); c=ccw(fillet(p,DG[sg][1],7)); return inset(rs(c,h,True),d)
def pad():
    h=.0044; xf_=np.linspace(-.676,.676,1400); F=rs(np.c_[xf_,-ZF(xf_)],h); z1=F[-1,1]
    zz=np.linspace(-F[-1,1],float(ZR(.706)),30); R=rs(np.c_[XD(zz),-zz],.009); xr=np.linspace(.706,-.706,200); B=rs(np.c_[xr,-ZR(xr)],.009); zl=np.linspace(float(ZR(.706)),-F[0,1],30); L=rs(np.c_[-XD(zl),-zl],.009)
    out=np.concatenate([F[:-1],R[:-1],B[:-1],L[:-1]]); ho=[dgrid(sg,-.0052)[::-1] for sg in (-1,1)]
    q=rs(np.c_[_dt._xs,-ZE(_dt._xs)],h); ln=[par(q,d) for d in (.0011,.0022,.0036,.0055)]; s2=np.c_[S2[:,0],-S2[:,1]]; s2=rs(s2,.0055); ln+=[par(s2,d) for d in (0,.0011,-.0011,.0022,-.0022,.0036,-.0036,.0056,-.0056)]
    fine=lambda q:np.where((np.abs(q[:,0]-XH)<.255)|(q[:,1]<.70),.5,1.)
    CLOTH('pad',[out]+ho,TP,TN,'leatherB',.0100,ln,TUV,fine)
    # stitches: one row beside seam 1, two rows beside seam 2
    def row(l,d): c=par(l,d); return TP(c),TN(c,False)
    a=np.linspace(-.668,-.140,500); l=np.c_[a,-ZE(a)]; stitches('pad_st',*row(l,.0027),'threadB',pitch=.0052,L=.0040,r=.00042,sides=3)
    l=np.c_[S2[:,0],-S2[:,1]]
    stitches('pad_st',*row(l,-.0026),'threadB',pitch=.0052,L=.0040,r=.00042,sides=3); l=l[l[:,0]>.13]; stitches('pad_st',*row(l,.0026),'threadB',pitch=.0052,L=.0040,r=.00042,sides=3)
def rolls():
    "front edges of the top: left of the hood the leather rolls down over the band; on the right the nose of the pad; both end in a dark gap over the carbon"
    q=np.r_[-.676,np.arange(-.670,XL0-.002,.0060),XL0]; e=np.c_[q,-ZE(q)]; P=TP(e); N=TN(e,False); k=len(q); rows=[P]
    t=nrm(np.cross(np.gradient(P,axis=0),N)); t*=np.sign(t[:,2:3])                                          # off the edge, in the surface
    a=P+N*.0009; m=P+t*.0085; b=np.stack([P[:,0],P[:,1]-.0098,P[:,2]+.0068],1); G=bz2(P,m,b,9); G[:,0:3]+=N[:,None]*A([.0009,.0004,.0001])[None,:,None]
    c=b+[0,-.0026,-.0030]; d=b+[0,-.0030,-.016]; e_=np.stack([q,YB(q)-.014,ZB(q)-.0045],1); strip_mesh('pad_l',np.concatenate([P[:,None],G,c[:,None],d[:,None],e_[:,None]],1),'leatherB',N0=TN(e))   # the last row closes the slit behind the carbon
    q=np.unique(np.round(np.r_[np.linspace(XA-.0028,.20,9),np.arange(.20,.676,.0090),.676],6)); e=np.c_[q,-ZF(q)]; P=TP(e); N=TN(e); t=np.cross(np.gradient(P,axis=0),N); t=nrm(t*np.sign(t[:,2:3])); zb=ZB(q); b=np.stack([q,YB(q)+.0036,zb-.0010],1); s=(b[:,2]-P[:,2])/np.maximum(t[:,2],.2); m=P+t*s[:,None]*1.0; m[:,1]=np.maximum(m[:,1],b[:,1]+.0010)
    c=np.stack([q,YB(q)+.0012,zb-.0032],1); d=np.stack([q,YB(q)-.0010,zb-.016],1); e_=np.stack([q,YB(q)-.014,ZB(q)-.0045],1); G=np.concatenate([P[:,None],bz2(P,m,b,8),c[:,None],d[:,None],e_[:,None]],1)
    w=q<=.4900; strip_mesh('pad_r',G[w],'leatherB',N0=N[w])                       # the right vent stands higher than the band: no pad edge inside it
    # ends of the top: rolled down towards pillar foot and door
    for sg in (-1,1):
        z=np.linspace(-.678 if sg<0 else float(ZF(.676)),float(ZR(.706)),24); z[0]=float(ZF(sg*.676)); e=np.c_[sg*XD(z),-z]; P=TP(e); N=TN(e); o=A([sg,0,0]); G=[P]+[P+o*.012*np.sin(a)+[0,-.012*(1-np.cos(a)),0] for a in np.linspace(.2,1.45,5)]+[P+o*.0122+[0,-.034,0]]; G=np.stack(G,1); strip_mesh('pad_e',G,'leatherB',N0=N)
def pan():
    "recess round the foot of the screen: soft rolled rim, dark floor that runs in under the carbon band"
    x=np.r_[np.linspace(-.1745,-.128,14),np.linspace(-.115,.115,14),np.linspace(.128,XA,18)]; e=np.c_[x,-ZE(x)]; P=TP(e); N=TN(e,False); t=np.cross(np.gradient(P,axis=0),N); t=nrm(t*np.sign(t[:,2:3])); t[:,1]*=.4; t=nrm(t)
    u=np.linspace(-1,1,len(x)); xq=np.where(np.abs(x)<.12,x,x); xq=x+np.where(x>.12,(x-.12)*.10,0); zq=ZB(xq)-.0045; yq=YB(xq)-.0036; fl=np.minimum(P[:,1]-.0120,.9035); room=np.clip((zq-P[:,2])/.012,.12,1)
    w=lambda d,h:P+t*(d*room)[:,None]+np.stack([0*x,-h,0*x],1)
    m=P+t*(.0065*room)[:,None]; b=w(.0072,np.full(len(x),.0078)); G=bz2(P,m,b,6); G[:,0:2]+=N[:,None]*A([.0006,.0002])[None,:,None]
    r=[P]+[G[:,i] for i in range(6)]; f0=w(.0082,P[:,1]-fl-.0018); f1=w(.0105,P[:,1]-fl); Q=np.stack([xq,np.minimum(yq,fl+.004),zq],1); mid=f1*.6+Q*.4; ov=smooth(P[:,2]-zq,-.004,.003)[:,None]          # where the pad stands in front of the band its underside runs back over the carbon
    e_=G[:,-1]; k=np.stack([xq,np.maximum(YB(xq)+.0010,e_[:,1]-.0040),np.minimum(zq,e_[:,2]-.004)],1); f0=f0*(1-ov)+(e_*.92+k*.08)*ov; f1=f1*(1-ov)+(e_*.7+k*.3)*ov; mid=mid*(1-ov)+(e_*.3+k*.7)*ov; r+=[f0,f1,mid,Q*(1-ov)+k*ov,(Q+[0,-.006,-.001])*(1-ov)+(k+[0,-.0004,-.012])*ov]
    strip_mesh('pan',np.stack(r,1),'leatherB',N0=TN(e),matfn=lambda U,V,C:np.where(V>6,MI['rubber'],MI['leatherB']))
def slot():
    "rear edge rolls into the deep black slot in front of the windscreen"
    x=np.linspace(-.706,.706,90); z=ZR(x); e=np.c_[x,-z]; P=TP(e); N=TN(e); wz=-1.052+.408*x*x*1.0; r=.0045; G=[P]+[P+[0,-r*(1-np.cos(a)),-r*np.sin(a)] for a in (.35,.75,1.15,1.5)]+[P+[0,-.032,-r]]
    G=np.stack(G,1); strip_mesh('pad_b',G,'leatherB',N0=N); q=G[:,-1]; zz=np.minimum(wz,z-.012); H=np.stack([q,np.stack([x,q[:,1]-.004,(z+zz)/2],1),np.stack([x,q[:,1],zz],1),np.stack([x,np.full(90,.9270),zz-.002],1)],1); strip_mesh('slot',H,'rubber',out=(0,1.3,-.5),crease=20)
def demister():
    "two outlets: slim recess with a flat flange along its rear edge, dark well, short slats across"
    for sg,sd in ((-1,A([.0130,-.0317])),(1,A([-.0155,-.0172]))):
        def ring(d,h): q=dgrid(sg,d); P=TP(q); P[:,1]+=h; return P
        L=[ring(d,h) for d,h in ((-.0053,0),(-.0030,-.0003),(-.0012,-.0008),(-.0002,-.0016),(.0002,-.0030))]; loft('gr_lip',L,'leatherB',crease=60)
        o=ccw(fillet(A([(x,-z) for x,z in DO[sg][0]]),DO[sg][1],7)); o=rs(o,.0035,True); fl=lambda q:TP(q)-A([0,.0024,0]); O=dgrid(sg,.0001)
        CLOTH('gr_flange',[O,o[::-1]],fl,lambda q:TN(q,False),'satin',.012); lo=lambda d,h:TP(inset(o,d))-A([0,.0024+h,0]); loft('gr_well',[lo(0,0),lo(.0003,.0006),lo(.0005,.0012),lo(.0006,.0110)],'rubber',cap=lo(.0006,.0112).mean(0),crease=40)
        c=o.mean(0); d=nrm(sd); nn=A([-d[1],d[0]]); w=(o-c)@nn; oi=inset(o,.0002)
        for t in np.linspace(w.min(),w.max(),7)[1:-1]:
            k=np.linspace(-.05,.05,301); q=c+nn*t+d*k[:,None]; q=q[inpoly(oi,q)]
            if len(q)<12: continue
            q=q[np.linspace(0,len(q)-1,5).astype(int)]; V=[]
            for a,h in ((-.0036,-.0100),(-.0014,-.0036),(-.0008,-.0030),(.0009,-.0034),(.0010,-.0100)): p=TP(q+nn*a); p[:,1]+=h; V.append(p)
            s=Surf(np.stack(V,1),cv=True); s.outward(np.stack(V,1).mean(1,keepdims=True)); s.mesh('gr_slat','satin',crease=30)
# --- carbon band and silver line ---------------------------------------------------------------------------------------------
B0=.0067                                                       # lower edge of the band over YL
def bsurf(V):
    "flat (x, height over YL, out) -> on the band: leaning back 12 deg, slightly convex, rolling away at its upper edge"
    x,h,o=V[:,0],V[:,1],V[:,2]; H=YB(x)-YL; x=np.where(np.abs(x)>.60,np.sign(x)*(.60+(np.abs(x)-.60)*(xe(YL+h)-.60)/(XE-.60)),x); u=np.clip((h-B0)/(H-B0),0,1); am=.0030+.0060*smooth(x,.16,.31)*(1-smooth(x,.34,.478)); bl=am*(1-np.abs(2*u-1)**2.4)*(1+.4*(u-.5)); c,s=np.cos(D2(12)),np.sin(D2(12)); return np.stack([x,YL+h+s*(bl+o)*.9,ZN+zf(x)-h*TA+(bl+o)*c],1)
def hfoot(sg):
    "outer edge of the hood foot in band coordinates (x, height over YL), from the line up, for the cut in the band"
    P=xf(CF,np.c_[FOOT(sg),np.full(len(FOOT(sg)),.034)]); return np.c_[P[:,0],P[:,1]-YL]
def band():
    for sg in (-1,1):
        f=hfoot(sg); f=f[(f[:,1]>B0-.004)&(f[:,1]<.0915)]; f=f[np.argsort(f[:,1])]; f=np.c_[f[:,0]+sg*.0004,f[:,1]]
        yt=lambda x:YB(x)-YL; fx=lambda y:np.interp(y,f[:,1],f[:,0]); xc=f[-1,0]
        for _ in range(8): xc=float(fx(yt(xc)))
        r=.0150 if sg>0 else .0060; x=np.linspace(xc+sg*r,sg*XE,300); top=np.c_[x,yt(x)]; ys=np.linspace(B0,float(yt(xc))-r*1.1,24); side=np.c_[fx(ys),ys]; k=np.linspace(0,1,9)[1:-1,None]; cor=(1-k)**2*side[-1]+2*k*(1-k)*A([xc,float(yt(xc))])+k*k*top[0]
        if sg>0:   # image 5: the band ends at the right vent, which stands higher than the band there; behind the vent only a small end piece is left
            q0,q3=[xf(side_vent(1),np.r_[np.array(side_out(1)[k]),0]) for k in (0,3)]; q1,q2=[xf(side_vent(1),np.r_[np.array(side_out(1)[k]),0]) for k in (1,2)]; ln=lambda a,b,d:(lambda y:a[0]+(b[0]-a[0])*(y-(a[1]-YL))/(b[1]-a[1])+d); xl,xr=ln(q0,q3,-.0008),ln(q1,q2,-.0034)
            xe_=.48
            for _ in range(9): xe_=float(xl(yt(xe_)))
            x=np.linspace(xc+sg*r,xe_,300); top=np.c_[x,yt(x)]; cor=(1-k)**2*side[-1]+2*k*(1-k)*A([xc,float(yt(xc))])+k*k*top[0]; o=ccw(np.concatenate([[(float(xl(B0)),B0)],side,cor,top])); h2=float(yt(.70)); xw=lambda x,y:x if x<.60 else .60+(x-.60)*(XE-.60)/(float(xe(YL+y))-.60)
            e=ccw(A([(xw(float(xr(B0)),B0),B0),(XE,B0),(XE,h2),(xw(float(xr(h2)),h2),h2)])); plate('blade',rs(e,.007,True),'carbon',.0045,bevel=.0012,segs=3,bend=bsurf,grid=.0095,back=False,crease=50)
        else: o=ccw(np.concatenate([[(sg*XE,B0)],side,cor,top]))
        o=rs(o,.007,True); o=cround(o,.0030); ho=[]
        for Mv,c in [(CV,CVO)] if sg>0 else [(side_vent(sg),SVO[sg])]: P=xf(Mv,np.c_[inset(ccw(c),.0030),np.zeros(len(c))]); q=np.c_[P[:,0],np.maximum(P[:,1]-YL,B0+.0035)]; e=np.maximum(np.abs(q[:,0])-.60,0); q[:,0]=np.sign(q[:,0])*(np.abs(q[:,0])-e+e*(XE-.60)/(xe(YL+q[:,1])-.60)); ho.append(q)   # bsurf narrows the ends upwards: undo it for the holes
        plate('blade',o,'carbon',.0045,ho,bevel=.0016,segs=4,bend=bsurf,grid=.0095,back=False,crease=50)
def cround(o,r):
    "round the corners of a dense closed outline a little"
    for _ in range(3): 
        a,b=np.roll(o,1,0),np.roll(o,-1,0); t=np.sum(nrm(o-a)*nrm(b-o),1); w=np.clip((1-t)*2,0,1)[:,None]; o=o*(1-w*.5)+(a+b)/2*w*.5
    return o
def line():
    "one silver line from end to end under all outlets: satin face 7 mm high, soft edges, 3.5 mm proud"
    y0,y1=-.0012,.0057; pr=A([(y0+.0012,-.0120),(y0,-.0030),(y0,.0012),(y0+.0004,.0024),(y0+.0012,.0031),(y0+.0022,.0034),(y1-.0020,.0034),(y1-.0010,.0031),(y1-.0003,.0023),(y1,.0012),(y1,-.0060)]); q=np.r_[-XE,np.arange(-.712,.7125,.0110),XE]; P=np.stack([np.broadcast_to(q[:,None],(len(q),len(pr))),np.broadcast_to(YL+pr[:,0],(len(q),len(pr))),ZN+zf(q)[:,None]+pr[None,:,1]-pr[None,:,0]*TA],-1)
    Surf(P,su=q).toward((0,.9,1)).mesh('bladeline','brushed',crease=40)
    for e,sg in ((P[0],-1),(P[-1],1)): F=A([[0,k,k+1] for k in range(1,len(e)-1)]); add('bladeline',e,F if np.cross(e[3]-e[0],e[5]-e[0])[0]*sg>0 else F[:,::-1],'brushed')
# --- lower dash -------------------------------------------------------------------------------------------------------------
HOLES=[]; PK=ccw(fillet([(-.1040,-.1490),(.1040,-.1490),(.1095,-.0060),(-.1095,-.0060)],[.044,.044,.018,.018],9)+[CF[0,3]+.0050,0])               # column opening, flat coordinates
SW_=globals().get('LSW',ccw(fillet([(-.6755,-.0725),(-.6010,-.0760),(-.5960,-.0240),(-.6840,-.0240)],[.014,.010,.008,.006],7)))                                                               # hole for the light switch panel (outline in dash_core.py, panel in parts_stack.py)
_g=np.linspace(.0440,.2060,11); GB=ccw(fillet([(float(xseam(q)),-q) for q in _g]+[(.6500,-.2060),(.6500,-.0320)],[.004]+[0]*9+[.006,.012,.006],6))    # glovebox lid
GX,GS=.3420,.1130; GP=ccw(fillet([(-.0600,-.0215),(.0270,-.0215),(.0640,.0170),(.0610,.0215),(-.0520,.0215)],[.006,.018,.006,.005,.006],6)+[GX,-GS])   # finger recess in the lid
ROLL=.016
CKR=[(.2262,.0446),(.2135,.0480),(.2004,.0560),(.1911,.0648),(.1783,.0816),(.1690,.0960),(.1609,.1088),(.1505,.1244),(.1388,.1328),(.1252,.1377)]; CKL=[(-.1836,.0820),(-.1780,.0883),(-.1693,.1004),(-.1599,.1140),(-.1508,.1241),(-.1418,.1305),(-.1322,.1333)]     # stitched seams on the two cheeks (x, s), image 5
def _rows(*seams):
    o=A([-.0055,-.0038,-.0024,-.0012,0,.0012,.0024,.0038,.0055]); g=np.r_[.0012,.0016,.0030,.0050,np.linspace(.009,.226,25)]
    for q in seams: g=np.r_[g[np.abs(g-q)>.0085],q+o]
    return np.unique(np.round(g,6))
def _under(P3,x):
    "round the lower edge off and lead the surface back to the bulkhead"
    e=P3[:,-1]; t=nrm(P3[:,-1]-P3[:,-3]); o=[P3]; k=np.linspace(0,1,7)[1:]; b=np.stack([e[:,0],np.full(len(e),.578),np.full(len(e),-.800)],1); b[:,2]+=np.minimum(zf(e[:,0]),.05); m=e+t*ROLL
    c=m+nrm(b-m)*ROLL; o.append(np.stack([(1-u)**2*e+2*u*(1-u)*m+u*u*c for u in k],1)); o.append(np.stack([c+(b-c)*u for u in (.3,.65,1)],1)); return np.concatenate(o,1)
def _panel(X,g,side,holes,seams,name):
    "X[n,m] = x per column and row, g = drop per row; side -1: stack edge is the last column, +1: the first"
    F=np.stack([X,np.broadcast_to(-g,X.shape),0*X],-1); cut=np.zeros((F.shape[0]-1,F.shape[1]-1),bool)
    for h in holes: F,cut=snap(F,cut,np.eye(4),h)
    P=FS(F)
    # edge towards the stack: small radius, then a deep shadow gap
    ed=P[-1] if side<0 else P[0]; sx=float(-side); w=[]
    for dx,dz in ((.0007,-.0005),(.0011,-.0014),(.0012,-.0030),(.0012,-.016),(.0012,-.047)): w.append(ed+[sx*dx,0,dz])
    w=A(w); P=np.concatenate([P,w]) if side<0 else np.concatenate([w[::-1],P]); z5=np.zeros((5,cut.shape[1]),bool); cut=np.concatenate([cut,z5]) if side<0 else np.concatenate([z5,cut])
    P=_under(P,None); cut=np.concatenate([cut,np.zeros((cut.shape[0],P.shape[1]-1-cut.shape[1]),bool)],1); n0=len(g)
    s=Surf(P).toward((0,.8,1)); H=np.zeros(P.shape[:2]); XX=np.pad(X,((0,5),(0,0)) if side<0 else ((5,0),(0,0)),mode='edge')
    for fn in seams: H[:,:n0]+=fn(XX,g)
    H[np.abs(P[...,0])>.667]=0; s.disp(H); s.mesh(name,'leatherB',mask=lambda U,V,C:~cut); return s
def lower():
    ends=lambda v:XE-.010+.010*np.sin(np.linspace(0,np.pi/2,6))
    # driver side: door -> column opening -> stack
    g=_rows(.0975); x0=np.r_[-ends(0)[::-1],np.arange(-.6560,-.280,.0098),np.linspace(-.276,0,13)]; m=len(x0)-13; xl=CX-shw(g)-.0024; u=np.linspace(0,1,13)
    X=np.empty((len(x0),len(g))); X[:m]=x0[:m,None]; X[m:]=-.276+(xl[None]+.276)*u[:,None]
    kn=lambda X,g:seam(g-.0975,.0020,.0012,.0003)[None]*smooth(-X,.472,.478)                       # joint of the knee panel
    S0=_panel(X,g,-1,[PK,SW_],[kn],'fascia')
    # passenger side: stack cheek -> seam -> glovebox -> door
    tl=lambda x:.0440+(.0320-.0440)*np.clip((x-xseam(.044))/(.650-xseam(.044)),0,1); g=_rows(); xr=CX+shw(g)+.0024; xv=xseam(g); o=A([-.0085,-.0045,-.0022,-.0010,0,.0010,.0022,.0045,.0085]); a=np.linspace(0,1,8)[:-1]; b=np.linspace(0,1,40)[1:]; e=ends(0)
    X=np.concatenate([xr[None]+(xv-.0085-xr)[None]*a[:,None],xv[None]+o[:,None],xv[None]+.0085+(.655-xv-.0085)[None]*b[:,None],np.broadcast_to(e[:,None],(6,len(g)))])
    S1=_panel(X,g,1,[inset(GB,-.0008)],[lambda X,g:-.0022*np.exp(-((X-xv[None])/.0012)**2)*(1-smooth(g,.044,.050))[None]],'fascia')
    q=np.linspace(0,1,160); t=float(xseam(.047))+.010+(.642-float(xseam(.047))-.010)*q; ss=tl(t)+.0048; V=np.stack([t,-ss,np.full(160,.0002)],1); stitches('fas_st',FS(V),FN(t,ss),'threadB',r=.00042)
    # image 5: twin rows with a pressed seam between them run from the gap diagonally down over the cheek to the lower corner of the control panel, on the driver side the same from the column to the panel
    for c in (CKR,CKL):
        c=spl(c,160)
        t=nrm(np.gradient(c,axis=0)); n=np.stack([-t[:,1],t[:,0]],1); w=lambda d,h:FS(np.stack([(c+n*d)[:,0],-(c+n*d)[:,1],np.full(160,h)],1)); Surf(np.stack([w(-.0007,.00006),w(-.0003,.00016),w(.0003,.00016),w(.0007,.00006)],1)).toward((0,1.2,1.2)).mesh('fas_seam','rubber')      # the pressed seam between the rows
        for d in (.0024,-.0024): t=nrm(np.gradient(c,axis=0)); q=c+np.stack([-t[:,1],t[:,0]],1)*d; stitches('fas_st',FS(np.stack([q[:,0],-q[:,1],np.full(160,.0002)],1)),FN(q[:,0],q[:,1]),'threadB',r=.00042)
    # behind and under the stack: the dash simply runs on, 30 mm deeper
    g=np.r_[-.002,np.linspace(.02,.226,16)]; u=np.linspace(-1,1,15); X=CX+(shw(g)+.0006)[None]*u[:,None]; G=np.broadcast_to(g,X.shape); P=np.stack([X,YL-.978*G,ZN-.0450+.978*G*TA+zf(X)],-1); Surf(_under(P,None)).toward((0,.8,1)).mesh('behind','rubber')
    # dark ceiling of the footwell
    q=np.linspace(-.674,.674,60); lp=A([(.5795,-.798),(.578,-.812),(.577,-.86),(.576,-.950)]); Surf(np.stack([np.stack([q,np.full(60,y),z+np.minimum(zf(q),.05)*(z>-.9)],1) for y,z in lp],1)).toward((0,.0,-.85)).mesh('ceil','rubber')
def column():
    "opening for the steering column: soft rolled lip, dark well"
    L=[FS(np.c_[inset(PK,d),np.full(len(PK),h)]) for d,h in ((-.0085,-.0008),(-.0076,.0008),(-.0058,.0020),(-.0036,.0025),(-.0014,.0019),(.0002,.0006),(.0010,-.0040))]; e=FS(np.c_[inset(PK,.0014),np.full(len(PK),-.0100)])
    for d,k in ((.0040,-.030),(.0080,-.070)): L.append(FS(np.c_[inset(PK,d),np.full(len(PK),-.010)])+[0,.2*k,k])
    loft('col_lip',L[:7],'leatherB'); loft('col_well',[L[6]]+L[7:],'rubber',cap=L[-1].mean(0))
def flat(c,h=0): return lambda V:FS(np.stack([V[:,0]+c[0],V[:,1]+c[1],V[:,2]+h],1))
def fl_frame(x,s,h=0): V=FS(A([[x,-s,h],[x+.004,-s,h]])); n=FN(A([x]),A([s]))[0]; X=nrm(V[1]-V[0]); X=nrm(X-n*(X@n)); M=np.eye(4); M[:3,0]=X; M[:3,1]=np.cross(n,X); M[:3,2]=n; M[:3,3]=V[0]; return M
def well(name,o,dep,mat='leatherB',r=.0016,cap=True):
    "recess with a rounded edge in the lower dash; o flat outline"
    L=[FS(np.c_[inset(o,d),np.full(len(o),h)]) for d,h in ((-.0006,-.0002),(.0002,-.0002),(.0009,-.0007),(.0013,-.0016),(.0016,-dep))]; loft(name,L,mat,cap=FS(A([[*o.mean(0),-dep]]))[0] if cap else None,crease=40)
def glovebox():
    "flush lid with a finger recess and a slim pull"
    W=inset(GB,.0010); plate('glovebox',W,'leatherB',.0060,[GP],bevel=.0014,segs=3,bend=FS,grid=.0100,back=False); plate('gb_gap',inset(GB,-.0040),'rubber',.0004,[inset(GB,.012)],bevel=.0001,segs=1,bend=lambda V:FS(V-[0,0,.0050]),grid=.012,back=False)
    L=[FS(np.c_[(GP-[GX,-GS])*[1-k,1-k*1.5]+[GX-.006*k/.2,-GS],np.full(len(GP),h)]) for k,h in ((0,-.0012),(.02,-.0040),(.08,-.0085),(.20,-.0120))]; loft('gb_well',L,'satin',cap=FS(A([[GX-.006,-GS,-.0125]]))[0],crease=50)
    p=ccw(fillet([(-.0345,-.0180),(.0275,-.0180),(.0345,.0180),(-.0275,.0180)],.0050,6)+[GX-.0210,-GS]); plate('gb_bar',p,'brushed',.0040,bevel=.0006,segs=2,bend=lambda V:FS(V+[0,0,.0004]),grid=.010,back=False); plate('gb_pull',inset(p,.0010),'satin',.0020,bevel=.0009,segs=3,bend=lambda V:FS(V+[0,0,.0014]),grid=.008,back=False)
