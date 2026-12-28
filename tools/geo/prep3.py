# ROUND 3 step 0: first shipped set (git d6d79d1) -> /tmp/geo/{ship,route,lit0}.f32 (ground, road centre line, where the road sees the sun)
import numpy as np, base64, re, subprocess, os
from PIL import Image
from scipy.ndimage import map_coordinates
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));D='/tmp/geo/';O=D+'orig_assets/';os.makedirs(O,exist_ok=True);os.makedirs(D+'w',exist_ok=True)
for f in('height.webp','shadow.webp','aux.jpg','maskA.jpg','maskB.jpg'): open(O+f,'wb').write(subprocess.run(['git','-C',R,'show','d6d79d1:assets/geo/'+f],capture_output=True,check=True).stdout)
im=lambda f:np.asarray(Image.open(O+f).convert('RGB')).astype(np.float32)
A=im('height.webp');(-20+(A[...,0]*256+A[...,1])*1740/65535).astype(np.float32).tofile(D+'ship.f32')
s=open(R+'/assets/geo/route.js').read();F=np.frombuffer(base64.b64decode(re.search(r'F="([^"]+)"',s).group(1)),np.float32).reshape(-1,7);F.tofile(D+'route.f32')
A=im('shadow.webp');S=-340+(A[...,0]*256+A[...,1])*2060/65535;P=(im('aux.jpg')[...,1]/255)**2*32;q=lambda M:map_coordinates(M,[F[:,1]/8-.5,F[:,0]/8-.5],order=1,mode='grid-wrap')
h=q(S);p=np.maximum(q(P),.5);t=np.clip((F[:,2]+1.2-h+p)/(2*p),0,1);v=(t*t*(3-2*t)).astype(np.float32);v.tofile(D+'lit0.f32');np.save(D+'lit0.npy',v);print('route',len(F),'in sun %.3f'%(v>.5).mean())
