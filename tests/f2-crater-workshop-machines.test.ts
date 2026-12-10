import {test} from 'node:test';import assert from 'node:assert/strict';import {applyCraterMachine,readCraterMachines,type CraterStock} from '../src/presence/crater-workshop-stock.js';
test('original turn, pump and switch rules persist at supplied host day and time',()=>{
 const d:{players:{};craterStock?:CraterStock}={players:{}},id='a'.repeat(32);
 assert.ok(applyCraterMachine(d,id,0,5,10,{kind:'pull-track-switch'}));assert.equal(readCraterMachines(d,5,10)?.thrown,true);
 assert.equal(applyCraterMachine(d,id,0,5,10,{kind:'pull-track-switch'}),false);
 assert.ok(applyCraterMachine(d,id,1,5,10,{kind:'turn-dial',index:1,direction:-1}));
 assert.ok(applyCraterMachine(d,id,2,5,11,{kind:'pump-bellows'}));assert.ok(readCraterMachines(d,5,11)!.pressure>.45);
 const saved=JSON.parse(JSON.stringify(d));assert.equal(readCraterMachines(saved,6,900000)?.thrown,false);
 assert.equal(readCraterMachines(saved,6,900000)?.pressure,0);assert.equal(readCraterMachines(saved,6,900000)?.cast,false);
 assert.equal(readCraterMachines(saved,6,900000)?.angles[1],-.08);assert.equal(readCraterMachines(saved,4,8),undefined);
});
