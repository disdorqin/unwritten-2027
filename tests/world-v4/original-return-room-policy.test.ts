import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Group} from 'three';
import {mountR30ReturnRelocationCandidate} from '../../tools/voxel-tavern/town-blockout/town-c-r30-return-relocation-candidate';
import {createOriginalReturnRoom,leaseOriginalReturnRoom,verifyOriginalReturnRoom,type OriginalReturnRoomPolicy} from '../../src/client/engine/physics/original-return-room';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const bytes=new Uint8Array(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'));
const policy=JSON.parse(new TextDecoder().decode(bytes)) as OriginalReturnRoomPolicy;
test('pinned Q1 receiving room source and actual original collision parity',async()=>{
 assert.deepEqual(await verifyOriginalReturnRoom(bytes.buffer),policy);
 const tampered=bytes.slice();tampered[12]^=1;await assert.rejects(verifyOriginalReturnRoom(tampered.buffer),/hash mismatch/);
 assert.deepEqual(JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/legacy-return-room-policy-review.mjs'],{encoding:'utf8'})),policy);
 const room=mountR30ReturnRelocationCandidate(new Group(),{joinedTrial:true}),next=createOriginalReturnRoom(policy);
 try{
  let samples=0;
  for(let x=-16;x<=-1;x+=.21)for(let z=-4;z<=19;z+=.23)for(const r of [0,.27,.42])for(const h of [1.1,1.8,3]){
   assert.deepEqual(next.passageAt(x,z,r,h),room.passageAt(x,z,r,h),JSON.stringify({x,z,r,h}));samples++;
  }
  const anchor=policy.anchors['underground/mine'],[x,,z]=policy.plan.approach,actual=next.toWorld(x,z);
  assert.ok(Math.hypot(anchor.east-actual.east,anchor.north-actual.north,anchor.height-actual.height)<1e-8);
  console.log('C_RETURN_ROOM_PARITY '+JSON.stringify({samples,parts:policy.parts.length,anchor:actual}));
 }finally{room.dispose()}
});
test('actual shared walk controller from old receiving bay to Q1 call foot and back, no transfer grant',()=>{
 const index=new SupportIndex(),next=createOriginalReturnRoom(policy),release=leaseOriginalReturnRoom(index,policy,'original-return-room-review');
 try{
  const [x,,z]=policy.plan.approach;
  const path=[...policy.plan.path.slice(0,-1),[x,policy.plan.path.at(-1)![1]] as const,[x,z] as const].map(([a,b])=>next.toWorld(a,b));
  const sim=new LocalWalkSim(path[0],index);sim.setDomainId('underground/mine');let frames=0,metres=0;
  for(const target of [...path.slice(1),...path.slice(0,-1).reverse()]){
   for(let k=0;k<3000;k++){
    const p=sim.pose,dx=target.east-p.east,dy=target.north-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
    const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
    assert.equal(sim.blockedCount,0,JSON.stringify({target,p,q}));
   }
   assert.ok(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005);
   assert.ok(Math.abs(sim.pose.height-target.height)<.001);
  }
  const anchor=policy.anchors['underground/mine'];
  assert.equal(index.query({east:anchor.east,north:anchor.north,heightH:anchor.height+.1,maxDrop:.5,domainId:'west'}),null);
  assert.equal(index.query({east:anchor.east,north:anchor.north,heightH:anchor.height+65,maxDrop:.5,domainId:'underground/mine'}),null);
  console.log('C_RETURN_ROOM_WALK '+JSON.stringify({frames,metres,blocked:sim.blockedCount,anchor}));
 }finally{release();assert.equal(index.diagnostics.analyticSurfaces,0)}
});
