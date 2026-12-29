/* The game: modes, cameras, rules, and the frame loop that ties the other files together. */
import * as T from 'three';
import {$,V3,Q,clamp,lerp,smooth,rnd,ease,jit,store,calm,coarse,UP,TEAM} from './util.js';
import {RULES,PLANE,GUNS,BOTS} from './config.js';
import {makeSky,SUN,TIMES,timeKey} from './atmos.js';
import {loadAssets} from './assets.js';
import {buildTerrain,buildSea,ground,floorAt} from './terrain.js';
import {buildClouds} from './clouds.js';
import {makeModel,poseModel,drawPanel} from './model.js';
import {makeBase,solids,spinners,turrets} from './base.js';
import {makeRenderer,makeComposer} from './post.js';
import {Plane,step as flyStep,think} from './flight.js';
import {Effects} from './fx.js';
import {Guns} from './weapons.js';
import {Sound} from './audio.js';
import {hud,drawHud} from './hud.js';
import {opt,keys,btn,read,turnAim,initInput,ACTIONS} from './input.js';
import {net,connect,netStep,dropNet,initNet,joinCode} from './net.js';

const quality=clamp(+store.get('rr-quality',coarse?'0':'2')|0,0,3);
/* ───────── menu that works before the world has loaded ───────── */
const fill=(id,list,v,f)=>{const s=$(id);s.innerHTML=list.map(([k,n])=>`<option value="${k}">${n}</option>`).join('');s.value=v;s.onchange=()=>f(s.value)};
const reload=(k,v)=>{store.set(k,v);if(net.peer)dropNet();location.reload()};
fill('sTime',TIMES,timeKey,v=>reload('rr-time',v));fill('sQual',[['0','Low'],['1','Medium'],['2','High'],['3','Ultra']],String(quality),v=>reload('rr-quality',v));
let botLevel=BOTS[store.get('rr-bot')]?store.get('rr-bot'):'normal';fill('sBot',[['easy','Easy bot'],['normal','Normal bot'],['ace','Ace bot']],botLevel,v=>{botLevel=v;store.set('rr-bot',v)});
const T_=(a,b)=>`<dt>${a}</dt><dd>${b}</dd>`;
function showKeys(){
  const f=opt.flip,extra=T_('R','engine on, off')+T_('Shift','boost')+T_('F','flaps')+T_('G','landing gear')+T_('B','brakes')+T_('V','cockpit view')+T_('T','look at enemy');
  $('kBlue').innerHTML=(opt.mouse?T_('Mouse','steer')+T_('Left button','fire')+T_('Right button','zoom')+T_('W S, wheel','throttle')+T_('A D','roll')+T_('Q E','rudder')+T_('C','look around'):T_('A D','turn')+T_('S W',f?'nose down, up':'nose up, down')+T_('E Q','throttle up, down')+T_('Space','fire'))+extra;
  $('kRed').innerHTML=T_('← →','turn')+T_('↓ ↑',f?'nose down, up':'nose up, down')+T_('. ,','throttle up, down')+T_('Enter','fire')+T_('P','engine on, off')+T_('Right Shift','boost')+T_('O','flaps')+T_('L','landing gear')+T_('K','brakes')+T_(';','cockpit view')+T_("'",'look at enemy')}
$('oMouse').checked=opt.mouse;$('oFlip').checked=opt.flip;$('oSens').value=opt.sens;showKeys();
$('oMouse').onchange=e=>{opt.mouse=e.target.checked;store.set('rr-mouse',opt.mouse?'1':'0');showKeys();views.forEach(setScheme)};
$('oFlip').onchange=e=>{opt.flip=e.target.checked;store.set('rr-flip',opt.flip?'1':'0');showKeys()};$('oSens').oninput=e=>{opt.sens=+e.target.value;store.set('rr-sens',opt.sens)};

/* ───────── state ───────── */
const game={on:false,mode:'',over:false,paused:false,waiting:false};
let planes=[],views=[],models=[],now=0,feedT=0,bumpT=0,seenT=0,seen=true,flakT=0,time=0,locked=false,noLock=false;
let scene,renderer,composer,sun,land,sea,clouds,fx,guns;const sound=new Sound();
const a=new V3(),b=new V3(),q0=new Q();

