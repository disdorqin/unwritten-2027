import {Group} from 'three';
import {surveyAircraftRunway,type AircraftWorld,type AircraftPoint,type AircraftRunway} from '../../../src/shared/aircraft-flight';
import {skyCityApproachSite,skyCityLandingLane} from './sky-city-approach';
import {mountSkyCityHost} from './sky-city-host';
import {ridgeCloudHandoff} from './town-d-r30-cloud-terrace';
import type {mountProductionRidge} from './town-d-r30-production-ridge';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry';
import {createSkyDreamVisitPort} from '../../../src/presence/sky-dream-visit-port';
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const distance=(a:AircraftPoint,b:AircraftPoint)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
/** Real existing forward-ridge runway. The assembly rack and strip are in
 * the mountain Presence room (not the old summit-only review fixture).
 * Certification covers ground roll; it grants no equipment or launch. */
export function surveyMountedStarport(front:ReturnType<typeof mountProductionRidge>){
 const runway:AircraftRunway={id:'original-cloud-terrace-runway',...ridgeCloudHandoff.runway};
 const world:AircraftWorld={
  contains:p=>!!worldFootToPresenceLocal(domains.get('mountain')!,p),
  surfaceAt(e,n){
   const height=front.terrace?.footAt(e,n,0);
   if(height===undefined)return;
   return {height,kind:'snow',slopeDegrees:0,obstacleAhead:front.blocked(e,n,height,.28)?2:0};
  },
  sweep(from,to,radius){
   const samples=Math.max(1,Math.ceil(distance(from,to)/.1));
   for(let i=0;i<=samples;i++){
    const t=i/samples,e=from.east+(to.east-from.east)*t,n=from.north+(to.north-from.north)*t,h=from.height+(to.height-from.height)*t;
    if(front.blocked(e,n,h,radius))return 'wall';
   }
  },
  recoveryAt:()=>undefined
 };
 const certificate=surveyAircraftRunway(runway,world);
 const assembly=ridgeCloudHandoff.assemblyVisitor;
 const assemblySupported=front.terrace?.footAt(assembly.east,assembly.north)===assembly.height&&!front.blocked(assembly.east,assembly.north,assembly.height);
 // Expose this exact surveyed host to the single server adapter. Do not create
 // a parallel world from the visual-only starport review candidate.
 return {runway,world,certificate,assemblySupported,domain:'mountain' as const};
}
/** Lazy mount of the very same island collision host used by the ordinary
 * viewer. This is movement and landing geometry only. No teleport or story
 * grant is introduced; use only for already-accepted sky membership. */
