// Cabin light baker. gcc -O3 -march=native -ffast-math -fopenmp bake.c -o bake -lm
// in: raw file (see bake.py) ; out: per-vertex transfer floats
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
typedef struct{float x,y,z;}v3; typedef unsigned u32;
static inline v3 V(float a,float b,float c){v3 r={a,b,c};return r;} static inline v3 add(v3 a,v3 b){return V(a.x+b.x,a.y+b.y,a.z+b.z);} static inline v3 sub(v3 a,v3 b){return V(a.x-b.x,a.y-b.y,a.z-b.z);} static inline v3 mul(v3 a,float s){return V(a.x*s,a.y*s,a.z*s);} static inline float dot(v3 a,v3 b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline v3 cross(v3 a,v3 b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);} static inline v3 norm(v3 a){return mul(a,1/sqrtf(dot(a,a)+1e-30f));}
typedef struct{v3 lo;u32 a;v3 hi;u32 n;}Node; // n>0 leaf: first a; else children a,a+1
typedef struct{v3 p,e1,e2;u32 id;}Tri;
typedef struct{Node*nd;Tri*t;int nn,nt;}BVH;
static void grow(v3*lo,v3*hi,v3 p){lo->x=fminf(lo->x,p.x);lo->y=fminf(lo->y,p.y);lo->z=fminf(lo->z,p.z);hi->x=fmaxf(hi->x,p.x);hi->y=fmaxf(hi->y,p.y);hi->z=fmaxf(hi->z,p.z);}
static float area(v3 lo,v3 hi){v3 d=sub(hi,lo);if(d.x<0)return 0;return d.x*d.y+d.y*d.z+d.z*d.x;}
static v3*C_,*LO_,*HI_;static u32*IX;
static void split(BVH*b,int ni,int a,int n){Node*N=&b->nd[ni];v3 lo=V(1e9,1e9,1e9),hi=V(-1e9,-1e9,-1e9),cl=lo,ch=hi;for(int i=a;i<a+n;i++){u32 t=IX[i];grow(&lo,&hi,LO_[t]);grow(&lo,&hi,HI_[t]);grow(&cl,&ch,C_[t]);}
 N->lo=lo;N->hi=hi;N->a=a;N->n=n;if(n<=3)return;float best=1e30;int bx=-1,bs=0;v3 cd=sub(ch,cl);
 for(int ax=0;ax<3;ax++){float c0=((float*)&cl)[ax],e=((float*)&cd)[ax];if(e<1e-9)continue;enum{B=16};int cnt[B]={0};v3 bl[B],bh[B];for(int i=0;i<B;i++)bl[i]=V(1e9,1e9,1e9),bh[i]=V(-1e9,-1e9,-1e9);
  for(int i=a;i<a+n;i++){u32 t=IX[i];int k=(int)((((float*)&C_[t])[ax]-c0)/e*B*.9999f);cnt[k]++;grow(&bl[k],&bh[k],LO_[t]);grow(&bl[k],&bh[k],HI_[t]);}
  float ra[B];int rc[B];v3 l=V(1e9,1e9,1e9),h=V(-1e9,-1e9,-1e9);int c=0;for(int i=B-1;i>0;i--){if(cnt[i]){grow(&l,&h,bl[i]);grow(&l,&h,bh[i]);}c+=cnt[i];ra[i]=area(l,h);rc[i]=c;}l=V(1e9,1e9,1e9);h=V(-1e9,-1e9,-1e9);c=0;
  for(int i=0;i<B-1;i++){if(cnt[i]){grow(&l,&h,bl[i]);grow(&l,&h,bh[i]);}c+=cnt[i];float s=area(l,h)*c+ra[i+1]*rc[i+1];if(c&&rc[i+1]&&s<best){best=s;bx=ax;bs=i;}}}
 int m;if(bx<0){if(n<=8)return;m=a+n/2;}else{if(best>=area(lo,hi)*n&&n<=6)return;float c0=((float*)&cl)[bx],e=((float*)&cd)[bx];int i=a,j=a+n-1;while(i<=j){int k=(int)((((float*)&C_[IX[i]])[bx]-c0)/e*16*.9999f);if(k<=bs)i++;else{u32 t=IX[i];IX[i]=IX[j];IX[j]=t;j--;}}m=i;}
 int c=b->nn;b->nn+=2;b->nd[ni].a=c;b->nd[ni].n=0;split(b,c,a,m-a);split(b,c+1,m,a+n-m);}
