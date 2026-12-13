import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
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
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
type XY=[number,number];
const AB='b70200cb6d65540d70b9381c9a07fc1f5405dd3b',B='assets-source/world-v4/review-d6-pre/',auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',ab=resolve(auditCurrent?'.':process.env.UW_B_WORKTREE??'../window-b');
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex'),read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
const sourceFiles=['src/client/engine/physics/support.ts','src/client/engine/player/walk-sim.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const dot2=(a:XY,b:XY)=>a[0]*b[0]+a[1]*b[1];
function distance(p:XY,a:XY,b:XY){const v:XY=[b[0]-a[0],b[1]-a[1]],q:XY=[p[0]-a[0],p[1]-a[1]],t=Math.max(0,Math.min(1,dot2(q,v)/dot2(v,v)));return Math.hypot(q[0]-t*v[0],q[1]-t*v[1]);}
export async function walkFacilitySpur(bridge:ReturnType<typeof bindSelectedTerrain<SelectedSiteRef>>,ring:ENH[],revoke:(b:boolean)=>void,site:string,sitePackage:string){
 const sourceHashes:Record<string,string>={};
 for(const f of sourceFiles){const bytes=execFileSync('git',['show',AB+':'+f]);const current=auditCurrent&&f.endsWith('/collision-index.ts')?'src/shared/world-v4/collision-index.ts':f;const actual=fs.readFileSync(resolve(ab,current),'utf8').replace(/\r\n/g,'\n');if(auditCurrent){const committed=execFileSync('git',['show','HEAD:'+current]);assert.equal(actual,committed.toString('utf8').replace(/\r\n/g,'\n'));sourceHashes[current]=sha(committed);console.log('D18_WALK_AUDIT_ONLY '+JSON.stringify({file:f,current,reviewedSha256:sha(bytes),actualSha256:sha(committed),productionAdmission:false}));}else{assert.equal(actual,bytes.toString('utf8'));sourceHashes[f]=sha(bytes);}}
 const imp=(f:string)=>import(pathToFileURL(resolve(ab,f)).href);
 const [{SupportIndex,createWorldTriangleSurfaceProvider},{LocalWalkSim,WALK_METRES_PER_SECOND}]=await Promise.all(sourceFiles.slice(0,2).map(imp));
 const spur=read(B+'d18-'+site.slice(-3)+'-facility-ring-spur-receipt.json'),R=read(B+'registry-candidate.json'),domainId=site;
 assert(spur.site===site&&spur.candidateOnly&&!spur.mountAllowed&&ring.length>2&&(site==='candidate-x01'||spur.status==='PASS_GEOMETRY'));
 assert(Math.hypot(...ring[0].map((v,i)=>v-spur.ringStartENH[i]))<.00001);
 if(site==='candidate-x01')assert(spur.rejectedRoutes.some((p:any)=>p.id==='direct'&&p.hits.length));
 const ix=new SupportIndex(),spurPoints=spur.waypointsEN as XY[],ringPoints=ring.map(p=>p.slice(0,2) as XY),waypoints=[...spurPoints,...ringPoints.slice(1)],last=ringPoints.at(-1)!;
 const segments=[...spurPoints.slice(1).map((p,i)=>[spurPoints[i],p] as [XY,XY]),[ringPoints[0],last] as [XY,XY]];
 let hint=spur.startFootENH[2],queries=0,misses=0,maxHorizontalError=0,minH=Infinity,maxH=-Infinity,maxSlope=0;
 const owners=new Set<string>(),cache=new Map<string,any>();
 const releaseTerrain=ix.registerSurface({id:'d18-c17-selected-same-epoch',domainId,bounds:{west:Math.min(...waypoints.map(p=>p[0]))-1,east:Math.max(...waypoints.map(p=>p[0]))+1,south:Math.min(...waypoints.map(p=>p[1]))-1,north:Math.max(...waypoints.map(p=>p[1]))+1,bottomH:-100,topH:150},
  sample(east:number,north:number){
   if(!segments.some(([a,b])=>distance([east,north],a,b)<=.45))return null;
   const key=east+','+north;if(cache.has(key))return cache.get(key);
   queries++;const h=bridge.queryLocal(east,north,hint);
   if(!h){misses++;cache.set(key,null);return null;}
   assert(h.slopeDegrees<=30&&h.mountAllowed===false);owners.add(h.kind);
   maxSlope=Math.max(maxSlope,h.slopeDegrees);maxHorizontalError=Math.max(maxHorizontalError,Math.hypot(h.enh[0]-east,h.enh[1]-north));
   minH=Math.min(minH,h.enh[2]);maxH=Math.max(maxH,h.enh[2]);
   const result={heightH:h.enh[2],normal:h.localNormal};cache.set(key,result);return result;
  }});
 // Preserve the physical authored entry platform above chart, as an
 // independently named S lease; do not bake it into C's terrain.
 const p=R.placements[sitePackage+':facility-9-entry-landing'],a=R.assetDefinitions[p.assetId],side=read(a.collision.uri),s=side.lowSupport;
 exactPinnedJson(fs.readFileSync(a.collision.uri),R.sidecarIndex[p.assetId].source.sha256,R.sidecarIndex[p.assetId].source.bytes);assert.equal(sha(fs.readFileSync('public'+side.geometryUri)),s.sourceSha256);
 assert.deepEqual(p.compiledTransform.rotation,[0,0,0,1]);assert.deepEqual(p.compiledTransform.scale,[1,1,1]);
 const triangles=s.triangles.map((f:number[])=>f.map(i=>s.verticesENH[i].map((x:number,j:number)=>x+p.compiledTransform.position[j])));
 const releasePlatform=ix.registerSurface(createWorldTriangleSurfaceProvider({id:'d18-authored-entry-platform',domainId,meshes:[{name:'entry',trianglesWorldENH:triangles}],surfaceMeshNames:['entry']}));
 const start=ix.query({east:spurPoints[0][0],north:spurPoints[0][1],heightH:hint+.21,maxDrop:.42,domainId});assert(start&&Math.abs(start.topH-hint)<.002,JSON.stringify(start));
 const sim=new LocalWalkSim({east:spurPoints[0][0],north:spurPoints[0][1],height:start.topH},ix);sim.setDomainId(domainId);
 const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},dt=1/20,maxMove=WALK_METRES_PER_SECOND*dt,trace=createHash('sha256');
 let frames=0,maxStep=0,travelM=0,ringJoinError=0,deniedQueries=0;const legs:Array<{name:string;frames:number;pose:import('../../../src/client/engine/player/walk-sim').WalkPose}>=[];
 function walk(points:XY[],name:string){
  const begin=frames,blocked=sim.blockedCount;
  for(const [i,p] of points.entries()){
   for(let j=0;j<3000;j++){
    const q=sim.pose,de=p[0]-q.east,dn=p[1]-q.north,L=Math.hypot(de,dn);if(L<1e-6)break;
    const scale=Math.sqrt(Math.min(1,L/maxMove));hint=q.height;cache.clear();
    const t=sim.update(dt,{...blank,right:de/L*scale,forward:dn/L*scale});
    frames++;assert(t.grounded&&Math.hypot(t.east-q.east,t.north-q.north)>0,JSON.stringify({name,i,j,q,t,p}));
    const dh=Math.abs(t.height-q.height);assert(dh<=.18,JSON.stringify({name,i,j,dh,q,t}));
    maxStep=Math.max(maxStep,dh);travelM+=Math.hypot(t.east-q.east,t.north-q.north);trace.update(JSON.stringify([t.east,t.north,t.height])+'\n');
   }
   assert(Math.hypot(sim.pose.east-p[0],sim.pose.north-p[1])<.00001,JSON.stringify({name,i,p,pose:sim.pose}));
  }
  assert.equal(sim.blockedCount-blocked,0);legs.push({name,frames:frames-begin,pose:sim.pose});
 }
 try{
  walk(spurPoints.slice(1),'facility-exterior-to-ring');
  ringJoinError=Math.abs(sim.pose.height-spur.endFootENH[2]);assert(ringJoinError<.035,JSON.stringify({ringJoinError,pose:sim.pose}));
  walk(ringPoints.slice(1),'ring-to-native');
  assert.deepEqual([...owners].sort(),['chart','native','transition']);
  // Fail closed with the same active selection but missing actual V/S lease.
  const before=sim.pose,withdrawn=new LocalWalkSim({east:before.east,north:before.north,height:before.height},ix);withdrawn.setDomainId(domainId);
  assert.equal(misses,0,'positive route unexpectedly missed selected S');
  revoke(true);cache.clear();const beforeMisses=misses;withdrawn.update(dt,{...blank,right:-1});deniedQueries=misses-beforeMisses;assert(deniedQueries>0);assert.equal(withdrawn.pose.east,before.east);assert.equal(withdrawn.pose.north,before.north);assert.equal(withdrawn.blockedCount,1);
  // Negative probes are independent; the main bidirectional route never
  // teleports or resumes from an uncertified foot.
  revoke(false);cache.clear();
  const denied=new LocalWalkSim({east:before.east,north:before.north,height:before.height},ix);denied.setDomainId('wrong-domain');denied.update(dt,{...blank,right:-1});assert.equal(denied.blockedCount,1);
  assert.deepEqual(sim.pose,before);
  walk(ringPoints.slice(0,-1).reverse(),'native-to-ring');
  walk(spurPoints.slice(0,-1).reverse(),'ring-to-facility-exterior');
  assert(Math.hypot(sim.pose.east-spurPoints[0][0],sim.pose.north-spurPoints[0][1])<.00001);
  assert(Math.abs(sim.pose.height-start.topH)<.002);assert.equal(misses,deniedQueries);
 }finally{revoke(false);cache.clear();releasePlatform();releaseTerrain();}
 assert.equal(ix.size,0);assert.equal(ix.query({east:spurPoints[0][0],north:spurPoints[0][1],heightH:start.topH+.5,maxDrop:1,domainId}),null);
 return {site,sitePackage,AB,sourceHashes,frames,travelM,legs,owners:[...owners],queries,misses,positiveRouteMisses:misses-deniedQueries,deniedQueries,maxHorizontalErrorM:maxHorizontalError,maxTerrainSlopeDegrees:maxSlope,maxVerticalStepM:maxStep,ringJoinErrorM:ringJoinError,heightRangeM:[minH,maxH],poseTraceSha256:trace.digest('hex'),leaseWithdrawalDenied:true,wrongDomainDenied:true,zeroResidual:true,candidateOnly:true,mountAllowed:false,scope:'actual AB LocalWalkSim plus one C17 selected provider, source-certified exterior and ring route, no live body collider registration or host'};
}
