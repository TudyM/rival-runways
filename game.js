const $=id=>document.getElementById(id);
if(!window.THREE){$('menu').firstElementChild.innerHTML='<h1>Rival Runways</h1><p>The 3D library could not load. Check your connection and reload the page.</p>';throw Error('three.js missing')}
const T=THREE,V3=T.Vector3,Q=T.Quaternion;

/* ───────── Tuning: change the feel of the game here ───────── */
const TUNE={
  winScore:5, hp:100, ammo:300, respawn:3.5,
  // flight (metres, seconds, radians)
  idleSpeed:36, topSpeed:130, stall:43, liftoff:50,
  pitchRate:1.0, bankMax:1.33, rollSpeed:2.9, turnRate:.6,
  // guns
  fireRate:12, bulletSpeed:540, bulletLife:1.5, damage:5, hitRadius:7.5,
  assistAngle:.075, assistRange:800, assistPull:.75, spread:.004,
  // bases
  baseZ:2000, padX:150, padZ:430, padY:14, startZ:285, flakRange:850, flakDps:8,
  repair:30, rearm:90,
  // arena
  edge:3500, ceiling:1500,
  ramDamage:35, botDamage:.8, botSkill:.9
};
const TEAM=[{name:'Blue',hex:'#1b6fe0',sign:1},{name:'Red',hex:'#e23c2a',sign:-1}];

/* ───────── Helpers ───────── */
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, rnd=(a=1,b=0)=>b+Math.random()*(a-b);
const smooth=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const col=h=>new T.Color(h).convertSRGBToLinear();
const ease=(k,dt)=>1-Math.exp(-k*dt);
const UP=new V3(0,1,0),AX=new V3(1,0,0),AZ=new V3(0,0,1);
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
let seed=7;const sr=(a=1,b=0)=>{seed=(seed*16807)%2147483647;return b+(seed/2147483647)*(a-b)}; // same scenery for everyone

/* ───────── Terrain ───────── */
const hash=(x,y)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967295};
const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)};
const fbm=(x,y)=>noise(x,y)*.55+noise(x*2.1+9,y*2.1)*.28+noise(x*4.3,y*4.3+5)*.17;
const ISLES=[[-1650,900,330,150],[1700,-850,360,170],[1500,1250,240,90],[-1500,-1300,260,110],[-2500,-200,300,190],[2600,300,280,160]];
function shape(x,z){
  let h=-34;
  for(const s of[1,-1]){ // airfield islands
    const d=Math.hypot(Math.max(0,Math.abs(x)-TUNE.padX),Math.max(0,Math.abs(z-s*TUNE.baseZ)-TUNE.padZ));
    if(d===0)return TUNE.padY;
    h=Math.max(h,TUNE.padY-(d>40?(d-40)*(.16+.2*noise(x/90,z/90)):0)+(d>60?fbm(x/70,z/70)*14*smooth(60,120,d)*smooth(260,120,d):0));
  }
  const r=Math.hypot(x/1500,z/760); // central range, with a pass through the middle
  if(r<1.15){const pass=smooth(50,300,Math.abs(x-150*Math.sin(z/260)));
    const m=smooth(1.1,.25,r);h=Math.max(h,-34+m*(46+pass*(70+430*Math.pow(fbm(x/330+3,z/330),1.5)))+fbm(x/90,z/90)*26*m)}
  for(const[a,b,w,t]of ISLES){const d=Math.hypot(x-a,z-b)/w;if(d<1.3)h=Math.max(h,-34+smooth(1.25,.1,d)*(34+t)*(.62+.6*fbm(x/110,z/110)))}
  return h;
}
const SIZE=8400,N=200,CELL=SIZE/N,H=new Float32Array((N+1)**2);
for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)H[j*(N+1)+i]=shape(i*CELL-SIZE/2,j*CELL-SIZE/2);
function ground(x,z){ // height of the drawn triangle, so what you see is what you hit
  const gx=(x+SIZE/2)/CELL,gz=(z+SIZE/2)/CELL,i=Math.floor(gx),j=Math.floor(gz);
  if(i<0||j<0||i>=N||j>=N)return-34;
  const u=gx-i,v=gz-j,k=j*(N+1)+i,a=H[k],b=H[k+N+1],c=H[k+N+2],d=H[k+1];
  return u+v<1?a+u*(d-a)+v*(b-a):c+(1-u)*(b-c)+(1-v)*(d-c);
}
const floorAt=(x,z)=>Math.max(0,ground(x,z));
const padOf=(x,z)=>Math.abs(x)<TUNE.padX?(Math.abs(z-TUNE.baseZ)<TUNE.padZ?0:Math.abs(z+TUNE.baseZ)<TUNE.padZ?1:-1):-1;

