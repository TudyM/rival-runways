/* Time of day, sky, haze and cloud shadows. The same sky function colours the dome, the sea's reflections and distant
   haze, so they always match. */
import * as T from 'three';
import {store,V3} from './util.js';
const v=(...a)=>`vec3(${a.map(x=>x.toFixed(4)).join(',')})`;
const P={
  day:   {name:'Midday',  el:44,az:215,sun:[1,.955,.88],  power:4.6,zenith:[.045,.135,.37],horizon:[.47,.64,.80],glow:[1,.93,.8],glowAmt:.35,sea:[.004,.030,.055],shallow:[.04,.26,.27],haze:.000042,env:.8,exposure:.74,cloudLit:[1,.98,.95],cloudDark:[.40,.49,.62],shafts:.25},
  golden:{name:'Golden hour',el:13,az:236,sun:[1,.66,.36],power:5.2,zenith:[.06,.15,.36],horizon:[.70,.50,.36],glow:[1,.48,.16],glowAmt:1.25,sea:[.006,.028,.045],shallow:[.05,.2,.19],haze:.00005,env:1.0,exposure:.88,cloudLit:[1,.76,.54],cloudDark:[.34,.35,.47],shafts:.8},
  dawn:  {name:'Misty dawn',el:9,az:108,sun:[1,.72,.52],  power:2.8,zenith:[.12,.20,.35],horizon:[.64,.58,.60],glow:[1,.62,.42],glowAmt:.8,sea:[.012,.038,.055],shallow:[.06,.18,.19],haze:.00014,env:1,exposure:.95,cloudLit:[1,.82,.72],cloudDark:[.42,.43,.54],shafts:.7},
  storm: {name:'Storm front',el:24,az:200,sun:[1,.93,.84],power:2.1,zenith:[.115,.15,.20],horizon:[.40,.45,.50],glow:[1,.9,.75],glowAmt:.25,sea:[.010,.026,.036],shallow:[.04,.13,.14],haze:.00011,env:.95,exposure:.92,cloudLit:[.80,.82,.86],cloudDark:[.17,.20,.25],shafts:.5},
  night: {name:'Moonlit night',el:36,az:215,sun:[.62,.76,1],power:1.25,zenith:[.0045,.0095,.026],horizon:[.030,.050,.092],glow:[.6,.78,1],glowAmt:.10,sea:[.0015,.006,.012],shallow:[.008,.040,.052],haze:.00006,env:1.15,exposure:1.35,cloudLit:[.17,.22,.32],cloudDark:[.030,.040,.068],shafts:.12}
};
export const TIMES=Object.entries(P).map(([k,p])=>[k,p.name]);
export const timeKey=P[store.get('rr-time')]?store.get('rr-time'):'day';
export const A=P[timeKey];
const el=A.el*Math.PI/180,az=A.az*Math.PI/180;
export const SUN=new V3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
export const SUNC=new T.Color(...A.sun);
export const SKYSIZE=26000; // metres covered by the cloud map
export const cloudU={tCloud:{value:null}};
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
/** Shadow that the clouds throw on whatever is at world position w. */
export const SHADE=SKY+`uniform sampler2D tCloud;float rrShade(vec3 w){vec2 p=w.xz+rrSun.xz/rrSun.y*(1450.-w.y);return 1.-.72*smoothstep(.12,.75,texture2D(tCloud,p/${SKYSIZE.toFixed(1)}+.5).r);}`;
// every built-in material gets the same haze
T.ShaderChunk.fog_pars_vertex='#ifdef USE_FOG\n varying vec3 rrRay;\n#endif';
T.ShaderChunk.fog_vertex='#ifdef USE_FOG\n rrRay=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment='#ifdef USE_FOG\n varying vec3 rrRay;\n uniform vec3 fogColor;\n uniform float fogDensity;\n'+SKY+'\n#endif';
T.ShaderChunk.fog_fragment='#ifdef USE_FOG\n gl_FragColor.rgb=mix(gl_FragColor.rgb,rrHaze(normalize(rrRay)),rrFog(cameraPosition.y,rrRay));\n#endif';
/** three.js light code with an extra factor on sunlight */
export const sunlit=f=>T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',`getDirectionalLightInfo( directionalLight, directLight );directLight.color*=${f};`);

export function makeSky(renderer,scene){
  scene.fog=new T.FogExp2(0xffffff,.0001);
  const mat=(clouds)=>new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,fog:false,
    vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader:SKY+`varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float a=0.,w=.5;for(int i=0;i<6;i++){a+=n(p)*w;p=mat2(1.6,1.2,-1.2,1.6)*p;w*=.5;}return a;}
      void main(){vec3 r=normalize(d);vec3 c=rrSky(r);
        ${clouds?`float k=dot(r,rrSun);
        if(r.y>.02){vec2 p=r.xz/(r.y+.14)*1.1;float w=fb(p*vec2(.5,1.9)+fb(p*.8)*1.5);float a=smoothstep(${timeKey==='storm'?'.12,.62':'.5,.95'},w)*smoothstep(.03,.28,r.y)*${timeKey==='storm'?'.92':'.42'};
          c=mix(c,${timeKey==='storm'?`mix(${v(...A.cloudDark)},${v(...A.cloudLit)},w*.75)`:`${v(...A.cloudLit)}*(.8+1.1*pow(max(k,0.),12.))`},a);}
        ${timeKey==='night'?`if(r.y>0.){vec3 q=abs(r);vec2 f=q.y>q.x&&q.y>q.z?r.xz/r.y:q.x>q.z?r.yz/r.x+7.:r.xy/r.z+17.;f*=150.;vec2 b=floor(f);float s=h(b);vec2 o=vec2(h(b+3.1),h(b+7.7))*.6+.2;float g=smoothstep(.16,.0,length(fract(f)-o));c+=vec3(.8,.9,1.)*g*step(.955,s)*(.25+2.6*pow(h(b+1.7),5.))*smoothstep(.0,.25,r.y);float mw=fb(r.xz/(r.y+.3)*2.+4.);c+=vec3(.020,.024,.036)*smoothstep(.45,.8,mw)*exp(-pow((r.x*.7+r.z*.5)*2.6,2.))*r.y;}`:''}
        c+=${v(...A.sun)}*(smoothstep(.99988,.99994,k)*${timeKey==='storm'?'3.':timeKey==='night'?'5.':'38.'}+smoothstep(.9990,1.,k)*.8);`:`if(r.y<0.)c=mix(c*.5,${v(...A.sea)}*2.5+.02*${v(...A.horizon)},smoothstep(0.,-.25,r.y));c=mix(c,vec3(dot(c,vec3(.3,.5,.2))),.42);`}
        gl_FragColor=vec4(c,1.);}`});
  const dome=new T.Mesh(new T.SphereGeometry(1,48,32),mat(true));dome.frustumCulled=false;dome.renderOrder=-10;scene.add(dome);
  const s=new T.Scene();s.add(new T.Mesh(new T.SphereGeometry(1,48,32),mat(false)));s.children[0].frustumCulled=false;
  const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(s,0,.1,10).texture;scene.environmentIntensity=A.env;pm.dispose();
  const sun=new T.DirectionalLight(SUNC,A.power);scene.add(sun,sun.target);
  return sun;
}
