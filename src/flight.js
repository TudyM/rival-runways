/* Flight physics. Forces come from angle of attack, airspeed and air density, turning moments from the control
   surfaces, and a pilot layer turns "point there" or stick keys into elevator, aileron and rudder. */
import * as T from 'three';
import {V3,Q,clamp,lerp,smooth,wrap,ease,rnd,UP,TEAM} from './util.js';
import {RULES,GUNS} from './config.js';
import {PLANES} from './planes.js';
import {floorAt,ground,deckAt} from './terrain.js';
const G=9.81,a=new V3(),b=new V3(),c=new V3(),vb=new V3(),dq=new Q(),X=new V3(1,0,0);
let ids=0;
export class Plane{
  constructor(team,type='kestrel'){this.team=team;this.type=type;this.spec=PLANES[type];this.id=ids++;for(const k of['pos','vel','f','u','r'])this[k]=new V3();this.q=new Q();
    this.inp={roll:0,pitch:0,yaw:0,aim:null,thr:0,fire:false,boost:false,brake:false,special:false};this.deaths=0;this.dealt=0;this.auto=false;this.spawn(false)}
  spawn(running=true,x=0,deck=null){const s=TEAM[this.team].sign,P=this.spec,g=P.gun;
    Object.assign(this,{hp:100,dead:0,grounded:true,belly:false,V:0,thr:0,wp:0,wr:0,wy:0,e:0,a:0,r_:0,yaw:s>0?0:Math.PI,att:P.tailAtt,alpha:0,beta:0,g:1,stalled:0,black:0,
      engine:running?'on':'off',startT:0,rpm:running?P.idle:0,temp:running?70:22,fuel:1,flaps:1,flapPos:.4,gear:true,gearPos:1,parts:{engine:1,wings:1,tail:1,tank:1},bias:0,burning:0,hooked:0,
      ammo:g.rounds,shells:g.shells,heat:0,jam:0,cool:0,shot:0,flash:0,hurt:0,mark:0,flak:false,away:false,stop:0,atStart:true,smokeT:0,shake:0,lastBy:-99,by:null,how:'',jump:true,hold:false,V0:0});
    if(this.bot)Object.assign(this.bot,{t:rnd(9),brk:0,burst:0,side:1});
    if(deck){this.pos.set(deck.x,deck.y+P.gearY,deck.z+deck.hz-70);this.yaw=0}else this.pos.set(x,RULES.padY+P.gearY,s*(RULES.baseZ+RULES.startZ+Math.abs(x)*1.2));this.home0=this.pos.clone();this.yaw0=this.yaw;this.vel.set(0,0,0);this.attitude();this.axes()}
  /** Start in flight. */
  airStart(x,y,z,yaw,V=this.spec.jet?165:125){this.spawn(true);Object.assign(this,{grounded:false,atStart:false,thr:.9,rpm:this.spec.maxRpm*.95,temp:88,gear:false,gearPos:0,flaps:0,flapPos:0,yaw,att:.02,jump:true});this.pos.set(x,y,z);this.attitude();this.axes();this.vel.copy(this.f).multiplyScalar(V);this.V=V;return this}
  attitude(){this.q.setFromAxisAngle(UP,this.yaw).multiply(dq.setFromAxisAngle(X,this.att))}
  axes(){this.f.set(0,0,-1).applyQuaternion(this.q);this.u.set(0,1,0).applyQuaternion(this.q);this.r.set(1,0,0).applyQuaternion(this.q)}
  get home(){const d=deckAt(this.pos.x,this.pos.z);return!!d&&(d.id===this.team||d.any)}
  get servicing(){return this.grounded&&this.home&&this.V<1&&!this.burning&&(this.hp<100||this.ammo<this.spec.gun.rounds||this.shells<this.spec.gun.shells||this.specialLow||this.fuel<.99||Math.min(...Object.values(this.parts))<1)}
  get bank(){return Math.atan2(-this.r.y,this.u.y)} get pitch(){return Math.asin(clamp(this.f.y,-1,1))}
  get height(){return this.pos.y-floorAt(this.pos.x,this.pos.z)} get ias(){return this.V*Math.sqrt(density(this.pos.y)/1.225)}
  toggleEngine(){if(this.dead)return;if(this.engine==='off'){if(this.fuel>0&&this.parts.engine>.05){this.engine='start';this.startT=0}}else this.engine='off'}
  cycleFlaps(){this.flaps=(this.flaps+1)%3}
  toggleGear(){if(!this.grounded)this.gear=!this.gear}
}
export const density=y=>1.225*Math.exp(-Math.max(y,0)/9200);
const liftCurve=(P,al,flap,st)=>{const lin=P.clAlpha*al,ab=Math.abs(al);if(ab<=st)return lin+flap;const over=smooth(st,st+.16,ab);return lerp(P.clAlpha*st*Math.sign(al),Math.sign(al)*1.05*Math.sin(2*Math.min(ab,1.57))*.95,over)+flap*(1-over*.7)};

