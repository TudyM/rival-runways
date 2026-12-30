/* The game: menu, cameras, rules shared by all modes, and the frame loop that ties the other files together. */
import * as T from 'three';
import {$,V3,Q,clamp,lerp,smooth,rnd,ease,jit,store,calm,coarse,UP,TEAM} from './util.js';
import {RULES,GUNS,BOTS} from './config.js';
import {PLANES,ORDER,BARS,PAINTS} from './planes.js';
import {makeSky,SUN,TIMES,timeKey,A} from './atmos.js';
import {loadAssets} from './assets.js';
import {buildTerrain,buildSea,buildGrass,ground,floorAt,decks} from './terrain.js';
import {initClouds,buildPuffs,inside} from './clouds.js';
import {makeModel,poseModel,drawPanel,setDetail} from './model.js';
import {makeBase,solids,spinners,turrets} from './base.js';
import {makeRenderer,Pipeline,GLASS} from './post.js';
import {Plane,step as flyStep,think} from './flight.js';
import {Effects,Streaks} from './fx.js';
import {Guns} from './weapons.js';
import {planScenery,buildScenery,bridge} from './scenery.js';
import {Weather} from './weather.js';
import {Sound} from './audio.js';
import {hud,drawHud,keyName} from './hud.js';
import {opt,keys,btn,read,turnAim,initInput,ACTIONS} from './input.js';
import {net,connect,netStep,dropNet,initNet,joinCode,note} from './net.js';
import {MODES,modeOf,COURSES,clock} from './modes.js';
import {initMenu,showMenu,medals,award,rankOf} from './menu.js';

const quality=clamp(+store.get('rr-quality',coarse?'0':'2')|0,0,3);
const load=k=>{try{return JSON.parse(store.get('rr-'+k,'null'))}catch{return null}},save=(k,v)=>store.set('rr-'+k,JSON.stringify(v));
/* ───────── state ───────── */
const pick={mode:store.get('rr-mode','dogfight'),variant:store.get('rr-variant','strait'),plane:PLANES[store.get('rr-plane')]?store.get('rr-plane'):'kestrel',plane2:PLANES[store.get('rr-plane2')]?store.get('rr-plane2'):'javelin',how:'solo',paint:PAINTS[store.get('rr-paint')]?store.get('rr-paint'):'standard',rival:store.get('rr-rival','none'),level:BOTS[store.get('rr-bot')]?store.get('rr-bot'):'normal'};
let planes=[],views=[],feedT=0,bumpT=0,seenT=0,flakT=0,time=0,locked=false,noLock=false,mode=null,queue=[],extraSolids=[],things=[];
let town,weather,scene,renderer,pipe,sun,land,sea,grass,puffs,fx,guns,streaks,pitScene,pitSun,basesOn=true;const sound=new Sound(),pool={};
const a=new V3(),b=new V3(),q0=new Q();
const game={on:false,how:'',over:false,paused:false,waiting:false};
/** What the modes see. */
const g={
  targets:[],floats:[],shout:null,get planes(){return planes},get views(){return views},get time(){return time},get fx(){return fx},get guns(){return guns},sound,
  get solo(){return game.how==='solo'&&!planes.some(p=>p.bot&&p.rival)},get rival(){return planes.some(p=>p.rival)},get online(){return game.how==='online'},get host(){return net.host},get variant(){return pick.variant},load,save,
  best:()=>medals.best[key()],keyFor:k=>keyName(views[0],k),
  add(o){scene.add(o);things.push(o);return o},addTarget(t){g.targets.push(t);return t},removeTarget(t){t.gone=t.dead=true;g.targets=g.targets.filter(q=>q!==t);const o=t.obj||(t.m&&t.m.g);if(o)scene.remove(o)},
  deck(d){decks.push(d);return d},solid(s){extraSolids.push(s)},later(s,f){queue.push([s,f])},
  say(t){$('feed').textContent=t;$('feed').hidden=false;feedT=3.4},big(t,s=''){g.shout={t:String(t),s,k:0}},float(p,t,c){g.floats.push({p:new V3().copy(p),t,c,k:0})},beep(k,n){sound.beep(k,n)},
  addPlane(team,type,o={}){const p=new Plane(team,type);p.lane=o.lane||0;p.name=o.name||'';if(o.ai){p.bot={t:rnd(9),brk:0,burst:0,side:1};p.auto=true;p.level=BOTS[o.level||'normal']}if(o.rival)p.rival=true;p.paint=o.paint||'standard';p.model=getModel(type,team,o.own,p.paint);planes.push(p);return p},
  removePlane(p){putModel(p);planes=planes.filter(q=>q!==p)},
  keyName(p,k){return keyName(views.find(w=>w.p===p)||views[0],k)},remove(o){scene.remove(o);things=things.filter(q=>q!==o)},capture(f){snaps.push(f)},nose(p,c){c.position.copy(p.pos).addScaledVector(p.f,5).addScaledVector(p.u,.6);c.up.copy(p.u);c.lookAt(a.copy(c.position).addScaledVector(p.f,100));c.updateProjectionMatrix();c.updateMatrixWorld();c.matrixWorldInverse.copy(c.matrixWorld).invert()},
  reaim(p){const w=views.find(w=>w.p===p);if(w)resetAim(w)},damage,strike,onHit,kill,finish,
  pop(t){popTarget(t)}
};
const key=()=>pick.mode+(modeOf(pick.mode).variants?'-'+pick.variant:'');
function getModel(type,team,own,paint='standard'){const fine=own&&quality>1?2:1,k=type+team+fine+paint,L=pool[k]||(pool[k]=[]);let m=L.find(m=>!m.busy);if(!m){setDetail(fine);m=makeModel(type,team,paint);setDetail(1);L.push(m)}m.busy=true;if(m.g.parent!==scene)scene.add(m.g);return m}
function putModel(p){if(p.model){p.model.busy=false;p.model.g.visible=false;scene.remove(p.model.g);p.model=null}}

/* ───────── damage and losses ───────── */
const ev={ // what the physics reports back
  crash:p=>kill(p,'crash'),hurt:(p,n)=>damage(p,n,null,true),solid:p=>{const f=([x,y,z,w,h,d])=>Math.abs(p.pos.x-x)<w+3&&Math.abs(p.pos.z-z)<d+3&&p.pos.y<y+h+1&&p.pos.y>y-9;return solids.some(f)||extraSolids.some(f)},
  touch:(p,vy)=>{sound.thud(p.pos,p.belly?2:.8);p.shake=1;mode&&mode.touch&&mode.touch(p,vy);for(let i=0;i<(p.belly?26:12);i++)fx.puff(a.copy(p.pos).add(b.set(rnd(3,-3),-2,rnd(3,-3))),b.copy(p.vel).multiplyScalar(.25).add(jit(3)),p.belly?{size:.3,grow:.4,life:.6,color:[6,3.2,1],glow:1,alpha:1,grav:9}:{size:.8,grow:3.4,life:1.1,color:[.75,.74,.72],alpha:.45})},
  wire:p=>{sound.thud(p.pos,2);p.shake=1.4},towed:p=>{p.jump=true}};
