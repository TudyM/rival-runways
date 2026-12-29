/* Every game mode. A mode sets the scene in start(), runs its rules in step(), and tells the display what to show.
   g is the game: planes, targets, sounds, messages and helpers from main.js. */
import * as T from 'three';
import {V3,clamp,lerp,smooth,wrap,seeded,rnd,jit,TEAM,UP} from './util.js';
import {RULES,BOTS} from './config.js';
import {PLANES,ORDER} from './planes.js';
import {floorAt,ground} from './terrain.js';
import {Target,makeGate,makeBalloon,makeShip,makeCarrier,makeZone,makeCrown,makeMark} from './things.js';
import {makeModel,poseModel} from './model.js';
const a=new V3(),b=new V3(),AMB='#ffc95c',PALE='#fff8ec',GOOD='#7ddc8a';
export const clock=t=>{t=Math.max(0,t);return`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`},lap=t=>`${Math.floor(t/60)}:${(t%60).toFixed(2).padStart(5,'0')}`;
const pts=n=>Math.round(n).toLocaleString('en-US');
class Mode{
  constructor(g){this.g=g;this.t=0;this.bases=false}
  start(){} step(dt){} place(p){p.spawn(!this.cold,p.lane||0)} status(){return null} prompt(){return''} marks(){return[]} scores(){return null}
  lost(p,how,by){} respawn(p){return true} bot(p){return{}} respawnTime=4; fight=true;
  you(){return this.g.views[0].p}
  finish(o){if(!this.over){this.over=true;this.g.finish(o)}}
}
const faceOff=(p,d=1900,y=900)=>{const s=TEAM[p.team].sign;p.airStart((p.lane||0)*1+s*40,y,s*d,s>0?0:Math.PI)};

/* ═════════ learning ═════════ */
class School extends Mode{
  cold=true;fight=false;
  start(){const g=this.g;this.i=0;this.gates=[[0,900,190],[250,-100,260],[-300,-900,330]].map(([x,z,y])=>{const q=makeGate(38);q.g.position.set(x,y,z);g.add(q.g);return q});this.gates.forEach(q=>q.state('idle'));this.n=0;
    this.bal=[[-500,-1700,420],[-250,-1950,470],[60,-1800,430]].map(([x,z,y],i)=>{const o=makeBalloon(i);o.position.set(x,y,z);g.add(o);o.visible=false;return g.addTarget(new Target({pos:o.position,spheres:[[0,0,0,7]],hp:4,ghost:true,obj:o,balloon:true}))});
    const k=(m,x,t)=>this.g.keyFor(m)||t;
    this.steps=[
      [()=>`Press ${k('engine')} to start the engine`,p=>p.engine==='on'],[()=>`Hold ${k('thrUp')} until the throttle is full`,p=>p.thr>.95],['Let it run. The tail lifts by itself',p=>p.V>40],[()=>`Now ${k('up')} and climb away gently`,p=>!p.grounded&&p.height>12],
      [()=>`Press ${k('gear')} to raise the landing gear`,p=>!p.gear],[()=>`Press ${k('flaps')} until the flaps are up`,p=>p.flaps===0],['Fly through the three glowing gates',()=>this.n>=3],
      ['Pop the three balloons. Aim at the yellow ring, short bursts',()=>this.bal.every(b=>b.dead)],[()=>`Hold ${k('boost')} at full throttle to feel the boost`,p=>p.boost&&(this.bo=(this.bo||0)+1/90)>1.5],
      ['Turn around and head for the Home marker',p=>Math.hypot(p.pos.x,p.pos.z-RULES.baseZ)<2300],[()=>`Throttle back with ${k('thrDn')} and press ${k('gear')} for the gear`,p=>p.gear&&p.thr<.6],[()=>`Press ${k('flaps')} twice for full flaps. Slow to about 200 km/h`,p=>p.flaps===2&&p.V<68],
      ['Line up with the runway. Sink slowly and touch down',p=>p.grounded&&p.home],[()=>`Hold ${k('brake')} and stop`,p=>p.grounded&&p.V<1.5]]}
  step(dt){const p=this.you(),s=this.steps[this.i];if(p.dead)return;const q=this.gates[this.n];if(this.i>=5)this.gates.forEach((k,j)=>k.state(j===this.n?'next':j<this.n?'gone':'after'));if(q&&this.i>=5&&p.pos.distanceTo(q.g.position)<40){this.n++;this.g.beep('gate',this.n)}
    if(this.i>=6)this.bal.forEach(b=>{b.ghost=false;if(!b.dead)b.obj.visible=true});if(s&&s[1](p)){this.i++;this.g.beep('step');if(this.i>=this.steps.length)this.finish({win:true,title:'You have your wings',value:1,lines:['You can take off, fight and land. The rest is practice.']})}}
  lost(){if(this.i>3)this.i=0,this.n=0} prompt(){const s=this.steps[this.i];return s?typeof s[0]==='function'?s[0]():s[0]:''} status(){return[`Lesson ${Math.min(this.i+1,this.steps.length)} of ${this.steps.length}`]}
  marks(){if(this.i===6&&this.gates[this.n])return[{pos:this.gates[this.n].g.position,label:'Gate',color:AMB}];if(this.i===7)return this.bal.filter(b=>!b.dead).map(b=>({pos:b.pos,label:'Balloon',color:AMB}));return[]}
}
class Carrier extends Mode{
  fight=false;respawnTime=2.5;
  start(){const g=this.g,c=this.c=makeCarrier();this.x=900;this.z=4700;c.g.position.set(this.x,0,this.z);g.add(c.g);this.d=g.deck({id:9,any:true,x:this.x,z:this.z,hx:c.W/2+.5,hz:c.L/2,y:c.Y,wires:c.wires});for(const[x,y,z,w,h,d]of c.solids)g.solid([this.x+x,y,this.z+z,w,h,d]);this.tries=[];this.round=0}
  place(p){p.airStart(this.x+rnd(160,-160),190,this.z+2500,0,p.spec.jet?88:76);p.gear=true;p.gearPos=1;p.flaps=2;p.flapPos=1;p.thr=.45;this.res=null;this.wait=0}
  step(dt){const p=this.you();if(p.dead)return;const off=p.pos.y-this.c.Y-p.spec.gearY,dz=p.pos.z-(this.z+76),want=dz*Math.tan(.0611)+1;this.err=dz>0?off-want:0;for(const s of[this.c.ball])s.position.y=this.c.Y+2.2+clamp(this.err*.05,-1.6,1.6);
    if(p.grounded&&p.hooked&&p.V<1&&!this.res){const w=p.hooked,c=Math.abs(p.pos.x-this.x),v=Math.abs(this.vy||0),s=Math.round(clamp([700,900,1000,800][w-1]-c*38-Math.max(0,v-2.6)*85,100,1000));this.res=[s,`Wire ${w}, ${c.toFixed(1)} m off centre, ${v.toFixed(1)} m/s sink`];this.next(s)}
    if(p.grounded&&!p.hooked&&p.V<1&&!this.res){this.res=[150,'Stopped without a wire'];this.next(150)}
    if(!p.grounded&&p.pos.z<this.z-900&&!this.res){this.res=[0,'Missed. Go around'];this.next(0)}
    if(this.wait>0){this.wait-=dt;if(this.wait<=0){if(this.tries.length>=3){const s=this.tries.reduce((x,y)=>x+y,0);this.finish({win:s>900,title:s>2400?'Deck ace':s>1500?'Safe hands':'Keep practising',value:s,lines:this.tries.map((q,i)=>`Landing ${i+1}: ${q} points`)})}else{this.place(p);this.g.reaim(p)}}}}
  next(s){this.tries.push(s);this.g.big(s?`${s} points`:'Bolter!',this.res[1]);this.g.beep(s>700?'win':s?'step':'bad');this.wait=3.4}
  touch(p,vy){this.vy=vy} lost(){if(!this.res){this.res=[0,'Lost the plane'];this.tries.push(0);if(this.tries.length>=3)this.wait=2.4}} respawn(){return this.tries.length<3}
  status(){return[`Landing ${Math.min(this.tries.length+1,3)} of 3`,`${pts(this.tries.reduce((x,y)=>x+y,0))} points`]}
  prompt(p){if(p.dead||p.grounded||this.res)return'';const e=this.err||0,d=p.pos.z-this.z,x=p.pos.x-this.x;if(!p.gear)return'Gear down!';if(p.V>74&&d<1500)return'Too fast. Throttle back';if(p.V<50&&!p.spec.jet)return'Too slow. Add throttle';if(d>250&&Math.abs(x)>8+d*.06)return x>0?'Come left':'Come right';if(d>60&&Math.abs(e)>3+d*.018)return e>0?'Too high':'Too low. Power!';return d>60?'On the path. Keep it there':'Cut the throttle!'}
  marks(p){return p.grounded||p.pos.z<this.z?[]:[{pos:a.set(this.x,this.c.Y+4,this.z+76).clone(),label:'Carrier',color:AMB}]}
}

