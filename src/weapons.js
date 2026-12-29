/* Guns, rockets, bombs, crates and flares. Every round is simulated, with drop, and checked along its whole path. */
import * as T from 'three';
import {V3,clamp,rnd,jit,ease,lerp} from './util.js';
import {GUNS} from './config.js';
import {leadPoint} from './flight.js';
import {floorAt,ground} from './terrain.js';
import {GLASS} from './post.js';
const MAX=1100,a=new V3(),b=new V3(),d3=new V3(),lead=new V3(),Z=new V3(0,0,1),NONE=new T.Matrix4().makeScale(0,0,0);
export class Guns{
  constructor(scene,fx,sound){
    this.fx=fx;this.sound=sound;this.b=[...Array(MAX)].map(()=>({on:false,p:new V3(),o:new V3(),v:new V3()}));this.i=0;this.ord=[];this.scene=scene;
    const g=new T.CylinderGeometry(.045,.012,1,5,1);g.rotateX(Math.PI/2);this.m=new T.InstancedMesh(g,new T.MeshBasicMaterial({blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false}),MAX);this.m.frustumCulled=false;this.m.renderOrder=6;this.m.layers.set(GLASS);scene.add(this.m);
    this.o=new T.Object3D();this.c=[new T.Color(3.4,5,7.5),new T.Color(8,4.2,1.4),new T.Color(8,6.5,3)];for(let i=0;i<MAX;i++){this.m.setMatrixAt(i,NONE);this.m.setColorAt(i,this.c[0])}
    // shapes for things that fall or fly
    const met=(c,m=.4)=>new T.MeshStandardMaterial({color:c,roughness:.5,metalness:m}),R=new T.Group(),add=(o,g,mt,x=0,y=0,z=0)=>{const q=new T.Mesh(g,mt);q.position.set(x,y,z);q.castShadow=true;o.add(q);return q},cy=(r,s,h,n=10)=>new T.CylinderGeometry(r,s,h,n).rotateX(Math.PI/2);
    add(R,cy(.09,.09,1.5),met('#5b6257'));add(R,new T.ConeGeometry(.09,.35,10).rotateX(-Math.PI/2),met('#a03a24'),0,0,-.92);for(const k of[0,1])add(R,new T.BoxGeometry(k?.5:.02,k?.02:.5,.3),met('#33372f'),0,0,.62);
    const B=new T.Group();add(B,new T.SphereGeometry(.28,14,10).scale(1,1,2.6),met('#3d4438'));for(const k of[0,1])add(B,new T.BoxGeometry(k?.7:.03,k?.03:.7,.4),met('#3d4438'),0,0,.8);
    const C=new T.Group();add(C,new T.BoxGeometry(1.7,1.4,1.7),met('#a07a44',0));for(const y of[-.4,.4])add(C,new T.BoxGeometry(1.76,.14,1.76),met('#5d4425',0),0,y,0);const ch=add(C,new T.SphereGeometry(3.2,20,8,0,6.283,0,1.25),new T.MeshStandardMaterial({color:'#e9e2cf',roughness:.9,side:T.DoubleSide}),0,4.6,0);ch.name='chute';for(let i=0;i<8;i++){const q=i/8*6.283,l=add(C,new T.CylinderGeometry(.015,.015,5.4,3),met('#ddd',0),Math.cos(q)*1.5,3.2,Math.sin(q)*1.5);l.rotation.set(Math.sin(q)*.58,0,-Math.cos(q)*.58);l.name='chute'}
    this.shape={rocket:R,homing:R,bomb:B,crate:C}}
  add(p,v,owner,real,kind,life=GUNS.life,dmg=0){const k=this.i=(this.i+1)%MAX,q=this.b[k];q.on=true;q.p.copy(p);q.o.copy(p);q.v.copy(v);q.t=life;q.owner=owner;q.real=real;q.kind=kind;q.dmg=dmg;q.near=false;this.m.setColorAt(k,this.c[owner?owner.team:2]);this.m.instanceColor.needsUpdate=true}
  /** Fires while the trigger is held. e is the plane's current target, for a little help with aiming. */
  fire(p,e,dt,assist=1){
    const g=p.spec.gun;p.cool-=dt;p.flash-=dt;if(p.jam>0)p.jam-=dt;if(!p.inp.fire||p.cool>0||p.dead||p.grounded||p.hold||p.jam>0||(!p.remote&&p.ammo<1&&p.shells<1))return;
    p.cool+=1/GUNS.rate;if(p.cool<0)p.cool=0;p.shot++;p.flash=.05;p.heat+=(GUNS.heatUp+GUNS.heatDown)/GUNS.rate;if(p.heat>=1){p.jam=2.2;p.heat=1}
    const d=a.copy(p.f);if(e&&!e.dead&&!e.gone&&p.pos.distanceTo(e.pos)<GUNS.assistRange){leadPoint(p,e,lead).sub(p.pos).normalize();if(lead.angleTo(d)<GUNS.assistAngle)d.lerp(lead,GUNS.assist*assist).normalize()}
    const go=(s,off,kind,dmg)=>{const from=new V3().copy(p.pos).addScaledVector(p.r,s*off).addScaledVector(p.u,-.2).addScaledVector(p.f,3.2);b.copy(d).multiplyScalar(320).addScaledVector(p.r,-s*off).normalize().add(jit(GUNS.spread*(1+p.heat*2))).normalize().multiplyScalar(GUNS.speed).add(p.vel);this.add(from,b,p,!p.remote,kind,GUNS.life,dmg)};
    if(g.mg.length&&(p.ammo>=1||p.remote)){for(const o of g.mg)for(const s of[1,-1])go(s,o,0,g.mgDmg);p.ammo=Math.max(0,p.ammo-g.mg.length*2)}
    if(g.can.length&&(p.shells>=1||p.remote)&&p.shot%g.every===0){const alt=p.shot%(g.every*2)?1:-1;for(const o of g.can){if(g.can.length>1){go(alt,o,1,g.canDmg);go(-alt,o,1,g.canDmg);p.shells-=2}else{go(alt,o,1,g.canDmg);p.shells--}}p.shells=Math.max(0,p.shells);p.shell=1}else p.shell=0;
    p.shake=Math.max(p.shake,g.can.length>1?.24:.16);this.sound.gun(p)}
  /** Rockets, homing rockets, bombs and supply crates. */
  drop(type,p,o={}){
    const m=this.shape[type].clone(),v=new V3().copy(p.vel),q={type,m,p:new V3().copy(p.pos).addScaledVector(p.u,-1.2).addScaledVector(p.r,o.side?o.side*2.6:0),v,o:new V3(),t:0,owner:p,target:o.target||null,dmg:o.dmg||60,r:o.r||13,spin:o.turn||1.5,done:o.done,dir:new V3().copy(p.f)};
    if(type==='rocket')v.addScaledVector(p.f,60);if(o.pos)q.p.copy(o.pos);if(o.dir){q.dir.copy(o.dir);v.copy(o.dir).multiplyScalar(o.speed||120)}m.position.copy(q.p);m.scale.setScalar(type==='crate'?1.2:1.5);m.traverse(k=>{if(k.name==='chute')k.visible=false});this.scene.add(m);this.ord.push(q);
    if(type==='rocket'||type==='homing')this.sound.whoosh(q.p,1.2);else this.sound.click(q.p);return q}
  flare(p){for(let k=0;k<4;k++)this.ord.push({type:'flare',p:new V3().copy(p.pos).addScaledVector(p.f,-4),v:new V3().copy(p.vel).multiplyScalar(.55).addScaledVector(p.r,(k-1.5)*9).add(new V3(0,rnd(2,-6),0)),o:new V3(),t:0,owner:p,life:rnd(3.4,2.4)});this.sound.whoosh(p.pos,.8)}
  blast(q,pos,g){ // explosion damage to planes and targets nearby
    for(const e of g.planes)if(!e.dead&&!e.gone&&!e.remote&&e.team!==(q.owner&&q.owner.team)){const L=e.pos.distanceTo(pos);if(L<q.r)g.damage(e,q.dmg*(1-L/q.r*.6),q.owner)}
    for(const t of g.targets)if(!t.dead&&!t.ghost&&t.team!==(q.owner&&q.owner.team)){const L=t.dist(pos);if(L<q.r)g.strike(t,q.dmg*(1-L/q.r*.6),q.owner,pos)}}
  stepOrd(dt,g){
    for(const q of this.ord){q.t+=dt;q.o.copy(q.p);const T_=q.type;let end=false;
      if(T_==='flare'){q.v.y-=6*dt;q.v.multiplyScalar(Math.exp(-dt*.9));q.p.addScaledVector(q.v,dt);this.fx.puff(q.p,jit(1),{size:1,grow:.5,life:.16,color:[9,5,2.4],glow:1,alpha:1});if(Math.random()<.5)this.fx.puff(q.p,jit(1),{size:.5,grow:4,life:1.6,color:[.7,.7,.72],alpha:.5});if(q.t>q.life)q.gone=true;continue}
      if(T_==='rocket'){if(q.t<1.6)q.v.addScaledVector(q.dir,190*dt);q.v.y-=5*dt;if(q.t<1.7){this.fx.puff(q.p,b.copy(q.v).multiplyScalar(.3),{size:.55,grow:.5,life:.12,color:[8,4,1.4],glow:1,alpha:1});this.fx.puff(q.p,jit(1.5),{size:.4,grow:5,life:1.7,color:[.62,.61,.6],alpha:.5})}if(q.t>6)end=true}
      else if(T_==='homing'){let tg=q.target;for(const f of this.ord)if(f.type==='flare'&&f.owner===tg&&f.p.distanceTo(q.p)<420&&b.copy(f.p).sub(q.p).normalize().dot(q.dir)>.6)tg=f;const tp=tg&&(tg.pos||tg.p);
        if(tp&&!(tg.dead)){lead.copy(tp).addScaledVector(tg.vel||tg.v,Math.min(tp.distanceTo(q.p)/300,1.2)).sub(q.p).normalize();const an=q.dir.angleTo(lead),k=Math.min(q.spin*dt/Math.max(an,1e-4),1);q.dir.lerp(lead,k).normalize();if(tg!==q.target&&tp.distanceTo(q.p)<14)end=true}
        const sp=Math.min(300,130+q.t*90);q.v.copy(q.dir).multiplyScalar(sp);this.fx.puff(q.p,b.copy(q.v).multiplyScalar(.3),{size:.7,grow:.5,life:.12,color:[8,4,1.4],glow:1,alpha:1});this.fx.puff(q.p,jit(1),{size:.45,grow:5.5,life:2.6,color:[.75,.74,.73],alpha:.55});if(q.t>(q.life||11))end=true;
        if(q.target&&q.target.pos&&!q.target.dead&&q.target.pos.distanceTo(q.p)<7)end=true}
      else{q.v.y-=9.8*dt;if(T_==='crate'){const open=q.t>.7;if(open){q.v.x*=Math.exp(-dt*1.1);q.v.z*=Math.exp(-dt*1.1);q.v.y=lerp(q.v.y,-9,ease(2.2,dt));if(!q.op){q.op=1;q.m.traverse(k=>{if(k.name==='chute')k.visible=true})}}}}
      q.p.addScaledVector(q.v,dt);
      if(!end){ // direct hits along the path
        for(const e of g.planes)if(T_!=='crate'&&T_!=='homing'&&!e.dead&&!e.gone&&e.team!==q.owner.team&&e.pos.distanceTo(q.p)<8){end=true;break}
        if(!end)for(const t of g.targets)if(!t.dead&&!t.ghost&&t.team!==q.owner.team&&t.hit(q.o,q.p)>=0){end=true;break}}
      const gy=ground(q.p.x,q.p.z),wet=gy<0;if(q.p.y<=Math.max(gy,0)){q.p.y=Math.max(gy,0);end=true}
      if(end){q.gone=true;if(T_==='crate'){(wet?this.fx.splash(q.p,.8):this.fx.dust(q.p,1.6));this.sound.thud(q.p,.8)}else{if(wet&&q.p.y<1)this.fx.splash(q.p,T_==='bomb'?2.6:1.6);this.fx.explode(q.p,T_==='bomb'?1.5:.7);this.blast(q,q.p,g)}q.done&&q.done(q.p,q)}
      else{q.m.position.copy(q.p);if(T_!=='crate')q.m.quaternion.setFromUnitVectors(d3.set(0,0,-1),b.copy(T_==='homing'?q.dir:q.v).normalize())}}
    this.ord=this.ord.filter(q=>{if(!q.gone)return true;if(q.m)this.scene.remove(q.m);return false})}
  step(dt,g){
    this.stepOrd(dt,g);const ears=g.views;
    for(let i=0;i<MAX;i++){const q=this.b[i];if(!q.on)continue;q.o.copy(q.p);q.v.y-=9.8*dt;q.p.addScaledVector(q.v,dt);q.t-=dt;
      if(q.t<=0)q.on=false;
      else if(q.p.y<floorAt(q.p.x,q.p.z)){q.on=false;const wet=ground(q.p.x,q.p.z)<0;q.p.y=floorAt(q.p.x,q.p.z);wet?this.fx.puff(q.p,new V3(0,9,0),{size:.7,grow:2.6,life:.6,color:[.85,.92,.95],alpha:.6,grav:14}):this.fx.dust(q.p,.7)}
      else{
        if(!q.real&&!q.near&&(!q.owner||q.owner.team!==(ears[0]&&ears[0].p.team)))for(const w of ears)if(w.p.pos.distanceToSquared(q.p)<500){q.near=true;this.sound.crack(q.p)}
        if(q.real){let best=2,hitE=null;const t0=q.owner?q.owner.team:q.team;
          for(const e of g.planes){if(e.dead||e.gone||e.team===t0||e===q.owner)continue;if(Math.abs(e.pos.x-q.p.x)>40||Math.abs(e.pos.z-q.p.z)>40)continue;a.copy(q.p).sub(q.o).addScaledVector(e.vel,-dt);b.copy(e.pos).sub(q.o);const k=clamp(b.dot(a)/Math.max(a.lengthSq(),1e-6)),R=e.spec.radius*(e.bot||e.remote?1:.8);if(b.addScaledVector(a,-k).length()<R&&k<best){best=k;hitE=e}else if(!q.near&&b.length()<22&&ears.some(w=>w.p===e)){q.near=true;this.sound.crack(q.p)}}
          let tg=null;for(const t of g.targets){if(t.dead||t.team===t0||t.ghost)continue;const k=t.hit(q.o,q.p);if(k>=0&&k<best){best=k;tg=t;hitE=null}}
          if(hitE){q.on=false;g.onHit(q.owner,hitE,q)}else if(tg){q.on=false;b.copy(q.o).lerp(q.p,best);this.fx.hit(b,q.kind);g.strike(tg,q.dmg,q.owner,b,q.kind)}}}
      const vis=q.on&&(q.kind||i%4<2);if(vis){this.o.position.copy(q.p).addScaledVector(q.v,-.006);this.o.lookAt(b.copy(q.p).add(q.v));const l=q.kind?2.4:1.5;this.o.scale.set(l,l,q.kind?15:10);this.o.updateMatrix();this.m.setMatrixAt(i,this.o.matrix)}else this.m.setMatrixAt(i,NONE)}
    this.m.instanceMatrix.needsUpdate=true}
  clear(){for(let i=0;i<MAX;i++){this.b[i].on=false;this.m.setMatrixAt(i,NONE)}this.m.instanceMatrix.needsUpdate=true;for(const q of this.ord)if(q.m)this.scene.remove(q.m);this.ord=[]}
}