function damage(p,n,by,quiet){
  if(p.dead||game.over||p.remote||p.hold)return;n*=(by&&mode&&mode.harm)||1;p.hp-=n/p.spec.tough;if(!quiet){p.hurt=Math.min(1,p.hurt+.45);p.shake=Math.max(p.shake,.6);sound.hitBy(p.pos)}if(by){p.lastBy=time;p.by=by}
  const r=Math.random(),k=r<.3?'engine':r<.66?'wings':r<.86?'tail':'tank';p.parts[k]=Math.max(0,p.parts[k]-n/p.spec.tough/60*rnd(1.35,.45));if(k==='wings')p.bias=clamp(p.bias+rnd(.5,-.5),-1,1);
  if(!p.burning&&(p.parts.engine<.45||p.parts.tank<.55)&&Math.random()<n*.012)p.burning=1;
  if(p.hp<=0)kill(p,by||p.lastBy>time-9?'shot':'flak',by||p.by)}
function kill(p,how,by){if(p.dead)return;if(how==='crash'&&p.lastBy>time-9)how='shot';if(how==='shot')by=by||p.by;p.hp=0;p.dead=mode?mode.respawnTime:4;p.deaths++;lost(p,how,by)}
function lost(p,how,by){ // shared by local and online losses
  p.how=how;if(p.remote)p.dead=1;const m=p.model;m.g.position.copy(p.pos);m.g.quaternion.copy(p.q);const low=p.pos.y<floorAt(p.pos.x,p.pos.z)+7;
  if(low){if(ground(p.pos.x,p.pos.z)<0)fx.splash(p.pos,2.4);fx.explode(p.pos,1.2);p.wreck=null}else p.wreck=fx.wreck(m,p.vel);p.inp.fire=false;p.by=null;
  const nm=q=>q.name||(planes.length>2?(views.some(w=>w.p===q)?'You':TEAM[q.team].name+' '+q.spec.name):TEAM[q.team].name);if(mode&&mode.fight)g.say(how==='shot'&&by?`${nm(by)} shot down ${nm(p)}`:how==='shot'?`${nm(p)} was shot down`:how==='flak'?`${nm(p)} was hit by ground fire`:`${nm(p)} crashed`);
  if(by&&views.some(w=>w.p===by)){sound.beep('kill');const w=views.find(w=>w.p===by);w.kick=1;g.float(p.pos,'Kill','#ffc95c');bonus(w)}mode&&mode.lost(p,how,by)}
/** Several in a row deserve a shout. */
function bonus(w){slowmo=.6;w.run=time-(w.last??-99)<14?(w.run||1)+1:1;w.last=time;const n=['','','Double kill','Triple kill','Four in a row','Unstoppable'][Math.min(w.run,5)];if(n&&views.length===1){g.big(n);sound.beep('streak',w.run)}}
function onHit(by,e,q){const n=q.dmg*(by.bot?by.level.damage:1);fx.hit(a.copy(e.pos).add(jit(2.2)).addScaledVector(e.vel,.01),q.kind);by.mark=.16;if(views.some(w=>w.p===by))sound.hitting(by.pos,q.kind);if(e.remote)by.dealt+=n;else damage(e,n,by)}
function popTarget(t){if(t.dead)return;t.dead=true;if(t.obj)t.obj.visible=false;for(let i=0;i<16;i++)fx.puff(a.copy(t.pos).add(jit(4)),jit(13),{size:rnd(1.3,.5),grow:.7,life:rnd(1.5,.6),color:t.gold?[1.6,1.1,.3]:[[.75,.2,.14],[.16,.36,.7],[.24,.48,.27],[.86,.56,.16]][t.i%4||0],alpha:.95,grav:7,drag:1.6});sound.pop(t.pos)}
function strike(t,n,by,pos,kind){if(t.dead)return;const me=by&&views.some(w=>w.p===by);if(by){by.mark=.16;if(me)sound.hitting(by.pos,kind)}if(by&&by.bot)n*=by.level.damage;t.hp-=n;if(t.hp>0)return;if(t.balloon){popTarget(t);if(mode.popped&&by)mode.popped(t,by);return}t.dead=true;t.hp=0;if(me){const w=views.find(w=>w.p===by);w.kick=1;sound.beep('kill');bonus(w)}if(t.m){t.m.g.visible=false}mode.down&&mode.down(t,by)}
function flak(dt){ // base guns keep attackers from camping a runway
  flakT-=dt;const go=flakT<=0;if(go)flakT=.13;
  for(const p of planes){const base=1-p.team,z=TEAM[base].sign*RULES.baseZ;p.flak=basesOn&&!p.dead&&!p.gone&&!p.hold&&Math.hypot(p.pos.x,p.pos.z-z,p.pos.y-RULES.padY)<RULES.flakRange;if(!p.flak)continue;
    turrets[base].forEach(t=>{const d=a.copy(p.pos).addScaledVector(p.vel,p.pos.distanceTo(t.pos)/700).sub(t.pos);t.g.rotation.order='YXZ';t.g.rotation.y=Math.atan2(-d.x,-d.z)+(t.flip?Math.PI:0);t.g.rotation.x=Math.asin(d.y/d.length());
      if(go&&Math.random()<.65)guns.add(t.pos,d.normalize().add(jit(.022)).normalize().multiplyScalar(700),null,false,0,1.6)});
    if(go&&Math.random()<.4){b.copy(p.pos).add(jit(28));fx.puff(b,jit(1),{size:1.6,grow:2.6,life:2.6,color:[.035,.032,.03],alpha:.85,drag:3});fx.puff(b,jit(1),{size:2.2,grow:.5,life:.1,color:[7,3.4,1],glow:1,alpha:1});sound.flakAt(b)}
    if(go&&!p.remote&&Math.random()<.42)damage(p,RULES.flakDps*.31)}}
function visible(p,e){ // can one pilot see the other? clouds and mountains hide you
  if(e.dead||e.gone)return false;const L=p.pos.distanceTo(e.pos);if(L<260)return true;let fog=0;for(let i=1;i<10;i++){a.copy(p.pos).lerp(e.pos,i/10);if(!p.grounded&&!e.grounded&&a.y<ground(a.x,a.z))return false}
  for(let i=0;i<=12;i++)fog+=inside(a.copy(p.pos).lerp(e.pos,i/12))*(i===0||i===12?1:.5);return fog<.75}
