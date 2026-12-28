// ROUND 3: reshapes the mountains around the finished road. in: ship.f32 (first shipped ground), dist.f32, cap.f32 (cap.c)
// out: nat.f32 ground, sed.f32 loose debris thickness, flow.f32 log2 drainage, lith.f32 hard-band strength.
// envelope-steered uplift + stream power + debris-flow slopes (gentler where water gathers) + strata cliffs -> glacial troughs and cirques -> two-layer talus.
// gcc -w -O3 -march=native -ffast-math -fopenmp reshape.c -o reshape -lm ; ./reshape workdir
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
static f32 pn(f32 x,f32 z,int fx,int fz,uint32_t s){f32 u=x/LW*fx,v=z/LW*fz;int i=floorf(u),j=floorf(v);f32 a=u-i,b=v-j;f32 g0=gr(i,j,fx,fz,s,a,b),g1=gr(i+1,j,fx,fz,s,a-1,b),g2=gr(i,j+1,fx,fz,s,a,b-1),g3=gr(i+1,j+1,fx,fz,s,a-1,b-1);f32 fa=fade(a),fb=fade(b);return 1.5f*((g0+(g1-g0)*fa)*(1-fb)+(g2+(g3-g2)*fa)*fb);}
static f32 fbm(f32 x,f32 z,int f,int o,uint32_t s,f32 g){f32 a=1,r=0,n=0;for(int i=0;i<o;i++){r+=a*pn(x,z,f,f,s+i*17);n+=a;a*=g;f*=2;}return r/n;}
static f32 ridged(f32 x,f32 z,int fx,int fz,int o,uint32_t s,f32 g){f32 a=1,r=0,n=0,w=1;for(int i=0;i<o;i++){f32 v=1-fabsf(pn(x,z,fx,fz,s+i*31))*1.6f;if(v<0)v=0;v*=v;r+=a*v*w;n+=a;w=v*1.3f;if(w>1)w=1;a*=g;fx*=2;fz*=2;}return r/n;}
static inline f32 sst(f32 a,f32 b,f32 x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
static inline f32 wrapd(f32 d){return d-LW*floorf(d/LW+0.5f);}
static inline f32 mix(f32 a,f32 b,f32 t){return a+(b-a)*t;}
static f32 axis(f32 z){f32 t=z/LW*6.2831853f;return 1700+420*sinf(t+0.6f)+170*sinf(2*t+2.1f)+70*sinf(3*t+4.0f);}
static f32 axisw(f32 z){f32 t=z/LW*6.2831853f;return 120+70*sinf(t*2+1.0f)+40*sinf(3*t+2.f);}
#define FA(i,N) _Pragma("omp parallel for schedule(static)") for(int i=0;i<(N);i++)
typedef struct{f32 h;int i;}HN;static HN*heap;static int hn;
static void hpush(f32 h,int i){int c=hn++;while(c){int p=(c-1)/2;if(heap[p].h<=h)break;heap[c]=heap[p];c=p;}heap[c].h=h;heap[c].i=i;}
static HN hpop(){HN r=heap[0],l=heap[--hn];int c=0;for(;;){int k=2*c+1;if(k>=hn)break;if(k+1<hn&&heap[k+1].h<heap[k].h)k++;if(heap[k].h>=l.h)break;heap[c]=heap[k];c=k;}heap[c]=l;return r;}
static int*order,*rec;static f32*area,*rd;static uint8_t*vis;
static const int DX[8]={1,-1,0,0,1,1,-1,-1},DZ[8]={0,0,1,-1,1,-1,1,-1};
static int flood(f32*h,uint8_t*base,int n,int seed){int N=n*n,no=0,m=n-1;hn=0;memset(vis,0,N);f32 dx=LW/n;
  for(int i=0;i<N;i++)if(base[i]){vis[i]=1;rec[i]=i;hpush(h[i],i);}
  while(hn){HN c=hpop();order[no++]=c.i;int x=c.i%n,z=c.i/n;for(int k=0;k<8;k++){int j=((z+DZ[k])&m)*n+((x+DX[k])&m);if(vis[j])continue;vis[j]=1;if(h[j]<=c.h)h[j]=c.h+1e-3f*dx/8;rec[j]=c.i;rd[j]=k<4?dx:dx*1.41421356f;hpush(h[j],j);}}
  FA(i,N)if(!base[i]){int x=i%n,z=i/n;f32 bs=0;for(int k=0;k<8;k++){int j=((z+DZ[k])&m)*n+((x+DX[k])&m);f32 d=k<4?dx:dx*1.41421356f;f32 s=(h[i]-h[j])/d*(0.84f+0.32f*(hsh(i,k,seed)&1023)/1023.f);if(h[j]<h[i]&&s>bs){bs=s;rec[i]=j;rd[i]=d;}}}
  for(int i=0;i<N;i++)area[i]=dx*dx;for(int o=no-1;o>=0;o--){int i=order[o];if(rec[i]!=i)area[rec[i]]+=area[i];}
  return no;}
static f32 w3(f32 t){t=fabsf(t);return t<1?(4-6*t*t+3*t*t*t)/6:t<2?(2-t)*(2-t)*(2-t)/6:0;}
static f32*up2(f32*a,int n){int m=n*2;f32*b=malloc(sizeof(f32)*m*m);
  #pragma omp parallel for
  for(int z=0;z<m;z++)for(int x=0;x<m;x++){f32 u=(x-0.5f)*0.5f,v=(z-0.5f)*0.5f;int i=floorf(u),j=floorf(v);f32 r=0;for(int q=-1;q<3;q++)for(int p=-1;p<3;p++)r+=w3(p-u+i)*w3(q-v+j)*a[((j+q+n)%n)*n+(i+p+n)%n];b[z*m+x]=r;}
  return b;}
static f32*dn(f32*a,int n,int to){f32*s=malloc(4*n*n);memcpy(s,a,4*n*n);while(n>to){int m=n/2;for(int z=0;z<m;z++)for(int x=0;x<m;x++)s[z*m+x]=.25f*(s[2*z*n+2*x]+s[2*z*n+2*x+1]+s[(2*z+1)*n+2*x]+s[(2*z+1)*n+2*x+1]);n=m;}return s;}
static void blur(f32*a,int n,int r,int it){f32*t=malloc(4*n*n);int m=n-1;for(int k=0;k<it;k++){
  #pragma omp parallel for
  for(int z=0;z<n;z++){f32 s=0;for(int x=-r;x<=r;x++)s+=a[z*n+(x&m)];for(int x=0;x<n;x++){t[z*n+x]=s/(2*r+1);s+=a[z*n+((x+r+1)&m)]-a[z*n+((x-r)&m)];}}
  #pragma omp parallel for
  for(int x=0;x<n;x++){f32 s=0;for(int z=-r;z<=r;z++)s+=t[(z&m)*n+x];for(int z=0;z<n;z++){a[z*n+x]=s/(2*r+1);s+=t[((z+r+1)&m)*n+x]-t[((z-r)&m)*n+x];}}}free(t);}
static f32*maxf(f32*a,int n,int r){f32*t=malloc(4*n*n),*b=malloc(4*n*n);int m=n-1;
  #pragma omp parallel for
  for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32 v=-1e9;for(int k=-r;k<=r;k++)v=fmaxf(v,a[z*n+((x+k)&m)]);t[z*n+x]=v;}
  #pragma omp parallel for
  for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32 v=-1e9;for(int k=-r;k<=r;k++)v=fmaxf(v,t[((z+k)&m)*n+x]);b[z*n+x]=v;}free(t);return b;}
