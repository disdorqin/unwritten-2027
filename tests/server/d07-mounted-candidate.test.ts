import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {readD07JointIntent,readD07JointPacket} from '../../src/shared/world-v4/space/d07-joint-wire';
import {createMountedD07Candidate} from '../../src/presence/d07-mounted-candidate';
const read=async(name:string)=>Uint8Array.from(await readFile(name.startsWith('/models/')?'public'+name:name)).buffer;
test('narrow D07 wire rejects spoofed foot, pressure, steps and downstream grant claims',()=>{
 assert.equal(readD07JointIntent({action:'balance',expectedRevision:0,foot:{east:256,north:295.53,height:-6}}),undefined);
 assert.equal(readD07JointIntent({action:'open',expectedRevision:1,pressure:true}),undefined);
 assert.equal(readD07JointIntent({action:'close',expectedRevision:2,dockAllowed:true}),undefined);
 const raw={domain:'weiyang-hub',domainRevision:7,revision:3,phase:'open',left:20,right:20};
 assert(readD07JointPacket(raw));assert(!readD07JointPacket({...raw,left:19}));assert(!readD07JointPacket({...raw,phase:'opening'}));
 assert(!readD07JointPacket({...raw,offer:'open'}));assert(!readD07JointPacket({...raw,phase:'sealed'}));
});
test('verified mounted adapter: actual accepted source foot sequence, one pressure intent and north service receipt only after forty-step close',async()=>{
 let now=0,mounted=false,context={principal:'guest-a',revision:7,domain:'weiyang-hub',grounded:true,acceptedAt:0,foot:{east:256,north:295.53,height:-6}};
 const verified=await readVerifiedD07Candidate(read);
 let host:ReturnType<typeof createMountedD07Candidate>;
 host=createMountedD07Candidate(verified,{
  mounted:()=>mounted,context:id=>id===context.principal?context:undefined,bodies:()=>[{...context.foot,radius:.28,bodyHeight:1.8}],now:()=>now,
  atValve:(c,side)=>side==='south'?c.foot.north>=294&&c.foot.north<296:c.foot.north>=298&&c.foot.north<299,
  balance:(c,t)=>({principal:c.principal,domainRevision:c.revision,balancedAt:t}),pressureStillValid:()=>true,
  acceptedSweep:(a,b)=>!!host.geometry.step(a.foot,b.foot,()=>undefined),
 });
 assert(!host.packet('guest-a',7));assert(!host.action('guest-a',7,{action:'balance',expectedRevision:0}));mounted=true;
 const p=()=>host.packet('guest-a',7)!;
 assert.equal(p().offer,'balance');assert(!host.action('guest-a',7,{action:'balance',expectedRevision:0,pressure:true}));
 assert(host.action('guest-a',7,{action:'balance',expectedRevision:0}));assert.equal(p().offer,'open');assert(host.action('guest-a',7,{action:'open',expectedRevision:p().revision}));
 for(let i=0;i<40;i++){now+=100;context={...context,acceptedAt:now};assert(host.tick());}
 assert.equal(p().phase,'open');assert(!host.sealedNorthReceipt('guest-a',7));
 for(let k=0;k<11;k++){const prev=context;now+=100;const next=host.geometry.step(prev.foot,{...prev.foot,north:prev.foot.north+.25},()=>undefined);assert(next);context={...prev,foot:next,acceptedAt:now};host.observeAccepted(prev,context);}
 assert.equal(p().offer,'close');assert(host.action('guest-a',7,{action:'close',expectedRevision:p().revision}));
 for(let i=0;i<40;i++){now+=100;context={...context,acceptedAt:now};assert(host.tick());}
 assert.equal(p().phase,'sealed');assert(host.sealedNorthReceipt('guest-a',7));
 context={...context,foot:{east:256,north:422,height:-6},acceptedAt:now};assert(host.sealedNorthReceipt('guest-a',7),'trusted downstream accepted foot must not recurse into canonical approach scope');
 assert(!host.sealedNorthReceipt('guest-b',7));assert(!host.sealedNorthReceipt('guest-a',8));
 assert(host.disconnect('guest-a'));assert(!host.sealedNorthReceipt('guest-a',7));
});