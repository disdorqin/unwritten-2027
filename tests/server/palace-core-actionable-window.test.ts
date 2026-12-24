import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundVaultGuardian} from '../../src/presence/underground-vault-guardian';

test('a fully defeated ice core never projects an actionable snowball window or opens the vault early',()=>{
 let time=10,window:'both'|'ice'='both',opened=0;
 // Independent reducer test from the original third-stage checkpoint.
 // No change to host/gameplay timing, damage, inventory or saved provenance.
 const g=createUndergroundVaultGuardian({now:()=>time,encounterId:'dual-core-presentation',partySize:1,soloStageHealth:30,
  pickDamage:1,snowDamage:1,glancingPickDamage:.05,armourBreakHits:3,transitionMs:3200,requireDualCore:true,initialStage:3,
  readCoreWindow:()=>window,openVault:()=>{opened++;return 'opened';}});
 const inside={insideArena:true,crossedMidline:true,atHandCue:false,guardianHasSight:true};
 g.updateOccupancy(inside);time+=3000;g.updateOccupancy(inside);
 assert.equal(g.snapshot().coreWindow,'both');
 for(let i=0;i<15;i++)assert.equal(g.hit({id:'snow-'+i,actorId:'p',tool:'snowball',target:'ice-core'}).kind,'damaged');
 assert.equal(g.snapshot().stageRemaining,15);assert.equal(g.snapshot().coreWindow,'stone');
 assert.equal(g.snapshot().vaultDoorOpen,false);assert.equal(opened,0);
 window='ice';
 assert.equal(g.snapshot().coreWindow,'neither');
 assert.equal(g.hit({id:'snow-empty',actorId:'p',tool:'snowball',target:'ice-core'}).kind,'ineffective');
 assert.equal(g.snapshot().stageRemaining,15);
 window='both';assert.equal(g.snapshot().coreWindow,'stone');
 for(let i=0;i<14;i++)assert.equal(g.hit({id:'stone-'+i,actorId:'p',tool:'pickaxe',target:'stone-core'}).kind,'damaged');
 assert.equal(g.hit({id:'stone-end',actorId:'p',tool:'pickaxe',target:'stone-core'}).kind,'yielding');
 assert.equal(g.snapshot().vaultDoorOpen,false);
 assert(g.confirmYielded(true));assert.equal(opened,1);
});
