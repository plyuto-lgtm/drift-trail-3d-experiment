# gently lower local spurs (<=26 m, <900 m away) that shade the road; writes nat.f32 in place (keeps nat0.f32)
import numpy as np, os, shutil
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter
D='/tmp/geo/'
if not os.path.exists(D+'nat0.f32'): shutil.copy(D+'nat.f32',D+'nat0.f32')
H=np.fromfile(D+'nat0.f32',np.float32).reshape(2048,2048);z=np.load(D+'line.npz');p,y=z['p'][::2],z['y'][::2]
tt=np.arange(12,6000,4.);dx,dz,ta=.2080,-.9781,.15835
def S(A,x,zz): return map_coordinates(A,[np.mod(zz/4-.5,2048),np.mod(x/4-.5,2048)],order=1,mode='grid-wrap')
for it in range(7):
    X=p[:,0:1]+tt*dx;Z=p[:,1:2]+tt*dz;ray=(y+1.2)[:,None]+tt*ta;hh=S(H,X,Z);ov=hh-ray;mx=ov.max(1);lit=(mx<0).mean()
    fix=(mx>0)&(mx<5);M=np.zeros_like(H);sel=(ov>-1.2)&fix[:,None]&(tt<900)
    ix=np.floor(X[sel]/4).astype(int)%2048;iz=np.floor(Z[sel]/4).astype(int)%2048;np.maximum.at(M,(iz,ix),(ov[sel]+1.4).astype(np.float32))
    G=maximum_filter(M,3,mode='wrap');G=np.maximum(gaussian_filter(G,2.2,mode='wrap')*1.6,gaussian_filter(G,6,mode='wrap')*2.0);G=np.minimum(G,14)
    print('it',it,'lit %.3f fixable %.2f median over %.1f'%(lit,fix.mean(),np.median(mx[mx>0])),end='; ')
    H=H-G.astype(np.float32)
print();H=np.maximum(H,3.5);H.astype(np.float32).tofile(D+'nat.f32');os.path.exists(D+'shnat.f32') and os.remove(D+'shnat.f32')
