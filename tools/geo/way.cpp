// Finds a road over the land: shortest way with a car's turning circle, a gentle grade, little digging and distance to the road that stays.
// usage: way height.f32 near.f32 x0 z0 yaw0 x1 z1 yaw1 out.txt   (2048 x 2048 cells of 4 m; near: metres to the road that stays; yaw: direction (-sin, -cos))
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <queue>
#include <algorithm>
using namespace std; const int n=2048; const float C=4; vector<float> H(n*n),D(n*n);
float sm(const vector<float>&a,float x,float z){x=x/C-.5f;z=z/C-.5f;int i=floorf(x),j=floorf(z);float u=x-i,v=z-j;auto g=[&](int q,int p){return a[(q&2047)*n+(p&2047)];};return (g(j,i)*(1-u)+g(j,i+1)*u)*(1-v)+(g(j+1,i)*(1-u)+g(j+1,i+1)*u)*v;}
struct S{float x,z,a,g;int from,k;}; 
int main(int c,char**v){FILE*f=fopen(v[1],"rb");fread(H.data(),4,n*n,f);fclose(f);f=fopen(v[2],"rb");fread(D.data(),4,n*n,f);fclose(f);
 float x0=atof(v[3]),z0=atof(v[4]),a0=atof(v[5]),x1=atof(v[6]),z1=atof(v[7]),a1=atof(v[8]);const float L=14,G=8;const int A=40;float X0=min(x0,x1)-900,Z0=min(z0,z1)-900;int W=(max(x0,x1)+900-X0)/G,Hh=(max(z0,z1)+900-Z0)/G;
 vector<float> best((size_t)W*Hh*A,1e30f);vector<S> N;typedef pair<float,int> P;priority_queue<P,vector<P>,greater<P>> Q;auto key=[&](float x,float z,float a)->long{int i=(x-X0)/G,j=(z-Z0)/G;if(i<0||j<0||i>=W||j>=Hh)return -1;int h=(int)floorf(a/(2*M_PI)*A+.5f)%A;if(h<0)h+=A;return ((long)j*W+i)*A+h;};
 const float K[9]={0,1/140.f,-1/140.f,1/60.f,-1/60.f,1/30.f,-1/30.f,1/17.f,-1/17.f};N.push_back({x0,z0,a0,0,-1,0});Q.push({0,0});best[key(x0,z0,a0)]=0;int end=-1;long pops=0;
 while(!Q.empty()){auto q=Q.top();Q.pop();S s=N[q.second];long kk=key(s.x,s.z,s.a);if(s.g>best[kk]+1e-3)continue;pops++;float da=remainderf(s.a-a1,2*M_PI);if(hypotf(s.x-x1,s.z-z1)<12&&fabsf(da)<.30){end=q.second;break;}
  float h=sm(H,s.x,s.z);for(int i=0;i<9;i++){float k=K[i],am=s.a+k*L/2,x=s.x-sinf(am)*L,z=s.z-cosf(am)*L,a=s.a+k*L;long t=key(x,z,a);if(t<0)continue;float h2=sm(H,x,z),g=fabsf(h2-h)/L;if(g>.20)continue;float px=cosf(a),pz=-sinf(a),xs=fabsf(sm(H,x+px*12,z+pz*12)-sm(H,x-px*12,z-pz*12))/24;float nd=sm(D,x,z);bool ends=hypotf(x-x0,z-z0)<130||hypotf(x-x1,z-z1)<130;float w=1+5*powf(g/.10f,4)+1.1f*powf(xs/.42f,3)+.9f*powf(fabsf(k)*20,1.5f)+.35f*fabsf(k-K[s.k])*20;if(!ends){if(nd<70)w+=30;else if(nd<190)w+=3*(190-nd)/120;}
   float ng=s.g+L*w;if(ng<best[t]){best[t]=ng;N.push_back({x,z,a,ng,q.second,i});float e=hypotf(x-x1,z-z1);Q.push({ng+e,(int)N.size()-1});}}}
 fprintf(stderr,"states %ld end %d cost %.0f\n",pops,end,end<0?-1:N[end].g);if(end<0)return 1;vector<S> R;for(int i=end;i>=0;i=N[i].from)R.push_back(N[i]);reverse(R.begin(),R.end());f=fopen(v[9],"w");for(auto&s:R)fprintf(f,"%.2f %.2f %.4f %.2f\n",s.x,s.z,s.a,sm(H,s.x,s.z));fclose(f);}
