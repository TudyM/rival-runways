/* The picture: solid things first, then ambient shadow and ray-marched clouds from the depth buffer, then smoke and glass,
   then bloom, light shafts and colour. */
import * as T from 'three';
import {EffectComposer} from '../lib/three/postprocessing/EffectComposer.js';
import {Pass,FullScreenQuad} from '../lib/three/postprocessing/Pass.js';
import {UnrealBloomPass} from '../lib/three/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from '../lib/three/postprocessing/ShaderPass.js';
import {OutputPass} from '../lib/three/postprocessing/OutputPass.js';
import {A,SUN,SKY,cloudU} from './atmos.js';
import {MARCH} from './clouds.js';
export const GLASS=3; // layer for everything see-through
export function makeRenderer(canvas){
  const r=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',stencil:false});
  r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=A.exposure;r.autoClear=false;r.info.autoReset=false;return r}
const VS='varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
/* One "not a number" pixel would be smeared over half the screen by the bloom. Tested on the bits, because compilers may
   optimise isnan() away. */
const SAFE=`bool rrBad(vec4 c){return any(equal(floatBitsToUint(c)&uvec4(0x7f800000u),uvec4(0x7f800000u)));}
`;
const DEPTH=`uniform sampler2D tDepth;uniform vec4 rect;uniform mat4 invP,camW;uniform vec2 nf;
  float lin(float d){return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}float dz(vec2 q){return lin(textureLod(tDepth,rect.xy+clamp(q,.0005,.9995)*rect.zw,0.).r);}
  vec3 vray(vec2 q){vec4 p=invP*vec4(q*2.-1.,1.,1.);p.xyz/=p.w;return p.xyz/-p.z;}`;
