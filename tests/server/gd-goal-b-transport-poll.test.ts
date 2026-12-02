import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {loadGDTransportCandidate} from './gd-goal-b-transport-candidate';
import {createMountedPresenceSky} from '../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBExpeditionService} from '../../tools/voxel-tavern/town-blockout/goal-b-expedition-service';
import {createGoalBTransportFactory} from '../../tools/voxel-tavern/town-blockout/goal-b-transport-installation';
import {createGoalBElevatorClient} from '../../tools/voxel-tavern/town-blockout/goal-b-elevator-client';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import type {ElevatorPacket} from '../../src/shared/goal-b-elevator-wire';
test('real HTTP POLL mounted elevator, ambiguous response, private snapshot and durable exit',{timeout:30000},async()=>{
 const candidate=await loadGDTransportCandidate(),dir=await mkdtemp(join(tmpdir(),'gd-car-poll-'));
 let now=1000,wall=1795850001000;
 const ledger=candidate.createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>wall});
 const sky=createMountedPresenceSky();
 const service=createGoalBExpeditionService({sky,resolveCableRideRequest:()=>({kind:'rejected',reason:'locked'}),resolveCableRidePose:()=>undefined,
 mountedGuestMotion:{initialFoot:{east:0,north:0,height:0,yaw:0},supportsStep:()=>false},dispose:()=>sky.dispose()});
 // Scope: elevator only. A permanently unavailable wing factory cannot grant
 // wing motion or transfer. Actual six-domain and car geometry is unchanged.
 const transport=createGoalBTransportFactory({guestDirectory:dir,service,canUseSnowWing:()=>false,createWing:()=>({
 action:async()=>false,tick:async()=>false,snapshot:()=>undefined,blocksMotion:()=>false,allowsTransfer:()=>true,disconnect(){},
 transfer:{accepts:()=>false,resolve:()=>({kind:'rejected',reason:'locked'})}
 })});
 let server:Awaited<ReturnType<typeof candidate.createPresenceServer>>|undefined;
 try{
  server=await candidate.createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,wallNow:()=>wall,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
   worldDomainEndpoints:[{path:'/presence-gd-poll',domainId:'weiyang-hub'}],anonymousGuest:ledger,mountedGuestMotion:service.policy.mountedGuestMotion,
   mountedGoalBTransport:transport,connectionLog(){}});
  const base='http://127.0.0.1:'+server.address().port;
  async function post(path:string,cookie?:string,session?:string,body:unknown={}){
   return fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
  }
  const issue=await post('/presence/guest');assert.equal(issue.status,204);
  const cookie=issue.headers.get('set-cookie')!.split(';')[0]!,owner={},b=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  const domain='weiyang-hub',source={east:256,north:256,height:0,yaw:0};
  assert.ok(ledger.commit(b.principal,owner,b.checkpoint,{domain,revision:1,foot:source}));ledger.release(b.principal,owner);
  const joinReply=await post('/presence/poll/join',cookie,undefined,{name:'GD-car-poll'});assert.equal(joinReply.status,200);
  const joined:any=await joinReply.json(),session=joined.session;
  let version=0,packet:ElevatorPacket|undefined,acceptedFoot:any;const outgoing:string[]=[];
  const client=createGoalBElevatorClient(w=>{outgoing.push(w);return true;},()=>now);
  client.join(domain,1);
  function feed(data:any){
   for(const m of data.messages??[]){if(m.t!=='text')continue;const f=JSON.parse(m.d);
    if(f.kind==='weiyang-elevator-runtime'&&client.receive(f.state)){packet=f.state;version=packet!.version;}
    if(f.type==='world-domain-foot')acceptedFoot=f.foot;
   }
  }
  const poll=async(body:unknown={},drop=false)=>{
   const r=await post('/presence/poll',cookie,session,body);assert.equal(r.status,200);
   const data=await r.json();if(!drop)feed(data);return data;
  };
  const advance=async(ms=100)=>{now+=ms;wall+=ms;await delay(15);};
  const until=async(f:()=>boolean)=>{for(let i=0;i<80;i++){if(f())return;await advance();await poll();}throw Error('POLL state timeout '+JSON.stringify(packet));};
  let seq=1;
  const pose=(foot:typeof source)=>{
   const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domain)!,foot)!;
   const buf=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,seq++].forEach((v,i)=>buf.writeUInt16LE(v,i*2));
   return buf.toString('base64');
  };
  await advance();await poll({state:pose(source)});await until(()=>!!packet?.actionReady);
  assert.ok(client.request({action:'ride',target:'lower'}));
  const events=outgoing.splice(0).map(d=>({t:'text',d}));
  // HTTP response lost after server acceptance: do not resend the intent.
  await poll({events},true);client.invalidate();assert.equal(client.snapshot(),undefined);
  await until(()=>!!packet?.passengerFoot);
  const prior=version;await advance(500);await poll();
  assert.ok(version>prior);assert.ok(client.locked());assert.equal(client.request({action:'exit'}),false);
  const rejected=await poll({state:pose({...source,height:-6})});
  assert.equal(rejected.messages.some((m:any)=>m.t==='text'&&JSON.parse(m.d).type==='world-domain-foot'),false);
  await until(()=>!!packet?.complete);
  assert.ok(client.request({action:'exit'}));
  await poll({events:outgoing.splice(0).map(d=>({t:'text',d}))},true);client.invalidate();
  await until(()=>!client.locked()&&ledger.checkpointForPrincipal(b.principal)?.foot?.height===-6);
  assert.equal(client.view()?.acceptedFoot?.height,-6,'subsequent state reconstructs a lost exit receipt without any new walking pose');
  await advance();await poll({state:pose({...source,height:-6})});
  assert.equal(acceptedFoot?.height,-6);
  assert.equal((await post('/presence/poll',undefined,session)).status,401);
  assert.equal((await post('/presence/poll/leave',cookie,session)).status,200);
  console.log('actual HTTP poll car: one lost ride response, one lost exit response, durable lower deck and fresh accepted pose');
 }finally{await server?.close();ledger.close();service.policy.dispose();await candidate.dispose();await rm(dir,{recursive:true,force:true});}
});
