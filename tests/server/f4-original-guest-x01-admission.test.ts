import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {createX01SpaceMissionHost} from '../../tools/voxel-tavern/town-blockout/x01-space-mission-host';
/** Real guest admission over HTTP/POLL. No seeded flight, fake ship, callback
 * granting hull clearance, replacement actor, or departure fixture. */
test('ordinary town join and normal flight input without accepted departure never produce an X01 mission',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'f4-real-guest-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:ledger,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path:string,body:unknown={},cookie='',session='')=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
 try{
  const guest=await post('/presence/guest');assert.equal(guest.status,204);
  const cookie=guest.headers.get('set-cookie')!.split(';')[0]!,owner={},bound=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert.ok(bound);ledger.release(bound.principal,owner);
  const entered=await post('/presence/poll/join',{name:'ordinary'},cookie);assert.equal(entered.status,200);
  const {session}=await entered.json() as {session:string};assert.ok(session);
  const read=async(body:unknown)=>{const r=await post('/presence/poll',body,cookie,session);assert.equal(r.status,200);
   return ((await r.json()) as {messages:{t:string;d:string}[]}).messages.filter(m=>m.t==='text').map(m=>JSON.parse(m.d));};
  const first=await read({}),start=ledger.checkpointForPrincipal(bound.principal);
  assert.ok(start);assert.equal(start.domain,'town');assert.equal(first.some(m=>m.spaceMissionActive===true),false);
  const control={type:'event',kind:'space-mission-action',domainRevision:start.revision,intent:{action:'release',missionId:'x01',sequence:1}};
  const seen=[...await read({events:[{t:'text',d:JSON.stringify(control)}]}),...await read({})];
  assert.equal(seen.some(m=>m.kind==='space-mission-runtime'||m.spaceMissionActive===true),false);
  assert.deepEqual(ledger.checkpointForPrincipal(bound.principal),start);
 }finally{await server.close();await rm(dir,{recursive:true,force:true});}
});

test('mounted X01 sends the read-only console approach after guest join for shared UI offers',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'f4-x01-console-offer-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 const x01=createX01SpaceMissionHost({dir:join(dir,'x01')}),anchor={east:254,north:209.1,height:0};
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:ledger,worldDomains:defaultPresenceWorldDomains,
  defaultWorldDomain:'town',mountedSpaceMission:x01.mountedSpaceMission,spaceMissionConsoleAnchor:()=>anchor,connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path:string,body:unknown={},cookie='',session='')=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
 try{
  const guest=await post('/presence/guest');assert.equal(guest.status,204);const cookie=guest.headers.get('set-cookie')!.split(';')[0]!;
  const joined=await post('/presence/poll/join',{name:'console-offer'},cookie);assert.equal(joined.status,200);
  const start=await joined.json() as {session:string;messages:{t:string;d:string}[]};
  const poll=await post('/presence/poll',{},cookie,start.session);assert.equal(poll.status,200);
  const messages=[...start.messages,...(await poll.json() as {messages:{t:string;d:string}[]}).messages].filter(m=>m.t==='text').map(m=>JSON.parse(m.d));
  const welcome=messages.find(m=>m.type==='join'&&m.self===true);assert(welcome);
  assert.equal(welcome.spaceMissionSupported,true);assert.deepEqual(welcome.spaceMissionConsoleAnchor,anchor);
  assert.equal(x01.read('not-admitted'),undefined,'affordance metadata creates no departure or mission');
 }finally{await server.close();x01.dispose();await rm(dir,{recursive:true,force:true});}
});
