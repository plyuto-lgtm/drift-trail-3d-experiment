"""python3 -I rebake.py OLDCAB NR NB: light for the mesh in CAB (build.py), worked out anew only where something changed. OLDCAB: work folder with mesh.npz and light.bin from before.
Minutes instead of three quarters of an hour. A vertex keeps its light if the same one (place, normal, material, part) was there before and nothing within 4 cm of it has changed."""
import os,sys; CAB=os.environ.get('CAB','/tmp/cab'); H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
import numpy as np,subprocess,shutil
from scipy.spatial import cKDTree
R=.04; old=sys.argv[1]; a=np.load(old+'/mesh.npz'); b=np.load(CAB+'/mesh.npz'); W=(12,8,48,12,16); n,m=len(a['V']),len(b['V'])
L=np.fromfile(old+'/light.bin',np.float32); assert len(L)==n*sum(W)
key=lambda d:np.c_[d['V']*1e3,d['N']*2,d['mat'].astype(float)*50,d['part'].astype(float)*50]
ka,kb=key(a),key(b); d,i=cKDTree(ka).query(kb,distance_upper_bound=.05); same=np.isfinite(d); gone=~np.isfinite(cKDTree(kb).query(ka,distance_upper_bound=.05)[0])
ch=np.concatenate([b['V'][~same],a['V'][gone]]); todo=~same
if len(ch): todo|=np.isfinite(cKDTree(ch).query(b['V'],distance_upper_bound=R)[0])
print('changed %d, gone %d, to work out %d of %d (%.0f%%)'%((~same).sum(),gone.sum(),todo.sum(),m,todo.mean()*100),flush=True)
if '--dry' in sys.argv: sys.exit()
i=np.where(same,i,0)
with open(CAB+'/keep.bin','wb') as f:
    todo.astype(np.uint8).tofile(f); o=0
    for w in W: r=L[o:o+n*w].reshape(n,w)[i]; r[todo]=0; r.tofile(f); o+=n*w
e=dict(os.environ,KEEP=CAB+'/keep.bin'); subprocess.run([sys.executable,'-I',H+'/bake.py',*sys.argv[2:4]],env=e,check=True)
