"""Steering wheel, shift paddles, column, stalks (round 4, after images 5 and 7). Everything in the wheel frame WF: +Z to the driver, +Y to 12 o'clock, metres.
Numbers were measured in image 5 rectified to the wheel plane; the hub group sits 11 mm below the axis as in the image, which also frees the dials.
Own contours: pods end in a plain round nose with key joints concentric to the hub, the trim frame of the lower spoke has a long soft shoulder and a rounded foot."""
from kit import *
from kit import _patch
from dash_core import WF,CO
W='wheel'; YC=.001; RO=.1875; AR,BR=.0160,.0168              # rim: centre height, outer radius, half width and half depth of the section
HC=A([0,-.011]); HR=.0712; SI,SO=.0745,.0790                 # hub centre and radius, silver collar inner and outer radius
def sm(x,a,b): t=np.clip((A(x,float)-a)/(b-a),0,1); return t*t*(3-2*t)
def splus(x,w): return w*np.logaddexp(0,A(x,float)/w)
def dg(td,c): return (td-c+180)%360-180
def pol(r,a): a=np.radians(a); return HC+np.stack([r*np.cos(a),r*np.sin(a)],-1)*1.
def sdf(poly,v):
    "signed distance to a closed polygon, inside negative"
    e=np.roll(poly,-1,0)-poly; w=v[:,None]-poly[None]; t=np.clip((w*e).sum(2)/np.maximum((e*e).sum(1),1e-18),0,1); d=np.linalg.norm(w-e*t[...,None],axis=2).min(1); return d*np.where(inpoly(poly,v),-1,1)
def skin(name,outer,mat,t,bev,hole=None,hbev=.0006,segs=4,grid=.0035,step=.003,bend=None,crease=30,M=WF,part=W,wall=None,back=False,mir=False,extra=None):
    """like kit.plate, but the edge radius may change along the outline: bev and hbev are numbers or functions of the outline points. bend maps (x,y,height over the skin) to 3D"""
    L=[densify(ccw(outer),step)]+([densify(ccw(hole),step)[::-1]] if hole is not None else []); an=np.linspace(0,np.pi/2,segs+1); V=[];F=[];n=0;cap=[]
    for q,l in enumerate(L):
        b=hbev if q else bev; b=np.broadcast_to(b(l) if callable(b) else b,(len(l),))[:,None]; k=len(l); i=np.arange(k); rs=[np.c_[inset(l,b*(1-np.sin(a))),-b*(1-np.cos(a))] for a in an]+[np.c_[l,np.minimum(-b[:,0]-1e-4,-.45*t)],np.c_[l,np.full(k,-t)]]
        for a in range(len(rs)-1): F.append(np.stack([n+a*k+i,n+(a+1)*k+i,n+(a+1)*k+(i+1)%k,n+a*k+(i+1)%k],1))
        V+=rs; cap.append((n,k)); n+=k*len(rs)
    V=np.concatenate(V); F=np.concatenate(F); I=np.concatenate([np.arange(a,a+k) for a,k in cap]); P2=V[I][:,:2]; e=[];o=0; R=[]
    for a,k in cap: e+=[(o+i,o+(i+1)%k) for i in range(k)]; R.append(P2[o:o+k]); o+=k
    lo,hi=P2.min(0),P2.max(0); g=np.stack(np.meshgrid(np.arange(lo[0]+grid/2,hi[0],grid),np.arange(lo[1]+grid/2,hi[1],grid*.866)),-1); g[1::2,:,0]+=grid/2; g=g.reshape(-1,2); k=inpoly(R[0],g)
    for h in R[1:]: k&=~inpoly(h,g)
    g=g[k]; g=g[np.min(np.linalg.norm(g[:,None]-P2[None],axis=2),1)>grid*.5] if len(g) else g
    if extra is not None:      # own points along a shape in the face, in place of the grid there, so that the triangles follow it
        g=g[np.min(np.linalg.norm(g[:,None]-extra[None],axis=2),1)>grid*.45]; x=extra[inpoly(R[0],extra)]; g=np.r_[g,x[np.min(np.linalg.norm(x[:,None]-P2[None],axis=2),1)>.0007]]
    r=delaunay_2d_cdt([Vector(q) for q in np.concatenate([P2,g])],e,[],0,1e-7); vo=A([tuple(v) for v in r[0]]); tr=A([f for f in r[2] if len(f)==3]); c=vo[tr].mean(1); k=inpoly(R[0],c)
    for h in R[1:]: k&=~inpoly(h,c)
    tr=tr[k]; a,b=vo[tr[:,1]]-vo[tr[:,0]],vo[tr[:,2]]-vo[tr[:,0]]; ar=a[:,0]*b[:,1]-a[:,1]*b[:,0]; tr=tr[np.abs(ar)>1e-12]; ar=ar[np.abs(ar)>1e-12]; tr[ar<0]=tr[ar<0][:,::-1]
    T=[F[:,[0,1,2]],F[:,[0,2,3]],tr+n]; V=np.concatenate([V,np.c_[vo,np.zeros(len(vo))]])
    if back: T.append(tr[:,::-1]+n+len(vo)); V=np.concatenate([V,np.c_[vo,np.full(len(vo),-t)]])
    T=np.concatenate(T); UV=np.stack([V[:,0],V[:,1]],1); s=np.minimum(V[:,2],0); UV[:,1]+=s*.7; ms=None
    if wall: ms=np.full(len(T),MI[mat]); ms[:2*len(F)]=MI[wall]
    if bend is not None: V=bend(V)
    if mir: V=V*[-1,1,1]; T=T[:,::-1]
    add(name,V,T,mat,part,UV=UV,M=M,crease=crease,mats=ms,flat=True)
