import {ADDRESS_REPEAT,FILTER_NEAREST,FILTER_NEAREST_MIPMAP_LINEAR,Texture,type Asset} from 'playcanvas';
import type {VerifiedVisualPin} from './verified-texture-pool';

const grainHash='df256785b02f0eb856c5c19b4cbcfedca81b4554ab0be10811fc95bb2e550ea8';
const tilePath=/^(\/models\/world-v4\/legacy\/original-front-ridge-(?:r1|connector-r2)\/)d-r30-ridge-\d+-\d+-[a-f0-9]{16}\.glb$/;

/** Optional original-grain minification experiment. Leave the original
 * nearest magnification, repeat period, PNG, UVs, tint and mesh untouched. */
export function minifyVerifiedFrontRidgeGrain(raw:unknown,
  key:{uri:string;contentHash?:string;byteLength?:number;verifiedPins?:readonly VerifiedVisualPin[]},
  decodedHashes:ReadonlyMap<string,string>){
  const root=tilePath.exec(key.uri)?.[1];
  if(!root||!key.contentHash||!key.byteLength||!key.verifiedPins?.some(p=>
    p.uri===key.uri&&p.sha256===key.contentHash&&p.bytes===key.byteLength)||
    !key.verifiedPins.some(p=>p.uri===root+'grain.png'&&p.sha256===grainHash&&p.bytes===2912))return false;
  const textures=(raw as {textures?:Asset[]}).textures;
  // A different resource or renderer sampler should retain its own design.
  if(textures?.length!==1)return false;
  const a=textures[0]!,t=a.resource;
  const url=a.file&&'url' in a.file&&typeof a.file.url==='string'?a.file.url:'';
  if(decodedHashes.get(url)!==grainHash||!(t instanceof Texture)||t.width!==32||t.height!==32||
     t.minFilter!==FILTER_NEAREST||t.magFilter!==FILTER_NEAREST||t.addressU!==ADDRESS_REPEAT||t.addressV!==ADDRESS_REPEAT)return false;
  t.mipmaps=true;
  t.minFilter=FILTER_NEAREST_MIPMAP_LINEAR;
  return true;
}
