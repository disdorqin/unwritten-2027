import assert from 'node:assert/strict';
import test from 'node:test';
import {Group} from 'three';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road.js';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host.js';
import {createUndergroundPumpHouse} from '../src/presence/underground-pump-house.js';
import {secondMineDomainId,secondMineToWorld,secondMineWorldFrame} from '../src/shared/underground-second-mine-presence-domain.js';
import {pumpHouseAimAt} from '../tools/voxel-tavern/town-blockout/underground-pump-house-scene.js';
import type {C2PumpHouseActionRole} from '../tools/voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter.js';
test('certified pump site joins actual second mine; accepted world foot and U17 revision gate all requests',()=>{
 const parent=new Group(),road=mountWestCraterRoad(260,()=>10.7773);
 const localFeet={journal:[-35.25,120.9],pump:[-29.75,119.45],'open-cover':[-31.6,116.75],'strike-blockage':[-31.6,116.75],'reset-lever':[-31.55,118.25],cross:[-32,101.2],ore:[-33.75,105.8]} as const;
 const point=(role:C2PumpHouseActionRole)=>secondMineToWorld({east:localFeet[role][0],north:localFeet[role][1],height:0});
 let role:C2PumpHouseActionRole='journal',foot={...point(role),domainId:secondMineDomainId as string};
 let now=0,connected=true,certified=true,requests=0;
 const close=(a:{east:number;north:number;height:number},b:typeof foot|ReturnType<typeof point>)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.03;
 const owner=createUndergroundPumpHouse({domainId:secondMineDomainId,now:()=>now,readAcceptedFoot:id=>({...foot,playerId:id}),
  canUse:(_id,action,p)=>close(p,point(action)),canSpendStamina:()=>true,save:()=>{},mayCross:()=>false,isRegisteredLowWaterOre:()=>false,
  config:{drainPerSecond:.2,refillPerSecond:.01,passageWaterLimit:.2,jamEveryPumpMs:10000,pumpHeartbeatMaxMs:1500,staminaPerSecond:1,blockageStrikes:3}});
 const h=mountUndergroundDomainHost({parent,road,readAcceptedDomainFoot:()=>foot,
  waterBridge:{readWaterSnapshot:()=>connected?{nightOrdinal:1,phase:'level',baseLevel:'mid',pumpOffset:0,level:'mid'}:undefined},
  pumpHouseBridge:{supportsSite:s=>certified&&s.domainId===secondMineDomainId&&close(s,secondMineToWorld({east:-32,north:123,height:0})),supportsActionFoot:(r,p)=>close(p,point(r)),
   readPlayerId:()=> 'fixture-player',readPumpSnapshot:owner.snapshot,readPassageOpen:()=>owner.projected()?.passageOpen===true,canSee:(r,p)=>r===role&&close(p,pumpHouseAimAt({...secondMineToWorld({east:-32,north:123,height:0}),domainId:secondMineDomainId,yaw:secondMineWorldFrame.yaw+Math.PI},r)),
   dispatch:i=>{requests++;if(i.role==='pump')owner.pump(i.playerId,i.revision);else if(i.role==='journal'||i.role==='open-cover'||i.role==='strike-blockage'||i.role==='reset-lever')owner.interact(i.playerId,i.revision,i.role)}}});
 assert.equal(h.kind,'ready');if(h.kind!=='ready')assert.fail();
 try{
  h.mounted.sync();const mine=h.deepHost.mounted!;
  assert.equal(mine.pumpStats()?.mountKind,'ready');
  assert.equal(mine.pumpStats()?.modelPieceCount,773);
  assert.ok(mine.pumpStats()!.colliderCount>500);
  for(const r of Object.keys(localFeet) as C2PumpHouseActionRole[])assert.equal(mine.passageAt(point(r).east,point(r).north)?.floor,-140,r);
  assert.equal(mine.pumpPrompt()?.role,'journal');
  assert.equal(mine.pressPump('journal'),true);
  assert.deepEqual(owner.snapshot().journalReaders,['fixture-player']);
  role='pump';foot={...point(role),domainId:secondMineDomainId};
  assert.equal(mine.pressPump('pump',true),true);now=500;assert.equal(mine.pressPump('pump',true),true);
  assert.ok(owner.snapshot().pumpedMs>0);
  // AX03: run the real candidate pump until its U-17 jam, perform the visible
  // cover/three-strike/reset chain, then repeat the full jam-maintenance cycle.
  const runPumpToJam=()=>{
   for(let i=0;i<30&&owner.snapshot().stage==='running';i++){now+=500;assert.equal(mine.pressPump('pump',true),true)}
   assert.equal(owner.snapshot().stage,'jammed');
  };
  runPumpToJam();
  role='open-cover';foot={...point(role),domainId:secondMineDomainId};
  assert.equal(mine.pumpPrompt()?.role,'open-cover');assert.equal(mine.pressPump('open-cover'),true);
  assert.equal(owner.snapshot().stage,'cover-open');mine.sync();
  const cap=mine.group.getObjectByName('pump-removable-maintenance-lid'),debris=mine.group.getObjectByName('pump-blockage-stones');
  assert.ok(cap&&debris);assert.equal(cap!.visible,false);assert.equal(debris!.visible,true);
  role='strike-blockage';foot={...point(role),domainId:secondMineDomainId};
  assert.equal(mine.pressPump('strike-blockage'),true);assert.equal(owner.snapshot().repairHits,1);
  assert.equal(mine.pressPump('strike-blockage'),true);assert.equal(owner.snapshot().repairHits,2);
  assert.equal(mine.pressPump('strike-blockage'),true);assert.equal(owner.snapshot().stage,'blockage-cleared');
  role='reset-lever';foot={...point(role),domainId:secondMineDomainId};
  assert.equal(mine.pressPump('reset-lever'),true);assert.equal(owner.snapshot().stage,'running');
  assert.equal(owner.snapshot().repairedJams,1);assert.equal(owner.snapshot().repairHits,0);
  role='pump';foot={...point(role),domainId:secondMineDomainId};runPumpToJam();
  role='open-cover';foot={...point(role),domainId:secondMineDomainId};assert.equal(mine.pressPump('open-cover'),true);
  role='strike-blockage';foot={...point(role),domainId:secondMineDomainId};
  for(let i=0;i<3;i++)assert.equal(mine.pressPump('strike-blockage'),true);
  role='reset-lever';foot={...point(role),domainId:secondMineDomainId};assert.equal(mine.pressPump('reset-lever'),true);
  assert.equal(owner.snapshot().repairedJams,2,'the same maintenance loop can be repeated');
  const before=requests;connected=false;assert.equal(mine.pressPump('pump',true),false);assert.equal(mine.pumpPrompt(),undefined);
  h.mounted.sync();assert.equal(mine.pumpStats()?.runtimeAuthorized,false);
  connected=true;h.mounted.sync();foot={...foot,domainId:'underground/mine'};assert.equal(mine.pressPump('pump',true),false);
  foot={...foot,domainId:secondMineDomainId};certified=false;assert.equal(mine.pressPump('pump',true),false);assert.equal(requests,before);
 }finally{h.mounted.dispose()}
 assert.equal(parent.children.length,0);
});
