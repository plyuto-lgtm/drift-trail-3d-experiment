"""Compares two packed cabins triangle by triangle, all attributes: python3 unpack.py OLDDIR NEWDIR. Every draw is cut to what differs; that block and its bounding box are printed."""
import sys,json,zlib,base64,numpy as np
def load(d):
    m=json.load(open(d+'/cabin.json')); t=open(d+'/cabin.js').read(); raw=np.frombuffer(zlib.decompress(base64.b64decode(t[t.index('"')+1:t.rindex('"')])),np.uint8); n,k=m['nv'],m['ni']; o=0; C=[]
    for _ in range(20): c=raw[o:o+n].astype(np.int64)|raw[o+n:o+2*n].astype(np.int64)<<8; o+=2*n; C.append(np.cumsum(np.where(c&1,-((c+1)>>1),c>>1))&65535)
    for _ in range(12): C.append(np.cumsum(raw[o:o+n].astype(np.int64))&255); o+=n
    c=raw[o:o+k].astype(np.int64)|raw[o+k:o+2*k].astype(np.int64)<<8|raw[o+2*k:o+3*k].astype(np.int64)<<16; new=c==0; hw=np.r_[0,np.cumsum(new)[:-1]]; return m,np.stack(C,1),hw-c
(a,A,I),(b,B,J)=load(sys.argv[1]),load(sys.argv[2]); print('boxes equal',a['boxes']==b['boxes'],'| pivots changed:',[k for k in b['pivots'] if a['pivots'].get(k)!=b['pivots'][k]],'| SB equal',a['SB']==b['SB'],'| triangles',a['ni']//3,'->',b['ni']//3,'| vertices',a['nv'],'->',b['nv'])
D={(p,g):(f,c) for p,g,f,c in a['draws']}; E={(p,g):(f,c) for p,g,f,c in b['draws']}; assert D.keys()==E.keys(); lo,sz=map(np.array,b['boxes'][0]); same=0
for q in D:
    x=A[I[D[q][0]:sum(D[q])]].reshape(-1,96); y=B[J[E[q][0]:sum(E[q])]].reshape(-1,96); k=min(len(x),len(y)); e=(x[:k]!=y[:k]).any(1); p=int(np.argmax(e)) if e.any() else k; e=(x[::-1][:k-p]!=y[::-1][:k-p]).any(1); s=int(np.argmax(e)) if e.any() else k-p; same+=p+s
    if p+s<max(len(x),len(y)):
        w=y[p:len(y)-s].reshape(-1,32)[:,:3]/65535*sz+lo; print(q,'identical',p+s,'| old block',len(x)-p-s,'-> new block',len(y)-p-s,'triangles, box',w.min(0).round(3).tolist(),w.max(0).round(3).tolist())
print('triangles identical in every attribute:',same,'of',b['ni']//3)
