import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../src/presence/server';
import {createAnonymousGuestLedger} from '../src/presence/anonymous-guest-ledger';
import {createInterlayerFileStore} from '../src/presence/underground-interlayer-transport';
import {createReturnShaftFileStore} from '../src/presence/underground-return-transport';
import {createUndergroundFirstShaftFileStore} from '../src/presence/underground-first-shaft-runtime';
import {createUndergroundInventoryStore} from '../src/presence/underground-inventory-store';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {composeMountedUndergroundRuntimes} from '../src/presence/mounted-cable-policy';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {createMountedPresenceWestWalk} from '../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {createTownRailway} from '../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../src/presence/world-domain-registry';
import {createWorldDomainTransferRouter} from '../src/presence/world-domain-transfer-router';
import {RECORD_BYTES} from '../src/presence/protocol';
type P={east:number;north:number;height:number;yaw:number};
test('GC01 actual mounted shaft, original geometry, durable WS transfer and private inventory snapshot',{timeout:180000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'unwritten-gc01-'));
 let now=1795850000000,night=false;
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=createTownRailway(grid,()=>now),branch=buildCraterRailExtension(grid,road,rail.route.points),assembly=port.attach(road,branch);
 const west=createMountedPresenceWestWalk({road,groups:[road.group,branch.group],assembly,groundAt:road.heightAt,readyAt:road.terrainReadyAt});
 const water=createUndergroundWaterState({dawnEpoch:now,now:()=>now});
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
 const inventory=createUndergroundInventoryStore(dir);
 const host=createMountedPresenceUnderground({road,water,inventory,returnShaft:{store:createReturnShaftFileStore(dir),supportsWest:west.supports},interlayer:{store:createInterlayerFileStore(dir),checkpoint:ledger.checkpointForPrincipal,now:()=>now},firstShaft:{store:createUndergroundFirstShaftFileStore(dir),nightWindowOpen:()=>night}});
 assert.ok(host?.firstShaftPolicy&&host.firstShaft&&host.gameplay&&host.transport,'real installation must include all authority ports');
 assert.ok(host.returnShaftPolicy&&host.returnPort,'real return shaft installed');
 const returnPolicy=host.returnShaftPolicy,returnPort=host.returnPort;
 const shaft=host.firstShaft;
 const runtime=composeMountedUndergroundRuntimes(host.runtime,host.firstShaftPolicy.runtime,returnPolicy.runtime,host.gameplay.runtime)!;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
  worldDomainEndpoints:[{path:'/presence-west',domainId:'west'}],now:()=>now,wallNow:()=>now,ceremonyStartAt:0,anonymousGuest:ledger,
  mountedGuestMotion:{initialFoot:{...shaft.winch,yaw:0},supportsStep:(d,a,b,elapsed)=>d==='west'?west.supportsStep(a,b):host.supportsStep(d,a,b,elapsed)},
  undergroundRuntime:runtime,resolveWorldDomainTransfer:createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,authenticatedPrincipal:true,principalForPeer:()=>undefined,policies:[host.transfer,host.transport.transfer,{accepts:(s,t)=>host.firstShaftPolicy!.transfer.accepts(s,t)||returnPolicy.transfer.accepts(s,t),resolve:(r,id)=>returnPolicy.runtime.blocksMotion({principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now})?returnPolicy.transfer.resolve(r,id):host.firstShaftPolicy!.transfer.resolve(r,id)}]})});
 let ws:WebSocket|undefined;
 const frames:any[]=[];const url='http://127.0.0.1:'+server.address().port;
 const wait=async(f:()=>any)=>{for(let i=0;i<400;i++){const v=f();if(v!==undefined)return v;await new Promise(r=>setTimeout(r,8));}throw Error('event timeout '+JSON.stringify(frames.slice(-4)));};
 const state=()=>frames.filter(f=>f.kind==='underground-runtime').at(-1)?.state;
 let seq=0,actionSeq=0,revision=1;
 async function pose(d:string,p:P){
  const domain=defaultPresenceWorldDomains.find(x=>x.id===d)!,q=worldFootToPresenceLocal(domain,p)!;
  const b=Buffer.alloc(RECORD_BYTES);b.writeUInt16LE(Math.round(q.east*100),2);b.writeUInt16LE(Math.round(q.north*100),4);b.writeUInt16LE(Math.round(q.height*100),6);b.writeUInt16LE(Math.round(((p.yaw/(Math.PI*2)+1)%1)*65536)%65536,8);b.writeUInt16LE(++seq,10);
  const n=frames.length;now+=100;ws!.send(b);return wait(()=>frames.slice(n).find(f=>f.type==='world-domain-foot'&&f.revision===revision));
 }
 async function action(intent:Record<string,unknown>){const v=state()?.version??0;ws!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++actionSeq,intent}));return wait(()=>state()?.version>v?state():undefined);}
 async function transfer(requestId:string,targetDomain:string){ws!.send(JSON.stringify({type:'event',kind:'world-domain-transfer',requestId,targetDomain}));return wait(()=>frames.find(f=>f.type==='world-domain-transfer-result'&&f.requestId===requestId));}
 try{
  const issue=await fetch(url+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);
  const cookie=issue.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  // Only the starting checkpoint is seeded at the real winch; subsequent
  // foot updates, opening, transport, inventory and CAS use production owners.
  const initial={...shaft.winch,yaw:0};assert.ok(west.supports(initial));
  assert.ok(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'west',revision:1,foot:initial}));ledger.release(binding.principal,owner);
  ws=new WebSocket(url.replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'mounted-shaft-gc01'}));await wait(()=>frames.find(x=>x.self));
  await pose('west',initial);assert.equal((await action({action:'first-shaft',operation:'crank',expectedRevision:0})).firstShaft.coverOpen,false);
  assert.equal(state().firstShaft.winch,null);
  night=true;now+=100;
  const crank=await action({action:'first-shaft',operation:'crank',expectedRevision:0});
  assert.deepEqual(crank.firstShaft.winch.handle,{east:shaft.winch.east,north:shaft.winch.north,height:shaft.winch.height});
  now+=100;assert.equal((await action({action:'first-shaft',operation:'crank',expectedRevision:0})).firstShaft.winch.turns,.04);
  assert.equal((await action({action:'first-shaft',operation:'release',expectedRevision:0})).firstShaft.winch.turns,0);
  for(let i=0;i<82&&!state()?.firstShaft.coverOpen;i++){
   now+=100;if(i%12===0)await pose('west',initial);
   await action({action:'first-shaft',operation:'crank',expectedRevision:state().firstShaft.revision});
  }
  assert.equal(state().firstShaft.coverOpen,true);
  const ring=[...shaft.approaches].sort((a,b)=>Math.hypot(a.east-initial.east,a.north-initial.north)-Math.hypot(b.east-initial.east,b.north-initial.north)).find(q=>west.supportsStep(initial,q)&&!shaft.blocksStep(initial,q,true));
  assert.ok(ring,'supported short walk from the crank to the actual shaft rim');
  const steps=Math.ceil(Math.hypot(ring.east-initial.east,ring.north-initial.north)/.25);
  for(let i=1;i<=steps;i++){const t=i/steps;await pose('west',{east:initial.east+(ring.east-initial.east)*t,north:initial.north+(ring.north-initial.north)*t,height:initial.height+(ring.height-initial.height)*t,yaw:0});}
  const depart=await action({action:'first-shaft',operation:'depart',expectedRevision:state().firstShaft.revision});assert.ok(depart.firstShaft.receipt,JSON.stringify(depart));
  assert.deepEqual(depart.protectedTrip,{kind:'first-shaft',tripId:depart.firstShaft.receipt.id,sourceDomain:'west',sourceRevision:revision,targetDomain:'underground/mine',elapsedMs:0,travelMs:25000});
  assert.equal((await transfer('gc01-shaft-early-01','underground/mine')).kind,'rejected');
  now+=25000;await new Promise(r=>setTimeout(r,120));
  const result=await transfer('gc01-shaft-arrive-01','underground/mine');assert.equal(result.kind,'accepted',JSON.stringify(result));assert.equal(result.revision,2);revision=2;
  assert.deepEqual(result.landing,{east:shaft.pool.east,north:shaft.pool.north,height:shaft.pool.height,yaw:0});
  const privateState=await wait(()=>state()?.domainId==='underground/mine'&&state().pickaxe?state():undefined);
  assert.equal(privateState.held,null);assert.equal(privateState.pickaxe.claimed,false);assert.equal(privateState.snowCombat.gatherSiteIds.length,6);assert.equal(privateState.mining.targets.length,6);
  assert.equal(host.firstShaftPolicy.hasMineArrival(binding.principal),true);
  seq++;await pose('underground/mine',{...shaft.pool,height:-91.2,yaw:0});
  assert.ok(ledger.checkpointForPrincipal(binding.principal)?.domain==='underground/mine');
  const survey=host.survey;assert.ok(survey.pickaxe&&survey.ore.kind==='ready'&&survey.mineSnow?.length===6);
  let foot:P={...shaft.pool,height:-91.2,yaw:0},walked=0;
  function yawToward(p:P,target:{east:number;north:number}){return Math.atan2(target.east-p.east,target.north-p.north);}
  async function walk(target:{east:number;north:number;height:number},aim:{east:number;north:number}){
   type Node={x:number;z:number;p:{east:number;north:number;height:number};cost:number;priority:number;prev?:Node};
   const from=survey.toLocal(foot)!,to=survey.toLocal(target)!;
   const root:Node={x:from[0],z:from[2],p:foot,cost:0,priority:0},queue=[root],best=new Map<string,number>();let goal:Node|undefined;
   const edge=(a:Node,p:{east:number;north:number})=>{
    const m=survey.resolveMineStep(a.p,p,'standing')??survey.resolveMineStep(a.p,p,'crouching');
    if(!m)return;const q={east:Math.round(m.foot.east*100)/100,north:Math.round(m.foot.north*100)/100,height:Math.round(m.foot.height*100)/100};
    return host!.supportsStep('underground/mine',a.p,q,.4)?{...m,foot:q}:undefined;
   };
   for(let i=0;queue.length&&i<18000;i++){
    queue.sort((a,b)=>b.priority-a.priority);const a=queue.pop()!,d=Math.hypot(a.x-to[0],a.z-to[2]);
    if(d<=.82){const last=edge(a,target);if(last){goal={x:to[0],z:to[2],p:last.foot,cost:a.cost+d,priority:0,prev:a};break;}}
    const gx=Math.round(a.x/.5),gz=Math.round(a.z/.5);
    for(const [dx,dz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
     const x=(gx+dx)*.5,z=(gz+dz)*.5,step=Math.hypot(x-a.x,z-a.z);if(step<.0001||step>.86)continue;
     const cost=a.cost+step,key=x+'/'+z;if(cost>=(best.get(key)??Infinity)-1e-9)continue;
     const p=survey.toWorld([x,-91,z]);if(!p)continue;const m=edge(a,p);if(!m)continue;best.set(key,cost);
     queue.push({x,z,p:m.foot,cost,priority:cost+Math.hypot(x-to[0],z-to[2]),prev:a});
    }
   }
   assert.ok(goal,'no actual route '+JSON.stringify({from,to}));const path:Node[]=[];for(let n:Node|undefined=goal;n?.prev;n=n.prev)path.push(n);
   for(const n of path.reverse()){
    now+=300;const f={...n.p,yaw:yawToward(foot,n.p)};const accepted=await pose('underground/mine',f);foot=accepted.foot;walked++;
   }
   now+=300;const aimed=await pose('underground/mine',{...foot,yaw:yawToward(foot,aim)});foot=aimed.foot;
  }
  await walk(survey.pickaxe.approach,survey.pickaxe.aim);
  const picked=await action({action:'pickaxe',operation:'claim',siteId:survey.pickaxe.siteId});assert.equal(picked.held,'pickaxe',JSON.stringify({foot,pickaxe:survey.pickaxe,picked}));assert.equal(picked.pickaxe.claimed,true);
  const ore=survey.ore.ordinary[0];await walk(ore.foot,ore.target.at);
  for(let i=1;i<=3;i++){now+=400;await pose('underground/mine',foot);const hit=await action({action:'mining',operation:'strike',targetId:ore.target.id});assert.equal(hit.mining.targets.find((t:any)=>t.id===ore.target.id).hits,i,JSON.stringify({foot,ore,hit}));}
  const core=state().mining.cores[0];assert.ok(core);now+=400;await pose('underground/mine',foot);
  const collected=await action({action:'mining',operation:'pickup',targetId:core.id});assert.equal(collected.mining.cores.length,0);
  const snow=[...survey.mineSnow!].sort((a,b)=>Math.hypot(a.center.east-foot.east,a.center.north-foot.north)-Math.hypot(b.center.east-foot.east,b.center.north-foot.north))[0];
  await walk({...snow.center,height:snow.center.height-.018},snow.center);
  const gather={action:'snow-combat',operation:'gather',siteId:snow.id};
  const gathered=await action(gather);assert.equal(gathered.snowCombat.ammo,1,JSON.stringify({foot,snow,gathered}));
  assert.ok(!gathered.snowCombat.gatherSiteIds.includes(snow.id));
  now+=400;await pose('underground/mine',foot);assert.equal((await action(gather)).snowCombat.ammo,1);
  const star=survey.ore.installed.find(s=>s.marker.mineral==='stardust')!;
  assert.ok(star);await walk(star.foot,star.target.at);
  for(let i=1;i<=3;i++){now+=400;await pose('underground/mine',foot);const hit=await action({action:'mining',operation:'strike',targetId:star.target.id});assert.equal(hit.mining.targets.find((t:any)=>t.id===star.target.id).hits,i);}
  const starCore=state().mining.cores.find((c:any)=>c.mineral==='stardust');assert.ok(starCore);assert.equal(starCore.amount,2);
  now+=400;await pose('underground/mine',foot);assert.equal((await action({action:'mining',operation:'pickup',targetId:starCore.id})).mining.cores.length,0);
  const closed=once(ws,'close');ws.terminate();await closed;
  frames.length=0;ws=new WebSocket(url.replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(d,b)=>{if(!b)frames.push(JSON.parse(d.toString()));});
  await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'mounted-shaft-reconnect'}));const hello=await wait(()=>frames.find(x=>x.self));assert.equal(hello.worldDomain,'underground/mine');assert.equal(hello.worldRevision,revision);now+=1100;await pose('underground/mine',foot);
  const recovered=await wait(()=>state()?.pickaxe?state():undefined);assert.equal(recovered.held,'pickaxe');assert.equal(recovered.snowCombat.ammo,1);
  const persisted=createUndergroundInventoryStore(dir).inventory(binding.principal)!;assert.equal(persisted.snowballs,1);assert.deepEqual(persisted.collectedSnow,[snow.id]);
  assert.equal(persisted.pickaxe,true);assert.equal(persisted.fragments['ordinary-ore'],3);assert.equal(persisted.cores['ordinary-ore'],1);assert.equal(persisted.cores.stardust,2);assert.equal(persisted.fragments.stardust,3);assert.equal(inventory.forgeProfile(binding.principal)?.stardustOre,2);
  actionSeq=0;const lower=returnPort.foot('underground/mine'),upper=returnPort.foot('west');
  await walk(lower,upper);
  const atLower=await action({action:'return-shaft',operation:'depart',expectedRevision:state().returnShaft.revision});
  assert.ok(atLower.returnShaft.ownRide,JSON.stringify({foot,lower,state:atLower.returnShaft}));
  assert.deepEqual(atLower.protectedTrip,{kind:'return-shaft',tripId:atLower.returnShaft.ride.id,sourceDomain:'underground/mine',sourceRevision:revision,targetDomain:'west',elapsedMs:0,travelMs:25000});
  assert.equal((await transfer('gc01-return-too-early','west')).kind,'rejected');
  now+=25000;await new Promise(r=>setTimeout(r,120));const up=await transfer('gc01-return-up','west');assert.equal(up.kind,'accepted',JSON.stringify(up));revision=up.revision;
  assert.ok(Math.hypot(up.landing.east-upper.east,up.landing.north-upper.north,up.landing.height-upper.height)<.02);
  await wait(()=>state()?.domainId==='west'&&state()?.returnShaft?.boardReady?state():undefined);
  const down=await action({action:'return-shaft',operation:'depart',expectedRevision:state().returnShaft.revision});assert.ok(down.returnShaft.ownRide);
  assert.deepEqual(down.protectedTrip,{kind:'return-shaft',tripId:down.returnShaft.ride.id,sourceDomain:'west',sourceRevision:revision,targetDomain:'underground/mine',elapsedMs:0,travelMs:25000});
  now+=25000;await new Promise(r=>setTimeout(r,120));const back=await transfer('gc01-return-down','underground/mine');assert.equal(back.kind,'accepted',JSON.stringify(back));revision=back.revision;
  assert.ok(Math.hypot(back.landing.east-lower.east,back.landing.north-lower.north,back.landing.height-lower.height)<.02);
  assert.equal(host.firstShaftPolicy.hasMineArrival(binding.principal),true);
  console.log('actual return shaft up/down WS verified');
  console.log('mounted shaft: real rim walk '+steps+' steps; 25s server-clock receipt; canonical pool CAS; actual water settle; '+walked+' validated mine steps, pickaxe, three strikes, core pickup, snow gathering, duplicate denial and persistent reconnect');
 }finally{ws?.terminate();await server.close();host.dispose();assembly.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});
