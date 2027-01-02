"""Cabin of the model "BMW M4 f82" by Black Snow (sketchfab.com, CC BY 4.0; m4_extract.py, m4_cabin.npz): dash, doors, pillars, headliner, console. Taken over as it is: only long edges are divided
along the curve its normals describe, so that it has round outlines and room for the baked light. Ours stay the steering wheel, the instruments, the centre screen and the panels for radio and air, which live in the game: they are set into its openings."""
import os; import numpy as np, kit
from kit import *
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as _cc
HERE=os.path.dirname(os.path.abspath(__file__)); _m=np.load(HERE+'/m4_cabin.npz')
MAT={'ARm4_common_black':'satin','ARm4_Mpower_en':'satin','ARm4_INT_Decals':'satin','ARm4_main':'satin','ARm4_color_interior':'leatherB','ARm4_common_carbon':'carbon','ARm4_common_chrome':'brushed','ARm4_INTER_tcz':'perf','ARm4_common_metal':'brushed','ARm4_int_seams':'threadR','ARm4_INT_speakers':'grille','ARm4_interior_symbols':None,'ARm4_alcnt':'carpet','ARm4_common_alum':'brushed','ARm4_INT_Belt':'belt','ARm4_interior_black':'leatherB'}
def welded(V,F,tol=4): k=np.unique(np.round(V,tol),axis=0,return_inverse=True)[1].reshape(-1); return k,k[F]
def pieces(V,F):
    k,G=welded(V,F); n=k.max()+1; return _cc(coo_matrix((np.ones(len(G)*2),(np.r_[G[:,0],G[:,1]],np.r_[G[:,1],G[:,2]])),shape=(n,n)),directed=False)[1][G[:,0]]
def divide(P,N,U,M,limit):
    "P,N [n,3,3], U [n,3,2] per corner: every edge longer than limit(mid) gets a point on the curve between its two normals; both neighbours use the same one, so nothing opens"
    for _ in range(6):
        k,G=welded(P.reshape(-1,3),np.arange(len(P)*3).reshape(-1,3),5); a=G; b=G[:,[1,2,0]]; lo,hi=np.minimum(a,b),np.maximum(a,b); key=lo.astype(np.int64)*(k.max()+1)+hi; ue,inv=np.unique(key,return_inverse=True); inv=inv.reshape(-1,3)
        pa,pb=P,P[:,[1,2,0]]; na,nb=N,N[:,[1,2,0]]; d=pb-pa; L=np.linalg.norm(d,axis=2); mid=(pa+pb)/2; off=(np.sum(d*na,2)[...,None]*na-np.sum(d*nb,2)[...,None]*nb)/8*-1
        off*=-1; w=(np.sum(na*nb,2)>.5)[...,None]; off=np.where(w,off,0); m=np.linalg.norm(off,axis=2)[...,None]; off*=np.minimum(1,.12*L[...,None]/np.maximum(m,1e-9))
        so=np.zeros((len(ue),3)); c=np.zeros(len(ue)); np.add.at(so,inv.reshape(-1),off.reshape(-1,3)); np.add.at(c,inv.reshape(-1),1); so/=c[:,None]
        mk=np.zeros(len(ue),bool); np.logical_or.at(mk,inv.reshape(-1),(L>limit(mid)).reshape(-1)); e=mk[inv]
        if not e.any(): break
        Q=mid+so[inv]; NQ=nrm(na+nb); UQ=(U+U[:,[1,2,0]])/2; C=[np.concatenate([P,Q],1),np.concatenate([N,NQ],1),np.concatenate([U,UQ],1)]; out=[]; src=[]
        code=e@np.array([1,2,4])
        T={0:[(0,1,2)],1:[(0,3,2),(3,1,2)],2:[(0,1,4),(0,4,2)],4:[(0,1,5),(5,1,2)],3:[(3,1,4),(0,3,4),(0,4,2)],6:[(5,4,2),(0,1,4),(0,4,5)],5:[(0,3,5),(3,1,5),(5,1,2)],7:[(0,3,5),(3,1,4),(5,4,2),(3,4,5)]}
        for q,ts in T.items():
            i=np.flatnonzero(code==q)
            for t in ts: out.append([c_[i][:,list(t)] for c_ in C]); src.append(i)
        P,N,U=[np.concatenate([o[j] for o in out]) for j in range(3)]; M=M[np.concatenate(src)]
    return P,N,U,M
