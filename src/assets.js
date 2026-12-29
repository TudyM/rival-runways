/* Loads the files in assets/ and reports real progress. */
import * as T from 'three';
import {setHeights} from './terrain.js';
const FILES=[['height','height.bin.gz',1984],['land','land.png',803],['noise','noise3d.bin',524],['macro','grass.jpg',310,1],['grass','photo/grass.jpg',480,1],['grass_n','photo/grass_n.jpg',482],['cliff','photo/cliff.jpg',338,1],['cliff_n','photo/cliff_n.jpg',310],['rocks','photo/rocks.jpg',221,1],['rocks_n','photo/rocks_n.jpg',395],['sand','photo/sand.jpg',239,1],['asphalt','asphalt.jpg',379,1],['waves','waves.jpg',196],['foam','foam.jpg',110],['trees','trees.webp',123,1],['trees_n','trees_n.jpg',324],['cloud','cloud.webp',149],['smoke','smoke.webp',64]];
export async function loadAssets(onProgress){
  const total=FILES.reduce((a,f)=>a+f[2],0)*1000;let done=0;const tex={};
  const get=async f=>{const r=await fetch(new URL('../assets/'+f,import.meta.url));if(!r.ok)throw Error(f+' '+r.status);const rd=r.body.getReader(),parts=[];for(;;){const{done:d,value}=await rd.read();if(d)break;parts.push(value);done+=value.length;onProgress(Math.min(done/total,1))}return new Blob(parts)};
  await Promise.all(FILES.map(async([k,f,,srgb])=>{const b=await get(f);
    if(k==='height'){const s=b.stream().pipeThrough(new DecompressionStream('gzip'));setHeights(new Uint8Array(await new Response(s).arrayBuffer()));return}
    if(k==='noise'){const t=new T.Data3DTexture(new Uint8Array(await b.arrayBuffer()),64,64,64);t.format=T.RGFormat;t.minFilter=t.magFilter=T.LinearFilter;t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;t.unpackAlignment=1;t.needsUpdate=true;tex[k]=t;return}
    const flip=k.startsWith('trees');const im=await createImageBitmap(b,{imageOrientation:flip?'flipY':'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}),t=new T.Texture(im);
    t.flipY=false;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true;tex[k]=t}));
  return tex}
