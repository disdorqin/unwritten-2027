import test from 'node:test';import assert from 'node:assert/strict';import {startupWaterfall} from './startup-waterfall.mjs';
test('overlapping transfers, cross-boundary requests and unknown sizes do not inflate first frame',()=>{
 const row=(startTime,responseStart,responseEnd,encodedBodySize)=>({name:'http://localhost/real.glb?sha=123',startTime,responseStart,responseEnd,encodedBodySize});
 assert.deepEqual(startupWaterfall([row(10,20,50,80),row(15,45,75,32),row(55,58,59,0),row(70,71,72,100)],60).glb,{requests:3,complete:2,encodedCompleteBytes:80,opaqueOrEmpty:1,requestWallUnionMs:50,responseBodyUnionMs:40});
});
