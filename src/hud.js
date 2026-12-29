/* The flat overlay: aiming marks, target, map, instruments, prompts. */
import * as T from 'three';
import {$,V3,clamp,lerp,smooth,TEAM,coarse} from './util.js';
import {RULES,GUNS} from './config.js';
import {SIZE,reliefMap} from './terrain.js';
import {leadPoint} from './flight.js';
import {opt} from './input.js';
const cv=$('hud'),h=cv.getContext('2d'),F='"Saira Semi Condensed","Arial Narrow",sans-serif',INK='#0a1418',PALE='#fff8ec',AMB='#ffc95c',HOT='#ff5a3c';
const t=new V3(),t2=new V3();let W=1,H=1,map;
export const hud={resize(w,hh,d){W=w;H=hh;cv.width=w*d;cv.height=hh*d;this.d=d},init(tex){map=reliefMap(tex)},begin(){h.setTransform(this.d,0,0,this.d,0,0);h.clearRect(0,0,W,H)},split(r){h.fillStyle='#000';r[0]?h.fillRect(r[0]-2,0,4,H):h.fillRect(0,r[1]-2,W,4)}};
function text(s,x,y,size=15,al='left',c=PALE,w=600){h.font=`${w} ${size}px ${F}`;h.textAlign=al;h.lineJoin='round';h.lineWidth=3;h.strokeStyle='rgba(8,16,20,.62)';h.strokeText(s,x,y);h.fillStyle=c;h.fillText(s,x,y)}
function proj(p,cam,r){t.copy(p).applyMatrix4(cam.matrixWorldInverse);const back=t.z>0;t.applyMatrix4(cam.projectionMatrix);const s=back?-1:1;return{x:r[0]+(t.x*s+1)/2*r[2],y:r[1]+(1-t.y*s)/2*r[3],nx:t.x*s,ny:t.y*s,on:!back&&Math.abs(t.x)<.95&&Math.abs(t.y)<.92,front:!back}}
const stroke=(c,w,f)=>{for(const[k,q]of[['rgba(8,16,20,.6)',w+2.4],[c,w]]){h.strokeStyle=k;h.lineWidth=q;h.beginPath();f();h.stroke()}};
function arrow(s,r,c,label){const a=Math.atan2(-s.ny*r[3],s.nx*r[2]),cx=r[0]+r[2]/2,cy=r[1]+r[3]/2,R=Math.min(r[2],r[3])*.37;h.save();h.translate(cx+Math.cos(a)*R,cy+Math.sin(a)*R);h.rotate(a);h.beginPath();h.moveTo(15,0);h.lineTo(-8,-10);h.lineTo(-3,0);h.lineTo(-8,10);h.closePath();h.fillStyle=c;h.strokeStyle=PALE;h.lineWidth=1.8;h.fill();h.stroke();h.restore();text(label,cx+Math.cos(a)*(R-34),cy+Math.sin(a)*(R-26)+5,14,'center')}
const far=m=>m<1000?`${Math.round(m/10)*10} m`:`${(m/1000).toFixed(1)} km`;
const LBL={mouse:{eng:'R',up:'W',dn:'S',gear:'G',flap:'F',br:'B',pull:'move the mouse up'},keys:{eng:'R',up:'E',dn:'Q',gear:'G',flap:'F',br:'B'},blue:{eng:'R',up:'E',dn:'Q',gear:'G',flap:'F',br:'B'},red:{eng:'P',up:'. (period)',dn:', (comma)',gear:'L',flap:'O',br:'K'}};
function prompt(p,w,g){
  const L=LBL[w.scheme],tc=coarse&&w.scheme==='keys',pull=L.pull?(opt.flip?'move the mouse down':L.pull):tc?'pull the stick down':`hold ${w.scheme==='red'?(opt.flip?'↑':'↓'):(opt.flip?'W':'S')}`,low=p.hp<35?'Badly damaged':p.ammo<1&&p.shells<1?'Out of ammo':p.ammo<160?'Low ammo':p.fuel<.12?'Low fuel':p.parts.engine<.35?'Engine failing':'';
  if(g.over)return'';if(p.dead)return`Next plane in ${Math.ceil(p.dead)}`;
  if(p.burning>0)return p.engine==='off'?(p.V>105?'Fire dying down':'Dive to blow the fire out'):`On fire! Cut the engine (${L.eng}) and dive`;
  if(p.grounded){if(!p.home)return'Wrong base! Get out of here';if(p.servicing&&p.atStart)return'Ground crew at work: repairing, refuelling, rearming';if(p.V<1&&!p.atStart&&p.thr<.05)return'Towing you to the start line';
    if(!p.atStart&&p.stop===0&&p.thr<.3)return`Hold ${L.br} to brake`;if(tc)return p.V>38?`Now ${pull} to lift off`:'Hold Faster to take off';if(p.engine==='off')return`Press ${L.eng} to start the engine`;if(p.engine==='start')return'Starting…';if(p.thr<.6)return`Hold ${L.up} for full throttle`;return p.V>39?`Now ${pull} to lift off`:'Rolling. Keep it straight'}
  if(p.away)return'Turn back, you are leaving the area';if(p.stalled>.5)return'Stall! Ease off and drop the nose';if(p.engine==='off'&&p.fuel>0&&p.parts.engine>.05&&!tc)return`Engine off. Press ${L.eng} to restart`;if(p.engine==='off')return'No engine. Glide home';
  if(p.flak)return'Enemy base guns! Break away';if(p.jam>0)return'Guns too hot';if(p.temp>116)return'Engine overheating! Ease off the boost';
  const d=Math.hypot(p.pos.x,p.pos.z-TEAM[p.team].sign*RULES.baseZ);
  if(!tc&&p.gear&&p.height>25&&p.V>66&&(p.thr>.6||d>2600))return`Press ${L.gear} to raise the gear`;
  if(d<2300&&p.thr<.5&&p.V<105&&p.pos.y<330&&!tc){if(!p.gear)return`Landing? Press ${L.gear} for gear`;if(p.flaps<2)return`Press ${L.flap} for full flaps`;return p.V>72?`Slow down: hold ${L.dn}`:'Line up, sink gently, touch down on the runway'}
  if(low)return d<2600?`Line up with the runway and hold ${tc?'Slower':L.dn}`:`${low}. Fly home and land`;return''}
