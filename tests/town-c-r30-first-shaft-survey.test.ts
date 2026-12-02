import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Raycaster,Vector3} from 'three';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road.js';
import {mountUndergroundDomainHost} from '../tools/voxel-tavern/town-blockout/underground-domain-host.js';
import type {Box} from '../tools/voxel-tavern/town-blockout/landmark-kit.js';

test('C-J03 measures existing shaft approach and pool, without certifying a sealed bore',()=>{
 const road=mountWestCraterRoad(260,()=>10.7773),parent=new Group();
 const host=mountUndergroundDomainHost({parent,road});
 assert.equal(host.kind,'ready');if(host.kind!=='ready')assert.fail();
 try{
  const c=host.shaftContract;
  assert.equal(c.kind,'ready');if(c.kind!=='ready')assert.fail();
  road.group.updateMatrixWorld(true);parent.updateMatrixWorld(true);
  const surface=road.group.getObjectByName('meteor-crater-walk-mesh');
  const water=host.mounted.group.getObjectByName('underground-mine-water');
  const rock=host.mounted.group.getObjectByName('underground-mine-rock');
  assert.ok(surface&&water&&rock);
  const down=new Vector3(0,-1,0);
  const hits=(object:typeof surface,e:number,n:number,h:number)=>new Raycaster(new Vector3(e,h,-n),down,0,8).intersectObject(object,false);
  const s=c.surface.shaft,p=c.firstMine.entry;
  const cover=road.group.getObjectByName('meteor-crater-sealed-well');assert.ok(cover);
  assert.equal(hits(surface,s.east,s.north,s.height+1).length,0,'the original bowl already has an opening');
  const center=hits(cover,s.east,s.north,s.height+1)[0];
  assert.ok(center);assert.ok(Math.abs(center.point.y-s.height)<.025,'the separate cover is still physically sealed');
  const bed=host.passageAt(p.east,p.north);
  assert.ok(bed&&bed.zone==='pool');assert.ok(Math.abs(bed.floor+bed.waterDepth-p.height)<.001);
  const wet=hits(water,p.east,p.north,p.height+1)[0];
  assert.ok(wet);assert.ok(Math.abs(wet.point.y-p.height)<.025);
  const dryBed=hits(rock,p.east,p.north,p.height-.05).find(h=>Math.abs(h.point.y-bed.floor)<.025);
  assert.ok(dryBed,'actual bed geometry');
  const ringRadius=55/30+.35, bodyRadius=.27, boxes=road.group.userData.colliders as Box[];
  const ring=[];
  for(let i=0;i<32;i++){
   const theta=i*2*Math.PI/32,e=s.east+ringRadius*Math.cos(theta),n=s.north+ringRadius*Math.sin(theta),h=road.heightAt(e,n);
   if(h===undefined||road.fenceBlocks(e,n,h,bodyRadius))continue;
   if(boxes.some(b=>e+bodyRadius>b.min[0]&&e-bodyRadius<b.max[0]&&-n+bodyRadius>b.min[2]&&-n-bodyRadius<b.max[2]&&h+1.8>b.min[1]&&h+.03<b.max[1]))continue;
   const probes=[[0,0],[bodyRadius,0],[-bodyRadius,0],[0,bodyRadius],[0,-bodyRadius]];
   if(!probes.every(([dx,dn])=>{const ground=road.heightAt(e+dx,n+dn);const hit=hits(surface,e+dx,n+dn,h+1)[0];return ground!==undefined&&!!hit&&Math.abs(ground-h)<.12&&Math.abs(hit.point.y-ground)<.025;}))continue;
   ring.push({east:e,north:n,height:h});
  }
  assert.ok(ring.length>0,'at least one supported approach outside future opening');
  const port=host.firstShaft;assert.ok(port);
  assert.equal(port.approaches.length,32);
  assert.ok(port.approaches.every(p=>port.supportsDeparture(p)));
  assert.equal(port.supportsDeparture(s),false,'shaft axis is not a safe departure foot');
  assert.equal(port.supportsDeparture({...port.approaches[0],domainId:'town'}),false);
  assert.equal(port.supportsWinch(c.surface.winch),true,'actual winch has real standing clearance');
  assert.equal(port.supportsWinch({...c.surface.winch,east:NaN}),false);
  const edge=port.approaches[0],far=port.approaches[16];
  assert.equal(port.blocksStep(edge,s),false,'the original sealed cover remains walkable');
  port.sync(true);assert.equal(cover.visible,false);
  assert.equal(port.blocksStep(edge,s),true,'open mouth has no phantom walkable floor');
  assert.equal(port.blocksStep(edge,far),true,'sweep prevents crossing the mouth');
  assert.equal(port.blocksStep(s,edge),false,'allow a player stranded by opening to retreat');
  assert.equal(port.blocksStep(edge,{...edge,east:edge.east+.5}),false);
  assert.equal(port.blocksStep({...edge,height:-91},{...s,height:-91}),false,'no phantom obstacle in underground');
  const presentation=host.mounted.shaftRide;assert.ok(presentation);
  presentation.showOpenBore();assert.equal(presentation.root.visible,true);assert.equal(presentation.cage.visible,false);
  presentation.sample({id:1,first:true,departedAt:0,travelMs:25000,direction:'down'},1000);
  assert.equal(presentation.cage.visible,true);
  port.sync(false);assert.equal(cover.visible,true);
  const candidate=ring[0];
  assert.ok(Math.hypot(candidate.east-s.east,candidate.north-s.north)>55/30+bodyRadius);
  console.log(JSON.stringify({firstFallApproachCandidates:ring.length,candidate,shaft:s,pool:p,bed:bed.floor,centerSealed:true,productionReady:false}));
 }finally{host.mounted.dispose()}
});
