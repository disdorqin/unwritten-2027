import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../tools/voxel-tavern/town-blockout/underground-domain-host';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {verifyOriginalReturnRoom,createOriginalReturnRoom,leaseOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
import {createOriginalMineReturnLink} from '../../src/client/engine/physics/original-mine-return-link';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
test('original pool to relocated return room through actual old mine passage and current S',async()=>{
 const policy=await verifyOriginalReturnRoom(new Uint8Array(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')).buffer);
 const room=createOriginalReturnRoom(policy),link=createOriginalMineReturnLink(policy,'old-mine');
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail);
 const host=mountUndergroundDomainHost({parent:new Group(),road,returnShaftRide:{read:()=>undefined,now:()=>0}});
 assert.equal(host.kind,'ready');if(host.kind!=='ready')assert.fail();
 const index=new SupportIndex(),releaseRoom=leaseOriginalReturnRoom(index,policy,'old-mine'),releaseLink=index.registerSurface(link.provider);
 try{
  let samples=0,maxResidual=0;
  for(let z=1.05;z<=16.45;z+=.10)for(let x=-2.25;x<=.75;x+=.10){
   const q=link.samplePassage(x,z,.27,1.8);if(!q)continue;
   const p=room.toWorld(x,z,q.floor),old:{floor:number;waterDepth:number}|undefined=host.passageAt(p.east,p.north);
   assert.ok(old,'old host did not support '+JSON.stringify({x,z}));
   const residual=Math.abs(q.floor-old.floor);assert.ok(residual<1e-7);maxResidual=Math.max(maxResidual,residual);samples++;
   assert.ok(Math.abs(q.waterDepth-old.waterDepth)<1e-7);
  }
  const path=link.waypoints;
  const sim=new LocalWalkSim(policy.datum.landing,index);sim.setDomainId('underground/mine');
  const idle={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
  let fallFrames=0;
  for(let k=0;k<120;k++){sim.update(1/60,idle);fallFrames++;if(sim.pose.grounded&&Math.abs(sim.pose.height-link.poolBed.height)<.001)break}
  assert.ok(sim.pose.grounded&&Math.abs(sim.pose.height-link.poolBed.height)<.001,'no natural bed contact');
  let frames=0,metres=0,maxOldError=0;
  for(const target of [...path.slice(1),...path.slice(0,-1).reverse()]){
   for(let k=0;k<3000;k++){const p=sim.pose,dx=target.east-p.east,dn=target.north-p.north,d=Math.hypot(dx,dn);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{...idle,forward:dn/d*m,right:dx/d*m});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);const old=host.passageAt(q.east,q.north);assert.ok(old,'old path unsupported '+JSON.stringify(q));maxOldError=Math.max(maxOldError,Math.abs(q.height-old.floor));assert.equal(sim.blockedCount,0,JSON.stringify({q,target}));}
   assert.ok(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005);
  }
  assert.ok(maxOldError<.001);
  assert.equal(index.query({...link.poolBed,heightH:link.poolBed.height+.02,maxDrop:.04,domainId:'west'}),null);
  console.log('C_MINE_RETURN_LINK '+JSON.stringify({samples,maxResidual,fallFrames,frames,metres,maxOldError,blocked:sim.blockedCount,scope:'old isolated bed and exact return-room route'}));
 }finally{releaseLink();releaseRoom();assert.equal(index.diagnostics.analyticSurfaces,0);host.mounted.dispose();assembly.dispose()}
});
