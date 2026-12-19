import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {makeOriginalTourStairStep} from '../../src/presence/original-tour-stair-motion';
import {originalTourPackagePins} from '../../src/shared/world-v4/original-tour-package';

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
