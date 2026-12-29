/* The front page: choose a game, a plane and who you play with. Medals and bests live here too. */
import {$,store,clamp,TEAM} from './util.js';
import {PLANES,ORDER,BARS} from './planes.js';
import {MODES,modeOf,COURSES} from './modes.js';
import {BOTS} from './config.js';
import {TIMES,timeKey} from './atmos.js';
import {net,dropNet} from './net.js';
const read=(k,d)=>{try{return JSON.parse(store.get(k,'null'))||d}catch{return d}};
export const medals={best:read('rr-best',{}),got:read('rr-medals',{})};
/** Records a result. Returns the medal, the next target and whether it is a new best. */
export function award(key,m,v){const better=(a,b)=>m.low?a<b:a>b,old=medals.best[key],record=old===undefined||better(v,old);let n=0;m.at.forEach((t,i)=>{if(m.low?v<=t:v>=t)n=i+1});if(record)medals.best[key]=v;medals.got[key]=Math.max(medals.got[key]||0,n);store.set('rr-best',JSON.stringify(medals.best));store.set('rr-medals',JSON.stringify(medals.got));return{medal:n,record:record&&old!==undefined,next:n<3?m.at[n]:null}}
const RANKS=['Cadet','Pilot officer','Flying officer','Flight lieutenant','Squadron leader','Wing commander','Group captain','Air marshal'];
export const rankOf=()=>{const n=Object.values(medals.got).reduce((a,b)=>a+b,0),max=MODES.reduce((a,m)=>a+(m.variants?m.variants.length:1)*3,0);return[RANKS[Math.min(RANKS.length-1,Math.floor(n/max*RANKS.length*1.05))],n,max]};
let A;const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e},T_=(a,b)=>`<dt>${a}</dt><dd>${b}</dd>`;
export function initMenu(api){
  A=api;const{pick,opt}=api;const reload=(k,v)=>{store.set(k,v);if(net.peer)dropNet();location.reload()};
  const fill=(id,list,v,f)=>{const s=$(id);s.textContent='';for(const[k,n]of list){const o=el('option','',n);o.value=k;s.append(o)}s.value=v;s.onchange=()=>f(s.value)};
  fill('sTime',TIMES,timeKey,v=>reload('rr-time',v));fill('sQual',[['0','Low'],['1','Medium'],['2','High'],['3','Ultra']],String(api.quality),v=>reload('rr-quality',v));
  const box=$('cards');box.textContent='';for(const grp of['Learn','Versus','Missions','Challenges']){box.append(el('h2','',grp));const g=el('div','grid');for(const m of MODES.filter(m=>m.group===grp)){const b=el('button','card');b.dataset.id=m.id;b.append(el('b','',m.name),el('i','dots'));b.onclick=()=>{pick.mode=m.id;if(!m.vs)pick.how='solo';api.sound.beep('ui');sync()};b.ondblclick=()=>api.fly(pick.how);g.append(b)}box.append(g)}
  const how=$('how');for(const[k,n]of[['solo','Alone'],['split','Split screen'],['online','Online']]){const b=el('button','',n);b.dataset.k=k;b.onclick=()=>{pick.how=k;api.sound.beep('ui');sync()};how.append(b)}
  const turn=(k,d)=>()=>{pick[k]=ORDER[(ORDER.indexOf(pick[k])+d+ORDER.length)%ORDER.length];store.set(k==='plane'?'rr-plane':'rr-plane2',pick[k]);api.sound.beep('ui');sync();if(k==='plane')api.hangar()};
  $('pPrev').onclick=turn('plane',-1);$('pNext').onclick=turn('plane',1);$('qPrev').onclick=turn('plane2',-1);$('qNext').onclick=turn('plane2',1);$('bFly').onclick=()=>api.fly(pick.how);
  $('oMouse').checked=opt.mouse;$('oFlip').checked=opt.flip;$('oSens').value=opt.sens;$('oMusic').checked=api.sound.musicOn;$('oMusic').onchange=e=>api.sound.toggleMusic(e.target.checked);
  $('oMouse').onchange=e=>{opt.mouse=e.target.checked;store.set('rr-mouse',opt.mouse?'1':'0');showKeys();api.schemes()};$('oFlip').onchange=e=>{opt.flip=e.target.checked;store.set('rr-flip',opt.flip?'1':'0');showKeys()};$('oSens').oninput=e=>{opt.sens=+e.target.value;store.set('rr-sens',opt.sens)};
  $('menu').addEventListener('pointerdown',()=>api.sound.start(),{once:true});showKeys();sync()}
