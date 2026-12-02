import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store.js';
import {createBoosterForge,boosterForgeHeatMs} from '../../src/presence/booster-forge.js';
import {zodiacStarStoneIds} from '../../src/shared/zodiac-star-stones.js';

test('F2 reducer persists material debit, accepted booster receipt, fuel, and assembly consumption together',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc03-forge-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 let store=createUndergroundInventoryStore(dir),now=10000;
 const owner='a'.repeat(32),other='b'.repeat(32);
 const mining=store.mining();
 // Test-only material deposits and ring witness. Not a production grant or
 // proof that either gathering route/stone story is currently mounted.
 store.commitMiningAndInventory(owner,mining,{kind:'fragment',mineral:'ice-crystal-shard',amount:2});
 store.commitMiningAndInventory(owner,mining,{kind:'fragment',mineral:'stardust',amount:3});
 store.commitMiningAndInventory(owner,mining,{kind:'core',mineral:'stardust',amount:3});
 const sockets={'install-core':'core',place:'place',stoke:'stoke',collect:'collect',fuel:'collect'} as const;
 let installed:readonly (typeof zodiacStarStoneIds)[number][]=[];
 const mount=()=>createBoosterForge({forgeId:'warrior-forge',socketIds:sockets,
  recipe:{iceCrystalShards:2,stardustOre:2},now:()=>now,readInstalledStones:()=>installed,
  readProfile:store.forgeProfile,save:store.commitForge,initial:store.forgeSnapshot()});
 let forge=mount();
 const cmd=(action:keyof typeof sockets,requestId:string,playerId=owner)=>({action,requestId,playerId,
  forgeId:'warrior-forge',socketId:sockets[action],expectedRevision:forge.readForge().revision});
 assert.equal(store.equipmentReceipt(owner,'booster'),undefined);
 assert.equal(store.forgeProfile(owner)?.stardustOre,3);
 assert.equal(forge.submit(cmd('install-core','blocked')).kind,'unavailable');
 installed=zodiacStarStoneIds;
 assert.equal(forge.submit(cmd('install-core','core')).kind,'accepted');
 assert.equal(forge.submit(cmd('place','place')).kind,'accepted');
 assert.equal(forge.submit(cmd('stoke','stoke')).kind,'accepted');
 store=createUndergroundInventoryStore(dir);forge=mount();
 assert.equal(store.forgeProfile(owner)?.stardustOre,1);
 assert.equal(store.forgeProfile(owner)?.iceCrystalShards,0);
 assert.equal(forge.submit(cmd('collect','early')).kind,'unavailable');
 now+=boosterForgeHeatMs;
 assert.equal(forge.submit(cmd('collect','other',other)).kind,'unavailable');
 const collect=cmd('collect','collect');
 assert.equal(forge.submit(collect).kind,'accepted');
 const receipt=store.equipmentReceipt(owner,'booster')!;
 assert.equal(receipt.part,'booster');assert.equal(receipt.accepted,true);
 assert.equal(store.equipmentReceipt(other,'booster'),undefined);
 assert.equal(store.equipmentReceipt(owner,'navigation-core'),undefined);
 const fuel=cmd('fuel','fuel');
 assert.equal(forge.submit(fuel).kind,'accepted');
 store=createUndergroundInventoryStore(dir);forge=mount();
 assert.equal(forge.submit(collect).kind,'replayed');
 assert.equal(forge.submit(fuel).kind,'replayed');
 assert.equal(store.fuelSeconds(owner),600);
 assert.equal(store.inventory(owner)?.fragments.stardust,3);
 assert.deepEqual(store.equipmentReceipt(owner,'booster'),receipt);
 const assembly={revision:1,carried:[],installed:['booster'] as const,ignited:false};
 assert.equal(store.commitAssembly(other,0,assembly,[receipt.receiptId],()=>true),false);
 assert.equal(store.commitAssembly(owner,0,assembly,['forged'],()=>true),false);
 assert.equal(store.commitAssembly(owner,0,assembly,[receipt.receiptId],()=>false),false);
 assert.equal(store.commitAssembly(owner,0,assembly,[receipt.receiptId],()=>true),true);
 store=createUndergroundInventoryStore(dir);
 assert.equal(store.equipmentReceipt(owner,'booster'),undefined);
 assert.equal(store.forgeProfile(owner)?.boosterOwned,true);
 assert.deepEqual(store.readAssembly(owner),{revision:1,installed:['booster'],ignited:false});
 assert.equal(store.commitAssembly(owner,0,assembly,[receipt.receiptId],()=>true),false);
 assert.equal(store.commitAssembly(owner,1,{revision:2,carried:[],installed:['booster','snow-wing','navigation-core'],ignited:true},[],()=>true),false);
 // The trusted claim boundary is tested via the real passport WS suite.
 assert.equal(store.claimSummitWing(owner,()=>false),false);
 assert.equal(store.claimSummitWing(owner,()=>true),true);
 const wing=store.equipmentReceipt(owner,'snow-wing')!;
 assert.equal(wing.part,'snow-wing');
 assert.equal(store.equipmentReceipt(other,'snow-wing'),undefined);
 const both={revision:2,carried:[],installed:['booster','snow-wing'] as const,ignited:false};
 assert.equal(store.commitAssembly(owner,1,both,[receipt.receiptId],()=>true),false);
 assert.equal(store.commitAssembly(owner,1,both,[wing.receiptId],()=>true),true);
 store=createUndergroundInventoryStore(dir);
 assert.equal(store.snowWingClaimed(owner),true);
 assert.equal(store.equipmentReceipt(owner,'snow-wing'),undefined);
 assert.equal(store.claimSummitWing(owner,()=>true),true);
 assert.equal(store.equipmentReceipt(owner,'snow-wing'),undefined);
 assert.deepEqual(store.readAssembly(owner)?.installed,['booster','snow-wing']);
});
