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
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../../src/presence/world-domain-transfer-router';
import {createGoalBMountedExpedition} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
test('GD02 mounted Red Landing real persistent WS round trip and restart; explicit hub entitlement fixture only',{timeout:30000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-expedition-'));
 let principal='',ws:WebSocket|undefined,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
 const world=createGoalBMountedExpedition(id=>id===principal);
 let ledger:ReturnType<typeof createAnonymousGuestLedger>,frames:any[]=[];
 const hub='weiyang-hub',red='alien-red-landing';
 const wait=async<T>(f:()=>T|undefined)=>{for(let i=0;i<300;i++){const v=f();if(v!==undefined)return v;await delay(10);}throw Error('WS timeout '+JSON.stringify(frames.slice(-3)));};
 const router=createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,policies:[world.policy],principalForPeer:()=>undefined,authenticatedPrincipal:true});
 const boot=async()=>{ledger=createAnonymousGuestLedger(dir,{secureCookie:false});server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-red-test',domainId:red}],anonymousGuest:ledger,mountedGuestMotion:{initialFoot:{east:1,north:1,height:1,yaw:0},supportsStep:(d,f,t)=>world.supportsStep(d,f,t)},resolveWorldDomainTransfer:router,connectionLog(){}});};
 const base=()=> 'http://127.0.0.1:'+server!.address().port;
 const connect=async(cookie:string)=>{frames=[];ws=new WebSocket(base().replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(r,b)=>{if(!b)frames.push(JSON.parse(r.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'GD-real-geometry'}));return wait(()=>frames.find(f=>f.self));};
 const close=async()=>{if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;await delay(50);}await server?.close();server=undefined;};
 let seq=1;
 const sendPose=async(domain:string,p:{east:number;north:number;height:number})=>{const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domain)!,p)!;assert.ok(local);const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,seq++].forEach((v,i)=>b.writeUInt16LE(v,i*2));const index=frames.length;ws!.send(b);await wait(()=>frames.slice(index).find(f=>f.type==='world-domain-foot'&&f.domain===domain));};
 const transfer=async(targetDomain:string,requestId:string)=>{ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain,landing:{east:999,north:999,height:999}}));return wait(()=>frames.find(f=>f.requestId===requestId));};
 try{
  assert.ok(await world.prepare(hub));await boot();
  const issue=await fetch(base()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
  const owner={},auth=ledger!.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(auth);principal=auth.principal;
  // Seed only the test entitlement and already accepted hub foot. No shipped
  // code grants chapter access or moves a live guest into this fixture.
  const gate={...world.hubGate(red)!,yaw:0};assert.ok(ledger!.commit(principal,owner,auth.checkpoint,{domain:hub,revision:1,foot:gate}));ledger!.release(principal,owner);
  assert.equal((await connect(cookie)).worldDomain,hub);
  await delay(140);await sendPose(hub,gate);await delay(140);
  const entered=await transfer(red,'gd-real-red-enter');assert.equal(entered.kind,'accepted',JSON.stringify(entered));assert.equal(entered.revision,2);seq++;
  assert.deepEqual({east:entered.landing.east,north:entered.landing.north},{east:64,north:64});
  assert.equal((await transfer(hub,'gd-real-red-too-far')).kind,'rejected');
  let p=entered.landing;
  for(let i=1;i<=16;i++){await delay(145);const next=world.step(red,p,64+i,64);assert.ok(next,'physical step '+i);await sendPose(red,next);p=next;}
  const returned=await transfer(hub,'gd-real-red-return');assert.equal(returned.kind,'accepted',JSON.stringify(returned));assert.equal(returned.revision,3);
  await close();await boot();const restored=await connect(cookie);assert.equal(restored.worldDomain,hub);assert.equal(restored.worldRevision,3);assert.deepEqual(restored.restoredWorldFoot,returned.landing);
 }finally{await close();world.dispose();await rm(dir,{recursive:true,force:true});}
});
