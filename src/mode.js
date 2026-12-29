/* The base class for every game mode, and the helpers that several of them share. */
import * as T from 'three';
import {V3,clamp,TEAM} from './util.js';
import {floorAt} from './terrain.js';
export const AMB='#ffc95c',PALE='#fff8ec',GOOD='#7ddc8a';
export const clock=t=>{t=Math.max(0,t);return`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`},lap=t=>`${Math.floor(t/60)}:${(t%60).toFixed(2).padStart(5,'0')}`;
export const pts=n=>Math.round(n).toLocaleString('en-US');
export class Mode{
  constructor(g){this.g=g;this.t=0;this.bases=false}
  start(){} step(dt){} place(p){p.spawn(!this.cold,p.lane||0)} status(){return null} prompt(){return''} marks(){return[]} scores(){return null}
  lost(p,how,by){} respawn(p){return true} bot(p){return{}} respawnTime=4; fight=true;
  you(){return this.g.views[0].p}
  finish(o){if(!this.over){this.over=true;this.g.finish(o)}}
}
export const faceOff=(p,d=1900,y=900)=>{const s=TEAM[p.team].sign;p.airStart((p.lane||0)*1+s*40,y,s*d,s>0?0:Math.PI)};

export const spawnFoe=(g,type,x,y,z,lv,name)=>{const p=g.addPlane(1,type,{ai:true,level:lv,name});const me=g.views[0].p.pos;p.airStart(x,Math.max(y,floorAt(x,z)+150),z,Math.atan2(-(me.x-x),-(me.z-z)));return p};
/* Courses that hug the ground: sample the route, keep clear of everything within reach of a wing, and limit how steep it gets. */
export function hug(c){const cv=new T.CatmullRomCurve3(c.path.map(([x,z])=>new V3(x,0,z)),false,'centripetal'),L=cv.getLength(),n=Math.round(L/15),P=cv.getSpacedPoints(n),d=L/n,S=.21*d,h=P.map(q=>{let m=0;for(const[i,k]of[[0,0],[28,0],[-28,0],[0,28],[0,-28]])m=Math.max(m,floorAt(q.x+i,q.z+k));return m+c.low});
  for(let i=1;i<=n;i++)h[i]=Math.max(h[i],h[i-1]-S);for(let i=n-1;i>=0;i--)h[i]=Math.max(h[i],h[i+1]-S);P.forEach((q,i)=>{let t=0,w=0;for(let k=-14;k<=14;k++){const g=15-Math.abs(k);t+=g*h[clamp(i+k,0,n)];w+=g}q.y=Math.max(t/w,h[i]-10)});const out=[],m=Math.round(c.step/d);for(let i=Math.round(700/d);i<=n;i+=m)out.push(P[i]);return{G:out,P,s:P[0]}}

export class Dogfight extends Mode{
  constructor(g){super(g);this.bases=true} cold=true;limit=5;
  scores(){const[x,y]=this.g.planes;return[y.deaths,x.deaths]} bot(p){return{avoid:true}}
  step(){const s=this.scores();if(Math.max(...s)>=this.limit)this.finish({scores:s,settle:2.4})}
}
export class Duel extends Dogfight{
  constructor(g){super(g);this.bases=false} cold=false;respawnTime=3;
  start(){this.go=3.2} place(p){faceOff(p,1750,1000);p.hold=this.go>0||this.next>0}
  step(dt){super.step(dt);const g=this.g;if(this.over)return;const n0=Math.ceil(this.go);if(this.go>0){this.go-=dt;if(Math.ceil(this.go)!==n0||this.go<=0){this.go>0?g.big(Math.ceil(this.go)):g.big('Fight!');g.beep(this.go>0?'tick':'go')}if(this.go<=0)for(const p of g.planes)p.hold=false}}
  lost(p){for(const q of this.g.planes)if(q!==p&&!q.remote)q.reset=2.9;this.go=5.2}
  status(){return this.go>0?null:['First to 5']}
}
