import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferCompatibleWebGlAtStartup} from '../../src/client/engine/bootstrap';
test('auto starts on compatibility path only for explicit software or no WebGPU adapter',async()=>{
 const has=(info:{isFallbackAdapter?:boolean;architecture?:string;description?:string})=>({requestAdapter:async()=>({info})});
 assert(await preferCompatibleWebGlAtStartup(undefined));
 assert(await preferCompatibleWebGlAtStartup({requestAdapter:async()=>null}));
 assert(await preferCompatibleWebGlAtStartup(has({isFallbackAdapter:true})));
 assert(await preferCompatibleWebGlAtStartup(has({architecture:'SwiftShader device'})));
 assert(!(await preferCompatibleWebGlAtStartup(has({description:'NVIDIA GeForce RTX 4060'}))));
 assert(!(await preferCompatibleWebGlAtStartup(has({}))));
 assert(!(await preferCompatibleWebGlAtStartup({requestAdapter:async()=>{throw Error('probe denied');}})));
 assert(!(await preferCompatibleWebGlAtStartup({requestAdapter:()=>new Promise(()=>{})},5)));
});