/* ═════════ versus ═════════ */
class Dogfight extends Mode{
  constructor(g){super(g);this.bases=true} cold=true;limit=5;
  scores(){const[x,y]=this.g.planes;return[y.deaths,x.deaths]} bot(p){return{avoid:true}}
  step(){const s=this.scores();if(Math.max(...s)>=this.limit)this.finish({scores:s,settle:2.4})}
}
class Duel extends Dogfight{
  constructor(g){super(g);this.bases=false} cold=false;respawnTime=3;
  start(){this.go=3.2} place(p){faceOff(p,1750,1000);p.hold=this.go>0||this.next>0}
  step(dt){super.step(dt);const g=this.g;if(this.over)return;const n0=Math.ceil(this.go);if(this.go>0){this.go-=dt;if(Math.ceil(this.go)!==n0||this.go<=0){this.go>0?g.big(Math.ceil(this.go)):g.big('Fight!');g.beep(this.go>0?'tick':'go')}if(this.go<=0)for(const p of g.planes)p.hold=false}}
  lost(p){for(const q of this.g.planes)if(q!==p&&!q.remote)q.reset=2.9;this.go=5.2}
  status(){return this.go>0?null:['First to 5']}
}
const strait=z=>160*Math.sin(z/500);
export const COURSES={
  strait:{name:'Strait sprint',par:74,start:[0,4300,150,0],g:[[0,3500,120],[0,2700,75],[20,2000,60],[strait(1500),1500,50],[strait(1000),1000,42],[strait(500),500,42],[strait(0),0,42],[strait(-500),-500,42],[strait(-1000),-1000,50],[strait(-1500),-1500,65],[0,-2200,80],[60,-3000,120],[400,-3900,220],[1300,-4400,330],[2300,-4200,360]]},
  tour:{name:'Island tour',par:212,start:[1500,4300,320,.3],g:[[1200,3400,300],[1900,2300,190],[2900,2000,140],[4500,1900,170],[5000,900,230],[5500,-200,260],[5100,-1300,240],[4200,-1300,260],[3000,-1700,200],[1900,-1900,160],[900,-1500,130],[strait(-700),-700,90],[-200,200,90],[-700,1500,120],[-1800,1700,150],[-2800,1500,170],[-3900,1100,190],[-4600,200,260],[-4300,-900,220],[-3200,-1600,180],[-2000,-2000,150],[-700,-2100,110],[0,-1300,90],[strait(-300),-300,60],[60,900,70],[0,1900,90]]},
  ridge:{name:'Ridge runner',par:118,low:46,step:430,path:[[-300,2900],[-900,1950],[-1500,1250],[-2150,650],[-2900,250],[-3050,-450],[-2350,-800],[-1700,-300],[-1200,450],[-500,650],[200,250],[900,350],[1600,750],[2400,750],[2950,150],[2600,-600],[1800,-700],[1100,-300],[400,-900]]},
  corkscrew:{name:'Corkscrew',par:106,start:[0,3000,500,0],g:[[0,2200,500],[250,1500,640],[650,1000,820],[700,350,1000],[250,-150,1120],[-350,0,1000],[-450,600,820],[0,950,640],[500,700,460],[600,50,320],[150,-450,240],[-450,-350,330],[-500,300,520],[0,700,720],[450,250,900],[250,-600,820],[-100,-1400,560],[0,-2300,300]]}};
/* Courses that hug the ground: sample the route, keep clear of everything within reach of a wing, and limit how steep it gets. */
const low={};
function hug(c){const cv=new T.CatmullRomCurve3(c.path.map(([x,z])=>new V3(x,0,z)),false,'centripetal'),L=cv.getLength(),n=Math.round(L/15),P=cv.getSpacedPoints(n),d=L/n,S=.21*d,h=P.map(q=>{let m=0;for(const[i,k]of[[0,0],[28,0],[-28,0],[0,28],[0,-28]])m=Math.max(m,floorAt(q.x+i,q.z+k));return m+c.low});
  for(let i=1;i<=n;i++)h[i]=Math.max(h[i],h[i-1]-S);for(let i=n-1;i>=0;i--)h[i]=Math.max(h[i],h[i+1]-S);P.forEach((q,i)=>{let t=0,w=0;for(let k=-14;k<=14;k++){const g=15-Math.abs(k);t+=g*h[clamp(i+k,0,n)];w+=g}q.y=Math.max(t/w,h[i]-10)});const out=[],m=Math.round(c.step/d);for(let i=Math.round(700/d);i<=n;i+=m)out.push(P[i]);return{G:out,P,s:P[0]}}
export function gatesOf(id){const c=COURSES[id];let P;if(c.path){const k=low[id]||(low[id]=hug(c));P=k.G;c.start=[k.s.x,k.s.z,k.s.y+20,Math.atan2(P[0].x-k.s.x,-(P[0].z-k.s.z))]}else P=c.g.map(([x,z,y])=>new V3(x,Math.max(y,floorAt(x,z)+38),z));
  return P.map((p,i)=>{const q=i?P[i-1]:new V3(c.start[0],c.start[2],c.start[1]),r=P[i+1]||p.clone().multiplyScalar(2).sub(q);return{p,d:r.clone().sub(q).normalize(),r:c.low?26:i%5===4?22:27}})}