// ---- crest lines of the ranges: x, z, summit height; z may leave [0,L) to run across the seam
typedef struct{int n;f32 p[24][3];}Crest;
static Crest CR[]={
 {17,{{5060,2050,470},{5180,1560,690},{5080,1130,800},{5420,700,930},{5560,180,860},{5450,-330,1010},{5830,-820,1190},{6020,-1230,1090},{5880,-1720,1370},{6060,-2130,1240},{5760,-2560,1470},{5930,-3020,1300},{5610,-3420,1290},{5780,-3860,1060},{6120,-4230,980},{6420,-4560,760},{6560,-4860,560}}}, // main range, broken by cols
 {7,{{5830,-820,1190},{5230,-760,900},{4640,-560,960},{4180,-200,820},{3700,330,930},{3330,900,840},{2900,1650,620}}},   // western branch between the two valleys
 {5,{{5760,-2560,1470},{5230,-2620,1050},{4760,-2360,880},{4350,-2500,700},{4000,-2280,480}}},                                 // spurs to the west valley
 {4,{{5610,-3420,1290},{5120,-3700,960},{4760,-3900,740},{4500,-4150,430}}},
 {5,{{6060,-2130,1240},{6560,-2060,1000},{6960,-2330,830},{7340,-2160,640},{7700,-2300,430}}},                                  // spurs to the east
 {5,{{5930,-3020,1300},{6460,-3220,1010},{6840,-3060,840},{7240,-3330,620},{7560,-3260,430}}},
 {5,{{5450,-330,1010},{6040,-200,860},{6480,120,900},{6830,560,700},{7000,1100,470}}},
 {4,{{5420,700,930},{6000,1020,780},{6330,1420,600},{6500,1800,430}}},
};
static f32 crestAt(f32 x,f32 z){f32 best=0;for(int c=0;c<sizeof(CR)/sizeof(CR[0]);c++)for(int i=0;i+1<CR[c].n;i++){f32*a=CR[c].p[i],*b=CR[c].p[i+1];f32 bx=b[0]-a[0],bz=b[1]-a[1],ll=bx*bx+bz*bz;f32 X=a[0]+wrapd(x-a[0]),Z=a[1]+wrapd(z-a[1]);f32 t=((X-a[0])*bx+(Z-a[1])*bz)/ll;t=t<0?0:t>1?1:t;f32 px=X-a[0]-bx*t,pz=Z-a[1]-bz*t,d=sqrtf(px*px+pz*pz);
   f32 u=t*t*(3-2*t);f32 h=mix(a[2],b[2],u);f32 v=h-.40f*d-90*(1-expf(-d/220));if(v>best)best=v;}return best;}
