import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCableLineAuthority} from '../src/presence/cable-line-authority.js';
test('interrupted weight return retries durably at hello, without granting another actor the carried block',()=>{
 let fail=false;
 const a=createCableLineAuthority(()=>123,{load:()=>undefined,save:()=>{if(fail)throw Error('disk unavailable');}});
 const owner={},next={}; const take={kind:'take-weight',index:0} as const,hang={kind:'hang-weight',index:0} as const;
 a.applyEvent(1,{kind:'wake',impact:'sled'},owner);
 assert.ok(a.applyEvent(1,take,owner));const held=a.snapshot(1);let broadcasts=0;a.subscribe(()=>broadcasts++);
 fail=true;a.releaseActor(owner);assert.deepEqual(a.snapshot(1),held);assert.equal(broadcasts,0);
 a.hello(1);assert.equal(broadcasts,0);assert.equal(a.applyEvent(1,hang,next),undefined);
 fail=false;a.hello(1);assert.equal(broadcasts,1);assert.equal(a.snapshot(1).carriedWeight,null);
 a.hello(1);assert.equal(broadcasts,1);assert.equal(a.applyEvent(1,hang,next),undefined);
 assert.ok(a.applyEvent(1,take,next));assert.equal(a.applyEvent(1,hang,owner),undefined);
 assert.ok(a.applyEvent(1,hang,next));assert.equal(a.snapshot(1).weightMounted[0],true);assert.equal(a.flags().cableLine1Open,false);
});
