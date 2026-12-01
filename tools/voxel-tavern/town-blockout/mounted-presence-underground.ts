import {Group} from 'three';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry';
import type {UndergroundWaterState} from '../../../src/presence/underground-water-state';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import {mountUndergroundDomainHost} from './underground-domain-host';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import {r30DeepFrames,r30DepthLinks,type R30Point} from './town-c-r30-deep-layer-contract';
import {r30DeepTransitContracts,r30LinkDomain} from './town-c-r30-deep-assembly';
import {undergroundTransferConnections} from './underground-world-transfer-policy';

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
}>){
 const parent=new Group();
 let foot:Foot|undefined,contextKey='',disposed=false;
 const mounted=mountUndergroundDomainHost({parent,road:options.road,readAcceptedDomainFoot:()=>foot,
  waterBridge:{readWaterSnapshot:options.water.tonight},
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
   const w=options.water.tonight(),key=p.domainId+'/'+w.nightOrdinal+'/'+w.level;
   if(key!==contextKey){host.mounted.sync();contextKey=key;}
   return fn();
  }finally{foot=undefined;}
 }
 function supportsStep(domainId:string,from:R30Point,to:R30Point){
  if(!keys.has(domainId)||![from.east,from.north,from.height,to.east,to.north,to.height].every(Number.isFinite)||distance(from,to)>3)return false;
  const a=normalize(domainId,from),b=normalize(domainId,to);
  // C's host implements the actual floor, collision and .08m sweep.
  // Standing only: a client must not silently select a smaller capsule.
  return withFoot(a,()=>{
   const step=host.resolveUndergroundStep(a,b,'standing');
   return !!step&&distance(step.foot,b)<=.035;
  })===true;
 }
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
 return {supportsStep,transfer,contracts:r30DeepTransitContracts,dispose(){if(disposed)return;disposed=true;host.mounted.dispose();parent.clear();}};
}
