import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountProductionRidge} from '../../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
import {LEGACY_FRONT_RIDGE_SOURCE as pin,prepareLegacyFrontRidgeSupport} from '../../src/client/engine/physics/legacy-front-ridge';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';

test('isolated original ridge obstacle + exact grid walk, no transfer or mount authority',async()=>{
 const grid=createTerrainGrid(),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
 const rail=createTownRailway(grid,()=>0),branch=buildCraterRailExtension(grid,west,rail.route.points);
 const ridge=mountProductionRidge(new Group(),grid,{loop:rail.route.points,branch:branch.samples});
 const source=await prepareLegacyFrontRidgeSupport(Uint8Array.from(readFileSync('public'+pin.supportUri)).buffer,pin.visualSha256);
 const index=new SupportIndex(),provider=source.createProvider('original-front-ridge',{west:0,east:640,south:270,north:800});
 const release=index.registerSurface({...provider,blocksBody:q=>ridge.blocked(q.east,q.north,q.standH,q.radius)});
 const capture=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json','utf8'));
 const rows=[];let totalFrames=0,totalDistance=0;
 try{
  assert.equal(ridge.transportReady,false);assert.equal(ridge.rearConnected,false);assert.equal(ridge.cloudSeam.domainReady,false);
  for(const road of capture.roads){
   for(const reverse of [false,true]){
    const points=reverse?[...road.points].reverse():road.points;
    const start=points[0],sim=new LocalWalkSim(start,index);sim.setDomainId('mountain');
    let frames=0,distance=0,maxError=0;let failure:unknown=null;
    outer:for(const p of points.slice(1)){
     for(let k=0;k<1000;k++){
      const before=sim.pose,de=p.east-before.east,dn=p.north-before.north,d=Math.hypot(de,dn);
      if(d<.005)break;
      const mag=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
      const after=sim.update(1/60,{right:de/d*mag,forward:dn/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      frames++;distance+=Math.hypot(after.east-before.east,after.north-before.north);
      const s=source.sample(after.east,after.north);
      if(s)maxError=Math.max(maxError,Math.abs(after.height-s.heightH));
      if(!s||!after.grounded||sim.blockedCount>0||!ridge.allowsUphill(before,after)){
       failure={target:p,before,after,blocked:sim.blockedCount,supported:!!s};break outer;
      }
      if(k===999){failure={target:p,after,reason:'iteration limit'};break outer;}
     }
    }
    const end=points.at(-1),arrived=Math.hypot(sim.pose.east-end.east,sim.pose.north-end.north)<.005;
    rows.push({road:road.index,reverse,frames,distance,maxError,arrived,failure});totalFrames+=frames;totalDistance+=distance;
   }
  }
  console.log('C_RIDGE_WALK '+JSON.stringify({rows,totalFrames,totalDistance}));
  assert(rows.every(r=>r.arrived&&!r.failure),'original route traversal incomplete: retain closed candidate');
 }finally{release();ridge.dispose();}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
