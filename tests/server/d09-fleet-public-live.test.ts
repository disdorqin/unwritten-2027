/** Actual local Presence: isolated durable checkpoint at public port,
 * never an earned orbit or a natural player completion. No old D07 replay. */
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
import {readD09FleetPacket,type D09FleetPacket} from '../../src/shared/world-v4/space/d09-fleet-wire';
async function until(f:()=>boolean,ms=10000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(30);}throw Error('D09 fleet fixture timeout');}
test('isolated preview Presence WS: public port-spine actual accepted samples at four original berths, no unauthorized source', {timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-d09-fleet-unprivileged-'));
 const token=randomBytes(32).toString('base64url'),principal=randomBytes(16).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
 const start={east:256,north:422,height:-6,yaw:0};
 await writeFile(join(dir,hash+'.json'),JSON.stringify({version:1,principal,expiresAt:Date.now()+3600000,revoked:false,checkpoint:{domain:'weiyang-hub',revision:7,foot:start}}));
 const env:Record<string,string>={PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:dir,PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_WAKE_FRONT_ON_START:'on',TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),TEST_FIREWORKS:'off'};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let service:Awaited<ReturnType<typeof startPresence>>|undefined,client:FormalPresenceClient|undefined,timer:ReturnType<typeof setInterval>|undefined;
 let fleet:D09FleetPacket|undefined,info:SelfJoinInfo|undefined,foot={...start};
 const motion:{east:number;north:number;height:number}[]=[],sourceEvents:string[]=[],denied:string[]=[];
 try{
  const probe=freePort();await new Promise<void>(r=>probe.listen(0,'127.0.0.1',r));const port=(probe.address() as AddressInfo).port;await new Promise<void>(r=>probe.close(()=>r()));
  process.env.PRESENCE_PORT=String(port);
  service=await startPresence(undefined,0,{secureGuestCookie:true,isolatedPreviewGuestCookie:true,createCablePolicy:context=>createGoalBMountedPolicy({...context,nativeD07Candidate:true,nativeD07ServiceCandidate:true,nativeD09ExpeditionCandidate:true,nativeD09FleetCandidate:true,nativeD09FleetSource:value=>sourceEvents.push(value?.ship??'retired')})});
  const origin='http://127.0.0.1:'+service.address().port,cookie='unwritten_v4_preview_guest_v1='+token;
  client=new FormalPresenceClient({name:'D09 fixture',origin,knownDomains:new Set(['weiyang-hub']),visibility:()=> 'visible',
   fetchImpl:async(input,opts)=>{const headers=new Headers(opts?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...opts,headers});},
   socketFactory:url=>new WebSocket(url,{headers:{cookie}}) as unknown as WebSocketLike,
   onSelfJoin:i=>info=i,onEvent:m=>{
    if(m.type==='world-domain-foot'&&m.domain==='weiyang-hub'&&m.foot&&typeof m.foot==='object'){const f=m.foot as {east:number;north:number;height:number};if([f.east,f.north,f.height].every(Number.isFinite))motion.push(f);}
    if(m.type==='world-domain-motion-status'&&m.certified===false)denied.push(String(m.reason??'unknown'));
    if(m.type==='event'&&m.kind==='d09-fleet-runtime'){const p=readD09FleetPacket(m.state);if(p)fleet=p;}
   }});
  client.connect();await until(()=>!!info&&!!fleet,30000);
  assert.equal(info?.worldDomain,'weiyang-hub');assert.equal(info?.worldRevision,7);
  timer=setInterval(()=>{client!.sample(true,foot.east,foot.north,foot.height,foot.yaw);client!.update(.1);},100);
  const accepted=()=>motion.at(-1);
  await until(()=>!!accepted(),10000);
  for(const target of [202,238,274,310]){
   const begin=foot.east,count=Math.ceil(Math.abs(target-begin)/.55);
   for(let i=1;i<=count;i++){
    foot={...foot,east:begin+(target-begin)*i/count};
    await until(()=>!!accepted()&&Math.abs(accepted()!.east-foot.east)<.015,3000);
   }
   assert(Math.abs(accepted()!.east-target)<.015);assert(fleet&&fleet.ship===null&&!fleet.pending&&!fleet.ready&&fleet.gate===null);
  }
  assert.deepEqual(sourceEvents,[]);assert.deepEqual(denied,[]);
  const last=accepted()!;
  console.log('D09_FLEET_PUBLIC_WS '+JSON.stringify({acceptedFootSamples:motion.length,last,sourceEvents,denied,scope:'secure preview cookie actual local Presence, unprivileged isolated fixture only'}));
 }finally{if(timer)clearInterval(timer);client?.close();await service?.close();for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;await rm(dir,{recursive:true,force:true});}
});
