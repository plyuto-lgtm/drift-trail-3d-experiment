// quick offline landscape renderer: height + masks from the road. v3 height.f32 out.ppm w h fovTan s yaw [s yaw ...]
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
typedef float f32;static f32*H,*S,*T,*mx[12];static unsigned char*A,*B;static int hasM=0;
static inline f32 smp(const f32*a,int n,f32 x,f32 z){int i=floorf(x),j=floorf(z);f32 u=x-i,v=z-j;int m=n-1;const f32*r0=a+(j&m)*n,*r1=a+((j+1)&m)*n;return (r0[i&m]*(1-u)+r0[(i+1)&m]*u)*(1-v)+(r1[i&m]*(1-u)+r1[(i+1)&m]*u)*v;}
#include "shadow.h"
static inline f32 sst(f32 a,f32 b,f32 x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
static f32 hh(f32 x,f32 z){return smp(H,2048,x/4-.5f,z/4-.5f);}
static f32 mk(unsigned char*M,int c,f32 x,f32 z){x=x/4-.5f;z=z/4-.5f;int i=floorf(x),j=floorf(z);f32 u=x-i,v=z-j;
#define P(a,b) M[(((b)&2047)*2048+((a)&2047))*3+c]
 return ((P(i,j)*(1-u)+P(i+1,j)*u)*(1-v)+(P(i,j+1)*(1-u)+P(i+1,j+1)*u)*v)/255.f;}
int main(int c,char**v){int n=2048;H=malloc(4*n*n);S=malloc(4*n*n);T=malloc(4*n*n);FILE*f=fopen(v[1],"rb");fread(H,4,n*n,f);fclose(f);
 f32*R=malloc(28*14981);f=fopen("/tmp/geo/route.f32","rb");fread(R,28,14981,f);fclose(f);
 if((f=fopen("/tmp/geo/w/maskA.raw","rb"))&&getenv("MASK")){A=malloc(3*n*n);B=malloc(3*n*n);fread(A,3,n*n,f);fclose(f);f=fopen("/tmp/geo/w/maskB.raw","rb");fread(B,3,n*n,f);fclose(f);hasM=1;}
 shadow_h(H,n,4,S,T);int W=atoi(v[3]),HH=atoi(v[4]);f32 ft=atof(v[5]);int nv=(c-6)/2;unsigned char*O=malloc(W*HH*nv*3);f32 fogk=getenv("FOG")?atof(getenv("FOG")):1;
 f32*AO=malloc(4*n*n);{f32*b=malloc(4*n*n),*q=malloc(4*n*n);for(int i=0;i<n*n;i++)AO[i]=1;int rr[3]={3,10,34};for(int k=0;k<3;k++){int r=rr[k];memcpy(b,H,4*n*n);for(int it=0;it<2;it++){for(int z=0;z<n;z++){f32 s=0;for(int x=-r;x<=r;x++)s+=b[z*n+(x&2047)];for(int x=0;x<n;x++){q[z*n+x]=s/(2*r+1);s+=b[z*n+((x+r+1)&2047)]-b[z*n+((x-r)&2047)];}}for(int x=0;x<n;x++){f32 s=0;for(int z=-r;z<=r;z++)s+=q[(z&2047)*n+x];for(int z=0;z<n;z++){b[z*n+x]=s/(2*r+1);s+=q[((z+r+1)&2047)*n+x]-q[((z-r)&2047)*n+x];}}}for(int i=0;i<n*n;i++){f32 d=(b[i]-H[i])/(4*r);AO[i]*=1/(1+fmaxf(0,d*3.2f+.10f));}}}
 // tiles of max height
 f32*M=malloc(4*128*128);for(int i=0;i<128*128;i++)M[i]=0;for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32*q=&M[(z>>4)*128+(x>>4)];if(H[z*n+x]>*q)*q=H[z*n+x];}f32*M2=malloc(4*128*128);for(int z=0;z<128;z++)for(int x=0;x<128;x++){f32 q=0;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)q=fmaxf(q,M[((z+a)&127)*128+((x+b)&127)]);M2[z*128+x]=q;}
 for(int k=0;k<nv;k++){f32 s=atof(v[6+2*k]),yo=atof(v[7+2*k]);int r=((int)(s/1.99995f))%14981;f32*q=R+7*r;f32 yaw=q[3];f32 ex=q[0]+cosf(yaw)*1.7f,ez=q[1]-sinf(yaw)*1.7f,ey=q[2]+1.25f;f32 pit=.06f;if(s<0){static f32 cm[]={7600,700,7300,.95f, 4200,560,7300,-.9f, 4300,500,5600,-1.9f, 7300,700,7900,.6f, 3500,420,4600,-2.4f, 1500,260,7600,-.75f, 6500,1000,7600,.35f, 4600,800,500,-1.6f};f32*g=cm+4*(int)(-s-1);ex=g[0];ey=g[1];ez=g[2];yaw=g[3];pit=-.10f;}yaw+=yo;f32 fx=-sinf(yaw),fz=-cosf(yaw),rx=cosf(yaw),rz=-sinf(yaw);
  #pragma omp parallel for schedule(dynamic,2)
  for(int y=0;y<HH;y++)for(int x=0;x<W;x++){f32 px=(2*(x+.5f)/W-1)*ft*W/HH,py=(1-2*(y+.5f)/HH)*ft+pit;f32 dx=fx+rx*px,dz=fz+rz*px,dy=py,l=1/sqrtf(dx*dx+dy*dy+dz*dz);dx*=l;dy*=l;dz*=l;f32 t=14,pt=0;int hit=0;while(t<15000){f32 X=ex+dx*t,Z=ez+dz*t,Y=ey+dy*t;f32 m=M2[(((int)floorf(Z/64))&127)*128+(((int)floorf(X/64))&127)];if(Y>m+2){if(dy>0&&Y>1700)break;pt=t;t+=fmaxf(40,(Y-m)*.6f);continue;}f32 h=hh(X,Z);if(Y<h){hit=1;break;}pt=t;t+=fmaxf(.0012f*t+.3f,(Y-h)*.33f);}
   f32 sd=dx*.2054f+dy*.1564f-dz*.9661f*1;f32 sky[3]={.50f+1.6f*powf(fmaxf(sd,0),6),.42f+.75f*powf(fmaxf(sd,0),8),.50f+.22f*powf(fmaxf(sd,0),12)};f32 col[3]={sky[0],sky[1],sky[2]};
   if(hit){for(int i=0;i<7;i++){f32 m=.5f*(pt+t);if(ey+dy*m<hh(ex+dx*m,ez+dz*m))t=m;else pt=m;}f32 X=ex+dx*t,Z=ez+dz*t,Y=ey+dy*t;f32 e=fmaxf(3,t*.0016f);f32 gx=(hh(X+e,Z)-hh(X-e,Z))/(2*e),gz=(hh(X,Z+e)-hh(X,Z-e))/(2*e);f32 L=1/sqrtf(1+gx*gx+gz*gz),nx=-gx*L,ny=L,nz=-gz*L;f32 sl=sqrtf(gx*gx+gz*gz);
     f32 a[3]={.19f,.17f,.13f};f32 rk=sst(.62f,.95f,sl);if(hasM){f32 rok=mk(A,0,X,Z),sc=mk(A,1,X,Z),gr=mk(A,2,X,Z),fo=mk(B,0,X,Z),sn=mk(B,1,X,Z);f32 base[3]={.17f,.15f,.12f};for(int i=0;i<3;i++){static const f32 cr[3]={.20f,.19f,.175f},cs[3]={.26f,.25f,.235f},cg[3]={.13f,.105f,.05f},cf[3]={.022f,.030f,.014f};f32 q=base[i];q+=(cg[i]-q)*gr;q+=(cs[i]-q)*sc;q+=(cr[i]-q)*rok;q+=(cf[i]-q)*fo;q+=(.78f-q)*sn;a[i]=q*.75f;}}
     else for(int i=0;i<3;i++)a[i]=a[i]*(1-rk)+.17f*rk;
     f32 sh=sst(-3-t*.002f,3+t*.002f,Y-smp(S,2048,X/4-.5f,Z/4-.5f)+1);f32 nl=nx*.2054f+ny*.1564f-nz*.9661f;if(nl<0)nl=0;nl*=sh;f32 am=(.38f+.42f*ny+.42f*fmaxf(0,-nz)+.12f*nx)*smp(AO,2048,X/4-.5f,Z/4-.5f)*1.25f;static const f32 su[3]={3.2f,1.85f,.95f},sk[3]={.42f,.42f,.55f};
     for(int i=0;i<3;i++){f32 o=a[i]*(su[i]*nl+sk[i]*am);f32 fk=1-expf(-t*fogk*(i==2?1.45e-4f:i==1?1.15e-4f:0.95e-4f)*expf(-fmaxf(0,.5f*(Y+ey)-150)/900));col[i]=o*(1-fk)+sky[i]*.62f*fk;}}
   for(int i=0;i<3;i++){f32 u=col[i]*1.35f;u=u*(1+u*.12f)/(1+u*.75f);int g=255*powf(fminf(u,1),1/2.2f);O[((k*HH+y)*W+x)*3+i]=g;}}}
 f=fopen(v[2],"wb");fprintf(f,"P6\n%d %d\n255\n",W,HH*nv);fwrite(O,3,W*HH*nv,f);fclose(f);return 0;}
