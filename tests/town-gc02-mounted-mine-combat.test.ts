import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createUndergroundFirstShaftFileStore} from '../src/presence/underground-first-shaft-runtime';
import {composeMountedUndergroundRuntimes} from '../src/presence/mounted-cable-policy';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds,layout} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mineSnowSiteIds} from '../src/shared/underground-gameplay-protocol';

test('mounted main mine: 28 surveyed actors, actual tool/mesh contact, snow debit, original U6 health', {timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc02-mine-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const inv=createUndergroundInventoryStore(dir),store=createUndergroundFirstShaftFileStore(dir);
 const principalId='a'.repeat(32),domainId='underground/mine';
 // Isolated combat fixture only: first arrival and tool already earned.
 // The existing live shaft WS test covers actual arrival and claim.
 store.save({version:1,revision:1,lastTripId:1,entry:{well:{kind:'open',openedBy:principalId,firstFallPending:false},players:[{playerId:principalId,mode:'survival',hasEntered:true}]}});
 let now=1795850000000;
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const [e,n]=layout.plaza.spawn,wakePoint={east:e!,north:n!,height:grid.heightAt(e!,n!)};
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const host=createMountedPresenceUnderground({road,water,wakePoint,inventory:inv,firstShaft:{store,nightWindowOpen:()=>true},interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined,now:()=>now}});
 assert.ok(host?.guardian&&host.mineCombat&&host.gameplay);t.after(()=>host.dispose());
 assert.equal(host.mineCombat.snapshot().length,28);assert.equal(host.mineCombat.isSectionCleared('mine'),false);
 await inv.grantPickaxeOnce(principalId);
 for(const site of mineSnowSiteIds)await inv.collectSnowballOnce(principalId,site,now);
 const runtime=composeMountedUndergroundRuntimes(host.gameplay.runtime,host.guardian.runtime,host.mineCombat.runtime)!;
 const actor=host.mineCombat.snapshot().find(a=>a.species==='skeleton-miner')!;
 const site=host.survey.encounters!.groups.flatMap(g=>g.members).find(m=>m.id===actor.id)!;
 let foot={...site.at,yaw:0};
 const c=()=>({principalId,domainId,domainRevision:1,now,foot});
 const aim=(p:{east:number;north:number})=>Math.atan2(p.east-foot.east,p.north-foot.north);
 // Search only genuinely supported feet around the registered creature.
 let hit=false;
 for(let i=0;i<16&&!hit;i++){
  const a=i*Math.PI/8,p={east:site.at.east+Math.cos(a)*1.65,north:site.at.north+Math.sin(a)*1.65,height:site.at.height,yaw:0};
  if(!host.supportsStep(domainId,p,p))continue;
  foot={...p,yaw:Math.atan2(site.at.east-p.east,site.at.north-p.north)+Math.PI};
  now+=850;runtime.observe?.([c()]);
  assert.equal(await runtime.action(c(),{action:'combat',operation:'strike',targetId:actor.id}),false);
  foot={...foot,yaw:aim(site.at)};runtime.observe?.([c()]);
  hit=await runtime.action(c(),{action:'combat',operation:'strike',targetId:actor.id});
 }
 assert.equal(hit,true,'a real supported approach and mesh ray must exist');
 assert.equal(host.mineCombat.snapshot().find(a=>a.id===actor.id)?.remainingHits,1);
 now+=850;runtime.observe?.([c()]);
 const moved=host.mineCombat.snapshot().find(a=>a.id===actor.id)!;
 foot={...foot,yaw:aim(moved.at)};runtime.observe?.([c()]);
 assert.equal(await runtime.action(c(),{action:'combat',operation:'strike',targetId:actor.id}),true);
 assert.equal(host.mineCombat.snapshot().find(a=>a.id===actor.id)?.phase,'defeated');
 const before=inv.inventory(principalId)?.snowballs;
 now+=850;foot={...foot,yaw:0};runtime.observe?.([c()]);
 assert.equal(await runtime.action(c(),{action:'snow-combat',operation:'throw',direction:{east:0,north:-1,height:0}}),false);
 assert.equal(inv.inventory(principalId)?.snowballs,before);
 assert.equal(await runtime.action(c(),{action:'snow-combat',operation:'throw',direction:{east:0,north:0,height:-1}}),true);
 assert.equal(inv.inventory(principalId)?.snowballs,Number(before)-1);
 assert.equal(host.guardian.survival.status(principalId).mode,'survival');
 assert.equal(host.mineCombat.isSectionCleared('mine'),false);
 const snapshot=runtime.snapshot(c()) as any;assert.equal(snapshot.encounters.actors.length,28);assert.equal(snapshot.survival.maxHealth,100);
});
