/* Cumulus clouds built from lit, softly blended puffs. You can fly into them and hide. */
import * as T from 'three';
import {V3,seeded,clamp,lerp} from './util.js';
import {SKY,SUN,A} from './atmos.js';
export function buildClouds(scene,tex,quality){
  const clouds=[],puffs=[];
  for(let i=0;i<56;i++){const r=seeded(1009+i*7919);r();r();const a=r()*6.283,d=Math.sqrt(r())*11500,x=Math.cos(a)*d,z=Math.sin(a)*d,big=r()<.35,w=big?r(980,560):r(520,200),y=r(1650,1050),h=w*r(big?.75:.6,.32),c={x,y,z,w,h,p:[]};clouds.push(c);
    const n0=lerp(20,72,clamp((w-200)/780)),n=Math.round(n0*[.55,.8,1,1.25][quality]);c.core=Math.floor(n0*.5); // hiding uses the same puffs at every quality
    for(let k=0;k<n;k++){const b=r()*6.283,q=Math.sqrt(r())*w,u=r()**1.5*(1-(q/w)**2*.8),s=lerp(.62,.42,u)*w*r(1.2,.8)+40;c.p.push([x+Math.cos(b)*q,y+u*h*1.35,z+Math.sin(b)*q*.75,s,Math.floor(r()*4),r()*6.283,clamp(.34+u*.62+(Math.cos(b)*SUN.x+Math.sin(b)*SUN.z)*q/w*.34)])}
    puffs.push(...c.p)}
  const n=puffs.length,g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
  const a=new T.InstancedBufferAttribute(new Float32Array(n*4),4),b=new T.InstancedBufferAttribute(new Float32Array(n*3),3);a.setUsage(T.DynamicDrawUsage);b.setUsage(T.DynamicDrawUsage);g.setAttribute('a',a);g.setAttribute('b',b);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{map:{value:tex.cloud}},
    vertexShader:`attribute vec4 a;attribute vec3 b;varying vec2 u;varying vec3 ray;varying float lit,fade,ang;
      void main(){vec3 c=(viewMatrix*vec4(a.xyz,1.)).xyz;float s=sin(b.y),k=cos(b.y);vec2 q=mat2(k,s,-s,k)*position.xy;c.xy+=q*a.w;ang=b.y;
      u=(vec2(mod(b.x,2.),floor(b.x*.5))+position.xy*.5+.5)*.5;lit=b.z+q.y*.16;float L=-c.z;fade=smoothstep(10.,a.w*.9,L)*smoothstep(26000.,15000.,length(c));
      ray=transpose(mat3(viewMatrix))*c;gl_Position=projectionMatrix*vec4(c,1.);}`,
    fragmentShader:SKY+`varying vec2 u;varying vec3 ray;varying float lit,fade,ang;uniform sampler2D map;
      void main(){vec4 t=texture2D(map,u);float al=pow(t.a,1.15)*fade*.86;if(al<.004)discard;
      vec3 v=normalize(ray);vec2 n=t.xy*2.-1.;float s=sin(ang),k=cos(ang);n=mat2(k,s,-s,k)*n;vec3 sv=(viewMatrix*vec4(rrSun,0.)).xyz;
      float l=clamp(lit*(.72+.4*t.z)+dot(n,sv.xy)*.30+.04,0.,1.3);float back=pow(max(dot(v,rrSun),0.),6.);
      vec3 c=mix(vec3(${A.cloudDark.join(',')})*.92,vec3(${A.cloudLit.join(',')})*1.42,l);c+=vec3(${A.sun.map(x=>x.toFixed(3)).join(',')})*back*(.25+.5*(1.-al));
      gl_FragColor=vec4(mix(c,rrHaze(v),rrFog(cameraPosition.y,ray)*.85),al);}`});
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=5;scene.add(mesh);
  const order=puffs.map((_,i)=>i),key=new Float32Array(n);
  const sort=c=>{for(let i=0;i<n;i++){const p=puffs[i];key[i]=(p[0]-c.x)**2+(p[1]-c.y)**2+(p[2]-c.z)**2}order.sort((i,j)=>key[j]-key[i]);for(let i=0;i<n;i++){const p=puffs[order[i]];a.array.set([p[0],p[1],p[2],p[3]],i*4);b.array.set([p[4],p[5],p[6]],i*3)}a.needsUpdate=b.needsUpdate=true};
  /** 0 outside, towards 1 deep inside a cloud */
  const inside=p=>{let d=0;for(const c of clouds){if(Math.abs(p.x-c.x)>c.w*1.5||Math.abs(p.z-c.z)>c.w*1.3||p.y<c.y-c.w*.6||p.y>c.y+c.h*2+c.w*.4)continue;for(let k=0;k<c.core;k++){const q=c.p[k],e=1-Math.hypot(p.x-q[0],p.y-q[1],p.z-q[2])/(q[3]*.62);if(e>0)d+=e}}return clamp(d*2)};
  return{sort,inside,mesh}}
