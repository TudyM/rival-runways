/* Cumulus clouds. One map (cover, base, top) describes the sky for everybody: it shapes the ray-marched clouds on High and
   Ultra, the puffs on lower settings, the shadows on the ground, and where a plane can hide. */
import * as T from 'three';
import {V3,seeded,clamp,lerp,smooth} from './util.js';
import {SKY,SUN,A,SKYSIZE,cloudU,timeKey} from './atmos.js';
const N=512,LO=700,HI=3300;let M=null;
function layout(){
  const clouds=[],map=new Float32Array(N*N*3);const storm=timeKey==='storm',count=storm?84:62;
  for(let i=0;i<count;i++){const r=seeded(1009+i*7919);r();r();const a=r()*6.283,d=Math.sqrt(r())*11800,x=Math.cos(a)*d,z=Math.sin(a)*d,big=r()<(storm?.6:.36),w=big?r(1250,620):r(560,230),y=r(1500,1080)-(storm?220:0),h=w*r(big?.95:.7,.4),c={x,y,z,w,h,p:[]};
    const n=Math.round(lerp(16,60,clamp((w-230)/1000)));for(let k=0;k<n;k++){const b=r()*6.283,q=Math.sqrt(r())*w*.92,u=r()**1.4*(1-(q/w)**2*.85),s=lerp(.46,.26,u)*w*r(1.2,.75)+40;c.p.push([x+Math.cos(b)*q,y+u*h*1.25,z+Math.sin(b)*q*.72,s,Math.floor(r()*4),r()*6.283,clamp(.34+u*.62+(Math.cos(b)*SUN.x+Math.sin(b)*SUN.z)*q/w*.34)])}
    clouds.push(c)}
  const px=SKYSIZE/N;for(const c of clouds)for(const p of c.p){const R=p[3]*1.02,i0=Math.floor((p[0]-R)/px+N/2),i1=Math.ceil((p[0]+R)/px+N/2),j0=Math.floor((p[2]-R)/px+N/2),j1=Math.ceil((p[2]+R)/px+N/2);
    for(let j=Math.max(j0,0);j<=Math.min(j1,N-1);j++)for(let i=Math.max(i0,0);i<=Math.min(i1,N-1);i++){const X=(i+.5-N/2)*px-p[0],Z=(j+.5-N/2)*px-p[2],q=1-(X*X+Z*Z)/(R*R);if(q<=0)continue;const k=(j*N+i)*3,t=p[1]+Math.sqrt(q)*p[3]*.86;map[k]=1-(1-map[k])*(1-smooth(0,.55,q)*.8);const b=c.y-90;map[k+1]=map[k+1]?Math.min(map[k+1],b):b;map[k+2]=Math.max(map[k+2],t)}}
  return{clouds,map}}
/** 0 outside, towards 1 deep inside a cloud. Works from the map alone, so it is the same at every graphics setting. */
export const inside=p=>{if(!M||p.y<LO||p.y>HI)return 0;const i=Math.floor(p.x/SKYSIZE*N+N/2),j=Math.floor(p.z/SKYSIZE*N+N/2);if(i<0||j<0||i>=N||j>=N)return 0;const k=(j*N+i)*3,c=M.map[k];if(c<.2)return 0;const b=M.map[k+1],t=M.map[k+2],h=(p.y-b)/Math.max(t-b,1);return h<.03||h>.95?0:clamp((c-.2)*1.6*smooth(0,.14,h)*smooth(.98,.72,h))};
export function initClouds(){if(M)return M;M=layout();const px=new Uint8Array(N*N*4);for(let i=0;i<N*N;i++){px[i*4]=M.map[i*3]*255;px[i*4+1]=clamp((M.map[i*3+1]-LO)/(HI-LO))*255;px[i*4+2]=clamp((M.map[i*3+2]-LO)/(HI-LO))*255;px[i*4+3]=255}
  // spread base and top outwards so that filtering at the edges stays sane
  for(let it=0;it<5;it++)for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const k=(j*N+i)*4;if(!px[k+2])for(const d of[4,-4,N*4,-N*4])if(px[k+d+2]){px[k+1]=px[k+d+1];px[k+2]=px[k+d+2];break}}
  const t=new T.DataTexture(px,N,N,T.RGBAFormat);t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;cloudU.tCloud.value=t;return M}

