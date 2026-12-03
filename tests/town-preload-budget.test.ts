import assert from 'node:assert/strict';
import test from 'node:test';
import {townPreloadBudget,isTownPortable} from '../tools/voxel-tavern/town-blockout/town-preload-budget';

const M=1024*1024;
test('desktop can plan a larger static cache without claiming actual VRAM', ()=>{
 const b=townPreloadBudget({mobile:false,deviceMemoryGiB:16,maxTextureSize:16384,quotaBytes:10*1024*M,usageBytes:0});
 assert.equal(b.diskBytes,640*M);assert.equal(b.gpuTargetBytes,240*M);
 assert.equal(b.gpuConcurrent,1);assert.equal(b.neighbors,2);
});
test('weaker phone retains conservative in-memory copies and respects low disk headroom', ()=>{
 const b=townPreloadBudget({mobile:true,deviceMemoryGiB:2,quotaBytes:200*M,usageBytes:188*M});
 assert.equal(b.diskBytes,3*M);assert.equal(b.cpuTargetBytes,12*M);assert.equal(b.gpuTargetBytes,48*M);
 assert.equal(b.decodeConcurrent,1);assert.equal(b.neighbors,1);
});
test('mobile disk can exceed mobile residency; unknown storage and data saver do not start large fetches', ()=>{
 assert.equal(townPreloadBudget({mobile:true,quotaBytes:1024*M,usageBytes:0}).diskBytes,192*M);
 assert.equal(townPreloadBudget({mobile:true}).diskBytes,32*M);
 assert.equal(townPreloadBudget({mobile:false,saveData:true,quotaBytes:1024*M,usageBytes:0}).diskBytes,0);
 assert.equal(townPreloadBudget({mobile:false,quotaBytes:M,usageBytes:2*M}).diskBytes,0);
});
test('desktop iPad user agent still counts as portable; plain desktop does not', ()=>{
 assert.equal(isTownPortable('Mozilla (Macintosh; Intel Mac OS X)',5),true);
 assert.equal(isTownPortable('Mozilla (Macintosh; Intel Mac OS X)',0),false);
 assert.equal(isTownPortable('Mozilla Linux Android 13'),true);
});
