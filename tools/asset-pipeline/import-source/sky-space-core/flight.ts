/** Fixed-tick offline simulation. Authorization and terrain are injected by the future sole host. */
import { Vec, Quaternion as Q, vec3, reframe, universeToLocal, localToUniverse, localVelocityToUniverse, universeVelocityToLocal } from './vendor/inertialref/spatial/index.ts';
import type { FrameGraph, FrameId, FrameState, Vec3, Quat } from './vendor/inertialref/spatial/index.ts';
import { integrateBody, resolveThrust, pointMassAcceleration } from './vendor/inertialref/physics/rigidBody.ts';
import type { ControlInput } from './vendor/inertialref/physics/rigidBody.ts';
import { SYSTEM, DOCK, PLANETS, STAR_MU, STAR_RADIUS, bodyFrame, siteFrame, getSite, enhToLocal, localToENH } from './system.ts';
import type { ENH } from './system.ts';
export const DT=0.05;
export const SHIPS={
  interceptor:{mainThrust:48,rcsThrust:32,torque:4,fuel:100,shield:75,hull:85,damage:17,range:270,cooldown:5},
  'transport-engineering':{mainThrust:32,rcsThrust:24,torque:2.8,fuel:130,shield:145,hull:130,damage:22,range:310,cooldown:7},
  escort:{mainThrust:38,rcsThrust:28,torque:3.2,fuel:115,shield:115,hull:110,damage:13,range:290,cooldown:4},
  expedition:{mainThrust:28,rcsThrust:22,torque:2.4,fuel:160,shield:90,hull:150,damage:12,range:240,cooldown:6},
} as const;
export type ShipRole=keyof typeof SHIPS;
export type Phase='docked'|'flight'|'landed'|'walking'|'failed';
export interface Flight {role:ShipRole;tick:number;phase:Phase;body:FrameState;fuel:number;site:string|null;foot:ENH|null;}
export interface OfflinePermit {device:'pc'|'mobile';scope:'offline-candidate';allow:boolean}
export interface SurfaceProvider {
  /** The selected existing terrain/POI support resolver; never a second terrain implementation. */
  sample(site:string,e:number,n:number): {height:number;clear:boolean;revision:string}|null;
  walk(site:string,from:ENH,to:ENH):boolean;
}
const permitted=(p:OfflinePermit)=>p.allow===true&&p.device==='pc'&&p.scope==='offline-candidate';
const finite=(v:Vec3)=>[v.x,v.y,v.z].every(Number.isFinite);
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const cap=(v:Vec3,m:number)=>Vec.length(v)>m?Vec.scale(v,m/Vec.length(v)):v;
export const time=(s:Flight)=>s.tick*DT;
export function newFlight(role:ShipRole):Flight{
  if(!Object.hasOwn(SHIPS,role))throw Error('unknown ship');
  return {role,tick:0,phase:'docked',body:{frame:DOCK,position:Vec.ZERO,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO},fuel:SHIPS[role].fuel,site:null,foot:null};
}
export function launch(g:FrameGraph,s:Flight,p:OfflinePermit):Flight{
  if(!permitted(p)||!['docked','landed'].includes(s.phase)||s.fuel<=0)throw Error('launch denied');
  return {...s,phase:'flight',body:reframe(g,s.body,SYSTEM,time(s)),foot:null};
}
export function gravity(g:FrameGraph,pos:Vec3,t:number):Vec3{
  let a=pointMassAcceleration(STAR_MU,pos);
  for(const p of PLANETS){
    const center=universeToLocal(g.pose(SYSTEM,t),g.pose(bodyFrame(p.id),t).position);
    a=Vec.add(a,pointMassAcceleration(p.mu,Vec.sub(pos,center)));
  }
  return a;
}
export function stepFlight(g:FrameGraph,s:Flight,input:ControlInput):Flight{
  if(s.phase!=='flight')return {...s,tick:s.tick+1};
  if(s.body.frame!==SYSTEM||!finite(input.translation)||!finite(input.rotation)||!Number.isFinite(input.throttle))throw Error('invalid flight input');
  const profile=SHIPS[s.role], b=s.body;
  const thrust=resolveThrust(profile,input);
  const consumption=DT*(Vec.length(thrust.linear)*0.0008+Vec.length(thrust.angular)*0.0002);
  const factor=consumption>0?Math.min(1,s.fuel/consumption):1;
  const omega=Q.rotateInverse(b.orientation,b.angularVelocity);
  const next=integrateBody({...b,angularVelocity:omega},
    Vec.add(gravity(g,b.position,time(s)),Q.rotate(b.orientation,Vec.scale(thrust.linear,factor))),Vec.scale(thrust.angular,factor),DT);
  const body={...next,frame:SYSTEM,angularVelocity:Q.rotate(next.orientation,next.angularVelocity)};
  if(!finite(body.position)||!finite(body.velocity))throw Error('nonfinite state');
  const t=(s.tick+1)*DT;
  // Swept relative segment prevents tunneling through a primary.
  const hit=(a:Vec3,z:Vec3,r:number)=>{
    const d=Vec.sub(z,a),l=Vec.dot(d,d);
    const u=l?clamp(-Vec.dot(a,d)/l,0,1):0;
    return Vec.length(Vec.add(a,Vec.scale(d,u)))<r;
  };
  let collided=hit(b.position,body.position,STAR_RADIUS);
  for(const p of PLANETS){
    const center=(t:number)=>universeToLocal(g.pose(SYSTEM,t),g.pose(bodyFrame(p.id),t).position);
    collided ||=hit(Vec.sub(b.position,center(time(s))),Vec.sub(body.position,center(t)),p.radius);
  }
  return {...s,tick:s.tick+1,body,fuel:Math.max(0,s.fuel-consumption),phase:collided?'failed':'flight'};
}
export interface Waypoint {frame:FrameId;point:Vec3;orientation:Quat|null;radius:number;speed:number;capture:boolean}
export function planRoute(g:FrameGraph,s:Flight,destination:string|'dock'):Waypoint[]{
  if(s.phase!=='flight')throw Error('not flying');
  const t=time(s), start=s.body.position;
  const target=destination==='dock'?DOCK:siteFrame(getSite(destination).id);
  const foot=destination==='dock'?Vec.ZERO:enhToLocal(getSite(destination).entry);
  const high=destination==='dock'?vec3(0,2500,0):Vec.add(foot,vec3(0,2200,0));
  const goal=universeToLocal(g.pose(SYSTEM,t),localToUniverse(g.pose(target,t),high));
  const wp=(frame:FrameId,point:Vec3,radius:number,speed:number,capture=false,orientation:Quat|null=null):Waypoint=>({frame,point,radius,speed,capture,orientation});
  // Ascend radially first when departing a landing site, then use a high
  // ecliptic transit plane to avoid other planets and the star.
  const out:Waypoint[]=[];
  if(s.site){const site=getSite(s.site);out.push(wp(siteFrame(site.id),Vec.add(enhToLocal(site.entry),vec3(0,2200,0)),15,150));}
  const planeY=30000;
  out.push(wp(SYSTEM,vec3(start.x,planeY,start.z),45,550),wp(SYSTEM,vec3(goal.x,planeY,goal.z),45,550));
  out.push(wp(target,high,12,250));
  out.push(wp(target,Vec.add(foot,vec3(0,30,0)),1,90,false,Q.IDENTITY));
  out.push(wp(target,foot,.12,12,true,Q.IDENTITY));
  return out;
}
export function waypointRelative(g:FrameGraph,s:Flight,w:Waypoint){
  const t=time(s), frame=g.pose(w.frame,t), sys=g.pose(SYSTEM,t);
  const world=localToUniverse(frame,w.point);
  const position=universeToLocal(sys,world);
  const velocity=universeVelocityToLocal(sys,world,localVelocityToUniverse(frame,w.point,Vec.ZERO));
  return {position,velocity,orientation:w.orientation?Q.multiply(frame.orientation,w.orientation):null};
}
export function guidance(g:FrameGraph,s:Flight,w:Waypoint):ControlInput{
  const goal=waypointRelative(g,s,w), delta=Vec.sub(goal.position,s.body.position), distance=Vec.length(delta);
  const profile=SHIPS[s.role];
  const speed=Math.min(w.speed,Math.sqrt(Math.max(0,2*profile.rcsThrust*.5*distance)),distance*1.5);
  const velocity=Vec.add(goal.velocity,Vec.scale(Vec.normalize(delta),speed));
  const nextGoal=waypointRelative(g,{...s,tick:s.tick+1},w);
  const feed=Vec.scale(Vec.sub(nextGoal.velocity,goal.velocity),1/DT);
  const acceleration=cap(Vec.sub(Vec.add(Vec.scale(Vec.sub(velocity,s.body.velocity),2.2),feed),gravity(g,s.body.position,time(s))),profile.rcsThrust*.95);
  const local=Q.rotateInverse(s.body.orientation,acceleration);
  const desired=goal.orientation;
  let error=Vec.ZERO;
  if(desired){
    let q=Q.multiply(Q.conjugate(s.body.orientation),desired);
    if(q.w<0)q={x:-q.x,y:-q.y,z:-q.z,w:-q.w};
    error=vec3(q.x,q.y,q.z);
  }
  const omega=Q.rotateInverse(s.body.orientation,s.body.angularVelocity);
  const torque=cap(Vec.sub(Vec.scale(error,8),Vec.scale(omega,4)),profile.torque);
  return {translation:vec3(local.x/profile.rcsThrust,local.y/profile.rcsThrust,-local.z/profile.rcsThrust),
    rotation:Vec.scale(torque,1/profile.torque),throttle:0};
}
export function reached(g:FrameGraph,s:Flight,w:Waypoint){
  const goal=waypointRelative(g,s,w);
  return Vec.distance(goal.position,s.body.position)<=w.radius&&Vec.distance(goal.velocity,s.body.velocity)<(w.capture?.3:Math.max(2,w.speed*.1));
}
export function capture(g:FrameGraph,s:Flight,id:string|'dock',p:OfflinePermit,surface?:SurfaceProvider):Flight{
  if(!permitted(p)||s.phase!=='flight')throw Error('capture denied');
  const site=id==='dock'?null:getSite(id), frame=site?siteFrame(site.id):DOCK;
  const local=reframe(g,s.body,frame,time(s)), target=site?enhToLocal(site.entry):Vec.ZERO;
  if(Vec.distance(local.position,target)>.15||Vec.length(local.velocity)>.35||Math.abs(local.orientation.w)<.995||Vec.length(local.angularVelocity)>.15)throw Error('unsafe capture');
  if(site){
    const z=surface?.sample(site.id,site.entry[0],site.entry[1]);
    if(!z?.clear||!z.revision||Math.abs(z.height-site.entry[2])>.02)throw Error('unverified support');
  }
  // A sub-15cm docking/landing latch, not a distant teleport.
  return {...s,phase:site?'landed':'docked',site:site?.id??null,foot:null,body:{...local,position:target,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO}};
}
export function disembark(s:Flight,p:OfflinePermit,surface:SurfaceProvider):Flight{
  if(!permitted(p)||s.phase!=='landed'||!s.site)throw Error('disembark denied');
  const site=getSite(s.site),z=surface.sample(site.id,site.entry[0],site.entry[1]);
  if(!z?.clear||Math.abs(z.height-site.entry[2])>.02)throw Error('unverified support');
  return {...s,phase:'walking',foot:site.entry};
}
export function walk(s:Flight,to:ENH,surface:SurfaceProvider):Flight{
  if(s.phase!=='walking'||!s.site||!s.foot||!to.every(Number.isFinite))throw Error('walk denied');
  if(Math.hypot(to[0]-s.foot[0],to[1]-s.foot[1])>0.35||Math.abs(to[2]-s.foot[2])>.18)throw Error('step too large');
  const z=surface.sample(s.site,to[0],to[1]);
  if(!z?.clear||Math.abs(z.height-to[2])>.02||!surface.walk(s.site,s.foot,to))throw Error('blocked foot');
  return {...s,foot:to};
}
export function board(s:Flight,p:OfflinePermit):Flight{
  if(!permitted(p)||s.phase!=='walking'||!s.site||!s.foot||Vec.distance(enhToLocal(s.foot),enhToLocal(getSite(s.site).entry))>.5)throw Error('board denied');
  return {...s,phase:'landed',foot:null};
}
