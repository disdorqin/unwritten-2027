import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {observeAssetStages,pairAssetStages} from './asset-stage-clock.mjs';
test('one realm, no LoAF required; concurrent wall stages are not additive or causal',async()=>{
 let now=10;const original=Promise.resolve({state:'mounted'}),c={recordStage:()=>42},l={mountChunk:()=>original},old=l.mountChunk;
 const window={__uw4Slice:{containers:c,loader:l}};
 vm.runInNewContext('('+observeAssetStages.toString()+')()',{window,performance:{timeOrigin:1234,now:()=>now}});
 assert.equal(l.mountChunk('chunk'),original);now=70;assert.equal(c.recordStage('glb','native-dispatch',15),42);await original;
 const clock=window.__f5AssetClock.finish();assert.equal(l.mountChunk,old);assert.equal(clock.parserCpuIsolated,false);
 assert.throws(()=>pairAssetStages(clock,[],9876),/origin/);
 const frames=pairAssetStages(clock,[{from:20,to:60},{from:60,to:180}],1234);assert.equal(frames[0].stages.length,2);
 for(const s of frames[0].stages){assert.equal(s.overlapMs,40);assert.equal(s.completed,false)}
 assert.ok(frames[1].over100);assert.ok(frames[1].stages.every(s=>s.completed));
});
