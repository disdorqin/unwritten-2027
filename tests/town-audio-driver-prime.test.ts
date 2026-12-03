import assert from 'node:assert/strict';
import test from 'node:test';
import {createTownAudioDriverPrime} from '../tools/voxel-tavern/town-blockout/town-audio-driver-prime';
test('prime allocates one idle driver without playback, routing, or resume',()=>{
 let count=0,t=0;
 const driver=createTownAudioDriverPrime(()=>{count++;t+=63;return{resume(){throw Error('unexpected resume');},destination:undefined};},()=>t);
 assert.deepEqual(driver.prime(),{status:'allocated',ms:63});assert.equal(count,1);
 assert.deepEqual(driver.prime(),{status:'existing',ms:0});assert.equal(driver.get(),driver.get());
 assert.equal(count,1);
});
test('normal use remains lazy and failed optional allocation does not prevent later normal use',()=>{
 let calls=0;
 const policy=createTownAudioDriverPrime(()=>{if(++calls===1)throw Error('blocked');return {id:calls};});
 assert.equal(calls,0);assert.equal(policy.prime().status,'unavailable');
 assert.deepEqual(policy.get(),{id:2});assert.equal(calls,2);
});