export function drawHud(w,r,g,planes,seen){
  const p=w.p,e=planes[1-p.team],[x,y,vw,vh]=r,c=w.cam,small=vw<560;h.save();h.beginPath();h.rect(x,y,vw,vh);h.clip();
  const vig=(col,a,inner)=>{const q=h.createRadialGradient(x+vw/2,y+vh/2,Math.min(vw,vh)*inner,x+vw/2,y+vh/2,Math.hypot(vw,vh)*.52);q.addColorStop(0,col+'0)');q.addColorStop(1,col+a+')');h.fillStyle=q;h.fillRect(x,y,vw,vh)};
  vig('rgba(4,8,14,',.42,.55);if(p.hurt>0)vig('rgba(200,30,15,',p.hurt*.5,.3);
  if(!p.dead&&p.black>.12){vig('rgba(0,0,0,',clamp(p.black*1.35),clamp(.7-p.black*.7,0,.7));if(p.black>.6){h.fillStyle=`rgba(0,0,0,${clamp((p.black-.6)*1.8,0,.93)})`;h.fillRect(x,y,vw,vh)}}else if(p.black<-.15)vig('rgba(150,8,4,',clamp(-p.black*.9),.1);
  if(!p.dead){
    const home=t2.set(0,RULES.padY+50,TEAM[p.team].sign*RULES.baseZ).clone(),need=p.hp<35||p.ammo<160||p.fuel<.12||p.parts.engine<.35;
    if(p.pos.distanceTo(home)>1300){const s=proj(home,c,r),l=`Home ${far(p.pos.distanceTo(home))}`;if(s.on){h.fillStyle=TEAM[p.team].hex;h.strokeStyle=PALE;h.lineWidth=1.6;h.beginPath();h.moveTo(s.x,s.y);h.lineTo(s.x-7,s.y-11);h.lineTo(s.x+7,s.y-11);h.closePath();h.fill();h.stroke();text(l,s.x,s.y-17,14,'center')}else if(need)arrow(s,r,TEAM[p.team].hex,l)}
    if(e&&!e.dead&&!e.gone&&seen){const D=p.pos.distanceTo(e.pos),s=proj(e.pos,c,r),ec=TEAM[e.team].hex;
      if(s.on){const b=clamp(6200/D*(62/c.fov),13,70);stroke(ec,1.9,()=>{for(const[i,j]of[[-1,-1],[1,-1],[1,1],[-1,1]]){h.moveTo(s.x+i*b,s.y+j*b*.6);h.lineTo(s.x+i*b,s.y+j*b);h.lineTo(s.x+i*b*.6,s.y+j*b)}});text(far(D),s.x,s.y+b+17,14,'center');
        if(D<1500){h.fillStyle='rgba(8,16,20,.6)';h.fillRect(s.x-20,s.y-b-9,40,4);h.fillStyle=ec;h.fillRect(s.x-20,s.y-b-9,40*clamp(e.hp/100),4)}
        if(D<GUNS.assistRange*1.25&&!e.grounded&&!p.grounded){const l=proj(leadPoint(p,e,new V3()),c,r);if(l.front){stroke(AMB,2,()=>{h.moveTo(l.x+8,l.y);h.arc(l.x,l.y,8,0,7)});h.fillStyle=AMB;h.beginPath();h.arc(l.x,l.y,1.8,0,7);h.fill()}}}
      else arrow(s,r,ec,far(D))}
    if(!p.grounded||w.mode==='pit'){const s=proj(t2.copy(p.pos).addScaledVector(p.f,700).clone(),c,r);if(s.front){const m=p.mark>0?HOT:PALE;
      if(w.mode==='pit'){stroke(m,1.7,()=>{h.moveTo(s.x+26,s.y);h.arc(s.x,s.y,26,0,7);for(const[i,j]of[[1,0],[-1,0],[0,1]]){h.moveTo(s.x+i*26,s.y+j*26);h.lineTo(s.x+i*42,s.y+j*42)}h.moveTo(s.x+1,s.y);h.arc(s.x,s.y,1.2,0,7)})}
      else stroke(m,2,()=>{for(const[i,j]of[[1,0],[-1,0],[0,1],[0,-1]]){h.moveTo(s.x+i*6,s.y+j*6);h.lineTo(s.x+i*14,s.y+j*14)}h.moveTo(s.x+.8,s.y);h.arc(s.x,s.y,.8,0,7)});
      if(p.mark>0)stroke(HOT,2.4,()=>{for(const[i,j]of[[1,1],[-1,1],[1,-1],[-1,-1]]){h.moveTo(s.x+i*11,s.y+j*11);h.lineTo(s.x+i*19,s.y+j*19)}})}}
    if(p.inp.aim&&!w.free&&!w.track){const s=proj(t2.copy(c.position).addScaledVector(p.inp.aim,900).clone(),c,r);if(s.front)stroke('rgba(255,248,236,.92)',1.8,()=>{h.moveTo(s.x+17,s.y);h.arc(s.x,s.y,17,0,7)})}
  }
  const ms=small?92:132,mx=x+12,my=y+12,mp=(v,a)=>a+(v/SIZE+.5)*ms;h.save();h.globalAlpha=.9;h.beginPath();h.roundRect(mx,my,ms,ms,6);h.clip();h.drawImage(map,mx,my,ms,ms);h.restore();h.strokeStyle='rgba(255,248,236,.55)';h.lineWidth=1.2;h.beginPath();h.roundRect(mx,my,ms,ms,6);h.stroke();
  for(const k of[0,1]){h.fillStyle=TEAM[k].hex;h.fillRect(mp(0,mx)-1.5,mp(TEAM[k].sign*RULES.baseZ,my)-5,3,10)}
  for(const q of planes)if(!q.dead&&!q.gone&&(q===p||seen)){const lim=SIZE*.485;h.save();h.translate(mp(clamp(q.pos.x,-lim,lim),mx),mp(clamp(q.pos.z,-lim,lim),my));h.rotate(Math.atan2(q.f.x,-q.f.z));h.beginPath();h.moveTo(0,-7);h.lineTo(4.6,5);h.lineTo(0,2.4);h.lineTo(-4.6,5);h.closePath();h.fillStyle=TEAM[q.team].hex;h.strokeStyle='#fff';h.lineWidth=1.3;h.fill();h.stroke();h.restore()}
  if(!p.dead){
    // plane outline, coloured by the state of each part
    const sx=x+(small?40:52),sy=y+vh-(small?66:78),k=small?.75:1,tone=v=>v>.75?'rgba(255,248,236,.9)':v>.4?AMB:HOT;h.save();h.translate(sx,sy);h.scale(k,k);h.lineJoin='round';const part=(v,f)=>{h.beginPath();f();h.closePath();h.fillStyle=tone(v);h.strokeStyle='rgba(8,16,20,.55)';h.lineWidth=1.5;h.fill();h.stroke()};
    part(p.parts.wings,()=>{h.moveTo(-36,-1);h.quadraticCurveTo(-36,-9,-5,-13);h.lineTo(5,-13);h.quadraticCurveTo(36,-9,36,-1);h.quadraticCurveTo(28,3,5,3);h.lineTo(-5,3);h.quadraticCurveTo(-28,3,-36,-1)});part(p.parts.tail,()=>{h.moveTo(-13,27);h.quadraticCurveTo(-12,21,0,20);h.quadraticCurveTo(12,21,13,27);h.lineTo(0,31)});part(p.parts.tank,()=>{h.moveTo(-5,-9);h.lineTo(5,-9);h.lineTo(2,24);h.lineTo(-2,24)});part(p.parts.engine,()=>{h.moveTo(-5,-9);h.lineTo(-4,-27);h.lineTo(0,-34);h.lineTo(4,-27);h.lineTo(5,-9)});h.restore();
    const gx=sx+(small?36:50);text(Math.max(0,Math.ceil(p.hp))+'%',gx,sy-8,small?17:21,'left',p.hp<35?HOT:PALE,700);text(`${Math.floor(p.ammo)} rounds`,gx,sy+10,14,'left',p.ammo<160?HOT:PALE);text(`${Math.floor(p.shells)} shells`,gx,sy+27,14,'left',p.shells<40?HOT:PALE);
    const bar=(l,v,px,py,cl,bw)=>{h.fillStyle='rgba(8,16,20,.55)';h.beginPath();h.roundRect(px,py,bw,6,3);h.fill();h.fillStyle=cl;if(v>.01){h.beginPath();h.roundRect(px+1,py+1,(bw-2)*clamp(v),4,2);h.fill()}text(l,px+bw,py-5,13,'right')};
    if(p.heat>.25)bar('Gun heat',p.heat,x+14,y+vh-18,p.heat>.75?HOT:AMB,small?96:130);
    const bx=x+vw-(small?110:150)-16,bw=small?110:150;let by=y+vh-18;bar(`Fuel ${Math.round(p.fuel*100)}%`,p.fuel,bx,by,p.fuel<.12?HOT:PALE,bw);by-=27;bar(`Engine ${Math.round(p.temp)} °C`,(p.temp-20)/110,bx,by,p.temp>115?HOT:p.temp>106?AMB:PALE,bw);by-=27;bar(p.engine!=='on'?'Engine off':p.boost?'Throttle, boost':`Throttle ${Math.round(p.thr*100)}%`,p.engine==='on'?p.thr:0,bx,by,p.boost?AMB:PALE,bw);
    text(`${Math.round(p.V*3.6)} km/h`,x+vw-16,by-46,small?20:26,'right',p.V<48&&!p.grounded?HOT:PALE,700);text(`${Math.max(0,Math.round(p.pos.y-(p.grounded?2.3:0)))} m`,x+vw-16,by-25,small?15:17,'right');
    const tags=[];if(p.gearPos>.02)tags.push([p.gearPos>.98?'Gear down':'Gear moving',p.V>105]);if(p.flapPos>.02&&p.flaps)tags.push([p.flaps===2?'Full flaps':'Takeoff flaps',p.V>100]);if(p.inp.brake&&p.grounded)tags.push(['Brakes']);if(Math.abs(p.g)>4)tags.push([`${p.g.toFixed(1)} G`,p.g>6]);
    tags.forEach(([s,hot],i)=>text(s,x+vw-16,by-78-i*19,14,'right',hot?HOT:AMB))}
  let m=prompt(p,w,g);if(!m&&g.waiting)m='Waiting for your friend';
  if(m){const fs=small?17:21,yy=y+vh*.24;h.font=`700 ${fs}px ${F}`;let ls=[m];if(h.measureText(m).width>vw-40){const a=m.split(' '),q=Math.ceil(a.length/2);ls=[a.slice(0,q).join(' '),a.slice(q).join(' ')]}ls.forEach((l,i)=>text(l,x+vw/2,yy+i*(fs+5),fs,'center',PALE,700))}
  h.restore()}
