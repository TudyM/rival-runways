/* The fighter: lofted fuselage, real aerofoil wings, painted skins, moving parts and a cockpit with live gauges. */
import * as T from 'three';
import {V3,clamp,lerp,smooth,seeded,TEAM} from './util.js';
import {PLANE} from './config.js';

const curve=(keys,z)=>{ // smooth interpolation through rows of [z, …values]
  let i=1;while(i<keys.length-2&&keys[i+1][0]<z)i++;const a=keys[i-1],b=keys[i],c=keys[i+1]||keys[i],d=keys[i+2]||c;
  if(z<=b[0]&&i===1){const t=clamp((z-a[0])/(b[0]-a[0]));return a.map((v,k)=>lerp(v,b[k],Math.sin(t*Math.PI/2)))}
  const t=clamp((z-b[0])/(c[0]-b[0]||1));return b.map((v,k)=>{const m0=(c[k]-a[k])*.5*(c[0]-b[0])/((c[0]-a[0])*.5||1),m1=(d[k]-b[k])*.5*(c[0]-b[0])/((d[0]-b[0])*.5||1),t2=t*t,t3=t2*t;return(2*t3-3*t2+1)*v+(t3-2*t2+t)*m0+(-2*t3+3*t2)*c[k]+(t3-t2)*m1})};
function mesh(rows,cols,at,flip){ // a rows × cols grid of points → geometry
  const p=[],uv=[],ix=[];for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const q=at(i/(rows-1),j/(cols-1));p.push(q[0],q[1],q[2]);uv.push(q[3],q[4])}
  for(let i=0;i<rows-1;i++)for(let j=0;j<cols-1;j++){const a=i*cols+j,b=a+1,c=a+cols,d=c+1;flip?ix.push(a,b,c,b,d,c):ix.push(a,c,b,b,c,d)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g}
function weld(g,rows,cols){const n=g.attributes.normal,a=new V3(),b=new V3();for(let i=0;i<rows;i++){const p=i*cols,q=p+cols-1;a.fromBufferAttribute(n,p);b.fromBufferAttribute(n,q);a.add(b).normalize();n.setXYZ(p,a.x,a.y,a.z);n.setXYZ(q,a.x,a.y,a.z)}return g}

// z, centre height, half width, height above, depth below, squareness
const HULL=[[-3.42,-.02,.40,.40,.42,2],[-3.2,-.02,.47,.46,.52,2.05],[-2.6,0,.53,.52,.66,2.25],[-1.7,0,.56,.55,.74,2.4],[-.9,0,.575,.58,.76,2.4],[0,0,.565,.62,.73,2.3],[.9,.02,.52,.66,.64,2.2],[1.8,.05,.42,.60,.52,2.1],[2.9,.1,.30,.46,.40,2],[4,.16,.19,.32,.28,2],[5,.22,.09,.2,.17,2],[5.65,.26,.02,.05,.05,2]];
const Z0=-3.42,Z1=5.65;
const hull=()=>{const R=72,C=41;return weld(mesh(R,C,(i,j)=>{const z=lerp(Z0,Z1,i),[,y,w,u,d,p]=curve(HULL,z),a=j*Math.PI*2,s=Math.sin(a),c=Math.cos(a),e=2/p;return[Math.sign(s)*Math.abs(s)**e*w,y+Math.sign(c)*Math.abs(c)**e*(c>0?u:d),z,i,j]},false),R,C)};

