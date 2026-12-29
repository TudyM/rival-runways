import * as T from 'three';
export const V3=T.Vector3,Q=T.Quaternion;
export const $=id=>document.getElementById(id);
export const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, rnd=(a=1,b=0)=>b+Math.random()*(a-b);
export const smooth=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)};
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const ease=(k,dt)=>1-Math.exp(-k*dt);
export const col=h=>new T.Color(h);
export const UP=new V3(0,1,0);
export const jit=k=>new V3(rnd(k,-k),rnd(k,-k),rnd(k,-k));
export const store={get(k,d=null){try{return localStorage.getItem(k)??d}catch{return d}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
/** Repeatable random numbers, so both players get the same scenery. */
export const seeded=s=>(a=1,b=0)=>{s=s*16807%2147483647;return b+s/2147483647*(a-b)};
const mq=q=>!!globalThis.matchMedia?.(q).matches;export const calm=mq('(prefers-reduced-motion:reduce)');
export const coarse=mq('(pointer:coarse)');
export const TEAM=[{name:'Blue',hex:'#2f7de0',sign:1},{name:'Red',hex:'#e2432f',sign:-1}];
