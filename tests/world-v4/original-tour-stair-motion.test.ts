import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import { LocalWalkSim } from "../../src/client/engine/player/walk-sim";
import { parseCollisionSidecar, toSupportColliders } from "../../src/client/engine/physics/collision-sidecar";
import { SupportIndex } from "../../src/client/engine/physics/support";
import {makeOriginalTourStairStep} from '../../src/presence/original-tour-stair-motion';
import {originalTourPackagePins,originalTourTrackAsset} from '../../src/shared/world-v4/original-tour-package';

const verified=(pin:(typeof originalTourPackagePins)[number])=>{
 const bytes=readFileSync(new URL('../../public'+pin.uri,import.meta.url));
 assert.equal(bytes.length,pin.bytes);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
 return bytes;
};
const candidate=makeOriginalTourStairStep(verified(originalTourPackagePins[1]),verified(originalTourPackagePins[3]));
const first={east:262.75,north:173.25,height:10.31378190499765,yaw:0};
const next={east:263.5,north:173.25,height:10.95949937749792,yaw:0};
test('original tour stair reconstructs authoritative smaller contacts',()=>{
 let movingContacts=0;
 assert.equal(candidate(first,next,0.1,(a,b,t)=>{
  if(a.east!==b.east&&t>0)movingContacts++;
  return true;
 }),true);
 assert.equal(movingContacts,6);
});
test('a rejected substep or claimed landing cannot be skipped',()=>{
 assert.equal(candidate(first,next,0.1,(a,b)=>a.east===b.east),false);
 assert.equal(candidate(first,next,0.1,(a,b)=>!(a.east===next.east&&b.east===next.east)),false);
});
test('reconstruction rejects incorrect contact, nearby off-stair travel and rate excess',()=>{
 assert.equal(candidate(first,{...next,height:next.height+.08},0.1,()=>true),false);
 assert.equal(candidate(first,{...next,north:174},0.1,()=>true),false);
 assert.equal(candidate(first,next,0.02,()=>true),false);
 assert.equal(candidate(first,next,0.21,()=>true),false);
});

test('original axis-aligned treads support the browser-reproduced stair rim without extending the stairs',()=>{
 const pin=originalTourPackagePins[3];
 const sidecar=parseCollisionSidecar(JSON.parse(verified(pin).toString()),originalTourTrackAsset);
 const support=new SupportIndex();
 const shapes=toSupportColliders(sidecar,'track',undefined,{domainId:'town'});
 assert.equal(shapes.floors.filter(c=>c.polygon).length -
   toSupportColliders({...sidecar,assetId:'not-original-track'},'unrelated',undefined,{domainId:'town'}).floors.filter(c=>c.polygon).length,27);
 for(const shape of [...shapes.floors,...shapes.blockers])support.insert(shape);
 const walk=(north:number)=>{
  const walker=new LocalWalkSim({east:262.4900233752533,north,height:10.098542747497559},support);
  walker.setDomainId('town');
  for(let i=0;i<60;i++)walker.update(1/60,{right:1,forward:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
  return walker;
 };
 const rim=walk(173.54432070971896);
 assert.equal(rim.blockedCount,0);
 assert.ok(rim.pose.east>269.9);
 assert.equal(rim.pose.height,15.91);
 assert.ok(walk(173.75).pose.height<11,'a body outside the authored rim must not climb');
});