const ev={ // what the physics reports back
  crash:p=>kill(p,'crash'),hurt:(p,n)=>damage(p,n,null,true),solid:p=>solids.some(([x,y,z,w,h,d])=>Math.abs(p.pos.x-x)<w+3&&Math.abs(p.pos.z-z)<d+3&&p.pos.y<y+h+1),
  touch:(p,vy)=>{sound.thud(p.pos,p.belly?2:.8);p.shake=1;for(let i=0;i<(p.belly?26:10);i++)fx.puff(a.copy(p.pos).add(b.set(rnd(3,-3),-2,rnd(3,-3))),b.copy(p.vel).multiplyScalar(.25).add(jit(3)),p.belly?{size:.3,grow:.4,life:.6,color:[6,3.2,1],glow:1,alpha:1,grav:9}:{size:.8,grow:3.4,life:1.1,color:[.75,.74,.72],alpha:.45})},
  towed:p=>{p.jump=true}};
function damage(p,n,by,quiet){
  if(p.dead||game.over||p.remote)return;p.hp-=n;if(!quiet){p.hurt=Math.min(1,p.hurt+.45);p.shake=Math.max(p.shake,.6);sound.hitBy(p.pos)}if(by)p.lastBy=now;
  const r=Math.random(),k=r<.3?'engine':r<.66?'wings':r<.86?'tail':'tank';p.parts[k]=Math.max(0,p.parts[k]-n/60*rnd(1.35,.45));if(k==='wings')p.bias=clamp(p.bias+rnd(.5,-.5),-1,1);
  if(!p.burning&&(p.parts.engine<.45||p.parts.tank<.55)&&Math.random()<n*.012)p.burning=1;
  if(p.hp<=0)kill(p,by||p.lastBy>now-9?'shot':'flak')}
function kill(p,how){if(p.dead)return;if(how==='crash'&&p.lastBy>now-9)how='shot';p.hp=0;p.dead=RULES.respawn;p.deaths++;lost(p,how)}
function lost(p,how){ // shared by local and online losses
  p.how=how;if(p.remote)p.dead=1;const m=models[p.team];m.g.position.copy(p.pos);m.g.quaternion.copy(p.q);const low=p.pos.y<floorAt(p.pos.x,p.pos.z)+7;
  if(low){if(ground(p.pos.x,p.pos.z)<0)fx.splash(p.pos,2.4);fx.explode(p.pos,1.2);p.wreck=null}else p.wreck=fx.wreck(m,p.vel);p.inp.fire=false;
  const x=TEAM[p.team].name,y=TEAM[1-p.team].name;say(how==='shot'?`${y} shot down ${x}`:how==='flak'?`${x} was hit by base guns`:`${x} crashed`)}
function onHit(by,e,kind){const n=(kind?GUNS.cannonDamage:GUNS.damage)*(by.bot?BOTS[botLevel].damage:1);fx.hit(a.copy(e.pos).add(jit(2.4)).addScaledVector(e.vel,.01),kind);by.mark=.16;if(views.some(w=>w.p===by))sound.hitting(views.find(w=>w.p===by).p.pos);if(e.remote)by.dealt+=n;else damage(e,n,by)}
function flak(dt){
  flakT-=dt;const go=flakT<=0;if(go)flakT=.13;
  for(const p of planes){const base=1-p.team,z=TEAM[base].sign*RULES.baseZ;p.flak=!p.dead&&!p.gone&&Math.hypot(p.pos.x,p.pos.z-z,p.pos.y-RULES.padY)<RULES.flakRange;
    turrets[base].forEach((t,k)=>{if(!p.flak){t.g.rotation.x=lerp(t.g.rotation.x,.5,.02);return}const d=a.copy(p.pos).addScaledVector(p.vel,p.pos.distanceTo(t.pos)/700).sub(t.pos);t.g.rotation.order='YXZ';t.g.rotation.y=Math.atan2(-d.x,-d.z)+(t.flip?Math.PI:0);t.g.rotation.x=Math.asin(d.y/d.length());
      if(go&&Math.random()<.65)guns.add(t.pos,d.normalize().add(jit(.022)).normalize().multiplyScalar(700),null,false,0,1.6)});
    if(p.flak&&go&&Math.random()<.4){b.copy(p.pos).add(jit(28));fx.puff(b,jit(1),{size:1.6,grow:2.6,life:2.6,color:[.035,.032,.03],alpha:.85,drag:3});fx.puff(b,jit(1),{size:2.2,grow:.5,life:.1,color:[7,3.4,1],glow:1,alpha:1});sound.burst(sound.noise,b,.35,900,120,.8)}
    if(p.flak&&go&&!p.remote&&Math.random()<.42)damage(p,RULES.flakDps*.31)}}
