/** Real original Presence WS + durable isolated test checkpoint.
 * Seed is only to exercise local candidate integration; NOT natural sky entry,
 * NOT an ordinary player completion and NOT a release admission.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createServer as freePort,type AddressInfo} from 'node:net';
import {startPresence} from '../../src/presence/start';
import {createGoalBMountedPolicy} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy';
import {FormalPresenceClient,type WebSocketLike,type SelfJoinInfo} from '../../src/client/engine/network/formal-presence';
async function until(f:()=>boolean,ms=20000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(40);}throw Error('D07 live fixture timeout');}
for(const pollOnly of [false,true])test('opt-in D07 actual local Presence '+(pollOnly?'POLL':'WS')+': isolated checkpoint, ordered open, accepted crossing and reseal',{timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-d07-live-fixture-'));
 const token=randomBytes(32).toString('base64url'),principal=randomBytes(16).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
 const start={east:256.4,north:295.53,height:-6,yaw:0};
 await writeFile(join(dir,hash+'.json'),JSON.stringify({version:1,principal,expiresAt:Date.now()+3600000,revoked:false,checkpoint:{domain:'weiyang-hub',revision:7,foot:start}}));
 const env:Record<string,string>={PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:dir,PRESENCE_SECURE_GUEST_COOKIE:'off',PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_WAKE_FRONT_ON_START:'on',TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),TEST_FIREWORKS:'off'};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let service:Awaited<ReturnType<typeof startPresence>>|undefined,client:FormalPresenceClient|undefined,timer:ReturnType<typeof setInterval>|undefined;
 const motion:any[]=[],phases:any[]=[];let info:SelfJoinInfo|undefined,foot={...start};
 try{
  const probe=freePort();await new Promise<void>(r=>probe.listen(0,'127.0.0.1',r));const port=(probe.address() as AddressInfo).port;await new Promise<void>(r=>probe.close(()=>r()));
  process.env.PRESENCE_PORT=String(port);service=await startPresence(undefined,0,{createCablePolicy:context=>createGoalBMountedPolicy({...context,nativeD07Candidate:true})});
  const origin='http://127.0.0.1:'+service.address().port,cookie='unwritten_guest_v1='+token;
  client=new FormalPresenceClient({name:'D07 isolated fixture',origin,knownDomains:new Set(['weiyang-hub']),visibility:()=> 'visible',
   fetchImpl:async(input,opts)=>{const headers=new Headers(opts?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...opts,headers});},
   socketFactory:url=>{if(pollOnly)throw Error('explicit existing HTTP fallback test');return new WebSocket(url,{headers:{cookie}}) as unknown as WebSocketLike;},
   onSelfJoin:i=>{info=i;},onEvent:m=>{if(m.type==='world-domain-foot'&&m.domain==='weiyang-hub')motion.push(m.foot);},
  });
  client.connect();await until(()=>!!info&&client!.nativeD07CandidateSupported,30000);
  assert.equal(info?.worldDomain,'weiyang-hub');assert.equal(info?.worldRevision,7);assert.equal(client.transportKind,pollOnly?'poll':'ws');
  timer=setInterval(()=>{client!.sample(true,foot.east,foot.north,foot.height,foot.yaw);client!.update(.1);const p=client!.d07Joint;if(p&&phases.at(-1)?.revision!==p.revision)phases.push(p);},100);
  await until(()=>client!.d07Joint?.offer==='balance',15000);const oldRev=client.d07Joint!.revision;
  assert(!client.requestD07Joint({action:'balance',expectedRevision:oldRev+1}));
  assert(client.requestD07Joint({action:'balance',expectedRevision:oldRev}));
  await until(()=>client!.d07Joint?.offer==='open',5000);
  assert(client.requestD07Joint({action:'open',expectedRevision:client.d07Joint!.revision}));
  await until(()=>client!.d07Joint?.phase==='open',16000);
  assert.deepEqual([client.d07Joint!.left,client.d07Joint!.right],[20,20]);
  // Same source visitor, small actual transmitted samples. Pressure command
  // does not grant this crossing: the real server shares the verified S.
  for(let i=1;i<=11;i++){foot={...foot,north:start.north+i*.25,height:-6};await delay(150);}
  foot={...foot,north:298.28,yaw:Math.PI};await delay(350);
  await until(()=>client!.d07Joint?.offer==='close',8000);
  assert(motion.some(p=>p.north>=298),'real accepted north foot');
  assert(client.requestD07Joint({action:'close',expectedRevision:client.d07Joint!.revision}));
  await until(()=>client!.d07Joint?.phase==='sealed'&&client!.d07Joint?.left===0&&client!.d07Joint?.right===0,16000);
  assert.equal(client.currentDomain,'weiyang-hub');assert.equal(client.domainRevisionValue,7);
  // Reverse from the same north valve: no fake dock receipt or lost checkpoint.
  await until(()=>client!.d07Joint?.offer==='balance',5000);
  assert(client.requestD07Joint({action:'balance',expectedRevision:client.d07Joint!.revision}));
  await until(()=>client!.d07Joint?.offer==='open',5000);
  assert(client.requestD07Joint({action:'open',expectedRevision:client.d07Joint!.revision}));
  await until(()=>client!.d07Joint?.phase==='open',16000);
  for(let i=1;i<=18;i++){foot={...foot,north:298.28-i*.25};await delay(150);}
  assert(foot.north<294);
  for(let i=1;i<=7;i++){foot={...foot,north:293.78+i*.25};await delay(150);}
  foot={...foot,yaw:0};await delay(350);
  await until(()=>client!.d07Joint?.offer==='close',8000);
  assert(client.requestD07Joint({action:'close',expectedRevision:client.d07Joint!.revision}));
  await until(()=>client!.d07Joint?.phase==='sealed'&&client!.d07Joint?.left===0&&client!.d07Joint?.right===0,16000);
  assert(motion.some(p=>p.north<294),'real accepted south foot on reverse route');
  console.log('D07_LIVE_CANDIDATE '+JSON.stringify({mode:'real local '+(pollOnly?'POLL':'WS')+', isolated admitted fixture, not natural gameplay',open:true,closed:true,reverse:true,acceptedNorth:motion.filter(p=>p.north>=298).length,phaseSamples:phases.length,final:client.d07Joint}));
 }catch(e){console.error('D07_LOCAL_FIXTURE_FAILURE '+JSON.stringify({phaseSamples:phases,last:client?.d07Joint,status:client?.currentStatus,motion:motion.slice(-4)}));throw e;}finally{if(timer)clearInterval(timer);client?.close();await service?.close();for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;await rm(dir,{recursive:true,force:true});}
});