/* The pilot layer: decides elevator, aileron and rudder. */
function fly(p,qS,rho){
  const P=p.spec,W=P.mass*G,i=p.inp,V=Math.max(p.V,20),qr=rho/1.225*(V/100)**2,flap=p.clFlap,st=P.stall-.03*p.flapPos;
  let roll=0,yaw=0,n=1;const gamma=Math.asin(clamp(p.vel.y/V,-1,1));
  if(i.aim){
    const d=clamp(i.aim.dot(p.f),-1,1),ang=Math.acos(d);a.copy(i.aim).addScaledVector(p.f,-d);if(a.lengthSq()<1e-9)a.copy(p.u);a.normalize();
    const w=Math.min(ang*2.5,1.35)*lerp(.38,1,smooth(.008,.15,ang));const most=Math.min(P.maxG,qS*(P.clAlpha*st*.9+flap)/W);a.multiplyScalar(Math.min(w*V,G*Math.sqrt(Math.max(most*most-1,.25)))).addScaledVector(UP,G).addScaledVector(p.f,-p.f.y*G); // turning plus holding the nose up against gravity
    const ax=a.dot(p.r),ay=a.dot(p.u),push=ay<0&&ang<.4,err=Math.atan2(ax,push?Math.abs(ay)+4:ay),k=smooth(.6,6,Math.hypot(ax,ay));
    roll=clamp(err*2.3*k-p.wr*.30,-1,1);n=clamp(ay/G,-2.4,P.maxG);if(Math.abs(err)>1.2)n=Math.max(n,.4);
    b.copy(i.aim);yaw=clamp(b.dot(p.r)*5*smooth(.3,.12,ang)-p.wy*.35,-1,1);
    if(i.roll){roll=i.roll;n=clamp(ay/G,-1,P.maxG)}
  }else{
    const m=Math.hypot(p.r.y,p.u.y),bk=p.bank,loop=!i.roll&&Math.abs(i.pitch)>.25&&p.u.y<.3;
    roll=loop?clamp(-p.wr*.3,-1,1):clamp((wrap(i.roll*1.17-bk)*2.3-p.wr*.30)*smooth(.03,.3,m),-1,1);
    n=p.u.y>.15?Math.cos(gamma)/Math.max(Math.cos(bk),.36):p.u.y;n+=i.pitch>0?i.pitch*5.2:i.pitch*2.8;n=clamp(n,-2.4,P.maxG);yaw=clamp(-p.wy*.3,-1,1)}
  if(i.yaw)yaw=i.yaw;
  if(p.black>.75)n=clamp(n,-1,2.6);
  const al=clamp((n*W/Math.max(qS,1)-flap)/P.clAlpha,-.16,st*.9),ff=(n-Math.cos(gamma)*p.u.y)*G/V;
  const e=(P.pitchStiff*al+P.pitchDamp*(V/100)/Math.max(qr,.02)*ff)/P.elevator+1.7*(al-p.alpha)-.3*(p.wp-ff);
  const lag=p._dt?ease(16,p._dt):1;p.e+=(clamp(e,-1,1)-p.e)*lag;p.a+=(roll-p.a)*lag;p.r_+=(yaw-p.r_)*lag}

