import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createInventoryBoundVaultGuardian} from '../src/presence/mounted-vault-navigation-runtime';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {r30DeepFrames,r30LayerWorld} from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {r30NavigationCoreSocket} from '../tools/voxel-tavern/town-blockout/town-c-r30-vault-interior';

test('GC03 actual palace passage opens only after durable guardian confirmation; navigation pickup uses real mounted geometry',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc03-vault-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const inv=createUndergroundInventoryStore(dir);
 let now=1795850000000;
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const host=createMountedPresenceUnderground({road,water,inventory:inv,interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined,now:()=>now}});
 assert.ok(host?.vault);t.after(()=>host.dispose());
 const principalId='a'.repeat(32),domainId='underground/palace';
 const world=(east:number,north:number,height=-2.4)=>({...r30LayerWorld(r30DeepFrames.minus190,{east,north,height}),yaw:0});
 const foot=world(r30NavigationCoreSocket.foot.east,r30NavigationCoreSocket.foot.north),aim=world(r30NavigationCoreSocket.aim.east,r30NavigationCoreSocket.aim.north,r30NavigationCoreSocket.aim.height);
 foot.yaw=Math.atan2(aim.east-foot.east,aim.north-foot.north);
 const context=()=>({principalId,domainId,domainRevision:1,now,foot});
 const intent={action:'vault',operation:'claim-navigation-core'};
 assert.equal(host.supportsStep(domainId,world(0,125.4),world(0,126.1)),false);
 assert.equal(await host.vault.action(context(),intent),false);
 // Original guardian reducer exercised under isolated deterministic combat
 // input. This is NOT evidence of the production hit/attack host.
 const guard=createInventoryBoundVaultGuardian(inv,{encounterId:'test/guardian',partySize:1,now:()=>now,
 soloStageHealth:12,pickDamage:6,snowDamage:4,glancingPickDamage:1,armourBreakHits:2,transitionMs:2400,readCoreWindow:()=>'both'});
 guard.updateOccupancy({insideArena:true,crossedMidline:true,atHandCue:false,guardianHasSight:true});
 now+=3000;let i=0;
 const hit=(tool:'pickaxe'|'snowball',target:'joint'|'armour'|'stone-core',plateId?:string)=>guard.hit({id:'hit-'+(++i),actorId:principalId,tool,target,plateId});
 hit('pickaxe','joint');hit('pickaxe','joint');now+=2400;
 hit('snowball','armour','shoulder');hit('snowball','armour','shoulder');hit('snowball','armour','shoulder');now+=2400;
 hit('pickaxe','stone-core');hit('pickaxe','stone-core');
 assert.equal(inv.vaultOpened(),false);
 assert.equal(guard.confirmYielded(false),false);
 assert.equal(guard.confirmYielded(true),true);
 assert.equal(inv.vaultOpened(),true);
 for(let n=125.4;n<142.5;n+=.2)assert.ok(host.supportsStep(domainId,world(0,n),world(0,n+.2)),'vault path '+n);
 for(let n=142.5;n>125.5;n-=.2)assert.ok(host.supportsStep(domainId,world(0,n),world(0,n-.2)),'return '+n);
 assert.equal(host.supportsStep(domainId,world(0,165.9),world(0,167)),false);
 assert.equal(await host.vault.action({...context(),foot:{...foot,yaw:foot.yaw+Math.PI}},intent),false);
 assert.equal(await host.vault.action(context(),{...intent,principalId}),false);
 assert.equal(await host.vault.action(context(),intent),true);
 assert.ok(inv.equipmentReceipt(principalId,'navigation-core'));
 assert.equal(await host.vault.action(context(),intent),true);
 const reopened=createUndergroundInventoryStore(dir);
 assert.equal(reopened.vaultOpened(),true);
 assert.deepEqual(reopened.equipmentReceipt(principalId,'navigation-core'),inv.equipmentReceipt(principalId,'navigation-core'));
 assert.equal(reopened.equipmentReceipt('b'.repeat(32),'navigation-core'),undefined);
});
