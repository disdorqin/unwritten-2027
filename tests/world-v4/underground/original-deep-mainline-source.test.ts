import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createMountedPresenceUnderground} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {createUndergroundWaterState} from '../../../src/presence/underground-water-state';
import {r30DeepFrames,r30LayerWorld,r30DepthLinks,r30LinkPoint,type R30Point} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {loadOriginalPalace} from '../../../src/client/engine/world/original-palace';
import {loadOriginalWarriorCity} from '../../../src/client/engine/world/original-warrior-city';
import {loadOriginalR30Corridors} from '../../../src/client/engine/world/original-r30-corridors';
import {SupportIndex,type SupportSurfaceProvider} from '../../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../../src/client/engine/physics/support-resource-registry';
import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
const get=async(uri:string)=>{const [path,query]=uri.split('?'),raw=await readFile('public'+path);return Uint8Array.from(query?exactPinnedJson(raw,query.split('=')[1]):raw).buffer};
const cityId='underground/warrior-city',palaceId='underground/palace';
const radius=.27;
const local=(layer:'minus165'|'minus190',east:number,north:number,height:number)=>r30LayerWorld(r30DeepFrames[layer],{east,north,height});
const floor=(n:number)=>-Math.min(16,Math.max(0,Math.floor(n+1e-9)))*.15;

test('remaining original -165 to -190 dogleg mainline: exact mounted authority and native source support both directions',{timeout:30000},async t=>{
 const now=1795850000000,grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const host=createMountedPresenceUnderground({road,water:createUndergroundWaterState({dawnEpoch:now,now:()=>now})});assert(host);t.after(()=>host.dispose());
 const city=await loadOriginalWarriorCity(new AbortController().signal,get),
       palace=await loadOriginalPalace(new AbortController().signal,()=>undefined,get),
       corridors=await loadOriginalR30Corridors({fetchBytes:get});
 assert.equal(corridors.authority,'none');assert.equal(corridors.entryAllowed,false);
 const link=r30DepthLinks[1],linkId='underground/link/'+link.id;
 const linkRecord=corridors.links.find(r=>r.domainId===linkId)!;
 const c=corridors.registry.chunks.find(c=>c.domainId===linkId)!,i=c.instances[0]!,asset=corridors.registry.sharedAssets![i.assetId]!;
 const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async(uri)=>{
  assert.equal(uri,linkRecord.support.uri);
  return JSON.parse(new TextDecoder().decode(await get(uri+'?v='+linkRecord.support.sha256)));
 });
 const lease=await reg.acquire({assetId:i.assetId,revision:asset.revision,uri:linkRecord.support.uri,domainId:linkId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});
 t.after(()=>lease.release());
 const run=(id:string,points:R30Point[],surface?:SupportSurfaceProvider)=>{
  let count=0;
  for(const ordered of [points,[...points].reverse()]){
   let prev=ordered[0]!;
   for(const p of ordered){
    assert(host.supportsStep(id,prev,p),'original mounted host rejected '+JSON.stringify({id,prev,p}));
    if(surface){
     const q={...p,standH:p.height,maxStep:.22,radius,bodyHeight:1.8};
     const h=surface.walkSupport!(q);
     assert(typeof h==='number'&&Math.abs(h-p.height)<.02&&!surface.blocksBody!(q),'native support rejected '+JSON.stringify({id,p,h}));
    }else{
     const hit=support.query({...p,domainId:id,heightH:p.height+.04,maxDrop:.08});
     assert(hit&&Math.abs(hit.topH-p.height)<.02&&!support.bodyBlocked({...p,domainId:id,standH:p.height,radius,bodyHeight:1.8}),'native original ramp rejected '+JSON.stringify(p));
    }
    count++;prev=p;
   }
  }
  return count;
 };
 // The earlier first city branch is already proved. Begin at the remaining
 // original mainline, retain its real right-hand exit socket.
 const cityPoints=Array.from({length:296},(_,i)=>local('minus165',120+i*.2,0,0));
 const rampPoints=Array.from({length:601},(_,i)=>r30LinkPoint(link,Math.min(link.length,i*.2),0)!);
 // Exact original palace shell route (town-c2-r30-palace-shell.ts), stopping
 // at the actual guardian's left-joint stand (not opening or passing the vault).
 const stops=[[0,.5],[0,8.5],[0,17],[0,38],[0,50],[12,50],[12,64],[8,64],[8,74],[8,89],[0,93],[0,101.5],[0,112],[0,115],[-1.05,120]];
 const palacePoints=stops.flatMap(([e,n],k)=>{const [a,b]=stops[Math.max(0,k-1)]!,steps=Math.max(1,Math.ceil(Math.hypot(e-a,n-b)/.2));
  return Array.from({length:steps},(_,j)=>{const d=(j+1)/steps,x=a+(e-a)*d,y=b+(n-b)*d;return local('minus190',x,y,floor(y));});});
 const citySamples=run(cityId,cityPoints,[...city.sourceGridSurfaces.values()][0]!),
 rampSamples=run(linkId,rampPoints),palaceSamples=run(palaceId,palacePoints,[...palace.sourceGridSurfaces.values()][0]!);
 // Existing accepted-foot policy consumes the same ramp endpoint in either
 // direction. This is an isolated source exercise, never a user admission.
 const principalId='a'.repeat(32);
 for(const [from,to,p] of [[cityId,linkId,link.start],[linkId,palaceId,link.end],[palaceId,linkId,link.end],[linkId,cityId,link.start]] as const){
  const req={principalId,playerId:'fixture',requestId:'source-foot',sourceDomain:from,targetDomain:to,sourceRevision:1,acceptedPose:{...p,yaw:0}};
  assert(host.transfer.accepts(from,to));
  const denied=await host.transfer.resolve({...req,acceptedPose:{...req.acceptedPose,height:p.height+2}},principalId);assert.equal(denied.kind,'rejected');
  const accepted=await host.transfer.resolve(req,principalId);assert.equal(accepted.kind,'accepted');if(accepted.kind==='accepted')assert(Math.hypot(accepted.landing.east-p.east,accepted.landing.north-p.north,accepted.landing.height-p.height)<.01);
 }
 assert(!host.supportsStep(palaceId,local('minus190',0,125.4,-2.4),local('minus190',0,126.1,-2.4)),'sealed vault retained');
 console.log('ORIGINAL_DEEP_REMAINING_SOURCE '+JSON.stringify({citySamples,rampSamples,palaceSamples,total:citySamples+rampSamples+palaceSamples,guard:'closed vault; no item grants, no authenticated user journey'}));
});