function systems(p,dt){
  const P=p.spec,i=p.inp,on=p.engine==='on';p.thr=clamp(p.thr+i.thr*.6*dt);p.boost=on&&i.boost&&p.thr>.9&&p.fuel>0;
  p.flapPos+=clamp([0,.4,1][p.flaps]-p.flapPos,-.3*dt,.3*dt);p.gearPos+=clamp((p.gear?1:0)-p.gearPos,-.38*dt,.38*dt);
  const fv=P.jet?1.2:1;if(p.V>105*fv&&p.flaps>0&&!p.grounded)p.flaps=p.V>125*fv?0:Math.min(p.flaps,1); // blown back by the airflow
  p.clFlap=p.flapPos<.4?lerp(0,P.clFlap[1],p.flapPos/.4):lerp(P.clFlap[1],P.clFlap[2],(p.flapPos-.4)/.6);p.cdFlap=p.flapPos<.4?lerp(0,P.cdFlap[1],p.flapPos/.4):lerp(P.cdFlap[1],P.cdFlap[2],(p.flapPos-.4)/.6);
  if(p.engine==='start'){p.startT+=dt;p.rpm=P.jet?Math.min(p.rpm+1500*dt,P.idle):lerp(p.rpm,190+90*Math.sin(p.startT*17),ease(6,dt));if(p.startT>(P.jet?2.4:1.7))p.engine='on'}
  const h=p.parts.engine;let rpm=on?(P.idle+p.thr*(P.maxRpm-P.idle))*(.55+.45*h)+(p.boost?P.maxRpm*.08:0):p.engine==='off'?Math.min(p.V*9,P.jet?1800:900):p.rpm;if(on&&h<.5)rpm*=1-.16*Math.max(0,Math.sin(p.pos.x*.13+p.pos.z*.17))*(1-h);
  if(p.engine!=='start')p.rpm+=(rpm-p.rpm)*ease(on?(P.jet?(rpm>p.rpm?.42:.8):3.2):.9,dt);
  if(on){p.fuel=Math.max(0,p.fuel-dt/P.fuelTime*(.22+.78*p.thr)*(p.boost?1.7:1));if(p.fuel<=0||h<=.03)p.engine='off'}
  if(p.parts.tank<1)p.fuel=Math.max(0,p.fuel-dt*(1-p.parts.tank)*.006);
  const tt=on?58+40*p.thr+(p.boost?32:0)+(1-h)*26-clamp((p.V-60)*.07,-4,7):22;p.temp+=(tt-p.temp)*ease(.075,dt);if(p.temp>117&&on)p.parts.engine=Math.max(0,h-(p.temp-117)*.0042*dt);
  p.heat=Math.max(0,p.heat-GUNS.heatDown*dt);
  if(p.burning>0){p.hp-=4.2*dt;if(p.engine==='off')p.burning-=dt*(.16+Math.max(0,p.V-85)*.012);if(p.burning<=0)p.burning=0}}

