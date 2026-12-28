"""Door mirrors after the reference six images (refs/mir_m1..m6): head with a horn at its upper inner corner, glass recessed in a gloss black frame with a pale rim, carbon cap over the lower shell,
thin light strip with a clear end piece, sculpted arm on a gloss triangle; inside the triangle with the small loudspeaker. Right side is modelled, the left one mirrored.
Head frame HF: +x away from the car, +y up, +z to the driver; outlines measured in image m5 (0.58 mm per picture unit)."""
from kit import *
from dash_core import _ray,_soft,nout,cspl
MIR=np.diag([-1.,1,1,1]); SIDES=((1,None),(-1,MIR)); X='ext'
HC=A([.950,.957,-.560]); HF=frame(HC,(-.50,.02,.87))                 # middle of the glass
GR=rotm((0,1,0),-.030)                                            # the glass is turned a little more to the driver
# Outlines traced in the reference image (1000 px wide) and carried on to the head through the fitted camera (work/fast/mirviews.json, view mir1).
CAM=dict(eye=(-.3735343456913748,1.126,.224),yaw=.5950316950081674,pitch=-.18306725855828193,roll=.051905596162929175,hfov=.5574409108596253,H=766)
def unproj(px,z,F=None):
    "image points -> x,y on the plane z of the (left) head frame"
    q=CAM; ya,pi,ro=q['yaw'],q['pitch'],q['roll']; fw=A([-np.sin(ya)*np.cos(pi),np.sin(pi),-np.cos(ya)*np.cos(pi)]); rt=nrm(np.cross(fw,[0,1.,0])); up=np.cross(rt,fw); r2=rt*np.cos(ro)+up*np.sin(ro); u2=up*np.cos(ro)-rt*np.sin(ro); t=np.tan(q['hfov']/2); px=A(px,float)
    d=fw+r2*(px[:,:1]/500-1)*t+u2*(1-px[:,1:]/(q['H']/2))*t*q['H']/1000; I=np.linalg.inv(MIR@HF if F is None else MIR@HF@F); e=I[:3,:3]@A(q['eye'])+I[:3,3]; d=d@I[:3,:3].T; k=(z-e[2])/d[:,2]; return (e+d*k[:,None])[:,:2]
_gp=[(267,392),(272.7,375),(282,350),(294,329),(309,311.5),(340,296),(390,280.8),(440,267.3),(490,260.8),(536,257.7),(567,258.5),(586,265.4),(596,279),(597.7,296),(596,327),(590,361.5),(578.5,396),(565,434.6),(549.6,461.5),(532,477),(513,484.6),(490,487.7),(459,485),(421,480),(382,473),(340,463.5),(305,456),(286,448),(272.7,432.7),(265.8,415)]
_left=[(528.5,511.5),(497.7,516.5),(467,515.5),(421,511.5),(382,504.5),(340,496.5),(290,482.2),(259,465),(240,449.5),(228.5,427),(223.3,403),(228.8,384.6),(240.3,350),(251.5,325),(268,305),(291,288),(341,271)]                 # bottom, outer end, up to the top: the lip itself is the silhouette
_hp=_left+[(391,256.5),(441,244.5),(490,239),(540,237),(590,237),(640,237),(690,237),(700,239),(703,248),(699,261),(690,268.5),(675,273.5),(655,279.5),(640,285),(621,303),(610,327),(605,350),(601,372),(594,400),(585,430),(575,456),(562,480),(548,498)]    # front of the frame: under the horn it turns down beside the glass
_bp=_left+[(390,252.5),(440,239.3),(490,233.4),(540,230.7),(590,230.4),(640,229.7),(690,229.7),(718,230),(723.3,235),(720.8,248),(715,262.5),(703.5,270.5),(690,275),(675,282.7),(667,296),(665,311.5),(668,338.5),(673,362),(676,386),(668,412),(650,440),(626,468),(598,492),(566,506)]    # body behind it: end of the horn, hollow neck, foot
def ring(pts,k=900,soft=6): return _soft(cspl(pts,k),soft)
ZH,ZB=.0268,-.0040; Z0=.0110; C0=unproj([(437,330)],Z0)[0]
_h,_hb,_g=[p-C0 for p in (unproj(_hp,ZH),unproj(_bp,ZB),unproj(_gp,.0148,GR))]
_h0=[(-.0900,.0745),(-.1130,.0600),(-.1220,.0340),(-.1230,.0060),(-.1190,-.0240),(-.1040,-.0450),(-.0860,-.0610),(-.0640,-.0715),(-.0200,-.0738),(.0400,-.0700),(.0800,-.0600),(.1010,-.0465),(.1120,-.0200),(.1040,.0180),(.0880,.0410),(.0600,.0610),(.0220,.0735),(-.0420,.0780)]
def rays(poly,n=132):
    "same number of points on every outline, on equal rays from a point in the glass; closer together at the horn"
    a=np.linspace(0,2*np.pi,3600,endpoint=False); w=1+5*np.exp(-((np.angle(np.exp(1j*(a-2.93))))/.16)**2)+1.5*np.exp(-((np.angle(np.exp(1j*(a-2.93))))/.5)**2); c=np.r_[0,np.cumsum(w)]; b=np.interp(np.linspace(0,c[-1],n,endpoint=False),c,np.r_[a,2*np.pi]); return _ray(np.zeros((n,2)),np.stack([np.cos(b),np.sin(b)],1),ccw(poly))+C0
