import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {mountSkyCity} from '../../tools/voxel-tavern/town-blockout/sky-city';
import {buildSkyCityIsland} from '../../tools/voxel-tavern/town-blockout/sky-city-island';
import {buildSkyCityTower} from '../../tools/voxel-tavern/town-blockout/sky-city-tower';
import {buildSkyObservatoryHall} from '../../tools/voxel-tavern/town-blockout/sky-city-observatory-hall';
import {createOriginalSkyCorePolicy,leaseOriginalSkyCoreSupport,verifyOriginalSkyCorePolicy,type OriginalSkyCorePolicy} from '../../src/client/engine/physics/original-sky-core';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const raw=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8')) as OriginalSkyCorePolicy;
const close=(a:number|undefined,b:number|undefined)=>a===undefined||b===undefined?assert.equal(a,b):assert.ok(Math.abs(a-b)<1e-9,JSON.stringify({a,b}));
test('old Sky City policy is deterministic and bound to original geometry and six source hashes',async()=>{
 const bytes=new Uint8Array(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json'));
 assert.deepEqual(await verifyOriginalSkyCorePolicy(bytes.buffer),raw);
 bytes[10]^=1;await assert.rejects(verifyOriginalSkyCorePolicy(bytes.buffer),/hash mismatch/);
 const result=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/legacy-sky-core-policy-review.mjs'],{encoding:'utf8',maxBuffer:1024*1024}));
 assert.deepEqual(result.policy,raw);
 assert.deepEqual(result.stats,{lip:49,rails:46,treeSegments:46,buildingSolids:90,districtSolids:256,towerSolids:4,hallSolids:35,towerSteps:46,hallSteps:25});
});
test('pure S policy matches old actual island, combined obstacle, tower and hall source',()=>{
 const next=createOriginalSkyCorePolicy(raw),legacy=mountSkyCity(new Group(),false,false),island=buildSkyCityIsland(false),tower=buildSkyCityTower(),hall=buildSkyObservatoryHall();
 legacy.show('full');const old=legacy.footModel()!;
 let edge=0,obstacle=0,vertical=0;
 try{
 for(let x=-67;x<=67;x+=1.13)for(let z=-67;z<=67;z+=1.17){
  for(const radius of [0,.27,.28,.55]){assert.equal(next.supports(x,z,radius),island.supports(x,z,radius),JSON.stringify({x,z,radius}));edge++;}
  for(const y of [0,.42,1.4,4.055,13.8,15]){assert.equal(next.blocked(x,z,y,.28),old.obstructs(x,z,y,.28),JSON.stringify({x,z,y}));obstacle++;}
 }
 for(let x=-10;x<=10;x+=.23)for(let z=-45;z<=-25;z+=.29)for(const y of [0,1.2,3,6,9,12,13.8,15]){
  close(next.towerSupportAt(x,z,y),tower.supportAt(x,z,y));vertical++;
 }
 for(let x=10.9;x<=21.1;x+=.18)for(let z=-10.1;z<=-1.9;z+=.19)for(const y of [0,.16,.64,1.28,2.56,3.84,4,4.055]){
  close(next.hallSupportAt(x,z,y),hall.supportAt(x,z,y));vertical++;
 }
 console.log('C_SKY_POLICY_PARITY '+JSON.stringify({edge,obstacle,vertical}));
 }finally{legacy.dispose();for(const c of [island,tower,hall])c.group.traverse((n:any)=>{n.geometry?.dispose();if(n.material)for(const m of Array.isArray(n.material)?n.material:[n.material])m.dispose();if(n.isInstancedMesh)n.dispose()})}
});
test('old tower, dorm and observatory routes use actual shared S and public walk controller',()=>{
 const support=new SupportIndex(),release=leaseOriginalSkyCoreSupport(support,raw,'sky','original-core-review');
 try{
  const h=raw.hall,steps=Array.from({length:h.stairSteps},(_,k)=>{
   const angle=h.stairStartAngle+(k+.5)*Math.PI*2/h.stairSteps;
   return [h.stairX+h.stairRadius*Math.cos(angle),(k+1)*h.stairRise,h.stairZ+h.stairRadius*Math.sin(angle)] as const;
  });
  const bridge=[h.bridgeStartX+h.bridgeLength*Math.cos(h.bridgeAngle),h.upperY,h.bridgeStartZ+h.bridgeLength*Math.sin(h.bridgeAngle)] as const;
  const hallRoute=[[16,0,1] as const,[16,0,-2.75] as const,...steps,bridge,[18,h.upperY,-6] as const];
  const routes=[raw.dormRoute,raw.tower.route,hallRoute];let frames=0,metres=0;
  for(const route of routes){
   const [x,y,z]=route[0]!,sim=new LocalWalkSim({east:x,north:-z,height:750+y},support);sim.setDomainId('sky');
   for(const [e,h,z] of [...route.slice(1),...route.slice(0,-1).reverse()]){
    const n=-z;
    for(let k=0;k<3000;k++){
     const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
     const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
     assert.equal(sim.blockedCount,0,JSON.stringify({target:[e,h,n],p,q}));
    }
    assert.ok(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005,JSON.stringify(sim.pose));
    assert.ok(Math.abs(sim.pose.height-(750+h))<=.31,JSON.stringify({target:[e,h,n],pose:sim.pose}));
   }
   assert.equal(sim.pose.height,750);
  }
  assert.equal(support.query({east:0,north:0,heightH:750.2,maxDrop:.5,domainId:'sky'}),null);
  assert.equal(support.query({east:0,north:34.65,heightH:764,maxDrop:.3,domainId:'town'}),null);
  assert.ok(support.bodyBlocked({east:0,north:36.75,standH:763.8,radius:.27,domainId:'sky'}));
  const foot={east:16,north:2.75,standH:750,radius:.27,maxStep:.43,domainId:'sky'};
  assert.equal(support.queryAuthoredWalk(foot),750);
  assert.equal(support.queryAuthoredWalk({...foot,domainId:'town'}),undefined);
  const other=leaseOriginalSkyCoreSupport(support,raw,'sky','conflicting-review');
  assert.equal(support.queryAuthoredWalk(foot),null);
  other();assert.equal(support.queryAuthoredWalk(foot),750);
  assert.equal(support.queryAuthoredWalk({...foot,east:0,north:0}),null);
  console.log('C_SKY_POLICY_ROUTES '+JSON.stringify({frames,metres,blocked:0,providers:support.diagnostics.analyticSurfaces}));
 }finally{release();assert.equal(support.diagnostics.analyticSurfaces,0)}
});
