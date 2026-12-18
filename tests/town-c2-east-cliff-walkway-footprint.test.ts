import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountC2EastCliffWalkway} from '../tools/voxel-tavern/town-blockout/town-night-c2-summit-east-cliff-walkway';

test('the angled original guard planks block contact but not the neighboring walkway',()=>{
 // Same authored rotations and dimensions at a controlled height. This
 // isolates the fence footprint from the full mountain's separate terrain.
 const walkway=mountC2EastCliffWalkway(()=>347);
 try{
  const rails=walkway.pieces.filter(p=>p.family==='rail'&&p.w>3&&p.d===.22);
  assert.equal(rails.length,12);
  for(const [i,rail] of rails.entries()){
   const feet=rail.y-.18;
   assert(walkway.blocked(rail.east,rail.north,feet),'the actual guardrail remains solid');
   const lateral=(side:number,metres:number)=>{
    const e=rail.east-Math.sin(rail.yaw)*metres*side;
    const n=rail.north+Math.cos(rail.yaw)*metres*side;
    return walkway.blocked(e,n,feet,.27,1.8);
   };
   assert.equal(lateral(1,.2),true,'the capsule grazes the guardrail');
   assert.equal(lateral(-1,.2),true,'the reverse capsule approach also stops');
   // The two authored hairpin platforms do occupy real space. They were
   // verified separately; never disable their collision to clear a plank.
   const platform = i===4 || i===8;
   assert.equal(lateral(1,1),platform,'only an actual adjacent platform occupies this sample');
   assert.equal(lateral(-1,1),platform,'the other side keeps the same authored clearance');
  }
 }finally{walkway.dispose();}
});
