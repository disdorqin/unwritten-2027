import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../src/presence/server';
import {createAnonymousGuestLedger} from '../src/presence/anonymous-guest-ledger';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createUndergroundFirstShaftFileStore} from '../src/presence/underground-first-shaft-runtime';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
import {RECORD_BYTES} from '../src/presence/protocol';
import {createCableLineAuthority} from '../src/presence/cable-line-authority';
import {createMountedPresenceCablePolicy} from '../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {toSummitPresencePose} from '../src/shared/za22-summit-presence-domain';
import {createTerrainGrid} from '../tools/voxel-tavern/town-blockout/terrain';
import {createMountedZodiacRuntime} from '../src/presence/mounted-zodiac-runtime';
import {zodiacStarStoneIds,type StarStoneLocation,type ZodiacStarStoneSave} from '../src/shared/zodiac-star-stones';
import {townOfficeCellar as cellar,cellarToWorld} from '../src/shared/town-office-cellar';
import {buildTownOfficeLandmark} from '../tools/voxel-tavern/town-blockout/landmark-town-office';
import {readWalkGeometry} from '../tools/voxel-tavern/town-blockout/landmark-kit';
import {layout} from '../tools/voxel-tavern/town-blockout/terrain';
test('certify real mounted two-line services, use canonical clocks and support for board and exit',{timeout:180000},async()=>{
 const dawnEpoch=1795850000000;let now=dawnEpoch+1000;
 const authority=createCableLineAuthority(()=>now);
 const inventoryDir=await mkdtemp(join(tmpdir(),'unwritten-flight-mount-'));
 const inventory=createUndergroundInventoryStore(inventoryDir);
 const policy=await createMountedPresenceCablePolicy({authority,now:()=>now,dawnEpoch,undergroundInventory:inventory,firstShaft:{store:createUndergroundFirstShaftFileStore(inventoryDir),nightWindowOpen:()=>true},water:createUndergroundWaterState({dawnEpoch,now:()=>now}),interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined}});
 try{
  console.log('mounted authority certificate',policy.certification);
  assert.ok(policy.zodiacGeometry,'real office ring');
  console.log('mounted star sites',policy.zodiacGeometry.sites.map(s=>s.id),policy.zodiacGeometry.ring);
  for(const site of policy.zodiacGeometry.sites)assert.ok(policy.zodiacGeometry.supports(site.stand),site.id);
  assert.ok(policy.zodiacGeometry.sites.some(s=>s.id==='snake'));
  assert.ok(policy.zodiacGeometry.sites.some(s=>s.id==='monkey'),'actual crystal stone site is registered');
  assert.ok(policy.zodiacGeometry.sites.some(s=>s.id==='dog'),'actual forecourt plinth site is registered');
  assert.ok(policy.zodiacGeometry.sites.some(s=>s.id==='ox'),'actual forest chop point registered');
  const pig=policy.zodiacGeometry.sites.find(s=>s.id==='pig');assert.ok(pig?.preparation?.kind==='overnight','actual summit hut bed and stove registered');
  assert.ok(policy.zodiacGeometry.supports(pig.preparation.bed));
  assert.equal(pig.preparation.stay({...pig.preparation.bed,east:0}),false);
  // Same actual composed geometry, original single shared stone reducer.
  let ritualAt=dawnEpoch+360000,ritualSave:ZodiacStarStoneSave|undefined;
  const ritual=createMountedZodiacRuntime({geometry:policy.zodiacGeometry,store:{load:()=>ritualSave,save:s=>{ritualSave=structuredClone(s);return undefined}},now:()=>ritualAt,nightOpen:()=>true});
  const contact=(peerId:number,p:StarStoneLocation,yaw=0)=>({peerId,available:true,down:false,context:{principalId:String(peerId).repeat(32),domainId:p.layer,domainRevision:1,foot:{...p,yaw},now:ritualAt}});
  const tiger=policy.zodiacGeometry.sites.find(s=>s.id==='tiger');assert.ok(tiger?.preparation?.kind==='orbit','all eleven actual sites');
  assert.equal(policy.zodiacGeometry.sites.length,11);
  const center=tiger.preparation.center,stand=tiger.stand,radius=Math.hypot(center.east-stand.east,center.north-stand.north);
  const entryPath=[{layer:'town',east:50,north:195,height:10},{layer:'town',east:50,north:198.7,height:10.4},{layer:'town',east:50,north:199.7,height:10.8},{layer:'town',east:50,north:200.6,height:11.2},stand];
  // Measure continuous entry against the exact restored island treads.
  const islandModule=await import('../tools/voxel-tavern/town-blockout/mirror-lake-sculpture-island');
  const islandFixture=islandModule.createMirrorLakeSculptureIsland(()=>10)!;
  const islandFloors=readWalkGeometry(islandFixture.group).floors;
  for(const route of [entryPath,[...entryPath].reverse()]){
   let p=route[0]!;
   for(let j=1;j<route.length;j++){
    const a=route[j-1]!,b=route[j]!,count=Math.ceil(Math.hypot(a.east-b.east,a.north-b.north)/.05);
    for(let i=1;i<=count;i++){
     const t=i/count,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t;
     const height=Math.max(10,...islandFloors.filter(f=>Math.hypot(Math.max(0,f.min[0]!-east,east-f.max[0]!),Math.max(0,f.min[2]!+north,-north-f.max[2]!))<.27).map(f=>f.max[1]!));
     const next={layer:'town',east,north,height};assert.ok(policy.mountedGuestMotion.supportsStep('town',p,next),'island actual stairs '+JSON.stringify({p,next}));p=next;
    }
   }
  }
  islandFixture.dispose();
  const tigerC=contact(5,stand),tigerRevision=ritual.snapshot(tigerC).stones.find(s=>s.id==='tiger')!.revision;
  const begin={action:'prepare',id:'tiger',revision:tigerRevision},take={...begin,action:'pickup'};
  assert.equal(ritual.action(tigerC,take),false);assert.ok(ritual.action(tigerC,begin));assert.equal(ritual.action(tigerC,begin),false);
  ritualAt+=500;ritual.observe([contact(5,{...stand,east:stand.east+10})]);assert.equal(ritual.action(tigerC,take),false);
  assert.ok(ritual.action(tigerC,begin));
  let previous=stand;
  for(let i=1;i<=288;i++){
   const theta=i*Math.PI/48,p={...center,east:center.east+radius*Math.sin(theta),north:center.north-radius*Math.cos(theta)};
   assert.ok(policy.mountedGuestMotion.supportsStep('town',previous,p));
   ritualAt+=100;ritual.observe([contact(5,p)]);previous=p;
   if(i===192)assert.equal(ritual.action(contact(5,p),take),false,'two laps cannot collect');
  }
  assert.equal(ritual.snapshot(tigerC).sites.find(s=>s.id==='tiger')!.prepared,3);
  assert.ok(ritual.action(tigerC,take));assert.equal(ritual.action(contact(6,stand),take),false);
  console.log('actual tiger loop: 288 continuous supported samples and unique pickup');
  const ox=policy.zodiacGeometry.sites.find(s=>s.id==='ox')!;
  assert.ok(Math.abs(ox.stand.east-416.5)<.01&&Math.abs(ox.stand.north-229)<.01,'approved pine-camp chop datum');
  assert.equal(policy.zodiacGeometry.supports(ox.origin),false,'chopping prop blocks body at its core');
  const oxYaw=Math.atan2(ox.origin.east-ox.stand.east,ox.origin.north-ox.stand.north),oxC=contact(1,ox.stand,oxYaw);
  const oxRevision=ritual.snapshot(oxC).stones.find(s=>s.id==='ox')!.revision;
  const beat={action:'prepare',id:'ox',revision:oxRevision},pickOx={...beat,action:'pickup'};
  assert.equal(ritual.action(contact(1,ox.stand,oxYaw+Math.PI),beat),false);
  assert.equal(ritual.action(oxC,pickOx),false);assert.ok(ritual.action(oxC,beat));
  assert.equal(ritual.action(oxC,beat),false,'spam does not chop');
  ritualAt+=1000;assert.ok(ritual.action(oxC,beat));
  assert.equal(ritual.snapshot(oxC).sites.find(s=>s.id==='ox')!.prepared,1,'missed beat resets');
  for(let i=1;i<ox.steps;i++){ritualAt+=400;assert.ok(ritual.action(oxC,beat));}
  assert.ok(ritual.action(oxC,pickOx));assert.equal(ritual.action(contact(2,ox.stand,oxYaw),pickOx),false);
  const bed=pig.preparation.bed,bedC=contact(2,bed),stoveC=contact(2,pig.stand);
  const pigRevision=ritual.snapshot(bedC).stones.find(s=>s.id==='pig')!.revision;
  const rest={action:'prepare',id:'pig',revision:pigRevision},pickPig={...rest,action:'pickup'};
  assert.equal(ritual.action(stoveC,pickPig),false);
  assert.equal(ritual.action(stoveC,rest),false,'stove cannot manufacture a rest receipt');
  assert.ok(ritual.action(bedC,rest));
  ritualAt+=4000;ritual.observe([oxC,bedC]);assert.equal(ritual.snapshot(bedC).sites.find(s=>s.id==='pig')!.resting,false,'missing contact cancels rest');
  assert.ok(ritual.action(bedC,rest));
  while(ritualAt<dawnEpoch+600000){ritualAt+=1000;ritual.observe([oxC,contact(2,bed)]);}
  assert.equal(ritual.snapshot(bedC).sites.find(s=>s.id==='pig')!.prepared,1);
  // Actual hut path, retaining continuous support between bed and stove.
  const route=[bed,{...bed,east:bed.east+1.2},{...pig.stand,east:bed.east+1.2},pig.stand];
  for(let j=1;j<route.length;j++){
   const a=route[j-1]!,b=route[j]!,count=Math.ceil(Math.hypot(a.east-b.east,a.north-b.north)/.2);
   let prev=a;
   for(let i=1;i<=count;i++){
    const p={...b,east:a.east+(b.east-a.east)*i/count,north:a.north+(b.north-a.north)*i/count};
    assert.ok(policy.mountedGuestMotion.supportsStep('summit',prev,p),'actual hut walking support '+JSON.stringify(p));
    ritualAt+=100;ritual.observe([oxC,contact(2,p)]);prev=p;
   }
  }
  assert.ok(ritual.action(stoveC,pickPig));assert.equal(ritual.snapshot(stoveC).carried[0]?.id,'pig');
  assert.equal(ritual.authority.snapshot().firstKeyLit,false);
  const mouse=policy.zodiacGeometry.sites.find(s=>s.id==='mouse');
  assert.ok(mouse?.preparation?.kind==='guide','real cellar registered');
  const guide=mouse.preparation.entry,cellarContact=contact(3,mouse.stand);
  const mouseRevision=ritual.snapshot(contact(3,guide)).stones.find(s=>s.id==='mouse')!.revision;
  const ask={action:'prepare',id:'mouse',revision:mouseRevision},pickMouse={...ask,action:'pickup'};
  assert.equal(ritual.action(cellarContact,pickMouse),false);
  assert.equal(ritual.action(cellarContact,ask),false);
  assert.ok(ritual.action(contact(3,guide),ask));
  const officePlot=layout.plots.find(p=>p.id==='town-office')!,office=buildTownOfficeLandmark(officePlot);
  office.position.set(officePlot.origin[0],officePlot.origin[2],-officePlot.origin[1]);
  const floors=readWalkGeometry(office).floors,grid=createTerrainGrid();
  const cellarRoute=[cellar.guide,{x:6.3,y:.36,z:-6.8},{x:cellar.stair.x,y:.36,z:-6.8},{x:cellar.stair.x,y:-3,z:-1.9},{x:6.25,y:-3,z:-1.9},{x:6.25,y:-3,z:-5.3},cellar.stand].map(p=>({...cellarToWorld(p),layer:'town'}));
  let prev=guide,cellarSteps=0;
  for(const points of [cellarRoute,[...cellarRoute].reverse()]){
   for(let j=1;j<points.length;j++){
    const a=points[j-1]!,b=points[j]!,count=Math.ceil(Math.hypot(a.east-b.east,a.north-b.north)/.05);
    for(let i=1;i<=count;i++){
     const t=i/count,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t;
     let height=grid.heightAt(east,north);
     for(const f of floors)if(f.max[1]!<=prev.height+.43&&Math.hypot(Math.max(0,f.min[0]!-east,east-f.max[0]!),Math.max(0,f.min[2]!+north,-north-f.max[2]!))<.27)height=Math.max(height,f.max[1]!);
     const p={layer:'town',east,north,height};
     assert.ok(policy.mountedGuestMotion.supportsStep('town',prev,p),'mounted cellar path '+JSON.stringify({prev,p}));
     ritualAt+=100;ritual.observe([oxC,stoveC,contact(3,p)]);prev=p;cellarSteps++;
    }
   }
   if(points===cellarRoute)assert.ok(ritual.action(cellarContact,pickMouse));
  }
  assert.equal(ritual.snapshot(contact(3,guide)).carried[0]?.id,'mouse');
  console.log('actual forest rhythm, summit overnight and office cellar verified',cellarSteps);
  assert.equal(policy.zodiacGeometry.available?.('monkey'),false,'closed crystal gate cannot resonate');
  assert.ok(policy.zodiacGeometry.supports(policy.zodiacGeometry.ring));
  assert.ok(policy.zodiacGeometry.story,'real continuous plaza-to-ring mascot route');
  console.log('actual Xiaowei route samples',policy.zodiacGeometry.story.route.length);
  for(const [i,p] of policy.zodiacGeometry.story.route.entries()){assert.ok(policy.zodiacGeometry.supports(p));if(i)assert.ok(policy.mountedGuestMotion.supportsStep('town',policy.zodiacGeometry.story.route[i-1]!,p));}
  // Explicitly seeded isolated save: eleven historical deposits, not a claim of collecting them in this test.
  const ceremonyAt=ritualAt+180000;
  let finaleAt=ritualAt,finaleNight=false;
  let finaleSave:ZodiacStarStoneSave={version:1,now:finaleAt,goatRevealed:false,stones:zodiacStarStoneIds.map(id=>({id,revision:id==='goat'?0:2,phase:id==='goat'?'sealed':'in-ring'}))};
  const makeFinale=()=>createMountedZodiacRuntime({geometry:{...policy.zodiacGeometry!,story:{...policy.zodiacGeometry!.story!,nightAt:()=>finaleNight}},store:{load:()=>finaleSave,save:s=>{finaleSave=structuredClone(s);return undefined}},now:()=>finaleAt,nightOpen:()=>false,ceremonyStartAt:ceremonyAt});
  const finale=makeFinale(),witness=policy.zodiacGeometry.story.route[0]!,witnessC=contact(4,witness);
  const handoff={action:'handoff',id:'goat',revision:0};
  finale.observe([witnessC]);assert.equal(finale.snapshot(witnessC).story,undefined);
  assert.equal(finale.action(witnessC,handoff),false);
  finaleNight=true;finale.observe([witnessC]);
  assert.equal(finale.snapshot(witnessC).story?.phase,'approach');
  for(let i=0;i<1000&&finale.snapshot(witnessC).story?.phase==='approach';i++){finaleAt+=100;finale.observe([witnessC]);}
  assert.equal(finale.snapshot(witnessC).story?.phase,'resonance');
  assert.equal(finale.authority.snapshot().goatRevealed,true);assert.equal(finale.authority.snapshot().firstKeyLit,false);
  assert.equal(finale.action(witnessC,handoff),false);
  finaleAt+=4000;finale.observe([witnessC]);assert.equal(finale.snapshot(witnessC).story?.phase,'return');
  for(let i=0;i<1000&&finale.snapshot(witnessC).story?.phase==='return';i++){finaleAt+=100;finale.observe([witnessC]);}
  assert.equal(finale.snapshot(witnessC).story?.phase,'witness');
  assert.equal(finale.action(witnessC,handoff),false,'no early key even after resonance');
  const recovered=makeFinale();recovered.observe([witnessC]);assert.equal(recovered.snapshot(witnessC).story?.phase,'witness');
  finaleAt=ceremonyAt;recovered.observe([witnessC]);
  assert.equal(recovered.action(contact(4,policy.zodiacGeometry.ring),handoff),false,'remote handoff denied');
  assert.ok(recovered.action(witnessC,handoff));assert.equal(recovered.action(witnessC,handoff),false);
  assert.equal(recovered.authority.snapshot().ringCount,12);assert.equal(makeFinale().authority.snapshot().firstKeyLit,true);
  console.log('actual Xiaowei path, seeded eleven-ring reveal, ceremony witness and durable key verified');
  console.log('actual starport ground-roll certificate',policy.starport);
  const wing={east:366.62,north:1692.10,height:800,yaw:0};
  assert.equal(policy.supportsSummitWingClaim(wing),true,'actual mounted summit wing rack standing foot');
  assert.equal(policy.supportsSummitWingClaim({...wing,height:802}),false);
  assert.equal(policy.starport.domain,'mountain');
  assert.equal(policy.starport.assemblySupported,true);
  assert.equal(policy.starport.certificate.ok,true,JSON.stringify(policy.starport));
  assert.equal(typeof policy.createFlightRuntime,'function','real mounted flight world and assembly certificate');
  const iceFoot={east:478.05,north:77.43,height:12.12,yaw:0};
  assert.equal(policy.supportsIceRite('harvest',iceFoot),true,'real column stand');
  assert.equal(policy.supportsIceRite('harvest',{...iceFoot,height:14}),false);
  for(let e=461;e<478.05;e+=.2){
   const p={east:e,north:72,height:12.12},q={...p,east:Math.min(478.05,e+.2)};
   assert.ok(policy.mountedGuestMotion.supportsStep('town',p,q),'ice entrance '+e);
  }
  for(let n=72;n<77.43;n+=.2){
   const p={...iceFoot,north:n},q={...p,north:Math.min(77.43,n+.2)};
   assert.ok(policy.mountedGuestMotion.supportsStep('town',p,q),'ice column approach '+n);
  }
  const skyFoot={east:-14,north:-35,height:750,yaw:0};
  assert.ok(policy.sky.landingFoot(skyFoot),'actual sky landing lane');
  assert.ok(policy.mountedGuestMotion.supportsStep('sky',skyFoot,{...skyFoot,north:-34.5}));
  assert.equal(policy.mountedGuestMotion.supportsStep('sky',skyFoot,{...skyFoot,height:751}),false);
  assert.equal(policy.sky.landingFoot({...skyFoot,east:100}),undefined);
  assert.equal(policy.certification.front,true,JSON.stringify(policy.certification));
  assert.equal(policy.certification.rear,true,JSON.stringify(policy.certification));
  const principalId='1'.repeat(32),requestId='fixture-ride-0001';
  for(const line of [1,2] as const){
   // Isolated fixture exercising the existing reducer, not a production wake or plot grant.
   const domainId=line===1?'town':'summit';
   const service=policy.lines[line]!;
   const pose={east:12,north:12,height:12,yaw:0};
   const base={playerId:'1',principalId,requestId,line,cabin:0 as const,domainId,domainRevision:1,acceptedFoot:pose,acceptedAt:now,now,ride:undefined};
   assert.equal((await policy.resolveCableRideRequest({...base,action:'board'})).kind,'rejected');
   assert.ok(authority.applyEvent(line,{kind:'wake',impact:line===1?'sled':'night-window'}));
   for(let j=0;j<9;j++)assert.ok(authority.applyEvent(line,{kind:'strike-rust'}));
   assert.ok(authority.applyEvent(line,{kind:'pull-brake'}));assert.ok(authority.applyEvent(line,{kind:'pry-cable',effort:1}));
   for(let j=0;j<3;j++)assert.ok(authority.applyEvent(line,{kind:'tighten-cable'}));
   for(let j=0;j<4;j++){assert.ok(authority.applyEvent(line,{kind:'take-weight',index:j}));assert.ok(authority.applyEvent(line,{kind:'hang-weight',index:j}));}
   let success=false,boardingTime=0,ride:Parameters<typeof policy.resolveCableRidePose>[0]|undefined;
   let sawEmpty=false;
   for(let t=0;t<1800;t++,now+=1000){
    const foot=service.exit(0);if(!foot)continue;
    const local=line===2?toSummitPresencePose(foot):foot;if(!local)continue;
    const preview=policy.readCableStationScene!(domainId,local);
    if(preview?.cabins.length===2)sawEmpty=true; // No accepted passenger yet.
    const reply=await policy.resolveCableRideRequest({...base,now,acceptedAt:now,acceptedFoot:{...local,yaw:0},action:'board'});
    if(reply.kind==='accepted'&&'rideEpochMs'in reply){ride={rideId:'1'.repeat(32),line,cabin:0,domain:domainId,domainRevision:1,boardedAt:now,rideEpochMs:reply.rideEpochMs};boardingTime=now;success=true;break;}
   }
   assert.ok(sawEmpty,'empty car not visible to the station source on line '+line);
   assert.ok(success&&ride,'no real boarding on line '+line);
   const boarded=policy.resolveCableRidePose(ride)!;assert.ok(boarded);
   const observerFoot=service.exit(0)!;
   const observerWire=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domainId)!,observerFoot)!;
   const scene=policy.readCableStationScene!(domainId,observerWire);
   assert.ok(scene,'two-cabin station projection '+line);
   assert.equal(scene.epoch,ride.rideEpochMs);assert.equal(scene.line,line);
   for(const c of scene.cabins){
    const source=service.pose(c.cabin)!;
    assert.deepEqual({east:c.east,north:c.north,height:c.height},{east:source.east,north:source.north,height:source.height});
    assert.deepEqual(c.carView,source.carView);
   }
   assert.deepEqual(scene.cabins.map(c=>c.cabin),[0,1]);
   assert.equal(policy.readCableStationScene!('west',observerWire),undefined);
   assert.equal(policy.readCableStationScene!(domainId,{east:1,north:0,height:0}),undefined);
   if(line===2){assert.equal(boarded.yaw,0);assert.ok(Number.isFinite(boarded.carView?.heading));assert.equal(boarded.carView?.doorOpen,true);}
   else assert.equal(boarded.carView,undefined);
   assert.equal(policy.resolveCableRidePose({...ride,rideEpochMs:ride.rideEpochMs+1}),undefined);
   assert.equal((await policy.resolveCableRideRequest({...base,principalId:undefined,now,action:'board'})).kind,'rejected');
   let moved=false,exit=false;
   for(let t=0;t<1800;t++,now+=1000){
    const current=policy.resolveCableRidePose(ride);assert.ok(current);
    if(Math.hypot(current.east-boarded.east,current.north-boarded.north,current.height-boarded.height)>.5)moved=true;
    if(!moved||now-boardingTime<15000)continue;
    const rejected=await policy.resolveCableRideRequest({...base,action:'exit',now,acceptedAt:now,ride,acceptedFoot:pose});assert.equal(rejected.kind,'rejected');
    const accepted=await policy.resolveCableRideRequest({...base,action:'exit',now,acceptedAt:now,ride,acceptedFoot:current});
    if(accepted.kind==='accepted'&&'landing'in accepted){exit=true;break;}
   }
   assert.ok(moved&&exit,'no real exit on line '+line);
  }
  // Real server + disk checkpoint, isolated fixture at an actually certified dock.
  const service=policy.lines[1]!,motion=policy.mountedGuestMotion;
  const spawn=motion.initialFoot;
  assert.ok(motion.supportsStep('town',spawn,spawn));
  for(let e=224.3;e<254.6;e+=.4){const p={east:e,north:470,height:5.72},q={...p,east:e+.4};assert.ok(motion.supportsStep('town',p,q),`bridge east ${e}`);assert.ok(motion.supportsStep('town',q,p),`bridge west ${e}`);}
  assert.equal(motion.supportsStep('town',{east:239,north:470,height:5.72},{east:239,north:471.2,height:5.72}),false);
  assert.equal(motion.supportsStep('town',spawn,{...spawn,east:spawn.east+20}),false);
  const seam={east:300,north:668,height:347,yaw:0};
  const transfer=policy.worldTransferPolicies[0]!;
  const decision=await transfer.resolve({playerId:'1',principalId,requestId:'fixture-gate-0001',sourceDomain:'mountain',sourceRevision:0,acceptedPose:seam,targetDomain:'summit'},principalId);
  assert.equal(decision.kind,'accepted',JSON.stringify(decision));
  const forged=await transfer.resolve({playerId:'1',principalId,requestId:'fixture-gate-0002',sourceDomain:'mountain',sourceRevision:0,acceptedPose:spawn,targetDomain:'summit'},principalId);
  assert.equal(forged.kind,'rejected');
  // Genuine E0 handoff: survey the canonical shared carrier, not a fabricated spawn.
  const terrain=createTerrainGrid();let westSeam:typeof spawn|undefined;
  for(let n=5;n<530;n+=1){
   const p={east:0,north:n,height:terrain.heightAt(0,n),yaw:0};
   if(!motion.supportsStep('town',p,p)||!motion.supportsStep('west',p,p))continue;
   const w={...p,east:-.5},h=policy.westWalk.floorAt(w,p.height);
   if(h===undefined||!motion.supportsStep('west',p,{...w,height:h}))continue;
   westSeam=p;break;
  }
  assert.ok(westSeam,'actual west/town seam must have walkable approach');
  for(const [sourceDomain,targetDomain] of [['town','west'],['west','town']] as const){
   const result=await transfer.resolve({playerId:'1',principalId,requestId:'west-seam-0001',sourceDomain,sourceRevision:0,acceptedPose:westSeam,targetDomain},principalId);
   assert.equal(result.kind,'accepted',JSON.stringify(result));
   if(result.kind==='accepted')assert.deepEqual(result.landing,westSeam);
   const off=await transfer.resolve({playerId:'1',principalId,requestId:'west-seam-0002',sourceDomain,sourceRevision:0,acceptedPose:{...westSeam,east:sourceDomain==='west'?-.1:.1},targetDomain},principalId);
   assert.equal(off.kind,'rejected');
  }
  assert.equal(motion.supportsStep('west',westSeam,{...westSeam,height:westSeam.height+2}),false);
  console.log('certified actual town/west seam',westSeam);
  let dock:typeof spawn|undefined;
  for(let t=0;t<1800;t++,now+=1000){
   const p=service.exit(0);
   if(p&&service.board(p,0)&&motion.supportsStep('town',p,p)){dock={...p,yaw:0};break;}
  }
  assert.ok(dock,'certified dock with walking support');
  const dir=await mkdtemp(join(tmpdir(),'unwritten-mounted-'));
  let server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
  let ws:WebSocket|undefined;
  const frames:any[]=[];
  const wait=async (f:()=>any)=>{for(let i=0;i<250;i++){const v=f();if(v!==undefined)return v;await new Promise(r=>setTimeout(r,12));}throw Error('mounted frame timeout');};
  const boot=(initialFoot=dock!)=>createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mountain',domainId:'mountain'}],wallNow:()=>now,ceremonyStartAt:0,anonymousGuest:createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now}),cableLineAuthority:authority,mountedIcePalace:{inventory,supports:policy.supportsIceRite},resolveCableRideRequest:policy.resolveCableRideRequest,resolveCableRidePose:policy.resolveCableRidePose,mountedGuestMotion:{...motion,initialFoot},resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:policy.worldTransferPolicies})});
  const url=()=> 'http://127.0.0.1:'+server!.address().port;
  async function connect(cookie:string){frames.length=0;ws=new WebSocket(url().replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'mounted-fixture'}));return wait(()=>frames.find(f=>f.self));}
  function sendPose(p:typeof spawn,seq:number){const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(Math.round(p.east*100),2);b.writeUInt16LE(Math.round(p.north*100),4);b.writeUInt16LE(Math.round(p.height*100),6);b.writeUInt16LE(seq,10);ws!.send(b);}
  async function request(action:'board'|'exit',requestId:string){ws!.send(JSON.stringify({type:'event',kind:'cable-ride-request',action,line:1,cabin:0,requestId}));return wait(()=>frames.find(f=>f.requestId===requestId));}
  async function close(){if(ws){const ended=once(ws,'close');ws.terminate();await ended;ws=undefined;}await server?.close();server=undefined;}
  try{
   server=await boot();
   const issue=await fetch(url()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
   assert.equal(issue.status,204);const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
   const hello=await connect(cookie);assert.equal(hello.cableRideSupported,true);assert.deepEqual(hello.restoredWorldFoot,dock);
   sendPose(spawn,1);
   const correction=await wait(()=>frames.find(f=>f.type==='world-domain-motion-correction'));
   assert.ok(Math.hypot(correction.foot.east-dock.east,correction.foot.north-dock.north)<.02);
   sendPose(dock,2);await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
   const board=await request('board','mounted-board-0001');assert.equal(board.kind,'accepted',JSON.stringify(board));const ride=board.ride;assert.ok(ride);
   const boarded=policy.resolveCableRidePose(ride)!;
   for(let t=0;t<1800;t++,now+=1000){const p=policy.resolveCableRidePose(ride);if(p&&!service.exit(0)&&Math.hypot(p.east-boarded.east,p.north-boarded.north,p.height-boarded.height)>5)break;}
   assert.equal(service.exit(0),undefined);
   sendPose(dock,3);
   const denied=await request('exit','mounted-exit-0001');assert.equal(denied.kind,'rejected');assert.deepEqual(denied.ride,ride);
   await close();server=await boot();
   const restored=await connect(cookie);assert.deepEqual(restored.cableRide,ride);
   const car=policy.resolveCableRidePose(ride)!;
   assert.ok(Math.hypot(restored.restoredWorldFoot.east-car.east,restored.restoredWorldFoot.north-car.north,restored.restoredWorldFoot.height-car.height)<.03);
   for(let t=0;t<1800&&!service.exit(0);t++,now+=1000){}
   const landing=service.exit(0);assert.ok(landing);
   const exit=await request('exit','mounted-exit-0002');assert.equal(exit.kind,'accepted',JSON.stringify(exit));assert.equal(exit.ride,null);
   assert.ok(Math.hypot(exit.landing.east-landing.east,exit.landing.north-landing.north,exit.landing.height-landing.height)<.03);
   console.log('mounted WS + durable ledger: correction, board, moving exit rejection, restart, dock exit verified');
   // Separate anonymous visitor, initialized only in this test at the certified common seam.
   await close();server=await boot(westSeam);
   const westIssue=await fetch(url()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
   assert.equal(westIssue.status,204);const westCookie=westIssue.headers.get('set-cookie')!.split(';')[0]!;
   await connect(westCookie);
   async function cross(targetDomain:string,requestId:string){
    ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',targetDomain,requestId,landing:{east:100,north:100,height:100}}));
    return wait(()=>frames.find(f=>f.type==='world-domain-transfer-result'&&f.requestId===requestId));
   }
   sendPose(westSeam,1);await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
   const entered=await cross('west','mounted-west-enter-01');assert.equal(entered.kind,'accepted',JSON.stringify(entered));assert.equal(entered.domain,'west');
   assert.ok(Math.abs(entered.landing.east)<.001);
   const westRegistration=defaultPresenceWorldDomains.find(d=>d.id==='west')!;
   const p={...westSeam,east:-.5};const h=policy.westWalk.floorAt(p,p.height);assert.notEqual(h,undefined);
   const local=worldFootToPresenceLocal(westRegistration,{...p,height:h!})!;
   await new Promise(r=>setTimeout(r,200));sendPose({...local,yaw:0},3);
   await wait(()=>frames.find(f=>f.type==='world-domain-foot'&&f.domain==='west'&&Math.abs(f.foot.east+.5)<.02));
   assert.equal((await cross('town','mounted-west-away-01')).kind,'rejected');
   await close();server=await boot(westSeam);
   const recovered=await connect(westCookie);
   assert.equal(recovered.domainId??recovered.worldDomain??recovered.domain,'west',JSON.stringify(recovered));
   assert.ok(Math.abs(recovered.restoredWorldFoot.east+.5)<.011,'restore last accepted walking foot, not previous seam');
   const back=worldFootToPresenceLocal(westRegistration,westSeam)!;
   await new Promise(r=>setTimeout(r,200));sendPose({...back,yaw:0},5);
   await wait(()=>frames.find(f=>f.type==='world-domain-foot'&&f.domain==='west'&&Math.abs(f.foot.east)<.001));
   const returned=await cross('town','mounted-west-return-01');
   assert.equal(returned.kind,'accepted',JSON.stringify(returned));assert.equal(returned.domain,'town');assert.equal(returned.revision,entered.revision+1);
   console.log('mounted WS west: certified seam, forged landing ignored, actual west motion, off-seam rejection, restart, return verified');
   // Isolated starting position at the actual mounted ice column, not a production spawn override.
   await close();server=await boot(iceFoot);
   const iceIssue=await fetch(url()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
   assert.equal(iceIssue.status,204);const iceCookie=iceIssue.headers.get('set-cookie')!.split(';')[0]!;
   await connect(iceCookie);sendPose(iceFoot,1);await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
   ws!.send(JSON.stringify({type:'event',kind:'ice-palace-rite',requestId:'mounted-ice-harvest-01',rite:'harvest'}));
   const harvest=await wait(()=>frames.find(f=>f.type==='ice-palace-rite-result'&&f.requestId==='mounted-ice-harvest-01'));
   assert.equal(harvest.accepted,true,JSON.stringify(harvest));
   ws!.send(JSON.stringify({type:'event',kind:'ice-palace-rite',requestId:'mounted-ice-harvest-02',rite:'harvest'}));
   const exhausted=await wait(()=>frames.find(f=>f.type==='ice-palace-rite-result'&&f.requestId==='mounted-ice-harvest-02'));
   assert.equal(exhausted.accepted,false,JSON.stringify(exhausted));
   console.log('mounted WS ice: actual column harvest accepted and exhausted repeat denied');
  }finally{await close();await rm(dir,{recursive:true,force:true});}
 }finally{policy.dispose();await rm(inventoryDir,{recursive:true,force:true});}
});
