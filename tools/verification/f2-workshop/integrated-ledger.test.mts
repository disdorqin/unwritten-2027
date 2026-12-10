import {test} from 'node:test';import assert from 'node:assert/strict';import{mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';import{createUndergroundInventoryStore}from'../../../src/presence/underground-inventory-store.js';
test('original underground ledger atomically withdraws, reloads, refuses stale writes and sorts',()=>{const dir=mkdtempSync(join(tmpdir(),'f2-stock-test-')),id='a'.repeat(32);try{
 let s=createUndergroundInventoryStore(dir);assert.equal(s.transactCraterStock(id,0,{kind:'equip-existing-core',mineral:'stardust'},()=>true),false);
 assert.equal(s.commitMiningAndInventory(id,{deposits:[],cores:[],players:[]},{kind:'core',mineral:'stardust',amount:1}),true);
 assert.equal(s.transactCraterStock(id,0,{kind:'equip-existing-core',mineral:'stardust'},()=>false),false);
 assert.equal(s.transactCraterStock(id,0,{kind:'equip-existing-core',mineral:'stardust'},()=>true),true);
 s=createUndergroundInventoryStore(dir);assert.equal(s.craterStock(id)?.held?.kind,'stardust');assert.equal(s.transactCraterStock(id,0,{kind:'return-carried-core'},()=>true),false);
 assert.equal(s.transactCraterStock(id,1,{kind:'weigh-carried-lump'},()=>true),true);
 assert.equal(s.transactCraterStock(id,2,{kind:'sort-carried-lump',bin:'stardust'},()=>true),true);
 s=createUndergroundInventoryStore(dir);assert.equal(s.craterStock(id)?.bins.stardust,1);assert.equal(s.craterStock(id)?.held,null);
 }finally{rmSync(dir,{force:true,recursive:true})}});
