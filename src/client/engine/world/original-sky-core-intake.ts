/** Source-backed original sky room. No grant, route shortcut, or new sky
 * geometry. DomainLoader owns the visual and island S; the host leases the
 * five independent original decks only while that exact owner is mounted. */
import {createOriginalSkyCorePolicy,originalSkyCorePolicyPin,verifyOriginalSkyCorePolicy} from '../physics/original-sky-core';
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalSkyChunk='original-sky-core-r1';
export const originalSkyVisual:VerifiedVisualPin={uri:'/models/world-v4/sky/original-core-r1/original-core.glb',sha256:originalSkyCorePolicyPin.visualSha256,bytes:8319756};
export const originalSkyPolicy={uri:'/models/world-v4/sky/original-core-r1/support.json',sha256:originalSkyCorePolicyPin.sha256,bytes:originalSkyCorePolicyPin.bytes};
export async function loadOriginalSkyCore(options:{signal?:AbortSignal;fetchBytes?:(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;ownsRimFoot?:Parameters<typeof createOriginalSkyCorePolicy>[1]}={}){
 const fetchBytes=options.fetchBytes??(async(uri,signal)=>{const r=await fetch(uri,{signal});if(!r.ok)throw Error('original sky policy HTTP '+r.status);return r.arrayBuffer()});
 const p=await verifyOriginalSkyCorePolicy(await fetchBytes(originalSkyPolicy.uri+'?v='+originalSkyPolicy.sha256,options.signal));
 options.signal?.throwIfAborted();
 const assetId=originalSkyChunk+'.asset',instanceId=originalSkyChunk+'.scene';
 const providers=createOriginalSkyCorePolicy(p,options.ownsRimFoot).providers('sky',originalSkyChunk).map(s=>({...s,instanceId,sourceResource:originalSkyPolicy}));
 if(providers.length!==6||!providers[0]?.walkSupport||!providers[0]?.blocksBody)throw Error('original sky S closure');
 const registry:CompiledRegistry={schemaVersion:1,domainId:'sky',chunks:[{chunkId:originalSkyChunk,domainId:'sky',bounds:{min:[-70,-70,750],max:[70,70,790]},assets:[{assetId,kind:'fixed-static',revision:originalSkyVisual.sha256,visual:{materialFamily:'original-sky-core',lods:[{level:0,uri:originalSkyVisual.uri,sha256:originalSkyVisual.sha256,byteLength:originalSkyVisual.bytes}]},collision:{uri:'source-grid://'+originalSkyChunk,supportRequired:true}}],instances:[{instanceId,assetId,domainId:'sky',chunkId:originalSkyChunk,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]}]};
 return {registry,visualDependencies:new Map([[originalSkyVisual.uri,[originalSkyVisual]]]),sourceGridSurfaces:new Map([[originalSkyChunk,providers[0]!]]),extraSurfaces:providers.slice(1)};
}