static f32*gD,*gC,*gS;           // road distance, sun cap, shipped ground (2048)
static uint8_t*bs;static f32*T,*K,*E,*W,*H0,*Lm,*dipx;static int sn; // fields of the current level
static void fields(int n){static int have=0;if(have){free(T);free(K);free(E);free(W);free(H0);free(Lm);free(dipx);free(bs);}have=1;int N=n*n;sn=n;
  f32*D=dn(gD,2048,n),*C=dn(gC,2048,n);H0=dn(gS,2048,n);T=malloc(4*N);K=malloc(4*N);E=malloc(4*N);W=malloc(4*N);Lm=malloc(4*N);dipx=malloc(4*N);bs=malloc(N);f32 cell=LW/n;
  f32*mx=maxf(H0,n,(int)(260/cell));blur(mx,n,(int)(130/cell)+1,2);
  FA(i,N){f32 x=(i%n+.5f)*cell,z=(i/n+.5f)*cell;f32 wx=x+150*fbm(x,z,5,3,11,.5f)+45*fbm(x,z,19,2,12,.5f),wz=z+150*fbm(x,z,5,3,13,.5f)+45*fbm(x,z,19,2,14,.5f);
    f32 cr=crestAt(wx,wz)*(1+.07f*fbm(x,z,17,2,15,.5f));f32 near=1-sst(250,900,D[i]);
    f32 e=fmaxf(cr,mix(fminf(mx[i],520),mx[i],near)*(.92f+.25f*fbm(x,z,7,2,16,.5f)));f32 cap=C[i]-6-22*(.5f+.5f*fbm(x,z,40,2,18,.5f));cap=fmaxf(cap,H0[i]*0+12);if(e>cap)e=cap;E[i]=fmaxf(e,8);
    W[i]=1-sst(120,n>=2048?320:500,D[i]);if(D[i]<=124)W[i]=1;
    f32 dv=fabsf(wrapd(x-axis(z))),wid=axisw(z)-14*fbm(x,z,20,3,91,.5f);bs[i]=(H0[i]<=11.f&&D[i]>30)||(dv<wid*.55f&&D[i]>30&&H0[i]<30);
    // rock type: broad provinces of massive limestone (bands, walls) and softer schist (even slopes, dense gullies)
    f32 prov=sst(-.16f,.16f,fbm(x,z,4,3,41,.5f)+.06f);f32 al=sst(260,720,E[i]);Lm[i]=prov*al;
    K[i]=(1+.45f*fbm(x,z,9,3,42,.55f))*(1.15f-.35f*prov);
    T[i]=(.47f+.28f*al)*(1+.45f*fbm(x,z,11,4,51,.62f)+.25f*fbm(x,z,60,3,52,.6f));dipx[i]=.055f*(x-4096)*sinf(x/LW*6.2831853f)*.4f+130*fbm(x,z,3,3,71,.5f)+26*fbm(x,z,13,2,72,.5f)+9*fbm(x,z,60,2,73,.5f);}
  free(mx);free(D);free(C);}
