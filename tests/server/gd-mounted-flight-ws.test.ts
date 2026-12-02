import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {createBoosterForge,boosterForgeHeatMs} from '../../src/presence/booster-forge';
import {zodiacStarStoneIds} from '../../src/shared/zodiac-star-stones';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter,type WorldTransferPolicy} from '../../src/presence/world-domain-transfer-router';
import type {MountedFlightRuntime} from '../../src/presence/mounted-flight-port';
import type {GoalBFlightRuntimeSnapshot} from '../../src/shared/goal-b-flight-wire';
import {loadGDLedgerCacheCandidate} from './gd-ledger-cache-candidate';
test('GD actual mounted Presence WS launch, scheduled controls and durable rolling restart',{timeout:300000},async()=>{
 const candidate=process.env.GD_LEDGER_CACHE_CANDIDATE==='1'?await loadGDLedgerCacheCandidate():undefined;
 const makeLedger=candidate?.createAnonymousGuestLedger??createAnonymousGuestLedger;
 const dir=await mkdtemp(join(tmpdir(),'gd-flight-ws-'));
 let now=1000,wall=1795850001000;
 const inventory=createUndergroundInventoryStore(dir);
 const authority=createCableLineAuthority(()=>wall);
 const policy=await createMountedPresenceCablePolicy({authority,now:()=>wall,dawnEpoch:wall-1000,undergroundInventory:inventory});
 let runtime:MountedFlightRuntime|undefined,ledger:ReturnType<typeof createAnonymousGuestLedger>,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined,ws:WebSocket|undefined;
 let frames:any[]=[],state:GoalBFlightRuntimeSnapshot|undefined;
 const measurements:Record<string,number[]>={context:[],readFlight:[],commitFlight:[],fuel:[],tick:[]};
 const record=<T>(key:string,fn:()=>T):T=>{const t=performance.now();try{return fn();}finally{measurements[key]!.push(performance.now()-t);}};
 function profile(){return Object.fromEntries(Object.entries(measurements).map(([k,v])=>{const s=v.slice().sort((a,b)=>a-b);return [k,{count:v.length,totalMs:v.reduce((a,b)=>a+b,0),p95Ms:s[Math.floor(s.length*.95)],maxMs:s.at(-1)}];}));}
 const wait=async<T>(f:()=>T|undefined)=>{for(let i=0;i<1000;i++){const v=f();if(v!==undefined)return v;await delay(2);}throw Error('WS timeout '+JSON.stringify({state,tail:frames.slice(-2)}));};
 const flightTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='mountain'&&t==='sky',resolve:(r,id)=>runtime?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};
 const boot=async()=>{ledger=makeLedger(dir,{secureCookie:false,now:()=>wall});server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,wallNow:()=>wall,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-flight-fixture',domainId:'mountain'}],anonymousGuest:ledger,cableLineAuthority:authority,mountedGuestMotion:policy.mountedGuestMotion,mountedFlight:{inventory,readKeyOne:()=>false,create:(tx,fuel)=>{
  const r=policy.createFlightRuntime!({...tx,context:id=>record('context',()=>tx.context(id)),readFlight:id=>record('readFlight',()=>tx.readFlight(id)),commitFlight:(...args)=>record('commitFlight',()=>tx.commitFlight(...args))},id=>record('fuel',()=>fuel(id)));
  return runtime={...r,async tick(id){const t=performance.now();try{return await r.tick(id);}finally{measurements.tick!.push(performance.now()-t);}}};
 }},resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[...policy.worldTransferPolicies,flightTransfer]}),connectionLog(){}});};
 const base=()=> 'http://127.0.0.1:'+server!.address().port;
 const connect=async(cookie:string)=>{frames=[];state=undefined;ws=new WebSocket(base().replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(r,b)=>{if(b)return;const f=JSON.parse(r.toString());if(f.kind==='flight-runtime')state=f.state;else {frames.push(f);if(frames.length>100)frames.shift();}});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'GD-flight-fixture'}));return wait(()=>frames.find(f=>f.self));};
 const close=async()=>{if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;await delay(20);}await server?.close();server=undefined;};
 const action=(intent:unknown)=>ws!.send(JSON.stringify({type:'event',kind:'flight-action',domainRevision:1,intent}));
 const advance=async()=>{const revision=state?.flight?.revision??-1;now+=100;
  // The server's asynchronous durable tick and snapshot broadcast may race
  // under a frozen test clock. Ask for a snapshot with a stale control
  // sequence (never changes control or physics); no additional time/tick.
  for(let attempts=0;attempts<10;attempts++){
   await delay(12);
   if(state?.flight&&state.flight.revision>revision)return state.flight;
   action({action:'controls',controls:{sequence:state?.flight?.inputSequence??0,throttle:'off',pitch:0,turn:0}});
   await delay(2);
   if(state?.flight&&state.flight.revision>revision)return state.flight;
  }
  throw Error('tick not committed '+JSON.stringify(state));
 };
 try{
  assert.ok(policy.createFlightRuntime);
  await boot();
  const issue=await fetch(base()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);
  const cookie=issue.headers.get('set-cookie')!.split(';')[0]!,owner={},auth=ledger!.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert.ok(auth);const id=auth.principal;
  // Isolated prerequisite fixture only: real inventory reducer, pre-authorized
  // ingredients, ring, vault and ignition. No shipped code bypasses them.
  const mining=inventory.mining();
  inventory.commitMiningAndInventory(id,mining,{kind:'fragment',mineral:'ice-crystal-shard',amount:2});
  inventory.commitMiningAndInventory(id,mining,{kind:'core',mineral:'stardust',amount:3});
  let forgeNow=10000;
  const sockets={'install-core':'core',place:'place',stoke:'stoke',collect:'collect',fuel:'collect'} as const;
  const forge=createBoosterForge({forgeId:'warrior-forge',socketIds:sockets,recipe:{iceCrystalShards:2,stardustOre:2},now:()=>forgeNow,readInstalledStones:()=>zodiacStarStoneIds,readProfile:inventory.forgeProfile,save:inventory.commitForge});
  const cmd=(action:keyof typeof sockets)=>{assert.equal(forge.submit({action,requestId:action,playerId:id,forgeId:'warrior-forge',socketId:sockets[action],expectedRevision:forge.readForge().revision}).kind,'accepted',action);};
  cmd('install-core');cmd('place');cmd('stoke');forgeNow+=boosterForgeHeatMs;cmd('collect');cmd('fuel');
  assert.ok(inventory.claimSummitWing(id,()=>true));assert.equal(inventory.commitVaultOpened('gd-test-vault'),'opened');assert.ok(inventory.claimNavigationCore(id,()=>true));
  const installed:('snow-wing'|'booster'|'navigation-core')[]=[];
  for(const part of ['snow-wing','booster','navigation-core'] as const){const receipt=inventory.equipmentReceipt(id,part)!;assert.ok(receipt);const rev=installed.length;installed.push(part);assert.ok(inventory.commitAssembly(id,rev,{revision:rev+1,carried:[],installed:[...installed],ignited:false},[receipt.receiptId],()=>true));}
  assert.ok(inventory.commitAssembly(id,3,{revision:4,carried:[],installed,ignited:true},[],()=>true));
  const foot={...policy.starport.runway.start,yaw:Math.PI/2};
  assert.ok(ledger!.commit(id,owner,auth.checkpoint,{domain:'mountain',revision:1,foot}));ledger!.release(id,owner);
  assert.equal((await connect(cookie)).worldDomain,'mountain');
  const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(x=>x.id==='mountain')!,foot)!;
  const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),16384,1].forEach((v,i)=>b.writeUInt16LE(v,i*2));
  now+=100;ws!.send(b);await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
  // Snapshot on the frozen test clock may precede the just accepted pose.
  // Probe without changing controls or physics, then launch from the real foot.
  action({action:'controls',controls:{sequence:0,throttle:'off',pitch:0,turn:0}});
  await wait(()=>state?.launchReady?state:undefined);action({action:'launch'});await wait(()=>state?.flight?.flight?state:undefined);
  ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',targetDomain:'sky',requestId:'gd-flight-premature'}));
  assert.equal((await wait(()=>frames.find(f=>f.requestId==='gd-flight-premature'))).kind,'rejected');
  // Real scheduled tick, then freeze the test clock for reconnect.
  action({action:'controls',controls:{sequence:1,throttle:'full',pitch:1,turn:0}});
  await wait(()=>state?.flight?.inputSequence===1?state:undefined);
  let accepted=await advance();
  for(let i=0;i<3;i++)accepted=await advance();
  assert.ok(accepted.flight&&accepted.flight.elapsed>=.399&&accepted.flight.point.east>foot.east,JSON.stringify(accepted));
  assert.ok(accepted.flight.fuelSeconds<600);
  const before=structuredClone(accepted);
  // Reject replay, keep the last accepted movement and fuel receipt.
  action({action:'controls',controls:{sequence:1,throttle:'off',pitch:0,turn:1}});
  await delay(20);
  assert.deepEqual((await runtime!.snapshot(id,100000))?.flight,before);
  if(process.env.GD_FULL_FLIGHT_WS!=='1'){
   await close();await boot();assert.equal((await connect(cookie)).worldDomain,'mountain');
   now+=100;
   await wait(()=>state?.flight?.flight?state:undefined);
   assert.equal(state!.flight!.inputSequence,1);
   assert.equal(state!.launchReady,false);
   assert.ok(state!.flight!.flight!.fuelSeconds<=before.flight!.fuelSeconds);
   assert.ok(state!.flight!.flight!.elapsed>=before.flight!.elapsed);
   console.log('real WS rolling and persistent resume',before.flight!.point,before.flight!.elapsed,before.flight!.fuelSeconds);
   return;
  }
  const clamp=(v:number)=>Math.max(-1,Math.min(1,v)),angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
  let sequence=before.inputSequence,stage='climb',high=347,cloud=false,above=false;
  const times:number[]=[],start=performance.now();
  let lastControl=-Infinity,lastInput='',last=before.flight!;
  const profileTicks=Number(process.env.GD_FLIGHT_PROFILE_TICKS??4000);
  for(let i=0;i<profileTicks&&last.phase!=='landed';i++){
   let throttle:'full'|'off'='full',pitch=1,turn=0;
   const p=last,at=p.point;
   if(p.phase==='airborne'){
    high=Math.max(high,at.height);cloud||=p.airspace==='cloud-belt';above||=p.airspace==='above-clouds';
    if(stage==='climb'&&at.height>=810)stage='southwest';
    if(stage==='southwest'&&Math.hypot(at.east-170,at.north+175)<25)stage='west';
    if(stage==='west'&&Math.hypot(at.east+14,at.north+175)<30)stage='approach';
    if(stage==='climb')turn=1;
    else if(stage==='southwest'||stage==='west'){
     const t=stage==='southwest'?{east:170,north:-175}:{east:-14,north:-175};
     turn=clamp(2*angle(Math.atan2(t.east-at.east,t.north-at.north)-p.heading));throttle=at.height>776.5?'off':'full';pitch=.4;
    }else{turn=clamp(2.5*angle(Math.atan2(clamp((-14-at.east)/25)*.7,1)-p.heading));pitch=0;throttle='off';}
   }
   // Keep controls within the original 5Hz and lease contract.
   const key=JSON.stringify([throttle,pitch,turn]);
   if(now-lastControl>=200&&(key!==lastInput||now-lastControl>=1000)){
    action({action:'controls',controls:{sequence:++sequence,throttle,pitch,turn}});
    await wait(()=>state?.flight?.inputSequence===sequence?true:undefined);
    lastControl=now;lastInput=key;
   }
   const t0=performance.now(),priorElapsed=last.elapsed;
   now+=100;
   // Broadcast may precede the asynchronous commit. Rejected stale-control
   // probes only request current state; they never advance or write flight.
   let next:typeof last|undefined;
   for(let k=0;k<12&&!next;k++){
    await delay(k===0?12:3);
    const f=state?.flight?.flight;if(f&&f.elapsed>priorElapsed+1e-5){next=f;break;}
    action({action:'controls',controls:{sequence,throttle:'off',pitch:0,turn:0}});
   }
   if(!next)next=await wait(()=>{const f=state?.flight?.flight;return f&&f.elapsed>priorElapsed+1e-5?f:undefined;});
   last=next;
   times.push(performance.now()-t0);
   assert.equal(last.recovery,null,JSON.stringify(last));
   if(i%250===0)console.log('WS full',i,last.phase,last.point,'wall ms',Math.round(performance.now()-start));
  }
  if(profileTicks<4000&&last.phase!=='landed'){const sorted=times.slice().sort((a,b)=>a-b);console.log(JSON.stringify({kind:'partial-real-ws-profile',ticks:times.length,wallMs:performance.now()-start,p95RoundTripMs:sorted[Math.floor(sorted.length*.95)],maxRoundTripMs:sorted.at(-1),flight:last,ports:profile()}));assert.equal(times.length,profileTicks);return;}
  assert.equal(last.phase,'landed');assert.ok(cloud&&above);assert.equal(state?.awaitingSky,true);
  assert.ok(last.fuelSeconds<600&&last.fuelSeconds>0);
  ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',targetDomain:'sky',requestId:'gd-flight-complete'}));
  const reply=await wait(()=>frames.find(f=>f.requestId==='gd-flight-complete'));
  assert.equal(reply.kind,'accepted',JSON.stringify(reply));
  assert.equal(reply.domain,'sky');assert.equal(reply.revision,2);
  await close();await boot();
  const restored=await connect(cookie);assert.equal(restored.worldDomain,'sky');assert.equal(restored.worldRevision,2);
  assert.ok(Math.abs(restored.restoredWorldFoot.height-750)<.03);
  const sorted=times.slice().sort((a,b)=>a-b);
  console.log(JSON.stringify({kind:'full-ws-flight',ticks:times.length,wallMs:performance.now()-start,p95RoundTripMs:sorted[Math.floor(sorted.length*.95)],maxRoundTripMs:sorted.at(-1),high,final:last,restored:restored.restoredWorldFoot}));

 }finally{await close();policy.dispose();await rm(dir,{recursive:true,force:true});await candidate?.dispose();}
});
