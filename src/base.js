/* The two airfields: runway, apron, hangars, tower, parked aircraft, guns and lights. */
import * as T from 'three';
import {V3,seeded,TEAM} from './util.js';
import {RULES} from './config.js';
import {timeKey} from './atmos.js';
export const solids=[],spinners=[],turrets=[[],[]];
const cv=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;t.wrapS=t.wrapT=T.RepeatWrapping;return t};
let S;
function shared(tex){
  const r=seeded(5),noise=(g,w,h,n,a)=>{for(let i=0;i<n;i++){g.fillStyle=`rgba(${r()<.65?'20,16,12':'255,240,215'},${r(a)})`;g.beginPath();g.ellipse(r(w),r(h),r(w*.09,2),r(h*.05,2),r(3),0,7);g.fill()}};
  const corr=cv(512,512,(g,w,h)=>{for(let x=0;x<w;x+=16){const q=g.createLinearGradient(x,0,x+16,0);q.addColorStop(0,'#8a8f8c');q.addColorStop(.5,'#c6cac5');q.addColorStop(1,'#858a87');g.fillStyle=q;g.fillRect(x,0,16,h)}g.fillStyle='rgba(0,0,0,.25)';for(const y of[128,256,384])g.fillRect(0,y,w,3);noise(g,w,h,160,.14);for(let i=0;i<60;i++){const x=r(w),y=r(h),l=r(130,20),q=g.createLinearGradient(0,y,0,y+l);q.addColorStop(0,'rgba(112,58,28,.45)');q.addColorStop(1,'rgba(112,58,28,0)');g.fillStyle=q;g.fillRect(x,y,r(9,2),l)}});
  const runway=cv(1024,4096,(g,w,h)=>{g.fillStyle='#55534f';g.fillRect(0,0,w,h);noise(g,w,h,700,.09);
    for(let i=0;i<14;i++){g.fillStyle=`rgba(${70+r(26)|0},${69+r(24)|0},${66+r(20)|0},.55)`;g.fillRect(r(w*.8),r(h),r(260,80),r(240,60))}
    for(const e of[0,1])for(let i=0;i<90;i++){const x=w/2+(r()<.5?-1:1)*(60+r(46))+r(20),y=(e?h-430:430)+r(560,-300),l=r(330,90),q=g.createLinearGradient(0,y,0,y+l);q.addColorStop(0,'rgba(12,12,12,0)');q.addColorStop(.5,'rgba(12,12,12,.3)');q.addColorStop(1,'rgba(12,12,12,0)');g.fillStyle=q;g.fillRect(x,y,r(17,6),l)}
    g.fillStyle='rgba(236,230,214,.86)';g.fillRect(26,0,14,h);g.fillRect(w-40,0,14,h);for(let y=700;y<h-700;y+=190)g.fillRect(w/2-9,y,18,112);
    for(const e of[0,1]){g.save();if(e){g.translate(w,h);g.rotate(Math.PI)}for(let i=0;i<10;i++)if(i!==5)g.fillRect(92+i*(i>5?84:84)+(i>5?-0:0),50,42,210);g.fillRect(250,560,90,150);g.fillRect(w-340,560,90,150);g.font='900 190px "Saira Semi Condensed","Arial Narrow",sans-serif';g.textAlign='center';g.fillText(e?'36':'18',w/2,440);g.restore()}
    g.globalCompositeOperation='multiply';noise(g,w,h,500,.13);g.globalCompositeOperation='source-over'});
  const rep=(t,x,y)=>{const c=t.clone();c.repeat.set(x,y);c.needsUpdate=true;return c};
  const std=(o)=>new T.MeshStandardMaterial({roughness:.85,metalness:0,...o});
  const plaster=cv(256,256,(g,w,h)=>{g.fillStyle='#cbbfa3';g.fillRect(0,0,w,h);noise(g,w,h,120,.12);const q=g.createLinearGradient(0,h*.7,0,h);q.addColorStop(0,'rgba(60,48,34,0)');q.addColorStop(1,'rgba(60,48,34,.4)');g.fillStyle=q;g.fillRect(0,0,w,h)});
  const windows=cv(512,128,(g,w,h)=>{g.fillStyle='#b9ad92';g.fillRect(0,0,w,h);noise(g,w,h,70,.12);for(let x=22;x<w;x+=62){g.fillStyle='#2b363a';g.fillRect(x,34,34,44);g.fillStyle='rgba(180,215,225,.35)';g.fillRect(x,34,34,14);g.strokeStyle='#e8dfc9';g.lineWidth=3;g.strokeRect(x,34,34,44);g.beginPath();g.moveTo(x+17,34);g.lineTo(x+17,78);g.stroke()}});
  return{corr,rep,std,runway,plaster,windows,asphalt:tex.asphalt}}
