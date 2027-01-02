"""Instrument cluster after images 6 and 5: the leather hood is the front of the dash top (dash_top.py): its nose rolls from the pressed seam over the edge in to the opening and runs down beside the unit as two feet.
One closed sweep round the opening: seam or foot edge -> nose -> dark funnel -> panel. One continuous glossy panel, two fine open silver arcs, slim needles on dark hubs."""
import dash_top as _dt
globals().update({k:v for k,v in vars(_dt).items() if not k.startswith('__')})
PM=ATLAS['panel']; ND=PM['needle']
def build(): cowl(); panel(); arcs(); needles()
# --- outlines in the cluster frame
def _outer():
    "closed outline of the hood front: seam 1 over the top, the feet, the lower edge with the arch over the column; ccw"
    x=np.linspace(XL1,XL0,260); S=xf(CIv,np.stack([x,TOP(x,ZE(x)),ZE(x)],1)); r=FOOT(1); l=FOOT(-1)[::-1]; a=A(_dt._ha0); lo=np.r_[[(l[0,0],l[0,1])],a*[-1,1]+[XF,0],(a*[1,1]+[XF,0])[::-1][1:],[(r[-1,0],r[-1,1])]]
    return np.concatenate([S[:,:2],l[::-1],lo[1:-1],r[::-1]]),(S[:,0],S[:,2],x)
FIN=[(0,.0830),(.040,.0815),(.076,.0765),(.097,.0700),(.117,.0600),(.135,.0475),(.1510,.0335),(.1620,.0205),(.1660,.0085),(.1632,-.0050),(.1573,-.0220),(.1507,-.0405),(.1448,-.0570),(.1410,-.0645),(.1335,-.0688),(.1200,-.0694),(.060,-.0694),(0,-.0694)]
def cowl():
    "dark housing under the leather lip: two flat cheeks beside the unit that start at the carbon band and fall back into the funnel; above, the funnel begins hidden under the lip"
    O,(sx,sz,wx)=_outer(); n=236; hw=A(FIN); hin=_soft(cspl(np.r_[hw,(hw*[-1,1])[::-1][1:-1]],1200),4); hin=hin+[XF*.4,0]                       # front edge of the funnel, traced in image 6
    f1,f2=FOOT(1),FOOT(-1); f1,f2=f1[f1[:,1]<-.006],f2[f2[:,1]<-.006]; ld=np.r_[np.linspace(-.578,-.500,20),np.linspace(-.245,-.183,20)]; ls=xf(CIv,TP(np.c_[ld,-ZE(ld)])); ls=ls[:,:2]+[0,-.0095]      # underside of the leather lip: the frame ends hidden behind it
    out=np.r_[f1,[(.080+XF,-.1032),(-.080+XF,-.1032)],f2[::-1],ls]; out=ccw(rs(out,.0025,True)); out=_soft(out,20)
    w=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[ccw(hin),ccw(hin)[:1]],axis=0),axis=1))]; I=np.stack([np.interp(np.linspace(0,w[-1],n,endpoint=False),w,np.r_[ccw(hin),ccw(hin)[:1]][:,j]) for j in (0,1)],1); N=nrm(_soft(nout(I),4))
    up=smooth(I[:,1],.004,.044)[:,None]; lo=(1-smooth(I[:,1],-.066,-.040))[:,None]; far_=_ray(I,N,out); far_=np.where(np.linalg.norm(far_-I,axis=1)[:,None]>.034,I+N*.034,far_); base=_soft(far_*(1-up)+(I+N*.0060)*up,10); y=base[:,1]; e=nrm(_soft(nout(base),6)); order=np.argsort(sx); zs=np.interp(base[:,0],sx[order],sz[order])[:,None]
    zf_=np.clip((ZN+zf(CF[0,3]+base[:,0])-(CF[1,3]+y*.978-YL)*TA-CF[2,3])*.978-.0050,.018,.040)[:,None]                                     # face of the band beside the foot
    u2=smooth(y,-.026,-.002)[:,None]; zf_=zf_*(1-u2)+np.minimum(zf_,zs-.0125)*u2; pe=ccw(panel_edge()); P=_ray(I,-N,pe); far=np.linalg.norm(P-I,axis=1)>.045; near=pe[np.argmin(np.linalg.norm(I[:,None]-pe[None],axis=2),1)]; P=np.where(far[:,None],near,P); P=_soft(P,3); ins=inpoly(pe,I); I=np.where(ins[:,None],near+nout(P)*.002,I); zu=np.minimum(zs-.0135,.024)
    R=lambda d,zz_f,d_u,z_u:np.c_[base-e*(d*(1-up)+d_u*up),(zz_f)*(1-up)+z_u*up]
    rows=[R(-.0012,zf_-.014,.0020,zu-.004),R(-.0002,zf_-.0016,.0030,zu-.002),R(.0008,zf_+.0006,.0040,zu-.001),R(.0026,zf_+.0014,.0050,zu)]
    e0=rows[-1]; e1=np.c_[I,(zf_-.0135)*(1-up)+(zu-.004)*up]; e2=np.c_[I+(P-I)*.22,(zf_-.0225)*(1-up)*(1-lo)+(zf_-.020)*(1-up)*lo+(zu-.012)*up]; mid=[e0+(e1-e0)*k for k in (.25,.5,.75)]; G=bz2(mid[-1],e1,e2,6); rows+=mid+[G[:,i] for i in range(6)]
    e3=np.c_[P+N*.0003,np.full(n,.0004)]; rows+=[e2+(e3-e2)*k for k in np.linspace(0,1,7)[1:]]; e4=e3.copy(); e4[:,2]=-.0016; rows.append(e4); Q=np.stack(rows[::-1],1); nq=Q.shape[1]
    sf=Surf(Q,cu=True); sf.sg=1
    if sf.normals()[:,nq-7,2].mean()<0: sf.sg=-1
    sf.mesh('cowl','leatherB',M=CF,matfn=lambda U,V,C:np.where(V<nq-11,MI['satin'],MI['leatherB']),snap=(.1,0),crease=50)
    a=A(_dt._ha0); a=np.r_[a+[.004+XF,-.0020],[[0,-.0946]],(a*[-1,1]+[-.004+XF,-.0020])[::-1],[[-.1225+XF,-.1040],[.1225+XF,-.1040]]]; plate('arch',ccw(a),'rubber',.002,bevel=.0002,segs=1,M=CF@trans(0,0,.0150),grid=.02,back=False)
