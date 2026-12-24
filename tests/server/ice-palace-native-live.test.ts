/** Isolated admitted test checkpoint at the original west entrance. Every
 * subsequent step and original material mutation uses actual mounted server
 * geometry, native FormalPresence wire and durable per-guest ledger.
 * Not a fresh player completion from town spawning point. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createServer as freePort,type AddressInfo} from 'node:net';
import {startPresence} from '../../src/presence/start';
import {createGoalBMountedPolicy} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy';
import {FormalPresenceClient,type WebSocketLike,type SelfJoinInfo} from '../../src/client/engine/network/formal-presence';
import {icePalaceRiteWorldFoot} from '../../src/shared/ice-palace-rites';
import {retryablePollEvents} from '../../tools/voxel-tavern/town-blockout/town-presence-poll';
import {createIcePalaceRiteBridge} from '../../src/client/engine/network/ice-palace-rite-bridge';
async function until(f:()=>boolean,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(40);}throw Error('ice live fixture timeout');}

test('native ice rite bridge rejects malformed, duplicate, stale and replayed mutations',()=>{
 let now=0,n=0;const b=createIcePalaceRiteBridge(()=>now,()=>String(++n)),sent:string[]=[];
 const state={type:'ice-palace-rite',state:{frozen:true,leverAvailable:true,harvestAvailable:true,solsticeRite:'closed'}};
 b.join(true);assert(!b.request('harvest',()=>true));assert(!b.receive({...state,state:{...state.state,harvestAvailable:'true'}}));
 assert(b.receive(state));assert(b.request('harvest',m=>(sent.push(m),true)));assert(!b.request('harvest',()=>true));
 assert(!b.receive({type:'ice-palace-rite-result',requestId:'other',accepted:true}));
 assert(b.receive({type:'ice-palace-rite-result',requestId:'1',accepted:true}));assert.equal(b.read()?.result?.accepted,true);
 assert.deepEqual(retryablePollEvents(sent),[]);
 assert(b.request('lever',()=>true));now=6500;assert.equal(b.read()?.busy,false);assert(!b.receive({type:'ice-palace-rite-result',requestId:'2',accepted:true}));
 b.changeDomain();assert(!b.read());assert(!b.request('harvest',()=>true));b.join(false);assert(!b.receive(state));
});

test('real mounted native rite: ordinary west approach moves one guest to original crystal; two shards persisted and repeat exhausted',{timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-ice-rite-live-'));
 const token=randomBytes(32).toString('base64url'),principal=randomBytes(16).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
 const start={east:461,north:72,height:12.12,yaw:Math.PI/2};
 await writeFile(join(dir,hash+'.json'),JSON.stringify({version:1,principal,expiresAt:Date.now()+3600000,revoked:false,checkpoint:{domain:'town',revision:7,foot:start}}));
 const env:Record<string,string>={PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:dir,PRESENCE_SECURE_GUEST_COOKIE:'off',PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_WAKE_FRONT_ON_START:'on',TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),TEST_FIREWORKS:'off'};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let service:Awaited<ReturnType<typeof startPresence>>|undefined,client:FormalPresenceClient|undefined,timer:ReturnType<typeof setInterval>|undefined;
 let info:SelfJoinInfo|undefined,foot={...start};const motion:{east:number;north:number;height:number}[]=[];
 try{
  const probe=freePort();await new Promise<void>(r=>probe.listen(0,'127.0.0.1',r));const port=(probe.address() as AddressInfo).port;await new Promise<void>(r=>probe.close(()=>r()));
  process.env.PRESENCE_PORT=String(port);service=await startPresence(undefined,0,{createCablePolicy:context=>createGoalBMountedPolicy({...context,candidateOriginalTour:true})});
  const origin='http://127.0.0.1:'+service.address().port,cookie='unwritten_guest_v1='+token;
  client=new FormalPresenceClient({name:'Ice isolated west approach',origin,knownDomains:new Set(['town']),visibility:()=> 'visible',
   fetchImpl:async(input,opts)=>{const headers=new Headers(opts?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...opts,headers});},
   socketFactory:url=>new WebSocket(url,{headers:{cookie}}) as unknown as WebSocketLike,
   onSelfJoin:i=>{info=i;},onEvent:m=>{if(m.type==='world-domain-foot'&&m.domain==='town')motion.push(m.foot as typeof start);},
  });
  client.connect();await until(()=>!!info,30000);assert.equal(info?.worldDomain,'town');assert.equal(info?.worldRevision,7);assert.equal(client.transportKind,'ws');
  timer=setInterval(()=>{client!.sample(true,foot.east,foot.north,foot.height,foot.yaw);client!.update(.1);},100);
  await delay(450);assert(!client.requestIcePalaceRite('harvest'),'far guest cannot harvest');
  async function walk(east:number,north:number,yaw:number){
   const from={...foot};const count=Math.ceil(Math.hypot(east-from.east,north-from.north)/.20);
   for(let i=1;i<=count;i++){foot={east:from.east+(east-from.east)*i/count,north:from.north+(north-from.north)*i/count,height:12.12,yaw};await delay(115);}
   await delay(280);
   await until(()=>motion.some(p=>Math.hypot(p.east-east,p.north-north)<.03));
  }
  const harvest=icePalaceRiteWorldFoot('harvest');
  await walk(harvest.east,72,Math.PI/2);await walk(harvest.east,harvest.north,0);
  await until(()=>client!.icePalaceRiteView?.state.harvestAvailable===true);
  assert(client.requestIcePalaceRite('harvest'));await until(()=>client!.icePalaceRiteView?.result?.rite==='harvest'&&client!.icePalaceRiteView?.result?.accepted===true);
  await until(()=>client!.icePalaceRiteView?.state.harvestAvailable===false);
  assert(!client.requestIcePalaceRite('harvest'),'native repeat withheld by durable depleted state');
  const inventory=JSON.parse(await readFile(join(dir,'underground-inventory-v1.json'),'utf8'));
  assert.equal(inventory.players[principal].fragments['ice-crystal-shard'],2);
  assert.equal(Object.keys(inventory.players).length,1);
  const checkpoint=JSON.parse(await readFile(join(dir,hash+'.json'),'utf8')).checkpoint;
  assert.equal(checkpoint.domain,'town');assert.equal(checkpoint.revision,7);
  assert(Math.hypot(checkpoint.foot.east-harvest.east,checkpoint.foot.north-harvest.north)<.03,'durable accepted column foot');
  console.log('ICE_NATIVE_REAL_WS '+JSON.stringify({samples:motion.length,foot:checkpoint.foot,iceCrystalShards:2,repeatUnavailable:true,scope:'isolated test guest starts at actual west entrance; real mounted WS steps; no generated inventory'}));
 } finally {if(timer)clearInterval(timer);client?.close();await service?.close();Object.entries(old).forEach(([k,v])=>{if(v===undefined)delete process.env[k];else process.env[k]=v;});await rm(dir,{recursive:true,force:true});}
});
