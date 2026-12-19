import {cacheMountedWinchRays} from './mounted-winch-probe-cache';
import {Group,Box3,Raycaster,Vector3,type Object3D} from 'three';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry';
import type {UndergroundWaterState} from '../../../src/presence/underground-water-state';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import {createInterlayerTransport,type InterlayerStore,type UndergroundContext} from '../../../src/presence/underground-interlayer-transport';
import type {GuestCheckpoint} from '../../../src/presence/anonymous-guest-ledger';
import {r30InterlayerLiftSite} from './town-c-r30-interlayer-lift';
import {mountUndergroundDomainHost} from './underground-domain-host';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import {r30DeepFrames,r30DepthLinks,r30LayerLocal,r30LayerWorld,type R30Point} from './town-c-r30-deep-layer-contract';
import {r30DeepTransitContracts,r30LinkDomain} from './town-c-r30-deep-assembly';
import {undergroundTransferConnections} from './underground-world-transfer-policy';
import {createReturnShaftTransport,type ReturnStore} from '../../../src/presence/underground-return-transport';
import {createUndergroundFirstShaftRuntime,createUndergroundFirstShaftFileStore} from '../../../src/presence/underground-first-shaft-runtime';
import {createUndergroundGameplayRuntime} from '../../../src/presence/underground-gameplay-runtime';
import type {createUndergroundInventoryStore} from '../../../src/presence/underground-inventory-store';
import {createMountedForgeRuntime,type MountedForgePolicy} from '../../../src/presence/mounted-forge-runtime';
import {createMountedVaultNavigationRuntime} from '../../../src/presence/mounted-vault-navigation-runtime';
import {createMountedVaultCombatRuntime} from '../../../src/presence/mounted-vault-combat-runtime';
import {createMountedMineCombatRuntime} from '../../../src/presence/mounted-mine-combat-runtime';
import {createMountedPumpFerryRuntime} from '../../../src/presence/mounted-pump-ferry-runtime';
import {pumpHouseActionFootAt,pumpHouseAimAt} from './underground-pump-house-scene';
import {c2PumpHouseFixtureSceneSite} from './town-c2-r30-pump-house-adapter';
import {secondMineToWorld,secondMineWorldFrame,secondMineDomainId} from '../../../src/shared/underground-second-mine-presence-domain';
import {createMountedCrystalRuntime} from '../../../src/presence/mounted-crystal-runtime';
import {guardianTargets,guardianBody,type GuardianTarget} from '../../../src/shared/vault-guardian-protocol';
import type {UndergroundMiningPoint} from '../../../src/shared/underground-mining';

