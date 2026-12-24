import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {createMountedVaultCombatRuntime} from '../../src/presence/mounted-vault-combat-runtime';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {RECORD_BYTES} from '../../src/presence/protocol';
type Frame={type?:string; self?:boolean; requestId?:string; kind?:string; reason?:string;revision?:number;foot?:{north:number}};
// Exercise the same session/recovery contract on both registered mine domains.
// Floor heights here are controlled protocol fixtures, not a map survey.
for(const mine of ['underground/mine','underground/mine-2']){
const domain=defaultPresenceWorldDomains.find(d=>d.id===mine)!;
const start={east:7.49,north:149.07,height:mine==='underground/mine'?-91:-140,yaw:0},fire={...start,north:154,layer:mine};
async function withMine(run:(f:{
 wait:(p:()=>boolean)=>Promise<void>; status:()=>ReturnType<ReturnType<typeof createMountedVaultCombatRuntime>['survival']['status']>;
 open:()=>Promise<void>; close:()=>Promise<void>; pose:(n:number,h:number)=>Promise<void>;
 setObserve:(enabled:boolean)=>void; transfer:(key:string,target?:string)=>Promise<Frame>; frames:Frame[];
 down:()=>boolean;advance:(ms:number)=>void;setWakeFloor:(ready:boolean)=>void;
})=>Promise<void>){
 const dir=await mkdtemp(join(tmpdir(),'unwritten-reconnect-focus-'));let t=Date.now(),obs=true,seq=0,wakeFloor=false;const began=t,clock=()=>t+Date.now()-began;
 const inventory=createUndergroundInventoryStore(dir),ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:clock});
 const vault=createMountedVaultCombatRuntime({inventory,now:clock,wakePoint:{layer:'town',east:223,north:180,height:12},
   fires:[{id:'test-fire',point:fire,recovery:true,healPerSecond:7}],local:p=>p,supports:()=>true,lineOfSight:()=>false,pickTarget:()=>undefined,snowTarget:()=>undefined,doorwayClear:()=>false,
   canReach:(a,b)=>a.layer===b.layer&&Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<.2,
 });
 const runtime={...vault.runtime,observe(...args:Parameters<NonNullable<typeof vault.runtime.observe>>){if(obs)vault.runtime.observe!(...args);}};
 const server=await createPresenceServer({host:'127.0.0.1',port:0,now:clock,wallNow:clock,
  defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mine',domainId:mine}],worldDomains:defaultPresenceWorldDomains,
  anonymousGuest:ledger,clientLedGuestMotion:true,undergroundRuntime:runtime,
  mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:(d,a,b)=>d===mine&&Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)<=3&&Math.abs(b.height-start.height)<.08||wakeFloor&&d==='town'&&b.east===223&&b.north===180&&b.height===12},
  resolveWorldDomainTransfer:()=>({kind:'rejected',reason:'fixture-locked'}),
 });
 const frames:Frame[]=[],base='http://127.0.0.1:'+server.address().port;
 let ws:WebSocket|undefined,cookie:string,id:string;
 const wait=async(p:()=>boolean)=>{for(let i=0;i<220;i++){if(p())return;await delay(15);}throw Error('predicate timed out: '+JSON.stringify(frames.slice(-8).map(({type,kind,revision,reason})=>({type,kind,revision,reason}))));};
 const close=async()=>{if(ws&&ws.readyState!==WebSocket.CLOSED){const done=once(ws,'close');ws.close();await done;}};
 const open=async()=>{seq=0;const anchor=frames.length;
  ws=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});
  ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'mine-reconnect-test'}));
  await wait(()=>frames.slice(anchor).some(f=>f.self===true));
 };
 const pose=async(n:number,h:number)=>{t+=100;const f=worldFootToPresenceLocal(domain,{...start,north:n,height:h})!;
  const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(Math.round(f.east*100),2);b.writeUInt16LE(Math.round(f.north*100),4);
  b.writeUInt16LE(Math.round(f.height*100),6);b.writeUInt16LE(++seq,10);ws!.send(b);await delay(60);
 };
 const transfer=async(key:string,targetDomain=mine)=>{t+=50;ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:key,targetDomain}));
  await wait(()=>frames.some(f=>f.requestId===key));return frames.find(f=>f.requestId===key)!;
 };
 try{
  const issue=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  assert.equal(issue.status,204);cookie=issue.headers.get('set-cookie')!.split(';')[0]!;
  const owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;id=binding.principal;
  assert.ok(ledger.commit(id,owner,binding.checkpoint,{domain:mine,revision:1,foot:start}));ledger.release(id,owner);
  const status=()=>vault.survival.status(id);
  await open();await pose(start.north,start.height);await wait(()=>status().mode==='survival');
  await run({wait,status,open,close,pose,setObserve:v=>{obs=v;},transfer,frames,
   down:()=>vault.survival.damage(id,{sequence:100,kind:'abyss',amount:100}),advance:ms=>{t+=ms;},setWakeFloor:v=>{wakeFloor=v;}});
 }finally{await close();await server.close();await rm(dir,{recursive:true,force:true});}
}
test(mine+' WS: presentation-only pose is not a disconnect or an automatic fire trip',{timeout:15000},async()=>{
 await withMine(async f=>{
  await f.pose(start.north+.2,start.height+.9);
  await f.wait(()=>f.frames.some(j=>j.type==='world-domain-motion-status'&&j.reason==='awaiting-ground-support'));
  await delay(400);assert.equal(f.status().connected,true,'contact loss did not close this authenticated WS');
  await f.pose(start.north+.35,start.height);
  await f.wait(()=>f.frames.some(j=>j.type==='world-domain-foot'&&j.revision===1&&j.foot!.north>start.north+.2));
  await delay(250);assert.equal(f.status().spawn,undefined,'must not issue a recovery ticket into the live room');
 });
});
test(mine+' WS: an irrecoverable presentation-only walk restores the certified anchor without granting actions',{timeout:15000},async()=>{
 await withMine(async f=>{
  for(let i=1;i<=4;i++)await f.pose(start.north+i*.6,start.height+.6);
  assert.equal(f.frames.filter(j=>j.type==='world-domain-motion-correction').length,0,'brief unsupported presentation must never snap back');
  await f.pose(start.north+3.1,start.height+.6);
  await f.wait(()=>f.frames.some(j=>j.type==='world-domain-motion-correction'&&j.reason==='mine-authority-anchor-recovery'));
  const correction=f.frames.find(j=>j.type==='world-domain-motion-correction')!;
  assert.equal(correction.revision,1);assert.equal(correction.foot?.north,start.north);
  assert.equal((await f.transfer('mine-motion-still-pending')).reason,'unconfirmed-foot','correction is not an acceptance receipt');
  const before=f.frames.length;
  await f.pose(start.north,start.height);
  await f.wait(()=>f.frames.slice(before).some(j=>j.type==='world-domain-foot'&&j.revision===1&&j.foot?.north===start.north));
  await f.pose(start.north+.35,start.height);
  await f.wait(()=>f.frames.slice(before).some(j=>j.type==='world-domain-foot'&&j.revision===1&&j.foot!.north>start.north+.2));
 });
});
test(mine+' WS: actual reconnect offers one recovery; repeat requests before observation cannot bump revision',{timeout:15000},async()=>{
 await withMine(async f=>{
  await f.close();await f.wait(()=>!f.status().connected);
  await f.open();await f.wait(()=>f.status().spawn?.kind==='reconnect-fire');
  const ticket=f.status().spawn!.ticket;f.setObserve(false);
  const one=await f.transfer('mine-recovery-one'),two=await f.transfer('mine-recovery-two');
  assert.equal(one.kind,'accepted');assert.equal(one.revision,2);
  assert.equal(two.kind,'rejected');assert.equal(two.reason,'recovery-already-arrived');
  f.setObserve(true);await f.wait(()=>f.status().spawn===undefined);
  await f.pose(fire.north+.30,fire.height);await f.pose(fire.north+.4,fire.height);await f.wait(()=>f.frames.some(j=>j.type==='world-domain-foot'&&j.revision===2&&j.foot!.north>fire.north+.2));
  await f.close();await f.wait(()=>!f.status().connected);await f.open();await f.wait(()=>f.status().spawn?.ticket===ticket+1);
  const next=await f.transfer('mine-recovery-next');assert.equal(next.kind,'accepted');assert.equal(next.revision,3);
 });
});
test(mine+' WS: expired knockdown wakes only on the registered supported town floor',{timeout:15000},async()=>{
 await withMine(async f=>{
  assert(f.down());
  await f.wait(()=>f.status().down!==undefined);
  assert.equal((await f.transfer('too-early','town')).kind,'rejected');
  f.advance(10050);
  await f.wait(()=>f.status().spawn?.kind==='wake');
  assert.equal(f.status().connected,true,'the guest never needed to reconnect');
  const wrong=await f.transfer('wrong-wake-target','sky');
  assert.equal(wrong.kind,'rejected');assert.equal(wrong.reason,'lift-in-transit');
  const unsafe=await f.transfer('unsafe-wake','town');
  assert.equal(unsafe.kind,'rejected');assert.equal(unsafe.reason,'unsafe-recovery');
  f.setWakeFloor(true);
  const wake=await f.transfer('supported-wake','town');
  assert.equal(wake.kind,'accepted');assert.equal(wake.revision,2);
  const repeat=await f.transfer('repeat-wake','town');
  assert.equal(repeat.kind,'rejected');
 });
});

}