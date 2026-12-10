import assert from 'node:assert/strict';
import test from 'node:test';
import {createMountedCrystalRuntime} from '../../src/presence/mounted-crystal-runtime';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';

test('a reveal deadline cannot split stage and revision in one Presence snapshot',t=>{
 const dir=mkdtempSync(join(tmpdir(),'crystal-reveal-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const inventory=createUndergroundInventoryStore(dir);
 const mine={domainId:'underground/mine',east:4,north:5,height:-8,yaw:0},crystal={...mine,domainId:'underground/crystal'};
 const ctx={principalId:'a'.repeat(32),domainId:mine.domainId,domainRevision:1,foot:mine,now:0};
 let clock=0,step=0,admitted=true,landing=true;
 const {runtime}=createMountedCrystalRuntime({inventory,now:()=>{const n=clock;clock+=step;return n},admitted:()=>admitted,certified:()=>true,cleared:()=>true,supports:()=>true,seesLever:()=>true,contract:{
 mine,crystal,frame:crystal,room:{origin:crystal,bounds:{width:1,height:1,depth:1}},
 winch:{...mine,horizontalReach:.7,verticalReach:.3},returnSwitch:{...crystal,horizontalReach:.9,verticalReach:.3},isAtThreshold:(_side,f)=>f.east===mine.east,supportsLanding:()=>landing}});
 assert.equal(runtime.action(ctx,{action:'crystal-gate',operation:'open-mine',expectedRevision:0}),true);
 clock=1499;step=1;
 const state=()=>runtime.snapshot(ctx).crystal as {stage:string;revision:number};
 const before=state();assert.deepEqual([before.stage,before.revision],['ajar',1]);
 const after=state();assert.deepEqual([after.stage,after.revision],['open',2]);
 assert.equal(inventory.crystalGateOpened(),true);
 const offer=(c=ctx)=>(runtime.snapshot(c).crystal as {crossingTo?:string}).crossingTo;
 assert.equal(offer(),crystal.domainId);assert.equal(offer({...ctx,domainId:crystal.domainId}),mine.domainId);
 assert.equal(offer({...ctx,foot:{...mine,east:12}}),undefined);
 admitted=false;assert.equal(offer(),undefined);admitted=true;
 landing=false;assert.equal(offer(),undefined);
});