export function step(p,dt,ev){
  const P=p.spec,W=P.mass*G;if(p.hold){hold(p,dt);return}
  p.hurt=Math.max(0,p.hurt-dt*2.5);p.mark=Math.max(0,p.mark-dt);p.shake=Math.max(0,p.shake-dt*3);p._dt=dt;
  if(p.auto)autoSystems(p);systems(p,dt);
  const i=p.inp,rho=density(p.pos.y),h=p.parts,on=p.engine==='on';
  const spool=P.jet&&on?clamp((p.rpm-P.idle*.8)/(P.maxRpm-P.idle*.8),0,1.15)**1.5*P.jet*(.25+.75*h.engine)*(p.boost?P.boost:1)*(rho/1.225)**.75:0,pw=on&&!P.jet?P.power*(.04+.96*p.thr)*(.25+.75*h.engine)*(p.boost?P.boost:1)*(rho/1.225)**.8:0;
  const deck=deckAt(p.pos.x,p.pos.z);if(p.grounded){
    if(deck)p.floor=deck.y;const REST=p.floor+P.gearY,BELLY=p.floor+.86*P.scale;const V=p.V,q=.5*rho*V*V*P.wing,pull=i.aim?clamp((i.aim.y-.035)*7):Math.max(i.pitch,0),tail=lerp(P.tailAtt,.035,smooth(12,30,V))*(p.belly?0:1);
    const att=p.belly?0:Math.max(tail,pull*.215*smooth(20,34,V));p.att+=(att-p.att)*ease(3.2,dt);
    const cl=liftCurve(P,p.att+.015,p.clFlap,P.stall),L=q*cl,N=Math.max(0,W-L),T_=P.jet?spool:pw?Math.min(P.staticThrust*(pw/P.power),pw/Math.max(V,1)):0;
    if(deck&&deck.wires&&!p.belly&&V>4&&!p.hooked&&!p.atStart&&p.thr<.6){const lz=p.pos.z-deck.z;for(let k=0;k<deck.wires.length;k++)if(Math.abs(lz-deck.wires[k])<V*dt+.6&&Math.abs(p.pos.x-deck.x)<11){p.hooked=k+1;ev.wire&&ev.wire(p,k+1)}}
    const mu=p.hooked?(V>1?2.6:.8):p.belly?.42:i.brake||(p.thr<.03&&V<45)?.34:Math.abs(p.pos.x)<21||(deck&&deck.wires)?.022:.05,D=q*(P.cd0+P.cdGear+p.cdFlap+.05*cl*cl);
    p.V=Math.max(0,V+(T_-D)/P.mass*dt-(V>0||T_>mu*N?mu*N/P.mass*dt:0));if(p.V<.25&&T_<mu*N)p.V=0;
    const want=i.aim?clamp(wrap(Math.atan2(i.aim.x,-i.aim.z)-Math.atan2(p.f.x,-p.f.z))*1.6,-1,1):i.roll;const st=clamp(want+i.yaw*.7,-1,1);
    p.yaw-=st*.62*clamp(p.V/5)*clamp(1.25-p.V/62,.1,1)*(p.belly?0:1)*dt;p.attitude();p.axes();p.vel.set(p.f.x,0,p.f.z).normalize().multiplyScalar(p.V);p.pos.addScaledVector(p.vel,dt);p.pos.y=p.belly?BELLY:REST;
    p.g=1;p.alpha=p.att;p.beta=0;p.stalled=0;p.black=Math.max(0,p.black-dt*.5);p.wp=p.wr=p.wy=0;p.e=pull;p.a=st*.4;p.r_=st;if(p.V>5)p.atStart=false;
    if(!p.belly&&L>W*1.01&&V>30&&!p.hooked){p.grounded=false;p.vel.y=.5}
    else if(!deck&&ground(p.pos.x,p.pos.z)<p.pos.y-6){p.grounded=false}
    else if(!deck&&p.V>14&&Math.abs(ground(p.pos.x,p.pos.z)-p.floor)>3.5)return ev.crash(p);
    if(p.home&&p.V<1){
      if(p.servicing&&p.atStart){p.hp=Math.min(100,p.hp+RULES.repair*dt);p.ammo=Math.min(P.gun.rounds,p.ammo+RULES.rearm*dt);p.shells=Math.min(P.gun.shells,p.shells+RULES.rearm*.3*dt);if(ev.serviced)ev.serviced(p,dt);p.fuel=Math.min(1,p.fuel+dt/RULES.refuel);for(const k in h)h[k]=Math.min(1,h[k]+dt*.17);p.bias*=1-dt}
      if(!p.atStart&&p.thr<.05){p.stop+=dt;if(p.stop>RULES.towDelay&&!(deck&&deck.wires)){const k={hp:p.hp,ammo:p.ammo,shells:p.shells,fuel:p.fuel,parts:p.parts,bias:p.bias,engine:p.engine==='on'?'on':'off',rpm:p.rpm,temp:p.temp};p.spawn(true,p.lane||0);Object.assign(p,k);ev.towed(p)}}else p.stop=0}
    if(ev.solid(p))ev.crash(p);return}
  // air data in the plane's own axes
  const V=p.V=Math.max(p.vel.length(),1);p.axes();vb.copy(p.vel).applyQuaternion(dq.copy(p.q).invert());
  p.alpha=Math.atan2(-vb.y,-vb.z);p.beta=Math.asin(clamp(vb.x/V,-1,1));const qS=.5*rho*V*V*P.wing,qr=rho/1.225*(V/100)**2,vr=V/100*rho/1.225,st=P.stall-.03*p.flapPos;
  p.stalled+=(smooth(st-.005,st+.05,Math.abs(p.alpha))-p.stalled)*ease(9,dt);fly(p,qS,rho);
  // forces
  const REST=(deck?deck.y:-99)+P.gearY,BELLY=(deck?deck.y:-99)+.86*P.scale,over=p.pos.y-(p.gearPos>.9?REST:BELLY),ge=deck?1+.16*smooth(9,1,over):1; // ground effect
  const cl=liftCurve(P,p.alpha,p.clFlap,st)*(.72+.28*h.wings)*ge,cd=P.cd0+P.cdGear*p.gearPos+p.cdFlap+cl*cl/(Math.PI*.82*P.aspect)/(ge*ge)+p.stalled*1.1*Math.sin(p.alpha)**2+.55*p.beta**2+(1-h.wings)*.018+(on||P.jet?0:.012)+(P.jet&&V>205?((V-205)/60)**2*.03:0);
  a.copy(p.vel).divideScalar(V);b.copy(p.u).addScaledVector(a,-p.u.dot(a)).normalize();
  const T_=P.jet?spool:pw?Math.min(P.staticThrust*(pw/P.power),pw*.84/V):0;
  c.copy(b).multiplyScalar(qS*cl).addScaledVector(a,-qS*cd).addScaledVector(p.r,-qS*.95*p.beta).addScaledVector(p.f,T_);
  p.g+=(c.dot(p.u)/W-p.g)*ease(12,dt);p.vel.addScaledVector(c,dt/P.mass);p.vel.y-=G*dt;
  // moments
  const stiff=1/(1+(V/P.stiffV)**4),lose=1-.75*p.stalled,wob=p.stalled*(Math.sin(p.pos.x*.21+p.pos.y*.33)*3.2+p.beta*14+p.wy*3);
  p.wp+=(qr*(P.elevator*p.e*stiff*(.35+.65*h.tail)-P.pitchStiff*p.alpha)-P.pitchDamp*vr*p.wp)*dt;
  p.wr+=(qr*(P.aileron*p.a*stiff*lose*(.45+.55*h.wings)-2.4*p.beta+p.bias*(1-h.wings)*3.2)+wob-P.rollDamp*vr*p.wr)*dt;
  p.wy+=(qr*(P.rudder*p.r_*(.35+.65*h.tail)+P.yawStiff*p.beta)-P.yawDamp*vr*p.wy)*dt;
  const w=Math.hypot(p.wp,p.wr,p.wy);if(w>1e-6)p.q.multiply(dq.setFromAxisAngle(a.set(p.wp/w,-p.wy/w,-p.wr/w),w*dt)).normalize();p.axes();
  if(p.pos.y>RULES.ceiling)p.vel.y-=(p.pos.y-RULES.ceiling)*.05*dt;
  p.pos.addScaledVector(p.vel,dt);p.V=p.vel.length();p.shake=Math.max(p.shake,p.stalled*.8,smooth(5,8,Math.abs(p.g))*.4,smooth(P.vne-35,P.vne-6,p.V));if(p.V>P.vne)ev.hurt(p,(p.V-P.vne)*.9*dt);
  p.black=p.g>5.3?Math.min(1.1,p.black+(p.g-5.3)*.17*dt):p.g<-1.8?Math.max(-1,p.black-dt*.4):p.black-Math.sign(p.black)*Math.min(Math.abs(p.black),dt*.33);
  p.away=Math.max(Math.abs(p.pos.x),Math.abs(p.pos.z))>RULES.edge;
  // touching down
  const low=p.gearPos>.9?REST:BELLY;
  if(deck&&p.pos.y<=low&&p.pos.y>low-6){const vy=p.vel.y,ok=p.u.y>.86&&p.f.y>-.22&&Math.abs(p.beta)<.35;
    if(ok&&vy>-10.5){p.grounded=true;p.floor=deck.y;p.hooked=0;p.belly=p.gearPos<=.9;p.atStart=false;p.stop=0;p.yaw=Math.atan2(-p.f.x,-p.f.z);p.att=Math.max(p.pitch,0);p.V=Math.hypot(p.vel.x,p.vel.z);p.pos.y=low;ev.touch(p,vy);if(p.belly){ev.hurt(p,34);p.engine='off'}else if(vy<-5)ev.hurt(p,(-vy-5)*9)}
    else return ev.crash(p)}
  else if((!deck||p.pos.y<low-6)&&p.pos.y<floorAt(p.pos.x,p.pos.z)+1.2||ev.solid(p))ev.crash(p)}

