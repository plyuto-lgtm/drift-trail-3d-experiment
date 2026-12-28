// route.f32 lit0 -> dist.f32 (m to road, <=900), cap.f32 (highest ground that keeps today's sun on the road)
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
typedef float f32;
int main(){int n=2048,N=n*n,R=14981;f32*F=malloc(4*7*R),*L=malloc(8*R);FILE*f=fopen("/tmp/geo/route.f32","rb");fread(F,28,R,f);fclose(f);f=fopen("/tmp/geo/lit0.f32","rb");fread(L,4,R,f);fclose(f);
 f32*D=malloc(4*N),*C=malloc(4*N);for(int i=0;i<N;i++)D[i]=900,C[i]=5000;
 for(int r=0;r<R;r+=2){f32 x=F[r*7]/4-.5f,z=F[r*7+1]/4-.5f;int cx=floorf(x),cz=floorf(z),q=226;for(int b=-q;b<=q;b++)for(int a=-q;a<=q;a++){f32 u=cx+a-x,v=cz+b-z,d=4*sqrtf(u*u+v*v);int i=((cz+b)&2047)*n+((cx+a)&2047);if(d<D[i])D[i]=d;}}
 f32 tx=0.2054f/0.98768f,tz=-0.9661f/0.98768f,ta=0.1564f/0.98768f;
 for(int r=0;r<R;r++)if(L[r]>.5f){for(f32 t=8;t<9500;t+=3){f32 x=(F[r*7]+t*tx)/4,z=(F[r*7+1]+t*tz)/4;int i=((int)floorf(z)&2047)*n+((int)floorf(x)&2047);f32 c=F[r*7+2]+.6f+t*ta;if(c<C[i])C[i]=c;}}
 // cone ramps so a cap edge never makes a wall
 f32 k=.42f*4;for(int it=0;it<3;it++){for(int z=0;z<2*n;z++)for(int x=0;x<2*n;x++){int i=(z&2047)*n+(x&2047);f32 v=C[i],a=C[(z&2047)*n+((x-1)&2047)]+k,b=C[((z-1)&2047)*n+(x&2047)]+k,c=C[((z-1)&2047)*n+((x-1)&2047)]+k*1.4142f,d=C[((z-1)&2047)*n+((x+1)&2047)]+k*1.4142f;if(a<v)v=a;if(b<v)v=b;if(c<v)v=c;if(d<v)v=d;C[i]=v;}
  for(int z=2*n;z>0;z--)for(int x=2*n;x>0;x--){int i=(z&2047)*n+(x&2047);f32 v=C[i],a=C[(z&2047)*n+((x+1)&2047)]+k,b=C[((z+1)&2047)*n+(x&2047)]+k,c=C[((z+1)&2047)*n+((x-1)&2047)]+k*1.4142f,d=C[((z+1)&2047)*n+((x+1)&2047)]+k*1.4142f;if(a<v)v=a;if(b<v)v=b;if(c<v)v=c;if(d<v)v=d;C[i]=v;}}
 f=fopen("/tmp/geo/dist.f32","wb");fwrite(D,4,N,f);fclose(f);f=fopen("/tmp/geo/cap.f32","wb");fwrite(C,4,N,f);fclose(f);return 0;}
