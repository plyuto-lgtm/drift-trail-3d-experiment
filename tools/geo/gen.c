// Tileable alpine heightfield: stream-power uplift/erosion (multigrid) + strata + droplet hydraulic + thermal erosion.
// gcc -O3 -march=native -ffast-math -fopenmp gen.c -o gen -lm ; ./gen outdir
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#define LW 8192.0f
typedef float f32;
static inline uint32_t hsh(uint32_t a,uint32_t b,uint32_t s){uint32_t h=a*0x9E3779B1u^b*0x85EBCA77u^s*0xC2B2AE3Du;h^=h>>15;h*=0x2C1B3C6Du;h^=h>>12;h*=0x297A2D39u;h^=h>>15;return h;}
static inline f32 fade(f32 t){return t*t*t*(t*(t*6-15)+10);}
static inline f32 gr(int ix,int iz,int px,int pz,uint32_t s,f32 dx,f32 dz){uint32_t h=hsh(((ix%px)+px)%px,((iz%pz)+pz)%pz,s);f32 a=(h&0xffff)*(6.2831853f/65536);return cosf(a)*dx+sinf(a)*dz;}
// periodic perlin; fx,fz integer cells per period
static f32 pn(f32 x,f32 z,int fx,int fz,uint32_t s){f32 u=x/LW*fx,v=z/LW*fz;int i=floorf(u),j=floorf(v);f32 a=u-i,b=v-j;f32 g0=gr(i,j,fx,fz,s,a,b),g1=gr(i+1,j,fx,fz,s,a-1,b),g2=gr(i,j+1,fx,fz,s,a,b-1),g3=gr(i+1,j+1,fx,fz,s,a-1,b-1);f32 fa=fade(a),fb=fade(b);return 1.5f*((g0+(g1-g0)*fa)*(1-fb)+(g2+(g3-g2)*fa)*fb);}
static f32 fbm(f32 x,f32 z,int f,int o,uint32_t s,f32 g){f32 a=1,r=0,n=0;for(int i=0;i<o;i++){r+=a*pn(x,z,f,f,s+i*17);n+=a;a*=g;f*=2;}return r/n;}
static f32 ridged(f32 x,f32 z,int fx,int fz,int o,uint32_t s,f32 g){f32 a=1,r=0,n=0,w=1;for(int i=0;i<o;i++){f32 v=1-fabsf(pn(x,z,fx,fz,s+i*31))*1.6f;if(v<0)v=0;v*=v;r+=a*v*w;n+=a;w=v*1.3f;if(w>1)w=1;a*=g;fx*=2;fz*=2;}return r/n;}
static inline f32 sst(f32 a,f32 b,f32 x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
static inline f32 wrapd(f32 d){return d-LW*floorf(d/LW+0.5f);}
static f32 axis(f32 z){f32 t=z/LW*6.2831853f;return 1700+420*sinf(t+0.6f)+170*sinf(2*t+2.1f)+70*sinf(3*t+4.0f);}
static f32 axisw(f32 z){f32 t=z/LW*6.2831853f;return 120+70*sinf(t*2+1.0f)+40*sinf(3*t+2.f);}

typedef struct{f32 h;int i;}HN;static HN*heap;static int hn;
static void hpush(f32 h,int i){int c=hn++;while(c){int p=(c-1)/2;if(heap[p].h<=h)break;heap[c]=heap[p];c=p;}heap[c].h=h;heap[c].i=i;}
static HN hpop(){HN r=heap[0],l=heap[--hn];int c=0;for(;;){int k=2*c+1;if(k>=hn)break;if(k+1<hn&&heap[k+1].h<heap[k].h)k++;if(heap[k].h>=l.h)break;heap[c]=heap[k];c=k;}heap[c]=l;return r;}
static int*order,*rec;static f32*area,*rd;static uint8_t*vis;
static const int DX[8]={1,-1,0,0,1,1,-1,-1},DZ[8]={0,0,1,-1,1,-1,1,-1};
static int flood(f32*h,uint8_t*base,int n){int N=n*n,no=0;hn=0;memset(vis,0,N);f32 dx=LW/n;
  for(int i=0;i<N;i++)if(base[i]){vis[i]=1;rec[i]=i;hpush(h[i],i);}
  while(hn){HN c=hpop();order[no++]=c.i;int x=c.i%n,z=c.i/n;for(int k=0;k<8;k++){int j=((z+DZ[k]+n)%n)*n+(x+DX[k]+n)%n;if(vis[j])continue;vis[j]=1;if(h[j]<=c.h)h[j]=c.h+1e-3f*dx/8;rec[j]=c.i;rd[j]=k<4?dx:dx*1.41421356f;hpush(h[j],j);}}
  for(int i=0;i<N;i++)if(!base[i]){int x=i%n,z=i/n;f32 bs=0;for(int k=0;k<8;k++){int j=((z+DZ[k]+n)%n)*n+(x+DX[k]+n)%n;f32 d=k<4?dx:dx*1.41421356f;f32 s=(h[i]-h[j])/d*(0.86f+0.28f*(hsh(i,k,n)&1023)/1023.f);if(h[j]<h[i]&&s>bs){bs=s;rec[i]=j;rd[i]=d;}}}
  for(int i=0;i<N;i++)area[i]=dx*dx;for(int o=no-1;o>=0;o--){int i=order[o];if(rec[i]!=i)area[rec[i]]+=area[i];}
  return no;}
static f32*up2(f32*a,int n){int m=n*2;f32*b=malloc(sizeof(f32)*m*m);
  #pragma omp parallel for
  for(int z=0;z<m;z++)for(int x=0;x<m;x++){f32 u=(x-0.5f)*0.5f,v=(z-0.5f)*0.5f;int i=floorf(u),j=floorf(v);f32 a_=u-i,b_=v-j,r=0;for(int q=-1;q<3;q++){f32 t=fabsf(q-b_);f32 wz=t<1?(4-6*t*t+3*t*t*t)/6:(2-t)*(2-t)*(2-t)/6;for(int p=-1;p<3;p++){f32 s=fabsf(p-a_);f32 wx=s<1?(4-6*s*s+3*s*s*s)/6:(2-s)*(2-s)*(2-s)/6;r+=wx*wz*a[((j+q+n)%n)*n+(i+p+n)%n];}}b[z*m+x]=r;}
  return b;}
static f32 *H;
// ---- structure lines (lifted plane, tested against periodic images): two trunk side valleys en echelon + main range
#define NP 48
#define ZS 1900.0f
typedef struct{f32 x[NP+1],z[NP+1],v[NP+1];int n;}Poly;static Poly PE,PW,PR,P3,P4;
static void mkline(Poly*p,f32 x0,f32 f0,f32 v0,f32 x1,f32 f1,f32 v1,f32 pw,f32 ph){for(int i=0;i<=NP;i++){f32 t=i/(f32)NP,w=sinf(3.14159f*t);p->x[i]=x0+(x1-x0)*t+w*(150*sinf(t*8+ph)+70*sinf(t*19+ph*2));p->z[i]=ZS-(f0+(f1-f0)*t)*LW;p->v[i]=v0+(v1-v0)*powf(t,pw);}p->n=NP;}
static void mkpoly(){mkline(&P3,1760,.34f,14,3250,.98f,250,1.2f,1.f);mkline(&P4,9700,.50f,14,8350,-.12f,250,1.2f,3.f);f32 ax0=axis(ZS),ax1=axis(ZS-.8f*LW)+LW;for(int i=0;i<=NP;i++){f32 t=i/(f32)NP,f=t*.8f,z=ZS-f*LW,w=sinf(3.14159f*t);
    PE.x[i]=ax0+(4500-ax0)*t+w*(230*sinf(t*9.f+.4f)+110*sinf(t*21.f+2));PE.z[i]=z+w*90*sinf(t*13);PE.v[i]=14+395*powf(t,1.25f);
    PW.x[i]=7000+(ax1-7000)*t+w*(240*sinf(t*8.f+3.6f)+110*sinf(t*19.f+1));PW.z[i]=z+w*90*sinf(t*12+2);PW.v[i]=14+395*powf(1-t,1.25f);}
  PE.n=PW.n=NP;for(int i=0;i<=NP;i++){f32 f=i/(f32)NP;f32 t=f/.8f;if(t<=1){PR.x[i]=4700+2200*t+200*sinf(t*11+1);PR.v[i]=.17f+.85f*expf(-(t-.52f)*(t-.52f)/(.2f*.2f));}else{t=(f-.8f)/.2f;PR.x[i]=6900-2200*t+200*sinf((1-t)*11+1)*(1-t)+200*sinf(1)*t;PR.v[i]=.17f*(1-.95f*sst(0,.32f,t)*(1-sst(.68f,1,t)));}PR.z[i]=ZS-f*LW;}PR.n=NP;}
static f32 pdist(Poly*p,f32 x,f32 z,f32*val){f32 b=1e18f;*val=0;for(int ox=-1;ox<=1;ox++)for(int oz=-1;oz<=2;oz++){f32 X=x+ox*LW,Z=z+oz*LW;if(Z>ZS+5200||Z<ZS-LW-5200)continue;for(int i=0;i<p->n;i++){f32 ax=p->x[i],az=p->z[i],bx=p->x[i+1]-ax,bz=p->z[i+1]-az;f32 t=((X-ax)*bx+(Z-az)*bz)/(bx*bx+bz*bz);t=t<0?0:t>1?1:t;f32 dx=X-ax-bx*t,dz=Z-az-bz*t,d=dx*dx+dz*dz;if(d<b){b=d;*val=p->v[i]+(p->v[i+1]-p->v[i])*t;}}}return sqrtf(b);}
static void uplift(int n,f32*U,f32*K,f32*T,uint8_t*base,f32*bh){
  #pragma omp parallel for schedule(dynamic,8)
  for(int j=0;j<n;j++)for(int i=0;i<n;i++){f32 x=(i+.5f)*LW/n,z=(j+.5f)*LW/n;int k=j*n+i;
    f32 wx=x+200*fbm(x,z,3,3,11,.5f)+50*fbm(x,z,14,2,12,.5f),wz=z+260*fbm(x,z,2,3,13,.5f)+50*fbm(x,z,13,2,14,.5f);
    f32 dv=fabsf(wrapd(x-axis(z)));f32 ve,vw,vr,q;f32 de=pdist(&PE,x,z,&ve),dw=pdist(&PW,x,z,&vw),dr=pdist(&PR,wx,wz,&vr);
    f32 v3,v4,d3=pdist(&P3,x,z,&v3),d4=pdist(&P4,x,z,&v4);f32 wid=axisw(z);base[k]=0;bh[k]=0;f32 half=LW/n*.75f;
    if(dv<wid){base[k]=1;bh[k]=10+4*fbm(x,z,6,3,77,.5f);}f32 dd=1e9,vv=0;if(de<dd)dd=de,vv=ve;if(dw<dd)dd=dw,vv=vw;if(d3<dd)dd=d3,vv=v3;if(d4<dd)dd=d4,vv=v4;f32 kb=1+7*expf(-dd*dd/(half+14)/(half+14))*(vv>14?1:0);if(!base[k]&&dd<half+6&&vv<70){base[k]=1;bh[k]=vv;}
    f32 D=fminf(fminf(fminf(d3,d4),fminf(de,dw)),fmaxf(dv-wid,0));(void)q;
    f32 far=sst(150,1500,D);f32 mas=expf(-(dr/780)*(dr/780));f32 mb=expf(-(dr/1500)*(dr/1500));
    f32 blk=fbm(wx,wz,4,3,33,.5f)*.5f+.5f;f32 grain=ridged(wx,wz,7,3,3,21,.5f);
    f32 u=0.07f+0.115f*far*(.45f+grain)+vr*(mb*.32f+mas*(.40f+1.3f*sst(.32f,.72f,blk)));
    U[k]=u;
    f32 band=fbm(wx,wz,7,2,41,.5f);K[k]=1+0.5f*band+0.3f*fbm(wx,wz,22,3,43,.5f);if(K[k]<.35f)K[k]=.35f;K[k]*=kb;
    f32 hi=mb*sst(.05f,.9f,vr);T[k]=0.33f+0.10f*far+0.52f*hi+0.30f*hi*mas+(0.14f+.16f*hi)*fbm(wx,wz,14,3,51,.55f)*1.6f;if(T[k]<.24f)T[k]=.24f;
  }}
static inline f32 smp(const f32*a,int n,f32 x,f32 z){int i=floorf(x),j=floorf(z);f32 u=x-i,v=z-j;int m=n-1;const f32*r0=a+(j&m)*n,*r1=a+((j+1)&m)*n;return (r0[i&m]*(1-u)+r0[(i+1)&m]*u)*(1-v)+(r1[i&m]*(1-u)+r1[(i+1)&m]*u)*v;}
static uint64_t rs;static inline f32 rnd(){rs^=rs<<13;rs^=rs>>7;rs^=rs<<17;return (rs>>40)*(1.f/16777216);}
int main(int c,char**v){const char*out=c>1?v[1]:"/tmp/geo";int M=2048;
  heap=malloc(sizeof(HN)*1100000);order=malloc(4*1100000);rec=malloc(4*1100000);area=malloc(4*1100000);rd=malloc(4*1100000);vis=malloc(1100000);
  int n=256;H=calloc(n*n,4);for(int i=0;i<n*n;i++)H[i]=60*(1+fbm((i%n+.5f)*LW/n,(i/n+.5f)*LW/n,8,4,3,.5f));
  mkpoly();f32 Ks=2.0e-3f;f32 target=1580;
  int its[3]={420,150,60};
  for(int l=0;l<3;l++){int N=n*n;f32*U=malloc(4*N),*K=malloc(4*N),*T=malloc(4*N),*bh=malloc(4*N);uint8_t*b=malloc(N);uplift(n,U,K,T,b,bh);f32 dt=l==0?40:l==1?20:10;
    for(int t=0;t<its[l];t++){for(int i=0;i<N;i++)if(b[i])H[i]=bh[i];int no=flood(H,b,n);f32 mx=0;
      for(int o=0;o<no;o++){int i=order[o];if(b[i])continue;f32 F=Ks*K[i]*dt*sqrtf(area[i])/rd[i];f32 hr=H[rec[i]];f32 h=(H[i]+dt*U[i]*0.55f+F*hr)/(1+F);f32 lim=hr+T[i]*rd[i];if(h>lim)h=lim;H[i]=h;if(h>mx)mx=h;}
      // light hillslope diffusion, stronger low down
      if(t%2==0){static f32*tmp=0;tmp=realloc(tmp,4*N);memcpy(tmp,H,4*N);f32 dx=LW/n;f32 kd=(dx>20?0.05f:dx>10?0.07f:0.09f);for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 s=tmp[z*n+(x+1)%n]+tmp[z*n+(x+n-1)%n]+tmp[((z+1)%n)*n+x]+tmp[((z+n-1)%n)*n+x]-4*tmp[i];H[i]+=kd*s;}}
      if(l==0){Ks*=mx>target?1.02f:0.985f;}
      if(t%60==59)fprintf(stderr,"lvl %d it %d max %.0f Ks %.2e\n",n,t,mx,Ks);}
    if(l<2){f32*q=up2(H,n);free(H);H=q;n*=2;}else{f32*q=up2(H,n);
      f32*ar=malloc(4*N);for(int i=0;i<N;i++)ar[i]=log2f(area[i]);char p[256];sprintf(p,"%s/area1024.f32",out);FILE*f=fopen(p,"wb");fwrite(ar,4,N,f);fclose(f);free(ar);free(H);H=q;n*=2;}
    free(U);free(K);free(T);free(bh);free(b);}
  // ---- detail: rocky ridged noise + tilted strata, scaled by local slope
  int N=n*n;f32*B=malloc(4*N);memcpy(B,H,4*N);f32 dx=4;
  #pragma omp parallel for
  for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 X=(x+.5f)*4,Z=(z+.5f)*4;
    f32 gx=(B[z*n+((x+2)&(n-1))]-B[z*n+((x-2)&(n-1))])/16,gz=(B[((z+2)&(n-1))*n+x]-B[((z-2)&(n-1))*n+x])/16;f32 sl=sqrtf(gx*gx+gz*gz);
    f32 st=sst(.38f,.95f,sl);f32 wx=X+30*fbm(X,Z,30,3,61,.5f),wz=Z+30*fbm(X,Z,30,3,62,.5f);
    f32 r=ridged(wx,wz,40,28,5,63,.55f)-.35f;f32 f=fbm(wx,wz,64,4,64,.5f);
    f32 h=B[i]+r*(6+60*st)+f*(3+14*st)+(16*fbm(X,Z,18,3,66,.5f)+17*(ridged(wx,wz,26,19,2,67,.5f)-.4f))*sst(30,200,B[i]);
    // strata: cliff bands, slightly dipping, thickness varies
    f32 lay=h+0.0f+70*fbm(X,Z,4,3,71,.5f)+40*sinf(X/LW*6.2831853f*2+1);f32 per=78;f32 q=lay/per;f32 fr=q-floorf(q);f32 hard=.35f+.65f*((hsh((int)floorf(q),7,5)&255)/255.f);f32 tr=sst(.30f,.62f,fr)-fr;
    f32 zone=sst(-.05f,.35f,fbm(X,Z,5,3,72,.5f)+.1f);h+=tr*per*.55f*hard*st*zone;
    f32 dv=fabsf(wrapd(X-axis(Z)));H[i]=B[i]+(h-B[i])*sst(60,420,dv);}
  char p[256];sprintf(p,"%s/pre.f32",out);FILE*f=fopen(p,"wb");fwrite(H,4,N,f);fclose(f);
  // ---- droplet hydraulic erosion
  f32*dep=calloc(N,4),*flow=calloc(N,4),*ero=calloc(N,4);int R=2;int bo[64][2];f32 bw[64];int bn=0;f32 bs=0;for(int a=-R;a<=R;a++)for(int b=-R;b<=R;b++){f32 d=sqrtf(a*a+b*b);if(d<=R+.01f){bo[bn][0]=b;bo[bn][1]=a;bw[bn]=R+.6f-d;bs+=bw[bn++];}}for(int i=0;i<bn;i++)bw[i]/=bs;
  rs=88172645463325252ull;long steps=0;int m=n-1;
  int ND=2600000;for(int d=0;d<ND;d++){f32 x=rnd()*n,z=rnd()*n,dx_=0,dz_=0,sp=1,wat=1,sed=0;
    for(int k=0;k<72;k++){steps++;int i=floorf(x),j=floorf(z);f32 u=x-i,w=z-j;i&=m;j&=m;int i1=(i+1)&m,j1=(j+1)&m;f32 a=H[j*n+i],b=H[j*n+i1],e=H[j1*n+i],g=H[j1*n+i1];
      f32 gx=(b-a)*(1-w)+(g-e)*w,gz=(e-a)*(1-u)+(g-b)*u;f32 h=a*(1-u)*(1-w)+b*u*(1-w)+e*(1-u)*w+g*u*w;
      f32 in=.18f;dx_=dx_*in-gx*(1-in)*.25f;dz_=dz_*in-gz*(1-in)*.25f;f32 l=sqrtf(dx_*dx_+dz_*dz_);if(l<1e-5f){break;}dx_/=l;dz_/=l;f32 nx=x+dx_,nz=z+dz_;f32 h2=smp(H,n,nx,nz);f32 dh=h2-h;
      flow[j*n+i]+=wat;f32 sl=-dh/4;f32 cap=fmaxf(sl,.02f)*sp*wat*5.5f;
      if(sed>cap||dh>0){f32 q=dh>0?fminf(dh,sed):(sed-cap)*.10f;sed-=q;f32 w0=(1-u)*(1-w),w1=u*(1-w),w2=(1-u)*w,w3=u*w;H[j*n+i]+=q*w0;H[j*n+i1]+=q*w1;H[j1*n+i]+=q*w2;H[j1*n+i1]+=q*w3;dep[j*n+i]+=q;}
      else{f32 q=fminf((cap-sed)*.055f,-dh);for(int s=0;s<bn;s++){int ii=(i+bo[s][0])&m,jj=(j+bo[s][1])&m;H[jj*n+ii]-=q*bw[s];}ero[j*n+i]+=q;sed+=q;}
      sp=sqrtf(fmaxf(.05f,sp*sp*.92f+sl*1.6f));if(sp>3.2f)sp=3.2f;wat*=.982f;x=nx;z=nz;if(x<0)x+=n;if(z<0)z+=n;if(x>=n)x-=n;if(z>=n)z-=n;}}
  fprintf(stderr,"droplet steps %ld M\n",steps/1000000);
  {f32*P=malloc(4*N);sprintf(p,"%s/pre.f32",out);f=fopen(p,"rb");fread(P,4,N,f);fclose(f);
  #pragma omp parallel for schedule(dynamic,64)
  for(int i=0;i<N;i++){f32 d=P[i]-H[i];f32 lim=16;if(d>lim*.5f){f32 e=d-lim*.5f;H[i]=P[i]-lim*.5f-lim*.5f*(1-expf(-e/(lim*.5f)));}f32 u=H[i]-P[i];if(u>9)H[i]=P[i]+9;
    f32 X=(i%n+.5f)*4,Z=(i/n+.5f)*4;f32 dv=fabsf(wrapd(X-axis(Z))),w=axisw(Z)-14*fbm(X,Z,20,3,91,.5f);if(dv<w+30){f32 t=sst(w+30,w-50,dv);f32 zz=wrapd(Z-6950)/520;H[i]=H[i]*(1-t)+(3.5f+17*expf(-zz*zz*zz*zz)+3*expf(-zz*zz*zz*zz)*fbm(X,Z,40,3,92,.5f))*t;}}free(P);}
  // ---- thermal: talus relaxes to ~36 deg below cliffs; hard rock keeps up to ~62 deg
  f32*tal=calloc(N,4),*D=malloc(4*N);
  for(int t=0;t<46;t++){memset(D,0,4*N);for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 X=x*4.f,Z=z*4.f;static f32*lim=0;if(!lim){lim=malloc(4*N);for(int q=0;q<N;q++){f32 a=(q%n)*4.f,b=(q/n)*4.f;f32 r=fbm(a,b,20,4,81,.55f);lim[q]=0.72f+1.15f*sst(-.02f,.45f,r+.12f);}}(void)X;(void)Z;
      f32 h=H[i],s=0,mxd=0;int nb[8];f32 dv[8];for(int k=0;k<8;k++){int j=((z+DZ[k])&m)*n+((x+DX[k])&m);nb[k]=j;f32 L=k<4?4:5.657f;f32 d=h-H[j]-lim[i]*L;dv[k]=d>0?d:0;s+=dv[k];if(d>mxd)mxd=d;}
      if(s>0){f32 q=mxd*.28f;D[i]-=q;tal[i]-=q*.3f;for(int k=0;k<8;k++)if(dv[k]>0){D[nb[k]]+=q*dv[k]/s;tal[nb[k]]+=q*dv[k]/s;}}}
    for(int i=0;i<N;i++)H[i]+=D[i];}
  f32 mn=1e9,mx=-1e9;for(int i=0;i<N;i++){if(H[i]<mn)mn=H[i];if(H[i]>mx)mx=H[i];}fprintf(stderr,"H %.1f..%.1f\n",mn,mx);
  #define WR(nm,a) sprintf(p,"%s/" nm,out);f=fopen(p,"wb");fwrite(a,4,N,f);fclose(f);
  WR("nat.f32",H) WR("flow.f32",flow) WR("dep.f32",dep) WR("tal.f32",tal) WR("ero.f32",ero)
  return 0;}