function visible(p,e){ // can one pilot see the other? clouds and mountains hide you
  if(e.dead||e.gone)return false;const L=p.pos.distanceTo(e.pos);if(L<260)return true;let fog=0;for(let i=1;i<10;i++){a.copy(p.pos).lerp(e.pos,i/10);if(!p.grounded&&!e.grounded&&a.y<ground(a.x,a.z))return false}
  for(let i=0;i<=12;i++)fog+=clouds.inside(a.copy(p.pos).lerp(e.pos,i/12))*(i===0||i===12?1:.5);return fog<.75}

/* ───────── modes ───────── */
const setScheme=(w,i)=>{if(!w.p)return;w.scheme=game.mode==='split'?(i?'red':opt.mouse?'mouse':'blue'):opt.mouse?'mouse':'keys';w.p.inp.aim=null;resetAim(w)};
function resetAim(w){w.aim.setFromUnitVectors(new V3(0,0,-1),a.set(w.p.f.x,0,w.p.f.z).normalize());if(w.p.f.z>.9999)w.aim.setFromAxisAngle(UP,Math.PI)}
const newView=(p,i)=>{const w={p,cam:new T.PerspectiveCamera(62,1,1,60000),mode:'chase',aim:new Q(),aimDir:new V3(),d:p.f.clone(),u:new V3(0,1,0),look:{x:0,y:0},wheel:0,first:true,pos:new V3(),fov:62};w.cam.layers.enable(1);w.cam.layers.enable(2);return w};
function clearPlanes(){planes.forEach(p=>{p.gone=true});planes=[];guns&&guns.clear();for(const m of models)m.g.visible=false}
function say(t){$('feed').textContent=t;$('feed').hidden=false;feedT=3.4}
function score(){$('sB').textContent=planes[1]?planes[1].deaths:0;$('sR').textContent=planes[0]?planes[0].deaths:0}
function start(mode){
  sound.start();clearPlanes();keys.clear();btn.fire=btn.zoom=false;Object.assign(game,{on:true,mode,over:false,paused:false,waiting:mode==='online'});planes=[new Plane(0),new Plane(1)];seen=mode!=='online';
  if(mode==='online'){const r=planes[1-net.seat];r.remote=r.gone=true;r.dead=1;views=[newView(planes[net.seat])]}
  else{if(mode==='bot'){planes[1].bot={t:0,brk:0,burst:0,side:1};planes[1].auto=true;planes[1].engine='on'}views=(mode==='split'?planes:[planes[0]]).map(newView)}
  views.forEach(setScheme);for(const w of views)w.p.auto=coarse&&w.scheme==='keys';for(const id of['menu','end','pause','feed'])$(id).hidden=true;$('score').hidden=$('bar').hidden=false;$('touch').hidden=!coarse||mode==='split';score();document.activeElement&&document.activeElement.blur();resize();grab()}
function toMenu(){
  if(game.mode==='online')dropNet();Object.assign(game,{on:false,over:false,mode:'',paused:false,waiting:false});if(document.pointerLockElement)document.exitPointerLock();
  clearPlanes();planes=[new Plane(0)];views=[newView(planes[0])];views[0].menu=true;$('menu').hidden=false;for(const id of['score','bar','end','touch','feed','invite','pause'])$(id).hidden=true;$('bJoin').hidden=!joinCode();resize();$('bBot').focus({preventScroll:true})}