def build(): rim(); spoke(); trim(); pods(); hub(); emblem(); paddles(); column()
# ---- pods: outline of the frame and of the key field, right side ------------------------------------------------------------------------------------
def cspline(p,k):
    q=np.r_[p[-1:],p,p[:2]]; o=[]
    for i in range(1,len(q)-2):
        t=np.linspace(0,1,30,endpoint=False)[:,None]; a,b,c,d=q[i-1],q[i],q[i+1],q[i+2]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    return np.concatenate(o)[::max(1,30//k)]
BY=-.0130                                                                        # middle of the silver bar
def nose(x0,x1,yt0,yt1,yb0,yb1,n=2.0,L=.040,k=26):
    "upper edge, round nose, lower edge: two nearly straight flanks that close in a superellipse"
    a=np.linspace(np.pi/2,-np.pi/2,2*k+1); c=np.cos(a)**(2/n); s=np.abs(np.sin(a))**(2/n)*np.sign(np.sin(a)); xm=x1-L; x=xm+(x1-xm)*c; g=np.where(s>0,s*(yt1-BY),s*(BY-yb1)); up=np.linspace(x0,xm,10,endpoint=False)
    return np.r_[np.c_[up,yt0+(yt1-yt0)*(up-x0)/(xm-x0)],np.c_[x,BY+g],np.c_[up[::-1],yb0+(yb1-yb0)*(up[::-1]-x0)/(xm-x0)]]
PF=ccw(nose(.0790,.1520,.0168,.0142,-.0440,-.0408,1.92,.042))
def ph(p):
    "points measured on the reference photos of the pods (right pod, 4x enlarged pixels) -> wheel plane; the left pod is the mirror image"
    p=A(p,float); return np.stack([.0884+(p[...,0]-170)*.0000382,BY+(660-p[...,1])*.0000382],-1)
def arcx(r,y): return HC[0]+np.sqrt(r*r-(y-HC[1])**2)                           # inner ends: concentric to the hub
def smooth(p,n):
    "one soft curve through measured points (photo pixels or metres)"
    return spl(A(p,float),n)
BARU=smooth([(172,402),(390,409),(600,418),(850,431),(1100,446),(1300,470),(1450,492),(1555,522),(1612,556),(1640,606),(1644,652)],36)            # upper half of the silver bar, into its round end
BARL=smooth([(190,918),(400,914),(600,909),(850,896),(1100,878),(1300,854),(1450,818),(1560,788),(1618,748),(1643,700),(1644,652)],36)
BAR=np.r_[BARU,BARL[::-1][1:]]
_a=np.linspace(31,-31,21); _in=pol(.0884,_a); _o=ph(smooth([(140,20),(390,32),(640,48),(830,72),(1005,103),(1215,157),(1367,243),(1487,360),(1577,480),(1645,550),(1672,650),(1650,755),(1578,825),(1492,945),(1360,1118),(1212,1207),(1005,1272),(830,1306),(645,1335),(390,1342),(140,1346)],84))
GI=np.r_[_o,_in[(_in[:,1]<_o[0,1]-.002)&(_in[:,1]>_o[-1,1]+.002)][::-1]]; GI=ccw(fillet(GI,[.0018 if i in (0,len(_o)-1) else 0 for i in range(len(GI))],5))          # key field round the four keys and the bar
PFS=ccw(nose(.0790,.1520,.0168,.0142,-.0440,-.0408,1.92,.042,34))                        # the same outline as PF, finer, for the frame itself
zp=lambda x:-.0012+(np.abs(x)-.088)*.105                                         # pod plane, rises gently to the rim
# ---- rim -------------------------------------------------------------------------------------------------------------------------------------------
SEAMU=(43.,137.); ST=(156.2,163.8); SM=160.                                      # upper cross seams; two fine rows on the inner edge (0 outward, 90 to the driver) and the closing seam
def swell(td): f=lambda c:np.exp(-np.abs(np.where(dg(td,c)<0,dg(td,c)/9.2,dg(td,c)/13.5))**2.5); return np.maximum(f(28.),np.exp(-np.abs(np.where(dg(td,152.)>0,dg(td,152.)/9.2,dg(td,152.)/13.5))**2.5))     # thumb rest: quicker below, longer run-out above
def fuller(td): return np.maximum(np.exp(-(dg(td,20)/52)**4),np.exp(-(dg(td,160)/52)**4))
WC,WH,WR=-5.7,11.2,5.6                                                           # leather web to the pod: middle angle, half width, corner radius (degrees)
def web(td):
    d=np.minimum(np.abs(dg(td,WC)),np.abs(dg(td,180-WC))); s=np.clip((WH+WR-d)/WR,0,1); return np.where(d<=WH,1.,0.),.0125*(1-np.sqrt(1-np.minimum(s,.9999)**2))
def XS(y): "half width of the leather cap at the foot, seam line"; return .0298+.0030*sm(y,-.176,-.152)
def section(td,ph):
    "rim surface for arrays of angles; radius from the rim centre and height"
    td,ph=np.broadcast_arrays(A(td,float),A(ph,float)); g=fuller(td); a=AR+.0006*g; b=BR+.0006*g; c,s=np.cos(np.radians(ph)),np.sin(np.radians(ph)); inn=np.maximum(0,-c); full,cor=web(td)
    q=a*c-.0112*swell(td)*inn**1.2-cor*inn**1.2-full*.0300*sm(inn,.80,1.); z=b*np.sign(s)*np.abs(s)**(2/2.08)
    z=z+.0022*swell(td)*np.maximum(0,s)*inn*2*(1-inn); return RO-a+q,z
def rim():
    f=A([-1.7,-1.1,-.7,-.42,-.27,-.15,0,.15,.27,.42,.7,1.1,1.7]); we=np.r_[0,.25,.6,1.1,1.8,2.7,3.8,5.2,6.9,8.9]; wb=np.r_[-WH-WR+np.r_[0,.5,1.1,1.8,2.6,3.4,4.1,4.7,5.1,5.35,5.5,5.58,5.62],np.r_[-WH+.02+we,[0],(WH-.02-we)[::-1]],-(-WH-WR+np.r_[0,.5,1.1,1.8,2.6,3.4,4.1,4.7,5.1,5.35,5.5,5.58,5.62])[::-1]]
    ft=np.arange(8.6,13.01,.24); ex=np.r_[43+f,137+f,WC+wb,180-WC+wb,270+ft,270-ft]%360; bs=np.arange(0,360,1.5); k=(np.abs(dg(bs[:,None],ex[None])).min(1)>.75)&(np.abs(dg(bs,WC))>WH+WR+.4)&(np.abs(dg(bs,180-WC))>WH+WR+.4)&(np.abs(dg(bs,270))>13); td=np.unique(np.round(np.r_[bs[k],ex],4))
    o=A([-13,-10,-7.4,-5.6,-3.8,-2.2,-1.0,0,1.0,2.2,3.8,5.6,7.4,10,13]); ph=np.r_[np.arange(-82,-20,15.5),np.arange(-20,84,11.5),np.arange(84,144,8.),SM+o,np.arange(184,272,15.5)]; n,m=len(td),len(ph)
    r,z=section(td[:,None],ph[None]); t=np.radians(td)[:,None]; P=np.stack([r*np.cos(t),YC+r*np.sin(t),z],-1)
    ci=section(td,180.)[0]; e=np.abs(dg(td,WC)); inn=np.stack([ci*np.cos(t[:,0]),YC+ci*np.sin(t[:,0])],1); wl=1-sm(np.minimum(np.abs(dg(td,WC)),np.abs(dg(td,180-WC))),WH+.5,WH+10); ii,jj=np.nonzero((wl[:,None]>0)&(np.sin(np.radians(ph))[None]>.02)&(np.cos(np.radians(ph))[None]<0)); q=P[ii,jj,:2]; D=np.full(len(q),9.)      # around the pod the leather keeps the round edge of the rim: height from the distance to the inner contour
    for sd in (1,-1):
        o=np.flatnonzero((np.sign(inn[:,0])==sd)&(np.minimum(np.abs(dg(td,WC)),np.abs(dg(td,180-WC)))<40)); o=o[np.argsort(inn[o,1]*0+dg(td[o],0 if sd>0 else 180))]; a_,b_=inn[o][:-1],inn[o][1:]; m_=np.sign(q[:,0])==sd; v=q[m_]; tt=np.clip(((v[:,None]-a_)*(b_-a_)).sum(2)/np.maximum(((b_-a_)**2).sum(1),1e-18),0,1); D[m_]=np.linalg.norm(v[:,None]-a_-(b_-a_)*tt[...,None],axis=2).min(1)
    u=1-np.minimum(D/(AR+.0004),1); P[ii,jj,2]=P[ii,jj,2]*(1-wl[ii])+wl[ii]*(BR+.0004)*np.maximum(1-u*u,0)**(1/2.08)
    k=(P[...,2]>-.004)&(np.abs(P[...,1]-BY)<.047)&(np.abs(P[...,0])>.095); v=np.abs(P[k][:,:2]*[1,0])+P[k][:,:2]*[0,1]; d=sdf(PF,v)                      # the leather settles softly on the end of the pod
    lim=zp(v[:,0])+.0022+np.where(d>0,.52*d+20*d*d,np.maximum(2.2*d,-.0095)); w=.0016; x=(lim-P[k][:,2])/w; P[k,2]=lim-w*np.log1p(np.exp(np.clip(x,-40,600)))
    s=Surf(P,su=td,sv=ph,cu=True,cv=True); s.outward(np.stack([(RO-AR)*np.cos(t),YC+(RO-AR)*np.sin(t),0*t],-1)); g=(ph-SM)*np.pi/180*.0166
    h=np.broadcast_to(-.00042*np.exp(-(g/.00042)**2)+.00012*np.exp(-((np.abs(g)-.0022)/.0011)**2),(n,m)).copy()
    for c in SEAMU: h+=seam(dg(td,c)*np.pi/180*.171,.00105,.00062,.00026,.0034)[:,None]
    y=P[...,1]; dx=np.abs(P[...,0])-XS(y); c=(y<-.120); h=np.where(c,h-.0024*(1-sm(dx,-.0012,.0010))+.00022*np.exp(-((dx-.0030)/.0016)**2),h); s.disp(h); u,vv=np.r_[td,360]*np.pi/180*.171,np.r_[0,np.cumsum(np.diff(np.r_[ph,ph[0]+360]))]*np.pi/180*.0166
    i,j=[q.reshape(-1) for q in np.meshgrid(np.arange(n),np.arange(m),indexing='ij')]; i1,j1=(i+1)%n,(j+1)%m; js=int(np.argmin(np.abs(ph-SM))); F=np.stack([i*m+j,i1*m+j,i1*m+j1,i*m+j1],1); vo=np.where(j>=js,-.4137,0)      # the grain breaks in the closing seam, not in sight
    uv=np.stack([np.stack([u[i+p],vv[j+q]+vo],-1) for p,q in ((0,0),(1,0),(1,1),(0,1))],1); mid=np.abs(dg((td[i]+np.where(i1>0,td[i1],360+td[0]))/2,270)); keep=mid>7.6
    if s.sg<0: F=F[:,::-1]; uv=uv[:,::-1]
    add('rim',s.P.reshape(-1,3),F[keep],'leatherB',W,cuv=uv[keep],M=WF); us=WC+WH+.12; ue=WC-WH-.12
    for u0,u1 in ((us,180-us),(180-ue,259.6),(280.4,360+ue)):
        u=np.unique(np.r_[np.linspace(u0,u1,700),np.linspace(u0,u0+6,160),np.linspace(u1-6,u1,160)])%360; q=np.argsort(u); u=u[q]; u=u[(u>=td[0])&(u<=td[-1])]
        for v in ST: p,no=s.at(u,np.full(len(u),v)); stitches('rim_x',p,no,'threadR',W,WF,pitch=.0044,L=.0031,r=.00034,lift=.00008,sides=4)
# ---- lower spoke: one skin from the collar round the hub down over the foot of the rim ---------------------------------------------------------------
_sl=.146; _th=np.arctan(_sl*AR/BR); _rc=RO-AR; _rt=_rc-AR*np.sin(_th); _zt=BR*np.cos(_th); _an=np.linspace(_th,-np.radians(168),240); _cr,_cz=_rc-AR*np.sin(_an),BR*np.cos(_an); _cs=np.r_[0,np.cumsum(np.hypot(np.diff(_cr),np.diff(_cz)))]
def zs(rho): "height of the spoke face at distance rho below the rim centre"; return _zt-_sl*(_rt-.0845)-.0010+splus(_sl*(rho-.0845)+.0010,.0016)
def sheet(x,w):
    "unrolled skin: x across, w = y on the spoke, then arc length round the rim section"
    rho=-(w-YC); on=rho>_rt; r=np.where(on,np.interp(rho-_rt,_cs,_cr),rho); z=np.where(on,np.interp(rho-_rt,_cs,_cz),zs(np.minimum(rho,_rt))); k=sm(rho,.118,.156); y=np.where(k>0,-np.sqrt(np.maximum(r*r*np.sign(r)-k*x*x,1e-9)),-r)
    return np.stack([x,YC+y,z-.0014*np.minimum(np.abs(x)/.040,1.1)**2*(1-k)*sm(rho,.080,.108)],-1)
def cover(l=0.):
    def f(V):
        x,w,h=V.T; e=2e-4; a=sheet(x+e,w)-sheet(x-e,w); b=sheet(x,w+e)-sheet(x,w-e); return sheet(x,w)+nrm(np.cross(a,b))*(h+l)[:,None]
    return f
SH=spl(A([pol(SO,-62.5),pol(SO,-65.5),(.0268,-.0868),(.0221,-.0927),(.0193,-.1005),(.0175,-.1110),(.0156,-.1255),(.0135,-.1410),(.0117,-.1555)]),60)      # outer edge of the silver frame below the collar
AE=28.5                                                                           # upper end of the collar line, degrees above the horizontal
def rso(al): "outer radius of the collar line, tapering to its upper end"; return SI+(SO-SI)*np.interp(al,[AE-11,AE-6,AE-2,AE],[1,.86,.52,.22])
def polv(r,al): t=np.radians(al); return HC+np.stack([np.cos(t),np.sin(t)],-1)*r[:,None]
def spoke():
    g=.0009; e0=25.; hw=[(.0868,-.0110),(.0866,-.0230),(.0850,-.0360),(.0808,-.0482),(.0742,-.0592),(.0655,-.0690),(.0567,-.0778),(.0495,-.0862),(.0448,-.0950),(.0418,-.1060),(.0398,-.1180),(.0378,-.1310),(.0352,-.1440),(.0334,-.1520)]
    top=[pol(.0782,30.6),pol(.0806,28.6),pol(.0840,24.),pol(.0859,15.5),pol(.0867,7.)]; w=np.linspace(-.1535,-(_rt+_cs[-1]*.93)+YC,60); ye=np.array([sheet(np.array([.03]),np.array([q]))[0,1] for q in w]); right=np.r_[spl(A(top+hw),120),np.c_[XS(ye),w]]
    al=np.linspace(AE+1.4,-61,70); si=np.r_[polv(rso(np.minimum(al,AE))+g,al),SH[4:]+nrm(np.c_[-np.gradient(SH[:,1]),np.gradient(SH[:,0])])[4:]*g*1.]; ft=np.c_[[.0125,.0115,.0098,.0075,.0042,0],[-.1598,-.1625,-.1643,-.1653,-.1658,-.1660]]; inner=np.r_[si,ft]
    half=np.r_[right,[]] if False else right; poly=np.r_[half,(half*[-1,1])[::-1],(inner*[-1,1]),inner[::-1][1:]]
    def bev(l):
        b=np.full(len(l),.0006); d=np.min(np.linalg.norm(l[:,None]*[1,1]-np.r_[right,right*[-1,1]][None],axis=2),1); o=d<.0016; y=l[:,1]; return np.where(o,.0032-.0021*sm(-y,.138,.156)-.0014*sm(y,-.010,.016),b)
    skin('spoke',poly,'leatherB',.0135,bev,bend=cover(.00025),grid=.0033,step=.0033,segs=4,crease=48)
    ol=np.r_[right[8:112],(right[8:112]*[-1,1])[::-1]]; skin('spoke_back',inset(ccw(densify(ol[::3],.009)),.0020),'satin',.004,.0015,bend=lambda V:np.c_[V[:,:2],V[:,2]-.0125+zs(-V[:,1])*.6],grid=.02,step=.012,segs=1)
# ---- silver: slim collar line on both sides of the hub that runs down into the frame of the open slot ------------------------------------------------
def trim():
    a0,ac=AE,-79.0; C1=pol(SI,ac); n0,n1,n2=74,34,14; al=np.linspace(a0,ac,n0); O0=polv(rso(al),al)
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(SH,axis=0),axis=1))]; at=lambda s:np.stack([np.interp(s,d,SH[:,i]) for i in (0,1)],1); k=al<-62.5; sj=.0165; O0[k]=at((-62.5-al[k])/(-62.5-ac)*sj)
    t1=np.linspace(0,1,n1+1)[1:]; O1=at(sj+(d[-1]-sj)*t1); C2=A([.0077,-.1590]); CR=C1+(C2-C1)*t1[:,None]; CR[:,0]+=.0006*np.sin(np.pi*t1)
    t2=np.linspace(0,1,n2+1)[1:]; ph=t2*np.pi/2; e=2/2.9; O2=np.stack([.0117*np.maximum(np.cos(ph),0)**e,-.1555-.0092*np.sin(ph)**e],1); C3=np.stack([.0077*np.maximum(np.cos(ph),0)**(2/4.6),-.1590-.0035*np.sin(ph)**(2/4.6)],1)
    O=np.r_[O0,O1,O2]; C=np.r_[pol(SI,al),CR,C3]; B0=pol(SI-.0007,al); B1a,B1b=A([.0078,-.0858]),A([.0030,-.1548]); B1=B1a+(B1b-B1a)*t1[:,None]; B2=np.stack([.0030*np.maximum(np.cos(ph),0)**(2/3.4),-.1548-.0021*np.sin(ph)**(2/3.4)],1); k=al<-74; B0[k]=B0[k]+(B1a-B0[k])*sm(-al[k],74.5,79)[:,None]; B=np.r_[B0,B1,B2]
    lg=np.r_[sm(-al,73.5,79),np.ones(n1+n2)]; n=len(O); wd=np.linalg.norm(C-O,axis=1); uo=(C-O)/wd[:,None]; wb=np.linalg.norm(B-C,axis=1); ub=(B-C)/np.maximum(wb,1e-9)[:,None]; zb=-.0050-.0024*lg; r0=np.minimum(.0008,wd*.22); r1=.0005; cv=cover()
    def pt(xy,h): return cv(np.c_[xy,np.broadcast_to(h,(n,))])
    top=.0007; tl=-.0004*(1-lg); col=[pt(O-uo*0,-.0060),pt(O,top-r0*1.25)]+[pt(O+uo*(r0*(1-np.cos(a)))[:,None],top-r0*1.25*(1-np.sin(a))) for a in np.radians([30,60,90])]
    for f in (.3,.5,.7): col.append(pt(O+uo*(wd*f)[:,None],top+.00016*np.sin(np.pi*f)+tl*f*0))
    col.append(pt(C-uo*r1,top)); col.append(pt(C+ub*(np.minimum(r1,wb*.3))[:,None],top+zb*np.minimum(r1,wb*.3)/np.maximum(wb,1e-6)))
    for f in (.35,.65,.94): col.append(pt(C+ub*(wb*f)[:,None],top+zb*f))
    col.append(pt(B,top+zb-.0006)); q=pt(B,0); q[:,2]=-.0150; col.append(q); S=np.stack(col,1)                                                    # (n,m,3)
    cap=S[0].copy(); cap[:,2]-=.0040; cap[:,:2]+=nrm(A([-.45,1.]))*.0010; mid=S[0].copy(); mid[:,2]-=.0009; mid[:,:2]+=nrm(A([-.45,1.]))*.0008; S=np.concatenate([[cap,mid],S]); S[-1,:,0]=0
    for sg in (1,-1): s=Surf(S*[sg,1,1]); s.toward((sg*.055,-.08,2.)); s.mesh('trim','knurl',W,M=WF,crease=24)
    sl=np.r_[[[.0080,-.0760]],B[al.size-1::3]+[.0012,0],[[.0012,-.1575]]]; plate('slot_floor',np.r_[sl,(sl*[-1,1])[::-1]],'rubber',.0015,bevel=.0002,segs=1,part=W,M=WF@trans(0,0,-.0135),grid=.012,back=False)
    a=np.radians(np.linspace(-208,28,60)); G=np.stack([np.stack([HC[0]+r*np.cos(a),HC[1]+r*np.sin(a),0*a+z],1) for r,z in ((SO+.0012,-.0040),(SI-.0002,-.0062),(HR-.004,-.0072))],1); g=Surf(G); g.toward((0,0,2.)); g.mesh('hub_gap','rubber',W,M=WF)
