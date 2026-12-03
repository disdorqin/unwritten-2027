import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {RECORD_BYTES} from '../../src/presence/protocol';

const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function wait<T>(f:()=>T|undefined){for(let i=0;i<200;i++){const v=f();if(v!==undefined)return v;await delay(10);}throw Error('frame timeout');}
test('durable WS jump after idle, landing, 2Hz samples, air transfer rejection and over-height correction',{timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'unwritten-motion-hotfix-'));
 let time=1000;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>time,
  anonymousGuest:createAnonymousGuestLedger(dir,{secureCookie:false}),
  worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mountain',domainId:'mountain'}],
  mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},
   supportsStep(_d,_a,b){return Math.abs(b.height-12)<=.10;},
   supportsAirStep(_d,_a,b,g){return b.height>g.height+.10&&b.height<=g.height+1.36;}},
  resolveWorldDomainTransfer:()=>{throw Error('Airborne transfer must never call policy');}
 });
 let ws:WebSocket|undefined;
 try{
  const url='http://127.0.0.1:'+server.address().port;
  const issue=await fetch(url+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  const cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
  const frames:any[]=[];
  ws=new WebSocket(url.replace('http:','ws:')+'/presence',{headers:{cookie}});
  ws.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'jump-fixture'}));
  await wait(()=>frames.find(f=>f.self));
  let seq=1;
  async function pose(ms:number,height:number,north=180){
   time+=ms;
   const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(22300,2);b.writeUInt16LE(Math.round(north*100),4);b.writeUInt16LE(Math.round(height*100),6);b.writeUInt16LE(seq++,10);ws!.send(b);await delay(25);
  }
  await pose(750,12.0);
  await pose(750,12.65);
  ws.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:'airborne-motion-01',targetDomain:'mountain'}));
  assert.equal((await wait(()=>frames.find(f=>f.requestId==='airborne-motion-01'))).reason,'airborne');
  for(const h of [13.15,13.25,13.12,12.83,12.30,12.0])await pose(100,h);
  assert.equal(frames.filter(f=>f.type==='world-domain-motion-correction').length,0);
  assert.ok(frames.some(f=>f.type==='world-domain-foot'&&f.foot.height===12));
  await pose(100,12,180.70);await pose(500,13.1,181.5);await pose(500,12,182.5);
  assert.equal(frames.filter(f=>f.type==='world-domain-motion-correction').length,0);
  await pose(500,14,182.5);
  const correction=await wait(()=>frames.find(f=>f.type==='world-domain-motion-correction'));
  assert.equal(correction.foot.height,12);assert.equal(correction.foot.north,182.5);
 }finally{if(ws){const closed=once(ws,'close');ws.terminate();await closed;}await server.close();await rm(dir,{recursive:true,force:true});}
});
