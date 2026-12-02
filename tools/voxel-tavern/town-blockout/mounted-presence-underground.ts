import {Group} from 'three';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry';
import type {UndergroundWaterState} from '../../../src/presence/underground-water-state';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import {createInterlayerTransport,type InterlayerStore,type UndergroundContext} from '../../../src/presence/underground-interlayer-transport';
import type {GuestCheckpoint} from '../../../src/presence/anonymous-guest-ledger';
import {r30InterlayerLiftSite} from './town-c-r30-interlayer-lift';
import {mountUndergroundDomainHost} from './underground-domain-host';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import {r30DeepFrames,r30DepthLinks,type R30Point} from './town-c-r30-deep-layer-contract';
import {r30DeepTransitContracts,r30LinkDomain} from './town-c-r30-deep-assembly';
import {undergroundTransferConnections} from './underground-world-transfer-policy';
import {createR30FirstShaftPort} from './town-c-r30-first-shaft';

type Foot=R30Point&Readonly<{domainId:string}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const distance=(a:R30Point,b:R30Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const walkingLinks=undergroundTransferConnections.filter(c=>c.id.includes('/ramp-'));
/** Single physical C/C2 host, queried synchronously only with the Presence
 * server's accepted foot. No per-player world simulation or client authority.
 * Exact existing registry + C frame + real mouth checks enable only walking
 * transitions; shaft/lift, crystal, inventory and story gates remain closed. */
export function createMountedPresenceUnderground(options:Readonly<{
 road:ReturnType<typeof mountWestCraterRoad>;water:UndergroundWaterState;
 interlayer?:{store:InterlayerStore;checkpoint:(id:string)=>GuestCheckpoint|undefined;now:()=>number};
}>){
 const parent=new Group();
 let foot:Foot|undefined,contextKey='',disposed=false;
 let transport:ReturnType<typeof createInterlayerTransport>|undefined;
 const mounted=mountUndergroundDomainHost({parent,road:options.road,readAcceptedDomainFoot:()=>foot,
  waterBridge:{readWaterSnapshot:options.water.tonight},
  ...(options.interlayer?{interlayerRide:{read:()=>transport?.ride(),now:options.interlayer.now,lowerOpeningCertified:()=>true}}:{}),
  deepRooms:{
   acceptsRoom(id,room){
    const d=domains.get(id),o=d?.origin,b=room.bounds;
    return !!d&&!!o&&distance(o,room.origin)<1e-8&&d.width===b.width&&d.depth===b.depth&&d.height===b.height&&
     d.scale?.east===1&&d.scale.north===1&&d.scale.height===1;
   },
   acceptsFrame(layer,frame){
    const f=r30DeepFrames[layer];return !!f&&frame.status==='c-certified'&&distance(f.worldOffset,frame.worldOffset)<1e-8&&f.yaw===frame.yaw&&f.certifiedBy===frame.certifiedBy;
   },
   acceptsLink(link){return r30DepthLinks.some(l=>l.id===link.id&&l.length===link.length&&l.width===link.width&&l.clearance===link.clearance&&distance(l.start,link.start)<1e-8&&distance(l.end,link.end)<1e-8);}
  }});
 if(mounted.kind!=='ready')return;
 const host=mounted;
 // C's exact physical port runs on this server-owned crater/mine host; its
 // existence alone does not open the well or authorize a transfer.
 const firstShaft=createR30FirstShaftPort(options.road,host.registration);
 const keys=new Set(['underground/mine','underground/mine-2','underground/warrior-city','underground/palace',...r30DepthLinks.map(r30LinkDomain)]);
 // A cm wire round-trip can round a shared endpoint slightly outside the
 // mathematically closed ramp interval. Snap only within the maximum
 // centimetre quantization error of the original surveyed endpoint.
 function normalize(domainId:string,p:R30Point):Foot{
  for(const l of walkingLinks){
   if(l.fromDomain===domainId&&distance(l.departure,p)<=.009)
    return {domainId,...l.departure};
  }
  return {domainId,east:p.east,north:p.north,height:p.height};
 }
 function withFoot<T>(p:Foot,fn:()=>T):T|undefined{
  if(disposed||foot||!keys.has(p.domainId))return;
  const d=domains.get(p.domainId);
  if(!d||!worldFootToPresenceLocal(d,p))return;
  foot=p;
  try{
   const w=options.water.tonight(),ride=transport?.ride(),phase=ride&&options.interlayer!.now()>=ride.departedAt+ride.travelMs?'arrived':'moving';
   const key=p.domainId+'/'+w.nightOrdinal+'/'+w.level+'/'+(ride?.id??0)+'/'+phase;
   if(key!==contextKey){host.mounted.sync();contextKey=key;}
   return fn();
  }finally{foot=undefined;}
 }
 function supportsStep(domainId:string,from:R30Point,to:R30Point,elapsedSeconds?:number){
  if(!keys.has(domainId)||![from.east,from.north,from.height,to.east,to.north,to.height].every(Number.isFinite)||distance(from,to)>3)return false;
  const a=normalize(domainId,from),b=normalize(domainId,to);
  // Standing first; only the original collapsed gallery may reduce the capsule.
  return withFoot(a,()=>{
   const step=host.resolveAutomaticUndergroundStep(a,b);
   return !!step&&distance(step.foot,b)<=.035&&
    (step.posture!=='crouching'||elapsedSeconds===undefined||distance(a,b)<=2.4*elapsedSeconds+.06);
  })===true;
 }
 function liftCertified(c:UndergroundContext){
  return withFoot({domainId:c.domainId,...c.foot},()=>host.deepHost.lowerApertureReady()&&host.mounted.hasUpperLiftAperture?.()===true)===true;
 }
 function liftDeparture(c:UndergroundContext,target:string){
  const {upper,lower,yaw}=r30InterlayerLiftSite;
  const pair=c.domainId===upper.domainId&&target===lower.domainId?[upper,lower]:
   c.domainId===lower.domainId&&target===upper.domainId?[lower,upper]:undefined;
  if(!pair)return;
  const [a,b]=pair;
  if(Math.hypot(c.foot.east-a.foot.east,c.foot.north-a.foot.north)>.4||Math.abs(c.foot.height-a.foot.height)>.025)return;
  return withFoot({domainId:c.domainId,...c.foot},()=>{
   if(!host.deepHost.lowerApertureReady()||!host.mounted.hasUpperLiftAperture?.())return;
   const current=host.domainPassageAt(a.domainId,c.foot.east,c.foot.north,'standing');
   if(!current||Math.abs(current.floor-c.foot.height)>.025)return;
   const supported=b.domainId===lower.domainId?host.deepHost.supportsArrival(b.domainId,b.foot):
    Math.abs((host.passageAt(b.foot.east,b.foot.north)?.floor??Infinity)-b.foot.height)<.025;
   if(supported)return {...b.foot,yaw:yaw+(b.domainId===upper.domainId?Math.PI:0)};
  });
 }
 if(options.interlayer)transport=createInterlayerTransport({...options.interlayer,certify:liftCertified,departure:liftDeparture});
 const transfer:WorldTransferPolicy={
  accepts:(s,t)=>walkingLinks.some(l=>l.fromDomain===s&&l.toDomain===t),
  resolve(r,principal){
   if(!principal||r.principalId!==principal)return {kind:'rejected',reason:'locked'};
   const link=walkingLinks.find(l=>l.fromDomain===r.sourceDomain&&l.toDomain===r.targetDomain);
   if(!link||distance(r.acceptedPose,link.departure)>link.departureRadius)return {kind:'rejected',reason:'not-at-underground-mouth'};
   const p=normalize(r.sourceDomain,r.acceptedPose);
   const result=withFoot(p,()=>{
    const current=host.domainPassageAt(p.domainId,p.east,p.north,'standing');
    if(!current||Math.abs(current.floor-p.height)>.035)return;
    return host.deepAssembly.resolveHandoff(p,r.targetDomain);
   });
   if(!result||distance(result.to,link.landing)>.01)return {kind:'rejected',reason:'unsafe-underground-landing'};
   return {kind:'accepted',targetDomain:r.targetDomain,landing:{east:result.to.east,north:result.to.north,height:result.to.height,yaw:link.yaw}};
  }
 };
 const runtime=transport&&{...transport.runtime,snapshot(c:UndergroundContext){return {...transport!.runtime.snapshot(c),automaticCollapsePosture:true};}};
 return {supportsStep,transfer,transport,runtime,firstShaft,contracts:r30DeepTransitContracts,dispose(){if(disposed)return;disposed=true;firstShaft?.dispose();host.mounted.dispose();parent.clear();}};
}
