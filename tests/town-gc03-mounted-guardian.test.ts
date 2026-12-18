import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createMountedZodiacRuntime} from '../src/presence/mounted-zodiac-runtime';
import {createZodiacStarStoneFileStore} from '../src/presence/zodiac-star-stone-store';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds,layout} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {r30DeepFrames,r30LayerWorld} from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {guardianTargets} from '../src/shared/vault-guardian-protocol';
import {mineSnowSiteIds} from '../src/shared/underground-gameplay-protocol';

test('real palace guardian art, accepted hit rays, dual-core combat and persisted navigation gate', {timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc03-guardian-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const inv=createUndergroundInventoryStore(dir);
 let now=1795850000000;
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const [e,n]=layout.plaza.spawn,wakePoint={east:e!,north:n!,height:grid.heightAt(e!,n!)};
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const host=createMountedPresenceUnderground({road,water,wakePoint,inventory:inv,interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined,now:()=>now}});
 assert.ok(host?.guardian&&host.vault);t.after(()=>host.dispose());
 const g=host.guardian,principalId='a'.repeat(32),domainId='underground/palace';
 const world=(east:number,north:number,height=-2.4)=>({...r30LayerWorld(r30DeepFrames.minus190,{east,north,height}),yaw:0});
 // Isolated combat inventory provisioning. No production grant or skipped
 // authority is used by the combat actions below.
 await inv.grantPickaxeOnce(principalId);
 for(let k=0;k<8;k++)for(const site of mineSnowSiteIds){await inv.collectSnowballOnce(principalId,site,now);now+=10_001;}
 assert.equal(inv.inventory(principalId)?.snowballs,48);
 let foot=world(0,115);
 const c=()=>({principalId,domainId,domainRevision:1,now,foot});
 const move=(east:number,north:number)=>{
  const p=world(east,north);
  const old=foot,steps=Math.ceil(Math.hypot(p.east-old.east,p.north-old.north)/.2);
  for(let i=1;i<=steps;i++){
   const x={east:old.east+(p.east-old.east)*i/steps,north:old.north+(p.north-old.north)*i/steps,height:p.height,yaw:foot.yaw};
   assert.ok(host.supportsStep(domainId,foot,x),'invalid real path '+JSON.stringify(x));foot=x;
  }
 };
 const aim=(id:string)=>{
  const t=guardianTargets.find(t=>t.id===id)!;
  const p=world(t.east,t.north,t.height),d={east:p.east-foot.east,north:p.north-foot.north,height:p.height-foot.height-1.65};
  foot={...foot,yaw:Math.atan2(d.east,d.north)};
  const r=Math.hypot(d.east,d.north,d.height);
  return {east:d.east/r,north:d.north/r,height:d.height/r};
 };
 const pick=(id:string)=>{aim(id);g.runtime.observe?.([c()]);return g.runtime.action(c(),{action:'guardian',operation:'strike',targetId:id});};
 const snow=(id:string)=>{const direction=aim(id);g.runtime.observe?.([c()]);return g.runtime.action(c(),{action:'snow-combat',operation:'throw',direction});};
 const before=foot,seat=host.survey.dogSeat;assert.ok(seat,'certified dog plinth approach');
 foot={...seat.stand,yaw:Math.atan2(seat.aim.east-seat.stand.east,seat.aim.north-seat.stand.north)};
 g.runtime.observe?.([c()]);g.runtime.tick?.();
 assert.equal(g.view().pose,'kneeling');assert.equal(host.canAcquireDog(c()),true);
 assert.equal(host.canAcquireDog({...c(),foot:{...foot,yaw:foot.yaw+Math.PI}}),false);
 const zodiac=createMountedZodiacRuntime({geometry:{ring:{...wakePoint,layer:'town'},sites:[{id:'dog',origin:{...seat.base,layer:domainId},stand:{...seat.stand,layer:domainId},verb:'俯身向守库者致意',steps:1,reach:.55}],supports:p=>host.supportsStep(p.layer,p,p),canAcquire:(_,ctx)=>host.canAcquireDog(ctx)},store:createZodiacStarStoneFileStore(join(dir,'zodiac.json')),now:()=>now,nightOpen:()=>true});
 const contact=()=>({peerId:1,context:c(),available:true,down:false});
 zodiac.observe([contact()]);const stone=zodiac.authority.snapshot(domainId).stones.find(s=>s.id==='dog')!;assert.ok(stone);
 const intent={id:'dog',revision:stone.revision};
 assert.equal(zodiac.action(contact(),{...intent,action:'pickup'}),false);
 assert.equal(zodiac.action({...contact(),context:{...c(),foot:{...foot,yaw:foot.yaw+Math.PI}}},{...intent,action:'prepare'}),false);
 assert.equal(zodiac.action(contact(),{...intent,action:'prepare'}),true);
 assert.equal(zodiac.action(contact(),{...intent,action:'pickup'}),true);
 assert.equal(zodiac.authority.snapshot(domainId).stones.find(s=>s.id==='dog')?.phase,'held');
 assert.equal(zodiac.action({...contact(),peerId:2},{...intent,action:'pickup'}),false);
 assert.equal(g.view().pose,'kneeling');assert.equal(inv.vaultOpened(),false);foot=before;
 g.runtime.observe?.([c()]);g.runtime.tick?.();
 assert.equal(g.view().pose,'rising');assert.equal(inv.vaultOpened(),false);
 now+=3001;g.runtime.tick?.();assert.equal(g.view().pose,'fighting');
 move(-1.05,120);
 foot={...foot,yaw:aim('guardian/joint-left')&&foot.yaw+Math.PI};
 assert.equal(await g.runtime.action(c(),{action:'guardian',operation:'strike',targetId:'guardian/joint-left'}),false);
 for(let i=0;i<30;i++){now+=850;assert.equal(await pick('guardian/joint-left'),true,'stone strike '+i);}
 assert.equal(g.view().stage,2);assert.equal(inv.guardianStage(),2);
 now+=3201;g.runtime.tick?.();
 now+=850;assert.equal(await pick('guardian/joint-left'),false,'covered joint cannot be selected');
 for(let i=0;i<3;i++){now+=850;assert.equal(await snow('guardian/armour-left'),true,'ice shot '+i);}
 assert.deepEqual(g.view().brokenArmour,['left']);assert.equal(g.view().stageRemaining,27);
 now+=850;assert.equal(await pick('guardian/joint-right'),false,'only broken plate exposes its original joint');
 for(let i=0;i<27;i++){now+=850;assert.equal(await pick('guardian/joint-left'),true,'exposed joint '+i);}
 assert.equal(inv.inventory(principalId)?.snowballs,45,'no additional snow spend on exposed stone');
 assert.equal(g.view().stage,3);assert.equal(inv.guardianStage(),3);
 now+=3201;g.runtime.tick?.();
 // Wait for the actual alternating core window, and aim at its real mesh.
 move(0,119.7);
 for(let i=0;i<15;i++){
  now+=850;while(!['stone','both'].includes(g.view().coreWindow))now+=100;
  assert.equal(await pick('guardian/stone-core'),true,'stone core '+i);
 }
 assert.equal(g.view().stageRemaining,15);assert.equal(inv.vaultOpened(),false);
 now+=850;while(!['stone','both'].includes(g.view().coreWindow))now+=100;
 assert.equal(await pick('guardian/stone-core'),true);assert.equal(g.view().stageRemaining,15,'one tool cannot finish both cores');
 for(let i=0;i<15;i++){
  now+=850;while(!['ice','both'].includes(g.view().coreWindow))now+=100;
  assert.equal(await snow('guardian/ice-core'),true,'ice core '+i);
 }
 assert.equal(g.view().pose,'yielding');assert.equal(inv.vaultOpened(),false);
 g.runtime.tick?.();now+=1601;g.runtime.tick?.();
 assert.equal(inv.vaultOpened(),true,'actual doorway clear plus original guardian receipt');
 assert.equal(createUndergroundInventoryStore(dir).vaultOpened(),true);
 assert.equal(inv.inventory(principalId)?.snowballs,30);
});
