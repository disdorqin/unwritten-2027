import type {CompiledRegistry} from './domain-loader';
import {decodeUpperWorkshopSurface,upperWorkshopPin} from '../physics/original-upper-workshop';

export const upperPartsId='original-upper-workshop-r1.parts';
const partsV={uri:'/models/world-v4/legacy/original-upper-workshop-r1/repair-parts.glb',bytes:9540,sha256:'a23baa85330f93c848f70e2788f09ba8735160ad459c709ef537864c0d1863ba',kind:'V'};
const staticV={uri:'/models/world-v4/legacy/original-upper-workshop-r1/static.glb',bytes:27632,sha256:'574c25e800535650e85749f5efadd91fc60cff08f1896f2b49435ced6c6d4a81',kind:'V'};
// This is the building's sole static owner, not an action or an assertion that a line is open.
export async function loadOriginalUpperWorkshop(signal:AbortSignal,get=async(uri:string,signal:AbortSignal)=>{
 const r=await fetch(uri,{signal});if(!r.ok)throw Error('upper workshop HTTP '+r.status);return r.arrayBuffer();
}){
 signal.throwIfAborted();
 const s=await decodeUpperWorkshopSurface(await get(upperWorkshopPin.uri+'?v='+upperWorkshopPin.sha256,signal));signal.throwIfAborted();
 const id=s.id,domainId='summit',assetId=id+'.static',instanceId=id+'.room';
 // Rounded outwards from the emitted 238-instance GLB. A streamed AABB is never a floor.
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId:id,domainId,bounds:{min:[274,691,346],max:[290,705,354]},
  assets:[{assetId,kind:'fixed-static',revision:staticV.sha256,visual:{materialFamily:'original-upper-workshop',lods:[{level:0,...staticV,byteLength:staticV.bytes}]},collision:{uri:'source-grid://'+id,supportRequired:true}}],
  instances:[{instanceId,assetId,chunkId:id,domainId,transform:{position:[279,698,347],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2],scale:[1,1,1]}}]}]};
 const c=registry.chunks[0]!;
 c.assets!.push({assetId:upperPartsId,kind:'dynamic-interactive',revision:partsV.sha256,visual:{materialFamily:'original-upper-repair',lods:[{level:0,...partsV,byteLength:partsV.bytes}]},collision:{uri:'',supportRequired:false}});
 c.instances.push({...c.instances[0]!,instanceId:upperPartsId,assetId:upperPartsId});
 return {registry,sourceGridSurfaces:new Map([[id,{...s,instanceId}]]),visualDependencies:new Map([[staticV.uri,[staticV]],[partsV.uri,[partsV]]])};
}
