import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Ship} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate,type D09Ship} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {readVerifiedD19Threshold,D19_THRESHOLD_REGISTRY} from '../../src/shared/world-v4/space/d19-threshold-source';
import {createD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../src/presence/d07-service-mounted-candidate';
import {createMountedD09FleetCandidate} from '../../src/presence/d09-mounted-fleet-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D19 live selected resource fixture requires original same guest, actual branch foot, fresh epoch readiness; no default departure',async()=>{
 const [s,h,a,t]=await Promise.all([readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read),readVerifiedD07Candidate(read),readVerifiedD19Threshold(read,true)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0,true);
 type Foot={east:number;north:number;height:number};
 let foot:Foot={east:274,north:422,height:-6},now=0,acceptedAt=0,proof=true,connected=true;
 const context=(id:string)=>id==='owner'&&connected&&now-acceptedAt<=2000?{principal:id,revision:7,domain:'weiyang-hub',foot,grounded:true,acceptedAt}:undefined;
 const host={mounted:()=>true,released:new Set<D09Ship>(['expedition']),now:()=>now,context,
  bodies:()=>connected?[{...foot,radius:.28,bodyHeight:1.8}]:[],yaw:()=>0,
  sealedCanonical:(id:string,rev:number)=>proof?{principal:id,domainRevision:rev,sealedRevision:84}:undefined,
  sealedService:(c:NonNullable<ReturnType<typeof context>>)=>proof?{principal:c.principal,domainRevision:c.revision,sealedRevision:252}:undefined,
  originalDockAllowed:(c:NonNullable<ReturnType<typeof context>>)=>c.principal==='owner',
  durableReturnFoot:()=>({domain:'weiyang-hub',revision:7,foot}),serviceStep:()=>0,
  loadShip:(ship:D09Ship)=>readVerifiedD09Ship(ship,read)};
 const base=createMountedD09FleetCandidate(h,s,service,host);
 base.tick(['owner']);await base.settled();assert.equal(base.packet('owner',7)?.threshold,undefined);
 assert.equal(base.x01DepartureLease('owner',7,base.packet('owner',7)!.epoch),undefined);
 const runtime=createMountedD09FleetCandidate(h,s,service,{...host,thresholdSource:t});
 runtime.tick(['owner']);await runtime.settled();
 const packet=()=>runtime.packet('owner',7)!;
 assert(packet().ready&&packet().threshold);assert.equal(runtime.selectedSource()!.placements.length,23);
 const epoch=packet().epoch,b=packet().threshold!,ack={ship:'expedition',epoch,mountedGeneration:1,...b};
 assert.equal(runtime.x01DepartureLease('owner',7,epoch),undefined);
 assert(!runtime.acknowledgeD19Threshold('other',7,ack));assert(!runtime.acknowledgeD19Threshold('owner',7,{...ack,epoch:epoch+1}));
 assert(runtime.acknowledgeD19Threshold('owner',7,ack));assert.equal(runtime.x01DepartureLease('owner',7,epoch),undefined,'not inside');
 const walk=(target:number)=>{
  const start=foot,count=Math.ceil(Math.abs(target-start.north)/.15);
  for(let i=1;i<=count;i++){const to={east:274,north:start.north+(target-start.north)*i/count,height:foot.height};
   const q=runtime.geometry.step(foot,to,()=>undefined);assert(q,'source geometry '+JSON.stringify(foot));assert(runtime.permitsStep('owner',7,foot,q));foot=q;now+=100;acceptedAt=now;
  }
 };
 walk(434.12);
 assert(runtime.action('owner',7,{ship:'expedition',epoch,action:'open',expectedRevision:packet().gate!.revision}));
 for(let i=0;i<20;i++){now+=100;acceptedAt=now;runtime.tick(['owner']);}
 assert.equal(packet().gate!.step,20);walk(437.8);
 assert.equal(runtime.x01DepartureLease('owner',7,epoch),undefined,'old stage readiness expired');
 assert(runtime.acknowledgeD19Threshold('owner',7,ack));
 const l=runtime.x01DepartureLease('owner',7,epoch);assert(l);assert.equal(l.generation,epoch);assert.equal(l.selectionDigest,D19_THRESHOLD_REGISTRY);assert.equal(l.visualLease,b.visualLease);assert.equal(l.supportLease,b.supportLease);
 proof=false;assert.equal(runtime.x01DepartureLease('owner',7,epoch),undefined);proof=true;
 runtime.disconnect('owner');assert.equal(runtime.x01DepartureLease('owner',7,epoch),undefined);
 console.log('D19_FLEET_STAGE_READ '+JSON.stringify({foot,near:runtime.selectedSource()!.placements.length,epoch,independentLeaseIds:b.visualLease!==b.supportLease,scope:'isolated source host, original permission/seat not naturally proven'}));
});
