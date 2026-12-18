import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {createLegacyTownTerrainSupportFactory,legacyTownTerrainOwnedSources,LEGACY_TOWN_TERRAIN_SOURCES} from '../../src/client/engine/physics/legacy-town-terrain';
import {LocalWalkSim} from '../../src/client/engine/player/walk-sim';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';

const root='assets-source/world-v4/legacy/';
const registry=JSON.parse(readFileSync(root+'legacy-world.registry.json','utf8')) as CompiledRegistry;
const stalled={east:361.2359711626966,north:507.6877067556872,height:9.528};
const goal={east:360.5,north:508.5};
const at={east:361.20243511832496,north:507.7247922478358};
const id='uw.town.town-core.town-fill-north.01';
const factory=createLegacyTownTerrainSupportFactory();
const sourceChunks=['town-core','town-core-town-fill-b3x'];

function build(fixed:boolean,neighbor=true){
 const s=new SupportIndex();
 for(const id of sourceChunks){
  const chunk=registry.chunks.find(c=>c.chunkId===id)!;
  const {min,max}=chunk.bounds,bounds={west:min[0],east:max[0],south:min[1],north:max[1],bottomH:min[2],topH:max[2]};
  const ids=chunk.assetIds!.filter(a=>LEGACY_TOWN_TERRAIN_SOURCES.includes(a));
  assert(ids.length);
  for(const instance of chunk.instances){
   if(!ids.includes(instance.assetId))continue;
   const a=registry.sharedAssets![instance.assetId]!;
   const raw=parseCollisionSidecar(JSON.parse(readFileSync(root+a.collision.uri,'utf8')),a.assetId);
   assert.equal(raw.source,'canonical-3x-terrain-grid');
   const exact=toSupportColliders(raw,instance.instanceId,instance.transform,{domainId:'town'});
   for(const c of [...exact.floors,...exact.blockers])s.insert({...c,chunkId:id});
  }
  if(neighbor||id===sourceChunks[0]){
   const sourceCanonicalIds=fixed?legacyTownTerrainOwnedSources(id,chunk.assetIds!):ids;
   s.registerSurface(factory({chunkId:id,bounds,sourceCanonicalIds}));
  }
 }
 return s;
}

function walk(s:SupportIndex,jump=false){
 const sim=new LocalWalkSim(stalled,s);sim.setDomainId('town');
 for(let i=0;i<90;i++){
  const p=sim.pose,de=goal.east-p.east,dn=goal.north-p.north,d=Math.hypot(de,dn);
  const move=d>.07?Math.min(1,d/.125):0;
  sim.update(1/60,{forward:move*dn/(d||1),right:move*de/(d||1),lookDx:0,lookDy:0,jumpPressed:i===0&&jump,sprintHeld:false});
 }
 return {pose:sim.pose,blocked:sim.blockedCount,needsEscape:sim.needsEscape};
}

test('exact mounted client route 204 reports coarse north overlap; same original V/S surface removes only legacy coarse tiles',()=>{
 const before=build(false),after=build(true);
 const probe=(s:SupportIndex)=>{
  const hit=s.query({...at,heightH:stalled.height+.43,maxDrop:.89,domainId:'town'})!;
  const blockers=s.bodyBlockingColliders({...at,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'});
  return {height:hit.topH,source:hit.canonicalId,blockers:blockers.map(x=>x.id)};
 };
 const old=probe(before),fixed=probe(after);
 assert.equal(old.source,'legacy-town.canonical-terrain.v1:town-core-town-fill-b3x');
 assert(old.blockers.some(x=>x.includes(id)&&x.endsWith('floor:3670')),JSON.stringify(old));
 assert.equal(fixed.height,old.height);assert.deepEqual(fixed.blockers,[]);
 const own='uw.town.town-core.town-fill-b3x.01';
 assert.deepEqual(legacyTownTerrainOwnedSources('town-core-town-fill-b3x',[own]),[own,id]);
 assert.deepEqual(legacyTownTerrainOwnedSources('other',[own]),[own]);
 assert.deepEqual(legacyTownTerrainOwnedSources('town-core-town-fill-b3x',['unrelated-source']),[]);
 const was=walk(before),jump=walk(before,true),now=walk(after);
 for(const oldWalk of [was,jump])assert(oldWalk.blocked>0&&Math.hypot(oldWalk.pose.east-goal.east,oldWalk.pose.north-goal.north)>.25,JSON.stringify(oldWalk));
 assert(now.pose.grounded&&!now.needsEscape&&now.blocked===0&&Math.hypot(now.pose.east-goal.east,now.pose.north-goal.north)<.1,JSON.stringify(now));

 after.insert({id:'authored-wall',canonicalId:'authored-wall',domainId:'town',footprint:{west:at.east-.05,east:at.east+.05,south:at.north-.05,north:at.north+.05},
   bottomH:fixed.height,topH:fixed.height+1.1,walkable:false,sourceCanonicalId:id+':blocker:999'});
 assert(probe(after).blockers.includes('authored-wall'),'a real wall under a registered provider remains solid');
 after.insert({id:'authored-upper-deck',canonicalId:'authored-upper-deck',sourceCanonicalId:'authored-hall-deck:floor:0',domainId:'town',
   footprint:{west:at.east-.05,east:at.east+.05,south:at.north-.05,north:at.north+.05},
   bottomH:fixed.height+.10,topH:fixed.height+.15,walkable:true});
 const authored=after.query({...at,heightH:fixed.height+.43,maxDrop:.89,domainId:'town'})!;
 assert.equal(authored.canonicalId,'authored-upper-deck','retains unlisted elevated walkable sources too');
 const noNeighbor=build(true,false);
 const fallback=noNeighbor.query({east:stalled.east,north:stalled.north,heightH:stalled.height+.43,maxDrop:.89,domainId:'town'})!;
 assert(fallback.canonicalId.endsWith('floor:3670'),'without mounted exact coverage never suppress the coarse fallback');
 console.log('DAOT_ROUTE204 '+JSON.stringify({old,fixed,was,jump,now}));
});
