import type {CompiledRegistry} from './domain-loader';
import type {Vec3} from '../../../shared/world-v4/schema';
export const winchAnchorId='underground.firstShaft.winch';
/** Initial admitted manifest only. Diagnostic resources and unpinned
 * geometry never create the interaction. The host resolves the actual
 * mounted semantic root transform at the supplied anchor. */
export function firstShaftWinchAnchors(registry:CompiledRegistry){
 const entries:{chunkId:string;instanceId:string;position:Vec3}[]=[];
 for(const chunk of registry.chunks){
  if(chunk.domainId!=='west')continue;
  for(const instance of chunk.instances){
   const a=registry.sharedAssets?.[instance.assetId]??chunk.assets?.find(a=>a.assetId===instance.assetId);
   if(!a?.visual.lods.some(l=>l.level===0&&/^[a-f0-9]{64}$/.test(l.sha256??''))||!(/^[a-f0-9]{64}$/.test(a.collision.sha256??'')))continue;
   for(const anchor of a.anchors??[])if(anchor.id===winchAnchorId&&anchor.position.every(Number.isFinite))
     entries.push({chunkId:chunk.chunkId,instanceId:instance.instanceId,position:[...anchor.position]});
  }
 }
 return entries;
}
