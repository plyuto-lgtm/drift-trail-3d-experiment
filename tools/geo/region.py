"""Gives the finished world its stretches, starting from the maps of release b19 (git tag b19):
 straight  s 12250..13850 before, one dead straight run down to the lake, into the sun, over open grassland
 landscapes about every 800 m after the table in src/regions.js: green moor with crags, grey stone, snow patches, meadow, dense spruce, golden larch, birch, dead wood
Writes route.js, height, shadow, aux (b: above one half moor, below autumn wood), kinds (larch, birch, dead wood), maskA, maskB, roadmap, strip into assets/geo. usage: region.py"""
import numpy as np,re,base64,subprocess,io,os
from PIL import Image
from scipy.ndimage import gaussian_filter as gf,zoom,map_coordinates
from scipy.spatial import cKDTree
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));OUT=R+'/assets/geo/';D='/tmp/reg/';L=8192.;n=2048;os.makedirs(D,exist_ok=True)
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
# ---- straight: new centre line for samples i0..i1
s0,s1=12250.,13850.;i0,i1=int(s0/ds),int(s1/ds);d=W(np.diff(F[:,:2],axis=0,append=F[:1,:2]));P=np.cumsum(np.r_[[F[0,:2]],d[:-1]],0);a,b=P[i0],P[i1];ch=np.hypot(*(b-a));u=(b-a)/ch;nv=np.array([-u[1],u[0]]);q=P[i0:i1+1]-a;al=q@u;lat=q@nv;m=i1-i0
w=1-sst(0,330,al)*sst(0,330,ch-al);c=a+al[:,None]*u+(lat*w)[:,None]*nv;t=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))];k=int(round(t[-1]/ds));tt=np.linspace(0,t[-1],k+1);cn=np.c_[np.interp(tt,t,c[:,0]),np.interp(tt,t,c[:,1])]
al2=np.interp(tt,t,al);w2=np.interp(tt,t,w);yo=np.interp(tt,t,F[i0:i1+1,2]);yl=F[i0,2]+(F[i1,2]-F[i0,2])*sst(-.15,1.15,al2/ch)*1.0;yl=F[i0,2]+(F[i1,2]-F[i0,2])*(yl-yl[0])/(yl[-1]-yl[0]);yn=yo*w2+(yl+2.1*np.sin(al2/ch*2*np.pi*4.5))*(1-w2) # long gentle waves: the road dips and shows again
from scipy.ndimage import gaussian_filter1d as g1
yn=np.r_[yo[:6],g1(yn,9)[6:-6],yo[-6:]];yn=g1(yn,3,mode='nearest');cut=N-m+k; print('straight: %.0f m of road become %.0f, loop %d -> %d samples, later places move by %.1f m'%(m*ds,k*ds,N,cut,(k-m)*ds))
row=lambda T:np.stack([np.interp(tt,t,T[i0:i1+1,j]) for j in range(T.shape[1])],1)
Fn=row(F);Fn[:,0:2]=cn;Fn[:,2]=yn;In=row(I);wi=w2[:,None];flat=np.array([3650,3650,8200,8200,0,0,1500,1500,5800,5800,0.]);In[:,:10]=In[:,:10]*wi+flat[:10]*(1-wi);ty=I[i0:i1+1,10][np.clip(np.searchsorted(t,tt),0,m)];In[:,10]=np.where(w2>.45,ty,0);Fn[:,6]*=w2
J=lambda A,B:np.r_[A[:i0],B[:-1],A[i1:]]
F2,I2=J(F,Fn),J(I,In);N2=len(F2);LEN2=N2*ds;F2[:,:2]=np.mod(F2[:,:2],L);e=W(np.roll(F2[:,:2],-1,0)-np.roll(F2[:,:2],1,0));yaw=np.arctan2(-e[:,0],-e[:,1]);j=slice(i0-2,i0+k+3)
yu=np.unwrap(np.r_[F2[i0-3,3],yaw[j]])[1:];F2[j,3]=yu;off=2*np.pi*np.round((F2[i0+k+2,3]-F2[i0+k+3,3])/2/np.pi);F2[i0+k+3:,3]+=off
kv=g1(np.gradient(np.unwrap(F2[i0-30:i0+k+30,3])),3)/ds;F2[i0-20:i0+k+20,4]=kv[10:-10];gr=g1(np.gradient(F2[i0-30:i0+k+30,2]),2)/ds;F2[i0-20:i0+k+20,5]=gr[10:-10]
# sign of the curvature as in the original
i=np.arange(200,N-200);o=np.gradient(np.unwrap(F[:,3]))/ds;sg=np.sign((o[i]*F[i,4]).sum());F2[i0-20:i0+k+20,4]*=sg;print('curvature sign',sg,'max |k| in the straight',np.abs(F2[i0+200:i0+k-200,4]).max(),'grade',F2[i0:i0+k,5].min(),F2[i0:i0+k,5].max())
# ---- ground round the straight
qv=(np.arange(n)+.5)*4;X,Z=np.meshgrid(qv,qv);T=np.c_[X.ravel(),Z.ravel()];near=lambda Q,r:cKDTree(np.mod(Q,L),boxsize=L).query(T,distance_upper_bound=r,workers=2)
dd,ii=near(F2[i0:i0+k,:2],620.);ok=np.isfinite(dd);ii=np.where(ok,ii,0);dS=np.where(ok,dd,1e4).reshape(n,n);sS=(ii*ds).reshape(n,n);end=(sst(0,420,sS)*sst(0,420,k*ds-sS));yr=F2[i0+ii,2].reshape(n,n)
n1,n2,n3=pn(60,11),pn(200,12),pn(16,13);H=np.array(H);H0=H.copy()
other=np.r_[F2[:i0-40,:2],F2[i0+k+40:,:2]];do=near(other,200.)[0].reshape(n,n);do=np.where(np.isfinite(do),do,1e4);free=sst(70,150,do)
fl=(1-sst(70,430,dS+40*n3))*end*free;H=H*(1-fl)+(yr-.30+.55*n1*sst(8,60,dS)+.25*n2*sst(8,40,dS)+3.*n3*sst(60,260,dS))*fl
# cross-section conform as in bake2.py
def conform(H,F,I,idx,lim):
    Q=F[idx];dd,ii=near(Q[:,:2],140.);m=np.isfinite(dd)&(dd.reshape(-1)<=do.ravel());i=idx[ii[m]];dx,dz=W(T[m,0]-F[i,0]),W(T[m,1]-F[i,1]);yaw=F[i,3];d=dx*np.cos(yaw)-dz*np.sin(yaw);sg=np.sign(d);r=(d>0).astype(int);a=np.maximum(np.abs(d),np.where(dd[m]>np.abs(d)+6,dd[m],0));g=lambda k:I[i,k+r]*.001
    w,Nn,cs=g(0),g(4),g(6);tb=np.tan(F[i,6]);cr=.013*(1-np.minimum(1,np.abs(F[i,6])/.045));sp=lambda x:.5*(x+np.sqrt(x*x+.09));e=np.minimum(a,w);y=-sg*e*tb-cr*(np.sqrt(e*e+.25)-.5);s0=np.clip(-sg*tb,-.05,.02)-.025;b=a-w;sh=y+s0*np.maximum(b,0);yr=F[i,2];nat=H.ravel()[m]-yr
    cut=sh+.1*np.maximum(0,b-1.3)+cs*sp(b-5.5)-.9*(b<6);fill=sh-.72*sp(b+.4)-.5;c=np.where(b<1.3,sh-1.1,np.minimum(np.maximum(nat,fill),cut));bl=np.clip((a-45)/25,0,1);o=H.copy().ravel();o[m]=yr+c*(1-bl)+nat*bl;return o.reshape(n,n)