def put(name,P,N,mat,part='static'):
    "corners with given normals -> OUT; texture coordinates in metres, laid on along the length of the car"
    n=len(P); fn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); ar=np.linalg.norm(fn,axis=1); ok=ar>1e-10; P,N,fn=P[ok],N[ok],fn[ok]; fl=np.sum(fn*N.mean(1),1)<0; P[fl]=P[fl][:,::-1]; N[fl]=N[fl][:,::-1]
    p=P.reshape(-1,3); q=N.reshape(-1,3); a=np.abs(q).copy(); ax=np.argmax(np.abs(np.repeat(N.mean(1),3,0)),axis=1); uv=np.where((ax==0)[:,None],p[:,[2,1]],np.where((ax==1)[:,None],p[:,[0,2]],p[:,[0,1]])); tg=np.where((ax==0)[:,None],[[0,0,1.]],[[1.,0,0]])
    key=np.c_[np.round(p*1e5),np.round(q*200),ax].astype(np.int64); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); q=nrm(q); t=tg-q*np.sum(tg*q,1,keepdims=True); bt=np.where((ax==0)[:,None],[[0,1.,0]],np.where((ax==1)[:,None],[[0,0,1.]],[[0,1.,0]])); s=np.where(np.sum(np.cross(q,t)*bt,1)<0,-1.,1.)
    OUT.append(dict(name=name,V=p[ix],N=q[ix],T=nrm(t[ix]),S=s[ix],UV=uv[ix],F=inv.reshape(-1,3),mat=np.full(len(ix),MI[mat],np.uint8),part=PARTS.index(part)))
def body():
    V=_m['V'].astype(float).copy(); F=_m['F']; N=nrm(_m['N'].astype(float)); M=_m['M']; O=_m['O']; mats=[str(a) for a in _m['mats']]; names=[str(a) for a in _m['names']]
    # above the sill the glass of our windscreen leans back more: the top goes with it
    lean=lambda p:.118*smooth_(p[...,1],1.02,1.30)*(1-smooth_(p[...,2],.3,.9)); V[:,2]+=lean(V); V[:,1]+=.012*smooth_(V[:,1],1.02,1.30)
    c=pieces(_m['V'].astype(float),F); cen=V[F].mean(1); lo=np.full((c.max()+1,3),9.); hi=-lo; np.minimum.at(lo,c,V[F].min(1)); np.maximum.at(hi,c,V[F].max(1)); mid=((lo+hi)/2)[c]; sz=(hi-lo)[c]; hm=[mats[i] for i in M]; nm=np.array([names[i] for i in O])
    box=lambda p,a,b:((p>a)&(p<b)).all(1)
    drop=np.array([h not in MAT or MAT[h] is None for h in hm])|np.array(['mirror' in n or 'etkc' in n for n in nm]); dec=np.array([h in('ARm4_INT_Decals','ARm4_common_metal','ARm4_common_black') for h in hm])
    drop|=dec&box(mid,(-.56,.86,-.66),(-.16,1.03,-.55))&box(sz,(0,0,0),(.13,.10,.05))                 # dials: ours go there
    drop|=(dec|np.array(['symbols' in h or 'chrome' in h for h in hm])|box(sz,(0,0,0),(.05,.05,.05)))&box(mid,(-.18,.752,-.57),(.19,.872,-.44))                                              # panels for radio and air: ours go there
    P,N,U,M_=divide(V[F][~drop],N[~drop],np.zeros((int((~drop).sum()),3,2)),np.arange(len(F))[~drop],lambda p:np.where(p[...,2]<.25,.028,.075)); h=np.array(hm)[M_]; o=nm[M_]; y=V[F].mean(1)[M_]
    mt=np.array([MAT[a] for a in h]); blk=h=='ARm4_interior_black'; pl=sz[M_]; mt[o=='ARm4_interior_upper_trim_black_ARm4_common_black_0']='carbon'; mt[(o=='ARm4_interior_trim_black_ARm4_INT_Decals_0')&(pl[:,0]>.19)&(y[:,1]<.95)&(y[:,2]>-.64)]='anod'; mt[np.char.find(o,'doorpanel')>=0]=np.where(mt[np.char.find(o,'doorpanel')>=0]=='satin','leatherB',mt[np.char.find(o,'doorpanel')>=0])
    for a in np.unique(mt): k=mt==a; put('m4_'+a,P[k].copy(),N[k].copy(),str(a))
