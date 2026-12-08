import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../tools/voxel-tavern/town-blockout/underground-domain-host';
import {createMountedPresenceWestWalk} from '../../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';
import {createReturnShaftTransport,type ReturnStore,type ReturnDomain} from '../../src/presence/underground-return-transport';
import type {GuestCheckpoint} from '../../src/presence/anonymous-guest-ledger';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {verifyOriginalReturnUpper,createOriginalReturnUpper,leaseOriginalReturnUpper,originalReturnUpperPin} from '../../src/client/engine/physics/original-return-upper';
import {verifyOriginalReturnRoom,leaseOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
const read=(p:string)=>new Uint8Array(readFileSync(p)).buffer;
test('frozen cut terrain + old headframe exact support and original transport owner with real Q1 feet',async()=>{
 const upperBytes=read('public'+originalReturnUpperPin.uri),upper=await verifyOriginalReturnUpper(upperBytes);
 const bad=new Uint8Array(upperBytes.slice(0));bad[bad.length-10]^=1;await assert.rejects(verifyOriginalReturnUpper(bad.buffer),/hash mismatch/);
 const lower=await verifyOriginalReturnRoom(read('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'));
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();parent.add(road.group,rail.group);
 const west=createMountedPresenceWestWalk({road,groups:[road.group,rail.group],assembly,groundAt:road.heightAt,readyAt:road.terrainReadyAt});
 const host=mountUndergroundDomainHost({parent,road,returnShaftRide:{read:()=>undefined,now:()=>0}});
 assert.equal(host.kind,'ready');if(host.kind!=='ready')assert.fail();
 const shaft=host.returnShaft;assert.ok(shaft);
 const support=new SupportIndex(),releaseLower=leaseOriginalReturnRoom(support,lower,'old-return-review'),releaseUpper=leaseOriginalReturnUpper(support,upper,'old-return-review');
 try{
  const p=createOriginalReturnUpper(upper,'oracle'),{scope,axis,approach,bend}=upper;
  let blocks=0,positives=0,routeSamples=0,maxError=0;
  for(let e=scope.west+.01;e<scope.east;e+=.23)for(let n=scope.south+.01;n<scope.north;n+=.29)for(const standH of [axis.height-.1,axis.height,axis.height+.4,axis.height+1.8]){
   const q={east:e,north:n,height:standH},old=shaft.blocksSurface(q,q);
   assert.equal(p.blocksBody!({east:e,north:n,standH,radius:.27,bodyHeight:1.8}),old,JSON.stringify(q));blocks++;if(old)positives++;
  }
  for(let k=0;k<=150;k++){
   const f=k/150,e=bend.east+(approach.east-bend.east)*f,n=bend.north+(approach.north-bend.north)*f;
   const h=west.floorAt({east:e,north:n,height:approach.height}),hit=support.query({east:e,north:n,heightH:approach.height+.1,maxDrop:.5,domainId:'west'});
   assert.ok(h!==undefined&&hit);const error=Math.abs(h-hit.topH);assert.ok(error<.002);maxError=Math.max(maxError,error);routeSamples++;
   assert.equal(support.bodyBlocked({east:e,north:n,standH:hit.topH,radius:.27,domainId:'west'}),false);
  }
  const domains=['underground/mine','west'] as const;
  const foot=(domainId:ReturnDomain)=>({...shaft.foot(domainId),yaw:0});
  for(const d of domains){
   const a=foot(d);assert.ok(shaft.supportsDeparture({...a,domainId:d}));
   const hit=support.query({...a,heightH:a.height+.1,maxDrop:.5,domainId:d});assert.ok(hit&&Math.abs(hit.topH-a.height)<.002);
   assert.equal(support.query({...a,heightH:a.height+.1,maxDrop:.5,domainId:d==='west'?'underground/mine':'west'}),null);
  }
  const alice='a'.repeat(32),bob='b'.repeat(32),checkpoints=new Map<string,GuestCheckpoint>([[alice,{domain:'underground/mine',revision:1,foot:foot('underground/mine')}],[bob,{domain:'underground/mine',revision:1,foot:foot('underground/mine')}]]);
  let saved:ReturnType<ReturnStore['load']>,now=1000;
  const make=()=>createReturnShaftTransport({store:{load:()=>saved,save:r=>{saved=structuredClone(r)}},now:()=>now,checkpoint:id=>checkpoints.get(id),eligible:id=>id===alice,
   departure:c=>shaft.supportsDeparture({...c.foot,domainId:c.domainId})&&!!support.query({...c.foot,heightH:c.foot.height+.02,maxDrop:.04,domainId:c.domainId}),
   landing:(d,yaw)=>{const a=foot(d);return support.query({...a,heightH:a.height+.02,maxDrop:.04,domainId:d})?{...a,yaw}:undefined},blocksSurface:shaft.blocksSurface});
  let transport=make();const ctx=(id:string)=>{const p=checkpoints.get(id)!;return {principalId:id,domainId:p.domain,domainRevision:p.revision,foot:p.foot!,now}};
  for(const [from,to] of [['underground/mine','west'],['west','underground/mine']] as const){
   const c=ctx(alice),snapshot=transport.snapshot(c)!;assert.equal(snapshot.dock,from);assert.ok(snapshot.boardReady);
   const action={action:'return-shaft',operation:'depart',expectedRevision:snapshot.revision};
   assert.equal(await transport.runtime.action(ctx(bob),action),false);
   assert.equal(await transport.runtime.action(c,action),true);
   assert.equal(await transport.runtime.action(c,action),false);
   transport=make();assert.ok(transport.snapshot(c)?.ownRide);
   const req={playerId:'1',principalId:alice,requestId:'return-'+to,sourceDomain:from,sourceRevision:c.domainRevision,acceptedPose:c.foot,targetDomain:to};
   now+=24999;assert.equal((await transport.transfer.resolve(req,alice)).kind,'rejected');
   now++;assert.equal((await transport.transfer.resolve({...req,principalId:bob},bob)).kind,'rejected');
   const result=await transport.transfer.resolve(req,alice);assert.equal(result.kind,'accepted');if(result.kind!=='accepted')assert.fail();
   assert.deepEqual(result.landing,foot(to));
   checkpoints.set(alice,{domain:to,revision:c.domainRevision+1,foot:result.landing});transport.runtime.tick?.();
  }
  console.log('C_RETURN_UPPER_ORIGINAL_OWNER '+JSON.stringify({blocks,positives,routeSamples,maxError,legs:2,travelMs:25000,scope:'isolated original authority fixture, not live Host'}));
 }finally{releaseUpper();releaseLower();assert.equal(support.diagnostics.analyticSurfaces,0);host.mounted.dispose();assembly.dispose()}
});
