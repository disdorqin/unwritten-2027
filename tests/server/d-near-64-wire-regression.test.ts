/** Independent socket-only AOI regression. No durable ledger, real world
 * geometry, browser or production traffic; not the 60-second load gate. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {candidateMotionCapability,candidateMotionCapabilityV1,candidateNearLimit,candidateNearLimitV1,candidateNearMask,candidateFootPrefix} from '../../src/presence/candidate-motion-wire';
import {readRecord,RECORD_BYTES} from '../../src/presence/protocol';
async function until(f:()=>boolean,ms=6000){const end=performance.now()+ms;while(performance.now()<end){if(f())return;await delay(10)}throw Error('near wire wait timed out')}
test('64 real localhost sockets: negotiated near deltas remain scoped to full AOI, legacy unchanged',{timeout:25000},async()=>{
 const server=await createPresenceServer({host:'127.0.0.1',port:0,candidateMotion:true,tiers:[{minOnline:0,radius:80,hz:10},{minOnline:25,radius:64,hz:5},{minOnline:49,radius:48,hz:2.5}],connectionLog(){}});
 type G={socket:WebSocket;modern:boolean;v1:boolean;cap?:string;id?:number;seq:number;members:Set<number>;full:number;near:number;nearRecords:number;lastNear?:number;gaps:number[];lastSeq:Map<number,number>};
 const guests:G[]=[],errors:string[]=[];
 const url='ws://127.0.0.1:'+server.address().port+'/presence';
 function pose(g:G,e:number,n:number,h=1200){
  const b=Buffer.alloc(RECORD_BYTES);[0,e,n,h,0,++g.seq].forEach((x,i)=>b.writeUInt16LE(x,i*2));g.socket.send(b);
 }
 try{
  for(let i=0;i<64;i++){
   const cap=i%8===0?undefined:i%8===1?candidateMotionCapabilityV1:candidateMotionCapability;
   const socket=new WebSocket(url),modern=cap!==undefined,v1=cap===candidateMotionCapabilityV1,g:G={socket,modern,v1,cap,seq:0,members:new Set(),full:0,near:0,nearRecords:0,gaps:[],lastSeq:new Map()};guests.push(g);
   socket.on('message',(raw,binary)=>{
    try{
     const b=Buffer.from(raw as Buffer);
     if(!binary){const m=JSON.parse(b.toString());if(m.type==='join'&&m.self){g.id=m.id;assert.equal(m.candidateMotion,g.cap);}return;}
     if(b[0]===candidateFootPrefix)return;
     const near=!!(b[0]&candidateNearMask),count=b[0]&0x7f;
     if(b.length!==1+count*RECORD_BYTES)return; // unrelated binary events
     const ids=new Set<number>();
     for(let j=0;j<count;j++){
      const r=readRecord(b.subarray(1+j*RECORD_BYTES,1+(j+1)*RECORD_BYTES))!;
      assert.notEqual(r.id,g.id);assert(!ids.has(r.id));ids.add(r.id);
      if(near){assert(g.modern);assert(count<=(g.v1?candidateNearLimitV1:candidateNearLimit),'v1 peer received a v2 near frame');assert(g.members.has(r.id),'near delta cannot add membership');const prior=g.lastSeq.get(r.id);assert(prior===undefined||r.seq>prior,'duplicate/stale delta');}
      g.lastSeq.set(r.id,r.seq);
     }
     if(near){assert(count>0&&count<=candidateNearLimit);g.near++;g.nearRecords+=count;const t=performance.now();if(g.lastNear!==undefined)g.gaps.push(t-g.lastNear);g.lastNear=t;}
     else{assert(count<=48);g.members=ids;g.full++;}
    }catch(e){errors.push(String(e))}
   });
   await once(socket,'open');socket.send(JSON.stringify({type:'join',name:'near-regression-'+i,...(cap?{candidateMotion:cap}:{})}));
  }
  await until(()=>guests.every(g=>g.id!==undefined)&&server.stats().online===64);
  for(let j=0;j<36;j++){
   // All guests genuinely send the existing 12-byte wire, no special data.
   for(const [i,g] of guests.entries())pose(g,20000+(i%8)*40+j,20000+Math.floor(i/8)*40);
   await delay(110);
  }
  await until(()=>guests.every(g=>g.full>0)&&guests.filter(g=>g.modern).every(g=>g.near>0));
  const modern=guests.filter(g=>g.modern),legacy=guests.filter(g=>!g.modern),v1Guests=guests.filter(g=>g.v1),v2Guests=guests.filter(g=>g.modern&&!g.v1);
  assert(legacy.every(g=>g.near===0));assert(v1Guests.every(g=>g.near>0),'v1 peers keep the fast lane at six records');assert.equal(errors.length,0,errors.join('\n'));
  assert(server.stats().candidateNearFrames>0);
  // One actor leaves actual interest range. Full snapshots remove its
  // membership, and subsequent near packets cannot reintroduce it.
  const away=guests[63]!;
  pose(away,50000,50000);await until(()=>guests.slice(0,-1).every(g=>!g.members.has(away.id!)));
  for(let j=0;j<5;j++){pose(away,50000+j,50000);await delay(110);}
  assert(guests.slice(0,-1).every(g=>!g.members.has(away.id!)));assert.equal(errors.length,0,errors.join('\n'));
  const gaps=modern.flatMap(g=>g.gaps).sort((a,b)=>a-b);
  console.log('D_NEAR_64_WIRE '+JSON.stringify({online:64,modern:modern.length,v1:v1Guests.length,v2:v2Guests.length,legacy:legacy.length,fullFrames:guests.reduce((n,g)=>n+g.full,0),nearFrames:modern.reduce((n,g)=>n+g.near,0),nearRecords:modern.reduce((n,g)=>n+g.nearRecords,0),nearFrameGapP95Ms:gaps[Math.floor(gaps.length*.95)],aoiExit:true,errors:errors.length,fixture:true,realBrowser:false}));
 }finally{for(const g of guests)g.socket.terminate();await server.close()}
});
