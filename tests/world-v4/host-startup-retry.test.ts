import assert from 'node:assert/strict';
import {test} from 'node:test';
import {retryHostStartup,isCoveredDrawSetChanged} from '../../src/client/engine/rendering/host-startup-retry';
const changed=()=>Error('prewarm draw set changed; retry with current workset');
test('streamed draw-set replacement invalidates a warm candidate, not the playable world',()=>{
 assert.equal(isCoveredDrawSetChanged(changed()),true);
 assert.equal(isCoveredDrawSetChanged(Error('GPU fence failed')),false);
 assert.equal(isCoveredDrawSetChanged('prewarm draw set changed; retry with current workset'),false);
});
test('startup re-plans after transient growth with one bounded wall deadline',async()=>{
 let n=0,t=0;
 const ms:number[]=[];
 const result=await retryHostStartup(async remaining=>{ms.push(remaining);t+=5;if(++n<3)throw changed();return 'fenced'}, {signal:new AbortController().signal,guard:()=>true,timeoutMs:30,now:()=>t});
 assert.equal(result,'fenced');assert.deepEqual(ms,[30,25,20]);
});
test('startup never retries a lost guard, aborted signal or other GPU error',async()=>{
 for(const mode of ['guard','abort','gpu','deadline','cap']){
  let n=0,t=0,active=true;const ac=new AbortController();
  await assert.rejects(retryHostStartup(async()=>{n++;if(mode==='guard')active=false;if(mode==='abort')ac.abort();if(mode==='deadline')t=100;if(mode==='gpu')throw Error('GPU fence failed');throw changed()},
   {signal:ac.signal,guard:()=>active,timeoutMs:30,now:()=>t}));
  assert.equal(n,mode==='cap'?4:1);
 }
});