export class Pipeline{
  constructor(r,quality,tex){
    this.r=r;this.q=quality;this.fancy=quality>1;const HF={type:T.HalfFloatType};
    this.main=new T.WebGLRenderTarget(4,4,{...HF,samples:[0,2,4,4][quality],depthTexture:new T.DepthTexture(4,4,T.UnsignedIntType)});
    this.ref=new T.WebGLRenderTarget(4,4,HF);this.cl=new T.WebGLRenderTarget(4,4,HF);this.ao=new T.WebGLRenderTarget(4,4,{format:T.RGBAFormat});this.fsq=new FullScreenQuad();
    const D=()=>({tDepth:{value:this.main.depthTexture},rect:{value:new T.Vector4()},invP:{value:new T.Matrix4()},camW:{value:new T.Matrix4()},nf:{value:new T.Vector2()}});
    this.time={value:0};
    this.mCloud=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{...D(),...cloudU,tNoise:{value:tex.noise},time:this.time,eye:{value:new T.Vector3()}},vertexShader:VS,
      fragmentShader:MARCH+SAFE+DEPTH+`varying vec2 u;uniform vec3 eye;void main(){vec3 vr=vray(u);float z=dz(u);float k=length(vr);vec3 rd=normalize(mat3(camW)*vr);float maxT=z>nf.y*.98?1e6:z*k;
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*floor(mod(time*60.,64.)),vec2(.06711056,.00583715))));gl_FragColor=march(eye,rd,maxT,j,${quality>2?92:60});if(rrBad(gl_FragColor))gl_FragColor=vec4(0.);}`});
    this.mAO=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:D(),vertexShader:VS,fragmentShader:DEPTH+`varying vec2 u;
      vec3 vp(vec2 q){return vray(q)*dz(q);}
      void main(){float z=dz(u);if(z>3500.){gl_FragColor=vec4(1.);return;}vec3 P=vray(u)*z;vec2 e=1./(vec2(textureSize(tDepth,0))*rect.zw)*1.5;
        vec3 a=vp(u+vec2(e.x,0.))-P,b=P-vp(u-vec2(e.x,0.)),c=vp(u+vec2(0.,e.y))-P,d=P-vp(u-vec2(0.,e.y));vec3 dx=abs(a.z)<abs(b.z)?a:b,dy=abs(c.z)<abs(d.z)?c:d;vec3 N=cross(dx,dy);N/=max(length(N),1e-9);
        vec3 W=(camW*vec4(P,1.)).xyz;if(W.y<.5&&W.y>-.5){gl_FragColor=vec4(1.);return;}
        float R=clamp(z*.045,.9,16.),s=R/z/(vray(vec2(1.)).x),as=length(vray(vec2(1.,.5)).xy)/max(abs(vray(vec2(.5,1.)).y),1e-3);float an=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),o=0.;
        for(int i=0;i<12;i++){float q=(float(i)+.5)/12.;an+=2.399;vec2 off=vec2(cos(an),sin(an)*as)*sqrt(q)*s*.5;vec3 V=vp(u+off)-P;float l=length(V);o+=max(dot(V/max(l,1e-4),N)-.08,0.)*smoothstep(R*1.6,0.,l);}
        float f=1.-min(o/12.*2.6,.86);gl_FragColor=vec4(mix(f,1.,smoothstep(1400.,3500.,z)));}`});
    this.mMix=new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,uniforms:{...D(),tC:{value:this.cl.texture},tA:{value:this.ao.texture},hr:{value:new T.Vector2()}},vertexShader:VS,
      fragmentShader:DEPTH+`varying vec2 u;uniform sampler2D tC,tA;uniform vec2 hr;void main(){float z=dz(u);vec2 g=rect.xy+u*rect.zw;vec2 p=g*hr-.5,f=fract(p),b=floor(p)+.5;vec4 c=vec4(0.);float a=0.,w=0.;
        for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){vec2 q=(b+vec2(i,j))/hr;vec2 lo=rect.xy+.5/hr,hi=rect.xy+rect.zw-.5/hr;q=clamp(q,lo,hi);float d=lin(textureLod(tDepth,q,0.).r);vec2 e=vec2(i,j)-f;float k=exp(-dot(e,e)*.75)/(1e-3+abs(d-z)/z);c+=textureLod(tC,q,0.)*k;a+=textureLod(tA,q,0.).r*k;w+=k;}
        c/=w;a/=w;gl_FragColor=vec4(c.rgb,1.-a*(1.-c.a));}`});
    this.mCopy=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{t:{value:this.main.texture}},vertexShader:VS,fragmentShader:SAFE+`varying vec2 u;uniform sampler2D t;void main(){vec4 c=textureLod(t,u,0.);
      if(rrBad(c)){vec4 s=vec4(0.);float n=0.;vec2 e=1./vec2(textureSize(t,0));for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec4 q=textureLod(t,u+vec2(i,j)*e,0.);if(!rrBad(q)){s+=q;n+=1.;}}c=n>0.?s/n:vec4(0.);}gl_FragColor=clamp(c,0.,80.);}`});
    const self=this;class Copy extends Pass{constructor(){super();this.needsSwap=false}render(r,w,read){r.setRenderTarget(read);self.quad(self.mCopy)}}
    const c=this.composer=new EffectComposer(r,new T.WebGLRenderTarget(4,4,HF));c.addPass(new Copy());if(quality>0)c.addPass(new UnrealBloomPass(new T.Vector2(4,4),.20,.6,1.1));
    this.grade=new ShaderPass({uniforms:{tDiffuse:{value:null},s0:{value:new T.Vector3(-9,0,0)},s1:{value:new T.Vector3(-9,0,0)},b0:{value:new T.Vector4(.5,.5,0,1)},b1:{value:new T.Vector4(.5,.5,0,1)},r0:{value:new T.Vector4(0,0,1,1)},r1:{value:new T.Vector4(0,0,1,1)},split:{value:new T.Vector2(2,2)},time:this.time,asp:{value:1}},vertexShader:VS,
      fragmentShader:`varying vec2 u;uniform sampler2D tDiffuse;uniform vec3 s0,s1;uniform vec4 b0,b1,r0,r1;uniform vec2 split;uniform float time,asp;
        void main(){vec3 c=textureLod(tDiffuse,u,0.).rgb;bool b=split.y>1.?u.y<.5:u.x>split.x;vec3 s=b?s1:s0;vec4 bl=b?b1:b0,rc=b?r1:r0;if(bl.z>.01){vec2 v=(u-bl.xy)*vec2(bl.w,1.);float d2=dot(v,v);vec2 st=(bl.xy-u)*bl.z*smoothstep(.035,.55,d2)*.085;float jt=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 m=vec3(0.);for(int i=0;i<9;i++)m+=min(textureLod(tDiffuse,clamp(u+st*((float(i)+jt)/9.),rc.xy+.001,rc.zw-.001),0.).rgb,24.);c=m/9.;}
        ${quality>1?`if(s.z>.01){vec2 d=(s.xy-u)/34.;vec2 p=u+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 g=vec3(0.);float w=1.;for(int i=0;i<34;i++){vec3 q=textureLod(tDiffuse,p,0.).rgb;g+=min(max(q-1.05,0.),6.)*w;w*=.955;p+=d;}
          float fall=exp(-length((u-s.xy)*vec2(asp,1.))*1.5);c+=g/34.*s.z*fall*${(A.shafts*1.5).toFixed(3)};}`:''}
        float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,1.16),0.);c=mix(c,c*c/(l+.0001)*.9+c*.1,.10);
        float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5;c*=1.+n*.035;gl_FragColor=vec4(c,1.);}`});
    c.addPass(this.grade);c.addPass(new OutputPass())}
  quad(m){this.fsq.material=m;this.fsq.render(this.r)}
  size(w,h,pr){const W=Math.round(w*pr),H=Math.round(h*pr);this.w=W;this.h=H;this.main.setSize(W,H);const k=this.q>2?.5:.5;this.hw=Math.ceil(W*k);this.hh=Math.ceil(H*k);this.cl.setSize(this.hw,this.hh);this.ao.setSize(this.hw,this.hh);this.ref.setSize(Math.ceil(W*.5),Math.ceil(H*.5));this.composer.setPixelRatio(1);this.composer.setSize(W,H);this.grade.uniforms.asp.value=W/H}
  begin(){this.r.info.reset();this.r.setRenderTarget(this.main);this.r.setScissorTest(false);this.r.setClearColor(0,1);this.r.clear()}
  target(rt,x,y,w,h){rt.viewport.set(x,y,w,h);rt.scissor.set(x,y,w,h);rt.scissorTest=true;this.r.setRenderTarget(rt)}
  /** A mirror image of the land and planes for the sea. */
  mirror(scene,cam,sea,land){
    const r=this.r,c=this.mc||(this.mc=new T.PerspectiveCamera()),R=this.ref;c.fov=cam.fov;c.aspect=cam.aspect;c.near=2;c.far=cam.far;c.updateProjectionMatrix();
    // reflected camera, with left and right swapped so that triangles keep facing the right way; the sea shader swaps back
    const S=this.ms||(this.ms=new T.Matrix4().makeScale(1,-1,1)),X=this.mx||(this.mx=new T.Matrix4().makeScale(-1,1,1));c.matrixAutoUpdate=false;c.matrixWorldAutoUpdate=false;c.matrixWorld.multiplyMatrices(S,cam.matrixWorld).multiply(X);c.matrixWorldInverse.copy(c.matrixWorld).invert();
    // clip everything under the surface with a slanted near plane
    const pl=new T.Plane(new T.Vector3(0,1,0),.05).applyMatrix4(c.matrixWorldInverse),v=new T.Vector4(pl.normal.x,pl.normal.y,pl.normal.z,pl.constant),e=c.projectionMatrix.elements,q=new T.Vector4((Math.sign(v.x)+e[8])/e[0],(Math.sign(v.y)+e[9])/e[5],-1,(1+e[10])/e[14]);v.multiplyScalar(2/v.dot(q));e[2]=v.x;e[6]=v.y;e[10]=v.z+1;e[14]=v.w;c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.position.setFromMatrixPosition(c.matrixWorld);R.scissorTest=false;R.viewport.set(0,0,R.width,R.height);r.setRenderTarget(R);r.setClearColor(0,0);r.clear();const au=r.shadowMap.autoUpdate;r.shadowMap.autoUpdate=false;sea.mesh.visible=false;c.layers.set(0);land&&land.trees(false);r.render(scene,c);land&&land.trees(true);sea.mesh.visible=true;r.shadowMap.autoUpdate=au;sea.u.tRef.value=R.texture;sea.u.res.value.set(this.w,this.h)}
  /** Ambient shadow and clouds for one view, read from the depth of what has been drawn. */
  air(cam,x,y,w,h){
    const r=this.r,set=m=>{const u=m.uniforms;u.rect.value.set(x/this.w,y/this.h,w/this.w,h/this.h);u.invP.value.copy(cam.projectionMatrixInverse);u.camW.value.copy(cam.matrixWorld);u.nf.value.set(cam.near,cam.far)};
    const kx=this.hw/this.w,ky=this.hh/this.h,q=[Math.round(x*kx),Math.round(y*ky),Math.round(w*kx),Math.round(h*ky)];set(this.mCloud);set(this.mAO);set(this.mMix);this.mMix.uniforms.hr.value.set(this.hw,this.hh);
    this.target(this.cl,...q);this.cam(cam,this.mCloud);this.target(this.ao,...q);this.quad(this.mAO);this.target(this.main,x,y,w,h);this.quad(this.mMix)}
  cam(cam,m){m.uniforms.eye=m.uniforms.eye||{value:new T.Vector3()};m.uniforms.eye.value.setFromMatrixPosition(cam.matrixWorld);this.quad(m)}
  finish(dt){for(const t of[this.main,this.cl,this.ao])t.scissorTest=false;this.main.viewport.set(0,0,this.w,this.h);this.r.setScissorTest(false);this.composer.render(dt)}
  sun(i,cam,x,y,w,h){const p=this._p||(this._p=new T.Vector3());p.setFromMatrixPosition(cam.matrixWorld).addScaledVector(SUN,5000).project(cam);const f=this._f||(this._f=new T.Vector3());cam.getWorldDirection(f);const k=f.dot(SUN),u=this.grade.uniforms['s'+i].value;if(k<.15){u.z=0;return}u.set((x+(p.x*.5+.5)*w)/this.w,(y+(p.y*.5+.5)*h)/this.h,Math.min((k-.15)*2.2,1))}
  /** Radial blur towards the direction of flight; stronger with speed and near the ground. */
  speed(i,cam,p,k,x,y,w,h){const v=this._q||(this._q=new T.Vector3()),b=this.grade.uniforms['b'+i].value,r=this.grade.uniforms['r'+i].value;r.set(x/this.w,y/this.h,(x+w)/this.w,(y+h)/this.h);if(this.q<1||k<.02){b.z=0;return}v.copy(p.vel).normalize().multiplyScalar(4000).add(cam.position).project(cam);if(v.z>1||Math.abs(v.x)>2.5||Math.abs(v.y)>2.5){b.z=0;return}b.set((x+(v.x*.5+.5)*w)/this.w,(y+(v.y*.5+.5)*h)/this.h,k,w/h*(this.h/h)*(h/this.h))}
}
