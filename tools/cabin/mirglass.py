"""What of the cabin is seen in the interior mirror: python3 mirglass.py [out.webp] -> assets/cabin/mirror.webp (needs $CAB/mesh.npz from build.py and $CAB/rays from rays.c)
r, b: light from the windows on the left and on the right side that the thing seen there sends to the mirror (square root, 1 = FULL of the light in the window); g: 1 where the land is seen through rear and side windows.
The picture lies on an upright plane ZC behind the driver (car x to the right, y up): the shader follows its look off the glass to that plane."""
import os,sys,json,subprocess,numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); CAB=os.environ.get('CAB','/tmp/cab'); import kit; from kit import *; import parts_inmir as mi
from PIL import Image
E0=A([-.37,1.10,.11]); K,TO,ROLL=2.40,A([.012,-.118,1.]),.030; ZC=1.0; X0,X1,Y0,Y1=-.80,.80,.70,1.30; W,H=1024,256; FULL=.045
META=dict(k=K,to=TO.tolist(),roll=ROLL,z=ZC,box=[X0,X1,Y0,Y1],full=FULL,px=round(W/(X1-X0)*5.87))   # goes into cabin.json: the shader builds its MG_* numbers from it
n=mi.F[:3,2]; c=mi.CEN; refl=lambda d:d-2*(d@n)[...,None]*n
def look(p,eye=E0): r=refl(nrm(p-eye)); d=(r-refl(nrm(c-E0)))*K+TO; d[...,1]+=ROLL*d[...,0]; return nrm(d)
def run(V,F,rows,*a):
    f=CAB+'/mg'; 
    with open(f+'m','wb') as o: np.array([len(V),len(F)],np.int32).tofile(o); V.astype(np.float32).tofile(o); F.astype(np.uint32).tofile(o)
    with open(f+'r','wb') as o: np.array([len(rows)],np.int32).tofile(o); rows.astype(np.float32).tofile(o)
    subprocess.run([CAB+'/rays',f+'m',f+'r',f+'o',*map(str,a)],check=True); return np.fromfile(f+'o',np.float32).reshape(-1,4)
def props():
    "things only the mirror shows: head restraints and arm rest of the rear bench, trim round the rear window, soft pillars"
    kit.OUT.clear()
    for s in (-1,1):
        M=trans(.315*s,1.004,1.405)@rotm((1,0,0),.22); rbox('p_rest',(.225,.135,.085),.038,'leatherB',M=M,seg=5,sub=2,box=True)
    rbox('p_arm',(.215,.062,.090),.024,'leatherB',M=trans(0,.927,1.350)@rotm((1,0,0),.30),seg=4,sub=2,box=True); rbox('p_arm2',(.205,.30,.060),.012,'leatherB',M=trans(0,.742,1.292)@rotm((1,0,0),.36),seg=3,sub=2,box=True); rbox('p_latch',(.042,.014,.010),.004,'satin',M=trans(0,.868,1.312)@rotm((1,0,0),.36),seg=2)
    for sg,M in ((1,None),(-1,np.diag([-1.,1,1,1]))):                                                            # wide rear pillar with a rolled front edge: of the side window only a slice stays
        P=[]
        for y in np.linspace(.915,1.300,16):
            z0=.800+.34*(y-.92); u=np.r_[0,.004,.012,.024,.045,.09,.20,.35,.55]; P.append(np.stack([side_x(y)-.006-.040*(1-np.exp(-u/.018)),np.full(len(u),y),z0+u],1))
        Surf(A(P)).toward((0,1.1,.6)).mesh('p_pil','suede',M=M)
    return cat(),[q['name'] for q in OUT for _ in range(len(q['F']))]
