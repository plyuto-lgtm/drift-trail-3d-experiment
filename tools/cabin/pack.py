"""mesh.npz + light.bin -> assets/cabin/cabin.js (base64 deflate of delta/byte-plane streams) + cabin.json"""
import os; CAB=os.environ.get('CAB','/tmp/cab'); os.makedirs(CAB,exist_ok=True); OUTD=os.environ.get('OUTD',os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../assets/cabin'))
import numpy as np,json,zlib,base64,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from kit import MATS,PARTS; import mirglass
d=np.load(CAB+'/mesh.npz'); piv=json.load(open(CAB+'/piv.json')); n=len(d['V']); L=np.fromfile(CAB+'/light.bin',np.float32); K=16
T=L[:n*12].reshape(n,4,3); o=n*12; aux=L[o:o+n*8].reshape(n,8); o+=n*8; B=L[o:o+n*48].reshape(n,K,3); o+=n*48; Wt=L[o:o+n*12].reshape(n,12)
MI={m:i for i,m in enumerate(MATS)}; G={**{m:0 for m in ('leatherB','leatherR','perf','suede','belt','carpet','rubber','leatherM','shell')},**{m:1 for m in ('brushed','turned','knurl','chrome','anod','grille','mirror')},**{m:2 for m in ('satin','gloss','dial','needle','display','gearwin','icons','lens','led','glyph')},**{m:3 for m in ('carbon','paint')},'glass':4,'threadR':5,'threadB':5}
gm=np.array([G[m] for m in MATS]); F=d['F'].astype(np.int64); part=d['part'].astype(int); mat=d['mat'].astype(int)
cap=(part==0)&(mat==MI['shell'])&(d['V'][:,1]>.895)&(np.abs(d['V'][:,0])>.70); part[cap]=PARTS.index('hidden') # outer belt cap: shadow caster only
isW=np.isin(part,[PARTS.index(p) for p in ('wheel','padL','padR')]); ext=part==PARTS.index('ext')
fp=part[F[:,0]]; fg=gm[mat[F[:,0]]]; order=np.lexsort((np.arange(len(F)),fg,fp)); F=F[order]; fp=fp[order]; fg=fg[order]
draws=[]; k=fp*16+fg; e=np.flatnonzero(np.r_[True,k[1:]!=k[:-1],True])
for a,b in zip(e[:-1],e[1:]): draws.append([PARTS[fp[a]],int(fg[a]),int(a*3),int((b-a)*3)])
flat=F.reshape(-1); u,first=np.unique(flat,return_index=True); nw=u[np.argsort(first)]; rm=np.zeros(n,np.int64); rm[nw]=np.arange(len(nw)); I=rm[flat]; m=len(nw)
hi=np.maximum.accumulate(np.r_[-1,I[:-1]])+1; code=(hi-I); assert code.min()>=0
S=lambda a:a[nw]
def oct_(v):
    v=np.where(np.linalg.norm(np.nan_to_num(v),axis=1,keepdims=True)<1e-6,[0,1.,0],np.nan_to_num(v)); v=v/np.abs(v).sum(1,keepdims=True); xy=v[:,:2].copy(); neg=v[:,2]<0; f=(1-np.abs(xy[:,::-1]))*np.where(xy>=0,1,-1); xy[neg]=f[neg]; return xy
V=S(d['V']); ex=S(ext); boxes=[]; P=np.zeros((m,3),np.int64)
for msk in (~ex,ex): lo=V[msk].min(0)-1e-4; hi_=V[msk].max(0)+1e-4; P[msk]=np.round((V[msk]-lo)/(hi_-lo)*65535); boxes.append([lo.tolist(),(hi_-lo).tolist()])
N=S(d['N']); T_=S(d['T']); pi_=S(part); mi=S(mat); A=S(aux); w=np.array([.2126,.7152,.0722])
TL=S(T)@w; SKY=6.; enc=lambda v,sc,q=1023:np.round(np.clip(np.sign(v)*np.sqrt(np.abs(v)/sc),-1,1)*q).astype(np.int64)*(32767//q)
az=np.arange(K)/K*2*np.pi; BL=S(B)@w; sig=[1,.94,.80,.58]; four=[BL.mean(1)]+[2*(BL*f(j*az)).mean(1)*sig[j] for j in (1,2,3) for f in (np.cos,np.sin)]; four=np.stack(four,1)
print('T0 max',TL[:,0].max(),'sunB max',four[:,0].max(),'p99',np.percentile(four[:,0],99)); SB=.03
chS=np.clip(S(T)[:,0]/np.maximum(TL[:,:1],1e-5)/4,0,1); Bm=S(B).mean(1); chB=np.clip(Bm/np.maximum((Bm@w)[:,None],1e-6)/4,0,1)
a5=enc(TL,1.); a6=enc(four[:,:4],SB); a7=np.c_[enc(four[:,4:7],SB),np.zeros(m,np.int64)]; iw=S(isW); W=S(Wt)
a5[iw]=enc(W[iw,0:4],1.); a6[iw]=enc(W[iw,4:8],1.); a7[iw]=enc(W[iw,8:12],1.)
u8=lambda x:np.round(np.clip(x,0,1)*255).astype(np.int64)
sb=np.sqrt(np.clip(four[:,0]/SB,0,1)); a4=np.c_[u8(A[:,0]),u8(np.sqrt(np.clip(A[:,1],0,1))),u8(A[:,5]),u8(sb)]
a8=np.c_[u8(chS[:,0]),u8(chS[:,2]),u8(chB[:,0]),u8(chB[:,2])]
s16=lambda x:np.round(np.clip(x,-1,1)*32767).astype(np.int64); s8=lambda x:np.round(np.clip(x,-1,1)*127).astype(np.int64)
uv=S(d['UV']); 
isuv=np.isin(mi,[MI['dial'],MI['display'],MI['gearwin'],MI['icons'],MI['led'],MI['glyph']]); big=~isuv
# re-centre metric uvs so they fit in +-3.27 m
uvq=np.round(uv*1e4).astype(np.int64); assert np.abs(uvq).max()<32768,np.abs(uvq).max()
sg=S(d['S'])<0
st16=[P[:,0],P[:,1],P[:,2],mi|(pi_<<8)|(sg.astype(np.int64)<<15)]+[s16(oct_(N))[:,i] for i in (0,1)]+[uvq[:,0],uvq[:,1]]+[a[:,i] for a in (a5,a6,a7) for i in range(4)]
st8=[s8(oct_(T_))[:,i] for i in (0,1)]+[s8(oct_(A[:,2:5]))[:,i] for i in (0,1)]+[a4[:,i] for i in range(4)]+[a8[:,i] for i in range(4)]
out=b''
for a in st16: q=np.diff(a,prepend=0)&0xffff; q=np.where(q>=32768,((65536-q)<<1)-1,q<<1)&0xffff; out+=(q&255).astype(np.uint8).tobytes()+(q>>8).astype(np.uint8).tobytes()
for a in st8: out+=(np.diff(a,prepend=0)&255).astype(np.uint8).tobytes()
out+=(code&255).astype(np.uint8).tobytes()+((code>>8)&255).astype(np.uint8).tobytes()+(code>>16).astype(np.uint8).tobytes()
z=zlib.compress(out,9); b=base64.b64encode(z).decode(); open(OUTD+'/cabin.js','w').write('export default "'+b+'"')
json.dump(dict(nv=m,ni=len(I),boxes=boxes,draws=draws,pivots=piv,mats=MATS,parts=PARTS,SB=SB,mirror=mirglass.META),open(OUTD+'/cabin.json','w'),separators=(',',':'))
print('verts',m,'tris',len(I)//3,'raw %.1fMB z %.1fMB js %.1fMB'%(len(out)/1e6,len(z)/1e6,len(b)/1e6)); print(draws)
