import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Application,Entity} from 'playcanvas';
import {RenderPipeline} from '../../src/client/engine/rendering/pipeline';
import {createHostWarmupOwner} from '../../src/client/engine/rendering/host-warmup-owner';
const flush=()=>new Promise<void>(r=>setImmediate(r));
test('one native warmup, one loading lease and one diagnostic reset despite 10000 stream callbacks',async()=>{
 let finish!:(value:number)=>void,starts=0,leases=0,releases=0,cancels=0;const values:number[]=[];
 const owner=createHostWarmupOwner({beginLoading:()=>{leases++;return()=>{releases++}},start:()=>{starts++;return new Promise<number>(r=>{finish=r})},cancelNative:()=>{cancels++},accept:v=>values.push(v),error:e=>assert.fail(String(e))});
 for(let i=0;i<10000;i++)assert.equal(owner.start(()=>true),i===0);
 assert.deepEqual([starts,leases,releases,cancels],[1,1,0,0]);finish(1);await flush();
 assert.deepEqual([starts,leases,releases,cancels],[1,1,1,0]);assert.deepEqual(values,[1]);assert.equal(owner.pending(),false);
});
test('device/authority generation invalidation retires exactly its own lease and rejects late success or error',async()=>{
 const jobs:{resolve:(v:number)=>void;reject:(e:unknown)=>void}[]=[],values:number[]=[],errors:unknown[]=[];let generation=0,loads=0,ends=0,cancels=0;
 const owner=createHostWarmupOwner({beginLoading:()=>{loads++;return()=>{ends++}},start:()=>new Promise<number>((resolve,reject)=>jobs.push({resolve,reject})),cancelNative:()=>{cancels++},accept:v=>values.push(v),error:e=>errors.push(e)});
 const start=()=>{const old=generation;return owner.start(()=>generation===old)};
 assert(start());generation++;owner.cancel();owner.cancel();assert(start());jobs[0]!.resolve(11);await flush();assert(owner.pending());assert.deepEqual(values,[]);assert.equal(ends,1);
 jobs[1]!.resolve(22);await flush();assert.deepEqual(values,[22]);assert.equal(ends,2);
 assert(start());generation++;jobs[2]!.reject(Error('obsolete'));await flush();assert.deepEqual(errors,[]);assert.equal(owner.pending(),false);
 assert(start());jobs[3]!.reject(Error('live failure'));await flush();assert.equal(errors.length,1);assert.equal(ends,loads);assert.equal(cancels,1);
});
test('native cancellation and diagnostic callback failures retire their own loading leases',async()=>{
 let releases=0,errors=0,finish!:(v:number)=>void;
 const o=createHostWarmupOwner({beginLoading:()=>()=>{releases++},start:()=>new Promise<number>(r=>{finish=r}),cancelNative:()=>{throw Error('driver fault')},accept:()=>{throw Error('diagnostic fault')},error:()=>{errors++}});
 assert(o.start(()=>true));const stale=finish;assert.doesNotThrow(o.cancel);assert.equal(releases,1);assert.equal(errors,1);
 assert(o.start(()=>true));stale(1);finish(2);await flush();assert.equal(releases,2);assert.equal(errors,2);assert(!o.pending());
});
test('actual RenderPipeline ordinary cancellation restores render policy, then retries one native frame',async()=>{
 const listeners=new Map<string,()=>void>();
 const app={autoRender:true,renderNextFrame:false,stats:{cpuRenderTime:2.75,drawCallCount:12},graphicsDevice:{renderer:'test-gpu'},scene:{clusteredLightingEnabled:false,lighting:{shadowsEnabled:false},ambientLight:{},exposure:1},on:(k:string,f:()=>void)=>listeners.set(k,f),off:(k:string,f:()=>void)=>{if(listeners.get(k)===f)listeners.delete(k)}} as unknown as Application;
 const pipeline=new RenderPipeline(app,{clusteredLighting:false,shadows:false,dayNight:false,weather:'none',backend:'test'});
 const camera={enabled:true,camera:{enabled:true}} as Entity;
 const values:string[]=[];let leases=0,ends=0;
 const owner=createHostWarmupOwner({beginLoading:()=>{leases++;return()=>{ends++}},start:()=>pipeline.warmShaders([camera]),cancelNative:()=>pipeline.cancelOrdinaryWarmup(),accept:v=>values.push(v.status),error:e=>assert.fail(String(e))});
 try{
  assert(owner.start(()=>true));assert.equal(app.autoRender,false);assert.equal(app.renderNextFrame,true);
  owner.cancel();assert.equal(app.autoRender,true);assert.equal(app.renderNextFrame,false);assert.equal(listeners.has('frameend'),false);
  assert(owner.start(()=>true));listeners.get('frameend')?.();await flush();
  assert.deepEqual(values,['rendered']);assert.equal(leases,2);assert.equal(ends,2);assert.equal(app.autoRender,true);assert.equal(app.renderNextFrame,false);assert.equal(listeners.has('frameend'),false);
 }finally{owner.cancel();pipeline.destroy()}
});