class Race extends Mode{
  fight=false;respawnTime=2;
  start(){const g=this.g,c=this.c=COURSES[g.variant]||COURSES.strait;this.G=gatesOf(g.variant in COURSES?g.variant:'strait');this.vis=this.G.map(q=>{const m=makeGate(q.r);m.g.position.copy(q.p);m.g.lookAt(a.copy(q.p).add(q.d));g.add(m.g);return m});this.r=new Map();this.go=3.6;this.rec=[];
    if(g.solo){const s=g.load('ghost-'+g.variant+'-'+this.you().type);if(s&&s.t){this.ghost=s;this.gm=makeModel(s.type,0);this.gm.g.traverse(o=>{if(o.isMesh){o.material=this.gmat||(this.gmat=new T.MeshBasicMaterial({color:new T.Color(.5,.9,1.4),transparent:true,opacity:.28,depthWrite:false}));o.castShadow=false;o.layers.set(3)}});g.add(this.gm.g)}}}
  st(p){let s=this.r.get(p);if(!s){s={i:0,t:0,pen:0,done:0};this.r.set(p,s)}return s}
  place(p){const s=this.st(p),c=this.c;if(s.i===0){const L=(this.g.planes.indexOf(p)-(this.g.planes.length-1)/2)*36,[x,z,y,w]=c.start,yaw=-w;p.airStart(x+Math.cos(yaw)*L,Math.max(y,floorAt(x,z)+90),z-Math.sin(yaw)*L,yaw,110)}
    else{const q=this.G[s.i-1],n=this.G[s.i]||q;a.copy(n.p).sub(q.p);p.airStart(q.p.x,q.p.y+25,q.p.z,Math.atan2(-a.x,-a.z),110);s.pen+=3}p.hold=this.go>0}
  step(dt){const g=this.g;if(this.go>0){const n=Math.ceil(this.go);this.go-=dt;if(Math.ceil(this.go)!==n){this.go>0?g.big(Math.ceil(this.go)):g.big('Go!');g.beep(this.go>0?'tick':'go');if(this.go<=0)for(const p of g.planes)p.hold=false}}
    else for(const p of g.planes){if(p.remote)continue;const s=this.st(p);if(s.done)continue;s.t+=dt;s.o=s.o||p.pos.clone();const q=this.G[s.i];if(q&&!p.dead){const d0=a.copy(s.o).sub(q.p).dot(q.d),d1=b.copy(p.pos).sub(q.p).dot(q.d);if(d0<0&&d1>=0){const k=d0/(d0-d1);a.copy(s.o).lerp(p.pos,k).sub(q.p);const L=a.length();if(L<q.r+3){s.i++;s.miss=0;if(!p.bot){g.beep('gate',s.i);p.shake=.3}}else if(L<420){s.i++;s.pen+=5;if(!p.bot){g.big('Missed','+5 seconds');g.beep('bad')}}}
        if(s.i>=this.G.length){s.done=s.t+s.pen;if(!p.bot)g.beep('win')}}s.o.copy(p.pos)}
    const me=this.you(),s=this.st(me);if(g.solo&&this.go<=0&&!s.done){if(this.rec.length<=s.t*10&&!me.dead)this.rec.push([...me.pos.toArray().map(Math.round),...me.q.toArray().map(v=>+v.toFixed(3))])}
    if(this.gm){const k=clamp(s.t*10,0,this.ghost.r.length-1.01),i=Math.floor(k),A=this.ghost.r[i],B=this.ghost.r[i+1];this.gm.g.visible=!!B&&this.go<=0;if(B){this.gm.g.position.fromArray(A).lerp(a.fromArray(B),k-i);this.gm.g.quaternion.fromArray(A,3).slerp(new T.Quaternion().fromArray(B,3),k-i);poseModel(this.gm,{a:0,e:0,r:0,flapPos:0,gearPos:0,rpm:2800},dt)}}
    this.vis.forEach((m,i)=>{const n=Math.min(...g.views.map(w=>this.st(w.p).i)),mx=Math.max(...g.views.map(w=>this.st(w.p).i));m.state(i<n?'gone':i===n||i===mx?'next':i<=mx+2?'after':'idle');m.tick(g.time)});
    const all=g.views.map(w=>this.st(w.p)),riv=g.planes.filter(p=>!g.views.some(w=>w.p===p)).map(p=>this.st(p));
    if(g.solo){if(s.done){const best=g.best();if(!best||s.done<best){g.save('ghost-'+g.variant+'-'+me.type,{t:s.done,type:me.type,r:this.rec})}this.finish({win:true,title:lap(s.done),value:s.done,lines:[s.pen?`Includes ${s.pen} penalty seconds`:'Clean run']})}}
    else{const A=[...all,...riv];if(A.every(q=>q.done)||(A.some(q=>q.done)&&(this.wait=(this.wait||0)+dt)>(all.every(q=>q.done)?1.5:25))){const T0=g.planes.map(p=>this.st(p).done||999);this.finish({scores:T0.map((t,i)=>t<T0[1-i]?1:0),title2:T0.map(t=>t<999?lap(t):'did not finish'),settle:1})}}}
  status(p){const s=this.st(p);return[s.done?lap(s.done):lap(s.t+s.pen),`Gate ${Math.min(s.i+1,this.G.length)} of ${this.G.length}`]}
  marks(p){const s=this.st(p),q=this.G[s.i];return q?[{pos:q.p,label:'Gate '+(s.i+1),color:AMB,near:60}]:[]}
  bot(p){const s=this.st(p),q=this.G[s.i],n=this.G[s.i+1];if(!q)return{centre:{x:0,y:700,z:0}};const d=p.pos.distanceTo(q.p);b.copy(q.p);if(d>90)b.addScaledVector(q.d,-Math.min(d*.35,170));if(n&&d<150)b.lerp(n.p,.25*(1-d/150));return{goal:this.goal=(this.goal||new V3()).copy(b),temper:0,low:12,peace:true,rush:true}}
  share(p){const s=this.st(p);return[s.i,+(s.t+s.pen).toFixed(2),+(s.done||0).toFixed(2)]} hear(p,d){const s=this.st(p);if(Array.isArray(d)){s.i=clamp(d[0]|0,0,this.G.length);s.t=+d[1]||0;s.pen=0;s.done=+d[2]||0}}
}
class Balloons extends Mode{
  fight=false;time=150;
  start(){const g=this.g,r=seeded(77);this.B=[];const spots=[[0,600],[-900,1500],[900,1400],[0,-700],[-1100,-1500],[1300,-1500],[-2600,900],[2900,1200],[-300,1900],[200,-2000]];for(let i=0;i<40;i++){const[sx,sz]=spots[i%10],x=sx+r(420,-420),z=sz+r(420,-420),gold=i%8===7,o=makeBalloon(gold?4:i%4),y=Math.max(floorAt(x,z)+45,r(560,110));o.position.set(x,y,z);o.rotation.y=r(6);const s=gold?.8:1;o.scale.setScalar(s);g.add(o);const t=g.addTarget(new Target({pos:o.position,spheres:[[0,-.4,0,7.4*s]],hp:3,obj:o,team:-1,gold,i,ph:r(6),y0:y,balloon:true}));this.B.push(t)}
    this.S=new Map();this.go=3.2;g.planes.forEach(p=>this.st(p))}
  st(p){let s=this.S.get(p);if(!s){s={n:0,pts:0,l:[],combo:0,last:-9};this.S.set(p,s)}return s}
  place(p){const s=TEAM[p.team].sign;p.airStart(0,420,s*2600,s>0?0:Math.PI,115);p.hold=this.go>0}
  popped(t,by){const s=this.st(by);s.combo=this.t-s.last<5?Math.min(s.combo+1,5):1;s.last=this.t;const v=(t.gold?50:10)*s.combo;s.pts+=v;s.n++;s.l.push(t.i);this.g.beep('pop',s.combo);if(this.g.views.some(w=>w.p===by))this.g.float(t.pos,`+${v}`+(s.combo>1?`  ×${s.combo}`:''),t.gold?AMB:PALE)}
  step(dt){const g=this.g;if(this.go>0){const n=Math.ceil(this.go);this.go-=dt;if(Math.ceil(this.go)!==n){this.go>0?g.big(Math.ceil(this.go)):g.big('Pop them all!');g.beep(this.go>0?'tick':'go')}if(this.go<=0)for(const p of g.planes)p.hold=false;return}
    for(const t of this.B)if(!t.dead){t.pos.y=t.y0+Math.sin(this.t*.4+t.ph)*7;t.pos.x+=Math.sin(this.t*.13+t.ph)*dt*2.4;for(const p of g.planes)if(!p.dead&&!p.remote&&p.pos.distanceTo(t.pos)<9*t.obj.scale.x){g.strike(t,99,p,t.pos);g.damage(p,6,null)}}
    const left=this.time-this.t+3.2;if(left<=0||this.B.every(t=>t.dead)){if(g.solo&&!g.rival){const s=this.st(this.you()),bonus=this.B.every(t=>t.dead)?Math.round(left*10):0;this.finish({win:true,title:`${pts(s.pts+bonus)} points`,value:s.pts+bonus,lines:[`${s.n} balloons popped`,bonus?`Time bonus ${bonus}`:'']})}else this.finish({scores:g.planes.map(p=>this.st(p).pts)})}}
  scores(){return this.g.planes.length>1?this.g.planes.map(p=>this.st(p).pts):null}
  status(p){const s=this.st(p);return[clock(this.time-Math.max(this.t-3.2,0)),`${pts(s.pts)} points, ${this.B.filter(t=>!t.dead).length} left`]}
  marks(p){return this.B.filter(t=>!t.dead).map(t=>[p.pos.distanceToSquared(t.pos),t]).sort((x,y)=>x[0]-y[0]).slice(0,3).map(([d,t],i)=>({pos:t.pos,label:i?'':t.gold?'Gold':'Balloon',color:t.gold?AMB:PALE,small:i>0,aim:d<800*800?t:null}))}
  bot(p){const B=p.bot;if(!B.b||B.b.dead||(B.bt=(B.bt||0)+1/90)>9){B.bt=0;let m=1e12;B.b=null;for(const t of this.B)if(!t.dead){a.copy(t.pos).sub(p.pos);const d=a.length(),an=a.normalize().angleTo(p.f),c=d+an*750+(d<1100*Math.sin(Math.min(an,1.57))+an*160?2600:0);if(c<m){m=c;B.b=t}}}const q=B.b;return q?{foe:q.asFoe||(q.asFoe=Object.assign(q,{f:new V3(0,1,0),grounded:false,gone:false})),sure:true,ram:true,low:40}:{}}
  share(p){const s=this.st(p);return[s.pts,s.n,s.l]} hear(p,d){if(!Array.isArray(d)||!Array.isArray(d[2]))return;const s=this.st(p);s.pts=+d[0]||0;s.n=d[1]|0;for(const i of d[2].slice(0,60)){const t=this.B[i|0];if(t&&!t.dead)this.g.pop(t)}}
}
class Islands extends Mode{
  constructor(g){super(g);this.bases=true} respawnTime=4;goalPts=250;
  start(){const g=this.g;this.Z=[['Anvil Rock',-3900,2300],['Gull Point',3700,2700],['The Narrows',0,0],['Lantern Isle',3900,-2300],['Broken Tooth',-3800,-2700]].map(([name,x,z],i)=>{const v=makeZone(560);v.g.position.set(x,floorAt(x,z)-(floorAt(x,z)?1:0),z);g.add(v.g);v.set('#cfd6d8',.5);return{name,x,z,y:floorAt(x,z),v,own:-1,c:0,i}});this.pt=[0,0]}
  place(p){const s=TEAM[p.team].sign;p.airStart((p.lane||0),260,s*3300,s>0?0:Math.PI,120)}
  inZone(p,z){return!p.dead&&!p.gone&&!p.grounded&&Math.hypot(p.pos.x-z.x,p.pos.z-z.z)<560&&p.pos.y<z.y+620}
  step(dt){const g=this.g,guest=g.online&&!g.host;for(const z of this.Z){z.v.tick(g.time);if(!guest){const n=[0,0];for(const p of g.planes)if(this.inZone(p,z))n[p.team]++;const w=n[0]-n[1];if(w){const o=z.own;z.c=clamp(z.c-Math.sign(w)*dt/7*Math.min(Math.abs(w),2),-1,1);z.c=clamp(z.c,-1,1);const s=z.c<=-1?0:z.c>=1?1:(z.own===0&&z.c>0)||(z.own===1&&z.c<0)?-1:z.own;if(s!==o){z.own=s;this.flip(z)}}else if(!n[0]&&!n[1]&&z.own<0)z.c*=1-dt*.2;if(z.own>=0)this.pt[z.own]+=dt*.42}
      const c=z.c<-.02?0:z.c>.02?1:-1;z.v.set(c<0?'#cfd6d8':z.own===c?TEAM[c].hex:c?'#d98d80':'#86aee0',Math.abs(z.c))}
    if(Math.max(...this.pt)>=this.goalPts)this.finish({scores:this.pt.map(Math.floor)})}
  flip(z){this.g.beep(z.own<0?'tick':'step');if(z.own>=0)this.g.say(`${TEAM[z.own].name} holds ${z.name}`)}
  scores(){return this.pt.map(Math.floor)} status(p){const z=this.Z.find(z=>this.inZone(p,z));return z?[z.own===p.team?`${z.name} is yours`:`Capturing ${z.name}`,'']:[`First to ${this.goalPts}`,`You hold ${this.Z.filter(z=>z.own===p.team).length} of 5`]}
  marks(p){return this.Z.map(z=>({pos:a.set(z.x,z.y+90,z.z).clone(),label:z.name,color:z.own<0?PALE:TEAM[z.own].hex,small:Math.hypot(p.pos.x-z.x,p.pos.z-z.z)<560}))} prompt(p){const z=this.Z.find(z=>Math.hypot(p.pos.x-z.x,p.pos.z-z.z)<560);return z&&p.pos.y>z.y+620&&!p.dead?'Too high to capture. Come down':''}
  bot(p){const T_=p.team;let m=1e9,q=null;for(const z of this.Z){if(z.own===T_&&Math.abs(z.c)>=1)continue;const d=Math.hypot(p.pos.x-z.x,p.pos.z-z.z)+((z.i*7+p.id*13)%5)*250;if(d<m){m=d;q=z}}if(!q)return{};const d=Math.hypot(p.pos.x-q.x,p.pos.z-q.z);if(d<520){const k=Math.atan2(p.pos.x-q.x,p.pos.z-q.z)+.7;return{goal:(p.bot.g=p.bot.g||new V3()).set(q.x+Math.sin(k)*330,q.y+300,q.z+Math.cos(k)*330),temper:650,avoid:true}}return{goal:(p.bot.g=p.bot.g||new V3()).set(q.x,q.y+300,q.z),temper:700,avoid:true}}
  share(){return this.g.host?[this.pt.map(v=>+v.toFixed(1)),this.Z.map(z=>[z.own,+z.c.toFixed(2)])]:0} hear(p,d){if(this.g.host||!Array.isArray(d)||!Array.isArray(d[1]))return;this.pt=[+d[0][0]||0,+d[0][1]||0];d[1].slice(0,5).forEach((q,i)=>{const z=this.Z[i];z.c=clamp(+q[1]||0,-1,1);if(z.own!==q[0]){z.own=q[0]===0||q[0]===1?q[0]:-1;this.flip(z)}})}
}
class Crown extends Mode{
  respawnTime=3.5;goalPts=80;
  start(){this.o=makeCrown();this.o.scale.setScalar(2.4);this.g.add(this.o);this.k=-1;this.pt=[0,0];this.at=new V3(0,560,0);this.grace=0;this.go=3.2}
  place(p){faceOff(p,1900,700);p.hold=this.go>0}
  take(i,why){this.k=i;this.hp0=i>=0?this.g.planes[i].hp:0;this.grace=2;if(i>=0){this.g.say(`${TEAM[i].name} ${why||'has the crown'}`);this.g.beep('win')}}
  step(dt){const g=this.g,P=g.planes,guest=g.online&&!g.host;if(this.go>0){this.go-=dt;if(this.go<=0){for(const p of P)p.hold=false;g.big('Grab the crown!');g.beep('go')}}
    this.grace-=dt;if(!guest){if(this.k<0){for(const p of P)if(!p.dead&&!p.gone&&p.pos.distanceTo(this.at)<48){this.take(p.team);break}}else{const h=P[this.k];if(h.dead||h.gone){this.at.copy(h.pos);this.at.y=clamp(this.at.y,floorAt(this.at.x,this.at.z)+160,1500);if(Math.hypot(this.at.x,this.at.z)>3500)this.at.set(0,560,0);const o=P[1-this.k];h.how==='shot'&&!o.dead?this.take(1-this.k,'took the crown'):this.take(-1)}else{if(this.hp0-h.hp>34&&this.grace<0&&!P[1-this.k].dead)this.take(1-this.k,'stole the crown');else if(!h.grounded)this.pt[this.k]+=dt}}}
    if(this.k>=0){const h=P[this.k];a.copy(h.pos).addScaledVector(UP,7);this.o.position.lerp(a,1-Math.exp(-dt*14))}else this.o.position.lerp(this.at,1-Math.exp(-dt*3));this.o.rotation.y+=dt*2;this.o.visible=!(this.k>=0&&g.views.length===1&&P[this.k]===g.views[0].p&&g.views[0].mode==='pit');if(Math.max(...this.pt)>=this.goalPts)this.finish({scores:this.pt.map(Math.floor)})}
  scores(){return this.pt.map(Math.floor)} status(p){return this.k<0?['The crown is free']:this.k===p.team?['You wear the crown','Stay alive']:['Hit them to steal it']} marks(p){return this.k===p.team?[]:[{pos:this.o.position,label:'Crown',color:AMB,near:80}]}
  bot(p){if(this.k===p.team){const e=this.g.planes[1-p.team],k=this.t*.11;return{goal:(p.bot.g=p.bot.g||new V3()).set(Math.sin(k)*2300,650+Math.sin(k*3)*300,Math.cos(k)*1700),temper:0,chased:e,rush:true}}return this.k<0?{goal:this.at,temper:0,rush:true}:{}}
  share(){return this.g.host?[this.pt.map(v=>+v.toFixed(1)),this.k,this.at.toArray().map(Math.round)]:0} hear(p,d){if(this.g.host||!Array.isArray(d))return;this.pt=[+d[0][0]||0,+d[0][1]||0];if(Array.isArray(d[2])&&d[2].every(Number.isFinite))this.at.fromArray(d[2]);if(d[1]!==this.k)this.take(d[1]===0||d[1]===1?d[1]:-1)}
}

