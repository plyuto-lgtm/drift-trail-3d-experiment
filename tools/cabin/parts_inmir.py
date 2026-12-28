"""Interior mirror after the reference picture (refs/r8/mirror.jpg): wide soft trapezoid in an even matt frame, round neck into a housing that lies along the windscreen and runs under the headliner.
Outlines are traced in the picture and laid flat with a camera fitted so that the outline becomes mirror symmetric (it does, to 0.06 mm rms at 260 mm width): eye (-.1783,1.1705,.1126), yaw -.3805, pitch .1026, roll -.0184, hfov .8745 in the car: half outlines in mm, top middle -> right -> bottom middle.
CEN, AZ, EL: middle of the glass and how far it is turned to the driver and down. src/cockpit.js takes the frame from pivots.mirror, src/post.js and Game.GLASS in src/main.js hold the same numbers."""
from kit import *
import parts_dash as pd
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as _gf
CEN=A([-.020,1.216,-.262]); AZ,EL=np.radians([12.,-7.]); F=frame(CEN,(-np.sin(AZ)*np.cos(EL),np.sin(EL),np.cos(AZ)*np.cos(EL)))
OUTER=[(0,32.38),(21.14,32.26),(42.28,31.90),(63.41,31.31),(84.42,30.44),(103.86,29.11),(114.64,26.26),(120.80,20.83),(125.22,10.28),(129.18,-7.59),(129.00,-18.03),(125.60,-24.54),(119.11,-28.62),(106.09,-30.44),(84.95,-31.15),(63.77,-31.70),(42.53,-32.07),(21.26,-32.29),(0,-32.37)]
GLASS=[(0,27.05),(20.34,26.95),(40.68,26.64),(60.99,26.12),(81.20,25.35),(100.38,24.19),(111.77,22.00),(116.66,18.12),(120.97,8.25),(124.47,-7.65),(124.28,-16.80),(121.50,-21.58),(116.25,-24.38),(102.00,-25.27),(81.65,-25.90),(61.29,-26.41),(40.92,-26.74),(20.49,-26.90),(0,-26.95)]
def ring(h,per=3):
    "closed outline, counter-clockwise seen by the driver, per points between two traced ones"
    h=A(h,float); f=np.r_[h,h[::-1][1:-1]*[-1,1]]; m=len(f); f=np.r_[f,f[:1]]; t=np.r_[0,np.cumsum(np.sqrt(np.linalg.norm(np.diff(f,axis=0),axis=1)))]; u=np.interp(np.arange(m*per)/per,np.arange(m+1),t); return CubicSpline(t,f,bc_type='periodic')(u)[::-1]/1e3
O,G=ring(OUTER),ring(GLASS)
XM=-.0229                                                            # middle of neck and housing
def wsp(x,z,h=0.):
    "point on the inner face of the windscreen above x,z (car), h below it"
    x,z,h=np.broadcast_arrays(A(x,float),A(z,float),A(h,float)); v=(z+1.05)/.85
    for _ in range(6): u=x/(.70-.155*v); v=(z+1.05-u*u*(.20-.10*v)+.014*np.sin(np.pi*v)*.41)/.85
    u=x/(.70-.155*v); return ws(u,v)+h[...,None]*A([0,-.913,.408])
def head():
    n=len(O); at=lambda p,z:np.c_[p,np.full(len(p),z)]; mix=lambda f:G+(O-G)*f
    P=[at(mix(f),z*1e-3) for f,z in ((-.03,-.5),(.02,.7),(.10,2.2),(.25,3.55),(.45,4.25),(.65,4.0),(.82,3.0),(.94,1.4),(1.0,-.7),(.995,-3.0))]
    P+=[at(O*[1-d/130,1-d/32.4],z*1e-3) for d,z in ((4.0,-13.5),(15.0,-21.2),(31.5,-23.0))]
    s=Surf(np.stack(P,1),cu=True); s.outward((0,0,-.009)); s.mesh('mir_shell','satin',M=F,crease=60)
    g0,g1=mix(-.21),mix(.05); i=np.arange(n); j=(i+1)%n                            # flat glass with a ground edge of 1.1 mm: uv.y runs 0..1 over it
    add('mir_glass',np.r_[at(g0,0),at(g1,0),[[0,0,0]]],np.r_[np.stack([i,j,np.full(n,2*n)],1),np.stack([n+i,n+j,j],1),np.stack([n+i,j,i],1)],'mirror',M=F,UV=np.r_[np.zeros((n,2)),np.tile([[0,1.]],(n,1)),[[0,0]]])
    k=14; a=np.arange(k)/k*2*np.pi; c=A([.0012,.0232]); add('mir_dot',np.c_[c+.00112*np.stack([np.cos(a),np.sin(a)],1),np.full(k,.00014)],[(0,i,i+1) for i in range(1,k-1)],'rubber',M=F)
def neck():
    T=A([XM-.0013,1.2700,-.2795]); B=A([XM-.0013,1.2300,-.2835]); z=T-B; L=np.linalg.norm(z); lathe('mir_neck',[(.0135,.0),(.0119,.016),(.0120,L*.80),(.0121,L)],'satin',M=frame(B,z,(0,0,1)),seg=32,crease=60)
