import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createAnonymousGuestLedger } from '../../src/presence/anonymous-guest-ledger.js';
import { createPresenceServer } from '../../src/presence/server.js';
import { createWorldDomainTransferRouter } from '../../src/presence/world-domain-transfer-router.js';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';
import { createUndergroundFirstShaftFileStore, createUndergroundFirstShaftRuntime } from '../../src/presence/underground-first-shaft-runtime.js';

const shaft={domainId:'west',east:-120,north:185,height:-24.2227};
const winch={...shaft,east:-121.0879,north:181.7391,horizontalReach:.7,verticalReach:.3};
const pool={domainId:'underground/mine',east:-120,north:185,height:-90};
const departure={...shaft,east:-120.8,north:182.6};
const worldDomains=defaultPresenceWorldDomains;
const closeEnough=(a:{east:number;north:number;height:number},b:{east:number;north:number;height:number},e=.035)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<=e;
async function eventually<T>(read:()=>T|undefined,timeout=3000):Promise<T>{
 const end=Date.now()+timeout;while(Date.now()<end){const v=read();if(v!==undefined)return v;await delay(10);}throw Error('timed out waiting for first-shaft Presence event');
}
function pose(domain:string,point:{east:number;north:number;height:number},seq:number){
 const d=worldDomains.find(x=>x.id===domain)!;const p=worldFootToPresenceLocal(d,point);assert.ok(p);
 const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(Math.round(p.east*100),2);b.writeUInt16LE(Math.round(p.north*100),4);
 b.writeUInt16LE(Math.round(p.height*100),6);b.writeUInt16LE(seq&0xffff,10);return b;
}

