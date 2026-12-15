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
import {defaultPresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../../src/presence/world-domain-transfer-router';
import {createGoalBExpeditionService} from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-service';
import {createMountedPresenceSky} from '../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {goalBExpeditionManifests} from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest';
type Foot={east:number;north:number;height:number};
const hub='weiyang-hub',red='alien-red-landing';
test('GD02 original tower to ship and six planetary landings and returns through one persistent Presence WS; entitlement fixture only',{timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-expedition-'));
 let principal='',allow=false,now=1000,ws:WebSocket|undefined,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
 function makeService(){
  const sky=createMountedPresenceSky();
  return createGoalBExpeditionService({
   sky,resolveCableRideRequest:()=>({kind:'rejected' as const,reason:'unavailable'}),resolveCableRidePose:()=>undefined,
   mountedGuestMotion:{initialFoot:{east:1,north:1,height:1,yaw:0},supportsStep:(d:string,f:Foot,t:Foot)=>d==='sky'&&sky.supportsStep(f,t)},
   dispose:()=>sky.dispose(),
  },{orbital:id=>allow&&id===principal,expedition:id=>allow&&id===principal});
 }
 let service=makeService();
 let ledger:ReturnType<typeof createAnonymousGuestLedger>,frames:any[]=[];
 const wait=async<T>(f:()=>T|undefined)=>{for(let i=0;i<250;i++){const v=f();if(v!==undefined)return v;await delay(4);}throw Error('WS timeout '+JSON.stringify(frames.slice(-4)));};
 const boot=async()=>{
  ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
  server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
   worldDomainEndpoints:[{path:'/presence-red-test',domainId:red}],anonymousGuest:ledger,mountedGuestMotion:service.policy.mountedGuestMotion,
   spaceMissionConsoleAnchor:()=>service.expedition.hubSurvey()?.console,
   resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,policies:service.policy.worldTransferPolicies,principalForPeer:()=>undefined,authenticatedPrincipal:true}),connectionLog(){}});
 };
 const base=()=> 'http://127.0.0.1:'+server!.address().port;
 const connect=async(cookie:string)=>{frames=[];ws=new WebSocket(base().replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(r,b)=>{if(!b)frames.push(JSON.parse(r.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'GD-real-geometry'}));return wait(()=>frames.find(f=>f.self));};
 const close=async()=>{if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;await delay(30);}await server?.close();server=undefined;};
 let seq=1;
 const sendPose=async(domain:string,p:Foot)=>{
  const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domain)!,p)!;assert.ok(local);
  const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,seq++].forEach((v,i)=>b.writeUInt16LE(v,i*2));
  const index=frames.length;now+=200;ws!.send(b);
  const f=await wait(()=>frames.slice(index).find(f=>f.type==='world-domain-foot'&&f.domain===domain));
  assert.ok(Math.hypot(f.foot.east-p.east,f.foot.north-p.north,f.foot.height-p.height)<.025);
  return f.foot as Foot;
 };
 const transfer=async(targetDomain:string,requestId:string)=>{ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain,landing:{east:999,north:999,height:999}}));return wait(()=>frames.find(f=>f.requestId===requestId));};
 try{
  await boot();
  const issue=await fetch(base()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
  const owner={},auth=ledger!.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(auth);principal=auth.principal;
  // Test-only precondition: a persistent guest already accepted at the real
  // tower. Explicitly not a production story grant or a new spawn.
  const tower={...service.policy.sky.orbitalApproach()!,yaw:0};
  assert.ok(ledger!.commit(principal,owner,auth.checkpoint,{domain:'sky',revision:1,foot:tower}));ledger!.release(principal,owner);
  assert.equal((await connect(cookie)).worldDomain,'sky');
  await sendPose('sky',tower);
  assert.equal((await transfer(hub,'gd-locked-s1')).kind,'rejected');
  assert.equal(service.expedition.ready(hub),false);
  allow=true;
  const arrived=await transfer(hub,'gd-open-s1');assert.equal(arrived.kind,'accepted',JSON.stringify(arrived));assert.equal(arrived.revision,2);seq++;
  assert.deepEqual(arrived.spaceMissionConsoleAnchor,service.expedition.hubSurvey()?.console,'accepted hub transfer carries the read-only console offer point');
  assert.ok(service.expedition.atDockingApproach(arrived.landing));
  let p:Foot=arrived.landing,metres=0,steps=0;
  async function walk(d:string,e:number,n:number){
   const start=p,distance=Math.hypot(e-p.east,n-p.north),count=Math.max(1,Math.ceil(distance/1.5));
   for(let i=1;i<=count;i++){
    const next=service.expedition.step(d,p,start.east+(e-start.east)*i/count,start.north+(n-start.north)*i/count);
    assert.ok(next,JSON.stringify({d,p,e,n,i}));
    p=await sendPose(d,next);steps++;
   }
   metres+=distance;
  }
  await walk(hub,256,294);
  // Same authored annular route certified in the geometry test. Use 5deg
  // chords; every submitted foot remains supported by the mounted server.
  for(let i=5;i<=180;i+=5){const t=i*Math.PI/180;await walk(hub,256-38*Math.sin(t),256+38*Math.cos(t));}
  let revision=2;
  for(const manifest of goalBExpeditionManifests){
   const target=manifest.domainId,gate=service.expedition.hubGate(target)!;
   await walk(hub,256,211.4);await walk(hub,gate.east,211.4);await walk(hub,gate.east,gate.north);
   const entered=await transfer(target,'gd-enter-'+target);
   assert.equal(entered.kind,'accepted',JSON.stringify(entered));assert.equal(entered.revision,++revision);seq++;
   assert.deepEqual({east:entered.landing.east,north:entered.landing.north},{east:manifest.origin.east+64,north:manifest.origin.north+64});
   assert.equal((await transfer(hub,'gd-too-far-'+target)).kind,'rejected');p=entered.landing;
   // Locate a real traversable route to the original return anchor. The
   // isles have planted obstacles; a straight line is not a walk contract.
   const goalE=manifest.origin.east+80,goalN=manifest.origin.north+64;
   type Node={foot:Foot;path:Foot[]};
   const queue:Node[]=[{foot:p,path:[]}],seen=new Set<string>();
   let route:Foot[]|undefined;
   for(let j=0;j<queue.length&&j<2500;j++){
    const node=queue[j]!,f=node.foot;
    if(f.east===goalE&&f.north===goalN){route=node.path;break;}
    for(const [de,dn] of [[1,0],[0,1],[0,-1],[-1,0]] as const){
     const e=f.east+de,n=f.north+dn;
     if(e<manifest.origin.east+56||e>manifest.origin.east+88||Math.abs(n-goalN)>12)continue;
     const key=e+','+n;if(seen.has(key))continue;
     const next=service.expedition.step(target,f,e,n);if(!next)continue;
     const foot={...next,height:Math.round(next.height*100)/100};seen.add(key);
     queue.push({foot,path:[...node.path,foot]});
    }
   }
   assert.ok(route,'no actual entry-to-return route for '+target);
   for(const foot of route)await walk(target,foot.east,foot.north);
   const returned=await transfer(hub,'gd-return-'+target);
   assert.equal(returned.kind,'accepted',JSON.stringify(returned));assert.equal(returned.revision,++revision);seq++;
   p=returned.landing;await walk(hub,256,218);
   console.log('real WS accepted expedition',target,'entry',entered.landing,'return',returned.landing,'revision',revision);
  }
  for(let i=175;i>=0;i-=5){const t=i*Math.PI/180;await walk(hub,256-38*Math.sin(t),256+38*Math.cos(t));}
  await walk(hub,arrived.landing.east,arrived.landing.north);
  const sky=await transfer('sky','gd-real-s1-return');assert.equal(sky.kind,'accepted',JSON.stringify(sky));assert.equal(sky.revision,++revision);
  assert.deepEqual({east:sky.landing.east,north:sky.landing.north,height:sky.landing.height},{east:tower.east,north:tower.north,height:tower.height});
  await close();service.policy.dispose();service=makeService();await boot();
  const restored=await connect(cookie);assert.equal(restored.worldDomain,'sky');assert.equal(restored.worldRevision,revision);assert.deepEqual(restored.restoredWorldFoot,sky.landing);
  console.log('actual WS orbital roundtrip, supported walking metres',metres,'accepted steps',steps);
  // Independent wire/geometry regression: the old negative deck could not
  // be represented by the uint16 height. No elevator ride is implied.
  const lower={east:259,north:256,height:-6};
  assert.ok(await service.prepareAcceptedDomains([hub,hub]));assert.ok(service.expedition.canStand(hub,lower));
  const registration=defaultPresenceWorldDomains.find(d=>d.id===hub)!;
  const wire=worldFootToPresenceLocal(registration,lower)!;assert.equal(wire.height,2);
  assert.deepEqual(presenceLocalFootToWorld(registration,wire),lower);
  const next=service.expedition.step(hub,lower,259.2,256)!;
  assert.deepEqual(next,{east:259.2,north:256,height:-6});
  assert.equal(service.policy.mountedGuestMotion!.supportsStep(hub,{...lower,yaw:0},{...next,yaw:0},0.2),true);
  assert.equal(service.policy.mountedGuestMotion!.supportsStep(hub,{...lower,yaw:0},{...next,height:0,yaw:0},0.2),false);
 }finally{await close();service.policy.dispose();await rm(dir,{recursive:true,force:true});}
});
