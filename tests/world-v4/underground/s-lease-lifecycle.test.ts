import test from 'node:test';
import assert from 'node:assert/strict';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../../src/client/engine/physics/support-resource-registry';
const assetId='uw.test.concurrent-s';
const spec={assetId,revision:'r1',uri:'/models/test.s.json',domainId:'mine',chunkId:'a',instanceId:'a.1'};
const raw={schemaVersion:2,assetId,source:'lease regression',frame:{space:'world',axes:'ENH'},floors:[{min:[0,0,0],max:[1,1,.2]}],colliders:[{min:[2,2,0],max:[3,3,2]}]};
function deferred(){let resolve!:(v:unknown)=>void;let signal:AbortSignal|undefined;let calls=0;const promise=new Promise(r=>resolve=r);return {fetch:async(_uri:string,s?:AbortSignal)=>{calls++;signal=s;return promise},resolve,get signal(){return signal},get calls(){return calls}}}
test('S coalescing: duplicate pending placement refused, one cancellation cannot cancel another',async()=>{
 const ix=new SupportIndex(),f=deferred(),r=new SupportResourceRegistry(ix,f.fetch),a=new AbortController();
 const p=r.acquire({...spec,signal:a.signal}),q=r.acquire({...spec,domainId:'other',chunkId:'b',instanceId:'b.1'});
 await assert.rejects(r.acquire(spec),/already exists/);
 a.abort();await assert.rejects(p,/aborted/);
 assert.equal(f.calls,1);assert.equal(f.signal?.aborted,false);
 f.resolve(raw);const l=await q;assert.equal(ix.size,2);assert.equal(r.activeLeaseCount,1);
 assert.equal(ix.query({east:.5,north:.5,heightH:.2,maxDrop:.01,domainId:'other'})?.chunkId,'b');
 l.release();assert.equal(ix.size,0);
});
test('domain exit cancels pending S, ignores late source, can reacquire',async()=>{
 const ix=new SupportIndex(),f=deferred();let calls=0;
 const r=new SupportResourceRegistry(ix,async(u,s)=>++calls===1?f.fetch(u,s):raw,0);
 const p=r.acquire(spec);await Promise.resolve();r.releaseDomain('mine');await assert.rejects(p,/aborted/);
 assert.equal(f.signal?.aborted,true);f.resolve(raw);await Promise.resolve();
 assert.equal(ix.size,0);assert.equal(r.activeLeaseCount,0);
 const l=await r.acquire(spec);assert.equal(calls,2);assert.equal(ix.size,2);
 l.release();assert.equal(r.parsedSidecarCount,0);
 assert.equal(r.cacheDiagnostics.useEntries,0);
});
test('S conflict rollback preserves original owner and releases only inserted IDs',async()=>{
 const ix=new SupportIndex(),r=new SupportResourceRegistry(ix,async()=>raw);
 const l=await r.acquire(spec);
 await assert.rejects(r.acquire({...spec,domainId:'another',chunkId:'b'}),/already leased/);
 assert.equal(ix.size,2);assert.equal(r.activeLeaseCount,1);
 assert.equal(ix.query({east:.5,north:.5,heightH:.2,maxDrop:.01,domainId:'mine'})?.chunkId,'a');
 assert.equal(l.release(),true);assert.equal(ix.size,0);
});
test('failed or cancelled S identities cannot accumulate orphaned LRU metadata',async()=>{
 const ix=new SupportIndex(),r=new SupportResourceRegistry(ix,async()=>{throw new Error('unavailable')},2);
 for(let i=0;i<64;i++)await assert.rejects(r.acquire({...spec,uri:`/models/missing-${i}.json`}),/unavailable/);
 assert.deepEqual(r.cacheDiagnostics,{parsed:0,referencedSources:0,pendingSources:0,useEntries:0,pendingPlacements:0,activeLeases:0,bspSources:0});
 const cached=new SupportResourceRegistry(ix,async()=>raw,2);
 for(let i=0;i<8;i++){const l=await cached.acquire({...spec,uri:`/models/real-${i}.json`});l.release()}
 assert.equal(cached.cacheDiagnostics.parsed,2);assert.equal(cached.cacheDiagnostics.useEntries,2);
 assert.throws(()=>new SupportResourceRegistry(ix,async()=>raw,-1),/invalid/);
 assert.equal(ix.size,0);
});