const thick=(x,t)=>5*t*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1036*x**4);
const WING={span:5.65,chord:s=>2.5*Math.sqrt(Math.max(1-(s*.992)**2.6,.0004)),qz:s=>-.42+s*.12,y:s=>-.42+s*.55,t:s=>lerp(.135,.075,s),camber:.02};
const TAIL={span:1.95,chord:s=>1.18*Math.sqrt(Math.max(1-(s*.985)**2.8,.0005))*(1-.18*s),qz:s=>4.35+s*.18,y:()=>.32,t:()=>.09,camber:0};
const FIN={span:1.42,chord:s=>1.5*Math.sqrt(Math.max(1-(s*.97)**3,.0008))*(1-.28*s),qz:s=>4.62+s*.34,y:()=>0,t:()=>.09,camber:0};
/** A strip of wing from span s0..s1 and chord c0..c1 as a closed shell. side: 1 right, -1 left. */
function foil(W,s0,s1,c0,c1,side,ns=14){
  const nc=c0?7:15,C=nc*2-1,at=(i,j)=>{const s=lerp(s0,s1,1-(1-i)**(s1>.95?1.7:1)),k=j*(C-1),up=k<=nc-1,f=up?1-k/(nc-1):(k-nc+1)/(nc-1),q=c0+(c1-c0)*(1-Math.cos(f*Math.PI/2))*1,ch=W.chord(s);
      let y=thick(clamp(q),W.t(s))*(up?1:-1)*ch;if(c0&&f<.12)y*=lerp(.35,1,f/.12);y+=W.camber*4*q*(1-q)*ch;return[side*s*W.span,W.y(s)+y,W.qz(s)+(q-.25)*ch,(up?0:.5)+s*.5,1-q]};
  const g=mesh(ns,C,at,side<0);const cap=(i,flip)=>{const o=g.attributes.position,b=i*C,ix=[...g.index.array];for(let j=0;j<nc-1;j++){const a=b+j,d=b+C-1-j;const t=[a,a+1,d,a+1,d-1,d];if(flip)t.reverse();ix.push(...t)}g.setIndex(ix)};cap(0,side>0);cap(ns-1,side<0);return g}

