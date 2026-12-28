"""The short loop, 14 km, made from the maps of release b19 (git tag b19): the first 3.4 km as they were (shaded slope, snow pass), then a new road found by way.cpp and rounded
by smooth.py (high bowl, hairpins, green valley in the shade of the mountain, valley floor), the last 2.6 km as they were with a long straight into the sun.
Landscapes after the table ZONES in src/regions.js. Writes everything in assets/geo. usage: loop.py   (WAY=1: look for the way again)"""
import numpy as np,re,base64,subprocess,io,os
from PIL import Image
from scipy.ndimage import gaussian_filter as gf,zoom,map_coordinates
from scipy.spatial import cKDTree
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));OUT=R+'/assets/geo/';D='/tmp/loop/';L=8192.;n=2048;os.makedirs(D,exist_ok=True)
git=lambda f:subprocess.run(['git','-C',R,'show','b19:assets/geo/'+f],capture_output=True,check=True).stdout
im=lambda f:np.asarray(Image.open(io.BytesIO(git(f))).convert('RGB')); W=lambda v:np.mod(v+L/2,L)-L/2
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def pn(k,seed,oct=3):
    rg=np.random.default_rng(seed);o=np.zeros((n,n));am=1;t=0
    for j in range(oct): kk=k*2**j;o+=am*zoom(rg.standard_normal((kk,kk)),n/kk,order=1 if kk>200 else 3,mode='grid-wrap',grid_mode=True);t+=am;am*=.55
    return o/t
src=git('route.js').decode();g=lambda k,t,m:np.frombuffer(base64.b64decode(re.search(k+r'="([^"]+)"',src).group(1)),t).reshape(-1,m).astype(float)
F,I=g('F',np.float32,7),g('I',np.int16,11);N=len(F);LEN=float(re.search(r'LEN=([0-9.]+)',src).group(1));ds=LEN/N
A=im('height.webp').astype(np.float32);H=(-20+(A[...,0]*256+A[...,1])*1740/65535).astype(np.float64);S=im('strip.webp').astype(np.float64);strip=(-128+(S[...,0]*256+S[...,1])*256/65535).T   # samples x 95
MA,MB,RM=[im(f).astype(float) for f in('maskA.jpg','maskB.jpg','roadmap.webp')]
from scipy.ndimage import gaussian_filter1d as g1,maximum_filter1d as M1,minimum_filter1d as m1
q_=(np.arange(n)+.5)*4;X,Z=np.meshgrid(q_,q_);T=np.c_[X.ravel(),Z.ravel()];near=lambda Q,r:cKDTree(np.mod(Q,L),boxsize=L).query(T,distance_upper_bound=r,workers=2)
SM=lambda A,x,z:map_coordinates(A,[np.mod(z/4-.5,n),np.mod(x/4-.5,n)],order=1,mode='grid-wrap');H=np.array(H)
# ---- the loop: out over the shaded slope and the snow pass as before, then a new road through the high bowl, down the hairpins and along the green valley, back in at 27.36 km
LV,JN=int(3420/ds),int(27358/ds)
def heal(A,mask,it=700): # the bed of a road that is gone: filled from both sides
    A=A.copy();z,x=np.nonzero(mask);v=gf(A,4,mode='wrap')[z,x]
    for _ in range(it): A[z,x]=v;v=(A[(z-1)%n,x]+A[(z+1)%n,x]+A[z,(x-1)%n]+A[z,(x+1)%n])/4
    A[z,x]=v;return A