export function makeBase(scene,tex,team,model){
  S=S||shared(tex);const s=TEAM[team].sign,b=new T.Group(),r=seeded(3+team),{std,rep}=S;b.position.set(0,RULES.padY,s*RULES.baseZ);if(s<0)b.rotation.y=Math.PI;scene.add(b);
  const flag=std({color:TEAM[team].hex,roughness:.6}),steel=std({color:'#7b8385',metalness:.7,roughness:.4}),dark=std({color:'#1d2122'}),olive=std({color:'#565c3a'}),tan=std({color:'#8f8258'}),sand=std({color:'#9d8a62'}),wood=std({color:'#6d5236'}),roof=std({map:rep(S.corr,3,3),color:'#8f9a84',metalness:.35,roughness:.55,bumpMap:rep(S.corr,3,3),bumpScale:3});
  const add=(g,m,x=0,y=0,z=0,p=b)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o},box=(w,h,d)=>new T.BoxGeometry(w,h,d),cyl=(a,c,h,n=16)=>new T.CylinderGeometry(a,c,h,n);
  const solid=(x,z,w,h,d)=>solids.push([s*x,RULES.padY,s*RULES.baseZ+s*z,w/2,h,d/2]);
  const flat=(w,d,m,x,z,k)=>{const g=new T.PlaneGeometry(w,d);g.rotateX(-Math.PI/2);const o=add(g,m,x,.05*k+.05,z);o.castShadow=false;m.polygonOffset=true;m.polygonOffsetFactor=-k*2;m.polygonOffsetUnits=-k*8;o.renderOrder=k-9;return o};
  const conc=(x,y)=>std({map:rep(S.asphalt,x,y),color:'#a79f8e',roughness:.95});
  flat(40,760,std({map:S.runway,bumpMap:rep(S.asphalt,4,60),bumpScale:.8,roughness:.93}),0,0,3);
  flat(96,300,conc(5,15),92,40,1);flat(18,560,conc(1,28),52,30,2);for(const z of[-240,40,300])flat(40,18,conc(2,1),30,z,2);flat(50,120,conc(3,6),-80,-30,1);flat(50,14,conc(3,1),-38,-30,2);
  // runway lamps
  const lamp=new T.MeshBasicMaterial({color:new T.Color(3,2.4,1.3).multiplyScalar(timeKey==='day'?.35:1)}),lg=new T.SphereGeometry(.22,8,6),lights=new T.InstancedMesh(lg,lamp,52),o=new T.Object3D();for(let i=0;i<52;i++){o.position.set(i%2?21.5:-21.5,.35,-375+Math.floor(i/2)*30);o.updateMatrix();lights.setMatrixAt(i,o.matrix)}b.add(lights);
  // hangars: arched, open, with a lit interior
  for(let i=0;i<3;i++){const z=-60+i*62,R=17,L=42,h=new T.Group();h.position.set(132,0,z);b.add(h);const arc=new T.CylinderGeometry(R,R,L,32,1,true,0,Math.PI);arc.rotateZ(Math.PI/2);const m1=add(arc,roof,0,0,0,h);m1.material=roof;const inn=add(new T.CylinderGeometry(R-.5,R-.5,L,24,1,true,0,Math.PI).rotateZ(Math.PI/2),std({color:'#4b4a43',side:T.BackSide}),0,0,0,h);inn.castShadow=false;
    const wall=(x,open)=>{const sh=new T.Shape();sh.absarc(0,0,R,0,Math.PI);if(open){const p=new T.Path();p.moveTo(-12.5,0);p.lineTo(12.5,0);p.lineTo(12.5,8.2);p.lineTo(-12.5,8.2);sh.holes.push(p)}const g=new T.ShapeGeometry(sh,24);const q=add(g,std({map:rep(S.corr,.05,.05),color:'#99a291',side:T.DoubleSide,roughness:.6}),x,0,0,h);q.rotation.y=Math.PI/2};wall(-L/2,true);wall(L/2,false);
    for(const k of[-1,1]){const d=add(box(.35,8.4,6.5),flag,-L/2-.5,4.2,k*15.6,h);d.material=std({map:rep(S.corr,1,1),color:TEAM[team].hex,roughness:.6,metalness:.2})}solid(132,z,L,R,R*2)}
  // control tower
  {const t=new T.Group();t.position.set(104,0,-128);b.add(t);add(box(16,6,20),std({map:S.windows}),0,3,0,t);add(box(17,.5,21),dark,0,6.2,0,t);add(box(8,16,8),std({map:S.plaster}),0,8,0,t);add(box(11.5,.6,11.5),dark,0,16.2,0,t);const gl=new T.MeshPhysicalMaterial({color:'#31474d',roughness:.06,metalness:.4,envMapIntensity:1.6});add(cyl(5.4,4.7,3.6,8),gl,0,18.3,0,t);for(let k=0;k<8;k++){const a=k/8*6.283+.39;add(box(.22,3.7,.22),steel,Math.sin(a)*5.1,18.3,Math.cos(a)*5.1,t)}add(cyl(6.2,6.2,.5,8),flag,0,20.3,0,t);add(cyl(.08,.12,9,6),steel,0,25,0,t);add(cyl(.05,.05,6,6),steel,2,23.5,1,t);solid(104,-128,16,21,20)}
  // radar, fuel farm, barracks, tents, crates, trucks
  {const d=new T.Group();d.position.set(-104,9,-120);b.add(d);spinners.push([d,.7]);add(cyl(1.2,2.4,9,10),std({map:S.plaster}),-104,4.5,-120);const sh=mesh=>mesh;const g=new T.SphereGeometry(6,24,10,0,6.283,0,.8);g.rotateX(Math.PI/2);const bowl=add(g,std({color:'#c9c3b0',side:T.DoubleSide,metalness:.3,roughness:.5}),0,3.4,-5.2,d);bowl.scale.z=.8;add(cyl(.12,.12,3.4,6),steel,0,3.4,0,d).rotation.x=Math.PI/2;add(box(1.2,3,1.2),steel,0,1.4,0,d);solid(-104,-120,8,14,8)}
  for(const z of[70,92,114]){const k=add(cyl(7.5,7.5,8,28),std({color:'#d5d0c0',roughness:.6,metalness:.15}),-128,4,z);add(cyl(7.6,7.6,.5,28),flag,-128,8,z);add(cyl(7.62,7.62,.5,28),steel,-128,4.6,z);solid(-128,z,15,8,15)}
  for(let i=0;i<4;i++){add(box(9,3.4,22),std({map:rep(S.windows,1,1)}),-100-i*0,1.7,-10+i*0+(i-1.5)*0+i*26-40);const f=add(cyl(5.6,5.6,22.6,3),std({color:'#5a4634'}),-100,3.9,-50+i*26);f.rotation.set(Math.PI/2,0,0);f.scale.set(1,1,.42);f.rotation.y=0;f.rotation.x=-Math.PI/2;solid(-100,-50+i*26,9,6,22)}
  for(let i=0;i<5;i++){const t=add(cyl(3.6,3.6,8,3),olive,-140-(i%2)*14,1.5,-90+i*17);t.rotation.set(Math.PI/2,0,0);t.rotation.x=-Math.PI/2;t.scale.z=.8}
  const crates=new T.InstancedMesh(box(1.4,1.1,1.1),wood,40);for(let i=0;i<40;i++){o.position.set(104+r(12,-6),.55+(i%3)*1.1,150+r(16,-8));o.rotation.y=r(.4,-.2);o.updateMatrix();crates.setMatrixAt(i,o.matrix)}crates.castShadow=crates.receiveShadow=true;b.add(crates);
  const truck=(x,z,a,c)=>{const t=new T.Group();t.position.set(x,0,z);t.rotation.y=a;b.add(t);add(box(2.3,.4,6.6),dark,0,.95,0,t);add(box(2.2,1.5,1.7),olive,0,1.9,-1.6,t);add(box(2.05,.6,.05),std({color:'#26373d',roughness:.1}),0,2.25,-2.46,t);add(box(2,1,1.5),olive,0,1.55,-2.9,t);const k=add(c?cyl(1.15,1.15,4,14):box(2.3,1.7,4),c?tan:olive,0,2.15,1.3,t);if(c)k.rotation.x=Math.PI/2;for(const q of[-2.7,1,2.2])for(const e of[-1,1]){const w=add(cyl(.48,.48,.32,14),dark,e*1.05,.48,q,t);w.rotation.z=Math.PI/2}};truck(70,-96,.3,false);truck(76,146,1.9,true);truck(-70,-66,2.6,false);truck(86,-30,.05,true);
  // parked aircraft
  for(const[x,z,a]of[[82,18,-1.2],[84,-12,-1.25],[-84,-4,1.3]]){const c=model.g.clone(true);c.children[0].children.forEach(q=>{if(q.children.length===2&&q.children[1].isMesh&&0)q.visible=false});c.position.set(x,2.35,z);c.rotation.set(.12,a,0,'YXZ');c.traverse(q=>{q.layers.set(0);if(q.isSprite)q.visible=false});c.visible=true;b.add(c);solid(x,z,9,4,9)}
  // windsock and flag
  add(cyl(.08,.1,8,6),steel,-32,4,300);const sock=add(new T.ConeGeometry(.75,4.4,14,1,true),std({color:'#e8762c',side:T.DoubleSide}),-32,7.7,302.4);sock.rotation.x=Math.PI/2-.12;add(cyl(.1,.14,17,8),steel,62,8.5,-150);const fl=add(new T.PlaneGeometry(7,4,8,1),std({color:TEAM[team].hex,side:T.DoubleSide}),65.6,14.6,-150);{const p=fl.geometry.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(p.getX(i)*1.3)*.45);fl.geometry.computeVertexNormals()}
  // sandbagged anti-aircraft guns
  for(const[x,z]of[[-62,-400],[62,-400],[-70,330],[78,340]]){const ring=new T.InstancedMesh(new T.CapsuleGeometry(.34,.75,3,8),sand,72);let q=0;for(let l=0;l<3;l++)for(let k=0;k<24;k++){const a=(k+l*.5)/24*6.283;o.position.set(x+Math.cos(a)*4.4,.28+l*.5,z+Math.sin(a)*4.4);o.rotation.set(Math.PI/2,0,a,'YXZ');o.rotation.set(0,-a,0);o.rotateX(Math.PI/2);o.updateMatrix();ring.setMatrixAt(q++,o.matrix)}ring.castShadow=ring.receiveShadow=true;b.add(ring);
    const g=new T.Group();g.position.set(x,1.7,z);b.add(g);add(cyl(.5,1.3,1.6,10),steel,x,.8,z);add(box(1.5,.9,1.4),olive,0,0,.2,g);add(box(2.6,1.6,.12),olive,0,.3,-.8,g);for(const k of[-.42,.42]){const c=add(cyl(.06,.1,3.6,10),dark,k,.2,-2.4,g);c.rotation.x=Math.PI/2;const f=add(cyl(.17,.09,.4,10),dark,k,.2,-4.2,g);f.rotation.x=-Math.PI/2}turrets[team].push({g,pos:new V3(s*x,RULES.padY+2,s*RULES.baseZ+s*z),flip:s<0})}
}
