import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCableLineAuthority} from '../src/presence/cable-line-authority';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createAircraftFlight,type AircraftThrottle,type AircraftWorld} from '../src/shared/aircraft-flight';
import {createFlightThrust} from '../src/shared/flight-thrust';
import {createMountedPresenceCablePolicy} from '../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createGoalBSkyWingReturn} from '../tools/voxel-tavern/town-blockout/goal-b-sky-wing-return';
import type {SkyWingRecord} from '../src/shared/goal-b-sky-wing-wire';
import {createGoalBSkyWingClient} from '../tools/voxel-tavern/town-blockout/goal-b-sky-wing-client';
const clamp=(v:number)=>Math.max(-1,Math.min(1,v)),angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
test('GD full physical route against the actual GC mounted world, measure fixed step cost',{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-flight-profile-'));
 const start=performance.now(),now=()=>1795850001000;
 const policy=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch:now()-1000,undergroundInventory:createUndergroundInventoryStore(dir)});
 try{
  const a=policy.aircraft!;assert.ok(a?.certificate.ok);
  const timing={surfaceAt:0,sweep:0,surfaceCalls:0,sweepCalls:0};
  const world:AircraftWorld={...a.world,surfaceAt(...args){const t=performance.now();try{return a.world.surfaceAt(...args);}finally{timing.surfaceAt+=performance.now()-t;timing.surfaceCalls++;}},sweep(...args){const t=performance.now();try{return a.world.sweep(...args);}finally{timing.sweep+=performance.now()-t;timing.sweepCalls++;}}};
  const craft=createAircraftFlight(world,createFlightThrust(600));assert.ok(craft.launchRunway(true,a.runway.start,a.runway));
  const begin=performance.now(),cost:number[]=[];let stage='climb',high=347,cloud=false,above=false;
  for(let i=0;i<4000;i++){
   const p=craft.snapshot()!,at=p.point;let throttle:AircraftThrottle='full',pitch=1,turn=0;
   if(p.phase==='airborne'){
    high=Math.max(high,at.height);cloud||=p.airspace==='cloud-belt';above||=p.airspace==='above-clouds';
    if(stage==='climb'&&at.height>=810)stage='southwest';
    if(stage==='southwest'&&Math.hypot(at.east-170,at.north+175)<25)stage='west';
    if(stage==='west'&&Math.hypot(at.east+14,at.north+175)<30)stage='approach';
    if(stage==='climb')turn=1;
    else if(stage==='southwest'||stage==='west'){
     const target=stage==='southwest'?{east:170,north:-175}:{east:-14,north:-175};
     turn=clamp(2*angle(Math.atan2(target.east-at.east,target.north-at.north)-p.heading));throttle=at.height>776.5?'off':'full';pitch=.4;
    }else{turn=clamp(2.5*angle(Math.atan2(clamp((-14-at.east)/25)*.7,1)-p.heading));pitch=0;throttle='off';}
   }
   const t=performance.now(),next=craft.advance(.1,{throttle,pitch,turn})!;cost.push(performance.now()-t);
   if(i%250===0)console.log('physical',i,next.phase,next.point,'elapsed wall',Math.round(performance.now()-begin),'profile',JSON.stringify(timing));
   assert.equal(next.recovery,null,JSON.stringify(next));
   if(next.phase==='landed')break;
  }
  const result=craft.snapshot()!,sorted=[...cost].sort((a,b)=>a-b);
  console.log(JSON.stringify({mountMs:begin-start,totalMs:performance.now()-begin,meanMs:cost.reduce((a,b)=>a+b,0)/cost.length,p95Ms:sorted[Math.floor(sorted.length*.95)],maxMs:sorted.at(-1),ticks:cost.length,timing,high,cloud,above,result}));
  assert.ok(cloud&&above);assert.equal(result.phase,'landed');assert.equal(a.landing(result.point)?.domainId,'sky');
  const wing=createGoalBSkyWingReturn({sky:policy.sky,air:a.world,landing(p){
    const f=a.world.surfaceAt(p.east,p.north,0,p.height+.03);
    if(!f||f.kind==='water'||Math.abs(p.height-f.height)>.03)return;
    for(const domainId of ['town','mountain','west','summit'] as const)if(policy.mountedGuestMotion.supportsStep(domainId,{...p,yaw:0},{...p,yaw:0}))return {domainId,foot:{east:p.east,north:p.north,height:p.height}};
  }});
  const departure=wing.departure;assert.ok(departure,'real south opening');console.log('real wing departure',departure);
  assert.equal(wing.launch(false,departure),false);assert.equal(wing.launch(true,{...departure,north:departure.north+2}),false);
  assert.ok(wing.launch(true,departure),'physical opening and 15m drop');
  let wingNow=1000,stored:SkyWingRecord={domainRevision:4,revision:0,inputSequence:0,checkpoint:null},claimed=false;
  const source={east:departure.east,north:departure.north,height:departure.height,yaw:Math.PI};
  const id='isolated-authority-rider';
  const host={
    now:()=>wingNow,tickSeconds:()=>.1,canUseSnowWing:(p:string)=>p===id&&claimed,
    context:(p:string)=>p===id?{principalId:id,domainId:'sky',domainRevision:4,foot:source,fresh:true,connected:true}:undefined,
    read:(p:string)=>p===id?structuredClone(stored):undefined,
    commit(p:string,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean){if(p!==id||JSON.stringify(prior)!==JSON.stringify(stored)||!guard())return false;stored=structuredClone(next);return true;}
  };
  assert.ok(policy.createSkyWingRuntime);
  let runtime=policy.createSkyWingRuntime(host);
  assert.equal(await runtime.action(id,{action:'launch'}),false);claimed=true;
  assert.equal(await runtime.action(id,{action:'launch',height:750}),false);
  assert.ok(await runtime.action(id,{action:'launch'}));
  const client=createGoalBSkyWingClient(()=>true,()=>wingNow);
  client.join('sky',4);assert.ok(client.receive(runtime.snapshot(id,1)));assert.ok(client.locked());
  assert.equal(runtime.allowsTransfer(id,'town'),false);
  assert.equal(await runtime.action('foreign',{action:'launch'}),false);
  // Find a real unobstructed ground circle with a conservative landing
  // buffer. No collision owner is bypassed in order to choose a route.
  let clearing:{east:number;north:number}|undefined;
  outer:for(let n=72;n<=480;n+=32)for(let e=48;e<=592;e+=32){
   let safe=true;
   for(let dn=-24;dn<=24&&safe;dn+=6)for(let de=-24;de<=24&&safe;de+=6){
    if(Math.hypot(de,dn)>29)continue;
    const east=e+de,north=n+dn,f=a.world.surfaceAt(east,north,0,100);
    if(!f||f.kind==='water'||f.slopeDegrees>12){safe=false;continue;}
    const p={east,north,height:f.height,yaw:0};
    if(!policy.mountedGuestMotion.supportsStep('town',p,p)||a.world.sweep(p,{...p,height:p.height+36},1.9))safe=false;
   }
   if(safe){clearing={east:e,north:n};break outer;}
  }
  assert.ok(clearing,'supported real landing area');console.log('certified clearing',clearing);
  let mode='clear',peak=0;
  for(let i=0;i<6000;i++){
   const w=wing.snapshot().flight!;
   let turn=0;
   if(mode==='clear'&&w.north<-185)mode='turn';
   if(mode==='turn'){turn=-1;if(Math.abs(angle(w.heading))<.15)mode='cross';}
   if(mode==='cross'){
    const target={east:120,north:80};
    turn=clamp(2*angle(Math.atan2(target.east-w.east,target.north-w.north)-w.heading));
    if(w.north>=60)mode='town';
   }
   if(mode==='town'){
    const target={east:clearing.east-18.2,north:clearing.north-35};
    turn=clamp(2*angle(Math.atan2(target.east-w.east,target.north-w.north)-w.heading));
    if(Math.hypot(w.east-target.east,w.north-target.north)<6)mode='entry';
   }
   if(mode==='entry'){
    const target={east:clearing.east-18.2,north:clearing.north};
    turn=clamp(2*angle(Math.atan2(target.east-w.east,target.north-w.north)-w.heading));
    if(Math.hypot(w.east-target.east,w.north-target.north)<3)mode='circle';
   }
   if(mode==='circle'){
    const de=w.east-clearing.east,dn=w.north-clearing.north,r=Math.hypot(de,dn);
    const tangent=Math.atan2(de,dn)+Math.PI/2;
    const desired=tangent+Math.max(-.7,Math.min(.7,(r-18.2)*.08));
    turn=clamp(.95+2*angle(desired-w.heading));
   }
   wingNow+=100;
   // Actual mounted geometry, with an explicitly isolated CAS fixture.
   assert.ok(await runtime.action(id,{action:'controls',controls:{sequence:2*i+1,pitch:0,turn}}));
   if(i===800){
    const snap=runtime.snapshot(id,2000);runtime.disconnect(id);runtime=policy.createSkyWingRuntime(host);
    assert.deepEqual(runtime.snapshot(id,2000),snap);
    assert.equal(await runtime.action(id,{action:'controls',controls:{sequence:2*i+1,pitch:0,turn}}),false);
    assert.ok(await runtime.action(id,{action:'controls',controls:{sequence:2*i+2,pitch:0,turn}}));
   }
   assert.ok(await runtime.tick(id));
   const r=wing.tick(.1,{turn,pitch:0});peak=Math.max(peak,r.flight!.horizontalMetres);
   assert.deepEqual(stored.checkpoint?.engine.flight,wing.checkpoint()?.engine.flight);
   if(i%400===0||r.status!=='flying')console.log('wing',i,mode,JSON.stringify(r));
   if(r.status!=='flying')break;
  }
  const returned=wing.snapshot();assert.equal(returned.status,'landed',JSON.stringify(returned));assert.ok(returned.arrival);assert.ok(peak>1000);
  const packet=runtime.snapshot(id,3000)!;assert.equal(packet.arrivalDomain,'town');assert.ok(client.receive(packet));assert.equal(client.receive({...packet,domainRevision:3,version:3001}),false);
  const req={principalId:id,playerId:'peer',requestId:'gd-wing-land',sourceDomain:'sky',sourceRevision:4,acceptedPose:source,targetDomain:'town'};
  assert.equal((await runtime.transfer.resolve({...req,principalId:'foreign'},id)).kind,'rejected');
  assert.equal((await runtime.transfer.resolve({...req,targetDomain:'west'},id)).kind,'rejected');
  const accepted=await runtime.transfer.resolve(req,id);assert.equal(accepted.kind,'accepted');
  if(accepted.kind==='accepted')assert.deepEqual(accepted.landing,{...returned.arrival.foot,yaw:returned.flight!.heading});
  console.log('sky-wing runtime CAS and private client: actual mounted roundtrip, restored at tick 800, correct landing proposal');
 }finally{policy.dispose();await rm(dir,{recursive:true,force:true});}
});
