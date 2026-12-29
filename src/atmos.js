/* Time of day, sky, haze. The same sky function colours the dome, the sea's reflections and distant haze, so they always match. */
import * as T from 'three';
import {store,V3} from './util.js';
const v=(...a)=>`vec3(${a.map(x=>x.toFixed(4)).join(',')})`;
const P={
  day:   {name:'Midday',  el:47,az:215,sun:[1,.955,.88],  power:4.4,zenith:[.055,.16,.42],horizon:[.50,.68,.86],glow:[1,.93,.8],glowAmt:.35,sea:[.006,.045,.075],shallow:[.05,.30,.30],haze:.00004,env:.85,exposure:.78,cloudLit:[1,.98,.95],cloudDark:[.42,.50,.62]},
  golden:{name:'Golden hour',el:13,az:236,sun:[1,.66,.36],power:5.2,zenith:[.06,.15,.36],horizon:[.70,.50,.36],glow:[1,.48,.16],glowAmt:1.25,sea:[.008,.034,.052],shallow:[.06,.22,.21],haze:.00005,env:1.05,exposure:.9,cloudLit:[1,.76,.54],cloudDark:[.36,.36,.47]},
  dawn:  {name:'Misty dawn',el:9,az:108,sun:[1,.72,.52],  power:2.5,zenith:[.13,.21,.36],horizon:[.66,.60,.62],glow:[1,.62,.42],glowAmt:.8,sea:[.014,.042,.06],shallow:[.07,.2,.21],haze:.00015,env:1,exposure:.95,cloudLit:[1,.82,.72],cloudDark:[.44,.45,.55]}
};
export const TIMES=Object.entries(P).map(([k,p])=>[k,p.name]);
export const timeKey=P[store.get('rr-time')]?store.get('rr-time'):'day';
export const A=P[timeKey];
const el=A.el*Math.PI/180,az=A.az*Math.PI/180;
export const SUN=new V3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
export const SUNC=new T.Color(...A.sun);
export const SKY=`
  #ifndef RR_SKY
  #define RR_SKY
  const vec3 rrSun=${v(SUN.x,SUN.y,SUN.z)};
  vec3 rrSky(vec3 d){
    float y=max(d.y,0.),m=dot(d,rrSun),k=max(m,0.);
    vec3 c=mix(${v(...A.horizon)},${v(...A.zenith)},1.-exp(-y*3.6));
    c*=mix(.80,1.08,.5+.5*m);
    c+=${v(...A.glow)}*${A.glowAmt.toFixed(3)}*(pow(k,5.)*.22*exp(-y*3.)+pow(k,48.)*.35+pow(k,420.)*.8);
    return c;
  }
  vec3 rrHaze(vec3 d){return rrSky(normalize(vec3(d.x,max(d.y,.015)+.012,d.z)));}
  // haze that thins with height: returns how much of the far colour replaces the surface
  float rrFog(float eyeY,vec3 ray){float L=length(ray),t=ray.y/900.;float h=abs(t)<1e-3?1.:(1.-exp(-t))/t;return 1.-exp(-min(${A.haze.toFixed(7)}*L*1.9*(exp(-max(eyeY,0.)/900.)*h*.8+.2),30.));}
  #endif
`;
// every built-in material gets the same haze
T.ShaderChunk.fog_pars_vertex='#ifdef USE_FOG\n varying vec3 rrRay;\n#endif';
T.ShaderChunk.fog_vertex='#ifdef USE_FOG\n rrRay=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment='#ifdef USE_FOG\n varying vec3 rrRay;\n uniform vec3 fogColor;\n uniform float fogDensity;\n'+SKY+'\n#endif';
T.ShaderChunk.fog_fragment='#ifdef USE_FOG\n gl_FragColor.rgb=mix(gl_FragColor.rgb,rrHaze(normalize(rrRay)),rrFog(cameraPosition.y,rrRay));\n#endif';

export function makeSky(renderer,scene){
  scene.fog=new T.FogExp2(0xffffff,.0001);
  const mat=(clouds)=>new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,fog:false,
    vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader:SKY+`varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float a=0.,w=.5;for(int i=0;i<5;i++){a+=n(p)*w;p=mat2(1.6,1.2,-1.2,1.6)*p;w*=.5;}return a;}
      void main(){vec3 r=normalize(d);vec3 c=rrSky(r);
        ${clouds?`float k=dot(r,rrSun);
        if(r.y>.02){vec2 p=r.xz/(r.y+.12)*1.3;float w=fb(p*vec2(.55,1.7)+fb(p*.8)*1.6);float a=smoothstep(.5,.92,w)*smoothstep(.03,.28,r.y)*.5;
          c=mix(c,${v(...A.cloudLit)}*(.85+1.1*pow(max(k,0.),12.)),a);}
        c+=${v(...A.sun)}*(smoothstep(.99988,.99994,k)*32.+smoothstep(.9990,1.,k)*.8);`:`if(r.y<0.)c=mix(c*.5,${v(...A.sea)}*2.5+.02,smoothstep(0.,-.25,r.y));`}
        gl_FragColor=vec4(c,1.);}`});
  const dome=new T.Mesh(new T.SphereGeometry(1,48,32),mat(true));dome.frustumCulled=false;dome.renderOrder=-10;scene.add(dome);
  const s=new T.Scene();s.add(new T.Mesh(new T.SphereGeometry(1,48,32),mat(false)));s.children[0].frustumCulled=false;
  const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(s,0,.1,10).texture;scene.environmentIntensity=A.env;pm.dispose();
  const sun=new T.DirectionalLight(SUNC,A.power);scene.add(sun,sun.target);
  return sun;
}