gone=near(F[LV+25:JN-25,:2],60.)[0].reshape(n,n);keep=near(np.r_[F[:LV,:2],F[JN:,:2]],400.)[0].reshape(n,n);bed=(gone<19)&~(keep<26);H=heal(H,bed);MA,MB=[np.dstack([heal(M[...,c],(gone<24)&~(keep<30),250) for c in range(3)]) for M in(MA,MB)]
# way.cpp: the lie of the new road
WAY=D+'way.txt'
if not os.path.exists(WAY) or os.environ.get('WAY'):
    subprocess.run(f'g++ -O3 -march=native -ffast-math -w -o {D}way {R}/tools/geo/way.cpp',shell=True,check=True);gf(H,3.2,mode='wrap').astype(np.float32).tofile(D+'wh.f32');np.minimum(np.where(np.isfinite(keep),keep,400),400).astype(np.float32).tofile(D+'wd.f32')
    e=lambda i:' '.join('%f'%v for v in(F[i,0]%L,F[i,1]%L,F[i,3]));subprocess.run(f'{D}way {D}wh.f32 {D}wd.f32 {e(LV)} {e(JN)} {WAY}',shell=True,check=True)
wy=np.loadtxt(WAY)[:,:2];u=lambda P:np.cumsum(np.r_[P[:1],W(np.diff(P,axis=0))],0)
wy=np.r_[F[LV:LV+1,:2],wy[2:-2],F[JN:JN+1,:2]];wy[0]+=np.round((wy[1]-wy[0])/L)*L;wy=np.r_[wy[:-1],[wy[-2]+W(wy[-1]-wy[-2])]]
l=np.r_[0,np.cumsum(np.hypot(*np.diff(wy,axis=0).T))];m=int(round(l[-1]/ds));wy=np.c_[np.interp(np.arange(m)*l[-1]/m,l,wy[:,0]),np.interp(np.arange(m)*l[-1]/m,l,wy[:,1])]
O=u(np.r_[F[:LV,:2],np.mod(wy,L),F[JN:,:2]]);NO=len(O);assert np.hypot(*(O[-1]-O[0]))<10,O[-1]-O[0]
new=np.zeros(NO,bool);new[LV:LV+m]=True
# the long straight, into the sun: from 1330 m to 60 m before the start
sa,sb=NO-int(1330/ds),NO-int(60/ds);a,b=O[sa].copy(),O[sb].copy();ch=np.hypot(*(b-a));uu=(b-a)/ch;nv=np.array([-uu[1],uu[0]]);t=(O[sa:sb]-a)@uu;la=(O[sa:sb]-a)@nv;ws=1-sst(0,240,t)*sst(0,240,ch-t);O[sa:sb]=a+t[:,None]*uu+(la*ws)[:,None]*nv;stre=np.zeros(NO,bool);stre[sa:sb]=True;print('straight %.0f m, %.1f deg from the sun'%(ch,np.degrees(np.arctan2(uu[0],-uu[1])-np.arctan2(.2054,.9661))))
# smooth.py on the new part: rounds it, lets it swing, slides it sideways to where little must be dug
src2=open(os.path.dirname(os.path.abspath(__file__))+'/smooth.py').read();ns={'__name__':'x'};code=src2[src2.index('def ext('):src2.index("rng=np.random")]+src2[src2.index('def band('):src2.index("O,ds=resample")];ns.update(np=np,L=L,SH=np.zeros(2),gaussian_filter=gf,gaussian_filter1d=g1,maximum_filter1d=M1);exec('import scipy.sparse as sp, scipy.sparse.linalg as sl\n'+code,ns);ext,curv,solve,profile,right,wiggle=[ns[k] for k in('ext','curv','solve','profile','right','wiggle')]
HB=gf(H,2.2,mode='wrap');GX=(np.roll(HB,-1,1)-np.roll(HB,1,1))/8;GZ=(np.roll(HB,-1,0)-np.roll(HB,1,0))/8;C=lambda a,s:g1(a,s,axis=0,mode='wrap')
nw=C(new.astype(float),14)*new;nw=np.where(new,np.minimum(1,nw*1.02),0.);nw*=sst(0,70,np.minimum(np.abs(np.arange(NO)-LV),np.abs(np.arange(NO)-LV-m))*ds);O1=solve(O,np.where(new,1.,60.),ds,5.);O1[~new]=O[~new];O=O1;NR=right(O);off=np.zeros(NO);wa=np.ones(NO);wg0=C(wiggle(NO,NO*ds),6)*nw*.8;p=O.copy()
for it in range(70):
    k=curv(p,ds,3);r=right(p);turn=np.abs(C(k*ds,24))*60;kmax=C(np.where(M1(turn,50,mode='wrap')>1.9,1/17.,1/38.),12);gm=C(np.where(kmax>1/28.,.060,.092),16)
    wg=C(wg0*min(1,it/12)*np.where(C(turn,40)>1.1,.2,1),10);p0=p-r*wg[:,None];h=SM(HB,p0[:,0],p0[:,1]);y=profile(h,ds,np.where(new,1.,30.),gm,40);gr=SM(GX,p0[:,0],p0[:,1])*r[:,0]+SM(GZ,p0[:,0],p0[:,1])*r[:,1]
    off=np.clip(C(off+np.clip(np.clip(y+.6-h,-30,30)*gr/(gr*gr+.03),-10,10)*(.4 if it<32 else .15 if it<46 else 0.)*(r*NR).sum(1)*nw,3),-45,45)*nw;over=M1(np.abs(k)/kmax,14,mode='wrap');wa=np.clip(np.where(over>1,wa/over**1.5,wa*1.05),.0004,1)
    q=O+NR*(off+wg)[:,None];p=solve(q,np.where(new,C(wa,6),200.),ds,14.);p[~new]=O[~new]