function pause(on){if(!game.on||game.over)return;game.paused=on&&game.mode!=='online';$('pause').hidden=!on;keys.clear();btn.fire=btn.zoom=false;if(on&&document.pointerLockElement)document.exitPointerLock();if(!on)grab()}
const mouseView=()=>game.on&&!game.over?views.find(w=>w.scheme==='mouse'):null;
function grab(){if(!mouseView()||noLock)return false;try{const r=$('hud').requestPointerLock({unadjustedMovement:false});if(r&&r.catch)r.catch(()=>{})}catch{noLock=true}return true}
document.addEventListener('pointerlockerror',()=>{noLock=true});
document.addEventListener('pointerlockchange',()=>{const l=!!document.pointerLockElement;if(locked&&!l&&mouseView()&&$('pause').hidden&&$('invite').hidden)pause(true);locked=l});
function resetMatch(m){net.m=m;game.over=false;$('end').hidden=true;for(const p of planes){p.deaths=0;if(!p.remote)p.spawn(true)}views.forEach(resetAim);score();if(!coarse&&mouseView()&&!document.pointerLockElement&&$('pause').hidden)grab()}
function checkWin(){score();if(game.over||!planes.some(p=>p.deaths>=RULES.winScore))return;game.over=true;keys.clear();btn.fire=btn.zoom=false;
  setTimeout(()=>{if(!game.over||!game.on)return;const[x,y]=planes,w=x.deaths===y.deaths?-1:x.deaths<y.deaths?0:1;$('endT').textContent=w<0?'A draw':game.mode==='split'?`${TEAM[w].name} wins`:views[0].p.team===w?'You win':'You lose';$('end').hidden=false;$('pause').hidden=true;if(document.pointerLockElement)document.exitPointerLock()},2600)}
function action(code){if(game.over)return;for(const w of views){const act=ACTIONS[w.scheme]&&ACTIONS[w.scheme][code],p=w.p;if(!act)continue;if(act==='view'){w.mode=w.mode==='chase'?'pit':'chase';w.first=true;continue}if(p.dead)continue;
    if(act==='engine')p.toggleEngine();if(act==='flaps')p.cycleFlaps();if(act==='gear')p.toggleGear();sound.click(p.pos)}}

/* ───────── rules, one physics step ───────── */
function step(dt){
  now+=dt;
  if(game.on){
    for(const w of views){if(game.over){w.p.inp.fire=false;w.p.inp.thr=0}else read(w.scheme,w.p,w,dt)}
    const[x,y]=planes;seenT-=dt;if(seenT<=0){seenT=.25;seen=visible(x,y)}
    if(y.bot)think(y,x,dt,BOTS[botLevel],seen);
    for(const p of planes){if(p.remote)continue;if(p.dead){p.dead-=dt;if(p.wreck&&p.wreck.visible){p.pos.copy(p.wreck.position)}if(p.dead<=0){if(game.over)p.dead=.01;else{p.dead=0;p.spawn(true);const w=views.find(w=>w.p===p);if(w)resetAim(w)}}}else flyStep(p,dt,ev)}
    if(game.mode==='online'){netStep(dt,planes);game.waiting=!net.up}if(!game.on)return;
    if(!x.dead&&!y.dead&&!x.gone&&!y.gone&&now>bumpT&&x.pos.distanceTo(y.pos)<8.5){bumpT=now+1.2;say('Mid-air collision');sound.thud(x.pos,3);for(let i=0;i<4;i++)fx.hit(a.copy(x.pos).lerp(y.pos,.5),1);a.copy(x.pos).sub(y.pos).normalize();for(const[p,s]of[[x,1],[y,-1]])if(!p.remote){p.pos.addScaledVector(a,s*4);p.vel.addScaledVector(a,s*14);p.wr+=s*3;damage(p,38,planes[1-p.team])}}
    guns.fire(x,y,dt,BOTS[botLevel]);guns.fire(y,x,dt,BOTS[botLevel]);flak(dt);checkWin()}
  guns.step(dt,planes,onHit)}

