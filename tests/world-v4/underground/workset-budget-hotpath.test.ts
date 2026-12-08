import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {WorksetBudget,type WorksetResource,type WorksetReservation,type WorksetBudgetLimits} from '../../../src/client/engine/world/workset-budget';
import {loadCandidateRegistry,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {loadKeyOf} from '../../../src/client/engine/assets/registry';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';

// Independent copy of the prior whole-ledger accounting algorithm. This is
// a reference oracle, not a second production implementation.
class ScanBudget{
 private entries=new Map<symbol,{chunkId:string;resources:WorksetResource[];predicted:boolean}>();
 private denied=0;
 constructor(readonly limits:WorksetBudgetLimits){}
 private measure(entries:Iterable<{chunkId:string;resources:WorksetResource[];predicted:boolean}>){
  const v=new Map<string,number>(),s=new Map<string,number>(),p=new Map<string,number>(),chunks=new Set<string>();
  for(const e of entries){
   if(e.predicted)chunks.add(e.chunkId);
   for(const r of e.resources){
    if(!r.key||!Number.isSafeInteger(r.bytes)||r.bytes!<=0)throw Error('unknown bytes');
    const m=r.kind==='V'?v:s,prior=m.get(r.key);
    if(prior!==undefined&&prior!==r.bytes)throw Error('identity conflict');
    m.set(r.key,r.bytes!);if(e.predicted)p.set(JSON.stringify([r.kind,r.key]),r.bytes!);
   }
  }
  const sum=(m:Map<string,number>)=>[...m.values()].reduce((a,b)=>a+b,0);
  return {visualBytes:sum(v),supportBytes:sum(s),predictedBytes:sum(p),predictedChunks:chunks.size,reservations:[...entries].length};
 }
 private fits(m:ReturnType<ScanBudget['measure']>){return m.visualBytes<=this.limits.visualBytes&&m.supportBytes<=this.limits.supportBytes&&m.predictedBytes<=this.limits.predictedBytes&&m.predictedChunks<=this.limits.predictedChunks}
 canReserve(chunkId:string,resources:WorksetResource[],predicted=false){try{return this.fits(this.measure([...this.entries.values(),{chunkId,resources,predicted}]))}catch{return false}}
 reserve(chunkId:string,resources:WorksetResource[],predicted=false):WorksetReservation|undefined{
  if(!this.canReserve(chunkId,resources,predicted)){this.denied++;return}
  const id=Symbol(chunkId),e={chunkId,resources:resources.map(r=>({...r})),predicted};this.entries.set(id,e);
  return {release:()=>{this.entries.delete(id)},setPredicted:value=>{
   if(!this.entries.has(id))return false;const old=e.predicted;e.predicted=value;
   if(!this.fits(this.measure([...this.entries.values()]))){e.predicted=old;return false}return true;
  }};
 }
 get diagnostics(){return {...this.measure([...this.entries.values()]),denied:this.denied,limits:{...this.limits}}}
}
test('incremental ledger matches previous full scan on duplicate/conflicting V/S/P leases and release order',()=>{
 const limits={visualBytes:300,supportBytes:200,predictedBytes:200,predictedChunks:3};
 const old=new ScanBudget(limits),next=new WorksetBudget(limits),leases:Array<[WorksetReservation,WorksetReservation]>=[];
 let seed=42;const rnd=(n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let k=0;k<5000;k++){
  const op=rnd(5);
  if(op<=2||!leases.length){
   const id='chunk-'+rnd(9),resources:WorksetResource[]=Array.from({length:rnd(7)},()=>{
    const key=rnd(12);return {kind:rnd(2)?'V':'S',key:'r'+key,bytes:rnd(17)===0?undefined:rnd(9)===0?key+11:key+10};
   });
   const predicted=!!rnd(2);
   assert.equal(next.canReserve(id,resources,predicted),old.canReserve(id,resources,predicted));
   const a=old.reserve(id,resources,predicted),b=next.reserve(id,resources,predicted);assert.equal(!!a,!!b);
   if(a&&b)leases.push([a,b]);
   // The actual lease owns a copy, not a mutable caller list.
   resources.splice(0,resources.length,{kind:'V',key:'foreign',bytes:999999});
  }else{
   const [a,b]=leases[rnd(leases.length)]!;
   if(op===3){const p=!!rnd(2);assert.equal(b.setPredicted(p),a.setPredicted(p))}
   else{a.release();b.release();a.release();b.release()}
  }
  assert.deepEqual(next.diagnostics,old.diagnostics,'operation '+k);
 }
 for(const [a,b] of leases.reverse()){a.release();b.release()}
 assert.deepEqual(next.diagnostics,old.diagnostics);assert.equal(next.diagnostics.reservations,0);
});
test('all 94 actual underground chunk pins and PNG closures match old ledger; hot-path benchmark',async()=>{
 const path='/models/world-v4/underground/runtime/';
 const fetchBytes=async(uri:string)=>{const b=readFileSync('public'+uri.split('?')[0]);return Uint8Array.from(b).buffer};
 const {registry,envelope}=await loadCandidateRegistry({envelopeUri:path+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'},{fetchBytes});
 const dependencies=await loadCandidateVisualDependencies({uri:path+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},envelope,{fetchBytes});
 const resources=registry.chunks.map(c=>({id:c.chunkId,resources:[...new Set(c.instances.map(i=>i.assetId))].flatMap(id=>{
  const a=registry.sharedAssets![id]!,v=a.visual.lods[0]!,pins=dependencies.get(v.uri)!;
  assert.ok(pins);
  return [{kind:'V',key:loadKeyOf({assetId:id,uri:v.uri+'?v='+v.sha256,contentHash:v.sha256,byteLength:v.byteLength,verifiedPins:pins}),bytes:v.byteLength},
   ...pins.filter(p=>p.uri.endsWith('.png')).map(p=>({kind:'V',key:JSON.stringify(['encoded-image',p.uri,p.sha256]),bytes:p.bytes})),
   {kind:'S',key:JSON.stringify([id,a.revision,a.collision.uri,registry.sidecarBaseUrl,a.collision.sha256]),bytes:a.collision.byteLength}] as WorksetResource[];
 })}));
 assert.equal(resources.length,94);
 const limits={visualBytes:2**40,supportBytes:2**40,predictedBytes:2**40,predictedChunks:94};
 const old=new ScanBudget(limits),next=new WorksetBudget(limits);
 const leases=resources.map(c=>[old.reserve(c.id,c.resources)!,next.reserve(c.id,c.resources)!] as const);
 assert.ok(leases.every(([a,b])=>a&&b));assert.deepEqual(next.diagnostics,old.diagnostics);
 const actual=next.diagnostics;
 const time=(fn:()=>void,n:number)=>{const start=performance.now();for(let i=0;i<n;i++)fn();return performance.now()-start};
 const oldTick=()=>{for(const [a] of leases)assert.equal(a.setPredicted(false),true)};
 const newTick=()=>{for(const [,b] of leases)assert.equal(b.setPredicted(false),true)};
 oldTick();newTick();
 const ticks=20,oldMs=[],newMs=[];
 for(let i=0;i<3;i++){oldMs.push(time(oldTick,ticks));newMs.push(time(newTick,ticks))}
 const median=(xs:number[])=>[...xs].sort((a,b)=>a-b)[1]!;
 console.log('C_WORKSET_HOTPATH '+JSON.stringify({chunks:94,assets:envelope.counts.assets,instances:envelope.counts.instances,dependencyPins:dependencies.size,actual,ticks,oldMs,newMs,speedup:median(oldMs)/median(newMs)}));
 for(const [a,b] of leases){assert.equal(b.setPredicted(true),a.setPredicted(true));assert.deepEqual(next.diagnostics,old.diagnostics)}
 for(const [a,b] of [...leases].reverse()){a.release();b.release();assert.deepEqual(next.diagnostics,old.diagnostics)}
 assert.equal(next.diagnostics.visualBytes,0);assert.equal(next.diagnostics.supportBytes,0);assert.equal(next.diagnostics.predictedBytes,0);
 const planner=new ChunkStreamPlanner();
 for(const c of registry.chunks)planner.register({owner:c.domainId,id:c.chunkId,revision:'fixed',west:c.bounds.min[0],east:c.bounds.max[0],south:c.bounds.min[1],north:c.bounds.max[1],staticGeometry:true,coverageRequired:false});
 for(const c of registry.chunks)planner.commit(c.domainId,{chunkId:c.chunkId,tier:'near'});
 const c=registry.chunks[0]!;assert.throws(()=>planner.commit('wrong',{chunkId:c.chunkId,tier:'near'}));
 assert.equal(planner.remove(c.domainId,c.chunkId),true);assert.throws(()=>planner.commit(c.domainId,{chunkId:c.chunkId,tier:'near'}));
});