// strata: 0 ledge .. 1 cliff band, from a height coordinate
static inline f32 band(f32 q){f32 u=q/64.f;int k=floorf(u);f32 f=u-k;f32 h0=(hsh(k,3,5)&255)/255.f,h1=(hsh(k,9,6)&255)/255.f;f32 a=.18f+.25f*h1,b=a+.18f+.38f*h0;return sst(a-.05f,a+.03f,f)*(1-sst(b-.03f,b+.05f,f))*(.45f+.55f*h0);}
static f32*Us;static f32 Ks=1.6e-3f;
static void evolve(f32*H,int n,int its,f32 dt,int lvl,f32 upl,f32 trunk){int N=n*n;f32 cell=LW/n,kd=cell>20?.035f:cell>10?.03f:cell>5?.022f:.010f;f32*tmp=malloc(4*N);static f32 A0=900;
  for(int t=0;t<its;t++){int no=flood(H,bs,n,t/3+lvl*977);
    if(upl>0&&t%6==0){f32*m=maxf(H,n,(int)(150/cell));f32*e=E;FA(i,N){f32 r=e[i]/fmaxf(m[i],5);r=r<.6f?.6f:r>1.5f?1.5f:r;Us[i]*=powf(r,.35f);if(Us[i]<.01f)Us[i]=.01f;if(Us[i]>6)Us[i]=6;}free(m);if(t%12==0)blur(Us,n,(int)(70/cell)+1,1);}
    for(int o=0;o<no;o++){int i=order[o];if(bs[i])continue;f32 A=area[i],a45=powf(A,.45f);f32 tr=trunk<1?mix(1,trunk,sst(3e5f,2e6f,A)):1;f32 F=Ks*K[i]*tr*dt*a45*1.7f/rd[i];int r=rec[i];f32 hr=H[r];f32 h=(H[i]+dt*Us[i]*upl+F*hr)/(1+F);
      f32 lim=T[i];h=fminf(h,hr+lim*rd[i]);H[i]=h;}
    if(kd>0&&t%2==0){memcpy(tmp,H,4*N);int m=n-1;FA(i,N){int x=i%n,z=i/n;f32 s=tmp[z*n+((x+1)&m)]+tmp[z*n+((x-1)&m)]+tmp[((z+1)&m)*n+x]+tmp[((z-1)&m)*n+x]-4*tmp[i];f32 q=kd*(1.6f-1.3f*sst(300,800,E[i]));H[i]+=q*s;}}
    FA(i,N){if(bs[i])H[i]=fminf(H0[i],14);else if(W[i]>0){f32 w=W[i]>=1?1:W[i]*W[i]*.6f;H[i]+=(H0[i]-H[i])*w;}}
  }
  f32 mx=0;for(int i=0;i<N;i++)mx=fmaxf(mx,H[i]);fprintf(stderr,"lvl %d n %d max %.0f\n",lvl,n,mx);free(tmp);}
