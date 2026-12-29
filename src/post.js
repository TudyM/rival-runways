/* Renderer, HDR post-processing and picture quality. */
import * as T from 'three';
import {EffectComposer} from '../lib/three/postprocessing/EffectComposer.js';
import {Pass} from '../lib/three/postprocessing/Pass.js';
import {UnrealBloomPass} from '../lib/three/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from '../lib/three/postprocessing/ShaderPass.js';
import {OutputPass} from '../lib/three/postprocessing/OutputPass.js';
import {A} from './atmos.js';
class Views extends Pass{constructor(draw){super();this.draw=draw;this.needsSwap=false}render(r,w,read){r.setRenderTarget(read);r.setScissorTest(false);r.setClearColor(0,1);r.clear();this.draw(r,read);r.setScissorTest(false)}}
export function makeRenderer(canvas,quality){
  const r=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',stencil:false});
  r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=A.exposure;r.autoClear=false;return r}
export function makeComposer(r,quality,draw){
  const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:[0,2,4,4][quality]}),c=new EffectComposer(r,rt);c.addPass(new Views(draw));
  if(quality>0)c.addPass(new UnrealBloomPass(new T.Vector2(4,4),.22,.55,1.05));c.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 u;uniform sampler2D tDiffuse;void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,1.24),0.);c=mix(c,c*c/(l+.0001)*.9+c*.1,.10);gl_FragColor=vec4(c,1.);}'}));
  c.addPass(new OutputPass());return c}
