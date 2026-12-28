import os; CAB=os.environ.get('CAB','/tmp/cab'); os.makedirs(CAB,exist_ok=True)
import sys,os,time,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np, kit
from kit import *
def make(which):
    t=time.time()
    for w in which: 
        m=__import__('parts_'+w); a=len(OUT); m.build(); tri=sum(len(d['F']) for d in OUT[a:]); v=sum(len(d['V']) for d in OUT[a:]); print(w,'tris',tri,'verts',v,'t',round(time.time()-t,1),flush=True)
    return cat()
if __name__=='__main__':
    import parts_dash as pd, parts_wheel as pw
    which=(sys.argv[1] if len(sys.argv)>1 else 'dash,cluster,stack,wheel,cabin,ext').split(',')
    o=make(which); piv={k:v.tolist() for k,v in pd.PIV.items()}; piv['wheel']=pw.WF.tolist()
    nm=sorted({d['name'] for d in OUT}); np.save(CAB+'/nid.npy',np.concatenate([np.full(len(d['V']),nm.index(d['name']),np.int32) for d in OUT])); json.dump(nm,open(CAB+'/names.json','w'))
    np.savez(CAB+'/mesh.npz',**o); json.dump(piv,open(CAB+'/piv.json','w'))
    by={}
    for d in OUT: by[d['name']]=by.get(d['name'],0)+len(d['F'])
    bv={}
    for d in OUT: bv[d['name']]=bv.get(d['name'],0)+len(d['V'])
    print('worst verts',sorted(((k,v,by[k]) for k,v in bv.items()),key=lambda k:-k[1])[:26])
    print(sorted(by.items(),key=lambda k:-k[1])[:16]); print('total',len(o['F']),len(o['V']))
