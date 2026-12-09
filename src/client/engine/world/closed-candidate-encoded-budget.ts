/** Preflight only for one closed diagnostic batch in the mixed legacy host.
 * The existing loader owns every V/S lease. This is not a global VRAM limit:
 * the legacy selection does not yet declare all encoded resource sizes. */
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export function closedBatchEncodedBytes(registry:CompiledRegistry,chunks:readonly CompiledChunk[],dependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>,visualLimit:number,supportLimit:number){
 const visual=new Map<string,VerifiedVisualPin>(),support=new Map<string,{sha256:string;bytes:number}>();
 const add=(map:Map<string,{sha256:string;bytes:number}>,uri:string,sha256:string|undefined,bytes:number|undefined)=>{
  if(!sha256||!Number.isSafeInteger(bytes)||bytes!<=0)throw Error('unknown candidate encoded resource '+uri);
  const old=map.get(uri);if(old&&(old.sha256!==sha256||old.bytes!==bytes))throw Error('candidate encoded resource conflict '+uri);
  map.set(uri,{sha256,bytes:bytes!});
 };
 for(const c of chunks)for(const i of c.instances){
  const a=registry.sharedAssets?.[i.assetId];if(!a)throw Error('unknown candidate asset '+i.assetId);
  const lod=a.visual.lods.find(l=>l.level===0);if(!lod)throw Error('missing near candidate visual');
  const pins=dependencies.get(lod.uri);
  if(!pins||!pins.some(p=>p.uri===lod.uri&&p.sha256===lod.sha256&&p.bytes===lod.byteLength))throw Error('missing candidate dependency closure '+lod.uri);
  for(const p of pins){add(visual,p.uri,p.sha256,p.bytes);}
  add(support,a.collision.uri,a.collision.sha256,a.collision.byteLength);
 }
 const sum=(values:Iterable<{bytes:number}>)=>[...values].reduce((n,p)=>n+p.bytes,0);
 const visualBytes=sum(visual.values()),supportBytes=sum(support.values());
 const imageBytes=sum([...visual].filter(([uri])=>uri.endsWith('.png')).map(([,p])=>p));
 if(!Number.isSafeInteger(visualLimit)||!Number.isSafeInteger(supportLimit)||visualLimit<0||supportLimit<0||visualBytes>visualLimit||supportBytes>supportLimit)throw Error('closed candidate encoded batch budget exceeded');
 return {visualBytes,supportBytes,imageBytes,visualResources:visual.size,supportResources:support.size,visualLimit,supportLimit};
}