/* ───────── picture ───────── */
function dress(p,dt){
  const m=models[p.team];m.g.visible=!p.dead&&!p.gone;if(!m.g.visible)return;m.g.position.copy(p.pos);m.g.quaternion.copy(p.q);
  poseModel(m,{a:p.a,e:p.e,r:p.r_,flapPos:p.flapPos,gearPos:p.gearPos,rpm:p.rpm},dt);m.flashes.forEach(f=>{f.visible=p.flash>0;if(f.visible){f.scale.setScalar(rnd(1.9,.9));f.material.rotation=rnd(6)}});
  p.smokeT-=dt;if(p.smokeT>0||game.paused)return;p.smokeT=.028;const at=(f,r,u)=>a.copy(p.pos).addScaledVector(p.f,f).addScaledVector(p.r,r).addScaledVector(p.u,u);
  if(p.engine==='start'&&Math.random()<.5)for(const s of[1,-1])fx.puff(at(2.6,s*.75,.3),b.copy(p.r).multiplyScalar(s*3).addScaledVector(p.f,-5),{size:.28,grow:4.5,life:1.1,color:[.3,.3,.32],alpha:.5});
  if(p.burning>0){fx.puff(at(1.6,0,0),b.copy(p.vel).multiplyScalar(.55),{size:.95,grow:1.2,life:.34,color:[5,1.9,.35],glow:1,alpha:.95});fx.puff(at(-1,0,.2),b.copy(p.vel).multiplyScalar(.2),{size:1.1,grow:5,life:2.8,color:[.05,.045,.04],alpha:.75,grav:-1.5})}
  else if(p.hp<55||p.parts.engine<.6){const k=clamp(1-Math.min(p.hp/55,p.parts.engine/.6));if(Math.random()<.35+k)fx.puff(at(-1,0,.1),b.copy(p.vel).multiplyScalar(.12),{size:.6+k*.5,grow:4.5,life:1.4+k*1.6,color:k>.55?[.08,.075,.07]:[.38,.37,.36],alpha:.3+k*.4,grav:-.8})}
  if(p.parts.tank<.7&&p.fuel>0&&!p.grounded)fx.puff(at(-2,1.2,-.4),b.copy(p.vel).multiplyScalar(.3),{size:.22,grow:4,life:.8,color:[.8,.82,.85],alpha:.28});
  if(!p.grounded&&p.g>4.3){const s=clamp((p.g-4.3)/3);for(const k of[-1,1])for(let i=0;i<2;i++)fx.puff(at(-.4-i*.5*p.V*.028,k*6.65,.75),b.set(0,0,0),{size:.11,grow:3.2,life:.55+s*.5,color:[.95,.96,1],alpha:.42*s,drag:3})}
  if(p.grounded&&p.V>16&&Math.abs(p.pos.x)>21)fx.dust(at(-1,rnd(2,-2),-2.1),.5);if(p.grounded&&p.belly&&p.V>4)for(let i=0;i<2;i++)fx.puff(at(rnd(1),rnd(.6,-.6),-1),b.copy(p.vel).multiplyScalar(.4).add(jit(4)),{size:.18,grow:.4,life:.45,color:[7,3.6,1.1],glow:1,alpha:1,grav:9})}
