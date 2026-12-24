import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Ship} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {d09HatchPose,d09Ships,type D09Ship,readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readD09ShipPacket,selectD09NearShip} from '../../../src/shared/world-v4/space/d09-ship-selection';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD07Candidate} from '../../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../../src/presence/d07-service-mounted-candidate';
import {createMountedD09ShipCandidate} from '../../../src/presence/d09-mounted-ship-candidate';
import {createD09ShipPresentation,d09NativeShipSelection,d09NativeShipChunk,d09NativeShipLeaf} from '../../../src/client/engine/world/d09-native-ship-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('One near berth only: exact ship-specific source, explicit release, independent dock permission, and safe retirement',async()=>{
 const [s,h,a]=await Promise.all([readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read),readVerifiedD07Candidate(read)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0);
 let foot={east:256,north:422,height:-6},now=0,allowed=false,proof=false,bodies=true;
 const context=(id:string)=>({principal:id,revision:7,domain:'weiyang-hub',foot,grounded:true,acceptedAt:now});
 for(const ship of d09Ships.filter(x=>x!=='expedition')){
  const v=await readVerifiedD09Ship(ship,read);
  foot={east:v.centerE,north:422,height:-6};bodies=true;allowed=false;proof=false;
  const released=new Set<D09Ship>(),host={now:()=>now,context,released,originalDockAllowed:(_c:ReturnType<typeof context>,q:D09Ship)=>allowed&&q===ship,serviceStep:()=>0};
  assert.equal(selectD09NearShip(s,host,'guest'),undefined);
  released.add(ship);assert.equal(selectD09NearShip(s,host,'guest'),undefined);allowed=true;
  assert.equal(selectD09NearShip(s,host,'guest'),ship);
  // Wrong berth cannot be chosen even if its flag exists; the actual foot is bound.
  const other=d09Ships.find(x=>x!==ship)!;released.add(other);
  assert.equal(selectD09NearShip(s,{...host,originalDockAllowed:()=>true},'guest'),ship);
  assert.equal(selectD09NearShip(s,{...host,now:()=>now+2001},'guest'),undefined);
  const selected=d09NativeShipSelection(v,h,s,()=>0);assert.equal(selected.registry.chunks.length,1);
  assert.equal(selected.registry.chunks[0]?.chunkId,d09NativeShipChunk(ship));
  assert.equal(selected.registry.chunks[0]?.instances.length,22);
  const root={setLocalPosition(){},setLocalRotation(){}};
  const presentation=createD09ShipPresentation(ship,id=>id===d09NativeShipLeaf(ship)?root:undefined,7);
  const packet={domain:'weiyang-hub',domainRevision:7,phase:'open',revision:21,ship,step:20,offer:null,actuating:false};
  assert(readD09ShipPacket(packet,ship));assert(!presentation.apply({...packet,ship:other}));assert(presentation.apply(packet));assert.equal(presentation.step(),20);
  // Future selected host is inert until its own release flag exists.
  released.clear();const runtime=createMountedD09ShipCandidate(v,h,s,service,{...host,mounted:q=>q===ship,
   bodies:()=>bodies?[{...foot,radius:.28,bodyHeight:1.8}]:[],yaw:()=>0,
   sealedCanonical:(id,rev)=>proof?{principal:id,domainRevision:rev,sealedRevision:84}:undefined,
   sealedService:c=>proof?{principal:c.principal,domainRevision:c.revision,sealedRevision:252}:undefined});
  foot={east:v.centerE,north:434.12,height:-5.932};
  const intent={ship,action:'open',expectedRevision:0};assert(!runtime.action('guest',7,intent));assert.equal(runtime.packet('guest',7),undefined);
  released.add(ship);assert(runtime.geometry.stand(foot));assert(!runtime.action('guest',7,intent));proof=true;
  assert(!runtime.action('guest',7,{...intent,ship:other}));assert(runtime.action('guest',7,intent));
  for(let i=0;i<20;i++){now+=100;assert(runtime.tick());}
  assert(!runtime.canRetire());assert.equal(runtime.snapshot()?.step,20);
  const plane=d09HatchPose(ship,0).leaf.position[1],outside={east:v.centerE,north:plane-.13,height:-5.94},inside={east:v.centerE,north:plane+.13,height:-5.94};
  assert(runtime.permitsStep('guest',7,outside,inside));assert(!runtime.permitsStep('other',7,outside,inside));
  runtime.disconnect('guest');bodies=false;
  for(let i=0;i<20;i++){now+=100;assert(runtime.tick());}
  assert(runtime.canRetire());
 }
});