function nearestFoe(p){let m=1e12,r=null;for(const e of planes)if(e.team!==p.team&&!e.dead&&!e.gone){a.copy(e.pos).sub(p.pos);const L=a.length(),d=L*(1.9-a.dot(p.f)/Math.max(L,1)*.9)*(e===p.target?.8:1);if(d<m){m=d;r=e}}return r}

/* ───────── starting, stopping ───────── */
const setScheme=(w,i)=>{if(!w.p)return;w.scheme=game.how==='split'?(i?'red':opt.mouse?'mouse':'blue'):opt.mouse?'mouse':'keys';w.p.inp.aim=null;resetAim(w)};
function resetAim(w){const f=a.copy(w.p.f);if(w.p.grounded)f.y=0;f.normalize();if(f.z>.9999)w.aim.setFromAxisAngle(UP,Math.PI);else w.aim.setFromRotationMatrix(new T.Matrix4().lookAt(new V3(),f,UP))}
const newView=p=>({p,cam:new T.PerspectiveCamera(62,1,1,60000),mode:'chase',aim:new Q(),aimDir:new V3(),d:p.f.clone(),u:new V3(0,1,0),look:{x:0,y:0},wheel:0,first:true,fov:62,kick:0,acc:0,V0:0});
function clear(){for(const p of planes)putModel(p);planes=[];for(const o of things)scene.remove(o);things=[];for(const t of g.targets){const o=t.obj||(t.m&&t.m.g);if(o)scene.remove(o)}g.targets=[];g.floats=[];g.shout=null;decks.length=2;extraSolids=[];queue=[];guns&&guns.clear();fx&&fx.clear()}
function begin(){ // builds the chosen mode from scratch
  clear();const def=modeOf(pick.mode),solo=game.how==='solo',mk=(team,type,o)=>g.addPlane(team,type,{...o,own:true});game.over=false;seenT=0;
  const me=mk(game.how==='online'?net.seat:0,pick.plane,{paint:pick.paint});let other=null;
  if(game.how==='split')other=mk(1,pick.plane2);
  else if(game.how==='online'){other=g.addPlane(1-net.seat,net.g&&PLANES[net.g.ty]?net.g.ty:'kestrel',{paint:net.g&&PAINTS[net.g.pa]?net.g.pa:'standard'});other.remote=true;other.gone=!net.up;if(!net.up)other.dead=1}
  else if(def.vs&&(!def.rival||pick.rival!=='none')){const lv=def.rival?pick.rival:pick.level;other=g.addPlane(1,ORDER[Math.floor(rnd(ORDER.length-.01))],{ai:true,level:lv,rival:true})}
  planes.sort((x,y)=>x.team-y.team);const old=views;views=(game.how==='split'?planes:[me]).map(newView);views.forEach((w,i)=>{if(old[i]&&!old[i].menu)w.mode=old[i].mode});views.forEach(setScheme);
  mode=game.waiting?new Free(g):new def.make(g);basesOn=mode.bases;mode.start();$('tX').hidden=!mode.special;for(const p of [...planes])if(!p.remote){p.auto=!!p.bot||(coarse&&game.how!=='split');mode.place(p)}views.forEach(resetAim);showScore();sound.music(mode.fight?'fight':'calm')}
/** Waiting for a friend: just fly. */
class Free{constructor(){this.bases=false;this.fight=false;this.respawnTime=2;this.t=0}start(){}step(){}place(p){p.airStart(0,600,TEAM[p.team].sign*2600,p.team?Math.PI:0)}status(){return['Waiting for your friend','Fly around while you wait']}prompt(){return''}marks(){return[]}scores(){return null}lost(){}respawn(){return true}bot(){return{}}}
function start(how){
  sound.start();keys.clear();btn.fire=btn.zoom=false;pick.how=how;Object.assign(game,{on:true,how,over:false,paused:false,waiting:how==='online'&&!net.up});store.set('rr-mode',pick.mode);store.set('rr-variant',pick.variant);begin();
  for(const id of['menu','end','pause','feed'])$(id).hidden=true;$('bar').hidden=false;$('touch').hidden=!coarse||how==='split';$('tX').hidden=!mode.special;document.activeElement&&document.activeElement.blur();resize();grab()}
function toMenu(){
  if(game.how==='online')dropNet();Object.assign(game,{on:false,over:false,how:'',paused:false,waiting:false});if(document.pointerLockElement)document.exitPointerLock();mode=null;clear();basesOn=true;hangar();for(const id of['score','bar','end','touch','feed','invite','pause'])$(id).hidden=true;showMenu();sound.music('menu');resize()}
function hangar(){for(const p of planes)putModel(p);planes=[];const p=g.addPlane(0,pick.plane,{own:true,paint:pick.paint});p.spawn(false);p.pos.x=0;views=[newView(p)];views[0].menu=true}
function pause(on){if(!game.on||game.over)return;game.paused=on&&game.how!=='online';$('pause').hidden=!on;keys.clear();btn.fire=btn.zoom=false;if(on){stopAsking();swapShow('pause');$('pauseT').textContent=game.how==='online'?'The match goes on':'Paused';if(document.pointerLockElement)document.exitPointerLock()}}
const mouseView=()=>game.on&&!game.over?views.find(w=>w.scheme==='mouse'):null;
/* Capturing the mouse. Browsers refuse it for about a second after Esc, and without a recent click. A refusal is therefore
   never final: keep asking for a moment, and hold the game on the pause screen rather than fly with a loose cursor. */
let asking=0,askUntil=0,resuming=false,ever=false,lostAt=-1e9;
function askLock(){clearTimeout(asking);asking=0;if(document.pointerLockElement)return;if(!game.on||game.over){stopAsking();return}
  const again=()=>{if(asking||document.pointerLockElement||!askUntil)return;if(performance.now()<askUntil){asking=setTimeout(askLock,120);return}
    const clicked=!navigator.userActivation||navigator.userActivation.isActive,res=resuming;stopAsking();
    if(!ever&&clicked){noLock=true;if(res)pause(false)} // this page may never capture the mouse: steer by where the cursor is instead
    else if($('invite').hidden&&!noLock)pause(true)};
  try{const r=$('hud').requestPointerLock();if(r&&r.catch)r.catch(again)}catch{again()}asked=again}
