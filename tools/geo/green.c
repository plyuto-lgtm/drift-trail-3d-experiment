// ero dir W H cell(m) steps  : in T.f32 (start), wg.f32 (0 fixed .. 1 free), dip.f32 (added to the height for the beds), n1.f32 (-1..1), rg.f32 (roughness of bare rock, m), hb.f32 (above .5: a cliff that holds) ; out E.f32 Q.f32 (log2 drainage area, m2) D.f32 (rubble, m) B.f32 (hardness)
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef unsigned u32;
static int W,Ht,NN;static float cs;
static inline float sat(float x){return x<0?0:x>1?1:x;}static inline float mixf(float a,float b,float t){return a+(b-a)*t;}static inline float sst(float a,float b,float x){x=sat((x-a)/(b-a));return x*x*(3-2*x);}
static inline u32 hs(u32 x,u32 y,u32 s){u32 h=(x*0x9E3779B1u)^(y*0x85EBCA77u)^(s*0xC2B2AE3Du);h^=h>>15;h*=0x2C1B3C6Du;h^=h>>12;h*=0x297A2D39u;h^=h>>15;return h;}
static inline float h01(u32 x,u32 y,u32 s){return hs(x,y,s)/4294967296.f;}
static float*rd(const char*d,const char*f){char b[300];sprintf(b,"%s/%s.f32",d,f);float*a=malloc(4*NN);FILE*F=fopen(b,"rb");if(!F||fread(a,4,NN,F)!=NN){fprintf(stderr,"bad %s\n",b);exit(1);}fclose(F);return a;}
static void wr(const char*d,const char*f,float*a){char b[300];sprintf(b,"%s/%s.f32",d,f);FILE*F=fopen(b,"wb");fwrite(a,4,NN,F);fclose(F);}
static const int X8[8]={1,1,0,-1,-1,-1,0,1},Z8[8]={0,1,1,1,0,-1,-1,-1};static const float L8[8]={1,1.41421f,1,1.41421f,1,1.41421f,1,1.41421f};
typedef struct{float h;int i;}Q;static Q*hp;static int nh;
static void push(float h,int i){int k=nh++;while(k){int p=(k-1)/2;if(hp[p].h<=h)break;hp[k]=hp[p];k=p;}hp[k].h=h;hp[k].i=i;}
static Q pop(void){Q r=hp[0],l=hp[--nh];int k=0;for(;;){int c=2*k+1;if(c>=nh)break;if(c+1<nh&&hp[c+1].h<hp[c].h)c++;if(hp[c].h>=l.h)break;hp[k]=hp[c];k=c;}hp[k]=l;return r;}
int main(int c,char**v){const char*d=v[1];W=atoi(v[2]);Ht=atoi(v[3]);cs=atof(v[4]);int steps=atoi(v[5]);float KK=atof(v[6]),stp=atof(v[7]),AT=atof(v[8]),CR=atof(v[9]);NN=W*Ht;float*H=rd(d,"T"),*wg=rd(d,"wg"),*dip=rd(d,"dip"),*n1=rd(d,"n1"),*rg=rd(d,"rg"),*hb=rd(d,"hb"),*T0=malloc(4*NN);memcpy(T0,H,4*NN);
 float*A=malloc(4*NN),*Hf=malloc(4*NN),*HD=malloc(4*NN),*D=calloc(NN,4);int*rc=malloc(4*NN),*ord=malloc(4*NN);char*dn=malloc(NN);float*len=malloc(4*NN);hp=malloc(sizeof(Q)*(NN+8));
 // lava beds: hard flows 7 to 24 m thick, soft red ash between them
 enum{TB=16384};static float hrd[TB];{int i=0;u32 k=0;while(i<TB){int t=8*((k&1)?4+22*powf(h01(k,1,9),1.6f):5+22*powf(h01(k,1,9),1.4f));float h=(k&1)?.55f+.45f*h01(k,2,9):.02f+.26f*h01(k,3,9);for(int j=0;j<t&&i<TB;j++)hrd[i++]=h;k++;}}
 #define BED(i) ({int q=(int)((H[i]+dip[i])*8);q=q<0?0:q>TB-1?TB-1:q;fmaxf(hrd[q],hb[i]);})
 for(int st=0;st<steps;st++){ // fill pits from the border inwards, every cell drains to the one that found it or to its steepest neighbour
  memset(dn,0,NN);nh=0;int no=0;for(int z=0;z<Ht;z++)for(int x=0;x<W;x++){int i=z*W+x;if(!x||!z||x==W-1||z==Ht-1){push(H[i],i);dn[i]=1;rc[i]=i;Hf[i]=H[i];}}
  while(nh){Q q=pop();int i=q.i,x=i%W,z=i/W;ord[no++]=i;for(int k=0;k<8;k++){int a=x+X8[k],b=z+Z8[k];if(a<0||b<0||a>=W||b>=Ht)continue;int j=b*W+a;if(dn[j])continue;dn[j]=1;rc[j]=i;len[j]=L8[k]*cs;Hf[j]=fmaxf(H[j],Hf[i]+1e-4f);push(Hf[j],j);}}
  for(int n=0;n<NN;n++){int i=ord[n],x=i%W,z=i/W;if(rc[i]==i)continue;float bs=0;int bk=-1;for(int k=0;k<8;k++){int j=(z+Z8[k])*W+x+X8[k];float s=(Hf[i]-Hf[j])/L8[k]*(.75f+.5f*h01(i,k,st));if(s>bs){bs=s;bk=k;}}if(bk>=0){rc[i]=(z+Z8[bk])*W+x+X8[bk];len[i]=L8[bk]*cs;}}
  if(st%8==7||st==steps-1)for(int i=0;i<NN;i++)if(wg[i]>0)H[i]=Hf[i]; // no pits: a hollow at the seam to the old ground fills up
  for(int i=0;i<NN;i++)A[i]=cs*cs;for(int n=NN-1;n>=0;n--){int i=ord[n];if(rc[i]!=i&&Hf[rc[i]]<Hf[i])A[rc[i]]+=A[i];}
  float dt=1;for(int n=0;n<NN;n++){int i=ord[n],r=rc[i];if(r==i||wg[i]<=0)continue;float hd=BED(i);HD[i]=hd;float a=fmaxf(A[i]-AT,0);float k=KK*powf(a,.47f)*(1.25f-1.05f*hd)*(.15f+1.9f*sat(.45f+.9f*n1[i])*sat(.45f+.9f*n1[i]))*wg[i]*dt/len[i];if(H[i]>H[r])H[i]=(H[i]+k*H[r])/(1+k);}
  // frost: hard beds stand at 65 degrees, ash and rubble at 38; what falls lies below
  for(int it=0;it<3;it++)for(int zz=1;zz<Ht-1;zz++)for(int xx=1;xx<W-1;xx++){int x=(it&1)?W-1-xx:xx,z=(it&2)?Ht-1-zz:zz,i=z*W+x;if(wg[i]<=0)continue;float hd=BED(i);float tl=(D[i]>.4f?.72f:mixf(.80f,hb[i]>.5f?4.f:2.3f,sst(.3f,.7f,hd)))*cs;int bj=-1;float bs=0;for(int k=0;k<8;k++){int j=(z+Z8[k])*W+x+X8[k];float dl=(H[i]-H[j])/L8[k]-tl;if(dl>bs){bs=dl;bj=j;}}if(bj>=0){float q=fminf(bs*.35f,1.f)*wg[i];H[i]-=q;H[bj]+=q*.8f;D[bj]+=q*.8f;D[i]=fmaxf(0,D[i]-q);}}
  // creep: soft ground rounds off
  if(st%4==3)for(int z=1;z<Ht-1;z++)for(int x=1;x<W-1;x++){int i=z*W+x;if(wg[i]<=0)continue;float l=(H[i-1]+H[i+1]+H[i-W]+H[i+W])*.25f-H[i];Hf[i]=l*CR*(1-.6f*sst(.3f,.7f,BED(i)))*wg[i];}
  if(st%4==3)for(int z=1;z<Ht-1;z++)for(int x=1;x<W-1;x++){int i=z*W+x;if(wg[i]>0)H[i]+=Hf[i];}
  for(int i=0;i<NN;i++)D[i]*=.985f;
 }
 // the beds as steps: a hard flow stands up, the ash above it lies back; strongest on ribs, nearly gone in the gullies where rubble covers it
 {static float tab[TB],m[TB];float a=0,me=0;for(int i=0;i<TB;i++)me+=hrd[i];me/=TB;for(int i=0;i<TB;i++){a+=(hrd[i]-me)/8;tab[i]=a;}for(int i=0;i<TB;i++){float s=0;int n=0;for(int j=-160;j<=160;j++)if(i+j>=0&&i+j<TB){s+=tab[i+j];n++;}m[i]=tab[i]-s/n;}
  float*B1=malloc(4*NN),*B2=malloc(4*NN);memcpy(B1,H,4*NN);for(int it=0;it<40;it++){for(int z=1;z<Ht-1;z++)for(int x=1;x<W-1;x++){int i=z*W+x;B2[i]=(B1[i-1]+B1[i+1]+B1[i-W]+B1[i+W])*.25f;}for(int z=1;z<Ht-1;z++)memcpy(B1+z*W+1,B2+z*W+1,4*(W-2));}
  for(int z=1;z<Ht-1;z++)for(int x=1;x<W-1;x++){int i=z*W+x;if(wg[i]<=0)continue;float gx=(B1[i+1]-B1[i-1])/(2*cs),gz=(B1[i+W]-B1[i-W])/(2*cs),sl=sqrtf(gx*gx+gz*gz),rib=sat(.75f+(H[i]-B1[i])*.16f)*(1-.75f*sst(2.f,7.f,H[i]-B1[i]));int q=(int)((H[i]+dip[i])*8);q=q<0?0:q>TB-1?TB-1:q;Hf[i]=stp*m[q]*sst(.30f,.62f,sl)*rib*(1-.8f*sat(hb[i]))*(.15f+1.25f*sat(n1[i]*1.1f+.5f))*wg[i];}
  for(int z=1;z<Ht-1;z++)for(int x=1;x<W-1;x++){int i=z*W+x;if(wg[i]>0)H[i]+=Hf[i]-rg[i]*sst(.55f,1.1f,hypotf(H[i+1]-H[i-1],H[i+W]-H[i-W])/(2*cs))*wg[i];}
  for(int it=0;it<10;it++)for(int zz=1;zz<Ht-1;zz++)for(int xx=1;xx<W-1;xx++){int x=(it&1)?W-1-xx:xx,z=(it&2)?Ht-1-zz:zz,i=z*W+x;if(wg[i]<=0)continue;float hd=BED(i);float tl=(D[i]>.8f?.74f:mixf(.85f,hb[i]>.5f?4.f:2.6f,sst(.3f,.7f,hd)))*cs;int bj=-1;float bs=0;for(int k=0;k<8;k++){int j=(z+Z8[k])*W+x+X8[k];float dl=(H[i]-H[j])/L8[k]-tl;if(dl>bs){bs=dl;bj=j;}}if(bj>=0){float q=fminf(bs*.35f,1.f)*wg[i];H[i]-=q;H[bj]+=q;D[bj]+=q;D[i]=fmaxf(0,D[i]-q);}}}
 for(int i=0;i<NN;i++){A[i]=log2f(A[i]);HD[i]=BED(i);}
 double a=0,b=0;int m=0;for(int i=0;i<NN;i++)if(wg[i]>.5){a+=H[i]-T0[i];b+=fabsf(H[i]-T0[i]);m++;}printf("mean cut %.1f m, mean change %.1f m\n",a/m,b/m);
 wr(d,"E",H);wr(d,"Q",A);wr(d,"D",D);wr(d,"HD",HD);return 0;}
