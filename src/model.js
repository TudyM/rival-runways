/* Builds an aircraft from its description in planes.js: lofted hull, real aerofoil wings, painted skins, moving parts and a
   cockpit with live gauges. */
import * as T from 'three';
import {V3,clamp,lerp,smooth,seeded,TEAM} from './util.js';
import {PLANES,BOMBER} from './planes.js';
import {GLASS} from './post.js';

export const curve=(keys,z)=>{ // smooth interpolation through rows of [z, …values]
  let i=1;while(i<keys.length-2&&keys[i+1][0]<z)i++;const a=keys[i-1],b=keys[i],c=keys[i+1]||keys[i],d=keys[i+2]||c;
  if(z<=b[0]&&i===1){const t=clamp((z-a[0])/(b[0]-a[0]));return a.map((v,k)=>lerp(v,b[k],Math.sin(t*Math.PI/2)))}
  const t=clamp((z-b[0])/(c[0]-b[0]||1));return b.map((v,k)=>{const m0=(c[k]-a[k])*(c[0]-b[0])/((c[0]-a[0])||1),m1=(d[k]-b[k])*(c[0]-b[0])/((d[0]-b[0])||1),t2=t*t,t3=t2*t;return(2*t3-3*t2+1)*v+(t3-2*t2+t)*m0+(-2*t3+3*t2)*c[k]+(t3-t2)*m1})};
export function mesh(rows,cols,at,flip){ // a rows × cols grid of points → geometry
  const p=[],uv=[],ix=[];for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const q=at(i/(rows-1),j/(cols-1));p.push(q[0],q[1],q[2]);uv.push(q[3]||0,q[4]||0)}
  for(let i=0;i<rows-1;i++)for(let j=0;j<cols-1;j++){const a=i*cols+j,b=a+1,c=a+cols,d=c+1;flip?ix.push(a,b,c,b,d,c):ix.push(a,c,b,b,c,d)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g}
function weld(g,rows,cols){const n=g.attributes.normal,a=new V3(),b=new V3();for(let i=0;i<rows;i++){const p=i*cols,q=p+cols-1;a.fromBufferAttribute(n,p);b.fromBufferAttribute(n,q);a.add(b).normalize();n.setXYZ(p,a.x,a.y,a.z);n.setXYZ(q,a.x,a.y,a.z)}return g}
const loft=(rows,R=84,C=45)=>{const z0=rows[0][0],z1=rows[rows.length-1][0];return weld(mesh(R,C,(i,j)=>{const z=lerp(z0,z1,i),[,y,w,u,d,p]=curve(rows,z),a=j*Math.PI*2,s=Math.sin(a),c=Math.cos(a),e=2/p;return[Math.sign(s)*Math.abs(s)**e*w,y+Math.sign(c)*Math.abs(c)**e*(c>0?u:d),z,i,j]},false),R,C)};
const thick=(x,t)=>5*t*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1036*x**4);
/** A strip of wing from span s0..s1 and chord c0..c1 as a closed shell. side: 1 right, -1 left. */
function foil(W,s0,s1,c0,c1,side,ns=14){
  const nc=c0?7:17,C=nc*2-1,at=(i,j)=>{const s=lerp(s0,s1,1-(1-i)**(s1>.95?1.7:1)),k=j*(C-1),up=k<=nc-1,f=up?1-k/(nc-1):(k-nc+1)/(nc-1),q=c0+(c1-c0)*(1-Math.cos(f*Math.PI/2)),ch=W.chord(s);
      let y=thick(clamp(q),W.t(s))*(up?1:-1)*ch;if(c0&&f<.12)y*=lerp(.35,1,f/.12);y+=(W.camber||0)*4*q*(1-q)*ch;return[side*s*W.span,W.y(s)+y,W.qz(s)+(q-.25)*ch,(up?0:.5)+s*.5,1-q]};
  const g=mesh(ns,C,at,side<0);const cap=(i,flip)=>{const b=i*C,ix=[...g.index.array];for(let j=0;j<nc-1;j++){const a=b+j,d=b+C-1-j,t=[a,a+1,d,a+1,d-1,d];if(flip)t.reverse();ix.push(...t)}g.setIndex(ix)};cap(0,side>0);cap(ns-1,side<0);return g}

