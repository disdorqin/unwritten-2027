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
 }finally{policy.dispose();await rm(dir,{recursive:true,force:true});}
});
