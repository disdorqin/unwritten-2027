/** D19 exact station-local constraint and free-flight exclusion sphere.
 * One existing host tick; no second clock, server, authority or teleport.
 * Station-local coordinates remain exact during the narrow berth seam.
 * A host must supply current actual geometry, occupancy and authorization.
 * This module produces candidate pose paths, not forces or a docking latch. */
import {Vec,Quaternion as Q,reframe,vec3} from './vendor/inertialref/spatial/index.ts';
import type {FrameGraph,FrameState,Vec3,Quat,FrameId} from './vendor/inertialref/spatial/index.ts';
import {DOCK,SYSTEM,systemModel} from './system.ts';
import type {ENH} from './system.ts';
import type {HullMotion} from './hull-terminal.ts';
import {DT} from './flight.ts';
export interface BerthEnvelope {readonly stationCenterENH:ENH;readonly berthENH:ENH;readonly actualStationOuterRadiusM:number;readonly movingHullRadiusM:number;readonly fixedColumnHeightM:number;readonly otherStaticColumnHits:readonly string[];readonly candidateOnly:boolean;readonly mountAllowed:boolean}
const finite=(v:Vec3)=>[v.x,v.y,v.z].every(Number.isFinite);
const exact=(a:Vec3,b:Vec3)=>Vec.distance(a,b)<1e-9;
const angle=(a:Quat,b:Quat)=>2*Math.acos(Math.min(1,Math.abs(a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w)));
const quatOK=(q:Quat)=>[q.x,q.y,q.z,q.w].every(Number.isFinite)&&Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)<1e-6;
const safeTick=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const immutableV=(p:Vec3)=>Object.freeze({...p});
const chordDistance=(a:Vec3,b:Vec3)=>{const d=Vec.sub(b,a),l=Vec.dot(d,d),t=l?Math.max(0,Math.min(1,-Vec.dot(a,d)/l)):0;return Vec.length(Vec.add(a,Vec.scale(d,t)));};
export function createBerthTransit(g:FrameGraph,p:BerthEnvelope){
 if(systemModel(g).physical?.landingPolicy!=='hull-required'||!p.candidateOnly||p.mountAllowed!==false||p.otherStaticColumnHits.length||
  ![...p.stationCenterENH,...p.berthENH,p.actualStationOuterRadiusM,p.movingHullRadiusM,p.fixedColumnHeightM].every(Number.isFinite)||
  p.actualStationOuterRadiusM<=0||p.movingHullRadiusM<=0||p.fixedColumnHeightM<=0)throw Error('invalid berth envelope');
 // Preserve the original station centre and berth ENH exactly. DOCK is
 // an offline reference in the graph; this adapter does not register it.
 const [e,n,h]=p.berthENH.map((x,i)=>x-p.stationCenterENH[i]),base=immutableV(vec3(e,h,-n)),top=immutableV(Vec.add(base,vec3(0,p.fixedColumnHeightM,0)));
 const exclusion=p.actualStationOuterRadiusM+p.movingHullRadiusM+1;
 if(Vec.length(top)<exclusion+10)throw Error('berth exit not outside station');
 const local=(m:FrameState,tick:number)=>reframe(g,m,DOCK,tick*DT);
 function freeClear(m:HullMotion){
  if(m.role!=='expedition'||m.start.frame!==SYSTEM||m.end.frame!==SYSTEM||!safeTick(m.tick))return false;
  const a=local(m.start,m.tick).position,b=local(m.end,m.tick+1).position;
  return finite(a)&&finite(b)&&chordDistance(a,b)>=exclusion;
 }
 function pose(direction:'depart'|'arrive',startTick:number,tick:number,durationTicks:number):FrameState{
  if(!['depart','arrive'].includes(direction)||!safeTick(startTick)||!safeTick(tick)||!safeTick(durationTicks)||durationTicks<20||tick<startTick||tick>startTick+durationTicks)throw Error('invalid constraint tick');
  const u=(tick-startTick)/durationTicks,f=u*u*(3-2*u),df=6*u*(1-u)/(durationTicks*DT),d=direction==='depart'?1:-1,
   y=base.y+p.fixedColumnHeightM*(d===1?f:1-f);
  return {frame:DOCK,position:vec3(base.x,y,base.z),orientation:Q.IDENTITY,velocity:vec3(0,d*p.fixedColumnHeightM*df,0),angularVelocity:Vec.ZERO};
 }
 /** Actual local pose must be exactly on the certified docking datum.
  * Never reconstruct it from large-coordinate float render positions. */
 function exactEndpoint(s:FrameState,which:'base'|'top'){
  return s.frame===DOCK&&exact(s.position,which==='base'?base:top)&&Vec.length(s.velocity)<1e-9&&Vec.length(s.angularVelocity)<1e-9&&quatOK(s.orientation)&&angle(s.orientation,Q.IDENTITY)<1e-8;
 }
 return Object.freeze({base,top,exclusion,freeClear,pose,exactEndpoint,requiresAuthority:true as const,mountAllowed:false as const});
}
export type LocalBox=Readonly<{min:Vec3;max:Vec3}>;
export function createPrecisionAlignment(start:FrameState,target:Vec3,orientation:Quat,box:LocalBox,startTick:number,durationTicks:number){
 if(!safeTick(startTick)||!safeTick(durationTicks)||durationTicks<10||durationTicks>120||
 ![start.position,start.velocity,start.angularVelocity,target,box.min,box.max].every(finite)||!quatOK(start.orientation)||!quatOK(orientation)||angle(start.orientation,orientation)>Math.PI/360||Vec.length(start.velocity)>.35||Vec.length(start.angularVelocity)>.15)throw Error('unsafe alignment start');
 const T=durationTicks*DT,a=immutableV(start.position),b=immutableV(Vec.add(a,Vec.scale(start.velocity,T/3))),c=immutableV(target);
 const inBox=(p:Vec3)=>p.x>=box.min.x&&p.x<=box.max.x&&p.y>=box.min.y&&p.y<=box.max.y&&p.z>=box.min.z&&p.z<=box.max.z;
 // Cubic Bezier lies within convex hull of its four control points.
 // Target/control2 equal: exact zero final velocity; start derivative
 // equals actual local velocity. Shortest-arc orientation inside the
 // certified small angular ball. Attitude is constraint, not dynamics.
 if(![a,b,c].every(inBox))throw Error('alignment control hull outside clearance');
 const frame=start.frame,q0=Object.freeze({...start.orientation}),q1=Object.freeze({...orientation});
 function pose(tick:number):FrameState{
  if(!safeTick(tick)||tick<startTick||tick>startTick+durationTicks)throw Error('invalid alignment tick');
  const u=(tick-startTick)/durationTicks,v=1-u;
  const position=Vec.add(Vec.add(Vec.scale(a,v*v*v),Vec.scale(b,3*v*v*u)),Vec.scale(c,3*v*u*u+u*u*u));
  const velocity=Vec.scale(Vec.add(Vec.scale(Vec.sub(b,a),v*v),Vec.scale(Vec.sub(c,b),2*v*u)),3/T);
  // Constraint attitude interpolation; no claim of continuous torque
  // or matching pre-constraint angular acceleration.
  return {frame,position:tick===startTick?{...a}:tick===startTick+durationTicks?{...c}:position,velocity,orientation:Q.slerp(q0,q1,u*u*(3-2*u)),angularVelocity:Vec.ZERO};
 }
 return Object.freeze({pose,startTick,endTick:startTick+durationTicks,controlPoints:[a,b,c,c],requiresAuthority:true as const,mountAllowed:false as const});
}
export function exactVerticalContactPose(frame:FrameId,root:Vec3,orientation:Quat,hoverM:number,direction:'contact'|'lift',startTick:number,tick:number,durationTicks:number):FrameState{
 if(!finite(root)||!quatOK(orientation)||hoverM!==.1||!['contact','lift'].includes(direction)||!safeTick(startTick)||!safeTick(tick)||!safeTick(durationTicks)||durationTicks<20||tick<startTick||tick>startTick+durationTicks)throw Error('invalid contact constraint');
 const u=(tick-startTick)/durationTicks,f=u*u*(3-2*u),d=direction==='lift'?1:-1,df=6*u*(1-u)/(durationTicks*DT);
 return {frame,position:Vec.add(root,vec3(0,hoverM*(d===1?f:1-f),0)),orientation,velocity:vec3(0,d*hoverM*df,0),angularVelocity:Vec.ZERO};
}
