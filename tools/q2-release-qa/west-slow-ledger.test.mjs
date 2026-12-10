import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {installWestLedger,attachSlowWestLedger} from './west-slow-ledger.mjs';
test('only actual requests count; durable rows precede arm completion and include abort/adoption',async()=>{
 const rows=[],frames=[],w={};w.top=w;w.__f5Send=async r=>{rows.push(r)};
 const scope=vm.createContext({window:w,performance:{timeOrigin:100,now:()=>20},document:{querySelector:()=>({hidden:true})},requestAnimationFrame:f=>frames.push(f),URL});
 vm.runInContext('('+installWestLedger.toString()+')()',scope);const c=new AbortController();let resolve;
 const readResult=new Promise(r=>resolve=r),owner={begin(k,s,fn){if(k==='skip')return;this.read=fn(c.signal)},take(k){if(k==='skip')return;return this.read}};
 w.__uw4Slice={loader:{sReadAhead:owner,westTimings:[{name:'https://test/x.s?private=1',requestStart:2,responseStart:21,transferSize:20}]},presence:{currentDomain:'west'},sim:{pose:{grounded:true}}};
 owner.begin('skip',c.signal,()=>readResult);assert.equal(rows.length,1);owner.begin('real',c.signal,()=>readResult);assert.equal(rows.at(-1).event,'read-started');owner.take('real');c.abort();resolve();await owner.read;await w.__f5WestLedger.finish('complete');
 assert.deepEqual(rows.map(x=>x.event),['instrumented','read-started','verified-consumer-took-read','read-aborted','arm-ended']);assert.equal(rows.at(-1).started,1);assert.equal(rows.at(-1).cancelled,1);assert.equal(rows.at(-1).active,0);assert.equal(rows[1].timings[0].path,'/x.s');assert.equal(rows[1].timings[0].ttfb,19);
});
test('host serializes writes and does not acknowledge a failed sink',async()=>{
 const main={},saved=[];let binding;const p={mainFrame:()=>main,exposeBinding:async(_,f)=>{binding=f},addInitScript:async()=>{},evaluate:async()=>{}};
 const stop=await attachSlowWestLedger(p,{sha:'a'.repeat(40),bundleSha:'b'.repeat(64),arm:'on',deliver:async r=>{saved.push(r);if(r.seq===2)throw Error('sink unavailable')}});
 await binding({frame:{}},{event:'ignored'});await binding({frame:main},{event:'read-started'});await assert.rejects(binding({frame:main},{event:'arm-ended'}),/sink/);await assert.rejects(stop('done'),/sink/);assert.equal(saved[0].seq,1);assert.equal(saved.length,2);
});