/* ───────── paint: a colour sheet, a bump sheet and a sheet of roughness (green) and metalness (blue) ───────── */
let detail=1;export const setDetail=k=>{detail=k};
function skins(L,team,type){
  const r=seeded(team?77:31),K=detail,sheet=(w,h)=>{const c=document.createElement('canvas');c.width=w*K;c.height=h*K;const g=c.getContext('2d');g.scale(K,K);return g},Z0=L.hull[0][0],Z1=L.hull[L.hull.length-1][0],LEN=Z1-Z0;
  const mark=team?'#b92d1e':'#1f5fbf',ringc='#ece5d6',metal=L.paint==='metal',[ca,cb,cu]=L.colors[team],ORMp='rgb(0,132,18)',ORMm='rgb(0,84,236)';
  const grime=(g,w,h,n,al)=>{for(let i=0;i<n;i++){g.fillStyle=r()<.6?`rgba(20,16,12,${r(al)})`:`rgba(255,245,225,${r(al*.7)})`;const s=r(46,3);g.beginPath();g.ellipse(r(w),r(h),s*r(2.5,.6),s*.5,r(3),0,7);g.fill()}};
  const base=(g,m,w,h,x,ww)=>{m.fillStyle=metal?ORMm:ORMp;m.fillRect(x,0,ww,h);g.fillStyle=ca;g.fillRect(x,0,ww,h);
    if(metal){for(let i=0;i<ww*h/9000;i++){const px=x+Math.floor(r(ww)/70)*70,py=Math.floor(r(h)/64)*64,k=Math.floor(r(34,-30));g.fillStyle=k>0?`rgba(255,255,255,${k/190})`:`rgba(20,30,40,${-k/210})`;g.fillRect(px,py,r(3)<1?140:70,64);m.fillStyle=`rgba(0,${Math.floor(r(150,50))},235,.35)`;m.fillRect(px,py,70,64)}return}
    if(L.paint==='two')return;g.save();g.beginPath();g.rect(x,0,ww,h);g.clip();g.fillStyle=cb;g.filter=`blur(${4*K}px)`;for(let i=0;i<Math.ceil(ww*h/150000);i++){const px=x+r(ww),py=r(h),R=r(230,110);g.beginPath();for(let k=0;k<=14;k++){const a=k/14*6.283,q=R*(1+.45*Math.sin(a*2+i)+.28*Math.sin(a*3+i*2));g.lineTo(px+Math.cos(a)*q*1.35,py+Math.sin(a)*q)}g.fill()}g.restore()};
  const lines=(g,b,Q)=>{for(const[x0,y0,x1,y1]of Q){for(const[c,col,w]of[[g,metal?'rgba(20,24,30,.62)':'rgba(10,10,10,.55)',1.9],[b,'#383838',2.6]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()}
      const n=Math.hypot(x1-x0,y1-y0)/9,dx=y1-y0,dy=-(x1-x0),m=Math.hypot(dx,dy);for(let i=0;i<n;i++)for(const s of[-6,6]){const x=lerp(x0,x1,i/n)+dx/m*s,y=lerp(y0,y1,i/n)+dy/m*s;g.fillStyle='rgba(12,12,12,.34)';g.fillRect(x-.9,y-.9,1.8,1.8);b.fillStyle='#a6a6a6';b.fillRect(x-1.2,y-1.2,2.4,2.4)}}};
  const both=(g,m,f)=>{f(g,c=>c);const o=m.fillStyle;f(m,()=>ORMp);m.fillStyle=o};
  const ring=(g,m,x,y,rx,ry)=>both(g,m,(q,c)=>{for(const[k,col]of[[1,mark],[.74,ringc],[.42,mark]]){q.fillStyle=c(col);q.beginPath();q.ellipse(x,y,rx*k,ry*k,0,0,7);q.fill()}});
  const flatBump=(b,w,h)=>{b.fillStyle='#808080';b.fillRect(0,0,w,h)};
  // hull: x runs nose → tail, y runs around from the top (0) under the belly (½) back to the top (1)
  const g=sheet(2048,1024),b=sheet(2048,1024),m=sheet(2048,1024);flatBump(b,2048,1024);base(g,m,2048,1024,0,2048);const X=z=>(z-Z0)/LEN*2048,pm=2048/LEN;
  if(L.paint==='two'){for(const[y,h]of[[-10,262],[772,270]]){g.fillStyle=cb;g.filter=`blur(${7*K}px)`;g.fillRect(-20,y,2090,h);g.filter='none'}}
  if(!metal){const ug=g.createLinearGradient(0,320,0,704);ug.addColorStop(0,cu+'00');ug.addColorStop(.13,cu);ug.addColorStop(.87,cu);ug.addColorStop(1,cu+'00');g.fillStyle=ug;g.fillRect(0,320,2048,384)}
  const bz=L.band||3.4;if(metal){both(g,m,(q,c)=>{q.fillStyle=c(mark);q.beginPath();q.moveTo(0,0);q.lineTo(X(Z0+LEN*.115),0);q.lineTo(X(Z0+LEN*.2),256);q.lineTo(X(Z0+LEN*.115),512);q.lineTo(X(Z0+LEN*.2),768);q.lineTo(X(Z0+LEN*.115),1024);q.lineTo(0,1024);q.fill();q.fillStyle=c('#1b1d20');q.fillRect(X(Z0+LEN*.12),0,X(Z0+LEN*.36)-X(Z0+LEN*.12),66);q.fillRect(X(Z0+LEN*.12),958,X(Z0+LEN*.36)-X(Z0+LEN*.12),66)})}
  else both(g,m,(q,c)=>{if(!L.radial&&!L.booms){q.fillStyle=c(mark);q.fillRect(0,0,X(Z0+LEN*.05),1024);q.fillStyle=c(ringc);q.fillRect(X(Z0+LEN*.05),0,6,1024)}});
  both(g,m,(q,c)=>{if(L.booms)return;q.fillStyle=c(ringc);q.fillRect(X(bz-.05),0,.4*pm,1024);q.fillStyle=c(mark);q.fillRect(X(bz),0,.3*pm,1024)});
  const Q=[];for(let z=Z0+LEN*.1;z<Z1-.6;z+=LEN*.095)Q.push([X(z),0,X(z),1024]);for(const y of[150,262,400,512,624,762,874])Q.push([X(Z0+LEN*.1),y,X(Z0+LEN*.84),y]);for(const y of[190,834])Q.push([X(Z0+LEN*.1),y,X(Z0+LEN*.28),y]);lines(g,b,Q);
  if(!L.booms)for(const y of[275,749]){ring(g,m,X(bz-1.32),y,.52*pm,150);both(g,m,(q,c)=>{q.save();q.translate(X(bz-2.98),y);if(y>500)q.scale(-1,-1);q.fillStyle=c(ringc);q.scale(pm/226,1);q.font='900 172px "Saira Stencil One",Impact,sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillText(L.code[team],0,0);q.restore()})}
  if(L.stacks||L.radial){const z=L.stacks?L.stacks[0]:-1.6;for(const y of[212,812]){const q=g.createLinearGradient(X(z),0,X(z+4),0);q.addColorStop(0,'rgba(18,14,12,.8)');q.addColorStop(.35,'rgba(24,18,15,.42)');q.addColorStop(1,'rgba(40,32,26,0)');g.fillStyle=q;g.filter=`blur(${7*K}px)`;g.beginPath();g.moveTo(X(z),y-12);g.lineTo(X(z+4.1),y-46);g.lineTo(X(z+4.1),y+50);g.lineTo(X(z),y+14);g.fill();g.filter='none'}}
  grime(g,2048,1024,metal?160:420,metal?.06:.10);g.fillStyle='rgba(20,15,10,.24)';g.filter=`blur(${18*K}px)`;g.fillRect(X(Z0+LEN*.12),480,LEN*.38*pm,64);g.filter='none';
  g.font='600 15px "Saira Semi Condensed",sans-serif';g.fillStyle=metal?'rgba(20,20,20,.7)':'rgba(240,235,220,.6)';for(let i=0;i<26;i++)g.fillText(['NO STEP','OIL 72 L','LIFT HERE','FUEL 100','JACK','GROUND'][i%6],X(lerp(Z0+1,Z1-1.4,r())),[250,300,720,770][i%4]+r(40,-40));
  if(!metal){m.fillStyle='rgba(0,90,230,.8)';g.fillStyle='rgba(176,180,180,.75)';for(let i=0;i<260;i++){const e=r()<.6?X(Z0+LEN*r(.4,.1)):r(2048),y=[150,262,400,624,762,874][Math.floor(r(6))]+r(7,-7),w=r(7,1),h=r(4,1);g.fillRect(e,y,w,h);m.fillRect(e,y,w,h)}}
  // wings: left half of the sheet is the upper side, right half the lower side; x = span, y = leading edge (0) → trailing edge
  const w=sheet(2048,1024),wb=sheet(2048,1024),wm=sheet(2048,1024);flatBump(wb,2048,1024);base(w,wm,1024,1024,0,1024);if(metal)base(w,wm,1024,1024,1024,1024);else{w.fillStyle=cu;w.fillRect(1024,0,1024,1024);wm.fillStyle=ORMp;wm.fillRect(1024,0,1024,1024)}if(L.paint==='two'){w.fillStyle=cb;w.fillRect(0,0,1024,1024)}
  const guns=[...L.guns.can,...L.guns.mg];for(const o of[0,1024]){const M=[];for(const s of[.12,.24,.36,.5,.55,.68,.82,.92])M.push([o+s*1024,0,o+s*1024,1024]);for(const y of[130,330,560,770])M.push([o+60,y,o+990,y]);lines(w,wb,M);if(!metal)both(w,wm,(q,c)=>{q.fillStyle=c('#d9b233');q.fillRect(o+420,0,540,14)});
    w.fillStyle='#1d1d1d';for(const s of guns)w.fillRect(o+s*1024-7,2,14,30);const q=w.createLinearGradient(0,20,0,420);q.addColorStop(0,'rgba(15,12,10,.7)');q.addColorStop(1,'rgba(15,12,10,0)');w.fillStyle=q;w.filter=`blur(${6*K}px)`;for(const s of guns)w.fillRect(o+s*1024-9,18,18,400);w.filter='none'}
  const Wc=L.wing.chord(.7),ry=.60/Wc*1024,rx=.60/L.wing.span*1024;ring(w,wm,.70*1024,470,rx,ry);ring(w,wm,1024+.72*1024,470,rx*.9,ry*.9);if(metal)both(w,wm,(q,c)=>{for(const o of[0,1024]){q.fillStyle=c(mark);q.fillRect(o+880,0,34,1024);q.fillStyle=c('#1c1e21');q.fillRect(o+920,0,14,1024)}});
  grime(w,2048,1024,metal?160:420,metal?.05:.09);w.strokeStyle='rgba(120,20,15,.7)';w.setLineDash([22,14]);w.lineWidth=5;w.strokeRect(150,350,230,380);w.setLineDash([]);if(!metal){w.fillStyle='rgba(176,180,180,.8)';wm.fillStyle='rgba(0,90,230,.8)';for(let i=0;i<240;i++){const e=r(330,60),y=r()<.5?r(18):r(1000),a=r(9,2),h=r(6,2);w.fillRect(e,y,a,h);wm.fillRect(e,y,a,h)}}
  const p=sheet(512,512),pb=sheet(512,512),pmm=sheet(512,512);flatBump(pb,512,512);base(p,pmm,512,512,0,512);if(L.paint==='two'){p.fillStyle=cb;p.fillRect(0,0,512,512)}lines(p,pb,[[80,0,80,512],[170,0,170,512],[336,0,336,512],[426,0,426,512],[0,330,512,330]]);if(metal)both(p,pmm,(q,c)=>{q.fillStyle=c(mark);q.fillRect(150,0,70,512);q.fillRect(406,0,70,512)});grime(p,512,512,90,metal?.05:.1);
  const tx=(q,srgb)=>{const t=new T.CanvasTexture(q.canvas);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=16;return t};
  const std=(c,bm,o)=>{const t=tx(o);return new T.MeshStandardMaterial({map:tx(c,true),bumpMap:tx(bm),bumpScale:metal?1:1.4,roughness:1,metalness:1,roughnessMap:t,metalnessMap:t,envMapIntensity:metal?1.25:1})};
  return{hull:std(g,b,m),wing:std(w,wb,wm),tail:std(p,pb,pmm),mark:new T.MeshStandardMaterial({color:mark,roughness:.3,metalness:.1}),plain:new T.MeshStandardMaterial({color:metal?ca:L.paint==='two'?cb:ca,roughness:metal?.34:.5,metalness:metal?.9:.1})}}

const M=()=>({steel:new T.MeshStandardMaterial({color:'#8d9091',roughness:.32,metalness:.9}),dark:new T.MeshStandardMaterial({color:'#15171a',roughness:.55,metalness:.35}),rubber:new T.MeshStandardMaterial({color:'#111',roughness:.95}),burnt:new T.MeshStandardMaterial({color:'#4b372b',roughness:.55,metalness:.75}),green:new T.MeshStandardMaterial({color:'#4c5a45',roughness:.75}),engine:new T.MeshStandardMaterial({color:'#4a4c4e',roughness:.45,metalness:.8}),
  glass:new T.MeshPhysicalMaterial({color:'#d5e6ea',roughness:.03,metalness:0,transparent:true,opacity:.2,envMapIntensity:2.4,side:T.DoubleSide,depthWrite:false}),skin:new T.MeshStandardMaterial({color:'#a87556',roughness:.8}),leather:new T.MeshStandardMaterial({color:'#4a2f1d',roughness:.75}),cloth:new T.MeshStandardMaterial({color:'#59563d',roughness:.95}),
  tip:new T.MeshStandardMaterial({color:'#d8ae2f',roughness:.5}),hot:new T.MeshBasicMaterial({color:new T.Color(5,1.5,.35),transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,opacity:0})});
let shared;
function discTexture(n){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d'),d=g.createImageData(256,256);for(let y=0;y<256;y++)for(let x=0;x<256;x++){const X=x/127.5-1,Y=y/127.5-1,r=Math.hypot(X,Y),a=Math.atan2(Y,X),k=(y*256+x)*4,tip=r>.93&&r<.985;let al=r<.12||r>.99?0:(.11+.15*Math.pow(Math.abs(Math.sin(a*n/2+r*1.1)),6))*(1-r*.35);if(tip)al*=1.15;d.data[k]=tip?120:26;d.data[k+1]=tip?96:26;d.data[k+2]=tip?34:26;d.data[k+3]=al*255}g.putImageData(d,0,0);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}
export function glow(){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),q=g.createRadialGradient(32,32,0,32,32,32);q.addColorStop(0,'#fff');q.addColorStop(.25,'rgba(255,220,150,.8)');q.addColorStop(1,'rgba(255,140,40,0)');g.fillStyle=q;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)}

const skinCache={},geoCache={};
export function makeModel(type,team){
  const spec=type==='bomber'?BOMBER:PLANES[type],L=spec.look,m=shared||(shared=M()),K=skinCache[type+team]||(skinCache[type+team]=skins(L,team,type)),g=new T.Group(),body=new T.Group();g.add(body);
  let gi=0;const G=f=>geoCache[type+'|'+gi]||(geoCache[type+'|'+gi]=f());
  const add=(f,mt,x=0,y=0,z=0,p=body)=>{gi++;const o=new T.Mesh(typeof f==='function'?G(f):f,mt);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;if(mt.transparent){o.layers.set(GLASS);o.castShadow=o.receiveShadow=false}p.add(o);return o};
  const cyl=(a,b,h,n=12)=>()=>new T.CylinderGeometry(a,b,h,n),box=(x,y,z)=>()=>new T.BoxGeometry(x,y,z),HULL=L.hull,big=type==='bomber';
  const parts={wings:[],ail:[],flap:[],elev:[],rud:[],lid:null},props=[],[ey,ez]=L.eye;
  { // the skin over the cockpit is its own piece, hidden from the pilot's seat
    const both=()=>{const k=type+'hull';if(!geoCache[k]){const a=loft(HULL,big?70:90,45),l=a.clone(),A=[],B=[],p=a.attributes.position,ix=a.index.array;for(let i=0;i<ix.length;i+=3){let z=0,y=0;for(let q=0;q<3;q++){z+=p.getZ(ix[i+q])/3;y+=p.getY(ix[i+q])/3}(z>ez-.82&&z<ez+.95&&y>ey-.9?B:A).push(ix[i],ix[i+1],ix[i+2])}a.setIndex(A);l.setIndex(B);geoCache[k]=[a,l]}return geoCache[k]};const[a,l]=both();add(a,K.hull);parts.lid=add(l,K.hull)}
  if(L.booms)for(const s of[-1,1])add(()=>loft(L.booms.hull,70,33),K.hull,s*L.booms.x,0,0);
  const W=L.wing,Tl=L.tail,ty=Tl.y,TAIL={span:Tl.span,chord:Tl.chord,qz:s=>Tl.z+s*.16*(Tl.flat?0:1),y:()=>ty,t:()=>.09},F=L.fin,FIN={span:F.span,chord:F.chord,qz:s=>F.z+s*F.sweep,y:()=>0,t:()=>.09};
  for(const s of[1,-1]){const wg=new T.Group();body.add(wg);parts.wings.push(wg);const n=W.kink?30:22;
    add(()=>foil(W,.03,.125,0,1,s,5),K.wing,0,0,0,wg);add(()=>foil(W,.125,.92,0,.772,s,n),K.wing,0,0,0,wg);add(()=>foil(W,.92,.9995,0,1,s,16),K.wing,0,0,0,wg);
    const hinge=(s0,s1,list)=>{const at=q=>new V3(s*q*W.span,W.y(q)+W.camber*.6*W.chord(q),W.qz(q)+(.772-.25)*W.chord(q)),a=at(s0),b=at(s1),h=new T.Group();h.position.copy(a);const ax=b.clone().sub(a).normalize().multiplyScalar(s);add(()=>foil(W,s0,s1,.775,1,s,10),K.wing,-a.x,-a.y,-a.z,h);wg.add(h);list.push({h,ax})};
    if(W.kink){hinge(.13,W.kink-.004,parts.flap);hinge(W.kink+.004,.52,parts.flap)}else hinge(.13,.51,parts.flap);hinge(.545,.915,parts.ail);
    add(()=>foil(TAIL,.02,.12,0,1,s,4),K.tail);add(()=>foil(TAIL,.12,.9995,0,.62,s,14),K.tail);
    {const at=q=>new V3(s*q*TAIL.span,TAIL.y(q),TAIL.qz(q)+(.63-.25)*TAIL.chord(q)),a=at(.12),h=new T.Group();h.position.copy(a);add(()=>foil(TAIL,.12,.985,.63,1,s,12),K.tail,-a.x,-a.y,-a.z,h);body.add(h);parts.elev.push({h,ax:new V3(1,0,0)})}
    const gy=q=>W.y(q)+.01,gz=q=>W.qz(q)-.25*W.chord(q);for(const q of L.guns.can){const c=add(cyl(.042,.055,.85,10),m.dark,s*q*W.span,gy(q),gz(q)-.3,wg);c.rotation.x=Math.PI/2}for(const q of L.guns.mg){const c=add(cyl(.024,.024,.3,8),m.dark,s*q*W.span,gy(q),gz(q)-.05,wg);c.rotation.x=Math.PI/2}
    const nav=add(()=>new T.SphereGeometry(.055,8,6),s>0?(shared.navG||(shared.navG=new T.MeshBasicMaterial({color:new T.Color(.3,4,1)}))):(shared.navR||(shared.navR=new T.MeshBasicMaterial({color:new T.Color(5,.3,.2)}))),s*.978*W.span,W.y(.978)+.03,W.qz(.978),wg);nav.castShadow=false;
    if(L.stacks){const[z,k,dz,y]=L.stacks;for(const bx of L.booms?[-L.booms.x,L.booms.x]:[0])for(let i=0;i<k;i++){const q=curve(L.booms?L.booms.hull:HULL,z+i*dz);const e=add(cyl(.05,.042,.2,8),m.burnt,bx+s*(q[2]-.0),y,z+i*dz);e.rotation.set(Math.PI/2,0,-s*.55)}}}
  // fins
  for(const fx of F.twin?(F.twin===1?[-L.booms.x,L.booms.x]:[-F.twin,F.twin]):[0]){const h=new T.Group();h.position.set(fx,F.twin?ty-.05:.28,0);h.rotation.z=Math.PI/2;body.add(h);add(()=>foil(FIN,0,.9995,0,.62,1,16),K.tail,0,0,0,h);if(F.twin)add(()=>foil({...FIN,span:F.span*.45},0,.9995,0,1,-1,10),K.tail,0,0,0,h);
    const at=q=>new V3(q*FIN.span,0,FIN.qz(q)+(.63-.25)*FIN.chord(q)),a=at(.05),r=new T.Group();r.position.copy(a);const ax=at(.9).sub(a).normalize();add(()=>foil(FIN,.05,.985,.63,1,1,12),K.tail,-a.x,-a.y,-a.z,r);h.add(r);parts.rud.push({h:r,ax})}
  if(F.fillet)add(()=>mesh(12,9,(i,j)=>{const z=lerp(F.z-2.1,F.z+.2,i),[,y,,u]=curve(HULL,z),a=(j-.5)*Math.PI,hh=.04+.55*i*i;return[Math.sin(a)*.05*(1+i),y+u*.9+Math.cos(a)*hh,z,.5+i*.2,.02]},false),K.tail);
  if(L.scoop){const q=L.scoop;add(()=>mesh(18,21,(i,j)=>{const z=lerp(q.z[0],q.z[1],i),k=Math.sin(Math.PI*clamp(i*.86+.14))**.6,a=j*Math.PI*2;return[Math.sin(a)*q.w*k,q.y+Math.cos(a)*q.h*k,z,.3+i*.2,.45+j*.1]},false),K.hull);add(box(q.w*1.45,q.h*.95,.03),m.dark,0,q.y-q.h*.42,q.z[0]+.08)}
  add(cyl(.012,.03,.75,6),m.dark,0,ey+(L.booms?-.1:0)+.05,ez+1.5);{const s=.8,p=add(cyl(.018,.018,.7,6),m.steel,-s*W.span,W.y(s)-.1,W.qz(s)-.25*W.chord(s)-.1);p.rotation.x=Math.PI/2}
  // radial engine: cowling ring, cylinders, crankcase
  const radial=(R,z0,z1,x,y,n)=>{const c=add(()=>{const q=new T.LatheGeometry([[.60,.10],[.66,.02],[.76,-.03],[.87,-.01],[.96,.08],[1,.22],[1,.72],[.975,.93],[.93,1],[.90,.99],[.92,.7],[.90,.25],[.72,.14],[.60,.10]].map(([a,b])=>new T.Vector2(a*R,z0+b*(z1-z0))),44);q.rotateX(Math.PI/2);const u=q.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,.02+u.getY(i)*.16,u.getX(i));return q},K.hull,x,y,0);c.material=K.hull;add(cyl(R*.24,R*.3,.32,18),m.steel,x,y,z0+.22).rotation.x=Math.PI/2;add(cyl(R*.88,R*.88,.04,24),m.dark,x,y,z0+.55*(z1-z0)).rotation.x=Math.PI/2;
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2,h=new T.Group();h.position.set(x,y,z0+.32);h.rotation.z=a;body.add(h);for(let k=0;k<5;k++)add(cyl(R*.125,R*.125,R*.045,10),m.engine,0,R*(.38+k*.09),0,h);add(cyl(R*.02,R*.02,R*.5,5),m.steel,R*.09,R*.55,-.1,h)}
    const ex=add(cyl(.08,.07,.35,8),m.burnt,x+R*.72,y-R*.62,z1+.1);ex.rotation.x=1.2;const e2=add(cyl(.08,.07,.35,8),m.burnt,x-R*.72,y-R*.62,z1+.1);e2.rotation.x=1.2};
  const PR=[...L.props];if(L.radial)radial(L.radial.r,L.radial.z[0],L.radial.z[1],0,0,L.radial.n);
  if(L.nacelles)for(const s of[-1,1])for(const[x,y,z,r]of L.nacelles){add(()=>{const q=new T.LatheGeometry([[r*.95,1.1],[r*1.0,1.6],[r*.8,3],[r*.35,4.3],[.02,4.8]].map(([a,b])=>new T.Vector2(a,b)),28);q.rotateX(Math.PI/2);return q},K.plain,s*x,y,z);radial(r,z,z+1.2,s*x,y,9);PR.push({x:s*x,y,z:z-.12,r:1.85,n:3})}
  // propellers
  for(const P of PR){const prop=new T.Group();prop.position.set(P.x,P.y,P.z);body.add(prop);const R=L.spin,sp=add(()=>{const q=new T.LatheGeometry([[0,2],[.18,1.95],[.44,1.69],[.69,1.23],[.88,.67],[.985,.15],[1,-.15],[.92,-.25]].map(([a,b])=>new T.Vector2(a*R,b*R)),30);q.rotateX(-Math.PI/2);return q},K.mark,0,0,0,prop);
    const blades=new T.Group();prop.add(blades);const bg=()=>mesh(18,13,(i,j)=>{const r=lerp(R*.75,P.r,i),ch=P.r*.185*Math.sin(Math.PI*clamp(.16+i*.80))**.7+.02,tw=lerp(1.05,.32,Math.sqrt(i))*(P.rev?-1:1),a=j*Math.PI*2,x=Math.cos(a)*ch/2,y=Math.sin(a)*ch*.075*(1.6-i);return[x*Math.cos(tw)-y*Math.sin(tw),r,x*Math.sin(tw)+y*Math.cos(tw)]});
    for(let i=0;i<P.n;i++){const h=new T.Group();h.rotation.z=i*Math.PI*2/P.n;blades.add(h);add(bg,m.dark,0,0,0,h);const t=add(box(.1,.1,.035),m.tip,0,P.r-.06,.03,h);t.rotation.y=-.3}
    const dt=shared['d'+P.n]||(shared['d'+P.n]=discTexture(P.n)),disc=add(()=>new T.CircleGeometry(P.r*1.02,40),new T.MeshBasicMaterial({map:dt,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.9}),0,0,-.02,prop);disc.renderOrder=7;props.push({blades,disc,dir:P.rev?-1:1})}
  // jet: intake lip, dark duct, hot nozzle
  let flame=null;if(L.jet){const[z,r]=L.jet.lip;add(()=>new T.TorusGeometry(r,.035,12,36),m.steel,0,-.02,z);add(()=>{const q=new T.CylinderGeometry(r*.98,r*.6,1.4,28,1,true);q.rotateX(-Math.PI/2);return q},shared.duct||(shared.duct=new T.MeshStandardMaterial({color:'#1a1c1e',roughness:.8,side:T.DoubleSide})),0,-.02,z+.7);add(()=>new T.SphereGeometry(r*.42,18,12),m.steel,0,-.02,z+.75);
    const[nz,nr]=L.jet.nozzle;const q=add(()=>{const q=new T.CylinderGeometry(nr*.86,nr*1.03,.55,28,1,true);q.rotateX(Math.PI/2);return q},shared.noz||(shared.noz=new T.MeshStandardMaterial({color:'#3a3230',roughness:.4,metalness:.85,side:T.DoubleSide})),0,.05,nz+.2);add(()=>new T.CircleGeometry(nr*.84,24),m.dark,0,.05,nz-.1);const hm=m.hot.clone();flame=add(()=>new T.ConeGeometry(nr*.8,2.6,20,1,true).rotateX(Math.PI/2).translate(0,0,1.3),hm,0,.05,nz+.25);const h2=add(()=>new T.CircleGeometry(nr*.8,24),hm,0,.05,nz);flame.ring=h2}
  if(L.guns.nose)for(let i=0;i<L.guns.nose;i++){const s=i%2?1:-1,q=L.jet?[s*.34,-.28-(i>1?.12:0),HULL[0][0]+.75]:[s*(.09+(i>1?.07:0)),-.04-(i>1?.12:0),HULL[0][0]+.12];const c=add(cyl(.028,.034,.8,8),m.dark,...q);c.rotation.x=Math.PI/2}
  // canopy and pilot
  const canopy=new T.Group();body.add(canopy);{const[c0,c1]=L.canopy.z,ch=L.canopy.h,cw=L.canopy.w,bub=(i,j,o=0)=>{const z=lerp(c0,c1,i),k=Math.sin(Math.PI*clamp(lerp(.12,.995,i)))**(L.canopy.bubble?.6:.52),a=(j-.5)*Math.PI*1.04;const[,y,hw,u]=curve(HULL,z);return[Math.sin(a)*(Math.min(hw*.86,cw)*lerp(1,k,.55)+o),y+u*.62+Math.cos(a)*(ch*k+u*.2+o),z,i,j]};
    const gl=add(()=>mesh(24,25,(i,j)=>bub(i,j),false),m.glass,0,0,0,canopy);gl.renderOrder=8;const tube=(f,r)=>add(()=>{const pts=f();return new T.TubeGeometry(new T.CatmullRomCurve3(pts),pts.length*2,r,6)},L.paint==='metal'?m.steel:m.green,0,0,0,canopy),seq=(n,f)=>()=>Array.from({length:n},(_,k)=>{const q=f(k/(n-1));return new V3(q[0],q[1],q[2])});
    for(const q of L.canopy.rails)tube(seq(15,j=>bub(q,lerp(.08,.92,j),.006)),q<.25&&q>.1?.019:.013);for(const s of[-1,1]){tube(seq(4,i=>bub(lerp(.02,.2,i),.5+s*.12,.006)),.012);tube(seq(12,i=>bub(lerp(.02,.95,i),.5+s*.36,.006)),.014)}
    if(L.canopy.rails.length>5)tube(seq(12,i=>bub(lerp(.14,.9,i),.5,.006)),.011)}
  const pilot=new T.Group();pilot.position.set(0,ey-.395,ez+.04);body.add(pilot);const torso=add(()=>new T.SphereGeometry(.22,16,12),m.cloth,0,.02,.02,pilot);torso.scale.set(1.05,1,.75);add(()=>new T.SphereGeometry(.125,18,14),m.leather,0,.34,0,pilot);const face=add(()=>new T.SphereGeometry(.105,16,12),m.skin,0,.325,-.045,pilot);face.scale.set(.85,1,.8);add(box(.17,.05,.05),m.dark,0,.365,-.11,pilot);add(box(.5,.62,.09),m.green,0,.12,.27,pilot);
  // landing gear: swings in towards the belly (or back, for the twin)
  const gear=[],wheel=(h,x,y,k=1)=>{const w=add(()=>new T.TorusGeometry(.225*k,.10*k,12,24),m.rubber,x,y,0,h);w.rotation.y=Math.PI/2;const hub=add(cyl(.16*k,.16*k,.13*k,14),m.steel,x,y,0,h);hub.rotation.z=Math.PI/2};
  if(L.gear){const Gx=L.gear,len=1.93+Gx.y-.325;for(const s of[1,-1]){const h=new T.Group();h.position.set(s*Gx.x,Gx.y,Gx.z);body.add(h);add(cyl(.055,.055,len-.1,10),m.steel,0,-len*.45,0,h);add(cyl(.075,.075,.45,10),m.dark,0,-.2,0,h);wheel(h,s*.12,-len);const d=add(box(.03,len*.8,.42),K.plain,s*-.1,-len*.42,0,h);gear.push({h,s,back:Gx.back})}
    if(L.nose){const l2=1.93+L.nose.y-.26,h=new T.Group();h.position.set(0,L.nose.y,L.nose.z);body.add(h);add(cyl(.045,.05,l2,10),m.steel,0,-l2*.5,0,h);wheel(h,0,-l2,.8);gear.push({h,s:0,back:1})}}
  const tw=new T.Group();if(L.tw){tw.position.set(0,0,L.tw);body.add(tw);add(cyl(.03,.03,.5,8),m.steel,0,-.2,.08,tw).rotation.x=-.35;const tq=add(()=>new T.TorusGeometry(.09,.05,8,14),m.rubber,0,-.42,.17,tw);tq.rotation.y=Math.PI/2}
  // bomber turrets
  const turrets=[];if(L.turrets)for(const[x,y,z]of L.turrets){const h=new T.Group();h.position.set(x,y,z);body.add(h);add(()=>new T.SphereGeometry(.55,18,12),m.glass,0,0,0,h);add(box(.5,.35,.6),m.dark,0,0,0,h);for(const s of[-.15,.15]){const c=add(cyl(.03,.04,1.3,8),m.dark,s,.05,-.9,h);c.rotation.x=Math.PI/2}turrets.push(h)}
  // cockpit interior, only shown from the pilot's seat
  let pit=null,stick=null,panel=null;if(!big){pit=new T.Group();pit.visible=false;pit.position.set(0,ey-1.015,ez-.30);body.add(pit);const pc=shared.pc||(shared.pc=Object.assign(document.createElement('canvas'),{width:1024,height:512})),gt=shared.pt||(shared.pt=Object.assign(new T.CanvasTexture(pc),{colorSpace:T.SRGBColorSpace,anisotropy:8}));panel={c:pc,t:gt};
    const pn=add(()=>new T.PlaneGeometry(.80,.40),shared.pm||(shared.pm=new T.MeshStandardMaterial({map:gt,roughness:.7,emissive:'#ffffff',emissiveMap:gt,emissiveIntensity:.32})),0,.655,-.46,pit);pn.rotation.x=-.16;pn.scale.setScalar(.92);
    add(()=>mesh(10,17,(i,j)=>{const a=(j-.5)*Math.PI,z=lerp(-.44,-.62,i);return[Math.sin(a)*.42,.66+Math.cos(a)*(.215-.03*i),z]},true),m.dark,0,0,0,pit);
    for(const s of[-1,1]){add(box(.05,.34,1.5),m.green,s*.41,.56,.2,pit);add(box(.12,.05,1.4),m.dark,s*.36,.71,.25,pit)}add(box(.8,.03,1.5),m.dark,0,.33,.2,pit);
    const sight=new T.Group();sight.position.set(0,.90,-.42);pit.add(sight);add(box(.09,.06,.1),m.dark,0,-.025,0,sight);
    const fr=L.paint==='metal'?m.steel:m.green;add(()=>new T.TubeGeometry(new T.CatmullRomCurve3([[-.43,.62],[-.41,.86],[-.31,1.13],[-.14,1.30],[0,1.335],[.14,1.30],[.31,1.13],[.41,.86],[.43,.62]].map(q=>new V3(q[0],q[1],-.30+(q[1]-.62)*.12))),48,L.canopy.bubble?.008:.0125,8),fr,0,0,0,pit);
    for(const s of[-1,1]){if(!L.canopy.bubble)add(()=>new T.TubeGeometry(new T.CatmullRomCurve3([new V3(s*.13,.86,-.62),new V3(s*.17,1.08,-.42),new V3(s*.2,1.26,-.23)]),12,.010,8),fr,0,0,0,pit);else gi++;add(()=>new T.TubeGeometry(new T.LineCurve3(new V3(s*.42,.80,-.3),new V3(s*.40,.82,1)),1,.016,8),fr,0,0,0,pit)}
    stick=new T.Group();stick.position.set(0,.33,-.02);pit.add(stick);add(cyl(.016,.02,.3,8),m.dark,0,.15,0,stick);add(()=>new T.TorusGeometry(.05,.013,8,18),m.rubber,0,.34,0,stick)}
  const flashes=[],gunAt=L.guns.nose?[[.2,-.1,HULL[0][0]-.3]]:[...L.guns.can,...L.guns.mg].slice(0,1).flatMap(q=>[[q*W.span,W.y(q),W.qz(q)-.25*W.chord(q)-.8],[-q*W.span,W.y(q),W.qz(q)-.25*W.chord(q)-.8]]);shared.fm=shared.fm||new T.SpriteMaterial({map:glow(),blending:T.AdditiveBlending,depthWrite:false,color:new T.Color(3,2.2,1.2)});for(const q of gunAt){const f=new T.Sprite(shared.fm);f.position.set(...q);f.scale.setScalar(1.3);f.visible=false;f.layers.set(GLASS);body.add(f);flashes.push(f)}
  g.scale.setScalar(spec.scale||1.2);
  return{g,type,team,body,props,parts,gear,tw,canopy,pilot,pit,stick,panel,flashes,flame,turrets,look:L}}

/** Moves every visible part to match the state: control inputs, gear, flaps, propeller, jet glow. */
export function poseModel(m,s,dt){
  const set=(p,a)=>p.h.quaternion.setFromAxisAngle(p.ax,a);
  m.parts.ail.forEach((a,i)=>set(a,(i?1:-1)*s.a*.38));m.parts.flap.forEach(f=>set(f,s.flapPos*.62));m.parts.elev.forEach(e=>set(e,-s.e*.42));m.parts.rud.forEach(r=>set(r,-s.r*.42));
  for(const k of m.gear){if(k.back)k.h.rotation.x=(1-s.gearPos)*1.6;else k.h.rotation.z=-k.s*(1-s.gearPos)*1.62;k.h.visible=s.gearPos>.02}m.tw.visible=s.gearPos>.4;
  const rps=s.rpm/60*.48,f=smooth(5,13,rps);for(const p of m.props){p.blades.rotation.z+=p.dir*Math.min(rps*6.283,38)*dt;p.blades.visible=f<.98;p.disc.visible=f>.02;p.disc.material.opacity=f*.9;p.disc.rotation.z+=p.dir*dt*9}
  if(m.flame){const k=clamp((s.rpm-4200)/5600),q=k*k*(s.boost?1.5:.75);m.flame.material.opacity=q*(.8+.2*Math.random());m.flame.scale.set(1,1,.5+q*(s.boost?1.5:.8));m.flame.visible=k>.02}
  if(m.stick)m.stick.rotation.set(-s.e*.3,0,-s.a*.35)}

/** Draws the six gauges on the instrument panel. */
export function drawPanel(m,s){
  const c=m.panel.c.getContext('2d');c.fillStyle='#1a1c1b';c.fillRect(0,0,1024,512);c.fillStyle='#232625';for(let i=0;i<60;i++)c.fillRect((i*173)%1024,(i*97)%512,60,2);
  const dial=(x,y,r,v,max,label,step,big,red)=>{c.fillStyle='#050606';c.beginPath();c.arc(x,y,r,0,7);c.fill();c.strokeStyle='#4a4d4b';c.lineWidth=7;c.stroke();const A=q=>-Math.PI*1.25+q/max*Math.PI*1.5;c.textAlign='center';c.textBaseline='middle';
    if(red){c.strokeStyle='#d2402c';c.lineWidth=6;c.beginPath();c.arc(x,y,r-10,A(red),A(max));c.stroke()}
    for(let q=0;q<=max+.01;q+=step){const a=A(q),l=Math.abs(q/big-Math.round(q/big))<.01;c.strokeStyle='#e9e4d2';c.lineWidth=l?4:2;c.beginPath();c.moveTo(x+Math.cos(a)*(r-9),y+Math.sin(a)*(r-9));c.lineTo(x+Math.cos(a)*(r-(l?25:18)),y+Math.sin(a)*(r-(l?25:18)));c.stroke();if(l){c.fillStyle='#e9e4d2';c.font='600 20px "Saira Semi Condensed",sans-serif';c.fillText(Math.round(q),x+Math.cos(a)*(r-42),y+Math.sin(a)*(r-42))}}
    c.fillStyle='#a9a593';c.font='600 17px "Saira Semi Condensed",sans-serif';c.fillText(label,x,y+r*.46);const a=A(clamp(v,0,max));c.strokeStyle='#fff7e0';c.lineWidth=6;c.beginPath();c.moveTo(x-Math.cos(a)*14,y-Math.sin(a)*14);c.lineTo(x+Math.cos(a)*(r-24),y+Math.sin(a)*(r-24));c.stroke();c.fillStyle='#777';c.beginPath();c.arc(x,y,9,0,7);c.fill()};
  dial(170,140,112,s.ias*3.6,800,'km/h',50,200);dial(854,140,112,(s.alt%1000)/100,10,'×100 m',1,1);c.fillStyle='#e9e4d2';c.font='700 24px "Saira Semi Condensed",sans-serif';c.fillText(Math.floor(s.alt/1000)+' km',854,108);
  s.jet?dial(170,385,98,s.rpm/1000,12,'rpm ×1000',1,2,10.5):dial(170,385,98,s.rpm/100,36,'rpm ×100',2,6,31);dial(854,385,98,s.temp,140,'engine °C',10,40,115);dial(400,405,76,s.fuel*100,100,'fuel %',10,50);dial(624,405,76,s.g+3,12,'G',1,3,11);
  // artificial horizon
  c.save();c.beginPath();c.arc(512,165,135,0,7);c.clip();c.translate(512,165);c.rotate(-s.bank);c.fillStyle='#4f86a8';c.fillRect(-300,-600+s.pitch*230,600,600);c.fillStyle='#5b4630';c.fillRect(-300,s.pitch*230,600,600);c.strokeStyle='#fff';c.lineWidth=4;c.beginPath();c.moveTo(-200,s.pitch*230);c.lineTo(200,s.pitch*230);c.stroke();c.lineWidth=2;for(const d of[-.52,-.26,.26,.52]){c.beginPath();c.moveTo(-34,(s.pitch-d)*230);c.lineTo(34,(s.pitch-d)*230);c.stroke()}c.restore();
  c.strokeStyle='#4a4d4b';c.lineWidth=8;c.beginPath();c.arc(512,165,135,0,7);c.stroke();c.strokeStyle='#ffb52e';c.lineWidth=6;c.beginPath();c.moveTo(440,165);c.lineTo(488,165);c.lineTo(512,182);c.lineTo(536,165);c.lineTo(584,165);c.stroke();
  const lamp=(x,on,col,t)=>{c.fillStyle=on?col:'#2b2b2b';c.beginPath();c.arc(x,488,9,0,7);c.fill();c.fillStyle='#a9a593';c.font='600 15px "Saira Semi Condensed",sans-serif';c.fillText(t,x,468)};lamp(330,s.gearPos>.98,'#46d36a','gear');lamp(700,s.fire,'#ff3b25','fire');
  m.panel.t.needsUpdate=true}
