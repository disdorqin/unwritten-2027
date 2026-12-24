/** Real isolated secure-preview WS denial with the actual dynamic candidate
 * mounted. The only seeded data is an ordinary public spine checkpoint; no
 * earned orbit, inventory, sky/return key, service receipt or renderer ACK is
 * manufactured. Raw malicious ACK messages here are negative probes. */
import {test} from 'node:test';import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';import {WebSocket} from 'ws';import {createServer as freePort,type AddressInfo} from 'node:net';
import {startPresence} from '../../src/presence/start';import {createGoalBMountedPolicy} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy';
import {FormalPresenceClient,type WebSocketLike,type SelfJoinInfo} from '../../src/client/engine/network/formal-presence';
import {D19_LANDING_READY_PINS} from '../../src/shared/world-v4/space/d19-landing-wire';
import {readD09FleetPacket} from '../../src/shared/world-v4/space/d09-fleet-wire';
async function until(f:()=>boolean,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(30);}throw Error('D19 live denial fixture timeout');}
test('actual dynamic D19 isolated WS: unearned desktop visitor cannot select source, spoof V/S ready, sit E or depart X01', {timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-d19-denial-')),token=randomBytes(32).toString('base64url'),principal=randomBytes(16).toString('hex'),row=join(dir,createHash('sha256').update(token).digest('hex')+'.json');
 const foot={east:274,north:422,height:-6,yaw:0};
 await writeFile(row,JSON.stringify({version:1,principal,expiresAt:Date.now()+3600000,revoked:false,checkpoint:{domain:'weiyang-hub',revision:7,foot}}));
 const env:Record<string,string>={PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:dir,PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_WAKE_FRONT_ON_START:'on',TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),TEST_FIREWORKS:'off'};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let service:Awaited<ReturnType<typeof startPresence>>|undefined,client:FormalPresenceClient|undefined,ws:WebSocket|undefined,timer:ReturnType<typeof setInterval>|undefined,info:SelfJoinInfo|undefined;
 const sources:string[]=[],messages:Record<string,any>[]=[];
 try{
  const probe=freePort();await new Promise<void>(r=>probe.listen(0,'127.0.0.1',r));const port=(probe.address() as AddressInfo).port;await new Promise<void>(r=>probe.close(()=>r()));process.env.PRESENCE_PORT=String(port);
  service=await startPresence(undefined,0,{secureGuestCookie:true,isolatedPreviewGuestCookie:true,createCablePolicy:context=>createGoalBMountedPolicy({...context,useEarnedOrbitalGate:true,nativeD07Candidate:true,nativeD07ServiceCandidate:true,nativeD09ExpeditionCandidate:true,nativeD09FleetCandidate:true,nativeD19ThresholdCandidate:true,nativeD19DynamicCandidate:true,nativeD09FleetSource:v=>sources.push(v?.ship??'retired')})});
  const origin='http://127.0.0.1:'+service.address().port,cookie='unwritten_v4_preview_guest_v1='+token,ua='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
  client=new FormalPresenceClient({name:'D19 denial fixture',origin,knownDomains:new Set(['weiyang-hub']),visibility:()=> 'visible',fetchImpl:async(input,opts)=>{const headers=new Headers(opts?.headers);headers.set('cookie',cookie);headers.set('user-agent',ua);return fetch(typeof input==='string'?new URL(input,origin):input,{...opts,headers});},socketFactory:url=>{ws=new WebSocket(url,{headers:{cookie,'user-agent':ua,'sec-ch-ua-mobile':'?0'}});ws.on('message',(data,binary)=>{if(!binary)try{messages.push(JSON.parse(data.toString()));}catch{}});return ws as unknown as WebSocketLike;},onSelfJoin:i=>{info=i;}});
  client.connect();await until(()=>!!info&&!!client!.d09Fleet,30000);assert.equal(client.transportKind,'ws');assert.equal(info?.worldDomain,'weiyang-hub');assert.equal(info?.worldRevision,7);
  timer=setInterval(()=>{client!.sample(true,foot.east,foot.north,foot.height,foot.yaw);client!.update(.1);},100);
  await until(()=>messages.some(m=>m.type==='world-domain-foot'&&m.foot?.east===274)&&messages.some(m=>m.kind==='x01-seat-runtime'));
  assert(client.d09Fleet?.ship===null&&!client.d09Fleet.ready);assert(!client.requestSpaceSeat());assert(!client.requestSpaceDeparture());
  const send=(kind:string,intent?:unknown)=>ws!.send(JSON.stringify({type:'event',kind,domainRevision:7,...(intent===undefined?{}:{intent})}));
  const spoof={ship:'expedition',epoch:1,mountedGeneration:1,visualLease:'forged-v',supportLease:'forged-s'};
  // Malicious, not a renderer mount report. All must fail on real server.
  send('d19-threshold-ready',spoof);await delay(200);send('d19-landing-ready',{...spoof,...D19_LANDING_READY_PINS});await delay(200);
  send('d09-fleet-action',{ship:'expedition',epoch:1,action:'open',expectedRevision:0});await delay(200);send('space-mission-seat');await delay(200);send('space-mission-depart');
  await until(()=>messages.some(m=>m.type==='space-mission-departure-result'&&m.accepted===false));await delay(500);
  const denial=messages.find(m=>m.type==='space-mission-departure-result'&&m.accepted===false)!;assert.equal(denial.reason,'original-seat-or-orbital-prerequisite');
  const views=messages.filter(m=>m.kind==='d09-fleet-runtime').map(m=>readD09FleetPacket(m.state)).filter(Boolean);assert(views.length>0&&views.every(p=>p?.ship===null&&!p?.pending&&!p?.ready));
  const seats=messages.filter(m=>m.kind==='x01-seat-runtime').map(m=>m.state);assert(seats.length>0&&seats.every(s=>!s.seatable&&!s.seated&&!s.departureReady));assert.deepEqual(sources,[]);
  assert(!messages.some(m=>m.kind==='space-mission-runtime'||m.spaceMissionActive===true));
  const files=await readdir(join(dir,'x01-space-missions'));assert(!files.some(f=>f.endsWith('.x01-departure.json')||f.endsWith('.x01-berth-motion.json')));
  const persisted=JSON.parse(await readFile(row,'utf8'));assert.equal(persisted.skyDream,undefined);assert.equal(persisted.checkpoint.domain,'weiyang-hub');assert.equal(persisted.checkpoint.revision,7);
  console.log('D19_DYNAMIC_LIVE_DENIAL '+JSON.stringify({scope:'actual local secure-preview desktop WS, unearned public checkpoint only',views:views.length,seats:seats.length,sourceEvents:sources,denial:denial.reason,journals:files.filter(f=>f.includes('x01'))}));
 }finally{if(timer)clearInterval(timer);client?.close();await service?.close();for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;await rm(dir,{recursive:true,force:true});}
});
