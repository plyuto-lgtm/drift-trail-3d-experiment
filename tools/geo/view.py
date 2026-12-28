import numpy as np, sys
from PIL import Image
def hill(H,cell=4,shadow=None):
    gx=(np.roll(H,-1,1)-np.roll(H,1,1))/(2*cell); gz=(np.roll(H,-1,0)-np.roll(H,1,0))/(2*cell)
    l=1/np.sqrt(gx*gx+gz*gz+1); nx,ny,nz=-gx*l,l,-gz*l
    s=np.clip(nx*0.5+ny*0.6-nz*0.62,0,1)  # display light
    t=np.clip(H/1500,0,1)[...,None]
    col=np.array([70,90,60])*(1-t)+np.array([215,215,225])*t
    rgb=col*(0.25+0.95*s[...,None])
    if shadow is not None: rgb*=np.where(H>=shadow-1,1,0.55)[...,None]*np.array([1,1,1])
    return np.clip(rgb,0,255).astype(np.uint8)
if __name__=='__main__':
    H=np.fromfile(sys.argv[1],np.float32);n=int(np.sqrt(H.size));H=H.reshape(n,n)
    gx=(np.roll(H,-1,1)-np.roll(H,1,1))/8;gz=(np.roll(H,-1,0)-np.roll(H,1,0))/8
    sl=np.degrees(np.arctan(np.hypot(gx,gz)));print('H pct',np.percentile(H,[1,10,25,50,75,90,99]).round(),'slope pct',np.percentile(sl,[5,25,50,75,95]).round())
    im=Image.fromarray(hill(H));a=im.resize((960,960),Image.LANCZOS)
    o=Image.new('RGB',(1500,960));o.paste(a,(0,0));cx,cy=(int(sys.argv[3]),int(sys.argv[4])) if len(sys.argv)>4 else (900,900);o.paste(im.crop((cx,cy,cx+540,cy+960)),(960,0));o.save(sys.argv[2],quality=88)
