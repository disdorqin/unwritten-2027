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
import {createMountedPresenceSky} from '../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {skyCityApproachSite} from '../../tools/voxel-tavern/town-blockout/sky-city-approach';
import {skyDreamResidentStations} from '../../src/shared/sky-dream-residents';

test('real Presence WS dialogue is private, revision-bound, and persists on reconnect (restored sky fixture)',{timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-dream-ws-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false}),sky=createMountedPresenceSky();
 const d=defaultPresenceWorldDomains.find(d=>d.id==='sky')!;
 const station=skyDreamResidentStations.flatMap(([,x,z])=>{
  for(const dx of [0,.4,-.4,.8,-.8])for(const dz of [0,.4,-.4,.8,-.8]){
   const p={...skyCityApproachSite.toWorld({x:x+dx,y:0,z:z+dz}),yaw:0};
   if(Math.hypot(dx,dz)<1.2&&sky.supportsStep(p,p))return [p];
  }
  return [];
 })[0]!;
 assert.ok(station,'at least one original resident station has real floor support');
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-sky',domainId:'sky'}],anonymousGuest:ledger,
  clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:(domain,a,b)=>domain==='sky'&&sky.supportsStep(a,b)},
  skyDreamGeometry:{activate:()=>sky.dreamActive()||sky.setDreamActive(true),local:sky.dialogueLocalFoot},skyDreamVisit:sky.dreamVisitFor,connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port,sockets:WebSocket[]=[];
 const q=worldFootToPresenceLocal(d,station)!;
 async function guest(){
  const r=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(r.status,204);
  const cookie=r.headers.get('set-cookie')!.split(';')[0]!,owner={},a=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert(ledger.commit(a.principal,owner,a.checkpoint,{domain:'sky',revision:1,foot:station}));ledger.release(a.principal,owner);return {cookie,id:a.principal};
 }
 async function connect(cookie:string){
  const s=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});sockets.push(s);
  const frames:any[]=[];s.on('message',(b,bin)=>{if(!bin)frames.push(JSON.parse(b.toString()));});await once(s,'open');
  s.send(JSON.stringify({type:'join',name:'dream-ws'}));
  const wait=async(f:(m:any)=>boolean)=>{for(let i=0;i<200;i++){const m=frames.find(f);if(m)return m;await delay(10);}throw Error('missing frame '+JSON.stringify(frames.slice(-8)));};
  await wait(m=>m.type==='join'&&m.self);
  const initial=await wait(m=>m.kind==='sky-dream-state');
  const b=Buffer.alloc(12);[0,Math.round(q.east*100),Math.round(q.north*100),Math.round(q.height*100),0,1].forEach((v,i)=>b.writeUInt16LE(v,i*2));s.send(b);
  await wait(m=>m.type==='world-domain-foot');
  const intent=(i:unknown,domainRevision=1)=>s.send(JSON.stringify({type:'event',kind:'sky-dream-dialogue',domainRevision,intent:i}));
  return {s,frames,wait,initial,intent};
 }
 try{
  const a=await guest(),b=await guest(),x=await connect(a.cookie),y=await connect(b.cookie);
  assert.equal(x.initial.active,true);assert.equal(x.initial.mask,0);
  x.intent({action:'begin'});
  const message=await x.wait(m=>m.kind==='sky-dream-dialogue');
  assert.equal(message.review,'candidate');assert.ok(message.lines.length>=2);
  y.intent({action:'finish',ticket:message.ticket});x.intent({action:'finish',ticket:message.ticket},2);
  await delay(80);assert.equal(y.frames.filter(m=>m.kind==='sky-dream-state').length,1);
  assert.equal(x.frames.filter(m=>m.kind==='sky-dream-state').length,1);
  x.intent({action:'finish',ticket:message.ticket});
  const state=await x.wait(m=>m.kind==='sky-dream-state'&&m.mask>0);assert.ok([1,2,4].includes(state.mask));
  x.s.close();await once(x.s,'close');
  const restored=await connect(a.cookie);assert.equal(restored.initial.mask,state.mask);
  restored.intent({action:'finish',ticket:message.ticket});await delay(80);
  assert.equal(restored.frames.filter(m=>m.kind==='sky-dream-state').length,1);
  assert.equal(y.initial.mask,0);
 }finally{for(const s of sockets)s.terminate();await server.close();sky.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});
