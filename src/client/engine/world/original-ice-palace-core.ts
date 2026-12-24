/** Restore one missing original town landmark. Old original forecourt and
 * slide chunks are not touched or repeated. Exact V/S from 3.6 builder. */
import pin from '../../../shared/original-ice-palace-core-pin.json';
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalIcePalaceCoreChunk=pin.chunkId;
export function appendOriginalIcePalaceCore(registry:CompiledRegistry,dynamic=false){
 if(registry.chunks.some(c=>c.chunkId===pin.chunkId||c.instances.some(i=>i.assetId===pin.assetId)))throw Error('duplicate original ice palace core');
 const v=pin.visual,s=dynamic?pin.dynamicSupport:pin.support;
 const chunk:CompiledChunk={chunkId:pin.chunkId,domainId:'town',bounds:{min:[...pin.bounds.min] as [number,number,number],max:[...pin.bounds.max] as [number,number,number]},
  assets:[{assetId:pin.assetId,kind:'fixed-static',revision:v.sha256,visual:{materialFamily:'original-ice-palace',lods:[{level:0,uri:v.uri,sha256:v.sha256,byteLength:v.bytes}]},collision:{uri:s.uri,sha256:s.sha256,byteLength:s.bytes,supportRequired:true}}],
  instances:[{instanceId:pin.instanceId,assetId:pin.assetId,domainId:'town',chunkId:pin.chunkId,transform:{position:[...pin.origin] as [number,number,number],rotation:[0,0,0,1],scale:[1,1,1]}}]};
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>([[v.uri,[{...v,kind:'V'}]]]);
 return {registry:{...registry,chunks:[...registry.chunks,chunk]},visualDependencies};
}
