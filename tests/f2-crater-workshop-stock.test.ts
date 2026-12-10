import {test} from 'node:test';import assert from 'node:assert/strict';
import {applyCraterStock,validCraterStock,readCraterStock,type CraterStock} from '../src/presence/crater-workshop-stock.js';
test('held item is withdrawn once, stable across restart, and consumed only by correct original basket',()=>{
 const id='a'.repeat(32),other='b'.repeat(32);
 const d:{players:Record<string,{cores:Record<string,number>}>;craterStock?:CraterStock}={players:{[id]:{cores:{stardust:1}},[other]:{cores:{}}}};
 assert.equal(applyCraterStock(d,other,0,{kind:'equip-existing-core',mineral:'stardust'}),false);
 assert.equal(applyCraterStock(d,id,0,{kind:'equip-existing-core',mineral:'stardust'}),true);assert.equal(d.players[id].cores.stardust,0);
 assert.equal(applyCraterStock(d,id,0,{kind:'equip-existing-core',mineral:'stardust'}),false);
 const saved=JSON.parse(JSON.stringify(d));assert.ok(validCraterStock(saved.craterStock));assert.equal(readCraterStock(saved,other)?.held,null);
 assert.equal(applyCraterStock(saved,id,1,{kind:'weigh-carried-lump'}),true);const weighed=readCraterStock(saved,id)!;assert.ok(weighed.scaleKg>0&&weighed.held);
 assert.equal(applyCraterStock(saved,id,2,{kind:'sort-carried-lump',bin:'scrap'}),false);
 assert.equal(applyCraterStock(saved,id,2,{kind:'sort-carried-lump',bin:'stardust'}),true);assert.equal(readCraterStock(saved,id)?.held,null);
 assert.equal(saved.craterStock.bins.stardust,1);assert.equal(applyCraterStock(saved,id,3,{kind:'return-carried-core'}),false);
});
