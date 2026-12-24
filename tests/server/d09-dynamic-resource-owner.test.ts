import {D19_LANDING_READY_PINS} from '../../src/shared/world-v4/space/d19-landing-wire';
import {createMountedD09FleetCandidate} from '../../src/presence/d09-mounted-fleet-candidate';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../src/presence/d07-service-mounted-candidate';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {readFile} from 'node:fs/promises';
import {attachD19Threshold,attachD19BerthSupport,readD19BerthRoute,readVerifiedD09Expedition,d09ExpeditionFloor,d09ExpeditionBodyBlocked,D19_BERTH_MOTION_PINS,D19_BERTH_ROUTE_PIN,type D09ExpeditionVerified} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD19Threshold} from '../../src/shared/world-v4/space/d19-threshold-source';
import {readD19LandingSource,D19_LANDING_SOURCE_PINS} from '../../src/shared/world-v4/space/d19-landing-source';
import {readVerifiedD09Candidate} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {createD09DynamicResourceOwner} from '../../src/presence/d09-dynamic-resource-owner';
import {createD19ThresholdStage} from '../../src/presence/d19-threshold-stage';
import {originalX01Prelaunch} from '../../tools/voxel-tavern/town-blockout/x01-prelaunch';
import {loadX01StaticHull} from '../../tools/asset-pipeline/import-source/sky-space-core/x01-static-hull';
const text=new Set([...D19_LANDING_SOURCE_PINS.map(x=>x[0]).filter(p=>p.endsWith('.json')),D19_BERTH_ROUTE_PIN.path,...D19_BERTH_MOTION_PINS.map(x=>x.path)]);
const read=async(n:string)=>{const b=await readFile(n.startsWith('/models/')?'public'+n:n);return Uint8Array.from(text.has(n)?Buffer.from(b.toString('utf8').replaceAll('\r\n','\n')):b).buffer;};
test('Node actual V bytes and SupportIndex ownership, exact revised folded berth route and transactional moving S; presentation ack is test fixture',async()=>{
 const [base,threshold,landing,route,hatch,service]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD19Threshold(read,true),readD19LandingSource(read),readD19BerthRoute(read),readVerifiedD09Candidate(read),readVerifiedD07ServiceRoute(read)]);
 const staticStage=createD19ThresholdStage(base,threshold,9),lease=staticStage.lease()!;
 const selected=attachD19BerthSupport(staticStage.selected,landing,route.initialFold,route),original=originalX01Prelaunch(loadX01StaticHull(readFileSync),readFileSync);
 assert.equal(selected.placements.find(p=>p.instanceId==='port-dock-expedition')?.visual.sha256,D19_LANDING_SOURCE_PINS[1][2]);
 // New D19 folded-ramp bypass geometry ONLY, not the old four-ship route.
 let points=0,stand=-6;
 for(let j=1;j<=3;j++){const a=route.route[j]!,b=route.route[j+1]!,count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.025);for(let i=0;i<=count;i++){
   const e=a[0]+(b[0]-a[0])*i/count,n=a[1]+(b[1]-a[1])*i/count,h=d09ExpeditionFloor(selected,service,e,n,stand,.22,.28);
   assert.equal(typeof h,'number',`no folded route support E${e} N${n}`);assert(!d09ExpeditionBodyBlocked(selected,hatch,0,{east:e,north:n,height:h!,radius:.28,bodyHeight:1.8}),`folded bypass body blocked E${e} N${n} H${h}`);stand=h!;points++;
 }}
 assert(d09ExpeditionBodyBlocked(selected,hatch,0,{east:274,north:436.63,height:-5.91,radius:.28,bodyHeight:1.8}),'physical closed hatch');
 let ack=false;
 const owner=createD09DynamicResourceOwner({landing,hatch,pose:original.pose,readVisual:read,visualReady:(l,s)=>ack&&l===lease&&s===selected});
 await owner.prepareSelection(selected);assert(!owner.ready(selected,lease));ack=true;assert(owner.ready(selected,lease));
 const initial=owner.visualState()!;assert.equal(initial.roots.length,25);assert(initial.supportCount>30);assert(initial.sourceCount>12);
 const r={id:'test-actual-vs',principal:'pilot',epoch:9,domainRevision:7,selectionDigest:lease.selectionDigest,visualLease:lease.visualLease,supportLease:lease.supportLease};
 const cockpit={east:274.92,north:448.53,heightH:-5.88,maxDrop:.22,domainId:'weiyang-hub'};
 assert(owner.sample(cockpit));const start=owner.prepareStart(r,selected,lease,original.pose(0));assert(start);assert(start.view());start.rollback();assert(owner.ready(selected,lease));
 const start2=owner.prepareStart(r,selected,lease,original.pose(0));assert(start2);assert(start2.view());start2.finalize();assert(owner.current(r));
 const first=owner.prepareAdvance(r,original.pose(0),original.pose(1));assert(first);assert(first.view());first.rollback();assert.equal(owner.current(r)?.tick,0);
 // Actual source V and index every tick of the newly implemented owner; no
 // repeated legacy route or authority fixture. Sample at meaningful lift steps.
 for(let i=0;i<1800;i++){
  const a=original.pose(i),b=original.pose(i+1),stage=owner.prepareAdvance(r,a,b);assert(stage);assert(stage.view(),`dynamic real S stage ${i+1}`);stage.finalize();
  if([1,870,1740,1770,1800].includes(i+1)){
   const state=owner.visualState()!,hit=owner.sample({...cockpit,heightH:cockpit.heightH+b.heightDelta});assert(hit);
   assert.equal(state.supportCount,initial.supportCount);assert.equal(state.roots.length,25);assert.equal(state.roots.find(x=>x.id==='port-dock-expedition')?.transform.position[2],-6);
   assert.equal(state.roots.find(x=>x.id==='port-expedition-exterior')?.transform.position[2],-6+b.heightDelta);
   assert(Math.abs(hit.topH-(-5.91188184916973+b.heightDelta))<.025);
  }
 }
 const finish=owner.prepareFinish(r,original.pose(1800));assert(finish);assert(finish.view());finish.rollback();assert.equal(owner.current(r)?.tick,1800);
 const finish2=owner.prepareFinish(r,original.pose(1800));assert(finish2);assert(finish2.view());finish2.finalize();assert(!owner.visualState());assert(!owner.current(r));staticStage.retire();
 // Actual fleet selection/resource binding wiring with explicit test-only
 // earned receipt/accepted standing/ack fixtures (not a natural game run).
 const d07=await readVerifiedD07Candidate(read),spine=composeD07ServiceGeometry(service,createD07SourceHost(d07,()=>({left:0,right:0})),()=>0,true);
 let foot={east:274,north:422,height:-6},now=0,selectedPacket:D09ExpeditionVerified|undefined;
 const contact=(id:string)=>id==='pilot'?{principal:id,domain:'weiyang-hub',revision:7,foot,grounded:true,acceptedAt:now}:undefined;
 let fleet:ReturnType<typeof createMountedD09FleetCandidate>;
 const resource=createD09DynamicResourceOwner({landing,hatch,pose:original.pose,readVisual:read,visualReady:(l,s)=>fleet.selectedSource()===s&&fleet.dynamicPresentationReady(l)});
 fleet=createMountedD09FleetCandidate(hatch,service,spine,{mounted:()=>true,released:new Set(['expedition']),now:()=>now,context:contact,acceptedAnchor:contact,yaw:()=>0,bodies:()=>[{...foot,radius:.28,bodyHeight:1.8}],dynamicBodies:()=>[{principal:'pilot',...foot,radius:.28,bodyHeight:1.8}],
  sealedCanonical:(id,revision)=>({principal:id,domainRevision:revision,sealedRevision:1}),sealedService:c=>({principal:c.principal,domainRevision:c.revision,sealedRevision:1}),originalDockAllowed:c=>c.principal==='pilot',durableReturnFoot:id=>id==='pilot'?{domain:'weiyang-hub',revision:7,foot}:undefined,serviceStep:()=>0,loadShip:async()=>base,thresholdSource:threshold,dynamicBerth:resource,
  prepareD19Selection:v=>resource.prepareSelection(attachD19BerthSupport(v,landing,route.initialFold,route)),retireD19Selection:resource.retireSelection,publishSource:v=>{selectedPacket=v;}});
 fleet.tick(['pilot']);await fleet.settled();const packet=fleet.packet('pilot',7)!;assert(packet.ready&&packet.landing&&packet.threshold);assert((selectedPacket as D09ExpeditionVerified|undefined)?.berth);assert.equal(resource.visualState()?.roots.length,25);
 foot={east:274.92,north:448.53,height:-5.91188184916973};const binding={ship:'expedition' as const,epoch:packet.epoch,mountedGeneration:1,...packet.threshold};
 assert(!fleet.acknowledgeD19Threshold('other',7,binding));assert(fleet.acknowledgeD19Threshold('pilot',7,binding));const thresholdLease=fleet.x01DepartureLease('pilot',7,packet.epoch)!;assert(thresholdLease);assert(!fleet.x01DynamicBerth.ready('pilot',7,packet.epoch,thresholdLease));
 assert(!fleet.acknowledgeD19Landing('pilot',7,{...binding,...D19_LANDING_READY_PINS,epoch:packet.epoch+1}));assert(fleet.acknowledgeD19Landing('pilot',7,{...binding,...D19_LANDING_READY_PINS}));assert(fleet.x01DynamicBerth.ready('pilot',7,packet.epoch,thresholdLease));
 now=3001;assert(!fleet.x01DynamicBerth.ready('pilot',7,packet.epoch,thresholdLease));assert(fleet.acknowledgeD19Threshold('pilot',7,binding));assert(fleet.acknowledgeD19Landing('pilot',7,{...binding,...D19_LANDING_READY_PINS}));
 assert(fleet.x01DynamicBerth.reserve({principal:'pilot',physicalBerth:true,domainId:'weiyang-hub',domainRevision:7,selectionDigest:thresholdLease.selectionDigest,generation:packet.epoch,shipId:thresholdLease.ship},thresholdLease,()=>true,()=>true));
 assert(!fleet.x01DepartureLease('pilot',7,packet.epoch));assert(fleet.packet('pilot',7)?.landing);assert(!fleet.geometry.stand(foot));assert(!fleet.permitsStep('other',7,{east:250,north:444,height:50},{east:300,north:444,height:50}));
 console.log('New D19 revised folded bypass points='+points+', actual resource owner 1800 registered moving source ticks plus actual fleet mounted source/ack binding (fixtures only)');
});
