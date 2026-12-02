import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {loadGDTransportCandidate} from './gd-goal-b-transport-candidate';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter,type WorldTransferPolicy} from '../../src/presence/world-domain-transfer-router';
import type {MountedGoalBTransport} from '../../src/presence/mounted-goal-b-transport-port';
import type {SkyWingPacket} from '../../src/shared/goal-b-sky-wing-wire';
import type {ElevatorPacket} from '../../src/shared/goal-b-elevator-wire';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createGoalBExpeditionService} from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-service';
import {createGoalBTransportFactory} from '../../tools/voxel-tavern/town-blockout/goal-b-transport-installation';
const clamp=(v:number)=>Math.max(-1,Math.min(1,v)),angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));
const hub='weiyang-hub';
test('GD isolated source-equivalent GC server: actual durable elevator WS and complete wing WS return',{timeout:300000},async()=>{
 const candidate=await loadGDTransportCandidate();
 const dir=await mkdtemp(join(tmpdir(),'gd-transports-ws-'));
 let now=1000,wall=1795850001000;
 const inventory=createUndergroundInventoryStore(dir),authority=createCableLineAuthority(()=>wall);
 const basePolicy=await createMountedPresenceCablePolicy({authority,now:()=>wall,dawnEpoch:wall-1000,undergroundInventory:inventory});
 const service=createGoalBExpeditionService(basePolicy);
 let ledger!:ReturnType<typeof candidate.createAnonymousGuestLedger>,server:Awaited<ReturnType<typeof candidate.createPresenceServer>>|undefined;
 let runtime:MountedGoalBTransport|undefined,ws:WebSocket|undefined,frames:any[]=[],wing:SkyWingPacket|undefined,car:ElevatorPacket|undefined;
 const wait=async<T>(f:()=>T|undefined)=>{for(let i=0;i<1500;i++){const v=f();if(v!==undefined)return v;await delay(2);}throw Error('WS timeout '+JSON.stringify({wing,car,tail:frames.slice(-4)}));};
 const wingTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='sky'&&['town','mountain','west','summit'].includes(t),resolve:(r,id)=>runtime?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};
 const factory=createGoalBTransportFactory({guestDirectory:dir,service,createWing:basePolicy.createSkyWingRuntime!,canUseSnowWing:id=>inventory.loadout(id)?.snowWingClaimed===true});
 const boot=async()=>{
  ledger=candidate.createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>wall});
  server=await candidate.createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,wallNow:()=>wall,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
   worldDomainEndpoints:[{path:'/presence-gd-test',domainId:'sky'}],anonymousGuest:ledger,cableLineAuthority:authority,mountedGuestMotion:service.policy.mountedGuestMotion,
   mountedGoalBTransport:async p=>runtime=await factory(p),resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[...service.policy.worldTransferPolicies,wingTransfer]}),connectionLog(){}});
 };
 const origin=()=> 'http://127.0.0.1:'+server!.address().port;
 const issue=async(domain:string,foot:{east:number;north:number;height:number;yaw:number})=>{
  const res=await fetch(origin()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(res.status,204);
  const cookie=res.headers.get('set-cookie')!.split(';')[0]!,owner={},b=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert.ok(b);assert.ok(ledger.commit(b.principal,owner,b.checkpoint,{domain,revision:1,foot}));ledger.release(b.principal,owner);
  return {cookie,id:b.principal};
 };
 const connect=async(cookie:string)=>{
  frames=[];wing=undefined;car=undefined;
  ws=new WebSocket(origin().replace('http:','ws:')+'/presence',{headers:{cookie}});
  ws.on('message',(r,b)=>{if(b)return;const f=JSON.parse(r.toString());if(f.kind==='sky-wing-runtime')wing=f.state;else if(f.kind==='weiyang-elevator-runtime')car=f.state;else{frames.push(f);if(frames.length>100)frames.shift();}});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'GD-transport-fixture'}));return wait(()=>frames.find(f=>f.self));
 };
 const disconnect=async()=>{if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;await delay(25);}};
 const advance=()=>{now+=100;wall+=100;};
 const action=(kind:string,intent:unknown)=>ws!.send(JSON.stringify({type:'event',kind,domainRevision:1,intent}));
 let seq=1;
 const pose=async(domain:string,p:{east:number;north:number;height:number},accepted=true)=>{
  const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domain)!,p)!;assert.ok(local);
  const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,seq++].forEach((v,i)=>b.writeUInt16LE(v,i*2));
  frames=[];advance();ws!.send(b);
  if(accepted)return await wait(()=>frames.find(f=>f.type==='world-domain-foot'&&f.domain===domain));
  await delay(30);assert.equal(frames.some(f=>f.type==='world-domain-foot'),false);
 };
 const transfer=async(targetDomain:string,requestId:string)=>{ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',targetDomain,requestId}));return wait(()=>frames.find(f=>f.requestId===requestId));};
 try{
  assert.ok(basePolicy.createSkyWingRuntime);await boot();
  // Previously accepted-domain fixture, not a new story admission.
  const rider=await issue(hub,{east:256,north:256,height:0,yaw:0});
  assert.equal((await connect(rider.cookie)).worldDomain,hub);await pose(hub,{east:256,north:256,height:0});
  await wait(()=>car);action('weiyang-elevator-action',{action:'ride',target:'lower'});
  await wait(()=>car?.passengerFoot?car:undefined);
  assert.equal((await transfer('sky','gd-car-premature')).kind,'rejected');
  await pose(hub,{east:256,north:256,height:-6},false);
  for(let i=0;i<20;i++){const v=car!.version;advance();await wait(()=>car&&car.version>v?car:undefined);}
  const during=car!.passengerFoot!.height;assert.ok(during<0&&during>-6);
  await disconnect();assert.equal((await connect(rider.cookie)).restoredWorldFoot.height,0);
  advance();await wait(()=>car?.passengerFoot?car:undefined);
  assert.ok(car!.passengerFoot!.height<=during);
  for(let i=0;i<60&&!car!.complete;i++){const v=car!.version;advance();await wait(()=>car&&car.version>v?car:undefined);}
  assert.ok(car!.complete);action('weiyang-elevator-action',{action:'exit'});
  await wait(()=>car?.exitFoot?.height===-6?car:undefined);
  assert.equal(ledger.checkpointForPrincipal(rider.id)?.foot?.height,-6);
  await pose(hub,{east:256,north:255.8,height:-6});
  console.log('actual WS elevator and reconnect: accepted lower deck',ledger.checkpointForPrincipal(rider.id));
  await disconnect();
  if(process.env.GD_WING_WS!=='1')return;
  const dep=basePolicy.sky.wingDeparture()!,glider=await issue('sky',{east:dep.east,north:dep.north,height:dep.height,yaw:0});
  assert.ok(inventory.claimSummitWing(glider.id,()=>true));
  seq=1;assert.equal((await connect(glider.cookie)).worldDomain,'sky');await pose('sky',dep);
  await wait(()=>wing?.launchReady?wing:undefined);action('sky-wing-action',{action:'launch'});
  await wait(()=>wing?.record.checkpoint?.status==='flying'?wing:undefined);
  assert.equal((await transfer('town','gd-wing-premature')).kind,'rejected');
  const a=basePolicy.aircraft!;let clearing:{east:number;north:number}|undefined;
  outer:for(let n=72;n<=480;n+=32)for(let e=48;e<=592;e+=32){
   let safe=true;
   for(let dn=-24;dn<=24&&safe;dn+=6)for(let de=-24;de<=24&&safe;de+=6){
    if(Math.hypot(de,dn)>29)continue;
    const east=e+de,north=n+dn,f=a.world.surfaceAt(east,north,0,100);
    if(!f||f.kind==='water'||f.slopeDegrees>12){safe=false;continue;}
    const p={east,north,height:f.height,yaw:0};if(!basePolicy.mountedGuestMotion.supportsStep('town',p,p)||a.world.sweep(p,{...p,height:p.height+36},1.9))safe=false;
   }
   if(safe){clearing={east:e,north:n};break outer;}
  }
  assert.ok(clearing);
  let mode='clear',sequence=0,lastControl=-Infinity,previousTurn=Infinity;
  const times:number[]=[],start=performance.now();
  for(let i=0;i<6000&&wing!.record.checkpoint!.status==='flying';i++){
   const w=wing!.record.checkpoint!.engine.flight;let turn=0;
   if(mode==='clear'&&w.north<-185)mode='turn';
   if(mode==='turn'){turn=-1;if(Math.abs(angle(w.heading))<.15)mode='cross';}
   if(mode==='cross'){const t={east:120,north:80};turn=clamp(2*angle(Math.atan2(t.east-w.east,t.north-w.north)-w.heading));if(w.north>=60)mode='town';}
   if(mode==='town'){const t={east:clearing.east-18.2,north:clearing.north-35};turn=clamp(2*angle(Math.atan2(t.east-w.east,t.north-w.north)-w.heading));if(Math.hypot(w.east-t.east,w.north-t.north)<6)mode='entry';}
   if(mode==='entry'){const t={east:clearing.east-18.2,north:clearing.north};turn=clamp(2*angle(Math.atan2(t.east-w.east,t.north-w.north)-w.heading));if(Math.hypot(w.east-t.east,w.north-t.north)<3)mode='circle';}
   if(mode==='circle'){const de=w.east-clearing.east,dn=w.north-clearing.north,r=Math.hypot(de,dn);const desired=Math.atan2(de,dn)+Math.PI/2+Math.max(-.7,Math.min(.7,(r-18.2)*.08));turn=clamp(.95+2*angle(desired-w.heading));}
   if(now-lastControl>=200&&(Math.abs(turn-previousTurn)>.0001||now-lastControl>=1000)){
    action('sky-wing-action',{action:'controls',controls:{sequence:++sequence,pitch:0,turn}});
    await wait(()=>wing?.record.inputSequence===sequence?wing:undefined);lastControl=now;previousTurn=turn;
   }
   const t=performance.now(),elapsed=w.elapsed;advance();
   await wait(()=>wing&&wing.record.checkpoint&&(wing.record.checkpoint.status!=='flying'||wing.record.checkpoint.engine.flight.elapsed>elapsed+1e-5)?wing:undefined);
   times.push(performance.now()-t);
   if(i%400===0)console.log('wing WS',i,mode,wing!.record.checkpoint!.engine.flight.height);
  }
  assert.equal(wing!.record.checkpoint!.status,'landed',JSON.stringify(wing));assert.equal(wing!.arrivalDomain,'town');
  const landed=await transfer('town','gd-wing-landed');assert.equal(landed.kind,'accepted',JSON.stringify(landed));assert.equal(landed.revision,2);
  await disconnect();const restored=await connect(glider.cookie);assert.equal(restored.worldDomain,'town');assert.equal(restored.worldRevision,2);
  console.log(JSON.stringify({kind:'full-wing-ws',wallMs:performance.now()-start,p95Ms:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],restored:restored.restoredWorldFoot}));
 }finally{await disconnect();await server?.close();service.policy.dispose();await candidate.dispose();await rm(dir,{recursive:true,force:true});}
});