# bends tighter than 16 m: the tip is drawn back between its legs until it is wide enough
for it in range(6000):
    k=np.abs(curv(p,ds,3))*new;hot=k>1/16.5
    if not hot.any(): break
    w=C(M1(np.clip((k-1/18.)*60,0,1),15,mode='wrap'),7)[:,None]*new[:,None];p=p+.45*w*(np.roll(p,-1,0)-2*p+np.roll(p,1,0))*(np.abs(np.roll(p,-1,0)-p).max(1)<50)[:,None]
    if it%40==39: # keep the points evenly spread
        a_,b_=LV-1,LV+m;q=p[a_:b_+1];l=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))];t=np.linspace(0,l[-1],len(q));p[a_:b_+1]=np.c_[np.interp(t,l,q[:,0]),np.interp(t,l,q[:,1])]
print('drawn back in',it,'steps')
# even steps
def even(p,i0,i1):
    s=p[i0:i1+1];l=np.r_[0,np.cumsum(np.hypot(*np.diff(s,axis=0).T))];k=int(round(l[-1]/ds));t=np.arange(k)*l[-1]/k;return np.c_[np.interp(t,l,s[:,0]),np.interp(t,l,s[:,1])],k
PA,ka=even(p,LV-1,LV+m);PB,kb=even(p,sa,sb);P=np.r_[p[:LV-1],PA,p[LV+m:sa],PB,p[sb:]];N2=len(P);LEN2=N2*ds;i0=LV-1;k=ka
new=np.zeros(N2,bool);new[i0:i0+ka]=True;s1=i0+ka+(sa-LV-m);stre=np.zeros(N2,bool);stre[s1:s1+kb]=True;src_=np.r_[np.arange(LV-1),np.full(ka,-1),np.arange(JN,JN+(sa-LV-m)),np.full(kb,-1),np.arange(N-(NO-sb),N)];old=src_>=0;print('loop %.0f m, new road %.0f m, straight %.0f m'%(LEN2,ka*ds,kb*ds));assert len(src_)==N2
r=right(P);kv=C(curv(P,ds,3),1.5);e=np.roll(P,-1,0)-np.roll(P,1,0);e=np.where(np.abs(e)>50,0,e);yaw=np.unwrap(np.arctan2(-e[:,0],-e[:,1]));i=np.arange(200,LV-200);sg=np.sign((kv[i]*F[i,4]).sum());kv*=sg;print('curvature sign',sg)
turn=np.abs(C(kv,18))*72;hp=np.clip((M1(np.abs(C(kv,14)),24,mode='wrap')-1/34.)/(1/24.-1/34.),0,1);hp=C(hp,8);HS=gf(H,.6,mode='wrap')
hc=np.mean([SM(H,P[:,0]+r[:,0]*d,P[:,1]+r[:,1]*d) for d in(-3,0,3)],0)-.5;yo=np.where(old,F[np.maximum(src_,0),2],0);tgt=np.where(old,yo,C(hc,3));bump=np.zeros(N2);t=np.arange(kb)/kb;bump[s1:s1+kb]=1.0*np.sin(t*2*np.pi*3.5)*sst(0,.12,t)*sst(0,.12,1-t)
y=profile(tgt,ds,np.where(old,40.,np.where(stre,.03,.5)),np.where(old,.2,.094-.032*hp),220)+bump;mixw=C(C(old.astype(float),6)*old,1);far=np.zeros(N2,bool);ob=m1(old.astype(int),61,mode='wrap')>0;y=np.where(ob,yo,y);y=np.where(m1(old.astype(int),101,mode='wrap')>0,yo,C(y,3))
g=C((np.roll(y,-1)-np.roll(y,1))/(2*ds),1);bank=-.06*np.tanh(C(kv*sg,9)*75);bank*=1-.35*hp;b0=np.where(old,F[np.maximum(src_,0),6],bank);i=np.flatnonzero(ob);sb_=np.sign((bank[i]*F[src_[i],6]).sum());bank=np.where(ob,b0,bank*sb_);bank=np.where(m1(ob.astype(int),41,mode='wrap')>0,b0,C(bank,6));print('bank sign',sb_,'grade max',np.abs(g).max().round(3),'in new p50/p95',np.percentile(np.abs(g[new]),[50,95]).round(3),'cut',np.percentile((y-hc)[new],[1,5,50,95,99]).round(1),'min radius',(1/np.abs(kv[new]).max()).round(1))
w0=3.6+.12*C(np.random.default_rng(3).standard_normal(N2),60)*12;ins=np.clip((np.abs(kv)-1/70.)/(1/25.-1/70.),0,1);ins=C(ins,6);ks=C(kv,6)*sg;w_=[C(w0+ins*np.where(ks>0,1.5,.9),5),C(w0+ins*np.where(ks<0,1.5,.9),5)]
offs=np.arange(-47,48)*1.5;st2=np.stack([SM(HS,P[:,0]+r[:,0]*d,P[:,1]+r[:,1]*d) for d in offs],1)-y[:,None];st2=C(st2,1.2);so=np.repeat(strip,2,0)[np.maximum(src_,0)];bl=C(ob.astype(float),12)[:,None]*(old[:,None]);st2=np.where(ob[:,None],so*bl+st2*(1-bl),st2);at=lambda x:st2[:,int(round(x/1.5))+47]
tr=cKDTree(np.mod(P,L),boxsize=L);nr=np.full((N2,2),200.)
for i in range(N2):
    c=np.asarray(tr.query_ball_point(np.mod(P[i],L),110.));dd=np.abs(c-i);dd=np.minimum(dd,N2-dd);c=c[dd*ds>90]
    if len(c):
        v=W(P[c]-P[i]);lt=v@r[i];d=np.hypot(*v.T)
        for sd in(0,1):
            q=(lt>0)==(sd==1)
            if q.any(): nr[i,sd]=d[q].min()
