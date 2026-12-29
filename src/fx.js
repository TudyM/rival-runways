/* Smoke, fire, sparks, splashes, falling wrecks. Smoke is shaded by the sun; fire glows. */
import * as T from 'three';
import {V3,rnd,jit,smooth,lerp,UP} from './util.js';
import {SKY,A} from './atmos.js';
import {floorAt,ground} from './terrain.js';
import {GLASS} from './post.js';
const MAX=3400;
export class Effects{
  constructor(scene,tex,sound){
    this.scene=scene;this.sound=sound;this.p=[];this.wrecks=[];this.lights=[];
    const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
    const at=(n,k)=>{const a=new T.InstancedBufferAttribute(new Float32Array(MAX*k),k);a.setUsage(T.DynamicDrawUsage);g.setAttribute(n,a);return a};this.a=at('a',4);this.b=at('b',4);this.c=at('c',4);this.g=g;
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,uniforms:{map:{value:tex.smoke}},
      vertexShader:`attribute vec4 a,b,c;varying vec2 u;varying vec3 ray;varying vec4 k;varying vec2 e;
        void main(){vec3 v=(viewMatrix*vec4(a.xyz,1.)).xyz;float s=sin(b.y),q=cos(b.y);v.xy+=mat2(q,s,-s,q)*position.xy*a.w;u=(vec2(mod(b.x,2.),floor(b.x*.5))+position.xy*.5+.5)*.5;k=c;e=vec2(b.z,b.y);k.a*=smoothstep(.6,a.w*1.6+1.5,-v.z);
        ray=transpose(mat3(viewMatrix))*v;gl_Position=projectionMatrix*vec4(v,1.);}`,
      fragmentShader:SKY+`varying vec2 u;varying vec3 ray;varying vec4 k;varying vec2 e;uniform sampler2D map;
        void main(){vec4 t=texture2D(map,u);float al=t.a*k.a;if(al<.003)discard;vec2 n=t.xy*2.-1.;float s=sin(e.y),q=cos(e.y);n=mat2(q,s,-s,q)*n;vec3 sv=(viewMatrix*vec4(rrSun,0.)).xyz,uv=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;
        vec3 N=vec3(n,sqrt(max(1.-dot(n,n),0.)));float d=max(dot(N,sv)*.75+.25,0.);vec3 lit=k.rgb*(vec3(${A.sun.map(x=>x.toFixed(3)).join(',')})*d*${(A.power*.36).toFixed(2)}+vec3(${A.cloudDark.join(',')})*(.45+.35*dot(N,uv)));
        vec3 c=mix(lit,k.rgb*(.5+1.5*t.z*t.a),e.x);vec3 v=normalize(ray);c=mix(c,rrHaze(v),rrFog(cameraPosition.y,ray));gl_FragColor=vec4(c*al,al*(1.-e.x*.75));}`});
    const o=new T.Mesh(g,m);o.frustumCulled=false;o.renderOrder=6;o.layers.set(GLASS);scene.add(o);this.mesh=o}
  clear(){this.p=[];for(const w of this.wrecks)this.scene.remove(w.o);this.wrecks=[]}
  /** opt: size, grow, life, color [r,g,b], alpha, glow (0 smoke … 1 fire), grav, drag */
  puff(pos,vel,o){if(this.p.length>=MAX)this.p.shift();const c=o.color||[.5,.5,.5];this.p.push({x:pos.x,y:pos.y,z:pos.z,vx:vel.x,vy:vel.y,vz:vel.z,s:o.size,g:o.grow??2,l:o.life,t:0,c,al:o.alpha??.8,w:o.glow||0,gr:o.grav||0,dr:o.drag??1,f:Math.floor(rnd(4)),ro:rnd(6.28),rv:rnd(.5,-.5)})}
  step(dt){
    const P=this.p;let n=0;for(let i=0;i<P.length;i++){const p=P[i];p.t+=dt/p.l;if(p.t>=1)continue;const k=Math.exp(-p.dr*dt);p.vx*=k;p.vz*=k;p.vy=p.vy*k-p.gr*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.ro+=p.rv*dt;P[n++]=p}P.length=n;
    for(const w of this.wrecks){w.t+=dt;if(w.done)continue;w.v.y-=9.8*dt*(w.main?.75:.9);w.v.multiplyScalar(Math.exp(-dt*(w.main?.12:.45)));w.o.position.addScaledVector(w.v,dt);w.o.quaternion.multiply(new T.Quaternion().setFromAxisAngle(w.ax,w.sp*dt));w.sm-=dt;
      if(w.sm<=0){w.sm=w.main?.022:.05;const q=w.main?2.2:1;this.puff(w.o.position,jit(2),{size:.9*q,grow:3.6,life:rnd(3.4,2),color:[.06,.055,.05],alpha:.75,grav:-.8});if(w.main||w.t<1.6)this.puff(w.o.position,w.v.clone().multiplyScalar(.5),{size:1.15*q,grow:.5,life:.38,color:[3.2,1.1,.22],glow:1,alpha:.9})}
      if(w.o.position.y<floorAt(w.o.position.x,w.o.position.z)){w.done=true;w.o.visible=false;const wet=ground(w.o.position.x,w.o.position.z)<0;w.o.position.y=wet?0:floorAt(w.o.position.x,w.o.position.z);wet?this.splash(w.o.position,w.main?3:1):w.main?this.explode(w.o.position,1.25):this.dust(w.o.position,1.5)}}
    this.wrecks=this.wrecks.filter(w=>{if(w.t<(w.main?9:7))return true;this.scene.remove(w.o);return false})}
  sort(c){const P=this.p;for(const p of P)p.d=(p.x-c.x)**2+(p.y-c.y)**2+(p.z-c.z)**2;const o=[...P].sort((a,b)=>b.d-a.d),A=this.a.array,B=this.b.array,C=this.c.array;
    o.forEach((p,i)=>{const s=p.s*lerp(1,p.g,Math.sqrt(p.t)),q=p.al*smooth(1,.35,p.t)*smooth(0,.04,p.t+.02);A.set([p.x,p.y,p.z,s],i*4);B.set([p.f,p.ro,p.w,0],i*4);C.set([...p.c,q],i*4)});this.g.instanceCount=o.length;for(const a of[this.a,this.b,this.c])a.needsUpdate=true}
  explode(p,k=1){
    for(let i=0;i<20*k;i++)this.puff(p,jit(26*k).add(new V3(0,8,0)),{size:rnd(5,2)*k,grow:2.1,life:rnd(.75,.3),color:[rnd(6,3.5),rnd(2.2,1.1),.3],glow:1,alpha:1,drag:3});
    for(let i=0;i<26*k;i++)this.puff(p,jit(20*k).add(new V3(0,rnd(14),0)),{size:rnd(5.5,2.5)*k,grow:3.2,life:rnd(5.5,2.2),color:i%3?[.05,.045,.04]:[.22,.2,.18],alpha:.85,drag:1.6,grav:-1.4});
    for(let i=0;i<30*k;i++)this.puff(p,jit(70).add(new V3(0,20,0)),{size:rnd(.5,.2),grow:.4,life:rnd(1.6,.5),color:[7,3,.7],glow:1,alpha:1,drag:.7,grav:20});this.sound.boom(p,k);if(this.weather)this.weather.light(p,Math.min(k,1.6))}
  splash(p,k=1){for(let i=0;i<30*k;i++)this.puff(p,new V3(rnd(7,-7)*k,rnd(30,8)*Math.sqrt(k),rnd(7,-7)*k),{size:rnd(1.8,.6)*k,grow:2.4,life:rnd(2.2,1),color:[.85,.92,.95],alpha:.7,grav:17,drag:.5});if(k>1.5)this.sound.boom(p,.6)}
  dust(p,k=1){for(let i=0;i<5*k;i++)this.puff(p,new V3(rnd(3,-3),rnd(7,2)*k,rnd(3,-3)),{size:rnd(1,.4)*k,grow:3.2,life:rnd(1.6,.7),color:[.42,.33,.22],alpha:.6})}
  hit(p,shell){for(let i=0;i<(shell?9:4);i++)this.puff(p,jit(shell?26:16),{size:shell?.5:.25,grow:.4,life:rnd(.35,.12),color:[7,4,1.4],glow:1,alpha:1});if(shell){this.puff(p,jit(3),{size:1.3,grow:1.6,life:.16,color:[6,3.4,1],glow:1,alpha:1});for(let i=0;i<3;i++)this.puff(p,jit(6),{size:.8,grow:3,life:.9,color:[.2,.19,.18],alpha:.6})}}
  /** The destroyed plane comes apart: the hull falls burning, a wing and panels tumble away. */
  wreck(m,vel,big){
    const add=(o,v,main)=>{this.scene.add(o);this.wrecks.push({o,v,ax:jit(1).normalize(),sp:main?rnd(2.4,1.1):rnd(9,3),t:0,sm:0,main})};
    const hull=m.g.clone(true);hull.traverse(o=>{if(o.isSprite)o.visible=false});hull.visible=true;const body=hull.children[0],loose=body.children.filter(q=>q.isGroup&&q.children.length>4)[Math.floor(rnd(2))];
    const w=new T.Group();w.position.copy(m.g.position);w.quaternion.copy(m.g.quaternion);w.scale.copy(m.g.scale);if(loose){body.remove(loose);w.add(loose)}add(hull,vel.clone().multiplyScalar(.8).add(jit(6)),true);add(w,vel.clone().multiplyScalar(.6).add(jit(16)),false);
    const mt=new T.MeshStandardMaterial({color:'#3b3a35',roughness:.6,metalness:.5,side:T.DoubleSide});for(let i=0;i<9;i++){const q=new T.Mesh(new T.PlaneGeometry(rnd(1.3,.3),rnd(.9,.2)),mt);q.position.copy(m.g.position).add(jit(2));add(q,vel.clone().multiplyScalar(rnd(.8,.3)).add(jit(24)),false)}this.explode(m.g.position,big?1.7:.75);if(big)for(let i=0;i<3;i++)this.explode(m.g.position.clone().add(jit(9)),1);return hull}
}