def smooth_(x,a,b): t=np.clip((A(x,float)-a)/(b-a),0,1); return t*t*(3-2*t)
def carry(ds,A4):
    "move pieces of ours by an affine map: where they stood -> into the opening of the model"
    I=np.linalg.inv(A4[:3,:3]).T
    for d in ds: d['V']=d['V']@A4[:3,:3].T+A4[:3,3]; d['N']=nrm(d['N']@I.T); t=d['T']@A4[:3,:3].T; d['T']=nrm(t-d['N']*np.sum(t*d['N'],1,keepdims=True))
def scale(x,y,z): return np.diag([x,y,z,1.])
CL=frame((-.3548,.9410,-.6085),(0,.242,.970))                         # the plane of the dials in the model
def instruments():
    import parts_cluster as pc, parts_dash as pd, dash_core as dc
    a=len(OUT); pc.panel(); pc.arcs(); pc.needles(); k=.995; carry(OUT[a:],CL@scale(k,k,1)@trans(0,-dc.DY,0)@np.linalg.inv(dc.CF))
    for p,x in (('nSpd',-dc.DX),('nRpm',dc.DX),('nFuel',0),('nOil',0)): pd.PIV[p]=CL@trans(x*k,0,.0036 if x else 0)
SP=frame((.0025,.8700,-.5205),(-.117*.978,.208,.978*.993))             # the plane of the panels, upper edge
def panels():
    import parts_stack as ps, dash_core as dc
    a=len(OUT); ps.build(); keep=[]; gl=[]
    for d in OUT[a:]:
        n=d['name']
        if n in('stack','cl_glass','td') or n.startswith(('st_','kn_','sl_')) and n!='st_low': keep.append(d)
        elif n=='glyph':
            c=d['V'].mean(0)
            if abs(c[0])<.16 and c[1]<.815: keep.append(d)
            elif abs(c[0])<.05: gl.append(d)
    del OUT[a:]; carry(keep,SP@scale(1.040,.976,1)@np.linalg.inv(dc.SF)); OUT.extend(keep)
    for d,to in zip(sorted(gl,key=lambda d:-d['V'][:,1].mean()),((.0005,.9285,-.5275),(.0005,.9075,-.5232))): d['V']=d['V']-(d['V'].min(0)+d['V'].max(0))/2+A(to)+SP[:3,2]*.0015; OUT.append(d)
    if len(gl)>1: d=OUT[-1]; v=d['V']; v[:,2]=-.5176-.56*(v[:,1]-.908)+.0008; d['N'][:]=nrm(A([-.06,.56,1.]))      # the lower key leans back more
SCR=frame((.0175,.9797,-.6328),(-.126,.265,.956))
def screen(aw,ah):
    import parts_stack as ps; w,h=.2216,.0830; k=min(w/aw,h/ah)*.985; plate('scr_back',rrect(w*.998,h*.998,.001,2),'gloss',.002,bevel=.0002,segs=1,M=SCR@trans(0,0,-.0004)); ps.grid_quad('screen',aw*k,ah*k,SCR@trans(0,0,.0006),'display',ATLAS['display']['screen'],ATLAS['display']['size'],26,14,z=.00002)