def main(out):
    d=np.load(CAB+'/mesh.npz'); nm=np.array(json.load(open(CAB+'/names.json')))[np.load(CAB+'/nid.npy')]; F=d['F'].astype(np.int64); f=nm[F[:,0]].astype(str); hid=d['part'][F[:,0]]==9; g=d['mat'][F[:,0]]==MI['glass']; V,N,mat=d['V'].astype(float).copy(),d['N'].astype(float),d['mat']
    na=nm.astype(str); q=(np.char.startswith(na,'head')|np.char.startswith(na,'back'))&(V[:,2]>.2)&(nm!='headliner'); V[q]+=[0,-.012,.13]; h=np.char.startswith(na,'head')&(V[:,2]>.2)&(na!='headliner'); y0=V[h][:,1].min(); sx=np.sign(V[h][:,0]); V[h]=np.stack([sx*.37+(V[h][:,0]-sx*.37)*.86,y0+(V[h][:,1]-y0)*1.10,V[h][:,2]],1)                       # the front seats a hand further back, as in the reference picture
    ok=(np.isin(f,['cp','roof','bpo','rb','fl','sk','fw','fr'])|~hid)&~g&~np.char.startswith(f,'mir_')&~np.isin(d['part'][F[:,0]],[PARTS.index(p) for p in('wheel','padL','padR','ext')]); P,pn=props()
    F=np.r_[F[ok],P['F'].astype(np.int64)+len(V)]; f=np.r_[f[ok],pn]; V=np.r_[V,P['V']]; N=np.r_[N,P['N']]; mat=np.r_[mat,P['mat']]
    # texel -> point on the glass that shows it: Newton on the plane of the mirror
    x,y=np.meshgrid(X0+(np.arange(W)+.5)/W*(X1-X0),Y1-(np.arange(H)+.5)/H*(Y1-Y0)); tg=np.stack([x,y],-1); u=np.zeros(tg.shape); at=lambda u:c+u[...,:1]*mi.F[:3,0]+u[...,1:]*mi.F[:3,1]
    def hit(u): p=at(u); r=look(p); return (p+r*((ZC-p[...,2])/r[...,2])[...,None])[...,:2]
    for _ in range(12):
        h=hit(u); e=1e-4; a=(hit(u+[e,0])-h)/e; b=(hit(u+[0,e])-h)/e; D=a[...,0]*b[...,1]-a[...,1]*b[...,0]; k=tg-h; u=u+np.stack([(k[...,0]*b[...,1]-k[...,1]*b[...,0])/D,(k[...,1]*a[...,0]-k[...,0]*a[...,1])/D],-1).clip(-.03,.03)
    print('texel error',np.abs(hit(u)-tg).max()); p=at(u); G=np.r_[mi.G]; print('glass corners on the plane',hit(A([[G[:,0].min(),0],[G[:,0].max(),0],[0,G[:,1].min()],[0,G[:,1].max()]])).round(3).tolist())
    r=look(p); SS=2; J=[(a,b) for a in (-.25,.25) for b in (-.25,.25)]; acc=np.zeros((H,W,3)); du=np.gradient(u,axis=1); dv=np.gradient(u,axis=0); inside=np.abs(u).max(-1)<.2
    for ja,jb in J:
        pp=at(u+du*ja+dv*jb); rr=look(pp); o=run(V,F,np.concatenate([pp+rr*.02,rr],-1).reshape(-1,6)); t=o[:,0].reshape(H,W); i=o[:,1].copy().view(np.uint32).astype(np.int64).reshape(H,W); h=t<9; i=np.where(h,i,0); a,b=o[:,2].reshape(H,W)[...,None],o[:,3].reshape(H,W)[...,None]; T=F[i]
        nn=N[T[...,0]]*(1-a-b)+N[T[...,1]]*a+N[T[...,2]]*b; nn=nrm(nn); fl=np.sum(nn*rr,-1)>0; nn[fl]*=-1; z=pp+rr*(.02+t)[...,None]; m=mat[T[...,0]]; rough=np.select([np.isin(m,[MI['suede'],MI['carpet'],MI['shell']]),m==MI['satin']],[.95,.45],.50); alb=np.select([m==MI['suede'],m==MI['shell'],m==MI['threadR'],m==MI['threadB']],[.030,.026,.05,.06],.020)
        L=run(V,F,np.concatenate([z,nn,rr,rough[...,None]],-1).reshape(-1,10)[h.reshape(-1)],'light',NR); full=np.zeros((H*W,4)); full[h.reshape(-1)]=L; full=full.reshape(H,W,4); spec=np.where(rough>.9,.15,1.)[...,None]
        c2=full[...,:2]*alb[...,None]+full[...,2:]*spec; hy=z[...,1]; heat=np.ones((H,W))
        zr=np.where(rr[...,2]>.05,((.93-pp[...,1])*.852+(1.64-pp[...,2])*.523)/np.maximum(rr[...,1]*.852+rr[...,2]*.523,.05),9.); hr=pp+rr*zr[...,None]; back=(np.abs(hr[...,0])<.60)&(hr[...,1]>.93)&(hr[...,1]<1.29); fr=np.abs(((hr[...,1]*36.)%1)-.5)*2; heat=np.where(back,1-.30*np.clip((fr-.80)/.12,0,1),1.)
        acc+=np.stack([c2[...,0],np.where(h,0,heat),c2[...,1]],-1)/len(J)
    from scipy.ndimage import gaussian_filter
    acc[...,0]=gaussian_filter(acc[...,0],.8); acc[...,2]=gaussian_filter(acc[...,2],.8); print('light: median %.4f p99 %.4f max %.4f of the window'%(np.median(acc[...,0][acc[...,1]<.01]),np.percentile(acc[...,0],99),acc[...,[0,2]].max()))
    im=np.stack([np.sqrt(np.clip(acc[...,0]/FULL,0,1)),np.clip(acc[...,1],0,1),np.sqrt(np.clip(acc[...,2]/FULL,0,1))],-1); np.save(CAB+'/mg.npy',im); Image.fromarray(np.round(im*255).astype(np.uint8)).save(out,lossless=True,quality=100,method=6); print(out,os.path.getsize(out)//1024,'KB')
    # what the driver sees on the glass, for a look
    gx,gy=np.meshgrid(np.linspace(-.1250,.1250,1152),np.linspace(.0275,-.0275,254)); q=hit(np.stack([gx,gy],-1)); from scipy.ndimage import map_coordinates as mc; uv=[(Y1-q[...,1])/(Y1-Y0)*H-.5,(q[...,0]-X0)/(X1-X0)*W-.5]; s=np.stack([mc(im[...,k],uv,order=1,mode='nearest') for k in range(3)],-1); L=(s[...,0]**2+s[...,2]**2)*FULL*3.0; col=L[...,None]*[.95,1.,1.08]+s[...,1:2]*A([.42,.52,.56]); from matplotlib.path import Path; ins=Path(mi.G).contains_points(np.stack([gx,gy],-1).reshape(-1,2)).reshape(gx.shape); col[~ins]=.004; Image.fromarray((np.clip(col,0,1)**(1/2.2)*255).astype(np.uint8)).save(CAB+'/mg_seen.png')
NR=int(os.environ.get('NR','96'))
if __name__=='__main__': main(sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../assets/cabin/mirror.webp'))
