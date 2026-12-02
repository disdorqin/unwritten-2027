import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createZodiacStarStoneAuthority} from '../src/presence/zodiac-star-stone-authority';
import {zodiacStarStoneIds} from '../src/shared/zodiac-star-stones';
import {parseForgeIntent,type ForgeOperation} from '../src/shared/underground-gameplay-protocol';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {createWarriorForgeHall,warriorForgeHallSite} from '../tools/voxel-tavern/town-blockout/underground-warrior-forge-hall';
import {r30DeepFrames,r30LayerWorld} from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';

test('GC03 F2 consumes real mounted warrior-city sockets, current ring state and durable inventory',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc03-mounted-forge-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 let now=1795850000000;const principalId='a'.repeat(32),domainId='underground/warrior-city';
 const inventory=createUndergroundInventoryStore(dir),mining=inventory.mining();
 // Isolated test preconditions only; do not claim production sources are installed.
 inventory.commitMiningAndInventory(principalId,mining,{kind:'fragment',mineral:'ice-crystal-shard',amount:2});
 inventory.commitMiningAndInventory(principalId,mining,{kind:'core',mineral:'stardust',amount:3});
 const ring=createZodiacStarStoneAuthority({nowMs:()=>now,origin:()=>undefined,playerPosition:()=>undefined,
  canPickup:()=>false,canDeposit:()=>false,xiaoweiScene:()=>({atRingPassage:false,atNewYearsEveWitness:false,bellHandoffConfirmed:false})},
  {load:()=>({version:1,now,goatRevealed:true,stones:zodiacStarStoneIds.map(id=>({id,revision:1,phase:'in-ring'}))}),save:()=>undefined});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const host=createMountedPresenceUnderground({road,water,inventory,interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined,now:()=>now},
  forgePolicy:{ring,recipe:{iceCrystalShards:2,stardustOre:2},heating:{durationMs:8000,min:.2,max:.9,initialLevel:.6,heatPerStoke:.1,decayPerSecond:.01,orePerStoke:1,refundRounding:'down'}}});
 assert.ok(host?.forge);t.after(()=>host.dispose());
 const hall=createWarriorForgeHall({...warriorForgeHallSite,height:0});t.after(()=>hall.dispose());
 const ctx=(action:ForgeOperation)=>{
  const s=hall.sockets[action],foot=r30LayerWorld(r30DeepFrames.minus165,s.foot),aim=r30LayerWorld(r30DeepFrames.minus165,s.aim);
  return {principalId,domainId,domainRevision:1,now,foot:{...foot,yaw:Math.atan2(aim.east-foot.east,aim.north-foot.north)}};
 };
 const intent=(operation:ForgeOperation,expectedRevision:number)=>({action:'forge',operation,socketId:'warrior-forge/'+operation,expectedRevision});
 const forge=host.forge;
 assert.equal(parseForgeIntent({...intent('install-core',0),principalId}),undefined);
 assert.equal(await forge.action({...ctx('install-core'),domainId:'underground/mine'},intent('install-core',0)),false);
 assert.equal(await forge.action({...ctx('install-core'),foot:{...ctx('install-core').foot,yaw:ctx('install-core').foot.yaw+Math.PI}},intent('install-core',0)),false);
 for(const [i,operation] of (['install-core','place','stoke','collect','fuel'] as const).entries()){
  if(operation==='collect'){now+=8000;forge.tick?.();}
  assert.equal(await forge.action(ctx(operation),intent(operation,i)),true,operation);
 }
 assert.ok(inventory.equipmentReceipt(principalId,'booster'));
 assert.equal(inventory.fuelSeconds(principalId),600);
 assert.equal(createUndergroundInventoryStore(dir).fuelSeconds(principalId),600);
});