Hs=gf(H,.6,mode='wrap');idx=np.arange(i0+40,i0+k-40);st2=J(np.repeat(strip,2,0)[:N],np.repeat(strip,2,0)[:N][i0:i0+1].repeat(k+1,0));rt=np.c_[np.cos(F2[:,3]),-np.sin(F2[:,3])];offs=np.arange(-47,48)*1.5
SM=lambda A,x,z:map_coordinates(A,[np.mod(z/4-.5,n),np.mod(x/4-.5,n)],order=1,mode='grid-wrap')
new=np.stack([SM(Hs,F2[i0:i0+k,0]+rt[i0:i0+k,0]*o_,F2[i0:i0+k,1]+rt[i0:i0+k,1]*o_) for o_ in offs],1)-F2[i0:i0+k,2:3];new=g1(new,1.2,axis=0)
old=np.stack([np.interp(tt[:-1],t,np.repeat(strip,2,0)[i0:i1+1,j]) for j in range(95)],1);we=w2[:-1,None];we=sst(.75,1.,we);st2[i0:i0+k]=old*we+new*(1-we);at=lambda x:st2[:,int(round(x/1.5))+47]
for sd,sg_,c_ in((0,-1,4),(1,1,5)): v=g1((at(sg_*9)+at(sg_*10.5)+at(sg_*12))/3,4);I2[i0:i0+k,c_]=np.where(we[:,0]>0,I2[i0:i0+k,c_]*we[:,0]+v[i0:i0+k]*1000*(1-we[:,0]),v[i0:i0+k]*1000)
H=conform(H,F2,I2,idx,70)
# ---- landscapes along the road (table ZONES in src/regions.js): every cell belongs to the stretch it is nearest to, borders are ragged and soft
import ast
ZN=ast.literal_eval(re.search(r'ZONES = (\[.*?\]);',open(R+'/src/regions.js').read(),re.S).group(1));KD=['moor','stone','snow','meadow','spruce','gold','birch','dead','snowwood']
dr,ir=near(F2[:,:2],1000.);ok=np.isfinite(dr);dR=np.where(ok,dr,1e4).reshape(n,n);sR=((np.where(ok,ir,0)*ds).reshape(n,n)+(110*n1+90*n3)*sst(30,300,dR)+45*n2*sst(30,160,dR))%LEN2
lab=np.full((n,n),-1);
for a_,b_,k_ in ZN:
    if k_ in KD: lab[(sR>=a_)&(sR<b_)&(dR<990)]=KD.index(k_)