const eye=new V3(),dir=new V3(),up=new V3(),mtx=new T.Matrix4();
function camera(w,dt){
  const p=w.p,c=w.cam;c.near=1;
  if(w.menu){const g=calm?.75:time*.045+.75;c.position.set(p.pos.x+Math.sin(g)*13.5,p.pos.y+.9+Math.sin(time*.1)*.7,p.pos.z-Math.cos(g)*13.5);c.up.set(0,1,0);a.copy(p.pos).add(b.set(0,.3,0));if(innerWidth>760)a.add(b.set(-Math.cos(g)*-3.6,.2,Math.sin(g)*3.6));c.lookAt(a);c.fov=46;return}
  const z=w.zoomed?1:0,fv=lerp(w.mode==='pit'?72:lerp(60,70,clamp((p.V-60)/110)),24,z);w.fov+=(fv-w.fov)*ease(10,dt);c.fov=w.fov;
  if(p.dead){if(!w.first||w.deadT===undefined)w.deadT=time;w.d.lerp(a.set(Math.sin(time*.25),-.22,Math.cos(time*.25)),ease(1.2,dt)).normalize();eye.copy(p.pos).addScaledVector(w.d,-46);eye.y=Math.max(eye.y,floorAt(eye.x,eye.z)+4);c.position.lerp(eye,ease(3.5,dt));c.up.set(0,1,0);c.lookAt(p.pos);w.first=true;return}
  const e=planes[1-p.team],track=w.track&&e&&!e.dead&&!e.gone&&seen;
  if(p.jump||w.first){w.d.copy(p.f);w.u.copy(UP);if(p.jump&&w.scheme==='mouse')resetAim(w);p.jump=w.first=false}
  if(!w.free){w.look.x*=1-ease(8,dt);w.look.y*=1-ease(8,dt)}
  if(p.inp.aim){dir.set(0,0,-1).applyQuaternion(w.aim);up.set(0,1,0).applyQuaternion(w.aim)}else{dir.copy(p.f);up.copy(p.u).multiplyScalar(.55).add(a.set(0,.45,0)).normalize()}
  if(track){dir.copy(e.pos).sub(p.pos).normalize();up.set(0,1,0)}
  if(w.mode==='pit'){
    eye.set(0,1.015,.30).multiplyScalar(PLANE.scale).applyQuaternion(p.q).add(p.pos);if(!p.inp.aim&&!track)dir.copy(p.f).addScaledVector(p.u,-.05).normalize();
    const an=dir.angleTo(p.f);if(an>2.3)dir.lerp(p.f,1-2.3/an).normalize();mtx.lookAt(b.set(0,0,0),dir,p.u);q0.setFromRotationMatrix(mtx);w.pq=w.pq||q0.clone();w.pq.slerp(q0,ease(track?9:22,dt));c.quaternion.copy(w.pq);
    if(w.look.x||w.look.y)c.quaternion.multiply(q0.setFromAxisAngle(UP,w.look.x)).multiply(q0.setFromAxisAngle(a.set(1,0,0),w.look.y));c.position.copy(eye).add(jit(calm?0:p.shake*.012)).addScaledVector(p.u,-clamp((p.g-1)*.006,-.03,.05));return}
  w.d.lerp(dir,ease(p.inp.aim?16:6,dt)).normalize();w.u.lerp(up,ease(p.inp.aim?12:5,dt));w.u.addScaledVector(w.d,-w.u.dot(w.d)).normalize();
  if(w.look.x||w.look.y){dir.copy(w.d).applyAxisAngle(w.u,w.look.x);a.crossVectors(dir,w.u).normalize();dir.applyAxisAngle(a,w.look.y)}else dir.copy(w.d);
  const far=16.5+p.V*.022;eye.copy(p.pos).addScaledVector(dir,-far).addScaledVector(w.u,track?5:3.7);if(!calm&&p.shake>.05)eye.add(jit(p.shake*.13));eye.y=Math.max(eye.y,floorAt(eye.x,eye.z)+1.3);
  c.position.copy(eye);c.up.copy(w.u);c.lookAt(a.copy(eye).addScaledVector(dir,100))}