/* ═════════ missions ═════════ */
const spawnFoe=(g,type,x,y,z,lv,name)=>{const p=g.addPlane(1,type,{ai:true,level:lv,name});const me=g.views[0].p.pos;p.airStart(x,Math.max(y,floorAt(x,z)+150),z,Math.atan2(-(me.x-x),-(me.z-z)));return p};
class Waves extends Mode{
  constructor(g){super(g);this.bases=false}
  start(){this.n=0;this.pts=0;this.gap=4} place(p){p.airStart(0,700,2600,0)}
  foes(){return this.g.planes.filter(p=>p.team===1&&!p.dead)}
  step(dt){const g=this.g;if(this.you().dead)return;if(!this.foes().length){if(this.live){this.live=false;const me=this.you();me.hp=Math.min(100,me.hp+30);for(const k in me.parts)me.parts[k]=Math.min(1,me.parts[k]+.4);me.ammo=me.spec.gun.rounds;me.shells=me.spec.gun.shells;me.fuel=1;me.burning=0;this.pts+=this.n*100;g.big(`Wave ${this.n} cleared`,'Patched up and rearmed');g.beep('win');this.gap=5}this.gap-=dt;if(this.gap<=0){this.n++;this.live=true;const c=Math.min(1+Math.floor(this.n/2),5),me=this.you().pos;for(const p of g.planes.filter(p=>p.team===1))g.removePlane(p);for(let i=0;i<c;i++){const k=(this.n+i)%6,lv=this.n<3?'easy':this.n<7||i%2?'normal':'ace',an=(i-(c-1)/2)*.25+Math.PI*(this.n%2?0:1)*.15,L=3300;spawnFoe(g,ORDER[this.n<2?2:k],clamp(me.x+Math.sin(an)*L,-5200,5200),800+i*70,clamp(me.z-Math.cos(an)*L,-5200,5200),lv)}g.big(`Wave ${this.n}`,c>1?`${c} enemies`:'One enemy');g.beep('go')}}}
  lost(p,how,by){if(p.team===1)this.pts+=50;else this.finish({win:this.n>3,title:`Wave ${this.n}`,value:this.n,lines:[`${pts(this.pts)} points`],settle:2.6})} respawn(p){return false}
  status(){return[`Wave ${this.n||1}`,`${pts(this.pts)} points`]} bot(p){return{apart:this.g.planes}}
}
export const ACES=[['Pip Marlowe','sparrow','easy','Turns well, thinks slowly'],['Greta Oxley','kestrel','normal','By the book'],['"Brick" Hanlon','rhino','normal','Never meet him head-on'],['Ines Calloway','comet','ace','Up and gone before you blink'],['The Twins','javelin','normal','There are two of them'],['Silas Vane','banshee','ace','Nobody has seen him land']];
class Aces extends Mode{
  start(){this.i=0;this.next()} place(p){if(p.team===0)p.airStart(0,900,2300,0)}
  next(){const g=this.g,[name,type,lv,q]=ACES[this.i];for(const p of g.planes.filter(p=>p.team===1))g.removePlane(p);const me=this.you().pos;for(let k=0;k<(this.i===4?2:1);k++){const p=spawnFoe(g,type,clamp(me.x*.5+k*90,-4000,4000),1000+k*40,me.z>0?me.z-3400:me.z+3400,lv,name);if(this.i===5)p.hp=130}this.gap=0;g.big(name,q);g.beep('go')}
  step(dt){const g=this.g;if(this.gap>0&&!this.you().dead){this.gap-=dt;if(this.gap<=0){if(this.i>=ACES.length)this.finish({win:true,title:'Ace of aces',value:6,lines:['All six are down. The sky is yours.']});else this.next()}}}
  lost(p){if(p.team===1){if(this.g.planes.some(q=>q.team===1&&!q.dead))return;const me=this.you();this.i++;this.gap=4;me.hp=100;me.parts={engine:1,wings:1,tail:1,tank:1};me.bias=0;me.burning=0;me.ammo=me.spec.gun.rounds;me.shells=me.spec.gun.shells;me.fuel=1;this.g.beep('win')}else this.finish({win:false,title:`${ACES[this.i]?ACES[this.i][0]:'They'} got you`,value:this.i,lines:[`${this.i} of 6 aces beaten`],settle:2.6})} respawn(){return false}
  status(){const c=ACES[Math.min(this.i,5)];return[c[0],`Ace ${Math.min(this.i+1,6)} of 6`]} bot(){return{apart:this.g.planes}}
}
class Battle extends Mode{
  constructor(g){super(g);this.bases=true} limit=12;
  start(){const g=this.g;this.k=[0,0];g.you0=this.you();for(let i=0;i<9;i++){const team=i<4?0:1;if(i===8)break;const p=g.addPlane(team,ORDER[(i*2+1+team)%6],{ai:true,level:i%3===0?'ace':'normal',lane:(i%4-1.5)*90});this.place(p)}g.big('Twelve kills wins','Three wingmen fly with you')}
  place(p){const s=TEAM[p.team].sign;p.airStart((p.lane||0)+rnd(80,-80),rnd(1000,700),s*2700,s>0?0:Math.PI)}
  step(){if(Math.max(...this.k)>=this.limit)this.finish({win:this.k[0]>this.k[1],title:this.k[0]>this.k[1]?'The sky is ours':'Driven off',value:this.mine||0,lines:[`${this.k[0]} to ${this.k[1]}`,`You shot down ${this.mine||0}`]})}
  lost(p,how,by){this.k[1-p.team]++;if(by&&by===this.you())this.mine=(this.mine||0)+1} scores(){return this.k} status(){return[`First to ${this.limit}`,`You: ${this.mine||0}`]} bot(p){return{apart:this.g.planes,avoid:true}}
}
class Raider extends Target{ // a bomber on its run
  constructor(g,x,y,z,sp){super({pos:new V3(x,y,z),spheres:[[0,0,-6.5,1.9],[0,0,-3,2.2],[0,0,1,2.2],[0,.4,5.5,1.9],[0,.8,10,2.2],[4,0,-1.8,1.9],[-4,0,-1.8,1.9],[8.5,.5,-1.2,1.8],[-8.5,.5,-1.2,1.8],[13,.9,-.7,1.6],[-13,.9,-.7,1.6]],hp:135,yaw:Math.PI});this.g=g;this.m=makeModel('bomber',1);this.m.g.traverse(o=>{if(!o.material||!o.material.transparent)o.layers.set(0)});g.add(this.m.g);this.sp=sp;this.vel.set(0,0,sp);this.cd=rnd(1);this.name='Bomber';this.mark=true;this.sm=0}
  step(dt,p){const g=this.g;this.pos.addScaledVector(this.vel,dt);this.pos.y+=Math.sin(g.time*.5+this.pos.x)*dt*1.2;this.m.g.position.copy(this.pos);this.m.g.rotation.set(0,Math.PI,Math.sin(g.time*.4+this.pos.x)*.02);poseModel(this.m,{a:0,e:0,r:0,flapPos:0,gearPos:0,rpm:2400},dt);
    this.sm-=dt;if(this.hp<this.maxHp*.5&&this.sm<=0){this.sm=.05;g.fx.puff(a.copy(this.pos).add(b.set(4,0,3)),b.copy(this.vel).multiplyScalar(.2),{size:1.3,grow:5,life:2.6,color:[.07,.06,.06],alpha:.7});if(this.hp<this.maxHp*.28)g.fx.puff(a,this.vel,{size:1.4,grow:1,life:.3,color:[5,1.9,.35],glow:1,alpha:.95})}
    this.cd-=dt;const L=p.pos.distanceTo(this.pos);if(L<620&&!p.dead&&this.cd<=0){this.cd=.12;const t=this.m.turrets[Math.floor(rnd(4))];a.copy(p.pos).addScaledVector(p.vel,L/800).addScaledVector(this.vel,-L/800).sub(this.pos).normalize().add(jit(.018)).normalize();b.copy(this.pos).addScaledVector(a,4);g.guns.add(b,a.clone().multiplyScalar(800).add(this.vel),null,false,0,.95);if(rnd()<.25)g.sound.gunAt(this.pos);if(rnd()<.05+.10*(1-L/620))g.damage(p,3.2,null)}}
}
class Bombers extends Mode{
  constructor(g){super(g);this.bases=false}
  start(){this.n=0;this.base=100;this.gap=5;this.B=[];this.k=0;this.g.big('Bombers inbound','Do not let them reach your airfield')} place(p){p.airStart(0,900,1900,0)}
  step(dt){const g=this.g,me=this.you();for(const q of this.B)if(!q.dead){q.step(dt,me);if(q.pos.z>2350&&!q.bombs){q.bombs=1;this.base-=q.hurt||12;g.beep('bad');g.say('Bombs on the airfield!');for(let i=0;i<5;i++)g.later(1.2+i*.35,()=>g.fx.explode(a.set(rnd(150,-150),RULES.padY,2300+i*110).clone(),1.5))}if(q.pos.z>4600)g.removeTarget(q)}
    this.B=this.B.filter(q=>!q.dead&&!q.gone);if(this.base<=0)this.finish({win:false,title:'The airfield is lost',value:this.k,lines:[`${this.k} bombers shot down`]});
    if(!this.B.length&&!this.over){if(this.n>=4&&this.gap>3){this.finish({win:true,title:'Airfield saved',value:this.k*10+Math.round(this.base),lines:[`${this.k} bombers shot down`,`Airfield at ${Math.max(0,Math.round(this.base))}%`]});return}this.gap-=dt;if(this.gap<=0){this.n++;this.gap=6;const c=[3,4,5,6][this.n-1];for(let i=0;i<c;i++){const r=Math.ceil(i/2),q=g.addTarget(new Raider(g,(i%2?1:-1)*r*46+rnd(6)+[0,900,-900,0][this.n-1],820+r*8+this.n*25,-3900-r*52,72+this.n*4));this.B.push(q)}
        for(const p of g.planes.filter(p=>p.team===1))g.removePlane(p);for(let i=0;i<this.n-1;i++)spawnFoe(g,ORDER[(this.n+i)%5],(i-1)*200,1100,-3600,i?'normal':'easy');me.ammo=me.spec.gun.rounds;me.shells=me.spec.gun.shells;g.big(`Raid ${this.n} of 4`,`${c} bombers${this.n>1?', with escort':''}`);g.beep('go')}}}
  down(t,by){this.k++;this.g.fx.wreck(t.m,t.vel,true);this.g.say(`Bomber down. ${this.k} so far`)} lost(p){if(p.team===0&&++this.falls>=3)this.finish({win:false,title:'No planes left',value:this.k,lines:[`${this.k} bombers shot down`],settle:2})} falls=0; respawn(p){return p.team===0&&this.falls<3}
  status(){return[`Raid ${Math.max(this.n,1)} of 4`,`Airfield ${Math.max(0,Math.round(this.base))}%`]} marks(p){return this.B.map(q=>({pos:q.pos,label:'Bomber',color:TEAM[1].hex,box:15,hp:q.hp/q.maxHp,aim:q,vel:q.vel}))} bot(p){return{apart:this.g.planes}}
  prompt(p){return!p.dead&&this.B.length&&p.fresh!==0&&this.t<14?'Attack from the front or below. Their gunners cover the rear':''}
}
/* The sea lane between the islands, in from the west and down the strait. */
const LANE=[[-5600,-1500],[-3800,-1640],[-2200,-1660],[-900,-1650],[-200,-1520],[80,-1150],[70,-600],[0,0],[-60,600],[-40,1050],[-350,1380],[-1000,1460],[-1900,1500],[-3000,1250]];
class Ships extends Mode{
  special='rocket';time=330;
  start(){const g=this.g;this.C=new T.CatmullRomCurve3(LANE.map(([x,z])=>new V3(x,0,z)),false,'centripetal');this.C.arcLengthDivisions=600;this.CL=this.C.getLength();this.S=[];['destroyer','cargo','cargo','destroyer','cargo','cargo'].forEach((k,i)=>{const s=makeShip(k,1),t=new Target({s:5150-i*215,pos:new V3(0,0,0),spheres:s.spheres,hp:s.hp,yaw:Math.PI,obj:s.g,ship:s,kind:k,cd:rnd(1),fire:0});t.maxHp=s.hp;t.s0=i*1.7;g.add(s.g);g.addTarget(t);this.S.push(t)});this.rk=8;this.rt=0;g.big('Sink the convoy',`${g.keyFor('special')} fires rockets`)} place(p){p.airStart(0,520,2500,0)}
  step(dt){const g=this.g,me=this.you();if(this.rk<8){this.rt+=dt;if(this.rt>5){this.rt=0;this.rk++}}
    for(const t of this.S){const s=t.ship;if(t.dead){t.sink+=dt;s.g.position.y=-t.sink*1.15;s.g.rotation.x=Math.min(t.sink*.012,.3)*t.tilt;s.g.rotation.z=Math.min(t.sink*.02,.5)*t.roll;if(t.sink<16&&(t.sm=(t.sm||0)-dt)<=0){t.sm=.14;g.fx.puff(a.copy(t.pos).add(jit(14)).setY(8),b.set(0,9,0),{size:5,grow:4,life:4.5,color:[.05,.045,.04],alpha:.75,grav:-1});if(rnd()<.3)g.fx.splash(a.setY(0),1)}if(t.sink>24)s.g.visible=false;continue}
      t.s+=dt*10.5;const u=clamp(t.s/this.CL,0,1);this.C.getPointAt(u,a);this.C.getTangentAt(u,b);t.pos.set(a.x,0,a.z);t.yaw=Math.atan2(-b.x,-b.z);t.vel.copy(b).multiplyScalar(10.5);s.g.position.set(a.x,Math.sin(g.time*.6+t.s0)*.3,a.z);s.g.rotation.set(Math.sin(g.time*.5+t.maxHp)*.008,t.yaw,Math.sin(g.time*.7+t.maxHp)*.014);
      if((t.wk=(t.wk||0)-dt)<=0){t.wk=.16;for(const q of[-1,1])g.fx.puff(a.set(q*3,.4,-s.L*.46).applyAxisAngle(UP,t.yaw).add(t.pos),b.set(q*2.4,1.2,1).applyAxisAngle(UP,t.yaw),{size:2.2,grow:3,life:2.4,color:[.8,.86,.88],alpha:.35});g.fx.puff(a.set(0,.3,s.L*.5).applyAxisAngle(UP,t.yaw).add(t.pos),b.set(0,.6,0),{size:3.4,grow:3.4,life:6,color:[.8,.86,.88],alpha:.3});if(t.hp<t.maxHp*.6)g.fx.puff(a.copy(t.pos).add(jit(10)).setY(11),b.set(0,8,0),{size:3,grow:5,life:4,color:[.06,.05,.05],alpha:.7,grav:-1})}
      const L=me.pos.distanceTo(t.pos);if(s.turrets.length&&L<1150&&!me.dead){t.cd-=dt;for(const k of s.turrets){a.copy(me.pos).sub(t.pos);k.rotation.order='YXZ';k.rotation.y=Math.atan2(-a.x,-a.z)-t.yaw}if(t.cd<=0){t.cd=.09;const k=s.turrets[Math.floor(rnd(s.turrets.length))];k.getWorldPosition(b);a.copy(me.pos).addScaledVector(me.vel,L/720).sub(b).normalize().add(jit(.02)).normalize();g.guns.add(b,a.multiplyScalar(720),null,false,0,1.7);if(rnd()<.2){b.copy(me.pos).add(jit(30));g.fx.puff(b,jit(1),{size:1.6,grow:2.6,life:2.6,color:[.035,.032,.03],alpha:.85,drag:3});g.sound.flakAt(b)}if(rnd()<.13*(1-L/1300))g.damage(me,2.7,null)}}
      if(t.s>this.CL-2600&&!t.away){t.away=true;t.dead=true;t.sink=99;s.g.visible=false;this.esc=(this.esc||0)+1;g.say('A ship got away');g.beep('bad')}}
    if(this.S.every(t=>t.dead)||this.t>this.time){const n=this.S.filter(t=>t.dead&&!t.away).length,left=Math.max(0,this.time-this.t),v=n*150+(n===6?Math.round(left*3):0);this.finish({win:n>=4,title:n===6?'Convoy destroyed':`${n} of 6 sunk`,value:v,lines:[n===6?`Time bonus ${Math.round(left*3)}`:`${6-n} got through`],settle:n?2.5:0})}}
  down(t){t.sink=0;t.tilt=rnd()<.5?-1:1;t.roll=rnd()<.5?-1:1;this.g.fx.explode(a.copy(t.pos).setY(10).clone(),2.2);this.g.later(.5,()=>this.g.fx.explode(a.copy(t.pos).add(b.set(0,8,14)).clone(),1.8));this.g.say(t.kind==='cargo'?'Cargo ship sinking':'Destroyer sinking');this.g.beep('win')}
  use(p){if(this.rk<1){this.g.beep('bad');return}this.rk--;this.side=-(this.side||1);this.g.guns.drop('rocket',p,{side:this.side,dmg:95,r:17})}
  status(){return[clock(this.time-this.t),`${this.rk} rockets, ${this.S.filter(t=>!t.dead).length} ships afloat`]} marks(){return this.S.filter(t=>!t.dead).map(t=>({pos:b.copy(t.pos).setY(20).clone(),label:t.kind==='cargo'?'Cargo':'Destroyer',color:TEAM[1].hex,box:42,hp:t.hp/t.maxHp}))}
}
class Supply extends Mode{
  special='crate';fight=false;time=240;
  start(){const g=this.g;this.M=[[60,1500],[-150,-800],[-3000,1500],[2700,1900],[3300,-1300],[-2700,-2200],[200,-3700]].map(([x,z])=>{let q=0;while(ground(x,z)>-1&&q++<60)x+=x>0?40:-40;const m=makeMark(30);m.position.set(x,.2,z);g.add(m);return{pos:new V3(x,1,z),m,s:-1}});this.n=12;this.pts=0;g.big('Drop the crates on the rafts',`${g.keyFor('special')} drops one. Low and slow is accurate`)} place(p){p.airStart(0,260,2500,0)}
  use(p){if(this.n<1||p.dead||p.grounded)return;this.n--;this.out=(this.out||0)+1;this.g.guns.drop('crate',p,{done:q=>{this.out--;let m=null,d=1e9;for(const k of this.M){const L=Math.hypot(k.pos.x-q.x,k.pos.z-q.z);if(L<d){d=L;m=k}}const s=d<5?300:d<12?200:d<21?120:d<32?60:0;if(s>0){const old=Math.max(m.s,0);if(s>old){this.pts+=s-old;m.s=s}this.g.float(q,`${s}`,s>150?AMB:PALE);this.g.big(s===300?'Bullseye!':s>150?'Great drop':'On the raft',`${d.toFixed(0)} m from the middle`);this.g.beep(s>150?'win':'step')}else{this.g.float(q,`${Math.round(d)} m`,PALE);this.g.beep('bad')}}})}
  step(){const left=this.time-this.t;this.M.forEach(k=>k.m.position.y=.2+Math.sin(this.g.time+k.pos.x)*.2);if(left<=0||(this.n===0&&!this.out)||this.M.every(k=>k.s===300)){const v=this.pts+(this.M.every(k=>k.s>0)?Math.round(left*2):0);this.finish({win:v>700,title:`${pts(v)} points`,value:v,lines:[`${this.M.filter(k=>k.s>0).length} of 7 rafts supplied`]})}}
  status(){return[clock(this.time-this.t),`${this.n} crates, ${pts(this.pts)} points`]} marks(p){return this.M.filter(k=>k.s<120).map(k=>({pos:b.copy(k.pos).setY(12).clone(),label:'Raft',color:k.s>0?AMB:PALE}))}
  fall(p){ // where a crate dropped now would land
    let x=p.pos.x,y=p.pos.y-1.2,z=p.pos.z,vx=p.vel.x,vy=p.vel.y,vz=p.vel.z,t=0;const d=.05;while(y>floorAt(x,z)&&t<40){vy-=9.8*d;if(t>.7){const k=Math.exp(-d*1.1);vx*=k;vz*=k;vy+=(-9-vy)*(1-Math.exp(-2.2*d))}x+=vx*d;y+=vy*d;z+=vz*d;t+=d}return a.set(x,floorAt(x,z)+1,z)}
  extra(p){return p.dead||p.grounded?null:{impact:this.fall(p).clone()}}
}

