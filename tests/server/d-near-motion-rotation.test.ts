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
 assert.deepEqual(nearMotionBudget(0,false,16),{intervalMs:34,limit:16});
 assert.deepEqual(nearMotionBudget(320000,false,64),{intervalMs:28,limit:16});
 assert.deepEqual(nearMotionBudget(350001,true,64),{intervalMs:60,limit:6});
 assert.deepEqual(nearMotionBudget(700000,false,64),{intervalMs:60,limit:6});
 assert.ok(nearMotionBudget(320000,false,64).limit<=16);
 // Preserve a rotating slot in addition to the nearest two even under pressure.
 const rows=Array.from({length:32},(_,i)=>({id:i+1,rank:i}));
 let cursor:number|undefined;const seen=new Set<number>();
 for(let i=0;i<30;i++){const plan=planNearMotion(rows,cursor,nearMotionBudget(350001,true,64).limit);
  assert.deepEqual(plan.selected.slice(0,2).map(x=>x.id),[1,2]);cursor=plan.nextCursor;
  for(const row of plan.selected)seen.add(row.id);
 }
 assert.equal(seen.size,32);
});
test('bounded selector is exactly equivalent to the previous two-sort rotation',()=>{
 const reference=(dirty:{id:number;rank:number}[],cursor:number|undefined,limit:number)=>{
  if(dirty.length<2)return {selected:dirty.slice(),nextCursor:cursor};
  const sorted=[...dirty].sort((a,b)=>a.rank-b.rank||a.id-b.id);
  const priority=sorted.slice(0,Math.min(2,limit)),others=sorted.slice(priority.length).sort((a,b)=>a.id-b.id);
  const start=cursor===undefined?0:others.findIndex(a=>a.id>cursor),i=start<0?0:start;
  const rotated=[...others.slice(i),...others.slice(0,i)].slice(0,limit-priority.length);
  return {selected:[...priority,...rotated],nextCursor:rotated.at(-1)?.id??cursor};
 };
 for(let n=0;n<=64;n++)for(const limit of [1,2,3,4,6,12,64])for(const cursor of [undefined,0,13,31,64,100]){
  const dirty=Array.from({length:n},(_,i)=>({id:i+1,rank:((i*17+n*11)%9)-4})).reverse();
  assert.deepEqual(planNearMotion(dirty,cursor,limit),reference(dirty,cursor,limit));
 }
});
