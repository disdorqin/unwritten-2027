import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMountedPresenceSky} from '../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedExpedition} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import {createGoalBMountedOrbitalGate} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-orbital-gate';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
import {defaultPresenceWorldDomains} from '../src/presence/world-domain-registry';
test('GD original sky tower -> original docking -> console -> return; authorized fixture only',async()=>{
 const sky=createMountedPresenceSky(),ship=createGoalBMountedExpedition(id=>id==='fixture');
 let open=false;
 const policy=createGoalBMountedOrbitalGate(sky,ship,id=>open&&id==='fixture');
 const router=createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,principalForPeer:()=>undefined,authenticatedPrincipal:true,policies:[policy,ship.policy]});
 try{
  const approach=sky.orbitalApproach()!;assert.ok(approach);assert.equal(approach.height,763.8);
  const request={playerId:'peer',principalId:'fixture',requestId:'s1-enter',sourceDomain:'sky',targetDomain:'weiyang-hub',sourceRevision:5,acceptedPose:{...approach,yaw:0}};
  assert.equal((await router(request)).kind,'rejected');assert.equal(ship.ready('weiyang-hub'),false);
  open=true;
  assert.equal((await router({...request,principalId:'forged'})).kind,'rejected');
  assert.equal((await router({...request,acceptedPose:{...request.acceptedPose,height:750}})).kind,'rejected');
  const entered=await router(request);assert.equal(entered.kind,'accepted',JSON.stringify(entered));
  if(entered.kind!=='accepted')throw Error('no docking');
  assert.ok(ship.atDockingApproach(entered.landing));
  assert.ok(ship.canStand('weiyang-hub',entered.landing));
  const gate=ship.hubGate('alien-red-landing')!;
  // Follow the annular corridor from its west docking port to the south
  // spoke. Sample the actual existing ring, not a new passage.
  let p=entered.landing,metres=0;
  function walk(e:number,n:number){
   const start=p,d=Math.hypot(e-p.east,n-p.north),count=Math.ceil(d/.2);
   for(let i=1;i<=count;i++){
    const next=ship.step('weiyang-hub',p,start.east+(e-start.east)*i/count,start.north+(n-start.north)*i/count);
    assert.ok(next,JSON.stringify({p,e,n,i}));p={...next,yaw:0};metres+=d/count;
   }
  }
  walk(256,294);
  for(let i=1;i<=180;i++){const t=i*Math.PI/180;walk(256-38*Math.sin(t),256+38*Math.cos(t));}
  walk(256,211.4);walk(gate.east,211.4);walk(gate.east,gate.north);
  assert.ok(metres>50);
  const expedition=await router({...request,requestId:'red-from-dock',sourceDomain:'weiyang-hub',sourceRevision:6,targetDomain:'alien-red-landing',acceptedPose:p});
  assert.equal(expedition.kind,'accepted',JSON.stringify(expedition));
  const back={...request,sourceDomain:'weiyang-hub',targetDomain:'sky',sourceRevision:7,requestId:'s1-return',acceptedPose:entered.landing};
  assert.equal((await router({...back,acceptedPose:{...gate,yaw:0}})).kind,'rejected');
  const returned=await router(back);assert.equal(returned.kind,'accepted');
  if(returned.kind==='accepted')assert.deepEqual(returned.landing,{...approach,yaw:Math.PI});
  console.log('certified tower',approach,'docking',entered.landing,'continuous ship walk',metres);
 }finally{sky.dispose();ship.dispose();}
});