# ---- thumb pods ------------------------------------------------------------------------------------------------------------------------------------
def ribbed(name,R,x0,x1,n,dep,K,mat='rubber'):
    "smooth roller along local x with n narrow grooves round it, one of them 10 degrees above the middle of the face"
    g=2*np.pi/n; a=(np.radians(80)+g*(np.arange(n)[:,None]+A([-.5,-.22,-.13,-.06,.06,.13,.22]))).reshape(-1); d=(a-np.radians(80)+g/2)%g-g/2; r=R-dep*np.clip((.20*g-np.abs(d))/(.17*g),0,1); xs=A([x0,x0+.0004,x0+.0012,x1-.0012,x1-.0004,x1]); k=A([.86,.95,1,1,.95,.86]); P=np.stack([np.broadcast_to(xs[:,None],(6,len(a))),r[None]*k[:,None]*np.cos(a)[None],r[None]*k[:,None]*np.sin(a)[None]],-1)
    s=Surf(P,cv=True); s.outward(P.mean(1,keepdims=True)); s.mesh(name,mat,W,M=WF@K,crease=40)
def keys():
    "outlines of the four keys of the right pod (inner top, outer top, inner bottom, outer bottom) and the crest of the soft fold of the outer ones"
    g=16; up=lambda x:np.interp(x,BARU[:,0],BARU[:,1])-g; lo=lambda x:np.interp(x,BARL[:,0],BARL[:,1])+g
    def inner(Ya,Yb):
        "inner end from Ya to Yb (photo pixels), on the arc round the hub"
        p=ph([(170,Ya),(170,Yb)]); y=np.linspace(p[0,1],p[1,1],8); return np.c_[arcx(.0884,y),y]
    def poly(parts):
        p=np.concatenate([q for q,_ in parts]); r=np.concatenate([np.broadcast_to(r,(len(q),)) for q,r in parts]); o=fillet(p,r,5); return ccw(o[np.linalg.norm(o-np.roll(o,1,0),axis=1)>2e-4])
    def run(x0,x1,f,n): x=np.linspace(x0,x1,n); return ph(np.c_[x,f(x)])
    def ends(q,a=.0011,b=.0011): r=np.zeros(len(q)); r[0]=a; r[-1]=b; return (q,r)
    def pts(l,r): return (ph(l),A(r,float)*.001)
    def curve(l,a,b,n=20): return ends(ph(smooth(l,n)),a,b)
    ti=poly([ends(inner(up(172),42),.001,.0013),pts([(640,68)],[1.0]),ends(run(832,210,up,10),.0009,0)])
    to=poly([curve([(668,72),(830,95),(1000,130),(1180,177),(1330,257),(1448,368),(1547,494)],.001,.0007),ends(run(1500,864,up,11),0,.0009)])
    bi=poly([ends(run(212,826,lo,10),0,.0009),pts([(628,1308)],[1.0]),ends(inner(1322,lo(190)),.0013,.001)])
    bo=poly([ends(run(856,1500,lo,11),.0009,0),curve([(1548,822),(1466,935),(1342,1092),(1205,1183),(1005,1249),(830,1286),(655,1310)],.0007,.001)])
    rt=ph(smooth([(800,124),(955,152),(1100,190),(1235,258),(1345,347),(1430,435),(1490,510)],60)); rb=ph(smooth([(800,1250),(955,1220),(1100,1185),(1235,1120),(1345,1027),(1430,917),(1492,820)],60))
    return [(ti,None),(to,rt),(bi,None),(bo,rb)]