def panel_edge(): return _soft(cspl(_sym(_dt._hf),900),20)
def panel():
    "one glossy black plate from edge to edge; fixed drawing and live read-outs are painted on it by the shader (uv runs on outside the drawing; the drawing moves with the dial centres DY)"
    plate('panel',inset(ccw(_bend(panel_edge(),220)),-.0020),'dial',.0016,bevel=.0002,segs=1,M=CF,grid=.0085,back=False); o=OUT[-1]; x0,y0,w,h=PM['rect']; a,t,mw,mh=PM['mm']; X=o['UV']*1000; o['UV']=np.stack([(x0+(X[:,0]-a)/mw*w)/ATLAS['dials']['size'][0],(y0+(t+DY*1000-PM['spd'][1]-X[:,1])/mh*h)/ATLAS['dials']['size'][1]],1)
def ring(x,y,R,w0,a0,a1,h=1.):
    "raised metal ring round a gauge, a0..a1 degrees clockwise from 12: broad outer bevel that catches the light, narrow inner one that carries the backlight; open rings run out to a point"
    full=a1-a0>359; n=168 if R>.03 else 72; th=np.linspace(a0,a1,n+1) if full else np.r_[a0,a0+np.array([.4,1.2,2.4,4,6]),np.linspace(a0+8.5,a1-8.5,n),a1-np.array([6,4,2.4,1.2,.4]),a1]
    g=np.minimum(th-a0,a1-th); f=np.ones(len(th)) if full else np.maximum(np.sqrt(np.clip(g/14,0,1)),.05); w=w0*f; a=np.radians(th); P=[]
    for k,z in ((.5,0),(.5,.0009),(.46,.00102),(-.18,.00165),(-.30,.00165),(-.47,.00105),(-.5,.0009),(-.5,0)): q=R+k*w; P.append(np.stack([q*np.sin(a),q*np.cos(a),z*h*(.35+.65*f)],1))
    P=np.stack(P,1); s=Surf(P[:-1],cu=True) if full else Surf(P); s.toward((0,0,1.)); s.mesh('arc','chrome',M=CF@trans(x,y,0),crease=14)
def arcs():
    "two large rings, open towards the middle where the horizon runs in, and a small closed one on either side"
    for sg in (-1,1): ring(sg*DX,DY,DR,.0019,*((-54,234) if sg>0 else (126,414))); ring(sg*.1362,DY-.0205,.0181,.0016,0,360,.8)
def needles():
    "the pointers are part of the picture on the face (src/wgsl/cluster.js); only the centres are kept"
    for p,x in (('nSpd',-DX),('nRpm',DX)): PIV[p]=CF@trans(x,DY,.0036)
    for p in ('nFuel','nOil'): PIV[p]=CF@trans(0,DY,0)
def needle(p,M,L=ND['tip']/1000,cap=ND['hub_r']/1000):
    "slim red blade with a ridge, running over the dark hub cap; short black tail. Points at +Y. uv = (x/halfwidth, y/L)"
    PIV[p]=M; bl=lambda ys,hw,t,mat,nm:_blade(ys,hw,t,mat,nm,p,M,L)
    lathe('ncap',[(cap,-.0030),(cap,.0012),(cap*.985,.0018),(cap*.95,.0022),(cap*.90,.0024),(cap*.4,.0025),(0,.0025)],'satin',M=M,part=p,seg=48)
    bl([-.0066,-.0064,0,.0072,.020,.033,L-.0010,L],[.00105,.00110,.00110,.00108,.00090,.00070,.00050,.00025],.0034,'needle','needle'); bl([-.0172,-.0168,-.0120,-.0067],[.0009,.00118,.00122,.00122],.0034,'anod','ntail')
def _blade(ys,hw,z,mat,nm,p,M,L):
    V=[];F=[]; k=len(ys); w=max(hw)
    for a,b in zip(ys,hw):
        z0=z-.0012 if abs(a)>.0072 else .0020
        V+=[(-b,a,z0),(-b,a,z-.0005),(-b*.22,a,z),(b*.22,a,z),(b,a,z-.0005),(b,a,z0)]
    for i in range(k-1):
        for j in range(5): q=i*6+j; F.append((q,q+1,q+7,q+6))
    F+=[(3,2,1,0),(5,4,3,0)]; e=(k-1)*6; F+=[(e,e+1,e+2,e+3),(e,e+3,e+4,e+5)]; V=A(V); add(nm,V,A(F),mat,p,UV=np.stack([V[:,0]/w,V[:,1]/L],1),M=M,crease=20)
