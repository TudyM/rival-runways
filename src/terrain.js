/* Heights, the ground mesh with level of detail, ground shading, trees and the sea. */
import * as T from 'three';
import {V3,clamp,lerp,smooth,seeded} from './util.js';
import {RULES} from './config.js';
import {SKY,SUN,A,timeKey} from './atmos.js';
export const N=1024,SIZE=12800,CELL=SIZE/(N-1);
let H;
export const setHeights=bytes=>{const n=N*N;H=new Float32Array(n);for(let j=0;j<N;j++){let a=0;for(let i=0;i<N;i++){const k=j*N+i;a=(a+(bytes[k]|bytes[k+n]<<8))&65535;H[k]=a/65535*800-80}}};
export function ground(x,z){const gx=(x+SIZE/2)/CELL,gz=(z+SIZE/2)/CELL,i=Math.floor(gx),j=Math.floor(gz);if(i<0||j<0||i>=N-1||j>=N-1)return-70;
  const u=gx-i,v=gz-j,k=j*N+i,a=H[k],b=H[k+N],c=H[k+N+1],d=H[k+1];return u+v<1?a+u*(d-a)+v*(b-a):c+(1-u)*(b-c)+(1-v)*(d-c)}
export const floorAt=(x,z)=>Math.max(0,ground(x,z));
export const padOf=(x,z)=>Math.abs(x)<RULES.padX?(Math.abs(z-RULES.baseZ)<RULES.padZ?0:Math.abs(z+RULES.baseZ)<RULES.padZ?1:-1):-1;

function sunShadow(){ // sweep along the sun's direction, carrying the shadow height downhill
  const s=new Float32Array(N*N).fill(-1e4),out=new Float32Array(N*N),dx=SUN.x,dz=SUN.z,m=Math.max(Math.abs(dx),Math.abs(dz)),sx=dx/m,sz=dz/m,drop=SUN.y/Math.hypot(dx,dz)*Math.hypot(sx,sz)*CELL;
  const alongX=Math.abs(dx)>=Math.abs(dz);
  for(let a=0;a<N;a++){const p=(alongX?sx:sz)>0?N-1-a:a;for(let b=0;b<N;b++){const i=alongX?p:b,j=alongX?b:p,k=j*N+i,fi=i+sx,fj=j+sz;let sh=-1e4;
      if(fi>=0&&fj>=0&&fi<N-1&&fj<N-1){const i0=Math.floor(fi),j0=Math.floor(fj),u=fi-i0,v=fj-j0,q=j0*N+i0;sh=alongX?lerp(s[q],s[q+N],v):lerp(s[q],s[q+1],u);sh-=drop}
      out[k]=1-smooth(-3,9,sh-H[k]);s[k]=Math.max(sh,H[k])}}
  return out}
