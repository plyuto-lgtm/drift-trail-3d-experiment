// Dijkstra over (x,z,heading) on the lifted torus: class (+1,-2). plan nat.f32 outdir
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
typedef float f32;
static inline f32 smp(const f32*a,int n,f32 x,f32 z){int i=floorf(x),j=floorf(z);f32 u=x-i,v=z-j;int m=n-1;const f32*r0=a+(j&m)*n,*r1=a+((j+1)&m)*n;return (r0[i&m]*(1-u)+r0[(i+1)&m]*u)*(1-v)+(r1[i&m]*(1-u)+r1[(i+1)&m]*u)*v;}
#include "shadow.h"
static const int MX[16]={1,2,1,1,0,-1,-1,-2,-1,-2,-1,-1,0,1,1,2},MZ[16]={0,1,1,2,1,2,1,1,0,-1,-1,-2,-1,-2,-1,-1};
#define G 1024
static f32*rdf(const char*d,const char*n,int N){char p[256];sprintf(p,"%s/%s",d,n);FILE*f=fopen(p,"rb");if(!f)return 0;f32*a=malloc(4L*N);fread(a,4,N,f);fclose(f);return a;}
static f32*blur(f32*a,int n,f32 sg){int r=ceilf(sg*3);f32 w[99],s=0;for(int i=-r;i<=r;i++)s+=w[i+r]=expf(-i*i/(2*sg*sg));f32*b=malloc(4L*n*n),*c=malloc(4L*n*n);
 #pragma omp parallel for
 for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32 v=0;for(int i=-r;i<=r;i++)v+=w[i+r]*a[z*n+((x+i)&(n-1))];b[z*n+x]=v/s;}
 #pragma omp parallel for
 for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32 v=0;for(int i=-r;i<=r;i++)v+=w[i+r]*b[((z+i)&(n-1))*n+x];c[z*n+x]=v/s;}free(b);return c;}
