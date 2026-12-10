import {loadCandidateRegistry} from './candidate-registry';
import type {CompiledRegistry} from './domain-loader';
import {originalTourPackagePins,originalTourRoutePin,originalTourTrackChunk,originalTourStationChunk,originalTourStationAsset,originalTourTrackAsset,originalTourClockSource} from '../../../shared/world-v4/original-tour-package';

const envelope=originalTourPackagePins[0];
type Get=(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
const fetchBytes:Get=async(uri,signal)=>{const r=await fetch(uri,{signal});if(!r.ok)throw Error('original rail HTTP '+r.status);return r.arrayBuffer();};
export async function loadOriginalTourSelection(signal?:AbortSignal,get=fetchBytes){
 const {registry,envelope:e}=await loadCandidateRegistry({envelopeUri:envelope.uri,envelopeSha256:envelope.sha256,selectionId:'f1-original-tour-r1'},{signal,fetchBytes:get});
 if(e.counts.chunks!==2||e.counts.instances!==2||e.counts.assets!==2||e.counts.resources!==4||e.domains.join()!=='town'||e.chunkIds.join()!==[originalTourTrackChunk,originalTourStationChunk].join())throw Error('original tour ownership');
 for(const p of e.resources){if(!originalTourPackagePins.some(q=>p.uri===q.uri&&p.sha256===q.sha256&&p.bytes===q.bytes))throw Error('original tour closure');}
 const raw=await get(originalTourRoutePin.uri+'?v='+originalTourRoutePin.sha256,signal);
 signal?.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
 if(raw.byteLength!==originalTourRoutePin.bytes||hash!==originalTourRoutePin.sha256)throw Error('original rail clock source mismatch');
 return {registry,visualDependencies:new Map(e.resources.filter(p=>p.kind==='V').map(p=>[p.uri,[p]])),...originalTourClockSource(new Uint8Array(raw))};
}
/** Must run before indexing either registry. Replace the single misplaced station,
 * never add a second instance or delete unrelated landmarks. */
export function retireMisplacedTourStation(root:CompiledRegistry,replacement:CompiledRegistry):CompiledRegistry{
 const old=root.chunks.flatMap(c=>c.instances.filter(i=>i.assetId===originalTourStationAsset));
 const next=replacement.chunks.flatMap(c=>c.instances.filter(i=>i.assetId===originalTourStationAsset));
 if(old.length!==1||next.length!==1||old[0].instanceId!==next[0].instanceId||old[0].chunkId!=='town-landmark'||next[0].chunkId!==originalTourStationChunk||old[0].transform.position[0]>=0||next[0].transform.position[0]<460||root.chunks.some(c=>c.instances.some(i=>i.assetId===originalTourTrackAsset)))throw Error('unexpected old station owner');
 const sharedAssets={...root.sharedAssets},sharedAssetDigests={...root.sharedAssetDigests};
 delete sharedAssets[originalTourStationAsset];delete sharedAssetDigests[originalTourStationAsset];
 return {...root,sharedAssets,sharedAssetDigests,chunks:root.chunks.map(c=>c.chunkId!==old[0].chunkId?c:{...c,assetIds:c.assetIds?.filter(id=>id!==originalTourStationAsset),assets:c.assets?.filter(a=>a.assetId!==originalTourStationAsset),instances:c.instances.filter(i=>i.instanceId!==old[0].instanceId)})};
}