static void glacier(f32*H,int n){int N=n*n,m=n-1;f32 cell=LW/n;int no=flood(H,bs,n,5);f32*Q=calloc(N,4),*M=malloc(4*N);for(int i=0;i<N;i++){Q[i]=cell*cell*sst(430,900,H[i]);M[i]=1e9;}
  for(int o=no-1;o>=0;o--){int i=order[o],r=rec[i];if(r!=i)Q[r]+=Q[i]*(1-cell*.00016f*(1-sst(300,700,H[i])));}
  for(int i=0;i<N;i++)if(!bs[i]&&Q[i]>6.5e4f){f32 q=Q[i],r=70+270*powf(q/2.2e6f,.42f);if(r>330)r=330;f32 x=(i%n+.5f)*cell,z=(i/n+.5f)*cell;r*=1+.25f*fbm(x,z,12,2,33,.5f);int R=(int)(1.55f*r/cell);f32 z0=H[i]-.05f*r*sst(1e5f,6e5f,q)+.03f*r;for(int b=-R;b<=R;b++)for(int a=-R;a<=R;a++){f32 d=cell*sqrtf(a*a+b*b);if(d>1.55f*r)continue;f32 u=fmaxf(0,d/r-.34f);f32 v=z0+r*(1.05f*u*u+.10f*d/r);int j=((i/n+b)&m)*n+((i%n+a)&m);if(v<M[j])M[j]=v;}}
  FA(i,N)if(!bs[i]&&M[i]<1e8){f32 k=18,a=H[i],b=M[i];f32 h=fmaxf(k-fabsf(a-b),0)/k;f32 s=fminf(a,b)-h*h*k*.25f;f32 w=(1-W[i]);H[i]=mix(a,s,w*w);}
  free(Q);free(M);}

static f32 bl(const f32*a,int n,f32 x,f32 z){int i=floorf(x),j=floorf(z),m=n-1;f32 u=x-i,v=z-j;const f32*r0=a+(j&m)*n,*r1=a+((j+1)&m)*n;return (r0[i&m]*(1-u)+r0[(i+1)&m]*u)*(1-v)+(r1[i&m]*(1-u)+r1[(i+1)&m]*u)*v;}
static void warp(f32*H,int n,f32 amp,int f,int oct,uint32_t s){int N=n*n;f32*t=malloc(4*N),cell=LW/n;memcpy(t,H,4*N);FA(i,N){f32 k=(1-W[i]);if(k<=0||bs[i])continue;f32 x=(i%n+.5f)*cell,z=(i/n+.5f)*cell;f32 X=x+amp*k*fbm(x,z,f,oct,s,.5f),Z=z+amp*k*fbm(x,z,f,oct,s+7,.5f);H[i]=bl(t,n,X/cell-.5f,Z/cell-.5f);}free(t);}
// gully filter: stripes that run down the slope of the ground as it is now; every octave follows the ridges cut by the one before, so spurs branch
static void gully(f32*H,int n,f32 lam,f32 amp,uint32_t seed){int N=n*n,m=n-1;f32 cell=LW/n;f32*B=malloc(4*N),*C=malloc(4*N);memcpy(B,H,4*N);blur(B,n,(int)(lam*.22f/cell+.5f),2);memcpy(C,B,4*N);blur(C,n,(int)(lam*.7f/cell+.5f),2);int F=(int)(LW/lam+.5f);f32 cs=LW/F;
  #pragma omp parallel for schedule(dynamic,16)
  for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 k0=1-W[i];if(k0<=0||bs[i])continue;f32 gx=(B[z*n+((x+1)&m)]-B[z*n+((x-1)&m)])/(2*cell),gz=(B[((z+1)&m)*n+x]-B[((z-1)&m)*n+x])/(2*cell);f32 sl=sqrtf(gx*gx+gz*gz);if(sl<.08f)continue;f32 dx=-gz/sl,dz=gx/sl;
    f32 X=(x+.5f)*cell/cs,Z=(z+.5f)*cell/cs;int ci=floorf(X),cj=floorf(Z);f32 a=0,b=0,w=0;for(int q=-1;q<=2;q++)for(int p=-1;p<=2;p++){int I=((ci+p-0)%F+F)%F,J=((cj+q-0)%F+F)%F;f32 px=ci+p-.0f+.9f*((hsh(I,J,seed)&1023)/1023.f-.5f),pz=cj+q+.9f*((hsh(I,J,seed+1)&1023)/1023.f-.5f);f32 ex=X-px,ez=Z-pz,r=ex*ex+ez*ez;f32 e=expf(-2.1f*r)-.012f;if(e<=0)continue;f32 fr=6.2831853f*(.72f+.62f*(hsh(I,J,seed+2)&1023)/1023.f);f32 ph=(ex*dx+ez*dz)*fr+.9f*((hsh(I,J,seed+3)&1023)/1023.f-.5f);a+=cosf(ph)*e;b+=sinf(ph)*e;w+=e;}
    f32 mag=sqrtf(a*a+b*b);if(mag<1e-6f)continue;f32 c=a/mag,coh=fminf(1,mag/w*1.6f);// c: -1 gully .. 1 rib
    f32 L=Lm[i];f32 vv=c*.5f+.5f,tr=1-acosf(c<-1?-1:c>1?1:c)*.3183099f;vv=mix(vv,tr,lam>150?.55f:.8f);f32 rib=1-powf(1-vv,mix(1.0f,1.5f,L)); // limestone: broad buttress, narrow couloir; schist: even
    f32 curv=(B[i]-C[i])/lam;f32 cr=1-(lam>90?.7f:lam>50?.45f:.15f)*sst(.03f,.16f,fabsf(curv)); // keep crests and valley lines clean
    f32 ss=sst(.10f,.75f,sl);H[i]+=k0*cr*amp*lam*(.42f+.58f*sst(230,680,E[i]))*ss*coh*(rib-.62f)*(1+.6f*fbm((x+.5f)*cell,(z+.5f)*cell,(int)(LW/(lam*4.5f)),2,seed+9,.5f));}
  free(B);free(C);}