let asked=()=>{};
function stopAsking(){clearTimeout(asking);asking=askUntil=0;resuming=false;$('bResume').textContent='Keep flying'}
function grab(){if(!mouseView()||coarse)return false;if(document.pointerLockElement)return true;askUntil=performance.now()+2600;askLock();return true}
/** Leave the pause screen, but only once the mouse is ours again. */
function resume(){if($('pause').hidden)return;if(!mouseView()||coarse||noLock||document.pointerLockElement){pause(false);return}resuming=true;$('bResume').textContent='One moment…';grab()}
document.addEventListener('pointerlockerror',()=>asked());
document.addEventListener('pointerlockchange',()=>{const l=!!document.pointerLockElement;if(l){ever=true;noLock=false;const r=resuming;stopAsking();if(!game.on||game.over||(!$('pause').hidden&&!r))document.exitPointerLock();else if(r)pause(false)}else{lostAt=performance.now();if(locked&&mouseView()&&$('pause').hidden&&$('invite').hidden)pause(true)}locked=l});
function resetMatch(m){const was=pick.mode+pick.variant;net.m=m;$('end').hidden=true;game.waiting=!net.up;if(net.g&&!net.host&&net.g.mo){pick.mode=net.g.mo;pick.variant=net.g.va||pick.variant}begin();const d=modeOf(pick.mode);if(was!==pick.mode+pick.variant&&net.up)g.say(`Now playing: ${d.name}`);if(!$('pause').hidden)swapShow('pause');if(!coarse&&mouseView()&&!document.pointerLockElement&&$('pause').hidden)grab()}
/* Changing the game from the pause or end screen, without leaving the room. The host decides; a guest's choice travels to
   the host, who applies it for both. */
const wantV=()=>{const m=modeOf($('wMode').value);return m.variants?$('wVar').value:pick.variant};
function swapVar(v){const m=modeOf($('wMode').value);$('wVarL').hidden=!m.variants;if(m.variants){const s=$('wVar');s.textContent='';for(const[k,n]of m.variants){const o=document.createElement('option');o.value=k;o.textContent=n;s.append(o)}s.value=m.variants.some(q=>q[0]===v)?v:m.variants[0][0]}$('wGo').disabled=$('wMode').value===pick.mode&&wantV()===pick.variant&&$('wPlane').value===pick.plane}
function swapShow(where){const box=$('swap'),el=$(where);el.insertBefore(box,el.lastElementChild);const s=$('wMode');s.textContent='';for(const q of['Learn','Versus','Missions','Challenges']){const L=MODES.filter(m=>m.group===q&&(game.how==='solo'||m.vs));if(!L.length)continue;const G=document.createElement('optgroup');G.label=q;for(const m of L){const o=document.createElement('option');o.value=m.id;o.textContent=m.name;G.append(o)}s.append(G)}s.value=pick.mode;
  const p=$('wPlane');p.textContent='';for(const k of ORDER){const o=document.createElement('option');o.value=k;o.textContent=`${PLANES[k].name}, ${PLANES[k].role.toLowerCase()}`;p.append(o)}p.value=pick.plane;swapVar(pick.variant)}
$('wMode').onchange=()=>swapVar();$('wVar').onchange=()=>swapVar(wantV());$('wPlane').onchange=()=>swapVar(wantV());
$('wGo').onclick=()=>{const id=$('wMode').value,va=wantV();pick.plane=$('wPlane').value;store.set('rr-plane',pick.plane);if(game.how==='online'&&!net.host&&net.g){net.asked=(net.asked||0)+1;net.req=[id,va,net.asked]}$('pause').hidden=true;game.paused=false;
  if(game.how==='online'&&!net.host){$('end').hidden=true;g.say('Switching…');grab();return}
  pick.mode=id;pick.variant=va;if(game.how!=='online'){start(game.how);return}
  store.set('rr-mode',id);store.set('rr-variant',va);resetMatch(net.m+1);if(net.up)g.say(`Now playing: ${modeOf(id).name}`)};
function showScore(){const s=mode&&mode.scores();$('score').hidden=!s||!game.on;if(s){$('sB').textContent=s[0];$('sR').textContent=s[1]}}
/** Ends a round. o: {win, title, value, lines, scores, settle} */
function finish(o){
  if(game.over||!game.on)return;game.over=true;keys.clear();btn.fire=btn.zoom=false;const def=modeOf(pick.mode);let win=o.win,title=o.title,lines=(o.lines||[]).filter(Boolean),mine=views[0].p.team;
  if(o.scores){const[x,y]=o.scores;win=x===y?null:game.how==='split'?true:(x>y?0:1)===mine;title=x===y?'A draw':game.how==='split'?`${TEAM[x>y?0:1].name} wins`:win?'You win':'You lose';lines=[o.title2?`${o.title2[0]} against ${o.title2[1]}`:`${x} to ${y}`]}
  let got=null;if(game.how==='solo'&&o.value!==undefined&&(def.medal||def.medalFor)&&g.solo)got=award(key(),def.medalFor?def.medalFor(pick.variant):def.medal,o.value);
  if(o.scores&&game.how==='solo'&&win&&!def.rival)got=award(key(),{at:[1,2,3]},{easy:1,normal:2,ace:3}[pick.level]);
  const show=()=>{if(!game.over||!game.on)return;sound.beep(win===false?'lose':'fanfare');$('endT').textContent=title;const L=$('endL');L.textContent='';for(const l of lines){const d=document.createElement('p');d.textContent=l;L.append(d)}
    const Sh=$('endS');Sh.textContent='';Sh.hidden=!o.shots||!o.shots.length;for(const[u,t]of o.shots||[]){const f=document.createElement('figure'),i=new Image(),q=document.createElement('figcaption');i.src=u;i.alt=t;q.textContent=t;f.append(i,q);Sh.append(f)}
    const M=$('endM');M.hidden=!got;if(got){M.dataset.m=got.medal;$('endMT').textContent=(got.medal?['','Bronze','Silver','Gold'][got.medal]+' medal':'No medal yet')+(got.next?`. ${['Bronze','Silver','Gold'][got.medal]} at ${(def.fmt||String)(got.next)}`:'')+(got.record?'. New best!':'')}
    $('end').hidden=false;$('pause').hidden=true;$('bNext').hidden=!def.variants||game.how!=='solo';if(document.pointerLockElement)document.exitPointerLock()};
  g.later(o.settle??1.1,()=>{show();swapShow('end')});game.show=show}
function action(code){if(game.over)return;for(const w of views){const act=ACTIONS[w.scheme]&&ACTIONS[w.scheme][code],p=w.p;if(!act)continue;if(act==='view'){w.mode=w.mode==='chase'?'pit':'chase';w.first=true;continue}if(p.dead)continue;
    if(act==='engine')p.toggleEngine();if(act==='flaps')p.cycleFlaps();if(act==='gear')p.toggleGear();if(act==='special'){if(mode&&mode.special&&mode.use&&!p.hold)mode.use(p);continue}sound.click(p.pos)}}