/** GLSL: marches a ray through the cloud layer. Returns premultiplied colour and opacity. */
export const MARCH=SKY+`
  precision highp sampler3D;
  uniform sampler2D tCloud;uniform sampler3D tNoise;uniform float time;
  float mapd(vec3 p,out float h){vec4 m=textureLod(tCloud,p.xz/${SKYSIZE.toFixed(1)}+.5,0.);float b=${LO.toFixed(1)}+m.g*${(HI-LO).toFixed(1)},t=${LO.toFixed(1)}+m.b*${(HI-LO).toFixed(1)};h=(p.y-b)/max(t-b,60.);if(m.r<.02||h<0.||h>1.)return 0.;return m.r*smoothstep(0.,.10,h)*smoothstep(1.,.55,h);}
  float dens(vec3 p,bool fine){float h;vec3 q=p+vec3(time*3.,0.,time*1.6);vec2 lo=textureLod(tNoise,q/vec3(1900.,3800.,1900.),0.).rg;p.y+=(lo.g-.62)*230.;p.xz+=(lo-.5)*190.;float d=mapd(p,h);if(d<=0.)return 0.;
    float a=textureLod(tNoise,q/1150.,0.).r;d=d*1.32-(1.-a)*mix(.78,.92,h);if(d<=0.)return 0.;
    if(fine){vec2 w=textureLod(tNoise,q/263.+a*.12,0.).rg;d-=(1.-w.g)*.26*(1.-d*.8);d-=(1.-textureLod(tNoise,q/71.,0.).g)*.10*(1.-d);}return clamp(d*2.1,0.,1.);}
  float hg(float c,float g){return (1.-g*g)/(12.566*pow(max(1.+g*g-2.*g*c,1e-4),1.5));}
  vec4 march(vec3 ro,vec3 rd,float maxT,float jit,int steps){
    float t0=0.,t1=maxT;if(abs(rd.y)>1e-4){float a=(${LO.toFixed(1)}-ro.y)/rd.y,b=(${HI.toFixed(1)}-ro.y)/rd.y;t0=max(min(a,b),0.);t1=min(max(a,b),maxT);}else if(ro.y<${LO.toFixed(1)}||ro.y>${HI.toFixed(1)})return vec4(0.);
    t1=min(t1,19000.);if(t1<=t0)return vec4(0.);
    float mu=dot(rd,rrSun),ph=hg(mu,.72)*.55+hg(mu,-.18)*.75+.07;vec3 sunc=${v3(A.sun)}*${(A.power*2.35).toFixed(3)};
    float T=1.,t=t0,wsum=0.,tsum=0.;vec3 L=vec3(0.);float ds=clamp((t1-t0)/float(steps),14.,190.);t+=ds*jit;bool in_=false;
    for(int i=0;i<200;i++){if(t>t1||T<.012||i>=steps*3)break;vec3 p=ro+rd*t;float h;float c=mapd(p,h);float st=ds*(1.+t*.00011);
      if(c<=0.){in_=false;t+=st*1.5;continue;}if(!in_){in_=true;t-=st*1.1*(1.-jit*.5);t=max(t,t0);p=ro+rd*t;mapd(p,h);}
      float d=dens(p,t<9000.);if(d>.004){float ld=0.,s=26.;vec3 q=p;for(int k=0;k<5;k++){q+=rrSun*s;ld+=dens(q,k<2)*s;s*=1.75;}
        float e=ld*.0165,be=exp(-e)+.42*exp(-e*.24)+.10*exp(-e*.06),pw=1.-.62*exp(-d*9.-ld*.02);
        vec3 amb=mix(${v3(A.cloudDark)}*.66,rrSky(vec3(0.,1.,0.))*1.1+${v3(A.cloudDark)}*.62,h);
        vec3 S=sunc*ph*be*pw+amb*(.62+.38*h);float ex=d*.030*st,a=1.-exp(-ex);L+=T*a*S;wsum+=T*a;tsum+=T*a*t;T*=1.-a;}
      t+=st*(d>.004?(T>.4?.34:.6):.55);}
    float al=1.-T;if(wsum<=0.)return vec4(0.);float md=tsum/wsum,f=rrFog(ro.y,rd*md)*.92,fd=smoothstep(19000.,12500.,md);vec3 col=mix(L,rrHaze(rd)*al,f);return vec4(col,al)*fd;}`;