G=rays(ring(_g,soft=2),150); ZR,DEP=.0290,.112
SY=lambda x:np.interp(x,[-.150,-.135,-.124,-.112,-.095,-.077,.0,.06,.10],[-.0180,-.0220,-.0330,-.0385,-.0350,-.0275,-.0280,-.0262,-.0205])        # joint between carbon cap and lower shell, dipping at the neck (m4)
def dense(P,k=900): p=np.r_[P,P[:1]]; t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; u=np.linspace(0,t[-1],k,endpoint=False); return np.stack([np.interp(u,t,p[:,i]) for i in (0,1)],1)
HD,HB=rays(ring(_h,soft=2),900),rays(ring(_hb,soft=2),900); H0D=rays(ring(A(_h0)-C0),900); _r=lambda q:np.linalg.norm(q-C0,axis=1)[:,None]; H0D=C0+(H0D-C0)*np.minimum(1,(_r(HB)*.992)/_r(H0D))
from scipy.ndimage import gaussian_filter1d as _gf
_fair=lambda q,s:C0+(q-C0)*(_gf(np.linalg.norm(q-C0,axis=1),s,mode='wrap')/np.linalg.norm(q-C0,axis=1))[:,None]
_a=np.arctan2(HD[:,1]-C0[1],HD[:,0]-C0[0]); _w=np.exp(-(np.angle(np.exp(1j*(_a-2.93)))/.33)**4)[:,None]   # the horn keeps its corner
HB=_fair(HB,14)*(1-_w)+HB*_w; HD=_fair(HD,9)*(1-_w)+HD*_w; H0D=_fair(H0D,26); H=HD[::6]
def split(q,f=1.,n1=74,n2=44):
    "outline as two runs that meet exactly in the split: cap from the outer side over the top to the inner side, then the lower shell"
    k=len(q); up=q[:,1]>SY(q[:,0]); i0=np.flatnonzero(up&~np.roll(up,1))[0]; i1=np.flatnonzero(~up&np.roll(up,1))[0]; r=lambda a,b:q[np.arange(a,b+(k if b<=a else 0)+1)%k]
    def rs_(c,n,g): t=np.linalg.norm(np.diff(c,axis=0),axis=1); d=np.unwrap(np.arctan2(np.diff(c[:,1]),np.diff(c[:,0]))); w=np.r_[0,np.cumsum(t+g*np.r_[0,np.abs(np.diff(d))])]; u=np.linspace(0,w[-1],n+1); return np.stack([np.interp(u,w,c[:,j]) for j in (0,1)],1)
    A1,A2=rs_(r(i0,i1),n1,.010),rs_(r(i1,i0),n2,.010); return A1,A2
