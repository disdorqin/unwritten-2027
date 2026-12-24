import test from 'node:test';
import assert from 'node:assert/strict';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createLegacyTownTerrainSupportFactory,LEGACY_TOWN_TERRAIN_SOURCES} from '../../src/client/engine/physics/legacy-town-terrain';
import {LocalWalkSim,advanceWalkFrame} from '../../src/client/engine/player/walk-sim';
const idle={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
test('descending jump cannot enter a higher centre-owned terrain surface below its top',()=>{
 const s=new SupportIndex();
 s.registerSurface({id:'original-continuous-town-test',domainId:'town',centreFootOnly:true,
   bounds:{west:-4,east:4,south:-4,north:4,bottomH:4,topH:6},
   sample:(_e,n)=>({heightH:n<0?5:5.4,normal:[0,0,1]})});
 const sim=new LocalWalkSim({east:0,north:-.06,height:5},s);sim.setDomainId('town');
 advanceWalkFrame(sim,1/60,{...idle,jumpPressed:true});
 let peak=5;
 for(let i=0;i<100;i++){advanceWalkFrame(sim,1/60,idle);peak=Math.max(peak,sim.pose.height);if(peak>6.1&&sim.pose.height<5.3)break;}
 const before=sim.pose;assert(!before.grounded&&before.height>5&&before.height<5.3);
 // Player tries to move into the higher surface while already descending
 // beneath its top. Prior host accepted this horizontal step and missed the
 // later vertical sweep entirely.
 advanceWalkFrame(sim,1/60,{...idle,forward:1});
 for(let i=0;i<100&&!sim.pose.grounded;i++)advanceWalkFrame(sim,1/60,idle);
 assert(sim.pose.grounded,JSON.stringify(sim.pose));
 assert(sim.pose.north<0&&Math.abs(sim.pose.height-5)<.0001,JSON.stringify(sim.pose));
});

test('normal jump over same raised terrain still lands on it after clearing its top',()=>{
 const s=new SupportIndex();
 s.registerSurface({id:'original-continuous-town-test',domainId:'town',centreFootOnly:true,
  bounds:{west:-4,east:4,south:-4,north:4,bottomH:4,topH:6},
  sample:(_e,n)=>({heightH:n<0?5:5.4,normal:[0,0,1]})});
 const sim=new LocalWalkSim({east:0,north:-.06,height:5},s);sim.setDomainId('town');
 advanceWalkFrame(sim,1/60,{...idle,jumpPressed:true});
 for(let i=0;i<30;i++)advanceWalkFrame(sim,1/60,{...idle,forward:1});
 for(let i=0;i<100&&!sim.pose.grounded;i++)advanceWalkFrame(sim,1/60,idle);
 assert(sim.pose.grounded&&sim.pose.north>0&&Math.abs(sim.pose.height-5.4)<.0001,JSON.stringify(sim.pose));
});

test('actual original town west approach grid: descending jump cannot move below the next uphill triangle',()=>{
 // Source coordinates are inside original-town-west-approach (E1.8..60.885,
 // N140..220), not an invented collision floor or lowered visual.
 const provider=createLegacyTownTerrainSupportFactory()({chunkId:'original-town-west-approach',bounds:{west:1.8,east:60.88499999791384,south:140,north:220,bottomH:-40,topH:200},sourceCanonicalIds:LEGACY_TOWN_TERRAIN_SOURCES});
 const east=25.15,north=219,height=provider.sample(east,north)!.heightH;
 const nextHeight=provider.sample(east,north+.125)!.heightH;
 assert(nextHeight-height>.06);
 const support=new SupportIndex();support.registerSurface(provider);
 const sim=new LocalWalkSim({east,north,height},support);sim.setDomainId('town');
 advanceWalkFrame(sim,1/60,{...idle,jumpPressed:true});
 for(let i=0;i<39;i++)advanceWalkFrame(sim,1/60,idle);
 advanceWalkFrame(sim,1/300,idle);
 assert(!sim.pose.grounded&&sim.pose.height<nextHeight&&sim.pose.height>height,JSON.stringify(sim.pose));
 advanceWalkFrame(sim,1/60,{...idle,forward:1});
 for(let i=0;i<100&&!sim.pose.grounded;i++)advanceWalkFrame(sim,1/60,idle);
 assert(sim.pose.grounded&&Math.abs(sim.pose.height-provider.sample(sim.pose.east,sim.pose.north)!.heightH)<.0001,JSON.stringify(sim.pose));
 assert(sim.pose.north<north+.125);
});
