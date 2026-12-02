import assert from 'node:assert/strict';
import test from 'node:test';
import {installRenderLifecycle} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/render-lifecycle';

test('hidden and lost graphics suspend only visual frames and share one heartbeat timer',()=>{
 const doc=Object.assign(new EventTarget(),{hidden:false}),canvas=new EventTarget();
 let job:(()=>void)|undefined,beats=0,resets=0;
 const heartbeat=()=>job?.();
 const win=Object.assign(new EventTarget(),{
  setInterval(fn:()=>void){assert.equal(job,undefined);job=fn;return 1;},
  clearInterval(){job=undefined;},
 });
 const state=installRenderLifecycle(doc as unknown as Document,win as unknown as Window,
   canvas as HTMLCanvasElement,()=>beats++,()=>resets++);
 assert.equal(state.active(),true);
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(state.active(),false);
 heartbeat();assert.equal(beats,1);
 canvas.dispatchEvent(new Event('webglcontextlost'));assert.equal(state.active(),false);
 doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(state.active(),false);
 heartbeat();assert.equal(beats,2);
 canvas.dispatchEvent(new Event('webglcontextrestored'));assert.equal(state.active(),true);
 assert.equal(job,undefined);assert.equal(resets,1);
 canvas.dispatchEvent(new Event('webglcontextlost'));heartbeat();assert.equal(beats,3);
 win.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));
 assert.equal(job,undefined);win.dispatchEvent(new Event('pageshow'));assert.notEqual(job,undefined);
 state.dispose();assert.equal(job,undefined);assert.equal(state.active(),false);
 canvas.dispatchEvent(new Event('webglcontextrestored'));assert.equal(state.active(),false);
});