vn=lambda q,seed:(lambda a:np.interp(np.arange(N2)/N2*q,np.arange(q+1),np.r_[a,a[0]]))(np.random.default_rng(seed).uniform(0,1,q));In=np.zeros((N2,11));ty=[]
for sd,sg2 in((0,-1),(1,1)):
    wd=w_[sd];N10=C((at(sg2*9)+at(sg2*10.5)+at(sg2*12))/3,4);up=N10+sg2*wd*np.tan(bank);Ty=np.where(C(up,5)>1.5,2,np.where(C(up,5)<-.9,1,0));Ty=np.where((Ty==1)&(C(up,5)>-1.7)&(np.sin(np.arange(N2)*ds/210.)>-.2),0,Ty)
    def clean(T_,q):
        T_=T_.copy();idx=np.r_[np.flatnonzero(np.r_[True,T_[1:]!=T_[:-1]]),N2]
        for a_,b_ in zip(idx[:-1],idx[1:]):
            if b_-a_<q and a_>0: T_[a_:b_]=T_[a_-1]
        return T_
    Ty=clean(clean(Ty,8),18);Ty=np.where(stre&(C(up,5)>-3.),0,Ty);bb=C(np.where(Ty==2,wd+2.65,np.where(Ty==1,wd+.95,np.minimum(wd+4.6,9.))),2);cs=C(1.25+1.9*np.clip(vn(int(N2*ds/140),5+sd)*.75+vn(int(N2*ds/45),9+sd)*.45-.1,0,1),3);insd=np.where(sg2*kv*sg<0,np.abs(kv),0)
    ex=np.minimum(np.minimum(58.,.80/np.maximum(M1(insd,7,mode='wrap'),1e-4)),nr[:,sd]*.5);ex=np.maximum(C(m1(ex,17,mode='wrap'),6),11.);io=I[np.maximum(src_,0)]
    for c,v,sc in((sd,wd,1000),(2+sd,bb,1000),(4+sd,np.clip(N10,-15,15),1000),(6+sd,cs,1000),(8+sd,ex,100)): f_=C(ob.astype(float),8)*old;In[:,c]=np.where(old,io[:,c]*f_+v*sc*(1-f_),v*sc)
    In[:,8+sd]=np.minimum(In[:,8+sd],np.maximum(nr[:,sd]*50,1100));tq=(io[:,10].astype(int)>>2 if sd else io[:,10].astype(int)&3);ty.append(np.where(ob,tq,Ty))
