/* Online play: a direct browser-to-browser link (WebRTC through PeerJS). Each pilot simulates their own plane and sends
   its state 25 times a second. The shooter decides what hit and sends a running damage total, so lost packets never
   lose damage. The host is Blue. */
import * as T from 'three';
import {$,V3,Q,clamp,ease} from './util.js';
const PREFIX='rival-runways3-',q=new Q(),v=new V3(),w=new V3();
export const net={peer:null,conn:null,host:true,seat:0,m:0,n:0,up:false,g:null,last:null,at:0,heard:0,seenDealt:0,send:0};
const num=v=>typeof v==='number'&&isFinite(v),vec=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(num);
const good=g=>g&&typeof g==='object'&&vec(g.p,3)&&vec(g.q,4)&&vec(g.v,3)&&[g.n,g.h,g.d,g.x,g.m,g.th].every(num);
export const joinCode=()=>/^#[a-z0-9]{6}$/.test(location.hash)?location.hash.slice(1):'';
const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');
export const note=t=>{$(joinCode()?'joinNote':'onlineNote').textContent=t};
let api;export const initNet=a=>{api=a;addEventListener('pagehide',dropNet)};
export function dropNet(){const p=net.peer;net.peer=net.conn=net.g=null;if(p)p.destroy()}
function leave(msg){api.toMenu();note(msg)}
function wire(c){net.conn=c;net.g=net.last=null;net.req=0;net.asked=0;net.done=0;
  c.on('data',g=>{if(c!==net.conn)return;if(g&&g.full){leave('That game already has two pilots');return}if(!good(g)||(net.g&&g.n<=net.g.n))return;net.g=g;net.heard=performance.now()});
  c.on('close',()=>{if(c===net.conn){net.conn=net.g=null;if(!net.host)leave('Your friend left the game')}})}
export function connect(host){
  if(!window.Peer){note('The online library could not load. Reload the page');return}
  dropNet();const code=host?newCode():joinCode();let begun=false;note(host?'Setting up…':'Connecting…');const o=window.PEER_OPTIONS||{},P=net.peer=host?new Peer(PREFIX+code,o):new Peer(o);
  const begin=()=>{if(begun||net.peer!==P)return;begun=true;Object.assign(net,{host,seat:host?0:1,m:0,up:false,heard:performance.now()});note('');api.start()};
  const fail='Could not connect. Try again, or try another network',late=setTimeout(()=>{if(!begun&&net.peer===P){dropNet();note(fail)}},15000);
  P.on('open',()=>{if(net.peer!==P)return;if(host){clearTimeout(late);$('link').value=location.href.split('#')[0]+'#'+code;begin()}else{const c=P.connect(PREFIX+code,{reliable:false,serialization:'json'});wire(c);c.on('open',()=>{clearTimeout(late);begin()})}});
  if(host)P.on('connection',c=>{if(net.conn&&performance.now()-net.heard<5000){c.on('open',()=>{c.send({full:1});setTimeout(()=>c.close(),500)});return}net.heard=performance.now();wire(c)});
  P.on('disconnected',()=>{if(net.peer===P&&!P.destroyed)setTimeout(()=>{if(net.peer===P&&P.disconnected&&!P.destroyed)P.reconnect()},2000)});
  P.on('error',e=>{if(net.peer!==P)return;if(host&&e.type==='unavailable-id'&&!begun){clearTimeout(late);connect(true);return}if(begun)return;clearTimeout(late);dropNet();note(e.type==='peer-unavailable'?'That game has ended. Ask your friend for a new link':fail)})}
