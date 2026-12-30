/* Keyboard, mouse and touch. The mouse moves an aim point in the sky; the plane flies towards it. */
import * as T from 'three';
import {$,V3,Q,clamp,store,coarse,ease} from './util.js';
export const opt={mouse:store.get('rr-mouse',coarse?'0':'1')==='1',flip:store.get('rr-flip')==='1',sens:+store.get('rr-sens','1')||1};
export const keys=new Set(),btn={fire:false,zoom:false},touch={x:0,y:0,thr:0,fire:false};
const k=(...c)=>c.some(x=>keys.has(x))?1:0,qx=new Q(),X=new V3(1,0,0),Y=new V3(0,1,0),Z=new V3(0,0,1),r=new V3(),u=new V3(),f=new V3();
/** scheme: 'mouse', 'keys' (either half of the keyboard), 'blue' or 'red' (split screen) */
export const ACTIONS={
  mouse:{KeyF:'flaps',KeyG:'gear',KeyR:'engine',KeyV:'view',KeyX:'special'},keys:{KeyF:'flaps',KeyG:'gear',KeyR:'engine',KeyV:'view',KeyX:'special'},blue:{KeyF:'flaps',KeyG:'gear',KeyR:'engine',KeyV:'view',KeyX:'special'},
  red:{KeyO:'flaps',KeyL:'gear',KeyP:'engine',Semicolon:'view',KeyN:'special'}};
/* Without mouse capture the cursor acts as a stick: the further from the middle, the faster the turn. No screen edge to run into. */
const loose={on:false,x:0,y:0},soft=v=>Math.sign(v)*Math.max(0,Math.abs(v)-.08)**1.4;
export function read(scheme,p,w,dt){
  const i=p.inp,fl=opt.flip?-1:1;
  if(scheme==='red'){i.aim=null;i.roll=k('ArrowRight')-k('ArrowLeft');i.pitch=(k('ArrowDown')-k('ArrowUp'))*fl;i.yaw=0;i.thr=k('Period')-k('Comma');i.fire=!!k('Enter','NumpadEnter','Slash');i.boost=!!k('ShiftRight');i.brake=!!k('KeyK');w.track=!!k('Quote');return}
  i.boost=!!k('ShiftLeft')||(scheme!=='blue'&&!!k('ShiftRight'));i.brake=!!k('KeyB');w.track=!!k('KeyT');w.free=!!k('KeyC');
  if(scheme==='mouse'){
    const kx=k('ArrowRight')-k('ArrowLeft'),ky=k('ArrowDown')-k('ArrowUp');if(kx||ky)turnAim(w,kx*900*dt,-ky*700*dt,1);if(loose.on&&!document.pointerLockElement)turnAim(w,soft(loose.x)*1000*dt,soft(loose.y)*800*dt*(opt.flip?-1:1),1);
    i.roll=k('KeyD')-k('KeyA');i.yaw=k('KeyE')-k('KeyQ');i.pitch=0;i.thr=clamp(k('KeyW')-k('KeyS')+w.wheel,-1,1);w.wheel*=Math.exp(-dt*7);if(Math.abs(w.wheel)<.02)w.wheel=0;i.fire=btn.fire||!!k('Space');w.zoomed=btn.zoom;aimOut(w,i,dt);return}
  const a=scheme==='keys';w.zoomed=btn.zoom||!!k('KeyZ');
  if(a&&(touch.on||coarse)){turnAim(w,touch.x*760*dt,touch.y*560*dt*fl,1);i.roll=i.pitch=i.yaw=0;i.thr=clamp(touch.thr+k('KeyE')-k('KeyQ'),-1,1);i.fire=touch.fire||!!k('Space');aimOut(w,i,dt);return}
  i.aim=null;i.roll=clamp(k('KeyD')-k('KeyA')+(a?k('ArrowRight')-k('ArrowLeft'):0),-1,1);i.pitch=clamp(k('KeyS')-k('KeyW')+(a?k('ArrowDown')-k('ArrowUp'):0),-1,1)*fl;i.yaw=0;i.thr=clamp(k('KeyE')-k('KeyQ')+(a?k('Period')-k('Comma'):0),-1,1);i.fire=!!k('Space')||(a&&!!k('Enter','Slash'))||(a&&btn.fire)}
