import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Worker as ThreadWorker} from 'node:worker_threads';
import {run} from './cosmos-pc-runtime.browser.ts';
/** Only transport substitution: same immutable runtime worker bytes executed
 * in a real thread, same PlayCanvas Null device, scheduler, mesh and S code.
 * Browser test separately exercises native Web Worker/HTTP; no GPU here. */
test('Cosmos actual thread and PlayCanvas native mesh V/S transactions',async()=>{
 const originalFetch=globalThis.fetch,originalWorker=globalThis.Worker;
 globalThis.fetch=async (uri,opts)=>{
  if(typeof uri==='string'&&uri.startsWith('/models/'))return new Response(await readFile('public'+uri.split('?')[0]));
  return originalFetch(uri,opts);
 };
 globalThis.Worker=class {
  constructor(uri){
   this.closed=false;
   this.ready=originalFetch(uri).then(r=>r.text()).then(source=>{
    if(this.closed)throw Error('closed');
    const worker=new ThreadWorker("const {parentPort}=require('node:worker_threads');globalThis.postMessage=(d,t)=>parentPort.postMessage(d,t);parentPort.on('message',data=>globalThis.onmessage?.({data}));\n"+source,{eval:true});
    this.thread=worker;worker.on('message',data=>this.onmessage?.({data}));worker.on('error',err=>this.onerror?.({message:err.message}));return worker;
   });
   this.ready.catch(e=>{if(!this.closed)this.onerror?.({message:e.message})});
  }
  postMessage(data,transfer){void this.ready.then(w=>{if(!this.closed)w.postMessage(data,transfer)}).catch(()=>{})}
  terminate(){this.closed=true;void this.thread?.terminate()}
 };
 const canvas={id:'cosmos-null-test',width:320,height:180,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:320,height:180,left:0,top:0}}};
 try{
  const result=await run(canvas);
  assert.equal(result.split.active,4);assert.equal(result.released.bytes,0);assert(result.maxSDeltaM<.002);
  console.log('C_COSMOS_THREAD_PC '+JSON.stringify({...result,transport:'Node worker_threads exact generated browser worker and file-backed verified fetch'}));
 }finally{globalThis.fetch=originalFetch;globalThis.Worker=originalWorker}
});
