// Rays against the cabin mesh: rays mesh.bin rays.bin out.bin [any]. gcc -O3 -march=native -ffast-math -fopenmp rays.c -o rays -lm
// rays mesh.bin points.bin out.bin light N: what light from the windows arrives at points (int n; float p[3], normal[3], view ray[3], roughness each) -> float diffuse left, right, gloss left, right: share of the directions that leave the cabin, by the side they leave to
// mesh.bin: int nv, nf; float V[nv][3]; uint F[nf][3]. rays.bin: int n; float o[3], d[3] each. out.bin: per ray float t (1e9 = nothing hit), uint triangle, float u, v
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
static float rad(v3 d){float u=d.y*6;u=u<-1?-1:u>1?1:u;return .62f+.38f*u;} // land below the horizon is darker than the sky
static void sum(const BVH*b,v3 p,v3 d,float w,float*l,float*r){Hit h={1e9f};if(trace(b,p,d,&h,1))return;float x=.5f+.8f*d.x;x=x<0?0:x>1?1:x;w*=rad(d);*l+=w*(1-x);*r+=w*x;}
static void light(const BVH*b,const float*q,int N,int seed,float*o){v3 p=V(q[0],q[1],q[2]),n=V(q[3],q[4],q[5]),v=V(q[6],q[7],q[8]);float a=q[9]*q[9];v3 h=fabsf(n.y)<.9f?V(0,1,0):V(1,0,0),x=norm(cross(h,n)),y=cross(n,x);p=add(p,mul(n,.0006f));float s0=((seed*2654435761u)>>8)/16777216.f,D[4]={0};
 for(int i=0;i<N;i++){float u=(i+.5f)/N,w=fmodf(i*.61803399f+s0,1),f=w*6.2831853f,r=sqrtf(u);v3 d=add(add(mul(x,r*cosf(f)),mul(y,r*sinf(f))),mul(n,sqrtf(1-u)));sum(b,p,d,1.f/N,&D[0],&D[1]);
  float c2=(1-u)/(1+(a*a-1)*u),ct=sqrtf(c2),st=sqrtf(1-c2);v3 m=add(add(mul(x,st*cosf(f)),mul(y,st*sinf(f))),mul(n,ct));float k=-2*dot(v,m);v3 g=add(v,mul(m,k));float nl=dot(n,g);if(nl>0){float c=1-fabsf(dot(v,m)),F=.04f+.96f*c*c*c*c*c;sum(b,p,g,F/N,&D[2],&D[3]);}}
 for(int i=0;i<4;i++)o[i]=D[i];}
int main(int c,char**v){FILE*f=fopen(v[1],"rb");int h[2];fread(h,4,2,f);v3*P=malloc(12L*h[0]);u32*F=malloc(12L*h[1]);fread(P,12,h[0],f);fread(F,12,h[1],f);fclose(f);u32*id=malloc(4L*h[1]);for(int i=0;i<h[1];i++)id[i]=i;BVH b=build(P,F,id,h[1]);int n;f=fopen(v[2],"rb");fread(&n,4,1,f);if(c>5){int N=atoi(v[5]);float*q=malloc(40L*n),*o=malloc(16L*n);fread(q,40,n,f);fclose(f);
 #pragma omp parallel for schedule(dynamic,256)
 for(int i=0;i<n;i++)light(&b,q+10*i,N,i,o+4*i);
 f=fopen(v[3],"wb");fwrite(o,16,n,f);fclose(f);return 0;}v3*R=malloc(24L*n);fread(R,24,n,f);fclose(f);
 float*o=malloc(16L*n);int any=c>4;
 #pragma omp parallel for schedule(dynamic,1024)
 for(int i=0;i<n;i++){Hit q={1e9f};trace(&b,R[2*i],R[2*i+1],&q,any);o[4*i]=q.t;((u32*)o)[4*i+1]=q.f;o[4*i+2]=q.u;o[4*i+3]=q.v;}
 f=fopen(v[3],"wb");fwrite(o,16,n,f);fclose(f);return 0;}