In[:,10]=ty[0]+4*ty[1];I2=In;F2=np.c_[np.mod(P,L),y,yaw,kv,g,bank]
for c in(3,4,5): v=F[np.maximum(src_,0),c]; F2[:,c]=np.where(ob,v+(2*np.pi*np.round((F2[:,c]-v)/2/np.pi) if c==3 else 0),F2[:,c])
n1,n2,n3=pn(60,11),pn(200,12),pn(16,13)
def conform(H,F,I,idx,lim,all_):
    dd,ii=near(all_[:,:2],140.);m=np.isfinite(dd);on=np.zeros(len(all_),bool);on[idx]=True;m&=on[np.where(m,ii,0)];i=ii[m];dx,dz=W(T[m,0]-F[i,0]),W(T[m,1]-F[i,1]);yaw=F[i,3];d=dx*np.cos(yaw)-dz*np.sin(yaw);sg=np.sign(d);r=(d>0).astype(int);a=np.maximum(np.abs(d),np.where(dd[m]>np.abs(d)+6,dd[m],0));g=lambda k:I[i,k+r]*.001
    w,Nn,cs=g(0),g(4),g(6);tb=np.tan(F[i,6]);cr=.013*(1-np.minimum(1,np.abs(F[i,6])/.045));sp=lambda x:.5*(x+np.sqrt(x*x+.09));e=np.minimum(a,w);y=-sg*e*tb-cr*(np.sqrt(e*e+.25)-.5);s0=np.clip(-sg*tb,-.05,.02)-.025;b=a-w;sh=y+s0*np.maximum(b,0);yr=F[i,2];nat=H.ravel()[m]-yr
    cut=sh+.1*np.maximum(0,b-1.3)+cs*sp(b-5.5)-.9*(b<6);fill=sh-.72*sp(b+.4)-.5;c=np.where(b<1.3,sh-1.1,np.minimum(np.maximum(nat,fill),cut));bl=np.clip((a-45)/25,0,1);o=H.copy().ravel();o[m]=yr+c*(1-bl)+nat*bl;return o.reshape(n,n)
