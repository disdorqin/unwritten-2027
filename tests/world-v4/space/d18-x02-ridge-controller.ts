import {assertPinned} from '../underground/pinned-file.mjs';
/** The existing AB controller consumes the actual C17 provider, not a
 * sampled surrogate grid. The source-certified exterior/terrain corridor
 * is an offline test envelope only, not a new runtime movement owner. */
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import type {bindSelectedTerrain,SelectedSiteRef} from '../../../tools/asset-pipeline/import-source/sky-space-core/selected-terrain-bridge.ts';
import {acquireIndoor} from './d18-indoor-fixture.mjs';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
type XY=[number,number];
const AB='a04409488f9677871e7025a0762c879e7c9d75cb',B='assets-source/world-v4/review-d6-pre/',auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',ab=resolve(auditCurrent?'.':process.env.UW_B_WORKTREE??'../window-b');
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex'),read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
const sourceFiles=['src/client/engine/physics/support.ts','src/client/engine/player/walk-sim.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const dot2=(a:XY,b:XY)=>a[0]*b[0]+a[1]*b[1];
function distance(p:XY,a:XY,b:XY){const v:XY=[b[0]-a[0],b[1]-a[1]],q:XY=[p[0]-a[0],p[1]-a[1]],t=Math.max(0,Math.min(1,dot2(q,v)/dot2(v,v)));return Math.hypot(q[0]-t*v[0],q[1]-t*v[1]);}
export async function walkX02Ridge(bridge:ReturnType<typeof bindSelectedTerrain<SelectedSiteRef>>,ring:ENH[],revoke:(b:boolean)=>void,site:string,sitePackage:string){
 const sourceHashes:Record<string,string>={};
 const currentPath=(f:string)=>auditCurrent&&f==='tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'?'src/shared/world-v4/collision-index.ts':f;
 for(const f of sourceFiles){const bytes=execFileSync('git',['show',AB+':'+f]),current=currentPath(f);
  if(auditCurrent){const committed=execFileSync('git',['show','HEAD:'+current]);assert.equal(fs.readFileSync(resolve(ab,current),'utf8').replace(/\r\n/g,'\n'),committed.toString('utf8').replace(/\r\n/g,'\n'));sourceHashes[current]=sha(committed);console.log('D18_WALK_AUDIT_ONLY '+JSON.stringify({file:f,current,reviewedSha256:sha(bytes),actualSha256:sha(committed),productionAdmission:false}));}
  else{assert.equal(fs.readFileSync(resolve(ab,f),'utf8').replace(/\r\n/g,'\n'),bytes.toString('utf8'));sourceHashes[f]=sha(bytes);}}
 const imp=(f:string)=>import(pathToFileURL(resolve(ab,currentPath(f))).href);
 const [{SupportIndex,createWorldTriangleSurfaceProvider},{LocalWalkSim,WALK_METRES_PER_SECOND}]=await Promise.all(sourceFiles.slice(0,2).map(imp));
 const spur=read(B+'d18-x02-ridge-walkway-geometry-receipt.json'),R=read(B+'registry-candidate.json'),domainId=site;
 assert.equal(site,'candidate-x02');
 assert(spur.site===site&&spur.candidateOnly&&!spur.mountAllowed&&ring.length>2&&spur.status==='PASS_GEOMETRY');
 assert(Math.hypot(...ring[0].map((v,i)=>v-spur.ringStartENH[i]))<.00001);
 const ix=new SupportIndex(),spurPoints=spur.waypointsEN as XY[],ringPoints=ring.map(p=>p.slice(0,2) as XY),waypoints=[...spurPoints,...ringPoints.slice(1)],last=ringPoints.at(-1)!;
 const segments=[...spurPoints.slice(1).map((p,i)=>[spurPoints[i],p] as [XY,XY]),[ringPoints[0],last] as [XY,XY]];
 let hint=spur.startFootENH[2],queries=0,misses=0,steepBelowDeck=0,maxHorizontalError=0,minH=Infinity,maxH=-Infinity,maxSlope=0;
 const owners=new Set<string>(),cache=new Map<string,any>();
 const releaseTerrain=ix.registerSurface({id:'d18-c17-selected-same-epoch',domainId,bounds:{west:Math.min(...waypoints.map(p=>p[0]))-1,east:Math.max(...waypoints.map(p=>p[0]))+1,south:Math.min(...waypoints.map(p=>p[1]))-1,north:Math.max(...waypoints.map(p=>p[1]))+1,bottomH:-100,topH:150},
  sample(east:number,north:number){
   if(!segments.some(([a,b])=>distance([east,north],a,b)<=.45))return null;
   const key=east+','+north;if(cache.has(key))return cache.get(key);
   queries++;const h=bridge.queryLocal(east,north,hint);
   if(!h){misses++;cache.set(key,null);return null;}
   assert(h.mountAllowed===false);owners.add(h.kind);
   if(h.slopeDegrees>30){assert(east>=384&&east<=506.4&&north>=255.5&&north<=322.5,'steep original ground outside walkway');steepBelowDeck++;cache.set(key,null);return null;}
   maxSlope=Math.max(maxSlope,h.slopeDegrees);maxHorizontalError=Math.max(maxHorizontalError,Math.hypot(h.enh[0]-east,h.enh[1]-north));
   minH=Math.min(minH,h.enh[2]);maxH=Math.max(maxH,h.enh[2]);
   const result={heightH:h.enh[2],normal:h.localNormal};cache.set(key,result);return result;
  }});
 // All indoor leases and exact open leaf/hinge blockers share this index.
 const variant=read('assets-source/world-v4/space/d18-x02-ridge-walkway-v1/variant.json');
 assert(variant.candidateOnly&&!variant.mountAllowed&&variant.defaultSelection===null);
 assert.equal(sha(fs.readFileSync('public'+variant.uri)),variant.sha256);assertPinned(variant.sidecar,variant.sidecarSha256);
 const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
 const reg=new SupportResourceRegistry(ix,async (u:string)=>read(u));
 const ridge=await reg.acquire({assetId:variant.assetId,revision:variant.sha256.slice(0,16),uri:variant.sidecar,domainId,chunkId:'x02-offline-ridge',instanceId:'ridge-walkway',transform:variant.transform});
 const indoor=await acquireIndoor(ix,site,sitePackage),indoorPoints=indoor.points.map((p:ENH)=>p.slice(0,2) as XY),inside=indoorPoints.at(-1)!;
 assert(Math.hypot(indoorPoints[0][0]-spurPoints[0][0],indoorPoints[0][1]-spurPoints[0][1])<1e-8);
 const priorIndoor=read(B+'d12-'+site.slice(-3)+'-facility-hinge-v2-controller-feet.json');
 const indoorDatum=priorIndoor.out.at(-1)[2];
 const start=ix.query({east:inside[0],north:inside[1],heightH:indoorDatum+.21,maxDrop:.42,domainId});assert(start&&Math.abs(start.topH-indoorDatum)<.035,JSON.stringify(start));
 const sim=new LocalWalkSim({east:inside[0],north:inside[1],height:start.topH},ix);sim.setDomainId(domainId);
 const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},trace=createHash('sha256');
 let frames=0,maxStep=0,travelM=0,ringJoinError=0,deniedQueries=0;const legs:Array<{name:string;frames:number;pose:import('../../../src/client/engine/player/walk-sim').WalkPose}>=[],indoorFeet:Record<string,ENH[]>={},spurFeet:Record<string,ENH[]>={},exteriorTrace=createHash('sha256');
 function walk(points:XY[],name:string,dt=1/20){
  const maxMove=WALK_METRES_PER_SECOND*dt,feet:ENH[]=[[sim.pose.east,sim.pose.north,sim.pose.height]];
  const begin=frames,blocked=sim.blockedCount;
  for(const [i,p] of points.entries()){
   for(let j=0;j<3000;j++){
    const q=sim.pose,de=p[0]-q.east,dn=p[1]-q.north,L=Math.hypot(de,dn);if(L<1e-6)break;
    const scale=Math.sqrt(Math.min(1,L/maxMove));hint=q.height;cache.clear();
    const t=sim.update(dt,{...blank,right:de/L*scale,forward:dn/L*scale});
    frames++;assert(t.grounded&&Math.hypot(t.east-q.east,t.north-q.north)>0,JSON.stringify({name,i,j,q,t,p}));
    const dh=Math.abs(t.height-q.height);assert(dh<=.18,JSON.stringify({name,i,j,dh,q,t}));
    maxStep=Math.max(maxStep,dh);travelM+=Math.hypot(t.east-q.east,t.north-q.north);const pose:ENH=[t.east,t.north,t.height];trace.update(JSON.stringify(pose)+'\n');feet.push(pose);if(dt===1/20)exteriorTrace.update(JSON.stringify(pose)+'\n');
   }
   assert(Math.hypot(sim.pose.east-p[0],sim.pose.north-p[1])<.00001,JSON.stringify({name,i,p,pose:sim.pose}));
  }
  assert.equal(sim.blockedCount-blocked,0);legs.push({name,frames:frames-begin,pose:sim.pose});if(name==='interior-to-exterior'||name==='exterior-to-interior')indoorFeet[name]=feet;else if(name==='facility-exterior-to-ring'||name==='ring-to-facility-exterior')spurFeet[name]=feet;
 }
 try{
  walk(indoorPoints.slice(0,-1).reverse(),'interior-to-exterior',1/150);
  const exteriorJoinError=Math.abs(sim.pose.height-spur.startFootENH[2]);assert(exteriorJoinError<.002,JSON.stringify({exteriorJoinError,pose:sim.pose}));
  walk(spurPoints.slice(1),'facility-exterior-to-ring');
  ringJoinError=Math.abs(sim.pose.height-spur.endFootENH[2]);assert(ringJoinError<.035,JSON.stringify({ringJoinError,pose:sim.pose}));
  walk(ringPoints.slice(1),'ring-to-native');
  assert.deepEqual([...owners].sort(),['chart','native','transition']);
  // Fail closed with the same active selection but missing actual V/S lease.
  const before=sim.pose,withdrawn=new LocalWalkSim({east:before.east,north:before.north,height:before.height},ix);withdrawn.setDomainId(domainId);
  assert.equal(misses,0,'positive route unexpectedly missed selected S');
  revoke(true);cache.clear();const beforeMisses=misses;withdrawn.update(1/20,{...blank,right:-1});deniedQueries=misses-beforeMisses;assert(deniedQueries>0);assert.equal(withdrawn.pose.east,before.east);assert.equal(withdrawn.pose.north,before.north);assert.equal(withdrawn.blockedCount,1);
  // Negative probes are independent; the main bidirectional route never
  // teleports or resumes from an uncertified foot.
  revoke(false);cache.clear();
  const denied=new LocalWalkSim({east:before.east,north:before.north,height:before.height},ix);denied.setDomainId('wrong-domain');denied.update(1/20,{...blank,right:-1});assert.equal(denied.blockedCount,1);
  assert.deepEqual(sim.pose,before);
  walk(ringPoints.slice(0,-1).reverse(),'native-to-ring');
  walk(spurPoints.slice(0,-1).reverse(),'ring-to-facility-exterior');
  assert(Math.hypot(sim.pose.east-spurPoints[0][0],sim.pose.north-spurPoints[0][1])<.00001);
  assert(Math.abs(sim.pose.height-spur.startFootENH[2])<.002);
  walk(indoorPoints.slice(1),'exterior-to-interior',1/150);
  assert(Math.hypot(sim.pose.east-inside[0],sim.pose.north-inside[1])<.00001);
  assert(Math.abs(sim.pose.height-start.topH)<.002);assert.equal(misses,deniedQueries);
 }finally{revoke(false);cache.clear();indoor.dispose();assert(ridge.release());assert.equal(reg.activeLeaseCount,0);releaseTerrain();}
 // The earlier source geometry audit can be reused only if every accepted
 // indoor foot (at its original 0.1um serialization) and exterior pose
 // stream are unchanged. Otherwise a new full geometry audit is required.
 const rounded=(rows:ENH[])=>rows.map(p=>p.map(x=>+x.toFixed(7)));
 assert.deepEqual(rounded(indoorFeet['interior-to-exterior']),priorIndoor.back);
 assert.deepEqual(rounded(indoorFeet['exterior-to-interior']),priorIndoor.out);
 const exteriorPoseTraceSha256=exteriorTrace.digest('hex');
 assert(steepBelowDeck>0);
 assert.equal(ix.size,0);assert.equal(ix.query({east:spurPoints[0][0],north:spurPoints[0][1],heightH:start.topH+.5,maxDrop:1,domainId}),null);
 return {site,sitePackage,AB,sourceHashes,indoorSourceHashes:indoor.sourceHashes,indoorABHashes:indoor.abHashes,indoorFeetExactPriorGeometry:true,steepBelowDeck,spurFeet:Object.fromEntries(Object.entries(spurFeet).map(([k,v])=>[k,rounded(v)])),exteriorPoseTraceSha256,frames,travelM,legs,owners:[...owners],queries,misses,positiveRouteMisses:misses-deniedQueries,deniedQueries,maxHorizontalErrorM:maxHorizontalError,maxTerrainSlopeDegrees:maxSlope,maxVerticalStepM:maxStep,ringJoinErrorM:ringJoinError,heightRangeM:[minH,maxH],poseTraceSha256:trace.digest('hex'),leaseWithdrawalDenied:true,wrongDomainDenied:true,zeroResidual:true,candidateOnly:true,mountAllowed:false,scope:'single actual AB LocalWalkSim, original indoor S and revised open hinge blockers, actual X02 ridge walkway lease and one C17 selected provider, no production host'};
}