def section(u):
    "outline of the shell at depth u (0 rim .. 1 nose): domed, the horn melts into the cap"
    f=lambda t:np.clip(t,0,1)**2*(3-2*np.clip(t,0,1)); k=np.sin(np.pi/2*np.clip(u*DEP/(ZH-ZB),0,1)); q=HD*(1-k)+HB*k; k=f((u-.24)/.58); q=q*(1-k)+H0D*k; r=(1-np.clip(u,0,1)**2.35)**(1/2.1); c=A([-.004+.016*u,float(SY(.012))*u**3]); return c+(q-c)*r
def head():
    n=len(H); at=lambda p,z:np.c_[p,np.full(len(p),z)]
    W=np.linalg.norm(H-G,axis=1)[:,None]; mx=lambda d:G+(H-G)*np.minimum(d/W,.55); lp=lambda d:H+(G-H)*np.minimum(d/W,.35); rim=[at(mx(.0010),.0118),at(mx(.0016),.0165),at(mx(.0040),.0182),at(mx(.0052),.0222),at(lp(.0052),.0262),at(lp(.0040),.0284),at(lp(.0016),.0292),at(H,.0274),at(section(.012)[np.round(np.linspace(0,900,n,endpoint=False)).astype(int)%900]*0+H*.9985,.0250)]
    R=Surf(np.stack(rim,1),cu=True); R.sg=1
    if R.normals()[:,4,2].mean()<0: R.sg=-1
    us=np.r_[.0,.012,.035,.08,.14,.22,.31,.41,.51,.61,.70,.78,.85,.91,.955,.982,.9935,.9985]; D=[split(section(u)) for u in us]; zz=[ZR-.0018-DEP*u for u in us]; up=np.stack([at(a,z) for (a,_),z in zip(D,zz)],1); lo=np.stack([at(b*[1,1]-[0,.0],z) for (_,b),z in zip(D,zz)],1); lo=lo.copy(); e=np.r_[section(.9985).mean(0),zz[-1]-.0003]
    for sg,M in SIDES:
        T=HF if M is None else M@HF; R.mesh('mhouse','gloss',X,M=T,crease=40)
        for q,mt in ((up,'carbon'),(lo,'gloss')):
            s=Surf(q); s.outward(A([0,0,ZR-.05])); s.mesh('mhouse',mt,X,M=T,crease=60); k=len(q); i=np.arange(k-1); f=np.stack([i,i+1,np.full(k-1,k)],1); v=np.r_[q[:,-1],[e]]; nn=np.cross(v[f[9,1]]-v[f[9,0]],e-v[f[9,0]]); add('mhouse',v,f if nn[2]<0 else f[:,::-1],mt,X,M=T)
        for j in (0,-1): tube('mstrip',xf(T,up[j,1:15]),.0010,'rubber',X,seg=5,caps=False)                                                  # fine dark joint between cap and shell
        # light strip along the outer side: from the clear end piece at the rim forward round the nose
        us=np.linspace(.035,.86,44); Q=[]
        for u in us: c=section(u); o=c[c[:,0]>.0]; o=o[np.argsort(o[:,1])]; y=float(SY(o[:,0].max()))-.0046; Q.append([np.interp(y,o[:,1],o[:,0])+.0002,y,ZR-.003-DEP*u])
        Q=A(Q); tube('mstrip',xf(T,Q[9:]),.0011,'satin',X,seg=6); tube('mstrip',xf(T,Q[9:]+[0,-.0042,0]),.0009,'satin',X,seg=6); tube('mlens',xf(T,Q[:9]+[-.0036,-.0002,.0010]),.0045,'brushed',X,seg=10)
        # seam between cap and shell
        # glass: pale frosted edge, silvered middle
        B=T@GR@trans(0,0,.0128); q=inset(ccw(G),.0003); plate('mglass_e',q,'brushed',.0024,[inset(ccw(G),.0072)],bevel=.0004,segs=1,part=X,M=B,grid=.02,back=False); plate('mglass',inset(ccw(G),.0070),'mirror',.0022,bevel=.0002,segs=1,part=X,M=B@trans(0,0,.0001),grid=.016,back=False)
        q=ccw(G); w=np.stack([np.c_[q,np.full(len(q),.0125)],np.c_[inset(q,.004),np.full(len(q),.0060)],np.c_[q*.5,np.full(len(q),.0055)]],1); sw=Surf(w,cu=True).toward((0,0,1.)); sw.mesh('mwell','satin',X,M=T)
