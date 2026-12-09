import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {FACILITY_DOOR_SOURCE,FACILITY_MOVING_BOXES,createFacilityDoorCatalog,facilityDoorPose,facilitySweepOccupied,checkFacilityDoorStep,type FacilitySite,type FacilityDoorStepBinding,type FacilityDoorHostReadback,type V} from '../../../tools/asset-pipeline/import-source/sky-space-core/facility-door-motion.ts';
const B='assets-source/world-v4/review-d6-pre/',D='assets-source/world-v4/space/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('six exact hinge assemblies share one V/S transform, reject stale or occupied host motion',()=>{
 const a=D+'d12-facility-aperture-v1/entry-leaf.support.json',m=D+'d12-facility-hinge-v2/moving-hinge.support.json',f=D+'d12-facility-hinge-v2/fixed-hinge.support.json',v=D+'d12-facility-hinge-v2/variant.json',s=B+'d12-six-facility-hinge-v2-sweep-receipt.json';
 assert.deepEqual(FACILITY_DOOR_SOURCE,{variantSha256:sha(v),leafSidecarSha256:sha(a),movingSidecarSha256:sha(m),fixedSidecarSha256:sha(f),sweepReceiptSha256:sha(s)});
 assert.deepEqual(FACILITY_MOVING_BOXES,[...read(a).colliders,...read(m).colliders]);assert.equal(FACILITY_MOVING_BOXES.length,13);
 const registry=read(B+'registry-candidate.json'),sweep=read(s),selectionDigest=sha(B+'registry-candidate.json'),acts=read(B+'activities-candidate.json');
 let frames=0,denied=0,occupied=0,maxPivotError=0,exactEndpoints=0;const rejects=(fn:()=>unknown)=>{assert.throws(fn);denied++;};
 for(const d of acts.candidateLandings){
  const site=d.candidateDomain as FacilitySite,n=site.slice(-3),r=read(B+'d12-'+n+'-facility-hinge-v2-controller-receipt.json'),row=sweep.rows.find((x:any)=>x.site===site);
  assert(row.status==='PASS'&&row.minimumGapM>.0038);
  const leafPlacementId=d.package+':'+r.aperture,p=registry.placements[leafPlacementId].compiledTransform.position as V;
  const input={site,leafPlacementId,originalClosedENH:p,selectionDigest,source:FACILITY_DOOR_SOURCE};
  const c=createFacilityDoorCatalog(input);
  const far:V=[p[0],p[1]+3,p[2]+.068];
  assert(!facilitySweepOccupied(c,0,1,far));
  const atClosed:V=[p[0],p[1]-.18,p[2]+.068];
  const atOpen:V=[p[0]-1.3,p[1]-1.48,p[2]+.068];
  const insideMid:V=[p[0]-1.3+1.3*Math.SQRT1_2,p[1]-.18-1.3*Math.SQRT1_2,p[2]+.068];
  for(const foot of [atClosed,atOpen,insideMid]){assert(facilitySweepOccupied(c,0,1,foot));assert(facilitySweepOccupied(c,1,0,foot));occupied+=2;}
  assert(!facilitySweepOccupied(c,0,1,[p[0],p[1],p[2]+3]));
  for(const direction of ['open','close'] as const)for(let j=1;j<=100;j++){
   const b:FacilityDoorStepBinding={site,leafPlacementId,actorId:'actor-1',motionId:'motion-1',tick:1000+j,startTick:1000,durationTicks:100,direction,generation:4,revision:j,selectionDigest};
   const h:FacilityDoorHostReadback={...b,acceptedFraction:direction==='open'?(j-1)/100:1-(j-1)/100,exactPoseVerified:true,fixedLeaseReady:true,leafLeaseReady:true,movingLeaseReady:true,occupancyComplete:true,occupants:[{id:b.actorId,acceptedFootENH:far}]};
   const intent=checkFacilityDoorStep(c,b,()=>h),{leaf,movingHinge,pivotENH,fraction}=intent;
   assert.equal(leaf,movingHinge);assert(intent.requiresAuthority&&!intent.mountAllowed&&Object.isFrozen(intent)&&Object.isFrozen(leaf.position));
   assert.equal(intent.complete,j===100);assert.equal(intent.walkableCandidate,direction==='open'&&j===100);
   const [,,z,w]=leaf.rotation,cs=1-2*z*z,sn=2*z*w;
   const q=[leaf.position[0]-1.3*cs,leaf.position[1]-1.3*sn,leaf.position[2]];
   maxPivotError=Math.max(maxPivotError,Math.hypot(...q.map((x,i)=>x-pivotENH[i])));
   if(j===100){const expected=direction==='open'?r.openPose:r.closedPose;assert(Math.hypot(...leaf.position.map((x,i)=>x-expected.position[i]))<1e-9);assert(Math.hypot(...leaf.rotation.map((x,i)=>x-expected.rotation[i]))<1e-9);exactEndpoints++;}
   assert.equal(fraction,direction==='open'?j/100:1-j/100);frames++;
   if(j===1){
    for(const k of ['exactPoseVerified','fixedLeaseReady','leafLeaseReady','movingLeaseReady','occupancyComplete'] as const)rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,[k]:false})));
    for(const foot of [atClosed,atOpen,insideMid])rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,occupants:[...h.occupants,{id:'other',acceptedFootENH:foot}]})));
    for(const o of [[{id:'actor-1',acceptedFootENH:null}],[{id:'other',acceptedFootENH:far}],[...h.occupants,...h.occupants],[]])rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,occupants:o})));
    for(const k of ['tick','revision','generation','startTick','durationTicks'] as const)rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,[k]:h[k]+1})));
    rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,acceptedFraction:.4})));
    rejects(()=>checkFacilityDoorStep(c,b,()=>null));
    rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,selectionDigest:'f'.repeat(64)})));
    const copy={...b};const safe=checkFacilityDoorStep(c,copy,frozen=>{assert(Object.isFrozen(frozen));copy.tick=999999;return h;});assert.equal(safe.tick,b.tick);
   }
   if(j===50){const pose=facilityDoorPose(c,h.acceptedFraction),foot=pose.leaf.position.map((x,i)=>x+(i===2?.068:0)) as unknown as V;
    rejects(()=>checkFacilityDoorStep(c,b,()=>({...h,occupants:[...h.occupants,{id:'late',acceptedFootENH:foot}]})));
   }
  }
  rejects(()=>createFacilityDoorCatalog({...input,source:{...FACILITY_DOOR_SOURCE,variantSha256:'f'.repeat(64) as typeof FACILITY_DOOR_SOURCE.variantSha256}}));
  rejects(()=>createFacilityDoorCatalog({...input,originalClosedENH:[p[0]+.01,p[1],p[2]]}));
  for(const x of [NaN,-.1,1.1])rejects(()=>facilityDoorPose(c,x));
 }
 assert.equal(frames,1200);assert.equal(exactEndpoints,12);assert(maxPivotError<1e-10);
 console.log('D12_MOTION '+JSON.stringify({frames,exactEndpoints,denied,occupied,maxPivotErrorM:maxPivotError,sites:6,actualSourceBoxes:13,sourceHashes:FACILITY_DOOR_SOURCE,candidateOnly:true,mountAllowed:false,requiresAuthority:true,scope:'pure 20Hz motion intent and continuous occupancy guard; host must atomically recheck and apply'}));
});