H=conform(H,F2,I2,np.flatnonzero(~old),70,F2)
# distances for the masks: a across the road, cover: how much room the detailed corridor has
dd,ii=near(F2[:,:2],140.);m_=np.isfinite(dd);i=ii[m_];d=W(T[m_,0]-F2[i,0])*np.cos(F2[i,3])-W(T[m_,1]-F2[i,1])*np.sin(F2[i,3]);a_=np.maximum(np.abs(d),np.where(dd[m_]>np.abs(d)+6,dd[m_],0));DA=np.full(n*n,1e3);DA[m_]=a_;CV=np.zeros(n*n);CV[m_]=np.clip(I2[i,8+(d>0)]*.01-a_,0,60);DA,CV=DA.reshape(n,n),CV.reshape(n,n)
ds_=near(F2[stre][:,:2],620.)[0].reshape(n,n);dS=np.where(np.isfinite(ds_),ds_,1e4)
# ---- landscapes along the road (table ZONES in src/regions.js): every cell belongs to the stretch it is nearest to, borders are ragged and soft
import ast
ZN=ast.literal_eval(re.search(r'ZONES = (\[.*?\]);',open(R+'/src/regions.js').read(),re.S).group(1));KD=['moor','stone','snow','meadow','spruce','gold','birch','dead','snowwood','green']
dr,ir=near(F2[:,:2],1000.);ok=np.isfinite(dr);dR=np.where(ok,dr,1e4).reshape(n,n);sR=((np.where(ok,ir,0)*ds).reshape(n,n)+(110*n1+90*n3)*sst(30,300,dR)+45*n2*sst(30,160,dR))%LEN2
lab=np.full((n,n),-1);
for a_,b_,k_ in ZN:
    if k_ in KD: lab[(sR>=a_)&(sR<b_)&(dR<990)]=KD.index(k_)
fall=1-sst(300,820,dR+110*n3+60*n1);W_={k_:gf((lab==j).astype(np.float32),9,mode='wrap')*fall for j,k_ in enumerate(KD)}
print({k_:round(float((v>.5).sum()*16/1e6),2) for k_,v in W_.items()},'km2')
moor=W_['moor']+W_['stone']+W_['green']+.75*W_['snow'];cra=W_['moor']+1.5*W_['stone']+.7*W_['snow']+.10*W_['green']
rg=np.random.default_rng(77);cr=np.zeros((n,n));cand=np.argwhere((moor>.6)&(dR>78)&(dR<560));sel=[];rg.shuffle(cand);dens=pn(34,21)*1.1+.35*n2;from collections import defaultdict;grid=defaultdict(list)
for z_,x_ in cand:
    if rg.random()>(sst(-.1,.95,dens[z_,x_])**1.6+.015)*cra[z_,x_]*.12: continue
    r_=5.5*(1-rg.random())**-.62;r_=min(r_,46.);cz,cx=z_//16,x_//16
    if all((W(np.array([x_-p[1],z_-p[0]])*4.)**2).sum()>(.62*(r_+p[2]))**2 for j in(-1,0,1) for i_ in(-1,0,1) for p in grid[(cz+j)%128,(cx+i_)%128]): sel.append((z_,x_,r_));grid[cz,cx].append(sel[-1])
