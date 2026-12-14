/** Original mounted geometry + original Node + actual C local walking S.
 * Isolated protocol test starts at a west checkpoint; no browser admission,
 * live ledger, or assertion of a complete migrated visual world. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createWorldDomainTransferRouter} from '../../src/presence/world-domain-transfer-router';
import {composeMountedUndergroundRuntimes} from '../../src/presence/mounted-cable-policy';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {createUndergroundFirstShaftFileStore} from '../../src/presence/underground-first-shaft-runtime';
import {createReturnShaftFileStore} from '../../src/presence/underground-return-transport';
import {createInterlayerFileStore} from '../../src/presence/underground-interlayer-transport';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {createUndergroundWaterState} from '../../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {createMountedPresenceWestWalk} from '../../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {r30InterlayerLiftSite} from '../../tools/voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {createOriginalFirstShaftSupport,verifyOriginalFirstShaftSupport,originalFirstShaftSupportPin} from '../../src/client/engine/physics/original-first-shaft';
import {verifyOriginalReturnRoom,leaseOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
import {createOriginalMineReturnLink} from '../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalReturnUpper,originalReturnUpperPin,leaseOriginalReturnUpper} from '../../src/client/engine/physics/original-return-upper';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {idleFirstFallInput,isFirstFallBed} from '../../src/client/engine/world/first-fall-landing';
type P={east:number;north:number;height:number;yaw?:number};
const distance=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const bytes=(p:string)=>new Uint8Array(readFileSync(p)).buffer;
const domains=defaultPresenceWorldDomains;
function wire(domain:string,p:P,seq:number){
 const d=domains.find(d=>d.id===domain)!,q=worldFootToPresenceLocal(d,p);assert.ok(q);
 const b=Buffer.alloc(12);[0,Math.round(q.east*100),Math.round(q.north*100),Math.round(q.height*100),Math.round((p.yaw??0)*65536/(2*Math.PI))&65535,seq&65535].forEach((v,i)=>b.writeUInt16LE(v,i*2));return b;
}
async function wait<T>(f:()=>T|undefined,ms=5000):Promise<T>{const end=performance.now()+ms;while(performance.now()<end){const v=f();if(v!==undefined)return v;await delay(5);}throw Error('roundtrip wait timeout');}
test('actual original first shaft and return shaft authority with C exact mine walk',{timeout:90000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-underground-roundtrip-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 let time=Date.now(),night=false,seq=0,actionSeq=0,domain='west',revision=1;
 const now=()=>time,grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story}),rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail);
 const west=createMountedPresenceWestWalk({road,groups:[road.group,rail.group],assembly,readyAt:(e,n)=>road.terrainReadyAt(e,n),groundAt:(e,n)=>road.heightAt(e,n)});
 const firstStore=createUndergroundFirstShaftFileStore(dir),returnStore=createReturnShaftFileStore(dir);
 const host=createMountedPresenceUnderground({road,water:createUndergroundWaterState({dawnEpoch:time,now}),interlayer:{store:createInterlayerFileStore(dir),checkpoint:ledger.checkpointForPrincipal,now},firstShaft:{store:firstStore,nightWindowOpen:()=>night},returnShaft:{store:returnStore,supportsWest:west.supports}});
 assert.ok(host?.firstShaftPolicy&&host.returnShaftPolicy&&host.returnPort&&host.firstShaft);
 const first=host.firstShaftPolicy,ret=host.returnShaftPolicy,runtime=composeMountedUndergroundRuntimes(host.runtime,first.runtime,ret.runtime)!;
 const router=createWorldDomainTransferRouter({domains,principalForPeer:()=>undefined,authenticatedPrincipal:true,policies:[{accepts:(s,t)=>first.transfer.accepts(s,t)||ret.transfer.accepts(s,t),resolve:(r,id)=>ret.runtime.blocksMotion({principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now:now()})?ret.transfer.resolve(r,id):first.transfer.resolve(r,id)}]});
 const s=await verifyOriginalFirstShaftSupport(bytes('public'+originalFirstShaftSupportPin.uri)),support=createOriginalFirstShaftSupport(s,'roundtrip-first');
 const room=await verifyOriginalReturnRoom(bytes('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')),link=createOriginalMineReturnLink(room,'roundtrip-mine');
 const upper=await verifyOriginalReturnUpper(bytes('public'+originalReturnUpperPin.uri)),index=new SupportIndex();
 const releases=[support.lease(index),leaseOriginalReturnRoom(index,room,'roundtrip-mine'),index.registerSurface(link.provider),leaseOriginalReturnUpper(index,upper,'roundtrip-upper')];
 let server:Awaited<ReturnType<typeof createPresenceServer>>|undefined,socket:WebSocket|undefined;
 const frames:any[]=[];let walked=0,frameCount=0,samples=0;
 try{
  assert.ok(west.supports(host.firstShaft.winch));assert.ok(west.supports(host.returnPort.foot('west')));
  server=await createPresenceServer({host:'127.0.0.1',port:0,now,wallNow:now,worldDomains:domains,defaultWorldDomain:'town',worldDomainEndpoints:[{domainId:'west',path:'/presence-west'},{domainId:'underground/mine',path:'/presence-mine'}],anonymousGuest:ledger,clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:(d,a,b,elapsed)=>d==='west'?west.supportsStep(a,b):host.supportsStep(d,a,b,elapsed)},undergroundRuntime:runtime,resolveWorldDomainTransfer:router,connectionLog(){}});
  const base='http://127.0.0.1:'+server.address().port,issued=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issued.status,204);
  const cookie=issued.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  const start={...host.firstShaft.winch,yaw:0};
  assert.ok(ledger.commit(binding.principal,owner,binding.checkpoint,{domain,revision,foot:{east:start.east,north:start.north,height:start.height,yaw:0}}));ledger.release(binding.principal,owner);
  socket=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});socket.on('message',(b,bin)=>{if(!bin)frames.push(JSON.parse(b.toString()));});await once(socket,'open');
  socket.send(JSON.stringify({type:'join',name:'D-actual-shaft-cycle'}));await wait(()=>frames.find(x=>x.type==='join'&&x.self));
  const latest=()=>frames.filter(x=>x.kind==='underground-runtime'&&x.state.domainId===domain&&x.state.domainRevision===revision).at(-1)?.state;
  async function sample(p:P,elapsed=100){
   time+=elapsed;const mark=frames.length;socket!.send(wire(domain,p,++seq));
   const echo=await wait(()=>frames.slice(mark).find(x=>x.type==='world-domain-foot'&&x.domain===domain&&x.revision===revision),1500).catch(()=>{throw Error('source walk rejected '+JSON.stringify({domain,p,tail:frames.slice(-3)}));});
   assert.ok(distance(echo.foot,p)<.012);samples++;return echo.foot as P;
  }
  async function action(intent:any,offer?:any){
   const prev=latest()?.version??0;socket!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++actionSeq,intent,...(offer?{expectedDeparture:offer}:{})}));
   return wait(()=>{const s=latest();return s&&s.version>prev&&(!offer||s.departureAck?.sequence===actionSeq)?s:undefined;});
  }
  async function travel(sim:LocalWalkSim,target:P){
   let i=0;
   while(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)>.005&&i<4000){
    const p=sim.pose,dx=target.east-p.east,dn=target.north-p.north,d=Math.hypot(dx,dn),m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
    const q=sim.update(1/60,{...idleFirstFallInput,forward:dn/d*m,right:dx/d*m});
    walked+=Math.hypot(q.east-p.east,q.north-p.north);frameCount++;i++;
    assert.equal(sim.blockedCount,0,JSON.stringify({domain,target,q}));
    if(i%6===0)await sample(q);
   }
   assert.ok(i<4000);await sample(sim.pose);
  }
  async function transfer(target:string,id:string){
   socket!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId:id,targetDomain:target}));
   return wait(()=>frames.find(x=>x.type==='world-domain-transfer-result'&&x.requestId===id));
  }
  await sample(start);const closed=await wait(()=>latest());assert.equal(closed.firstShaft.coverOpen,false);
  await action({action:'first-shaft',operation:'crank',expectedRevision:0});assert.equal(latest().firstShaft.coverOpen,false);
  night=true;
  for(let i=0;i<82&&!latest().firstShaft.coverOpen;i++){await sample(start);await action({action:'first-shaft',operation:'crank',expectedRevision:0});}
  assert.equal(latest().firstShaft.coverOpen,true);support.syncAcceptedCover(true);
  const westSim=new LocalWalkSim(start,index);westSim.setDomainId(domain);
  const approach=[...support.approaches].sort((a,b)=>distance(a,start)-distance(b,start))[0]!;
  await travel(westSim,approach);
  time+=1100;await sample(westSim.pose);const firstOffer=await wait(()=>latest()?.departures?.find((x:any)=>x.kind==='first-shaft'));
  assert.ok(firstOffer);let state=await action({action:'first-shaft',operation:'depart',expectedRevision:firstOffer.expectedRevision},firstOffer);assert.equal(state.departureAck.accepted,true);
  assert.equal((await transfer('underground/mine','roundtrip-early-1')).kind,'rejected');
  time+=25001;await wait(()=>latest()?.protectedMotion?.arrival??undefined);
  const down=await transfer('underground/mine','roundtrip-first-1');assert.equal(down.kind,'accepted',JSON.stringify(down));domain=down.domain;revision=down.revision;seq++; // server consumed one sequence for the accepted landing
  assert.equal(revision,2);assert.equal(down.landing.height,-90);
  const liftRuntime=host.transport?.runtime;assert.ok(liftRuntime);
  const upper=r30InterlayerLiftSite.upper.foot;
  const liftContext={principalId:binding.principal,domainId:domain,domainRevision:revision,foot:{...upper,yaw:0},now:time};
  const offersAt=(foot:typeof down.landing&{yaw:number})=>liftRuntime.protectedDepartures?.({...liftContext,foot})??[];
  const liftOffers=offersAt({...upper,yaw:0});
  assert.ok(liftOffers.some(x=>x.kind==='lift'&&x.mode==='board'&&x.targetDomain==='underground/mine-2'),JSON.stringify({upper,liftOffers}));
  const naturalApproach={east:7.5152767949765416,north:149.04687964839765,height:-91,yaw:0};
  const approachOffers=offersAt(naturalApproach);
  assert.ok(approachOffers.some(x=>x.kind==='lift'&&x.mode==='board'&&x.targetDomain==='underground/mine-2'),JSON.stringify({naturalApproach,approachOffers}));
  const observedReturnFoot={east:-123.90391701717999,north:178.6246182205835,height:-89.36700285539132,yaw:1.952364774250477};
  const returnProbe={...liftContext,foot:observedReturnFoot};
  const returnProbeSnapshot=ret.snapshot(returnProbe);
  assert.equal(first.hasMineArrival(binding.principal),true);
  assert.ok(Math.abs(host.survey.mineFloor(observedReturnFoot.east,observedReturnFoot.north)!-observedReturnFoot.height)<.035);
  assert.equal(host.returnPort.supportsDeparture({...observedReturnFoot,domainId:'underground/mine'}),true);
  assert.equal(returnProbeSnapshot?.boardReady,true,JSON.stringify({observedReturnFoot,returnProbeSnapshot}));
  const sim=new LocalWalkSim(down.landing,index);sim.setDomainId(domain);
  for(let i=0;i<120;i++){sim.update(1/60,idleFirstFallInput);if(sim.pose.grounded&&isFirstFallBed(domain,sim.pose))break;}
  assert.ok(sim.pose.grounded&&isFirstFallBed(domain,sim.pose));await sample(sim.pose);
  for(const p of link.waypoints.slice(1))await travel(sim,p);
  assert.ok(distance(sim.pose,host.returnPort.foot('underground/mine'))<.4);
  time+=1100;await sample(sim.pose);const returnOffer=await wait(()=>latest()?.departures?.find((x:any)=>x.kind==='return-shaft'));
  assert.equal(returnOffer.mode,'board');state=await action({action:'return-shaft',operation:'depart',expectedRevision:returnOffer.expectedRevision},returnOffer);assert.equal(state.departureAck.accepted,true);
  assert.equal((await transfer('west','roundtrip-early-2')).kind,'rejected');
  time+=25001;await wait(()=>latest()?.protectedMotion?.arrival??undefined);
  const up=await transfer('west','roundtrip-return-1');assert.equal(up.kind,'accepted',JSON.stringify(up));assert.equal(up.revision,3);
  assert.ok(distance(up.landing,host.returnPort.foot('west'))<.001);
  const floor=index.query({...up.landing,domainId:'west',heightH:up.landing.height+.05,maxDrop:.1});assert.ok(floor&&Math.abs(floor.topH-up.landing.height)<.025);
  assert.equal(ledger.checkpointForPrincipal(binding.principal)?.domain,'west');assert.equal(ledger.checkpointForPrincipal(binding.principal)?.revision,3);
  assert.equal(first.hasMineArrival(binding.principal),true);assert.equal(ret.dock(),'west');
  console.log('D_UNDERGROUND_ROUNDTRIP '+JSON.stringify({originalAuthority:true,westCheckpointFixture:true,firstFallMs:25000,returnMs:25000,revision:3,walked,frameCount,samples,earlyTransfersRejected:2,realBrowser:false}));
 }finally{socket?.terminate();await server?.close();for(const r of releases.reverse())r();host.dispose();assembly.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});

test('actual mounted lift roundtrip preserves the first-mine return-shaft boarding offer',{timeout:90000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'uw-underground-deep-lift-'));
 let time=1797232200000,checkpoint:any;
 const principal='a'.repeat(32),upper=r30InterlayerLiftSite.upper.foot,lower=r30InterlayerLiftSite.lower.foot;
 checkpoint={domain:'underground/mine',revision:1,foot:{...upper,yaw:0}};
 const now=()=>time,firstStore=createUndergroundFirstShaftFileStore(dir);
 firstStore.save({version:1,revision:1,lastTripId:1,entry:{well:{kind:'open',openedBy:principal,firstFallPending:false},players:[{playerId:principal,mode:'survival',hasEntered:true}]}});
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const host=createMountedPresenceUnderground({road,water:createUndergroundWaterState({dawnEpoch:time,now}),inventory:createUndergroundInventoryStore(dir),interlayer:{store:createInterlayerFileStore(dir),checkpoint:()=>checkpoint,now},
  firstShaft:{store:firstStore,nightWindowOpen:()=>true},returnShaft:{store:createReturnShaftFileStore(dir),supportsWest:()=>true}});
 if(host===undefined)throw Error('mounted deep-lift host unavailable');
 const mountedHost=host;
 if(!mountedHost.transport||!mountedHost.firstShaftPolicy||!mountedHost.returnShaftPolicy)throw Error('mounted deep-lift fixture not ready');
 const runtime=composeMountedUndergroundRuntimes(mountedHost.runtime,mountedHost.firstShaftPolicy.runtime,mountedHost.returnShaftPolicy.runtime)!;
 try{
  async function ride(from:string,to:string,revision:number,foot:typeof upper){
   const c={principalId:principal,domainId:from,domainRevision:revision,foot:{...foot,yaw:0},now:time};
   const offers=mountedHost.transport!.runtime.protectedDepartures?.(c)??[];
   assert.ok(offers.some(x=>x.kind==='lift'&&x.mode==='board'&&x.targetDomain===to),JSON.stringify({from,to,foot,offers}));
   assert.equal(await mountedHost.transport!.runtime.action(c,{action:'lift',operation:'depart',targetDomain:to}),true);
   time+=25001;
   const result=await mountedHost.transport!.transfer.resolve({playerId:'probe-peer',principalId:principal,requestId:'deep-'+revision,sourceDomain:from,sourceRevision:revision,acceptedPose:c.foot,targetDomain:to},principal);
   if(result.kind!=='accepted')throw Error('lift transfer rejected '+JSON.stringify(result));
   checkpoint={domain:to,revision:revision+1,foot:result.landing};mountedHost.transport!.runtime.tick?.();
   const arrived={principalId:principal,domainId:to,domainRevision:revision+1,foot:result.landing,now:time};
   mountedHost.transport!.runtime.snapshot(arrived);
  }
  await ride('underground/mine','underground/mine-2',1,upper);
  await ride('underground/mine-2','underground/mine',2,lower);
  time+=600_000; // Match the natural route's multi-minute traversal clock before the return-gate query.
  const contactFrom={east:-86.05,north:182.09,height:-91},contactTo={east:-86.53,north:182.19,height:-91};
  const contact=mountedHost.survey.resolveMineStep(contactFrom,contactTo,'crouching');
  assert.equal(contact?.posture,'crouching','measured return-gallery segment uses the reduced capsule');
  assert.equal(mountedHost.supportsStep('underground/mine',contactFrom,contactTo,.1),true,'actual 0.49m/100ms supported crouch step is accepted');
  const secondContactFrom={east:-86.44,north:182.17,height:-91},secondContactTo={east:-85.82,north:182.04,height:-91};
  assert.equal(mountedHost.survey.resolveMineStep(secondContactFrom,secondContactTo,'crouching')?.posture,'crouching','natural upper-shaft approach uses the same mounted reduced capsule');
  assert.equal(mountedHost.supportsStep('underground/mine',secondContactFrom,secondContactTo,.1),true,'actual 0.63m/100ms supported approach at the recorded wire cadence is accepted');
  assert.equal(mountedHost.supportsStep('underground/mine',contactFrom,{...contactTo,east:contactTo.east-.6},.1),false,'crouch speed envelope still rejects an over-budget move');
  const observed={east:-123.90391701717999,north:178.6246182205835,height:-89.36700285539132,yaw:1.952364774250477};
  const context={principalId:principal,domainId:'underground/mine',domainRevision:3,foot:observed,now:time};
  const state=runtime.snapshot(context) as any;
  console.log('D_POST_LIFT_RETURN_GATE '+JSON.stringify({lift:state.lift,returnShaft:state.returnShaft,passageFloor:mountedHost.survey.mineFloor(observed.east,observed.north),departureSupport:mountedHost.returnPort?.supportsDeparture({...observed,domainId:'underground/mine'})}));
  assert.equal(state.returnShaft?.eligible,true);assert.equal(state.returnShaft?.boardReady,true,JSON.stringify(state.returnShaft));
 }finally{mountedHost.dispose();road.group.removeFromParent();await rm(dir,{recursive:true,force:true});}
});
