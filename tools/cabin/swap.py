"""Changes only the parts whose names start with PREFIX and leaves every other vertex as it was shipped, light included: python3 swap.py OLDCAB NEWCAB OUTCAB mir_
A fifth folder BAKED: NEWCAB has no bake of its own, its PREFIX vertices take the light of the nearest vertex of BAKED (for small changes of shape). OLDCAB, NEWCAB: work folders of build.py + bake.py before and after. Then CAB=OUTCAB pack.py, and unpack.py to prove it."""
import sys,json,shutil,os,numpy as np
old,new,out,pre=sys.argv[1:5]; os.makedirs(out,exist_ok=True); load=lambda d:(np.load(d+'/mesh.npz'),np.array(json.load(open(d+'/names.json')))[np.load(d+'/nid.npy')].astype(str)); (a,na),(b,nb)=load(old),load(new); ka,kb=[~np.char.startswith(x,pre) for x in (na,nb)]
for k in ('V','N','T','S','UV','mat','part'): assert np.array_equal(a[k][ka],b[k][kb]),k
def rows(d,n):
    L=np.fromfile(d+'/light.bin',np.float32); o=0; r=[]
    for w in (12,8,48,12,16): r.append(L[o:o+n*w].reshape(n,w).copy()); o+=n*w
    assert o==len(L); return r
A_=rows(old,len(na))
if len(sys.argv)>5:
    from scipy.spatial import cKDTree; c,nc=load(sys.argv[5]); C_=rows(sys.argv[5],len(nc)); kc=np.char.startswith(nc,pre); q=lambda m,k:np.c_[m['V'][k],m['N'][k]*.004]; e,i=cKDTree(q(c,kc)).query(q(b,~kb)); print('light taken over from the bake, farthest %.1f mm'%(e.max()*1e3)); B_=[np.zeros((len(nb),x.shape[1]),np.float32) for x in C_]
    for y,x in zip(B_,C_): y[~kb]=x[kc][i]; y[kb]=x[~kc]
else: B_=rows(new,len(nb))
far=np.abs(b['V'][kb]-[-.02,1.24,-.27]).max(1); print('light of the other parts, new bake against old: ao p99.9 %.4f'%np.percentile(np.abs(A_[1][ka][:,0]-B_[1][kb][:,0]),99.9),'| within 12 cm of the mirror: mean ao change %.3f, max %.3f, %d vertices'%(np.abs(A_[1][ka][:,0]-B_[1][kb][:,0])[far<.12].mean(),np.abs(A_[1][ka][:,0]-B_[1][kb][:,0])[far<.12].max(),(far<.12).sum()))
for x,y in zip(A_,B_): y[kb]=x[ka]
np.concatenate([y.reshape(-1) for y in B_]).astype(np.float32).tofile(out+'/light.bin'); [shutil.copy(new+'/'+f,out+'/'+f) for f in ('mesh.npz','names.json','nid.npy','piv.json')]