static BVH build(v3*P,u32*F,u32*ids,int n){BVH b;b.nd=malloc(sizeof(Node)*(2*n+2));b.t=malloc(sizeof(Tri)*(n+1));b.nt=n;b.nn=1;C_=malloc(12*n+12);LO_=malloc(12*n+12);HI_=malloc(12*n+12);IX=malloc(4*n+4);
 for(int i=0;i<n;i++){u32 f=ids[i];v3 l=V(1e9,1e9,1e9),h=V(-1e9,-1e9,-1e9);for(int k=0;k<3;k++)grow(&l,&h,P[F[3*f+k]]);LO_[i]=l;HI_[i]=h;C_[i]=mul(add(l,h),.5f);IX[i]=i;}if(n)split(&b,0,0,n);else b.nn=0;
 for(int i=0;i<n;i++){u32 f=ids[IX[i]];v3 a=P[F[3*f]];b.t[i]=(Tri){a,sub(P[F[3*f+1]],a),sub(P[F[3*f+2]],a),f};}free(C_);free(LO_);free(HI_);free(IX);return b;}
typedef struct{float t,u,v;u32 f;int back;}Hit;
static inline float box(const Node*n,v3 o,v3 id,float tm){float a=(n->lo.x-o.x)*id.x,b=(n->hi.x-o.x)*id.x,c=(n->lo.y-o.y)*id.y,d=(n->hi.y-o.y)*id.y,e=(n->lo.z-o.z)*id.z,f=(n->hi.z-o.z)*id.z;float t0=fmaxf(fmaxf(fminf(a,b),fminf(c,d)),fmaxf(fminf(e,f),0)),t1=fminf(fminf(fmaxf(a,b),fmaxf(c,d)),fminf(fmaxf(e,f),tm));return t0<=t1?t0:1e30f;}
static int trace(const BVH*b,v3 o,v3 d,Hit*h,int any){if(!b->nn)return 0;v3 id=V(1/(fabsf(d.x)<1e-9f?1e-9f:d.x),1/(fabsf(d.y)<1e-9f?1e-9f:d.y),1/(fabsf(d.z)<1e-9f?1e-9f:d.z));u32 st[96];int sp=0,hit=0;u32 cur=0;if(box(&b->nd[0],o,id,h->t)>1e29f)return 0;
 for(;;){const Node*n=&b->nd[cur];if(n->n){for(u32 i=n->a;i<n->a+n->n;i++){const Tri*t=&b->t[i];v3 p=cross(d,t->e2);float det=dot(t->e1,p);if(fabsf(det)<1e-14f)continue;float iv=1/det;v3 s=sub(o,t->p);float u=dot(s,p)*iv;if(u<0||u>1)continue;v3 q=cross(s,t->e1);float v=dot(d,q)*iv;if(v<0||u+v>1)continue;float tt=dot(t->e2,q)*iv;if(tt>1e-5f&&tt<h->t){h->t=tt;h->u=u;h->v=v;h->f=t->id;h->back=det<0;hit=1;if(any)return 1;}}
  if(!sp)break;cur=st[--sp];}
  else{const Node*l=&b->nd[n->a];float a=box(l,o,id,h->t),c=box(l+1,o,id,h->t);u32 x=n->a,y=n->a+1;if(a>c){float t=a;a=c;c=t;x=n->a+1;y=n->a;}if(a>1e29f){if(!sp)break;cur=st[--sp];}else{cur=x;if(c<1e29f)st[sp++]=y;}}}
 return hit;}
static float WM[16],WI[16];static v3 xp(const float*m,v3 p){return V(m[0]*p.x+m[1]*p.y+m[2]*p.z+m[3],m[4]*p.x+m[5]*p.y+m[6]*p.z+m[7],m[8]*p.x+m[9]*p.y+m[10]*p.z+m[11]);} static v3 xd(const float*m,v3 p){return V(m[0]*p.x+m[1]*p.y+m[2]*p.z,m[4]*p.x+m[5]*p.y+m[6]*p.z,m[8]*p.x+m[9]*p.y+m[10]*p.z);}
static void rotw(float th,float*R){ // rotation by th about wheel axis in car space: M*Rz*inv
 float c=cosf(th),s=sinf(th);float Z[16]={c,-s,0,0,s,c,0,0,0,0,1,0,0,0,0,1},T[16];for(int i=0;i<4;i++)for(int j=0;j<4;j++){float a=0;for(int k=0;k<4;k++)a+=Z[i*4+k]*WI[k*4+j];T[i*4+j]=a;}for(int i=0;i<4;i++)for(int j=0;j<4;j++){float a=0;for(int k=0;k<4;k++)a+=WM[i*4+k]*T[k*4+j];R[i*4+j]=a;}}
