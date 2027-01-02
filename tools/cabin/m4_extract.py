"""python3 m4_extract.py <scene.npz from Blender> -> m4_cabin.npz: the cabin of the model "BMW M4 f82" by Black Snow (sketchfab.com, CC BY 4.0), see assets/CREDITS.md.
Only moved as a whole so that its steering wheel hub lies where ours is; the top of the windscreen leans back to meet our glass."""
import sys,os; import numpy as np
m=np.load(sys.argv[1]); V,F,N,UV,M,O=m['V'],m['F'],m['N'],m['UV'],m['M'],m['O']; names=[str(a) for a in m['names']]; mats=[str(a) for a in m['mats']]
# trim: the plain set knows which faces are trim and which are vent frames
W=('ARm4_interior_','ARm4_doorpanel_','ARm4_sunvisor','ARm4_seats_R','ARm4_door_'); NO=('_forged','trim_carbon_ARm4','console_trim_ARm4','interior_mirror_carbon','etk','handle_carbon','badge','Badge','door_L_ARm4_main','door_R_ARm4_main','hazard','pad_0','rgb')
T=lambda v:np.stack([-v[...,0],v[...,2],v[...,1]],-1); V=T(V)+[0,-.0272,-.1884]; N=T(N)
k=np.zeros(len(F),bool); far=k.copy()
for i,n in enumerate(names):
    if n.startswith(W) and not any(a in n for a in NO): k|=O==i
    if n.startswith(('ARm4_mirror_L','ARm4_mirror_R')): far|=O==i
c=V[F].mean(1); k&=(c[:,2]<1.95)&(c[:,1]>.2)&(c[:,2]>-1.12)&(np.abs(c[:,0])<.80); k|=far; F,N,UV,M,O=F[k],N[k],UV[k],M[k],O[k]
u,i=np.unique(F,return_inverse=True); um=np.unique(M); uo=np.unique(O)
np.savez_compressed(os.path.dirname(os.path.abspath(__file__))+'/m4_cabin.npz',V=V[u].astype(np.float32),F=i.reshape(F.shape).astype(np.int32),N=np.round(N*127).astype(np.int8),UV=UV.astype(np.float16),M=np.searchsorted(um,M).astype(np.int8),O=np.searchsorted(uo,O).astype(np.int8),mats=[mats[j] for j in um],names=[names[j] for j in uo])
print(len(F),[mats[j] for j in um],[names[j][5:] for j in uo])
