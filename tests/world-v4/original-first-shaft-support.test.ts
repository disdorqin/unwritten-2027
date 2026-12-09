import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../tools/voxel-tavern/town-blockout/underground-domain-host';
import {createUndergroundFirstShaftRuntime} from '../../src/presence/underground-first-shaft-runtime';
import type {GuestCheckpoint} from '../../src/presence/anonymous-guest-ledger';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createOriginalFirstShaftSupport,verifyOriginalFirstShaftSupport,originalFirstShaftSupportPin} from '../../src/client/engine/physics/original-first-shaft';
test('old first shaft actual source S, cover/bed and original receipt owner',async()=>{
 const bytes=new Uint8Array(readFileSync('public'+originalFirstShaftSupportPin.uri)).buffer,raw=await verifyOriginalFirstShaftSupport(bytes),p=createOriginalFirstShaftSupport(raw,'first-review');
 const bad=new Uint8Array(bytes.slice(0));bad[bad.length-1]^=1;await assert.rejects(verifyOriginalFirstShaftSupport(bad.buffer),/hash mismatch/);
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();parent.add(road.group,rail.group);
 const host=mountUndergroundDomainHost({parent,road});assert.equal(host.kind,'ready');if(host.kind!=='ready')assert.fail();
 const old=host.firstShaft;assert.ok(old);
 const index=new SupportIndex(),release=p.lease(index);
 try{
  let checks=0,positives=0,steps=0;
  for(const a of old.approaches){assert.ok(p.supportsDeparture(a));assert.ok(old.supportsDeparture(a))}
  for(let e=raw.scope.west+.3;e<raw.scope.east-.3;e+=.23)for(let n=raw.scope.south+.3;n<raw.scope.north-.3;n+=.29)for(const h of [p.shaft.height,p.shaft.height+.04,p.shaft.height+.14]){
   const f={east:e,north:n,height:h,domainId:'west'};
   for(const method of ['supportsDeparture','supportsWinch'] as const){const expected:boolean=old[method](f);assert.equal(p[method](f),expected,JSON.stringify({method,f}));checks++;if(expected)positives++}
   for(const open of [false,true]){const to={...f,east:f.east+.8,north:f.north-.35};assert.equal(p.blocksStep(f,to,open),old.blocksStep(f,to,open));steps++}
  }
  const q={east:p.shaft.east,north:p.shaft.north,heightH:p.shaft.height+.02,maxDrop:.04,domainId:'west'};
  assert.ok(index.query(q));p.syncAcceptedCover(true);assert.equal(index.query(q),null);p.syncAcceptedCover(false);assert.ok(index.query(q));
  assert.ok(p.isFirstFallPool(p.pool));assert.equal(p.isFirstFallPool({...p.pool,height:p.pool.height-1.2}),false);
  assert.equal(index.query({...p.pool,heightH:p.pool.height+.02,maxDrop:.04,domainId:'underground/mine'}),null,'water not walkable S');
  const bed=index.query({...p.pool,heightH:p.pool.height+.02,maxDrop:2,domainId:'underground/mine'});assert.ok(bed&&Math.abs(bed.topH-raw.geometry.bed.floor)<.001);
  const alice='a'.repeat(32),bob='b'.repeat(32);let now=1000,night=false;
  const winch={...p.winch,yaw:0},departure={...p.approaches[0],yaw:0};
  const checkpoints=new Map<string,GuestCheckpoint>([[alice,{domain:'west',revision:1,foot:winch}],[bob,{domain:'west',revision:1,foot:departure}]]);
  let saved:ReturnType<Parameters<typeof createUndergroundFirstShaftRuntime>[0]['store']['load']>;
  const make=()=>createUndergroundFirstShaftRuntime({port:p,store:{load:()=>saved,save:r=>{saved=structuredClone(r)}},now:()=>now,nightWindowOpen:()=>night,checkpoint:id=>checkpoints.get(id),isFirstFallPool:p.isFirstFallPool,isDepthLineCrossing:p.isDepthLineCrossing});
  let owner=make();const ctx=(id:string)=>{const c=checkpoints.get(id)!;return {principalId:id,domainId:c.domain,domainRevision:c.revision,foot:c.foot!,now}};
  const crank={action:'first-shaft',operation:'crank',expectedRevision:0};
  assert.equal(await owner.runtime.action(ctx(alice),crank),false);night=true;
  assert.ok(old.supportsWinch(winch));assert.ok(p.supportsWinch(winch));
  const coverOpen=()=> (owner.runtime.snapshot(ctx(alice)).firstShaft as {coverOpen?:boolean}|undefined)?.coverOpen;
  for(let i=0;i<=76&&!coverOpen();i++){now+=100;assert.equal(await owner.runtime.action(ctx(alice),crank),true,'crank '+i)}
  assert.equal(coverOpen(),true);
  checkpoints.set(alice,{domain:'west',revision:1,foot:departure});
  assert.equal(await owner.runtime.action(ctx(bob),{action:'first-shaft',operation:'depart',expectedRevision:1}),false);
  assert.equal(await owner.runtime.action(ctx(alice),{action:'first-shaft',operation:'depart',expectedRevision:1}),true);
  const req={playerId:'1',principalId:alice,requestId:'first-review',sourceDomain:'west',sourceRevision:1,acceptedPose:departure,targetDomain:'underground/mine'};
  owner.dispose();owner=make();now+=24999;assert.equal((await owner.transfer.resolve(req,alice)).kind,'rejected');now++;
  assert.equal((await owner.transfer.resolve({...req,principalId:bob},bob)).kind,'rejected');
  const result=await owner.transfer.resolve(req,alice);assert.equal(result.kind,'accepted');if(result.kind!=='accepted')assert.fail();
  assert.equal(owner.hasMineArrival(alice),false);
  checkpoints.set(alice,{domain:'underground/mine',revision:2,foot:result.landing});owner.runtime.tick?.();assert.equal(owner.hasMineArrival(alice),true);assert.equal(owner.hasMineArrival(bob),false);owner.dispose();
  console.log('C_FIRST_S_ORIGINAL_OWNER '+JSON.stringify({checks,positives,steps,approaches:p.approaches.length,bed:bed.topH,travelMs:25000,scope:'isolated original authority fixture, not live Host'}));
 }finally{release();assert.equal(index.diagnostics.analyticSurfaces,0);host.mounted.dispose();assembly.dispose()}
});
