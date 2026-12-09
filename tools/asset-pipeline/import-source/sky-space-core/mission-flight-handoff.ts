/** D22 offline arena boundary adapter, reuses original battle and flight
 * reducers. The arena is a translating, nonrotating local reference.
 * Combat uses its original scripted local dynamics (not an N-body solver).
 * The same host tick and actual player rigid-body state are preserved.
 * No teleport, permission, new timer, database or runtime owner.
 */
import {Vec,Quaternion as Q} from './vendor/inertialref/spatial/index.ts';
import type {FrameState,Vec3,Quat} from './vendor/inertialref/spatial/index.ts';
import {DT,SHIPS} from './flight.ts';
import type {Flight} from './flight.ts';
import {resolveThrust} from './vendor/inertialref/physics/rigidBody.ts';
import type {MissionSession,TickPacket} from './mission-session.ts';
import {advanceBerthMissionDetailed} from './mission-berth.ts';
import type {HullMotion} from './hull-terminal.ts';
import {SYSTEM} from './system.ts';
type Anchor=Readonly<{tick:number;position:Vec3;velocity:Vec3;orientation:Quat;playerStart:Vec3}>;
const finite=(p:Vec3)=>Vec.isFinite3(p);
const qOK=(q:Quat)=>[q.x,q.y,q.z,q.w].every(Number.isFinite)&&Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)<1e-8;
const player=(m:MissionSession)=>m.battle.actors.find(x=>x.id==='player')!;
type State=Readonly<{anchor:Anchor;flight:Flight;mission:MissionSession;terminal:boolean}>;
export function bindMissionFlight(s:Flight,m:MissionSession):State{
 const a=player(m);
 if(s.phase!=='flight'||s.body.frame!==SYSTEM||s.role!==m.header.role||s.role!=='expedition'||s.tick!==m.header.departureFlightTick||m.battle.tick!==0||m.battle.outcome!=='active'||!a||!finite(s.body.position)||!finite(s.body.velocity)||!qOK(s.body.orientation)||Vec.length(s.body.angularVelocity)>1e-8||!Number.isFinite(s.fuel)||s.fuel<=0||Vec.length(a.velocity)>1e-9||Vec.length(a.angularVelocity)>1e-9||!qOK(a.orientation)||Math.abs(a.orientation.w)<1-1e-10)throw Error('invalid arena handoff');
 const anchor:Anchor=Object.freeze({tick:s.tick,position:Object.freeze({...s.body.position}),velocity:Object.freeze({...s.body.velocity}),orientation:Object.freeze({...s.body.orientation}),playerStart:Object.freeze({...a.position})});
 return Object.freeze({anchor,flight:s,mission:m,terminal:false});
}
function bodyAt(anchor:Anchor,m:MissionSession,tick:number):FrameState{
 const a=player(m),q=Q.multiply(anchor.orientation,a.orientation);
 const relative=Q.rotate(anchor.orientation,Vec.sub(a.position,anchor.playerStart));
 return {frame:SYSTEM,position:Vec.add(Vec.add(anchor.position,Vec.scale(anchor.velocity,(tick-anchor.tick)*DT)),relative),velocity:Vec.add(anchor.velocity,Q.rotate(anchor.orientation,a.velocity)),orientation:q,angularVelocity:Q.rotate(q,a.angularVelocity)};
}
export function advanceMissionFlight(s:State,p:TickPacket,hostTick:number,clear:(motion:HullMotion)=>boolean){
 if(s.terminal||s.flight.tick+1!==hostTick||s.anchor.tick!==s.mission.header.departureFlightTick||s.mission.battle.tick!==s.flight.tick-s.anchor.tick)throw Error('arena clock mismatch');
 const r=advanceBerthMissionDetailed(s.mission,p,hostTick),body=bodyAt(s.anchor,r.session,hostTick);
 const v=resolveThrust(SHIPS[s.flight.role],{translation:Vec.length(p.pilot.move)>1?Vec.normalize(p.pilot.move):p.pilot.move,rotation:Vec.length(p.pilot.turn)>1?Vec.normalize(p.pilot.turn):p.pilot.turn,throttle:0});
 const cost=DT*(Vec.length(v.linear)*.0008+Vec.length(v.angular)*.0002);
 if(!Number.isFinite(cost)||s.flight.fuel<cost||!finite(body.position)||!finite(body.velocity)||!qOK(body.orientation)||clear({role:s.flight.role,tick:s.flight.tick,start:s.flight.body,end:body})!==true)throw Error('arena hull or fuel denied');
 const terminal=r.session.battle.outcome!=='active';
 const flight:Flight={...s.flight,tick:hostTick,body,fuel:s.flight.fuel-cost,phase:player(r.session).hull>0?'flight':'failed'};
 return {state:Object.freeze({anchor:s.anchor,flight,mission:r.session,terminal}),events:r.events};
}
