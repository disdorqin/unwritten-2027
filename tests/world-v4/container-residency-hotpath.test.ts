import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Entity,type Asset,type Application} from 'playcanvas';
import {ContainerRegistry,loadKeyOf,LoadCancelledError,type LoadKey,type LoadedContainer} from '../../src/client/engine/assets/registry';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';

test('actual C94 manifest logical container/instance accounting matches full scans and clears all leases',async()=>{
 const r=JSON.parse(readFileSync('public/models/world-v4/underground/runtime/c-full-closed-r2.registry.json','utf8')) as CompiledRegistry;
 assert.equal(r.chunks.length,94);
 const keys=new Map<string,LoadKey>();
 for(const c of r.chunks)for(const i of c.instances){
  const a=r.sharedAssets![i.assetId]!,v=a.visual.lods.find(l=>l.level===0)!;
  assert.ok(v.sha256&&v.byteLength);
  keys.set(i.assetId,{assetId:i.assetId,revision:a.revision,level:0,uri:v.uri,contentHash:v.sha256,byteLength:v.byteLength});
 }
 let asset:Asset|undefined,removed=0;
 const app={assets:{add:(a:Asset)=>{asset=a},load:()=>{},remove:()=>{removed++}}} as unknown as Application;
 const reg=new ContainerRegistry(app,12,64*1024*1024);
 const byKey=new Map<string,LoadedContainer>(),placements:Array<{key:LoadKey;entry:LoadedContainer;entity:Entity}>=[];
 async function load(key:LoadKey){
  const id=loadKeyOf(key),old=byKey.get(id);if(old)return old;
  const pending=reg.load(key);
  Object.defineProperty(asset!,'resource',{value:{instantiateRenderEntity:({name}:{name:string})=>new Entity(name)},configurable:true});
  asset!.unload=()=>{};asset!.fire('load');
  const entry=await pending;byKey.set(id,entry);return entry;
 }
 for(const c of r.chunks)for(const i of c.instances){
  const key=keys.get(i.assetId)!,entry=await load(key);
  assert.equal(reg.acquire(key),true);
  placements.push({key,entry,entity:entry.instantiate(i.instanceId)});
 }
 assert.equal(placements.length,3533);
 const unknown={assetId:'unknown-size',uri:'/unknown-size.glb'};
 const unknownEntry=await load(unknown);
 assert.equal(reg.acquire(unknown),true);
 const view=reg as unknown as {loaded:ReadonlyMap<string,LoadedContainer>;pending:ReadonlyMap<string,unknown>;leases:ReadonlyMap<string,number>;instances:ReadonlyMap<string,ReadonlySet<Entity>>};
 const scan=()=>{
  let leasedContainers=0,leaseReferences=0,liveInstances=0,encodedResourceBytes=0,unknownSizeContainers=0;
  for(const n of view.leases.values()){if(n>0)leasedContainers++;leaseReferences+=n}
  for(const set of view.instances.values())liveInstances+=set.size;
  for(const entry of view.loaded.values()){encodedResourceBytes+=entry.byteLength??0;if(entry.byteLength===undefined)unknownSizeContainers++}
  return {loadedContainers:view.loaded.size,pendingLoads:view.pending.size,leasedContainers,leaseReferences,liveInstances,encodedResourceBytes,unknownSizeContainers};
 };
 const check=()=>assert.deepEqual(reg.residencyDiagnostics,scan());
 check();
 const initial=reg.residencyDiagnostics;
 assert.equal(initial.leaseReferences,3534);assert.equal(initial.liveInstances,3533);assert.equal(initial.unknownSizeContainers,1);
 const times=(fn:()=>number,n:number)=>{let sum=0;const start=performance.now();for(let i=0;i<n;i++)sum+=fn();return {ms:performance.now()-start,sum}};
 const oldMs:number[]=[],newMs:number[]=[];
 for(let j=0;j<3;j++){const a=times(()=>scan().leaseReferences,2000),b=times(()=>reg.residencyDiagnostics.leaseReferences,2000);assert.equal(a.sum,b.sum);oldMs.push(a.ms);newMs.push(b.ms)}
 console.log('C_CONTAINER_HOTPATH '+JSON.stringify({assets:keys.size,placements:placements.length,initial,iterations:2000,oldMs,newMs}));
 // An additional physical alias never creates a second entry or changes byte ownership.
 const p=placements[0]!,alias={...p.key,assetId:'physical-alias',revision:'another',level:2};
 assert.equal(await reg.load(alias),p.entry);assert.equal(reg.acquire(alias),true);check();
 assert.equal(reg.release(alias),true);check();
 for(let i=placements.length-1;i>=0;i--){
  const {key,entry,entity}=placements[i];
  reg.disposeInstance(entry,entity);assert.equal(reg.release(key),true);
  if(i%32===0)check();
 }
 reg.resetDiagnostics();check();
 assert.equal(reg.residencyDiagnostics.liveInstances,0);assert.equal(reg.residencyDiagnostics.leaseReferences,1);
 assert.equal(reg.release(unknown),true);check();
 assert.equal(reg.unload(unknown),true);
 assert.throws(()=>unknownEntry.instantiate('stale'),LoadCancelledError);
 await assert.rejects(reg.load({assetId:'bad',uri:'/bad.glb',byteLength:-1}),/invalid encoded resource bytes/);
 reg.clear();check();
 assert.deepEqual(reg.residencyDiagnostics,{loadedContainers:0,pendingLoads:0,leasedContainers:0,leaseReferences:0,liveInstances:0,encodedResourceBytes:0,unknownSizeContainers:0});
 assert.equal(removed,byKey.size);
});