def fold(p,line):
    "height of the soft fold: a low crest along `line`, its flank towards the middle of the key longer than the outer one, dying away at both ends"
    d=np.diff(line,axis=0); L=np.linalg.norm(d,axis=1); w=p[:,None]-line[None,:-1]; t=np.clip((w*d).sum(2)/(L*L),0,1); r=np.linalg.norm(w-d*t[...,None],axis=2); i=r.argmin(1); n=np.arange(len(p))
    a=(np.r_[0,np.cumsum(L)][i]+t[n,i]*L[i])/L.sum(); mid=A([.105,BY]); inner=((p-mid)**2).sum(1)<((line[i]+d[i]*t[n,i,None]-mid)**2).sum(1)
    return .00060*np.exp(-(r[n,i]/np.where(inner,.0017,.0011))**2)*sm(a,.0,.32)*sm(1-a,.0,.28)
def pods():
    "soft black frame with a round nose, recessed key field with 2 x 2 dark keys round a tapered satin bar with a ribbed roller and an engraved word (reference photos of both pods)"
    T=lambda l:(lambda V:np.c_[V[:,:2],V[:,2]+l+zp(V[:,0])]); K=keys(); loop=lambda p:ccw(fillet(ph(p),.0011,4))
    top=loop([(462,462),(1098,474),(1098,848),(462,866)]); bot=loop([(562,492),(1058,496),(1058,826),(562,834)]); bar=ccw(fillet(ph(BAR),[.0008 if i in (0,len(BAR)-1) else 0 for i in range(len(BAR))],5))
    x0,x1=ph([(578,660),(1045,660)])[:,0]; yr=ph([(0,662)])[0,1]; xm=(x0+x1)/2; Nz=lambda sg:(-.105*sg,0,1.)
    for sg in (1,-1):
        mi=sg<0; q=dict(mir=mi)
        skin('pod_frame',PFS,'satin',.0300,lambda l:.0036-.0014*sm(l[:,0],.128,.146),hole=GI,hbev=.0009,segs=3,bend=T(.0030),grid=.0055,step=.0028,crease=50,**q)
        skin('pod_floor',inset(GI[::2],-.0012),'rubber',.0012,.0001,segs=1,bend=T(-.0030),grid=.012,step=.006,**q)
        skin('pod_bar',bar,'turned',.0050,.0009,hole=top,hbev=.0003,segs=3,bend=T(.0023),grid=.0055,step=.0032,crease=50,**q)
        mx=lambda p,z:np.c_[p*[sg,1],np.full(len(p),z)+zp(p[:,0])]; a_,b_=top,bot; n=48
        def even(l): d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[l,l[:1]],axis=0),axis=1))]; c=l.mean(0); ang=np.arctan2(*(np.r_[l,l[:1]]-c).T[::-1]); o=np.argsort(ang[:-1]); t=np.linspace(-np.pi,np.pi,n,endpoint=False); return np.stack([np.interp(t,ang[:-1][o],l[o,i],period=2*np.pi) for i in (0,1)],1)
        a_,b_=even(top),even(bot); L=[mx(a_,.0021),mx(b_,.0001),mx(b_,-.0040)]; L=L if sg>0 else [l[::-1] for l in L]; loft('pod_well',L,'turned',WF,W,crease=24)
        c=mx(b_,-.0040); c=c if sg>0 else c[::-1]; loft('pod_dark',[c,(c-c.mean(0))*[.5,.5,1]+c.mean(0)],'rubber',WF,W,cap=c.mean(0)); ln=(x1-x0)/2; ribbed('roller',.0073,-ln,ln,13,.00040,frame((sg*xm,yr,zp(xm)-.0042),Nz(sg)))
        # the word in the metal at the outer end: dark, never lit
        e=A([(ph([(1100,660)])[0,0]+ph([(1644,660)])[0,0])/2,yr]); glyph('emode' if sg>0 else 'emres',.0136,.0136,WF@frame((sg*e[0],e[1],zp(e[0])+.00238),Nz(sg)),W)
        for (c,ridge),(ic,at) in zip(K,(('voice',(447,222)),('keyplus',(1040,282)),('keyphone',(440,1120)),('keyminus',(1025,1062))) if sg>0 else (('m1',(433,212)),('set',(1050,300)),('m2',(408,1122)),('cruise',(1010,1075)))):
            m_=(c.max(0)+c.min(0))/2; F2=WF@frame((sg*m_[0],m_[1],zp(m_[0])-.0010),Nz(sg)); key((c-m_)*[sg,1],F2,ic,(ph([at])[0]-m_)*[sg,1],ridge,m_,sg,{'set':.0112,'m1':.0116,'m2':.0116,'cruise':.0100}.get(ic,.0090))
