// maps in.f32 -> shadowH + sky visibility (1024^2 output handled by python)
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
typedef float f32;
static inline f32 smp(const f32*a,int n,f32 x,f32 z){int i=floorf(x),j=floorf(z);f32 u=x-i,v=z-j;int m=n-1;const f32*r0=a+(j&m)*n,*r1=a+((j+1)&m)*n;return (r0[i&m]*(1-u)+r0[(i+1)&m]*u)*(1-v)+(r1[i&m]*(1-u)+r1[(i+1)&m]*u)*v;}
#include "shadow.h"
int main(int c,char**v){int n=2048;f32*H=malloc(4*n*n),*S=malloc(4*n*n),*T=malloc(4*n*n);FILE*f=fopen(v[1],"rb");fread(H,4,n*n,f);fclose(f);shadow_h(H,n,4,S,T);f=fopen(v[2],"wb");fwrite(S,4,n*n,f);fclose(f);f=fopen(v[4],"wb");fwrite(T,4,n*n,f);fclose(f);
 #pragma omp parallel for schedule(dynamic,16)
 for(int z=0;z<n;z++)for(int x=0;x<n;x++){f32 s=0,h=H[z*n+x]+1;for(int k=0;k<12;k++){f32 a=k*.5235988f+.2f,dx=cosf(a),dz=sinf(a),m=0;for(f32 t=1.5f;t<260;t*=1.38f){f32 g=(smp(H,n,x+dx*t,z+dz*t)-h)/(t*4);if(g>m)m=g;}s+=1-m/sqrtf(1+m*m);}S[z*n+x]=s/12;}
 f=fopen(v[3],"wb");fwrite(S,4,n*n,f);fclose(f);return 0;}
