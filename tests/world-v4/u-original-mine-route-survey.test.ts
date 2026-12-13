import assert from 'node:assert/strict';
import test from 'node:test';
import {firstFallBed} from '../../src/client/engine/world/first-fall-landing';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {surveyOriginalMineRoutes,compactSurveyChain} from './original-mine-route-survey';
const domain='underground/mine';
test('survey the mounted original first-mine physical network from the first bed, retaining exact V/S policy',async()=>{
 const {rows,step,reachable,support,mine,release}=await surveyOriginalMineRoutes();
 try{
  console.log('U_ORIGINAL_MINE_ROUTE_SURVEY '+JSON.stringify({gridStep:step,reachable,targets:rows.map(({name,closestMetres,closest,chain})=>({name,closestMetres,closest,steps:chain.length}))}));
  for(const row of rows)assert(row.closestMetres<.2,row.name+' approach unreachable on source grid');
  const sim=new LocalWalkSim(firstFallBed,support);sim.setDomainId(domain);sim.bindMinePosture(mine.camp.usesOriginalLow);
  let walked=0;
  for(const row of rows){const chain=compactSurveyChain(row.chain);assert(chain.length<=row.chain.length);for(const target of [...chain.slice(1),...chain.slice(0,-1).reverse()]){
   for(let i=0;i<180;i++){const p=sim.pose,e=target.east-p.east,n=target.north-p.north,d=Math.hypot(e,n);if(d<.003)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const next=sim.update(1/60,{forward:n/d*m,right:e/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    walked+=Math.hypot(next.east-p.east,next.north-p.north);assert(next.grounded);assert.equal(sim.blockedCount,0,JSON.stringify({target,next}));}
   assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.003);
  }
  }
  console.log('U_ORIGINAL_MINE_ROUTE_REPLAY '+JSON.stringify({walked,blocked:sim.blockedCount,roundTrips:rows.length,scope:'isolated actual source providers; no inventory, network or browser claim'}));
 }finally{release();}
});
