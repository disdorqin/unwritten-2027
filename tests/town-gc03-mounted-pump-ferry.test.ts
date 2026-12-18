import assert from 'node:assert/strict';
import {readOriginalPump} from '../src/client/engine/network/original-pump-wire';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createUndergroundFirstShaftFileStore} from '../src/presence/underground-first-shaft-runtime';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {pumpHouseActionFootAt,pumpHouseAimAt} from '../tools/voxel-tavern/town-blockout/underground-pump-house-scene';
import {c2PumpHouseFixtureSceneSite} from '../tools/voxel-tavern/town-blockout/town-c2-r30-pump-house-adapter';
import {secondMineToWorld,secondMineWorldFrame,secondMineDomainId} from '../src/shared/underground-second-mine-presence-domain';
import {secondMineAnchors} from '../src/shared/underground-second-mine-layout';
import {createAnonymousGuestLedger,type GuestCheckpoint} from '../src/presence/anonymous-guest-ledger';
import {createPresenceServer} from '../src/presence/server';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {RECORD_BYTES} from '../src/presence/protocol';
import {townDayMs} from '../src/shared/town-night-window';
import {WebSocket} from 'ws';
import {once} from 'node:events';
import type {IncomingMessage,ServerResponse} from 'node:http';
test('actual C2 pump action feet and ferry docks, durable water/stamina and ferry receipt',{timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gc03-pump-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 let now=1795850000000,revision=1;const dawn=now,domainId=secondMineDomainId;
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});t.after(()=>ledger.close());
 let cookie='';const response={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(){return this;},end(){}};
 ledger.respond({method:'POST',headers:{'x-unwritten-guest':'1'},url:'/presence/guest'} as unknown as IncomingMessage,response as unknown as ServerResponse);
 const owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(binding);const principalId=binding.principal;
 const inv=createUndergroundInventoryStore(dir),store=createUndergroundFirstShaftFileStore(dir);
 store.save({version:1,revision:1,lastTripId:1,entry:{well:{kind:'open',openedBy:principalId,firstFallPending:false},players:[{playerId:principalId,mode:'survival',hasEntered:true}]}});
 inv.grantPickaxeOnce(principalId);
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 let checkpoint:GuestCheckpoint|undefined,liveLedger=false;
 const host=createMountedPresenceUnderground({road,water,inventory:inv,firstShaft:{store,nightWindowOpen:()=>true},interlayer:{store:{load:()=>undefined,save:()=>{}},checkpoint:id=>liveLedger?ledger.checkpointForPrincipal(id):checkpoint,now:()=>now}});
 assert.ok(host?.pumpFerry);t.after(()=>host.dispose());
 const r=host.pumpFerry.runtime,site={...secondMineToWorld(c2PumpHouseFixtureSceneSite),domainId,yaw:secondMineWorldFrame.yaw+c2PumpHouseFixtureSceneSite.yaw};
 const p=pumpHouseActionFootAt(site,'pump'),aim=pumpHouseAimAt(site,'pump');
 let foot={...p,yaw:Math.atan2(aim.east-p.east,aim.north-p.north)};
 const ctx=()=>({principalId,domainId,domainRevision:revision,now,foot});
 const s=()=>r.snapshot(ctx()) as any;
 const projection=()=>readOriginalPump({...s(),domainId,playerId:principalId},domainId);
 const pump=()=>{const v=projection();assert(v);return r.action(ctx(),{action:'pump',role:'pump',hold:true,expectedRevision:v.revision});};
 assert.ok(host.supportsStep(domainId,foot,foot),'actual pump standing foot');
 assert.equal(await r.action({...ctx(),foot:{...foot,yaw:foot.yaw+Math.PI}},{action:'pump',role:'pump',hold:true,expectedRevision:0}),false);
 assert.equal(await pump(),true,'actual pump aim');
 for(let i=0;i<13;i++){now+=400;assert.equal(await pump(),true);}
 assert.equal(s().pump.snapshot.stage,'jammed');assert.equal(projection()?.stage,'jammed');assert.equal(projection()?.river.level,'mid');assert.ok(s().pump.passageOpen);assert.equal(water.tonight().level,'mid');assert.ok(inv.undergroundStamina(principalId,now)<90);
 const near=secondMineToWorld({...secondMineAnchors.nearPier,height:0}),far=secondMineToWorld({...secondMineAnchors.farPier,height:0});
 assert.ok(host.supportsStep(domainId,near,near));assert.ok(host.supportsStep(domainId,far,far));
 foot={...near,yaw:0};checkpoint={domain:domainId,revision,foot};
 const act=(operation:string)=>r.action(ctx(),{action:'ferry',operation,expectedRevision:s().ferry.revision});
 assert.equal(await act('board'),true);assert.equal(await act('pole'),true);assert.equal(await act('travel'),true);
 assert.equal(await act('disembark'),false);assert.equal(r.allowsTransfer(ctx(),domainId),false);
 now+=6000;r.tick?.();assert.equal(s().ferry.progress,1);assert.equal(await act('disembark'),true);
 const landing=r.transportLanding?.(ctx(),domainId);assert.deepEqual(landing,{...far,yaw:0});
 assert.deepEqual(r.protectedArrival?.(ctx()),{kind:'ferry',tripId:s().ferry.revision,targetDomain:domainId,foot:landing});
 assert.equal(r.protectedArrival?.({...ctx(),principalId:'f'.repeat(32)}),undefined);
 revision++;foot=landing!;checkpoint={domain:domainId,revision,foot};r.tick?.();assert.equal(s().ferry.state,'far-docked');
 assert.equal(createUndergroundInventoryStore(dir).ferrySnapshot()?.dock,'far');
 for(const role of ['open-cover','strike-blockage','strike-blockage','strike-blockage','reset-lever'] as const){
  const p=pumpHouseActionFootAt(site,role),aim=pumpHouseAimAt(site,role);
  foot=role==='open-cover'?{east:126.90,north:156.41,height:-140,yaw:3.921422712835291}
   :{...p,yaw:Math.atan2(aim.east-p.east,aim.north-p.north)};now+=400;
  assert.ok(host.supportsStep(domainId,foot,foot),role+' foot');
  if(role==='open-cover'){
   const intent={action:'pump',role,hold:false,expectedRevision:s().pump.snapshot.revision};
   assert.equal(await r.action({...ctx(),foot:{...foot,yaw:foot.yaw+Math.PI}},intent),false,'facing away remains blocked');
   assert.equal(s().pump.snapshot.stage,'jammed');
  }
  assert.equal(await r.action(ctx(),{action:'pump',role,hold:false,expectedRevision:s().pump.snapshot.revision}),true,role);
 }
 assert.equal(s().pump.snapshot.stage,'running');assert.equal(s().pump.snapshot.repairedJams,1);
 now+=60000;r.tick?.();assert.equal(water.tonight().level,'high');assert.equal(s().ferry.state,'stopped');
 // Actual persistent WS from the certified far pier, on the next natural mid-water night.
 now=dawn+townDayMs+1000;r.tick?.();assert.equal(water.tonight().level,'mid');
 revision=binding.checkpoint.revision+1;
 assert.ok(ledger.commit(principalId,owner,binding.checkpoint,{domain:domainId,revision,foot:{...far,yaw:0}}));ledger.release(principalId,owner);liveLedger=true;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mine2',domainId}],now:()=>now,wallNow:()=>now,ceremonyStartAt:0,anonymousGuest:ledger,undergroundRuntime:r,
  mountedGuestMotion:{initialFoot:{...far,yaw:0},supportsStep:(d,a,b,e)=>host.supportsStep(d,a,b,e)}});
 let ws:WebSocket|undefined;
 try{
  const frames:any[]=[];
  const wait=async(f:()=>any)=>{for(let i=0;i<400;i++){const v=f();if(v!==undefined)return v;await new Promise(r=>setTimeout(r,10));}throw Error('WS timeout '+JSON.stringify(frames.slice(-4)));};
  const state=()=>frames.filter(f=>f.kind==='underground-runtime').at(-1)?.state;
  ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/presence',{headers:{cookie}});ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'mounted-ferry'}));const hello=await wait(()=>frames.find(x=>x.self));assert.equal(hello.worldDomain,domainId);
  const q=worldFootToPresenceLocal(defaultPresenceWorldDomains.find(d=>d.id===domainId)!,far)!;
  const record=Buffer.alloc(RECORD_BYTES);record.writeUInt16LE(Math.round(q.east*100),2);record.writeUInt16LE(Math.round(q.north*100),4);record.writeUInt16LE(Math.round(q.height*100),6);record.writeUInt16LE(1,10);now+=100;ws.send(record);await wait(()=>state());
  let seq=0;
  async function action(operation:string){const v=state().version;ws!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++seq,intent:{action:'ferry',operation,expectedRevision:state().ferry.revision}}));return wait(()=>state()?.version>v?state():undefined);}
  async function transfer(requestId:string){ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain:domainId}));return wait(()=>frames.find(f=>f.type==='world-domain-transfer-result'&&f.requestId===requestId));}
  assert.equal((await action('board')).ferry.state,'far-boarded');assert.equal((await action('pole')).ferry.state,'far-ready');assert.equal((await action('travel')).ferry.state,'traveling-to-near');
  assert.equal((await transfer('ferry-early-01')).kind,'rejected');
  now+=6000;await wait(()=>state()?.ferry.progress===1?state():undefined);
  const exit=await action('disembark');assert.equal(exit.ferryExitReady,true);
  assert.deepEqual(exit.protectedMotion.arrival,{kind:'ferry',tripId:exit.ferry.revision,targetDomain:domainId,foot:{...near,yaw:0}});
  const arrived=await transfer('ferry-arrive-01');assert.equal(arrived.kind,'accepted',JSON.stringify(arrived));assert.deepEqual(arrived.landing,{...near,yaw:0});
  assert.equal(ledger.checkpointForPrincipal(principalId)?.revision,revision+1);
  assert.equal(inv.ferrySnapshot()?.dock,'near');
 }finally{ws?.terminate();await server.close();}

});