let W=1,H=1,scale=1;const pr=()=>Math.min(devicePixelRatio||1,[1,1.5,2,2][quality])*scale;
function rects(){if(views.length<2)return[[0,0,W,H]];if(W/H>1.15){const k=W/2;return[[0,0,k,H],[k,0,W-k,H]]}const k=H/2;return[[0,0,W,k],[0,k,W,H-k]]}
function resize(){W=innerWidth||1;H=innerHeight||1;if(!renderer)return;renderer.setPixelRatio(pr());renderer.setSize(W,H,false);composer.setPixelRatio(pr());composer.setSize(W,H);hud.resize(W,H,Math.min(devicePixelRatio||1,2))}
addEventListener('resize',resize);
function drawViews(r,rt){
  const R=rects(),k=pr();
  views.forEach((w,i)=>{const[x,y,vw,vh]=R[i],c=w.cam,p=w.p;c.aspect=vw/vh;c.updateProjectionMatrix();c.updateMatrixWorld();land.select(c.position);clouds.sort(c.position);fx.sort(c.position);
    const hgt=p.pos.y-floorAt(p.pos.x,p.pos.z),s=w.menu?26:hgt<90?lerp(34,120,smooth(0,60,c.position.distanceTo(p.pos)))*(views.length>1?.9:1):16,S=sun.shadow.camera;if(S.right!==s){Object.assign(S,{left:-s,right:s,top:s,bottom:-s});S.updateProjectionMatrix()}sun.target.position.copy(p.pos);sun.position.copy(p.pos).addScaledVector(SUN,500);sun.target.updateMatrixWorld();
    rt.viewport.set(Math.round(x*k),Math.round((H-y-vh)*k),Math.round(vw*k),Math.round(vh*k));rt.scissor.copy(rt.viewport);rt.scissorTest=true;r.setRenderTarget(rt);
    const pit=w.mode==='pit'&&!p.dead&&!w.menu,m=models[p.team];if(pit)c.layers.disable(1+p.team);else c.layers.enable(1+p.team);m.pit.visible=pit;m.canopy.visible=m.pilot.visible=m.parts.lid.visible=!pit;r.render(scene,c);
    if(pit){drawPanel(m,{ias:p.ias,alt:Math.max(0,p.pos.y),rpm:p.rpm,temp:p.temp,fuel:p.fuel,g:p.g,bank:p.bank,pitch:p.pitch,gearPos:p.gearPos,fire:p.burning>0});r.clearDepth();c.layers.set(1+p.team);c.near=.04;c.far=80;c.updateProjectionMatrix();r.render(scene,c);c.near=1;c.far=60000;c.updateProjectionMatrix();c.layers.set(0);c.layers.enable(1);c.layers.enable(2);m.pit.visible=false;m.canopy.visible=m.pilot.visible=m.parts.lid.visible=true}});
  rt.scissorTest=false;rt.viewport.set(0,0,rt.width,rt.height)}
function render(dt){
  time+=dt;sea.time.value=time;for(const[o,s]of spinners)o.rotation.y+=s*dt;for(const p of planes)dress(p,dt);if(!game.paused)fx.step(dt);
  for(const w of views)camera(w,dt);sound.ears=game.on?views.map(w=>({pos:w.cam.position,right:a.set(1,0,0).applyQuaternion(w.cam.quaternion).clone(),p:w.p,vel:w.p.vel,inside:w.mode==='pit'})):[];sound.update(planes,game.on&&!game.paused);
  if(feedT>0&&(feedT-=dt)<=0)$('feed').hidden=true;composer.render(dt);
  hud.begin();if(game.on){const R=rects();views.forEach((w,i)=>drawHud(w,R[i],game,planes,seen));if(views.length>1)hud.split(R[1])}}
let prev=0,slow=0,frames=0,warned=false;
function tick(dt){const n=Math.max(1,Math.ceil(dt*90));if(!game.paused)for(let i=0;i<n;i++)step(dt/n)}
function frame(t){requestAnimationFrame(frame);const real=clamp((t-prev)/1000||0,0,.25);prev=t;const dt=Math.min(real,.1);tick(dt);render(dt);
  frames++;if(real>.0235)slow++;if(frames>=75){if(slow>45&&!document.hidden){if(scale>.55){scale=Math.max(.5,scale-.14);resize()}else if(quality&&!warned&&game.on){warned=true;say('Running slowly. Try a lower graphics setting in the menu')}}frames=slow=0}}
