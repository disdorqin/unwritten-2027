/** Fixed C r2 world-space S and original V. Old viewer's mirror island and
 * ice forecourt are part of town authority, not independent Presence rooms.
 * Select exactly once before indexing; the captured old mirror rows are not
 * mounted alongside these corrected frames. No portal or activity grant. */
import island from '../../../../assets-source/world-v4/legacy/runtime/c-mirror-lake-frame-r2.review.json';
import puzzle from '../../../shared/original-ice-palace-puzzle-pin.json';
import palace from '../../../../assets-source/world-v4/legacy/runtime/c-ice-palace-frame-r2.review.json';
import type {CompiledRegistry,CompiledChunk,CompiledAsset} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
const prefix='/models/world-v4/legacy/original-mirror-town-r2/';
const rows=[
 {id:island.chunk.assets[0]!.assetId,sha:island.vHash,s:island.sidecarSha256,vBytes:22004,sBytes:17111,uri:island.sidecarUri},
 ...palace.rows.map((a,i)=>({id:a.assetId,sha:a.vHash,s:a.sidecarSha256,vBytes:[27232,9260][i]!,sBytes:[5531,4726][i]!,uri:a.sidecarUri}))
];
export function selectOriginalMirrorTown(registry:CompiledRegistry,nativePuzzle=false){
 const assets=registry.sharedAssets;if(!assets||!registry.sharedAssetDigests)throw Error('missing original legacy assets');
 const originals=[island.chunk,palace.chunk],ids=new Set(originals.map(c=>c.chunkId));
 const selected=registry.chunks.filter(c=>ids.has(c.chunkId));
 if(selected.length!==2||new Set(selected.map(c=>c.chunkId)).size!==2||selected.some(c=>c.domainId!=='mirror-lake')||registry.chunks.some(c=>!ids.has(c.chunkId)&&c.instances.some(i=>rows.some(r=>r.id===i.assetId))))throw Error('mirror legacy owner mismatch');
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 const sharedAssets={...assets},digests={...registry.sharedAssetDigests};
 for(const row of rows){
  const old=assets[row.id],c=originals.flatMap(c=>c.assets).find(a=>a.assetId===row.id);
  if(!old||!c||old.visual.lods.length!==1||old.visual.lods[0]?.sha256!==row.sha||old.visual.lods[0]?.byteLength!==row.vBytes||old.visual.lods[0]?.uri!==c.visual.lods[0]?.uri)throw Error('mirror original V mismatch '+row.id);
  const dynamic=nativePuzzle&&row.id==='uw.mirror-lake.ice-palace.forecourt.01',v=dynamic?puzzle.visual.uri:prefix+row.id+'.glb',vSha=dynamic?puzzle.visual.sha256:row.sha,vBytes=dynamic?puzzle.visual.bytes:row.vBytes,s=prefix+row.uri.split('/').at(-1);
  const def={...c,...(dynamic?{revision:vSha}:{}),visual:{...c.visual,lods:[{level:0,uri:v,sha256:vSha,byteLength:vBytes}]},collision:{uri:s,sha256:row.s,byteLength:row.sBytes,supportRequired:true}} as unknown as CompiledAsset;
  sharedAssets[row.id]=def;delete digests[row.id]; // old digest must never certify new S.
  visualDependencies.set(v,[{uri:v,sha256:vSha,bytes:vBytes,kind:'V'}]);
 }
 const chunks=registry.chunks.map(old=>{
  if(!ids.has(old.chunkId))return old;
  const c=originals.find(c=>c.chunkId===old.chunkId)!;
  if(old.instances.length!==c.instances.length||new Set(old.instances.map(i=>i.instanceId)).size!==c.instances.length||c.instances.some(i=>!old.instances.some(o=>o.instanceId===i.instanceId&&o.assetId===i.assetId&&o.domainId==='mirror-lake'&&o.chunkId===old.chunkId)))throw Error('mirror owner instance mismatch');
  return {chunkId:c.chunkId,domainId:'town',bounds:c.bounds,assetIds:c.assets.map(a=>a.assetId),instances:c.instances.map(i=>({...i,domainId:'town'}))} as unknown as CompiledChunk;
 });
 return {registry:{...registry,chunks,sharedAssets,sharedAssetDigests:digests},visualDependencies};
}
