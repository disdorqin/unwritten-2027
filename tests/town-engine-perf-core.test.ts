import test from 'node:test';
import assert from 'node:assert/strict';
import {ChunkRegistry,ResourceCache,BudgetQueue,BuildCoordinator,meshKey,shouldDraw,batchKey,VisualScheduler,summarizeFrames,planResidency,type MeshKey,type FrameCounters} from '../tools/voxel-tavern/town-blockout/engine-perf/index';
test('new arbitrary content registers without a map-specific dependency',()=>{
 const r=new ChunkRegistry();
 const d={owner:'future-content',id:'unknown-building',revision:'v1',west:-60,east:0,south:0,north:64,staticGeometry:true,coverageRequired:true};
 r.register(d);assert.throws(()=>r.register(d));r.register({...d,revision:'v2'});
 assert.equal(r.list().length,1);assert.equal(r.list()[0]!.revision,'v2');
 assert.equal(planResidency(r.list()[0]!,{east:0,north:1}).tier,'near');
 assert.notEqual(meshKey({owner:'a',id:'b:c',revision:'1',tier:'near'}),meshKey({owner:'a:b',id:'c',revision:'1',tier:'near'}));
});
test('resource budget never evicts leased resources; release is idempotent',()=>{
 let disposals=0;const c=new ResourceCache<string>(10);const make=(value:string,bytes:number)=>({value,bytes,dispose:()=>{disposals++;}});
 assert.ok(c.put('a',make('a',6)));const a=c.acquire('a')!;
 assert.ok(c.put('b',make('b',4)));assert.equal(c.put('c',make('c',5)),false);assert.equal(disposals,0);
 a.release();a.release();assert.ok(c.put('c',make('c',5)));assert.equal(disposals,1);assert.equal(c.bytes,9);
 c.clear();assert.equal(c.bytes,0);assert.equal(disposals,3);
});
test('queue prioritizes, deduplicates, respects byte limit, records overshoot and failure',()=>{
 let now=0;const q=new BudgetQueue({now:()=>now});const order:string[]=[];
 const job=(id:string,priority:number,bytes:number,ms:number)=>({id,priority,bytes,estimatedMs:1,run:()=>{order.push(id);now+=ms;}});
 assert.ok(q.enqueue(job('low',1,3,1)));assert.ok(q.enqueue(job('high',5,4,4)));assert.equal(q.enqueue(job('high',5,4,4)),false);
 const a=q.drain({ms:2,bytes:4});assert.deepEqual(order,['high']);assert.equal(a.overshootMs,2);assert.equal(a.pending,1);
 assert.equal(q.drain({ms:2,bytes:2}).completed,0);assert.equal(q.drain({ms:2,bytes:3}).completed,1);
 q.enqueue({id:'failure',priority:1,bytes:0,estimatedMs:0,run(){throw Error('fail');}});
 assert.deepEqual(q.drain({ms:2,bytes:3}).failures,['failure']);
});
test('queue admits one indivisible over-budget publication per frame without starving it',()=>{
 let now=0;const q=new BudgetQueue({now:()=>now});const order:string[]=[];
 q.enqueue({id:'oversize',priority:10,bytes:900,estimatedMs:1,maxAtomicBytes:1024,run:()=>order.push('oversize')});
 q.enqueue({id:'next',priority:1,bytes:100,estimatedMs:1,run:()=>order.push('next')});
 const first=q.drain({ms:2,bytes:512});
 assert.deepEqual(order,['oversize']);assert.equal(first.bytes,900);assert.equal(first.byteOvershoot,388);assert.equal(first.pending,1);
 const second=q.drain({ms:2,bytes:512});
 assert.deepEqual(order,['oversize','next']);assert.equal(second.byteOvershoot,0);assert.equal(second.pending,0);
 q.enqueue({id:'above-atomic-ceiling',priority:10,bytes:2048,estimatedMs:1,maxAtomicBytes:1024,run:()=>order.push('above-atomic-ceiling')});
 const bounded=q.drain({ms:2,bytes:512});
 assert.equal(bounded.completed,0);assert.equal(bounded.pending,1);
});
test('queue cancellation and replacement during drain never execute stale jobs',()=>{
 const q=new BudgetQueue({now:()=>0}),order:string[]=[];
 const make=(id:string,priority:number,run:()=>void,cancel?:()=>void)=>({id,priority,bytes:0,estimatedMs:0,run,cancel});
 q.enqueue(make('old',1,()=>assert.fail('cancelled job ran'),()=>order.push('cancel-old')));
 q.enqueue(make('first',5,()=>{order.push('first');q.cancel('old');q.enqueue(make('old',1,()=>order.push('replacement')));}));
 assert.equal(q.drain({ms:2,bytes:1}).completed,1);
 assert.deepEqual(order,['first','cancel-old']);assert.equal(q.pending,1);
 assert.equal(q.drain({ms:2,bytes:1}).completed,1);
 assert.deepEqual(order,['first','cancel-old','replacement']);
 q.enqueue(make('clear-victim',1,()=>assert.fail('cleared job ran')));
 q.enqueue(make('clear-first',5,()=>q.clear()));
 assert.equal(q.drain({ms:2,bytes:1}).completed,1);
 assert.equal(q.pending,0);
});
test('cache fills without LRU scans while retaining exact eviction and leases',()=>{
 const count=10000,make=(value:number)=>({value,bytes:1,dispose:()=>{}});
 const optimized=new ResourceCache<number>(count);
 const t=performance.now();for(let i=0;i<count;i++)assert(optimized.put(String(i),make(i)));
 const fast=performance.now()-t;
 // Replay the old under-capacity hot path with the same Map, order and byte work.
 const old=new Map<string,{bytes:number;stamp:number;pins:number}>();
 const start=performance.now();
 for(let i=0;i<count;i++){
  const candidates=[...old].filter(([,x])=>x.pins===0).sort((a,b)=>a[1].stamp-b[1].stamp);
  assert(i+1-candidates.reduce((s,[,x])=>s+x.bytes,0)<=count);
  old.set(String(i),{bytes:1,pins:0,stamp:i+1});
 }
 console.log('C_CACHE_FILL '+JSON.stringify({count,oldMs:performance.now()-start,newMs:fast,speedup:(performance.now()-start)/fast}));
 const held=optimized.acquire('0')!;
 assert(optimized.put('next',make(count)));assert.equal(optimized.acquire('1'),undefined);
 assert.equal(held.value,0);assert.equal(optimized.bytes,count);held.release();
});
test('async builds deduplicate and dispose stale outputs even if worker ignores cancellation',async()=>{
 let builds=0,disposed=0;let complete!:()=>void;
 const coordinator=new BuildCoordinator({async build(){builds++;await new Promise<void>(r=>{complete=r;});return {value:1,bytes:1,dispose(){disposed++;}};}});
 const key:MeshKey={owner:'fixture',id:'cell',revision:'1',tier:'near'};
 const first=coordinator.request(key,1);assert.equal(first,coordinator.request(key,2));await Promise.resolve();
 assert.equal(builds,1);coordinator.cancel(key);complete();assert.equal(await first,undefined);assert.equal(disposed,1);
});
test('visibility fails open for unknown or stale proof; unsafe batches fall back',()=>{
 assert.equal(shouldDraw(true,'unknown',undefined,'scene+view'),true);
 assert.equal(shouldDraw(true,'occluded','old-view','new-view'),true);
 assert.equal(shouldDraw(true,'occluded','scene+view','scene+view'),false);
 assert.equal(shouldDraw(false,'unknown',undefined,'scene+view'),false);
 const d={chunk:'0,0',material:'stone',staticGeometry:true,transparent:false,interactive:false,skinned:false};
 assert.ok(batchKey(d));for(const k of ['transparent','interactive','skinned'] as const)assert.equal(batchKey({...d,[k]:true}),undefined);
});
test('cosmetic scheduler does not catch up with a burst; profiler retains long frames',()=>{
 const s=new VisualScheduler();const dt:number[]=[];s.register({id:'wind',intervalMs:100,run:ms=>dt.push(ms)},0);
 assert.equal(s.tick(50),0);assert.equal(s.tick(500),1);assert.deepEqual(dt,[500]);
 const f=(frameMs:number):FrameCounters=>({frameMs,cpuStages:{},gpuMs:null,draws:0,triangles:0,uploadBytes:0,cacheHits:0,cacheMisses:0});
 const r=summarizeFrames([f(16),f(17),f(1000)]);assert.equal(r.max,1000);assert.equal(r.over50,1);assert.equal(r.p95,1000);
 assert.throws(()=>summarizeFrames([]));
});
