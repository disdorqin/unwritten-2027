/** Production `space-mission-depart` wire: the server forwards exactly one
 * authenticated request per guest, only from its certified foot, and never
 * while a mission already owns that guest's motion. */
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
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import type {MountedSpaceMissionRuntime} from '../../src/presence/mounted-space-mission';

const domain='weiyang-hub',foot={east:274,north:444,height:-6,yaw:0};

test('space-mission-depart reaches the authority once per guest and never while flying',{timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-x01-depart-wire-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 const calls:{principal:string;domainId:string;domainRevision:number;foot:{east:number;north:number;height:number}}[]=[];
 const flying=new Set<string>();
 let accept=true,time=1000;
 const runtime:MountedSpaceMissionRuntime={
  blocksMotion:c=>flying.has(c.principalId),
  action:()=>false,tick:()=>false,disconnect:()=>{},
  snapshot:c=>flying.has(c.principalId)?{domainId:c.domainId,domainRevision:c.domainRevision}:undefined,
 };
 const server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>time,worldDomains:defaultPresenceWorldDomains,
  defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-space',domainId:domain}],anonymousGuest:ledger,
  clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:foot,supportsStep:()=>true},mountedSpaceMission:runtime,
  mountedSpaceDepart:(principal,context)=>{
   calls.push({principal,...context});
   if(!accept)return false;
   flying.add(principal);return true;
  },connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path:string,cookie?:string,body:unknown={})=>fetch(base+path,{method:'POST',
  headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 let ws:WebSocket|undefined;
 try{
  const r=await post('/presence/guest');assert.equal(r.status,204);
  const cookie=r.headers.get('set-cookie')!.split(';')[0]!,owner={};
  const bound=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert.ok(ledger.commit(bound.principal,owner,bound.checkpoint,{domain,revision:1,foot}));
  ledger.release(bound.principal,owner);
  const frames:any[]=[];
  ws=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});
  ws.on('message',(raw,bin)=>{if(!bin)frames.push(JSON.parse(raw.toString()));});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'X01-depart'}));
  const wait=async(f:()=>boolean)=>{for(let i=0;i<200;i++){if(f())return;await delay(10);}throw Error('wait timeout');};
  await wait(()=>frames[0]?.self===true&&frames[0]?.spaceMissionSupported===true);
  // A departure is position-dependent: the server only forwards it from a
  // certified foot, so the guest sends its real 12-byte pose first.
  {
   const local=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domain)!,foot)!;
   const buf=Buffer.alloc(12);
   [0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,1].forEach((v,i)=>buf.writeUInt16LE(((v%65536)+65536)%65536,i*2));
   ws.send(buf);
  }
  await delay(120);
  await delay(60);
  // Refused by the authority: forwarded, nothing published, not flying.
  accept=false;
  ws.send(JSON.stringify({type:'event',kind:'space-mission-depart',domainRevision:1}));
  await wait(()=>calls.length===1);
  await wait(()=>frames.some(f=>f.type==='space-mission-departure-result'&&f.accepted===false&&f.reason==='console-or-orbital-prerequisite'));
  assert.equal(calls[0]!.principal,bound.principal);
  assert.equal(calls[0]!.domainId,domain);
  assert.equal(calls[0]!.domainRevision,1);
  // The authority receives the guest's certified foot, never a client value.
  // The authority receives the guest's certified foot, decoded by the server,
  // never a number the client put in the departure message.
  const expected=foot;
  assert.ok(Math.abs(calls[0]!.foot.east-expected.east)<.02&&Math.abs(calls[0]!.foot.north-expected.north)<.02&&Math.abs(calls[0]!.foot.height-expected.height)<.02,JSON.stringify({got:calls[0]!.foot,expected}));
  await delay(80);
  assert.equal(flying.has(bound.principal),false);
  // Accepted: the same request now admits, and the guest is locked to it.
  accept=true;
  ws.send(JSON.stringify({type:'event',kind:'space-mission-depart',domainRevision:1}));
  await wait(()=>calls.length===2);
  await wait(()=>flying.has(bound.principal));
  // A further request while the mission owns motion is refused before the port.
  ws.send(JSON.stringify({type:'event',kind:'space-mission-depart',domainRevision:1}));
  await delay(80);
  assert.equal(calls.length,2,'server must not forward a departure while the mission owns motion');
  assert.ok(frames.some(f=>f.type==='space-mission-departure-result'&&f.accepted===false&&f.reason==='mission-active'));
  console.log('X01_DEPART_WIRE '+JSON.stringify({forwards:calls.length,footVerified:true,refusedWhileFlying:true,rejectionReported:true}));
 }finally{
  ws?.close();
  await server.close();
  await rm(dir,{recursive:true,force:true});
 }
});