type Foot=R30Point&Readonly<{domainId:string}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const distance=(a:R30Point,b:R30Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const walkingLinks=undergroundTransferConnections.filter(c=>c.id.includes('/ramp-'));
/** Keep solid geometry and projectile/water contact as before. Only the two
 * authored render-only high-water meshes are non-occluding for pickaxe use. */
export function isVisibleMineRayOccluder(object:Object3D,pickaxe=false){
 const overlay=pickaxe&&(object.name==='water90-high-surface'||object.name==='water90-high-volume-sides');
 for(let o:Object3D|null=object;o;o=o.parent)if(!o.visible||(overlay&&o.name==='town-c2-underground-water-minus90'&&o.userData.visualOnly===true))return false;
 return true;
}

/** Single physical C/C2 host, queried synchronously only with the Presence
 * server's accepted foot. No per-player world simulation or client authority.
 * Exact existing registry + C frame + real mouth checks enable only walking
 * transitions; shaft/lift, crystal, inventory and story gates remain closed. */
export function createMountedPresenceUnderground(options:Readonly<{
 road:ReturnType<typeof mountWestCraterRoad>;water:UndergroundWaterState;
 interlayer?:{store:InterlayerStore;checkpoint:(id:string)=>GuestCheckpoint|undefined;now:()=>number};
 firstShaft?:{store:ReturnType<typeof createUndergroundFirstShaftFileStore>;nightWindowOpen:()=>boolean};
 returnShaft?:{store:ReturnStore;supportsWest:(p:R30Point)=>boolean};
 inventory?:ReturnType<typeof createUndergroundInventoryStore>;
 forgePolicy?:MountedForgePolicy;
 wakePoint?:R30Point;
}>){
 const parent=new Group();
 let foot:Foot|undefined,contextKey='',disposed=false;
 let transport:ReturnType<typeof createInterlayerTransport>|undefined;
 let returnShaftPolicy:ReturnType<typeof createReturnShaftTransport>|undefined;
 let gameplay:ReturnType<typeof createUndergroundGameplayRuntime>|undefined;
 let guardian:ReturnType<typeof createMountedVaultCombatRuntime>|undefined;
 let mineCombat:ReturnType<typeof createMountedMineCombatRuntime>|undefined;
 let crystal:ReturnType<typeof createMountedCrystalRuntime>|undefined;
 let pumpFerry:ReturnType<typeof createMountedPumpFerryRuntime>|undefined;
 const pumpSite={...secondMineToWorld(c2PumpHouseFixtureSceneSite),domainId:secondMineDomainId,yaw:secondMineWorldFrame.yaw+c2PumpHouseFixtureSceneSite.yaw};
 const mineRoom=(id:string)=>'mine1/'+id;
 const mounted=mountUndergroundDomainHost({parent,road:options.road,readAcceptedDomainFoot:()=>foot,
  ...(options.returnShaft&&options.interlayer?{returnShaftRide:{read:()=>({dock:returnShaftPolicy?.dock()??'underground/mine',ride:returnShaftPolicy?.read(),ownRide:false}),now:options.interlayer.now}}:{}),
  waterBridge:{readWaterSnapshot:options.water.tonight},
  ...(options.inventory&&options.interlayer?{pumpHouseBridge:{
   supportsSite:s=>s.domainId===pumpSite.domainId&&distance(s,pumpSite)<.001&&Math.abs(s.yaw-pumpSite.yaw)<.001,
   supportsActionFoot:(r,p)=>distance(p,pumpHouseActionFootAt(pumpSite,r))<.001,
   readPlayerId:()=>undefined,readPumpSnapshot:()=>pumpFerry?.pumpView()?.snapshot,
   readPassageOpen:()=>pumpFerry?.pumpView()?.passageOpen===true,
   readFerryRunning:()=>pumpFerry?.pumpView()?.ferryRunning,readLightBudget:()=>2,
   canSee:()=>false,dispatch:()=>{}
  }}:{}),
  oreBridge:{acceptsSite:()=>true,readTargets:()=>gameplay?.mining.readLayer('underground/mine').targets,readCores:()=>gameplay?.mining.readLayer('underground/mine').cores},
  readAcceptedMiningTargets:()=>gameplay?.mining.readLayer('underground/mine').targets,
  encounterBridge:{acceptGroup:g=>mineRoom(g.id),readActors:()=>mineCombat?.snapshot()},
  ...(options.inventory&&options.interlayer?{crystalBridge:{
   acceptsFrame(frame,room){
    const d=domains.get(frame.domainId);
    return frame.domainId==='underground/crystal'&&!!d?.origin&&distance(d.origin,room.origin)<.001&&d.width===room.bounds.width&&d.depth===room.bounds.depth&&d.height===room.bounds.height;
   },
   readGateStage:()=>crystal?.state()??'closed' as const,readLightBudget:()=>2,
  }}:{}),
  ...(options.interlayer?{interlayerRide:{read:()=>transport?.ride(),now:options.interlayer.now,lowerOpeningCertified:()=>true}}:{}),
  deepRooms:{
   readVaultOpen:options.inventory?.vaultOpened,
   ...(options.wakePoint?{readGuardian:()=>guardian?.view()}:{}),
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
 const firstShaft=host.firstShaft;
 const keys=new Set(['underground/mine','underground/crystal','underground/mine-2','underground/warrior-city','underground/palace',...r30DepthLinks.map(r30LinkDomain)]);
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
   const key=p.domainId+'/'+w.nightOrdinal+'/'+w.level+'/'+(ride?.id??0)+'/'+phase+'/'+(options.inventory?.vaultOpened()??false)+'/'+(crystal?.state()??'closed');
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
    // The client emits quantized ground poses on a 100 ms cadence. The
    // original crawl-speed bound rejected a measured 0.49 m valid move
    // (4.9 m/s) in the narrow return gallery, freezing the authoritative
    // foot while the same collision sweep accepts every intervening sample.
    // The client emits ordinary walking (7.5 m/s) when its local capsule
    // geometry classifies this same surface as standing. Keep that explicit
    // non-sprint ceiling; geometry remains the authority and still rejects
    // unsupported/colliding segments.
    return !!step&&distance(step.foot,b)<=.035&&
    (step.posture!=='crouching'||elapsedSeconds===undefined||distance(a,b)<=7.5*elapsedSeconds+.06);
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
 const clock=options.interlayer?.now;
 const firstShaftPolicy=firstShaft&&options.firstShaft&&options.interlayer&&clock?createUndergroundFirstShaftRuntime({
  port:{...firstShaft,supportsWinch:cacheMountedWinchRays(options.road.group.getObjectByName('meteor-crater-walk-mesh'),firstShaft.supportsWinch)},store:options.firstShaft.store,now:clock,nightWindowOpen:options.firstShaft.nightWindowOpen,checkpoint:options.interlayer.checkpoint,
  isFirstFallPool:p=>{
   if(distance(p,firstShaft.pool)>.025)return false;
   const q=host.passageAt(p.east,p.north);
   return !!q&&q.zone==='pool'&&q.waterDepth>0&&Math.abs(q.floor+q.waterDepth-p.height)<.025;
  },
  isDepthLineCrossing(p,direction){
   if(direction!=='down'||Math.abs(p.height-firstShaft.depthLine)>.025)return false;
   const a=firstShaft.shaft,b=firstShaft.pool,dx=b.east-a.east,dn=b.north-a.north;
   const t=Math.max(0,Math.min(1,((p.east-a.east)*dx+(p.north-a.north)*dn)/(dx*dx+dn*dn)));
   return Math.hypot(p.east-a.east-dx*t,p.north-a.north-dn*t)<=firstShaft.ringRadius+.35;
  }
 }):undefined;
 const returnPort=host.returnShaft;
 if(returnPort&&firstShaftPolicy&&options.returnShaft&&options.interlayer){
  const supports=(d:string,p:R30Point)=>d==='west'?options.returnShaft!.supportsWest(p)&&!returnPort.blocksSurface(p,p):d==='underground/mine'&&Math.abs((host.passageAt(p.east,p.north)?.floor??Infinity)-p.height)<=.035;
  returnShaftPolicy=createReturnShaftTransport({store:options.returnShaft.store,now:options.interlayer.now,checkpoint:options.interlayer.checkpoint,eligible:firstShaftPolicy.hasMineArrival,
   departure:c=>returnPort.supportsDeparture({...c.foot,domainId:c.domainId})&&supports(c.domainId,c.foot),
   landing:(d,yaw)=>{const p=returnPort.foot(d);return supports(d,p)?{...p,yaw}:undefined;},blocksSurface:returnPort.blocksSurface});
 }
 // Same mounted rock, workfaces and actual item meshes. Accepted yaw is
 // server-owned; legacy 12-byte pose has no pitch, so derive elevation
 // from the registered target and require unobstructed ray + horizontal aim.
 function canSee(c:UndergroundContext,at:R30Point,range=2.5,targetId?:string,forgeOperation?:string){
  return withFoot({domainId:c.domainId,...c.foot},()=>{
   host.mounted.sync();parent.updateWorldMatrix(true,true);
   const support=host.domainPassageAt(c.domainId,c.foot.east,c.foot.north);
   if(!support||Math.abs(support.floor-c.foot.height)>.035)return false;
   const origin=new Vector3(c.foot.east,c.foot.height+1.65,-c.foot.north),delta=new Vector3(at.east,at.height,-at.north).sub(origin),d=delta.length();
   if(d<.001||d>range)return false;
   const flat=Math.hypot(delta.x,delta.z);
   if(flat>.20&&(delta.x*Math.sin(c.foot.yaw)-delta.z*Math.cos(c.foot.yaw))/flat<Math.cos(.35))return false;
   const intended=targetId&&(targetId==='vault/navigation-core'||targetId.startsWith('pump-')?parent.getObjectByName(targetId):host.oreArt?.veins.get(targetId)?.group??host.oreArt?.cores.get(targetId));
   if((targetId==='vault/navigation-core'||targetId?.startsWith('pump-'))&&!intended)return false;
   const ray=new Raycaster(origin,delta.normalize(),0,targetId?d+.02:Math.max(0,d-.12));
   ray.params.Line.threshold=.02;
   const hit=ray.intersectObject(parent,true).find(h=>{
    for(let o:Object3D|null=h.object;o;o=o.parent)if(!o.visible)return false;
    return true;
   });
   if(!hit)return targetId!=='vault/navigation-core'&&!targetId?.startsWith('pump-');
   for(let o:Object3D|null=hit.object;o;o=o.parent)if(o===intended)return true;
   if(forgeOperation){
    const name=hit.object.name;
    if(forgeOperation==='place'&&name==='forge-stone-table'||forgeOperation==='stoke'&&name==='forge-bellows'||
     (forgeOperation==='collect'||forgeOperation==='fuel')&&(name==='forge-mouth'||name==='forge-hearth'))return true;
    // The core recess is small; only a hit immediately at the registered
    // seat may count. A nearer obstacle cannot be mistaken for the seat.
    if(forgeOperation==='install-core'&&name.startsWith('forge-dressing/')&&hit.distance>=d-.15)return true;
   }
   return false;
  })===true;
 }
 const inventory=options.inventory;
 if(inventory&&clock&&firstShaftPolicy&&options.interlayer){
  pumpFerry=createMountedPumpFerryRuntime({inventory,water:options.water,now:clock,checkpoint:options.interlayer.checkpoint,
   admitted:c=>firstShaftPolicy.hasMineArrival(c.principalId),
   supportsPump:(c,r)=>{
    if(r==='strike-blockage'&&!inventory.inventory(c.principalId)?.pickaxe)return false;
    const installed=withFoot({domainId:c.domainId,...c.foot},()=>{host.mounted.sync();return host.deepHost.mounted?.pumpStats();});
    // The player's ray may first hit the lid's own front surface, before
    // its registered center. Match that exact live mesh as we do for the
    // blockage and lever; intervening geometry must still deny the action.
    const target=r==='open-cover'?'pump-removable-maintenance-lid':
     r==='strike-blockage'?'pump-blockage-stones':r==='reset-lever'?'pump-reset-iron-lever':undefined;
    return installed?.mountKind==='ready'&&distance(c.foot,pumpHouseActionFootAt(pumpSite,r))<=1.45&&canSee(c,pumpHouseAimAt(pumpSite,r),3,target);
   },
   piers:c=>withFoot({domainId:c.domainId,...c.foot},()=>{host.mounted.sync();return host.deepHost.mounted?.ferryPiers();}),
   supports:p=>supportsStep(secondMineDomainId,p,p)
  });
 }
 if(inventory&&firstShaftPolicy&&clock&&host.oreSurvey.kind==='ready'&&host.pickaxeContract&&host.mineSnow?.sites.length===6){
  const survey=host.oreSurvey,tool=host.pickaxeContract,snow=host.mineSnow;
  gameplay=createUndergroundGameplayRuntime({
   ores:survey.installed,openings:[],pickaxeSite:tool.site,now:clock,strikeDelayMs:()=>350,
   readInventory:inventory.inventory,
   hasMineArrival:id=>firstShaftPolicy.hasMineArrival(id),
   hasPickaxeSight:c=>canSee(c,tool.aim),
   grantPickaxeOnce:inventory.grantPickaxeOnce,initialMiningState:inventory.mining(),
   commitMiningAndInventory:inventory.commitMiningAndInventory,
   acceptMining(c,sequence,intent){
    if(c.domainId!=='underground/mine'||!firstShaftPolicy.hasMineArrival(c.principalId))return;
    const bag=inventory.inventory(c.principalId),read=gameplay?.mining.readLayer(c.domainId);
    const target=intent.operation==='strike'?read?.targets.find(t=>t.id===intent.targetId&&!t.open):read?.cores.find(t=>t.id===intent.targetId);
    if(!target||intent.operation==='strike'&&!bag?.pickaxe||distance(c.foot,target.at)>2||!canSee(c,intent.operation==='pickup'?{...target.at,height:target.at.height+.14}:target.at,2.5,target.id))return;
    return {sequence,action:intent.operation,targetId:intent.targetId,feet:{layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height},active:true,held:bag?.pickaxe?'pickaxe':null};
   },
   snowballSites:snow.sites.map(s=>({id:s.id,at:{layer:s.domainId,...s.center}})),
   supportsSnowballPickup(c,site){
    if(!firstShaftPolicy.hasMineArrival(c.principalId))return false;
    return withFoot({domainId:c.domainId,...c.foot},()=>{
     if(!snow.supportsGather({domainId:c.domainId,...c.foot},site.id))return false;
     const o=new Vector3(c.foot.east,c.foot.height+1.65,-c.foot.north),d=new Vector3(site.at.east,site.at.height,-site.at.north).sub(o),f=Math.hypot(d.x,d.z);
     if(f>.2&&(d.x*Math.sin(c.foot.yaw)-d.z*Math.cos(c.foot.yaw))/f<Math.cos(.35))return false;
     host.mounted.sync();
     const foot={domainId:c.domainId,...c.foot};
     if(snow.aimedSite(foot,o,d.normalize())?.site.id===site.id)return true;
     // A creature can cover the centre while the edge is still reachable.
     // Each fallback must hit the same snow mesh first, inside the usual view cone.
     const radius=.33,cy=Math.cos(c.foot.yaw),sy=Math.sin(c.foot.yaw);
     for(const side of [-1,1]){
      const ray=new Vector3(site.at.east+side*radius*cy,site.at.height,-site.at.north+side*radius*sy).sub(o);
      const horizontal=Math.hypot(ray.x,ray.z);
      if(horizontal>.2&&(ray.x*sy-ray.z*cy)/horizontal<Math.cos(.35))continue;
      if(snow.aimedSite(foot,o,ray.normalize())?.site.id===site.id)return true;
     }
     return false;
    })===true;
   },
   collectSnowballOnce:(id,site)=>inventory.collectSnowballOnce(id,site,clock()),readSnowballCount:id=>inventory.inventory(id)?.snowballs??0,
   snowballCollected:(id,site)=>inventory.snowballCollected(id,site,clock()),
   noteAcceptedNoise:(c,action)=>mineCombat?.noteAccepted(c,action),
  });
 }
 const forge=inventory&&clock&&options.forgePolicy?createMountedForgeRuntime({
  inventory,now:clock,policy:options.forgePolicy,
  supportsInteraction(c,operation,socketId){
   const socket=withFoot({domainId:c.domainId,...c.foot},()=>host.deepAssembly.forgeSockets()?.find(s=>s.action===operation&&s.id===socketId));
   return !!socket&&distance(socket.foot,c.foot)<=.85&&canSee(c,socket.aim,2.6,undefined,operation);
  }
 }):undefined;
 const palaceFrame=r30DeepFrames.minus190;
 const localGuardian=(p:R30Point)=>r30LayerLocal(palaceFrame,p);
 const palaceWorld=(p:R30Point)=>r30LayerWorld(palaceFrame,p);
 const palace='underground/palace';
 function guardianRay(c:UndergroundContext,direction:Vector3,range:number):GuardianTarget|undefined{
  return withFoot({domainId:c.domainId,...c.foot},()=>{
   host.mounted.sync();parent.updateWorldMatrix(true,true);
   const origin=new Vector3(c.foot.east,c.foot.height+1.65,-c.foot.north);
   const hit=new Raycaster(origin,direction.normalize(),0,range).intersectObject(parent,true).find(h=>{
    for(let o:Object3D|null=h.object;o;o=o.parent)if(!o.visible)return false;
    return true;
   });
   return guardianTargets.find(t=>t.id===hit?.object.name);
  });
 }
 if(inventory&&clock&&options.wakePoint){
  const fire=palaceWorld({east:-1.3,north:100.8,height:-2.4});
  const camp=host.recoverySite.fire;
  guardian=createMountedVaultCombatRuntime({
   inventory,now:clock,wakePoint:{layer:'town',...options.wakePoint},
   fires:[{...camp,recovery:true},{id:'fire/palace-forecourt',point:{layer:palace,...fire},healPerSecond:7,recovery:true}],
   local:localGuardian,supports:c=>supportsStep(c.domainId,c.foot,c.foot),
   lineOfSight(c){
    return withFoot({domainId:palace,...c.foot},()=>{
     host.mounted.sync();parent.updateWorldMatrix(true,true);
     const p=palaceWorld({...guardianBody,height:guardianBody.height+2.3});
     const start=new Vector3(p.east,p.height,-p.north),d=new Vector3(c.foot.east,c.foot.height+1.2,-c.foot.north).sub(start),range=d.length();
     if(range<.01)return true;
     return !new Raycaster(start,d.normalize(),0,Math.max(0,range-.1)).intersectObject(parent,true).some(h=>{
      for(let o:Object3D|null=h.object;o;o=o.parent)if(!o.visible||o.name==='vault-guardian')return false;
      return true;
     });
    })===true;
   },
   pickTarget(c,id){
    const t=guardianTargets.find(x=>x.id===id);if(!t)return;
    const at=palaceWorld(t),d=new Vector3(at.east-c.foot.east,at.height-c.foot.height-1.65,-at.north+c.foot.north),r=d.length(),flat=Math.hypot(d.x,d.z);
    if(r>2.6||r<.01||flat>.1&&(d.x*Math.sin(c.foot.yaw)-d.z*Math.cos(c.foot.yaw))/flat<Math.cos(.35))return;
    const hit=guardianRay(c,d,r+.2);if(hit?.id===id)return hit;
   },
   snowTarget:(c,d)=>guardianRay(c,new Vector3(d.east,d.height,-d.north),18),
   doorwayClear(){
    const a=palaceWorld({east:0,north:125,height:-2.4}),b=palaceWorld({east:0,north:125.4,height:-2.4});
    return supportsStep(palace,a,b);
   },
   canReach(a,b){return a.layer===b.layer&&(a.layer==='town'?distance(a,b)<=.25:supportsStep(a.layer,a,b));},
  });
 }
 const survey=host.encounterSurvey;
 if(inventory&&clock&&guardian&&firstShaftPolicy&&survey?.ready&&host.encounterArt){
  const domainId='underground/mine',spawns=survey.buildSpawns(g=>mineRoom(g.id));
  if(spawns){
   const rooms=Object.fromEntries(survey.groups.map(g=>[g.id,mineRoom(g.id)]));
   const horizontal=(a:{east:number;north:number},b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
   const safe=(p:{east:number;north:number})=>horizontal(p,host.campFireWorld)<=4;
   const supported=(p:{east:number;north:number})=>host.passageAt(p.east,p.north);
   function clear(a:{east:number;north:number},b:{east:number;north:number}){
    const len=horizontal(a,b);if(len>18)return false;
    const count=Math.max(1,Math.ceil(len/.35));
    let prior=supported(a);if(!prior)return false;
    for(let j=1;j<=count;j++){
     const next=supported({east:a.east+(b.east-a.east)*j/count,north:a.north+(b.north-a.north)*j/count});
     if(!next||Math.abs(next.floor-prior.floor)>.5)return false;prior=next;
    }return true;
   }
   function firstRay(c:UndergroundContext,d:Vector3,range:number,pickaxe=false){
    const origin=new Vector3(c.foot.east,c.foot.height+1.65,-c.foot.north);
    return new Raycaster(origin,d.normalize(),0,range).intersectObject(parent,true).find(h=>isVisibleMineRayOccluder(h.object,pickaxe));
   }
   function actorId(object:Object3D|undefined){
    for(let o:Object3D|null|undefined=object;o;o=o.parent)if(host.encounterArt?.models.has(o.name))return o.name;
   }
   mineCombat=createMountedMineCombatRuntime({spawns,rooms,inventory,survival:guardian.survival,now:clock,
    admitted:c=>firstShaftPolicy.hasMineArrival(c.principalId),
    host:{
     hasSpawnSite(section,room,habitat,p){return section==='mine'&&spawns.some(s=>s.room===room&&s.habitat===habitat&&horizontal(s.at,p)<.001);},
     moveAllowed(id,room,from,to){
      const origin=spawns.find(s=>s.id===id&&s.room===room),a=supported(from),b=supported(to);
      return !!origin&&!!a&&!!b&&horizontal(origin.at,to)<=18&&Math.abs(a.floor-b.floor)<=.5&&
       (origin.species==='rock-snake'||b.waterDepth===0)&&clear(from,to);
     },
     seesPlayer(id,p){const a=mineCombat?.snapshot().find(s=>s.id===id);return !!a&&clear(a.at,p.at);},
     hearsMining(id,p){const a=mineCombat?.snapshot().find(s=>s.id===id);return !!a&&horizontal(a.at,p.at)<=12&&clear(a.at,p.at);},
     insideCampfire(_room,p){return safe(p);},
    },
    pickTarget(c,actor){
     return withFoot({domainId,...c.foot},()=>{
      host.mounted.sync();parent.updateWorldMatrix(true,true);
      const model=host.encounterArt?.models.get(actor.id)?.group;if(!model?.visible)return false;
      const box=new Box3().setFromObject(model),center=box.getCenter(new Vector3());
      for(const y of [center.y,box.min.y+(box.max.y-box.min.y)*.25,box.min.y+(box.max.y-box.min.y)*.75]){
       const d=new Vector3(center.x-c.foot.east,y-c.foot.height-1.65,center.z+c.foot.north),r=d.length(),flat=Math.hypot(d.x,d.z);
       if(r>.01&&r<=2.6&&(flat<.1||(d.x*Math.sin(c.foot.yaw)-d.z*Math.cos(c.foot.yaw))/flat>=Math.cos(.35))&&actorId(firstRay(c,d,r+.2,true)?.object)===actor.id)return true;
      }return false;
     })===true;
    },
    throwTarget(c,d){
     return withFoot({domainId,...c.foot},()=>{
      host.mounted.sync();parent.updateWorldMatrix(true,true);
      const hit=firstRay(c,new Vector3(d.east,d.height,-d.north),18);
      return hit?{target:actorId(hit.object),landing:{east:hit.point.x,north:-hit.point.z}}:{};
     })??{};
    }
   });
  }
 }
 const crystalHost=host.crystalHost,crystalContract=crystalHost?.contract;
 if(inventory&&clock&&firstShaftPolicy&&mineCombat&&crystalContract){
  host.mounted.sync();
  if(crystalHost.mounted&&host.mounted.hasCrystalMouth()){
   crystal=createMountedCrystalRuntime({contract:crystalContract,inventory,now:clock,
    admitted:c=>firstShaftPolicy.hasMineArrival(c.principalId),cleared:()=>mineCombat!.isSectionCleared('mine'),
    certified:()=>!!crystalHost.mounted&&host.mounted.hasCrystalMouth(),
    supports:c=>supportsStep(c.domainId,c.foot,c.foot),
    seesLever:(c,side)=>canSee(c,side==='mine'?crystalContract.winchAim:crystalContract.returnAim,2.6)
   });
  }
 }
 // Candidate resonance cadence: 4 seconds out of every 10, based on the
 // common server clock. It cannot be selected by a player or client.
 const monkeyAvailable=()=>crystal?.state()==='open'&&!!clock&&clock()%10_000<4000;
 function canAcquireMonkey(c:UndergroundContext){
  const s=crystalHost?.monkey?.site;
  return !!s&&c.domainId===s.domainId&&monkeyAvailable()&&distance(c.foot,s.stand)<=.35&&canSee(c,s.aim,2.6);
 }
 // The original dog plinth remains at E-3.20/N112.30. Its old approach
 // intersected the 2.1m wide pedestal, so certify a new foot at its edge,
 // on the forecourt side of the N115 guardian combat trigger.
 const dogBase=palaceWorld({east:-3.20,north:112.30,height:-2.4});
 const dogAim=palaceWorld({east:-3.20,north:112.30,height:-1.43});
 const dogStand=guardian&&[{east:-1.72,north:112.30,height:-2.4},{east:-3.2,north:110.65,height:-2.4},{east:-1.8,north:111.35,height:-2.4}]
  .map(palaceWorld).find(p=>supportsStep(palace,p,p)&&canSee({principalId:'0'.repeat(32),domainId:palace,domainRevision:0,foot:{...p,yaw:Math.atan2(dogAim.east-p.east,dogAim.north-p.north)},now:clock!()},dogAim,2.6));
 const dogSeat=dogStand?{base:dogBase,stand:dogStand,aim:dogAim,domainId:palace}:undefined;
 function canAcquireDog(c:UndergroundContext){
  return !!dogSeat&&c.domainId===palace&&localGuardian(c.foot).north<115&&distance(c.foot,dogSeat.stand)<=.55&&canSee(c,dogSeat.aim,2.6);
 }
 const vault=inventory?createMountedVaultNavigationRuntime({inventory,supportsInteraction(c){
  const s=withFoot({domainId:c.domainId,...c.foot},()=>host.deepAssembly.navigationCoreSocket());
  return !!s&&distance(s.foot,c.foot)<=.85&&canSee(c,s.aim,2.6,s.id);
 }}):undefined;
 const runtime=transport&&{...transport.runtime,snapshot(c:UndergroundContext){return c.domainId.startsWith('underground/')?{...transport!.runtime.snapshot(c),automaticCollapsePosture:true}:{};}};
 return {supportsStep,transfer,transport,runtime,firstShaft,firstShaftPolicy,returnShaftPolicy,returnPort,gameplay,forge,vault,guardian,mineCombat,crystal,pumpFerry,monkeyAvailable,canAcquireMonkey,canAcquireDog,
  // Read-only survey for same-host traversal verification; never exposed on wire.
  survey:{dogSeat,mineFloor:(e:number,n:number)=>host.passageAt(e,n)?.floor,crystal:crystalContract,monkeySeat:crystalHost?.monkey?.site,encounters:host.encounterSurvey,horseSeat:host.horseSeat?.site,pickaxe:host.pickaxeContract,ore:host.oreSurvey,mineSnow:host.mineSnow?.sites,toLocal:host.toLocal,toWorld:host.mounted.toWorld,resolveMineStep:host.resolveMineStep},
  contracts:r30DeepTransitContracts,dispose(){if(disposed)return;disposed=true;firstShaftPolicy?.dispose();host.mounted.dispose();parent.clear();}};
}
