import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createUndergroundInventoryStore } from '../../src/presence/underground-inventory-store.js';

test('pickaxe receipt and mining state plus inventory survive restart as atomic records',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'qb-inventory-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const id='a'.repeat(32),other='b'.repeat(32),store=createUndergroundInventoryStore(dir);
 assert.equal(await store.grantPickaxeOnce(id),'granted');assert.equal(await store.grantPickaxeOnce(id),'already-granted');
 const mining={deposits:[{id:'ore',hits:1}],cores:[],players:[]};
 assert.equal(store.commitMiningAndInventory(id,mining,{kind:'fragment',mineral:'stardust',amount:1}),true);
 assert.equal(store.commitMiningAndInventory(id,mining,{kind:'core',mineral:'stardust',amount:-1}),false);
 const restored=createUndergroundInventoryStore(dir);
 assert.deepEqual(restored.mining(),mining);assert.deepEqual(restored.inventory(id),{pickaxe:true,fragments:{stardust:1},cores:{}});
 assert.deepEqual(restored.inventory(other),{pickaxe:false,fragments:{},cores:{}});
 assert.equal(await restored.grantPickaxeOnce(id),'already-granted');
});