/** Parked in mid-air until the starting signal. */
function hold(p,dt){p.V0=p.V0||p.vel.length();p.V=p.V0;p.rpm+=(p.spec.maxRpm-p.rpm)*ease(2,dt);p.thr=1;p.mark=p.hurt=0;p.e=p.a=p.r_=0}
/** Runs engine, gear and flaps for the bot and for touch screens. */
export function autoSystems(p){
  if(p.engine==='off'&&!p.burning&&p.fuel>0&&(p.grounded?p.atStart:true))p.toggleEngine();if(p.burning>0&&p.engine==='on'&&p.pos.y>400)p.engine='off';
  if(p.grounded){p.flaps=1;return}const near=Math.hypot(p.pos.x,p.pos.z-TEAM[p.team].sign*RULES.baseZ)<2300&&p.thr<.45&&p.height<260;p.gear=near||(p.V<62&&p.height<14);p.flaps=near?(p.V<78?2:1):p.V<66?1:0}

/** Where to point the nose so shots meet the target: allows for both planes' speed and for bullet drop. */
export function leadPoint(p,e,out){let t=p.pos.distanceTo(e.pos)/GUNS.speed;for(let k=0;k<2;k++){out.copy(e.pos).addScaledVector(e.vel,t).addScaledVector(p.vel,-t);if(e.acc)out.addScaledVector(e.acc,.42*t*t);out.y+=4.9*t*t;t=out.distanceTo(p.pos)/GUNS.speed}return out}