/* ═════════ challenges ═════════ */
class Stunt extends Mode{
  fight=false;time=120;
  start(){Object.assign(this,{pts:0,mul:1,idle:0,roll:0,loop:0,inv:0,low:0});this.g.big('Show off','Low passes, rolls, loops, inverted flight')} place(p){p.airStart(0,320,2300,0,130)}
  trick(n,v){const k=Math.round(v*this.mul);this.pts+=k;this.mul=Math.min(this.mul+.5,8);this.idle=0;this.g.big(n,`+${pts(k)}`);this.g.beep('pop',this.mul)}
  step(dt){const p=this.you();if(p.dead)return;const g=this.g;this.idle+=dt;if(this.idle>6)this.mul=Math.max(1,this.mul-dt*.8);
    this.roll+=p.wr*dt;if(Math.abs(p.wr)<.35)this.roll*=Math.exp(-dt*2.2);if(Math.abs(this.roll)>6.0){this.trick('Aileron roll',120);this.roll=0}
    this.loop+=p.wp*dt;if(Math.abs(p.wp)<.12)this.loop*=Math.exp(-dt*1.5);if(this.loop>5.9){this.trick('Loop',350);this.loop=0}
    if(p.u.y<-.75&&Math.abs(p.f.y)<.35){this.inv+=dt;if(this.inv>2){this.trick('Inverted',160);this.inv=0}}else this.inv=0;
    const h=p.height;if(h<22&&p.V>75&&!p.grounded){const q=dt*(24-h)*2.6*this.mul*(p.V/100);this.pts+=q;this.low+=dt;this.idle=Math.min(this.idle,3);this.lowNow=h;if(this.low>3){this.trick(h<9?'Wave top pass':'Low pass',h<9?300:150);this.low=0}}else{this.low=0;this.lowNow=0}
    if(this.t>this.time)this.finish({win:this.pts>4000,title:`${pts(this.pts)} points`,value:Math.round(this.pts),lines:['The crowd goes home happy']})}
  lost(){this.mul=1;this.pts=Math.max(0,this.pts-500)} status(){return[clock(this.time-this.t),`${pts(this.pts)}  ×${this.mul.toFixed(1)}`]} prompt(p){return this.lowNow?`${Math.round(this.lowNow)} m. Hold it there`:''}
}
class Hunted extends Mode{
  special='flare';fight=false;
  start(){this.fl=6;this.ft=0;this.cd=4;this.n=0;this.dodged=0;this.g.big('Rockets incoming',`Break hard, or press ${this.g.keyFor('special')} for flares`)} place(p){p.airStart(0,900,1500,0)}
  use(p){if(this.fl<1||p.dead){this.g.beep('bad');return}this.fl--;this.g.guns.flare(p)}
  step(dt){const g=this.g,p=this.you();if(p.dead)return;if(this.fl<6){this.ft+=dt;if(this.ft>9){this.ft=0;this.fl++}}this.cd-=dt;if(this.cd<=0){this.n++;this.cd=Math.max(1.5,6.2-this.t*.04);const an=rnd(6.283),L=1500,x=p.pos.x+Math.sin(an)*L,z=p.pos.z+Math.cos(an)*L,y=Math.max(floorAt(x,z)+20,p.pos.y-rnd(500,100));g.guns.drop('homing',{vel:new V3(),pos:new V3(),u:UP,r:new V3(1,0,0),f:new V3(0,1,0),team:1},{pos:new V3(x,y,z),dir:p.pos.clone().sub(new V3(x,y,z)).normalize(),target:p,dmg:62,r:20,turn:.15+Math.min(this.t*.0011,.13),done:()=>{this.dodged++}});g.beep('lock')}
    const near=g.guns.ord.filter(q=>q.type==='homing').map(q=>q.p.distanceTo(p.pos)).sort((x,y)=>x-y)[0];this.near=near;if(near<900&&(this.bt=(this.bt||0)-dt)<=0){this.bt=clamp(near/1600,.07,.5);g.beep('warn')}}
  lost(){this.finish({win:this.t>60,title:`${this.t.toFixed(1)} seconds`,value:+this.t.toFixed(1),lines:[`${this.dodged} rockets dodged`],settle:2.4})} respawn(){return false} status(){return[lap(this.t),`${this.fl} flares`]}
  marks(){return this.g.guns.ord.filter(q=>q.type==='homing').map(q=>({pos:q.p,label:'Rocket',color:'#ff5a3c',warn:true}))} prompt(p){return this.near<380?'Break! Turn hard across it':''}
}
class Shadow extends Mode{
  fight=false;time=95;
  start(){const g=this.g,P=[[0,2100,420],[0,1300,440],[300,500,520],[900,-200,650],[1200,-1100,560],[500,-1900,420],[-500,-1900,600],[-1000,-1100,900],[-600,-300,1000],[100,100,820],[700,800,560],[300,1700,360],[-600,1900,330],[-1300,1400,480],[-1500,500,820],[-900,-300,1050],[0,-500,900],[700,200,620],[600,1100,420],[0,1900,380],[-800,2300,420],[-1500,1700,520]].map(([x,z,y])=>new V3(x,Math.max(y,floorAt(x,z)+130),z));this.c=new T.CatmullRomCurve3(P,false,'centripetal');this.len=this.c.getLength();this.L=makeModel('javelin',0);this.L.g.traverse(o=>{if(!o.material||!o.material.transparent)o.layers.set(0)});g.add(this.L.g);this.s=0;this.pos=new V3();this.dir=new V3(0,0,-1);this.up=new V3(0,1,0);this.q=new T.Quaternion();this.v=0;this.in=0;this.lead(0);g.big('Stay on his wing','Hold the circle behind and right of the leader')}
  lead(dt){const u=clamp(this.s/this.len,0,.999);this.c.getPointAt(u,this.pos);this.c.getTangentAt(u,this.dir);this.c.getTangentAt(Math.min(u+.012,1),a);a.sub(this.dir);b.copy(UP).multiplyScalar(.28).addScaledVector(a,2.6);b.addScaledVector(this.dir,-b.dot(this.dir)).normalize();this.up.lerp(b,1-Math.exp(-dt*2.2)).normalize();const m=new T.Matrix4().lookAt(new V3(),this.dir,this.up);this.q.setFromRotationMatrix(m);this.L.g.position.copy(this.pos);this.L.g.quaternion.copy(this.q)}
  slot(){return a.set(15,1.5,17).applyQuaternion(this.q).add(this.pos)}
  place(p){this.c.getPointAt(clamp(this.s/this.len,0,.99),b);if(!this.q)return;const s=this.slot();p.airStart(s.x,s.y,s.z+10,Math.atan2(-this.dir.x,-this.dir.z),104)}
  step(dt){const g=this.g,p=this.you();this.s+=dt*104*lerp(.96,1.06,.5+.5*Math.sin(this.t*.2));this.lead(dt);poseModel(this.L,{a:0,e:.1,r:0,flapPos:0,gearPos:0,rpm:2800},dt);if((this.sm=(this.sm||0)-dt)<=0){this.sm=.05;g.fx.puff(b.copy(this.pos).addScaledVector(this.dir,-9),jit(.4),{size:.7,grow:4,life:4.5,color:[.85,.32,.2],alpha:.6})}
    if(!p.dead){const d=p.pos.distanceTo(this.slot());this.d=d;const k=d<12?1:d<24?.7:d<45?.35:0;this.v+=k*dt*100/this.time;this.in=k}if(this.t>this.time||this.s>=this.len*.995)this.finish({win:this.v>50,title:`${Math.round(this.v)}%`,value:Math.round(this.v),lines:[this.v>75?'Glued to his wing':this.v>45?'Respectable':'He kept looking round for you']})}
  status(){return[`${Math.round(this.v)}%`,clock(this.time-this.t)]} marks(){return[{pos:this.slot().clone(),label:this.in===1?'Perfect':this.in?'Closer':'Slot',color:this.in===1?GOOD:this.in?AMB:PALE,ring:true}]} prompt(p){return p.dead||!this.d?'':this.d>45?'Catch up. Boost if you need to':''}
}