def key(l,M,ic,ce,ridge=None,c0=(0,0),sg=1,isz=.0090):
    "slightly crowned key with a clean rounded edge; ce = middle of the icon; ridge = crest of the soft fold along the curved outer end, pressed up out of the key face itself"
    H=.0024; o=ccw(l); hw=np.ptp(o,axis=0)/2; zc=lambda x,y:H+.0006*(1-np.clip((x/hw[0])**2,0,1)*.5-np.clip((y/hw[1])**2,0,1)*.5)
    up=lambda x,y:0*x if ridge is None else fold(np.c_[np.ravel(x)*sg+c0[0],np.ravel(y)+c0[1]],ridge).reshape(np.shape(x)); top=lambda x,y:zc(x,y)+up(x,y)
    ex=None
    if ridge is not None:
        q=(ridge-c0)*[sg,1]; arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; t=np.linspace(0,arc[-1],int(arc[-1]/.0014)+1); q=np.stack([np.interp(t,arc,q[:,i]) for i in (0,1)],1); nn=nrm(np.gradient(q,axis=0))[:,::-1]*[-1,1]; nn*=np.sign((nn*-q).sum(1).mean())      # nn points to the middle of the key
        ex=np.concatenate([q+nn*o_ for o_ in (-.0015,-.0009,-.00042,0,.0006,.0013,.0021,.0030)])
    skin('key',o,'satin',.0040,.0007,segs=3,grid=.0045 if ridge is None else .0035,step=.0025 if ridge is None else .0018,extra=ex,crease=50,M=M,bend=lambda V:np.c_[V[:,:2],V[:,2]+top(V[:,0],V[:,1])])
    if ridge is not None:      # exact normals on the face, so the light runs over the fold without blotches
        d=OUT[-1]; R=M[:3,:3]; p=(d['V']-M[:3,3])@R; n=d['N']@R; e=1e-5; x,y=p[:,0],p[:,1]; face=(n[:,2]>.55)&(np.abs(p[:,2]-top(x,y))<2e-5)
        g=np.c_[-(top(x+e,y)-top(x-e,y))/(2*e),-(top(x,y+e)-top(x,y-e))/(2*e),np.ones(len(x))]; d['N']=np.where(face[:,None],nrm(g)@R.T,d['N'])
    if ridge is None: glyph(ic,isz,isz,M@trans(ce[0],ce[1],H+.00068),W)
    else: _patch(ic,isz,M@trans(ce[0],ce[1],0),W,'glyph',lambda x,y:top(x+ce[0],y+ce[1])+.00012,8)
