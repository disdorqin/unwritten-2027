import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WorldPartitionIndex} from '../../../src/client/engine/world/world-partition';
import type {CompiledChunk} from '../../../src/client/engine/world/domain-loader';
const chunk=(chunkId:string):CompiledChunk=>({domainId:'weiyang-hub',chunkId,bounds:{min:[270,423,-6.3],max:[278,449,-2]},assets:[],instances:[]});
test('retired near berth is removed from spatial owner index and can be indexed again',()=>{
 const p=new WorldPartitionIndex(),c=chunk('original-weiyang-d09-expedition');
 p.registerChunk(c);assert.equal(p.chunksAt(c.domainId,274,430).length,1);
 assert(p.removeUnscopedChunk(c.chunkId));assert.deepEqual(p.chunksAt(c.domainId,274,430),[]);
 assert(!p.removeUnscopedChunk(c.chunkId));p.registerChunk(c);assert.equal(p.counts.chunks,1);
});