/* ───────── paint ───────── */
function skins(team){
  const r=seeded(team?77:31),cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d')]};
  const S=team?{a:'#a5875c',b:'#6d5a3e',under:'#a9b3b6',mark:'#c23222',ring:'#efe6d2',in:'#c23222'}:{a:'#5d6b73',b:'#3b4a44',under:'#a7b4bd',mark:'#1f5fbf',ring:'#efe9da',in:'#1f5fbf'};
  const grime=(g,w,h,n,al)=>{for(let i=0;i<n;i++){g.fillStyle=r()<.6?`rgba(20,16,12,${r(al)})`:`rgba(255,245,225,${r(al*.7)})`;const s=r(46,3);g.beginPath();g.ellipse(r(w),r(h),s*r(2.5,.6),s*.5,r(3),0,7);g.fill()}};
  const camo=(g,x,y,w,h)=>{g.fillStyle=S.a;g.fillRect(x,y,w,h);g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.fillStyle=S.b;g.filter='blur(5px)';for(let i=0;i<Math.ceil(w*h/150000);i++){const px=x+r(w),py=y+r(h),R=r(230,110);g.beginPath();for(let k=0;k<=14;k++){const a=k/14*6.283,q=R*(1+.45*Math.sin(a*2+i)+.28*Math.sin(a*3+i*2));g.lineTo(px+Math.cos(a)*q*1.35,py+Math.sin(a)*q)}g.fill()}g.restore()};
  const lines=(g,b,L)=>{for(const[x0,y0,x1,y1]of L){for(const[c,col,w]of[[g,'rgba(12,12,12,.55)',2.2],[b,'#3a3a3a',3]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()}
      const n=Math.hypot(x1-x0,y1-y0)/11,dx=(y1-y0),dy=-(x1-x0),m=Math.hypot(dx,dy);for(let i=0;i<n;i++)for(const s of[6]){const x=lerp(x0,x1,i/n)+dx/m*s,y=lerp(y0,y1,i/n)+dy/m*s;g.fillStyle='rgba(15,15,15,.33)';g.fillRect(x-1,y-1,2,2);b.fillStyle='#9d9d9d';g.fillStyle='rgba(255,250,235,.16)';b.fillRect(x-1.4,y-1.4,3,3)}}};
  const ring=(g,x,y,rx,ry)=>{for(const[k,c]of[[1,S.mark],[.74,S.ring],[.42,S.in]]){g.fillStyle=c;g.beginPath();g.ellipse(x,y,rx*k,ry*k,0,0,7);g.fill()}};
  const bumpBase=(b,w,h)=>{b.fillStyle='#808080';b.fillRect(0,0,w,h)};
  // fuselage: x runs nose → tail, y runs around from the top (0) under the belly (½) back to the top (1)
  const[F,g]=cv(2048,1024),[FB,b]=cv(2048,1024);bumpBase(b,2048,1024);camo(g,0,0,2048,1024);
  const ug=g.createLinearGradient(0,320,0,704);ug.addColorStop(0,S.under+'00');ug.addColorStop(.13,S.under);ug.addColorStop(.87,S.under);ug.addColorStop(1,S.under+'00');g.fillStyle=ug;g.fillRect(0,320,2048,384);
  const X=z=>(z-Z0)/(Z1-Z0)*2048;g.fillStyle=S.ring;g.fillRect(X(3.55),0,X(3.95)-X(3.55),1024);g.fillStyle=S.mark;g.fillRect(X(3.6),0,X(3.9)-X(3.6),1024);g.fillStyle=S.mark;g.fillRect(0,0,X(-2.98),1024);g.fillStyle=S.ring;g.fillRect(X(-2.98),0,7,1024);
  const L=[];for(const z of[-2.55,-1.45,-.95,.35,1.35,2.3,3.2,4.2])L.push([X(z),0,X(z),1024]);for(const y of[150,262,400,512,624,762,874])L.push([X(-2.55),y,X(4.2),y]);for(const y of[180,844])L.push([X(-2.55),y,X(-.95),y]);lines(g,b,L);
  for(const y of[275,749]){ring(g,X(2.3),y,118,150);g.save();g.translate(X(.62),y);if(y>500)g.scale(-1,-1);g.fillStyle=S.ring;g.font='900 176px "Saira Stencil One",Impact,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(team?'R7':'B4',0,0);g.restore()}
  for(const y of[212,812]){const q=g.createLinearGradient(X(-2.4),0,X(1.6),0);q.addColorStop(0,'rgba(18,14,12,.85)');q.addColorStop(.35,'rgba(24,18,15,.5)');q.addColorStop(1,'rgba(40,32,26,0)');g.fillStyle=q;g.filter='blur(7px)';g.beginPath();g.moveTo(X(-2.45),y-12);g.lineTo(X(1.7),y-46);g.lineTo(X(1.7),y+50);g.lineTo(X(-2.45),y+14);g.fill();g.filter='none'}
  grime(g,2048,1024,420,.10);g.fillStyle='rgba(20,15,10,.28)';g.filter='blur(18px)';g.fillRect(X(-2.4),480,X(1.2)-X(-2.4),64);g.filter='none';
  // wings: left half of the sheet is the upper side, right half the lower side; x = span, y = leading edge (0) → trailing edge
  const[W,w]=cv(2048,1024),[WB,wb]=cv(2048,1024);bumpBase(wb,2048,1024);camo(w,0,0,1024,1024);w.fillStyle=S.under;w.fillRect(1024,0,1024,1024);
  for(const o of[0,1024]){const M=[];for(const s of[.12,.24,.36,.5,.55,.68,.82,.92])M.push([o+s*1024,0,o+s*1024,1024]);for(const y of[130,330,560,770])M.push([o+100,y,o+(y===770?940:990),y]);lines(w,wb,M);w.fillStyle='#d9b233';w.fillRect(o+420,0,540,16);
    w.fillStyle='#2a2a2a';for(const s of[.33,.37,.41])w.fillRect(o+s*1024-7,4,14,34);const q=w.createLinearGradient(0,20,0,420);q.addColorStop(0,'rgba(15,12,10,.75)');q.addColorStop(1,'rgba(15,12,10,0)');w.fillStyle=q;w.filter='blur(6px)';for(const s of[.33,.37,.41])w.fillRect(o+s*1024-9,20,18,400);w.filter='none'}
  ring(w,.70*1024,470,112,330);ring(w,1024+.72*1024,470,100,300);grime(w,2048,1024,420,.09);w.strokeStyle='rgba(120,20,15,.7)';w.setLineDash([22,14]);w.lineWidth=5;w.strokeRect(150,350,230,380);w.setLineDash([]);
  const tx=(c,srgb)=>{const t=new T.CanvasTexture(c);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
  // tail surfaces reuse a plain painted sheet
  const[P,p]=cv(512,512),[PB,pb]=cv(512,512);bumpBase(pb,512,512);camo(p,0,0,512,512);lines(p,pb,[[80,0,80,512],[170,0,170,512],[336,0,336,512],[426,0,426,512],[0,330,512,330]]);grime(p,512,512,90,.1);
  const std=(m,bm,k=1)=>new T.MeshStandardMaterial({map:tx(m,true),bumpMap:tx(bm),bumpScale:1.4*k,roughness:.52,metalness:.18});
  return{hull:std(F,FB),wing:std(W,WB),tail:std(P,PB),mark:new T.MeshStandardMaterial({color:S.mark,roughness:.38,metalness:.1}),S}}
const M=()=>({steel:new T.MeshStandardMaterial({color:'#8d9091',roughness:.35,metalness:.85}),dark:new T.MeshStandardMaterial({color:'#17191a',roughness:.6,metalness:.3}),rubber:new T.MeshStandardMaterial({color:'#121212',roughness:.95}),burnt:new T.MeshStandardMaterial({color:'#4b372b',roughness:.6,metalness:.7}),green:new T.MeshStandardMaterial({color:'#4c5a45',roughness:.75}),
  glass:new T.MeshPhysicalMaterial({color:'#cfe3e6',roughness:.04,metalness:0,transparent:true,opacity:.17,envMapIntensity:2.2,specularIntensity:1,side:T.DoubleSide,depthWrite:false}),skin:new T.MeshStandardMaterial({color:'#a87556',roughness:.8}),leather:new T.MeshStandardMaterial({color:'#4a2f1d',roughness:.75}),cloth:new T.MeshStandardMaterial({color:'#59563d',roughness:.95})});
let shared;
function discTexture(){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');const d=g.createImageData(256,256);for(let y=0;y<256;y++)for(let x=0;x<256;x++){const X=x/127.5-1,Y=y/127.5-1,r=Math.hypot(X,Y),a=Math.atan2(Y,X),k=(y*256+x)*4,tip=r>.93&&r<.985;let al=r<.12||r>.99?0:(.13+.13*Math.pow(Math.abs(Math.sin(a*2+r*1.1)),6))*(1-r*.35);if(tip)al*=1.15;d.data[k]=tip?120:26;d.data[k+1]=tip?96:26;d.data[k+2]=tip?34:26;d.data[k+3]=al*255}g.putImageData(d,0,0);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}

export function makeModel(team){
  const m=shared||(shared=M()),K=skins(team),g=new T.Group(),body=new T.Group();g.add(body);
  const add=(geo,mt,x=0,y=0,z=0,p=body)=>{const o=new T.Mesh(geo,mt);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o};
  const cyl=(r1,r2,h,n=12)=>new T.CylinderGeometry(r1,r2,h,n),box=(x,y,z)=>new T.BoxGeometry(x,y,z);
  const parts={wings:[],ail:[],flap:[],elev:[],rud:null};
  { // the skin over the cockpit is its own piece, hidden from the pilot's seat
    const g=hull(),lid=g.clone(),A=[],B=[],p=g.attributes.position,ix=g.index.array;for(let i=0;i<ix.length;i+=3){let z=0,y=0;for(let k=0;k<3;k++){z+=p.getZ(ix[i+k])/3;y+=p.getY(ix[i+k])/3}(z>-.52&&z<1.25&&y>.12?B:A).push(ix[i],ix[i+1],ix[i+2])}g.setIndex(A);lid.setIndex(B);add(g,K.hull);parts.lid=add(lid,K.hull)}
    for(const s of[1,-1]){const wg=new T.Group();body.add(wg);parts.wings.push(wg);
    add(foil(WING,.04,.125,0,1,s,4),K.wing,0,0,0,wg);add(foil(WING,.125,.92,0,.772,s,20),K.wing,0,0,0,wg);add(foil(WING,.92,.9995,0,1,s,14),K.wing,0,0,0,wg);
    const hinge=(W,s0,s1,mt,list,dir)=>{const at=q=>new V3(s*q*W.span,W.y(q)+W.camber*.6*W.chord(q),W.qz(q)+(.772-.25)*W.chord(q)),a=at(s0),b=at(s1),h=new T.Group();h.position.copy(a);const ax=b.clone().sub(a).normalize().multiplyScalar(s);const o=add(foil(W,s0,s1,.775,1,s,8),mt,-a.x,-a.y,-a.z,h);wg.add(h);list.push({h,ax});return o};
    hinge(WING,.13,.51,K.wing,parts.flap);hinge(WING,.545,.915,K.wing,parts.ail);
    add(foil(TAIL,.02,.12,0,1,s,4),K.tail);add(foil(TAIL,.12,.9995,0,.62,s,14),K.tail);
    {const W=TAIL,at=q=>new V3(s*q*W.span,W.y(q),W.qz(q)+(.63-.25)*W.chord(q)),a=at(.12),h=new T.Group();h.position.copy(a);const ax=new V3(1,0,0);add(foil(W,.12,.985,.63,1,s,12),K.tail,-a.x,-a.y,-a.z,h);body.add(h);parts.elev.push({h,ax})}
    const gy=q=>WING.y(q)+.01,gz=q=>WING.qz(q)-.25*WING.chord(q);
    const can=add(cyl(.045,.055,.85,10),m.dark,s*.33*WING.span,gy(.33),gz(.33)-.3,wg);can.rotation.x=Math.PI/2;for(const q of[.39,.43]){const c=add(cyl(.025,.025,.3,8),m.dark,s*q*WING.span,gy(q),gz(q)-.05,wg);c.rotation.x=Math.PI/2}
    const nav=add(new T.SphereGeometry(.055,8,6),new T.MeshBasicMaterial({color:s>0?'#38ff7a':'#ff3a2a'}),s*5.52,WING.y(.99)+.03,WING.qz(.99),wg);nav.castShadow=false;
    for(let i=0;i<6;i++){const e=add(cyl(.05,.042,.2,8),m.burnt,s*.55,.2,-2.42+i*.22);e.rotation.set(Math.PI/2,0,0);e.rotation.y=0;e.rotation.z=-s*.55}}
  {const h=new T.Group();h.position.set(0,.3,0);h.rotation.z=Math.PI/2;body.add(h);add(foil(FIN,0,.9995,0,.62,1,14),K.tail,0,0,0,h);const at=q=>new V3(q*FIN.span,0,FIN.qz(q)+(.63-.25)*FIN.chord(q)),a=at(.05),r=new T.Group();r.position.copy(a);const ax=at(.9).sub(a).normalize();add(foil(FIN,.05,.985,.63,1,1,12),K.tail,-a.x,-a.y,-a.z,r);h.add(r);parts.rud={h:r,ax}}
  // scoop, mast, pitot
  add(mesh(14,17,(i,j)=>{const z=lerp(-.7,1.5,i),k=Math.sin(Math.PI*clamp(i*.86+.14))**.6,a=j*Math.PI*2;return[Math.sin(a)*.30*k,-.66-.02+Math.cos(a)*.24*k,z,.3+i*.2,.45+j*.1]},false),K.hull);add(box(.44,.22,.03),m.dark,0,-.78,-.62);
  add(cyl(.012,.03,.75,6),m.dark,0,1.0,1.75);{const p=add(cyl(.018,.018,.7,6),m.steel,-.8*WING.span,WING.y(.8)-.1,WING.qz(.8)-.25*WING.chord(.8)-.1);p.rotation.x=Math.PI/2}
  // propeller
  const prop=new T.Group();prop.position.set(0,-.02,-3.5);body.add(prop);const sp=new T.LatheGeometry([[0,.78],[.07,.76],[.17,.66],[.27,.48],[.345,.26],[.385,.06],[.39,-.06],[.36,-.1]].map(a=>new T.Vector2(...a)),28);sp.rotateX(-Math.PI/2);add(sp,K.mark,0,0,0,prop);
  const blades=new T.Group();prop.add(blades);const bg=mesh(16,13,(i,j)=>{const r=lerp(.3,1.72,i),ch=.30*Math.sin(Math.PI*clamp(.16+i*.80))**.7+.02,tw=lerp(1.05,.32,Math.sqrt(i)),a=j*Math.PI*2,x=Math.cos(a)*ch/2,y=Math.sin(a)*ch*.075*(1.6-i);return[x*Math.cos(tw)-y*Math.sin(tw),r,x*Math.sin(tw)+y*Math.cos(tw),0,0]});
  const tip=new T.MeshStandardMaterial({color:'#d8ae2f',roughness:.5});for(let i=0;i<4;i++){const h=new T.Group();h.rotation.z=i*Math.PI/2;blades.add(h);add(bg,m.dark,0,0,0,h);const t=add(box(.1,.1,.035),tip,0,1.66,.03,h);t.rotation.y=-.3}
  const disc=new T.Mesh(new T.CircleGeometry(1.76,40),new T.MeshBasicMaterial({map:shared.disc||(shared.disc=discTexture()),transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.9}));disc.position.z=-.02;disc.renderOrder=7;prop.add(disc);
  // canopy and pilot
  const canopy=new T.Group();body.add(canopy);const CZ0=-.62,CZ1=1.55,bub=(i,j,o=0)=>{const z=lerp(CZ0,CZ1,i),k=Math.sin(Math.PI*clamp(lerp(.12,.995,i)))**.52,a=(j-.5)*Math.PI*1.04;const[,y,hw,u]=curve(HULL,z);return[Math.sin(a)*(Math.min(hw*.86,.40)*lerp(1,k,.55)+o),y+u*.62+Math.cos(a)*(.52*k+u*.2+o),z,i,j]};
  const gl=add(mesh(18,19,(i,j)=>bub(i,j),false),m.glass,0,0,0,canopy);gl.castShadow=false;gl.receiveShadow=false;gl.renderOrder=6;
  const frames=new T.Group();canopy.add(frames);const tube=(pts,r)=>add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),pts.length*2,r,6),m.green,0,0,0,frames),P3=q=>new V3(q[0],q[1],q[2]),seq=(n,f)=>Array.from({length:n},(_,k)=>P3(f(k/(n-1))));
  for(const q of[.02,.2,.62,.86])tube(seq(15,j=>bub(q,lerp(.08,.92,j),.006)),q===.2?.019:.013);for(const s of[-1,1]){tube(seq(4,i=>bub(lerp(.02,.2,i),.5+s*.12,.006)),.012);tube(seq(12,i=>bub(lerp(.02,.95,i),.5+s*.36,.006)),.014)}
  const pilot=new T.Group();pilot.position.set(0,.62,.34);body.add(pilot);const torso=add(new T.SphereGeometry(.22,14,10),m.cloth,0,.02,.02,pilot);torso.scale.set(1.05,1,.75);add(new T.SphereGeometry(.125,16,12),m.leather,0,.34,0,pilot);const face=add(new T.SphereGeometry(.105,14,10),m.skin,0,.325,-.045,pilot);face.scale.set(.85,1,.8);const gog=add(box(.17,.05,.05),m.dark,0,.365,-.11,pilot);add(box(.5,.62,.09),m.green,0,.12,.27,pilot);
  // landing gear: swings in towards the belly
  const gear=[];for(const s of[1,-1]){const h=new T.Group();h.position.set(s*1.62,-.42,-.78);body.add(h);const st=add(cyl(.055,.055,1.05,10),m.steel,0,-.5,0,h);add(cyl(.075,.075,.5,10),m.dark,0,-.22,0,h);const w=add(new T.TorusGeometry(.225,.10,12,24),m.rubber,s*.12,-1.18,0,h);w.rotation.y=Math.PI/2;const hub=add(cyl(.16,.16,.13,14),m.steel,s*.12,-1.18,0,h);hub.rotation.z=Math.PI/2;const d=add(box(.03,.95,.42),K.tail,s*-.1,-.52,0,h);gear.push({h,s})}
  const tw=new T.Group();tw.position.set(0,-.0,4.55);body.add(tw);add(cyl(.03,.03,.5,8),m.steel,0,-.2,.08,tw).rotation.x=-.35;const tq=add(new T.TorusGeometry(.09,.05,8,14),m.rubber,0,-.42,.17,tw);tq.rotation.y=Math.PI/2;
  // cockpit interior, only shown from the pilot's seat
  const pit=new T.Group();pit.visible=false;body.add(pit);const gc=document.createElement('canvas');gc.width=1024;gc.height=512;const gt=new T.CanvasTexture(gc);gt.colorSpace=T.SRGBColorSpace;gt.anisotropy=4;
  const panel=add(new T.PlaneGeometry(.80,.40),new T.MeshStandardMaterial({map:gt,roughness:.7,emissive:'#ffffff',emissiveMap:gt,emissiveIntensity:.30}),0,.655,-.46,pit);panel.rotation.x=-.16;panel.scale.setScalar(.92);
  add(mesh(10,17,(i,j)=>{const a=(j-.5)*Math.PI,z=lerp(-.44,-.62,i);return[Math.sin(a)*.42,.66+Math.cos(a)*(.215-.03*i),z,0,0]},true),m.dark,0,0,0,pit);add(box(.86,.03,.2),m.dark,0,.935,-.5,pit).visible=false;
  for(const s of[-1,1]){add(box(.05,.34,1.5),m.green,s*.41,.56,.2,pit);add(box(.12,.05,1.4),m.dark,s*.36,.71,.25,pit)}add(box(.8,.03,1.5),m.dark,0,.33,.2,pit);
  const sight=new T.Group();sight.position.set(0,.90,-.42);pit.add(sight);add(box(.09,.06,.1),m.dark,0,-.025,0,sight);const rg=add(new T.PlaneGeometry(.10,.115),new T.MeshPhysicalMaterial({color:'#dff4ee',transparent:true,opacity:.13,roughness:.02,side:T.DoubleSide,depthWrite:false,envMapIntensity:2}),0,.06,.0,sight);rg.rotation.x=-.55;rg.renderOrder=8;
  for(const pts of[[[-.43,.62],[-.41,.86],[-.31,1.13],[-.14,1.30],[0,1.335],[.14,1.30],[.31,1.13],[.41,.86],[.43,.62]]])add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(q=>new V3(q[0],q[1],-.30-(q[1]-.62)*-.12))),48,.0125,8),m.green,0,0,0,pit);for(const s of[-1,1]){add(new T.TubeGeometry(new T.CatmullRomCurve3([new V3(s*.13,.86,-.62),new V3(s*.17,1.08,-.42),new V3(s*.2,1.26,-.23)]),12,.010,8),m.green,0,0,0,pit);add(new T.TubeGeometry(new T.LineCurve3(new V3(s*.42,.80,-.3),new V3(s*.40,.82,1)),1,.016,8),m.green,0,0,0,pit)}
  const stick=new T.Group();stick.position.set(0,.33,-.02);pit.add(stick);add(cyl(.016,.02,.3,8),m.dark,0,.15,0,stick);const rgp=add(new T.TorusGeometry(.05,.013,8,18),m.rubber,0,.34,0,stick);
  const flashes=[];for(const s of[1,-1]){const f=new T.Sprite(new T.SpriteMaterial({map:shared.flash||(shared.flash=glow()),blending:T.AdditiveBlending,depthWrite:false,color:'#ffd9a0'}));f.position.set(s*.36*WING.span,WING.y(.36)+.02,-1.75);f.scale.setScalar(1.3);f.visible=false;body.add(f);flashes.push(f)}
  g.scale.setScalar(PLANE.scale);
  return{g,body,prop,blades,disc,parts,gear,tw,canopy,frames,pilot,pit,stick,panel:{c:gc,t:gt},flashes,glare:null}}
