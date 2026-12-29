/* Loads the files in assets/ and reports real progress. */
import * as T from 'three';
import {setHeights} from './terrain.js';
const FILES=[['height','height.bin.gz',590],['land','land.png',790],['grass','grass.jpg',340,1],['rock','rock.jpg',440,1],['sand','sand.jpg',270,1],['grass_n','grass_n.jpg',740],['rock_n','rock_n.jpg',750],['asphalt','asphalt.jpg',380,1],['waves','waves.jpg',195],['foam','foam.jpg',110],['trees','trees.webp',31,1],['cloud','cloud.webp',195],['smoke','smoke.webp',84]];
export async function loadAssets(onProgress){
  const total=FILES.reduce((a,f)=>a+f[2],0)*1000;let done=0;const tex={};
  const get=async f=>{const r=await fetch(new URL('../assets/'+f,import.meta.url));if(!r.ok)throw Error(f+' '+r.status);const rd=r.body.getReader(),parts=[];for(;;){const{done:d,value}=await rd.read();if(d)break;parts.push(value);done+=value.length;onProgress(Math.min(done/total,1))}return new Blob(parts)};
  await Promise.all(FILES.map(async([k,f,,srgb])=>{const b=await get(f);
    if(k==='height'){const s=b.stream().pipeThrough(new DecompressionStream('gzip'));setHeights(new Uint8Array(await new Response(s).arrayBuffer()));return}
    const flip=k==='trees';const im=await createImageBitmap(b,{imageOrientation:flip?'flipY':'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}),t=new T.Texture(im);
    t.flipY=false;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true;tex[k]=t}));
  return tex}
