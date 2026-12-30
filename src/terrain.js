/* Heights, the ground mesh with level of detail, ground shading, trees, grass and the sea. */
import * as T from 'three';
import {V3,clamp,lerp,smooth,seeded} from './util.js';
import {RULES} from './config.js';
import {SKY,SHADE,SUN,A,timeKey,cloudU,sunlit,SKYSIZE} from './atmos.js';
export const N=2048,SIZE=12800,CELL=SIZE/(N-1);
let H;const LN=1024;
export const setHeights=bytes=>{const n=N*N;H=new Float32Array(n);for(let j=0;j<N;j++){let a=0;for(let i=0;i<N;i++){const k=j*N+i;a=(a+(bytes[k]|bytes[k+n]<<8))&65535;H[k]=a/65535*800-80}}};
export function ground(x,z){const gx=(x+SIZE/2)/CELL,gz=(z+SIZE/2)/CELL,i=Math.floor(gx),j=Math.floor(gz);if(i<0||j<0||i>=N-1||j>=N-1)return-70;
  const u=gx-i,v=gz-j,k=j*N+i,a=H[k],b=H[k+N],c=H[k+N+1],d=H[k+1];return u+v<1?a+u*(d-a)+v*(b-a):c+(1-u)*(b-c)+(1-v)*(d-c)}
export const floorAt=(x,z)=>Math.max(0,ground(x,z));
/** Places you can roll on: the two airfields, plus anything a game mode adds (the carrier deck). */
export const decks=[{id:0,x:0,z:RULES.baseZ,hx:RULES.padX,hz:RULES.padZ,y:RULES.padY},{id:1,x:0,z:-RULES.baseZ,hx:RULES.padX,hz:RULES.padZ,y:RULES.padY}];
export const deckAt=(x,z)=>{for(const d of decks)if(Math.abs(x-d.x)<d.hx&&Math.abs(z-d.z)<d.hz)return d;return null};
export const padOf=(x,z)=>{const d=deckAt(x,z);return d?d.id:-1};

function sunShadow(){ // sweep along the sun's direction, carrying the shadow height downhill
  const s=new Float32Array(N*N).fill(-1e4),out=new Uint8Array(N*N),dx=SUN.x,dz=SUN.z,m=Math.max(Math.abs(dx),Math.abs(dz)),sx=dx/m,sz=dz/m,drop=SUN.y/Math.hypot(dx,dz)*Math.hypot(sx,sz)*CELL;
  const alongX=Math.abs(dx)>=Math.abs(dz);
  for(let a=0;a<N;a++){const p=(alongX?sx:sz)>0?N-1-a:a;for(let b=0;b<N;b++){const i=alongX?p:b,j=alongX?b:p,k=j*N+i,fi=i+sx,fj=j+sz;let sh=-1e4;
      if(fi>=0&&fj>=0&&fi<N-1&&fj<N-1){const i0=Math.floor(fi),j0=Math.floor(fj),q=j0*N+i0;if(alongX){const v=fj-j0;sh=s[q]+(s[q+N]-s[q])*v}else{const u=fi-i0;sh=s[q]+(s[q+1]-s[q])*u}sh-=drop}
      const h=H[k];let e=(sh-h+3)/11;e=e<0?0:e>1?1:e;out[k]=255*(1-e*e*(3-2*e));s[k]=sh>h?sh:h}}
  return out}