/** Thin lines of light that rush past the camera at speed. */
export class Streaks{
  constructor(scene){const n=this.n=90;this.p=Array.from({length:n},()=>new V3(1e6,0,0));this.m=new T.InstancedMesh(new T.BoxGeometry(.014,.014,1),new T.MeshBasicMaterial({color:new T.Color(1,1.05,1.12),transparent:true,opacity:.0,blending:T.AdditiveBlending,depthWrite:false,fog:false}),n);this.m.frustumCulled=false;this.m.layers.set(GLASS);this.m.renderOrder=9;scene.add(this.m);this.o=new T.Object3D()}
  update(w,p,dt){const V=p.V,k=w.menu||p.dead||p.grounded?0:smooth(85,185,V);this.m.visible=k>.02;if(!this.m.visible)return;this.m.material.opacity=.20*k;const c=w.cam.position,f=new V3().copy(p.vel).normalize(),r=new V3().crossVectors(f,UP).normalize(),u=new V3().crossVectors(r,f),d=new V3(),L=2+V*.045;
    for(let i=0;i<this.n;i++){const q=this.p[i];d.copy(q).sub(c);const z=d.dot(f);if(z<-6||z>150||Math.abs(d.dot(r))>34||Math.abs(d.dot(u))>26){const a=rnd(6.283),R=rnd(30,5);q.copy(c).addScaledVector(f,dt>.05||z>150?rnd(140):rnd(140,60)).addScaledVector(r,Math.cos(a)*R).addScaledVector(u,Math.sin(a)*R*.75)}this.o.position.copy(q);this.o.lookAt(d.copy(q).add(f));this.o.scale.set(1,1,L);this.o.updateMatrix();this.m.setMatrixAt(i,this.o.matrix)}this.m.instanceMatrix.needsUpdate=true}
}