function v3(a){return`vec3(${a.map(x=>x.toFixed(4)).join(',')})`}

/** Puff sprites for Low and Medium. */
export function buildPuffs(scene,tex,quality){
  initClouds();const puffs=[];for(const c of M.clouds)c.p.forEach((p,i)=>{if(quality||i%3)puffs.push(p)});
  const n=puffs.length,g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
  const a=new T.InstancedBufferAttribute(new Float32Array(n*4),4),b=new T.InstancedBufferAttribute(new Float32Array(n*3),3);a.setUsage(T.DynamicDrawUsage);b.setUsage(T.DynamicDrawUsage);g.setAttribute('a',a);g.setAttribute('b',b);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{map:{value:tex.cloud}},
    vertexShader:`attribute vec4 a;attribute vec3 b;varying vec2 u;varying vec3 ray;varying float lit,fade,ang;
      void main(){vec3 c=(viewMatrix*vec4(a.xyz,1.)).xyz;float s=sin(b.y),k=cos(b.y);vec2 q=mat2(k,s,-s,k)*position.xy;c.xy+=q*a.w*1.35;ang=b.y;
      u=(vec2(mod(b.x,2.),floor(b.x*.5))+position.xy*.5+.5)*.5;lit=b.z+q.y*.16;float L=-c.z;fade=smoothstep(10.,a.w*.9,L)*smoothstep(26000.,15000.,length(c));
      ray=transpose(mat3(viewMatrix))*c;gl_Position=projectionMatrix*vec4(c,1.);}`,
    fragmentShader:SKY+`varying vec2 u;varying vec3 ray;varying float lit,fade,ang;uniform sampler2D map;
      void main(){vec4 t=texture2D(map,u);float al=pow(t.a,1.15)*fade*.86;if(al<.004)discard;
      vec3 v=normalize(ray);vec2 n=t.xy*2.-1.;float s=sin(ang),k=cos(ang);n=mat2(k,s,-s,k)*n;vec3 sv=(viewMatrix*vec4(rrSun,0.)).xyz;
      float l=clamp(lit*(.72+.4*t.z)+dot(n,sv.xy)*.30+.04,0.,1.3);float back=pow(max(dot(v,rrSun),0.),6.);
      vec3 c=mix(${v3(A.cloudDark)}*.92,${v3(A.cloudLit)}*1.42,l);c+=${v3(A.sun)}*back*(.25+.5*(1.-al));
      gl_FragColor=vec4(mix(c,rrHaze(v),rrFog(cameraPosition.y,ray)*.85),al);}`});
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=5;scene.add(mesh);const order=puffs.map((_,i)=>i),key=new Float32Array(n);
  return{mesh,sort(c){for(let i=0;i<n;i++){const p=puffs[i];key[i]=(p[0]-c.x)**2+(p[1]-c.y)**2+(p[2]-c.z)**2}order.sort((i,j)=>key[j]-key[i]);for(let i=0;i<n;i++){const p=puffs[order[i]];a.array.set([p[0],p[1],p[2],p[3]],i*4);b.array.set([p[4],p[5],p[6]],i*3)}a.needsUpdate=b.needsUpdate=true}}}
