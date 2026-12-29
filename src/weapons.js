/* Machine guns and cannon: every round is simulated, with drop, and hits are checked along its whole path. */
import * as T from 'three';
import {V3,clamp,rnd,jit} from './util.js';
import {GUNS} from './config.js';
import {leadPoint} from './flight.js';
import {floorAt,ground} from './terrain.js';
const MAX=700,a=new V3(),b=new V3(),lead=new V3();
export class Guns{
  constructor(scene,fx,sound){
    this.fx=fx;this.sound=sound;this.b=[...Array(MAX)].map(()=>({on:false,p:new V3(),o:new V3(),v:new V3()}));this.i=0;
    const g=new T.CylinderGeometry(.045,.012,1,5,1);g.rotateX(Math.PI/2);this.m=new T.InstancedMesh(g,new T.MeshBasicMaterial({blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false}),MAX);this.m.frustumCulled=false;this.m.renderOrder=6;scene.add(this.m);
    this.o=new T.Object3D();this.c=[new T.Color(3.4,5,7.5),new T.Color(8,4.2,1.4),new T.Color(8,6.5,3)];for(let i=0;i<MAX;i++){this.m.setMatrixAt(i,new T.Matrix4().makeScale(0,0,0));this.m.setColorAt(i,this.c[0])}}
  add(p,v,owner,real,kind,life=GUNS.life){const k=this.i=(this.i+1)%MAX,q=this.b[k];q.on=true;q.p.copy(p);q.o.copy(p);q.v.copy(v);q.t=life;q.owner=owner;q.real=real;q.kind=kind;this.m.setColorAt(k,this.c[owner?owner.team:2]);this.m.instanceColor.needsUpdate=true}
  fire(p,e,dt,botLevel){
    p.cool-=dt;p.flash-=dt;if(p.jam>0)p.jam-=dt;if(!p.inp.fire||p.cool>0||p.dead||p.grounded||p.jam>0||(!p.remote&&p.ammo<1&&p.shells<1))return;
    p.cool+=1/GUNS.rate;if(p.cool<0)p.cool=0;p.shot++;p.flash=.05;p.heat+=(GUNS.heatUp+GUNS.heatDown)/GUNS.rate*1.0;if(p.heat>=1){p.jam=2.2;p.heat=1}
    const d=a.copy(p.f);if(e&&!e.dead&&!e.gone&&p.pos.distanceTo(e.pos)<GUNS.assistRange){leadPoint(p,e,lead).sub(p.pos).normalize();if(lead.angleTo(d)<GUNS.assistAngle)d.lerp(lead,GUNS.assist*(p.bot?botLevel.skill*.6:1)).normalize()}
    const go=(s,off,kind)=>{const from=new V3().copy(p.pos).addScaledVector(p.r,s*off).addScaledVector(p.u,-.2).addScaledVector(p.f,2.6);b.copy(d).multiplyScalar(320).addScaledVector(p.r,-s*off).normalize().add(jit(GUNS.spread*(1+p.heat*2))).normalize().multiplyScalar(GUNS.speed).add(p.vel);this.add(from,b,p,!p.remote,kind)};
    if(p.ammo>=1||p.remote){for(const s of[1,-1])go(s,2.7,0);p.ammo=Math.max(0,p.ammo-2)}
    if((p.shells>=1||p.remote)&&p.shot%GUNS.cannonEvery===0){const s=p.shot%(GUNS.cannonEvery*2)?1:-1;go(s,2.2,1);p.shells=Math.max(0,p.shells-1)}
    p.shake=Math.max(p.shake,.16);this.sound.gun(p)}
  step(dt,planes,onHit){
    for(let i=0;i<MAX;i++){const q=this.b[i];if(!q.on)continue;q.o.copy(q.p);q.v.y-=9.8*dt;q.p.addScaledVector(q.v,dt);q.t-=dt;
      if(q.t<=0)q.on=false;
      else if(q.p.y<floorAt(q.p.x,q.p.z)){q.on=false;const wet=ground(q.p.x,q.p.z)<0;q.p.y=floorAt(q.p.x,q.p.z);wet?this.fx.puff(q.p,new V3(0,9,0),{size:.7,grow:2.6,life:.6,color:[.85,.92,.95],alpha:.6,grav:14}):this.fx.dust(q.p,.7)}
      else if(q.real){const e=planes[1-q.owner.team];if(e&&!e.dead&&!e.gone){a.copy(q.p).sub(q.o).addScaledVector(e.vel,-dt);b.copy(e.pos).sub(q.o);const k=clamp(b.dot(a)/Math.max(a.lengthSq(),1e-6));if(b.addScaledVector(a,-k).length()<GUNS.radius){q.on=false;onHit(q.owner,e,q.kind)}}}
      const vis=q.on&&(q.kind||i%4<2);if(vis){this.o.position.copy(q.p).addScaledVector(q.v,-.006);this.o.lookAt(b.copy(q.p).add(q.v));const l=q.kind?2.4:1.5;this.o.scale.set(l,l,q.kind?15:10)}else this.o.scale.setScalar(0);this.o.updateMatrix();this.m.setMatrixAt(i,this.o.matrix)}
    this.m.instanceMatrix.needsUpdate=true}
  clear(){for(let i=0;i<MAX;i++){this.b[i].on=false;this.m.setMatrixAt(i,new T.Matrix4().makeScale(0,0,0))}this.m.instanceMatrix.needsUpdate=true}
}