static void strata(f32*H,int n,f32 amt){int N=n*n,m=n-1;f32 cell=LW/n;f32*B=malloc(4*N);memcpy(B,H,4*N);blur(B,n,(int)(14/cell),2);FA(i,N){int x=i%n,z=i/n;f32 k0=1-W[i];if(k0<=0||bs[i]||Lm[i]<.02f)continue;f32 gx=(B[z*n+((x+2)&m)]-B[z*n+((x-2)&m)])/(4*cell),gz=(B[((z+2)&m)*n+x]-B[((z-2)&m)*n+x])/(4*cell),sl=sqrtf(gx*gx+gz*gz);f32 X=(x+.5f)*cell,Z=(z+.5f)*cell;
    f32 h=H[i],q=0;f32 per[3]={118,47,17},am[3]={.95f,.95f,.8f};for(int o=0;o<3;o++){f32 u=(h+dipx[i]*(1+o*.13f)+o*31+.12f*per[o]*fbm(X,Z,170,2,95+o,.5f))/per[o];int k=floorf(u);f32 f=u-k;f32 hd=(hsh(k,o,5)&255)/255.f,a=.18f+.34f*((hsh(k,o,6)&255)/255.f),wd=.30f-.17f*hd;f32 tr=f<a?f*.55f:f<a+wd?a*.55f+(f-a)/wd*(1-a*.55f-(1-a-wd)*.55f):1-(1-f)*.55f;q+=(tr-f)*per[o]*am[o]*(.25f+.75f*hd)*sst(-.45f,.10f,fbm(X,Z,14+o*9,2,97+o,.5f));}
    H[i]+=q*amt*Lm[i]*k0*sst(.45f,1.0f,sl);}free(B);}
// broken rock: blocky ribs and ledges on steep hard ground, nothing on soil
static void rough(f32*H,int n){int N=n*n,m=n-1;f32 cell=LW/n;f32*B=malloc(4*N),*Cc=malloc(4*N);memcpy(B,H,4*N);blur(B,n,3,2);memcpy(Cc,B,4*N);blur(Cc,n,12,2);FA(i,N){int x=i%n,z=i/n;f32 k0=1-W[i];if(k0<=0||bs[i])continue;f32 gx=(B[z*n+((x+2)&m)]-B[z*n+((x-2)&m)])/(4*cell),gz=(B[((z+2)&m)*n+x]-B[((z-2)&m)*n+x])/(4*cell),sl=sqrtf(gx*gx+gz*gz);f32 k=fmaxf(sst(.55f,1.05f,sl),.75f*sst(4,16,B[i]>0?B[i]-Cc[i]:0)*sst(420,760,E[i]))*k0;if(k<=0)continue;f32 X=(x+.5f)*cell,Z=(z+.5f)*cell;f32 wx=X+14*fbm(X,Z,120,2,401,.5f),wz=Z+14*fbm(X,Z,120,2,402,.5f);
    H[i]+=k*(16*(ridged(wx,wz,96,96,4,403,.62f)-.42f)+8*fbm(X,Z,230,3,404,.65f)+9*(ridged(wx,wz,210,150,3,405,.6f)-.42f));}free(B);free(Cc);}