export let sunAt=()=>1;
export function buildTerrain(scene,tex,quality){
  const vis=sunShadow();sunAt=(x,z)=>{const i=Math.round((x+SIZE/2)/CELL),j=Math.round((z+SIZE/2)/CELL);return i<0||j<0||i>=N||j>=N?1:vis[j*N+i]/255};
  const px=new Uint8Array(N*N*4),dp=new Uint8Array(LN*LN*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i,nx=(H[i?k-1:k]-H[i<N-1?k+1:k])/(2*CELL),nz=(H[j?k-N:k]-H[j<N-1?k+N:k])/(2*CELL),m=127.5/Math.sqrt(nx*nx+1+nz*nz),q=k*4;px[q]=nx*m+127.5;px[q+1]=m*2;px[q+2]=nz*m+127.5;px[q+3]=vis[k]}
  for(let j=0;j<LN;j++)for(let i=0;i<LN;i++){const k=j*2*N+i*2,q=(j*LN+i)*4;dp[q]=clamp((H[k]+34)/36)*255;dp[q+1]=vis[k];dp[q+3]=255}
  const dt=(p,n)=>{const t=new T.DataTexture(p,n,n,T.RGBAFormat);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t};
  const tD=dt(dp,LN),U={tN:{value:dt(px,N)},tLand:{value:tex.land},tM:{value:tex.macro},tG:{value:tex.grass},tGn:{value:tex.grass_n},tC:{value:tex.cliff},tCn:{value:tex.cliff_n},tR:{value:tex.rocks},tRn:{value:tex.rocks_n},tS:{value:tex.sand},...cloudU};
  const mat=new T.MeshStandardMaterial({roughness:1,metalness:0});
  mat.onBeforeCompile=s=>{Object.assign(s.uniforms,U);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>','#include <begin_vertex>\nvW=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vW;uniform sampler2D tN,tLand,tM,tG,tGn,tC,tCn,tR,tRn,tS;vec3 rN;float rVis,rRough;
      float lum(vec3 c){return dot(c,vec3(.3,.5,.2));}vec2 rot(vec2 p){return mat2(.8,.6,-.6,.8)*p;}`)
    .replace('#include <clipping_planes_pars_fragment>','#include <clipping_planes_pars_fragment>\n'+SHADE)
    .replace('#include <map_fragment>',`
      vec2 uv=(vW.xz+${(SIZE/2).toFixed(1)})/${(SIZE+CELL).toFixed(4)}+${(.5/N).toFixed(8)};vec4 nv=texture2D(tN,uv);vec3 land=texture2D(tLand,uv).rgb;rVis=nv.a*rrShade(vW);
      rN=normalize(vec3(nv.r*2.-1.,nv.g,nv.b*2.-1.));float dist=length(vW-cameraPosition),near=exp(-dist/260.),mid=exp(-dist/1500.),far=exp(-dist/6000.);
      vec3 m3=texture2D(tM,vW.zx/613.).rgb,m2=texture2D(tM,rot(vW.xz)/97.).rgb;float ln=lum(m3)*3.1,l2=lum(m2)*3.1;
      float slope=1.-rN.y,rough=ln-.8+(l2-.9)*.5;
      float rk=smoothstep(.19,.33,slope+rough*.08+max(vW.y-380.,0.)*.00025),ta=smoothstep(.09,.20,slope+rough*.07+land.g*.05)*(1.-rk);
      float sd=smoothstep(8.,3.2,vW.y+rough*3.6)*(1.-rk*.9);
      // grass and scree
      vec3 g1=texture2D(tG,vW.xz/5.3).rgb,g2=texture2D(tG,rot(vW.xz)/23.).rgb;vec3 gp=mix(g2,g1,near*.65);vec3 grass=mix(m3*1.05+m2*.35,gp*vec3(.50,.60,.42),.30+.45*mid);grass*=mix(.72,1.18,clamp(l2*.6+ln*.2,0.,1.));
      grass=mix(grass,grass*vec3(1.42,1.13,.74),smoothstep(130.,460.,vW.y+rough*110.));grass=mix(grass,grass*vec3(.70,.84,.58),land.g*.8);
      vec3 r1=texture2D(tR,vW.xz/9.).rgb,r2=texture2D(tR,rot(vW.xz)/41.).rgb;vec3 scree=mix(r2,r1,near*.6)*vec3(1.5,1.36,1.15);grass=mix(grass,scree,ta*.8);
      // cliffs: layered rock seen from the side
      vec3 w=pow(abs(rN),vec3(4.));w.y*=.35;w/=w.x+w.y+w.z;vec2 px1=vec2(vW.z,vW.y),pz1=vec2(vW.x,vW.y);float wob=(ln-.9)*9.;px1.y+=wob;pz1.y+=wob;
      vec3 c1=texture2D(tC,px1/38.).rgb*w.x+texture2D(tC,pz1/38.).rgb*w.z+r2*1.2*w.y,c0=texture2D(tC,px1/171.).rgb*w.x+texture2D(tC,pz1/171.).rgb*w.z+r2*1.2*w.y,c2=texture2D(tC,px1/9.).rgb*w.x+texture2D(tC,pz1/9.).rgb*w.z+r1*1.2*w.y;
      vec3 rock=mix(c0,c1,.35+.35*mid);rock=mix(rock,rock*lum(c2)*3.6,near*.75);rock*=mix(vec3(.98,.80,.62),vec3(1.22,1.06,.88),clamp(l2*.7,0.,1.));rock=mix(rock,grass,.35*smoothstep(.36,.2,slope));
      vec3 sand=texture2D(tS,vW.xz/11.).rgb*mix(1.,lum(texture2D(tS,rot(vW.xz)/2.9).rgb)*5.2,near)*vec3(2.35,2.12,1.75)*(.8+.25*l2);sand*=mix(.45,1.,smoothstep(.15,2.,vW.y+rough*.6));
      vec3 c=mix(mix(grass,rock,rk),sand,sd);
      float fo=land.r*(1.-rk);c=mix(c,vec3(.028,.040,.017)*(.5+ln*.6),fo*mix(.6,.94,smoothstep(700.,4200.,dist)));
      c*=mix(1.,land.b,.85);diffuseColor.rgb=c;rRough=mix(mix(.97,.86,rk),.55,sd*smoothstep(1.6,.2,vW.y));
      vec3 gn=(texture2D(tGn,vW.xz/5.3).xyz*2.-1.)*near*1.2+(texture2D(tGn,rot(vW.xz)/23.).xyz*2.-1.)*.8*mid;vec3 sn=(texture2D(tRn,vW.xz/9.).xyz*2.-1.)*near+(texture2D(tRn,rot(vW.xz)/41.).xyz*2.-1.)*mid;gn=mix(gn,sn,ta);
      vec3 a=texture2D(tCn,px1/38.).xyz*2.-1.,e=texture2D(tCn,pz1/38.).xyz*2.-1.,a0=texture2D(tCn,px1/171.).xyz*2.-1.,e0=texture2D(tCn,pz1/171.).xyz*2.-1.,a2=texture2D(tCn,px1/9.).xyz*2.-1.,e2=texture2D(tCn,pz1/9.).xyz*2.-1.;
      a=a*mid*1.1+a0*far*1.5+a2*near;e=e*mid*1.1+e0*far*1.5+e2*near;
      vec3 rn=vec3(0.,a.y,a.x)*w.x+vec3(e.x,e.y,0.)*w.z+vec3(sn.x,0.,sn.y)*w.y;
      rN=normalize(rN+mix(vec3(gn.x,0.,gn.y)*.8*(1.-sd*.7),rn*1.25,rk)+vec3(m2.r-m3.r,0.,m2.g-m3.g)*fo*2.2);`)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=rRough;')
    .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize((viewMatrix*vec4(rN,0.)).xyz);vec3 nonPerturbedNormal=normal;')
    .replace('#include <lights_fragment_begin>',sunlit('rVis'))};
  // 16 × 16 tiles, each with five levels of detail and a skirt that hides the seams
  const C=128,tiles=[],lods=[0,1,2,3,4].map(l=>{const s=C>>l,ix=[],w=s+1,id=(i,j)=>j*w+i;for(let j=0;j<s;j++)for(let i=0;i<s;i++)ix.push(id(i,j),id(i,j+1),id(i+1,j),id(i,j+1),id(i+1,j+1),id(i+1,j));
    let b=w*w;const edge=(f,flip)=>{for(let i=0;i<s;i++){const p=f(i),q=f(i+1),r=b+i,t=b+i+1;flip?ix.push(p,r,q,q,r,t):ix.push(p,q,r,q,t,r)}b+=w};
    edge(i=>id(i,0),false);edge(i=>id(i,s),true);edge(i=>id(0,i),true);edge(i=>id(s,i),false);return{s,w,index:new T.BufferAttribute(new Uint16Array(ix),1),n:b}});
  const make=(ci,cj,l)=>{const L=lods[l],st=1<<l,p=new Float32Array(L.n*3);let o=0,mn=1e9,mx=-1e9;const put=(i,j,d)=>{const x=Math.min(ci*C+i*st,N-1),z=Math.min(cj*C+j*st,N-1),h=H[z*N+x];if(!d){if(h<mn)mn=h;if(h>mx)mx=h}p[o++]=x*CELL-SIZE/2;p[o++]=h-d;p[o++]=z*CELL-SIZE/2};
    for(let j=0;j<L.w;j++)for(let i=0;i<L.w;i++)put(i,j,0);const k=4+l*8;for(let i=0;i<L.w;i++)put(i,0,k);for(let i=0;i<L.w;i++)put(i,L.s,k);for(let i=0;i<L.w;i++)put(0,i,k);for(let i=0;i<L.w;i++)put(L.s,i,k);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setIndex(L.index);const x0=ci*C*CELL-SIZE/2,z0=cj*C*CELL-SIZE/2,e=C*CELL;
    g.boundingSphere=new T.Sphere(new V3(x0+e/2,(mn+mx)/2,z0+e/2),Math.hypot(e*.71,(mx-mn)/2+k));return g};
  for(let cj=0;cj<16;cj++)for(let ci=0;ci<16;ci++){let mx=-99;for(let j=0;j<=C;j+=2)for(let i=0;i<=C;i+=2)mx=Math.max(mx,H[Math.min(cj*C+j,N-1)*N+Math.min(ci*C+i,N-1)]);if(mx<-2)continue;
    const m=new T.Mesh(make(ci,cj,4),mat);m.receiveShadow=true;m.matrixAutoUpdate=false;const t={m,ci,cj,g:[,,,,m.geometry],x:(ci+.5)*C*CELL-SIZE/2,z:(cj+.5)*C*CELL-SIZE/2,trees:null};scene.add(m);tiles.push(t)}
  plantTrees(scene,tex,tiles,quality);
  const reach=[[-1,900,2200,4600],[350,1500,3300,6500],[700,2100,4600,8500],[1300,3400,7000,12000]][quality],treeR=[1700,3000,4800,7600][quality];
  return{tD,tiles,select(cam){let budget=2;for(const t of tiles){const d=Math.hypot(cam.x-t.x,cam.z-t.z)-560,h=Math.max(d,cam.y*.6),want=h<reach[0]?0:h<reach[1]?1:h<reach[2]?2:h<reach[3]?3:4;let l=want;if(!t.g[l]){if(budget-->0)t.g[l]=make(t.ci,t.cj,l);else while(!t.g[l])l++}/* build a few tiles a frame; a coarser one stands in meanwhile */t.m.geometry=t.g[l];if(t.trees){t.trees.visible=Math.max(d,cam.y*.7)<treeR;t.trees.castShadow=d<150}}},
    trees(on){for(const t of tiles)if(t.trees)t.trees.layers.set(on?0:9)}}}

/** Circles [x, z, radius] where no tree may stand. */
export const clearings=[];
function plantTrees(scene,tex,tiles,quality){
  const c=document.createElement('canvas');c.width=c.height=LN;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(tex.land.image,0,0);const mask=g.getImageData(0,0,LN,LN).data;
  const geo=new T.BufferGeometry(),P=[],UV=[],NO=[],IX=[],planes=quality>1?3:2;for(let k=0;k<planes;k++){const a=k*Math.PI/planes+.4,x=Math.cos(a)*.25,z=Math.sin(a)*.25,o=k*4;P.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);UV.push(0,0,1,0,1,1,0,1);for(let i=0;i<4;i++)NO.push(-Math.sin(a),0,Math.cos(a));IX.push(o,o+1,o+2,o,o+2,o+3)}
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('normal',new T.Float32BufferAttribute(NO,3));geo.setAttribute('uv',new T.Float32BufferAttribute(UV,2));geo.setIndex(IX);
  tex.trees.anisotropy=4;const mat=new T.MeshStandardMaterial({roughness:.95,map:tex.trees,alphaTest:.42,side:T.DoubleSide,envMapIntensity:1.15});if(quality)mat.alphaToCoverage=true;
  mat.onBeforeCompile=s=>{s.uniforms.tTn={value:tex.trees_n};Object.assign(s.uniforms,cloudU);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float kind;varying vec3 tR,tF,tW;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=vec2((uv.x*.98+.01+kind)*.25,uv.y);').replace('#include <begin_vertex>','#include <begin_vertex>\ntF=normalize((instanceMatrix*vec4(normal,0.)).xyz);tR=vec3(tF.z,0.,-tF.x);tW=(instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tTn;varying vec3 tR,tF,tW;\n'+SHADE).replace('#include <map_fragment>','vec4 tc=texture2D(map,vMapUv,-.7);diffuseColor.rgb*=tc.rgb;diffuseColor.a=min(tc.a*1.45,1.);')
      .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 q=texture2D(tTn,vMapUv).xyz*2.-1.;float sg=dot(tF,cameraPosition-tW)<0.?-1.:1.;vec3 wn=normalize(tR*q.x+vec3(0.,q.y+.25,0.)+tF*sg*max(q.z,.12));vec3 normal=normalize((viewMatrix*vec4(wn,0.)).xyz);vec3 nonPerturbedNormal=normal;float bk=pow(max(dot(normalize(tW-cameraPosition),rrSun),0.),3.);diffuseColor.rgb*=1.+bk*.9;')
      .replace('#include <lights_fragment_begin>',sunlit('rrShade(tW)'))};
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:tex.trees,alphaTest:.42,side:T.DoubleSide});depth.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float kind;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=vec2((uv.x*.98+.01+kind)*.25,uv.y);')};
  const r=seeded(91),step=[17,12.5,9.8,8.2][quality],o=new T.Object3D(),cl=new T.Color(),W=128*CELL;
  for(const t of tiles){const near=clearings.filter(c=>Math.hypot(c[0]-t.x,c[1]-t.z)<c[2]+W);const list=[],x0=t.x-W/2,z0=t.z-W/2,n=Math.floor(W/step);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x=x0+(i+r())*step,z=z0+(j+r())*step,q=(clamp(Math.round((z+SIZE/2)/SIZE*LN),0,LN-1)*LN+clamp(Math.round((x+SIZE/2)/SIZE*LN),0,LN-1))*4,a=r(),b=r(),e=r();if(mask[q]/255*.95<a)continue;if(near.some(c=>(c[0]-x)**2+(c[1]-z)**2<c[2]**2))continue;const h=ground(x,z);if(h<5)continue;list.push([x,h,z,b,e])}
    if(!list.length)continue;const gg=geo.clone(),kind=new Float32Array(list.length),m=new T.InstancedMesh(gg,mat,list.length);
    list.forEach(([x,h,z,b,e],i)=>{const con=b<smooth(20,160,h)*.75+.2,s=con?lerp(15,27,e):lerp(18,27,e);kind[i]=con?(e<.5?0:1):(e<.5?2:3);o.position.set(x,h-.5,z);o.rotation.y=b*40;const wd=s*(1+.25*((b*77)%1));o.scale.set(wd,s,wd);o.updateMatrix();m.setMatrixAt(i,o.matrix);const k=(.8+.5*e)*lerp(.34,1,sunAt(x,z));m.setColorAt(i,cl.setRGB(k*(.95+b*.25),k*1.05,k*.9))});
    gg.setAttribute('kind',new T.InstancedBufferAttribute(kind,1));m.customDepthMaterial=depth;m.computeBoundingSphere();m.matrixAutoUpdate=false;m.receiveShadow=quality>1;t.trees=m;scene.add(m)}}

/** Blades of grass around the camera on the airfields. */
export function buildGrass(scene,tex,quality){
  if(quality<2)return{update(){}};const n=quality>2?70000:36000,R=quality>2?62:46,g=new T.InstancedBufferGeometry(),P=[],r=seeded(17);P.push(-.5,0,0,.5,0,0,.32,.55,0,-.32,.55,0,0,1,0);g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex([0,1,2,0,2,3,3,2,4]);
  const a=new Float32Array(n*4);for(let i=0;i<n;i++)a.set([r(),r(),r(),r()],i*4);g.setAttribute('a',new T.InstancedBufferAttribute(a,4));
  const u={c:{value:new V3()},t:{value:0},...cloudU,tM:{value:tex.macro}};
  const m=new T.ShaderMaterial({side:T.DoubleSide,uniforms:u,vertexShader:`attribute vec4 a;uniform vec3 c;uniform float t;varying vec3 w;varying float k;varying vec3 tint;uniform sampler2D tM;
      void main(){vec2 S=vec2(${(2*R).toFixed(1)});vec2 p=(fract(a.xy-c.xz/S)-.5)*S+c.xz;float z=abs(p.y)-${RULES.baseZ.toFixed(1)},x=abs(p.x);float d=length(p-c.xz)/${R.toFixed(1)};
        float ok=step(21.5,x)*step(x,${(RULES.padX+60).toFixed(1)})*step(abs(z),${(RULES.padZ+60).toFixed(1)});bool pave=(x>40.&&x<142.&&abs(z)<330.);if(pave||d>1.)ok=0.;
        float hgt=(.16+.26*a.z)*smoothstep(1.,.7,d)*ok*(.6+.8*a.w*a.w);float an=a.z*40.;vec2 dr=vec2(cos(an),sin(an));vec3 q=vec3(p.x,${RULES.padY.toFixed(1)}-.02,p.y);q.xz+=dr*position.x*.022*(1.+d*2.4);
        float sw=position.y*position.y*(.05+.05*sin(t*2.1+p.x*.35+p.y*.22)+.09*(a.w-.5));q.xz+=vec2(sw,sw*.6)+dr.yx*position.y*position.y*.07;q.y+=position.y*hgt;w=q;k=position.y;tint=texture2D(tM,p.yx/613.).rgb*.9+texture2D(tM,p/97.).rgb*.45;tint*=.75+.5*a.w;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader:SKY+SHADE+`varying vec3 w;varying float k;varying vec3 tint;void main(){vec3 v=normalize(w-cameraPosition);float sh=rrShade(w);vec3 c=tint*vec3(1.05,1.12,.75)*(.35+.9*k);float b=pow(max(dot(v,rrSun),0.),4.);
      c*=vec3(${A.sun.join(',')})*${(A.power*.30).toFixed(3)}*(max(rrSun.y,.25)+b*1.2*k)*sh+vec3(${A.cloudDark.join(',')})*.75;gl_FragColor=vec4(mix(c,rrHaze(v),rrFog(cameraPosition.y,w-cameraPosition)),1.);}`});
  const o=new T.Mesh(g,m);o.frustumCulled=false;scene.add(o);return{update(cam,t){o.visible=cam.y<RULES.padY+60&&Math.abs(cam.x)<RULES.padX+120&&Math.abs(Math.abs(cam.z)-RULES.baseZ)<RULES.padZ+120;u.c.value.copy(cam);u.t.value=t}}}

