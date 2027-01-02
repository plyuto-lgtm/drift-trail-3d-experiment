"""python3 -I bake.py NR NB : /tmp/cab/mesh.npz -> /tmp/cab/light.bin"""
import os; CAB=os.environ.get('CAB','/tmp/cab'); os.makedirs(CAB,exist_ok=True)
import numpy as np,json,subprocess,sys
d=np.load(CAB+'/mesh.npz'); piv=json.load(open(CAB+'/piv.json')); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import MATS,PARTS
ALB=dict(leatherB=(.018,.017,.017),leatherR=(.30,.026,.016),perf=(.014,.013,.013),suede=(.024,.023,.023),carbon=(.02,.02,.021),brushed=(.45,.44,.43),turned=(.42,.41,.40),knurl=(.35,.34,.33),satin=(.018,.018,.019),rubber=(.012,.012,.012),dial=(.012,.012,.012),display=(.01,.01,.01),threadR=(.45,.03,.018),threadB=(.02,.02,.02),paint=(.09,.085,.08),mirror=(.5,.5,.5),chrome=(.5,.5,.5),belt=(.02,.02,.02),carpet=(.016,.016,.016),needle=(.8,.12,.02),gloss=(.02,.02,.02),grille=(.2,.2,.2),shell=(.03,.03,.032),lens=(.3,.1,.04),anod=(.10,.10,.105),led=(.05,.02,.02),glyph=(.03,.03,.03))
alb=np.array([ALB.get(m,(.02,.02,.02)) for m in MATS],np.float32); part=d['part']; mat=d['mat']
grp=np.zeros(len(part),np.uint8); grp[np.isin(part,[PARTS.index(p) for p in ('wheel','padL','padR')])]=1; grp[part==PARTS.index('ext')]=2; grp[part==PARTS.index('hidden')]=3; grp[mat==MATS.index('glass')]=4; grp[np.isin(part,[PARTS.index(p) for p in ('nRpm','nSpd','nFuel','nOil')])]=4   # needles move: no baked shadow on the dials
W=np.array(piv['wheel'],np.float32)
with open(CAB+'/bake.in','wb') as f:
    np.array([len(part),len(d['F']),len(MATS),0],np.int32).tofile(f)
    for a in (d['V'].astype(np.float32),d['N'].astype(np.float32),d['F'].astype(np.uint32),mat,grp,alb,W,np.linalg.inv(W).astype(np.float32)): np.ascontiguousarray(a).tofile(f)
subprocess.run(['nice','-n','5',CAB+'/bake',CAB+'/bake.in',CAB+'/light.bin',sys.argv[1],sys.argv[2]]+([os.environ['KEEP']] if 'KEEP' in os.environ else []),check=True)   # KEEP: see rebake.py
n=len(part); L=np.fromfile(CAB+'/light.bin',np.float32); aux=L[n*12:n*20].reshape(n,8)
o=grp==0; print('sky vis mean %.3f ao %.3f buried %.3f'%(aux[o,1].mean(),aux[o,0].mean(),(aux[o,6]>.3).mean()))
