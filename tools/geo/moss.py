"""Compile and run moss.c, pack to assets/geo/moss_{a,n,m}.webp. usage: moss.py [work dir]"""
import subprocess,os,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));T=sys.argv[1] if len(sys.argv)>1 else '/tmp/moss';os.makedirs(T,exist_ok=True);O=H+'/../../assets/geo/'
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/moss',H+'/moss.c','-lm']);subprocess.check_call([T+'/moss',T])
for e,q in (('a',82),('n',80),('m',76)):f=f'{O}moss_{e}.webp';Image.fromarray(np.fromfile(f'{T}/moss_{e}.raw',np.uint8).reshape(1024,1024,4)[...,:3]).save(f,quality=q,method=6);print(e,os.path.getsize(f)>>10,'KB')