export function buildSea(scene,tex,tD){
  const g=new T.CircleGeometry(60000,64);g.rotateX(-Math.PI/2);const u={t:{value:0},tD:{value:tD},tW:{value:tex.waves},tF:{value:tex.foam},tRef:{value:null},ref:{value:0},res:{value:new T.Vector2(1,1)},...cloudU};
  const v3=a=>`vec3(${a.map(x=>x.toFixed(4)).join(',')})`,storm=timeKey==='storm'?1.5:1;
  const m=new T.ShaderMaterial({uniforms:u,
    vertexShader:'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:SKY+SHADE+`varying vec3 w;uniform float t,ref;uniform vec2 res;uniform sampler2D tD,tW,tF,tRef;
      vec2 wn(vec2 p){return texture2D(tW,p).xy*2.-1.;}
      void main(){
        vec3 ray=w-cameraPosition;float L=length(ray);vec3 v=ray/L;vec2 p=w.xz;
        vec2 uv=p/${SIZE.toFixed(1)}+.5;vec2 dv=vec2(0.,1.);if(uv.x>0.&&uv.y>0.&&uv.x<1.&&uv.y<1.)dv=texture2D(tD,uv).rg;
        float shd=rrShade(w)*dv.g,depth=max(34.-dv.r*36.,0.),shore=exp(-depth*.35);
        vec2 n=wn(p/7.3+vec2(-t*.09,t*.07))*.24*exp(-L/110.)+wn(p/23.+vec2(t*.055,t*.031))*.30*exp(-L/420.)+wn(p/97.-vec2(t*.017,-t*.022))*.36*exp(-L/2600.)+wn(p/431.+vec2(t*.006,t*.004))*.30*exp(-L/9000.)+wn(p/2100.-vec2(t*.0012))*.13;
        n*=mix(1.,.5,shore)*${storm.toFixed(1)};float chop=mix(.24,.66,smoothstep(0.,1.,1.-abs(v.y)));vec3 N=normalize(vec3(n.x*chop,1.,n.y*chop));
        float c=clamp(dot(N,-v),.02,1.);float F=.02+.98*pow(1.-c,5.)*mix(1.,.72,smoothstep(200.,4000.,L));
        vec3 r=reflect(v,N);r.y=abs(r.y);vec3 sky=rrSky(r);
        if(ref>.5){vec2 q=gl_FragCoord.xy/res;q+=n*vec2(.045,.09)*mix(1.,.35,smoothstep(300.,4000.,L));vec4 R=texture2D(tRef,vec2(1.-q.x,q.y));sky=mix(sky,R.rgb,R.a);}
        vec3 body=mix(${v3(A.sea)},${v3(A.shallow)},exp(-depth*.16));body*=.5+.65*max(dot(N,rrSun),0.)*mix(.5,1.,shd)+.2*shd;
        body+=${v3(A.shallow)}*.20*max(n.x+n.y,0.)*(1.-shore)*(.4+.6*shd);
        vec3 col=mix(body,sky,F);
        float s=max(dot(r,rrSun),0.);float rough=mix(1100.,170.,smoothstep(100.,5000.,L));col+=${v3(A.sun)}*${A.power.toFixed(2)}*(pow(s,rough)*3.4+pow(s,60.)*.05)*shd;
        float fo=texture2D(tF,p/31.+n*.05+t*.004).r,f2=texture2D(tF,p/9.-t*.01+n*.04).r;
        float lap=.5+.5*sin(depth*2.3+t*1.1+fo*4.);float foam=smoothstep(3.4,.1,depth)*(.2+.8*lap)*(fo*.75+f2*.45)+smoothstep(.6,0.,depth)*.7;
        foam+=smoothstep(${(.66/storm).toFixed(2)},1.,fo*.7+f2*.45)*smoothstep(.28,.6,n.x+n.y+.25)*.7*exp(-L/3000.);
        col=mix(col,(${v3(A.sun.map(x=>x*.5+.25))}*(.3+.7*shd))*${(.35+A.power*.13).toFixed(2)},clamp(foam,0.,.92));
        gl_FragColor=vec4(mix(col,rrHaze(v),rrFog(cameraPosition.y,ray)),1.);}`});
  const o=new T.Mesh(g,m);o.frustumCulled=false;scene.add(o);return{mesh:o,time:u.t,u}}

export function reliefMap(tex){ // the small map in the corner
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d'),d=g.createImageData(256,256),o=document.createElement('canvas');o.width=o.height=256;const og=o.getContext('2d');og.drawImage(tex.land.image,0,0,256,256);const f=og.getImageData(0,0,256,256).data,S=N/256;
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){const k=j*S*N+i*S,h=H[k],q=(j*256+i)*4,s=clamp(.66+(H[k]-H[Math.min(k+S,N*N-1)])*.014-(H[k]-H[Math.min(k+S*N,N*N-1)])*.010,.3,1.1),w=f[q]/255;
    const l=h>0?[lerp(176,90,w)*s+h*.09,lerp(166,108,w)*s+h*.07,lerp(118,66,w)*s+h*.08]:[16+clamp((h+30)/30)*22,52+clamp((h+30)/30)*60,72+clamp((h+30)/30)*52];d.data.set([...l,255],q)}
  g.putImageData(d,0,0);return c}