export function showMenu(){$('menu').hidden=false;$('bJoin').hidden=!/^#[a-z0-9]{6}$/.test(location.hash);sync();$('bFly').focus({preventScroll:true})}
function showKeys(){const o=A.opt,f=o.flip,x=T_('R','engine on, off')+T_('Shift','boost')+T_('F','flaps')+T_('G','landing gear')+T_('B','brakes')+T_('X','special: rockets, crates, flares')+T_('V','cockpit view')+T_('T','look at the target')+T_('M','sound');
  $('kBlue').innerHTML=(o.mouse?T_('Mouse','steer')+T_('Left button','fire')+T_('Right button','zoom')+T_('W S, wheel','throttle')+T_('A D','roll')+T_('Q E','rudder')+T_('C','look around'):T_('A D','turn')+T_('S W',f?'nose down, up':'nose up, down')+T_('E Q','throttle up, down')+T_('Space','fire'))+x;
  $('kRed').innerHTML=T_('← →','turn')+T_('↓ ↑',f?'nose down, up':'nose up, down')+T_('. ,','throttle up, down')+T_('Enter','fire')+T_('P','engine on, off')+T_('Right Shift','boost')+T_('O','flaps')+T_('L','landing gear')+T_('K','brakes')+T_('N','special')+T_(';','cockpit view')+T_("'",'look at the target')}
function sync(){
  const{pick}=A,m=modeOf(pick.mode),key=pick.mode+(m.variants?'-'+pick.variant:'');pick.mode=m.id;if(m.variants&&!m.variants.some(v=>v[0]===pick.variant))pick.variant=m.variants[0][0];
  for(const b of document.querySelectorAll('.card')){const q=modeOf(b.dataset.id),on=b.dataset.id===m.id;b.setAttribute('aria-pressed',on);const n=q.variants?Math.min(...q.variants.map(v=>medals.got[q.id+'-'+v[0]]||0)):medals.got[q.id]||0,d=b.querySelector('.dots');d.dataset.m=n;d.title=['No medal yet','Bronze','Silver','Gold'][n]}
  $('mName').textContent=m.name;$('mText').textContent=m.text+'.';const best=medals.best[key],lim=m.medalFor?m.medalFor(pick.variant):m.medal;$('mBest').textContent=best!==undefined&&(m.medal||m.medalFor)&&m.id!=='school'?`Your best: ${(m.fmt||String)(best)}`+((medals.got[key]||0)<3?`. ${['Bronze','Silver','Gold'][medals.got[key]||0]} at ${(m.fmt||String)(lim.at[medals.got[key]||0])}`:'. Gold!'):lim&&m.id!=='school'?`Bronze at ${(m.fmt||String)(lim.at[0])}, gold at ${(m.fmt||String)(lim.at[2])}`:'';
  const vs=$('mVar');vs.hidden=!m.variants;if(m.variants){const s=$('sVar');s.textContent='';for(const[k,n]of m.variants){const o=el('option','',n+(medals.got[m.id+'-'+k]?`, ${['','bronze','silver','gold'][medals.got[m.id+'-'+k]]}`:''));o.value=k;s.append(o)}s.value=pick.variant;s.onchange=()=>{pick.variant=s.value;sync()}}
  if(!m.vs)pick.how='solo';for(const b of $('how').children){b.setAttribute('aria-pressed',b.dataset.k===pick.how);b.disabled=!m.vs&&b.dataset.k!=='solo';b.textContent={solo:m.vs&&!m.rival?'Against a bot':'Alone',split:'Split screen',online:'Online'}[b.dataset.k]}
  const bl=$('mBot');bl.hidden=!(m.vs&&pick.how==='solo');if(!bl.hidden){const s=$('sBot'),L=[...(m.rival?[['none','No opponent']]:[]),['easy','Easy bot'],['normal','Normal bot'],['ace','Ace bot']];s.textContent='';for(const[k,n]of L){const o=el('option','',n);o.value=k;s.append(o)}s.value=m.rival?pick.rival:pick.level;s.onchange=()=>{if(m.rival){pick.rival=s.value;store.set('rr-rival',s.value)}else{pick.level=s.value;store.set('rr-bot',s.value)}}}
  const p=PLANES[pick.plane];$('pName').textContent=p.name;$('pRole').textContent=p.role;$('pText').textContent=p.blurb;const S=$('pStats');S.textContent='';for(const[n,k]of BARS){const[v,t]=p.stats[k],d=el('div','bar'),i=el('i'),b=el('b');b.style.width=clamp(v,.06,1)*100+'%';i.append(b);d.append(el('span','',n),i,el('small','',t));S.append(d)}
  $('pTwo').hidden=pick.how!=='split';$('qName').textContent=`Red flies the ${PLANES[pick.plane2].name}`;$('bFly').textContent=pick.how==='online'?'Invite a friend':'Fly';const[r,n,mx]=rankOf();$('rank').textContent=`${r}, ${n} of ${mx} medal points`;store.set('rr-mode',pick.mode);store.set('rr-variant',pick.variant)}