/* ───────── Scene ───────── */
let renderer;
try{renderer=new T.WebGLRenderer({canvas:$('gl'),antialias:true,powerPreference:'high-performance'})}
catch(e){$('menu').firstElementChild.innerHTML='<h1>Rival Runways</h1><p>This browser has no 3D graphics (WebGL). Turn on hardware acceleration in its settings, or try another browser.</p>';throw e}
renderer.outputEncoding=T.sRGBEncoding;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.setScissorTest(true);
const scene=new T.Scene(),HAZE=col('#f2cfae');scene.fog=new T.Fog(HAZE,1500,8200);
const SUN=new V3(-.62,.42,-.3).normalize();
scene.add(new T.HemisphereLight(col('#bfe0f0'),col('#a5714e'),.85));
const sun=new T.DirectionalLight(col('#ffe0b0'),1.5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.002;
Object.assign(sun.shadow.camera,{left:-170,right:170,top:170,bottom:-170,near:10,far:1400});scene.add(sun,sun.target);
const mat=(c,o={})=>new T.MeshStandardMaterial({color:col(c),roughness:.8,metalness:0,flatShading:true,...o});

const sky=new T.Mesh(new T.SphereGeometry(10500,32,20),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,
  uniforms:{lo:{value:HAZE},mid:{value:col('#8cc3cf')},hi:{value:col('#2a77a8')},s:{value:SUN}},
  vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 d;uniform vec3 lo,mid,hi,s;void main(){vec3 n=normalize(d);float y=max(n.y,0.),k=max(dot(n,s),0.);
    vec3 c=mix(lo,mid,smoothstep(0.,.28,y));c=mix(c,hi,smoothstep(.22,.85,y));
    c+=vec3(1.,.62,.28)*pow(k,7.)*.32+vec3(1.,.85,.6)*smoothstep(.9987,.9992,k);gl_FragColor=vec4(c,1.);
    #include <encodings_fragment>
  }`}));scene.add(sky);

{ // land
  const g=new T.PlaneGeometry(SIZE,SIZE,N,N);g.rotateX(-Math.PI/2);
  const p=g.attributes.position,c=new Float32Array(p.count*3),t=new T.Color();
  const sand=col('#ecc98e'),scrub=col('#8f9a4e'),bush=col('#5f7d45'),rock=col('#b8694a'),pale=col('#e6b189');
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),h=H[i];p.setY(i,h);
    const s=Math.hypot(ground(x+30,z)-ground(x-30,z),ground(x,z+30)-ground(x,z-30))/60,n=noise(x/140,z/140);
    t.copy(sand).lerp(n>.5?scrub:bush,smooth(5,12,h+n*3)*.92);t.lerp(rock,smooth(.3,.62,s+h/900));t.lerp(pale,smooth(190,330,h+n*60)*.8);
    t.multiplyScalar(.9+.2*hash(i,3));t.toArray(c,i*3)}
  g.setAttribute('color',new T.BufferAttribute(c,3));
  const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1}));m.receiveShadow=true;scene.add(m);
}
const water=(()=>{ // sea: turquoise shallows, foam at the shoreline, sun glitter
  const px=new Uint8Array((N+1)**2*4);for(let i=0;i<H.length;i++){px[i*4]=clamp((H[i]+34)/36)*255;px[i*4+3]=255}
  const depth=new T.DataTexture(px,N+1,N+1,T.RGBAFormat);depth.magFilter=depth.minFilter=T.LinearFilter;depth.needsUpdate=true;
  const m=new T.ShaderMaterial({uniforms:{t:{value:0},depth:{value:depth},s:{value:SUN},haze:{value:HAZE},deep:{value:col('#0d5c73')},shal:{value:col('#3fb8ae')},skyc:{value:col('#9fc9cc')}},
    vertexShader:'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:`varying vec3 w;uniform float t;uniform sampler2D depth;uniform vec3 s,haze,deep,shal,skyc;
    void main(){vec2 uv=w.xz/${SIZE}.+.5;float d=texture2D(depth,uv).r;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)d=0.;
      vec3 v=cameraPosition-w;float L=length(v);v/=L;float a=1./(1.+L*.0016);
      vec2 q=w.xz;vec2 n=vec2(cos(q.x*.11+t*1.1+sin(q.y*.05))+.6*cos(q.x*.27-q.y*.19+t*1.7),cos(q.y*.13-t*.9+sin(q.x*.06))+.6*cos(q.y*.31+q.x*.17+t*1.4))*.07*a;
      vec3 nn=normalize(vec3(n.x,1.,n.y));float f=pow(1.-max(dot(nn,v),0.),4.);
      vec3 c=mix(deep,shal,smoothstep(.25,.95,d));c*=1.+(n.x+n.y)*1.6;c=mix(c,skyc,f*.65);
      c+=vec3(1.,.78,.45)*pow(max(dot(reflect(-v,nn),s),0.),90.)*.9;
      float fo=smoothstep(.86+.03*sin(t*.8+q.x*.03+q.y*.04),.95,d);c=mix(c,vec3(.95,.93,.86),fo*.75);
      c=mix(c,haze,smoothstep(1500.,8200.,L));gl_FragColor=vec4(c,1.);
      #include <encodings_fragment>
    }`});
  const g=new T.PlaneGeometry(22000,22000);g.rotateX(-Math.PI/2);scene.add(new T.Mesh(g,m));return m;
})();
{ // clouds and trees
  const o=new T.Object3D(),blobs=[];
  for(let i=0;i<46;i++){const x=sr(4600,-4600),z=sr(4600,-4600),y=sr(900,430),s=sr(1.5,.7);
    for(let k=0;k<6;k++)blobs.push([x+sr(120,-120)*s,y+sr(22,-8)*s,z+sr(60,-60)*s,sr(62,30)*s])}
  const cl=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),mat('#fffaf2',{roughness:1,emissive:col('#f3d2c0'),emissiveIntensity:.42}),blobs.length);
  blobs.forEach(([x,y,z,s],i)=>{o.position.set(x,y,z);o.scale.set(s*1.3,s*.6,s);o.rotation.y=i;o.updateMatrix();cl.setMatrixAt(i,o.matrix)});cl.frustumCulled=false;scene.add(cl);
  const spots=[];for(let i=0;i<9000&&spots.length<900;i++){const x=sr(3000,-3000),z=sr(2700,-2700),h=ground(x,z);if(h>9&&h<150&&padOf(x,z)<0&&noise(x/160,z/160)>.42&&Math.abs(ground(x+15,z)-h)<9)spots.push([x,h,z])}
  const tr=new T.InstancedMesh(new T.ConeGeometry(5,17,6),mat('#3f6b45'),spots.length);
  spots.forEach(([x,h,z],i)=>{const s=sr(1.5,.7);o.position.set(x,h+7*s,z);o.scale.set(s,s,s);o.rotation.y=i;o.updateMatrix();tr.setMatrixAt(i,o.matrix)});tr.frustumCulled=false;scene.add(tr);
}

/* ───────── Air bases ───────── */
const solids=[],spinners=[],turrets=[[],[]];
function runwayTexture(){const c=document.createElement('canvas');c.width=256;c.height=2048;const g=c.getContext('2d');
  g.fillStyle='#4a4b4e';g.fillRect(0,0,256,2048);for(let i=0;i<2600;i++){g.fillStyle=`rgba(${i%2?'255,240,220':'0,0,0'},.05)`;g.fillRect(sr(256),sr(2048),sr(26,4),sr(60,4))}
  g.fillStyle='#fff6e4';g.fillRect(8,0,5,2048);g.fillRect(243,0,5,2048);
  for(let y=330;y<1720;y+=96)g.fillRect(124,y,8,56);
  for(const top of[1,0]){g.save();if(top){g.translate(256,2048);g.rotate(Math.PI)}for(let i=0;i<8;i++)g.fillRect(26+i*27,26,15,110);g.fillRect(48,250,32,70);g.fillRect(176,250,32,70);g.restore()}
  const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=8;return t}
const RUNWAY=runwayTexture();
function makeBase(team){
  const s=TEAM[team].sign,b=new T.Group();b.position.set(0,TUNE.padY,s*TUNE.baseZ);if(s<0)b.rotation.y=Math.PI;scene.add(b);
  const paint=mat(TEAM[team].hex),wall=mat('#efe0c4'),steel=mat('#7f8b8c',{roughness:.5}),dark=mat('#2f3b3f'),conc=mat('#b3a68f');
  const add=(g,m,x,y,z,p=b)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o};
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
  const solid=(x,z,w,h,d)=>solids.push([s*x,TUNE.padY,s*TUNE.baseZ+s*z,w/2,h,d/2]);
  const flat=(w,d,m,x,z,y)=>{const g=new T.PlaneGeometry(w,d);g.rotateX(-Math.PI/2);const o=add(g,m,x,y,z);o.castShadow=false;return o};
  const offs=k=>({polygonOffset:true,polygonOffsetFactor:-k,polygonOffsetUnits:-k*4});
  flat(120,250,mat('#b3a68f',offs(2)),78,60,.2);
  flat(46,680,new T.MeshStandardMaterial({map:RUNWAY,roughness:.95,...offs(4)}),0,0,.3);
  const lamp=new T.MeshBasicMaterial({color:col('#ffe9a8')}),lg=new T.SphereGeometry(.7,6,4);
  for(let z=-330;z<=330;z+=55)for(const x of[-26,26])add(lg,lamp,x,1,z).castShadow=false;
  for(let i=0;i<3;i++){const z=-20+i*62; // hangars
    const r=add(new T.CylinderGeometry(20,20,46,14,1,false,0,Math.PI),paint,118,0,z);r.rotation.set(0,Math.PI/2,Math.PI/2);r.rotation.set(Math.PI/2,0,Math.PI/2);
    r.rotation.set(0,0,Math.PI/2);r.material=paint;
    add(box(1,15,28),dark,94.6,7.5,z);for(const k of[-1,1])add(box(.6,15,1),wall,94,7.5,z+k*14.5);add(box(.6,1.2,30),wall,94,15.4,z);solid(118,z,46,20,40)}
  add(box(16,26,16),wall,92,13,-92);add(box(24,8,24),mat('#29535f',{roughness:.2,metalness:.3}),92,30,-92);add(box(27,1.6,27),paint,92,34.8,-92);add(box(27,1.2,27),wall,92,25.6,-92);add(new T.CylinderGeometry(.4,.4,16,5),steel,92,43,-92);solid(92,-92,24,36,24);
  const dish=new T.Group();dish.position.set(-100,16,-60);b.add(dish);spinners.push([dish,.9]);add(new T.CylinderGeometry(3,6,14,8),steel,-100,7,-60);
  const bowl=add(new T.SphereGeometry(9,12,6,0,Math.PI*2,0,.95),mat('#f6ead2',{side:T.DoubleSide}),0,-3,-7,dish);bowl.rotation.x=Math.PI/2;bowl.position.z=6;solid(-100,-60,16,24,16);
  for(const z of[30,58,86]){add(new T.CylinderGeometry(11,11,11,14),wall,-104,5.5,z);add(new T.CylinderGeometry(11.3,11.3,2,14),paint,-104,9.4,z);solid(-104,z,22,11,22)}
  for(const[x,z]of[[70,150],[84,162],[-78,-130]]){add(box(5,3.6,10),mat('#6b7447'),x,3,z);add(box(5,3,3.4),dark,x,2.6,z-7)}
  const pole=add(new T.CylinderGeometry(.35,.35,26,5),steel,60,13,-60);add(box(.3,7,12),paint,60,22,-54);
  const sock=add(new T.ConeGeometry(1.8,9,8,1,true),mat('#ff8a3c',{side:T.DoubleSide}),-44,9,250);sock.rotation.x=Math.PI/2;add(new T.CylinderGeometry(.2,.2,9,5),steel,-44,4.5,245);
  for(const[x,z]of[[-62,-330],[62,-330],[-70,230],[70,250]]){ // flak guns
    add(new T.CylinderGeometry(6.5,7.5,3,8),conc,x,1.5,z);const g=new T.Group();g.position.set(x,4.5,z);b.add(g);add(box(4.5,3,5),paint,0,0,0,g);
    for(const k of[-1,1]){const c=add(new T.CylinderGeometry(.3,.4,10,6),dark,k*1.1,.6,-6,g);c.rotation.x=Math.PI/2}
    turrets[team].push({g,pos:new V3(s*x,TUNE.padY+5,s*TUNE.baseZ+s*z),flip:s<0})}
}
makeBase(0);makeBase(1);

/* ───────── Planes ───────── */
function makePlane(team){
  const g=new T.Group(),P=mat(TEAM[team].hex,{roughness:.45,metalness:.1}),C=mat('#fff1d8',{roughness:.5}),D=mat('#23292c'),S=mat('#aab2b2',{roughness:.35,metalness:.5}),Y=mat(team?'#fff1d8':'#ffc53a',{roughness:.5});
  const add=(geo,m,x=0,y=0,z=0,p=g)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;p.add(o);return o};
  const lathe=(pts,seg=12)=>{const q=new T.LatheGeometry(pts.map(([r,y])=>new T.Vector2(r,y)),seg);q.rotateX(-Math.PI/2);return q};
  add(lathe([[0,-9],[.35,-8.9],[.7,-6.5],[1.02,-3.5]]),P);add(lathe([[1.02,-3.5],[1.12,-2.6]]),C);add(lathe([[1.12,-2.6],[1.42,.5],[1.5,3.4]]),P);
  add(lathe([[1.5,3.4],[1.52,5.2],[1.25,6.3],[.95,6.5],[0,6.5]]),Y);
  const slab=(pts,t)=>{const s=new T.Shape();s.moveTo(...pts[0]);for(const p of pts.slice(1))p.length>2?s.quadraticCurveTo(...p):s.lineTo(...p);const e=new T.ExtrudeGeometry(s,{depth:t,bevelEnabled:true,bevelSize:.12,bevelThickness:.12,bevelSegments:1,curveSegments:6});e.translate(0,0,-t/2);return e};
  const wing=slab([[-1,2.7],[-7.4,2,-8.8,.5],[-8.9,-.7,-7,-1],[-1,-1.7],[1,-1.7],[7,-1],[8.9,-.7,8.8,.5],[7.4,2,1,2.7]],.26);wing.rotateX(-Math.PI/2);
  add(wing,P,0,-.55,-.4);
  for(const k of[-1,1]){const r=(a,m,y)=>{const c=new T.CircleGeometry(a,16);c.rotateX(-Math.PI/2);const o=add(c,m,k*5.8,-.55+y,-.9);o.castShadow=false;const u=add(c,m,k*5.8,-.55-y,-.9);u.rotation.x=Math.PI;u.castShadow=false};
    r(1.25,C,.3);r(.8,P,.34);r(.35,Y,.38);
    for(const x of[2.7,3.2]){const c=add(new T.CylinderGeometry(.09,.09,1.6,5),D,k*x,-.5,-3.4);c.rotation.x=Math.PI/2}
    for(let i=0;i<4;i++)add(new T.BoxGeometry(.3,.2,.4),D,k*1.45,.35,-5+i*.55)}
  const tail=slab([[-.3,.9],[-3,.6,-3.3,-.2],[-3.2,-.8,-.3,-.9],[.3,-.9],[3.2,-.8,3.3,-.2],[3,.6,.3,.9]],.12);tail.rotateX(-Math.PI/2);add(tail,P,0,.25,7.7);
  const fin=slab([[-1.4,0],[-.6,2.6,.5,2.9],[1.5,2.8,1.4,0]],.12);fin.rotateY(-Math.PI/2);add(fin,C,0,.4,7.6);
  const can=add(new T.SphereGeometry(1,12,8),new T.MeshStandardMaterial({color:col('#8fd0da'),roughness:.08,metalness:.4}),0,1.15,.2);can.scale.set(.75,.85,2.1);
  add(new T.BoxGeometry(1.55,.12,.14),P,0,1.72,-.5).scale.x=.6;
  const prop=new T.Group();prop.position.z=-6.7;g.add(prop);const nose=add(new T.ConeGeometry(.85,1.9,12),P,0,0,-.7,prop);nose.rotation.x=-Math.PI/2;
  const blades=new T.Group();prop.add(blades);for(let i=0;i<3;i++){const a=new T.Group();a.rotation.z=i*Math.PI*2/3;blades.add(a);add(new T.BoxGeometry(.42,3.1,.1),D,0,1.7,0,a)}
  const disc=new T.Mesh(new T.CircleGeometry(3.3,24),new T.MeshBasicMaterial({color:col('#fff1d8'),transparent:true,opacity:.16,side:T.DoubleSide,depthWrite:false}));prop.add(disc);
  const gear=new T.Group();g.add(gear);for(const k of[-1,1]){add(new T.CylinderGeometry(.12,.12,2.1,5),S,k*2.1,-1.5,-1.4,gear);const w=add(new T.CylinderGeometry(.62,.62,.4,10),D,k*2.1,-2.5,-1.4,gear);w.rotation.z=Math.PI/2}
  const tw=add(new T.CylinderGeometry(.35,.35,.25,8),D,0,-1,8,gear);tw.rotation.z=Math.PI/2;
  const flash=new T.Mesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color:col('#fff0b0')}));flash.visible=false;g.add(flash);
  g.scale.setScalar(1.15);scene.add(g);return{g,blades,disc,gear,flash};
}
const GEAR=3.55;
class Plane{
  constructor(team){this.team=team;this.m=makePlane(team);this.pos=new V3();this.q=new Q();this.f=new V3();this.u=new V3();this.r=new V3();this.vel=new V3();
    this.inp={pitch:0,roll:0,thr:0,fire:false};this.deaths=0;this.dealt=0;this.spawn()}
  spawn(){const s=TEAM[this.team].sign;Object.assign(this,{hp:TUNE.hp,ammo:TUNE.ammo,dead:0,grounded:true,v:0,thr:0,pi:0,yaw:s>0?0:Math.PI,cool:0,stop:0,atStart:true,flash:0,hurt:0,flak:false,smokeT:0,away:false,gun:1,bot:this.bot&&{t:0,brk:0,burst:0,side:1}});
    this.pos.set(0,TUNE.padY+GEAR,s*(TUNE.baseZ+TUNE.startZ));this.q.setFromAxisAngle(UP,this.yaw);this.axes();this.vel.set(0,0,0)}
  axes(){this.f.set(0,0,-1).applyQuaternion(this.q);this.u.set(0,1,0).applyQuaternion(this.q);this.r.set(1,0,0).applyQuaternion(this.q)}
  turn(axis,a){this.q.premultiply(tq.setFromAxisAngle(axis,a))}
  get home(){return padOf(this.pos.x,this.pos.z)===this.team}
  get servicing(){return this.grounded&&this.home&&this.v<3&&(this.hp<TUNE.hp||this.ammo<TUNE.ammo)}
}
const tq=new Q(),tv=new V3(),tw=new V3(),tx=new V3();

/* ───────── Effects ───────── */
class Puffs{ // pooled low-poly particles
  constructor(n,m){this.n=n;this.i=0;this.a=[...Array(n)].map(()=>({t:1,life:1,p:new V3(),v:new V3(),s:1,g:0}));this.mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),m,n);this.mesh.frustumCulled=false;this.o=new T.Object3D();this.o.scale.setScalar(0);this.o.updateMatrix();
    for(let i=0;i<n;i++){this.mesh.setMatrixAt(i,this.o.matrix);this.mesh.setColorAt(i,new T.Color(1,1,1))}scene.add(this.mesh)}
  add(p,v,s,life,c,grow=1,grav=0){const k=this.i=(this.i+1)%this.n,a=this.a[k];a.t=0;a.life=life;a.p.copy(p);a.v.copy(v);a.s=s;a.g=grav;a.grow=grow;this.mesh.setColorAt(k,c);this.mesh.instanceColor.needsUpdate=true}
  step(dt){for(let i=0;i<this.n;i++){const a=this.a[i];if(a.t>=1)continue;a.t+=dt/a.life;a.v.y-=a.g*dt;a.p.addScaledVector(a.v,dt);const s=a.t>=1?0:a.s*lerp(1,a.grow,a.t)*smooth(1,.55,a.t)*(views.length?Math.min(...views.map(w=>smooth(10,60,w.cam.position.distanceTo(a.p)))):1);this.o.position.copy(a.p);this.o.rotation.set(i,a.t*2+i,0);this.o.scale.setScalar(s);this.o.updateMatrix();this.mesh.setMatrixAt(i,this.o.matrix)}this.mesh.instanceMatrix.needsUpdate=true}
}
const fire=new Puffs(260,new T.MeshBasicMaterial()),smoke=new Puffs(420,new T.MeshStandardMaterial({flatShading:true,roughness:1}));
const FC=['#fff2b8','#ffc04a','#ff7a2a'].map(col),GREY=col('#8d8a86'),SOOT=col('#33302f'),DUST=col('#e2c294'),SPRAY=col('#e9f6f2'),WHITE=col('#fff6e6');
const jit=k=>new V3(rnd(k,-k),rnd(k,-k),rnd(k,-k));
function explode(p,big=1){for(let i=0;i<34*big;i++)fire.add(p,jit(38),rnd(7,2.5),rnd(.9,.35),FC[i%3],.4,6);for(let i=0;i<26*big;i++)smoke.add(p,jit(18).add(tv.set(0,10,0)),rnd(8,4),rnd(3,1.4),i%2?SOOT:GREY,1.9,-2);sound.boom(p)}
const sparks=p=>{for(let i=0;i<5;i++)fire.add(p,jit(22),rnd(1.1,.5),.3,FC[i%2],.3)};

/* ───────── Bullets ───────── */
const MAXB=420,bullets=[];let bi=0;
const tracer=new T.InstancedMesh(new T.BoxGeometry(.34,.34,11),new T.MeshBasicMaterial(),MAXB);tracer.frustumCulled=false;scene.add(tracer);
const TC=[col('#d9ecff'),col('#ffe2b0'),col('#fff')];const bo=new T.Object3D();bo.scale.setScalar(0);bo.updateMatrix();
for(let i=0;i<MAXB;i++){bullets.push({on:false,p:new V3(),o:new V3(),v:new V3()});tracer.setMatrixAt(i,bo.matrix);tracer.setColorAt(i,TC[0])}
function shoot(p,v,owner,real,life=TUNE.bulletLife){const k=bi=(bi+1)%MAXB,b=bullets[k];b.on=true;b.p.copy(p);b.v.copy(v);b.t=life;b.owner=owner;b.real=real;tracer.setColorAt(k,TC[owner?owner.team:2]);tracer.instanceColor.needsUpdate=true}
function stepBullets(dt){
  for(let i=0;i<MAXB;i++){const b=bullets[i];if(!b.on)continue;b.o.copy(b.p);b.p.addScaledVector(b.v,dt);b.t-=dt;
    if(b.t<=0)b.on=false;
    else if(b.p.y<floorAt(b.p.x,b.p.z)){b.on=false;const w=ground(b.p.x,b.p.z)<0;b.p.y=floorAt(b.p.x,b.p.z);smoke.add(b.p,tv.set(0,w?16:8,0),w?1.4:2,.6,w?SPRAY:DUST,1.6,w?30:4)}
    else if(b.real){const e=planes[1-b.owner.team];if(e&&!e.dead){ // closest approach on this step's segment, relative to the target
      tv.copy(b.p).sub(b.o).addScaledVector(e.vel,-dt);tw.copy(e.pos).sub(b.o);const k=clamp(tw.dot(tv)/Math.max(tv.lengthSq(),1e-6));
      if(tw.addScaledVector(tv,-k).length()<TUNE.hitRadius){b.on=false;hit(b.owner,e)}}}
    if(b.on){bo.position.copy(b.p);bo.scale.setScalar(1);bo.lookAt(tv.copy(b.p).add(b.v))}else bo.scale.setScalar(0);
    bo.updateMatrix();tracer.setMatrixAt(i,bo.matrix)}
  tracer.instanceMatrix.needsUpdate=true}
function hit(by,e){sparks(tv.copy(e.pos).add(jit(3)));by.mark=.18;sound.tick(e.pos);
  if(e.remote)by.dealt+=TUNE.damage;else damage(e,TUNE.damage*(by.bot?TUNE.botDamage:1),by)}
function damage(p,n,by){if(p.dead||game.over)return;p.hp-=n;p.hurt=1;p.lastBy=by?gameTime:p.lastBy;if(p.hp<=0)kill(p,by||p.lastBy>gameTime-6?'shot':'flak')}
function kill(p,how){if(p.dead)return;p.hp=0;p.dead=TUNE.respawn;p.deaths++;p.how=how;explode(p.pos);p.v=0;p.vel.set(0,0,0);announce(p,how)}
function announce(p,how){const a=TEAM[p.team].name,b=TEAM[1-p.team].name;say(how==='shot'?`${b} shot down ${a}`:how==='flak'?`${a} was hit by base guns`:`${a} crashed`)}
function lead(p,e,out){const t=p.pos.distanceTo(e.pos)/(TUNE.bulletSpeed+p.v);return out.copy(e.pos).addScaledVector(e.vel,t)}
function fireGuns(p,e,dt){
  p.cool-=dt;p.flash-=dt;if(!p.inp.fire||p.cool>0||p.dead||p.grounded||(!p.remote&&p.ammo<=0))return;
  p.cool=1/TUNE.fireRate;p.gun*=-1;p.flash=.04;if(!p.remote&&!p.bot)p.ammo--;
  const from=new V3().copy(p.pos).addScaledVector(p.r,p.gun*3.3).addScaledVector(p.f,5),d=p.f.clone();
  if(e&&!e.dead&&p.pos.distanceTo(e.pos)<TUNE.assistRange){const l=lead(p,e,new V3()).sub(from).normalize();if(l.angleTo(d)<TUNE.assistAngle)d.lerp(l,TUNE.assistPull*(p.bot?.6:1))}
  d.add(jit(p.bot?.009:TUNE.spread)).normalize();shoot(from,d.multiplyScalar(TUNE.bulletSpeed+p.v),p,!p.remote);sound.gun(p.pos)}

/* ───────── Flight ───────── */
function fly(p,dt){
  const i=p.inp;p.hurt=Math.max(0,p.hurt-dt*2.5);p.mark=Math.max(0,(p.mark||0)-dt);
  if(p.dead){p.dead-=dt;if(p.dead<=0&&!game.over){p.dead=0;p.spawn()}else p.dead=Math.max(p.dead,.01);return}
  p.thr=clamp(p.thr+i.thr*.75*dt);p.pi+=(i.pitch-p.pi)*ease(8,dt);
  if(p.grounded){
    const want=p.thr*105;p.v+=clamp((want-p.v)*.6,p.thr<.05?-20:-9,10.5)*dt;p.v=Math.max(0,p.v);
    p.yaw-=i.roll*.75*clamp(p.v/12)*clamp(1.4-p.v/90,.25,1)*dt;p.q.setFromAxisAngle(UP,p.yaw);p.axes();
    p.vel.copy(p.f).multiplyScalar(p.v);p.pos.addScaledVector(p.vel,dt);
    if(p.v>6)p.atStart=false;
    if((p.v>TUNE.liftoff&&i.pitch>.1)||p.v>84){p.grounded=false;p.turn(p.r,.1);p.pos.y+=.6}
    else if(padOf(p.pos.x,p.pos.z)<0){p.grounded=false}
    if(p.home&&p.v<3){if(p.servicing){p.hp=Math.min(TUNE.hp,p.hp+TUNE.repair*dt);p.ammo=Math.min(TUNE.ammo,p.ammo+TUNE.rearm*dt)}
      if(!p.atStart&&p.thr<.05){p.stop+=dt;if(p.stop>1.4){const{hp,ammo}=p;p.spawn();p.hp=hp;p.ammo=ammo;p.jump=true}}else p.stop=0}
    if(hitsSolid(p))kill(p,'crash');
    return}
  // bank toward the stick, turn with the bank, pull about the wings
  p.axes();const m=Math.hypot(p.r.y,p.u.y),b=Math.atan2(-p.r.y,p.u.y),looping=!i.roll&&Math.abs(i.pitch)>.3&&p.u.y<.25;
  if(!looping)p.turn(tv.copy(p.f),clamp(wrap(i.roll*TUNE.bankMax-b)*3.6,-TUNE.rollSpeed,TUNE.rollSpeed)*smooth(.03,.35,m)*dt);
  p.axes();const auth=clamp(p.v/70,.35,1);
  p.turn(p.r,p.pi*TUNE.pitchRate*auth*dt);
  p.turn(UP,-Math.sin(b)*m*TUNE.turnRate*auth*dt);
  p.axes();
  const pad=padOf(p.pos.x,p.pos.z),over=p.pos.y-GEAR-TUNE.padY,landing=pad>=0&&over<60&&p.thr<.5;
  let sink=0;if(p.v<TUNE.stall){const k=(TUNE.stall-p.v)/TUNE.stall;tv.crossVectors(p.f,UP);if(tv.lengthSq()>1e-4)p.turn(tv.normalize(),-k*(landing?.35:1.5)*dt);sink=k*(landing?14:26)}
  if(p.pos.y>TUNE.ceiling&&p.f.y>-.1){tv.crossVectors(p.f,UP);if(tv.lengthSq()>1e-4)p.turn(tv.normalize(),-1.1*dt)}
  const R=Math.hypot(p.pos.x,p.pos.z);p.away=R>TUNE.edge;
  if(R>TUNE.edge+350){const e=wrap(Math.atan2(-p.pos.x,p.pos.z)-Math.atan2(p.f.x,-p.f.z));p.turn(UP,-clamp(e*2,-1.3,1.3)*dt)}
  p.q.normalize();p.axes();
  const want=lerp(TUNE.idleSpeed,TUNE.topSpeed,p.thr);
  p.v+=(clamp((want-p.v)*.4,-13,15)-13*p.f.y-Math.abs(p.pi)*5)*dt;p.v=clamp(p.v,12,190);
  p.vel.copy(p.f).multiplyScalar(p.v);p.vel.y-=sink;
  if(landing&&over<16&&p.vel.y<-5){p.vel.y=lerp(p.vel.y,-5,.85);if(p.f.y<.04)p.turn(p.r,.7*dt)} // soft flare near the runway
  p.pos.addScaledVector(p.vel,dt);
  if(pad>=0&&p.pos.y<=TUNE.padY+GEAR){
    if(p.vel.y>-15&&p.f.y>-.3&&p.f.y<.5&&p.u.y>.82){p.grounded=true;p.atStart=false;p.stop=0;p.yaw=Math.atan2(-p.f.x,-p.f.z);p.pos.y=TUNE.padY+GEAR;p.pi=0;for(let k=0;k<8;k++)smoke.add(tv.copy(p.pos).add(tw.set(rnd(4,-4),-3,rnd(4,-4))),tx.set(rnd(3,-3),3,rnd(3,-3)),1.4,.9,GREY,2);sound.thud(p.pos)}
    else kill(p,'crash')}
  else if(p.pos.y<floorAt(p.pos.x,p.pos.z)+1.6||hitsSolid(p))kill(p,'crash')
}
const hitsSolid=p=>solids.some(([x,y,z,w,h,d])=>Math.abs(p.pos.x-x)<w+2.5&&Math.abs(p.pos.z-z)<d+2.5&&p.pos.y<y+h+1.5);
let flakT=0;
function flak(dt){ // base guns keep attackers from camping a runway
  flakT-=dt;const go=flakT<=0;if(go)flakT=.16;
  for(const p of planes){const base=1-p.team,z=TEAM[base].sign*TUNE.baseZ;
    p.flak=!p.dead&&Math.hypot(p.pos.x,p.pos.z-z,p.pos.y-TUNE.padY)<TUNE.flakRange;
    turrets[base].forEach((t,k)=>{if(!p.flak){t.g.rotation.x=lerp(t.g.rotation.x,.35,.03);return}
      const d=tw.copy(p.pos).addScaledVector(p.vel,p.pos.distanceTo(t.pos)/480).sub(t.pos);t.g.rotation.order='YXZ';t.g.rotation.y=Math.atan2(-d.x,-d.z)+(t.flip?Math.PI:0);t.g.rotation.x=Math.asin(d.y/d.length());
      if(go&&Math.random()<.6)shoot(t.pos,d.normalize().add(jit(.03)).multiplyScalar(480),null,false,1.7)});
    if(p.flak&&go&&!p.remote&&Math.random()<.5){damage(p,TUNE.flakDps*.32);if(!p.dead)sparks(p.pos)}}}

/* ───────── Practice bot ───────── */
function think(p,e,dt){
  const b=p.bot,i=p.inp;b.t+=dt;b.brk-=dt;b.burst-=dt;i.fire=false;i.roll=0;i.pitch=0;i.thr=1;
  if(p.dead)return;if(p.grounded){if(p.v>64)i.pitch=.5;return}
  const dist=p.pos.distanceTo(e.pos),safe=!e.dead&&!e.grounded&&Math.hypot(e.pos.x,e.pos.z-TEAM[e.team].sign*TUNE.baseZ)>TUNE.flakRange+100;
  const goal=tv;let hunt=false;
  if(!safe)goal.set(Math.cos(b.t*.13)*750,430,TEAM[p.team].sign*350+Math.sin(b.t*.13)*550);
  else if(b.brk>0)goal.copy(p.pos).addScaledVector(p.f,200).addScaledVector(tw.set(p.f.z,0,-p.f.x),b.side*260).add(tw.set(0,90,0));
  else{lead(p,e,goal);hunt=true;
    if(dist<Math.max(110,tw.copy(p.vel).sub(e.vel).dot(tx.copy(e.pos).sub(p.pos).normalize())*1.5)){b.brk=1.8;b.side=rnd()<.5?-1:1}
    const back=tw.copy(p.pos).sub(e.pos).normalize().dot(e.f);if(back>.97&&dist<450&&tx.copy(e.pos).sub(p.pos).normalize().dot(p.f)<0&&rnd()<dt*.8){b.brk=rnd(2.4,1.2);b.side=rnd()<.5?-1:1}}
  const d=goal.sub(p.pos).normalize(),eh=wrap(Math.atan2(d.x,-d.z)-Math.atan2(p.f.x,-p.f.z)),ep=Math.asin(clamp(d.y,-1,1))-Math.asin(clamp(p.f.y,-1,1)),bank=Math.atan2(-p.r.y,p.u.y);
  const off=p.f.angleTo(d);
  i.roll=clamp(eh*2.2,-1,1);i.pitch=clamp(ep*3*Math.cos(bank)+Math.abs(Math.sin(bank))*clamp(Math.abs(eh)*1.6,0,1)*(bank*eh>0?1:0),-1,1)*TUNE.botSkill;
  for(const t of[.6,1.3,2.2,3.2]){tw.copy(p.pos).addScaledVector(p.f,p.v*t);if(tw.y<floorAt(tw.x,tw.z)+55){i.roll*=t<1.5?0:.4;i.pitch=t<1.5?1:Math.max(i.pitch,.8);break}}
  if(hunt&&off<.07&&dist<620){if(b.burst<-.7)b.burst=.9;i.fire=b.burst>0}
  if(dist<260&&off<.5)i.thr=p.thr>.65?-1:0}

/* ───────── Input ───────── */
const keys=new Set(),HELD=new Set(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Slash','Period','Comma','Quote']);
let flip=store.get('rr-flip')==='1';$('flip').checked=flip;
const labels=()=>{$('k1').textContent=$('k2').textContent=flip?'nose down, up':'nose up, down'};labels();
$('flip').onchange=e=>{flip=e.target.checked;store.set('rr-flip',flip?'1':'0');labels()};
addEventListener('keydown',e=>{if(!game.on)return;if(e.code==='Escape'){e.preventDefault();toMenu();return}if(e.code==='KeyM'&&!e.repeat)mute();if(e.ctrlKey||e.metaKey||e.altKey)return;if(HELD.has(e.code)&&!(e.target.closest&&e.target.closest('#end,#invite')))e.preventDefault();keys.add(e.code)});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
const k=(...c)=>c.some(x=>keys.has(x))?1:0,touch={x:0,y:0,thr:0,fire:false};
function readKeys(i,set){ // set: 0 blue keys, 1 red keys, 2 either
  const a=set!==1,b=set!==0;
  i.roll=clamp((a?k('KeyD')-k('KeyA'):0)+(b?k('ArrowRight')-k('ArrowLeft'):0)+(set===2?touch.x:0),-1,1);
  i.pitch=clamp((a?k('KeyS')-k('KeyW'):0)+(b?k('ArrowDown')-k('ArrowUp'):0)+(set===2?touch.y:0),-1,1)*(flip?-1:1);
  i.thr=clamp((a?k('KeyE')-k('KeyQ'):0)+(b?k('Period')-k('Comma'):0)+(set===2?touch.thr:0),-1,1);
  i.fire=!!((a&&k('Space','KeyF'))||(b&&k('Enter','NumpadEnter','Slash'))||(set===2&&touch.fire))}
const coarse=matchMedia('(pointer:coarse)').matches;
{const st=$('stick'),kn=st.firstElementChild;let id=null;const mv=e=>{if(e.pointerId!==id)return;const r=st.getBoundingClientRect();let x=(e.clientX-r.left)/65-1,y=(e.clientY-r.top)/65-1;const l=Math.max(1,Math.hypot(x,y));touch.x=x/l;touch.y=y/l;kn.style.transform=`translate(${touch.x*42}px,${touch.y*42}px)`};
  st.onpointerdown=e=>{id=e.pointerId;st.setPointerCapture(id);mv(e)};st.onpointermove=mv;st.onpointerup=st.onpointercancel=()=>{id=null;touch.x=touch.y=0;kn.style.transform=''};
  const hold=(el,on,off)=>{$(el).onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);on()};$(el).onpointerup=$(el).onpointercancel=off};
  hold('tFire',()=>touch.fire=true,()=>touch.fire=false);hold('tUp',()=>touch.thr=1,()=>touch.thr=0);hold('tDn',()=>touch.thr=-1,()=>touch.thr=0)}

/* ───────── Sound ───────── */
const sound=(()=>{let ac,out,buf,eng=[],on=true;
  const near=p=>{let v=0;for(const w of views)if(w.p)v=Math.max(v,1/(1+w.p.pos.distanceTo(p)/170));return v};
  const burst=(p,dur,f0,f1,g,type='lowpass')=>{if(!ac||!on)return;const v=near(p)*g;if(v<.01)return;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),a=ac.createGain(),t=ac.currentTime;s.buffer=buf;f.type=type;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+dur);a.gain.setValueAtTime(v,t);a.gain.exponentialRampToValueAtTime(.001,t+dur);s.connect(f).connect(a).connect(out);s.start(t,rnd(.5),dur+.05)};
  return{start(){if(ac){ac.resume();return}try{ac=new(window.AudioContext||webkitAudioContext)()}catch{return}out=ac.createGain();out.gain.value=.5;out.connect(ac.destination);
      buf=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate);const d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
      for(let i=0;i<2;i++){const o=ac.createOscillator(),o2=ac.createOscillator(),f=ac.createBiquadFilter(),g=ac.createGain();o.type='sawtooth';o2.type='square';f.type='lowpass';f.frequency.value=420;g.gain.value=0;o.connect(f);o2.connect(f);f.connect(g).connect(out);o.start();o2.start();eng.push({o,o2,g,f})}},
    engines(){if(!ac)return;planes.forEach((p,i)=>{const e=eng[i];if(!e)return;const t=ac.currentTime,h=34+p.thr*34+p.v*.22;e.o.frequency.setTargetAtTime(h,t,.1);e.o2.frequency.setTargetAtTime(h*.503,t,.1);e.f.frequency.setTargetAtTime(240+p.thr*420,t,.1);e.g.gain.setTargetAtTime(on&&game.on&&!p.dead?near(p.pos)*(.07+p.thr*.07):0,t,.08)});for(let i=planes.length;i<2;i++)eng[i]&&eng[i].g.gain.setTargetAtTime(0,ac.currentTime,.05)},
    gun:p=>burst(p,.09,2600,500,.5),boom:p=>burst(p,1.5,900,50,1.6),tick:p=>burst(p,.06,4200,2500,.55,'bandpass'),thud:p=>burst(p,.25,300,80,.8),
    toggle(){on=!on;return on}}})();
const mute=()=>{$('bMute').textContent=sound.toggle()?'Sound on':'Sound off'};

/* ───────── Online: a direct browser-to-browser link (WebRTC through PeerJS) ─────────
   Each pilot simulates their own plane and sends its state 25 times a second. The shooter decides
   what hit and sends a running damage total, so lost packets never lose damage. Host is Blue. */
const PREFIX='rival-runways-',net={peer:null,conn:null,host:true,seat:0,m:0,n:0,up:false,g:null,last:null,at:0,heard:0,seenDealt:0,send:0};
const num=v=>typeof v==='number'&&isFinite(v),vec=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(num);
const goodPkt=g=>g&&typeof g==='object'&&vec(g.p,3)&&vec(g.q,4)&&[g.n,g.v,g.h,g.d,g.x,g.m,g.th].every(num);
const joinCode=()=>/^#[a-z0-9]{6}$/.test(location.hash)?location.hash.slice(1):'';
const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');
function wire(c){ // attach a connection
  net.conn=c;net.g=net.last=null;
  c.on('data',g=>{if(c!==net.conn)return;if(g&&g.full){leaveOnline('That game already has two pilots');return}if(!goodPkt(g)||(net.g&&g.n<=net.g.n))return;net.g=g;net.heard=performance.now()});
  c.on('close',()=>{if(c===net.conn){net.conn=net.g=null;if(!net.host)leaveOnline('Your friend left the game')}})}
function leaveOnline(msg){if(game.mode==='online')toMenu();note(msg)}
const note=t=>{$(joinCode()?'joinNote':'onlineNote').textContent=t};
function connect(host){
  if(!window.Peer){note('The online library could not load. Reload the page');return}
  dropNet();const code=host?newCode():joinCode(),id=host?PREFIX+code:undefined;let begun=false;
  note(host?'Setting up…':'Connecting…');const P=net.peer=id?new Peer(id,window.PEER_OPTIONS||{}):new Peer(window.PEER_OPTIONS||{});
  const begin=()=>{if(begun||net.peer!==P)return;begun=true;net.host=host;net.seat=host?0:1;net.m=0;net.up=false;net.heard=performance.now();
    note(host?'You and a friend, each on your own screen':'They are waiting in the air');start('online')};
  const late=setTimeout(()=>{if(!begun&&net.peer===P){dropNet();note('Could not connect. Try again, or try another network')}},15000);
  P.on('open',()=>{if(net.peer!==P)return;
    if(host){clearTimeout(late);$('link').value=location.href.split('#')[0]+'#'+code;begin()}
    else{const c=P.connect(PREFIX+code,{reliable:false,serialization:'json'});wire(c);c.on('open',()=>{clearTimeout(late);begin()})}});
  if(host)P.on('connection',c=>{if(net.conn&&performance.now()-net.heard<5000){c.on('open',()=>{c.send({full:1});setTimeout(()=>c.close(),500)});return}net.heard=performance.now();wire(c)});
  P.on('disconnected',()=>{if(net.peer===P&&!P.destroyed)setTimeout(()=>{if(net.peer===P&&P.disconnected&&!P.destroyed)P.reconnect()},2000)});
  P.on('error',e=>{if(net.peer!==P)return;if(host&&e.type==='unavailable-id'&&!begun){clearTimeout(late);connect(true);return}
    if(begun)return;clearTimeout(late);dropNet();note(e.type==='peer-unavailable'?'That game has ended. Ask your friend for a new link':'Could not connect. Try again, or try another network')})}
function dropNet(){const p=net.peer;net.peer=net.conn=net.g=null;if(p)p.destroy()}
addEventListener('pagehide',()=>dropNet());
function netStep(dt){
  const me=planes[net.seat],re=planes[1-net.seat],quiet=performance.now()-net.heard;
  if(net.g&&quiet>8000){net.g=null;if(!net.host){leaveOnline('Lost the connection to your friend');return}net.conn=null}
  const g=net.g;$('invite').hidden=!!g||!net.host||game.over;
  if(!g){if(net.up){net.up=false;say('Your friend left');re.dead=1;re.gone=true;resetMatch(net.m+1)}return sendMe(me,dt)}
  if(!net.up){net.up=true;net.last=null;net.seenDealt=g.x;re.gone=false;re.dead=0;resetMatch(Math.max(net.m,g.m)+(net.host?1:0));say('Your friend is here. Fight!')}
  if(g!==net.last){net.last=g;net.at=performance.now();
    if(g.m>net.m)resetMatch(g.m);
    if(g.x>net.seenDealt&&!me.dead){damage(me,Math.min(g.x-net.seenDealt,TUNE.hp),re);sparks(me.pos)}net.seenDealt=g.x;
    re.hp=g.h;re.v=g.v;re.thr=clamp(g.th);re.grounded=!!g.g;re.inp.fire=!!g.f;
    const d=g.m===net.m?g.d:0;if(d>re.deaths){re.deaths=d;re.dead=1;explode(re.pos);announce(re,String(g.w))}else re.deaths=d;
    if(!g.k&&re.dead){re.dead=0;re.pos.fromArray(g.p);re.q.fromArray(g.q)}else if(g.k)re.dead=1}
  if(!re.dead){const age=clamp((performance.now()-net.at)/1000+.04,0,.45);tq.fromArray(g.q).normalize();tv.set(0,0,-1).applyQuaternion(tq);tw.fromArray(g.p).addScaledVector(tv,g.v*age);
    if(re.pos.distanceTo(tw)>250)re.pos.copy(tw);else re.pos.addScaledVector(re.vel,dt).lerp(tw,ease(9,dt));re.q.slerp(tq,ease(14,dt));re.axes();re.vel.copy(tv).multiplyScalar(g.v)}
  sendMe(me,dt)}
function sendMe(p,dt){net.send-=dt;if(net.send>0)return;net.send=.04;const c=net.conn;if(!c||!c.open)return;const r=(v,k)=>Math.round(v*k)/k;
  c.send({n:++net.n,m:net.m,p:p.pos.toArray().map(v=>r(v,100)),q:p.q.toArray().map(v=>r(v,1e4)),v:r(p.v,10),th:r(p.thr,100),h:Math.ceil(p.hp),d:p.deaths,x:p.dealt,k:p.dead?1:0,w:p.how||'',g:p.grounded?1:0,f:p.inp.fire&&p.ammo>0&&!p.grounded&&!p.dead?1:0})}
function seatPlanes(){planes=[new Plane(0),new Plane(1)];const r=planes[1-net.seat];r.remote=r.gone=true;r.dead=1;views=[newView(planes[net.seat])]}
setInterval(()=>{ // keep flying online while the window is hidden or covered and the browser stops drawing
  const now=performance.now();if(game.mode!=='online'||now-prev<400)return;if(document.hidden)keys.clear();
  const n=Math.round(Math.min(now-prev,2000)/1000*60);prev=now;for(let i=0;i<n&&game.on;i++)step(1/60)},500);
function resetMatch(m){net.m=m;game.over=false;$('end').hidden=true;for(const p of planes){p.deaths=0;if(!p.remote)p.spawn()}showScore()}

/* ───────── Game state ───────── */
const game={on:false,mode:'',over:false};let planes=[],views=[],gameTime=0,feedT=0;
const newView=p=>({p,cam:new T.PerspectiveCamera(68,1,2,14000),d:p.f.clone(),u:new V3(0,1,0),shake:0,first:true});
function clearPlanes(){for(const p of planes)scene.remove(p.m.g);planes=[];for(const b of bullets)b.on=false}
function say(t){$('feed').textContent=t;$('feed').hidden=false;feedT=3.2}
function showScore(){$('sB').textContent=planes[1]?planes[1].deaths:0;$('sR').textContent=planes[0]?planes[0].deaths:0}
function start(mode){
  sound.start();clearPlanes();keys.clear();Object.assign(game,{on:true,mode,over:false});
  if(mode==='online')seatPlanes();
  else{planes=[new Plane(0),new Plane(1)];if(mode==='bot')planes[1].bot={t:0,brk:0,burst:0,side:1};views=(mode==='split'?planes:[planes[0]]).map(newView)}
  $('menu').hidden=$('end').hidden=true;$('score').hidden=$('bar').hidden=false;$('touch').hidden=!coarse||mode==='split';$('feed').hidden=true;showScore();document.activeElement&&document.activeElement.blur();resize()}
function toMenu(){if(game.mode==='online')dropNet();
  game.on=false;game.over=false;game.mode='';menuScene();$('menu').hidden=false;$('score').hidden=$('bar').hidden=$('end').hidden=$('touch').hidden=$('feed').hidden=$('invite').hidden=true;showJoin();resize();$('bSplit').focus({preventScroll:true})}
const showJoin=()=>{$('bJoin').hidden=!joinCode()};showJoin();addEventListener('hashchange',showJoin);
function checkWin(){showScore();if(game.over||!planes.some(p=>p.deaths>=TUNE.winScore))return;game.over=true;keys.clear();
  setTimeout(()=>{if(!game.over)return;const[b,r]=planes,w=b.deaths===r.deaths?-1:b.deaths<r.deaths?0:1; // decided late, so a shared crash can end in a draw
    $('endT').textContent=w<0?'A draw':game.mode==='split'?`${TEAM[w].name} wins`:views[0].p.team===w?'You win':'You lose';$('end').hidden=false},1400)}
$('bSplit').onclick=()=>start('split');$('bBot').onclick=()=>start('bot');$('bOnline').onclick=()=>{if(joinCode()){history.replaceState(null,'',location.pathname+location.search);showJoin()}connect(true)};$('bJoin').onclick=()=>connect(false);
$('bCopy').onclick=async e=>{const b=e.target,l=$('link');l.select();try{await navigator.clipboard.writeText(l.value);b.textContent='Copied'}catch{b.textContent='Press Ctrl+C';return}b.blur();setTimeout(()=>b.textContent='Copy link',2000)};
$('bMenu').onclick=$('bQuit').onclick=toMenu;$('bMute').onclick=e=>{mute();e.target.blur()};
$('bAgain').onclick=()=>game.mode==='online'?resetMatch(net.m+1):start(game.mode);
function menuScene(){clearPlanes();planes=[new Plane(0)];views=[newView(planes[0])];views[0].menu=true}

/* ───────── Frame ───────── */
let time=0,bumpT=0;
function step(dt){ // game rules, no drawing
  gameTime+=dt;
  if(game.on){
    if(game.mode==='online')readKeys(planes[net.seat].inp,2)
    else if(game.mode==='split'){readKeys(planes[0].inp,0);readKeys(planes[1].inp,1)}
    else{readKeys(planes[0].inp,2);think(planes[1],planes[0],dt)}
    if(game.over)for(const p of planes)p.inp.fire=false;
    for(const p of planes)if(!p.remote)fly(p,dt);
    if(game.mode==='online')netStep(dt);
    if(!game.on)return;
    const[a,b]=planes;if(!a.dead&&!b.dead&&gameTime>bumpT&&a.pos.distanceTo(b.pos)<9){ // mid-air bump: hurts both, throws them apart
      bumpT=gameTime+1.2;say('Mid-air collision');sound.thud(a.pos);for(let i=0;i<4;i++)sparks(tw.copy(a.pos).lerp(b.pos,.5));
      tx.copy(a.pos).sub(b.pos).normalize();for(const[p,s]of[[a,1],[b,-1]])if(!p.remote){p.pos.addScaledVector(tx,s*6);if(!p.grounded)p.turn(p.f,s*.9);p.v*=.75;damage(p,TUNE.ramDamage,planes[1-p.team])}}
    fireGuns(a,b,dt);fireGuns(b,a,dt);flak(dt)}
  stepBullets(dt);if(game.on)checkWin()}
function dress(p,dt){ // plane visuals
  const m=p.m;m.g.visible=!p.dead&&!p.gone;if(p.dead)return;m.g.position.copy(p.pos);m.g.quaternion.copy(p.q);
  const spin=p.grounded&&p.thr<.02?3:32;m.blades.rotation.z+=dt*spin;m.blades.visible=spin<10;m.disc.visible=spin>10;
  m.gear.visible=p.grounded||(p.thr<.5&&p.pos.y<TUNE.padY+90&&Math.abs(p.pos.x)<500&&Math.abs(p.pos.z)>1100);
  m.flash.visible=p.flash>0;if(m.flash.visible){m.flash.position.set(p.gun*2.9,-.5,-4.6);m.flash.scale.setScalar(rnd(1.1,.6))}
  p.smokeT-=dt;if(p.smokeT<=0&&!p.grounded){const h=p.hp/TUNE.hp;
    if(h<.5){p.smokeT=h<.25?.035:.07;smoke.add(tv.copy(p.pos).addScaledVector(p.f,-5),tw.copy(p.vel).multiplyScalar(.12),h<.25?2.2:1.5,h<.25?2.4:1.4,h<.25?SOOT:GREY,2.4,-1.5);if(h<.25)fire.add(tv,tw,1.5,.25,FC[1],.3)}
    else if(Math.abs(p.pi)>.75&&p.v>70){p.smokeT=.045;for(const k of[-1,1])smoke.add(tv.copy(p.pos).addScaledVector(p.r,k*10).addScaledVector(p.u,-.6),tw.set(0,0,0),.42,.8,WHITE,.8)}}}
function camera(w,dt){
  const p=w.p,c=w.cam;
  if(w.menu){const a=calm?.9:time*.09+.9;c.position.set(p.pos.x+Math.sin(a)*30,p.pos.y+7+Math.sin(time*.13)*3,p.pos.z-Math.cos(a)*30);c.up.set(0,1,0);const wide=innerWidth>700;tv.copy(p.pos);if(wide)tv.add(tw.set(-Math.cos(a)*-9,2,Math.sin(a)*9));c.lookAt(tv);return}
  if(p.dead){w.d.lerp(tv.set(Math.sin(time*.4),-.32,Math.cos(time*.4)),ease(2,dt)).normalize();c.position.lerp(tv.copy(p.pos).addScaledVector(w.d,-75),ease(3,dt));c.position.y=Math.max(c.position.y,floorAt(c.position.x,c.position.z)+6);c.up.set(0,1,0);c.lookAt(p.pos);w.first=true;return}
  if(w.first||p.jump){w.d.copy(p.f);w.u.set(0,1,0);w.first=p.jump=false}
  w.d.lerp(p.f,ease(7,dt)).normalize();w.u.lerp(tv.copy(p.u).multiplyScalar(.62).add(tw.set(0,.38,0)),ease(5,dt)).normalize();
  c.position.copy(p.pos).addScaledVector(w.d,-(27+p.v*.035)).addScaledVector(w.u,7.5);
  if(p.hurt>.2&&!calm)c.position.add(jit(p.hurt*.7));
  c.position.y=Math.max(c.position.y,floorAt(c.position.x,c.position.z)+2.5);
  c.up.copy(w.u);c.lookAt(tv.copy(p.pos).addScaledVector(w.d,90).addScaledVector(w.u,5));
  const f=lerp(64,78,clamp((p.v-50)/110));if(Math.abs(c.fov-f)>.1)c.fov+=(f-c.fov)*ease(3,dt)}

const hud=$('hud'),hx=hud.getContext('2d');let W=1,Hh=1,dpr=1,quality=1;
function rects(){if(views.length<2)return[[0,0,W,Hh]];if(W/Hh>1.15){const h=W/2;return[[0,0,h,Hh],[h,0,W-h,Hh]]}const h=Hh/2;return[[0,0,W,h],[0,h,W,Hh-h]]}
function resize(){W=innerWidth||1;Hh=innerHeight||1;dpr=Math.min(devicePixelRatio||1,2);renderer.setPixelRatio(Math.min(dpr,1.75)*quality);renderer.setSize(W,Hh,false);hud.width=W*dpr;hud.height=Hh*dpr}
addEventListener('resize',resize);
const MAP=(()=>{const c=document.createElement('canvas');c.width=c.height=N+1;const g=c.getContext('2d'),d=g.createImageData(N+1,N+1);for(let i=0;i<H.length;i++){const h=H[i],l=h>0,s=clamp(h/300);d.data.set(l?[lerp(214,150,s),lerp(190,95,s),lerp(130,70,s),255]:[14,lerp(84,130,clamp((h+34)/34)),lerp(105,140,clamp((h+34)/34)),225],i*4)}g.putImageData(d,0,0);return c})();
const FONT='"Saira Semi Condensed","Arial Narrow",sans-serif';
function text(t,x,y,size=15,align='left',c='#fff8ec',w=600){hx.font=`${w} ${size}px ${FONT}`;hx.textAlign=align;hx.lineWidth=3.5;hx.strokeStyle='#0b2f3bcc';hx.lineJoin='round';hx.strokeText(t,x,y);hx.fillStyle=c;hx.fillText(t,x,y)}
function project(v,cam,r){tv.copy(v).applyMatrix4(cam.matrixWorldInverse);const behind=tv.z>0;tv.applyMatrix4(cam.projectionMatrix);let x=tv.x,y=tv.y;if(behind){x=-x;y=-y}return{x:r[0]+(x+1)/2*r[2],y:r[1]+(1-y)/2*r[3],nx:x,ny:y,on:!behind&&Math.abs(x)<.94&&Math.abs(y)<.9}}
function edgeArrow(s,r,c,label){const a=Math.atan2(-s.ny*r[3],s.nx*r[2]),cx=r[0]+r[2]/2,cy=r[1]+r[3]/2,R=Math.min(r[2],r[3])*.36,x=cx+Math.cos(a)*R,y=cy+Math.sin(a)*R;hx.save();hx.translate(x,y);hx.rotate(a);hx.beginPath();hx.moveTo(15,0);hx.lineTo(-9,-11);hx.lineTo(-4,0);hx.lineTo(-9,11);hx.closePath();hx.fillStyle=c;hx.strokeStyle='#fff8ec';hx.lineWidth=2;hx.fill();hx.stroke();hx.restore();text(label,cx+Math.cos(a)*(R-32),cy+Math.sin(a)*(R-26)+5,14,'center')}
const far=m=>m<1000?`${Math.round(m/10)*10} m`:`${(m/1000).toFixed(1)} km`;
function prompt(p){
  const red=game.mode==='split'&&p.team===1,t=coarse&&game.mode!=='split',up=t?'pull the stick '+(flip?'up':'down'):'hold '+(red?(flip?'↑':'↓'):(flip?'W':'S')),fast=t?'Hold Faster':red?'Hold . (period)':'Hold E',slow=t?'hold Slower':red?'hold , (comma)':'hold Q',low=p.hp<35?'Badly damaged':p.ammo<1?'Out of ammo':p.ammo<50?'Low ammo':'';
  if(game.over)return'';if(p.dead)return`Back on the runway in ${Math.ceil(p.dead)}`;
  if(p.grounded){if(!p.home)return'Wrong base! Get out of here';if(p.servicing)return'Repairing and rearming';
    if(p.atStart&&p.thr<.4)return`${fast} to throttle up`;if(!p.atStart&&p.thr<.4)return p.v>3?`${slow[0].toUpperCase()+slow.slice(1)} to brake`:'Towing you back to the start line';
    return p.v>TUNE.liftoff-6?`Now ${up} to take off`:'Rolling…'}
  if(p.away)return'Turn back, you are leaving the area';if(p.v<TUNE.stall-3&&p.pos.y>TUNE.padY+70)return'Stalling! Throttle up';
  if(p.flak)return'Enemy base guns! Break away';
  const z=TEAM[p.team].sign*TUNE.baseZ,d=Math.hypot(p.pos.x,p.pos.z-z);
  if(low)return d<1500?`Line up with the runway and ${slow} to slow down`:`${low}. Fly home and land`;return''}
function drawHud(w,r){
  const p=w.p,e=planes[1-p.team],[x,y,W2,H2]=r,c=w.cam,small=W2<520,home=tx.set(0,TUNE.padY+45,TEAM[p.team].sign*TUNE.baseZ).clone();hx.save();hx.beginPath();hx.rect(x,y,W2,H2);hx.clip();
  if(p.hurt>0){const g=hx.createRadialGradient(x+W2/2,y+H2/2,Math.min(W2,H2)*.3,x+W2/2,y+H2/2,Math.max(W2,H2)*.62);g.addColorStop(0,'#e23c2a00');g.addColorStop(1,`rgba(226,60,42,${p.hurt*.6})`);hx.fillStyle=g;hx.fillRect(x,y,W2,H2)}
  if(!p.dead){
    const need=p.hp<35||p.ammo<50;if(p.pos.distanceTo(home)>1000){const s=project(home,c,r),l=`Home ${far(p.pos.distanceTo(home))}`;if(s.on){hx.fillStyle=TEAM[p.team].hex;hx.strokeStyle='#fff8ec';hx.lineWidth=2;hx.beginPath();hx.moveTo(s.x,s.y);hx.lineTo(s.x-8,s.y-13);hx.lineTo(s.x+8,s.y-13);hx.closePath();hx.fill();hx.stroke();text(l,s.x,s.y-19,14,'center')}else if(need)edgeArrow(s,r,TEAM[p.team].hex,l)}
    if(e&&!e.dead&&!e.gone){const dist=p.pos.distanceTo(e.pos),s=project(e.pos,c,r),ec=TEAM[e.team].hex;
      if(s.on){const b=clamp(7000/dist,15,60);hx.strokeStyle='#fff8ec';hx.lineWidth=4;const br=()=>{hx.beginPath();for(const[i,j]of[[-1,-1],[1,-1],[1,1],[-1,1]]){hx.moveTo(s.x+i*b,s.y+j*b*.55);hx.lineTo(s.x+i*b,s.y+j*b);hx.lineTo(s.x+i*b*.55,s.y+j*b)}hx.stroke()};br();hx.strokeStyle=ec;hx.lineWidth=2.2;br();
        text(far(dist),s.x,s.y+b+18,14,'center');hx.fillStyle='#0b2f3bcc';hx.fillRect(s.x-22,s.y-b-10,44,5);hx.fillStyle=ec;hx.fillRect(s.x-22,s.y-b-10,44*clamp(e.hp/TUNE.hp),5);
        if(dist<TUNE.assistRange&&!e.grounded&&!p.grounded){const l=project(lead(p,e,new V3()),c,r);hx.strokeStyle='#ffd166';hx.lineWidth=2.5;hx.beginPath();hx.arc(l.x,l.y,9,0,7);hx.stroke()}}
      else edgeArrow(s,r,ec,far(dist))}
    if(!p.grounded){const s=project(tw.copy(p.pos).addScaledVector(p.f,600).clone(),c,r);hx.lineCap='round';for(const[cl,lw]of[['#0b2f3bcc',5],[p.mark>0?'#ff5a3c':'#fff8ec',2.4]]){hx.strokeStyle=cl;hx.lineWidth=lw;hx.beginPath();for(const[i,j]of[[1,0],[-1,0],[0,1],[0,-1]]){hx.moveTo(s.x+i*7,s.y+j*7);hx.lineTo(s.x+i*17,s.y+j*17)}hx.moveTo(s.x+1,s.y);hx.arc(s.x,s.y,1,0,7);hx.stroke()}
      if(p.mark>0){hx.strokeStyle='#ff5a3c';hx.lineWidth=3;hx.beginPath();for(const[i,j]of[[1,1],[-1,1],[1,-1],[-1,-1]]){hx.moveTo(s.x+i*12,s.y+j*12);hx.lineTo(s.x+i*21,s.y+j*21)}hx.stroke()}}
  }
  const ms=small?84:118,mx=x+12,my=y+12,mp=(v,a)=>a+(v/SIZE+.5)*ms;hx.globalAlpha=.88;hx.drawImage(MAP,mx,my,ms,ms);hx.globalAlpha=1;hx.strokeStyle='#fff8ec';hx.lineWidth=2;hx.strokeRect(mx,my,ms,ms);
  for(const t of[0,1]){hx.fillStyle=TEAM[t].hex;hx.fillRect(mp(0,mx)-3,mp(TEAM[t].sign*TUNE.baseZ,my)-6,6,12)}
  for(const q of planes)if(!q.dead&&!q.gone){hx.save();hx.translate(mp(clamp(q.pos.x,-4100,4100),mx),mp(clamp(q.pos.z,-4100,4100),my));hx.rotate(Math.atan2(q.f.x,-q.f.z));hx.beginPath();hx.moveTo(0,-8);hx.lineTo(5.5,6);hx.lineTo(0,3);hx.lineTo(-5.5,6);hx.closePath();hx.fillStyle=TEAM[q.team].hex;hx.strokeStyle='#fff';hx.lineWidth=1.6;hx.fill();hx.stroke();hx.restore()}
  const by=y+H2-16,bw=Math.min(190,W2*.36),meter=(l,v,px,py,cl,al)=>{text(l,al?px+bw:px,py-15,15,al?'right':'left');hx.fillStyle='#0b2f3bb8';hx.fillRect(px,py-9,bw,9);hx.fillStyle=cl;hx.fillRect(px+1.5,py-7.5,(bw-3)*clamp(v),6)};
  const rx=x+W2-14-bw;meter('Armor '+Math.ceil(Math.max(0,p.hp)),p.hp/TUNE.hp,x+14,by-36,p.hp<35?'#ff5a3c':'#fff8ec');meter('Ammo '+Math.floor(p.ammo),p.ammo/TUNE.ammo,x+14,by,p.ammo<50?'#ff5a3c':'#ffd166');
  text(`${Math.round(p.v*3.6)} km/h`,x+W2-14,by-51,small?18:22,'right','#fff8ec',700);text(`${Math.max(0,Math.round(p.pos.y-GEAR))} m high`,x+W2-14,by-33,15,'right');meter('Throttle '+Math.round(p.thr*100)+'%',p.thr,rx,by,'#fff8ec',1);
  let m=prompt(p);if(!m&&game.mode==='online'&&!net.up)m='Waiting for your friend';
  if(m){const fs=small?17:21,yy=y+H2*.3;hx.font=`700 ${fs}px ${FONT}`;const tw2=hx.measureText(m).width;let lines=[m];if(tw2>W2-40){const a=m.split(' '),h=Math.ceil(a.length/2);lines=[a.slice(0,h).join(' '),a.slice(h).join(' ')]}lines.forEach((l,i)=>text(l,x+W2/2,yy+i*(fs+5),fs,'center','#fff8ec',700))}
  hx.restore()}

function render(dt){
  time+=dt;water.uniforms.t.value=time;for(const[o,s]of spinners)o.rotation.y+=s*dt;
  for(const p of planes)dress(p,dt);fire.step(dt);smoke.step(dt);sound.engines();
  if(feedT>0&&(feedT-=dt)<=0)$('feed').hidden=true;
  const R=rects();hx.setTransform(dpr,0,0,dpr,0,0);hx.clearRect(0,0,W,Hh);
  views.forEach((w,i)=>{const r=R[i],c=w.cam;camera(w,dt);c.aspect=r[2]/r[3];c.updateProjectionMatrix();c.updateMatrixWorld();sky.position.copy(c.position);
    const p=w.p.pos,g=floorAt(p.x,p.z);sun.target.position.set(p.x-SUN.x*(p.y-g)*.5/SUN.y,(p.y+g)/2,p.z-SUN.z*(p.y-g)*.5/SUN.y);sun.position.copy(sun.target.position).addScaledVector(SUN,700);sun.target.updateMatrixWorld();
    renderer.setViewport(r[0],Hh-r[1]-r[3],r[2],r[3]);renderer.setScissor(r[0],Hh-r[1]-r[3],r[2],r[3]);renderer.render(scene,c);
    if(game.on)drawHud(w,r)});
  if(views.length>1){hx.fillStyle='#fff8ec';const r=R[1];r[0]?hx.fillRect(r[0]-1.5,0,3,Hh):hx.fillRect(0,r[1]-1.5,W,3)}}
let prev=0,slow=0,frames=0;
function frame(now){requestAnimationFrame(frame);const real=clamp((now-prev)/1000||0,0,.25);prev=now;const dt=Math.min(real,.1);
  const n=Math.ceil(dt/.0175)||1;for(let i=0;i<n;i++)step(dt/n);render(dt);
  frames++;if(real>.028)slow++;if(frames>=90){if(slow>55&&quality>.5){quality-=.17;resize()}frames=slow=0}} // drop resolution on slow machines
resize();menuScene();requestAnimationFrame(t=>{prev=t;requestAnimationFrame(frame)});
window.rivalRunways={TUNE,game,net,step,render,keys,start,toMenu,ground,get planes(){return planes},get views(){return views}};
