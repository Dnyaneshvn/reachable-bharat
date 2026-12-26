// Studio macro. Units are millimetres. Turn two lathed races about the Z axis.
// Trace the rolling elements, brass separators and races against the strip lights.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
using namespace std;
constexpr double pi=3.141592653589793;
struct V {
 double x,y,z;
 V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};}
 V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};}
 V operator*(double b)const{return{x*b,y*b,z*b};}
 V operator*(V b)const{return{x*b.x,y*b.y,z*b.z};}
 double dot(V b)const{return x*b.x+y*b.y+z*b.z;}
 V norm()const{return *this*(1/sqrt(dot(*this)));}
};
static unsigned char env[512][1024][3];
double sat(double x){return clamp(x,0.,1.);}
double smooth(double x){x=sat(x);return x*x*(3-2*x);}
double sq(double x){return x*x;}
V white{1,1,1};
struct Hit{
 double t=1e5;
 V n{};
 int m=0;
};
void race(V o,V d,double r,double R,double z,Hit &h){
 o.z-=z;
 const double a=d.x*d.x+d.y*d.y, b=d.x*o.x+d.y*o.y,c=o.x*o.x+o.y*o.y;
 const double bevel=.48,H=6;
 for(double s:{1.,-1.}){
   double t=(s*H-o.z)/d.z;
   if(t<=.0001||t>=h.t)continue;
   double rho2=c+t*(2*b+t*a);
   if(rho2<sq(r+bevel)||rho2>sq(R-bevel))continue;
   const double rho=sqrt(rho2);
   V p=o+d*t;
   const double groove=(R==20 && abs(rho-17.66)<.075)||(r==8.5 && abs(rho-10.86)<.065);
   const double slope=.009*sin(rho*83)+.004*sin(rho*41)+groove*.35;
   h={t,V{slope*p.x/rho,slope*p.y/rho,s}.norm(),groove?4:1};
 }
 for(double radius:{r,R}){
   double s=radius==r?-1:1,dis=b*b-a*(c-radius*radius);
   if(dis>0){
     double t=(-b-s*sqrt(dis))/a;
     if(t>.0001&&t<h.t&&abs(o.z+t*d.z)<=H-bevel){
       V p=o+d*t;
       h={t,V{s*p.x/radius,s*p.y/radius,.002*sin(p.z*87)}.norm(),2};
     }
   }
   for(double side:{1.,-1.}){
     // Conical chamfer with a polished rolling edge.
     double dz=-s*side*d.z,base=radius-s*bevel+s*(H-side*o.z);
     double A=a-dz*dz,B=b-base*dz,C=c-base*base,D=B*B-A*C;
     if(D<0)continue;
     double t=(-B-s*sqrt(D))/A;
     if(t<=.0001||t>=h.t)continue;
     V p=o+d*t;
     double k=(side*p.z-H+bevel)/bevel;
     if(k<0||k>1)continue;
     double v=.18+1.21*k,f=s*cos(v)/sqrt(p.x*p.x+p.y*p.y);
     h={t,{p.x*f,p.y*f,side*sin(v)},2};
   }
 }
}
struct Scene{
 V balls[9],stud[9],eye,u,v,forward;
 double gap,size,phase,spin;
 Scene(double t,int shot){
   double s=smooth(t/.5);
   gap=shot==0?10*(1-s):0;
   double az=shot==0?1.06-.37*s-.38*t:shot==1?-.67+.35*t:-.50+.43*t;
   double el=shot==0?.34-.19*t:.26-.13*t;
   spin=shot==0?1.35*t+.45*s:t*.94;
   phase=shot==0?.41+.09*t:.43+.04*t;
   eye=V{sin(az)*cos(el),sin(el),cos(az)*cos(el)}*102;
   forward=eye*(-1./102);
   u={cos(az),0,-sin(az)};
   v={-sin(el)*sin(az),cos(el),-sin(el)*cos(az)};
   size=54;
   for(int i=0;i<9;i++){
     double k=spin+i*2*pi/9;
     balls[i]={14.25*cos(k),14.25*sin(k),0};
     stud[i]={14.25*cos(k+pi/9),14.25*sin(k+pi/9),2.2};
   }
 }
 V sky(V d)const{
   double x=atan2(d.y,d.x)/(2*pi)+phase+.09*d.z;
   auto e=env[int(511*sat(.5-.49*d.z))][int((x-floor(x))*1023)];
   V light{double(e[0]),double(e[1]),double(e[2])};
   double panel=exp(-sq((d.y-.73)*8))+.7*exp(-sq((d.z+.1)*12));
   return light*.0047+V{.076,.083,.091}*(1+d.y*.65)+V{.75,.82,.90}*panel;
 }
 V trace(V o,V d,int depth,bool &hit)const{
   Hit h;
   race(o,d,8.5,11.25,gap,h);race(o,d,17.25,20,-gap,h);
   auto ball=[&](V center,double radius,int mat){
     V q=o-center;
     double b=q.dot(d),D=b*b-q.dot(q)+radius*radius;
     if(D<=0)return;
     double t=-b-sqrt(D);
     if(t>.0001&&t<h.t)h={t,(q+d*t)*(1/radius),mat};
   };
   for(int i=0;i<9;i++){ball(balls[i],3,3);ball(stud[i],.81,6);}
   // The retainer is pierced at each ball. Small peened studs sit between pockets.
   for(double z:{2.38,-2.38}){
     double t=(z-o.z)/d.z;
     if(t<=.0001||t>=h.t)continue;
     V p=o+d*t;double r2=p.x*p.x+p.y*p.y;
     if(r2<sq(11.58)||r2>sq(16.92))continue;
     double r=sqrt(r2),theta=atan2(p.y,p.x)-spin;
     double dist=sqrt(max(0.,r2+sq(14.25)-2*r*14.25*cos(remainder(theta,2*pi/9))));
     if(dist<2.41)continue;
     double f=(r-14.25)*.064+(abs(r-14.25)>2.46?.46:0)*(r>14.25?1:-1);
     h={t,V{f*p.x/r,f*p.y/r,z>0?1.:-1.}.norm(),5};
   }
   if(!h.m)return depth==0?V{}:sky(d);
   hit=true;
   V p=o+d*h.t,ref=d-h.n*(2*h.n.dot(d));
   bool other=false;
   V col=depth<2?trace(p,ref,depth+1,other):sky(ref)*.5;
   double facing=abs(d.dot(h.n)), angle=atan2(p.y,p.x);
   if(h.m==1||h.m==4){
     double brushed=pow(abs(cos(angle+.65+phase*3)),5)+.76*pow(abs(sin(angle+.65+phase*3)),15);
     double grain=.012*sin(81*sqrt(p.x*p.x+p.y*p.y));
     col=col*.42+V{.94,.97,1.}*(.12+grain+.57*brushed);
   }
   if(h.m==2)col=col*.84+V{.065,.071,.078};
   if(h.m==4)col=col*.32;
   if(h.m>=5)col=(col*.83+white*(.14+.21*abs(cos(angle*2+spin))))*V{1,.64,.29};
   if(h.m==3)col=col*1.2+white*.03;
   if(other)col=col*.76;
   return col+white*(.11*pow(1-facing,3));
 }
};
int main(int argc,char**argv){
 if(argc<6)return 1;
 auto fp=fopen(".cache/v3/light.rgb","rb");
 if(!fp||fread(env,1,sizeof env,fp)!=sizeof env)return 2;
 fclose(fp);
 int N=atoi(argv[1]), shot=atoi(argv[2]),n0=atoi(argv[3]),n1=atoi(argv[4]),fps=atoi(argv[5]);
 vector<unsigned char> rgba(N*N*4);
 for(int frame=n0;frame<=n1;frame++){
  Scene scene(frame/double(fps),shot);
  auto lines=[&](int k){
   for(int y=k;y<N;y+=8)for(int x=0;x<N;x++){
    double X=((x+.5)/N-.5)*scene.size,Y=(.5-(y+.5)/N)*scene.size;
    auto ray=(scene.forward*102+scene.u*X+scene.v*Y).norm();
    bool hit=false;
    V c=scene.trace(scene.eye,ray,0,hit);
    int i=(y*N+x)*4;
    double noise=(((x*84631u+y*17213u)^(x*233579u*y))%101-50.)*.00051;
    for(double q:{c.x,c.y,c.z})rgba[i++]=255*sat(q+noise);
    rgba[i]=hit?255:0;
   }
  };
  vector<thread> workers;
  for(int k=0;k<8;k++)workers.emplace_back(lines,k);
  for(auto& w:workers)w.join();
  fwrite(rgba.data(),1,rgba.size(),stdout);
 }
}
