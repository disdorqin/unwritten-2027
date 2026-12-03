import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { IncomingMessage } from 'node:http';
import { WebSocket } from 'ws';
import { createPresenceServer } from '../../src/presence/server';
import { createAnonymousGuestLedger } from '../../src/presence/anonymous-guest-ledger';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry';
import { RECORD_BYTES } from '../../src/presence/protocol';
import { createMountedPresenceWestWalk } from '../../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';

type P={east:number;north:number;height:number;yaw:number};
type Frame={type?:string;self?:boolean;clientLedGuestMotion?:boolean;worldDomain?:string;reason?:string;requestId?:string;foot?:P;restoredWorldFoot?:P};

for (const blocked of [false,true]) {
 test('client-led west WS: '+(blocked?'protected sweep still rejects recovery':'natural drop certifies and reconnects at landing'),{timeout:15000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'unwritten-west-fall-'));
  let now=1795850000000,seq=0;
  const top={east:-120,north:180,height:12,yaw:0},bottom={...top,north:182,height:4};
  const westDomain=defaultPresenceWorldDomains.find(d=>d.id==='west')!;
  // Genuine west walker, with controlled terrain to isolate an 8 m ledge.
  const west=createMountedPresenceWestWalk({
   road:{fenceBlocks:()=>false} as Parameters<typeof createMountedPresenceWestWalk>[0]['road'],
   assembly:{historic:{route:[],supportedHeight:()=>undefined},productionReady:false,dispose(){}},
   groups:[],readyAt:()=>true,groundAt:(_e,n)=>n<180.3?12:4,
  });
  assert.ok(west.supports(top)&&west.supports(bottom));
  assert.equal(west.supportsStep(top,bottom),false);
  const ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
  const props:Parameters<typeof createPresenceServer>[0]={
   host:'127.0.0.1',port:0,now:()=>now,wallNow:()=>now,
   anonymousGuest:ledger,clientLedGuestMotion:true,
   worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
   worldDomainEndpoints:[{path:'/presence-west',domainId:'west'},{path:'/presence-mountain',domainId:'mountain'}],
   resolveWorldDomainTransfer:()=>({kind:'rejected',reason:'fixture-locked'}),
   mountedGuestMotion:{initialFoot:top,supportsStep:(d,a,b)=>d==='west'&&west.supportsStep(a,b)},
   ...(blocked?{undergroundRuntime:{blocksMotion:()=>false,snapshot:()=>({}),action:async()=>false,allowsTransfer:()=>true,blocksStep:(_principal,d,a,b)=>d==='west'&&a.north<180.3&&b.north>=180.3}}:{}),
  };
  const server=await createPresenceServer(props),base='http://127.0.0.1:'+server.address().port;
  let ws:WebSocket|undefined;
  const frames:Frame[]=[];
  const find=async(pred:(f:Frame)=>boolean)=>{
   for(let i=0;i<200;i++){const found=frames.find(pred);if(found)return found;await delay(10);}
   throw Error('frame missing: '+JSON.stringify(frames.slice(-8)));
  };
  const pose=async(ms:number,north:number,height:number)=>{
   now+=ms;const local=worldFootToPresenceLocal(westDomain,{...top,north,height})!;
   const b=Buffer.alloc(RECORD_BYTES);
   b.writeUInt16LE(Math.round(local.east*100),2);
   b.writeUInt16LE(Math.round(local.north*100),4);
   b.writeUInt16LE(Math.round(local.height*100),6);
   b.writeUInt16LE(++seq,10);ws!.send(b);await delay(60);
  };
  const transfer=async(requestId:string)=>{
   ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain:'mountain'}));
   return await find(f=>f.requestId===requestId);
  };
  const connect=async(cookie:string)=>{
   const start=frames.length;
   ws=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});
   ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});
   await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'west-motion-regression'}));
   return await find(f=>f.self===true&&frames.indexOf(f)>=start);
  };
  const close=async()=>{if(ws&&ws.readyState!==WebSocket.CLOSED){const done=once(ws,'close');ws.close();await done;}};
  try {
   const issue=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
   assert.equal(issue.status,204);
   const cookie=issue.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
   assert.ok(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'west',revision:1,foot:top}));
   ledger.release(binding.principal,owner);
   const joined=await connect(cookie);assert.equal(joined.worldDomain,'west');assert.equal(joined.clientLedGuestMotion,true);
   await pose(100,180,12);
   await pose(100,180.65,11.89);
   assert.ok(frames.some(f=>f.type==='world-domain-motion-status'&&f.reason==='awaiting-ground-support'));
   assert.equal((await transfer('west-midair')).reason,'unconfirmed-foot');
   await pose(300,181.3,9.5);
   await pose(250,181.8,4.09);
   await pose(100,182,4);
   assert.equal(frames.some(f=>f.type==='world-domain-foot'&&f.foot?.north===182&&f.foot.height===4),!blocked,'landing certification respects gate');
   assert.equal((await transfer('west-landed')).reason,blocked?'unconfirmed-foot':'fixture-locked');
   assert.ok(!frames.some(f=>f.type==='world-domain-motion-correction'));
   await close();await delay(100);
   assert.deepEqual((await connect(cookie)).restoredWorldFoot,blocked?top:bottom);
  } finally {
   await close();await server.close();await rm(dir,{recursive:true,force:true});
  }
 });
}