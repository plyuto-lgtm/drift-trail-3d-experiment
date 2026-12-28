"""Cabin leather, 0.125 m tile at 1024: irregular pebbles of 0.9 to 1.6 mm, a few soft creases, all self-made. Writes assets/tex/leather_n.webp (normal, Y up) and leather_m.webp (AO, roughness, height).
usage: leather.py [preview.npy]"""
import sys,os,numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as gf
N=1024;MM=125/N;O=os.path.dirname(os.path.abspath(__file__))+'/../../assets/tex/';rng=np.random.default_rng(11)
fy,fx=np.meshgrid(np.fft.fftfreq(N)*N,np.fft.fftfreq(N)*N,indexing='ij');R=np.hypot(fx,fy)
def noise(beta,lo,hi): s=np.where((R>=lo)&(R<=hi),np.maximum(R,1)**-beta,0)*np.exp(2j*np.pi*rng.random((N,N)));a=np.fft.ifft2(s).real;return a/a.std()
yy,xx=np.mgrid[0:N,0:N]*MM+MM/2;L=125
def pebbles(cell,warp,seed,wmin):
    m=round(L/cell);c=L/m;i=np.stack(np.meshgrid(np.arange(m),np.arange(m)),-1).reshape(-1,2);p=((i+.02+.96*rng.random((m*m,2)))*c)%L;w=[noise(1.5,3,60)*warp for _ in 'xy'];P=np.stack([(xx+w[0])%L,(yy+w[1])%L],-1).reshape(-1,2)
    d,q=cKDTree(p,boxsize=L).query(P,k=6);a=q[:,0];wr=lambda v:(v+L/2)%L-L/2;v0=wr(P-p[a]);e=np.full(len(P),9e9)
    for j in range(1,6): r=wr(p[q[:,j]]-p[a]);l=np.linalg.norm(r,axis=1);e=np.minimum(e,l/2-(v0*r).sum(1)/l)
    k=rng.random(m*m)[a];return e.reshape(N,N),k.reshape(N,N)
e1,k1=pebbles(1.42,.50,1,0);e2,k2=pebbles(1.02,.34,2,0);bl=np.clip(.5+.42*noise(1.0,6,30),0,1);bl=bl*bl*(3-2*bl) # larger and smaller grain in patches
dome=lambda e,w:1-np.exp(-np.maximum(e,0)/w)
g1=dome(e1,.30)*(.62+.76*k1);g2=dome(e2,.22)*(.62+.76*k2)*.80;H=(g1*bl+g2*(1-bl))*.135
crease=lambda lo,hi,w,sx: np.exp(-(noise(1.0,lo,hi)/w)**2) # zero lines of a smooth field: long winding folds
wear=np.clip(.5+.6*noise(1.0,3,12),0,1);H-=.034*crease(5,15,.075,1)*wear+.020*crease(12,34,.10,1)
H+=.0030*noise(.4,200,480);H=gf(H,1.1,mode='wrap');H-=gf(H,26,mode='wrap')*.92 # nothing slow stays: it would show the tile
gx,gy=(np.roll(H,-1,1)-np.roll(H,1,1))/(2*MM),(np.roll(H,-1,0)-np.roll(H,1,0))/(2*MM);l=1/np.sqrt(gx*gx+gy*gy+1);h=np.clip((H-np.percentile(H,.5))/(np.percentile(H,99.7)-np.percentile(H,.5)),0,1)
cav=np.clip((gf(H,5,mode='wrap')-H)/.05,0,1);rough=np.clip(.52+.20*(h<.35)*(.35-h)/.35-.10*(h-.6)*(h>.6)+.03*noise(.5,60,300),0,1)
u8=lambda a:np.clip(a*255+.5,0,255).astype(np.uint8);n=np.dstack([-gx*l*.5+.5,gy*l*.5+.5,l*.5+.5]);m=np.dstack([1-.6*cav,rough,h]);tot=0
for k,a,q in (('n',n,90),('m',m,80)):f=O+f'leather_{k}.webp';Image.fromarray(u8(a)).save(f,quality=q,method=6);tot+=os.path.getsize(f)
print('leather',tot>>10,'KB; slope dev %.3f height mean %.3f dev %.3f'%(gx.std(),h.mean(),h.std()));b=lambda a,k:a.reshape(N//k,k,N//k,k).mean((1,3))
for k in (2,4,8,16):print('  footprint %.2f mm keeps slope dev %.3f'%(k*MM,b(gx,k).std()))
if len(sys.argv)>1:np.save(sys.argv[1],np.dstack([h,gx,gy]))
