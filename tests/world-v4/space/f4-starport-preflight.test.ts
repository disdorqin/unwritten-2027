import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStarportPreviewLease} from '../../../src/client/engine/player/starport-preview-lease';
test('no overlapping V/S stage, canceled late result releases; revisit acquires a new lease without committing an arrival',async()=>{
 let done!:()=>void,n=0,free=0,aborted=0;
 const life=createStarportPreviewLease(signal=>new Promise<{ready():boolean;release():void}>(r=>{n++;signal.addEventListener('abort',()=>aborted++);done=()=>r({ready:()=>true,release:()=>{free++}});}));
 const flush=()=>new Promise(r=>setTimeout(r,0));
 life.tick(1);life.tick(1);assert.equal(n,1);const old=done;
 life.tick(undefined);assert.equal(aborted,1);life.tick(2);old();await flush();assert.equal(free,1);assert.equal(life.ready(),false);
 done();await flush();assert.ok(life.ready());life.tick(undefined);assert.equal(free,2);assert.equal(life.ready(),false);
});
