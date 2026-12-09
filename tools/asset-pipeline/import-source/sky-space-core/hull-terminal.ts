/** Conservative terminal motion for the actual closed near ship assembly.
 * This is an offline geometric witness, NOT a second controller. The
 * certificate applies to chart-linear translation + shortest-arc attitude
 * interpolation only. Gear/ramp deployment and global hull flight excluded. */
import {Vec,Quaternion as Q,reframe,vec3} from './vendor/inertialref/spatial/index.ts';
import type {FrameGraph,FrameState,Quat} from './vendor/inertialref/spatial/index.ts';
import {SYSTEM,siteFrame,localToENH,systemModel} from './system.ts';
import {DT} from './flight.ts';
import type {ShipRole,Waypoint} from './flight.ts';
import {hullLandingTarget} from './hull-landing.ts';
import type {HullLandingCatalog} from './hull-landing.ts';
type V=readonly [number,number,number];
export interface TerminalEnvelope {
 readonly site:string;readonly role:ShipRole;
 readonly rootENH:V;readonly yawRadians:number;
 readonly minLocalENH:V;readonly maxLocalENH:V;
 readonly boundingRadiusM:number;readonly maxObstacleTopH:number;
 readonly geometryDigest:string;readonly sourceDigest:string;
}
export interface HullMotion {readonly role:string;readonly tick:number;readonly start:FrameState;readonly end:FrameState}
const finite=(v:V)=>v.length===3&&v.every(Number.isFinite);
const angle=(a:Quat,b:Quat)=>{
 if(![a.x,a.y,a.z,a.w].every(Number.isFinite)||Math.abs(Math.hypot(a.x,a.y,a.z,a.w)-1)>1e-5)return Infinity;
 return 2*Math.acos(Math.min(1,Math.abs(a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w)));
};
export const TERMINAL_POSITION_TOLERANCE=.15;
export const TERMINAL_ATTITUDE_TOLERANCE=Math.PI/360;
export function createTerminalEnvelope(g:FrameGraph,catalog:HullLandingCatalog,e:TerminalEnvelope){
 const target=hullLandingTarget(g,catalog,e.site,e.role);
 if(e.geometryDigest!==target.stance.geometryDigest||e.sourceDigest!==target.stance.terrainDigest||
  !finite(e.rootENH)||!finite(e.minLocalENH)||!finite(e.maxLocalENH)||
  !e.rootENH.every((x,i)=>x===target.stance.rootENH[i])||e.yawRadians!==target.stance.yawRadians||
  !Number.isFinite(e.boundingRadiusM)||e.boundingRadiusM<=0||!Number.isFinite(e.maxObstacleTopH)||
  e.minLocalENH.some((x,i)=>x>e.maxLocalENH[i])||
  [...e.minLocalENH,...e.maxLocalENH].some(x=>Math.abs(x)>e.boundingRadiusM))throw Error('invalid terminal hull envelope');
 const rotationMargin=2*e.boundingRadiusM*Math.sin(TERMINAL_ATTITUDE_TOLERANCE/2);
 // Previous exact selected-GLB survey measured the maximum obstacle top
 // over this entire expanded footprint. Vertical position margin is also
 // subtracted, so even the certified ground-root pose is conservative.
 const clearance=e.rootENH[2]+e.minLocalENH[2]-TERMINAL_POSITION_TOLERANCE-rotationMargin-e.maxObstacleTopH;
 if(clearance<.25-1e-8)throw Error('insufficient terminal hull clearance');
 const immutable=Object.freeze({...e,rootENH:Object.freeze([...e.rootENH]) as V,minLocalENH:Object.freeze([...e.minLocalENH]) as V,maxLocalENH:Object.freeze([...e.maxLocalENH]) as V});
 return Object.freeze({envelope:immutable,clearanceM:clearance,rotationMarginM:rotationMargin,
  interpolation:'site-local-linear-root-shortest-arc-attitude' as const});
}
export type TerminalCertificate=ReturnType<typeof createTerminalEnvelope>;
export function terminalHullSegmentClear(g:FrameGraph,cert:TerminalCertificate,m:HullMotion):boolean{
 const e=cert.envelope;
 if(systemModel(g).physical?.landingPolicy!=='hull-required'||m.role!==e.role||
  !Number.isSafeInteger(m.tick)||m.tick<0||m.start.frame!==SYSTEM||m.end.frame!==SYSTEM)return false;
 const frame=siteFrame(e.site),q=Q.fromAxisAngle(Vec.UNIT_Y,e.yawRadians);
 // The translation cylinder is convex; the small quaternion geodesic
 // ball is convex for shortest arcs. Endpoints bound the entire declared
 // interpolation. No claim for a different interpolation or deforming kit.
 for(const [state,tick] of [[m.start,m.tick],[m.end,m.tick+1]] as const){
  const x=reframe(g,state,frame,tick*DT),p=localToENH(x.position);
  if(!finite(p)||Math.hypot(p[0]-e.rootENH[0],p[1]-e.rootENH[1])>TERMINAL_POSITION_TOLERANCE||
    p[2]<e.rootENH[2]-.0001||p[2]>e.rootENH[2]+35||
    angle(x.orientation,q)>TERMINAL_ATTITUDE_TOLERANCE)return false;
 }
 return true;
}
export function terminalHullWaypoints(g:FrameGraph,catalog:HullLandingCatalog,site:string,role:ShipRole,direction:'descend'|'ascend'):Waypoint[]{
 const target=hullLandingTarget(g,catalog,site,role);
 const wp=(h:number,speed:number,radius:number,capture:boolean):Waypoint=>({
  frame:target.frame,point:Vec.add(target.position,vec3(0,h,0)),orientation:target.orientation,speed,radius,capture});
 return direction==='descend'?[wp(2,2,.04,true),wp(.10,.30,.02,true)]:[wp(2,1,.04,true),wp(30,5,.04,true)];
}
