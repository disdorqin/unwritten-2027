/** Offline D hull landing candidate: same frame graph, no new authority.
 * A raised ship datum is not a foot anchor. The old point route/capture
 * are disabled on a hull-required graph. No host or deployment here. */
import {Vec,Quaternion as Q,reframe} from './vendor/inertialref/spatial/index.ts';
import type {FrameGraph,Quat,Vec3} from './vendor/inertialref/spatial/index.ts';
import {SYSTEM,getFlightSite,siteFrame,enhToLocal,systemModel} from './system.ts';
import type {ENH} from './system.ts';
import {SHIPS,time} from './flight.ts';
import type {ShipRole,Flight,OfflinePermit} from './flight.ts';
export interface HullLandingStance {
 readonly site:string;readonly role:ShipRole;readonly rootENH:ENH;
 readonly yawRadians:number;
 readonly terrainDigest:string;readonly terrainMeshHash:string;
 readonly gearSha256:string;readonly rampSha256:string;readonly geometryDigest:string;
 readonly gearSupportSha256:string;readonly rampSupportSha256:string;
}
const digest=(s:string)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const key=(s:string,r:ShipRole)=>s+'/'+r;
export function createHullLandingCatalog(rows:readonly HullLandingStance[]){
 const map=new Map<string,Readonly<HullLandingStance>>();
 for(const row of rows){
  const k=key(row.site,row.role),rotate=row.site==='candidate-x02'&&['expedition','transport-engineering'].includes(row.role);
  if(!/^candidate-x0[1-6]$/.test(row.site)||!Object.hasOwn(SHIPS,row.role)||map.has(k)||
   !Array.isArray(row.rootENH)||row.rootENH.length!==3||!row.rootENH.every(Number.isFinite)||
   row.yawRadians!==(rotate?Math.PI:0)||![row.terrainDigest,row.terrainMeshHash,row.gearSha256,row.rampSha256,row.geometryDigest,row.gearSupportSha256,row.rampSupportSha256].every(digest))throw Error('invalid or duplicate hull stance '+k);
  map.set(k,Object.freeze({...row,rootENH:Object.freeze([...row.rootENH]) as ENH}));
 }
 if(map.size!==24)throw Error('incomplete hull stance catalog');
 return Object.freeze({resolve(site:string,role:ShipRole){
  const row=map.get(key(site,role));if(!row)throw Error('unknown hull stance');return row;
 },size:map.size});
}
export type HullLandingCatalog=ReturnType<typeof createHullLandingCatalog>;
export interface HullLandingSnapshot {
 /** A trusted host callback must obtain this from current leases, not clients. */
 readonly site:string;readonly role:ShipRole;readonly graphRevision:string;readonly tick:number;readonly generation:number;
 readonly terrainDigest:string;readonly terrainMeshHash:string;readonly gearSha256:string;readonly rampSha256:string;readonly geometryDigest:string;
 readonly gearSupportSha256:string;readonly rampSupportSha256:string;
 readonly sweptHullClear:boolean;readonly gearContactReady:boolean;readonly rampSupportReady:boolean;readonly hatchClosed:boolean;readonly selectedShipLeaseReady:boolean;
}
export type ReadHullLandingSnapshot=(request:Readonly<{site:string;role:ShipRole;graphRevision:string;tick:number;generation:number}>)=>HullLandingSnapshot|null;
export function hullLandingTarget(g:FrameGraph,catalog:HullLandingCatalog,id:string,role:ShipRole){
 if(systemModel(g).physical?.landingPolicy!=='hull-required')throw Error('explicit hull-required graph needed');
 const site=getFlightSite(g,id),stance=catalog.resolve(id,role);
 if(!site.bodyFixedAnchorRadius||Math.abs(site.entry[0]-stance.rootENH[0])>1e-8||Math.abs(site.entry[1]-stance.rootENH[1])>1e-8||
   stance.rootENH[2]-site.entry[2]<2||stance.rootENH[2]-site.entry[2]>5)throw Error('hull stance does not match immutable pad');
 return Object.freeze({stance,frame:siteFrame(id),position:enhToLocal(stance.rootENH),orientation:Q.fromAxisAngle(Vec.UNIT_Y,stance.yawRadians)});
}
const finiteVec=(v:Vec3)=>[v.x,v.y,v.z].every(Number.isFinite);
const finiteQuat=(q:Quat)=>[q.x,q.y,q.z,q.w].every(Number.isFinite)&&Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)<1e-5;
export function prepareHullLandingIntent(g:FrameGraph,s:Flight,id:string,p:OfflinePermit,catalog:HullLandingCatalog,generation:number,readSnapshot:ReadHullLandingSnapshot){
 if(p.allow!==true||p.device!=='pc'||p.scope!=='offline-candidate'||s.phase!=='flight'||s.body.frame!==SYSTEM||!Number.isSafeInteger(s.tick)||s.tick<0||!Number.isSafeInteger(generation)||generation<=0||
  !finiteVec(s.body.position)||!finiteVec(s.body.velocity)||!finiteVec(s.body.angularVelocity)||!finiteQuat(s.body.orientation))throw Error('invalid hull intent input');
 const target=hullLandingTarget(g,catalog,id,s.role),a=target.stance,local=reframe(g,s.body,target.frame,time(s));
 const dot=Math.abs(local.orientation.x*target.orientation.x+local.orientation.y*target.orientation.y+local.orientation.z*target.orientation.z+local.orientation.w*target.orientation.w);
 const angularError=2*Math.acos(Math.max(-1,Math.min(1,dot)));
 if(Vec.distance(local.position,target.position)>.15||angularError>Math.PI/360||Vec.length(local.velocity)>.15||Vec.length(local.angularVelocity)>.05)throw Error('unsafe deployed hull pose');
 const request=Object.freeze({site:id,role:s.role,graphRevision:systemModel(g).revision,tick:s.tick,generation});
 const proof=readSnapshot(request);
 if(!proof||Object.entries(request).some(([k,v])=>proof[k as keyof HullLandingSnapshot]!==v)||
  proof.terrainDigest!==a.terrainDigest||proof.terrainMeshHash!==a.terrainMeshHash||proof.gearSha256!==a.gearSha256||proof.rampSha256!==a.rampSha256||proof.geometryDigest!==a.geometryDigest||proof.gearSupportSha256!==a.gearSupportSha256||proof.rampSupportSha256!==a.rampSupportSha256||
  ![proof.sweptHullClear,proof.gearContactReady,proof.rampSupportReady,proof.hatchClosed,proof.selectedShipLeaseReady].every(x=>x===true))throw Error('missing or stale trusted hull evidence');
 // No phase change, no snap, no deployment, no disembark, no permission.
 return Object.freeze({kind:'hull-landing-intent-only' as const,...request,stance:a,poseErrorM:Vec.distance(local.position,target.position),angularErrorRadians:angularError,
  requiresAuthority:true as const,mountAllowed:false as const});
}