/* ───────── rules, one physics step ───────── */
function step(dt){
  time+=dt;for(const q of queue)q[0]-=dt;for(const q of queue.filter(q=>q[0]<=0)){queue=queue.filter(k=>k!==q);q[1]()}
  if(game.on&&mode){
    for(const w of views){if(game.over){w.p.inp.fire=false;w.p.inp.thr=0;w.p.inp.boost=false}else read(w.scheme,w.p,w,dt)}
    seenT-=dt;const look=seenT<=0;if(look)seenT=.25;
    for(const p of planes){if(look){p.target=nearestFoe(p);p.sees=p.target?visible(p,p.target):false;if(!p.bot&&views.some(w=>w.p===p))for(const e of planes)if(e.team!==p.team)e['seen'+p.team]=visible(p,e)}
      if(p.target&&(p.target.dead||p.target.gone))p.target=null}
    for(const p of planes)if(p.bot){const o=mode.bot(p)||{};p.aimed=o.foe;if(!('foe' in o))o.foe=p.target;o.level=p.level;o.seen=o.sure||p.sees;o.chased=o.chased||planes.find(e=>e.team!==p.team&&!e.dead&&e.pos.distanceTo(p.pos)<600);think(p,dt,o);if(game.over)p.inp.fire=false}
    for(const p of [...planes]){if(p.remote)continue;
      if(p.reset>0&&(p.reset-=dt)<=0&&!p.dead){mode.place(p);g.reaim(p)}
      if(p.dead){p.dead-=dt;if(p.wreck&&p.wreck.visible)p.pos.copy(p.wreck.position);if(p.dead<=0){if(game.over||!mode.respawn(p))p.dead=.01;else{p.dead=0;mode.place(p);g.reaim(p)}}}else flyStep(p,dt,ev)}
    if(game.how==='online'){netStep(dt,planes);if(!game.on)return}
    for(const p of planes){p.acc=p.acc||new V3();p.ov=p.ov||p.vel.clone();a.copy(p.vel).sub(p.ov).divideScalar(dt||1);if(a.length()>130)a.set(0,0,0);p.acc.lerp(a,ease(9,dt));p.ov.copy(p.vel)}
    for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++){const x=planes[i],y=planes[j];if(x.dead||y.dead||x.gone||y.gone||x.hold||y.hold||time<bumpT||x.pos.distanceTo(y.pos)>8.5||(!mode.fight&&!x.bot&&!y.bot))continue;bumpT=time+1.2;g.say('Mid-air collision');sound.thud(x.pos,3);for(let i=0;i<4;i++)fx.hit(a.copy(x.pos).lerp(y.pos,.5),1);const n=a.copy(x.pos).sub(y.pos).normalize().clone();for(const[p,s,o]of[[x,1,y],[y,-1,x]])if(!p.remote){p.pos.addScaledVector(n,s*4);p.vel.addScaledVector(n,s*14);p.wr+=s*3;damage(p,38,o.team!==p.team?o:null)}}
    for(const p of planes)if(!p.dead&&!p.gone&&!game.over){let e=p.bot&&p.aimed||p.target;if(!p.bot&&g.targets.length&&(!e||e.pos.distanceTo(p.pos)>GUNS.assistRange)){let m=GUNS.assistRange;for(const t of g.targets)if(!t.dead&&!t.ghost&&t.team!==p.team){const d=t.pos.distanceTo(p.pos);if(d<m&&a.copy(t.pos).sub(p.pos).normalize().dot(p.f)>.985){m=d;e=t}}}if(!mode.noGuns)guns.fire(p,e,dt,p.bot?p.level.skill*.6:1)}
    if(basesOn)flak(dt);if(!game.over&&(game.how!=='online'||net.up||game.waiting)){mode.t+=dt;mode.step(dt)}}
  guns.step(dt,g)}

/* ───────── picture ───────── */
function dress(p,dt){
  const m=p.model;if(!m)return;m.g.visible=!p.dead&&!p.gone;if(!m.g.visible)return;m.g.position.copy(p.pos);m.g.quaternion.copy(p.q);const mine=views.some(w=>w.p===p);
  poseModel(m,{a:p.a,e:p.e,r:p.r_,flapPos:p.flapPos,gearPos:p.gearPos,rpm:p.rpm,boost:p.boost},dt);m.flashes.forEach(f=>{f.visible=p.flash>0;if(f.visible){f.scale.setScalar(rnd(1.9,.9)*(p.shell?1.35:1));f.material.rotation=rnd(6)}});
  p.smokeT-=dt;if(p.smokeT>0||game.paused)return;p.smokeT=.028;const at=(f,r,u)=>a.copy(p.pos).addScaledVector(p.f,f).addScaledVector(p.r,r).addScaledVector(p.u,u);
  if(p.engine==='start'&&!p.spec.jet&&Math.random()<.5)for(const s of[1,-1])fx.puff(at(2.6,s*.75,.3),b.copy(p.r).multiplyScalar(s*3).addScaledVector(p.f,-5),{size:.28,grow:4.5,life:1.1,color:[.3,.3,.32],alpha:.5});
  if(p.boost&&!p.grounded)fx.puff(at(-5,0,0),b.copy(p.vel).multiplyScalar(.6),{size:.32,grow:4,life:.7,color:p.spec.jet?[.8,.8,.85]:[.18,.17,.17],alpha:.22});
  if(p.burning>0){fx.puff(at(1.6,0,0),b.copy(p.vel).multiplyScalar(.55),{size:.95,grow:1.2,life:.34,color:[5,1.9,.35],glow:1,alpha:.95});fx.puff(at(-1,0,.2),b.copy(p.vel).multiplyScalar(.2),{size:1.1,grow:5,life:2.8,color:[.05,.045,.04],alpha:.75,grav:-1.5})}
  else if(p.hp<55||p.parts.engine<.6){const k=clamp(1-Math.min(p.hp/55,p.parts.engine/.6));if(Math.random()<.35+k)fx.puff(at(-1,0,.1),b.copy(p.vel).multiplyScalar(.12),{size:.6+k*.5,grow:4.5,life:1.4+k*1.6,color:k>.55?[.08,.075,.07]:[.38,.37,.36],alpha:.3+k*.4,grav:-.8})}
  if(p.parts.tank<.7&&p.fuel>0&&!p.grounded)fx.puff(at(-2,1.2,-.4),b.copy(p.vel).multiplyScalar(.3),{size:.22,grow:4,life:.8,color:[.8,.82,.85],alpha:.28});
  const sp=p.spec.look.wing.span*1.18;if(!p.grounded&&p.g>4){const s=clamp((p.g-4)/3);for(const k of[-1,1])for(let i=0;i<2;i++)fx.puff(at(-.4-i*.5*p.V*.028,k*sp,.6),b.set(0,0,0),{size:.12,grow:3.4,life:.6+s*.6,color:[.95,.96,1],alpha:.45*s,drag:3});if(p.g>5.5)for(const k of[-1,1])fx.puff(at(.2,k*rnd(4,1.4),.9),b.copy(p.vel).multiplyScalar(.75),{size:.8,grow:1.6,life:.22,color:[.95,.96,1],alpha:.26*s})}
  const h=p.pos.y-floorAt(p.pos.x,p.pos.z);if(!p.grounded&&h<24&&p.V>55){const wet=ground(p.pos.x,p.pos.z)<0,k=(1-h/24)*clamp(p.V/130);if(wet)for(const s of[-1,1]){at(-6-rnd(4),s*rnd(3.4,1),0).y=.3;fx.puff(a,b.set(rnd(3,-3),4+k*11,rnd(3,-3)).addScaledVector(p.vel,.18),{size:.7+k*1.1,grow:3.4,life:1.1+k*.7,color:[.86,.92,.95],alpha:.16+.32*k,grav:9})}else if(!wet&&Math.random()<k*1.2){at(-7,rnd(3,-3),0).y=floorAt(a.x,a.z)+.4;fx.puff(a,b.set(rnd(3,-3),3+k*5,rnd(3,-3)).addScaledVector(p.vel,.14),{size:.8,grow:4.5,life:1.7,color:[.44,.37,.26],alpha:.32*k})}}
  if(p.grounded&&p.V>16&&Math.abs(p.pos.x)>21&&!(p.floor>17))fx.dust(at(-1,rnd(2,-2),-2.1),.5);if(p.grounded&&p.belly&&p.V>4)for(let i=0;i<2;i++)fx.puff(at(rnd(1),rnd(.6,-.6),-1),b.copy(p.vel).multiplyScalar(.4).add(jit(4)),{size:.18,grow:.4,life:.45,color:[7,3.6,1.1],glow:1,alpha:1,grav:9})}