Z0,Z1=-.3325,-.222; RS=.88                                               # RS: the passenger's side is a little slimmer
def half_w(z): return np.interp(z,[-.330,-.300,-.280,-.262,-.250,-.222],[.0222,.0218,.0204,.0184,.0172,.0165])
def contact(z): s=np.clip((z-Z0)/.030,0,1); return half_w(z)*(1-(1-s)**2.3)**(1/2.1)
def depth(z): s=np.clip((z-Z0-.004)/.040,0,1); return .0196*(1-(1-s)**2.2)**(1/2.0)
def housing():
    z=Z0+(Z1-Z0)*np.r_[0,.004,.015,.035,.065,.105,.155,.21,.27,.34,.42,.51,.61,.72,.84,1.]; t=np.linspace(0,np.pi,27); n=2.5; c,s=np.cos(t),np.sin(t); cx=np.sign(c)*np.abs(c)**(2/n); cy=s**(2/n); P=[]
    for q in z: a,h=max(contact(q),.0004),max(depth(q),.0002); P.append(wsp(XM+a*np.where(cx>0,cx*RS,cx),q,.0002+h*cy))
    s_=Surf(A(P)).toward((XM,1.0,-.20)); s_.mesh('mir_house','satin',crease=60)
def edge(d,z1=-.226,k=170):
    "outline of the housing on the glass, d outside it: from the headliner down the driver's side, round the nose and up again; even steps"
    z=Z0+(z1-Z0)*np.linspace(0,1,1600)**2.2; a=contact(z); r=np.stack([a,z/.913],1); r=np.r_[r[::-1]*[-1,1],r[1:]*[RS,1]]; t=np.gradient(r,axis=0); t/=np.linalg.norm(t,axis=1)[:,None]; nn=np.stack([t[:,1],-t[:,0]],1); nn=_gf(nn,12,axis=0); p=r-nn*0+nn*(d*np.sign(np.sum(nn*(r-[0,-.29]),1)))[:,None]
    c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; u=np.linspace(0,c[-1],k) if isinstance(k,int) else np.arange(0,c[-1],k); return np.stack([np.interp(u,c,p[:,i]) for i in (0,1)],1)*[1,.913]+[XM,0]
def frit():
    "black band under the edge of the housing and three rows of dots that run out into the clear glass"
    a,b=edge(-.001,k=70),edge(.0019,k=70); V=np.r_[wsp(a[:,0],a[:,1],.0012),wsp(b[:,0],b[:,1],.0010)]; i=np.arange(69); f=np.stack([i,i+1,70+i+1,70+i],1); fn=np.cross(V[f[9,1]]-V[f[9,0]],V[f[9,3]]-V[f[9,0]]); add('mir_frit',V,f if fn[1]<0 else f[:,::-1],'rubber')
    VV=[];FF=[];n=0
    for j,(d,r,k) in enumerate(((.0030,.00086,6),(.0046,.00070,4),(.0061,.00045,4))):
        q=(np.arange(k)+.5)/k*2*np.pi; e=edge(d,k=.0022); e=(e[1:]+e[:-1])/2 if j%2 else e; e=e[:int(len(e)*.66)]           # not on the passenger's side: the housing hides the glass there
        for x,z in e:
            c=np.stack([x+r*np.cos(q),z+r*np.sin(q)*.913],1); VV.append(wsp(c[:,0],c[:,1],.0008)); FF+=[(n,n+a,n+a+1) for a in range(1,k-1)]; n+=k
    V=np.concatenate(VV); f=A(FF); fn=np.cross(V[f[0,1]]-V[f[0,0]],V[f[0,2]]-V[f[0,0]]); add('mir_dots',V,f if fn[1]<0 else f[:,::-1],'rubber')
def chin():
    "the headliner hangs a little lower where the housing runs in under it"
    x0=-.006; w=.088; xs=x0+w*np.sin(np.linspace(-1,1,23)*np.pi/2)
    hy=lambda x:1.293-.047*x*x; P=[]
    for x in xs:
        u=1-min(1,abs(x-x0)/w)**2.6; b=wsp(x,-.2415,.0035)+[0,.001,0]; up=.0060*(1-u)**2; dr=.0105*u; lip=[[x,hy(x)-.0145-dr*.35,-.2408],[x,hy(x)-.0150-dr*.80,-.2378],[x,hy(x)-.0140-dr,-.2325],[x,hy(x)-.0118-dr,-.2240],[x,hy(x)-.0090-dr*.95,-.2100],[x,hy(x)-.0055-dr*.80,-.1880],[x,hy(x)-.0015-dr*.45,-.1600],[x,hy(x)+.0012-dr*.10,-.1330],[x,hy(x)+.0040,-.1180]]
        P.append(spl([b+[0,up*.5,0]]+[[q[0],q[1]+up,q[2]] for q in lip],12))   # at both ends it dives into the headliner
    Surf(A(P)).toward((x0,1.0,.1)).mesh('mir_chin','suede',crease=60)
def build():
    pd.PIV['mirror']=F; head(); neck(); housing(); frit(); chin()