# ---- hub -------------------------------------------------------------------------------------------------------------------------------------------
def hub():
    "plain round cushion: softly domed, one round dish with a clear edge, rounded shoulder"
    pr=spl(A([(.0560,.01745),(.0595,.01710),(.0625,.01640),(.0652,.01510),(.0675,.01300),(.0693,.01010),(.0704,.00660),(.0710,.00250),(.0712,-.0020)]),200); k=(.0560/.072)**2
    def zq(q): q=A(q,float); z=np.where(q<.0560,.01745+.0021*(1-(q/.0560)**2),np.interp(q,pr[:,0],pr[:,1])); RD=.0348; e=.01745+.0021*(1-(RD/.0560)**2); b=e-.0056*(1-(q/RD)**2); t=.00030; return np.where(q<.050,-t*np.logaddexp(-z/t,-b/t),z)   # round bowl with a clear, slightly rounded edge at half the radius of the cushion (client's crop refs/hub_ref.png)
    q=np.r_[.003,.007,.011,np.arange(.0145,.0300,.0030),np.arange(.0312,.0385,.0009),.0405,.0435,.0465,.049,.052,.0555,.0580]; e=spl(pr[60:],12); Q=np.r_[np.c_[q,zq(q)],e[e[:,0]>.0588],[[HR,-.0080],[HR-.001,-.026]]]; n=112; a=np.arange(n+1)/n*2*np.pi; m=len(Q); l=np.r_[Q[0,0],Q[0,0]+np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]
    r=Q[:,0]; c,s=np.cos(a)[:,None],np.sin(a)[:,None]; V=np.stack([r*c,HC[1]+r*s,np.broadcast_to(Q[:,1],(n+1,m))],-1).reshape(-1,3); UV=np.stack([l*c,l*s],-1).reshape(-1,2); i,j=np.meshgrid(np.arange(n),np.arange(m-1),indexing='ij'); F=np.stack([i*m+j,i*m+j+1,(i+1)*m+j+1,(i+1)*m+j],-1).reshape(-1,4)
    F=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]],np.stack([np.full(n,len(V)),np.arange(n)*m,(np.arange(n)+1)*m],1)]); V=np.r_[V,[[0,HC[1],zq(0)]]]; UV=np.r_[UV,[[0,0]]]; add('hub',V,F,'leatherB',W,UV=UV,M=WF,crease=60)
    lathe('hub_back',[(.040,-.066),(.052,-.060),(.0640,-.050),(.0715,-.040),(.0742,-.0310),(.0742,-.0240),(.0690,-.0235)],'satin',M=WF@trans(0,HC[1],0),part=W,seg=72)
