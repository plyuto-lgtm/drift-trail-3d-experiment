// The second scale of the land, 8 to 60 m: beds of hard and soft rock, ribs, then water that cuts gullies between them and lays down what it took in fans, then frost: what stands too steep slides to the foot.
// Takes the land without the round crags of loop.py; leaves everything nearer than 70 m to the road as it is. usage: relief <dir> drops
// in (raw f32, 2048^2, torus): H0 dist n1 n2 n3 W(10) A1(3); out: H dep (loose rubble, m) flow (log2 of the drops) hard (0..1) dsl
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define N 2048
#define NN (N*N)
#define M_ (N-1)
typedef unsigned u32;
static inline float sat(float x){return x<0?0:x>1?1:x;}
static inline float mixf(float a,float b,float t){return a+(b-a)*t;}
static inline float sst(float a,float b,float x){x=sat((x-a)/(b-a));return x*x*(3-2*x);}
static inline u32 hs(u32 x,u32 y,u32 s){u32 h=(x*0x9E3779B1u)^(y*0x85EBCA77u)^(s*0xC2B2AE3Du);h^=h>>15;h*=0x2C1B3C6Du;h^=h>>12;h*=0x297A2D39u;h^=h>>15;return h;}
static inline float h01(u32 x,u32 y,u32 s){return hs(x,y,s)/4294967296.f;}
static inline float gr(u32 x,u32 y,u32 s,float fx,float fy){float a=h01(x,y,s)*6.2831853f;return cosf(a)*fx+sinf(a)*fy;}
static float GC[256],GS[256];
static void gini(void){for(int i=0;i<256;i++){GC[i]=cosf(i*6.2831853f/256);GS[i]=sinf(i*6.2831853f/256);}}
// gradient noise, period p cells over the torus; x,y in cells; about -.7...7
static inline float pn(float x,float y,int p,u32 s){int i=floorf(x),j=floorf(y);float f=x-i,g=y-j,u=f*f*f*(f*(f*6-15)+10),v=g*g*g*(g*(g*6-15)+10);int i0=((i%p)+p)%p,j0=((j%p)+p)%p,i1=(i0+1)%p,j1=(j0+1)%p;
 #define G_(a,b,dx,dy) ({u32 q=hs(a,b,s)>>24;GC[q]*(dx)+GS[q]*(dy);})
 float a=G_(i0,j0,f,g),b=G_(i1,j0,f-1,g),c=G_(i0,j1,f,g-1),d=G_(i1,j1,f-1,g-1);return mixf(mixf(a,b,u),mixf(c,d,u),v)*1.5f;}
static float*rd(const char*f,size_t n){float*a=malloc(4*n);FILE*F=fopen(f,"rb");if(!F){fprintf(stderr,"no %s\n",f);exit(1);}if(fread(a,4,n,F)!=n){fprintf(stderr,"short %s\n",f);exit(1);}fclose(F);return a;}
static void wr(const char*f,const float*a,size_t n){FILE*F=fopen(f,"wb");fwrite(a,4,n,F);fclose(F);}
static inline float bl(const float*a,float x,float z){int i=floorf(x),j=floorf(z);float u=x-i,v=z-j;const float*r0=a+(j&M_)*N,*r1=a+((j+1)&M_)*N;return (r0[i&M_]*(1-u)+r0[(i+1)&M_]*u)*(1-v)+(r1[i&M_]*(1-u)+r1[(i+1)&M_]*u)*v;}
static void blur(const float*a,float*o,float sg){int r=ceilf(sg*3);float w[200],s=0;for(int i=-r;i<=r;i++)s+=w[i+r]=expf(-.5f*i*i/(sg*sg));for(int i=0;i<=2*r;i++)w[i]/=s;float*t=malloc(4*NN);
 for(int z=0;z<N;z++)for(int x=0;x<N;x++){float v=0;for(int i=-r;i<=r;i++)v+=w[i+r]*a[z*N+((x+i)&M_)];t[z*N+x]=v;}
 memset(o==a?t+0:o,0,o==a?0:4*NN);float*q=malloc(4*NN);memset(q,0,4*NN);for(int i=-r;i<=r;i++)for(int z=0;z<N;z++){const float*p=t+((z+i)&M_)*N;float*d=q+z*N,k=w[i+r];for(int x=0;x<N;x++)d[x]+=k*p[x];}memcpy(o,q,4*NN);free(q);free(t);}
