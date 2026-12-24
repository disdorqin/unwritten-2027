import {D19_LANDING_SOURCE_PINS,readD19LandingSource} from '../../../src/shared/world-v4/space/d19-landing-source';
import {createD09DynamicResourceOwner} from '../../../src/presence/d09-dynamic-resource-owner';
import {originalX01Prelaunch} from './x01-prelaunch';
import {loadX01StaticHull} from '../../asset-pipeline/import-source/sky-space-core/x01-static-hull';
import {readVerifiedD19Threshold} from '../../../src/shared/world-v4/space/d19-threshold-source';
import {mkdirSync,readdirSync,existsSync,readFileSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {readVerifiedD09Expedition,readVerifiedD09Ship,attachD19BerthSupport,readD19BerthRoute,D19_BERTH_ROUTE_PIN,D19_BERTH_MOTION_PINS,type D09ExpeditionVerified} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate,d09Ships} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {createMountedD09FleetCandidate} from '../../../src/presence/d09-mounted-fleet-candidate';
import {composeD09ExpeditionGeometry,createMountedD09ExpeditionCandidate} from '../../../src/presence/d09-mounted-expedition-candidate';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {composeD07ServiceGeometry,createMountedD07ServiceCandidate} from '../../../src/presence/d07-service-mounted-candidate';
import {readVerifiedD07Candidate} from '../../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../../src/presence/d07-approach-source-host';
import {createMountedD07Candidate} from '../../../src/presence/d07-mounted-candidate';
import type {D07Contact} from '../../../src/presence/d07-canonical-joint';
import {createMountedPresenceCablePolicy} from './mounted-presence-cable-policy';
import {createGoalBExpeditionService} from './goal-b-expedition-service';
import {createGoalBTransportFactory} from './goal-b-transport-installation';
import {goalBExpeditionManifests} from './goal-b-expedition-manifest';
import type {X01DynamicBerthPort} from './x01-prelaunch';
import {createX01DepartureAuthority,createX01SpaceMissionHost,type X01SpaceMissionHost,type X01CockpitRead,type X01MountedThresholdLease,x01CockpitFoot} from './x01-space-mission-host';
import {createOriginalExpeditionReleaseRead} from '../../../src/presence/original-expedition-release';
type Context=Parameters<typeof createMountedPresenceCablePolicy>[0]&{guestDirectory?:string};
type Story=Parameters<typeof createGoalBExpeditionService>[1];
type Foot={east:number;north:number;height:number};
const hub='weiyang-hub';
/** Existing mounted production host wrapper. The only added permission port
 * is read-only and fails closed when absent. No alternate world or ledger. */
