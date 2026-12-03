import assert from 'node:assert/strict';
import test from 'node:test';
import {countWebGLDraw,WebGLProbe} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/webgl-probe';
test('actual overload selects element count, index type, range and instance count correctly',()=>{
 const cases=[
  ['drawElements',[4,6,5123,0],2,0,0],['drawElements',[4,6,5125,0],2,0,0],
  ['drawRangeElements',[4,5,1024,9,5123,12],3,0,0],['drawElementsInstanced',[4,6,5123,0,7],14,0,0],
  ['drawArrays',[5,2,8],6,0,0],['drawArrays',[6,1,7],5,0,0],['drawArraysInstanced',[0,1,7,3],0,21,0],
  ['drawArrays',[1,0,7],0,0,3],['drawArrays',[2,0,7],0,0,7],['drawArrays',[3,0,7],0,0,6],
  ['drawElementsInstanced',[4,6,5123,0,0],0,0,0],
 ] as const;
 for(const [method,args,triangles,points,lines] of cases)assert.deepEqual(countWebGLDraw(method,args),{known:true,triangles,points,lines});
 assert.equal(countWebGLDraw('drawElements',[4,5]).known,false);
 assert.equal(countWebGLDraw('drawArrays',[11,0,8]).known,false);
 assert.equal(countWebGLDraw('drawArraysInstanced',[4,0,99,Number.MAX_SAFE_INTEGER]).known,false);
});
test('probe separates real views and allocation, maintains old total and preserves draw receiver',()=>{
 const stub={bufferData(..._a:unknown[]){},bufferSubData(..._a:unknown[]){},drawElements(){return this;}};
 const p=WebGLProbe.install(stub);assert.ok(p);
 stub.bufferData(34963,65536,35044);
 stub.bufferSubData(34963,10000,new Uint16Array(10),1,3);
 const i=stub.drawElements as (...args:unknown[])=>unknown;
 assert.equal(i.call(stub,4,6,5123,0),stub);
 assert.equal(p.read().triangles,2);
 assert.equal(p.read().bufferAllocationBytes,65536);
 assert.equal(p.read().bufferTransferBytes,6);
 assert.equal(p.read().bufferBytes,65542);
 p.uninstall();
});
