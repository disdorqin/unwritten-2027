import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGoalBMountedExpedition} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import {createGoalBWeiyangMainRing} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring';
import {staticRoomLocal,staticRoomFloor,staticRoomSupports,type WeiyangStaticRoom} from '../../../src/shared/weiyang-static-room-support';

function worldAt(p:WeiyangStaticRoom,x:number,v:number){
 const z=v*(p.axis==='north'?-1:1),c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 return {east:p.east+x*c+z*s,north:p.north+x*s-z*c,height:p.height};
}
test('portable room policy matches the actual mounted art-kit owner, including rejects, and has no room grants',async()=>{
 const world=createGoalBMountedExpedition(()=>false),ring=createGoalBWeiyangMainRing({bridgeOuterVisualClearance:true});
 try{
  assert(await world.prepare('weiyang-hub'),world.failure());
  const policies=JSON.parse(JSON.stringify(world.hubStaticSupport())) as WeiyangStaticRoom[];
  assert.equal(policies.length,10);
  let samples=0,accepted=0,rejected=0;const mismatch:unknown[]=[];
  for(const p of policies){
   const minX=Math.min(...p.floor.map(r=>r.minX))-.6,maxX=Math.max(...p.floor.map(r=>r.maxX))+.6;
   const minV=Math.min(...p.floor.map(r=>r.minV))-.6,maxV=Math.max(...p.floor.map(r=>r.maxV))+.6;
   // Test both legal corridors and points inside furniture/edges, including
   // overlap with other source rooms on this deck. Not a sampled replacement.
   for(let x=minX+.017;x<=maxX;x+=.19)for(let v=minV+.031;v<=maxV;v+=.19){
    const q=worldAt(p,x,v),deck=p.height===0?'middle':p.height===6?'upper':'lower';
    const original=world.canStand('weiyang-hub',q);
    const ringOK=!ring.blockedAt(q.east,q.north,q.height)&&ring.floorHeightAt(q.east,q.north,deck)===q.height&&ring.isWalkable(q.east,q.north,deck,.28);
    const portable=ringOK||(!ring.blockedAt(q.east,q.north,q.height)&&policies.some(r=>r.height===q.height&&staticRoomSupports(r,q.east,q.north,.28)));
    const local=staticRoomLocal(p,q.east,q.north);
    assert(Math.abs(local.x-x)<1e-10&&Math.abs(local.v-v)<1e-10);
    if(original!==portable&&mismatch.length<12)mismatch.push({id:p.id,x,v,q,original,portable,floor:staticRoomFloor(p,x,v)});
    samples++;if(portable)accepted++;else rejected++;
   }
  }
  console.log('D_WEIYANG_POLICY_PARITY '+JSON.stringify({samples,accepted,rejected,mismatch}));
  assert.deepEqual(mismatch,[]);
  assert.equal(world.hubStaticSupport()?.find(p=>p.id==='expedition-port')?.rule,'expedition-locked');
 }finally{ring.dispose();world.dispose();}
});
