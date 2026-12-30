/* The flat overlay: aiming marks, targets, map, instruments, messages. */
import * as T from 'three';
import {$,V3,clamp,lerp,smooth,TEAM,coarse} from './util.js';
import {RULES,GUNS} from './config.js';
import {SIZE,reliefMap,decks} from './terrain.js';
import {leadPoint} from './flight.js';
import {opt} from './input.js';
const cv=$('hud'),h=cv.getContext('2d'),F='"Saira Semi Condensed","Arial Narrow",sans-serif',BIG='"Saira Stencil One",Impact,sans-serif',PALE='#fff8ec',AMB='#ffc95c',HOT='#ff5a3c',GOOD='#7ddc8a';
const t=new V3(),t2=new V3(),t3=new V3();let W=1,H=1,map;
export const hud={resize(w,hh,d){W=w;H=hh;cv.width=w*d;cv.height=hh*d;this.d=d},init(tex){map=reliefMap(tex)},begin(){h.setTransform(this.d,0,0,this.d,0,0);h.clearRect(0,0,W,H)},split(r){h.fillStyle='#000';r[0]?h.fillRect(r[0]-2,0,4,H):h.fillRect(0,r[1]-2,W,4)}};
function text(s,x,y,size=15,al='left',c=PALE,w=600,font=F){h.font=`${w} ${size}px ${font}`;h.textAlign=al;h.lineJoin='round';h.lineWidth=Math.max(3,size*.14);h.strokeStyle='rgba(8,16,20,.62)';h.strokeText(s,x,y);h.fillStyle=c;h.fillText(s,x,y)}
/** Labels that would cover another label are left out, nearest things first. */
let used=[];function tag(s,x,y,size=14,al='center',c=PALE){h.font=`600 ${size}px ${F}`;const w=h.measureText(s).width,l=al==='center'?x-w/2:al==='right'?x-w:x,q=[l-4,y-size,l+w+4,y+4];if(used.some(k=>q[0]<k[2]&&q[2]>k[0]&&q[1]<k[3]&&q[3]>k[1]))return false;used.push(q);text(s,x,y,size,al,c);return true}
function proj(p,cam,r){t.copy(p).applyMatrix4(cam.matrixWorldInverse);const back=t.z>0;t.applyMatrix4(cam.projectionMatrix);const s=back?-1:1;return{x:r[0]+(t.x*s+1)/2*r[2],y:r[1]+(1-t.y*s)/2*r[3],nx:t.x*s,ny:t.y*s,on:!back&&Math.abs(t.x)<.95&&Math.abs(t.y)<.92,front:!back}}
const stroke=(c,w,f)=>{for(const[k,q]of[['rgba(8,16,20,.6)',w+2.4],[c,w]]){h.strokeStyle=k;h.lineWidth=q;h.beginPath();f();h.stroke()}};
function arrow(s,r,c,label,k=.37){const a=Math.atan2(-s.ny*r[3],s.nx*r[2]),cx=r[0]+r[2]/2,cy=r[1]+r[3]/2,R=Math.min(r[2],r[3])*k;h.save();h.translate(cx+Math.cos(a)*R,cy+Math.sin(a)*R);h.rotate(a);h.beginPath();h.moveTo(15,0);h.lineTo(-8,-10);h.lineTo(-3,0);h.lineTo(-8,10);h.closePath();h.fillStyle=c;h.strokeStyle=PALE;h.lineWidth=1.8;h.fill();h.stroke();h.restore();if(label){const X=cx+Math.cos(a)*(R-22),Y=cy+Math.sin(a)*(R-22)+5;tag(label,X,Y,14,Math.cos(a)>.45?'right':Math.cos(a)<-.45?'left':'center')}}
const far=m=>m<1000?`${Math.round(m/10)*10} m`:`${(m/1000).toFixed(1)} km`;
const LBL={mouse:{engine:'R',thrUp:'W',thrDn:'S',gear:'G',flaps:'F',brake:'B',boost:'Shift',special:'X'},keys:{engine:'R',thrUp:'E',thrDn:'Q',gear:'G',flaps:'F',brake:'B',boost:'Shift',special:'X'},red:{engine:'P',thrUp:'. (period)',thrDn:', (comma)',gear:'L',flaps:'O',brake:'K',boost:'Right Shift',special:'N'}};LBL.blue=LBL.keys;
const touchy=w=>coarse&&w.scheme==='keys';
export function keyName(w,k){if(k==='up')return w.scheme==='mouse'?(opt.flip?'move the mouse down':'move the mouse up'):touchy(w)?'pull the stick down':`hold ${w.scheme==='red'?(opt.flip?'↑':'↓'):(opt.flip?'W':'S')}`;if(touchy(w))return{engine:'the engine',thrUp:'Faster',thrDn:'Slower',special:'Special'}[k]||k;return(LBL[w.scheme]||LBL.keys)[k]||k}
function prompt(p,w,game,mode){
  const K=k=>keyName(w,k),tc=touchy(w),gun=p.spec.gun,out=p.ammo<1&&p.shells<1,lowA=(gun.rounds?p.ammo/gun.rounds:0)+(gun.shells?p.shells/gun.shells:0)<.2;if(game.over)return'';if(p.dead)return mode.respawn&&mode.respawnTime?`Next plane in ${Math.ceil(p.dead)}`:'';if(p.hold)return'';
  if(p.burning>0)return p.engine==='off'?(p.V>105?'Fire dying down':'Dive to blow the fire out'):`On fire! Cut the engine (${K('engine')}) and dive`;
  const mp=mode&&mode.prompt(p);if(mp)return mp;
  if(p.grounded&&!p.hooked){if(!p.home)return'Wrong base! Get out of here';if(p.servicing&&p.atStart)return'Ground crew at work: repairing, refuelling, rearming';if(p.V<1&&!p.atStart&&p.thr<.05)return'Towing you to the start line';
    if(!p.atStart&&p.stop===0&&p.thr<.3)return`Hold ${K('brake')} to brake`;if(tc)return p.V>38?`Now ${K('up')} to lift off`:'Hold Faster to take off';if(p.engine==='off')return`Press ${K('engine')} to start the engine`;if(p.engine==='start')return'Starting…';if(p.thr<.6)return`Hold ${K('thrUp')} for full throttle`;return p.V>39?`Now ${K('up')} to lift off`:'Rolling. Keep it straight'}
  if(p.away)return'Turn back, you are leaving the area';if(p.stalled>.5)return'Stall! Ease off and drop the nose';if(p.engine==='off'&&p.fuel>0&&p.parts.engine>.05&&!tc)return`Engine off. Press ${K('engine')} to restart`;if(p.engine==='off')return'No engine. Glide home';
  if(p.flak)return'Enemy base guns! Break away';if(p.jam>0)return'Guns too hot';if(p.temp>116)return'Engine overheating! Ease off the boost';
  const d=Math.hypot(p.pos.x,p.pos.z-TEAM[p.team].sign*RULES.baseZ);if(!tc&&p.gear&&p.height>25&&p.V>66&&(p.thr>.6||d>2600)&&decks.length<3)return`Press ${K('gear')} to raise the gear`;
  if(d<2300&&p.thr<.5&&p.V<105&&p.pos.y<330&&!tc&&mode.bases){if(!p.gear)return`Landing? Press ${K('gear')} for gear`;if(p.flaps<2)return`Press ${K('flaps')} for full flaps`;return p.V>72?`Slow down: hold ${K('thrDn')}`:'Line up, sink gently, touch down on the runway'}
  const low=p.hp<35?'Badly damaged':out?'Out of ammo':lowA&&mode.fight?'Low ammo':p.fuel<.12?'Low fuel':p.parts.engine<.35?'Engine failing':'';if(low)return mode.bases?(d<2600?`Line up with the runway and hold ${K('thrDn')}`:`${low}. Fly home and land`):low;return''}
