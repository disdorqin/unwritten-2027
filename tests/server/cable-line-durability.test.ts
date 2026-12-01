import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority.js';
import {createCableLineFileStore} from '../../src/presence/cable-line-file-store.js';
test('real repair state, line epochs and carried counterweight recovery survive restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'unwritten-cable-store-'));let now=1800000000000;
 try{
 const store=createCableLineFileStore(dir),a=createCableLineAuthority(()=>now,store);
 for(const line of [1,2] as const){
  assert.ok(a.applyEvent(line,{kind:'wake',impact:'sled'}));now+=1000;
  for(let i=0;i<9;i++)assert.ok(a.applyEvent(line,{kind:'strike-rust'}));
  assert.ok(a.applyEvent(line,{kind:'pull-brake'}));
  assert.ok(a.applyEvent(line,{kind:'pry-cable',effort:1}));
  for(let i=0;i<3;i++)assert.ok(a.applyEvent(line,{kind:'tighten-cable'}));
  for(let i=0;i<(line===1?4:3);i++){assert.ok(a.applyEvent(line,{kind:'take-weight',index:i}));assert.ok(a.applyEvent(line,{kind:'hang-weight',index:i}));}
 }
 assert.ok(a.applyEvent(2,{kind:'take-weight',index:3}));
 const first=a.hello(1),second=a.hello(2);now+=10000;
 const b=createCableLineAuthority(()=>now,store);
 assert.deepEqual(b.hello(1),first);assert.equal(b.hello(2).wokeAt,second.wokeAt);assert.equal(b.hello(2).version,second.version+1);assert.equal(b.snapshot(2).carriedWeight,null);
 assert.ok(b.applyEvent(2,{kind:'take-weight',index:3}));assert.ok(b.applyEvent(2,{kind:'hang-weight',index:3}));
 assert.equal(b.snapshot(2).stage,'full-line');assert.equal(createCableLineAuthority(()=>now,store).hello(2).openedAt,now);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('failed write does not publish or mutate the original repair state',()=>{
 const a=createCableLineAuthority(Date.now,{load:()=>undefined,save(){throw Error('disk unavailable');}});let count=0;a.subscribe(()=>count++);
 assert.equal(a.applyEvent(1,{kind:'wake',impact:'sled'}),undefined);assert.equal(a.snapshot(1).stage,'dormant');assert.equal(a.hello(1).wokeAt,null);assert.equal(count,0);
});
