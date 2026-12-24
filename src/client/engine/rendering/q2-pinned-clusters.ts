/** Consume the friend's native Q2 implementation only for its exact reviewed GLB.
 * No substitution of geometry, collision, room authority, or dynamic node ownership.
 * A failed optimization is a lossless original-visual fallback. */
import {applyStaticClusters,harnessStaticRoom} from './q2/pc-static-clusters';
import type {Application,Entity,MeshInstance,RenderComponent,Vec3} from 'playcanvas';
import type {LoadKey} from '../assets/registry';
import type {CompiledAsset,CompiledInstance} from '../world/domain-loader';

const tavern={assetId:'uw.town.town-core.tavern-captured.01',sha:'43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b',bytes:16371592} as const;
export const originalTavernVisualPair=Object.freeze({
 textured:tavern.assetId, texturedSha:tavern.sha,
 fallback:'uw.town.town-street.original-town-walk.01.subtree-51',
 fallbackSha:'2ce5541796283db094629cb76818baff36092d575172314291cb3316a37684b5',
});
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
/** The exact historical capture includes the tavern plus a flattened copy of
 * descendants outside that hierarchy. Keep the sole authored parent, without
 * touching the container bytes or any support/collision lease. Run before Q2. */
export function retirePinnedTavernDetachedDraws(visual:Entity,asset:CompiledAsset,key:LoadKey):void{
 if(!isPinnedQ2Tavern(asset,key))return;
 const capture=visual.findByName('b-legacy-capture');
 if(!capture)return;
 const taverns=capture.children.filter(child=>child.name==='tavern');
 if(taverns.length!==1)return;
 for(const child of capture.children)if(child!==taverns[0])child.enabled=false;
 const source=taverns[0] as Entity;
 const near=source.children.filter(child=>child.name==='未写酒馆 · 近处内饰');
 const far=source.children.filter(child=>child.name==='未写酒馆 · 远处外壳');
 if(near.length!==1||far.length!==1)return;
 tavernDetail.set(source,{near:near[0] as Entity,far:far[0] as Entity,showNear:true,
  hidden:hideTavernLayer(far[0] as Entity)});
}
type HiddenTavernLayer={syncBatches:(app:Application)=>void;restore:(app:Application)=>void};
type TavernDetail={near:Entity;far:Entity;showNear:boolean;hidden:HiddenTavernLayer};
const tavernDetail=new WeakMap<Entity,TavernDetail>();
const tavernBatches=(app:Application)=>app.batcher as unknown as
 {getBatches?:(group:number)=>readonly {meshInstance?:MeshInstance}[]}|undefined;
/** Match the original 3.6 mutually exclusive authored visual layers. Do not
 * toggle entity/component activation or rebuild batch/physics ownership. */
function hideTavernLayer(layer:Entity,app?:Application):HiddenTavernLayer{
 const hidden=new Set<MeshInstance>(),groups=new Set<number>();
 for(const render of layer.findComponents('render') as RenderComponent[]){
  if(render.batchGroupId>=0)groups.add(render.batchGroupId);
  else for(const mi of render.meshInstances)if(mi.visible){hidden.add(mi);mi.visible=false;}
 }
 const hiddenBatches=new WeakSet<MeshInstance>();
 const eachBatch=(app:Application,apply:(mi:MeshInstance)=>void)=>{
  for(const group of groups)
   for(const batch of tavernBatches(app)?.getBatches?.(group)??[])if(batch.meshInstance)apply(batch.meshInstance);
 };
 const syncBatches=(app:Application)=>eachBatch(app,mi=>{if(mi.visible){hiddenBatches.add(mi);mi.visible=false;}});
 if(app)syncBatches(app);
 return {syncBatches,restore(app){
  for(const mi of hidden)mi.visible=true;
  eachBatch(app,mi=>{if(hiddenBatches.has(mi))mi.visible=true;});
 }};
}
function detailSource(root:Entity|undefined):Entity|undefined{
 if(!root)return;
 const source=root.findByName('tavern') as Entity|undefined;
 return source&&tavernDetail.has(source)?source:undefined;
}
/** After dirty static groups rebuild but before either render pass culls. */
export function syncPinnedTavernBatches(app:Application,root:Entity|undefined):void{
 const source=detailSource(root);if(source)tavernDetail.get(source)?.hidden.syncBatches(app);
}
export function updatePinnedTavernDetail(app:Application,root:Entity|undefined,eye:Vec3):void{
 const source=detailSource(root);if(!source)return;
 const detail=tavernDetail.get(source)!;
 if(![eye.x,eye.y,eye.z].every(Number.isFinite))return;
 const radius=detail.showNear?52:48;
 const showNear=source.getPosition().distanceSq(eye)<=radius*radius;
 if(showNear===detail.showNear)return;
 detail.hidden.restore(app);
 detail.hidden=hideTavernLayer(showNear?detail.far:detail.near,app);
 detail.showNear=showNear;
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
