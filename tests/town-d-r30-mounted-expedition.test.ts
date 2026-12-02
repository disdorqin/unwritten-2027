import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGoalBMountedExpedition} from '../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import {goalBExpeditionManifests,goalBAnchorSamplingPoint} from '../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
test('GD02 six actual GA21 rooms and Weiyang console, canonical global coordinates, round-trip with fixture authorization', {timeout:120000},async()=>{
 const principal='fixture-owner',hub='weiyang-hub';
 const world=createGoalBMountedExpedition((id)=>id===principal);
 const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
 const router=createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,policies:[world.policy],principalForPeer:()=>undefined,authenticatedPrincipal:true});
 try{
  assert.equal(await world.prepare(hub),true,'full original ship geometry: '+world.failure());
  for(const m of goalBExpeditionManifests){
   const gate=world.hubGate(m.domainId)!;
   assert.ok(gate);
   const request={playerId:'peer',principalId:principal,requestId:'go-'+m.domainId,sourceDomain:hub,targetDomain:m.domainId,sourceRevision:1,acceptedPose:{...gate,yaw:0}};
   const rejected=await router(requestWith(request,{principalId:'other'}));
   assert.equal(rejected.kind,'rejected');
   const r=await router(request);
   assert.equal(r.kind,'accepted',m.domainId+': '+JSON.stringify(r));
   if(r.kind!=='accepted')throw Error(m.domainId);
   const f=r.landing,local=worldFootToPresenceLocal(domains.get(m.domainId)!,f)!;
   assert.deepEqual([local.east,local.north],[64,64]);
   const target=world.resolvePlanetAnchor(m.domainId,goalBAnchorSamplingPoint(m,m.return))!;
   assert.ok(target);
   const from={...request,requestId:'return-'+m.domainId,sourceDomain:m.domainId,targetDomain:hub,sourceRevision:2};
   assert.equal((await router({...from,acceptedPose:f})).kind,'rejected');
   let p=f;
   // All sixteen metres must be physically supported, including every
   // intermediate sample. Heights come from actual canonical scene support.
   let walked=0;
   const route=m.domainId==='alien-garden-isles'?[[64,70],[80,70],[80,64]]:[[80,64]];
   for(const [e,n] of route){
    const start={...p},de=e!+m.origin.east-start.east,dn=n!+m.origin.north-start.north,distance=Math.hypot(de,dn),count=Math.ceil(distance/.25);
    for(let i=1;i<=count;i++){
     const next=world.step(m.domainId,p,start.east+de*i/count,start.north+dn*i/count);
     assert.ok(next,m.domainId+' step '+p.east+','+p.north);
     assert.equal(world.supportsStep(m.domainId,p,next),true);
     p={...next,yaw:p.yaw};walked+=distance/count;
    }
   }
   const back=await router({...from,acceptedPose:p});
   assert.equal(back.kind,'accepted',m.domainId+' return '+JSON.stringify(back));
   if(back.kind==='accepted')assert.deepEqual(back.landing,{...world.hubLanding()!,yaw:0});
   assert.equal(world.supportsStep(m.domainId,f,{...f,height:f.height+1}),false);
   if(m.origin.east!==0)assert.equal((await router({...from,acceptedPose:{...p,east:80,north:64}})).kind,'rejected');
   console.log(m.domainId,'actual entry',f,'return',target,'continuous metres',walked);
  }
 }finally{world.dispose();}
 assert.equal(world.ready(hub),false);
});
function requestWith<T extends object>(r:T,p:Partial<T>){return {...r,...p};}