/** Move the aim point by mouse pixels. */
export function turnAim(w,dx,dy,raw){
  if(w.free&&!raw){w.look.x=clamp(w.look.x-dx*.0032,-2.9,2.9);w.look.y=clamp(w.look.y-dy*.0032,-1.2,1.3);return}
  const s=.00125*(raw?1:opt.sens)*(w.cam.fov/62)*(raw?1:1.15),q=w.aim;
  if(w.mode==='pit'&&w.head&&!w.p.dead){ // in the cockpit the view tilts with the plane, so the mouse moves along the tilted screen
    const h=w.head,p=w.p,ry=-dy*s*(raw?1:opt.flip?-1:1);q.premultiply(qx.setFromAxisAngle(u.copy(Y).applyQuaternion(h),-dx*s)).premultiply(qx.setFromAxisAngle(r.copy(X).applyQuaternion(h),ry)).normalize();
    f.set(0,0,-1).applyQuaternion(q);const an=f.angleTo(p.f);if(an>1.9)q.premultiply(qx.setFromAxisAngle(r.crossVectors(f,p.f).normalize(),an-1.9)).normalize(); // as far as a neck turns
    return}
  q.multiply(qx.setFromAxisAngle(Y,-dx*s)).multiply(qx.setFromAxisAngle(X,-dy*s*(raw?1:opt.flip?-1:1))).normalize()}
function aimOut(w,i,dt){ // hand the direction to the pilot, and slowly bring the view level again
  const q=w.aim;f.copy(Z).negate().applyQuaternion(q);r.copy(X).applyQuaternion(q);u.copy(Y).applyQuaternion(q);const m=Math.hypot(r.y,u.y);if(m>.25)q.multiply(qx.setFromAxisAngle(Z,-Math.atan2(r.y,u.y)*ease(1.5*Math.min(m*1.4,1),dt))).normalize();
  i.aim=w.aimDir.copy(f)}
export function initInput(api){
  const HELD=new Set(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Slash','Period','Comma','Quote','Tab','Semicolon']);
  addEventListener('keydown',e=>{if(!api.on())return;if(e.code==='Escape'){e.preventDefault();if(!e.repeat)api.escape();return}if(api.blocked()||e.ctrlKey||e.metaKey||e.altKey)return;if(HELD.has(e.code)&&!(e.target.closest&&e.target.closest('#invite')))e.preventDefault();if(!e.repeat){if(e.code==='KeyM')api.mute();api.action(e.code)}keys.add(e.code)});
  addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();btn.fire=btn.zoom=false});
  const cv=$('hud');
  addEventListener('mousemove',e=>{const w=api.mouseView();if(w&&document.pointerLockElement)turnAim(w,clamp(e.movementX,-400,400),clamp(e.movementY,-400,400));
    loose.on=!document.pointerLockElement&&api.unlocked()&&!api.blocked();const R=Math.min(innerWidth,innerHeight)*.42;loose.x=clamp((e.clientX-innerWidth/2)/R,-1,1);loose.y=clamp((e.clientY-innerHeight/2)/R,-1,1)});
  addEventListener('mousedown',e=>{if(!api.on()||api.blocked()||e.target!==cv)return;if(api.mouseView()&&!document.pointerLockElement&&api.grab()&&!api.unlocked())return;if(e.button===0)btn.fire=true;if(e.button===2)btn.zoom=true;if(e.button===1){e.preventDefault();api.action('KeyX')}});
  addEventListener('mouseup',e=>{if(e.button===0)btn.fire=false;if(e.button===2)btn.zoom=false});addEventListener('contextmenu',e=>{if(api.on())e.preventDefault()});
  addEventListener('wheel',e=>{const w=api.on()&&!api.blocked()&&api.mouseView();if(w)w.wheel=clamp(w.wheel-Math.sign(e.deltaY)*1.1,-3,3)},{passive:true});
  const st=$('stick'),kn=st.firstElementChild;let id=null;const mv=e=>{if(e.pointerId!==id)return;const b=st.getBoundingClientRect();let x=(e.clientX-b.left)/65-1,y=(e.clientY-b.top)/65-1;const l=Math.max(1,Math.hypot(x,y));touch.x=x/l;touch.y=y/l;kn.style.transform=`translate(${touch.x*42}px,${touch.y*42}px)`};
  st.onpointerdown=e=>{touch.on=true;id=e.pointerId;st.setPointerCapture(id);mv(e)};st.onpointermove=mv;st.onpointerup=st.onpointercancel=()=>{id=null;touch.x=touch.y=0;kn.style.transform=''};
  const hold=(el,on,off)=>{$(el).onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);on()};$(el).onpointerup=$(el).onpointercancel=off};
  hold('tFire',()=>touch.fire=true,()=>touch.fire=false);hold('tUp',()=>touch.thr=1,()=>touch.thr=0);$('tX').onpointerdown=()=>api.action('KeyX');hold('tDn',()=>touch.thr=-1,()=>touch.thr=0)}
