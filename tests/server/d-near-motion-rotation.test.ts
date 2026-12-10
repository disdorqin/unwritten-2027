import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planNearMotion} from '../../src/presence/near-motion-rotation';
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
