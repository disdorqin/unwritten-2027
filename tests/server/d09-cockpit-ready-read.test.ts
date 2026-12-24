import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Expedition} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate,type D09Ship} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../src/presence/d07-service-mounted-candidate';
import {createMountedD09FleetCandidate} from '../../src/presence/d09-mounted-fleet-candidate';
import {createMountedD09ExpeditionCandidate} from '../../src/presence/d09-mounted-expedition-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D19 cockpit read is standing proof only: genuine selected forward owner, closed hatch, actual foot/S and durable inside',async()=>{
 const [v,s,h,a]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read),readVerifiedD07Candidate(read)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0,true);
 let foot={east:274,north:422,height:-6},saved={...foot},proof=true,allowed=true,now=0,yaw=0;
 const context=(id:string)=>({principal:id,domain:'weiyang-hub',revision:7,foot,grounded:true,acceptedAt:now});
 const common={mounted:()=>true,now:()=>now,context,yaw:()=>yaw,bodies:()=>[{...foot,radius:.28,bodyHeight:1.8}],
  sealedCanonical:(id:string,rev:number)=>proof?{principal:id,domainRevision:rev,sealedRevision:84}:undefined,
  sealedService:(c:ReturnType<typeof context>)=>proof?{principal:c.principal,domainRevision:c.revision,sealedRevision:252}:undefined,
  originalDockAllowed:(c:ReturnType<typeof context>)=>allowed&&c.principal==='guest',
  durableReturnFoot:(id:string)=>id==='guest'?{domain:'weiyang-hub',revision:7,foot:saved}:undefined};
 const runtime=createMountedD09FleetCandidate(h,s,service,{...common,released:new Set<D09Ship>(['expedition']),serviceStep:()=>0,loadShip:async()=>v});
 const single=createMountedD09ExpeditionCandidate(v,h,s,service,common);
 assert(!runtime.cockpitReady('guest',7));runtime.tick(['guest']);await runtime.settled();assert(runtime.packet('guest',7)?.ready);
 assert(!runtime.cockpitReady('guest',7));assert(!single.cockpitReady('guest',7));
 // Fixture sets source-verified standing points to exercise read predicates;
 // this is not a natural route, actual seat action, or actual orbital proof.
 const endpoint={east:274.92,north:448.53,height:-5.91188184916973};
 foot=endpoint;assert(!runtime.cockpitReady('guest',7),'no durable inside');assert(!single.cockpitReady('guest',7));
 saved={...endpoint};assert(runtime.cockpitReady('guest',7));assert(single.cockpitReady('guest',7));
 assert(!runtime.cockpitReady('other',7));assert(!runtime.cockpitReady('guest',8));assert(!single.cockpitReady('guest',8));
 allowed=false;assert(!runtime.cockpitReady('guest',7));assert(!single.cockpitReady('guest',7));allowed=true;
 proof=false;assert(!runtime.cockpitReady('guest',7));assert(!single.cockpitReady('guest',7));proof=true;
 foot={...endpoint,north:endpoint.north-.3};assert(!runtime.cockpitReady('guest',7));assert(!single.cockpitReady('guest',7));
 foot={...endpoint,height:-6};assert(!runtime.cockpitReady('guest',7));assert(!single.cockpitReady('guest',7));
 foot={east:274,north:437.6,height:-5.91};yaw=Math.PI;
 const gate=runtime.packet('guest',7)!;assert(runtime.action('guest',7,{ship:'expedition',epoch:gate.epoch,action:'open',expectedRevision:gate.gate!.revision}));
 assert(single.action('guest',7,{ship:'expedition',action:'open',expectedRevision:0}));
 for(let i=0;i<20;i++){now+=100;runtime.tick(['guest']);single.tick();}
 assert.equal(runtime.packet('guest',7)?.gate?.phase,'open');foot=endpoint;assert(!runtime.cockpitReady('guest',7),'open hatch denies');assert(!single.cockpitReady('guest',7));
});
