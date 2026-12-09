/** Host-consumable synchronous terrain support, tied to one actual selection.
 * No regeneration, no worker RPC, no world authority. AB must separately apply
 * body clearance, water, dynamic occupancy, original activity and portal rules. */
import {digestAsync,bytes} from './byte-hash.ts';
import {createSiteSurface,chartPoint,project,unit,scale,dot,sub,type Hit,type V,type XY,type SiteFrame} from './site-surface.ts';
import {directionToFace} from './vendor/inertialref/packages/universe/src/regions.ts';
import type {createTerrainSelection,SiteResource} from './terrain-selection.ts';
type Selection=ReturnType<typeof createTerrainSelection>;
export const RING_LOCK_SHA256='b5ddb1310936d6111265ed0f07f6e565ed1ddba6ba62499578dcb4e183e349d7';
type Route={startENH:V;endENH:V;stripHalfWidthProjectedM:number;maxRingTriangleSlopeDegrees:number;maxSampleSlopeDegrees:number;maxStepM:number;sourceDigest:string;meshHash:string;onlyTerrain:boolean;mountAllowed:boolean};
type RouteRow={site:string;limitDegrees:number;route:Route;chart:{gridSha256:string;tileRefsSha256:string;frame:SiteFrame};scene:{sourceDigest:string;meshHash:string;nonTerrainTriangleOverlap:unknown[];aboveNominalSphereAtSamples:boolean}};
type Lock={candidateOnly:boolean;mountAllowed:boolean;sourceRevision:string;rows:RouteRow[]};
const radius=500000,level=12,N=2**level,valid=(v:V)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function regionAt(d:V){const f=directionToFace({x:d[0],y:d[1],z:d[2]}),u=(f.u+1)*N/2,v=(f.v+1)*N/2,i=Math.max(0,Math.min(N-1,Math.floor(u))),j=Math.max(0,Math.min(N-1,Math.floor(v)));return {region:{face:f.face,level,i,j},u:Math.min(1,Math.max(0,u-i)),v:Math.min(1,Math.max(0,v-j))};}
export async function bindSelectedSiteSurface(selection:Selection,site:SiteResource,sourceGrid:Float32Array,lockBytes:Uint8Array){
 if(await digestAsync(lockBytes)!==RING_LOCK_SHA256)throw Error('unapproved D route lock');
 const lock:Lock=JSON.parse(new TextDecoder().decode(lockBytes)),row=lock.rows.find(r=>r.site===site.site);
 if(!lock.candidateOnly||lock.mountAllowed||!row||row.route.sourceDigest!==site.sourceDigest||row.route.meshHash!==site.meshHash||row.scene.sourceDigest!==site.sourceDigest||row.scene.meshHash!==site.meshHash||row.scene.nonTerrainTriangleOverlap.length||!row.scene.aboveNominalSphereAtSamples||row.limitDegrees!==30||row.route.stripHalfWidthProjectedM!==.4||row.route.maxRingTriangleSlopeDegrees>30||row.route.maxSampleSlopeDegrees>30||row.route.maxStepM>.18||!row.route.onlyTerrain||row.route.mountAllowed)throw Error('route identity/qualification mismatch');
 const k=JSON.parse(site.selectionKey),frame:SiteFrame={anchor:k[15],east:k[16],north:k[17],up:k[18]},grid=sourceGrid.slice();
 const planet=['red-gravel','floating-garden','silent-signal'][Math.floor((Number(site.site.slice(-2))-1)/2)],family=JSON.parse(k[1]);
 if(k[2]!==site.site||k[3]!==lock.sourceRevision||k[4]!==site.sourceDigest||k[5]!==row.chart.gridSha256||family[0]!=='cosmos'||family[2].id!==planet||await digestAsync(bytes(grid))!==row.chart.gridSha256||await digestAsync(new TextEncoder().encode(JSON.stringify(site.tileRefs)))!==row.chart.tileRefsSha256||JSON.stringify(frame)!==JSON.stringify(row.chart.frame)||!Object.values(frame).every(valid))throw Error('authored grid/frame mismatch');
 // Verify at binding as well as the normal selection prepare step. Same
 // actual selected resource reference must still own the query on every call.
 await selection.verifySite(site);
 const surface=createSiteSurface(frame,grid,{...site.mesh,key:site.selectionKey},radius),route=row.route;
 const toDirection=(p:XY):V=>unit([0,1,2].map(i=>dot(frame.anchor,frame.up)*frame.up[i]+p[0]*frame.east[i]+p[1]*frame.north[i]) as V);
 const start=project(frame,chartPoint(frame,...route.startENH)),end=project(frame,chartPoint(frame,...route.endENH)),dx=end[0]-start[0],dy=end[1]-start[1],length=Math.hypot(dx,dy),axis:XY=[dx/length,dy/length],side:XY=[-axis[1],axis[0]];
 if(!(length>100))throw Error('invalid corridor extent');
 let disposed=false;
 function coords(d:V){if(dot(d,frame.up)<=0)return;const q=project(frame,d),x=q[0]-start[0],y=q[1]-start[1];return {along:x*axis[0]+y*axis[1],across:x*side[0]+y*side[1],q};}
 let checkedRevision=-1,activeForRevision=false;
 function active(){if(disposed)return false;const r=selection.currentRevision();if(r!==checkedRevision){checkedRevision=r;const s=selection.siteQueryState(site.site);activeForRevision=selection.isSiteActive(site)&&s?.selectionKey===site.selectionKey&&s?.generation===site.generation;}return activeForRevision;}
 function sampleTerrain(direction:V):Hit|undefined{
  if(!active()||!valid(direction)||Math.hypot(...direction)===0)return;
  const d=unit(direction),{region,u,v}=regionAt(d),owner=selection.supportOwner(region);
  if(owner?.kind==='site'){if(owner.resource!==site)return;return surface.chartHit(d)??surface.transitionHit(d);}
  if(owner?.kind==='native'){const h=selection.sampleNative(region,u,v);if(!h)return;return {...h,kind:'native',bodyFixed:scale(d,radius+h.height)};}
 }
 // D certified a full projected 0.8m strip; reserve .28m for the
 // sampled footprint and .02m tolerance. The centre may deviate <=.10m.
 const slack=.4-.28-.02;
 function sampleWalk(direction:V){
  if(!active()||!valid(direction)||Math.hypot(...direction)===0)return;
  const c=coords(unit(direction));if(!c||c.along< -1e-7||c.along>length+1e-7||Math.abs(c.across)>slack+1e-8)return;
  const hits:Hit[]=[];let maxSlope=0;
  for(const o of [0,-.28,.28]){const p:XY=[c.q[0]+o*side[0],c.q[1]+o*side[1]],d=toDirection(p),h=sampleTerrain(d);if(!h)return;const slope=Math.acos(Math.max(-1,Math.min(1,dot(d,h.normal))))*180/Math.PI;if(slope>row.limitDegrees)return;maxSlope=Math.max(maxSlope,slope);hits.push(h);}
  return {hit:hits[0],maxSlopeDegrees:maxSlope,alongM:c.along,crossTrackM:c.across,selectionRevision:selection.currentRevision(),mountAllowed:false as const};
 }
 // Bounded terrain-only movement test; actual body sweep remains AB-owned.
 function probeSegment(from:V,to:V){
  if(!valid(from)||!valid(to)||!Math.hypot(...from)||!Math.hypot(...to))return;
  const a=coords(unit(from)),b=coords(unit(to));if(!a||!b)return;
  const dist=Math.hypot(b.q[0]-a.q[0],b.q[1]-a.q[1]);if(dist>2)return;
  const steps=Math.max(1,Math.ceil(dist/.25));let previous:Hit|undefined,maxStep=0,maxSlope=0;const revision=selection.currentRevision();
  for(let i=0;i<=steps;i++){const t=i/steps,d=toDirection([a.q[0]+(b.q[0]-a.q[0])*t,a.q[1]+(b.q[1]-a.q[1])*t]),r=sampleWalk(d);if(!r||r.selectionRevision!==revision)return;if(previous){const step=Math.abs(dot(sub(r.hit.bodyFixed,previous.bodyFixed),unit(r.hit.bodyFixed)));if(step>.18)return;maxStep=Math.max(maxStep,step);}previous=r.hit;maxSlope=Math.max(maxSlope,r.maxSlopeDegrees);}
  return {samples:steps+1,maxStepM:maxStep,maxSlopeDegrees:maxSlope,selectionRevision:revision,mountAllowed:false as const};
 }
 return {site:site.site,sourceDigest:site.sourceDigest,meshHash:site.meshHash,lengthProjectedM:length,centerSlackM:slack,route,pointAt(t:number,offset=0){if(!Number.isFinite(t)||t<0||t>1||!Number.isFinite(offset))throw Error('invalid route coordinate');return toDirection([start[0]+dx*t+side[0]*offset,start[1]+dy*t+side[1]*offset]);},sampleTerrain,sampleWalk,probeSegment,dispose(){disposed=true;surface.dispose();},authority:'none' as const,mountAllowed:false as const};
}
