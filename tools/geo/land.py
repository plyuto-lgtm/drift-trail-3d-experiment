"""Compile and run land.c, pack to assets/geo/{heath,moor,block}_{a,n}.webp (colour + height, normal xy + outline of the stones + plants). usage: land.py [work dir] [heath|moss2|block]"""
import subprocess,os,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));T=sys.argv[1] if len(sys.argv)>1 else '/tmp/land';os.makedirs(T,exist_ok=True);O=H+'/../../assets/geo/'
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/land',H+'/land.c','-lm'])
if 'pack' not in sys.argv:
    for w in sys.argv[2:] or ['']:subprocess.check_call([T+'/land',T]+([w] if w else []))
for n,o in (('heath','heath'),('moss2','moor'),('block','block')):
    if len(sys.argv)>2 and not {n,'all'}&set(sys.argv[2:]):continue
    for e,q,aq in (('a',76,72),('n',74,60)):f=f'{O}{o}_{e}.webp';Image.fromarray(np.fromfile(f'{T}/{n}_{e}.raw',np.uint8).reshape(1024,1024,4)).save(f,quality=q,method=6,exact=True,alpha_quality=aq);print(o,e,os.path.getsize(f)>>10,'KB')
