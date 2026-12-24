import {test} from 'node:test';
import {Entity} from 'playcanvas';
import {VerifiedTexturePool} from '../../../src/client/engine/assets/verified-texture-pool';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {d09MobileAOPin,d09OriginalAOPin,d09MobileImagePin} from '../../../src/shared/world-v4/space/d09-mobile-visual';
import {d09MobileAtomicMountLimit,d07ServiceAOPins} from '../../../src/client/engine/assets/d07-service-ao';
import {clipD09MobileRetreat} from '../../../src/client/engine/network/native-weiyang-motion';
import {readVerifiedD09Expedition,d09ExpeditionFloor,d09ExpeditionBodyBlocked,d09ExpeditionSillContact} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D09 mobile visual derivative has independent bytes/pin and exact source-only selection',async()=>{
 const [original,small]=await Promise.all([readFile('public'+d09OriginalAOPin.uri),readFile('public'+d09MobileAOPin.uri)]);
 assert.equal(original.length,d09OriginalAOPin.bytes);assert.equal(sha(original),d09OriginalAOPin.sha256);
 assert.equal(small.length,d09MobileAOPin.bytes);assert.equal(sha(small),d09MobileAOPin.sha256);
 assert.deepEqual([original.readUInt32BE(16),original.readUInt32BE(20)],[4096,4096]);
 assert.deepEqual([small.readUInt32BE(16),small.readUInt32BE(20)],[1024,1024]);
 assert.equal(d09MobileImagePin(d09OriginalAOPin,false),d09OriginalAOPin);
 assert.equal(d09MobileImagePin(d09OriginalAOPin,true),d09MobileAOPin);
 const drift={...d09OriginalAOPin,bytes:d09OriginalAOPin.bytes+1};assert.equal(d09MobileImagePin(drift,true),drift);
 const cockpit=d07ServiceAOPins.find(p=>p.uri.endsWith('/cockpit-body.glb'))!;
 const exact=[cockpit,d09OriginalAOPin];
 assert.equal(d09MobileAtomicMountLimit('d09-expedition:cockpit',exact,false),128*1024*1024);
 assert.equal(d09MobileAtomicMountLimit('d09-expedition:cockpit',exact,true),96*1024*1024);
 assert.equal(d09MobileAtomicMountLimit('d07-service:cockpit',exact,true),96*1024*1024);
 assert.equal(d09MobileAtomicMountLimit('town:other',exact,true),80*1024*1024);
});
test('D09 mobile exact S preparation is serial and yields repeatedly without changing floor/body/hatch/sill',async()=>{
 let active=0,peak=0,yields=0;
 const mobile=await readVerifiedD09Expedition(async n=>{
  active++;peak=Math.max(peak,active);try{return await read(n);}finally{active--;}
 },{yieldControl:async()=>{yields++;}});
 const [pc,s,h]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read)]);
 assert.equal(peak,1);assert(yields>100);
 assert.deepEqual(mobile.placements,pc.placements);assert.deepEqual(mobile.meshPins,pc.meshPins);
 assert.equal(mobile.obstacles.length,pc.obstacles.length);assert.equal(mobile.sillFaces.length,pc.sillFaces.length);
 const points=[{e:260.4,n:422,z:-6},{e:274,n:430,z:-6},{e:274,n:436.63,z:-5.92},{e:274,n:447.43995904922485,z:-5.858},{e:274.92,n:448.53,z:-5.9}];
 for(const {e,n,z} of points){
  assert.equal(d09ExpeditionFloor(mobile,s,e,n,z,.22,.28),d09ExpeditionFloor(pc,s,e,n,z,.22,.28));
  for(const step of [0,20]){
   const body={east:e,north:n,height:z,radius:.28,bodyHeight:1.8};
   assert.equal(d09ExpeditionBodyBlocked(mobile,h,step,body),d09ExpeditionBodyBlocked(pc,h,step,body));
  }
 }
 assert.equal(d09ExpeditionSillContact(mobile,274,447.43995904922485,.28),d09ExpeditionSillContact(pc,274,447.43995904922485,.28));
 console.log('D09_MOBILE_SOURCE_PARITY '+JSON.stringify({peakReads:peak,yields,placements:mobile.placements.length,obstacles:mobile.obstacles.length,sillFaces:mobile.sillFaces.length}));
});
test('failed optional mobile D09 preparation allows real D07 retreat but never crosses unfinished seam',()=>{
 const from={east:260.1,north:422,height:-6};
 assert.deepEqual(clipD09MobileRetreat(from,{east:261,north:422},true),{east:260.3,north:422});
 assert.equal(clipD09MobileRetreat(from,{east:259,north:421},true),undefined);
 assert.equal(clipD09MobileRetreat(from,{east:261,north:422},false),undefined);
 // Never invent a server-corrected foot to extract a restore inside the berth.
 assert.equal(clipD09MobileRetreat({...from,east:274},{east:260,north:422},true),undefined);
});