export function createMountedPresenceSky(eastLink?:(from:AircraftPoint,to:AircraftPoint,validCorePoint:(p:AircraftPoint)=>boolean)=>boolean){
 const root=new Group();
 let host:ReturnType<typeof mountSkyCityHost>|undefined,disposed=false;
 // Closed by default. Only the durable one-time story authority may toggle
 // this presentation; reaching the island or a local UI event never does.
 let dreamActive=false;
 function ready(){
  if(disposed)return;
  if(!host){
   const candidate=mountSkyCityHost(root,skyCityApproachSite);
   try{candidate.update({kind:'city'},0);candidate.dreamPresentation(dreamActive);host=candidate;}catch(error){candidate.dispose();throw error;}
  }
  return host;
 }
 function supportsStep(from:AircraftPoint,to:AircraftPoint){
  const domain=domains.get('sky')!;
  if(!worldFootToPresenceLocal(domain,from)||!worldFootToPresenceLocal(domain,to)||distance(from,to)>3)return false;
  const h=ready();if(!h)return false;
  const start=h.step(from,from.east,from.north);
  if(start&&distance(start,from)<=.035){
   const next=h.step(start,to.east,to.north);
   if(next&&distance(next,to)<=.035)return true;
  }
  // Only the vetted production bridge may supplement this existing room.
  return eastLink?.(from,to,p=>{const foot=h.step(p,p.east,p.north);return !!foot&&distance(foot,p)<=.035;})??false;
 }
 function landingFoot(point:AircraftPoint){
  const h=ready(),p=skyCityApproachSite.toLocal(point);
  if(!h||p.x<skyCityLandingLane.xMin||p.x>skyCityLandingLane.xMax||
     p.z<skyCityLandingLane.zMin||p.z>skyCityLandingLane.zMax)return;
  const support=h.surfaceAt(point.east,point.north,0,point.height+.025);
  if(!support||support.kind!=='roof'||support.obstacleAhead!==0||Math.abs(support.height-point.height)>.025)return;
  const candidate={east:point.east,north:point.north,height:support.height};
  return supportsStep(candidate,candidate)?candidate:undefined;
 }
 // For the aircraft, expose the actual island surface and body obstruction
 // independently of walking membership. No flight or story grant here.
 function flightSurfaceAt(east:number,north:number,heading:number,previousHeight:number){
  if(![east,north,heading,previousHeight].every(Number.isFinite)||Math.hypot(east-skyCityApproachSite.origin.east,north-skyCityApproachSite.origin.north)>235)return;
  return ready()?.surfaceAt(east,north,heading,previousHeight);
 }
 function flightBlocked(point:AircraftPoint,radius:number){
  if(![point.east,point.north,point.height,radius].every(Number.isFinite)||radius<0)return true;
  if(Math.hypot(point.east-skyCityApproachSite.origin.east,point.north-skyCityApproachSite.origin.north)>235+radius)return false;
  return ready()?.blocked(point,radius)??true;
 }
 // Survey the real south perimeter opening along the authored landing lane.
 // The last fully supported walking foot, not an off-island review anchor,
 // is the only permitted snow-wing departure.
 let cachedDeparture:Readonly<AircraftPoint&{heading:number}>|undefined;
 function wingDeparture(){
  if(disposed)return;
  if(cachedDeparture)return cachedDeparture;
  const h=ready();if(!h)return;
  const x=(skyCityLandingLane.xMin+skyCityLandingLane.xMax)/2;
  let p=skyCityApproachSite.toWorld({x,y:0,z:skyCityLandingLane.zMax});
  if(!supportsStep(p,p))return;
  for(let i=1;i<=200;i++){
   const next={...p,north:p.north-.1};
   if(!supportsStep(p,next)){
    // A collision in the opening is not a certified cliff.
    const ahead={...p,north:p.north-2.5};
    if(h.surfaceAt(ahead.east,ahead.north,Math.PI,p.height+.025)||flightBlocked({...ahead,height:p.height},1.9)||flightBlocked(p,1.9))return;
    return cachedDeparture=Object.freeze({...p,heading:Math.PI});
   }
   p=next;
  }
 }
 const dreamVisitFor=createSkyDreamVisitPort({active:()=>dreamActive&&!disposed,visit:(_id,_owner,foot)=>ready()?.dreamVisit({east:foot.east,north:foot.north,height:foot.height})??0});
 // District-local certified foot for the dream conversation host. Reuses the
 // exact authored site transform as dreamVisit; never accepts a client pose.
 const dialogueLocalFoot=(foot:Readonly<{east:number;north:number;height:number}>):Readonly<{x:number;y:number;z:number}>|undefined=>{
  if(disposed||!dreamActive)return;
  if(![foot.east,foot.north,foot.height].every(Number.isFinite))return;
  return skyCityApproachSite.toLocal({east:foot.east,north:foot.north,height:foot.height});
 };
 return {setDreamActive(active:boolean){if(disposed)return false;dreamActive=active;if(active)ready()?.dreamPresentation(true);else host?.dreamPresentation(false);return true;},dreamActive:()=>dreamActive,dreamVisitFor,dialogueLocalFoot,
  dreamVisit:(f:AircraftPoint)=>dreamActive?ready()?.dreamVisit(f)??0:0,prepareFlightCollision:()=>!!ready(),supportsStep,landingFoot,flightSurfaceAt,flightBlocked,wingDeparture,orbitalApproach:()=>ready()?.orbitalApproach(),atOrbitalApproach:(p:AircraftPoint)=>ready()?.atOrbitalApproach(p)===true,dispose(){if(disposed)return;disposed=true;dreamActive=false;host?.dreamPresentation(false);host?.dispose();host=undefined;root.clear();}};
}