static uint64_t rs=88172645463325252ull;static inline f32 rnd(){rs^=rs<<13;rs^=rs>>7;rs^=rs<<17;return (rs>>40)*(1.f/16777216);}
static void droplets(f32*H,int n,int ND,int life,f32 er,f32 dp,f32 lim0){int N=n*n,m=n-1;f32 cell=LW/n;f32*P=malloc(4*N);memcpy(P,H,4*N);int bo[32][2];f32 bw[32];int bn=0;f32 bsu=0;for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++){f32 d=sqrtf(a*a+b*b);if(d<=2.01f){bo[bn][0]=b;bo[bn][1]=a;bw[bn]=2.6f-d;bsu+=bw[bn++];}}for(int i=0;i<bn;i++)bw[i]/=bsu;
  for(int d=0;d<ND;d++){f32 x=rnd()*n,z=rnd()*n;{int i=((int)z&m)*n+((int)x&m);if(W[i]>.95f||bs[i])continue;}f32 dx=0,dz=0,sp=1,wat=1,sed=0;
    for(int k=0;k<life;k++){int i=floorf(x),j=floorf(z);f32 u=x-i,w=z-j;i&=m;j&=m;int i1=(i+1)&m,j1=(j+1)&m;f32 a=H[j*n+i],b=H[j*n+i1],e=H[j1*n+i],g=H[j1*n+i1];f32 gx=(b-a)*(1-w)+(g-e)*w,gz=(e-a)*(1-u)+(g-b)*u;f32 h=a*(1-u)*(1-w)+b*u*(1-w)+e*(1-u)*w+g*u*w;
      f32 in=.25f;dx=dx*in-gx*(1-in)*(1/cell);dz=dz*in-gz*(1-in)*(1/cell);f32 l=sqrtf(dx*dx+dz*dz);if(l<1e-5f)break;dx/=l;dz/=l;f32 nx=x+dx,nz=z+dz,dh=bl(H,n,nx,nz)-h,sl=-dh/cell;f32 cap=fmaxf(sl,.02f)*sp*wat*5.5f*cell/4;
      if(sed>cap||dh>0){f32 q=dh>0?fminf(dh,sed):(sed-cap)*dp;sed-=q;H[j*n+i]+=q*(1-u)*(1-w);H[j*n+i1]+=q*u*(1-w);H[j1*n+i]+=q*(1-u)*w;H[j1*n+i1]+=q*u*w;}
      else{f32 q=fminf((cap-sed)*er,-dh);for(int s=0;s<bn;s++)H[((j+bo[s][1])&m)*n+((i+bo[s][0])&m)]-=q*bw[s];sed+=q;}
      sp=sqrtf(fmaxf(.05f,sp*sp*.92f+sl*1.6f));if(sp>3.2f)sp=3.2f;wat*=.985f;x=nx;z=nz;if(x<0)x+=n;if(z<0)z+=n;if(x>=n)x-=n;if(z>=n)z-=n;}}
  FA(i,N){f32 d=H[i]-P[i];if(d<-lim0)d=-lim0-lim0*(1-expf((d+lim0)/lim0));if(d>lim0*.7f)d=lim0*.7f;H[i]=P[i]+d*(1-W[i]);}free(P);}
