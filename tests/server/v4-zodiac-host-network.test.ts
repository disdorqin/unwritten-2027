import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {createMountedZodiacRuntime} from '../../src/presence/mounted-zodiac-runtime';
import type {ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
import {FormalPresenceClient,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {createZodiacActivityBridge,findZodiacAction,parseZodiacView} from '../../src/client/engine/network/zodiac-activity-bridge';
import {originalDragonOrigin,originalDragonStand,originalRabbitStand,originalPigBed,originalPigStand,originalSharedOrigin,originalDeepSharedSites} from '../../src/client/engine/interaction/zodiac-drop-visual';
const foot={east:223,north:180,height:12,yaw:0},p={...foot,layer:'town'},ring={...p,east:224};
const raw={domainId:'town',domainRevision:0,ringCount:0,ring,carried:[],sites:[],stones:[{id:'ox',revision:2,phase:'dropped',dropPosition:{area:'town',...foot},pickupLockedUntilMs:100}]};
test('original zodiac wire: scope, revision, time, unique action, and explicit mounted source gate',()=>{
 let now=0;
 const b=createZodiacActivityBridge(()=>now);b.join('town',0);
 assert.equal(b.receive({...raw,domainRevision:1}),false);
 assert.equal(b.receive({...raw,stones:[...raw.stones,...raw.stones]}),false);
 assert.equal(b.receive({...raw,stones:[{...raw.stones[0],dropPosition:{area:'sky',...foot}}]}),false);
 assert.equal(b.receive(raw),true);
 assert.equal(findZodiacAction(b.read(),p,()=>true,99),undefined);
 assert.equal(findZodiacAction(b.read(),p,()=>false,100),undefined);
 const offer=findZodiacAction(b.read(),p,()=>true,100)!;
 assert.deepEqual(offer.intent,{action:'pickup',id:'ox',revision:2});
 assert.equal(b.permits({...offer.intent,revision:1}),false);
 assert.equal(b.permits(offer.intent),true);
 assert.equal(findZodiacAction(b.read(),{...p,east:220},()=>true,100),undefined);
 assert.ok(parseZodiacView({...raw,stones:[{id:'ox',revision:2,phase:'dropped',origin:{area:'town',...foot}}]},'town',0));
 now=3501;assert.equal(b.read(),undefined);assert.equal(b.permits(offer.intent),false);
 b.join('town',1);assert.equal(b.receive(raw),false);assert.equal(b.read(),undefined);
});
test('shared dragon is restricted to its surveyed starport origin and still needs mounted art',()=>{
 const stand=originalDragonStand,origin={...stand,east:stand.east+.65};
 const {layer:area,...point}=origin;
 const site={id:'dragon',origin,stand,verb:'星港迎风面取龙石',available:true,authoredArt:false,reach:1,steps:0,prepared:0};
 const stone={id:'dragon',revision:1,phase:'origin',origin:{area,...point}};
 const snapshot={domainId:'mountain',domainRevision:3,ringCount:0,ring,carried:[],sites:[site],stones:[stone]};
 const parse=(v:unknown)=>parseZodiacView(v,'mountain',3);
 const view=parse(snapshot)!;
 assert.deepEqual(originalDragonOrigin(view),origin);
 assert.equal(originalDragonOrigin(parse({...snapshot,sites:[{...site,authoredArt:true}]})),undefined);
 assert.equal(originalDragonOrigin(parse({...snapshot,sites:[{...site,stand:{...stand,east:323}}]})),undefined);
 assert.equal(originalDragonOrigin(parse({...snapshot,stones:[{...stone,phase:'held'}]})),undefined);
 assert.equal(findZodiacAction(view,stand,()=>false,0),undefined);
 assert.deepEqual(findZodiacAction(view,stand,(_,id,kind)=>id==='dragon'&&kind==='site',0)?.intent,{id:'dragon',action:'pickup',revision:1});
});
test('original rabbit requires the supported half-mountain platform and keeps its original prepare beat',()=>{
 const stand=originalRabbitStand,origin={...stand,east:stand.east+.65};
 const {layer:area,...point}=origin;
 const site={id:'rabbit',origin,stand,verb:'拂去观景坪积雪',available:true,authoredArt:false,reach:1,steps:1,prepared:0};
 const stone={id:'rabbit',revision:3,phase:'origin',origin:{area,...point}};
 const snap={...raw,sites:[site],stones:[stone]};
 const view=parseZodiacView(snap,'town',0);
 assert.deepEqual(originalSharedOrigin(view,'rabbit'),origin);
 assert.equal(originalSharedOrigin(parseZodiacView({...snap,sites:[{...site,steps:0}]},'town',0),'rabbit'),undefined);
 assert.equal(findZodiacAction(view,stand,()=>false,0),undefined);
 assert.equal(findZodiacAction(view,stand,()=>true,0)?.intent.action,'prepare');
 const prepared=parseZodiacView({...snap,sites:[{...site,prepared:1}]},'town',0);
 assert.equal(findZodiacAction(prepared,stand,()=>true,0)?.intent.action,'pickup');
});
test('original pig only uses the exact hut survey and offers a real overnight edge',()=>{
 const stand=originalPigStand,origin={...stand,north:1692.42};
 const {layer:area,...point}=origin;
 const site={id:'pig',origin,stand,verb:'在绝顶小屋休息至天亮',available:true,authoredArt:false,reach:.65,steps:1,prepared:0,
  preparationKind:'overnight',prepareStand:originalPigBed,canRest:false};
 const stone={id:'pig',revision:3,phase:'origin',origin:{area,...point}};
 const parse=(s:unknown)=>parseZodiacView({...raw,domainId:'summit',sites:[s],stones:[stone]},'summit',0);
 assert.deepEqual(originalSharedOrigin(parse(site),'pig'),origin);
 assert.equal(originalSharedOrigin(parse({...site,prepareStand:{...originalPigBed,east:359}}),'pig'),undefined);
 assert.equal(findZodiacAction(parse(site),originalPigBed,()=>true,0),undefined);
 const night=parse({...site,canRest:true});
 assert.equal(findZodiacAction(night,originalPigBed,()=>false,0),undefined);
 assert.equal(findZodiacAction(night,originalPigBed,(_,id,kind)=>id==='pig'&&kind==='prepare-site',0)?.intent.action,'prepare');
 assert.equal(findZodiacAction(parse({...site,prepared:1}),stand,()=>true,0)?.intent.action,'pickup');
});
async function until(f:()=>boolean,ms=9000){const end=Date.now()+ms;while(Date.now()<end){if(f())return;await delay(30)}throw Error('wait timed out')}
test('original Node zodiac runtime: actual persistent WS pickup, drop on disconnect, POLL pickup and deposit',{timeout:35000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-d-zodiac-'));
 let saved:ZodiacStarStoneSave|undefined;
 const runtime=createMountedZodiacRuntime({geometry:{ring,sites:[{id:'ox',origin:p,stand:p,verb:'拾取',steps:0}],supports:()=>true,approach:()=>true},
  store:{load:()=>saved,save:s=>{saved=structuredClone(s);return undefined}},now:Date.now,nightOpen:()=>true});
 const server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:createAnonymousGuestLedger(dir,{secureCookie:false}),worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',clientLedGuestMotion:true,
  mountedGuestMotion:{initialFoot:foot,supportsStep:()=>true,supportsAirStep:()=>false},undergroundRuntime:{snapshot:()=>({}),action:()=>false,blocksMotion:()=>false,allowsTransfer:()=>false},mountedZodiac:runtime});
 const origin='http://127.0.0.1:'+server.address().port;
 const clients:FormalPresenceClient[]=[],sockets:WebSocket[]=[];
 function guest(name:string,pollOnly:boolean){
  let cookie='',permit=false;
  const client=new FormalPresenceClient({name,origin,visibility:()=> 'visible',allowZodiacAction:()=>permit,
   fetchImpl:async(input,init)=>{const headers=new Headers(init?.headers);if(cookie)headers.set('cookie',cookie);const r=await fetch(typeof input==='string'?new URL(input,origin):input,{...init,headers});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0]!;return r;},
   socketFactory:url=>{if(pollOnly)throw Error('force poll');const ws=new WebSocket(url,{headers:{cookie}});sockets.push(ws);return ws as unknown as WebSocketLike}
  });
  clients.push(client);client.connect();
  return {client,permit:()=>{permit=true},sample:(f=foot)=>{client.sample(true,f.east,f.north,f.height,f.yaw);client.update(.6)}};
 }
 try{
  const a=guest('D-zodiac-a',false),b=guest('D-zodiac-b',true);
  await until(()=>a.client.transportKind==='ws'&&b.client.transportKind==='poll');
  a.sample();b.sample();
  await until(()=>!!a.client.zodiacActivity?.stones.some(s=>s.id==='ox'&&s.phase==='origin')&&!!b.client.zodiacActivity);
  const stone=a.client.zodiacActivity!.stones.find(s=>s.id==='ox')!;
  const intent={action:'pickup' as const,id:stone.id,revision:stone.revision};
  assert.equal(a.client.requestZodiacAction(intent),false);
  a.permit();a.sample();assert.equal(a.client.requestZodiacAction(intent),true);
  await until(()=>a.client.zodiacActivity?.carried[0]?.id==='ox'&&b.client.zodiacActivity?.stones.some(s=>s.id==='ox'&&s.phase==='held')===true);
  assert.equal(a.client.requestZodiacAction(intent),false,'old stone revision is not actionable');
  a.client.close();
  await until(()=>b.client.zodiacActivity?.stones.some(s=>s.id==='ox'&&s.phase==='dropped')===true);
  const drop=b.client.zodiacActivity!.stones.find(s=>s.id==='ox')!;
  assert.ok(drop.drop);assert.ok(drop.pickupLockedUntilMs);
  assert.equal(findZodiacAction(b.client.zodiacActivity,p,()=>true,drop.pickupLockedUntilMs!-1),undefined);
  await delay(Math.max(0,drop.pickupLockedUntilMs!-Date.now()+100));
  await until(()=>!!findZodiacAction(b.client.zodiacActivity,p,()=>true,Date.now()));
  const offer=findZodiacAction(b.client.zodiacActivity,p,()=>true,Date.now())!;
  b.permit();b.sample();assert.equal(b.client.requestZodiacAction(offer.intent),true);
  await until(()=>b.client.zodiacActivity?.carried[0]?.id==='ox');
  const held=b.client.zodiacActivity!.carried[0]!;
  b.sample({...foot,east:ring.east});
  assert.equal(b.client.requestZodiacAction({action:'deposit',...held}),true);
  await until(()=>b.client.zodiacActivity?.ringCount===1);
  assert.equal(runtime.authority.snapshot().ringCount,1);
  assert.equal(b.client.zodiacActivity!.carried.length,0);
  assert.equal(saved?.stones.find(s=>s.id==='ox')?.phase,'in-ring');
  console.log('D_ZODIAC_REAL '+JSON.stringify({ws:true,poll:true,pickup:true,disconnectDrop:true,lockRejected:true,repickup:true,deposit:true,ringCount:1,fixtureGeometry:true}));
 }finally{for(const c of clients)c.close();for(const s of sockets)s.terminate();await server.close();await rm(dir,{recursive:true,force:true})}
});

