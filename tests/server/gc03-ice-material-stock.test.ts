import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store.js';
import {createBoosterForge} from '../../src/presence/booster-forge.js';
import {zodiacStarStoneIds} from '../../src/shared/zodiac-star-stones.js';

test('actual ice column ledger: regrowth pauses closed, storage and irreversible public donation persist; F2 spends public before personal',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gc03-ice-')),a='a'.repeat(32),b='b'.repeat(32);
 try{
  let s=createUndergroundInventoryStore(dir);let now=1_000_000;
  assert.equal(s.harvestIce(a,'bad-pose',now,()=>false),false);
  assert.ok(s.harvestIce(a,'one',now,()=>true));assert.ok(s.harvestIce(a,'one',now,()=>true));
  assert.equal(s.harvestIce(b,'rival',now,()=>true),false);
  assert.deepEqual(s.iceStock(a),{carried:2,stored:0,publicStock:0});
  assert.equal(s.materialForgeProfile(a)?.iceCrystalShards,0);
  assert.ok(s.moveIceStock(a,'store','store',now,()=>true));
  assert.ok(s.moveIceStock(a,'donate','donate',now,()=>true));
  assert.equal(s.iceStock(a)?.publicStock,2);
  assert.ok(s.operateIceWindow(a,'close',now,false));
  assert.equal(s.operateIceWindow(b,'race',now,false),false);
  now+=90_000;s.tickIceWindow(now);
  assert.equal(s.iceWindow(now).conditions.frozen,false);
  now+=2_000_000;assert.equal(s.canHarvestIce(b,now),false);
  assert.ok(s.operateIceWindow(b,'open',now,true));now+=45_000;s.tickIceWindow(now);
  now+=1_200_000;assert.ok(s.harvestIce(b,'two',now,()=>true));
  assert.ok(s.moveIceStock(b,'store2','store',now,()=>true));
  s=createUndergroundInventoryStore(dir);
  assert.deepEqual(s.iceStock(b),{carried:0,stored:2,publicStock:2});
  // Fixture ring completion and ore credit are isolated transaction inputs.
  assert.ok(s.commitMiningAndInventory(b,s.mining(),{kind:'core',mineral:'stardust',amount:2}));
  const f=createBoosterForge({forgeId:'warrior-forge',socketIds:{'install-core':'core',place:'place',stoke:'stoke',collect:'collect',fuel:'fuel'},
   recipe:{iceCrystalShards:3,stardustOre:1},readInstalledStones:()=>zodiacStarStoneIds,now:()=>now,
   readProfile:s.materialForgeProfile,save:(n,c,r)=>s.commitForge(n,c,r,true)});
  const cmd=(action:'install-core'|'place',socketId:string)=>f.submit({playerId:b,requestId:action,action,socketId,forgeId:'warrior-forge',expectedRevision:f.readForge().revision});
  assert.equal(cmd('install-core','core').kind,'accepted');assert.equal(cmd('place','place').kind,'accepted');
  assert.deepEqual(s.iceStock(b),{carried:0,stored:1,publicStock:0});
  assert.equal(s.forgeProfile(b)?.stardustOre,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
