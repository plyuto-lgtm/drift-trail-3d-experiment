"""Compile and run ground.c, pack to assets/geo/{rock,turf,floor}_{a,n,m}.webp and cutR/cutS.webp (normal xy, height, occlusion in alpha). usage: ground.py [work dir] [layers...]"""
import subprocess,os,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));T=sys.argv[1] if len(sys.argv)>1 else '/tmp/ground';os.makedirs(T,exist_ok=True);O=H+'/../../assets/geo/'
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/ground',H+'/ground.c','-lm'])
for w in sys.argv[2:] or ['all']:subprocess.check_call([T+'/ground',T,w])
r=lambda n:np.fromfile(f'{T}/{n}.raw',np.uint8).reshape(1024,1024,4);tot=0
for n in ('rock','turf','floor'):
    for e,q in (('a',82),('n',80),('m',74)):f=f'{O}{n}_{e}.webp';Image.fromarray(r(f'{n}_{e}')[...,:3]).save(f,quality=q,method=6);tot+=os.path.getsize(f)
for n in ('cutR','cutS'):f=f'{O}{n}.webp';Image.fromarray(r(n)).save(f,quality=86,method=6,exact=True,alpha_quality=70);tot+=os.path.getsize(f);print(n,os.path.getsize(f)>>10)
print('ground layers',tot>>10,'KB')