fall=1-sst(300,820,dR+110*n3+60*n1);W_={k_:gf((lab==j).astype(np.float32),9,mode='wrap')*fall for j,k_ in enumerate(KD)}
print({k_:round(float((v>.5).sum()*16/1e6),2) for k_,v in W_.items()},'km2')
moor=W_['moor']+W_['stone']+.75*W_['snow'];cra=W_['moor']+1.5*W_['stone']+.7*W_['snow']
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
A1=mix(A1,op(0,1.05),W_['moor']);rk0=rk;rk=np.maximum(rk,sst(.38,.72,sl+.12*n1+.05*n2));A1=mix(A1,op(.34+.45*sst(-.5,.6,n1+.5*n3),.62-.75*sst(-.4,.7,n1+.4*n2)),W_['stone']);rk=rk0;A1=mix(A1,op(.12,.8),W_['snow'])
wm=np.maximum(W_['meadow'],0);A1=mix(A1,np.dstack([np.maximum(sst(.75,1.1,sl),A1[...,0]*.6),.14*sst(.7,1.4,n1),.95+0*sl]),wm)
steep=(1-sst(.85,1.25,sl))*(1-sst(.35,.75,A1[...,0]))*sst(9,17,dist);cl=lambda c:np.clip(c+.22*n1-.45*sst(.55,1.1,n1+.5*n2),0,.95) # clearings
wo=np.clip(moor+W_['snow']*.25+W_['meadow'],0,1);fo*=1-sst(.15,.6,wo)
for k_,c_ in(('spruce',.92),('gold',.80),('birch',.66),('dead',.60),('snowwood',.74)): fo=fo*(1-W_[k_])+np.maximum(cl(c_)*steep,fo*(.8 if k_=='spruce' else .55))*W_[k_]
B1[...,0]=fo;B1[...,1]=np.maximum(B1[...,1],(W_['snow']+W_['snowwood'])*np.clip(.98+.20*n1+.16*n2-.35*sst(1.0,1.5,sl),0,1));B1[...,2]=np.maximum(B1[...,2],W_['moor']*(.35+.5*sst(.2,1.,-n1)))
ow=(1-sst(150,330,dS+55*n3))*end*free;A1=mix(A1,np.dstack([sst(.75,1.1,sl),.18*sst(.7,1.4,n1),.95+0*sl]),ow);B1[...,0]*=1-ow
kind=np.dstack([W_['gold'],W_['birch'],W_['dead']]);aut=np.clip(W_['gold']+.6*W_['birch'],0,1);moor=np.clip(moor,0,1)*(1-ow);sgn=.5+.5*np.clip(moor-aut,-1,1);wide=np.maximum(wo,ow)
# distance to the road and how much room the detailed corridor has
ch_=(dS<150)&(do>60);RM2=RM.copy();RM2[...,0]=np.where(ch_,np.minimum(dist,63.7)*4,RM[...,0]);RM2[...,2]=np.clip(wide,0,1)*255;RM2[...,1]=np.where(ch_,np.clip(58-dist,0,60)*4,RM[...,1])
B1[...,0]*=np.where(dS<200,sst(9,17,dist),1)
u8=lambda A:np.clip(np.round(A),0,255).astype(np.uint8);half=lambda A:(A[::2,::2]+A[1::2,::2]+A[::2,1::2]+A[1::2,1::2])/4
def hl(A,lo,hi): v=np.clip(np.round((A-lo)/(hi-lo)*65535),0,65535).astype(np.uint16);return np.dstack([(v>>8).astype(np.uint8),(v&255).astype(np.uint8),np.zeros(A.shape,np.uint8)])
sv=lambda A,nm:Image.fromarray(A).save(OUT+nm,lossless=True,quality=70,method=5)
H.astype(np.float32).tofile(D+'conf.f32');subprocess.run(f'gcc -w -O3 -march=native -ffast-math -fopenmp {R}/tools/geo/maps.c -o {D}maps -lm && {D}maps {D}conf.f32 {D}sh.f32 {D}svf.f32 {D}shd.f32',shell=True,check=True)
rd=lambda f:np.fromfile(D+f,np.float32).reshape(n,n);Sh,V=rd('sh.f32'),rd('svf.f32');PW=np.minimum(gf(np.maximum(.5,rd('shd.f32')*.0047),1.5,mode='wrap'),30)
sv(hl(H,-20,1720),'height.webp');sv(hl(half(Sh-PW),-340,1720),'shadow.webp');Image.fromarray(np.dstack([u8(half(V)*255),u8(np.sqrt(half(PW)/32)*255),u8(half(sgn)*255)])).save(OUT+'aux.jpg',quality=92,subsampling=0)
for M,nm in((A1,'maskA.jpg'),(B1,'maskB.jpg')): Image.fromarray(u8(M*255)).save(OUT+nm,quality=88,subsampling=0,optimize=True)
sv(u8(half(half(kind))*255),'kinds.webp');sv(u8(RM2),'roadmap.webp');sv(hl(st2[::2].T,-128,128),'strip.webp')
F2[:,3]-=2*np.pi*np.round(F2[0,3]/2/np.pi);b64=lambda A,t:base64.b64encode(A.astype(t).tobytes()).decode()
open(OUT+'route.js','w').write('// generated by tools/geo/bake1.py, the straight by region.py\nexport const N=%d,LEN=%.6f;\nexport const F="%s";\nexport const I="%s";\n'%(N2,LEN2,b64(F2,np.float32),b64(np.round(I2),np.int16)))
np.savez(D+'r.npz',F=F2,I=I2,i0=i0,k=k,lab=lab.astype(np.int8),dS=dS.astype(np.float32))
stp=np.hypot(*W(np.diff(F2[:,:2],axis=0,append=F2[:1,:2])).T);print('spacing',stp.min().round(3),stp.max().round(3),'step in height',np.abs(np.diff(F2[:,2],append=F2[0,2])).max().round(3),'sizes',{f:os.path.getsize(OUT+f)//1024 for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg','strip.webp','roadmap.webp','route.js')})
sh=np.clip(.55+(-gx*.6+gz*.8)*.8,0,1);rgb=np.dstack([A1[...,0]*.5+.12+.1*A1[...,2],A1[...,0]*.5+.14+.32*A1[...,2]*wide+.1*A1[...,2],A1[...,0]*.5+.08])*(1-.75*B1[...,0:1])*sh[...,None]*1.6;rgb+=np.dstack([B1[...,1]*.8]*3)+np.dstack([.35*aut*B1[...,0],.17*aut*B1[...,0],0*aut]);rgb[dist<5]=[1,.6,.2];Image.fromarray(u8(rgb*255)).save(D+'prev.png')
