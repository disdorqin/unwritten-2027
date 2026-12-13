import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {SupportIndex,type TraversalGate} from '../../src/client/engine/physics/support';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
const rear=JSON.parse(readFileSync('public/models/world-v4/legacy/original-rear-ground-r1/registry.json','utf8')) as CompiledRegistry;
const original=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-legacy-budget-r1.registry.json','utf8')) as CompiledRegistry;
type Q=Parameters<SupportIndex['bodyBlockingTraversalGates']>[0];
test('actual rear and original gate bounds preserve strict edge, scope, replacement order and oversized gates',()=>{
 const s=new SupportIndex(),gates=new Map<string,TraversalGate>();
 const set=(g:TraversalGate)=>{s.setTraversalGate(g);gates.set(g.id,g)};
 const remove=(id:string)=>{assert.equal(s.removeTraversalGate(id),gates.delete(id))};
 for(const c of [...rear.chunks,...original.chunks]){
  const {min,max}=c.bounds;set({id:'domain-loader:'+c.chunkId,domainId:c.domainId,west:min[0],east:max[0],south:min[1],north:max[1],bottomH:min[2],topH:max[2]+1.8});
 }
 set({id:'oversized',domainId:'summit',west:-1e8,east:1e8,south:-1e8,north:1e8,bottomH:350,topH:352});
 const scan=(q:Q)=>[...gates.values()].filter(g=>!(q.domainId&&g.domainId&&q.domainId!==g.domainId)&&!(q.roomId&&g.roomId&&q.roomId!==g.roomId)&&!(q.layerId&&g.layerId&&q.layerId!==g.layerId)&&g.topH>q.standH+.025&&g.bottomH<q.standH+(q.bodyHeight??1.8)-.025&&q.east+q.radius>g.west&&q.east-q.radius<g.east&&q.north+q.radius>g.south&&q.north-q.radius<g.north);
 const points:Q[]=[];
 let state=7;const random=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
 for(let i=0;i<5000;i++)points.push({east:-900+2400*random(),north:500+2200*random(),standH:130+700*random(),radius:.27,domainId:i%3===0?'town':'summit'});
 for(const c of rear.chunks){const {min,max}=c.bounds;points.push({east:min[0],north:min[1],standH:min[2],radius:0,domainId:'summit'},{east:(min[0]+max[0])/2,north:(min[1]+max[1])/2,standH:min[2],radius:.27,domainId:'summit'})}
 for(const q of points)assert.deepEqual(s.bodyBlockingTraversalGates(q),scan(q));
 // Huge queries, original strict boundaries, wrong room, same-ID update and removal.
 const moved={...gates.values().next().value!,west:299,east:301,south:667,north:670,bottomH:340,topH:350,roomId:'gate-room'};
 set(moved);const q={east:300,north:668,standH:347,radius:.27,domainId:'summit',roomId:'gate-room'};
 assert.deepEqual(s.bodyBlockingTraversalGates(q),scan(q));assert.deepEqual(s.bodyBlockingTraversalGates({...q,radius:1e8}),scan({...q,radius:1e8}));
 remove(moved.id);assert.deepEqual(s.bodyBlockingTraversalGates(q),scan(q));set(moved);assert.deepEqual(s.bodyBlockingTraversalGates(q),scan(q));
 console.log('C_GATE_BOUNDARY_REGRESSION '+JSON.stringify({gates:gates.size,queries:points.length,exact:true}));
 // Measure the unchanged linear reference vs the bounded index on exactly
 // these registered real footprints. Include the deliberately oversized gate.
 const probes=points.slice(0,5000);
 const time=(fn:(q:Q)=>TraversalGate[])=>{let count=0;const start=performance.now();
  for(let k=0;k<10;k++)for(const p of probes)count+=fn(p).length;
  return {ms:performance.now()-start,count};};
 time(scan);time(p=>s.bodyBlockingTraversalGates(p));
 const before:number[]=[],after:number[]=[];
 for(let i=0;i<5;i++){
  const a=time(scan),b=time(p=>s.bodyBlockingTraversalGates(p));assert.equal(a.count,b.count);
  before.push(a.ms);after.push(b.ms);
 }
 const median=(x:number[])=>[...x].sort((a,b)=>a-b)[2]!;
 console.log('C_GATE_CPU_AB '+JSON.stringify({gates:gates.size,queries:probes.length*10,before,after,speedup:median(before)/median(after),scope:'isolated broadphase; not browser FPS'}));
 s.clearTraversalGates();assert.equal(s.diagnostics.traversalGates,0);assert.deepEqual(s.bodyBlockingTraversalGates(q),[]);
});