const eye=new V3(),dir=new V3(),up=new V3(),mtx=new T.Matrix4();
function camera(w,dt){
  const p=w.p,c=w.cam;c.near=1;
  if(w.menu){const t=calm?.75:time*.05+.75,R=(p.type==='rhino'||p.type==='comet'?16:13.6)*clamp(1640/innerWidth,1,1.45);c.position.set(p.pos.x+Math.sin(t)*R,p.pos.y+1.1+Math.sin(time*.1)*.7,p.pos.z-Math.cos(t)*R);c.up.set(0,1,0);a.copy(p.pos).add(b.set(0,.1,0));if(innerWidth>900)a.add(b.set(Math.cos(t)*.5,-.1,Math.sin(t)*.5));c.lookAt(a);c.fov=46;return}
  if(!dt)return;const near=p.dead?0:clamp(1-p.height/45)*clamp((p.V-55)/70),acc=(p.V-w.V0)/Math.max(dt,.001);w.V0=p.V;w.acc+=(clamp(acc,-25,25)-w.acc)*ease(2.5,dt);w.kick*=Math.exp(-dt*5);
  const z=w.zoomed?1:0,sp=clamp((p.V-55)/150),fv=lerp(w.mode==='pit'?72:lerp(58,80,Math.pow(sp,.8))+near*5+(p.boost?4:0)-w.kick*5,24,z);w.fov+=(fv-w.fov)*ease(z?12:5,dt);c.fov=w.fov;w.blur=p.dead||z?0:clamp(sp*.75+near*.55+(p.boost?.15:0),0,1.3);
  if(p.dead){w.blur=0;w.d.lerp(a.set(Math.sin(time*.25),-.22,Math.cos(time*.25)),ease(1.2,dt)).normalize();eye.copy(p.pos).addScaledVector(w.d,-46);eye.y=Math.max(eye.y,floorAt(eye.x,eye.z)+4);c.position.lerp(eye,ease(3.5,dt));c.up.set(0,1,0);c.lookAt(p.pos);w.first=true;return}
  const e=p.target,trackT=w.track&&(e&&e['seen'+p.team]?e.pos:(mode&&mode.marks(p)[0]||{}).pos),track=!!trackT;
  if(p.jump||w.first){w.d.copy(p.f);w.u.copy(UP);w.pd=null;if(p.jump&&w.scheme==='mouse')resetAim(w);p.jump=w.first=false;w.V0=p.V}
  if(!w.free){w.look.x*=1-ease(8,dt);w.look.y*=1-ease(8,dt)}
  if(p.inp.aim){dir.set(0,0,-1).applyQuaternion(w.aim);up.set(0,1,0).applyQuaternion(w.aim)}else{dir.copy(p.f);up.copy(p.u).multiplyScalar(.55).add(a.set(0,.45,0)).normalize()}
  if(track){dir.copy(trackT).sub(p.pos).normalize();up.set(0,1,0)}const buz=calm?0:Math.max(p.shake,near*.35,sp>.85?(sp-.85)*1.6:0);
  if(w.mode==='pit'){
    const E=p.spec.look.eye;eye.set(0,E[0],E[1]).multiplyScalar(p.spec.scale).applyQuaternion(p.q).add(p.pos);if(!p.inp.aim&&!track)dir.copy(p.f).addScaledVector(p.u,-.05).normalize();
    const an=dir.angleTo(p.f);if(an>2.3)dir.lerp(p.f,1-2.3/an).normalize();
    // the head turns from the nose to the aim and rides with the airframe: no lag against the cockpit, and no flip when looking straight up
    w.pr=track?9:(w.pr||60)+(60-(w.pr||60))*ease(4,dt);w.pd=w.pd||dir.clone();if(w.pd.dot(dir)<-.9)w.pd.copy(dir);w.pd.lerp(dir,ease(w.pr,dt)).normalize();w.head=w.head||new Q();w.head.setFromUnitVectors(p.f,w.pd).multiply(p.q);c.quaternion.copy(w.head);
    if(w.look.x||w.look.y)c.quaternion.multiply(q0.setFromAxisAngle(UP,w.look.x)).multiply(q0.setFromAxisAngle(a.set(1,0,0),w.look.y));c.position.copy(eye).add(jit(buz*.012)).addScaledVector(p.u,-clamp((p.g-1)*.006,-.03,.05)).addScaledVector(p.f,-clamp(w.acc*.004,-.06,.05));return}
  w.d.lerp(dir,ease(p.inp.aim?16:6,dt)).normalize();w.u.lerp(up,ease(p.inp.aim?12:5,dt));w.u.addScaledVector(w.d,-w.u.dot(w.d)).normalize();
  if(w.look.x||w.look.y){dir.copy(w.d).applyAxisAngle(w.u,w.look.x);a.crossVectors(dir,w.u).normalize();dir.applyAxisAngle(a,w.look.y)}else dir.copy(w.d);
  const big=p.spec.look.wing.span/5.65,far=(15.6+sp*2.4+clamp(w.acc,-8,14)*.22)*Math.pow(big,.7);eye.copy(p.pos).addScaledVector(dir,-far).addScaledVector(w.u,track?5:3.6);if(buz>.05)eye.add(jit(buz*.13));eye.y=Math.max(eye.y,floorAt(eye.x,eye.z)+1.3);
  c.position.copy(eye);c.up.copy(w.u);c.lookAt(a.copy(eye).addScaledVector(dir,100))}