/* ═════════ the list ═════════ */
const T3=(b,s,g,low)=>({at:[b,s,g],low});
export const MODES=[
  {id:'school',name:'Flight school',text:'Take off, shoot, land. Ten minutes well spent',group:'Learn',make:School,medal:T3(1,1,1),plane:'kestrel'},
  {id:'carrier',name:'Carrier landing',text:'Catch the wire on a deck the size of a stamp',group:'Learn',make:Carrier,medal:T3(900,1700,2450),fmt:pts},
  {id:'dogfight',name:'Dogfight',text:'From your runway to theirs. First to five',group:'Versus',make:Dogfight,vs:1},
  {id:'duel',name:'Air duel',text:'Straight in, head-on, no runways. First to five',group:'Versus',make:Duel,vs:1},
  {id:'islands',name:'Island capture',text:'Hold the five islands. Points for every second',group:'Versus',make:Islands,vs:1},
  {id:'crown',name:'Keep the crown',text:'Wear it to score. Get hit and you lose it',group:'Versus',make:Crown,vs:1},
  {id:'race',name:'Gate race',text:'Four courses, a ghost of your best run',group:'Challenges',make:Race,vs:1,rival:'optional',variants:Object.entries(COURSES).map(([k,c])=>[k,c.name]),medalFor:v=>T3(COURSES[v].par*1.45,COURSES[v].par*1.16,COURSES[v].par,true),fmt:lap},
  {id:'balloons',name:'Balloon hunt',text:'Forty balloons, two and a half minutes, combos',group:'Challenges',make:Balloons,vs:1,rival:'optional',medal:T3(350,750,1250),fmt:pts},
  {id:'waves',name:'Last one flying',text:'Wave after wave. How far can you get?',group:'Missions',make:Waves,medal:T3(3,6,10),fmt:v=>`Wave ${v}`},
  {id:'aces',name:'The six aces',text:'Beat them one by one, in one plane',group:'Missions',make:Aces,medal:T3(2,4,6),fmt:v=>`${v} aces`},
  {id:'battle',name:'Big battle',text:'Four against four, first side to twelve kills',group:'Missions',make:Battle,medal:T3(2,4,7),fmt:v=>`${v} kills`},
  {id:'bombers',name:'Bomber raid',text:'Four waves of heavies want your airfield',group:'Missions',make:Bombers,medal:T3(100,190,250),fmt:pts},
  {id:'ships',name:'Convoy strike',text:'Rockets, two destroyers and four cargo ships',group:'Missions',make:Ships,medal:T3(450,950,1350),fmt:pts},
  {id:'supply',name:'Supply drop',text:'Parachute crates onto tiny rafts',group:'Missions',make:Supply,medal:T3(500,1000,1600),fmt:pts},
  {id:'stunt',name:'Stunt show',text:'Rolls, loops and passes that wet the propeller',group:'Challenges',make:Stunt,medal:T3(3000,8000,16000),fmt:pts},
  {id:'hunted',name:'Hunted',text:'Homing rockets, six flares, no guns that help',group:'Challenges',make:Hunted,medal:T3(30,60,110),fmt:v=>`${v} s`},
  {id:'shadow',name:'Wingman',text:'Follow the leader through anything he does',group:'Challenges',make:Shadow,medal:T3(25,50,75),fmt:v=>`${v}%`}
];
export const modeOf=id=>MODES.find(m=>m.id===id)||MODES[2];
