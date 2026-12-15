/** Original Node + actual D22 reducer. The accepted departure/hull/CAS
 * port below is deliberately a test fixture, never an admission grant. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {FormalPresenceClient,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {createSpaceMissionBridge} from '../../src/client/engine/network/space-mission-bridge';
import {createSpaceMissionInput,spaceMissionSceneReady,type SpaceMissionSceneLease} from '../../src/client/engine/player/space-mission-input';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {parseSpaceMissionIntent,type SpaceMissionContact} from '../../src/presence/mounted-space-mission';
import {createMountedSpaceMissionRuntime,bindAcceptedSpaceMission,type AcceptedSpaceMission} from '../../tools/asset-pipeline/import-source/sky-space-core/mounted-space-mission-runtime';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks';
import {THRESHOLD_MISSION_REV} from '../../tools/asset-pipeline/import-source/sky-space-core/threshold-mission';
import {MISSION_REV,type MissionEventFact} from '../../tools/asset-pipeline/import-source/sky-space-core/mission-session';
import {assistedPilot} from '../../tools/asset-pipeline/import-source/sky-space-core/combat';
import {newFlight} from '../../tools/asset-pipeline/import-source/sky-space-core/flight';
import {SYSTEM} from '../../tools/asset-pipeline/import-source/sky-space-core/system';
const domain='weiyang-hub',foot={east:256,north:256,height:0,yaw:0};
const zero={x:0,y:0,z:0},pilot={move:{x:.5,y:0,z:0},turn:zero,fire:true};
function initial(owner:string){
 const f=newFlight('expedition',100);
 return bindAcceptedSpaceMission({revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,selectionDigest:'a'.repeat(64),departureEventId:'depart-'+owner,generation:1,departureRevision:1,header:{revision:MISSION_REV,missionId:'mission-'+owner,owner,shipId:'ship-'+owner,role:'expedition',mode:'defense',seed:'D-F4-42',departureFlightTick:f.tick}},{...f,phase:'flight',body:{...f.body,frame:SYSTEM,position:{x:0,y:50000,z:0}}},domain,1);
}
function fixture(){
 const states=new Map<string,AcceptedSpaceMission>(),events:MissionEventFact[]=[];
 let hull=true,cas=true,checks=0;
 const runtime=createMountedSpaceMissionRuntime({read:id=>states.get(id),commit(id,prior,next,facts){if(!cas||states.get(id)!==prior)return false;states.set(id,next);events.push(...facts);return true;},hullClear(){checks++;return hull;}});
 return {states,events,runtime,setHull:(v:boolean)=>hull=v,setCAS:(v:boolean)=>cas=v,get checks(){return checks;}};
}
test('mounted source adapter rejects stale or forged inputs, CAS and hull failure; expired lease sends zero input',()=>{
 const f=fixture(),owner='a'.repeat(32),c:SpaceMissionContact={principalId:owner,domainId:domain,domainRevision:1,connected:true,fresh:true};
 const s=initial(owner),m=s.identity.header.missionId;f.states.set(owner,s);
 const cmd={action:'controls',missionId:m,sequence:1,pilot};
 assert.equal(parseSpaceMissionIntent({...cmd,tick:100}),undefined);
 assert.equal(parseSpaceMissionIntent({...cmd,pilot:{...pilot,move:{x:2,y:0,z:0}}}),undefined);
 assert.equal(f.runtime.action({...c,domainRevision:2},cmd,1000),false);
 f.setCAS(false);assert.equal(f.runtime.action(c,cmd,1000),false);assert.equal(f.states.get(owner),s);
 f.setCAS(true);assert.equal(f.runtime.action(c,cmd,1000),true);assert.equal(f.runtime.action(c,cmd,1001),false);
 f.setHull(false);const before=f.states.get(owner);assert.throws(()=>f.runtime.tick(c,1050));assert.equal(f.states.get(owner),before);
 f.setHull(true);assert.equal(f.runtime.tick(c,1050),true);
 assert.deepEqual(f.states.get(owner)!.arena.mission.commands.at(-1)!.pilot,pilot);
 assert.equal(f.runtime.tick(c,1351),true);
 assert.deepEqual(f.states.get(owner)!.arena.mission.commands.at(-1)!.pilot,{move:zero,turn:zero,fire:false});
 assert.ok(f.runtime.action(c,{...cmd,sequence:2},1400));f.runtime.disconnect(owner);
 assert.ok(f.runtime.tick(c,1450));assert.deepEqual(f.states.get(owner)!.arena.mission.commands.at(-1)!.pilot,{move:zero,turn:zero,fire:false});
 assert.equal(f.states.get(owner)!.arena.flight.tick,103);assert.equal(f.states.get(owner)!.arena.mission.battle.tick,3);
 assert.equal(f.runtime.blocksMotion(c),true);assert.equal(f.runtime.blocksMotion({...c,principalId:'foreign'}),false);
 assert.equal(new Set(f.events.map(e=>e.eventId)).size,f.events.length);
});
test('accepted mounted combat reaches terminal once, with actual impacts and ordered event facts',()=>{
 const f=fixture(),owner='c'.repeat(32),c:SpaceMissionContact={principalId:owner,domainId:domain,domainRevision:1,connected:true,fresh:true};
 f.states.set(owner,initial(owner));
 for(let t=1;t<=6000&&!f.states.get(owner)!.arena.terminal;t++){
  const s=f.states.get(owner)!,raw=assistedPilot(s.arena.mission.battle),clamp=(v:number)=>Math.max(-1,Math.min(1,v)),v=(p:typeof raw.move)=>({x:clamp(p.x),y:clamp(p.y),z:clamp(p.z)});
  assert.ok(f.runtime.action(c,{action:'controls',missionId:s.identity.header.missionId,sequence:t,pilot:{move:v(raw.move),turn:v(raw.turn),fire:raw.fire}},t*50));
  assert.ok(f.runtime.tick(c,t*50));
 }
 const end=f.states.get(owner)!;assert.ok(end.arena.terminal);assert.equal(end.arena.flight.tick-100,end.arena.mission.battle.tick);
 assert.ok(f.events.some(e=>e.event.kind==='impact'));assert.equal(f.events.filter(e=>e.event.kind==='terminal').length,1);assert.equal(new Set(f.events.map(e=>e.eventId)).size,f.events.length);
 assert.ok(f.events.every(e=>e.owner===owner&&e.hostTick===100+e.event.tick));assert.equal(f.runtime.tick(c,400000),false);assert.equal(f.states.get(owner),end);
 assert.equal(f.runtime.blocksMotion(c),false,'server-persisted terminal outcome returns the guest to world walking');
 assert.equal(f.runtime.action(c,{action:'controls',missionId:end.identity.header.missionId,sequence:end.inputSequence+1,pilot:{move:zero,turn:zero,fire:false}},400050),false,'terminal mission cannot accept more pilot input');
 console.log('D22_MOUNTED_TERMINAL '+JSON.stringify({outcome:end.arena.mission.battle.outcome,ticks:end.arena.mission.battle.tick,events:f.events.length,playerHits:end.arena.mission.battle.playerHits,fixtureHullAndCAS:true}));
});
test('snapshot bridge denies stale/wrong generation and never releases walking on expiry',()=>{
 const f=fixture(),owner='d'.repeat(32),c:SpaceMissionContact={principalId:owner,domainId:domain,domainRevision:1,connected:true,fresh:true};f.states.set(owner,initial(owner));
 let time=100;const b=createSpaceMissionBridge(()=>time);b.join(domain,1,true,true);
 assert.ok(b.locked());assert.equal(b.read(),undefined);const s=f.runtime.snapshot(c) as Record<string,unknown>;
 assert.ok(b.receive({version:1,state:s}));assert.equal(b.read()?.hostTick,100);assert.equal(b.receive({version:2,state:{...s,generation:2}}),false);
 assert.equal(b.receive({version:1,state:s}),false);const sent:string[]=[];assert.equal(b.send(pilot,m=>{sent.push(m);return true;},false),false);
 assert.ok(b.send(pilot,m=>{sent.push(m);return true;},true));assert.equal(b.send(pilot,()=>true,true),false);
 assert.ok(b.send(undefined,m=>{sent.push(m);return true;},false));assert.equal(JSON.parse(sent[1]!).intent.sequence,2);
 time+=1501;assert.equal(b.read(),undefined);assert.equal(b.locked(),true);b.disconnect();assert.equal(b.locked(),true);
 b.join(domain,1,true,false);assert.equal(b.locked(),false);
});
test('actual Node WS and POLL use one 20Hz loop, separate authenticated D22 journals and reject walk/transfer',{timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-space-mission-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false}),f=fixture();
 let time=1000;let ws:WebSocket|undefined;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>time,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-space',domainId:domain}],anonymousGuest:ledger,clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:foot,supportsStep:()=>true},mountedSpaceMission:f.runtime,connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path:string,cookie?:string,session?:string,body:unknown={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
 async function guest(){
  const r=await post('/presence/guest');assert.equal(r.status,204);
  const cookie=r.headers.get('set-cookie')!.split(';')[0]!,owner={},b=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert.ok(ledger.commit(b.principal,owner,b.checkpoint,{domain,revision:1,foot}));ledger.release(b.principal,owner);
  f.states.set(b.principal,initial(b.principal));return {cookie,id:b.principal};
 }
 const state=(id:string)=>f.states.get(id)!;
 const frames:any[]=[];
 async function wait(f:()=>boolean){for(let i=0;i<150;i++){if(f())return;await delay(10);}throw Error('wait timeout');}
 async function step(n=1){for(let i=0;i<n;i++){time+=50;await delay(25);}}
 try{
  const a=await guest(),b=await guest();
  ws=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie:a.cookie}});
  ws.on('message',(raw,bin)=>{if(!bin)frames.push(JSON.parse(raw.toString()));});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'D22-WS'}));
  await wait(()=>frames.some(x=>x.self&&x.spaceMissionSupported===true));
  const pollJoin=await post('/presence/poll/join',b.cookie,undefined,{name:'D22-POLL'});assert.equal(pollJoin.status,200);
  const {session}=await pollJoin.json() as any;
  const poll=async(body:unknown={})=>{const r=await post('/presence/poll',b.cookie,session,body);assert.equal(r.status,200);return (await r.json() as any).messages.filter((m:any)=>m.t==='text').map((m:any)=>JSON.parse(m.d));};
  await step(2);await wait(()=>state(a.id).arena.flight.tick>=102);
  const intent=(id:string,seq:number)=>({type:'event',kind:'space-mission-action',domainRevision:1,intent:{action:'controls',missionId:state(id).identity.header.missionId,sequence:seq,pilot}});
  ws.send(JSON.stringify(intent(a.id,1)));await wait(()=>state(a.id).inputSequence===1);
  ws.send(JSON.stringify(intent(b.id,99)));await delay(30);assert.equal(state(a.id).inputSequence,1);assert.equal(state(b.id).inputSequence,0);
  await poll({events:[{t:'text',d:JSON.stringify(intent(b.id,1))}]});assert.equal(state(b.id).inputSequence,1);
  const a0=state(a.id).arena.flight.tick,b0=state(b.id).arena.flight.tick;
  await step(4);assert.equal(state(a.id).arena.flight.tick,a0+4);assert.equal(state(b.id).arena.flight.tick,b0+4);
  assert.deepEqual(state(a.id).arena.mission.commands.at(-1)!.pilot,pilot);assert.deepEqual(state(b.id).arena.mission.commands.at(-1)!.pilot,pilot);
  const aseq=state(a.id).inputSequence;ws.send(JSON.stringify({...intent(a.id,2),domainRevision:0}));
  ws.send(JSON.stringify(intent(a.id,1)));await delay(25);assert.equal(state(a.id).inputSequence,aseq);
  const buf=Buffer.alloc(12);[0,26000,25600,800,0,1].forEach((v,i)=>buf.writeUInt16LE(v,i*2));ws.send(buf);
  ws.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:'d-space-transfer-denied-001',targetDomain:'town'}));
  await wait(()=>frames.some(x=>x.type==='world-domain-transfer-result'&&x.requestId==='d-space-transfer-denied-001'&&x.kind==='rejected'));
  assert.deepEqual(ledger.checkpointForPrincipal(a.id)?.foot,foot);
  await step(6);
  assert.deepEqual(state(a.id).arena.mission.commands.at(-1)!.pilot,{move:zero,turn:zero,fire:false});
  const pollFrames=await poll(),snapshots=pollFrames.filter((x:any)=>x.kind==='space-mission-runtime');
  assert.equal(snapshots.length,1,'slow POLL gets only newest private state');
  assert.equal(snapshots[0].state.missionId,state(b.id).identity.header.missionId);
  assert.equal(frames.filter(x=>x.kind==='space-mission-runtime').every(x=>x.state.missionId===state(a.id).identity.header.missionId),true);
  assert.equal(state(a.id).arena.flight.tick-100,state(a.id).arena.mission.battle.tick);
  assert.equal(state(b.id).arena.flight.tick-100,state(b.id).arena.mission.battle.tick);
  ws.close();await once(ws,'close');await wait(()=>server.stats().online===1);
  const paused=state(a.id).arena.flight.tick;await step(4);assert.equal(state(a.id).arena.flight.tick,paused);
  ws=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie:a.cookie}});ws.on('message',(raw,bin)=>{if(!bin)frames.push(JSON.parse(raw.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'D22-WS-resume'}));
  await wait(()=>server.stats().online===2);await step(2);
  assert.equal(state(a.id).inputSequence,1);assert.deepEqual(state(a.id).arena.mission.commands.at(-1)!.pilot,{move:zero,turn:zero,fire:false});
  assert.equal(new Set(f.events.map(e=>e.eventId)).size,f.events.length);
  // The actual FormalPresence client restores the same authority, rather
  // than a test-only browser-side movement controller.
  ws.close();await once(ws,'close');await wait(()=>server.stats().online===1);
  const formalSockets:WebSocket[]=[];let scene:SpaceMissionSceneLease|undefined,visible=true;
  const client=new FormalPresenceClient({name:'D22-formal',origin:base,knownDomains:new Set([domain,'town']),visibility:()=>visible?'visible':'hidden',
   now:()=>time,allowSpaceMissionControl:s=>spaceMissionSceneReady(s,scene),
   fetchImpl:async(input,init)=>{const headers=new Headers(init?.headers);headers.set('cookie',a.cookie);return fetch(typeof input==='string'?new URL(input,base):input,{...init,headers});},
   socketFactory:url=>{const s=new WebSocket(url,{headers:{cookie:a.cookie}});formalSockets.push(s);return s as unknown as WebSocketLike;}});
  try{
   client.connect();await wait(()=>client.spaceMissionPresentation!==undefined);assert.equal(client.transportKind,'ws');assert.equal(client.spaceMissionLocked,true);
   const controls=createSpaceMissionInput({owner:()=>client.spaceMissionPresentation,scene:()=>scene,allowed:()=>visible,send:i=>client.controlSpaceMission(i),release:()=>client.releaseSpaceMission()});
   assert.equal(controls.keyDown('Space'),false);assert.equal(client.controlSpaceMission(pilot),false);
   const accepted=client.spaceMissionPresentation!;
   // Test fixture only: no actual combat scene lease has been admitted by D host.
   scene={...accepted,generation:accepted.generation+1,ready:()=>true};assert.equal(controls.keyDown('Space'),false);
   scene={...accepted,ready:()=>true};visible=false;assert.equal(client.controlSpaceMission(pilot),false);assert.equal(controls.keyDown('Space'),false);visible=true;
   assert.equal((await client.requestWorldDomainTransfer('town')).kind,'rejected');
   await step(2);assert.equal(controls.update(),false);assert.ok(controls.keyDown('KeyD'));assert.ok(controls.keyDown('Space'));assert.ok(controls.update());await wait(()=>state(a.id).inputSequence===2);await step(2);
   assert.deepEqual(state(a.id).arena.mission.commands.at(-1)!.pilot,{move:{x:1,y:0,z:0},turn:zero,fire:true});
   visible=false;assert.equal(controls.update(),false);await wait(()=>state(a.id).inputSequence===3);await step();visible=true;assert.equal(controls.update(),false);
   assert.deepEqual(state(a.id).arena.mission.commands.at(-1)!.pilot,{move:zero,turn:zero,fire:false});
   client.sample(true,260,256,0,0,true);client.update(.6);assert.deepEqual(ledger.checkpointForPrincipal(a.id)?.foot,foot);
  }finally{client.close();for(const s of formalSockets)s.terminate();}
  console.log('D22_MOUNTED_NODE '+JSON.stringify({ws:true,poll:true,sharedLoopHz:20,guestCount:2,privateSnapshots:true,slowPollCoalesced:true,staleControlsDenied:true,walkAndTransferDenied:true,disconnectPause:true,rejoinSequenceRetained:true,checks:f.checks,events:f.events.length,fixtureDepartureHullAndCAS:true}));
 }finally{ws?.terminate();await server.close();await rm(dir,{recursive:true,force:true});}
});
