import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferCompatibleWebGlAtStartup,boundedGraphicsStartup,GraphicsStartupTimeout} from '../../src/client/engine/bootstrap';
test('auto starts on compatibility path only for explicit software or no WebGPU adapter',async()=>{
 const has=(info:{isFallbackAdapter?:boolean;architecture?:string;description?:string})=>({requestAdapter:async()=>({info})});
 assert(await preferCompatibleWebGlAtStartup(undefined));
 assert(await preferCompatibleWebGlAtStartup({requestAdapter:async()=>null}));
 assert(await preferCompatibleWebGlAtStartup(has({isFallbackAdapter:true})));
 assert(await preferCompatibleWebGlAtStartup(has({architecture:'SwiftShader device'})));
 assert(!(await preferCompatibleWebGlAtStartup(has({description:'NVIDIA GeForce RTX 4060'}))));
 assert(!(await preferCompatibleWebGlAtStartup(has({}))));
 assert(!(await preferCompatibleWebGlAtStartup({requestAdapter:async()=>{throw Error('probe denied');}})));
 assert(await preferCompatibleWebGlAtStartup({requestAdapter:()=>new Promise(()=>{})},5));
});
test('stalled graphics initialization reports failure and disposes any late device',async()=>{
 let complete!:(v:{destroy():void})=>void,disposed=0;
 const pending=new Promise<{destroy():void}>(r=>complete=r);
 await assert.rejects(boundedGraphicsStartup(pending,'webgpu',5),GraphicsStartupTimeout);
 complete({destroy(){disposed++;}});
 await Promise.resolve();await Promise.resolve();
 assert.equal(disposed,1);
 const device={destroy(){disposed++;}};
 assert.equal(await boundedGraphicsStartup(Promise.resolve(device),'webgl2',30),device);
 assert.equal(disposed,1);
});
