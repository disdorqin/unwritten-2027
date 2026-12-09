/** Real Node WS + original transfer transaction, with explicitly isolated
 * identity/geometry and a delayed resolver. Not a playable world receipt. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import type {AnonymousGuestLedger,GuestCheckpoint} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
const source={east:-120,north:185,height:-24.22,yaw:0},landing={east:-119,north:189,height:-91.2,yaw:0},id='2'.repeat(32);
async function until<T>(f:()=>T|undefined){const end=performance.now()+3000;while(performance.now()<end){const v=f();if(v!==undefined)return v;await delay(10)}throw Error('transfer race wait timeout')}
test('late protected journey veto rolls back staged destination and leaves the accepted source revision intact',{timeout:10000},async()=>{
 let owner:object|undefined,checkpoint:GuestCheckpoint={domain:'west',revision:1,foot:source};
 let locked=false,delayed=true,commits=0,rollbacks=0,calls=0,release:(()=>void)|undefined;
 const ledger={
  bind(_req:unknown,p:object){if(owner)return;owner=p;return {principal:id,checkpoint:structuredClone(checkpoint),expiresAt:Date.now()+60000}},
  principal(principal:string,p:object){return principal===id&&owner===p?id:undefined},
  commit(principal:string,p:object,expected:GuestCheckpoint,next:GuestCheckpoint){
   if(principal!==id||owner!==p||JSON.stringify(checkpoint)!==JSON.stringify(expected))return false;
   checkpoint=structuredClone(next);commits++;return true;
  },
  release(_id:string,p:object){if(owner===p)owner=undefined},close(){owner=undefined},
 } as unknown as AnonymousGuestLedger;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:ledger,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
  worldDomainEndpoints:[{domainId:'west',path:'/presence-west'},{domainId:'underground/mine',path:'/presence-mine'}],
  clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:source,supportsStep:()=>true,supportsAirStep:()=>false},
  undergroundRuntime:{snapshot:()=>({}),action:()=>false,blocksMotion:()=>locked,allowsTransfer:()=>!locked},
  resolveWorldDomainTransfer:async r=>{calls++;assert.equal(r.sourceDomain,'west');assert.equal(r.sourceRevision,1);if(delayed)await new Promise<void>(ok=>release=ok);return {kind:'accepted',targetDomain:r.targetDomain,landing,rollback:()=>{rollbacks++}}},
  connectionLog(){}});
 const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/presence');
 const replies=new Map<string,any>();let joined=false,accepted=0;
 ws.on('message',(b,binary)=>{if(binary)return;const m=JSON.parse(b.toString());if(m.type==='join'&&m.self)joined=m.worldDomain==='west'&&m.worldRevision===1;if(m.type==='world-domain-foot')accepted++;if(m.type==='world-domain-transfer-result')replies.set(m.requestId,m)});
 const send=(requestId:string)=>ws.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain:'underground/mine'}));
 const result=(requestId:string)=>until(()=>replies.get(requestId));
 try{
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'domain-race'}));await until(()=>joined?true:undefined);
  const b=Buffer.alloc(12);[0,12000,18500,3978,0,1].forEach((x,i)=>b.writeUInt16LE(x,i*2));ws.send(b);await until(()=>accepted?true:undefined);
  send('transfer-racing');await until(()=>release);locked=true;release!();
  assert.equal((await result('transfer-racing')).reason,'conflict');assert.equal(rollbacks,1);assert.equal(commits,0);assert.equal(checkpoint.domain,'west');assert.equal(checkpoint.revision,1);
  locked=false;delayed=false;send('transfer-legitimate');const ok=await result('transfer-legitimate');
  assert.equal(ok.kind,'accepted');assert.equal(ok.revision,2);assert.equal(checkpoint.domain,'underground/mine');assert.equal(checkpoint.revision,2);assert.deepEqual(checkpoint.foot,landing);assert.equal(commits,1);assert.equal(rollbacks,1);assert.equal(calls,2);
 }finally{release?.();ws.terminate();await server.close();}
});
