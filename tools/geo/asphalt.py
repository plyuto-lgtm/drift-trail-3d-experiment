"""Road aggregate, 1.5 m tile at 1024: the CC0 scan (ambientCG Asphalt015) without its scanner lines, broken stone rolled into it where traffic has worn the mastic.
Writes assets/tex/asphalt_c.webp (grey: albedo * 4, sqrt) and asphalt_h.webp (grey: height, -2.4 .. +1.2 mm). Slopes are taken from the height when the game starts.
usage: asphalt.py <folder with asphalt_a/n/m.webp of the scan> [preview.npy]"""
import sys,os,numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as gf
S=sys.argv[1];N=1024;MM=1500/N;O=os.path.dirname(os.path.abspath(__file__))+'/../../assets/tex/';rng=np.random.default_rng(5)
rd=lambda n:np.asarray(Image.open(f'{S}/asphalt_{n}.webp').convert('RGB')).astype(np.float64)/255
half=lambda a:a.reshape(N,2,N,2,*a.shape[2:]).mean((1,3))
fy,fx=np.meshgrid(np.fft.fftfreq(N)*N,np.fft.fftfreq(N)*N,indexing='ij');R=np.hypot(fx,fy)
def noise(beta,lo,hi): # periodic noise with a power law spectrum, unit deviation
    s=np.where((R>=lo)&(R<=hi),np.maximum(R,1)**-beta,0)*np.exp(2j*np.pi*rng.random((N,N)));a=np.fft.ifft2(s).real;return a/a.std()
# relief of the scan from its normals (integrated), lines along x taken out
n=rd('n')*2-1;g=n[...,:2]/np.maximum(n[...,2:],.3);g=half(g)-half(g).mean((0,1));F=[np.fft.fft2(g[...,0]),np.fft.fft2(g[...,1])]
notch=1-np.exp(-(fx/5)**2)*(np.abs(fy)>4);soft=np.exp(-(R/420)**4)*(1-np.exp(-(R/7)**2));k2=(2*np.pi*R/N)**2+1e-9
h=np.fft.ifft2((-1j*2*np.pi*fx/N*-F[0]+-1j*2*np.pi*fy/N*F[1])/k2*notch*soft).real*MM # slopes: dh/dx=-nx/nz, dh/dy(down)=+ny/nz
A=half((rd('a')**2.2)@[.2126,.7152,.0722]);A=np.fft.ifft2(np.fft.fft2(A)*np.maximum(notch,R<1)*np.where((R>0)&(R<5),.35,1)).real
# broken stone: three sizes, convex pieces between their neighbours, flat worn tops a little askew
yy,xx=np.mgrid[0:N,0:N]*MM+MM/2;w=[noise(1.2,40,400)*.45 for _ in 'xy'];P=np.stack([(xx+w[0])%1500,(yy+w[1])%1500],-1).reshape(-1,2)
def grit(cell,have,gap,sink):
    m=round(1500/cell);c=1500/m;i=np.stack(np.meshgrid(np.arange(m),np.arange(m)),-1).reshape(-1,2);p=((i+.08+.84*rng.random((m*m,2)))*c)%1500;d,q=cKDTree(p,boxsize=1500).query(P,k=7)
    a=q[:,0];wr=lambda v:(v+750)%1500-750;v0=wr(P-p[a]);e=np.full(len(P),9e9)
    for j in range(1,7):
        r=wr(p[q[:,j]]-p[a]);l=np.linalg.norm(r,axis=1);e=np.minimum(e,l/2-(v0*r).sum(1)/l)
    M=m*m;e-=(gap*(.3+1.6*rng.random(M)**1.5))[a];t=rng.normal(0,.055,(M,2))[a];z=(-sink*rng.random(M)**1.6)[a]+(t*v0).sum(1)-1.7*np.exp(-np.maximum(e,0)/.55)-.22*np.exp(-np.maximum(e,0)/1.7)
    tone=rng.choice([.105,.062,.150,.225,.300],M,p=[.42,.24,.22,.09,.03])*rng.uniform(.85,1.2,M);z[(e<=0)|(rng.random(M)>have)[a]]=-9;return z.reshape(N,N),tone[a].reshape(N,N)
fine=noise(.6,120,500);wear=noise(1.5,3,40);H=h*1.05-.52+.16*wear-.10;C=A*.86*(1+.05*fine)
for cell,have,gap,sink in [(3.8,.45,.35,1.5),(7.2,.52,.65,1.4),(11.8,.44,1.0,1.15)]:
    z,t=grit(cell,have,gap,sink);z=z+h*.28+.035*fine;k=1/(1+np.exp(-(z-H-.10)/.07));C=C*(1-k*.80)+t*(1+.10*fine)*k*.80;H=H*(1-k)+np.maximum(z,H)*k
H=H-np.median(H);cav=np.clip((gf(H,3.0,mode='wrap')-H)/1.0,0,1);C*=1-.55*cav;C*=.072/C.mean()
u8=lambda a:np.clip(a*255+.5,0,255).astype(np.uint8);hh=np.clip((H+2.4)/3.6,0,1);tot=0
for nme,a,q in (('c',np.sqrt(np.clip(C*4,0,1)),86),('h',hh,93)):f=O+f'asphalt_{nme}.webp';Image.fromarray(np.dstack([u8(a)]*3)).save(f,quality=q,method=6);tot+=os.path.getsize(f)
gx,gy=(np.roll(H,-1,1)-np.roll(H,1,1))/(2*MM),(np.roll(H,-1,0)-np.roll(H,1,0))/(2*MM)
print('asphalt',tot>>10,'KB; height mean %.3f dev %.3f (0..1), slope dev %.3f, albedo %.3f dev %.3f'%(hh.mean(),hh.std(),gx.std(),C.mean(),C.std()))
if len(sys.argv)>2:np.save(sys.argv[2],np.dstack([C,H,gx,gy]))