test('first well stays night-locked; accepted crank, 25s first fall and domain CAS run on one persistent Presence WS', {timeout:30000}, async t=>{
 const root=await mkdtemp(join(tmpdir(),'unwritten-first-shaft-'));
 const winchWorld={east:winch.east,north:winch.north,height:winch.height,yaw:0};
 const ledger=createAnonymousGuestLedger(root,{secureCookie:false});
 let now=Date.now(),night=false;
 const policy=createUndergroundFirstShaftRuntime({
  port:{shaft,winch,pool,depthLine:-73,
   supportsWinch:f=>f.domainId==='west'&&Math.hypot(f.east-winch.east,f.north-winch.north)<=winch.horizontalReach&&Math.abs(f.height-winch.height)<=winch.verticalReach,
   supportsDeparture:f=>f.domainId==='west'&&Math.hypot(f.east-shaft.east,f.north-shaft.north)>=1.833333+.27&&
    Math.hypot(f.east-shaft.east,f.north-shaft.north)<=1.833333+.70&&Math.abs(f.height-shaft.height)<=.035,
   blocksStep:(a,b,open=false)=>{
    if(!open)return false;const dx=b.east-a.east,dn=b.north-a.north,d2=dx*dx+dn*dn;
    const q=d2?Math.max(0,Math.min(1,((shaft.east-a.east)*dx+(shaft.north-a.north)*dn)/d2)):0;
    return Math.hypot(a.east+q*dx-shaft.east,a.north+q*dn-shaft.north)<2.103;
   }},
  store:createUndergroundFirstShaftFileStore(root),now:()=>now,nightWindowOpen:()=>night,
  checkpoint:id=>ledger.checkpointForPrincipal(id),
  isFirstFallPool:p=>closeEnough(p,pool,.025),
  isDepthLineCrossing:(p,direction)=>direction==='down'&&Math.abs(p.height-(-73))<=.025&&Math.hypot(p.east-shaft.east,p.north-shaft.north)<=.7,
 });
 const resolve=createWorldDomainTransferRouter({domains:worldDomains,principalForPeer:()=>undefined,authenticatedPrincipal:true,policies:[policy.transfer]});
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains,defaultWorldDomain:'town',
  worldDomainEndpoints:[{domainId:'west',path:'/presence-west'}],anonymousGuest:ledger,
  mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:()=>true},undergroundRuntime:policy.runtime,
  resolveWorldDomainTransfer:resolve,connectionLog(){},wallNow:()=>now});
 let socket:WebSocket|undefined,secondSocket:WebSocket|undefined;
 t.after(async()=>{socket?.terminate();secondSocket?.terminate();await server.close();policy.dispose();ledger.close();await rm(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${server.address().port}`;
 const issue=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);
 const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
 const owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner);assert.ok(binding);
 assert.equal(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'west',revision:1,foot:winchWorld}),true);ledger.release(binding.principal,owner);
 const frames:any[]=[];socket=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});
 socket.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});await once(socket,'open');
 socket.send(JSON.stringify({type:'join',name:'shaft-test'}));
 await eventually(()=>frames.find(x=>x.type==='join'&&x.self));
 let seq=0,actionSeq=0;
 const sendPose=async(domain:string,p:{east:number;north:number;height:number})=>{const before=frames.length;socket!.send(pose(domain,p,++seq));await eventually(()=>frames.slice(before).find(x=>x.type==='world-domain-foot'),1000).catch(e=>{throw Error(`${String(e)} frames=${JSON.stringify(frames.slice(-5))}`);});};
 await sendPose('west',winch);
 const sendAction=async(intent:Record<string,unknown>)=>{
  const old=frames.filter(x=>x.type==='event'&&x.kind==='underground-runtime').at(-1)?.state?.version??0;
  socket!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:++actionSeq,intent}));
  return eventually(()=>frames.filter(x=>x.type==='event'&&x.kind==='underground-runtime').map(x=>x.state).find(s=>s.version>old));
 };
 let state=await eventually(()=>frames.filter(x=>x.type==='event'&&x.kind==='underground-runtime').map(x=>x.state).find(s=>s.domainId==='west'&&s.firstShaft));
 assert.equal(state.firstShaft.coverOpen,false);assert.deepEqual(state.departures,[]);assert.equal(state.firstShaft.winch,null);
 await sendAction({action:'first-shaft',operation:'crank',expectedRevision:0});
 const dayContext={principalId:binding.principal,domainId:'west',domainRevision:1,foot:{...winch,yaw:0},now};
 assert.equal((policy.runtime.snapshot(dayContext).firstShaft as any).coverOpen,false,'day window cannot open the cover');
 night=true;
 now+=100;state=await sendAction({action:'first-shaft',operation:'crank',expectedRevision:0});
 assert.equal(state.firstShaft.winch.turns,0);assert.deepEqual(state.firstShaft.winch.handle,{east:winch.east,north:winch.north,height:winch.height});
 now+=100;state=await sendAction({action:'first-shaft',operation:'crank',expectedRevision:0});assert.equal(state.firstShaft.winch.turns,.04);
 const otherContext={...dayContext,principalId:'a'.repeat(32),now};
 assert.equal((policy.runtime.snapshot(otherContext).firstShaft as any).winch.busy,true);
 now+=100;state=await sendAction({action:'first-shaft',operation:'release',expectedRevision:0});assert.equal(state.firstShaft.winch.turns,0);
 assert.equal((policy.runtime.snapshot(otherContext).firstShaft as any).winch.busy,false);
 for(let i=0;i<=76;i++){
  now+=100;
  if(i%12===0)await sendPose('west',winch);
  state=await sendAction({action:'first-shaft',operation:'crank',expectedRevision:0});
 }
 assert.equal(state.firstShaft.coverOpen,true,JSON.stringify(state));
 assert.equal(state.firstShaft.firstFallPending,true);
 assert.equal(state.firstShaft.revision,1);assert.equal(state.firstShaft.winch,null);
 await sendPose('west',departure);
 const firstOffer=await eventually(()=>frames.filter(x=>x.kind==='underground-runtime').at(-1)?.state?.departures?.find((a:any)=>a.kind==='first-shaft'));
 assert.equal(firstOffer.mode,'board');assert.equal(firstOffer.expectedRevision,1);
 assert.deepEqual(firstOffer.foot,{east:pool.east,north:pool.north,height:pool.height,yaw:0});
 socket.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:++actionSeq,intent:{action:'first-shaft',operation:'depart',expectedRevision:1},expectedDeparture:{...firstOffer,expectedRevision:0}}));
 const invalid=await eventually(()=>frames.filter(x=>x.kind==='underground-runtime').at(-1)?.state?.departureAck?.sequence===actionSeq?frames.filter(x=>x.kind==='underground-runtime').at(-1).state:undefined);
 assert.equal(invalid.departureAck.accepted,false);assert.equal(invalid.firstShaft.receipt,undefined);
 socket.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:++actionSeq,intent:{action:'first-shaft',operation:'depart',expectedRevision:1},expectedDeparture:firstOffer}));
 state=await eventually(()=>frames.filter(x=>x.kind==='underground-runtime').at(-1)?.state?.departureAck?.sequence===actionSeq?frames.filter(x=>x.kind==='underground-runtime').at(-1).state:undefined);
 assert.equal(state.departureAck.accepted,true);assert.deepEqual(state.departures,[]);
 assert.ok(state.firstShaft.receipt,JSON.stringify(state));
 assert.equal(state.firstShaft.receipt.travelMs,25_000);
 assert.equal(state.firstShaft.receipt.riderId,binding.principal);
 assert.deepEqual(state.protectedMotion,{locked:true,arrival:null});
 // Same public animation clock for another certified west contact, while
 // the private receipt, motion lock and arrival remain exclusive to rider.
 const observer=policy.runtime.snapshot({...otherContext,now}).firstShaft as any;
 assert.equal(observer.receipt,undefined);
 assert.deepEqual(observer.visualRide,state.firstShaft.visualRide);
 assert.deepEqual(Object.keys(observer.visualRide).sort(),['departedAt','elapsedMs','first','id','travelMs']);
 assert.equal(policy.runtime.blocksMotion({...otherContext,now}),false);
 const earlyId='first-shaft-early-transfer-0001';socket.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:earlyId,targetDomain:'underground/mine'}));
 const early=await eventually(()=>frames.find(x=>x.type==='world-domain-transfer-result'&&x.requestId===earlyId));assert.equal(early.kind,'rejected');
 assert.equal(early.reason,'lift-in-transit');
 now+=25_001;
 const firstPreview=await eventually(()=>frames.filter(x=>x.kind==='underground-runtime').at(-1)?.state?.protectedMotion?.arrival??undefined);
 assert.equal(firstPreview.kind,'first-shaft');assert.equal(firstPreview.tripId,state.firstShaft.receipt.id);
 const transferId='first-shaft-land-transfer-0001';socket.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:transferId,targetDomain:'underground/mine'}));
 const accepted=await eventually(()=>frames.find(x=>x.type==='world-domain-transfer-result'&&x.requestId===transferId));
 assert.equal(accepted.kind,'accepted');assert.equal(accepted.domain,'underground/mine');assert.equal(accepted.revision,2);
 assert.deepEqual(accepted.landing,{east:pool.east,north:pool.north,height:pool.height,yaw:0});
 assert.deepEqual(accepted.landing,firstPreview.foot);
 await eventually(()=>ledger.checkpointForPrincipal(binding.principal)?.domain==='underground/mine'?true:undefined);
 socket.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:transferId,targetDomain:'underground/mine'}));
 const replay=await eventually(()=>frames.filter(x=>x.type==='world-domain-transfer-result'&&x.requestId===transferId)[1]);
 assert.deepEqual(replay,accepted,'same transfer request id is replay-safe');
 // A second authenticated principal must earn a separate first fall, not
 // inherit the opener's landing. Direct domain requests remain unauthorized.
 const issue2=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(issue2.status,204);
 const cookie2=issue2.headers.get('set-cookie')!.split(';')[0]!;
 const owner2={},binding2=ledger.bind({headers:{cookie:cookie2}} as IncomingMessage,owner2);assert.ok(binding2);
 assert.notEqual(binding2.principal,binding.principal);
 assert.equal(ledger.commit(binding2.principal,owner2,binding2.checkpoint,{domain:'west',revision:1,foot:{east:departure.east,north:departure.north,height:departure.height,yaw:0}}),true);ledger.release(binding2.principal,owner2);
 const frames2:any[]=[];secondSocket=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie:cookie2}});
 secondSocket.on('message',(data,binary)=>{if(!binary)frames2.push(JSON.parse(data.toString()));});await once(secondSocket,'open');
 secondSocket.send(JSON.stringify({type:'join',name:'second-shaft-guest'}));await eventually(()=>frames2.find(x=>x.type==='join'&&x.self));
 secondSocket.send(pose('west',departure,1));await eventually(()=>frames2.find(x=>x.type==='world-domain-foot'));
 const secondState=await eventually(()=>frames2.filter(x=>x.type==='event'&&x.kind==='underground-runtime').map(x=>x.state).find(s=>s.firstShaft?.canFirstFall===true&&!s.firstShaft.firstFallPending));
 assert.equal(secondState.firstShaft.receipt,undefined);
 const bypass='second-shaft-bypass-0001';secondSocket.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:bypass,targetDomain:'underground/mine'}));
 assert.equal((await eventually(()=>frames2.find(x=>x.type==='world-domain-transfer-result'&&x.requestId===bypass))).kind,'rejected');
 secondSocket.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:1,intent:{action:'first-shaft',operation:'depart',expectedRevision:secondState.firstShaft.revision}}));
 const secondRide=await eventually(()=>frames2.filter(x=>x.type==='event'&&x.kind==='underground-runtime').map(x=>x.state).find(s=>s.firstShaft?.receipt?.riderId===binding2.principal));
 assert.equal(secondRide.firstShaft.receipt.travelMs,25000);
 assert.equal(secondRide.firstShaft.visualRide.first,true,'each guest uses the original first-fall cinematic, not only the opener');
 assert.notEqual(secondRide.firstShaft.receipt.id,state.firstShaft.receipt.id);
 now+=25001;
 const secondLand='second-shaft-land-0001';secondSocket.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:secondLand,targetDomain:'underground/mine'}));
 const secondAccepted=await eventually(()=>frames2.find(x=>x.type==='world-domain-transfer-result'&&x.requestId===secondLand));
 assert.equal(secondAccepted.kind,'accepted');assert.equal(secondAccepted.revision,2);
 assert.deepEqual(secondAccepted.landing,accepted.landing);
 await eventually(()=>ledger.checkpointForPrincipal(binding2.principal)?.domain==='underground/mine'?true:undefined);
 // Durable landing is the sole commit; restart reconciliation clears the first-only pending flag.
 const restored=createUndergroundFirstShaftRuntime({
  port:policyPort(),store:createUndergroundFirstShaftFileStore(root),now:()=>now,nightWindowOpen:()=>night,
  checkpoint:id=>ledger.checkpointForPrincipal(id),isFirstFallPool:p=>closeEnough(p,pool,.025),
  isDepthLineCrossing:(p,d)=>d==='down'&&Math.abs(p.height+73)<=.025,
 });
 const mineState=restored.runtime.snapshot({principalId:binding.principal,domainId:'underground/mine',domainRevision:2,
  foot:{east:pool.east,north:pool.north,height:pool.height,yaw:0},now});
 assert.equal(mineState.held,undefined,'shaft policy must not overwrite the gameplay held receipt');
 const persisted=createUndergroundFirstShaftFileStore(root).load();
 assert.equal(persisted?.entry?.well.kind,'open');
 assert.equal(persisted?.entry?.well.kind==='open'&&persisted.entry.well.firstFallPending,false,
  'landing is reconciled into the original well authority after checkpoint commit/restart');
 assert.equal(persisted?.receipt,undefined);
 assert.equal(persisted?.entry?.players.filter(p=>p.hasEntered&&p.mode==='survival').length,2);
 assert.equal(restored.hasMineArrival(binding.principal),true);
 assert.equal(restored.hasMineArrival(binding2.principal),true);
 assert.equal(restored.runtime.allowsTransfer({principalId:binding.principal,domainId:'underground/mine',domainRevision:2,
  foot:{east:pool.east,north:pool.north,height:pool.height,yaw:0},now},'west'),true,'first-shaft policy does not open uncertified return well');
 restored.dispose();

 function policyPort(){return {
  shaft,winch,pool,depthLine:-73,
  supportsWinch:(f:any)=>f.domainId==='west'&&Math.hypot(f.east-winch.east,f.north-winch.north)<=winch.horizontalReach&&Math.abs(f.height-winch.height)<=winch.verticalReach,
  supportsDeparture:(f:any)=>f.domainId==='west'&&Math.hypot(f.east-shaft.east,f.north-shaft.north)>=2.103&&Math.hypot(f.east-shaft.east,f.north-shaft.north)<=2.533333&&Math.abs(f.height-shaft.height)<=.035,
  blocksStep:(a:any,b:any,open=false)=>open&&Math.hypot((a.east+b.east)/2-shaft.east,(a.north+b.north)/2-shaft.north)<2.103,
 } as const;}
});