static void dump(const char*o,const char*nm,f32*H,int n){char p[256];sprintf(p,"%s/%s",o,nm);f32*q=H;int f_=0;while(n<2048){f32*r=up2(q,n);if(f_)free(q);q=r;f_=1;n*=2;}FILE*f=fopen(p,"wb");fwrite(q,4,2048*2048,f);fclose(f);if(f_)free(q);}
int main(int c,char**v){const char*o=c>1?v[1]:"/tmp/geo";char p[256];FILE*f;int M=2048*2048;heap=malloc(sizeof(HN)*(M+10));order=malloc(4*M);rec=malloc(4*M);area=malloc(4*M);rd=malloc(4*M);vis=malloc(M);
  #define RDF(a,nm) a=malloc(4*M);sprintf(p,"%s/" nm,o);f=fopen(p,"rb");fread(a,4,M,f);fclose(f);
  RDF(gS,"ship.f32") RDF(gD,"dist.f32") RDF(gC,"cap.f32")
  int n=256;f32*H;if(getenv("DETAIL")){n=2048;fields(n);RDF(H,"s1.f32")}else{fields(n);H=dn(gS,2048,n);Us=malloc(4*n*n);for(int i=0;i<n*n;i++)Us[i]=.1f+E[i]/900;
  evolve(H,n,260,30,0,1,1);warp(H,n,190,9,2,201);evolve(H,n,40,30,0,1,1);

  #define UP {f32*q=up2(H,n);free(H);H=q;q=up2(Us,n);free(Us);Us=q;n*=2;fields(n);}
  UP warp(H,n,120,16,3,211);evolve(H,n,40,14,1,1,1);glacier(H,n);warp(H,n,60,30,2,221);evolve(H,n,8,8,2,1,.3f);glacier(H,n);warp(H,n,44,40,2,231);dump(o,"s1.f32",H,n);
  UP UP}
  gully(H,n,400,.15f,301);gully(H,n,215,.19f,311);gully(H,n,118,.20f,321);droplets(H,n,900000,90,.05f,.10f,9);gully(H,n,64,.17f,331);strata(H,n,1);gully(H,n,35,.15f,341);
  droplets(H,n,700000,60,.045f,.10f,4);rough(H,n);gully(H,n,19,.13f,351);
  sprintf(p,"%s/rock.f32",o);f=fopen(p,"wb");fwrite(H,4,M,f);fclose(f);
  // ---- loose debris: steep rock sheds, rubble travels until it rests at ~34 deg: aprons and cones under gullies
  f32*S=calloc(M,4),*q=malloc(4*M),*g=calloc(M,4);int m=n-1;
  FA(i,M){f32 x=(i%n+.5f)*4,z=(i/n+.5f)*4;q[i]=.62f+.07f*fbm(x,z,30,3,81,.5f);}
  for(int t=0;t<420;t++){f32 shed=t<300?1:0;
    #pragma omp parallel for schedule(static)
    for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 h=H[i],s=0,mx=0,st=0;for(int k=0;k<8;k++){int j=((z+DZ[k])&m)*n+((x+DX[k])&m);f32 L=k<4?4:5.657f;f32 d=h-H[j]-q[i]*L;if(d>0){s+=d;if(d>mx)mx=d;}f32 e=(h-H[j])/L;if(e>st)st=e;}
      f32 mv=0;if(W[i]<.9f){f32 av=S[i]+shed*.010f*sst(.95f,1.7f,st)*(1-W[i]);mv=fminf(av,mx*.30f);}g[i]=s>0?mv/s:0;}
    #pragma omp parallel for schedule(static)
    for(int z=0;z<n;z++)for(int x=0;x<n;x++){int i=z*n+x;f32 h=H[i],d=0;for(int k=0;k<8;k++){int j=((z+DZ[k])&m)*n+((x+DX[k])&m);f32 L=k<4?4:5.657f;if(g[j]>0){f32 e=H[j]-h-q[j]*L;if(e>0)d+=g[j]*e;}if(g[i]>0){f32 e=h-H[j]-q[i]*L;if(e>0)d-=g[i]*e;}}rd[i]=d;}
    FA(i,M){H[i]+=rd[i];S[i]+=rd[i];if(S[i]<0)S[i]=0;}}
  // ---- final blend back to the untouched road corridor
  FA(i,M){f32 w=1-sst(124,320,gD[i]);H[i]=mix(H[i],gS[i],w);if(gD[i]<=122)H[i]=gS[i];S[i]*=1-w;}
  {f32*B=malloc(4*M);memcpy(B,H,4*M);uint8_t*b=bs;flood(B,b,n,3);f32*a=malloc(4*M);for(int i=0;i<M;i++)a[i]=log2f(area[i]);sprintf(p,"%s/flow.f32",o);f=fopen(p,"wb");fwrite(a,4,M,f);fclose(f);
   for(int i=0;i<M;i++)a[i]=Lm[i]*band(H[i]+dipx[i]);sprintf(p,"%s/lith.f32",o);f=fopen(p,"wb");fwrite(a,4,M,f);fclose(f);}
  sprintf(p,"%s/nat.f32",o);f=fopen(p,"wb");fwrite(H,4,M,f);fclose(f);sprintf(p,"%s/sed.f32",o);f=fopen(p,"wb");fwrite(S,4,M,f);fclose(f);return 0;}