let W=1,H=1,scale=1;const pr=()=>Math.min(devicePixelRatio||1,[1,1.5,2,2][quality])*scale;
function rects(){if(views.length<2)return[[0,0,W,H]];if(W/H>1.15){const k=W/2;return[[0,0,k,H],[k,0,W-k,H]]}const k=H/2;return[[0,0,W,k],[0,k,W,H-k]]}
function resize(){W=innerWidth||1;H=innerHeight||1;if(!renderer)return;renderer.setPixelRatio(pr());renderer.setSize(W,H,false);pipe.size(W,H,pr());hud.resize(W,H,Math.min(devicePixelRatio||1,2))}
addEventListener('resize',resize);
function draw(dt){
  const R=rects(),k=pr(),r=renderer;pipe.begin();
  views.forEach((w,i)=>{const[x,y,vw,vh]=R[i],c=w.cam,p=w.p,px=Math.round(x*k),py=Math.round((H-y-vh)*k),pw=Math.round(vw*k),ph=Math.round(vh*k);c.aspect=vw/vh;c.updateProjectionMatrix();c.updateMatrixWorld();land.select(c.position);if(puffs)puffs.sort(c.position);fx.sort(c.position);grass.update(c.position,time);streaks.update(w,p,dt);weather.view(w,w.menu||p.dead?b.set(0,0,0):p.vel,game.paused?0:dt);
    const hgt=p.pos.y-floorAt(p.pos.x,p.pos.z),s=w.menu?26:hgt<90?lerp(34,120,smooth(0,60,c.position.distanceTo(p.pos)))*(views.length>1?.9:1):18,S=sun.shadow.camera;if(S.right!==s){Object.assign(S,{left:-s,right:s,top:s,bottom:-s});S.updateProjectionMatrix()}sun.target.position.copy(p.pos);sun.position.copy(p.pos).addScaledVector(SUN,500);sun.target.updateMatrixWorld();
    const pit=w.mode==='pit'&&!p.dead&&!w.menu,m=p.model;if(pit)m.g.visible=false;
    if(pipe.fancy&&views.length<2&&c.position.y<2600){sea.u.ref.value=1;pipe.mirror(scene,c,sea,land)}else sea.u.ref.value=0;
    pipe.target(pipe.main,px,py,pw,ph);c.layers.set(0);r.shadowMap.autoUpdate=true;r.render(scene,c);r.shadowMap.autoUpdate=false;if(pipe.fancy)pipe.air(c,px,py,pw,ph);pipe.target(pipe.main,px,py,pw,ph);c.layers.set(GLASS);r.render(scene,c);
    if(pit){m.g.visible=true;m.pit.visible=true;m.canopy.visible=m.pilot.visible=m.parts.lid.visible=false;pitScene.add(m.g);drawPanel(m,{ias:p.ias,alt:Math.max(0,p.pos.y),rpm:p.rpm,temp:p.temp,fuel:p.fuel,g:p.g,bank:p.bank,pitch:p.pitch,gearPos:p.gearPos,fire:p.burning>0,jet:!!p.spec.jet});
      pitSun.position.copy(p.pos).addScaledVector(SUN,30);pitSun.target.position.copy(p.pos);pitSun.target.updateMatrixWorld();r.shadowMap.autoUpdate=true;r.clearDepth();c.near=.04;c.far=80;c.updateProjectionMatrix();c.layers.set(0);r.render(pitScene,c);r.shadowMap.autoUpdate=false;c.layers.set(GLASS);r.render(pitScene,c);c.near=1;c.far=60000;c.updateProjectionMatrix();scene.add(m.g);m.pit.visible=false;m.canopy.visible=m.pilot.visible=m.parts.lid.visible=true}
    c.layers.set(0);pipe.sun(i,c,px,py,pw,ph);pipe.speed(i,c,p,w.blur||0,px,py,pw,ph)});
  const u=pipe.grade.uniforms;u.split.value.set(views.length>1&&R[1][0]?.5:2,views.length>1&&!R[1][0]?1.5:0);pipe.finish(dt)}
function render(dt){
  sea.time.value=time;town.tick(time,views[0].cam.position);pipe.time.value=time;for(const[o,s]of spinners)o.rotation.y+=s*dt;for(const p of planes)dress(p,dt);if(!game.paused)fx.step(dt);weather.step(dt,views[0].cam.position,!game.paused);for(const p of planes)if(p.flash>0&&!p.dead&&(timeKey==='night'||timeKey==='storm'))weather.light(a.copy(p.pos).addScaledVector(p.f,7),.10);
  for(const w of views)camera(w,dt);sound.ears=game.on?views.map(w=>({pos:w.cam.position,right:a.set(1,0,0).applyQuaternion(w.cam.quaternion).clone(),p:w.p,vel:w.p.vel,inside:w.mode==='pit'})):[];sound.update(planes,game.on&&!game.paused,dt);
  if(feedT>0&&(feedT-=dt)<=0)$('feed').hidden=true;for(const f of g.floats)f.k+=dt;g.floats=g.floats.filter(f=>f.k<1.6);if(g.shout&&(g.shout.k+=dt)>2.6)g.shout=null;
  if(snaps.length){const w=views[0],k0=w.cam,md=w.mode,m=w.p.model;w.cam=new T.PerspectiveCamera(34,1,1,60000);g.nose(w.p,w.cam);w.mode='chase';m.g.visible=false;const bl=w.blur;w.blur=0;draw(0);w.blur=bl;m.g.visible=!w.p.dead;const c=document.createElement('canvas');c.width=400;c.height=225;const G=$('gl'),k=Math.max(400/G.width,225/G.height);c.getContext('2d').drawImage(G,200-G.width*k/2,112-G.height*k/2,G.width*k,G.height*k);const u=c.toDataURL('image/jpeg',.82);for(const f of snaps)f(u);snaps=[];w.cam=k0;w.mode=md}draw(dt);hud.begin();if(game.on){showScore();const R=rects();views.forEach((w,i)=>drawHud(w,R[i],game,g,mode));if(views.length>1)hud.split(R[1])}}
let snaps=[];let judged=false,seenF=0,lateF=0;let slowmo=0;let prev=0,slow=0,frames=0,warned=false;
function tick(dt){if(!scene)return;if(slowmo>0){slowmo-=dt;if(game.how==='solo'&&!calm)dt*=lerp(1,.32,smooth(0,.25,slowmo))}const n=Math.max(1,Math.ceil(dt*90));if(!game.paused&&!(askUntil&&game.how==='solo'&&ever))for(let i=0;i<n;i++)step(dt/n)}
function frame(t){requestAnimationFrame(frame);const real=clamp((t-prev)/1000||0,0,.25);prev=t;const dt=Math.min(real,.1);tick(dt);render(dt);
  // first visit: if the hangar already crawls on High, Medium is the better start
  if(!judged&&!game.on&&!document.hidden&&document.hasFocus()){seenF++;if(seenF>90)lateF+=real;if(seenF===210){judged=true;if(lateF/120>.034&&quality>1&&store.get('rr-quality')===null&&store.get('rr-fell')!=='1'){store.set('rr-fell','1');store.set('rr-quality','1');location.reload()}}}
  frames++;if(real>.0235)slow++;if(frames>=75){if(slow>45&&!document.hidden){if(scale>.55){scale=Math.max(.5,scale-.14);resize()}else if(quality&&!warned&&game.on){warned=true;g.say('Running slowly. Try a lower graphics setting in the menu')}}frames=slow=0}}