int main(int c,char**v){const char*D=v[1];f32 gmax=atof(v[2]),wsh=atof(v[3]);f32 whi=atof(v[4]);int sx,sz;{float a_,b_;sscanf(v[5],"%f,%f",&a_,&b_);sx=a_/8;sz=b_/8;}int n=2048;f32*H=rdf(D,"nat.f32",n*n);char p[256];
 f32*S=rdf(D,"shnat.f32",n*n);if(!S){S=malloc(4L*n*n);shadow_h(H,n,4,S,0);sprintf(p,"%s/shnat.f32",D);FILE*f=fopen(p,"wb");fwrite(S,4,n*n,f);fclose(f);}
 f32*B=blur(H,n,4.5f),*SB=blur(S,n,3.f),*bias=rdf(D,"bias.f32",G*G);
 static f32 h[G*G],gx[G*G],gz[G*G],cc[G*G];
 for(int z=0;z<G;z++)for(int x=0;x<G;x++){int i=z*G+x;h[i]=smp(B,n,x*2+.5f,z*2+.5f);gx[i]=(smp(B,n,x*2+3.5f,z*2+.5f)-smp(B,n,x*2-2.5f,z*2+.5f))/24;gz[i]=(smp(B,n,x*2+.5f,z*2+3.5f)-smp(B,n,x*2+.5f,z*2-2.5f))/24;
  f32 sl=hypotf(gx[i],gz[i]);f32 sh=smp(SB,n,x*2+.5f,z*2+.5f)-h[i]-1;f32 q=1;q+=wsh*(sh<0?0:sh>25?1:sh/25);if(sl<.14f)q+=.5f*(1-sl/.14f);if(sl>.62f)q+=5*(sl-.62f);if(sl>.95f)q+=8*(sl-.95f);
  if(h[i]<120)q+=(120-h[i])*.025f;if(h[i]<11)q+=30;if(h[i]>700)q+=(h[i]-700)*.01f;if(bias)q+=bias[i];cc[i]=q;}
 {static f32 a[G*G];int R=44;
 #pragma omp parallel for
 for(int z=0;z<G;z++)for(int x=0;x<G;x++){f32 m=1e9;for(int i=-R;i<=R;i++){f32 q=h[z*G+((x+i)&1023)];if(q<m)m=q;}a[z*G+x]=m;}
 #pragma omp parallel for
 for(int z=0;z<G;z++)for(int x=0;x<G;x++){f32 m=1e9;for(int i=-R;i<=R;i++){f32 q=a[((z+i)&1023)*G+x];if(q<m)m=q;}int k=z*G+x;f32 r=h[k]-m;if(r<130)cc[k]+=whi*(1-r/130);}}
 int X0=sx-210,W=G+420,Z0=sz-2*G-60,HH=2*G+120;long NS=(long)W*HH*16;f32*g=malloc(NS*4);uint8_t*pr=malloc(NS);for(long i=0;i<NS;i++)g[i]=1e18f;memset(pr,255,NS);
 // bucket queue
 int NB=1<<17;f32 bw=2.0f;typedef struct{uint32_t*a;int n,c;}BK;BK*bk=calloc(NB,sizeof(BK));
 #define PUSH(s,cost) {int b_=(int)((cost)/bw);if(b_<NB){BK*k_=&bk[b_];if(k_->n==k_->c){k_->c=k_->c?k_->c*2:64;k_->a=realloc(k_->a,4L*k_->c);}k_->a[k_->n++]=s;}}
 #define ST(x,z,d) ((uint32_t)((((long)(z)-Z0)*W+((x)-X0))*16+(d)))
 // waypoints from argv[5..] as x,z (lifted); first = start (heading -z); closes on the start state shifted by (+1,-2) periods
 int nw=c-5;static f32 path[200000][2];int cnt=0;uint32_t cur=ST(sx,sz,12),fin=ST(sx+G,sz-2*G,12);path[cnt][0]=sx*8;path[cnt++][1]=sz*8;
 for(int w=1;w<=nw;w++){int gxw=0,gzw=0;if(w<nw){float a_,b_;sscanf(v[5+w],"%f,%f",&a_,&b_);gxw=a_/8;gzw=b_/8;}
 for(long i=0;i<NS;i++)g[i]=1e18f;memset(pr,255,NS);for(int b=0;b<NB;b++)bk[b].n=0;g[cur]=0;PUSH(cur,0)uint32_t got=0;int ok=0;
 for(int b=0;b<NB&&!ok;b++){for(int q=0;q<bk[b].n;q++){uint32_t s=bk[b].a[q];f32 gs=g[s];if((int)(gs/bw)!=b)continue;int d=s&15;long cell=s>>4;int x=cell%W+X0,z=cell/W+Z0;
   if(w<nw?(abs(x-gxw)<4&&abs(z-gzw)<4):s==fin){got=s;ok=1;break;}int i=(z&1023)*G+(x&1023);
   for(int t=-2;t<=2;t++){int e=(d+t)&15;int nx=x+MX[e],nz=z+MZ[e];if(nx<X0||nx>=X0+W||nz<Z0||nz>=Z0+HH)continue;int j=(nz&1023)*G+(nx&1023);f32 l=8*sqrtf(MX[e]*MX[e]+MZ[e]*MZ[e]);f32 gr=fabsf(h[j]-h[i])/l;f32 ex=gr-gmax;f32 pg=ex>0?ex*30+ex*ex*300:0;f32 co=l*((cc[i]+cc[j])*.5f+pg)+(t==0?0:(t==1||t==-1)?2.5f:12.f);
     f32 ng=gs+co;uint32_t ns=ST(nx,nz,e);if(ng<g[ns]){g[ns]=ng;pr[ns]=d;PUSH(ns,ng)}}}}
  if(!ok){fprintf(stderr,"no path to wp %d\n",w);return 1;}
  static f32 tmp[100000][2];int k=0;uint32_t s=got;while(s!=cur&&k<100000){long cell=s>>4;int x=cell%W+X0,z=cell/W+Z0,d=s&15;tmp[k][0]=x*8;tmp[k++][1]=z*8;s=ST(x-MX[d],z-MZ[d],pr[s]);}
  for(int i=k-1;i>=0;i--){path[cnt][0]=tmp[i][0];path[cnt++][1]=tmp[i][1];}
  // discourage running next to the part already built (keeps returning strands apart)
  for(int i=cnt-k+8;i<cnt-8;i++)for(int a=-5;a<=5;a++)for(int b=-5;b<=5;b++){int m=((((int)path[i][1]/8+a)&1023))*G+(((int)path[i][0]/8+b)&1023);if(a*a+b*b<26&&cc[m]<12)cc[m]+=6;}
  fprintf(stderr,"wp %d cost %.0f nodes %d\n",w,g[got],k);cur=got;}
 sprintf(p,"%s/path.f32",D);FILE*f=fopen(p,"wb");fwrite(path,8,cnt,f);fclose(f);return 0;}
