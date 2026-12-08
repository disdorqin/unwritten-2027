import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {originalOfficeWireFoot} from '../../src/client/engine/network/original-office-wire-foot';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
test('original office exact S and actual Node motion policy agree across centimetre tread edges', {timeout:120000},async()=>{
 const base='public/models/world-v4/legacy/original-town-office-r1/';
 const registry=JSON.parse(readFileSync(base+'registry.json','utf8')),chunk=registry.chunks[0],instance=chunk.instances[0];
 const s=toSupportColliders(parseCollisionSidecar(JSON.parse(readFileSync(base+'office.collision.json','utf8')),instance.assetId),instance.instanceId,instance.transform,{domainId:'town'});
 const support=new SupportIndex();for(const c of [...s.floors,...s.blockers])support.insert({...c,chunkId:chunk.chunkId});
 const dawnEpoch=1795850000000,now=()=>dawnEpoch+1000;
 const policy=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch});
 const allowed=(p:{east:number;north:number;height:number})=>policy.mountedGuestMotion.supportsStep('town',p,p,0);
 const round=(p:{east:number;north:number;height:number})=>({east:Math.round(p.east*100)/100,north:Math.round(p.north*100)/100,height:Math.round(p.height*100)/100});
 const edge={east:198.12,north:232.46666666666653,height:11.52};
 try{
  assert.ok(allowed(edge));assert.equal(allowed(round(edge)),false);
  const chosen=originalOfficeWireFoot(edge,support);assert.equal(chosen.original,true);assert.ok(chosen.foot);assert.ok(allowed(chosen.foot));assert.equal(chosen.foot.north,232.46);
  assert.deepEqual(originalOfficeWireFoot(edge,new SupportIndex()),{original:false,foot:edge});
  assert.deepEqual(originalOfficeWireFoot({east:223,north:180,height:12},support),{original:false,foot:{east:223,north:180,height:12}});
  // The original blocked rounded point cannot be treated as a local legal foot.
  assert.deepEqual(originalOfficeWireFoot(round(edge),support),{original:true});
  const path=[[196.05,233.05,12.36],[196.3,233.8,12.36],[198.12,233.8,12.36],[198.12,228.9,9],[196.25,228.9,9],[196.25,232.3,9],[195.75,232.3,9]];
  let samples=0,naiveRejected=0,selected=0,withheld=0,maxShift=0;
  for(const fps of [30,60,90,120])for(const offset of [-.14,-.08,-.025,0,.025,.08,.14]){
   const start=path[0]!,sim=new LocalWalkSim({east:start[0]!,north:start[1]!,height:start[2]!},support);sim.setDomainId('town');
   for(const target of path.slice(1)){
    for(let k=0;k<fps*8;k++){
     const p=sim.pose,dx=target[0]!+offset-p.east,dn=target[1]!-p.north,d=Math.hypot(dx,dn);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/fps)));
     const q=sim.update(1/fps,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     assert.equal(sim.blockedCount,0);if(!q.grounded)continue;
     samples++;assert.ok(allowed(q));
     if(!allowed(round(q)))naiveRejected++;
     const r=originalOfficeWireFoot(q,support);assert.ok(r.original);
     if(!r.foot){withheld++;console.log('D_OFFICE_WITHHELD '+JSON.stringify({fps,offset,q,r}));continue;}
     assert.ok(allowed(r.foot),JSON.stringify({q,r}));selected++;
     maxShift=Math.max(maxShift,Math.hypot(q.east-r.foot.east,q.north-r.foot.north,q.height-r.foot.height));
    }
   }
   assert.ok(Math.abs(sim.pose.height-9)<.001);
  }
  assert.ok(naiveRejected>0);assert.equal(withheld,0);assert.equal(selected,samples);assert.ok(maxShift<.015);
  console.log('D_OFFICE_WIRE_EDGE '+JSON.stringify({samples,naiveRejected,selected,withheld,maxShift,actualOriginalPolicy:true,browser:false}));
 }finally{policy.dispose();}
});
