import type {CompiledRegistry} from './domain-loader';
import {verifyOriginalFirstShaftManifest,originalFirstShaftManifestPin} from './original-first-shaft';
import {verifyOriginalFirstShaftSupport,originalFirstShaftSupportPin,originalFirstBedSurface} from '../physics/original-first-shaft';
import {originalFirstWinch} from './original-first-winch-intake';
import {firstFallPoolOwner} from './first-fall-landing';

export const originalFirstBedChunk='original-first-fall-bed-r1';
/** Original underwater bed V/S only: not the surface of the water, a winch action or a travel grant. */
export async function loadOriginalFirstBed(signal:AbortSignal,get=async(uri:string,signal:AbortSignal)=>{
 const response=await fetch(uri,{signal});if(!response.ok)throw Error('first bed HTTP '+response.status);return response.arrayBuffer();
}){
 const read=(p:{uri:string;sha256:string})=>get(p.uri+'?v='+p.sha256,signal);
 const [manifest,support]=await Promise.all([read(originalFirstShaftManifestPin).then(verifyOriginalFirstShaftManifest),read(originalFirstShaftSupportPin).then(verifyOriginalFirstShaftSupport)]);
 signal.throwIfAborted();
 const chunkId=originalFirstBedChunk,domainId='underground/mine',assetId=chunkId+'.asset',instanceId=chunkId+'.scene';
 const visual=manifest.assets.find(a=>a.id==='pool-rail-wreck')!;
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId,domainId,bounds:visual.bounds,assets:[{assetId,kind:'fixed-static',revision:visual.sha256,visual:{materialFamily:'original-first-well',lods:[{level:0,uri:visual.uri,sha256:visual.sha256,byteLength:visual.bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],instances:[{instanceId,assetId,chunkId,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]}]};
 if(firstFallPoolOwner(registry)!==chunkId)throw Error('unrecognized original bed owner');
 const bed={...originalFirstBedSurface(support,chunkId),instanceId,sourceResource:originalFirstShaftSupportPin};
 return {prepareWinch:()=>originalFirstWinch(manifest,support),registry,visualDependencies:new Map([[visual.uri,[visual]]]),sourceGridSurfaces:new Map([[chunkId,bed]])};
}
