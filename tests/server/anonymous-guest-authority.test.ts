import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {startPresence} from '../../src/presence/start.js';
import {RECORD_BYTES} from '../../src/presence/protocol.js';
import type {WorldTransferPolicy} from '../../src/presence/world-domain-transfer-router.js';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function wait<T>(f:()=>T|undefined){for(let i=0;i<200;i++){const v=f();if(v!==undefined)return v;await delay(15);}throw Error('frame timeout');}
test('real startPresence: anonymous credential, WS/POLL isolation, committed transfer and restart recovery (fixture policy)',{timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'unwritten-guest-test-'));
 const env={PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_GUEST_LEDGER_DIR:dir,TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json')};
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let principal:string|undefined,calls=0;
 // Deliberately isolated fixture: not a production movement/quest grant.
 const policy:WorldTransferPolicy={accepts:(s,t)=>s==='town'&&t==='alien-red-landing'||s==='alien-red-landing'&&t==='town',resolve:(r,p)=>{
  calls++;if(principal)assert.equal(p,principal);principal=p;
  if(Math.hypot(r.acceptedPose.east-12,r.acceptedPose.north-12)>.1)return {kind:'rejected',reason:'out-of-reach'};
  return {kind:'accepted',targetDomain:r.targetDomain,landing:{east:12,north:12,height:0,yaw:0}};
 }};
 let server:Awaited<ReturnType<typeof startPresence>>|undefined;
 const sockets:WebSocket[]=[];
 const start=()=>startPresence(undefined,0,{worldTransferPolicies:[policy]});
 function base(){return 'http://127.0.0.1:'+server!.address().port;}
 async function post(path:string,cookie?:string,body:unknown={},session?:string){
  return fetch(base()+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
 }
 async function connect(cookie?:string,name='same-name',resumeToken?:string){
  const socket=new WebSocket(base().replace('http:','ws:')+'/presence',{headers:cookie?{cookie}:{}});
  sockets.push(socket);const frames:any[]=[];socket.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});
  await once(socket,'open');socket.send(JSON.stringify({type:'join',name,resumeToken,principalId:'client-spoof'}));return {socket,frames};
 }
 function pose(){const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(1200,2);b.writeUInt16LE(1200,4);b.writeUInt16LE(1,10);return b;}
 const transfer=(targetDomain:string,requestId:string)=>({type:'event',kind:'world-domain-transfer',requestId,targetDomain,principalId:'forged',landing:{east:999,north:999,height:999}});
 try{
  server=await start();
  const denied=await connect();await once(denied.socket,'close');assert.equal(denied.frames.some(f=>f.self),false);
  const issuance=await post('/presence/guest');assert.equal(issuance.status,204);
  const header=issuance.headers.get('set-cookie')!;assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Strict/);const cookie=header.split(';')[0]!;
  const a=await connect(cookie);const hello=await wait(()=>a.frames.find(f=>f.self));assert.equal(hello.persistentGuest,true);
  const duplicate=await connect(cookie);await once(duplicate.socket,'close');assert.equal(duplicate.frames.some(f=>f.self),false);
  assert.equal((await post('/presence/guest/revoke',cookie)).status,409);
  a.socket.send(pose());a.socket.send(JSON.stringify(transfer('alien-red-landing','guest-transfer-0001')));
  const accepted=await wait(()=>a.frames.find(f=>f.requestId==='guest-transfer-0001'));assert.equal(accepted.kind,'accepted');assert.equal(accepted.revision,1);
  assert.match(principal!,/^[a-f0-9]{32}$/);assert.equal(calls,1);
  const stolen=await connect(undefined,'same-name',hello.worldResumeToken);await once(stolen.socket,'close');assert.equal(stolen.frames.some(f=>f.self),false);
  a.socket.terminate();await once(a.socket,'close');await delay(80);await server.close();server=undefined;
  server=await start();
  const poll=await post('/presence/poll/join',cookie,{name:'renamed'});assert.equal(poll.status,200);
  const joined:any=await poll.json();const self=joined.messages.map((m:any)=>JSON.parse(m.d)).find((f:any)=>f.self);
  assert.equal(self.worldDomain,'alien-red-landing');assert.equal(self.worldRevision,1);assert.deepEqual(self.restoredWorldFoot,{east:12,north:12,height:0,yaw:0});
  assert.equal((await post('/presence/poll',undefined,{},joined.session)).status,401);
  const reply=await post('/presence/poll',cookie,{state:pose().toString('base64'),events:[{t:'text',d:JSON.stringify(transfer('town','guest-transfer-0002'))}]},joined.session);
  assert.equal(reply.status,200);const data:any=await reply.json();let result=data.messages.filter((m:any)=>m.t==='text').map((m:any)=>JSON.parse(m.d)).find((f:any)=>f.requestId==='guest-transfer-0002');
  if(!result){await delay(50);const next:any=await (await post('/presence/poll',cookie,{},joined.session)).json();result=next.messages.filter((m:any)=>m.t==='text').map((m:any)=>JSON.parse(m.d)).find((f:any)=>f.requestId==='guest-transfer-0002');}
  assert.equal(result?.kind,'accepted');assert.equal(result.revision,2);assert.equal(calls,2);
  assert.equal((await post('/presence/poll/leave',cookie,{},joined.session)).status,200);
  assert.equal((await post('/presence/guest/revoke',cookie)).status,204);
  const revoked=await connect(cookie);await once(revoked.socket,'close');assert.equal(revoked.frames.some(f=>f.self),false);
  for(const file of (await readdir(dir)).filter(f=>/^[a-f0-9]{64}\.json$/.test(f))){const body=await readFile(join(dir,file),'utf8');assert.ok(!body.includes(cookie.split('=')[1]!));}
 }finally{for(const s of sockets)s.terminate();await server?.close();for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}await rm(dir,{recursive:true,force:true});}
});