test('D09 oversized mobile decode rejects before scheduling and its failed optional chunk can remain suspended',async()=>{
 const id='original-weiyang-d09-expedition',asset='d09-expedition:oversize-fixture';let loads=0,schedules=0;
 const containers={nativeD09MobileVisualEnabled:true,currentGeneration:0,pendingCount:0,loadedCount:0,
  load:async()=>{loads++;return {byteLength:1,decodedFootprint:{buffers:new Set([{numBytes:100*1024*1024}]),textures:new Set(),complete:true}};},
  acquire:()=>assert.fail('unready oversized clone must never acquire a lease'),
  release:()=>true,disposeInstance:()=>{},unload:()=>true,clear:()=>{},get:()=>undefined,hasPending:()=>false,
 } as never;
 const support=new SupportIndex(),loader=new DomainLoader({app:{root:new Entity('d09-fixture-root')} as never,planner:new ChunkStreamPlanner(),support,containers,assetBaseUrl:'/',requireCompleteChunks:new Set([id]),scheduleVisualInstance:async task=>{schedules++;return task.run();}});
 const registry:CompiledRegistry={schemaVersion:1,domainId:'weiyang-hub',chunks:[{chunkId:id,domainId:'weiyang-hub',bounds:{min:[258,422,-9],max:[290,464,-2]},
  assets:[{assetId:asset,kind:'fixed-static',revision:'fixture',visual:{materialFamily:'fixture',lods:[{level:0,uri:'/models/fixture.glb'}]},collision:{uri:'unresolved://d09-fixture',supportRequired:false}}],
  instances:[{instanceId:'fixture',assetId:asset,domainId:'weiyang-hub',chunkId:id,transform:{position:[274,434,-6],rotation:[0,0,0,1],scale:[1,1,1]}}]}]};
 loader.index(registry);
 try{
  const request={activeDomains:new Set(['weiyang-hub']),suspendedUnreadyChunkIds:new Set([id])};
  await loader.updateFromFoot({east:274,north:434,height:-6},request);
  assert.equal(loads,0);
  const failed=await loader.mountChunk(id);
  assert.equal(failed.state,'failed');assert.match(failed.error??'',/D09 mobile decoded mount exceeds bounded budget/);
  assert.equal(schedules,0);assert.equal(support.diagnostics.analyticSurfaces,0);
  await loader.updateFromFoot({east:274,north:434,height:-6},request);
  assert.equal(loads,1);
 }finally{loader.unmountChunk(id);}
});

test('actual pinned cockpit image preparation fetches only the selected mobile/PC image bytes',async()=>{
 const globals=globalThis as unknown as Record<string,unknown>;
 const priorDocument=globals.document,priorLocation=globals.location,realFetch=globalThis.fetch;
 const origin='http://127.0.0.1:7',fetched:string[]=[];
 globals.document={baseURI:origin+'/'};globals.location={origin};
 globalThis.fetch=async(input)=>{
  const uri=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,origin).pathname;fetched.push(uri);
  return new Response(Uint8Array.from(await readFile('public'+uri)));
 };
 const cockpit=d07ServiceAOPins.find(p=>p.uri.endsWith('/cockpit-body.glb'))!;
 const key={assetId:'d09-expedition:cockpit',uri:cockpit.uri,contentHash:cockpit.sha256,byteLength:cockpit.bytes,verifiedPins:[cockpit,d09OriginalAOPin]};
 try{
  for(const mobile of [true,false]){
   fetched.length=0;
   const selected=mobile?d09MobileAOPin:d09OriginalAOPin;
   const pool=new VerifiedTexturePool(d07ServiceAOPins,mobile);
   const prepared=await pool.prepare(key,new AbortController().signal);assert(prepared);
   try{
    const url=prepared.imageUrl('shared/kit_ao.png');
    assert.equal(prepared.hashes.get(url),selected.sha256);
    const bytes=Buffer.from(await (await realFetch(url)).arrayBuffer());
    assert.equal(bytes.length,selected.bytes);assert.equal(sha(bytes),selected.sha256);
    assert.deepEqual(fetched,[cockpit.uri,selected.uri]);
   }finally{prepared.dispose();}
  }
 }finally{
  globalThis.fetch=realFetch;
  if(priorDocument===undefined)delete globals.document;else globals.document=priorDocument;
  if(priorLocation===undefined)delete globals.location;else globals.location=priorLocation;
 }
});