test('four native shared stone bridges retain exact original surveyed sites and require ready V/S',()=>{
 for(const id of ['snake','horse','rooster','dog'] as const){
  const pin=originalDeepSharedSites[id],{layer:area,...point}=pin.origin;
  const site={id,origin:pin.origin,stand:pin.stand,verb:'原有星石互动',available:true,authoredArt:false,reach:pin.reach,steps:pin.steps,prepared:0};
  const raw={domainId:area,domainRevision:7,ringCount:0,ring,carried:[],sites:[site],stones:[{id,revision:1,phase:'origin',origin:{area,...point}}]};
  const parse=(v:unknown)=>parseZodiacView(v,area,7);
  const view=parse(raw)!;
  assert.deepEqual(originalSharedOrigin(view,id),pin.origin);
  assert.equal(originalSharedOrigin(parse({...raw,sites:[{...site,stand:{...pin.stand,east:pin.stand.east+.01}}]}),id),undefined);
  assert.equal(originalSharedOrigin(parse({...raw,sites:[{...site,available:false}]}),id),undefined);
  assert.equal(originalSharedOrigin(parse({...raw,sites:[{...site,authoredArt:true}]}),id),undefined);
  assert.equal(findZodiacAction(view,pin.stand,()=>false,0),undefined);
  assert.deepEqual(findZodiacAction(view,pin.stand,(_,stone,kind)=>stone===id&&kind==='site',0)?.intent,{action:pin.steps?'prepare':'pickup',id,revision:1});
  const prepared=parse({...raw,sites:[{...site,prepared:pin.steps}]})!;
  assert.deepEqual(findZodiacAction(prepared,pin.stand,(_,stone,kind)=>stone===id&&kind==='site',0)?.intent,{action:'pickup',id,revision:1});
 }
});