static BVH S,W; static int scene(v3 o,v3 d,Hit*h,const float*Ri,int any){int a=trace(&S,o,d,h,any);if(any&&a)return 1;if(Ri){v3 o2=xp(Ri,o),d2=xd(Ri,d);a|=trace(&W,o2,d2,h,any);}else a|=trace(&W,o,d,h,any);return a;}
static void onb(v3 n,v3*a,v3*b){v3 h=fabsf(n.y)<.9f?V(0,1,0):V(1,0,0);*a=norm(cross(h,n));*b=cross(n,*a);}
#define K 16
int main(int c,char**v){int NR=atoi(v[3]),NB=atoi(v[4]);FILE*f=fopen(v[1],"rb");int hd[4];fread(hd,4,4,f);int nv=hd[0],nf=hd[1],nm=hd[2];v3*P=malloc(12L*nv),*N=malloc(12L*nv);u32*F=malloc(12L*nf);unsigned char*mat=malloc(nv),*grp=malloc(nv);float*alb=malloc(12L*nm);
 fread(P,12,nv,f);fread(N,12,nv,f);fread(F,12,nf,f);fread(mat,1,nv,f);fread(grp,1,nv,f);fread(alb,12,nm,f);fread(WM,4,16,f);fread(WI,4,16,f);fclose(f); // grp: 0 static 1 wheel 2 ext 3 hidden 4 not an occluder
 u32*a=malloc(4L*nf),*b=malloc(4L*nf);int na=0,nb=0;for(int i=0;i<nf;i++){int g=grp[F[3*i]];if(g==4)continue;if(g==1)b[nb++]=i;else a[na++]=i;}S=build(P,F,a,na);W=build(P,F,b,nb);fprintf(stderr,"bvh %d %d\n",S.nn,W.nn);
 v3*smp=malloc(12L*NR);for(int i=0;i<NR;i++){double u=(i+.5)/NR,w=fmod(i*0.6180339887498949+.13,1);float r=sqrtf(u),p=2*M_PI*w;smp[i]=V(r*cosf(p),r*sinf(p),sqrtf(1-u));}
 v3*smb=malloc(12L*NB);for(int i=0;i<NB;i++){double u=(i+.5)/NB,w=fmod(i*0.6180339887498949+.13,1);float r=sqrtf(u),p=2*M_PI*w;smb[i]=V(r*cosf(p),r*sinf(p),sqrtf(1-u));}
 v3 sun[K];for(int k=0;k<K;k++){float az=k*2*M_PI/K;sun[k]=V(cosf(.157)*sinf(az),sinf(.157),-cosf(.157)*cosf(az));}
 enum{Q=12};float*T=calloc(nv,4*Q),*T2=calloc(nv,4*Q),*D=calloc(nv,4*Q),*aux=calloc(nv,4*8);float*Sk=calloc(nv,4*K),*B=calloc(nv,4*K*3),*B2=calloc(nv,4*K*3),*BT=calloc(nv,4*K*3); // T: rgb x4
 double t0=omp_get_wtime();const float GT=.84f;
 // a fifth argument: one byte per vertex (1: work it out) and the finished light of all the others, see rebake.py. What did not change keeps its light and lights the rest
 unsigned char*todo=malloc(nv);memset(todo,1,nv);float*KW=0;int part=c>5;if(part){FILE*g=fopen(v[5],"rb");KW=malloc(48L*nv);size_t z=fread(todo,1,nv,g)+fread(D,4*Q,nv,g)+fread(aux,32,nv,g)+fread(BT,4*K*3,nv,g)+fread(KW,48,nv,g)+fread(Sk,4*K,nv,g);fclose(g);if(z!=6L*nv)return 2;}
 // mean edge length per vertex: an occluder that hangs closer than the mesh can resolve would smear a dark blot over the whole triangle
 float*EL=calloc(nv,4),*Cv=calloc(nv,4);{float*w=calloc(nv,4);for(int i=0;i<nf;i++)for(int e=0;e<3;e++){int p=F[3*i+e],q=F[3*i+(e+1)%3];v3 d=sub(P[p],P[q]);float l=sqrtf(dot(d,d));EL[p]+=l;EL[q]+=l;w[p]+=1;w[q]+=1;}for(int i=0;i<nv;i++)if(w[i]>0)EL[i]/=w[i];free(w);}
 #pragma omp parallel for schedule(dynamic,256)
 for(int i=0;i<nv;i++){if(!todo[i])continue;v3 n=N[i],o=add(P[i],mul(n,.0004f)),x,y;onb(n,&x,&y);float t[4]={0},ao=0,bk=0,ap=0,cn=0,cv=0;v3 bn=V(0,0,0);for(int s=0;s<NR;s++){v3 d=add(add(mul(x,smp[s].x),mul(y,smp[s].y)),mul(n,smp[s].z));Hit h={1e9f};int q=scene(o,d,&h,0,0);if(smp[s].z>.7f){cn+=1;if(q&&h.t<.35f*EL[i])cv+=1;}if(!q){t[0]+=1;t[1]+=d.x;t[2]+=d.y;t[3]+=d.z;}else{ao+=fmaxf(0,1-h.t/.09f);if(h.back&&h.t<.05f)bk+=1;}if(!q||h.t>.22f){bn=add(bn,d);ap+=1;}}
  float g=grp[i]==2?1:GT;for(int k=0;k<4;k++)for(int q=0;q<3;q++)D[i*Q+k*3+q]=t[k]*g/NR;aux[i*8]=1-ao/NR;aux[i*8+1]=t[0]/NR;bn=norm(bn);aux[i*8+2]=bn.x;aux[i*8+3]=bn.y;aux[i*8+4]=bn.z;aux[i*8+5]=ap/NR;aux[i*8+6]=bk/NR;Cv[i]=cn>0?cv/cn:0;
  for(int k=0;k<K;k++){float l=dot(n,sun[k]);if(l<=0)continue;float vis=0;for(int j=0;j<4;j++){v3 a_,b_;onb(sun[k],&a_,&b_);float w=.035f;v3 d=norm(add(sun[k],add(mul(a_,((j&1)-.5f)*w*2),mul(b_,((j>>1)-.5f)*w))));Hit h={1e9f};if(!scene(add(P[i],mul(n,.0015f)),d,&h,0,1))vis+=.25f;}Sk[i*K+k]=vis*l*g;}}
 fprintf(stderr,"direct %.0fs\n",omp_get_wtime()-t0);
 // fill vertices buried in other geometry from their mesh neighbours
 {unsigned char*bad=malloc(nv);int nbd=0;for(int i=0;i<nv;i++){bad[i]=todo[i]&&(aux[i*8+6]>.30f||(grp[i]!=1&&Cv[i]>.6f));nbd+=bad[i];}for(int it=0;it<12;it++){float*ac=calloc(nv,4*(Q+K+8));float*w=calloc(nv,4);for(int i=0;i<nf;i++)for(int e=0;e<3;e++){int p=F[3*i+e],q=F[3*i+(e+1)%3];for(int z=0;z<2;z++){if(bad[p]&&!bad[q]){float*r=ac+(long)p*(Q+K+8);for(int k=0;k<Q;k++)r[k]+=D[q*Q+k];for(int k=0;k<K;k++)r[Q+k]+=Sk[q*K+k];for(int k=0;k<8;k++)r[Q+K+k]+=aux[q*8+k];w[p]+=1;}int s=p;p=q;q=s;}}
   int ch=0;for(int i=0;i<nv;i++)if(w[i]>0){float*r=ac+(long)i*(Q+K+8);for(int k=0;k<Q;k++)D[i*Q+k]=r[k]/w[i];for(int k=0;k<K;k++)Sk[i*K+k]=r[Q+k]/w[i];for(int k=0;k<8;k++)aux[i*8+k]=r[Q+K+k]/w[i];bad[i]=0;ch++;}free(ac);free(w);if(!ch)break;}fprintf(stderr,"buried %d\n",nbd);free(bad);}
 memcpy(T,D,4L*nv*Q);float*prev=malloc(4L*nv*Q);memcpy(prev,D,4L*nv*Q);
 if(part)for(long i=0;i<nv;i++)for(int k=0;k<K;k++)for(int q=0;q<3;q++){B[(i*K+k)*3+q]=Sk[i*K+k]*.3183f+(todo[i]?0:BT[(i*K+k)*3+q]);if(todo[i])BT[(i*K+k)*3+q]=0;}
 for(int bounce=0;bounce<2;bounce++){memset(T2,0,4L*nv*Q);memset(B2,0,4L*nv*K*3);
  #pragma omp parallel for schedule(dynamic,256)
  for(int i=0;i<nv;i++){if(!todo[i])continue;v3 n=N[i],o=add(P[i],mul(n,.0004f)),x,y;onb(n,&x,&y);float t[Q]={0},bb[K*3]={0};for(int s=0;s<NB;s++){v3 d=add(add(mul(x,smb[s].x),mul(y,smb[s].y)),mul(n,smb[s].z));Hit h={1e9f};if(!scene(o,d,&h,0,0))continue;u32*fi=F+3*h.f;float w[3]={1-h.u-h.v,h.u,h.v};const float*al=alb+3*mat[fi[0]];
    for(int j=0;j<3;j++){const float*p=prev+(long)fi[j]*Q;for(int k=0;k<4;k++)for(int q=0;q<3;q++)t[k*3+q]+=w[j]*p[k*3+q]*al[q];if(!bounce&&!part){const float*sk=Sk+(long)fi[j]*K;for(int k=0;k<K;k++){float e=w[j]*sk[k]*.3183f;bb[k*3]+=e*al[0];bb[k*3+1]+=e*al[1];bb[k*3+2]+=e*al[2];}}else{const float*sk=B+(long)fi[j]*K*3;for(int k=0;k<K*3;k++)bb[k]+=w[j]*sk[k]*al[k%3];}}}
   for(int k=0;k<Q;k++)T2[i*Q+k]=t[k]/NB;for(int k=0;k<K*3;k++)B2[(long)i*K*3+k]=bb[k]/NB;}
  if(part){for(long i=0;i<nv;i++)if(todo[i]){for(int k=0;k<Q;k++)prev[i*Q+k]=T[i*Q+k]=D[i*Q+k]+T2[i*Q+k];for(int k=0;k<K*3;k++){BT[i*K*3+k]=B2[i*K*3+k];B[i*K*3+k]=Sk[i*K+k/3]*.3183f+B2[i*K*3+k];}}fprintf(stderr,"pass %d %.0fs\n",bounce,omp_get_wtime()-t0);continue;}
  for(long i=0;i<(long)nv*Q;i++)T[i]+=T2[i];memcpy(prev,T2,4L*nv*Q);for(long i=0;i<(long)nv*K*3;i++)BT[i]+=B2[i];memcpy(B,B2,4L*nv*K*3);fprintf(stderr,"bounce %d %.0fs\n",bounce,omp_get_wtime()-t0);}
 // wheel group: 8 angles, direct + one gather with the static solution; stored as A + B cos + C sin of luminance
 float*Wt=calloc(nv,4*12);enum{J=8};float Rm[J][16],Ri[J][16];for(int j=0;j<J;j++){rotw(j*2*M_PI/J,Rm[j]);rotw(-j*2*M_PI/J,Ri[j]);}
 #pragma omp parallel for schedule(dynamic,64)
 for(int i=0;i<nv;i++){if(!todo[i]){memcpy(Wt+(long)i*12,KW+(long)i*12,48);continue;}if(grp[i]!=1)continue;for(int j=0;j<J;j++){v3 n=xd(Rm[j],N[i]),o=add(xp(Rm[j],P[i]),mul(n,.0004f)),x,y;onb(n,&x,&y);float t[4]={0};for(int s=0;s<NB;s++){v3 d=add(add(mul(x,smb[s].x),mul(y,smb[s].y)),mul(n,smb[s].z));Hit h={1e9f};if(!scene(o,d,&h,Ri[j],0)){t[0]+=GT;t[1]+=GT*d.x;t[2]+=GT*d.y;t[3]+=GT*d.z;}else{u32*fi=F+3*h.f;const float*al=alb+3*mat[fi[0]];float w[3]={1-h.u-h.v,h.u,h.v};for(int e=0;e<3;e++)for(int k=0;k<4;k++)for(int q=0;q<3;q++)t[k]+=w[e]*T[(long)fi[e]*Q+k*3+q]*al[q]*(q==0?.2126f:q==1?.7152f:.0722f);}}
   float th=j*2*M_PI/J;for(int k=0;k<4;k++){float z=t[k]/NB/J;Wt[i*12+k]+=z;Wt[i*12+4+k]+=2*z*cosf(th);Wt[i*12+8+k]+=2*z*sinf(th);}}}
 fprintf(stderr,"wheel %.0fs\n",omp_get_wtime()-t0);
 f=fopen(v[2],"wb");fwrite(T,4*Q,nv,f);fwrite(aux,32,nv,f);fwrite(BT,4*K*3,nv,f);fwrite(Wt,48,nv,f);fwrite(Sk,4*K,nv,f);fclose(f);return 0;}
