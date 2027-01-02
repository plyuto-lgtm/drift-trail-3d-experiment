"""Compile and run atlas.c, add the bark tile, pack to assets/veg/atlas_{a,n}.webp, write a preview."""
import subprocess,os,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));T=os.environ.get('VEG_TMP','/tmp/veg');os.makedirs(T,exist_ok=True);W,Hh=4096,2560
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/atlas',H+'/atlas.c','-lm']);subprocess.check_call([T+'/atlas',T])
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-w','-o',T+'/twigs',H+'/twigs.c','-lm']);subprocess.check_call([T+'/twigs',T]) # the spruce cells, from twigs grown in 3D
a=np.fromfile(T+'/a.raw',np.uint8).reshape(Hh,W,4);n=np.fromfile(T+'/n.raw',np.uint8).reshape(Hh,W,4)
b=Image.open(H+'/../../assets/tex/bark_a.webp').convert('RGB');b=b.crop((0,0,b.width//2,b.height)).resize((256,512),Image.LANCZOS);a[1536:2048,768:1024,:3]=np.asarray(b);a[1536:2048,768:1024,3]=255;n[1536:2048,768:1024]=(128,128,0,255)
a.tofile(T+'/a.raw');n.tofile(T+'/n.raw')
if len(sys.argv)<2:
    O=H+'/../../assets/veg/';Image.fromarray(a).save(O+'atlas_a.webp',quality=84,method=6,exact=True,alpha_quality=80);Image.fromarray(n[...,:3]).save(O+'atlas_n.webp',quality=80,method=6)
    print({f:os.path.getsize(O+f)>>10 for f in('atlas_a.webp','atlas_n.webp')},'KB')
f=a.astype(float)/255;lin=f[...,:3]**2.2*3.2;bg=np.array([.42,.47,.55]);p=(np.clip(lin,0,1)**(1/2.2))*f[...,3:]+bg*(1-f[...,3:])
Image.fromarray((p*255).astype(np.uint8)).resize((2048,1280),Image.LANCZOS).save(T+'/prev.png')