def worldz(px,z):
    "image point of m1 -> right hand side of the car, on the plane z"
    q=CAM; ya,pi,ro=q['yaw'],q['pitch'],q['roll']; fw=A([-np.sin(ya)*np.cos(pi),np.sin(pi),-np.cos(ya)*np.cos(pi)]); rt=nrm(np.cross(fw,[0,1.,0])); up=np.cross(rt,fw); r2=rt*np.cos(ro)+up*np.sin(ro); u2=up*np.cos(ro)-rt*np.sin(ro); t=np.tan(q['hfov']/2); d=fw+r2*(px[0]/500-1)*t+u2*(1-px[1]/(q['H']/2))*t*q['H']/1000; e=A(q['eye']); return (e+d*(z-e[2])/d[2])*[-1,1,1]
def arm():
    "from the lower inner corner of the head to the door, measured in m1: flat shelf on top, upright front, folding joint across it"
    c=spl(A([(.925,.9120,-.6180),(.900,.9095,-.6320),(.870,.9100,-.6430),(.835,.9112,-.6425),(.800,.9112,-.6410),(.757,.9095,-.6380),(.716,.9070,-.6320)]),40); t=np.linspace(0,1,40); hy=np.interp(t,[0,.15,.32,.6,1],[.0080,.0200,.0250,.0258,.0290]); hz=np.interp(t,[0,.15,.32,.6,1],[.0100,.0280,.0375,.0375,.0420]); tn=nrm(np.gradient(c,axis=0)); zz=nrm(np.cross(tn,[0,1.,0])); zz=zz*np.sign(zz[:,2:3]); yy=np.cross(tn,zz); yy=yy*np.sign(yy[:,1:2]); q=sell(1,1,5.2,64)
    P=c[:,None]+zz[:,None]*(q[None,:,0,None]*hz[:,None,None])+yy[:,None]*(q[None,:,1,None]*hy[:,None,None]); s=Surf(P,cv=True); s.outward(c[:,None])
    for sg,M in SIDES: s.mesh('marm','gloss',X,M=M,crease=50)
    fz=float((c[:,2]+hz).max())+.0002; J=[worldz(p,fz) for p in ((604,474),(613,469),(640,459),(660,456),(671,453),(680,444),(686,433),(690,425))]; J+=[A([J[-1][0]-.002,.9112+.0258,fz-.006]),A([J[-1][0]-.004,.9112+.0258,fz-.035]),A([J[-1][0]-.006,.9112+.0258,fz-.068])]; J=spl(A(J),40)     # joint where the mirror folds
    for sg,M in SIDES: tube('marm',J if M is None else xf(M,J),.0010,'rubber',X,seg=5,caps=False)
# --- triangle in the corner of the window: outside gloss, inside soft black with the loudspeaker ---------------------------
def pane(px,off):
    "image points of m1 -> (z,y) on the plane of the door window, off metres outwards"
    q=CAM; ya,pi,ro=q['yaw'],q['pitch'],q['roll']; fw=A([-np.sin(ya)*np.cos(pi),np.sin(pi),-np.cos(ya)*np.cos(pi)]); rt=nrm(np.cross(fw,[0,1.,0])); up=np.cross(rt,fw); r2=rt*np.cos(ro)+up*np.sin(ro); u2=up*np.cos(ro)-rt*np.sin(ro); t=np.tan(q['hfov']/2); px=A(px,float); e=A(q['eye'])
    d=fw+r2*(px[:,:1]/500-1)*t+u2*(1-px[:,1:]/(q['H']/2))*t*q['H']/1000; g=.18/.37; k=(.70+off-g*(e[1]-.92)+e[0])/(-d[:,0]+g*d[:,1]); return (e+d*k[:,None])[:,[2,1]]
