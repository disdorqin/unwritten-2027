import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle,tickBattle,assistedPilot,returnToPort,campaignReceipt } from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import type { Battle,Campaign,Mode } from '../../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';
import { SHIPS } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type { ShipRole } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import { vec3 } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
function run(mode:Mode,seed:string,role:ShipRole){
 let s=createBattle(mode,seed,role,permit);
 while(s.outcome==='active')s=tickBattle(s,assistedPilot(s));
 return s;
}
test('four profiles bound to current fleet; all PC-only',()=>{
 for(const role of Object.keys(SHIPS) as ShipRole[]){
  const s=createBattle('escort','a',role,permit);
  assert.equal(s.actors[0]!.hull,SHIPS[role].hull);
  assert.throws(()=>createBattle('escort','a',role,{...permit,device:'mobile'}));
  assert.throws(()=>tickBattle(s,{move:vec3(NaN,0,0),turn:vec3(0,0,0),fire:true}));
 }
});
test('escort and defense replay, real damage and one-shot intent',()=>{
 let c:Campaign={wins:[],completed:[],unlockProposed:false};
 for(const mode of ['escort','defense'] as const){
  const a=run(mode,'D-F4-42','transport-engineering'),b=run(mode,'D-F4-42','transport-engineering');
  assert.deepEqual(a,b);
  console.log(mode,a.outcome,a.tick,a.wave,a.actors.map(x=>[x.id,x.hull,x.shield]));
  assert.equal(a.outcome,'victory');
  assert.equal(a.wave,3);
  assert.ok(a.events.some(x=>x.startsWith('destroyed:enemy')));
  assert.throws(()=>returnToPort(a,permit,false));
  const returned=returnToPort(a,permit,true),receipt=campaignReceipt(c,returned);
  assert.equal(receipt.unlockIntent,mode==='defense'?'candidate:weiyang-pve-complete':null);
  c=receipt.campaign;
  assert.equal(campaignReceipt(c,returned).unlockIntent,null);
 }
});
test('failure and no reward, shield absorbs before hull',()=>{
 let s=createBattle('defense','D-F4-loss','expedition',permit);
 // Controlled stress fixture: exposed objective, no allied AI escorts.
 s={...s,actors:s.actors.filter(a=>!a.id.startsWith('wing-')).map(a=>a.objective?{...a,hull:25,shield:20}:a)};
 let sawShieldLoss=false;
 while(s.outcome==='active'){
   s=tickBattle(s);
   const a=s.actors.find(a=>a.objective)!;
   if(a.shield<20&&a.hull===25)sawShieldLoss=true;
 }
 console.log('failure',s.tick,s.outcome,sawShieldLoss);
 assert.equal(s.outcome,'defeat');assert.ok(sawShieldLoss);
 const r=campaignReceipt({wins:[],completed:[],unlockProposed:false},returnToPort(s,permit,true));
 assert.equal(r.unlockIntent,null);assert.equal(r.campaign.wins.length,0);
});