def emblem():
    "round cap in the dish of the hub: the chrome ring of the wheel file (31 mm, 17 mm high), in it a cap of deep black lacquer with the game's own mark, painted by the shader (uv 2.55..3.15 = the disc, radius .30)"
    M=WF@trans(0,HC[1],0)
    lathe('hub_ring',[(.0310,.0140),(.0310,.0172),(.0308,.0180),(.0303,.01855),(.0297,.0187),(.0291,.01855),(.0287,.0180),(.0286,.0172)],'chrome',M=M,part=W,seg=112,crease=50)
    r=np.r_[.0287,.027,.024,.020,.015,.010,.005,.00005]; lathe('hub_cap',[(q,.0174+.0011*(1-(q/.0287)**2)) for q in r],'gloss',M=M,part=W,seg=112,crease=60,uvf=lambda P:P[:,:2]/.0287*.30+[2.85,0])
# ---- shift paddles ---------------------------------------------------------------------------------------------------------------------------------
def paddles():
    "shift paddles after the reference crops: a fin behind each spoke: nearly straight inner edge, outer edge swinging in to a pointed tip beside the hub, broad soft grey bevel along the outer edge; nothing shows below the spoke"
    I=spl([(.1178,-.006),(.1160,.012),(.1140,.030),(.1124,.044),(.1112,.056),(.1106,.0640)],120); O=spl([(.1385,-.006),(.1368,.012),(.1334,.028),(.1300,.042),(.1253,.052),(.1193,.0596),(.1112,.0640)],120); n=len(I); q=np.linspace(0,1,n)
    k=np.r_[np.linspace(0,.82,21),np.linspace(.84,.96,6),.972,.984,.993,1]; I,O=[np.stack([np.interp(k,q,e[:,i]) for i in (0,1)],1) for e in (I,O)]; e=O-I; w=np.linalg.norm(e,axis=1); u=e/w[:,None]; bw=np.minimum(.0015,w*.42); z=-.0405+.0042*np.clip((I[:,1]+O[:,1])/2/.062,0,1)**2
    row=lambda d,h:np.c_[I+u*np.asarray(d)[:,None],z+h]; f=w-bw; one=np.ones(len(k)); L=[row(0*one,-.0034),row(0*one,-.0008),row(np.minimum(.0002,w*.1),-.00025),row(np.minimum(.0008,w*.2),-.0000),row(np.maximum(f*.30,np.minimum(.0008,w*.2)),-.0005),row(f*.55,-.0007),row(f*.80,-.0005),row(np.maximum(f-.0003,f*.9),-.0001),row(f,-.0000),row(f+bw*.12,-.00015),row(f+bw*.50,-.0009),row(f+bw*.88,-.0019),row(w,-.0024),row(w-.0004,-.0034)]
    P=np.stack(L,1); MIR=np.diag([-1.,1,1,1])
    for p,M in (('padR',WF),('padL',WF@MIR)):
        s=Surf(P,cv=True); s.outward(P.mean(1,keepdims=True)-[0,0,.004]); s.mesh('paddle','anod',p,M=M,crease=34,matfn=lambda U,V,C:np.where((V>8)&(V<12),MI['turned'],MI['anod']))   # dark metal blade, bright satin silver along the outer edge; t=P[-1]; add('paddle',np.r_[t,[t.mean(0)]],[(j,(j+1)%len(t),len(t)) for j in range(len(t))],'anod',p,M=M)
    zf=lambda y:-.0405+.0042*(y/.062)**2+.0003
    for sg,p,ic in ((1,'padR','plus'),(-1,'padL','minus')): _patch(ic,.0100,WF@trans(sg*.1205,.0390,0),p,'glyph',lambda x,y:zf(y+.0390),4); rbox('pad_arm',(.050,.020,.008),.003,'satin',M=WF@trans(sg*.090,-.012,-.0480),part=p,seg=2)
