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
test('GD actual mounted Presence WS launch, scheduled controls and durable rolling restart',{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-flight-ws-'));
 let now=1000,wall=1795850001000;
 const inventory=createUndergroundInventoryStore(dir);
 const authority=createCableLineAuthority(()=>wall);
 const policy=await createMountedPresenceCablePolicy({authority,now:()=>wall,dawnEpoch:wall-1000,undergroundInventory:inventory});
 let runtime:MountedFlightRuntime|undefined,ledger:ReturnType<typeof createAnonymousGuestLedger>,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined,ws:WebSocket|undefined;
 let frames:any[]=[],state:GoalBFlightRuntimeSnapshot|undefined;
 const wait=async<T>(f:()=>T|undefined)=>{for(let i=0;i<1000;i++){const v=f();if(v!==undefined)return v;await delay(2);}throw Error('WS timeout '+JSON.stringify({state,tail:frames.slice(-2)}));};
 const flightTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='mountain'&&t==='sky',resolve:(r,id)=>runtime?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};
 const boot=async()=>{ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>wall});server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,wallNow:()=>wall,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-flight-fixture',domainId:'mountain'}],anonymousGuest:ledger,cableLineAuthority:authority,mountedGuestMotion:policy.mountedGuestMotion,mountedFlight:{inventory,readKeyOne:()=>false,create:(tx,fuel)=>runtime=policy.createFlightRuntime!(tx,fuel)},resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[...policy.worldTransferPolicies,flightTransfer]}),connectionLog(){}});};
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
  await close();await boot();assert.equal((await connect(cookie)).worldDomain,'mountain');
  now+=100;
  await wait(()=>state?.flight?.flight?state:undefined);
  assert.equal(state!.flight!.inputSequence,1);
  assert.equal(state!.launchReady,false);
  assert.ok(state!.flight!.flight!.fuelSeconds<=before.flight!.fuelSeconds);
  assert.ok(state!.flight!.flight!.elapsed>=before.flight!.elapsed);
  console.log('real WS rolling and persistent resume',before.flight!.point,before.flight!.elapsed,before.flight!.fuelSeconds);

 }finally{await close();policy.dispose();await rm(dir,{recursive:true,force:true});}
});
