import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Application,NullGraphicsDevice} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {readVerifiedD19Threshold,createD19ThresholdSurfaces,D19_THRESHOLD_INSTANCE,D19_THRESHOLD_DATUM,D19_THRESHOLD_VISUAL,D19_THRESHOLD_SUPPORT,D19_THRESHOLD_ASSET,D19_THRESHOLD_VARIANT,D19_THRESHOLD_REGISTRY} from '../../../src/shared/world-v4/space/d19-threshold-source';
import {readVerifiedD09Expedition,attachD19Threshold,d09ExpeditionFloor,d09ExpeditionBodyBlocked} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD09Candidate as readD09} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {createD19ThresholdStage} from '../../../src/presence/d19-threshold-stage';
import {d09NativeShipSelection} from '../../../src/client/engine/world/d09-native-ship-candidate';
import {THRESHOLD_ASSET,THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D19 exact V/BIN/S/proof source binds original near expedition ramps, not a static departure grant',async()=>{
 const [t,v,s,h]=await Promise.all([readVerifiedD19Threshold(read,true),readVerifiedD09Expedition(read),readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read)]);
 assert(t.proofVerified);assert.equal(t.visualBytes.byteLength,3478);assert.equal(t.embeddedBytes.byteLength,1296);
 assert.deepEqual(D19_THRESHOLD_ASSET,THRESHOLD_ASSET);
 const surfaces=createD19ThresholdSurfaces(t);
 assert.equal(surfaces.length,2);assert.deepEqual([surfaces[0]!.bounds.south,surfaces[1]!.bounds.north],[436.46,437.468]);
 assert(!v.threshold);const stage=createD19ThresholdStage(v,t,13),selected=stage.selected;
 assert.equal(selected.placements.length,23);assert.equal(selected.surfaces.length,v.surfaces.length+2);assert.equal(v.placements.length,22);
 assert(stage.active());const lease=stage.lease()!;
 assert.equal(lease.selectionDigest,D19_THRESHOLD_REGISTRY);assert.equal(lease.generation,13);assert.equal(lease.graph,THRESHOLD_GRAPH);assert.equal(lease.proof,THRESHOLD_PROOF);assert.notEqual(lease.visualLease,lease.supportLease);
 assert(!stage.matches({ship:'expedition',epoch:14,mountedGeneration:1,...stage.binding}));
 // Targeted source test only, not repeating the previously certified D09 walk.
 // Both actual ramp surfaces are used in the unchanged route floor/obstacle checks.
 let z=-5.932,count=0;
 for(let n=436.25;n<=437.7;n+=.025){
  const foot=d09ExpeditionFloor(selected,s,274,n,z,.22,.28);assert(typeof foot==='number','ramp support '+n);z=foot;
  assert(!d09ExpeditionBodyBlocked(selected,h,20,{east:274,north:n,height:z,radius:.28,bodyHeight:1.8}),'ramp body '+n);count++;
 }
 assert(count>55);assert(d09ExpeditionBodyBlocked(selected,h,0,{east:274,north:436.63,height:-5.85,radius:.28,bodyHeight:1.8}));
 stage.retire();assert(!stage.active());assert.equal(stage.lease(),undefined);
 assert(!stage.matches({ship:'expedition',epoch:13,mountedGeneration:1,...stage.binding}));
 const unproven=await readVerifiedD19Threshold(read);assert.throws(()=>createD19ThresholdStage(v,unproven,14),/proof/);
 console.log('D19_EXACT_BERTH_RAMP '+JSON.stringify({points:count,visual:t.visualBytes.byteLength,embedded:t.embeddedBytes.byteLength,support:t.supportBytes.byteLength,sourceProof:t.proofVerified,scope:'selected source stage; no natural departure'}));
});
test('D19 real NullGraphics GLTF mount and two exact support leases are both required, and retire together',async()=>{
 const [v,h,s,t]=await Promise.all([readVerifiedD09Expedition(read),readD09(read),readVerifiedD07ServiceRoute(read),readVerifiedD19Threshold(read)]);
 const full=d09NativeShipSelection(attachD19Threshold(v,t),h,s,()=>0,true);
 const chunk=full.registry.chunks[0]!,a=chunk.assets!.find(a=>a.assetId===D19_THRESHOLD_ASSET.assetId)!,i=chunk.instances.find(i=>i.instanceId===D19_THRESHOLD_INSTANCE)!;
 // Isolate the newly added actual root and its real sidecar; no old D09
 // mesh decode or whole-route test. The same production chunk selection
 // yielded these pins and transforms.
 const registry:CompiledRegistry={...full.registry,chunks:[{...chunk,assets:[a],instances:[i]}]};
 const canvas={id:'d19-threshold-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return{width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),containers=new ContainerRegistry(app,0);
 const support=new SupportIndex(),loader=new DomainLoader({app,containers,support,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([chunk.chunkId])});
 const oldFetch=globalThis.fetch,previous=Object.fromEntries(['document','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperty(globalThis,'document',{configurable:true,value:{baseURI:'http://fixture.invalid/'}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('http://fixture.invalid/')});
 const fetched:string[]=[];
 try{
  globalThis.fetch=async input=>{
   const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,'http://fixture.invalid/');fetched.push(url.pathname);
   const path=url.pathname.startsWith('/__uw4/native-d07-source/')?url.pathname.slice('/__uw4/native-d07-source/'.length):url.pathname;
   return new Response(Uint8Array.from(await readFile(path.startsWith('/models/')?'public'+path:path)));
  };
  loader.indexVerifiedSelection({registry,visualDependencies:new Map([[D19_THRESHOLD_VISUAL.uri,[D19_THRESHOLD_VISUAL]]])});
  assert.equal(loader.readD19ThresholdMount(chunk.chunkId),undefined);
  const mounted=await loader.mountChunk(chunk.chunkId);assert.equal(mounted.state,'mounted',JSON.stringify(mounted));
  assert(loader.readD19ThresholdMount(chunk.chunkId));assert.equal(support.diagnostics.analyticSurfaces,2);
  const root=loader.getSlot(chunk.chunkId)?.mounted?.roots.find(r=>r.name===D19_THRESHOLD_INSTANCE);assert(root?.enabled);
  assert(root.findComponents('render').length>0,'actual original GLTF mesh');
  const foot=support.query({east:274,north:436.7,heightH:-5.8,maxDrop:.4,domainId:'weiyang-hub'});assert(foot&&foot.topH>-5.932&&foot.topH<-5.85);
  assert(fetched.includes(D19_THRESHOLD_VISUAL.uri));assert(fetched.includes('/__uw4/native-d07-source/'+D19_THRESHOLD_SUPPORT.path));
  loader.unmountChunk(chunk.chunkId);assert.equal(loader.readD19ThresholdMount(chunk.chunkId),undefined);assert.equal(support.diagnostics.analyticSurfaces,0);
  assert.equal(containers.residencyDiagnostics.liveInstances,0);
  console.log('D19_REAL_NULLGRAPHICS_VS '+JSON.stringify({roots:1,surfaces:2,visual:D19_THRESHOLD_VISUAL.sha256,support:D19_THRESHOLD_SUPPORT.sha256,scope:'actual engine decode and S registration; not real PC GPU presentation or departure'}));
 }finally{loader.unmountChunk(chunk.chunkId);containers.clear();globalThis.fetch=oldFetch;for(const [k,x] of Object.entries(previous))if(x)Object.defineProperty(globalThis,k,x);else Reflect.deleteProperty(globalThis,k);app.destroy();}
});
