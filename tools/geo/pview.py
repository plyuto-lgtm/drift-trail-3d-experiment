import numpy as np, sys
from PIL import Image, ImageDraw
from view import hill
D='/tmp/geo/';H=np.fromfile(D+'nat.f32',np.float32).reshape(2048,2048);Sh=np.fromfile(D+'shnat.f32',np.float32).reshape(2048,2048)
z=np.load(D+'line.npz');q=np.mod(z['p'],8192)/4;sc=1.0
im=Image.fromarray(hill(H,shadow=Sh));d=ImageDraw.Draw(im)
for a,b in zip(q[:-4:4],q[4::4]):
    if abs(a-b).max()<100: d.line([*a,*b],fill=(255,70,40),width=2)
x0,z0=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,0)
[d.line([a*128,0,a*128,2048],fill=(90,140,200),width=1) for a in range(16)];[d.line([0,a*128,2048,a*128],fill=(90,140,200),width=1) for a in range(16)]
o=Image.new('RGB',(1500,900));o.paste(im.resize((900,900),Image.LANCZOS),(0,0));o.paste(im.crop((x0,z0,x0+600,z0+900)),(900,0));o.save(sys.argv[1],quality=88)
