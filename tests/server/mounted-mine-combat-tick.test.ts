import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createMountedMineCombatRuntime} from '../../src/presence/mounted-mine-combat-runtime.js';
import {createUndergroundSurvival} from '../../src/presence/underground-survival.js';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store.js';
const domainId='underground/mine',domainRevision=11,id='a'.repeat(32),room='mine1/90-D-01',target='mine1/90-D-01/1';
const intent={action:'combat',operation:'strike',targetId:target},foot={east:.6,north:0,height:-91,yaw:0};
const snow={action:"snow-combat",operation:"throw",direction:{east:0,north:1,height:0}};
async function fixture(t:any,ray=true,throwing=false){
 const temp=await mkdtemp(join(tmpdir(),'mine-tick-staged-'));t.after(()=>rm(temp,{recursive:true,force:true}));
 const inventory=createUndergroundInventoryStore(temp);assert.equal(await inventory.grantPickaxeOnce(id),'granted');
 if(throwing)assert.equal(await inventory.collectSnowballOnce(id,"mine1/snow/90-A-01",0),"granted");
 let time=0,rays=0,snowRays=0;
 const point={...foot,layer:domainId};
 const survival=createUndergroundSurvival({maxHealth:100,reconnectFromZeroHealth:20,fires:[],defaultWakePoint:{...point,layer:'town',height:12},
 readBoundBed:()=>undefined,readEntryMode:()=> 'survival',readAcceptedFoot:(playerId:string)=>({playerId,point,standingStill:true}),areTeammates:()=>false,canReach:()=>false,
 now:()=>time,readTripOre:()=>[],chooseHalf:()=>[],save:()=>undefined});
 assert.equal(survival.syncDepthMode(id),true);
 const {runtime,snapshot}=createMountedMineCombatRuntime({spawns:[{id:target,room,at:{east:0,north:0},species:throwing?'snow-clump':'rock-snake',habitat:throwing?'shallow-snow':'waterline'}],rooms:{d01:room},inventory,survival,now:()=>time,admitted:()=>true,
 pickTarget:()=>{rays++;return ray},throwTarget:()=>{snowRays++;return ray?{target}:{};},host:{hasSpawnSite:()=>true,moveAllowed:()=>false,seesPlayer:()=>false,hearsMining:()=>false,insideCampfire:()=>false}});
 const context=(over:any={})=>({principalId:id,domainId,domainRevision,foot,now:time,...over});
 const observe=(over:any={})=>runtime.observe?.([context(over)]);
 observe();runtime.tick?.();
 return {runtime,snapshot,context,observe,advance:(value:number)=>{time=value},rays:()=>rays,snowRays:()=>snowRays,ammo:()=>inventory.inventory(id)?.snowballs};
}
test('a valid between-ticks callback takes the next global slot, never an extra tick',async t=>{
 const x=await fixture(t);x.advance(45);assert.equal(x.runtime.action?.(x.context(),intent),true);assert.equal(x.runtime.action?.(x.context(),intent),false);
 assert.equal(x.snapshot()[0]?.remainingHits,1);
 x.advance(99);x.runtime.tick?.();assert.equal(x.rays(),0);
 x.advance(100);x.observe();x.runtime.tick?.();assert.equal(x.rays(),1);assert.equal(x.snapshot()[0]?.phase,'defeated');
 x.advance(101);assert.equal(x.runtime.action?.(x.context(),intent),false);assert.equal(x.rays(),1);
});
test('a queued intent rechecks accepted foot, revision, and ray, and survives none of their failures',async t=>{
 for(const invalid of ['walked','changed','blocked'] as const){
  const x=await fixture(t,invalid!=='blocked');x.advance(50);assert.equal(x.runtime.action?.(x.context(),intent),true);x.advance(100);
  x.observe(invalid==='walked'?{foot:{...foot,east:foot.east+.21}}:invalid==='changed'?{domainRevision:domainRevision+1}:{});
  x.runtime.tick?.();assert.equal(x.snapshot()[0]?.remainingHits,1);
  assert.equal(x.rays(),invalid==='blocked'?1:0);
 }
});

test('ordinary snowball throws between ticks execute once, spending only at the next authoritative slot',async t=>{
 const x=await fixture(t,true,true);
 x.advance(45);assert.equal(x.runtime.action?.(x.context(),snow),true);
 assert.equal(x.runtime.action?.(x.context(),snow),false);assert.equal(x.ammo(),1);
 x.advance(99);x.runtime.tick?.();assert.equal(x.snowRays(),0);
 x.advance(100);x.observe();x.runtime.tick?.();assert.equal(x.snowRays(),1);
 assert.equal(x.ammo(),0);assert.equal(x.snapshot()[0]?.phase,'defeated');
});
test('a queued throw never spends inventory after the visitor faces away, moves, exits, or changes revision',async t=>{
 for(const invalid of [{foot:{...foot,yaw:.2}},{foot:{...foot,east:foot.east+.21}},{domainId:'town'},{domainRevision:domainRevision+1}]){
  const x=await fixture(t,true,true);
  x.advance(45);assert.equal(x.runtime.action?.(x.context(),snow),true);
  x.advance(100);x.observe(invalid);x.runtime.tick?.();
  assert.equal(x.snowRays(),0);assert.equal(x.ammo(),1);assert.equal(x.snapshot()[0]?.remainingHits,1);
 }
});

test('an actual miss still consumes one snowball and shares the same tool cooldown',async t=>{
 const x=await fixture(t,false,true);
 x.advance(45);assert.equal(x.runtime.action?.(x.context(),snow),true);
 assert.equal(x.runtime.action?.(x.context(),intent),false);
 x.advance(100);x.observe();x.runtime.tick?.();
 assert.equal(x.snowRays(),1);assert.equal(x.ammo(),0);assert.equal(x.snapshot()[0]?.remainingHits,1);
 x.advance(200);assert.equal(x.runtime.action?.(x.context(),intent),false);
});
