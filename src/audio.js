/* All sound is synthesised here: piston and jet engines, wind, guns, explosions, warnings, and the music. */
import {clamp,rnd,V3,store,lerp} from './util.js';
const d=new V3(),rv=new V3();
export class Sound{
  constructor(){this.on=store.get('rr-sound','1')==='1';this.musicOn=store.get('rr-music','1')==='1';this.ears=[];this.eng=[];this.free=6;this.want='menu';this.heatM=0}
  start(){
    if(this.ac){this.ac.resume();return}let ac;try{ac=this.ac=new(window.AudioContext||window.webkitAudioContext)()}catch{return}
    const comp=ac.createDynamicsCompressor();comp.threshold.value=-16;comp.ratio.value=5;comp.attack.value=.004;this.master=ac.createGain();this.master.gain.value=this.on?.8:0;this.master.connect(comp).connect(ac.destination);this.out=ac.createGain();this.out.connect(this.master);const sr=ac.sampleRate;
    // a short hall for explosions, guns and music
    const ir=ac.createBuffer(2,sr*2.4,sr);for(let c=0;c<2;c++){const q=ir.getChannelData(c);let l=0;for(let i=0;i<q.length;i++){const t=i/sr;l=l*.72+(Math.random()*2-1)*.28;q[i]=l*Math.exp(-t*2.7)*(t<.02?t/.02:1)*2.4}}this.hall=ac.createConvolver();this.hall.buffer=ir;const hg=ac.createGain();hg.gain.value=.5;this.hall.connect(hg).connect(this.master);
    const nb=this.noise=ac.createBuffer(1,sr*3,sr),n=nb.getChannelData(0);for(let i=0;i<n.length;i++)n[i]=Math.random()*2-1;const bb=this.brown=ac.createBuffer(1,sr*4,sr),b=bb.getChannelData(0);let br=0;for(let i=0;i<b.length;i++){br=br*.985+(Math.random()*2-1)*.12;b[i]=br}
    // one second at 1200 rpm for each kind of engine: every cylinder fires a little differently
    const piston=(cyl,body,crack,dec)=>{const eb=ac.createBuffer(1,sr,sr),e=eb.getChannelData(0),K=cyl*10,C=[...Array(cyl)].map(()=>[rnd(1.2,.75),rnd(1.1,.9),rnd(.0011,-.0011)]);for(let k=0;k<K;k++){const[am,f,j]=C[k%cyl],t0=(k/K+j)*sr;for(let i=0;i<sr*.06;i++){const t=i/sr,x=Math.floor(t0+i+sr)%sr;e[x]+=am*(Math.sin(6.283*body*f*t)*Math.exp(-t*dec)*.8+Math.sin(6.283*body*2.4*f*t)*Math.exp(-t*dec*1.7)*.45+(Math.random()*2-1)*Math.exp(-t*dec*2.3)*crack)}}let mx=0;for(const v of e)mx=Math.max(mx,Math.abs(v));for(let i=0;i<e.length;i++)e[i]/=mx;return eb};
    const jet=(()=>{const eb=ac.createBuffer(1,sr*2,sr),e=eb.getChannelData(0);let l=0;for(let i=0;i<e.length;i++){const t=i/sr;l=l*.8+(Math.random()*2-1)*.2;const w=.5-.5*Math.cos(6.283*Math.min(i,e.length-i)/(sr*.1));e[i]=l*.9*(i<sr*.05||i>e.length-sr*.05?w*.5+.5:1)+Math.sin(6.283*1500*t)*.10+Math.sin(6.283*2250*t)*.06+Math.sin(6.283*3000*t+Math.sin(t*6.283*30)*.4)*.05}return eb})();
    this.buf={v:piston(12,82,.42,75),r:piston(14,58,.55,60),t:piston(16,74,.38,66),j:jet};
    const loop=(buf,type,f,q=.7)=>{const s=ac.createBufferSource(),fl=ac.createBiquadFilter(),g=ac.createGain(),p=ac.createStereoPanner?ac.createStereoPanner():ac.createGain();s.buffer=buf;s.loop=true;fl.type=type;fl.frequency.value=f;fl.Q.value=q;g.gain.value=0;s.connect(fl).connect(g).connect(p).connect(this.out);s.start(0,rnd(.9));return{s,fl,g,p}};this.loop=loop;
    this.wind=loop(nb,'lowpass',500);this.rush=loop(nb,'bandpass',1400,.8);this.rumble=loop(bb,'lowpass',160);this.near=loop(bb,'lowpass',420);this.gearM=loop(this.buf.v,'bandpass',900,5);
    this.mus=new Music(this);this.mus.set(this.want)}
  toggle(){this.on=!this.on;store.set('rr-sound',this.on?'1':'0');if(this.ac)this.master.gain.setTargetAtTime(this.on?.8:0,this.ac.currentTime,.05);return this.on}
  music(k){this.want=k;if(this.mus)this.mus.set(k)}
  toggleMusic(v){this.musicOn=v;store.set('rr-music',v?'1':'0');if(this.mus)this.mus.vol()}
  hear(p){let v=0,pan=0;for(const e of this.ears){const L=e.pos.distanceTo(p),q=1/(1+(L/55)**1.35);if(q>v){v=q;pan=L>4?clamp(d.copy(p).sub(e.pos).divideScalar(L).dot(e.right),-1,1)*.75:0}}return[v,this.ears.length>1?0:pan]}
  engineOf(p){let E=this.eng.find(e=>e.p===p);if(E)return E;const kind=p.spec.jet?'j':p.spec.look.booms?'t':p.spec.look.radial?'r':'v';E={p,kind,e:this.loop(this.buf[kind],'lowpass',900),w:this.loop(this.noise,'bandpass',700,.4),pass:9};if(kind==='j')E.x=this.loop(this.noise,'lowpass',420);this.eng.push(E);return E}
  update(planes,active,dt=.016){
    if(!this.ac)return;const t=this.ac.currentTime,set=(p,v,k=.06)=>p.setTargetAtTime(v,t,k);
    // the loudest few engines get a voice
    const near=planes.filter(p=>!p.dead&&!p.gone).map(p=>[this.hear(p.pos)[0],p]).sort((a,b)=>b[0]-a[0]).slice(0,this.free).map(q=>q[1]);if(active)for(const p of near)this.engineOf(p);
    this.eng=this.eng.filter(E=>{const keep=active&&near.includes(E.p);if(!keep){for(const l of[E.e,E.w,E.x])if(l){set(l.g.gain,0,.08);l.s.stop(t+.5)}return false}return true});
    for(const E of this.eng){const p=E.p,[v,pan]=this.hear(p.pos),own=this.ears.find(e=>e.p===p);let dop=1;if(!own&&this.ears[0]){const e=this.ears[0];d.copy(p.pos).sub(e.pos);const L=d.length()||1,vr=rv.copy(p.vel).sub(e.vel).dot(d)/L;dop=clamp(343/(343+vr),.55,1.8);if(L<75&&E.pass<=0){E.pass=3;this.whoosh(p.pos,2.2)}E.pass-=dt}
      const run=p.rpm>120?1:0,crank=p.engine==='start'?.45+.4*Math.max(0,Math.sin(p.startT*21)):1,rel=p.rpm/p.spec.maxRpm,ins=own&&own.inside,load=.5+.5*p.thr;
      if(E.kind==='j'){set(E.e.s.playbackRate,(.25+rel*1.05)*dop);set(E.e.fl.frequency,(ins?900:2600)+rel*(ins?1200:5200));set(E.e.g.gain,run*v*(.05+rel*rel*.34));set(E.w.g.gain,v*rel*rel*.16);set(E.w.fl.frequency,(500+rel*900)*dop);set(E.x.g.gain,v*rel**3*(p.boost?1.15:.7));set(E.x.fl.frequency,180+rel*330)}
      else{set(E.e.s.playbackRate,Math.max(p.rpm,150)/1200*dop*(E.kind==='r'?.86:1));set(E.e.fl.frequency,(ins?420:760)+p.thr*(ins?500:1700)+(p.boost?500:0));set(E.e.g.gain,run*v*(p.engine==='off'?.05:.2+p.thr*.36+(p.boost?.12:0))*crank*(p.parts.engine<.5?.7+.3*Math.sin(t*31):1));set(E.w.g.gain,v*rel*(.08+load*.05));set(E.w.fl.frequency,300+p.rpm*.22*dop)}
      if(E.e.p.pan)for(const l of[E.e,E.w,E.x])if(l)set(l.p.pan,own?0:pan)}
    const o=active&&this.ears[0]&&this.ears[0].p,fly=o&&!o.dead,q=fly?clamp((o.V-25)/190):0,h=fly&&!o.grounded?clamp(1-o.height/38)*clamp((o.V-50)/90):0,g=fly?clamp((Math.abs(o.g)-2.5)/5):0;
    set(this.wind.g.gain,q*q*.46*(this.ears[0]?.inside?.7:1));set(this.wind.fl.frequency,240+q*1700+g*500);set(this.rush.g.gain,(q**3*.10+g*q*.16+h*.16));set(this.rush.fl.frequency,900+q*1700+g*700);set(this.near.g.gain,h*1.5);
    set(this.rumble.g.gain,fly?clamp(o.shake*1.4+(o.grounded?clamp(o.V/45)*.8:0),0,1.6):0);const mv=fly&&o.gearPos>.02&&o.gearPos<.98&&!o.grounded||(fly&&Math.abs(o.flapPos-[0,.4,1][o.flaps])>.02);set(this.gearM.g.gain,mv?.16:0);set(this.gearM.s.playbackRate,1.5);
    if(this.mus)this.mus.step(planes,this.ears)}
  burst(buf,p,dur,f0,f1,vol,type='lowpass',rate=1,Q=.7,wet=0){if(!this.ac||!this.on||!buf)return;const[v,pan]=p?this.hear(p):[1,0],g=v*vol;if(g<.008)return;const ac=this.ac,s=ac.createBufferSource(),f=ac.createBiquadFilter(),a=ac.createGain(),L=p&&this.ears[0]?this.ears[0].pos.distanceTo(p):0,t=ac.currentTime+Math.min(L/343,2.5);
    s.buffer=buf;s.playbackRate.value=rate;f.type=type;f.Q.value=Q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+dur);a.gain.setValueAtTime(g,t);a.gain.exponentialRampToValueAtTime(.0008,t+dur);const pn=ac.createStereoPanner&&ac.createStereoPanner();s.connect(f).connect(a);let end=a;if(pn){pn.pan.value=pan;a.connect(pn);end=pn}end.connect(this.out);if(wet){const w=ac.createGain();w.gain.value=wet;end.connect(w).connect(this.hall)}s.start(t,rnd(1.5),dur+.05)}
  tone(f,t0,dur,vol,type='sine',to=0,wet=.25){if(!this.ac||!this.on)return;const ac=this.ac,o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+t0;o.type=type;o.frequency.setValueAtTime(f,t);if(to)o.frequency.exponentialRampToValueAtTime(to,t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.008);g.gain.exponentialRampToValueAtTime(.0006,t+dur);o.connect(g).connect(this.out);if(wet){const w=ac.createGain();w.gain.value=wet;g.connect(w).connect(this.hall)}o.start(t);o.stop(t+dur+.05)}
  gun(p){const G=p.spec.gun,big=G.can.length&&!G.mg.length,own=this.ears.some(e=>e.p===p),w=own?.10:.25;if(p.shell||big){this.burst(this.noise,p.pos,.13,2100,190,.75,'lowpass',rnd(.95,.8),.7,w);this.burst(this.brown,p.pos,.20,260,45,big?2.6:1.9,'lowpass',1,.7,w);this.burst(this.noise,p.pos,.03,5200,3200,.3,'highpass')}
    if(G.mg.length){this.burst(this.noise,p.pos,.075,3600,520,.5,'lowpass',rnd(1.12,.92),.7,w*.6);this.burst(this.brown,p.pos,.10,380,80,1.0)}}
  gunAt(p){this.burst(this.noise,p,.09,2600,400,.6,'lowpass',.9,.7,.2)}
  flakAt(p){this.burst(this.noise,p,.35,900,120,.9,'lowpass',1,.7,.3);this.burst(this.brown,p,.4,200,40,2)}
  boom(p,k=1){this.burst(this.noise,p,.12,5200,900,1.4*k,'lowpass',1,.7,.3);this.burst(this.noise,p,1.9*k,1500,50,2.2*k,'lowpass',.8,.7,.5);this.burst(this.brown,p,2.9*k,300,28,5.5*k,'lowpass',.9,.7,.3)}
  hitting(p,shell){this.tone(shell?1250:1850,0,.05,shell?.11:.07,'square',shell?620:1200,0);this.burst(this.noise,p,.07,3600,2200,shell?1.6:.9,'bandpass',1,3)}
  hitBy(p){this.burst(this.noise,p,.16,1700,240,1.8);this.burst(this.noise,p,.12,4200,2600,1.1,'bandpass',1,6);this.tone(rnd(420,300),0,.18,.10,'triangle',150,0)}
  thud(p,k=1){this.burst(this.brown,p,.4,260,50,3.5*k);this.burst(this.noise,p,.35,2600,700,.25*k,'bandpass',1,2)}
  click(p){this.burst(this.noise,p,.03,2600,1500,.5,'bandpass',1,4)}
  whoosh(p,k=1){this.burst(this.noise,p,.75,2400,260,.7*k,'bandpass',1,.8,.1);this.burst(this.brown,p,.7,520,90,1.4*k)}
  crack(p){this.burst(this.noise,p,.05,6200,3000,1.5,'highpass',1.3);this.burst(this.noise,p,.16,2600,700,.5,'bandpass',1,2)}
  pop(p){this.burst(this.noise,p,.10,4200,500,2.6);this.burst(this.noise,p,.7,1500,200,.8,'bandpass',1,.6)}
  beep(k,n=1){const T=(a,g=.09,ty='triangle',st=.09,du=.22)=>a.forEach((f,i)=>f&&this.tone(f,i*st,du,g,ty));
    if(k==='gate')T([660*2**((n%8)/12),990*2**((n%8)/12)],.11,'triangle',.05,.3);else if(k==='pop')T([740*2**((Math.min(n,8)-1)*2/12),1110*2**((Math.min(n,8)-1)*2/12)],.09,'triangle',.04,.2);else if(k==='tick')T([520],.11,'square',0,.09);else if(k==='go')T([1040],.12,'square',0,.4);else if(k==='step')T([660,880],.09);else if(k==='win')T([523,659,784,1047],.09,'triangle',.08,.35);
    else if(k==='bad')T([233,175],.12,'sawtooth',.11,.22);else if(k==='kill')T([392,784,1175],.10,'triangle',.05,.4);else if(k==='lock')T([1500,0,1500],.05,'square',.06,.05);else if(k==='warn')T([1900],.05,'square',0,.05);else if(k==='fanfare')T([523,659,784,0,659,784,1047,0,1319],.11,'sawtooth',.10,.5);else if(k==='lose')T([392,370,349,330,0,196],.10,'triangle',.18,.6);else if(k==='ui')T([880],.04,'triangle',0,.08)}
}
/* ───────── music: a slow theme for the menu, drums and low strings that grow with the fight ───────── */
const CH={menu:[[45,52,57,60,64],[41,48,53,57,60],[48,55,60,64,67],[43,50,55,59,62]],calm:[[48,55,60,64,67],[45,52,57,60,64],[41,48,53,57,60],[43,50,55,59,62]],fight:[[38,45,50,53,57],[34,41,46,50,53],[36,43,48,52,55],[33,40,45,49,52]]},hz=m=>440*2**((m-69)/12);
class Music{
  constructor(s){this.s=s;this.ac=s.ac;this.g=this.ac.createGain();this.g.gain.value=0;this.g.connect(s.master);const w=this.ac.createGain();w.gain.value=.8;this.g.connect(w).connect(s.hall);this.k='';this.n=0;this.at=this.ac.currentTime+.2;this.e=0;this.vol();this.timer=setInterval(()=>this.plan(),90)}
  vol(){this.g.gain.setTargetAtTime(this.s.musicOn?(this.k==='menu'?.34:.24):0,this.ac.currentTime,.6)}
  set(k){if(k!==this.k){this.k=k;this.n=0;this.vol()}}
  step(planes,ears){const p=ears[0]&&ears[0].p;let e=.15;if(p&&!p.dead){for(const q of planes)if(q.team!==p.team&&!q.dead&&!q.gone){const L=q.pos.distanceTo(p.pos);e=Math.max(e,clamp(1.25-L/2200))}e=Math.max(e,p.hurt,p.mark>0?1:0,clamp((p.V-120)/90)*.6)}this.e+=(e-this.e)*(e>this.e?.03:.004)}
  note(m,t,du,v,ty='sawtooth',f=900,det=0){const ac=this.ac,o=ac.createOscillator(),l=ac.createBiquadFilter(),g=ac.createGain();o.type=ty;o.frequency.value=hz(m);o.detune.value=det;l.type='lowpass';l.frequency.setValueAtTime(f*1.6,t);l.frequency.exponentialRampToValueAtTime(f*.6,t+du);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+Math.min(du*.3,.5));g.gain.setTargetAtTime(0,t+du*.6,du*.25);o.connect(l).connect(g).connect(this.g);o.start(t);o.stop(t+du*2)}
  pluck(m,t,v,ty='triangle'){const ac=this.ac,o=ac.createOscillator(),g=ac.createGain();o.type=ty;o.frequency.value=hz(m);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.006);g.gain.exponentialRampToValueAtTime(.0005,t+1.6);o.connect(g).connect(this.g);o.start(t);o.stop(t+1.7)}
  drum(t,v,f=78,du=.42){const ac=this.ac,o=ac.createOscillator(),g=ac.createGain();o.frequency.setValueAtTime(f*2.1,t);o.frequency.exponentialRampToValueAtTime(f*.6,t+du*.7);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.0008,t+du);o.connect(g).connect(this.g);o.start(t);o.stop(t+du+.05);const s=ac.createBufferSource(),q=ac.createGain(),l=ac.createBiquadFilter();s.buffer=this.s.noise;l.type='lowpass';l.frequency.value=f*16;q.gain.setValueAtTime(v*.35,t);q.gain.exponentialRampToValueAtTime(.0008,t+.09);s.connect(l).connect(q).connect(this.g);s.start(t,rnd(2),.12)}
  hat(t,v){const ac=this.ac,s=ac.createBufferSource(),q=ac.createGain(),l=ac.createBiquadFilter();s.buffer=this.s.noise;l.type='highpass';l.frequency.value=7000;q.gain.setValueAtTime(v,t);q.gain.exponentialRampToValueAtTime(.0005,t+.05);s.connect(l).connect(q).connect(this.g);s.start(t,rnd(2),.07)}
  plan(){ // schedules sixteenth notes a little ahead of time
    const ac=this.ac;if(ac.state!=='running'||!this.s.musicOn||!this.s.on){this.at=ac.currentTime+.1;return}if(this.at<ac.currentTime-.3)this.at=ac.currentTime+.05;
    const F=this.k==='fight',M=this.k==='menu',bpm=M?66:F?lerp(108,126,this.e):88,s=60/bpm/4;while(this.at<ac.currentTime+.25){const t=this.at,n=this.n++,bar=Math.floor(n/16),b=n%16,C=CH[this.k]||CH.menu,c=C[Math.floor(bar/(M?2:1))%4],e=this.e;
      if(M){if(b===0&&bar%2===0){for(const m of c.slice(1))for(const q of[-6,6])this.note(m,t,s*30,.028,'sawtooth',520,q);this.note(c[0]-12,t,s*30,.10,'triangle',300)}const mel=[0,0,4,0,3,0,0,2,0,0,4,3,0,2,0,0][(b+bar*3)%16];if(mel&&b%2===0&&(bar%4!==3||b<8))this.pluck(c[mel]+12,t,.075);if(b%4===2)this.pluck(c[(bar+b)%5]+24,t,.022,'sine')}
      else if(F){if(b===0){for(const m of c.slice(1,4))this.note(m,t,s*15,.026+.02*e,'sawtooth',420+700*e,5);this.note(c[0]-12,t,s*14,.10,'triangle',260)}
        const ost=c[[0,0,1,0,2,0,1,0,0,0,1,0,3,0,2,1][b]];if(e>.2)this.note(ost,t,s*.9,.030+.045*e,'sawtooth',500+1300*e,b%2?4:-4);if(b===0||b===6||b===10&&e>.4)this.drum(t,.34*(.35+e),62);if(b===4||b===12)this.drum(t,.22*(.2+e),104,.3);if(e>.55&&b%2===1&&(b>11||b===7))this.drum(t,.13*e,140,.2);if(e>.35&&b%2===0)this.hat(t,.035*e);
        if(e>.65&&b%8===0&&bar%4>1)this.note(c[3]+12+(b?-2:0),t,s*7,.05*e,'sawtooth',1500,7)}
      else{if(b===0){for(const m of c.slice(1))this.note(m,t,s*15,.024,'sawtooth',620,b?5:-5);this.note(c[0]-12,t,s*14,.09,'triangle',280)}const ar=[1,2,3,4,3,2,4,2][(b>>1)%8];if(b%2===0)this.pluck(c[ar]+12,t,.040+.02*e);if(b===0||b===10)this.drum(t,.12+.12*e,64);if(b%4===2)this.hat(t,.014+.014*e)}
      this.at+=s}}
}
