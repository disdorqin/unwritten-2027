/** Real localhost socket and Node request queue; isolated in-memory
 * checkpoint and policy fixtures, not a production boarding certificate. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import type {AnonymousGuestLedger,GuestCheckpoint} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
const start={east:223,north:180,height:12,yaw:0},id='1'.repeat(32);
async function until<T>(f:()=>T|undefined){const deadline=performance.now()+3000;while(performance.now()<deadline){const r=f();if(r!==undefined)return r;await delay(10)}throw Error('cable race wait timeout')}
test('cable authority refuses pre-existing and concurrent protected owners without changing the original legal board/exit path',{timeout:10000},async()=>{
 let owner:object|undefined,checkpoint:GuestCheckpoint={domain:'town',revision:0,foot:start};
 let locked=false,calls=0,commits=0,wait=false,release:(()=>void)|undefined;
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
  worldDomainEndpoints:[{domainId:'mountain',path:'/presence-mountain'}],
  clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:start,supportsStep:()=>true,supportsAirStep:()=>false},
  undergroundRuntime:{snapshot:()=>({}),action:()=>false,blocksMotion:()=>locked,allowsTransfer:()=>!locked},
  resolveCableRidePose:()=>start,
  resolveCableRideRequest:async r=>{calls++;if(wait){await new Promise<void>(ok=>release=ok);}return r.action==='board'?{kind:'accepted',rideEpochMs:1}:{kind:'accepted',landing:start}},
  connectionLog(){}});
 const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/presence');
 const replies=new Map<string,any>();let joined=false,seq=0,foot=0;
 ws.on('message',(b,binary)=>{if(binary)return;const m=JSON.parse(b.toString());if(m.type==='join'&&m.self)joined=true;if(m.type==='world-domain-foot')foot++;if(m.type==='cable-ride-result')replies.set(m.requestId,m)});
 const send=(requestId:string,action:'board'|'exit'='board')=>ws.send(JSON.stringify({type:'event',kind:'cable-ride-request',requestId,action,line:1,cabin:0}));
 const pose=()=>{const b=Buffer.alloc(12);[0,22300,18000,1200,0,++seq].forEach((x,i)=>b.writeUInt16LE(x,i*2));ws.send(b)};
 const result=(requestId:string)=>until(()=>replies.get(requestId));
 try{
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'owner-race'}));await until(()=>joined?true:undefined);
  pose();await until(()=>foot?true:undefined);
  locked=true;send('board-locked');assert.equal((await result('board-locked')).reason,'protected-transport');assert.equal(calls,0);assert.equal(commits,0);
  locked=false;wait=true;send('board-concurrent');await until(()=>release);
  locked=true;release!();assert.equal((await result('board-concurrent')).reason,'protected-transport');assert.equal(calls,1);assert.equal(commits,0);
  locked=false;wait=false;send('board-legitimate');assert.equal((await result('board-legitimate')).kind,'accepted');assert(checkpoint.ride);assert.equal(commits,1);
  send('exit-legitimate','exit');assert.equal((await result('exit-legitimate')).kind,'accepted');assert.equal(checkpoint.ride,undefined);assert.equal(commits,2);
 }finally{release?.();ws.terminate();await server.close();}
});
