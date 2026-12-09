/**
 * Candidate-only geometry gate for C's fixed dynamic leaf endpoint pairs.
 * The existing Presence owner must supply a complete, fresh occupancy census.
 * This module neither changes a door nor grants an activity/domain.
 */
import type {Transform} from '../shared/world-v4/schema.js';
type Vec3=readonly [number,number,number];
export type DoorSweepInput=Readonly<{instanceId:string;domainId:string;sourceTransform:Transform;poses:{open:Transform;closed:Transform}}>;
export type DoorSweep=Readonly<{instanceId:string;domainId:string;hinge:Vec3;radius:number;minH:number;maxH:number;angle:number;sourceOffset:number}>;
const check=(ok:unknown,why:string)=>{if(!ok)throw Error(why);};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function frame(t:Transform){
 check(t&&t.position.length===3&&t.position.every(finite)&&t.scale.length===3&&t.scale.every(v=>finite(v)&&v>0)&&t.rotation.length===4&&t.rotation.every(finite)&&
 Math.abs(Math.hypot(...t.rotation)-1)<1e-6&&Math.abs(t.rotation[0])<1e-8&&Math.abs(t.rotation[1])<1e-8,'nonplanar leaf frame');
 const a=2*Math.atan2(t.rotation[2],t.rotation[3]);
 return {p:t.position,c:Math.cos(a),s:Math.sin(a),a,scale:t.scale};
}
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** Recover the fixed hinge from two exact rigid transforms. The disk is a
 * conservative all-angle superset of the swept solid, not sampled clearance. */
export function buildDoorSweep(row:DoorSweepInput,min:Vec3,max:Vec3):DoorSweep{
 check(!!row.instanceId&&!!row.domainId&&min.length===3&&max.length===3&&min.every((v,i)=>finite(v)&&finite(max[i])&&v<max[i]!),'invalid leaf bounds');
 const a=frame(row.poses.closed),b=frame(row.poses.open),s=frame(row.sourceTransform);
 check(a.scale.every((v,i)=>v===b.scale[i]&&v===s.scale[i])&&Math.abs(a.p[2]-b.p[2])<1e-7,'leaf height/scale mismatch');
 const angle=wrap(b.a-a.a);
 check(Math.abs(Math.abs(angle)-Math.PI/2)<1e-6,'unsupported leaf rotation');
 // (Rclosed-Ropen)*scaledLocalHinge = translationOpen-translationClosed.
 const u=a.c-b.c,v=a.s-b.s,dx=b.p[0]-a.p[0],dy=b.p[1]-a.p[1],den=u*u+v*v;
 const x=(u*dx+v*dy)/den,y=(-v*dx+u*dy)/den;
 const hinge:[number,number,number]=[a.p[0]+a.c*x-a.s*y,a.p[1]+a.s*x+a.c*y,a.p[2]+min[2]*a.scale[2]];
 check(Math.hypot(b.p[0]+b.c*x-b.s*y-hinge[0],b.p[1]+b.s*x+b.c*y-hinge[1])<1e-7,'hinge residual');
 const radius=Math.max(...[min[0],max[0]].flatMap(e=>[min[1],max[1]].map(n=>Math.hypot(e*a.scale[0]-x,n*a.scale[1]-y))));
 // One reviewed camp source has a 45mm parallel translation relative to its
 // corrected open endpoint. Include the complete initial translation in the
 // occupancy envelope; never silently snap an occupied original leaf.
 const base=[a,b].find(f=>Math.abs(wrap(f.a-s.a))<1e-7);
 check(base,'source orientation not one of the endpoints');
 const sourceOffset=Math.hypot(...s.p.map((n,i)=>n-base!.p[i]!));
 check(sourceOffset<=.0500001,'unreviewed source correction');
 return Object.freeze({instanceId:row.instanceId,domainId:row.domainId,hinge:Object.freeze(hinge),radius:radius+sourceOffset,
  minH:Math.min(a.p[2],s.p[2])+min[2]*a.scale[2],maxH:Math.max(a.p[2],s.p[2])+max[2]*a.scale[2],angle,sourceOffset});
}
export type DoorOccupant=Readonly<{domainId:string;east:number;north:number;height:number;radius:number;bodyHeight:number;certified:boolean}>;
/** Unknown/presentation-only/airborne contact must not be dropped from the
 * census. It fails closed even when its reported point appears distant. */
export function doorSweepClear(sweep:DoorSweep,census:Readonly<{complete:boolean;occupants:readonly DoorOccupant[]}>):boolean{
 if(!census.complete)return false;
 for(const p of census.occupants){
  if(p.domainId!==sweep.domainId)continue;
  if(!p.certified||![p.east,p.north,p.height,p.radius,p.bodyHeight].every(finite)||p.radius<=0||p.bodyHeight<=0)return false;
  if(p.height>sweep.maxH||p.height+p.bodyHeight<sweep.minH)continue;
  if(Math.hypot(p.east-sweep.hinge[0],p.north-sweep.hinge[1])<=sweep.radius+p.radius+.001)return false;
 }
 return true;
}
