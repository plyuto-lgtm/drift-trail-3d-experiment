"""Compile and run stone.c, pack to assets/geo/rock_{a,n,m}.webp. usage: stone.py [work dir]"""
import subprocess,os,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));T=sys.argv[1] if len(sys.argv)>1 else '/tmp/stone';os.makedirs(T,exist_ok=True);O=H+'/../../assets/geo/'
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/stone',H+'/stone.c','-lm']);subprocess.check_call([T+'/stone',T])
for e,q in (('a',80),('n',80),('m',74)):f=f'{O}rock_{e}.webp';Image.fromarray(np.fromfile(f'{T}/rock_{e}.raw',np.uint8).reshape(1024,1024,4)[...,:3]).save(f,quality=q,method=6);print(e,os.path.getsize(f)>>10,'KB')
