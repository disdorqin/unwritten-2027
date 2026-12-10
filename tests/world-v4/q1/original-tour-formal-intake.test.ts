import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../../src/client/engine/assets/registry';
import {loadOriginalTourSelection,retireMisplacedTourStation} from '../../../src/client/engine/world/original-tour-intake';
import {originalTourRoutePin,originalTourPackagePins,originalTourStationChunk,originalTourTrackChunk,originalTourStationAsset} from '../../../src/shared/world-v4/original-tour-package';
import {originalTourStationSupport} from '../../../src/presence/policy/original-tour-station-support';
import {certifyOriginalTourMount} from '../../../src/presence/policy/original-tour-mount';
import {tourRailBodyBlocks} from '../../../src/shared/world-v4/tour-rail-body';
import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
const get=async(uri:string)=>{
 const path=uri.split('?')[0],pin=[...originalTourPackagePins,originalTourRoutePin].find(p=>p.uri===path);
 assert(pin,path);const b=await readFile(path===originalTourRoutePin.uri?'assets-source/world-v4/legacy/'+originalTourRoutePin.source:'public'+path);
 const bytes=path.endsWith('.json')?exactPinnedJson(b,pin.sha256,pin.bytes):b;
 assert.equal(bytes.length,pin.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
 return Uint8Array.from(bytes).buffer;
};
test('original station replaces misplaced owner without deleting other town assets; real loader V/S and exact timetable',async()=>{
 const s=await loadOriginalTourSelection(undefined,get);
 const old=JSON.parse(await readFile('assets-source/world-v4/legacy/legacy-world.registry.json','utf8')) as CompiledRegistry;
 const retired=retireMisplacedTourStation(old,s.registry);
 assert.equal(retired.chunks.reduce((n,c)=>n+c.instances.length,0),old.chunks.reduce((n,c)=>n+c.instances.length,0)-1);
 assert.equal(old.chunks.flatMap(c=>c.instances).filter(i=>i.assetId===originalTourStationAsset).length,1);
 assert.equal(retired.chunks.flatMap(c=>c.instances).filter(i=>i.assetId===originalTourStationAsset).length,0);
 assert.throws(()=>retireMisplacedTourStation(retired,s.registry));
 const support=new SupportIndex(),app={root:new Entity('rail-root')} as unknown as Application;
 const containers={currentGeneration:0,async load(k:LoadKey){
  const b=await get(k.uri);assert.equal(b.byteLength,k.byteLength);assert.equal(createHash('sha256').update(new Uint8Array(b)).digest('hex'),k.contentHash);
  return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',fetchSidecarBytes:get,yieldFrame:async()=>{}});
 loader.index(retired);loader.indexVerifiedSelection(s);
 const lease=await loader.stageWorkset([originalTourTrackChunk,originalTourStationChunk]);
 try{
  assert(lease.ready(),JSON.stringify(loader.report().chunks.filter(c=>c.chunkId===originalTourTrackChunk||c.chunkId===originalTourStationChunk)));
  const stand=originalTourStationSupport(support,()=>lease.ready(),{radius:.27,height:1.8});
  for(const stop of s.stops){assert(stand(stop.east,stop.north,stop.ground),'original boarding stand '+stop.id);
   assert([[2.25,0],[-2.25,0],[0,2.25],[0,-2.25]].some(([e,n])=>stand(stop.east+e,stop.north+n,stop.ground)),'exit stand '+stop.id);
  }
  assert(!stand(477.6,224,19.18),'rail gap must remain unsupported');
  const clock=s.clockAt(Date.UTC(2026,0,1));assert.equal(clock.stops.length,11);assert(clock.vehicles.every(p=>Number.isFinite(p.height)));
  const mount=certifyOriginalTourMount(s,stand);
  const results:string[]=[];let blockedCandidates=0;
  for(let t=0;t<=clock.cycleSeconds+1;t+=.1){
   const stop=clock.currentStop;if(stop&&!results.includes(stop.id)){
    assert(mount.exitable?.(stop.id));assert(clock.board(stop.id));
    const obstructed=[[2.25,0],[-2.25,0],[0,2.25],[0,-2.25]].map(([e,n])=>({east:stop.east+e,north:stop.north+n})).filter(p=>tourRailBodyBlocks(clock.vehicles,p.east,p.north,stop.ground,1.8,.27));
    blockedCandidates+=obstructed.length;
    if(obstructed.length){assert.equal(clock.disembark((e,n)=>obstructed.some(p=>p.east===e&&p.north===n)),undefined);assert(clock.riding);}
    const landing=clock.disembark(stand);assert(landing,stop.id);assert(!tourRailBodyBlocks(clock.vehicles,landing.east,landing.north,landing.ground,1.8,.27));results.push(stop.id);
   }clock.update(.1);
  }assert.equal(results.length,11);assert.equal(blockedCandidates,10);
  console.log(JSON.stringify({certifiedStops:results.length,blockedExitCandidates:blockedCandidates,safeExitEveryStop:true}));
 }finally{lease.release();}
 assert.equal(loader.getSlot(originalTourTrackChunk)?.state,'unloaded');
 assert.equal(loader.getSlot(originalTourStationChunk)?.state,'unloaded');
});
test('rejects unpinned route even if registry is correct',async()=>{
 await assert.rejects(loadOriginalTourSelection(undefined,async u=>{const b=await get(u);if(u.startsWith(originalTourRoutePin.uri))new Uint8Array(b)[10]^=1;return b;}),/clock source mismatch/);
});