setInterval(()=>{ // keep flying online while the window is hidden or covered and the browser stops drawing
  const t=performance.now();if(game.mode!=='online'||t-prev<400)return;if(document.hidden)keys.clear();const s=Math.min(t-prev,2000)/1000;prev=t;for(let i=0;i<Math.round(s*60)&&game.on;i++)step(1/60)},500);

/* ───────── start up ───────── */
initNet({start:()=>start('online'),toMenu,say,reset:resetMatch,damage,lost,over:()=>game.over});
initInput({on:()=>game.on,blocked:()=>!$('pause').hidden||!$('end').hidden,mouseView,unlocked:()=>noLock,grab,action,mute:()=>mute(),escape:()=>{if(!$('end').hidden)toMenu();else pause($('pause').hidden)}});
const mute=()=>{$('bMute').textContent=sound.toggle()?'Sound on':'Sound off'};
const whenReady=f=>()=>{if(scene)f()};
$('bSplit').onclick=whenReady(()=>start('split'));$('bBot').onclick=whenReady(()=>start('bot'));$('bOnline').onclick=whenReady(()=>{if(joinCode()){history.replaceState(null,'',location.pathname+location.search);$('bJoin').hidden=true}connect(true)});$('bJoin').onclick=whenReady(()=>connect(false));
$('bMenu').onclick=()=>pause($('pause').hidden);$('bResume').onclick=()=>pause(false);$('bQuit').onclick=$('bLeave').onclick=toMenu;$('bMute').onclick=e=>{mute();e.target.blur()};$('bAgain').onclick=()=>{if(game.mode==='online')resetMatch(net.m+1);else start(game.mode)};
$('bCopy').onclick=async e=>{const b=e.target,l=$('link');l.select();try{await navigator.clipboard.writeText(l.value);b.textContent='Copied'}catch{b.textContent='Press Ctrl+C';return}b.blur();setTimeout(()=>b.textContent='Copy link',2000)};
$('bJoin').hidden=!joinCode();addEventListener('hashchange',()=>{if(!game.on)$('bJoin').hidden=!joinCode()});
async function boot(){
  const fail=t=>{$('load').innerHTML=`<p>${t}</p>`};
  try{renderer=makeRenderer($('gl'),quality)}catch(e){fail('This browser has no 3D graphics (WebGL). Turn on hardware acceleration in its settings, or try another browser.');throw e}
  let tex;try{[tex]=await Promise.all([loadAssets(f=>{$('loadBar').style.width=f*100+'%'}),Promise.race([Promise.all(['900 40px "Saira Stencil One"','600 20px "Saira Semi Condensed"'].map(f=>document.fonts.load(f))),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})])}catch(e){fail('The game files could not load. Check your connection and reload the page.');throw e}
  $('loadT').textContent='Building the islands…';await new Promise(r=>setTimeout(r,30));
  const s=new T.Scene();sun=makeSky(renderer,s);sun.castShadow=true;sun.shadow.mapSize.setScalar([1024,2048,2048,4096][quality]);sun.shadow.bias=-.0003;sun.shadow.normalBias=.045;Object.assign(sun.shadow.camera,{near:5,far:1200});sun.layers.enableAll();
  land=buildTerrain(s,tex,quality,renderer);sea=buildSea(s,tex,land.tD);clouds=buildClouds(s,tex,quality);models=[makeModel(0),makeModel(1)];makeBase(s,tex,0,models[0]);makeBase(s,tex,1,models[1]);
  models.forEach((m,i)=>{m.g.traverse(o=>o.layers.set(1+i));s.add(m.g);m.g.visible=false});fx=new Effects(s,tex,sound);guns=new Guns(s,fx,sound);hud.init(tex);scene=s;
  composer=makeComposer(renderer,quality,drawViews);toMenu();render(.016);$('load').hidden=true;$('modes').hidden=false;requestAnimationFrame(t=>{prev=t;requestAnimationFrame(frame)});window.rivalRunways.ready=true}
window.rivalRunways={RULES,game,net,opt,tick,step,render,start,toMenu,turnAim,ground,keys,kill,get planes(){return planes},get views(){return views},get scale(){return scale},get fx(){return fx},get info(){return renderer.info}};
boot()