export function drawHud(w,r,game,g,mode){
  const p=w.p,[x,y,vw,vh]=r,c=w.cam,small=vw<560,pit=w.mode==='pit',planes=g.planes;h.save();h.beginPath();h.rect(x,y,vw,vh);h.clip();
  const vig=(col,a,inner)=>{const q=h.createRadialGradient(x+vw/2,y+vh/2,Math.min(vw,vh)*inner,x+vw/2,y+vh/2,Math.hypot(vw,vh)*.52);q.addColorStop(0,col+'0)');q.addColorStop(1,col+a+')');h.fillStyle=q;h.fillRect(x,y,vw,vh)};
  vig('rgba(4,8,14,',.38,.58);if(p.hurt>0)vig('rgba(200,30,15,',p.hurt*.5,.3);if(!p.dead&&p.hp<30)vig('rgba(170,20,10,',.16+.1*Math.sin(g.time*6),.45);
  if(!p.dead&&p.black>.12){vig('rgba(0,0,0,',clamp(p.black*1.35),clamp(.7-p.black*.7,0,.7));if(p.black>.6){h.fillStyle=`rgba(0,0,0,${clamp((p.black-.6)*1.8,0,.93)})`;h.fillRect(x,y,vw,vh)}}else if(p.black<-.15)vig('rgba(150,8,4,',clamp(-p.black*.9),.1);
  used=[];const marks=(mode&&!game.over?mode.marks(p):[]).map(m=>(m.D=p.pos.distanceTo(m.pos),m)).sort((x,y)=>x.D-y.D),foes=planes.filter(e=>e.team!==p.team&&!e.dead&&!e.gone);
  const leadRing=q=>{const l=proj(q,c,r);if(l.front){stroke(AMB,2,()=>{h.moveTo(l.x+8,l.y);h.arc(l.x,l.y,8,0,7)});h.fillStyle=AMB;h.beginPath();h.arc(l.x,l.y,1.8,0,7);h.fill()}};
  if(!p.dead){
    const need=p.hp<35||p.fuel<.12||p.parts.engine<.35||p.ammo+p.shells<1;
    if(mode&&mode.bases){const home=t2.set(0,RULES.padY+50,TEAM[p.team].sign*RULES.baseZ).clone();if(p.pos.distanceTo(home)>1300){const s=proj(home,c,r),l=`Home ${far(p.pos.distanceTo(home))}`;if(s.on){h.fillStyle=TEAM[p.team].hex;h.strokeStyle=PALE;h.lineWidth=1.6;h.beginPath();h.moveTo(s.x,s.y);h.lineTo(s.x-7,s.y-11);h.lineTo(s.x+7,s.y-11);h.closePath();h.fill();h.stroke();tag(l,s.x,s.y-17)}else if(need)arrow(s,r,TEAM[p.team].hex,l)}}
    for(const m of marks){const D=m.D;if(m.near&&D<m.near)continue;const s=proj(m.pos,c,r),col=m.color||PALE;
      if(s.on){if(m.box){const b=clamp(1000*m.box/D*(62/c.fov),12,130);stroke(col,1.7,()=>{for(const[i,j]of[[-1,-1],[1,-1],[1,1],[-1,1]]){h.moveTo(s.x+i*b,s.y+j*b*.35);h.lineTo(s.x+i*b,s.y+j*b*.55);h.lineTo(s.x+i*b*.7,s.y+j*b*.55)}});if(m.hp!==undefined&&D<2600){h.fillStyle='rgba(8,16,20,.6)';h.fillRect(s.x-24,s.y-b*.55-9,48,4);h.fillStyle=col;h.fillRect(s.x-24,s.y-b*.55-9,48*clamp(m.hp),4)}tag(`${m.label} ${far(D)}`,s.x,s.y+b*.55+17)}
        else if(m.ring){const b=clamp(9*vh/(2*D*Math.tan(c.fov*Math.PI/360)),14,vh*.3)*(m.grow||1);stroke(col,2.4,()=>{h.moveTo(s.x+b,s.y);h.arc(s.x,s.y,b,0,7)});text(m.label,s.x,s.y-b-8,15,'center',col)}
        else{const k=m.small?5:8;stroke(col,m.small?1.6:2.2,()=>{h.moveTo(s.x,s.y-k);h.lineTo(s.x+k,s.y);h.lineTo(s.x,s.y+k);h.lineTo(s.x-k,s.y);h.closePath()});if(m.label)tag(`${m.label} ${far(D)}`,s.x,s.y-k-7,14,'center',m.warn?HOT:PALE);else if(!m.small)tag(far(D),s.x,s.y-k-7)}}
      else if(!m.small)arrow(s,r,col,m.label&&vw>520?`${m.label} ${far(D)}`:far(D),m.warn?.30:.37);
      if(m.aim&&!mode.noGuns&&D<GUNS.assistRange*1.25&&!p.grounded){const q=m.aim;leadRing(leadPoint(p,{pos:q.pos,vel:q.vel},t3))}}
    for(const e of foes){if(!e['seen'+p.team])continue;const D=p.pos.distanceTo(e.pos),s=proj(e.pos,c,r),ec=TEAM[e.team].hex,main=e===p.target||foes.length===1;
      if(s.on){const b=clamp(6200/D*(62/c.fov)*(e.spec.radius/5.2),13,70);stroke(ec,main?1.9:1.3,()=>{for(const[i,j]of[[-1,-1],[1,-1],[1,1],[-1,1]]){h.moveTo(s.x+i*b,s.y+j*b*.6);h.lineTo(s.x+i*b,s.y+j*b);h.lineTo(s.x+i*b*.6,s.y+j*b)}});if(main){tag(far(D),s.x,s.y+b+17);if(D<1700&&foes.length)tag(e.name||e.spec.name,s.x,s.y-b-15,13,'center')}
        if(D<1500){h.fillStyle='rgba(8,16,20,.6)';h.fillRect(s.x-20,s.y-b-9,40,4);h.fillStyle=ec;h.fillRect(s.x-20,s.y-b-9,40*clamp(e.hp/100),4)}}
      else if(main&&(mode.fight||D<1500))arrow(s,r,ec,far(D));
      if(main&&D<GUNS.assistRange*1.25&&!e.grounded&&!p.grounded&&mode.fight&&!mode.noGuns)leadRing(leadPoint(p,e,t3))}
    if(planes.length>2)for(const e of planes)if(e!==p&&e.team===p.team&&!e.dead){const s=proj(e.pos,c,r);if(s.on){h.fillStyle=TEAM[e.team].hex;h.strokeStyle=PALE;h.lineWidth=1.2;h.beginPath();h.moveTo(s.x,s.y-14);h.lineTo(s.x-5,s.y-21);h.lineTo(s.x+5,s.y-21);h.closePath();h.fill();h.stroke()}}
    const ex=mode&&mode.extra&&mode.extra(p);if(ex&&ex.impact){const s=proj(ex.impact,c,r);if(s.front&&s.on){stroke(AMB,2.2,()=>{h.moveTo(s.x+16,s.y);h.arc(s.x,s.y,16,0,7);h.moveTo(s.x-24,s.y);h.lineTo(s.x+24,s.y);h.moveTo(s.x,s.y-24);h.lineTo(s.x,s.y+24)});text('Drop',s.x+22,s.y-14,14,'left',AMB)}}
    if(ex&&ex.frame){const q=proj(t2.copy(p.pos).addScaledVector(p.f,900).clone(),c,r),fh=vh/2*Math.tan(ex.fov*Math.PI/360)/Math.tan(c.fov*Math.PI/360),fw=fh*16/9,cx=q.x,cy=q.y,k=22;stroke(`rgba(255,248,236,${.35+ex.frame*.6})`,2,()=>{for(const[i,j]of[[-1,-1],[1,-1],[1,1],[-1,1]]){h.moveTo(cx+i*fw,cy+j*(fh-k));h.lineTo(cx+i*fw,cy+j*fh);h.lineTo(cx+i*(fw-k),cy+j*fh)}});if(ex.flash){h.fillStyle='rgba(255,255,255,.75)';h.fillRect(x,y,vw,vh)}}
    if(!p.grounded||pit){const s=proj(t2.copy(p.pos).addScaledVector(p.f,700).clone(),c,r);if(s.front){const m=p.mark>0?HOT:PALE;
      if(pit){stroke(m,1.7,()=>{h.moveTo(s.x+26,s.y);h.arc(s.x,s.y,26,0,7);for(const[i,j]of[[1,0],[-1,0],[0,1]]){h.moveTo(s.x+i*26,s.y+j*26);h.lineTo(s.x+i*42,s.y+j*42)}h.moveTo(s.x+1,s.y);h.arc(s.x,s.y,1.2,0,7)})}
      else stroke(m,2,()=>{for(const[i,j]of[[1,0],[-1,0],[0,1],[0,-1]]){h.moveTo(s.x+i*6,s.y+j*6);h.lineTo(s.x+i*14,s.y+j*14)}h.moveTo(s.x+.8,s.y);h.arc(s.x,s.y,.8,0,7)});
      if(p.mark>0)stroke(HOT,2.4,()=>{for(const[i,j]of[[1,1],[-1,1],[1,-1],[-1,-1]]){h.moveTo(s.x+i*11,s.y+j*11);h.lineTo(s.x+i*19,s.y+j*19)}})}}
    if(p.inp.aim&&!w.free&&!w.track){const s=proj(t2.copy(c.position).addScaledVector(p.inp.aim,900).clone(),c,r);if(s.front)stroke('rgba(255,248,236,.92)',1.8,()=>{h.moveTo(s.x+17,s.y);h.arc(s.x,s.y,17,0,7)})}
  }
  for(const f of g.floats){const s=proj(t2.copy(f.p).clone(),c,r);if(!s.front)continue;h.globalAlpha=clamp((1.6-f.k)*1.6);text(f.t,s.x,s.y-22-f.k*34,20+6*Math.max(0,.25-f.k)*4,'center',f.c||PALE,700);h.globalAlpha=1}
  // map
  const ms=small?92:138,mx=x+12,my=y+12,mp=(v,a)=>a+(v/SIZE+.5)*ms,lim=SIZE*.485,cl=v=>clamp(v,-lim,lim);h.save();h.globalAlpha=.9;h.beginPath();h.roundRect(mx,my,ms,ms,6);h.clip();h.drawImage(map,mx,my,ms,ms);h.restore();h.strokeStyle='rgba(255,248,236,.55)';h.lineWidth=1.2;h.beginPath();h.roundRect(mx,my,ms,ms,6);h.stroke();
  for(const k of[0,1]){h.fillStyle=TEAM[k].hex;h.fillRect(mp(0,mx)-1.5,mp(TEAM[k].sign*RULES.baseZ,my)-5,3,10)}for(const m of marks){h.fillStyle=m.color||PALE;h.beginPath();h.arc(mp(cl(m.pos.x),mx),mp(cl(m.pos.z),my),m.small?1.6:2.6,0,7);h.fill()}
  for(const q of planes)if(!q.dead&&!q.gone&&(q.team===p.team||q['seen'+p.team])){h.save();h.translate(mp(cl(q.pos.x),mx),mp(cl(q.pos.z),my));h.rotate(Math.atan2(q.f.x,-q.f.z));const k=q===p?1:.8;h.scale(k,k);h.beginPath();h.moveTo(0,-7);h.lineTo(4.6,5);h.lineTo(0,2.4);h.lineTo(-4.6,5);h.closePath();h.fillStyle=TEAM[q.team].hex;h.strokeStyle='#fff';h.lineWidth=q===p?1.6:.9;h.fill();h.stroke();h.restore()}
  // mode status
  const st=mode&&mode.status(p),sc=mode&&mode.scores&&mode.scores();if(st){const top=y+(sc&&y<10?56:18);if(st[0])text(st[0],x+vw/2,top+(small?8:12),small?18:24,'center',PALE,700);if(st[1])text(st[1],x+vw/2,top+(small?26:35),small?14:16,'center');if(st[2]!==undefined){const bw=small?170:280,bx=x+vw/2-bw/2,by=top+(small?36:48),bh=small?10:14;h.fillStyle='rgba(8,16,20,.62)';h.beginPath();h.roundRect(bx-2,by-2,bw+4,bh+4,5);h.fill();h.fillStyle=TEAM[p.team].hex;h.beginPath();h.roundRect(bx,by,Math.max(6,bw*clamp(st[2])),bh,4);h.fill();text(`${Math.round(clamp(st[2])*100)}%`,x+vw/2,by+bh+(small?16:20),small?14:17,'center',PALE,700)}}
  if(!p.dead){
    const sx=x+(small?40:52),sy=y+vh-(small?66:78),k=small?.75:1,tone=v=>v>.75?'rgba(255,248,236,.9)':v>.4?AMB:HOT;h.save();h.translate(sx,sy);h.scale(k,k);h.lineJoin='round';const part=(v,f)=>{h.beginPath();f();h.closePath();h.fillStyle=tone(v);h.strokeStyle='rgba(8,16,20,.55)';h.lineWidth=1.5;h.fill();h.stroke()};
    part(p.parts.wings,()=>{h.moveTo(-36,-1);h.quadraticCurveTo(-36,-9,-5,-13);h.lineTo(5,-13);h.quadraticCurveTo(36,-9,36,-1);h.quadraticCurveTo(28,3,5,3);h.lineTo(-5,3);h.quadraticCurveTo(-28,3,-36,-1)});part(p.parts.tail,()=>{h.moveTo(-13,27);h.quadraticCurveTo(-12,21,0,20);h.quadraticCurveTo(12,21,13,27);h.lineTo(0,31)});part(p.parts.tank,()=>{h.moveTo(-5,-9);h.lineTo(5,-9);h.lineTo(2,24);h.lineTo(-2,24)});part(p.parts.engine,()=>{h.moveTo(-5,-9);h.lineTo(-4,-27);h.lineTo(0,-34);h.lineTo(4,-27);h.lineTo(5,-9)});h.restore();
    const gx=sx+(small?36:50),G=p.spec.gun;text(Math.max(0,Math.ceil(p.hp))+'%',gx,sy-8,small?17:21,'left',p.hp<35?HOT:PALE,700);let gy=sy+10;if(G.rounds){text(`${Math.floor(p.ammo)} rounds`,gx,gy,14,'left',p.ammo<G.rounds*.18?HOT:PALE);gy+=17}if(G.shells)text(`${Math.floor(p.shells)} shells`,gx,gy,14,'left',p.shells<G.shells*.18?HOT:PALE);
    const bar=(l,v,px,py,cl,bw)=>{h.fillStyle='rgba(8,16,20,.55)';h.beginPath();h.roundRect(px,py,bw,6,3);h.fill();h.fillStyle=cl;if(v>.01){h.beginPath();h.roundRect(px+1,py+1,(bw-2)*clamp(v),4,2);h.fill()}text(l,px+bw,py-5,13,'right')};
    if(p.heat>.25)bar('Gun heat',p.heat,x+14,y+vh-18,p.heat>.75?HOT:AMB,small?96:130);
    const bx=x+vw-(small?110:150)-16,bw=small?110:150;let by=y+vh-18;bar(`Fuel ${Math.round(p.fuel*100)}%`,p.fuel,bx,by,p.fuel<.12?HOT:PALE,bw);by-=27;bar(`Engine ${Math.round(p.temp)} °C`,(p.temp-20)/110,bx,by,p.temp>115?HOT:p.temp>106?AMB:PALE,bw);by-=27;bar(p.engine!=='on'?'Engine off':p.boost?'Throttle, boost':`Throttle ${Math.round(p.thr*100)}%`,p.engine==='on'?p.thr:0,bx,by,p.boost?AMB:PALE,bw);
    text(`${Math.round(p.V*3.6)} km/h`,x+vw-16,by-46,small?20:28,'right',p.V<48&&!p.grounded?HOT:PALE,700);text(`${Math.max(0,Math.round(p.pos.y-(p.grounded?2.3:0)))} m`,x+vw-16,by-25,small?15:17,'right');
    const tags=[];if(p.gearPos>.02)tags.push([p.gearPos>.98?'Gear down':'Gear moving',p.V>105]);if(p.flapPos>.02&&p.flaps)tags.push([p.flaps===2?'Full flaps':'Takeoff flaps',p.V>100]);if(p.inp.brake&&p.grounded)tags.push(['Brakes']);if(Math.abs(p.g)>4)tags.push([`${p.g.toFixed(1)} G`,p.g>6]);if(p.V>p.spec.vne-22)tags.push(['Too fast! Pull up gently',true]);
    tags.forEach(([s,hot],i)=>text(s,x+vw-16,by-80-i*19,14,'right',hot?HOT:AMB))}
  const m=prompt(p,w,game,mode);
  if(m){const fs=small?17:21,yy=y+vh*.27;h.font=`700 ${fs}px ${F}`;let ls=[m];if(h.measureText(m).width>vw-40){const a=m.split(' '),q=Math.ceil(a.length/2);ls=[a.slice(0,q).join(' '),a.slice(q).join(' ')]}ls.forEach((l,i)=>text(l,x+vw/2,yy+i*(fs+5),fs,'center',PALE,700))}
  const S=g.shout;if(S){const k=S.k,z=1+Math.max(0,.18-k)*4.5,al=clamp((2.6-k)*2.2),fs=(S.t.length>14?(small?26:40):(small?34:58))*z;h.globalAlpha=al;text(S.t,x+vw/2,y+vh*.40,fs,'center',PALE,400,BIG);if(S.s)text(S.s,x+vw/2,y+vh*.40+(small?24:34),small?16:20,'center',PALE,600);h.globalAlpha=1}
  h.restore()}
