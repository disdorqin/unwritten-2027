import {aircraftFlightSpec,surveyAircraftRunway,type AircraftPoint,type AircraftSurface,type AircraftWorld} from '../../../src/shared/aircraft-flight';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains} from '../../../src/presence/world-domain-registry';
import {createFittedStarportAssemblySite} from '../../../src/shared/starport-assembly';
import type {mountProductionRidge} from './town-d-r30-production-ridge';
import {ridgeCloudHandoff} from './town-d-r30-cloud-terrace';
import {createMountedPresenceSky,surveyMountedStarport} from './mounted-presence-sky';

type SurfaceHost=Readonly<{
 /** These callbacks are from the same mounted outdoor terrain/obstacle owners
  * used by Presence, including the installed front patch and rear sectors. */
 groundAt(east:number,north:number):number|undefined;
 blocked(east:number,north:number,height:number,radius:number):boolean;
 waterAt?(east:number,north:number):boolean;
}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const airRooms=['town','mountain','west','summit','sky'].map(id=>domains.get(id)!);
const inside=(p:AircraftPoint)=>airRooms.some(d=>{
 const o=d.origin!,s=d.scale!;
 return p.east>=o.east&&p.east<=o.east+d.width*s.east&&p.north>=o.north&&p.north<=o.north+d.depth*s.north;
});
const dist=(a:AircraftPoint,b:AircraftPoint)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
/** One continuous aircraft physics world across the existing outdoor/sky
 * footprint. The legacy wire domain is NOT the aircraft's airspace. No
 * artificial review runway, terrain or automatic destination is installed. */
export function createGoalBMountedAircraftWorld(front:ReturnType<typeof mountProductionRidge>,sky:ReturnType<typeof createMountedPresenceSky>,ground:SurfaceHost){
 const surveyed=surveyMountedStarport(front);
 const runway=surveyed.runway;
 const fitted=createFittedStarportAssemblySite(ridgeCloudHandoff.assembly);
 const assembly={...fitted,approachable:(feet:AircraftPoint,target:AircraftPoint)=>
  fitted.approachable(feet,target)&&front.terrace?.footAt(feet.east,feet.north)===feet.height&&!front.blocked(feet.east,feet.north,feet.height)};
 const groundHeight=(e:number,n:number)=>front.heightAt(e,n)??ground.groundAt(e,n);
 const blocked=(p:AircraftPoint,r:number)=>front.blocked(p.east,p.north,p.height,r)||ground.blocked(p.east,p.north,p.height,r)||sky.flightBlocked(p,r);
 function surfaceAt(e:number,n:number,heading:number,previousHeight?:number):AircraftSurface|undefined{
  if(![e,n,heading].every(Number.isFinite))return;
  // Runway certification is explicitly the original planar terrain query.
  const strip=surveyed.world.surfaceAt(e,n,heading);
  const island=previousHeight===undefined?undefined:sky.flightSurfaceAt(e,n,heading,previousHeight);
  if(island)return island;
  if(strip)return strip;
  const height=groundHeight(e,n);
  if(height===undefined||!Number.isFinite(height))return;
  const neighbors=[[e+.5,n],[e-.5,n],[e,n+.5],[e,n-.5]].map(([x,z])=>groundHeight(x!,z!));
  const slopeDegrees=neighbors.some(h=>h===undefined)?90:Math.atan(Math.max(...neighbors.map(h=>Math.abs(h!-height)/.5)))*180/Math.PI;
  // Other ground is a physical contact surface, not a certified flight
  // landing strip. Contact/recovery does not unlock a new walking domain.
  return {height,kind:ground.waterAt?.(e,n)?'water':'snow',slopeDegrees,obstacleAhead:2};
 }
 const world:AircraftWorld={
  contains:p=>[p.east,p.north,p.height].every(Number.isFinite)&&p.height>=-64&&p.height<=aircraftFlightSpec.ceiling&&inside(p),
  surfaceAt,
  sweep(from,to,radius){
   const count=Math.max(1,Math.ceil(dist(from,to)/.20));
   for(let i=1;i<=count;i++){
    const t=i/count,p={east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:from.height+(to.height-from.height)*t};
    if(blocked(p,radius))return 'wall';
    const base=groundHeight(p.east,p.north);
    if(base!==undefined&&p.height<base-.025){
     // Only a shallow downward contact with the certified apron may
     // pass to the engine's normal landing/rollout calculation.
     const apron=surveyed.world.surfaceAt(p.east,p.north,0);
     if(!apron||from.height<base-.025||to.height>=from.height||base-p.height>.15)return 'wall';
    }
    if(base===undefined&&p.height<1)return 'wall'; // out over void, never a fake floor
   }
  },
  recoveryAt:()=>runway.start,
 };
 const certificate=surveyAircraftRunway(runway,world);
 // Construct collision geometry during mounted-world installation, not the first airborne tick.
 if(certificate.ok&&surveyed.assemblySupported&&!sky.prepareFlightCollision())throw new Error('Sky flight collision preparation failed');
 function landing(point:AircraftPoint){
  const foot=sky.landingFoot(point);
  if(foot)return {domainId:'sky' as const,foot};
  // Recovery to the actual home strip is also an accepted landing, not
  // an endless cycle of rejectLanding -> recover -> rejectLanding.
  const support=front.terrace?.footAt(point.east,point.north);
  if(support!==undefined&&Math.abs(support-point.height)<=.025&&!front.blocked(point.east,point.north,support)&&
     !ground.blocked(point.east,point.north,support,.27))return {domainId:'mountain' as const,foot:{...point,height:support}};
 }
 return {world,runway,certificate,assembly,assemblySupported:surveyed.assemblySupported,landing};
}