/** The computer pilot. It flies the same plane with the same controls. o: {foe, seen, level, goal, centre, spread} */
export function think(p,dt,o){
  const B=p.bot,i=p.inp,lv=o.level,e=o.foe;B.t+=dt;B.brk-=dt;B.burst-=dt;if(e&&o.seen){B.saw=B.t;B.last=B.last||new V3();B.last.copy(e.pos)}i.aim=B.aim||(B.aim=p.f.clone());i.fire=false;i.boost=false;i.special=false;i.thr=1;
  if(p.grounded){i.aim.set(-Math.sin(p.yaw),p.V>42?.15:0,-Math.cos(p.yaw)).normalize();return}
  const go=c,busy=e&&!e.dead&&!e.gone&&!e.grounded&&B.t-(B.saw??-99)<4&&!(o.avoid&&Math.hypot(e.pos.x,e.pos.z-TEAM[1-p.team].sign*RULES.baseZ)<RULES.flakRange+150);let hunt=false,off=9;const dist=e?p.pos.distanceTo(e.pos):1e9;
  if(o.goal&&!(busy&&dist<(o.temper??900))){go.copy(o.goal).sub(p.pos)}
  else if(!busy){const C=o.centre||{x:0,y:750,z:TEAM[p.team].sign*600},R=o.spread||1100;go.set(C.x+Math.cos(B.t*.09)*R,C.y,C.z+Math.sin(B.t*.09)*R*.8).sub(p.pos)}
  else if(B.ext>0){B.ext-=dt;go.copy(p.f).setY(0).normalize();go.y=B.up;if(dist>1500)B.ext=0} // fly out of a stalemate, then come back with speed
  else if(B.brk>0)go.copy(p.f).addScaledVector(b.set(p.f.z,0,-p.f.x),B.side*1.5).addScaledVector(UP,.35+.4*Math.sin(B.t*2));
  else{leadPoint(p,e,go).sub(p.pos);hunt=true;const cl=b.copy(p.vel).sub(e.vel).dot(a.copy(e.pos).sub(p.pos).normalize());if(!o.ram&&dist<Math.max(130,cl*1.5)){B.brk=rnd(2.6,1.6);B.side=rnd()<.5?-1:1}}
  if(o.chased&&!(B.brk>0)){const q=o.chased;if(a.copy(p.pos).sub(q.pos).normalize().dot(q.f)>.96&&p.pos.distanceTo(q.pos)<550&&b.copy(q.pos).sub(p.pos).normalize().dot(p.f)<0&&rnd()<dt*1.1*lv.skill){B.brk=rnd(3,1.5);B.side=rnd()<.5?-1:1}}
  if(o.apart)for(const q of o.apart)if(q!==p&&!q.dead){const L=b.copy(p.pos).sub(q.pos).length();if(L<70)go.normalize().addScaledVector(b,(70-L)/70/L*1.4)}
  go.normalize();off=go.angleTo(p.f);if(hunt&&off>.9&&dist<900){B.st=(B.st||0)+dt;if(B.st>B.lim){B.st=0;B.lim=rnd(11,5);B.ext=rnd(6,3.5);B.up=rnd(.3,-.1)}}else B.st=Math.max(0,(B.st||0)-dt*2);if(!B.lim)B.lim=rnd(9,4);if(lv.skill<1&&hunt)go.addScaledVector(p.r,Math.sin(B.t*1.3)*lv.aim*1.6).addScaledVector(p.u,Math.cos(B.t*1.7)*lv.aim*1.6);
  if(p.V<58)go.y=Math.min(go.y,-.12);
  const cl=o.low??75;for(const t of[1.2,2.4,3.8,5.4]){a.copy(p.pos).addScaledVector(p.vel,t);if(a.y<floorAt(a.x,a.z)+cl){go.set(p.f.x,0,p.f.z).normalize();go.y=t<3?1:.45;hunt=false;break}}
  // a good shot leads the movement of the mark itself, not just where it is now
  go.normalize();B.gp=B.gp||go.clone();B.gr=B.gr||new V3();if(dt>0){a.copy(go).sub(B.gp).divideScalar(dt);if(a.length()>1.5)a.set(0,0,0);B.gr.lerp(a,ease(5,dt));B.gp.copy(go)}if(hunt&&off<.5)go.addScaledVector(B.gr,.05+.22*lv.skill).normalize();
  i.aim.lerp(go,ease(3+lv.skill*6,dt)).normalize();
  if(hunt&&off<(dist<320?.075:.05)&&dist<lv.range&&!o.peace){if(B.burst<-.5)B.burst=.5+lv.skill*.6;i.fire=B.burst>0}
  if(o.pace&&p.V>o.pace)i.thr=p.thr>.35?-1:0;else if(hunt&&dist<280&&off<.6&&p.V>e.V+8)i.thr=p.thr>.5?-1:0;else i.boost=(p.V<95||o.rush)&&p.temp<108&&lv.skill>.7}
