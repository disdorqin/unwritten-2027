/** One actual local Node Presence + two actual FormalPresence clients.
 * Transport/authority transaction integration, isolated guest ledger.
 * Policy is a test-only anchor fixture, not a grant to production sky. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {startPresence} from '../../src/presence/start.js';
import type {WorldTransferPolicy} from '../../src/presence/world-domain-transfer-router.js';
import {FormalPresenceClient,type SelfJoinInfo,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {skyTransferEndpoints} from '../../src/shared/sky-city-transfer.js';
const town={east:220,north:180,height:12,yaw:0};
const sky={...skyTransferEndpoints.sky,yaw:0};
async function until<T>(f:()=>T|undefined,ms=5000):Promise<T>{
 const end=Date.now()+ms;while(Date.now()<end){const v=f();if(v!==undefined)return v;await delay(20);}throw Error('timed out waiting for real client/server state');
}
test('D-A01 two real clients WS/POLL: v1 world mapping, accepted commit, roster isolation, durable recovery and return',{timeout:45000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-d-a01-'));
 const env={PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_GUEST_LEDGER_DIR:dir,TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json')};
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 const calls:{source:string;target:string;foot:any;principal:string}[]=[];
 const policy:WorldTransferPolicy={accepts:(s,t)=>s==='town'&&t==='sky'||s==='sky'&&t==='town',async resolve(r,p){
  calls.push({source:r.sourceDomain,target:r.targetDomain,foot:r.acceptedPose,principal:p});
  const a=r.sourceDomain==='town'?town:sky;
  if(Math.hypot(r.acceptedPose.east-a.east,r.acceptedPose.north-a.north,r.acceptedPose.height-a.height)>.035)return {kind:'rejected',reason:'out-of-reach'};
  // Yield before committing, proving source pose isn't changed during the
  // in-flight transaction; actual server revision/CAS is not mocked.
  await delay(70);return {kind:'accepted',targetDomain:r.targetDomain,landing:r.targetDomain==='sky'?sky:town};
 }};
 let server:Awaited<ReturnType<typeof startPresence>>|undefined;
 const clients:FormalPresenceClient[]=[],sockets:WebSocket[]=[];
 try{
  server=await startPresence(undefined,0,{worldTransferPolicies:[policy]});
  const origin='http://127.0.0.1:'+server.address().port;
  function guest(name:string,pollOnly=false){
   let cookie='',info:SelfJoinInfo|undefined;const sent:Buffer[]=[],received:Record<string,unknown>[]=[];
   const client=new FormalPresenceClient({name,origin,knownDomains:new Set(['town','sky']),visibility:()=> 'visible',
    fetchImpl:async (input,init)=>{const headers=new Headers(init?.headers);if(cookie)headers.set('cookie',cookie);const r=await fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0]!;return r;},
    socketFactory:url=>{
     if(pollOnly)throw Error('force existing HTTPS polling fallback');
     const ws=new WebSocket(url,{headers:cookie?{cookie}:{}});sockets.push(ws);
     const raw=ws.send.bind(ws);ws.send=((data:any,...args:any[])=>{if(typeof data!=='string')sent.push(Buffer.from(data instanceof ArrayBuffer?new Uint8Array(data):data));return raw(data,...args as []);}) as typeof ws.send;
     return ws as unknown as WebSocketLike;
    },
    onSelfJoin:i=>{info=i;},onEvent:m=>received.push(m)
   });clients.push(client);client.connect();
   return {client,sent,received,get info(){return info;},get cookie(){return cookie;}};
  }
  const a=guest('D-A01甲'),b=guest('D-A01乙',true);
  await until(()=>a.info&&b.info?true:undefined);
  assert.equal(a.client.transportKind,'ws');assert.equal(b.client.transportKind,'poll');
  const sample=(g:typeof a,p:typeof town)=>{g.client.sample(true,p.east,p.north,p.height,p.yaw);g.client.update(.6);};
  sample(a,town);sample(b,town);
  await until(()=>a.client.remoteActors().some(r=>r.id===b.client.id)&&b.client.remoteActors().some(r=>r.id===a.client.id)?true:undefined);
  await delay(250);sample(a,{...town,east:town.east+2});const denied=await a.client.requestWorldDomainTransfer('sky');assert.equal(denied.kind,'rejected');assert.equal(a.client.currentDomain,'town');
  await delay(250);sample(a,town);
  const go=a.client.requestWorldDomainTransfer('sky');const count=a.sent.length;
  for(let i=0;i<3;i++){sample(a,{...town,east:town.east+5});await delay(10);}
  assert.equal(a.sent.length,count,'no source pose while authority is deciding');
  const arrived=await go;assert.equal(arrived.kind,'accepted');assert.equal(a.client.currentDomain,'sky');assert.equal(a.client.domainRevisionValue,1);
  assert.equal(a.client.remoteActors().length,0);
  await until(()=>b.client.remoteActors().length===0?true:undefined);
  await delay(250);sample(a,sky);const out=a.sent.at(-1)!;assert.equal(out.length,12);assert.equal(out.readUInt16LE(2),Math.round((sky.east+320)/1.25*100));assert.equal(out.readUInt16LE(4),Math.round((sky.north+270)*100));assert.equal(out.readUInt16LE(6),Math.round((sky.height-750)*100));
  const n=a.sent.length;sample(a,{...sky,east:-900});assert.equal(a.sent.length,n,'out-of-frame is rejected, not clamped');
  await delay(250);sample(a,sky);sample(b,town);assert.equal((await b.client.requestWorldDomainTransfer('sky')).kind,'accepted');
  sample(b,sky);sample(a,sky);
  await until(()=>a.client.remoteActors().some(r=>r.id===b.client.id)&&b.client.remoteActors().some(r=>r.id===a.client.id)?true:undefined);
  for(const r of [a.client.remoteActors()[0]!,b.client.remoteActors()[0]!])assert(Math.hypot(r.east-sky.east,r.north-sky.north,r.height-sky.height)<.035,JSON.stringify(r));
  const originalCookie=a.cookie,originalId=a.client.id;let priorJoin=a.info;
  // Real reconnect uses the same credential and server-owned checkpoint.
  a.client.recoverAuthority();await until(()=>(a.client.currentStatus==='polling'||a.client.currentStatus==='connected')&&a.info!==priorJoin&&a.info?.worldRevision===1?true:undefined);
  assert.equal(a.cookie,originalCookie);assert.equal(a.client.currentDomain,'sky');assert.equal(a.client.domainRevisionValue,1);assert.deepEqual(a.info?.restoredWorldFoot,sky);
  assert.deepEqual(a.client.restoredWorldFoot,sky,'reconnect still exposes the active checkpoint');
  sample(a,sky);assert.equal((await a.client.requestWorldDomainTransfer('town')).kind,'accepted');
  assert.equal(a.client.restoredWorldFoot,undefined,'the accepted crossing must retire the old join checkpoint');
  assert.equal(a.client.domainRevisionValue,2);assert.equal(a.client.currentDomain,'town');
  sample(b,sky);assert.equal((await b.client.requestWorldDomainTransfer('town')).kind,'accepted');
  sample(a,town);sample(b,town);await until(()=>a.client.remoteActors().length===1&&b.client.remoteActors().length===1?true:undefined);
  assert.equal(calls.length,5);assert.equal(new Set(calls.map(c=>c.principal)).size,2);
  assert.equal(calls.filter(c=>c.source==='sky').length,2);
  console.log('D_A01_REAL_NETWORK '+JSON.stringify({server:'startPresence',visitors:2,transports:['ws','poll'],calls:calls.length,worldWireBytes:12,sky,sourceFrozen:true,outOfFrameDenied:true,reconnect:true,restoredRevision:1,returnRevision:2,oldId:originalId,rosterIsolation:true,fixturePolicy:true,liveProduction:false}));
 }finally{for(const c of clients)c.close();for(const s of sockets)s.terminate();await server?.close();for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}await rm(dir,{recursive:true,force:true});}
});
