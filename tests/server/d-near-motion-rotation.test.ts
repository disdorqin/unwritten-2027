import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planNearMotion,nearMotionBudget} from '../../src/presence/near-motion-rotation';
test('dense near traffic rotates dirty record capacity while protecting nearest two',()=>{
 const rows=Array.from({length:48},(_,i)=>({id:i+1,rank:i*.05}));
 const seen=new Set<number>();let cursor:number|undefined;
 for(let i=0;i<12;i++){
  const plan=planNearMotion(rows,cursor,6);
  assert.deepEqual(plan.selected.slice(0,2).map(r=>r.id),[1,2]);
  assert.equal(new Set(plan.selected.map(r=>r.id)).size,6);
  // Failure does not consume a rotation slot.
  assert.deepEqual(planNearMotion(rows,cursor,6),plan);
  cursor=plan.nextCursor;for(const r of plan.selected)seen.add(r.id);
 }
 assert.equal(seen.size,48);
 assert.deepEqual(planNearMotion(rows.slice(30,32),cursor,6).selected.map(r=>r.id),[31,32]);
});

test('empty and singleton updates never spend a rotation slot or alias the input',()=>{
 for(const rows of [[],[{id:9,rank:0}]]){
  const plan=planNearMotion(rows,7,1);
  assert.deepEqual(plan,{selected:rows,nextCursor:7});assert.notEqual(plan.selected,rows);
  assert.throws(()=>planNearMotion(rows,7,0));
 }
});
test('near lane reduces scheduling latency without increasing the dense per-frame record cap',()=>{
 assert.deepEqual(nearMotionBudget(0,false,16),{intervalMs:50,limit:6});
 assert.deepEqual(nearMotionBudget(320000,false,64),{intervalMs:65,limit:4});
 assert.deepEqual(nearMotionBudget(350001,true,64),{intervalMs:80,limit:3});
 // Preserve a rotating slot in addition to the nearest two even under pressure.
 const rows=Array.from({length:32},(_,i)=>({id:i+1,rank:i}));
 let cursor:number|undefined;const seen=new Set<number>();
 for(let i=0;i<30;i++){const plan=planNearMotion(rows,cursor,nearMotionBudget(350001,true,64).limit);
  assert.deepEqual(plan.selected.slice(0,2).map(x=>x.id),[1,2]);cursor=plan.nextCursor;
  for(const row of plan.selected)seen.add(row.id);
 }
 assert.equal(seen.size,32);
});
