from kit import *
from parts_cabin import MIR,SIDES
X='ext'
def yc(z): return np.interp(-z,Zs,Ys)
_p=spl([(1.02,.946),(1.35,.9445),(1.7,.926),(2.0,.895),(2.2,.858),(2.35,.805),(2.46,.72),(2.50,.60)],200); Zs,Ys=_p[:,0],_p[:,1]
def hood_y(x,z):
    a=np.abs(x); k=np.clip((-z-1.1)/1.2,0,1); xc=.445-.10*k; d=a-xc; s=np.sqrt(d*d+.0035**2); cr=.0085*np.exp(-s/.045)+.006*(1/(1+np.exp(d/.010)))
    return yc(z)-.042*(a/.66)**2-.030*(a/.66)**4+cr-.004
def build():
    xs=np.unique(np.round(np.r_[np.linspace(-.655,.655,96),-.656,.656,-.657,.657,*[s*(.40+np.linspace(-.05,.05,26)) for s in (-1,1)]],6)); n=len(xs); t=np.r_[0,.002,.004,np.linspace(.012,1,90)]
    zr=lambda x:-1.125+.175*(np.abs(x)/.66)**2.2; Zf=-2.49; P=[]
    for x in xs: z=zr(x)+(Zf-zr(x))*t; P.append(np.stack([np.full(len(t),x),hood_y(x,z),z],1))
    P=A(P); lip=lambda q:q; 
    # rolled lips at rear and side edges
    P[:,0,1]-=.012; P[:,1,1]-=.0030; P[:,2,1]-=.0008; P[0,:,1]-=.012;P[-1,:,1]-=.012;P[1,:,1]-=.0028;P[-2,:,1]-=.0028;P[2,:,1]-=.0006;P[-3,:,1]-=.0006
    Surf(P).toward((0,3,-1.7)).mesh('bonnet','paint',X)
    # wings
    w=A([0,.0012,.003,.010,.022,.040,.062,.088,.114,.138,.158,.174,.186,.194,.198,.200]); dy=A([-.012,-.003,-.0008,0,.0012,.0030,.0040,.0010,-.008,-.024,-.048,-.082,-.126,-.18,-.25,-.40]); z=np.linspace(-1.00,-2.47,80); P=[]
    for zz in z: k=np.interp(-zz,[1.0,1.9,2.3,2.47],[1,1,.95,.80]); P.append(np.stack([.6612+w*k*1.18,hood_y(.655,np.full(16,zz))-.0+dy*(1+0*zz),np.full(16,zz)],1))
    W=Surf(A(P)).toward((0,3,-1.7))
    for sg,M in SIDES: W.mesh('wing','paint',X,M=M)
    # cowl with intake slats, seal
    us=np.linspace(-.992,.992,74); P=[]
    for u in us: a=ws(u,-.012); P.append(np.stack([a+[0,-.045,.012],a+[0,-.004,.0105],a+[0,.004,.009],a+[0,.0065,.003],a+[0,.0065,-.006],a+[0,-.004,-.016],a+[0,-.010,-.040],a+[0,-.012,-.075],a+[0,-.030,-.100],a+[0,-.06,-.12]]))
    Surf(A(P)).toward((0,3,-1.0)).mesh('cowl','satin',X); P=A(P)
    for i in range(8,66): p=P[i,5:8]; tube('cowl_rib',p+[0,.0022,0],.0016,'satin',X,seg=6,caps=False)
    tube('cowl_seal',[ws(u,.004)+[0,.006,-.001] for u in us],.0038,'rubber',X,seg=10)
    # dark engine bay under the bonnet gap
    u=np.linspace(-.93,.93,24); r=np.stack([ws(a,-.012) for a in u]); r2=r+[0,-.045,-.110]; r3=np.stack([np.clip(r[:,0],-.86,.86),0*u+.845,0*u-1.30],1); r4=np.stack([np.clip(r[:,0],-.86,.86),0*u+.70,0*u-2.42],1)
    Surf(np.stack([r2,r2*.4+r3*.6+[0,-.01,0],r3,r3*.5+r4*.5,r4],1)).toward((0,3,-1.7)).mesh('bay','rubber',X)
    x=np.linspace(-.65,.65,40); zb=-1.125+.175*(np.abs(x)/.66)**2.2-.050; Surf(np.stack([np.stack([x,hood_y(x,zb)-.004-.16*k,zb+.012*k],1) for k in np.linspace(0,1,4)],1)).toward((0,.9,1)).mesh('bay','rubber',X)
    # door belt outside + mirrors
    zz=np.linspace(-.86,.50,40)
    for sg,M in SIDES:
        T=np.eye(4) if sg>0 else MIR
        P=[np.stack([A([.708,.720,.730,.752,.80,.85,.895,.905]),A([.918,.9200,.9130,.8960,.8640,.8340,.790,.68]),np.full(8,q)],1) for q in zz]; Surf(A(P)).toward((3,3,0)).mesh('belt_out','paint',X,M=M); tube('belt_seal',[(.7055,.921,q) for q in zz],.0042,'rubber',X,M=M,seg=8)
    import parts_mirror; parts_mirror.build()
