import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import type {IncomingMessage} from 'node:http';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {WebSocket} from 'ws';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createPresenceServer} from '../../src/presence/server';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {RECORD_BYTES} from '../../src/presence/protocol';
import {readScopedApertureSource} from '../../src/server/c-scoped-aperture-readiness';
import {prepareScopedNativeApertureSupport} from '../../src/server/c-scoped-native-aperture-support.mjs';
import {createIsolatedNativeApertureOwner} from '../../src/server/c-scoped-native-aperture-owner';
import {loadOriginalRiverCenter} from '../../src/client/engine/world/original-river-center';
import {originalRiverBankPins} from '../../src/client/engine/world/original-river-banks';
import {isolatedNativeApertureGrant,selectScopedNativeAperture} from '../../src/client/engine/world/scoped-native-aperture-selection';
import type {SupportSurfaceProvider} from '../../src/client/engine/physics/support';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function wait<T>(f:()=>T|undefined){for(let i=0;i<200;i++){const v=f();if(v!==undefined)return v;await delay(10);}throw Error('frame timeout');}
async function get(uri:string){const p=uri.split('?')[0]!;assert(p.startsWith('/models/'));return Uint8Array.from(await readFile(resolve('public'+p))).buffer;}
test('isolated real WS source owner, client exact preselection and same guest durable step gate', {timeout:20000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw4-native-c-ws-')),root=resolve('public/models'),source=readScopedApertureSource(root,'river');
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:true,previewCookie:true});
 const issuer=createServer((req,res)=>ledger.respond(req,res)),closed=prepareScopedNativeApertureSupport(root,source,'closed');
 let server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;const sockets:WebSocket[]=[];
 const domain=validatePresenceWorldDomains(defaultPresenceWorldDomains).get(source.domainId)!;
 const a=source.oldSafeFoot,b=source.boundary,len=Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height);
 const at=(d:number)=>({east:a.east+(b.east-a.east)*d/len,north:a.north+(b.north-a.north)*d/len,height:a.height+(b.height-a.height)*d/len,yaw:0});
 async function seed(){
  const addr=issuer.address();assert(addr&&typeof addr!=='string');
  const r=await fetch('http://127.0.0.1:'+addr.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  const cookie=r.headers.get('set-cookie')!.split(';')[0]!,req={headers:{cookie}} as IncomingMessage,owner={},bind=ledger.bind(req,owner)!;
  assert(ledger.commit(bind.principal,owner,bind.checkpoint,{domain:source.domainId,revision:1,foot:at(0)}));ledger.release(bind.principal,owner);
  return {cookie,id:bind.principal};
 }
 try{
  await new Promise<void>(r=>issuer.listen(0,'127.0.0.1',r));
  const guest=await seed(),other=await seed();
  server=await createPresenceServer({host:'127.0.0.1',port:0,anonymousGuest:ledger,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
   clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:at(0),supportsStep:(d,x,y)=>d===source.domainId&&closed.supportsStep(x,y)},
   mountedScopedNativeAperture:{modelsRoot:root,source,owner:createIsolatedNativeApertureOwner(source),generation:1,originalVisitorAllowed:id=>id===guest.id}});
  async function connect(cookie:string){
   const ws=new WebSocket('ws://127.0.0.1:'+server!.address().port+'/presence',{headers:{cookie}}),frames:any[]=[];sockets.push(ws);
   ws.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'native-c-fixture'}));
   const hello=await wait(()=>frames.find(f=>f.self));let seq=1;
   const step=async(d:number)=>{const foot=worldFootToPresenceLocal(domain,at(d))!,p=Buffer.alloc(RECORD_BYTES);p.writeUInt16LE(Math.round(foot.east*100),2);p.writeUInt16LE(Math.round(foot.north*100),4);p.writeUInt16LE(Math.round(foot.height*100),6);p.writeUInt16LE(seq++,10);ws.send(p);await delay(110);};
   return {ws,hello,step,frames};
  }
  const g=await connect(guest.cookie),no=await connect(other.cookie);
  const offer=g.hello.scopedNativeAperture;assert.equal(offer.group,'river');assert.equal(offer.principalId,guest.id);assert.equal(no.hello.scopedNativeAperture,undefined);
  // This is a CPU fixture for actual client source intake, not GPU proof.
  const banks=new Map(Object.values(originalRiverBankPins).map(p=>[p.chunkId,{domainId:source.domainId,sourceResource:p.support} as SupportSurfaceProvider]));
  const original=await loadOriginalRiverCenter(new AbortController().signal,banks,()=>undefined,get);
  const selection=await selectScopedNativeAperture({grant:isolatedNativeApertureGrant(offer.group,offer.principalId,offer.generation),original,signal:new AbortController().signal,fetchBytes:get});
  assert.equal(selection.openV.sha256,offer.openVisualSha256);
  await g.step(0);await g.step(.1);await g.step(.2);await g.step(.3);
  assert.equal(ledger.durableScopedEntries().length,0,'readiness before client selection acknowledgement must not grant');
  // Reset rejected presentation by returning to last certified foot.
  await g.step(.2);
  g.ws.send(JSON.stringify({type:'event',kind:'scoped-native-aperture-ready',group:offer.group,generation:offer.generation,openVisualSha256:selection.openV.sha256}));
  await delay(100);
  for(const d of [.2,.3,.4,.5,.6])await g.step(d);
  const entries=ledger.durableScopedEntries();assert.equal(entries.length,1);assert.equal(entries[0]!.principalId,guest.id);
  const cp=ledger.checkpointForPrincipal(guest.id)!;assert(Math.hypot(cp.foot!.east-at(.6).east,cp.foot!.north-at(.6).north)<.02);
  no.ws.send(JSON.stringify({type:'event',kind:'scoped-native-aperture-ready',group:offer.group,generation:offer.generation,openVisualSha256:selection.openV.sha256}));
  for(const d of [0,.1,.2,.3,.4])await no.step(d);
  assert.equal(ledger.durableScopedEntries().length,1);
  for(const d of [.5,.4,.3,.2,.1,0])await g.step(d);
  assert.equal(ledger.durableScopedEntries().length,0,'real same-guest return clears durable receipt');
 }finally{issuer.close();for(const ws of sockets)ws.terminate();if(server)await server.close();else ledger.close();closed.dispose();await rm(dir,{recursive:true,force:true});}
});
