"""Writes the runs of water (flow.c) into the blue channel (wetness) of maskB.jpg, after region.py. usage: flow.py"""
import numpy as np,os,subprocess
from PIL import Image
from scipy.ndimage import gaussian_filter as gf
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));G=R+'/assets/geo/';D='/tmp/flow/';os.makedirs(D,exist_ok=True)
A=np.asarray(Image.open(G+'height.webp').convert('RGB')).astype(np.float32);H=-20+(A[...,0]*256+A[...,1])*1740/65535;gf(H,.7,mode='wrap').astype(np.float32).tofile(D+'h.f32')
subprocess.check_call(f'gcc -O3 -march=native -ffast-math -w -o {D}flow {R}/tools/geo/flow.c -lm && {D}flow {D}h.f32 {D}a.f32',shell=True)
a=np.fromfile(D+'a.f32',np.float32).reshape(2048,2048);sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
import io
M=np.asarray(Image.open(io.BytesIO(subprocess.run(['git','-C',R,'show','8a58b54:assets/geo/maskB.jpg'],capture_output=True,check=True).stdout)).convert('RGB')).astype(float);rd=np.asarray(Image.open(G+'roadmap.webp').convert('RGB'))[...,0]*.25
run=gf(sst(3.8,8.0,a)*sst(.35,1.9,a-gf(a,3.5,mode='wrap')),.5,mode='wrap')*1.25*sst(11.6,13.,H) # a line where some 50 cells (800 m2) and more drain through one, not the flat floors
run*=sst(5,14,rd);base=np.minimum(M[...,2],.62*255)
Image.fromarray(np.clip(run*255,0,255).astype(np.uint8)).save(D+'run.png')
M[...,2]=np.clip(base*(1-np.clip(run,0,1))+255*np.clip(run,0,1),0,255);Image.fromarray(np.round(M).astype(np.uint8)).save(G+'maskB.jpg',quality=86,subsampling=0,optimize=True);print('maskB',os.path.getsize(G+'maskB.jpg')>>10,'KB; run share',(run>.5).mean())