def column():
    zz=A([-.050,-.052,-.058,-.073,-.12,-.18,-.24,-.30,-.38]); a=A([.036,.0425,.0465,.0490,.051,.052,.053,.053,.053]); b=A([.033,.0385,.0420,.0440,.046,.047,.048,.048,.048])
    P=np.stack([np.c_[sell(p,q,2.7,64)+[0,-.004],np.full(64,z)] for z,p,q in zip(zz,a,b)],1); s=Surf(P,cu=True); s.outward(P.mean(0,keepdims=True)); s.mesh('column','satin',M=WF,crease=45); lathe('col_gap',[(.047,-.066),(.030,-.053)],'rubber',M=WF,seg=40)
    # left: broad flat lever with the light icon, right: shorter lever with a dark switch end
    for sg,ic,yt,yo,x1,ix,iy in ((-1,'lamp',.0480,.0490,.176,.1520,.0350),(1,'rearwin',.0425,.0445,.172,.1440,.0310)):
        x=np.r_[np.linspace(.040,.104,6),np.linspace(.110,x1-.006,12),x1-.006+.006*np.sin(np.linspace(0,np.pi/2,5))[1:]]; k=sm(x,.100,.128); top=np.interp(x,[.040,.100],[.014,.018])*(1-k)+(yt+(yo-yt)*sm(x,.13,.17))*k; bot=np.interp(x,[.040,.100],[.000,.004])*(1-k)+(.0120)*k; en=np.sqrt(np.maximum(1-np.clip((x-(x1-.006))/.006,0,1)**2,.02)); mid=(top+bot)/2; hh=(top-bot)/2*(.55+.45*en); hz=(.0070-.0008*k)*(.35+.65*en); z=-.094+.012*sm(x,.05,.15)
        pr=sell(1,1,3.0,28); P=np.stack([np.broadcast_to(sg*x[:,None],(len(x),28)),mid[:,None]+hh[:,None]*pr[None,:,1],z[:,None]+hz[:,None]*pr[None,:,0]],-1); s=Surf(P,cv=True); s.outward(P.mean(1,keepdims=True)); s.mesh('stalk','satin',M=WF,crease=60)
        glyph(ic,.0092,.0092,WF@trans(sg*ix,iy,float(np.interp(ix,x,z+hz))+.0004))
