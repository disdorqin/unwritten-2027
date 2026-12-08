/** Actual localhost WS, real elapsed time and original mounted reducer.
 * Explicit in-memory identity and geometry fixtures: no disk, no production
 * save, no claimed actual mirror scene or durable visitor acceptance. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import type {IncomingMessage} from 'node:http';
import {createPresenceServer} from '../../src/presence/server';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {createMountedZodiacRuntime} from '../../src/presence/mounted-zodiac-runtime';
import type {AnonymousGuestLedger,GuestCheckpoint} from '../../src/presence/anonymous-guest-ledger';
import type {StarStoneLocation,ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
const center:StarStoneLocation={layer:'town',east:50,north:207,height:11.2};
const at=(step:number)=>({...center,east:center.east+2.65*Math.sin(Math.PI+step*2*Math.PI/38),north:center.north+2.65*Math.cos(Math.PI+step*2*Math.PI/38),yaw:0});
const stand=at(0);
async function until(f:()=>boolean,ms=6000){const end=performance.now()+ms;while(performance.now()<end){if(f())return;await delay(10)}throw Error('orbit wire wait timed out')}
test('64 actual sockets at tier2: original tiger orbit consumes real accepted input cadence, not 2.5Hz AOI',{timeout:35000},async()=>{
 const rows=new Map<string,{owner:object;checkpoint:GuestCheckpoint}>();
 const initial={east:stand.east,north:stand.north,height:stand.height,yaw:0};
 const guest={
  bind(req:IncomingMessage,owner:object){
   const id=req.headers.cookie?.match(/^orbit-fixture=([a-f0-9]{32})$/)?.[1];
   if(!id||rows.has(id))return;
   const checkpoint:GuestCheckpoint={domain:'town',revision:0,foot:initial};rows.set(id,{owner,checkpoint});
   return {principal:id,checkpoint:structuredClone(checkpoint),expiresAt:Date.now()+60000};
  },
  principal(id:string,owner:object){return rows.get(id)?.owner===owner?id:undefined},
  commit(id:string,owner:object,expected:GuestCheckpoint,next:GuestCheckpoint){
   const r=rows.get(id);if(!r||r.owner!==owner||JSON.stringify(r.checkpoint)!==JSON.stringify(expected))return false;
   r.checkpoint=structuredClone(next);return true;
  },
  release(id:string,owner:object){if(rows.get(id)?.owner===owner)rows.delete(id)},close(){rows.clear()},
 } as unknown as AnonymousGuestLedger;
 let saved:ZodiacStarStoneSave|undefined;
 const runtime=createMountedZodiacRuntime({now:Date.now,nightOpen:()=>true,store:{load:()=>saved,save:s=>{saved=structuredClone(s);return undefined}},
  geometry:{ring:{...center,east:60},supports:q=>q.layer==='town'&&Math.abs(q.height-11.2)<.12,approach:(a,b)=>a.layer===b.layer&&Math.hypot(a.east-b.east,a.north-b.north)<=1.5,
   sites:[{id:'tiger',origin:{...stand,north:205.55},stand,verb:'orbit',steps:3,reach:.65,preparation:{kind:'orbit',center,minRadius:2.5,maxRadius:2.8}}]}});
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{domainId:'mountain',path:'/presence-mountain'}],
  tiers:[{minOnline:0,radius:80,hz:10},{minOnline:25,radius:64,hz:5},{minOnline:49,radius:48,hz:2.5}],anonymousGuest:guest,clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:initial,supportsStep:(_domain,_from,to)=>Math.abs(to.height-11.2)<.12,supportsAirStep:()=>false},
  undergroundRuntime:{snapshot:()=>({}),action:()=>false,blocksMotion:()=>false,allowsTransfer:()=>false},mountedZodiac:runtime,connectionLog(){}});
 const sockets:WebSocket[]=[],url='ws://127.0.0.1:'+server.address().port+'/presence';
 let playerId=0,accepted=0,seq=0,lastView:any,errors:string[]=[];
 const pose=(step:number)=>{
  const f=at(step),b=Buffer.alloc(12);[0,Math.round(f.east*100),Math.round(f.north*100),Math.round(f.height*100),0,++seq].forEach((x,i)=>b.writeUInt16LE(x,i*2));sockets[0]!.send(b);
 };
 const action=(action:'prepare'|'pickup')=>sockets[0]!.send(JSON.stringify({type:'event',kind:'zodiac-star-action',domainRevision:0,intent:{action,id:'tiger',revision:0}}));
 try{
  for(let i=0;i<64;i++){
   const ws=new WebSocket(url,{headers:{cookie:'orbit-fixture='+String(i+1).padStart(32,'0')}});sockets.push(ws);
   ws.on('error',e=>errors.push(String(e)));
   if(i===0)ws.on('message',(b,binary)=>{
    if(binary)return;
    const m=JSON.parse(b.toString());if(m.type==='join'&&m.self)playerId=m.id;
    if(m.type==='world-domain-foot'&&m.domain==='town'&&m.revision===0)accepted++;
    if(m.kind==='zodiac-star-runtime')lastView=m.state;
   });
   await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'orbit-'+i}));
  }
  await until(()=>server.stats().online===64&&server.stats().tier===2&&playerId>0);
  pose(0);await until(()=>accepted===1&&lastView?.sites?.length===1);
  action('prepare');await until(()=>runtime.hasActiveOrbit(playerId));
  const started=performance.now();
  for(let i=1;i<=114;i++){
   await delay(112);pose(i);await until(()=>accepted>=i+1);
   assert(runtime.hasActiveOrbit(playerId),'accepted orbit contact '+i+' lost');
  }
  await until(()=>lastView?.sites?.[0]?.prepared===3);
  action('pickup');await until(()=>runtime.authority.carriedBy(playerId).length===1);
  assert.equal(saved?.stones.find(s=>s.id==='tiger')?.phase,'carried');
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(accepted,115);
  console.log('D_TIGER_TIER2_WIRE '+JSON.stringify({online:64,tier:server.stats().tier,accepted,turns:3,elapsedMs:performance.now()-started,carried:true,errors:errors.length,fixtureIdentity:true,fixtureGeometry:true,realBrowser:false}));
 }finally{for(const s of sockets)s.terminate();await server.close()}
});