def sel(n): names=[str(a)[5:] for a in _m['names']]; f=_m['O']==names.index(n); return f
def raw(n): f=sel(n); return _m['V'].astype(float)[_m['F'][f]],nrm(_m['N'][f].astype(float)),_m['F'][f]
def mirrors():
    "door mirrors and the one inside: shells of the model; their glass keeps the turn to our driver"
    import parts_inmir as mi, parts_dash as pd, parts_mirror as pm
    for sg,s in ((1,'R'),(-1,'L')):
        for n,mt in (('common_black','satin'),('common_carbon','carbon')):
            P,N,_=raw('mirror_%s_carbon_ARm4_%s_0'%(s,n)); P,N,U,M=divide(P,N,np.zeros((len(P),3,2)),np.arange(len(P)),lambda p:np.full(p.shape[:-1],.016)); put('mhouse',P,N,mt,'ext')
        # the glass lies as in the model; its normals are those of a glass turned to our driver, so that it shows the same stretch of road behind as before
        P,N,f=raw('mirror_%s_carbon_mirror_0'%s); c=P.reshape(-1,3).mean(0); nn=nrm(np.cross(P[0,1]-P[0,0],P[0,2]-P[0,0])); nn=nn*np.sign(nn[2]); eye=A([-.37,1.10,.11]); c0=A([sg*.9433,.9573,-.5491]); n0=(pm.HF@pm.GR)[:3,2]*[sg,1,1]; v=nrm(c0-eye); d=v-2*(v@n0)*n0; n=nrm(d-nrm(c-eye))
        P,N,U,M=divide(P+nn*.0012,np.broadcast_to(nn,P.shape).copy(),np.zeros((len(P),3,2)),np.arange(len(P)),lambda p:np.full(p.shape[:-1],.03)); put('mglass',P,N,'mirror','ext'); OUT[-1]['N'][:]=n; print('mirror',s,n.round(3),'looks',d.round(3))
    P,N,_=raw('interior_mirror_mirror_0'); c=(P.reshape(-1,3).min(0)+P.reshape(-1,3).max(0))/2; n=A([0,-.032,.999]); S=frame(c,n); B=mi.F@np.linalg.inv(S); g=np.unique(np.round(xf(np.linalg.inv(S),P.reshape(-1,3))[:,:2],5),axis=0)
    from scipy.spatial import ConvexHull; h=g[ConvexHull(g).vertices]; G=rs_(h,120); nG=len(G); i=np.arange(nG); j=(i+1)%nG; at=lambda p:np.c_[p,np.full(len(p),.0006)]; In=G*(1-np.minimum(.0011/np.linalg.norm(G,axis=1),.3))[:,None]
    add('mir_glass',np.r_[at(In),at(G),[[0,0,.0006]]],np.r_[np.stack([i,j,np.full(nG,2*nG)],1),np.stack([nG+i,nG+j,j],1),np.stack([nG+i,j,i],1)],'mirror',M=mi.F,UV=np.r_[np.zeros((nG,2)),np.tile([[0,1.]],(nG,1)),[[0,0]]]); pd.PIV['mirror']=mi.F; mi.G=G
    P,N,_=raw('interior_mirror_ARm4_common_black_0'); P=xf(B,P.reshape(-1,3)).reshape(P.shape); N=(N.reshape(-1,3)@B[:3,:3].T).reshape(N.shape); P,N,U,M=divide(P,N,np.zeros((len(P),3,2)),np.arange(len(P)),lambda p:np.full(p.shape[:-1],.010)); put('mir_shell',P,N,'satin')
def rs_(h,n): p=np.r_[h,h[:1]]; t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; u=np.linspace(0,t[-1],n,endpoint=False); return np.stack([np.interp(u,t,p[:,i]) for i in (0,1)],1)
def rest():
    "what stays of our own body: seats, the driver's shadow, blinds against light from below and behind"
    import parts_cabin as pb, body_seat as bs; bs.seats(); pb.driver(); a=len(OUT); pb.shell(None); OUT[a:]=[d for d in OUT[a:] if d['name'] not in('dend','gapf')]
def build(): body(); instruments(); panels(); screen(*ATLAS["display"]["screenSize"]); mirrors(); rest()
