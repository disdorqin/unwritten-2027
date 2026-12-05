/** Fixed-tick offline simulation. Authorization and terrain are injected by the future sole host. */
import { Vec, Quaternion as Q, vec3, reframe, universeToLocal, localToUniverse, localVelocityToUniverse, universeVelocityToLocal } from './vendor/inertialref/spatial/index.ts';
import type { FrameGraph, FrameId, FrameState, Vec3, Quat } from './vendor/inertialref/spatial/index.ts';
import { integrateBody, resolveThrust, pointMassAcceleration } from './vendor/inertialref/physics/rigidBody.ts';
import type { ControlInput } from './vendor/inertialref/physics/rigidBody.ts';
import { SYSTEM, DOCK, bodyFrame, fixedFrame, siteFrame, getSite, getFlightSite, systemModel, enhToLocal } from './system.ts';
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
export function newFlight(role:ShipRole,hostTick=0):Flight{
  if(!Object.hasOwn(SHIPS,role))throw Error('unknown ship');
  if(!Number.isSafeInteger(hostTick)||hostTick<0)throw Error('invalid host tick');
  return {role,tick:hostTick,phase:'docked',body:{frame:DOCK,position:Vec.ZERO,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO},fuel:SHIPS[role].fuel,site:null,foot:null};
}
export function launch(g:FrameGraph,s:Flight,p:OfflinePermit):Flight{
  if(!permitted(p)||!['docked','landed'].includes(s.phase)||s.fuel<=0)throw Error('launch denied');
  return {...s,phase:'flight',body:reframe(g,s.body,SYSTEM,time(s)),foot:null};
}
export function gravity(g:FrameGraph,pos:Vec3,t:number):Vec3{
  const model=systemModel(g);
  let a=pointMassAcceleration(model.starMu,pos);
  for(const p of model.planets){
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
  const model=systemModel(g);
  let collided=hit(b.position,body.position,model.starRadius);
  for(const p of model.planets){
    const center=(t:number)=>universeToLocal(g.pose(SYSTEM,t),g.pose(bodyFrame(p.id),t).position);
    const a=Vec.sub(b.position,center(time(s))),z=Vec.sub(body.position,center(t));
    if(model.physical){
      if(hit(a,z,p.radius+(p.relief??0)+1)){
        const oldFixed=universeToLocal(g.pose(fixedFrame(p.id),time(s)),localToUniverse(g.pose(SYSTEM,time(s)),b.position));
        const newFixed=universeToLocal(g.pose(fixedFrame(p.id),t),localToUniverse(g.pose(SYSTEM,t),body.position));
        collided ||=!model.physical.segmentClear(p.id,oldFixed,newFixed);
      }
    }else collided ||=hit(a,z,p.radius);
  }
  // A point segment cannot authorize full hull motion, even in empty space.
  // Actual host owns hull witness and source leases, not the client.
  if(model.physical?.landingPolicy==='hull-required'){
    collided ||= model.physical.hullSegmentClear?.({role:s.role,tick:s.tick,start:b,end:body})!==true;
  }
  return {...s,tick:s.tick+1,body,fuel:Math.max(0,s.fuel-consumption),phase:collided?'failed':'flight'};
}
export interface Waypoint {frame:FrameId;point:Vec3;orientation:Quat|null;radius:number;speed:number;capture:boolean}
export function planRoute(g:FrameGraph,s:Flight,destination:string|'dock'):Waypoint[]{
  if(s.phase!=='flight')throw Error('not flying');
  const t=time(s), start=s.body.position,model=systemModel(g);
  const site=destination==='dock'?null:getFlightSite(g,destination);
  if(site&&model.physical?.landingPolicy==='hull-required')throw Error('point route denied: hull trajectory required');
  const target=site?siteFrame(site.id):DOCK;
  const foot=site?enhToLocal(site.entry):Vec.ZERO;
  if(model.physical){
    const ph=model.physical;
    const wp=(frame:FrameId,point:Vec3,radius:number,speed:number,capture=false,orientation:Quat|null=null):Waypoint=>({frame,point,radius,speed,capture,orientation});
    const out:Waypoint[]=[];
    // Two radii away before crossing the ecliptic, keeping a swept
    // safety margin beyond the terrain relief envelope.
    if(s.site){
      const from=getFlightSite(g,s.site),p=model.planets.find(x=>x.id===from.planet)!;
      out.push(wp(siteFrame(from.id),Vec.add(enhToLocal(from.entry),vec3(0,p.radius+20000,0)),100,ph.approachSpeed));
    }
    const ascent=out.length?waypointRelative(g,s,out[0]!).position:start;
    out.push(wp(SYSTEM,vec3(ascent.x,ph.planeY,ascent.z),100,ph.cruiseSpeed));
    const approachFrame=site?bodyFrame(site.planet):DOCK;
    out.push(wp(approachFrame,vec3(0,ph.planeY,0),100,ph.cruiseSpeed));
    if(site){
      const p=model.planets.find(x=>x.id===site.planet)!;
      out.push(wp(target,Vec.add(foot,vec3(0,p.radius+20000,0)),100,ph.approachSpeed));
      out.push(wp(target,Vec.add(foot,vec3(0,(p.relief??0)+20000,0)),30,ph.approachSpeed));
      out.push(wp(target,Vec.add(foot,vec3(0,200,0)),2,Math.min(250,ph.approachSpeed),false,Q.IDENTITY));
    }else{
      // Do not fly the entire 1600km descent at docking speed.
      out.push(wp(DOCK,vec3(0,50000,0),100,ph.cruiseSpeed));
      out.push(wp(DOCK,vec3(0,2500,0),12,ph.approachSpeed));
    }
    out.push(wp(target,Vec.add(foot,vec3(0,30,0)),1,90,false,Q.IDENTITY));
    // Brake above terrain before the final low-speed landing approach.
    // The intermediate reach gate also requires <0.3m/s relative speed.
    // Final 10cm hover is inside the existing <=15cm capture latch.
    if(site)out.push(wp(target,Vec.add(foot,vec3(0,2,0)),.08,1,true,Q.IDENTITY));
    out.push(wp(target,site?Vec.add(foot,vec3(0,.10,0)):foot,site?.025:.12,site?.35:12,true,Q.IDENTITY));
    return out;
  }
  const high=destination==='dock'?vec3(0,2500,0):Vec.add(foot,vec3(0,2200,0));
  const goal=universeToLocal(g.pose(SYSTEM,t),localToUniverse(g.pose(target,t),high));
  const wp=(frame:FrameId,point:Vec3,radius:number,speed:number,capture=false,orientation:Quat|null=null):Waypoint=>({frame,point,radius,speed,capture,orientation});
  // Ascend radially first when departing a landing site, then use a high
  // ecliptic transit plane to avoid other planets and the star.
  const out:Waypoint[]=[];
  if(s.site){const site=getFlightSite(g,s.site);out.push(wp(siteFrame(site.id),Vec.add(enhToLocal(site.entry),vec3(0,2200,0)),15,150));}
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
  const relative=Vec.scale(Vec.normalize(delta),speed);
  const nextGoal=waypointRelative(g,{...s,tick:s.tick+1},w);
  let frameVelocity=goal.velocity,feed=Vec.scale(Vec.sub(nextGoal.velocity,goal.velocity),1/DT);
  // Authored physical sites use a rotating body-fixed chart. At kilometre
  // heights the velocity of the pad differs from the velocity of the same
  // chart at the craft's CURRENT position (omega cross displacement).
  // Track that point, not the pad's inertial velocity. Keep compact/legacy
  // fixture guidance unchanged; no independent clock or frame.
  if(systemModel(g).physical&&systemModel(g).sites.some(x=>x.bodyFixedAnchorRadius!==undefined&&siteFrame(x.id)===w.frame)){
    const t=time(s),sys=g.pose(SYSTEM,t),frame=g.pose(w.frame,t),wp=localToUniverse(sys,s.body.position);
    const here=universeToLocal(frame,wp);
    frameVelocity=universeVelocityToLocal(sys,wp,localVelocityToUniverse(frame,here,Vec.ZERO));
    const nextFrame=g.pose(w.frame,t+DT),nextSys=g.pose(SYSTEM,t+DT),nextWorld=localToUniverse(nextFrame,here);
    const nextVelocity=universeVelocityToLocal(nextSys,nextWorld,localVelocityToUniverse(nextFrame,here,Vec.ZERO));
    const omega=Q.rotateInverse(sys.orientation,Vec.sub(frame.angularVelocity,sys.angularVelocity));
    feed=Vec.add(Vec.scale(Vec.sub(nextVelocity,frameVelocity),1/DT),Vec.scale(Vec.cross(omega,relative),2));
  }
  const velocity=Vec.add(frameVelocity,relative);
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
  const site=id==='dock'?null:getFlightSite(g,id), frame=site?siteFrame(site.id):DOCK;
  if(site&&systemModel(g).physical?.landingPolicy==='hull-required')throw Error('point capture denied: deployed hull evidence required');
  const local=reframe(g,s.body,frame,time(s)), target=site?enhToLocal(site.entry):Vec.ZERO;
  if(Vec.distance(local.position,target)>.15||Vec.length(local.velocity)>.35||Math.abs(local.orientation.w)<.995||Vec.length(local.angularVelocity)>.15)throw Error('unsafe capture');
  if(site){
    const z=surface?.sample(site.id,site.entry[0],site.entry[1]);
    if(!z?.clear||!z.revision||Math.abs(z.height-site.entry[2])>.02)throw Error('unverified support');
  }
  // A sub-15cm docking/landing latch, not a distant teleport.
  return {...s,phase:site?'landed':'docked',site:site?.id??null,foot:null,body:{...local,position:target,orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO}};
}
export function disembark(s:Flight,p:OfflinePermit,surface:SurfaceProvider,g?:FrameGraph):Flight{
  if(!permitted(p)||s.phase!=='landed'||!s.site)throw Error('disembark denied');
  const site=g?getFlightSite(g,s.site):getSite(s.site),z=surface.sample(site.id,site.entry[0],site.entry[1]);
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
export function board(s:Flight,p:OfflinePermit,g?:FrameGraph):Flight{
  if(!permitted(p)||s.phase!=='walking'||!s.site||!s.foot||Vec.distance(enhToLocal(s.foot),enhToLocal((g?getFlightSite(g,s.site):getSite(s.site)).entry))>.5)throw Error('board denied');
  return {...s,phase:'landed',foot:null};
}
