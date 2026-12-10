import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {createLegacyTownTerrainSupportFactory,LEGACY_TOWN_TERRAIN_SOURCES} from '../../src/client/engine/physics/legacy-town-terrain';
import {LocalWalkSim,advanceWalkFrame} from '../../src/client/engine/player/walk-sim';
import {westCrossing} from '../../src/client/engine/world/original-west-crater-walk';
import {createTerrainGrid} from '../../tools/voxel-tavern/town-blockout/terrain';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
const root='assets-source/world-v4/legacy/';
const registry=JSON.parse(readFileSync(root+'runtime/c-legacy-budget-r1.registry.json','utf8')) as CompiledRegistry;
const idle={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
function source(name:string){
 for(const chunk of registry.chunks)for(const i of chunk.instances){
  if(!i.assetId.endsWith(name))continue;
  const a=registry.sharedAssets![i.assetId]!,raw=JSON.parse(readFileSync(root+a.collision.uri,'utf8'));
  return {chunk,raw,...toSupportColliders(parseCollisionSidecar(raw,i.assetId),i.instanceId,i.transform,{domainId:chunk.domainId})};
 }
 throw Error('missing original '+name);
}
test('actual street props sampled grid stops competing with canonical 1m terrain; pine fence remains original',()=>{
 const street=source('street-props.01'),walk=source('original-town-walk.01'),pine=source('town-fill-pinewood.01');
 assert.equal(street.raw.source,'canonical-3x-terrain-grid');assert.equal(street.floors.length,1747);assert.equal(street.blockers.length,0);
 assert.equal(pine.raw.source,'real-builder-userData');assert.equal(pine.blockers.length,32);assert(!LEGACY_TOWN_TERRAIN_SOURCES.includes(pine.assetId));
 assert(LEGACY_TOWN_TERRAIN_SOURCES.includes(street.assetId));
 const s=new SupportIndex();for(const c of [...street.floors,...walk.floors])s.insert(c);
 const grid=createTerrainGrid(),factory=createLegacyTownTerrainSupportFactory(),core=registry.chunks.find(c=>c.chunkId==='town-core')!;
 const b=core.bounds,rows:{east:number;north:number;height:number;before:number|null}[]=[];
 for(const c of street.floors){
  const r=c.footprint;
  for(const [u,v] of [[.08,.08],[.92,.92],[.5,.5]]){
   const east=r.west+(r.east-r.west)*u,north=r.south+(r.north-r.south)*v;
   if(east<b.min[0]||east>b.max[0]||north<b.min[1]||north>b.max[1])continue;
   const height=grid.heightAt(east,north),before=s.query({domainId:'town',east,north,heightH:height+4,maxDrop:8})?.topH??null;
   rows.push({east,north,height,before});
  }
 }
 const differing=rows.filter(r=>r.before!==null&&Math.abs(r.before-r.height)>.05);
 assert(differing.length>100,'actual duplicate coarse elevations must be observable');
 const release=s.registerSurface(factory({chunkId:'town-core',bounds:{west:b.min[0],east:b.max[0],south:b.min[1],north:b.max[1],bottomH:b.min[2],topH:b.max[2]},sourceCanonicalIds:LEGACY_TOWN_TERRAIN_SOURCES}));
 let exact=0;for(const r of rows){
  const q=s.query({domainId:'town',east:r.east,north:r.north,heightH:r.height+4,maxDrop:8});
  assert(q&&Math.abs(q.topH-r.height)<1e-5,JSON.stringify({r,q}));exact++;
 }
 for(const c of [...pine.floors,...pine.blockers])s.insert(c);
 const fence=pine.blockers[0]!,east=(fence.footprint.west+fence.footprint.east)/2,north=(fence.footprint.south+fence.footprint.north)/2;
 assert(s.bodyBlockingColliders({domainId:'town',east,north,standH:fence.bottomH-.3,radius:.27}).some(c=>c.id===fence.id));
 release();console.log('F7_STREET_EXACT '+JSON.stringify({samples:exact,previousHeightDisagreement:differing.length,largestBeforeError:Math.max(...differing.map(r=>Math.abs(r.before!-r.height))),example:differing[0],pineBlockers:pine.blockers.length}));
});
test('real original pinewood narrow fenced boardwalk jump and retreat on both sides',()=>{
 const pine=source('town-fill-pinewood.01'),s=new SupportIndex();
 for(const c of [...pine.floors,...pine.blockers])s.insert(c);
 const f=pine.floors[0]!,east=239.7,north=(f.footprint.south+f.footprint.north)/2;
 for(const dir of [-1,1]){
  const sim=new LocalWalkSim({east,north,height:f.topH},s);sim.setDomainId('town');
  for(let i=0;i<60;i++)sim.update(1/60,{...idle,forward:dir,jumpPressed:i===0});
  const p=sim.pose;
  assert(p.grounded&&!sim.needsEscape&&!s.bodyBlocked({domainId:'town',east:p.east,north:p.north,standH:p.height,radius:.27}),JSON.stringify(p));
  assert(sim.blockedCount>0);
  for(let i=0;i<4;i++)sim.update(1/60,{...idle,forward:-dir});
  assert((sim.pose.north-p.north)*-dir>.35&&!sim.needsEscape);
 }
 console.log('F7_ORIGINAL_PINE_FENCE '+JSON.stringify({realBlockers:pine.blockers.length,source:pine.assetId,originalFloor:f.footprint,bothDirections:true}));
});
test('airborne seam clips both directions and lands before the host may request transfer',()=>{
 for(const [domain,x,dir] of [['town',.6,-1],['west',-.6,1]] as const){
  const s=new SupportIndex();s.insert({id:'floor',canonicalId:'floor',domainId:domain,footprint:{west:-8,east:8,south:150,north:210},topH:12,bottomH:11.9,walkable:true});
  let airClips=0;const sim=new LocalWalkSim({east:x,north:180,height:12},s,(from,to)=>{const c=westCrossing(domain,from,to);if(c&&!from.grounded)airClips++;return c?.point;});sim.setDomainId(domain);
  sim.update(1/60,{...idle,jumpPressed:true});
  for(let i=0;i<100;i++){const p=sim.update(1/60,{...idle,right:dir});assert(domain==='town'?p.east>=-1e-8:p.east<=1e-8);if(p.grounded)break;}
  assert(airClips>0);assert(sim.pose.grounded);assert.equal(sim.pose.east,0);
  for(let i=0;i<20;i++)sim.update(1/60,{...idle,right:-dir});
  assert(Math.abs(sim.pose.east)>2,'retreat from a refused seam must remain possible');
 }
});
test('jump landing on an invalidating local blocker retreats only to a previously clear adjacent foot',()=>{
 const s=new SupportIndex();s.insert({id:'floor',canonicalId:'floor',domainId:'town',footprint:{west:-5,east:5,south:-5,north:5},topH:0,bottomH:-.1,walkable:true});
 const sim=new LocalWalkSim({east:0,north:0,height:0},s);sim.setDomainId('town');
 sim.update(1/60,{...idle,jumpPressed:true});
 for(let i=0;i<4;i++)sim.update(1/60,{...idle,right:1});
 const end=sim.pose.east;assert(Math.abs(end-.5)<1e-8);
 // Appears only after the successful air move. Its nearest edge makes
 // the current foot invalid but preserves the immediately prior foot.
 s.insert({id:'late-fence',canonicalId:'late-fence',domainId:'town',footprint:{west:.72,east:.8,south:-.1,north:.1},topH:.9,bottomH:0,walkable:false});
 for(let i=0;i<100&&!sim.pose.grounded;i++)sim.update(1/60,idle);
 assert(sim.pose.grounded);assert(sim.pose.east<end&&end-sim.pose.east<=.54);assert(!s.bodyBlocked({domainId:'town',east:sim.pose.east,north:sim.pose.north,standH:sim.pose.height,radius:.27}));
 for(let i=0;i<15;i++)sim.update(1/60,{...idle,right:-1});
 assert(sim.pose.east< -1);
});
test('an already embedded foot can exit monotonically, but cannot enter a new blocker or sealed gate',()=>{
 const s=new SupportIndex();s.insert({id:'floor',canonicalId:'floor',domainId:'town',footprint:{west:-5,east:5,south:-5,north:5},topH:0,bottomH:-.1,walkable:true});
 s.insert({id:'fire',canonicalId:'fire',domainId:'town',footprint:{west:-.5,east:.5,south:-.5,north:.5},topH:1,bottomH:0,walkable:false});
 const sim=new LocalWalkSim({east:.1,north:0,height:0},s);sim.setDomainId('town');
 const from={east:.1,north:0,standH:0};
 assert(!s.allowsStaticOverlapEgress(from,{...from,east:0},.27,'town'));
 assert(s.allowsStaticOverlapEgress(from,{...from,east:.225},.27,'town'));
 s.setTraversalGate({id:'sealed',domainId:'town',west:.15,east:1,south:-1,north:1,bottomH:0,topH:2});
 assert(!s.allowsStaticOverlapEgress(from,{...from,east:.225},.27,'town'));s.removeTraversalGate('sealed');
 for(let i=0;i<8;i++)sim.update(1/60,{...idle,right:1});
 assert(sim.pose.grounded&&!sim.needsEscape);assert(sim.pose.east>.9);
 for(let i=0;i<12;i++)sim.update(1/60,{...idle,right:-1});
 assert(sim.pose.east>.5&&!sim.needsEscape,'legitimate solid wall still blocks re-entry');
});
test('production render stall uses at most three bounded steps and cannot tunnel a thin fence',()=>{
 const s=new SupportIndex();s.insert({id:'floor',canonicalId:'floor',domainId:'town',footprint:{west:-10,east:10,south:-10,north:10},topH:0,bottomH:-.1,walkable:true});
 s.insert({id:'rail',canonicalId:'rail',domainId:'town',footprint:{west:.45,east:.47,south:-1,north:1},topH:1.1,bottomH:0,walkable:false});
 let clips=0;const sim=new LocalWalkSim({east:0,north:0,height:0},s,()=>{clips++;return undefined;});sim.setDomainId('town');
 advanceWalkFrame(sim,4,{...idle,right:1});
 assert(clips<=3);assert(sim.pose.east<.45);assert(sim.pose.grounded);
 advanceWalkFrame(sim,.1,{...idle,right:-1});assert(sim.pose.east<-.5);
});
test('solid nonwalkable fire or fence remains blocking, jump and backward retreat do not embed',()=>{
 for(const height of [.45,.9,1.3]){
  const s=new SupportIndex();s.insert({id:'ground',canonicalId:'ground',domainId:'town',footprint:{west:-5,east:5,south:-5,north:5},topH:0,bottomH:-.1,walkable:true});
  s.insert({id:'solid',canonicalId:'solid',domainId:'town',footprint:{west:.7,east:1.1,south:-.3,north:.3},topH:height,bottomH:0,walkable:false});
  const sim=new LocalWalkSim({east:0,north:0,height:0},s);sim.setDomainId('town');
  for(let i=0;i<50;i++)sim.update(1/60,{...idle,right:1,jumpPressed:i===0});
  assert(sim.pose.grounded);assert(sim.pose.east<.7);assert(!s.bodyBlocked({domainId:'town',east:sim.pose.east,north:0,standH:sim.pose.height,radius:.27}));
  for(let i=0;i<12;i++)sim.update(1/60,{...idle,right:-1});
  assert(sim.pose.east<-.5);
 }
});