for z_,x_,r_ in sel: # crags: steep on one side, running out into the slope on the other
    h=min(r_*rg.uniform(.30,.70),15.);an=rg.normal(.9,.45);R_=int(r_*1.6/4)+2;zz,xx=np.mgrid[-R_:R_+1,-R_:R_+1]*4.;ca,sa=np.cos(an),np.sin(an);p,q_=(xx*ca+zz*sa)/r_,(-xx*sa+zz*ca)/(r_*rg.uniform(.35,.85));p=np.where(p>0,p*1.45,p*.8);jag=.22*n2[(z_+np.arange(-R_,R_+1))[:,None]%n,(x_+np.arange(-R_,R_+1))[None]%n];v=np.clip(1+jag-(np.abs(p)**1.7+np.abs(q_)**2.1),0,1.2)**.5*h;iz,ix=np.ix_((z_+np.arange(-R_,R_+1))%n,(x_+np.arange(-R_,R_+1))%n);cr[iz,ix]=np.maximum(cr[iz,ix],v*(1+.35*n2[iz,ix]))
cr*=sst(74,92,dR);H=H+cr;print('crags',len(sel))
# ---- masks (r rock, g scree, b grass / r forest, g snow, b wet)
B=gf(H,.8,mode='wrap');gx=(np.roll(B,-1,1)-np.roll(B,1,1))/8;gz=(np.roll(B,-1,0)-np.roll(B,1,0))/8;sl=np.hypot(gx,gz);A1,B1=MA/255,MB/255;fo=B1[...,0].copy();da=near(F2[:,:2],140.);dist=np.where(np.isfinite(da[0]),da[0],1e3).reshape(n,n)
rk=np.maximum(sst(.8,2.6,cr),sst(.62,.95,sl+.1*n1));op=lambda sc,gr:np.dstack([rk,np.clip(sc+.55*sst(.55,1.2,n1+.4*n2)+.5*sst(.05,.8,gf(cr,1.6,mode='wrap'))*(1-rk),0,1)*(1-rk),(1-rk)*np.clip(gr-.5*sst(.4,1.3,n2),0,1)])
mix=lambda A,B_,w:A*(1-w[...,None])+B_*w[...,None]
A1=mix(A1,op(0,1.05),W_['moor']+W_['green']);rk0=rk;rk=np.maximum(rk,sst(.38,.72,sl+.12*n1+.05*n2));A1=mix(A1,op(.34+.45*sst(-.5,.6,n1+.5*n3),.62-.75*sst(-.4,.7,n1+.4*n2)),W_['stone']);rk=rk0;A1=mix(A1,op(.12,.8),W_['snow'])
wm=np.maximum(W_['meadow'],0);A1=mix(A1,np.dstack([np.maximum(sst(.75,1.1,sl),A1[...,0]*.6),.14*sst(.7,1.4,n1),.95+0*sl]),wm)
steep=(1-sst(.85,1.25,sl))*(1-sst(.35,.75,A1[...,0]))*sst(9,17,dist);cl=lambda c:np.clip(c+.22*n1-.45*sst(.55,1.1,n1+.5*n2),0,.95) # clearings
wo=np.clip(moor+W_['snow']*.25+W_['meadow'],0,1);fo*=1-sst(.15,.6,wo)
for k_,c_ in(('spruce',.92),('gold',.80),('birch',.66),('dead',.60),('snowwood',.74)): fo=fo*(1-W_[k_])+np.maximum(cl(c_)*steep,fo*(.8 if k_=='spruce' else .55))*W_[k_]
B1[...,0]=fo;B1[...,1]=np.maximum(B1[...,1],(W_['snow']+W_['snowwood'])*np.clip(.98+.20*n1+.16*n2-.35*sst(1.0,1.5,sl),0,1));B1[...,2]=np.maximum(B1[...,2],(W_['moor']+W_['green'])*(.35+.5*sst(.2,1.,-n1)))
ow=(1-sst(150,330,dS+55*n3))*(1-.88*np.clip(W_['snowwood'],0,1)); # the long straight lies open, but not where it runs through the wood under snow
A1=mix(A1,np.dstack([sst(.75,1.1,sl),.18*sst(.7,1.4,n1),.95+0*sl]),ow);B1[...,0]*=1-ow
kind=np.dstack([W_['gold'],W_['birch'],W_['dead']]);aut=np.clip(W_['gold']+.6*W_['birch'],0,1);moor=np.clip(moor,0,1)*(1-ow);sgn=.5+.5*np.clip(moor-aut,-1,1);wide=np.maximum(wo,ow)
# distance to the road and how much room the detailed corridor has
RM2=np.dstack([np.minimum(DA,63.7)*4,CV*4,np.clip(wide,0,1)*255]);dist=DA
B1[...,0]*=sst(9,17,dist)
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8);half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
def hl(A,lo,hi): v=np.clip(np.round((A-lo)/(hi-lo)*65535),0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=70,method=5)
H.astype(np.float32).tofile(D+'conf.f32');subprocess.run(f'gcc -w -O3 -march=native -ffast-math -fopenmp {R}/tools/geo/maps.c -o {D}maps -lm && {D}maps {D}conf.f32 {D}sh.f32 {D}svf.f32 {D}shd.f32',shell=True,check=True)
rd=lambda f:np.fromfile(D+f,np.float32).reshape(n,n);Sh,V=rd('sh.f32'),rd('svf.f32');PW=np.minimum(gf(np.maximum(.5,rd('shd.f32')*.0047),1.5,mode='wrap'),30)
sv(hl(H,-20,1720),'height.webp');sv(hl(half(Sh-PW),-340,1720),'shadow.webp');Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(half(PW)/32)*255),u8(half(sgn)*255)])).save(OUT+'aux.jpg',quality=92,subsampling=0)
for M,nm in((A1,'maskA.jpg'),(B1,'maskB.jpg')): Image.fromarray(u8(M*255)).save(OUT+nm,quality=88,subsampling=0,optimize=True)
sv(u8(half(half(kind))*255),'kinds.webp');sv(u8(RM2),'roadmap.webp');sv(hl(st2[::2].T,-128,128),'strip.webp')
F2[:,3]-=2*np.pi*np.round(F2[0,3]/2/np.pi);b64=lambda A,t:base64.b64encode(A.astype(t).tobytes()).decode()
open(OUT+'route.js','w').write('// generated by tools/geo/bake1.py, the 14 km loop by loop.py\nexport const N=%d,LEN=%.6f;\nexport const F="%s";\nexport const I="%s";\n'%(N2,LEN2,b64(F2,np.float32),b64(np.round(I2),np.int16)))
np.savez(D+'r.npz',F=F2,I=I2,i0=i0,k=k,new=new,stre=stre,H=H.astype(np.float32),fo=B1[...,0].astype(np.float32),sn=B1[...,1].astype(np.float32),lab=lab.astype(np.int8),dS=dS.astype(np.float32))
stp=np.hypot(*W(np.diff(F2[:,:2],axis=0,append=F2[:1,:2])).T);print('spacing',stp.min().round(3),stp.max().round(3),'step in height',np.abs(np.diff(F2[:,2],append=F2[0,2])).max().round(3),'sizes',{f:os.path.getsize(OUT+f)//1024 for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg','strip.webp','roadmap.webp','route.js')})
sh=np.clip(.55+(-gx*.6+gz*.8)*.8,0,1);rgb=np.dstack([A1[...,0]*.5+.12+.1*A1[...,2],A1[...,0]*.5+.14+.32*A1[...,2]*wide+.1*A1[...,2],A1[...,0]*.5+.08])*(1-.75*B1[...,0:1])*sh[...,None]*1.6;rgb+=np.dstack([B1[...,1]*.8]*3)+np.dstack([.35*aut*B1[...,0],.17*aut*B1[...,0],0*aut]);rgb[dist<5]=[1,.6,.2];Image.fromarray(u8(rgb*255)).save(D+'prev.png')
