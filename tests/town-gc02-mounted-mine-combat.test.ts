import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../src/presence/server';
import {createAnonymousGuestLedger} from '../src/presence/anonymous-guest-ledger';
import {createMountedZodiacRuntime} from '../src/presence/mounted-zodiac-runtime';
import {createZodiacStarStoneFileStore} from '../src/presence/zodiac-star-stone-store';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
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
import {crystalCavernToWorld,crystalCavernTrailEast,crystalCavernTrailHeight} from '../tools/voxel-tavern/town-blockout/underground-crystal-cavern';
import {mineSnowSiteIds} from '../src/shared/underground-gameplay-protocol';

test('mounted main mine: 28 surveyed actors, actual tool/mesh contact, snow debit, original U6 health', {timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc02-mine-'));
 let now=1795850000000;
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
 t.after(()=>{ledger.close();return rm(dir,{recursive:true,force:true});});
 const inv=createUndergroundInventoryStore(dir),store=createUndergroundFirstShaftFileStore(dir);
 // Test-only cookie issuance using the actual ledger response contract.
 let cookie='',status=0;const response={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(n:number){status=n;return this;},end(){}};
 ledger.respond({method:'POST',headers:{'x-unwritten-guest':'1'},url:'/presence/guest'} as unknown as IncomingMessage,response as unknown as ServerResponse);
 assert.equal(status,204);const owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
 assert.ok(binding);const principalId=binding.principal,domainId='underground/mine';
 // Isolated combat fixture only: first arrival and tool already earned.
 // The existing live shaft WS test covers actual arrival and claim.
 store.save({version:1,revision:1,lastTripId:1,entry:{well:{kind:'open',openedBy:principalId,firstFallPending:false},players:[{playerId:principalId,mode:'survival',hasEntered:true}]}});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const [e,n]=layout.plaza.spawn,wakePoint={east:e!,north:n!,height:grid.heightAt(e!,n!)};
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const host=createMountedPresenceUnderground({road,water,wakePoint,inventory:inv,firstShaft:{store,nightWindowOpen:()=>true},interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:()=>undefined,now:()=>now}});
 assert.ok(host?.guardian&&host.mineCombat&&host.gameplay&&host.crystal);t.after(()=>host.dispose());
 assert.equal(host.mineCombat.snapshot().length,28);assert.equal(host.mineCombat.isSectionCleared('mine'),false);
 await inv.grantPickaxeOnce(principalId);
 for(const site of mineSnowSiteIds)await inv.collectSnowballOnce(principalId,site,now);
 const runtime=composeMountedUndergroundRuntimes(host.gameplay.runtime,host.guardian.runtime,host.mineCombat.runtime,host.crystal.runtime)!;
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
 const gate=host.survey.crystal!;
 assert.ok(gate&&gate.winchApproach&&host.survey.monkeySeat);
 foot={...gate.winchApproach,yaw:0};foot={...foot,yaw:aim(gate.winchAim)};
 const open={action:'crystal-gate',operation:'open-mine',expectedRevision:0};
 now+=850;runtime.observe?.([c()]);assert.equal(await runtime.action(c(),open),false,'cannot open without clearance');
 // A controlled combat fixture samples genuine supported feet around every
 // surviving actor. It does not assert a full continuous traversal or
 // fabricate the clear condition; all 28 reducers must settle real hits.
 for(const original of host.mineCombat.snapshot()){
  for(let attempts=0;attempts<3;attempts++){
   const actor=host.mineCombat.snapshot().find(a=>a.id===original.id)!;
   if(actor.phase==='defeated')break;
   const origin=host.survey.encounters!.groups.flatMap(g=>g.members).find(m=>m.id===actor.id)!.at;
   const snow=actor.species==='snow-clump'||actor.species==='rock-snake';
   let damaged=false;
   for(const radius of [1.65,2.1,1.1]){
    for(let i=0;i<16&&!damaged;i++){
     const a=i*Math.PI/8,east=actor.at.east+Math.cos(a)*radius,north=actor.at.north+Math.sin(a)*radius,height=host.survey.mineFloor(east,north);
     if(height===undefined)continue;const p={east,north,height,yaw:0};
     if(!host.supportsStep(domainId,p,p))continue;
     foot={...p,yaw:Math.atan2(actor.at.east-p.east,actor.at.north-p.north)};
     if(snow){
      for(const h of [.35,.52,.2,.14]){
       now+=10_001;await inv.collectSnowballOnce(principalId,mineSnowSiteIds[0]!,now);
       runtime.observe?.([c()]);
       const v={east:actor.at.east-foot.east,north:actor.at.north-foot.north,height:origin.height+h-foot.height-1.65},r=Math.hypot(v.east,v.north,v.height);
       await runtime.action(c(),{action:'snow-combat',operation:'throw',direction:{east:v.east/r,north:v.north/r,height:v.height/r}});
       if(host.mineCombat.snapshot().find(s=>s.id===actor.id)!.remainingHits<actor.remainingHits){damaged=true;break;}
      }
     }else{
      now+=850;runtime.observe?.([c()]);
      await runtime.action(c(),{action:'combat',operation:'strike',targetId:actor.id});
      damaged=host.mineCombat.snapshot().find(s=>s.id===actor.id)!.remainingHits<actor.remainingHits;
     }
    }
    if(damaged)break;
   }
   assert.ok(damaged,'actual hit must be reachable '+actor.id+' '+JSON.stringify(actor));
  }
  assert.equal(host.mineCombat.snapshot().find(a=>a.id===original.id)?.phase,'defeated',original.id);
 }
 assert.equal(host.mineCombat.isSectionCleared('mine'),true);
 foot={...gate.winchApproach,yaw:0};foot={...foot,yaw:aim(gate.winchAim)};
 now+=850;runtime.observe?.([c()]);
 assert.equal(await runtime.action(c(),open),true,'real lever after all 28 kills');
 assert.equal(host.crystal.state(),'ajar');
 const request=(s:string,t:string,p:typeof foot)=>({playerId:'1',principalId,requestId:'crystal-test',sourceDomain:s,targetDomain:t,sourceRevision:1,acceptedPose:p});
 assert.equal((await host.crystal.transfer.resolve(request(domainId,'underground/crystal',{...gate.mine,yaw:0}),principalId)).kind,'rejected');
 now+=1501;runtime.tick?.();assert.equal(inv.crystalGateOpened(),true);
 assert.equal(host.crystal.state(),'open');
 const enter=await host.crystal.transfer.resolve(request(domainId,'underground/crystal',{...gate.mine,yaw:gate.mine.yaw}),principalId);
 assert.equal(enter.kind,'accepted',JSON.stringify(enter));
 if(enter.kind!=='accepted')assert.fail();
 let from=enter.landing;
 for(let n=-9.7;n<=98.5;n+=.2){
  const p=crystalCavernToWorld(gate.frame,[crystalCavernTrailEast(n),crystalCavernTrailHeight(n),n]);
  assert.ok(host.supportsStep('underground/crystal',from,p),'crystal spine '+n);
  from={...p,yaw:0};
 }
 const monkey=host.survey.monkeySeat!;
 const mfoot={...monkey.stand,yaw:Math.atan2(monkey.aim.east-monkey.stand.east,monkey.aim.north-monkey.stand.north)};
 const monkeyContext=()=>({...c(),domainId:'underground/crystal',foot:mfoot});
 now=Math.floor(now/10_000)*10_000+6000;
 assert.equal(host.canAcquireMonkey(monkeyContext()),false);
 now+=4001;
 assert.equal(host.canAcquireMonkey(monkeyContext()),true,'real resonance, seat, sight');
 assert.equal(host.canAcquireMonkey({...monkeyContext(),foot:{...mfoot,yaw:mfoot.yaw+Math.PI}}),false);
 const back=await host.crystal.transfer.resolve(request('underground/crystal',domainId,gate.crystal),principalId);
 assert.equal(back.kind,'accepted',JSON.stringify(back));
 assert.equal(createUndergroundInventoryStore(dir).crystalGateOpened(),true);
 // Test fixture starts the network portion at the certified threshold,
 // after the real 28-kill gate transaction above; no fake clearing receipt.
 assert.ok(ledger.commit(principalId,owner,binding.checkpoint,{domain:domainId,revision:1,foot:gate.mine}));
 ledger.release(principalId,owner);
 const sstore=createZodiacStarStoneFileStore(join(dir,'zodiac.json'));
 const layer=monkey.domainId,stand={...monkey.stand,layer},origin={...monkey.base,layer};
 const zodiac=createMountedZodiacRuntime({geometry:{ring:{...wakePoint,layer:'town'},sites:[{id:'monkey',origin,stand,verb:'晶簇共鸣中取猴石',steps:0,reach:.35,authoredArt:true}],supports:p=>host.supportsStep(p.layer,p,p),available:()=>host.monkeyAvailable(),canAcquire:(_,ctx)=>host.canAcquireMonkey(ctx)},store:sstore,now:()=>now,nightOpen:()=>true});
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-west',domainId:'west'}],now:()=>now,wallNow:()=>now,ceremonyStartAt:0,anonymousGuest:ledger,
  mountedGuestMotion:{initialFoot:{...wakePoint,yaw:0},supportsStep:host.supportsStep},undergroundRuntime:runtime,mountedZodiac:zodiac,
  resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[host.crystal.transfer]})});
 const frames:any[]=[];const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/presence',{headers:{cookie}});
 ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});
 const wait=async(f:()=>any)=>{for(let i=0;i<300;i++){const x=f();if(x!==undefined)return x;await new Promise(r=>setTimeout(r,10));}throw Error('crystal wire timeout '+JSON.stringify(frames.slice(-4)));};
 let seq=2,rev=1;
 const pose=async(d:string,p:typeof foot)=>{
  const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(x=>x.id===d)!,p)!;
  const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),Math.round(((p.yaw/(Math.PI*2)+1)%1)*65536)&65535,++seq].forEach((v,i)=>b.writeUInt16LE(v,i*2));
  const start=frames.length;now+=200;ws.send(b);
  const f=await wait(()=>frames.slice(start).find(x=>x.type==='world-domain-foot'&&x.revision===rev));
  assert.ok(Math.hypot(f.foot.east-p.east,f.foot.north-p.north,f.foot.height-p.height)<.05,'wire support correction '+JSON.stringify({p,f}));
 };
 const transfer=async(id:string,targetDomain:string)=>{ws.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:id,targetDomain}));return wait(()=>frames.find(f=>f.type==='world-domain-transfer-result'&&f.requestId===id));};
 try{
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'crystal-gc02'}));await wait(()=>frames.find(f=>f.self));
  await pose(domainId,gate.mine);
  const received=await transfer('crystal-ws-in-01',layer);assert.equal(received.kind,'accepted',JSON.stringify(received));rev=2;seq++;
  assert.equal(ledger.checkpointForPrincipal(principalId)?.domain,layer);
  let f=received.landing as typeof foot;
  const path=[f];
  for(let n=-9.5;n<9.25;n+=.4){const p=crystalCavernToWorld(gate.frame,[crystalCavernTrailEast(n),crystalCavernTrailHeight(n),n]);path.push({...p,yaw:gate.crystal.yaw});}
  const at=crystalCavernToWorld(gate.frame,[crystalCavernTrailEast(9.25),crystalCavernTrailHeight(9.25),9.25]);path.push({...at,yaw:mfoot.yaw});
  for(let i=1;i<=5;i++){const t=i/5;path.push({east:at.east+(mfoot.east-at.east)*t,north:at.north+(mfoot.north-at.north)*t,height:at.height+(mfoot.height-at.height)*t,yaw:mfoot.yaw});}
  for(const p of path){await pose(layer,p);f=p;}
  const current=()=>frames.filter(x=>x.kind==='zodiac-star-runtime'&&x.state.domainId===layer).at(-1)?.state;
  now=Math.floor(now/10_000)*10_000+16000;await pose(layer,mfoot);
  const closed=await wait(()=>current()?.sites.find((x:any)=>x.id==='monkey')?.available===false?current():undefined);
  const stone=closed.stones.find((x:any)=>x.id==='monkey');
  ws.send(JSON.stringify({type:'event',kind:'zodiac-star-action',domainRevision:rev,intent:{action:'pickup',id:'monkey',revision:stone.revision}}));
  await new Promise(r=>setTimeout(r,120));assert.equal(zodiac.authority.snapshot(layer).stones.find(x=>x.id==='monkey')?.phase,'origin');
  now+=4000;await pose(layer,mfoot);
  await wait(()=>current()?.sites.find((x:any)=>x.id==='monkey')?.available===true?current():undefined);
  ws.send(JSON.stringify({type:'event',kind:'zodiac-star-action',domainRevision:rev,intent:{action:'pickup',id:'monkey',revision:stone.revision}}));
  await wait(()=>current()?.carried.some((x:any)=>x.id==='monkey')?true:undefined);
  for(const p of [...path].reverse())await pose(layer,p);
  const returned=await transfer('crystal-ws-out-01',domainId);assert.equal(returned.kind,'accepted',JSON.stringify(returned));
  assert.equal(ledger.checkpointForPrincipal(principalId)?.revision,3);
  assert.equal(ledger.checkpointForPrincipal(principalId)?.domain,domainId);
  assert.equal(zodiac.authority.snapshot(layer).stones.find(x=>x.id==='monkey')?.phase,'held');
  console.log('crystal WS: actual threshold CAS, '+path.length+' supported steps each way, server resonance refusal/acceptance, real monkey claim and return');
 }finally{ws.terminate();await server.close();}
 console.log('actual 28 monsters defeated; certified crystal lever; opening delay; both threshold transfers; 541 supported crystal spine steps; durable gate');

});