export function glow(){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),q=g.createRadialGradient(32,32,0,32,32,32);q.addColorStop(0,'#fff');q.addColorStop(.25,'rgba(255,220,150,.8)');q.addColorStop(1,'rgba(255,140,40,0)');g.fillStyle=q;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)}

const qa=new T.Quaternion();
/** Moves every visible part to match the state: control inputs, gear, flaps, propeller. */
export function poseModel(m,s,dt){
  const set=(p,a)=>p.h.quaternion.setFromAxisAngle(p.ax,a);
  m.parts.ail.forEach((a,i)=>set(a,(i?1:-1)*s.a*.38));m.parts.flap.forEach(f=>set(f,s.flapPos*.62));m.parts.elev.forEach(e=>set(e,-s.e*.42));set(m.parts.rud,-s.r*.42);
  for(const k of m.gear){k.h.rotation.z=-k.s*(1-s.gearPos)*1.62;k.h.visible=s.gearPos>.02}m.tw.visible=s.gearPos>.4;
  const rps=s.rpm/60*.48;m.blades.rotation.z+=Math.min(rps*6.283,38)*dt;const f=smooth(5,13,rps);m.blades.visible=f<.98;m.disc.visible=f>.02;m.disc.material.opacity=f*.9;m.disc.rotation.z+=dt*9;
  m.stick.rotation.set(-s.e*.3,0,-s.a*.35)}

