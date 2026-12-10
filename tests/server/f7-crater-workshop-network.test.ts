/** Real Node/WS/POLL, native west geometry, original durable bag.
 * Seeded operator checkpoint is a fixture, NOT an ordinary gameplay receipt. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import type {IncomingMessage} from 'node:http';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {FormalPresenceClient,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
test('native west workshop: real WS and POLL accept exact view, commit once and reload durable machine',{timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'f7-native-workshop-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false}),inventory=createUndergroundInventoryStore(dir);
 let host:Awaited<ReturnType<typeof createMountedPresenceCablePolicy>>|undefined,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined,ws:WebSocket|undefined;
 try{
  const dawnEpoch=Date.now()-1000;
  host=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(),now:Date.now,dawnEpoch,candidateRearConnector:true});
  const mount=host.craterWorkshop;assert(mount);assert.equal(mount.sites.length,5);
  const s=mount.sites.find(x=>x.id==='turnout')!,foot={...s.foot,yaw:Math.atan2(s.target.east-s.foot.east,s.target.north-s.foot.north)};
  assert(mount.supports(foot));const pitch=Math.atan2(s.target.height-foot.height-1.6,Math.hypot(s.target.east-foot.east,s.target.north-foot.north));
  const d=defaultPresenceWorldDomains.find(x=>x.id==='west')!,local=worldFootToPresenceLocal(d,foot);assert(local);
  const wire=(sequence:number)=>{const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),Math.round(foot.yaw*65536/(2*Math.PI))&65535,sequence].forEach((v,i)=>b.writeUInt16LE(v,i*2));return b;};
  server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:ledger,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{domainId:'west',path:'/presence-west'}],clientLedGuestMotion:true,mountedGuestMotion:host.mountedGuestMotion,craterWorkshop:{...mount,inventory,dawnEpoch}});
  const origin='http://127.0.0.1:'+server.address().port;
  const post=(path:string,cookie?:string,body:unknown={},session?:string)=>fetch(origin+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
  const issued=await post('/presence/guest');assert.equal(issued.status,204);
  const cookie=issued.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'west',revision:1,foot}));ledger.release(binding.principal,owner);
  const view=(id:string,sequence:number)=>({type:'event',kind:'crater-workshop-view',requestId:id,domainRevision:1,sequence,heading:foot.yaw,pitch});
  const action=(id:string,revision:string)=>({type:'event',kind:'crater-workshop-action',requestId:id,domainRevision:1,revision});
  ws=new WebSocket(origin.replace('http:','ws:')+'/presence',{headers:{cookie}});const frames:any[]=[];
  ws.on('message',(b,bin)=>{if(!bin)frames.push(JSON.parse(b.toString()));});await once(ws,'open');
  const wait=async(fn:()=>any)=>{for(let i=0;i<200;i++){const v=fn();if(v)return v;await delay(10);}throw Error('no receipt '+JSON.stringify(frames.slice(-4)));};
  ws.send(JSON.stringify({type:'join',name:'F7-workshop'}));await wait(()=>frames.find(f=>f.self));
  ws.send(wire(1));await wait(()=>frames.find(f=>f.type==='world-domain-foot'));
  ws.send(JSON.stringify(view('ws-view',1)));const prepared=await wait(()=>frames.find(f=>f.type==='crater-workshop-view'&&f.requestId==='ws-view'));assert.equal(prepared.station,'turnout');
  ws.send(JSON.stringify(action('ws-view',prepared.revision)));const receipt=await wait(()=>frames.find(f=>f.type==='crater-workshop-receipt'&&f.requestId==='ws-view'));assert(receipt.accepted);assert.notEqual(receipt.revision,receipt.beforeRevision);
  assert.equal(inventory.craterStock(binding.principal)?.revision,1);
  const display=await wait(()=>frames.find(f=>f.type==='crater-workshop-display'&&f.state?.revision===1&&f.state.workshop.track.thrown));
  assert.deepEqual(display.state.pack,{cores:{stardust:0,scrap:0,rubble:0},held:null,canEquip:[]});
  assert.equal('requestId' in display,false);assert.equal('principal' in display.state,false);
  ws.send(JSON.stringify(action('ws-view',prepared.revision)));await wait(()=>frames.filter(f=>f.type==='crater-workshop-receipt'&&f.requestId==='ws-view').length===2);assert.equal(inventory.craterStock(binding.principal)?.revision,1);
  ws.close();await once(ws,'close');await delay(100);
  const joined=await (await post('/presence/poll/join',cookie,{name:'F7-workshop-reconnect'})).json() as any;assert(joined.session);
  const decode=(d:any)=>d.messages.filter((m:any)=>m.t==='text').map((m:any)=>JSON.parse(m.d));
  const poll=async(body:unknown)=>decode(await (await post('/presence/poll',cookie,body,joined.session)).json());
  const rows=await poll({state:wire(2).toString('base64'),events:[{t:'text',d:JSON.stringify(view('poll-view',2))}]});
  const pv=rows.find((f:any)=>f.type==='crater-workshop-view'&&f.requestId==='poll-view');assert(pv,JSON.stringify(rows));assert.equal(pv.station,'turnout');
  assert.notEqual(pv.revision,prepared.revision);
  const result=await poll({events:[{t:'text',d:JSON.stringify(action('poll-view',pv.revision))}]});assert(result.some((f:any)=>f.type==='crater-workshop-receipt'&&f.accepted),JSON.stringify(result));
  assert.equal(inventory.craterStock(binding.principal)?.revision,2);
  const disk=createUndergroundInventoryStore(dir);assert.equal(disk.craterStock(binding.principal)?.revision,2);assert.equal(disk.craterMachines(0,Date.now())?.thrown,false);
  await post('/presence/poll/leave',cookie,{},joined.session);
  // Reuse the same mounted native geometry and same guest with the actual
  // ordinary production client, not merely hand-written protocol frames.
  for(const pollOnly of [false,true]){
   const events:Record<string,unknown>[]=[];let joined=false;const sockets:WebSocket[]=[];
   const client=new FormalPresenceClient({name:'F7-formal-workshop',origin,knownDomains:new Set(['town','west']),visibility:()=> 'visible',
    fetchImpl:async(input,init)=>{const headers=new Headers(init?.headers);headers.set('cookie',cookie);return fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers});},
    socketFactory:url=>{if(pollOnly)throw Error('force existing poll');const socket=new WebSocket(url,{headers:{cookie}});sockets.push(socket);return socket as unknown as WebSocketLike;},
    onSelfJoin:()=>{joined=true;},onEvent:m=>events.push(m)});
   try{
    client.connect();await wait(()=>joined);assert.equal(client.transportKind,pollOnly?'poll':'ws');
    client.sample(true,foot.east,foot.north,foot.height,foot.yaw,true);
    assert(client.craterWorkshopAvailable);
    assert(client.requestCraterWorkshop({kind:'operate',station:'turnout'},pitch));
    const end=Date.now()+3500;while(!events.some(e=>e.type==='crater-workshop-receipt')&&Date.now()<end){client.sample(true,foot.east,foot.north,foot.height,foot.yaw,true);client.update(.1);await delay(35);}
    const receipt=events.find(e=>e.type==='crater-workshop-receipt');assert(receipt?.accepted,JSON.stringify(events.slice(-5)));
    const expected=pollOnly?4:3;
    assert.equal(inventory.craterStock(binding.principal)?.revision,expected);
    const until=Date.now()+3000;
    while(client.craterWorkshopDisplay?.revision!==expected&&Date.now()<until){client.update(.1);await delay(35);}
    const display=client.craterWorkshopDisplay;assert.equal(display?.revision,expected);assert.equal(display?.workshop.track.thrown,!pollOnly);
    assert.deepEqual(display?.pack.canEquip,[]);
   }finally{client.close();for(const socket of sockets)socket.terminate();await delay(180);}
  }
  console.log('Native west turnout: actual FormalPresence WS/POLL and direct duplicate receipt verification, four durable commits, fixture saved foot, not ordinary walk');
 }finally{ws?.terminate();await server?.close();ledger.close();host?.dispose();await rm(dir,{recursive:true,force:true});}
});
