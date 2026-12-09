/** Actual original Node WS transport; deterministic clock for publication
 * boundaries, isolated nonpersistent guests, no production traffic. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {candidateMotionCapability,candidateNearMask,candidateFootPrefix} from '../../src/presence/candidate-motion-wire';
import {RECORD_BYTES,readRecord} from '../../src/presence/protocol';
async function until(f:()=>boolean){for(let i=0;i<200;i++){if(f())return;await delay(10)}throw Error('AOI delivery wait timeout')}
test('full AOI suppresses only already published identical membership; legacy and membership changes still receive full',{timeout:10000},async()=>{
 let now=1000;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,candidateMotion:true,
  tiers:[{minOnline:0,radius:80,hz:10},{minOnline:2,radius:64,hz:5},{minOnline:3,radius:48,hz:2.5}],connectionLog(){}});
 type Guest={s:WebSocket;id?:number;seq:number;full:number;near:number;members:Set<number>;latest:Map<number,number>};
 const guests:Guest[]=[],errors:string[]=[];
 const url='ws://127.0.0.1:'+server.address().port+'/presence';
 const step=async(ms:number)=>{now+=ms;await delay(40)};
 const pose=(g:Guest,e:number,n=18000)=>{const b=Buffer.alloc(RECORD_BYTES);[0,e,n,1200,0,++g.seq].forEach((x,i)=>b.writeUInt16LE(x,i*2));g.s.send(b)};
 try{
  for(let i=0;i<3;i++){
   const s=new WebSocket(url),g:Guest={s,seq:0,full:0,near:0,members:new Set(),latest:new Map()};guests.push(g);
   s.on('message',(raw,binary)=>{try{
    if(!binary){const m=JSON.parse(raw.toString());if(m.type==='join'&&m.self)g.id=m.id;return;}
    const b=Buffer.from(raw as Buffer);if(b[0]===candidateFootPrefix)return;
    const near=!!(b[0]&candidateNearMask),count=b[0]&0x7f;if(b.length!==1+count*RECORD_BYTES)return;
    const ids=new Set<number>();
    for(let j=0;j<count;j++){const r=readRecord(b.subarray(1+j*RECORD_BYTES,1+(j+1)*RECORD_BYTES))!;ids.add(r.id);g.latest.set(r.id,r.seq);}
    if(near){assert(i<2);for(const id of ids)assert(g.members.has(id));g.near++;}
    else{g.full++;g.members=ids;}
   }catch(e){errors.push(String(e))}});
   await once(s,'open');s.send(JSON.stringify({type:'join',name:'dedupe-'+i,...(i<2?{candidateMotion:candidateMotionCapability}:{})}));
  }
  await until(()=>guests.every(g=>g.id!==undefined));
  const [observer,mover,legacy]=guests as [Guest,Guest,Guest];
  pose(observer,22300);pose(mover,22400);pose(legacy,22500);
  await delay(40);await step(400);await until(()=>guests.every(g=>g.full>0));
  const base=guests.map(g=>g.full);
  pose(mover,22410);await delay(40);await step(100);
  await until(()=>observer.near>0&&observer.latest.get(mover.id!)===2);
  await step(300);await until(()=>legacy.full>base[2]);
  assert.equal(observer.full,base[0],'exact record already published by ordered near lane');
  assert.equal(legacy.near,0);
  // An actor outside near radius can still be inside full AOI. Its newer
  // unsent version cannot be skipped by the negotiated observer.
  pose(legacy,25000);await delay(40);await step(400);
  await until(()=>observer.full>base[0]);assert.equal(observer.latest.get(legacy.id!),2);
  const seen=observer.full;
  pose(mover,50000,50000);await delay(40);await step(400);
  await until(()=>observer.full>seen&&!observer.members.has(mover.id!));
  const removed=observer.full;
  pose(mover,22400);await delay(40);await step(400);
  await until(()=>observer.full>removed&&observer.members.has(mover.id!));
  assert.deepEqual(errors,[]);
  console.log('D_FULL_AOI_DEDUPE '+JSON.stringify({actualWs:true,fixtureClock:true,redundantFullSuppressed:true,legacyPreserved:true,unsentFarVersionDelivered:true,exitAndReenter:true,errors:errors.length}));
 }finally{for(const g of guests)g.s.terminate();await server.close()}
});
