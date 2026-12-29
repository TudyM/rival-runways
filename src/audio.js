/* All sound is synthesised: a twelve-cylinder engine loop, wind, guns, explosions, hits, gear and stall buffet. */
import {clamp,rnd,V3} from './util.js';
const d=new V3(),rv=new V3();
export class Sound{
  constructor(){this.on=true;this.ears=[];this.eng=[];this.gunT=[0,0]}
  start(){
    if(this.ac){this.ac.resume();return}let ac;try{ac=this.ac=new(window.AudioContext||window.webkitAudioContext)()}catch{return}
    const comp=ac.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=5;this.out=ac.createGain();this.out.gain.value=this.on?.75:0;this.out.connect(comp).connect(ac.destination);const sr=ac.sampleRate;
    const nb=this.noise=ac.createBuffer(1,sr*3,sr),n=nb.getChannelData(0);let br=0;for(let i=0;i<n.length;i++)n[i]=Math.random()*2-1;
    const bb=this.brown=ac.createBuffer(1,sr*4,sr),b=bb.getChannelData(0);for(let i=0;i<b.length;i++){br=br*.985+(Math.random()*2-1)*.12;b[i]=br}
    // one second at 1200 rpm: 120 exhaust pulses, each cylinder a little different
    const eb=ac.createBuffer(1,sr,sr),e=eb.getChannelData(0),cyl=[...Array(12)].map(()=>[rnd(1.15,.8),rnd(1.1,.9),rnd(.0009,-.0009)]);for(let k=0;k<120;k++){const[am,f,j]=cyl[k%12],t0=(k/120+j)*sr;for(let i=0;i<sr*.05;i++){const t=i/sr,x=Math.floor(t0+i+sr)%sr;e[x]+=am*(Math.sin(6.283*82*f*t)*Math.exp(-t*75)*.75+Math.sin(6.283*205*f*t)*Math.exp(-t*130)*.45+(Math.random()*2-1)*Math.exp(-t*170)*.42)}}
    let mx=0;for(const v of e)mx=Math.max(mx,Math.abs(v));for(let i=0;i<e.length;i++)e[i]/=mx;
    const loop=(buf,type,f,q=.7)=>{const s=ac.createBufferSource(),fl=ac.createBiquadFilter(),g=ac.createGain(),p=ac.createStereoPanner?ac.createStereoPanner():ac.createGain();s.buffer=buf;s.loop=true;fl.type=type;fl.frequency.value=f;fl.Q.value=q;g.gain.value=0;s.connect(fl).connect(g).connect(p).connect(this.out);s.start();return{s,fl,g,p}};
    for(let i=0;i<2;i++)this.eng.push({e:loop(eb,'lowpass',900),w:loop(nb,'bandpass',700,.4)});this.wind=loop(nb,'lowpass',500);this.rumble=loop(bb,'lowpass',160)}
  toggle(){this.on=!this.on;if(this.ac)this.out.gain.setTargetAtTime(this.on?.75:0,this.ac.currentTime,.05);return this.on}
  hear(p){let v=0,pan=0;for(const e of this.ears){const L=e.pos.distanceTo(p),q=1/(1+(L/55)**1.35);if(q>v){v=q;pan=L>4?clamp(d.copy(p).sub(e.pos).divideScalar(L).dot(e.right),-1,1)*.75:0}}return[v,this.ears.length>1?0:pan]}
  update(planes,active){
    if(!this.ac)return;const t=this.ac.currentTime,set=(p,v,k=.06)=>p.setTargetAtTime(v,t,k);
    for(let i=0;i<2;i++){const p=planes[i],E=this.eng[i];if(!p||!active||p.dead||p.gone){set(E.e.g.gain,0);set(E.w.g.gain,0);continue}
      let[v,pan]=this.hear(p.pos),own=this.ears.find(e=>e.p===p),dop=1;if(!own&&this.ears[0]){const e=this.ears[0];d.copy(p.pos).sub(e.pos);const L=d.length()||1;dop=clamp(343/(343+rv.copy(p.vel).sub(e.vel).dot(d)/L),.6,1.7)}
      const run=p.rpm>120?1:0,crank=p.engine==='start'?.45+.4*Math.max(0,Math.sin(p.startT*21)):1;set(E.e.s.playbackRate,Math.max(p.rpm,150)/1200*dop);set(E.e.fl.frequency,(own&&own.inside?420:760)+p.thr*(own&&own.inside?500:1700));
      set(E.e.g.gain,run*v*(p.engine==='off'?.05:.2+p.thr*.34)*crank);set(E.w.g.gain,v*(p.rpm/2800)*.10);set(E.w.fl.frequency,300+p.rpm*.22*dop);if(E.e.p.pan){set(E.e.p.pan,own?0:pan);set(E.w.p.pan,own?0:pan)}}
    const o=active&&this.ears[0]&&this.ears[0].p,q=o&&!o.dead?clamp((o.V-25)/170):0;set(this.wind.g.gain,q*q*.42*(this.ears[0]?.inside?.7:1));set(this.wind.fl.frequency,260+q*1500);set(this.rumble.g.gain,o&&!o.dead?clamp(o.shake*1.4+(o.grounded?clamp(o.V/45)*.8:0),0,1.6):0)}
  burst(buf,p,dur,f0,f1,vol,type='lowpass',rate=1,Q=.7){if(!this.ac||!this.on||!buf)return;const[v,pan]=this.hear(p),g=v*vol;if(g<.008)return;const ac=this.ac,s=ac.createBufferSource(),f=ac.createBiquadFilter(),a=ac.createGain(),L=this.ears[0]?this.ears[0].pos.distanceTo(p):0,t=ac.currentTime+Math.min(L/343,2.5);
    s.buffer=buf;s.playbackRate.value=rate;f.type=type;f.Q.value=Q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+dur);a.gain.setValueAtTime(g,t);a.gain.exponentialRampToValueAtTime(.0008,t+dur);const pn=ac.createStereoPanner&&ac.createStereoPanner();s.connect(f).connect(a);if(pn){pn.pan.value=pan;a.connect(pn).connect(this.out)}else a.connect(this.out);s.start(t,rnd(1.5),dur+.05)}
  gun(p){this.burst(this.noise,p.pos,.085,3200,420,.62,'lowpass',rnd(1.1,.9));this.burst(this.brown,p.pos,.12,340,70,1.3)}
  boom(p,k=1){this.burst(this.noise,p,1.7*k,1500,50,2.2*k);this.burst(this.brown,p,2.6*k,300,30,5*k)}
  hitting(p){this.burst(this.noise,p,.07,3600,2200,1.4,'bandpass',1,3)}
  hitBy(p){this.burst(this.noise,p,.16,1700,240,1.8);this.burst(this.noise,p,.1,4200,2600,.9,'bandpass',1,6)}
  thud(p,k=1){this.burst(this.brown,p,.4,260,50,3.5*k);this.burst(this.noise,p,.35,2600,700,.25*k,'bandpass',1,2)}
  click(p){this.burst(this.noise,p,.03,2600,1500,.5,'bandpass',1,4)}
}