/** Draws the six gauges on the instrument panel. */
export function drawPanel(m,s){
  const c=m.panel.c.getContext('2d');c.fillStyle='#1a1c1b';c.fillRect(0,0,1024,512);c.fillStyle='#232625';for(let i=0;i<60;i++)c.fillRect((i*173)%1024,(i*97)%512,60,2);
  const dial=(x,y,r,v,max,label,step,big,red)=>{c.fillStyle='#050606';c.beginPath();c.arc(x,y,r,0,7);c.fill();c.strokeStyle='#4a4d4b';c.lineWidth=7;c.stroke();const A=q=>-Math.PI*1.25+q/max*Math.PI*1.5;c.textAlign='center';c.textBaseline='middle';
    if(red){c.strokeStyle='#d2402c';c.lineWidth=6;c.beginPath();c.arc(x,y,r-10,A(red),A(max));c.stroke()}
    for(let q=0;q<=max+.01;q+=step){const a=A(q),l=Math.abs(q/big-Math.round(q/big))<.01;c.strokeStyle='#e9e4d2';c.lineWidth=l?4:2;c.beginPath();c.moveTo(x+Math.cos(a)*(r-9),y+Math.sin(a)*(r-9));c.lineTo(x+Math.cos(a)*(r-(l?25:18)),y+Math.sin(a)*(r-(l?25:18)));c.stroke();if(l){c.fillStyle='#e9e4d2';c.font='600 20px "Saira Semi Condensed",sans-serif';c.fillText(Math.round(q),x+Math.cos(a)*(r-42),y+Math.sin(a)*(r-42))}}
    c.fillStyle='#a9a593';c.font='600 17px "Saira Semi Condensed",sans-serif';c.fillText(label,x,y+r*.46);const a=A(clamp(v,0,max));c.strokeStyle='#fff7e0';c.lineWidth=6;c.beginPath();c.moveTo(x-Math.cos(a)*14,y-Math.sin(a)*14);c.lineTo(x+Math.cos(a)*(r-24),y+Math.sin(a)*(r-24));c.stroke();c.fillStyle='#777';c.beginPath();c.arc(x,y,9,0,7);c.fill()};
  dial(170,140,112,s.ias*3.6,800,'km/h',50,200);dial(854,140,112,(s.alt%1000)/100,10,'×100 m',1,1);c.fillStyle='#e9e4d2';c.font='700 24px "Saira Semi Condensed",sans-serif';c.fillText(Math.floor(s.alt/1000)+' km',854,108);
  dial(170,385,98,s.rpm/100,36,'rpm ×100',2,6,31);dial(854,385,98,s.temp,140,'engine °C',10,40,115);dial(400,405,76,s.fuel*100,100,'fuel %',10,50);dial(624,405,76,s.g+3,12,'G',1,3,11);
  // artificial horizon
  c.save();c.beginPath();c.arc(512,165,135,0,7);c.clip();c.translate(512,165);c.rotate(-s.bank);c.fillStyle='#4f86a8';c.fillRect(-300,-600+s.pitch*230,600,600);c.fillStyle='#5b4630';c.fillRect(-300,s.pitch*230,600,600);c.strokeStyle='#fff';c.lineWidth=4;c.beginPath();c.moveTo(-200,s.pitch*230);c.lineTo(200,s.pitch*230);c.stroke();c.lineWidth=2;for(const d of[-.52,-.26,.26,.52]){c.beginPath();c.moveTo(-34,(s.pitch-d)*230);c.lineTo(34,(s.pitch-d)*230);c.stroke()}c.restore();
  c.strokeStyle='#4a4d4b';c.lineWidth=8;c.beginPath();c.arc(512,165,135,0,7);c.stroke();c.strokeStyle='#ffb52e';c.lineWidth=6;c.beginPath();c.moveTo(440,165);c.lineTo(488,165);c.lineTo(512,182);c.lineTo(536,165);c.lineTo(584,165);c.stroke();
  const lamp=(x,on,col,t)=>{c.fillStyle=on?col:'#2b2b2b';c.beginPath();c.arc(x,488,9,0,7);c.fill();c.fillStyle='#a9a593';c.font='600 15px "Saira Semi Condensed",sans-serif';c.fillText(t,x,468)};lamp(330,s.gearPos>.98,'#46d36a','gear');lamp(700,s.fire,'#ff3b25','fire');
  m.panel.t.needsUpdate=true}
