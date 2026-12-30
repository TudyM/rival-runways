/* Rain and lightning for the storm, plus the one moving light that explosions and guns share. */
import * as T from 'three';
import {V3,rnd,clamp,ease} from './util.js';
import {A,timeKey} from './atmos.js';
import {GLASS} from './post.js';
const N=1500,B=46;
export class Weather{
  constructor(scene,renderer,sound,quality){
    this.scene=scene;this.r=renderer;this.sound=sound;this.storm=timeKey==='storm';this.k=0;this.next=rnd(9,4);this.e0=scene.environmentIntensity;
    this.flash=new T.PointLight(0xffa050,0,420,1.6);this.flash.layers.enableAll();scene.add(this.flash);this.fl=0;
    if(!this.storm)return;const n=Math.round(N*[.4,.6,1,1.3][quality]),g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);const s=new Float32Array(n*3);for(let i=0;i<s.length;i++)s[i]=Math.random();g.setAttribute('s',new T.InstancedBufferAttribute(s,3));g.instanceCount=n;
    this.u={off:{value:new V3()},vel:{value:new V3(0,-12,0)}};this.rain=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:this.u,vertexShader:`attribute vec3 s;uniform vec3 off,vel;varying float a;varying vec2 q;
      void main(){vec3 p=mod(s*${B.toFixed(1)}+off,${B.toFixed(1)})-${(B/2).toFixed(1)};float V=length(vel);vec3 d=vel/max(V,.1);vec3 w=normalize(cross(d,normalize(p)+vec3(.001)));p+=d*(position.y-.5)*(.5+V*.02)+w*position.x*(.006+length(p)*.0008);q=vec2(position.x,position.y);float L=length(p);a=smoothstep(1.5,5.,L)*smoothstep(${(B/2).toFixed(1)},10.,L)*.5;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+p,1.);}`,
      fragmentShader:'varying float a;varying vec2 q;void main(){gl_FragColor=vec4(vec3(1.05,1.12,1.2),a*(1.-q.x*q.x)*q.y);}'}));this.rain.frustumCulled=false;this.rain.renderOrder=8;this.rain.layers.set(GLASS);scene.add(this.rain);
    this.bolt=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:new T.Color(9,11,17),transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide}));this.bolt.frustumCulled=false;this.bolt.layers.set(GLASS);this.bolt.visible=false;scene.add(this.bolt)}
  /** A flash of light in the world: an explosion, or the guns. */
  light(p,k,col=0xffa050){if(k<this.fl*.6)return;this.fl=k;this.flash.position.copy(p);this.flash.color.set(col)}
  strike(eye){ // a jagged line from the cloud base to the sea, with a few branches
    const an=rnd(6.283),D=rnd(5200,2300),X=eye.x+Math.sin(an)*D,Z=eye.z+Math.cos(an)*D,P=[],px=-Math.cos(an),pz=Math.sin(an),seg=(a,b,w)=>{const o=[px*w,0,pz*w];P.push(a[0]-o[0],a[1],a[2]-o[2],a[0]+o[0],a[1],a[2]+o[2],b[0]+o[0],b[1],b[2]+o[2],a[0]-o[0],a[1],a[2]-o[2],b[0]+o[0],b[1],b[2]+o[2],b[0]-o[0],b[1],b[2]-o[2])};
    const run=(x,y,z,to,w,n)=>{const st=(y-to)/n;for(let i=0;i<n;i++){const nx=x+rnd(st,-st)*.75,nz=z+rnd(st,-st)*.75,ny=y-st;seg([x,y,z],[nx,ny,nz],w*D/2600);if(w>3&&Math.random()<.22)run(nx,ny,nz,ny-rnd(420,160),w*.4,6);x=nx;y=ny;z=nz}};run(X,1150,Z,0,4.4,26);
    this.bolt.geometry.dispose();this.bolt.geometry=new T.BufferGeometry();this.bolt.geometry.setAttribute('position',new T.Float32BufferAttribute(P,3));this.k=1;this.sound.thunder(D)}
  step(dt,eye,active){
    this.fl*=Math.exp(-dt*9);if(this.fl<.01)this.fl=0;this.flash.intensity=this.fl*9000;
    if(!this.storm)return;this.next-=dt;if(this.next<=0&&active){this.next=rnd(17,6);this.strike(eye)}this.k*=Math.exp(-dt*4.2);const f=this.k>.04?this.k*(.55+.45*Math.sin(performance.now()*.055)):0;this.bolt.visible=f>.12;this.bolt.material.color.setRGB(9*f,11*f,17*f);this.scene.environmentIntensity=this.e0*(1+f*1.6);this.r.toneMappingExposure=A.exposure*(1+f*.55)}
  /** Before drawing each view: rain moves with the air, so it streams past at the plane's own speed. */
  view(w,vel,dt){if(!this.rain)return;const v=w.rv||(w.rv=new V3(0,-12,0)),o=w.ro||(w.ro=new V3());v.set(3,-13,2).sub(vel);if(dt)o.addScaledVector(v,dt);for(const k of['x','y','z'])o[k]=((o[k]%B)+B)%B;this.u.off.value.copy(o);this.u.vel.value.copy(v)}
}
