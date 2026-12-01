import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3,InstancedMesh,Matrix4,Box3} from 'three';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road.js';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host.js';
import {createUndergroundWaterState} from '../src/presence/underground-water-state.js';
import {r30InterlayerLiftSite as site,splitR30LiftAperture,sampleR30InterlayerRide,r30InterlayerRiderView,type R30InterlayerRide} from '../tools/voxel-tavern/town-blockout/town-c-r30-interlayer-lift.js';
const ride:R30InterlayerRide={id:1,linkId:'mine1-mine2-lift',riderId:'accepted-test-rider',fromDomain:site.upper.domainId,toDomain:site.lower.domainId,departedAt:1000,travelMs:25000};
test('49m shaft station models align to the registered feet and preserve a real walkable approach',()=>{
 const parent=new Group(),road=mountWestCraterRoad(260,()=>10.7773),water=createUndergroundWaterState({dawnEpoch:0,now:()=>0});
 let domain=site.upper.domainId;
 const h=mountUndergroundDomainHost({parent,road,waterBridge:{readWaterSnapshot:()=>water.tonight()},
 readAcceptedDomainFoot:()=>({domainId:domain,...(domain===site.upper.domainId?site.upper.foot:site.lower.foot)})});
 assert.equal(h.kind,'ready');if(h.kind!=='ready')assert.fail();
 try{
  const lift=h.interlayerLift!;
  assert.ok(lift.parts>300);assert.equal(site.depth,49);assert.equal(lift.bore.visible,false);
  h.mounted.sync();parent.updateMatrixWorld(true);
  const p=lift.upper.getWorldPosition(new Vector3()),q=lift.lower.getWorldPosition(new Vector3());
  assert.ok(Math.hypot(p.x-site.upper.foot.east,p.y-site.upper.foot.height,p.z+site.upper.foot.north)<1e-6);
  assert.ok(Math.hypot(q.x-site.lower.foot.east,q.y-site.lower.foot.height,q.z+site.lower.foot.north)<1e-6);
  for(let i=0;i<=20;i++){
   const a=site.approach.upper,b=site.upper.foot,e=a.east+(b.east-a.east)*i/20,n=a.north+(b.north-a.north)*i/20;
   assert.equal(h.passageAt(e,n)?.floor,-91);
  }
  assert.ok(h.deepHost.supportsArrival(site.lower.domainId,site.lower.foot));
  domain=site.lower.domainId;h.mounted.sync();
  assert.equal(lift.lower.visible,true);assert.equal(lift.upper.visible,false);
  for(let i=0;i<=20;i++){
   const a=site.approach.lower,b=site.lower.foot,e=a.east+(b.east-a.east)*i/20,n=a.north+(b.north-a.north)*i/20;
   assert.equal(h.deepHost.passageAt(domain,e,n)?.floor,-140);
  }
  assert.equal(lift.present(ride,13500,false),undefined);assert.equal(lift.bore.visible,false);
  assert.equal(lift.present(ride,13500,true)?.height,-115.5);assert.ok(lift.bore.visible);
  const matrix=new Matrix4(),inverse=lift.lower.matrixWorld.clone().invert();
  // The lower receiving chamber must have no lintel, hoist or other
  // visible overhead obstacle in the actual travelling cage envelope.
  lift.lower.traverse(node=>{
   if(!(node instanceof InstancedMesh))return;
   for(let i=0;i<node.count;i++){
    node.getMatrixAt(i,matrix);
    const bounds=new Box3();
    for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5])
     bounds.expandByPoint(new Vector3(x,y,z).applyMatrix4(matrix).applyMatrix4(node.matrixWorld).applyMatrix4(inverse));
    if(bounds.max.y>2.40)assert.ok(bounds.max.x<=-.94||bounds.min.x>=.94||bounds.max.z<=-.94||bounds.min.z>=.94,'lower station overhead intersects actual cage sweep');
   }
  });
  for(const elapsed of [0,325,650,12500,24350,24675,24999]){
   const cue=lift.present(ride,ride.departedAt+elapsed,true)!;parent.updateMatrixWorld(true);
   if(elapsed<650)assert.equal(cue.height,site.upper.foot.height);
   if(elapsed>24350)assert.equal(cue.height,site.lower.foot.height);
   const frame=lift.cage.matrixWorld.clone().invert();
   lift.cage.traverse(node=>{
    if(!(node instanceof InstancedMesh))return;
    for(let i=0;i<node.count;i++){
     node.getMatrixAt(i,matrix);
     for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
      const p=new Vector3(x,y,z).applyMatrix4(matrix).applyMatrix4(node.matrixWorld).applyMatrix4(frame);
      assert.ok(Math.abs(p.x)<.95&&Math.abs(p.z)<.95,'cage exceeds original 2.2m aperture');
     }
    }
   });
   assert.equal(lift.doors.filter(d=>Math.abs(d.rotation.y)>1e-8).length,elapsed<650||elapsed>24350?2:0);
  }
  assert.equal(lift.present(ride,26000,true)?.arrived,true);assert.equal(lift.cage.visible,true);
  parent.updateMatrixWorld(true);
  assert.ok(Math.abs(lift.cage.getWorldPosition(new Vector3()).y+.12-site.lower.foot.height)<1e-6);
  assert.equal(lift.doors.filter(d=>Math.abs(d.rotation.y)>1e-8).length,2);
  const dock=site.lower.foot;
  assert.equal(lift.blocks(site.lower.domainId,dock),false);
  const edge=new Vector3(.65,.12,0).applyMatrix4(lift.cage.matrixWorld);
  assert.equal(lift.blocks(site.lower.domainId,{east:edge.x,north:-edge.z,height:edge.y}),true);
  lift.showDomain(site.upper.domainId);assert.equal(lift.cage.visible,false);
  lift.showDomain(site.lower.domainId);assert.equal(lift.cage.visible,true);
  assert.equal(lift.present(undefined,26001,false),undefined);
  assert.equal(lift.cage.visible,false);
  assert.equal(lift.blocks(site.lower.domainId,{east:edge.x,north:-edge.z,height:edge.y}),false);
 }finally{h.mounted.dispose()}
 assert.equal(parent.children.length,0);
});
test('accepted rider eye follows the actual cage without granting a new foot',()=>{
 const foot=Object.freeze({domainId:site.upper.domainId,...site.upper.foot});
 assert.equal(r30InterlayerRiderView(ride,13500,'wrong-rider',foot,true),undefined);
 assert.equal(r30InterlayerRiderView(ride,13500,ride.riderId,foot,false),undefined);
 assert.equal(r30InterlayerRiderView(ride,13500,ride.riderId,{...foot,east:foot.east+.41},true),undefined);
 assert.equal(r30InterlayerRiderView(ride,13500,ride.riderId,{...foot,height:-115.5},true),undefined);
 const parent=new Group(),road=mountWestCraterRoad(260,()=>10.7773),water=createUndergroundWaterState({dawnEpoch:0,now:()=>0});
 let accepted=foot as {domainId:string;east:number;north:number;height:number},now=1000,live:R30InterlayerRide|undefined=ride,certified=true;
 const h=mountUndergroundDomainHost({parent,road,waterBridge:{readWaterSnapshot:()=>water.tonight()},readAcceptedDomainFoot:()=>accepted,interlayerRide:{read:()=>live,now:()=>now,lowerOpeningCertified:()=>certified,readPlayerId:()=>ride.riderId}});
 assert.equal(h.kind,'ready');if(h.kind!=='ready')assert.fail();
 try{
  const art=h.interlayerLift!;
  for(const t of [1000,1650,13500,25350,26000]){
   now=t;h.mounted.sync();parent.updateMatrixWorld(true);
   const view=h.interlayerView();assert.ok(view);
   const body=art.cage.getWorldPosition(new Vector3());
   assert.ok(art.cage.visible);
   assert.ok(Math.abs(view.eye.height-body.y-.12-1.6)<1e-6);
   assert.ok(Math.hypot(view.eye.east-body.x,view.eye.north+body.z)<1e-6);
   assert.deepEqual(accepted,foot);
   assert.equal(h.domainPassageAt(site.lower.domainId,site.lower.foot.east,site.lower.foot.north),undefined);
  }
  assert.equal(h.interlayerView()?.arrived,true);
  assert.equal(art.lower.visible,true);
  assert.ok(h.deepHost.mounted?.group.visible);
  live=undefined;h.mounted.sync();assert.equal(h.interlayerView(),undefined);assert.equal(art.cage.visible,false);assert.equal(art.lower.visible,false);
  live=ride;certified=false;h.mounted.sync();assert.equal(h.interlayerView(),undefined);
  certified=true;accepted={domainId:site.lower.domainId,...site.lower.foot};h.mounted.sync();assert.equal(h.interlayerView(),undefined);
 }finally{h.mounted.dispose()}
});
test('aperture leaves 4 nonoverlapping shell strips and accepted travel never changes the endpoint',()=>{
 const rect={minX:-6,maxX:6,minZ:0,maxZ:24},hole={minX:-1.1,maxX:1.1,minZ:.9,maxZ:3.1};
 const parts=splitR30LiftAperture(rect,hole);
 assert.equal(parts.length,4);assert.ok(Math.abs(parts.reduce((sum,p)=>sum+(p.maxX-p.minX)*(p.maxZ-p.minZ),0)-(288-4.84))<1e-8);
 assert.equal(sampleR30InterlayerRide(ride,999),undefined);
 assert.equal(sampleR30InterlayerRide({...ride,toDomain:'west'},13500),undefined);
 assert.equal(sampleR30InterlayerRide(ride,1000)?.height,-91);
 assert.equal(sampleR30InterlayerRide(ride,26000)?.height,-140);
 assert.equal(sampleR30InterlayerRide({...ride,fromDomain:ride.toDomain,toDomain:ride.fromDomain},26000)?.height,-91);
});
