/** Consume the friend's native Q2 implementation only for its exact reviewed GLB.
 * No substitution of geometry, collision, room authority, or dynamic node ownership.
 * A failed optimization is a lossless original-visual fallback. */
import {applyStaticClusters,harnessStaticRoom} from './q2/pc-static-clusters';
import type {Application,Entity} from 'playcanvas';
import type {LoadKey} from '../assets/registry';
import type {CompiledAsset,CompiledInstance} from '../world/domain-loader';

const tavern={assetId:'uw.town.town-core.tavern-captured.01',sha:'43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b',bytes:16371592} as const;
export function isPinnedQ2Tavern(asset:CompiledAsset,key:LoadKey):boolean{
 return asset.assetId===tavern.assetId&&asset.kind==='fixed-static'&&!asset.stateBinding&&!asset.anchors?.length
  &&key.level===0&&key.contentHash===tavern.sha&&key.byteLength===tavern.bytes;
}
export function withPinnedQ2Verification(asset:CompiledAsset,key:LoadKey,uri:string):LoadKey{
 if(!isPinnedQ2Tavern(asset,key)||key.verifiedPins)return key;
 // The reviewed GLB embeds all its images; a load-local pin forces byte verification.
 if(!/^\/models\/[a-zA-Z0-9_./-]+$/.test(uri)&&uri!=='/vertical-slice/runtime/Scene_tavern-local.glb')return key;
 return {...key,verifiedPins:[{uri,sha256:tavern.sha,bytes:tavern.bytes,kind:'V'}]};
}
export interface PinnedQ2Lease {
 member:string;
 stats:ReturnType<typeof applyStaticClusters>['stats'];
 ms:number;
 release:()=>void;
}
export function bindPinnedQ2Clusters(app:Application,root:Entity,asset:CompiledAsset,inst:CompiledInstance,key:LoadKey):PinnedQ2Lease|undefined{
 if(!isPinnedQ2Tavern(asset,key)||!key.verifiedPins?.some(p=>p.sha256===tavern.sha&&p.bytes===tavern.bytes)
   ||inst.stateBinding||inst.roomId||inst.layerId||!root.enabled||!root.parent)return;
 const t=performance.now();
 const lease=applyStaticClusters(app,root,{classify:c=>harnessStaticRoom('tavern',c),cellSize:32,maxBatchVertices:32768});
 return {member:inst.instanceId,stats:lease.stats,ms:performance.now()-t,release:lease.dispose};
}
