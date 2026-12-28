// horizon-shadow height: lowest y that sees the fixed sun from each texel (torus)
static void shadow_h(const float*H,int n,float cell,float*S,float*T){float tx=0.2054f/0.98768f,tz=-0.9661f/0.98768f,ta=0.1564f/0.98768f;
  #pragma omp parallel for schedule(dynamic,16)
  for(int z=0;z<n;z++)for(int x=0;x<n;x++){float best=-1e9f,bt=0;float t=6;while(t<11500){float y=smp(H,n,x+t*tx/cell,z+t*tz/cell)-t*ta;if(y>best){best=y;bt=t;}if(best>1720-t*ta)break;t+=cell*(t<600?1.f:t<2500?1.7f:3.f);}S[z*n+x]=best;if(T)T[z*n+x]=bt;}}
