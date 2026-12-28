import numpy as np,sys
from scipy.ndimage import gaussian_filter, map_coordinates
H=np.fromfile('/tmp/geo/nat0.f32',np.float32).reshape(2048,2048);B=gaussian_filter(H,4.5,mode='wrap')
def h(x,z): return map_coordinates(B,[[z],[x]],order=1,mode='grid-wrap')[0]
xs=[300,192,292,200,290,205,280]; x=1448+xs[0]; z=400+392.; out=[(x,z)];hh=[h(x,z)]
for q in xs[1:]:
    x1=1448+q; zz=np.arange(z+10,z-70,-1.); d=np.hypot(x1-x,zz-z)*4*1.12; t=hh[-1]-.058*d; v=np.array([h(x1,a) for a in zz]); i=np.argmin(np.abs(v-t)); z=zz[i]; x=x1; out.append((x,z)); hh.append(v[i])
print(np.round(hh),[(int(a-1448),int(b-400)) for a,b in out],file=sys.stderr)
print(' '.join('%d,%d'%(a*4,b*4-8192) for a,b in out))