def even(p,n): p=np.r_[p,p[:1]]; w=np.linalg.norm(np.diff(p,axis=0),axis=1); d=np.unwrap(np.arctan2(np.diff(p[:,1]),np.diff(p[:,0]))); c=np.r_[0,np.cumsum(w+.010*np.r_[0,np.abs(np.diff(d))])]; u=np.linspace(0,c[-1],n,endpoint=False); return np.stack([np.interp(u,c,p[:,i]) for i in (0,1)],1)
_tri=[(721,540),(721,527),(727,490),(735,440),(744,385),(753,330),(760,296),(763.5,286),(770,283),(785,286.5),(800,295),(820,309),(840,327),(860,351),(880,381),(895,411),(906,442),(914,470),(919,495),(921,515),(918,540),(860,556),(790,556)]
_spk=[(770,490),(772,470),(776,440),(781,405),(786,380),(790,366),(797,358.5),(808,356.5),(820,358),(832,363.5),(850,375),(865,393),(880,418),(892,440),(900,460),(903,478),(901,488),(893,494),(870,505),(845,514),(820,518),(800,516),(785,510),(775,502)]
_rib=(((750,246),(737.5,320),(724.5,392),(714.5,460),(711,522)),((756,258),(743.5,330),(731,400),(721.5,462),(715.5,526)))      # the seals between glass and trim
def sail():
    x0=lambda y:side_x(y)-.0095; bend=lambda V:np.stack([x0(V[:,1])-V[:,2]*.9,V[:,1]-V[:,2]*.43,V[:,0]],1); O=even(ring(pane(_tri,-.0095),600,3),84); S=even(ring(pane(_spk,-.0057),600,3),72)
    out=lambda V:np.stack([side_x(V[:,1])+.0065+V[:,2]*.9,V[:,1]+V[:,2]*.43,-V[:,0]],1)
    for sg,M in SIDES:
        for i,r in enumerate(_rib): g=spl(pane(r,-.004),26); g=np.stack([side_x(g[:,1])-.004,g[:,1],g[:,0]],1); tube('sail_rib',g,.0016,'satin' if i else 'rubber',M=M,seg=8)
        plate('sail',O,'satin',.014,[S],bevel=.0042,segs=5,M=M,bend=bend,grid=.014,back=False,crease=60)
        L=[bend(np.c_[inset(ccw(S),d),np.full(len(S),h)]) for d,h in ((-.0002,-.0004),(.0012,-.0020),(.0016,-.0046))]; L=[xf(M,l) for l in L]; loft('sail_lip',L if sg<0 else L,'satin',crease=50)
        dome=lambda V:bend(V+np.c_[np.zeros((len(V),2)),-.0042+.0034*np.clip(1-((V[:,0]+.530)/.100)**2-((V[:,1]-.980)/.052)**2,0,1)]); plate('sail_grille',inset(ccw(S),.0012),'grille',.002,bevel=.0003,segs=1,M=M,bend=dome,grid=.012,back=False)
        q=A([(-.7600,.8700),(-.4800,.8480),(-.4350,.8880),(-.4131,.9418),(-.3860,.9702),(-.3551,1.0069),(-.3273,1.0399),(-.3010,1.0740)])*[-1,1]; plate('sail_out',fillet(q[::-1],[.005,.05,.06,.06,.03,.030,.020,.008],6),'gloss',.006,bevel=.0020,segs=3,part=X,M=M,bend=out,grid=.02)
def build(): head(); arm()
