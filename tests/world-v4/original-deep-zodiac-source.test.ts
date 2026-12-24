/** Real mounted source survey only; no guest, inventory seed or authority mutation. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {createUndergroundFirstShaftFileStore} from '../../src/presence/underground-first-shaft-runtime';
import {createUndergroundWaterState} from '../../src/presence/underground-water-state';
import {originalDeepSharedSites} from '../../src/client/engine/interaction/zodiac-drop-visual';
import type {MountedStoneSite} from '../../src/presence/mounted-zodiac-runtime';
import type {StarStoneLocation} from '../../src/shared/zodiac-star-stones';
const shape=(p:StarStoneLocation)=>({layer:p.layer,east:p.east,north:p.north,height:p.height});
test('all four native deep shared stone marker pins match actual original mounted authority sockets',{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-native-deep-zodiac-'));
 const dawnEpoch=1795850000000,now=()=>dawnEpoch+1000;
 let policy:Awaited<ReturnType<typeof createMountedPresenceCablePolicy>>|undefined;
 try{
  policy=await createMountedPresenceCablePolicy({
   authority:createCableLineAuthority(now),now,dawnEpoch,
   undergroundInventory:createUndergroundInventoryStore(dir),
   firstShaft:{store:createUndergroundFirstShaftFileStore(dir),nightWindowOpen:()=>true},
   water:createUndergroundWaterState({dawnEpoch,now}),
   interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined},
  });
  const geometry=policy.zodiacGeometry;assert.ok(geometry);
  for(const id of ['snake','horse','rooster','dog'] as const){
   const site:MountedStoneSite|undefined=geometry.sites.find(s=>s.id===id);const pin=originalDeepSharedSites[id];assert.ok(site,id);
   assert.deepEqual(shape(site.stand),shape(pin.stand));
   assert.deepEqual(shape(site.origin),shape(pin.origin));
   assert.equal(site.reach??1,pin.reach);
   assert.equal(site.steps,pin.steps);
   assert.equal(site.authoredArt??false,false);
   assert.equal(site.preparation,undefined);
   assert.ok(geometry.supports(site.stand),id+' source accepted foot');
  }
  assert.equal(geometry.sites.find(s=>s.id==='snake')?.nightOnly,true);
 }finally{policy?.dispose?.();await rm(dir,{recursive:true,force:true});}
});
