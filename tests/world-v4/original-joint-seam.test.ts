import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Group,Scene} from 'three';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountProductionRidge} from '../../tools/voxel-tavern/town-blockout/town-d-r30-production-ridge';
import {buildRailwayStation} from '../../tools/voxel-tavern/town-blockout/landmark-station';
import {createA31PublicSummitRoute} from '../../tools/voxel-tavern/town-blockout/town-a31-public-summit';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import {loadOriginalRearGround} from '../../src/client/engine/world/original-rear-ground';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const bytes=async(uri:string)=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer;
test('fixed front/rear exact support meets original joint gate, with same-foot isolated handoff and rollback',async()=>{
 const front=await loadOriginalFrontRidgeConnector({fetchBytes:bytes}),{registry,envelope}=await loadOriginalRearGround({fetchBytes:bytes});
 assert.equal(front.entryAllowed,false);assert.equal(envelope.entryAllowed,false);
 const grid=createTerrainGrid(),town=new Scene(),rail=createTownRailway(grid,()=>0),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n)),branch=buildCraterRailExtension(grid,west,rail.route.points);
 const hall=buildRailwayStation();hall.position.set(526,26,-329);town.add(rail.group,branch.group,hall);
 const ridge=mountProductionRidge(town,grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:true});
 const cableAuthority={state:()=>undefined,now:()=>undefined,daylight:()=>undefined,firstRun:{wokeAt:()=>undefined,openedAt:()=>undefined,dawnEpoch:()=>undefined}};
 const rear=createA31PublicSummitRoute({town,skyline:new Group(),now:()=>0,yieldFrame:async()=>{},cableAuthority});
 const index=new SupportIndex(),releases:(()=>void)[]=[];
 const q=(east:number,north:number,domainId:string)=>index.query({east,north,heightH:347.1,maxDrop:.2,domainId})?.topH;
 try{
  for(const t of front.manifest.tiles)releases.push(index.registerSurface(front.support.createProvider(t.id,t.scope)));
  for(const c of registry.chunks){
   const a=registry.sharedAssets![c.assetIds![0]],i=c.instances[0],raw=JSON.parse(readFileSync('public'+a.collision.uri,'utf8'));
   for(const s of toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform,{domainId:c.domainId}).surfaces)releases.push(index.registerSurface({...s,chunkId:c.chunkId,instanceId:i.instanceId}));
  }
  releases.push(index.registerSurface({id:'front-seam-original-obstacle',domainId:'mountain',bounds:{west:0,east:640,south:270,north:800,bottomH:0,topH:800},sample:()=>null,blocksBody:p=>ridge.blocked(p.east,p.north,p.standH,p.radius)}));
  releases.push(index.registerSurface({id:'rear-seam-original-obstacle',domainId:'summit',bounds:{west:-800,east:1400,south:666,north:2466,bottomH:0,topH:900},sample:()=>null,blocksBody:p=>rear.surveyedBlocked(p.east,p.north,p.standH,p.radius,p.bodyHeight)}));
  assert.equal(ridge.cloudSeam.domainReady,false);
  assert.equal(ridge.certifyPublicSeam(()=>undefined),false);
  assert(ridge.blocked(300,663.25,347));
  assert(await rear.prepare());assert(rear.seamReady());
  assert(await ridge.preparePublicFrontCable(cableAuthority,[rail.group,branch.group,hall],{yieldTask:async()=>{}}));
  let frontSamples=0,rearSamples=0;
  for(let n=662.5;n<=669;n+=.25)for(let e=298.75;e<=301.25;e+=.25){
   assert.equal(q(e,n,'mountain'),347);frontSamples++;
   if(n>=666.5){assert.equal(q(e,n,'summit'),347);assert.equal(rear.surveyedSupport(e,n),347);rearSamples++}
  }
  assert.equal(q(300,665,'summit'),undefined);
  const rearFoot=(e:number,n:number)=>{const y=q(e,n,'summit');return y!==undefined&&!rear.surveyedBlocked(e,n,y)?y:undefined};
  assert.equal(ridge.certifyPublicSeam((e,n)=>e===300&&n===668?undefined:rearFoot(e,n)),false);
  assert(ridge.blocked(300,663.25,347));
  assert(ridge.certifyPublicSeam(rearFoot),JSON.stringify(ridge.cloudSeam));
  assert(ridge.blocked(296.2,663.25,347));assert(!ridge.blocked(300,663.25,347));
  const path=ridge.terrace!.survey({east:324,north:655,height:347},{east:300,north:662.5,height:347},.4);
  assert(path.length>1);
  const sim=new LocalWalkSim(path[0],index);sim.setDomainId('mountain');
  let frames=0,metres=0;
  function walk(target:{east:number;north:number}){
   for(let k=0;k<10000;k++){
    const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.005)return;
    const mag=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),after=sim.update(1/60,{right:de/d*mag,forward:dn/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    frames++;metres+=Math.hypot(after.east-p.east,after.north-p.north);
    assert(after.grounded&&sim.blockedCount===0,JSON.stringify({target,p,after}));
    assert.equal(after.height,347);
   }
   assert.fail('walk limit');
  }
  for(const p of path.slice(1))walk(p);
  walk({east:300,north:668});
  const foot=sim.pose;
  assert(!rear.enterAt(foot,()=>false));assert.deepEqual(sim.pose,foot);
  // Isolated source callback only, never a production authorization.
  assert(rear.enterAt(foot,()=>true));sim.setDomainId('summit');assert.deepEqual(sim.pose,foot);
  walk({east:300,north:712});walk({east:300,north:668});
  const back=sim.pose;
  assert(!rear.leaveAt(back,()=>false));assert.deepEqual(sim.pose,back);
  assert(rear.leaveAt(back,()=>true));sim.setDomainId('mountain');assert.deepEqual(sim.pose,back);
  walk({east:300,north:662.5});for(const p of [...path].reverse().slice(1))walk(p);
  assert(Math.hypot(sim.pose.east-path[0].east,sim.pose.north-path[0].north)<.005);
  assert(!ridge.certifyPublicSeam(()=>undefined));assert(ridge.blocked(300,663.25,347));
  console.log('C_FIXED_JOINT_SEAM '+JSON.stringify({frontSamples,rearSamples,frames,metres,final:sim.pose,authority:'none'}));
 }finally{for(const release of releases.reverse())release();rear.dispose();ridge.dispose()}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