setInterval(()=>{ // keep flying online while the window is hidden or covered and the browser stops drawing
  const t=performance.now();if(game.how!=='online'||t-prev<400)return;if(document.hidden)keys.clear();const s=Math.min(t-prev,2000)/1000;prev=t;for(let i=0;i<Math.round(s*60)&&game.on;i++)step(1/60)},500);

/* ───────── start up ───────── */
initNet({start:()=>start('online'),toMenu,say:g.say,reset:resetMatch,damage,lost,over:()=>game.over,mode:()=>mode,planes:()=>planes,pick,title:()=>modeOf(pick.mode).name,known:t=>!!PLANES[t],playable:id=>MODES.some(m=>m.id===id&&m.vs),retype(p,ty,pa){putModel(p);p.type=ty;p.spec=PLANES[ty];p.paint=PAINTS[pa]?pa:'standard';p.model=getModel(ty,p.team,false,p.paint)}});
initInput({on:()=>game.on,blocked:()=>!$('pause').hidden||!$('end').hidden,mouseView,unlocked:()=>noLock,grab,action,mute:()=>mute(),escape:()=>{if(performance.now()-lostAt<400)return;if(!$('end').hidden)toMenu();else if($('pause').hidden)pause(true);else resume()}});
const mute=()=>{$('bMute').textContent=sound.toggle()?'Sound on':'Sound off'};
initMenu({pick,quality,opt,sound,fly(how){if(!scene)return;if(how==='online'){if(joinCode()){history.replaceState(null,'',location.pathname+location.search);$('bJoin').hidden=true}store.set('rr-mode',pick.mode);connect(true)}else start(how)},hangar(){if(scene&&!game.on)hangar()},schemes:()=>views.forEach(setScheme)});
$('bJoin').onclick=()=>{if(scene)connect(false)};$('bMenu').onclick=()=>$('pause').hidden?pause(true):resume();$('bResume').onclick=resume;$('bRestart').onclick=()=>{$('pause').hidden=true;game.paused=false;if(game.how==='online')resetMatch(net.m+1);else start(game.how)};$('bQuit').onclick=$('bLeave').onclick=toMenu;$('bMute').onclick=e=>{mute();e.target.blur()};
$('bAgain').onclick=()=>{if(game.how==='online')resetMatch(net.m+1);else start(game.how)};$('bNext').onclick=()=>{const V=Object.keys(COURSES);pick.variant=V[(V.indexOf(pick.variant)+1)%V.length];start(game.how)};
$('bCopy').onclick=async e=>{const b=e.target,l=$('link');l.select();try{await navigator.clipboard.writeText(l.value);b.textContent='Copied'}catch{b.textContent='Press Ctrl+C';return}b.blur();setTimeout(()=>b.textContent='Copy link',2000)};
$('bJoin').hidden=!joinCode();addEventListener('hashchange',()=>{if(!game.on)$('bJoin').hidden=!joinCode()});
async function boot(){
  const fail=t=>{$('load').innerHTML=`<p>${t}</p>`};
  try{renderer=makeRenderer($('gl'))}catch(e){fail('This browser has no 3D graphics (WebGL). Turn on hardware acceleration in its settings, or try another browser.');throw e}
  // if this graphics card cannot build the fancy shaders, drop to Medium by itself instead of showing a black screen
  renderer.debug.onShaderError=(gl,pr,vs,fs)=>{console.error(gl.getProgramInfoLog(pr),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));if(quality>1&&store.get('rr-fell')!=='1'){store.set('rr-fell','1');store.set('rr-quality','1');location.reload()}};
  let tex;try{[tex]=await Promise.all([loadAssets(f=>{$('loadBar').style.width=f*100+'%'}),Promise.race([Promise.all(['900 40px "Saira Stencil One"','600 20px "Saira Semi Condensed"'].map(f=>document.fonts.load(f))),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})])}catch(e){fail('The game files could not load. Check your connection and reload the page.');throw e}
  $('loadT').textContent='Building the islands…';await new Promise(r=>setTimeout(r,30));
  const s=new T.Scene();initClouds();sun=makeSky(renderer,s);sun.castShadow=true;sun.shadow.mapSize.setScalar([1024,2048,2048,4096][quality]);sun.shadow.bias=-.0003;sun.shadow.normalBias=.045;Object.assign(sun.shadow.camera,{near:5,far:1200});sun.layers.enableAll();
  planScenery();land=buildTerrain(s,tex,quality);sea=buildSea(s,tex,land.tD);grass=buildGrass(s,tex,quality);puffs=quality<2?buildPuffs(s,tex,quality):null;if(puffs)puffs.mesh.layers.set(GLASS);
  $('loadT').textContent='Rolling out the aircraft…';await new Promise(r=>setTimeout(r,20));const parked=[['kestrel','rhino','sparrow'],['javelin','sparrow','kestrel']];for(const t of[0,1])makeBase(s,tex,t,i=>makeModel(parked[t][i],t));
  town=buildScenery(s);fx=new Effects(s,tex,sound);guns=new Guns(s,fx,sound);streaks=new Streaks(s);weather=fx.weather=new Weather(s,renderer,sound,quality);sound.wet=weather.storm;hud.init(tex);pitScene=new T.Scene();pitScene.environment=s.environment;pitScene.environmentIntensity=A.env*.8;pitScene.fog=s.fog;pitSun=new T.DirectionalLight(sun.color,A.power);pitSun.castShadow=true;pitSun.shadow.mapSize.setScalar(1024);Object.assign(pitSun.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:5,far:60});pitSun.shadow.normalBias=.01;pitSun.shadow.bias=-.0006;pitSun.layers.enableAll();pitScene.add(pitSun,pitSun.target);
  scene=s;pipe=new Pipeline(renderer,quality,tex);toMenu();render(.016);$('load').hidden=true;$('modes').hidden=false;requestAnimationFrame(t=>{prev=t;requestAnimationFrame(frame)});window.rivalRunways.ready=true}
window.rivalRunways={bridge,camera,RULES,game,g,net,opt,pick,tick,step,render,start,toMenu,turnAim,ground,keys,kill,MODES,get mode(){return mode},get planes(){return planes},get views(){return views},get scale(){return scale},get fx(){return fx},get info(){return renderer.info},get pipe(){return pipe}};
boot()