export let sunAt=()=>1;
export function buildTerrain(scene,tex,quality,renderer){
  const vis=sunShadow();sunAt=(x,z)=>{const i=Math.round((x+SIZE/2)/CELL),j=Math.round((z+SIZE/2)/CELL);return i<0||j<0||i>=N||j>=N?1:vis[j*N+i]};
  const px=new Uint8Array(N*N*4),dp=new Uint8Array(N*N*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i,l=H[j*N+Math.max(i-1,0)],r=H[j*N+Math.min(i+1,N-1)],u=H[Math.max(j-1,0)*N+i],d=H[Math.min(j+1,N-1)*N+i],nx=(l-r)/(2*CELL),nz=(u-d)/(2*CELL),m=1/Math.hypot(nx,1,nz);
    px[k*4]=(nx*m*.5+.5)*255;px[k*4+1]=m*255;px[k*4+2]=(nz*m*.5+.5)*255;px[k*4+3]=vis[k]*255;
    dp[k*4]=clamp((H[k]+34)/36)*255;dp[k*4+1]=vis[k]*255;dp[k*4+3]=255}
  const dt=(p)=>{const t=new T.DataTexture(p,N,N,T.RGBAFormat);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t};
  const tN=dt(px),tD=dt(dp),U={tN:{value:tN},tLand:{value:tex.land},tG:{value:tex.grass},tR:{value:tex.rock},tS:{value:tex.sand},tGn:{value:tex.grass_n},tRn:{value:tex.rock_n}};
  const mat=new T.MeshStandardMaterial({roughness:1,metalness:0});
  mat.onBeforeCompile=s=>{Object.assign(s.uniforms,U);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>','#include <begin_vertex>\nvW=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vW;uniform sampler2D tN,tLand,tG,tR,tS,tGn,tRn;vec3 rN;float rVis,rRough;
      vec3 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z;}
      float lum(vec3 c){return dot(c,vec3(.33));}`)
    .replace('#include <map_fragment>',`
      vec2 uv=vW.xz/${SIZE.toFixed(1)}+.5;vec4 nv=texture2D(tN,uv);vec3 land=texture2D(tLand,uv).rgb;rVis=nv.a;
      rN=normalize(vec3(nv.r*2.-1.,nv.g,nv.b*2.-1.));float dist=length(vW-cameraPosition),near=exp(-dist/420.),mid=exp(-dist/2600.);
      vec3 g3=texture2D(tG,vW.zx/613.).rgb,g2=texture2D(tG,vW.xz/71.).rgb,g1=texture2D(tG,vW.xz/9.7).rgb;float ln=lum(g3)*3.2;
      float slope=1.-rN.y,rough=ln-.8;
      float rk=smoothstep(.13,.30,slope+rough*.10+max(vW.y-330.,0.)*.00035);
      float sd=smoothstep(8.5,3.,vW.y+rough*4.)*(1.-rk*.85);
      vec3 grass=mix(g3*1.15,g2,.55)*mix(1.,lum(g1)*3.6,near*.75);grass=mix(grass,grass*vec3(1.35,1.12,.78),smoothstep(120.,420.,vW.y+rough*90.));
      grass=mix(grass,grass*vec3(.72,.86,.6),land.g*.8);
      vec3 w=pow(abs(rN),vec3(5.));w/=w.x+w.y+w.z;vec3 q=vW*vec3(1.,1.,1.);
      vec3 r2=tri(tR,q/83.,w),r1=tri(tR,q/13.,w),r0=tri(tR,q/310.,w);vec3 rock=mix(r0,r2,.55)*mix(1.,lum(r1)*2.4,mid*.6)*vec3(1.16,1.0,.86);
      vec3 sand=texture2D(tS,vW.xz/37.).rgb*mix(1.,lum(texture2D(tS,vW.xz/6.1).rgb)*1.55,near);sand*=mix(.52,1.,smoothstep(.2,2.2,vW.y+rough*.6));
      vec3 c=mix(mix(grass,rock,rk),sand,sd);
      float fo=land.r*(1.-rk);c=mix(c,vec3(.030,.044,.018)*(.55+ln*.6),fo*mix(.55,.93,smoothstep(500.,3200.,dist)));
      c*=mix(1.,land.b,.8);diffuseColor.rgb=c;rRough=mix(.96,.8,sd*smoothstep(2.5,.3,vW.y));
      vec3 gn=(texture2D(tGn,vW.xz/9.7).xyz*2.-1.)*near+(texture2D(tGn,vW.xz/71.).xyz*2.-1.)*.7*mid;
      vec3 a=texture2D(tRn,q.zy/13.).xyz*2.-1.,b=texture2D(tRn,q.xz/13.).xyz*2.-1.,e=texture2D(tRn,q.xy/13.).xyz*2.-1.;
      vec3 a2=texture2D(tRn,q.zy/83.).xyz*2.-1.,b2=texture2D(tRn,q.xz/83.).xyz*2.-1.,e2=texture2D(tRn,q.xy/83.).xyz*2.-1.;a=a*mid+a2;b=b*mid+b2;e=e*mid+e2;
      vec3 rn=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(e.x,e.y,0.)*w.z;
      rN=normalize(rN+mix(vec3(gn.x,0.,gn.y)*.55*(1.-sd*.6),rn*1.0,rk)+vec3(g2.r-g3.r,0.,g2.g-g3.g)*fo*1.5);`)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=rRough;')
    .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize((viewMatrix*vec4(rN,0.)).xyz);vec3 nonPerturbedNormal=normal;')
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );','getDirectionalLightInfo( directionalLight, directLight );directLight.color*=rVis;'))};
  // 16 × 16 tiles, each with four levels of detail and a skirt that hides the seams
  const C=64,tiles=[],lods=[0,1,2,3].map(l=>{const s=C>>l,ix=[],w=s+1,id=(i,j)=>j*w+i;for(let j=0;j<s;j++)for(let i=0;i<s;i++)ix.push(id(i,j),id(i,j+1),id(i+1,j),id(i,j+1),id(i+1,j+1),id(i+1,j));
    let b=w*w;const edge=(f,flip)=>{for(let i=0;i<s;i++){const p=f(i),q=f(i+1),r=b+i,t=b+i+1;flip?ix.push(p,r,q,q,r,t):ix.push(p,q,r,q,t,r)}b+=w};
    edge(i=>id(i,0),false);edge(i=>id(i,s),true);edge(i=>id(0,i),true);edge(i=>id(s,i),false);return{s,w,index:new T.BufferAttribute(new Uint16Array(ix),1),n:b}});
  const make=(ci,cj,l)=>{const L=lods[l],st=1<<l,p=new Float32Array(L.n*3);let o=0,mn=1e9,mx=-1e9;const put=(i,j,d)=>{const x=Math.min(ci*C+i*st,N-1),z=Math.min(cj*C+j*st,N-1),h=H[z*N+x];if(!d){mn=Math.min(mn,h);mx=Math.max(mx,h)}p[o++]=x*CELL-SIZE/2;p[o++]=h-d;p[o++]=z*CELL-SIZE/2};
    for(let j=0;j<L.w;j++)for(let i=0;i<L.w;i++)put(i,j,0);const k=6+l*9;for(let i=0;i<L.w;i++)put(i,0,k);for(let i=0;i<L.w;i++)put(i,L.s,k);for(let i=0;i<L.w;i++)put(0,i,k);for(let i=0;i<L.w;i++)put(L.s,i,k);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(new Float32Array(L.n*3),3));g.setIndex(L.index);const x0=ci*C*CELL-SIZE/2,z0=cj*C*CELL-SIZE/2,e=C*CELL;
    g.boundingSphere=new T.Sphere(new V3(x0+e/2,(mn+mx)/2,z0+e/2),Math.hypot(e*.71,(mx-mn)/2+k));return g};
  for(let cj=0;cj<16;cj++)for(let ci=0;ci<16;ci++){let mx=-99;for(let j=0;j<=C;j+=2)for(let i=0;i<=C;i+=2)mx=Math.max(mx,H[Math.min(cj*C+j,N-1)*N+Math.min(ci*C+i,N-1)]);if(mx<-3)continue;
    const m=new T.Mesh(make(ci,cj,3),mat);m.receiveShadow=true;m.matrixAutoUpdate=false;const t={m,ci,cj,g:[,,,m.geometry],x:(ci+.5)*C*CELL-SIZE/2,z:(cj+.5)*C*CELL-SIZE/2,trees:null};scene.add(m);tiles.push(t)}
  plantTrees(scene,tex,tiles,quality,renderer);
  const reach=[[900,2200,4600],[1300,3000,6000],[1700,3800,7500],[2600,5600,10000]][quality],treeR=[1700,2900,4300,6800][quality];
  return{tD,select(cam){let budget=2;for(const t of tiles){const d=Math.hypot(cam.x-t.x,cam.z-t.z)-560,h=Math.max(d,cam.y*.6),want=h<reach[0]?0:h<reach[1]?1:h<reach[2]?2:3;let l=want;if(!t.g[l]){if(budget-->0)t.g[l]=make(t.ci,t.cj,l);else while(!t.g[l])l++}/* build a few tiles a frame; a coarser one stands in meanwhile */t.m.geometry=t.g[l];if(t.trees){t.trees.visible=Math.max(d,cam.y*.7)<treeR;t.trees.castShadow=d<150}}}}}

function plantTrees(scene,tex,tiles,quality){
  const c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(tex.land.image,0,0);const mask=g.getImageData(0,0,N,N).data;
  const geo=new T.BufferGeometry(),P=[],UV=[],NO=[],IX=[];for(let k=0;k<2;k++){const a=k*Math.PI/2+.4,x=Math.cos(a)*.25,z=Math.sin(a)*.25,o=k*4;P.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);UV.push(0,0,1,0,1,1,0,1);for(let i=0;i<4;i++)NO.push(Math.cos(a+1.57)*.25,1,Math.sin(a+1.57)*.25);IX.push(o,o+1,o+2,o,o+2,o+3)}
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('normal',new T.Float32BufferAttribute(NO,3));geo.setAttribute('uv',new T.Float32BufferAttribute(UV,2));geo.setIndex(IX);
  tex.trees.anisotropy=2;const mat=new T.MeshLambertMaterial({color:new T.Color(1.55,2.0,1.5).multiplyScalar(timeKey==='day'?.62:1),map:tex.trees,alphaTest:.42,side:T.DoubleSide});
  const patch=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float kind;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=vec2((uv.x+kind)*.25,uv.y);');s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','vec4 tc=texture2D(map,vMapUv,-.6);diffuseColor.rgb*=tc.rgb;diffuseColor.a=min(tc.a*1.5,1.);').replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;','float faceDirection=1.;')};
  mat.onBeforeCompile=s=>{patch(s);s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')};
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:tex.trees,alphaTest:.42,side:T.DoubleSide});depth.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float kind;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=vec2((uv.x+kind)*.25,uv.y);')};
  const r=seeded(91),step=[17,12.5,10,8.4][quality],o=new T.Object3D(),cl=new T.Color();
  for(const t of tiles){const list=[],x0=t.x-32*CELL,z0=t.z-32*CELL,n=Math.floor(64*CELL/step);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x=x0+(i+r())*step,z=z0+(j+r())*step,q=(clamp(Math.round((z+SIZE/2)/CELL),0,N-1)*N+clamp(Math.round((x+SIZE/2)/CELL),0,N-1))*4,a=r(),b=r(),e=r();if(mask[q]/255*.95<a)continue;const h=ground(x,z);if(h<5)continue;list.push([x,h,z,b,e])}
    if(!list.length)continue;const gg=geo.clone(),kind=new Float32Array(list.length),m=new T.InstancedMesh(gg,mat,list.length);
    list.forEach(([x,h,z,b,e],i)=>{const con=b<smooth(20,160,h)*.75+.2,s=con?lerp(15,25,e):lerp(17,26,e);kind[i]=con?(e<.5?0:1):(e<.5?2:3);o.position.set(x,h-.7,z);o.rotation.y=b*40;o.scale.set(s*1.05,s,s*1.05);o.updateMatrix();m.setMatrixAt(i,o.matrix);const k=(.75+.5*e)*lerp(.42,1,sunAt(x,z));m.setColorAt(i,cl.setRGB(k*(.95+b*.2),k,k*.95))});
    gg.setAttribute('kind',new T.InstancedBufferAttribute(kind,1));m.customDepthMaterial=depth;m.computeBoundingSphere();m.matrixAutoUpdate=false;m.receiveShadow=quality>1;t.trees=m;scene.add(m)}}

export function buildSea(scene,tex,tD){
  const g=new T.CircleGeometry(60000,64);g.rotateX(-Math.PI/2);const time={value:0};
  const m=new T.ShaderMaterial({uniforms:{t:time,tD:{value:tD},tW:{value:tex.waves},tF:{value:tex.foam}},
    vertexShader:'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:SKY+`varying vec3 w;uniform float t;uniform sampler2D tD,tW,tF;
      vec2 wn(vec2 p){return texture2D(tW,p).xy*2.-1.;}
      void main(){
        vec3 ray=w-cameraPosition;float L=length(ray);vec3 v=ray/L;vec2 p=w.xz;
        vec2 uv=p/${SIZE.toFixed(1)}+.5;vec2 dv=vec2(0.,1.);if(uv.x>0.&&uv.y>0.&&uv.x<1.&&uv.y<1.)dv=texture2D(tD,uv).rg;
        float depth=max(34.-dv.r*36.,0.),shore=exp(-depth*.35);
        vec2 n=wn(p/23.+vec2(t*.055,t*.031))*.30*exp(-L/350.)+wn(p/97.-vec2(t*.017,-t*.022))*.34*exp(-L/2200.)+wn(p/431.+vec2(t*.006,t*.004))*.30*exp(-L/9000.)+wn(p/2100.-vec2(t*.0012))*.12;
        n*=mix(1.,.55,shore);float chop=mix(.22,.62,smoothstep(0.,1.,1.-abs(v.y)));vec3 N=normalize(vec3(n.x*chop,1.,n.y*chop));
        float c=max(dot(N,-v),0.02);float F=.02+.98*pow(1.-c,5.)*mix(1.,.72,smoothstep(200.,4000.,L));
        vec3 r=reflect(v,N);r.y=abs(r.y);vec3 sky=rrSky(r);
        vec3 body=mix(vec3(${A.sea.join(',')}),vec3(${A.shallow.join(',')}),exp(-depth*.16));body*=.55+.6*max(dot(N,rrSun),0.)+.25*dv.g;
        body+=vec3(${A.shallow.join(',')})*.16*max(n.x+n.y,0.)*(1.-shore);
        vec3 col=mix(body,sky,F);
        float s=max(dot(r,rrSun),0.);float rough=mix(900.,170.,smoothstep(100.,5000.,L));col+=vec3(${A.sun.map(x=>x.toFixed(3)).join(',')})*${A.power.toFixed(2)}*(pow(s,rough)*3.2+pow(s,60.)*.05)*dv.g;
        float fo=texture2D(tF,p/31.+n*.05+t*.004).r,f2=texture2D(tF,p/11.-t*.01).r;
        float lap=.5+.5*sin(depth*2.3+t*1.1+fo*4.);float foam=smoothstep(3.2,.1,depth)*(.25+.75*lap)*(fo*.9+.25)+smoothstep(.75,0.,depth)*.75;
        foam+=smoothstep(.62,.95,fo)*smoothstep(.28,.6,n.x+n.y+.25)*.55*exp(-L/2600.)+f2*0.;
        col=mix(col,vec3(${A.sun.map(x=>(x*.55+.3).toFixed(3)).join(',')})*(.35+.65*dv.g),clamp(foam,0.,.92));
        gl_FragColor=vec4(mix(col,rrHaze(v),rrFog(cameraPosition.y,ray)),1.);}`});
  const o=new T.Mesh(g,m);o.frustumCulled=false;scene.add(o);return{mesh:o,time}}

export function reliefMap(tex){ // the small map in the corner
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d'),d=g.createImageData(256,256),o=document.createElement('canvas');o.width=o.height=N;const og=o.getContext('2d');og.drawImage(tex.land.image,0,0);const f=og.getImageData(0,0,N,N).data;
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){const k=j*4*N+i*4,h=H[k],q=(j*256+i)*4,s=clamp(.62+(H[k]-H[Math.min(k+4,N*N-1)])*.018-(H[k]-H[Math.min(k+4*N,N*N-1)])*.012,.25,1.1),w=f[k*4]/255;
    const l=h>0?[lerp(176,90,w)*s+h*.09,lerp(166,108,w)*s+h*.07,lerp(118,66,w)*s+h*.08]:[16+clamp((h+30)/30)*22,52+clamp((h+30)/30)*60,72+clamp((h+30)/30)*52];d.data.set([...l,255],q)}
  g.putImageData(d,0,0);return c}