export function netStep(dt,planes){
  let me=planes[net.seat],re=planes[1-net.seat];if(net.g&&performance.now()-net.heard>8000){net.g=null;if(!net.host){leave('Lost the connection to your friend');return}net.conn=null}
  const g=net.g;$('invite').hidden=!!g||!net.host||api.over();
  if(!g){if(net.up){net.up=false;api.say('Your friend left');re.dead=1;re.gone=true;api.reset(net.m+1)}return share(me,dt)}
  if(!net.up){if(!net.host&&!g.mo)return;net.up=true;net.last=null;net.seenDealt=g.x;re.gone=false;re.dead=0;api.reset(Math.max(net.m,g.m)+(net.host?1:0));api.say('Your friend is here. Fight!')}
  planes=api.planes();me=planes[net.seat];re=planes[1-net.seat];if(g!==net.last){net.last=g;net.at=performance.now();if(net.host&&Array.isArray(g.rq)&&num(g.rq[2])&&g.rq[2]>net.done&&api.playable(g.rq[0])){net.done=g.rq[2];const was=api.pick.mode+api.pick.variant;api.pick.mode=g.rq[0];if(typeof g.rq[1]==='string')api.pick.variant=g.rq[1];api.reset(Math.max(net.m,g.m)+1);if(was!==api.pick.mode+api.pick.variant)api.say(`Your friend picked ${api.title()}`);planes=api.planes();me=planes[net.seat];re=planes[1-net.seat]}
    else if(g.m>net.m||(!net.host&&g.mo&&(g.mo!==api.pick.mode||g.va!==api.pick.variant))){api.reset(g.m);planes=api.planes();me=planes[net.seat];re=planes[1-net.seat]}if(typeof g.ty==='string'&&(g.ty!==re.type||(g.pa||'standard')!==re.paint)&&api.known(g.ty)&&re.asked!==g.ty+g.pa){re.asked=g.ty+g.pa;api.retype(re,g.ty,g.pa)}if(g.m===net.m&&g.z)api.mode().hear&&api.mode().hear(re,g.z);
    if(g.x>net.seenDealt&&!me.dead)api.damage(me,Math.min(g.x-net.seenDealt,60),re);net.seenDealt=g.x;
    re.hp=g.h;re.thr=clamp(g.th);re.grounded=!!g.g;re.belly=!!g.be;re.inp.fire=!!g.f;re.boost=!!g.bo;re.gear=!!g.gr;re.flaps=clamp(g.fl|0,0,2);re.engine=g.en===1?'on':g.en===2?'start':'off';re.burning=g.bu?1:0;re.parts.engine=g.pe===undefined?1:clamp(+g.pe||0);
    const d=g.m===net.m?g.d:0;if(d>re.deaths){re.deaths=d;api.lost(re,String(g.w),me)}else re.deaths=d;
    if(!g.k&&re.dead){re.dead=0;re.pos.fromArray(g.p);re.q.fromArray(g.q)}else if(g.k&&!re.dead)re.dead=1}
  if(!re.dead){const age=clamp((performance.now()-net.at)/1000+.04,0,.45);q.fromArray(g.q).normalize();v.fromArray(g.v);w.fromArray(g.p).addScaledVector(v,age);
    if(re.pos.distanceTo(w)>250)re.pos.copy(w);else re.pos.addScaledVector(re.vel,dt).lerp(w,ease(9,dt));re.q.slerp(q,ease(14,dt));re.axes();re.vel.copy(v);re.V=v.length();
    re.gearPos+=clamp((re.gear?1:0)-re.gearPos,-.4*dt,.4*dt);re.flapPos+=clamp([0,.4,1][re.flaps]-re.flapPos,-.3*dt,.3*dt);re.rpm+=((re.engine==='on'?re.spec.idle+re.thr*(re.spec.maxRpm-re.spec.idle):re.engine==='start'?220:0)-re.rpm)*ease(2.5,dt);if(re.engine==='start')re.startT+=dt;else re.startT=0}
  share(me,dt)}
function share(p,dt){net.send-=dt;if(net.send>0)return;net.send=.04;const c=net.conn;if(!c||!c.open)return;const r=(v,k)=>Math.round(v*k)/k,A=(x,k)=>x.toArray().map(v=>r(v,k));
  c.send({n:++net.n,m:net.m,p:A(p.pos,100),q:A(p.q,1e4),v:A(p.vel,10),th:r(p.thr,100),h:Math.max(0,Math.ceil(p.hp)),d:p.deaths,x:r(p.dealt,100),k:p.dead?1:0,w:p.how||'',g:p.grounded?1:0,be:p.belly?1:0,gr:p.gear?1:0,fl:p.flaps,en:p.engine==='on'?1:p.engine==='start'?2:0,bu:p.burning>0?1:0,pe:r(p.parts.engine,100),f:p.inp.fire&&(p.ammo>=1||p.shells>=1)&&p.jam<=0&&!p.grounded&&!p.dead?1:0,ty:p.type,pa:p.paint,mo:net.host?api.pick.mode:0,va:net.host?api.pick.variant:0,rq:net.req||0,z:api.mode()&&api.mode().share&&net.up?api.mode().share(p):0,bo:p.boost?1:0})}