#define TB 8192
static float tab[TB],hrd[TB]; // over y' 0 .. 2048 m, 4 per metre
static float *H,*H0,*D,*FL,*HD,*wg,*rp;
static u32 rs=12345;static inline float rn(void){rs^=rs<<13;rs^=rs>>17;rs^=rs<<5;return (rs>>8)/16777216.f;}
int main(int c,char**v){char b[300];const char*d=v[1];gini();
 #define IN(n,k) ({sprintf(b,"%s/%s.f32",d,n);rd(b,(size_t)NN*(k));})
 #define OUT(n,a) sprintf(b,"%s/%s.f32",d,n);wr(b,a,NN)
 H0=IN("H0",1);float*dist=IN("dist",1),*n1=IN("n1",1),*n2=IN("n2",1),*n3=IN("n3",1),*W=IN("W",10),*A=IN("A1",3);int nd=atoi(v[2]);
 H=malloc(4*NN);memcpy(H,H0,4*NN);D=calloc(NN,4);FL=calloc(NN,4);HD=calloc(NN,4);wg=calloc(NN,4);rp=calloc(NN,4);float*S=malloc(4*NN),*T=malloc(4*NN);
 // beds: thickness 5 to 26 m, hard ones stand out as steps
 {float m[TB];int i=0;u32 k=0;while(i<TB){int t=4*(5+20*powf(h01(k,1,9),1.8f));float h=(k&1)?.62f+.38f*h01(k,2,9):.05f+.40f*h01(k,3,9);for(int j=0;j<t&&i<TB;j++)hrd[i++]=h;k++;}
  for(int it=0;it<3;it++){memcpy(m,hrd,sizeof m);for(int i=1;i<TB-1;i++)hrd[i]=(m[i-1]+2*m[i]+m[i+1])*.25f;}
  float a=0,mean=0;for(int i=0;i<TB;i++)mean+=hrd[i];mean/=TB;for(int i=0;i<TB;i++){a+=(hrd[i]-mean)*.25f;tab[i]=a;}
  for(int i=0;i<TB;i++){float s=0;int n=0;for(int j=-120;j<=120;j++)if(i+j>=0&&i+j<TB){s+=tab[i+j];n++;}m[i]=tab[i]-s/n;}memcpy(tab,m,sizeof m);}
 blur(H0,S,3.f);
 for(int i=0;i<NN;i++)wg[i]=sst(72,135,dist[i])*sst(15,24,H0[i]);{float*q=malloc(4*NN);blur(wg,q,7.f);for(int i=0;i<NN;i++)wg[i]*=sst(.35f,.85f,q[i]);free(q);} // narrow leftovers between two legs of the road stay as they are
 for(int z=0;z<N;z++)for(int x=0;x<N;x++){int i=z*N+x;float gx=(S[z*N+((x+1)&M_)]-S[z*N+((x-1)&M_)])/8,gz=(S[((z+1)&M_)*N+x]-S[((z-1)&M_)*N+x])/8,sl=sqrtf(gx*gx+gz*gz);T[i]=sl;
  float*w=W+i*10,open=w[0]+w[1]+w[2]+w[3];float X=x*4.f,Z=z*4.f;
  float rk=w[1]*1.0f+w[0]*.66f+w[2]*.8f+w[3]*.42f+(1-sat(open))*.85f; // how much rock the stretch has
  float pa=pn(x/52.f*1.0f,z/52.f,N/52?40:1,31);pa=pn(x*40.f/N,z*40.f/N,40,31)*.9f+pn(x*110.f/N,z*110.f/N,110,32)*.7f+pn(x*300.f/N,z*300.f/N,300,33)*.35f; // 200, 75, 27 m
  rp[i]=sat(sst(-.10f,.42f,pa+(sl-.52f)*1.1f+(rk-.7f)*.8f))*sst(.10f,.34f,sl);
  float dip=n1[i]*9.f+n3[i]*26.f+.035f*(X*.8f+Z*.6f)-.035f*8192*0;float y=H0[i]+dip+pn(x*160.f/N,z*160.f/N,160,41)*7.f+pn(x*520.f/N,z*520.f/N,520,42)*2.2f+300.f;
  // the dip term does not close over the torus: fade it to zero at the seam
  float e=fminf(fminf(x,N-1-x),fminf(z,N-1-z))/90.f;if(e<1)y-=.035f*(X*.8f+Z*.6f)*(1-sst(0,1,e));
  int q=(int)(y*4);q=q<0?0:q>TB-1?TB-1:q;HD[i]=hrd[q];
  float am=rp[i]*sst(.30f,.66f,sl);
  float rb=0;{float a=1-fabsf(pn(x*170.f/N,z*170.f/N,170,51))*2.4f,b2=1-fabsf(pn(x*390.f/N,z*390.f/N,390,52))*2.4f,c2=pn(x*760.f/N,z*760.f/N,760,53);rb=a*2.6f+b2*1.5f*(.5f+.5f*sat(a))+c2*1.1f;} // ribs 48, 21, 11 m
  float bump=pn(x*230.f/N,z*230.f/N,230,54)*1.1f+pn(x*560.f/N,z*560.f/N,560,55)*.55f;
  H[i]+=wg[i]*(am*(tab[q]*1.85f+rb*.80f)+(1-am)*bump*sst(.03f,.35f,sl)*.5f);}
 float*Hb=malloc(4*NN);memcpy(Hb,H,4*NN);
 // water
 {const int R=1;for(int n=0;n<nd;n++){float px=rn()*N,pz=rn()*N,dx=0,dz=0,vel=1,wa=1,sd=0;
   {int i=((int)pz&M_)*N+((int)px&M_);if(T[i]<.05f)continue;}
   for(int st=0;st<46;st++){int ix=floorf(px),iz=floorf(pz);float u=px-ix,w=pz-iz;int i00=(iz&M_)*N+(ix&M_),i10=(iz&M_)*N+((ix+1)&M_),i01=((iz+1)&M_)*N+(ix&M_),i11=((iz+1)&M_)*N+((ix+1)&M_);
    float gx=(H[i10]-H[i00])*(1-w)+(H[i11]-H[i01])*w,gz=(H[i01]-H[i00])*(1-u)+(H[i11]-H[i10])*u,h=(H[i00]*(1-u)+H[i10]*u)*(1-w)+(H[i01]*(1-u)+H[i11]*u)*w;
    dx=dx*.25f-gx*.75f;dz=dz*.25f-gz*.75f;float l=sqrtf(dx*dx+dz*dz);if(l<1e-5f)break;dx/=l;dz/=l;float nx=px+dx,nz=pz+dz,h2=bl(H,nx,nz),dh=h2-h;
    float cap=fmaxf(-dh,.05f)*vel*wa*2.1f;FL[i00]+=wa;
    if(sd>cap||dh>0){float a=dh>0?fminf(dh,sd):(sd-cap)*.22f;sd-=a;float k=wg[i00];float q=a*k;H[i00]+=q*(1-u)*(1-w);H[i10]+=q*u*(1-w);H[i01]+=q*(1-u)*w;H[i11]+=q*u*w;D[i00]+=q;}
    else{float hk=1-.86f*HD[i00]*rp[i00];float a=fminf((cap-sd)*.20f*hk,-dh*.8f)*wg[i00];sd+=a;H[i00]-=a*(1-u)*(1-w);H[i10]-=a*u*(1-w);H[i01]-=a*(1-u)*w;H[i11]-=a*u*w;D[i00]=fmaxf(0,D[i00]-a);}
    vel=sqrtf(fmaxf(.04f,vel*vel*.92f-dh*.55f));wa*=.975f;px=nx;pz=nz;if(px<0)px+=N;if(px>=N)px-=N;if(pz<0)pz+=N;if(pz>=N)pz-=N;}}}
 // frost and gravity: hard rock stands to 62 degrees, soft ground to 37
 for(int it=0;it<26;it++){int o=it&1;for(int z=0;z<N;z++)for(int xx=0;xx<N;xx++){int x=o?N-1-xx:xx,i=z*N+x;if(wg[i]<.01f)continue;float hd=HD[i]*rp[i],tl=(D[i]>.35f?.70f:mixf(.78f,1.9f,sst(.35f,.75f,hd)))*4;int bj=-1;float bs=0;static const int X8[8]={1,-1,0,0,1,1,-1,-1},Z8[8]={0,0,1,-1,1,-1,1,-1};
   for(int k=0;k<8;k++){int j=((z+Z8[k])&M_)*N+((x+X8[k])&M_);float dl=(H[i]-H[j])/(k<4?1:1.4142f)-tl;if(dl>bs){bs=dl;bj=j;}}
   if(bj>=0){float a=fminf(bs*.32f,1.2f)*wg[i]*wg[bj];H[i]-=a;H[bj]+=a;D[bj]+=a;D[i]=fmaxf(0,D[i]-a);}}}
 // keep the great forms: only what is smaller than about 70 m stays of the change
 for(int i=0;i<NN;i++)S[i]=H[i]-H0[i];float*Q=malloc(4*NN);blur(S,Q,8.f);double rm=0;for(int i=0;i<NN;i++){float a=S[i]-.75f*Q[i];a=7*tanhf(a/7)*wg[i];H[i]=H0[i]+a;rm+=a*a;}printf("rms change %.2f m\n",sqrt(rm/NN));
 {blur(H,Q,1.1f);for(int i=0;i<NN;i++){float a=H[i]-Q[i];H[i]=Q[i]+1.1f*tanhf(a/1.1f)*wg[i]+a*(1-wg[i]);}} // no needles
 for(int it=0;it<6;it++){memcpy(Q,H,4*NN);for(int z=0;z<N;z++)for(int x=0;x<N;x++){int i=z*N+x;if(wg[i]<.002f)continue;float m=1e9f;for(int a=-4;a<=4;a++)for(int b=-4;b<=4;b++){int r=a*a+b*b;if(r<7||r>18)continue;float h=Q[((z+a)&M_)*N+((x+b)&M_)];if(h<m)m=h;}if(Q[i]<m-.12f)H[i]=mixf(Q[i],m-.05f,.8f);}} // no holes
 for(int i=0;i<NN;i++)FL[i]=log2f(1+FL[i]);OUT("Hn",H);OUT("dep",D);OUT("flow",FL);OUT("hard",HD);OUT("rp",rp);return 0;}