export async function createGoalBMountedPolicy(context:Context & {useEarnedOrbitalGate?:boolean;releasedExpeditionDomains?:ReadonlySet<string>;nativeD07Candidate?:boolean;nativeD07ServiceCandidate?:boolean;nativeD09ExpeditionCandidate?:boolean;nativeD09FleetCandidate?:boolean;nativeD19ThresholdCandidate?:boolean;nativeD19DynamicCandidate?:boolean;nativeD09FleetSource?:(v:D09ExpeditionVerified|undefined)=>void},story?:Story){
 const base=await createMountedPresenceCablePolicy(context);
 if(!context.guestDirectory||!context.undergroundInventory||!base.createSkyWingRuntime)return base;
 let earned:NonNullable<Story>['orbital']|undefined;
 let x01Read:((principal:string)=>{outcome?:string}|undefined)|undefined;
 /** Six fixed landing rooms. Expedition between them and the hub is the
  * design's 'first legal campaign victory permanently unlocks' rule; it reads
  * the durable accepted mission, never a client flag. */
 const earnedExpedition=createOriginalExpeditionReleaseRead({hub,
  known:goalBExpeditionManifests.map(m=>m.domainId),released:context.releasedExpeditionDomains,
  victory:principal=>x01Read?.(principal)?.outcome==='victory',
 });
 // Explicit isolated native candidate only. Exact assets and source hashes
 // are verified before any original lower-ring geometry is replaced.
 const d19CanonicalText=new Set<string>([...D19_LANDING_SOURCE_PINS.map(x=>x[0]).filter(p=>p.endsWith('.json')),D19_BERTH_ROUTE_PIN.path,...D19_BERTH_MOTION_PINS.map(x=>x.path)]);
 const readNative=async(name:string)=>{
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),p=resolve(root,name.startsWith('/models/')?'public'+name:name);
  if(!p.startsWith(root+sep))throw Error('native candidate source path escape');
  const raw=await readFile(p);
  // Git checkout platform newline expansion is NOT a second pin. Only the
  // reviewed D19 source text is canonicalized to its exact committed LF bytes.
  return Uint8Array.from(d19CanonicalText.has(name)?Buffer.from(raw.toString('utf8').replaceAll('\r\n','\n')):raw).buffer;
 };
 const nativeVerified=context.nativeD07Candidate?await readVerifiedD07Candidate(readNative):undefined;
 const serviceVerified=nativeVerified&&context.nativeD07ServiceCandidate?await readVerifiedD07ServiceRoute(readNative):undefined;
 const fleetEnabled=serviceVerified&&context.nativeD09ExpeditionCandidate&&context.nativeD09FleetCandidate===true;
 const expeditionVerified=serviceVerified&&context.nativeD09ExpeditionCandidate&&!fleetEnabled?await readVerifiedD09Expedition(readNative):undefined;
 const hatchVerified=expeditionVerified||fleetEnabled?await readVerifiedD09Candidate(readNative):undefined;
 const thresholdVerified=fleetEnabled&&context.nativeD19ThresholdCandidate===true?await readVerifiedD19Threshold(readNative,true):undefined;
 if(context.nativeD19DynamicCandidate===true&&(!thresholdVerified||!hatchVerified))throw Error('D19 dynamic candidate requires isolated exact threshold/hatch');
 let nativeFleet:ReturnType<typeof createMountedD09FleetCandidate>|undefined;
 const dynamicLanding=context.nativeD19DynamicCandidate===true&&thresholdVerified&&hatchVerified?await readD19LandingSource(readNative):undefined;
 const dynamicRoute=dynamicLanding?await readD19BerthRoute(readNative):undefined;
 const dynamicOriginal=dynamicLanding?originalX01Prelaunch(loadX01StaticHull(readFileSync),readFileSync):undefined;
 const dynamicOwner=dynamicLanding&&dynamicRoute&&dynamicOriginal&&hatchVerified?createD09DynamicResourceOwner({landing:dynamicLanding,hatch:hatchVerified,pose:dynamicOriginal.pose,readVisual:readNative,visualReady:(l,source)=>nativeFleet?.selectedSource()===source&&nativeFleet.dynamicPresentationReady(l)}):undefined;
 let nativeExpedition:ReturnType<typeof createMountedD09ExpeditionCandidate>|undefined;
 let nativeService:ReturnType<typeof createMountedD07ServiceCandidate>|undefined;
 let nativeD07:ReturnType<typeof createMountedD07Candidate>|undefined;
 const initialNative=nativeVerified?createD07SourceHost(nativeVerified,()=>undefined):undefined;
 const initialService=serviceVerified&&initialNative?composeD07ServiceGeometry(serviceVerified,initialNative,()=>0,fleetEnabled===true):undefined;
 const initialExpedition=expeditionVerified&&hatchVerified&&serviceVerified&&initialService?composeD09ExpeditionGeometry(expeditionVerified,hatchVerified,serviceVerified,initialService,()=>0):undefined;
 const nativeGeometry=initialNative?{
  stand:(p:Foot)=>(nativeFleet?.geometry??nativeExpedition?.geometry??initialExpedition??nativeService?.geometry??initialService??nativeD07?.geometry??initialNative).stand(p),
  step:(from:Foot,to:Foot,original:(a:Foot,b:Foot)=>Foot|undefined)=>(nativeFleet?.geometry??nativeExpedition?.geometry??initialExpedition??nativeService?.geometry??initialService??nativeD07?.geometry??initialNative).step(from,to,original),
 }:undefined;
 const service=createGoalBExpeditionService(base,story??(context.useEarnedOrbitalGate?{
  orbital:(id,d)=>earned?.(id,d)===true,expedition:earnedExpedition,
 }:undefined),nativeGeometry);
 const install=createGoalBTransportFactory({
  guestDirectory:context.guestDirectory,service,createWing:base.createSkyWingRuntime,
  canUseSnowWing:id=>context.undergroundInventory!.loadout(id)?.snowWingClaimed===true,
  ...(nativeVerified?{nativeD07:ports=>{
    const contact=(id:string):D07Contact|undefined=>{
      const c=ports.context(id);
      if(!c||!c.connected||!c.fresh||!c.grounded||c.acceptedAt===undefined||c.domainId!==hub)return;
      return {principal:id,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt};
    };
    // Same game socket for ordinary movement and action. Candidate sockets
    // are at the reviewed lower joint approaches, not a free teleport.
    const atValve=(c:D07Contact,side:'south'|'north')=>{
      const p=ports.context(c.principal),n=side==='south'?295.53:298.2,yaw=side==='south'?0:Math.PI;
      return !!p&&Math.abs(c.foot.height+6)<=.035&&Math.hypot(c.foot.east-256.4,c.foot.north-n)<=.65&&Math.cos(p.foot.yaw-yaw)>=Math.cos(.45);
    };
    let pressure:{principal:string;domainRevision:number;balancedAt:number}|undefined;
    nativeD07=createMountedD07Candidate(nativeVerified,{
      mounted:()=>service.expedition.ready(hub),context:contact,now:ports.now,atValve,
      balance(c,now){pressure={principal:c.principal,domainRevision:c.revision,balancedAt:now};return {...pressure};},
      pressureStillValid:(r,c)=>!!pressure&&r.principal===pressure.principal&&r.domainRevision===pressure.domainRevision&&r.balancedAt===pressure.balancedAt&&c.principal===r.principal&&c.revision===r.domainRevision,
      bodies:()=>ports.contacts().filter(x=>x.domainId===hub).map(x=>({...x.foot,radius:.28,bodyHeight:1.8})),
      acceptedSweep:(a,b)=>!!nativeD07?.geometry.step(a.foot,b.foot,()=>undefined),
    });
    return nativeD07;
  }}:{}),
  ...(serviceVerified?{nativeD07Service:(ports,canonical)=>{
    nativeService=createMountedD07ServiceCandidate(serviceVerified,canonical,{
      fullPortSpine:fleetEnabled===true,durableReturnFoot:id=>ports.checkpoint(id),originalReturnAllowed:c=>ports.orbitalAllowed?.(c.principal,'return')===true,
      mounted:()=>service.expedition.ready(hub),now:ports.now,
      context(id){const c=ports.context(id);return c&&c.connected&&c.fresh&&c.grounded&&c.acceptedAt!==undefined&&c.domainId===hub?
       {principal:id,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt}:undefined;},
      yaw:id=>ports.context(id)?.foot.yaw,
      bodies:()=>ports.contacts().filter(x=>x.domainId===hub).map(x=>({...x.foot,radius:.28,bodyHeight:1.8})),
    });return nativeService;
  }}:{}),
  ...(fleetEnabled&&hatchVerified&&serviceVerified?{nativeD09Fleet:(ports,canonical,serviceGate)=>{
    nativeFleet=createMountedD09FleetCandidate(hatchVerified,serviceVerified,serviceGate.geometry,{
      expeditionOccupied:()=>{
       if(x01)return x01.physicalBerthOccupied();
       // No X01 source available: preserve existing D09 static route only
       // if there is demonstrably no previously persisted physical journal.
       try{const dir=join(context.guestDirectory!,'x01-space-missions');return existsSync(dir)&&readdirSync(dir).some(n=>n.endsWith('.x01-berth-motion.json'));}catch{return true;}
      },
      ...(dynamicOwner&&dynamicLanding&&dynamicRoute?{dynamicBerth:dynamicOwner,prepareD19Selection:source=>dynamicOwner.prepareSelection(attachD19BerthSupport(source,dynamicLanding,dynamicRoute.initialFold,dynamicRoute)),retireD19Selection:dynamicOwner.retireSelection,retireD19StationaryDeck:dynamicOwner.retireStationaryDeckIfVacant}:{}),
      dynamicBodies:()=>ports.contacts().filter(x=>x.domainId===hub).map(x=>({...x.foot,principal:x.principalId,radius:.28,bodyHeight:1.8})),
      released:new Set(d09Ships),mounted:()=>service.expedition.ready(hub),now:ports.now,
      context(id){const c=ports.context(id);return c&&c.connected&&c.fresh&&c.grounded&&c.acceptedAt!==undefined&&c.domainId===hub?
       {principal:id,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt}:undefined;},
      yaw:id=>ports.context(id)?.foot.yaw,bodies:()=>ports.contacts().filter(x=>x.domainId===hub).map(x=>({...x.foot,radius:.28,bodyHeight:1.8})),
      sealedCanonical:(id,rev)=>canonical.sealedNorthReceipt(id,rev),sealedService:c=>serviceGate.sealedPortReceipt(c),
      acceptedAnchor(id){const c=ports.context(id);return c&&c.connected&&c.grounded&&c.acceptedAt!==undefined&&c.domainId===hub?
       {principal:id,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt}:undefined;},
      durableReturnFoot:id=>ports.checkpoint(id),durableRecovery:id=>ports.fleetDurableRecovery?.(id),serviceStep:id=>serviceGate.sourceStep(id),
      originalDockAllowed:c=>ports.orbitalAllowed?.(c.principal,'return')===true&&ports.checkpoint(c.principal)?.domain===hub&&ports.checkpoint(c.principal)?.revision===c.revision,
      loadShip:ship=>readVerifiedD09Ship(ship,readNative),publishSource:context.nativeD09FleetSource,thresholdSource:thresholdVerified,
    });return nativeFleet;
  }}:{}),
  ...(expeditionVerified&&hatchVerified&&serviceVerified?{nativeD09Expedition:(ports,canonical,serviceGate)=>{
    nativeExpedition=createMountedD09ExpeditionCandidate(expeditionVerified,hatchVerified,serviceVerified,serviceGate.geometry,{
      durableReturnFoot:id=>ports.checkpoint(id),
      mounted:()=>service.expedition.ready(hub),now:ports.now,
      context(id){const c=ports.context(id);return c&&c.connected&&c.fresh&&c.grounded&&c.acceptedAt!==undefined&&c.domainId===hub?
       {principal:id,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt}:undefined;},
      yaw:id=>ports.context(id)?.foot.yaw,
      bodies:()=>ports.contacts().filter(x=>x.domainId===hub).map(x=>({...x.foot,radius:.28,bodyHeight:1.8})),
      sealedCanonical:(id,rev)=>canonical.sealedNorthReceipt(id,rev),sealedService:c=>serviceGate.sealedPortReceipt(c),
      // Independent original earned orbit admission. An isolated seeded
      // checkpoint cannot grant this permission or manufacture a loadout.
      originalDockAllowed:c=>ports.orbitalAllowed?.(c.principal,'return')===true&&ports.checkpoint(c.principal)?.domain===hub&&ports.checkpoint(c.principal)?.revision===c.revision,
    });return nativeExpedition;
  }}:{}),
 });
 const createGoalBTransport:typeof install=async ports=>{
  const transport=await install(ports);
  earned=ports.orbitalAllowed;
  return transport;
 };
 /** Production X01 host. Pinned source closure and the durable departure live
  * under the same guest directory as the rest of the accepted state. */
 let x01:X01SpaceMissionHost|undefined;
 try{
  const dir=join(context.guestDirectory,'x01-space-missions');
  mkdirSync(dir,{recursive:true});
  // A static threshold lease is not proof of a moving cabin/provider.
  // Remain closed until the actual exclusive dynamic berth owner is mounted.
  const dynamic=()=> (nativeFleet as (typeof nativeFleet&{x01DynamicBerth?:X01DynamicBerthPort})|undefined)?.x01DynamicBerth;
  x01=createX01SpaceMissionHost({dir,requireDynamicBerth:true,dynamicBerth:{
   ready:(...args)=>dynamic()?.ready(...args)===true,
   reserve:(...args)=>dynamic()?.reserve(...args)===true,
   advance:(...args)=>dynamic()?.advance(...args)===true,
   finish:(...args)=>dynamic()?.finish(...args)===true,
  }});
  x01Read=principal=>{const s=x01!.read(principal);return s?{outcome:String(s.arena.mission.battle.outcome)}:undefined;};
 }catch{/* a drifted or unreadable pin leaves the launch closed, never open */}
 const spaceMissionDepart=x01?createX01DepartureAuthority({
   host:x01,
   earned:(principal,direction)=>earned?.(principal,direction)===true,
   cockpitReady:(principal,revision)=>{
     // Optional until the independent verified D09 cockpit read is mounted.
     const fleet=nativeFleet as (typeof nativeFleet&{cockpitReady?:(id:string,r:number)=>X01CockpitRead|undefined})|undefined;
     return fleet?.cockpitReady?.(principal,revision);
   },
   thresholdLease:(principal,revision,epoch)=>{
     const fleet=nativeFleet as (typeof nativeFleet&{x01DepartureLease?:(id:string,r:number,e:number)=>X01MountedThresholdLease|undefined})|undefined;
     return fleet?.x01DepartureLease?.(principal,revision,epoch);
   },
   canStand:(domainId,foot)=>{try{return service.expedition.canStand(domainId,foot);}catch{return false;}},
  }):undefined;
 return {...service.policy,createGoalBTransport,prepareAcceptedDomains:service.prepareAcceptedDomains,
  ...(x01?{mountedSpaceMission:x01.mountedSpaceMission}:{}),
  // Read-only surveyed original cockpit standing approach; not the legacy H0 console.
  ...(x01&&fleetEnabled?{spaceMissionConsoleAnchor:()=>x01CockpitFoot}:{}),
  ...(spaceMissionDepart?{spaceMissionDepart,spaceMissionSeat:spaceMissionDepart.seat,spaceMissionSeatStatus:spaceMissionDepart.status,spaceMissionSeatDisconnect:spaceMissionDepart.disconnect}:{})};
}
