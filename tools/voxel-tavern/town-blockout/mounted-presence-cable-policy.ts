import {Group,type Object3D,type Mesh,type Material} from 'three';
import {icePalaceForecourt} from './ice-palace-forecourt';
import {icePalaceDoorBounds} from './ice-palace-expansion';
import {offsetBox} from './landmark-kit';
import {buildTownOfficeLandmark} from './landmark-town-office';
import {mountOriginalTownWalk} from './mounted-original-town-walk';
import {createMirrorLakeSculptureIsland,mirrorTigerCircle,mirrorTigerStand} from './mirror-lake-sculpture-island';
import {isMirrorLakeIce} from '../../../src/shared/mirror-lake';
import {surveyXiaoweiStoryRoute} from './town-xiaowei-story-route';
import {townOfficeCellar as cellar,cellarToWorld} from '../../../src/shared/town-office-cellar';
import {ridgeCloudHandoff} from './town-d-r30-cloud-terrace';
import {middleStationWaitingPoints} from './north-ridge-middle-station';
import {r30DeepFrames,r30LayerWorld} from './town-c-r30-deep-layer-contract';
import {undergroundZodiacSites} from '../../../src/shared/underground-zodiac-sites';
import type {MountedStoneSite,MountedZodiacGeometry} from '../../../src/presence/mounted-zodiac-runtime';
import {createMountedCablePolicy,type MountedCablePolicy,type MountedLine,type MountedRepairRequest} from '../../../src/presence/mounted-cable-policy';
import type {PresenceStartOptions} from '../../../src/presence/start';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry';
import {isOrdinaryTownNight} from '../../../src/shared/town-night-window';
import {summitReleaseApproaches} from '../../../src/shared/za22-summit-presence-domain';
import {createTerrainGrid,worldBounds,layout,canEnter,isWater} from './terrain';
import {ar30SurfacePort} from './town-a-r30-surface-port';
import {assertAR30SurfaceLifecycle,assertAR30SurfaceAttachment} from './town-a-r30-unified-surface-host';
import {mountWestMountainGround,westMountainTrackProtection} from './town-night-a-summit-west-ground';
import {mountWestMountainFootway} from './town-night-a-summit-west-footway';
import {createMountedPresenceWestWalk} from './mounted-presence-west-walk';
import {createMountedPresenceUnderground} from './mounted-presence-underground';
import {createMountedPresenceSky,surveyMountedStarport} from './mounted-presence-sky';
import {createGoalBMountedAircraftWorld} from './goal-b-mounted-aircraft-world';
import {createGoalBSkyWingRuntime,type SkyWingHost} from './goal-b-sky-wing-runtime';
import {createGoalBMountedFlightRuntime} from './goal-b-mounted-flight-runtime';
import {createGoalBInventoryFlightHost} from './goal-b-flight-inventory-host';
import type {MountedFlightFactory} from '../../../src/presence/mounted-flight-port';
import {createA32FrontWalkAuthority} from './town-a32-front-walk-authority';
import {a31GateFoot,ordinaryStepPastA31Gate} from './town-a31-gate-handoff';
import {a31OutdoorMountainNorth} from './town-a31-outdoor-presence';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import {mountWestCraterRoad,craterWestSurvey} from './town-za22-crater-road';
import {createTownRailway} from './town-railway';
import {buildCraterRailExtension} from './town-crater-rail-extension';
import {mountProductionRidge} from './town-d-r30-production-ridge';
import {buildRailwayStation,buildCoasterStation} from './landmark-station';
import {extensionPlots,extensionRoadClearance} from './town-extension';
import {createTownD2R30ProductionHost} from './town-d2-r30-production-host';
import {createA32SouthSectorInstaller} from './town-a32-south-installer';
import {createWestSectorInstaller,createEastSectorInstaller} from './town-d2-r30-sector-installers';
import {retireA31LegacySectorOverlays} from './town-a31-summit-visual-ownership';
import {readA31FrontCable,readA31UpperCable} from './town-a31-cable-binding';
import {buildPineCamp} from './town-pine-camp';
import {pineCampfireId} from './town-campfires';
import {findForestChopSites,forestChopHits,forestChopRange,forestChopPropRadius,minimumRhythmMs,maximumRhythmMs} from './town-forest-campfire';
import {isLakeSkateIce} from './lake-skate-course';
import {addScenery} from './scenery';
import {addDistrictHousing} from './district-layout';
import {addStreetscape} from './streetscape';
import {addForestDensity,originalTavernForecourtReserve} from './forest-density';
import {mascotPatrolKeepClear} from './mascot-patrol-sites';
import {buildExtensionStreets} from './extension-streets';
import {extensionStreetClearance} from './town-extension';
import {buildShankouNodeScenery} from './town-shankou-node-scenery';
import {mountZa32StreetProps} from './town-za32-street-props';
import {mountTownFillNorth} from './town-fill-north';
import {mountTownFillEast} from './town-fill-east';
import {mountTownFillB3} from './town-fill-b3';
import {mountTownFillPinewood} from './town-fill-pinewood';
import {readWalkGeometry} from './landmark-kit';
import {buildIceCastle} from './landmark-ice-castle';
import {originalIceSlideWalkSurface} from './ice-slide-walk-surface';
import {icePalaceBuildingOrigin} from '../../../src/presence/ice-throne-site';
import {icePalaceRiteSites,icePalaceRiteReach,type IcePalaceRite} from '../../../src/shared/ice-palace-rites';
import {mountTownFillB1} from './town-fill-b1';
import {mountTownFillB6} from './town-fill-b6';
import {mountTownFillB3x} from './town-fill-b3x';
import {mountTownFillSouthGate} from './town-fill-south-gate';
import {mountTownFillRimeGrove} from './town-fill-rime-grove';
import {mountTownFillLakeEast} from './town-fill-lake-east';
import {mountTownFillReedMarsh} from './town-fill-reed-marsh';
import {mountTownFillPlumSlope} from './town-fill-plum-slope';
import {mountTownFillNorthWest} from './town-fill-north-west';
import {summitAssemblyAnchor as origin} from './main-summit-assembly';

type Context=Parameters<NonNullable<PresenceStartOptions['createCablePolicy']>>[0]&{candidateRearConnector?:boolean;candidateOriginalTour?:boolean;skyEastLink?:Parameters<typeof createMountedPresenceSky>[0]};
type Foot=Readonly<{east:number;north:number;height:number}>;
const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const local=(p:Foot)=>({...p,east:p.east-origin.east,north:p.north-origin.north});
const world=(p:Foot)=>({...p,east:p.east+origin.east,north:p.north+origin.north});
const finite=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
const near=(p:Foot,a:Readonly<{east:number;north:number}>,r=2.24)=>Math.hypot(p.east-a.east,p.north-a.north)<=r;
function disposeTree(root:Object3D){
 const gs=new Set<Mesh['geometry']>(),ms=new Set<Material>();
 root.traverse(o=>{const m=o as Mesh;if(m.isMesh){gs.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])ms.add(mat);}});
 gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());root.clear();
}
/** Explicit local candidate. Uses original mounted collision and service
 * builders, never a replay of fixture dock coordinates or a second reducer.
 * Front certification covers the rail/hall/ridge + actual surrounding
 * procedural scenery; unrelated remote landmarks are not generated. */
export async function createMountedPresenceCablePolicy(context:Context){
 const {authority,now,dawnEpoch,water,interlayer}=context,root=new Group(),landscape=new Group();root.add(landscape);
 const started=Date.now();
 const grid=createTerrainGrid(),westPort=ar30SurfacePort();
 if(process.env.PRESENCE_BOOT_TRACE==='1')console.info('mounted terrain',Date.now()-started);
 const west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:westPort.story});
 assertAR30SurfaceLifecycle(west,westPort);
 const rail=createTownRailway(grid,now),branch=buildCraterRailExtension(grid,west,rail.route.points);
 const westMountain=mountWestMountainGround(west.heightAt,{west:craterWestSurvey.west,east:0,south:west.terrainBoundary.renderNorth,north:worldBounds.depth},westMountainTrackProtection([branch.samples,branch.narrowSamples,branch.sidingSamples]));
 const westGroundAt=(e:number,n:number)=>westMountain.heightAt(e,n)??west.heightAt(e,n);
 const westFootway=mountWestMountainFootway(westGroundAt);
 root.add(westMountain.group,westFootway.group);
 const westAssembly=westPort.attach(west,branch);
 assertAR30SurfaceAttachment(west,branch);
 const westWalk=createMountedPresenceWestWalk({road:west,assembly:westAssembly,groups:[west.group,branch.group],groundAt:westGroundAt,readyAt:(e,n)=>west.terrainReadyAt(e,n)||westMountain.readyAt(e,n)});
 const hall=buildRailwayStation(),plot=extensionPlots.find(p=>p.id==='railway-station')!;
 hall.position.set(plot.origin[0],plot.origin[2],-plot.origin[1]);hall.name=plot.id;
 root.add(rail.group,branch.group,hall,west.group);
 const front=mountProductionRidge(root,grid,{loop:rail.route.points,branch:branch.samples,rearConnectorCandidate:context.candidateRearConnector===true});
 const rear=createTownD2R30ProductionHost({epochMs:Math.floor(now()),includeRopeway:false,deferDetails:true});
 const sky=createMountedPresenceSky(context.skyEastLink);
 let disposed=false,underground:ReturnType<typeof createMountedPresenceUnderground>;
 const dispose=()=>{if(disposed)return;disposed=true;sky.dispose();underground?.dispose();rear.dispose();front.dispose();westAssembly.dispose();westMountain.dispose();disposeTree(root);};
 const port=(line:1|2)=>({state:()=>authority.snapshot(line),now,daylight:()=>isOrdinaryTownNight(now(),dawnEpoch)===false,firstRun:{wokeAt:()=>authority.hello(line).wokeAt??undefined,openedAt:()=>authority.hello(line).openedAt??undefined,dawnEpoch:()=>dawnEpoch}});
 try{
  const [wakeEast,wakeNorth]=layout.plaza.spawn;
  const wakePoint={east:wakeEast!,north:wakeNorth!,height:grid.heightAt(wakeEast!,wakeNorth!)};
  if(water)underground=createMountedPresenceUnderground({road:west,water,wakePoint,firstShaft:context.firstShaft,returnShaft:context.returnShaft&&{store:context.returnShaft.store,supportsWest:westWalk.supports},inventory:context.undergroundInventory,forgePolicy:context.forgePolicy,...(interlayer?{interlayer:{...interlayer,now}}:{})});
  const pine=buildPineCamp(grid);landscape.add(pine.group);
  const scenery=addScenery(landscape,grid,pine.keepClear);
  const districts=addDistrictHousing(landscape,grid,scenery.placementBlocked,rail.keepClear);
  const streets=addStreetscape(landscape,grid,(e,n,r)=>districts.keepClear(e,n,r)||extensionRoadClearance(e,n,r)||pine.keepClear(e,n,r));
  const pinewood=mountTownFillPinewood(landscape,grid.heightAt);
  const bridgeWalk=createA32FrontWalkAuthority([pinewood.group],grid.heightAt,{minEast:220,maxEast:260,minNorth:465,maxNorth:475});
  const bridgeFloors=readWalkGeometry(pinewood.group).floors;
  for(const mount of [mountZa32StreetProps,mountTownFillNorth,mountTownFillEast,mountTownFillB3,mountTownFillB1,mountTownFillB6,mountTownFillB3x,mountTownFillSouthGate,mountTownFillRimeGrove,mountTownFillLakeEast,mountTownFillReedMarsh,mountTownFillPlumSlope,mountTownFillNorthWest])mount(landscape,grid.heightAt);
  const forest=addForestDensity(landscape,grid,(e,n,r)=>districts.keepClear(e,n,r)||streets.occupied(e,n,r)||pine.keepClear(e,n,r),(e,n,r)=>extensionRoadClearance(e,n,r)||rail.keepClear(e,n,r)||extensionStreetClearance(e,n,r)||mascotPatrolKeepClear(e,n,r)||originalTavernForecourtReserve(e,n));
  root.add(buildShankouNodeScenery(grid).group);
  const extra=buildExtensionStreets(grid,(e,n,r)=>rail.keepClear(e,n,r)||front.reserveRoad(e,n,r),districts.keepClear);
  root.add(extra.group);
  // The 4.0 front-ridge terrain/station and its static cable facilities are
  // real walk surfaces east of the old town rectangle. Include their groups so
  // server guest motion and the repair anchors share the client's S.
  const walkGroups=[front.model.group,front.facilities?.group,rail.group,branch.group,hall,extra.group,pine.group]
    .filter((group): group is Group=>!!group);
  const frontPrepared=await front.preparePublicFrontCable(port(1),walkGroups,{yieldTask:async()=>{}});
  if(process.env.PRESENCE_BOOT_TRACE==='1')console.info('mounted front',Date.now()-started);
  const frontWalk=createA32FrontWalkAuthority(walkGroups,grid.heightAt);
  const coaster=context.candidateOriginalTour?buildCoasterStation():undefined;
  if(coaster){const p=extensionPlots.find(p=>p.id==='coaster-station')!;coaster.position.set(p.origin[0],p.origin[2],-p.origin[1]);root.add(coaster);}
  const railWalk=coaster?createA32FrontWalkAuthority([rail.group,coaster],grid.heightAt,{minEast:0,maxEast:640,minNorth:0,maxNorth:540}):undefined;
  // The original front index only covers N290–680; the pine camp is at
  // N225. Register its already-rendered floor/solid boxes, not flat terrain.
  const pineWalk=createA32FrontWalkAuthority([pine.group],grid.heightAt,{minEast:395,maxEast:440,minNorth:150,maxNorth:325});
  for(const detail of rear.pendingDetails())rear.mountDetails(detail);
  rear.install('A',createA32SouthSectorInstaller());rear.install('B',createWestSectorInstaller());rear.install('C2',createEastSectorInstaller());retireA31LegacySectorOverlays(rear.group);
  let rearFailure:string|undefined;
  try{await rear.preparePublicCable(port(2),{yieldTask:async()=>{}});}catch(e){rearFailure=String(e);}
  const bindings=readA31FrontCable(front),upper=readA31UpperCable(rear);
  const f=bindings.front?.ready?bindings.front:undefined;
  const frontSupport=(p:Foot)=>!!f&&!!bindings.frontRepair&&bindings.frontRepair.clear(p);
  const rearSupport=(p:Foot)=>{const q=local(p),h=rear.supportNearFeet(q.east,q.north,q.height,.27);return h!==undefined&&Math.abs(h-q.height)<=.08&&!rear.blocked(q.east,q.north,q.height,.27,1.8);};
  const seam=front.certifyPublicSeam((e,n)=>{const p={east:e,north:n,height:347};return rearSupport(p)?347:undefined;});
  const lines:Partial<Record<1|2,MountedLine>>={};
  const nearCableStops=(p:Foot,stops:readonly Foot[])=>stops.some(s=>Math.abs(p.height-s.height)<=2&&Math.abs(p.east-s.east)<=7&&Math.abs(p.north-s.north)<=7);
  const frontStops=f?.service.survey.towers.filter(t=>t.station)??[],upperStops=upper?.docks.map(d=>world(d.board))??[];
  if(f)lines[1]={nearDock:p=>nearCableStops(p,frontStops),domain:'town',certified:()=>!disposed&&front.transportReady&&f.service.physical,epoch:()=>authority.hello(1).wokeAt??undefined,board:(p,c)=>!!f.service.board(p,c),pose:c=>f.service.ridePose({cabin:c})?.feet,exit:c=>f.service.exit({cabin:c}),supported:frontSupport};
  if(upper)lines[2]={nearDock:p=>nearCableStops(p,upperStops),domain:'summit',certified:()=>!disposed&&rear.cableState().boardable&&upper.service.physical,epoch:()=>authority.hello(2).wokeAt??undefined,board:(p,c)=>!!upper.service.board(local(p),c),pose:c=>{const p=upper.service.ridePose({cabinIndex:c});return p&&{...world(p.feet),carView:{heading:p.heading,doorOpen:p.canBoardOrExit}};},exit:c=>{const p=upper.service.exit({cabinIndex:c});return p&&world(p);},supported:rearSupport};
  const policy=createMountedCablePolicy(lines);
  // This candidate certifies outdoor pedestrian motion only. Interiors,
  // sled/train/race movement and other gameplay owners must supply their
  // own authoritative motion port instead of weakening these checks.
  // The ice palace is already a formal landmark. Reuse its exact
  // floor and collider boxes, not the old plot-wide exclusion.
  const palace=buildIceCastle(),[iceE,iceN,iceY]=icePalaceBuildingOrigin;
  palace.position.set(iceE,iceY,-iceN);root.add(palace);
  const palaceWalk=readWalkGeometry(palace);
  const palaceClosedDoors=context.nativeIcePuzzleCandidate?[]:Object.values(icePalaceDoorBounds).map(b=>offsetBox(b,palace.position));
  const slideSupport=originalIceSlideWalkSurface(palaceWalk.ramps,icePalaceBuildingOrigin);
  const palacePlot=extensionPlots.find(p=>p.id==='ice-castle');
  const officePlot=layout.plots.find(p=>p.id==='town-office')!;
  const office=buildTownOfficeLandmark(officePlot),[officeE,officeN,officeY]=officePlot.origin;
  office.position.set(officeE,officeY,-officeN);root.add(office);
  const officeWalk=readWalkGeometry(office);
  const originalTownWalk=mountOriginalTownWalk(root,grid.heightAt);
  if(process.env.PRESENCE_BOOT_TRACE==='1')console.info('mounted original town geometry',Date.now()-started);
  const island=createMirrorLakeSculptureIsland((e,n)=>isMirrorLakeIce(e,n)?grid.heightAt(e,n):undefined);
  if(island)root.add(island.group);
  const islandWalk=island?readWalkGeometry(island.group):undefined;
  function islandSupport(p:Foot,tolerance:number){
   if(!islandWalk||!finite(p))return false;
   const overlap=(b:{min:number[];max:number[]})=>Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27;
   const h=Math.max(grid.heightAt(p.east,p.north),...islandWalk.floors.filter(overlap).map(b=>b.max[1]!));
   return Math.abs(h-p.height)<=tolerance&&!islandWalk.colliders.some(b=>overlap(b)&&h+.025<b.max[1]!&&h+1.775>b.min[1]!);
  }
  function palaceSupport(p:Foot,tolerance=.10){
   if(!finite(p))return false;
   const over=(b:{min:number[];max:number[]})=>p.east>=b.min[0]!-1e-7&&p.east<=b.max[0]!+1e-7&&-p.north>=b.min[2]!-1e-7&&-p.north<=b.max[2]!+1e-7;
   const rim=(b:{min:number[];max:number[]})=>Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27;
   const floor=palaceWalk.floors.some(b=>(over(b)||context.nativeIcePuzzleCandidate&&rim(b))&&Math.abs(p.height-b.max[1]!)<=tolerance)||slideSupport(p,tolerance);
   if(!floor)return false;
   return !palaceWalk.colliders.concat(palaceClosedDoors).some(b=>p.height+.025<b.max[1]!&&p.height+1.8-.025>b.min[1]!&&Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27);
  }
  // The original south-gate and station paths traverse the small gap
  // between the two real palace floor owners. The old plot-wide exclusion
  // sealed that authored path. Admit only source-trail terrain feet, still
  // checking actual original wall/door geometry (no general plot opening).
  function palaceTrailSupport(p:Foot,tolerance:number){
   if(!context.nativeIcePuzzleCandidate||!finite(p)||isWater(p.east,p.north)||railWalk?.blocked(p.east,p.north,p.height))return false;
   const near=(path:readonly (readonly number[])[],radius:number)=>path.slice(1).some((b,i)=>{
    const a=path[i]!,dx=b[0]!-a[0]!,dn=b[1]!-a[1]!,length=dx*dx+dn*dn;
    const t=length?Math.max(0,Math.min(1,((p.east-a[0]!)*dx+(p.north-a[1]!)*dn)/length)):0;
    return Math.hypot(p.east-a[0]!-t*dx,p.north-a[1]!-t*dn)<=radius;
   });
   if(!near(icePalaceForecourt.stationTrail,icePalaceForecourt.stationTrailWidth/2-.27)&&!near(icePalaceForecourt.southGateTrail,.75))return false;
   const overlap=(b:{min:number[];max:number[]})=>Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27;
   const ground=grid.heightAt(p.east,p.north),rimFloor=palaceWalk.floors.some(b=>overlap(b)&&Math.abs(b.max[1]!-p.height)<=tolerance&&Math.abs(b.max[1]!-ground)<=.22);
   if(Math.abs(ground-p.height)>tolerance&&!rimFloor)return false;
   if(palaceWalk.floors.some(b=>p.east>=b.min[0]!&&p.east<=b.max[0]!&&-p.north>=b.min[2]!&&-p.north<=b.max[2]!&&b.max[1]!>p.height+.10&&b.min[1]!<p.height+.025))return false;
   return !palaceWalk.colliders.concat(palaceClosedDoors).some(b=>overlap(b)&&p.height+.025<b.max[1]!&&p.height+1.775>b.min[1]!);
  }
  function supportsIceRite(rite:IcePalaceRite,p:Foot){
   const [e,y,z]=icePalaceRiteSites[rite].stand;
   return Math.hypot(p.east-iceE-e,p.north-iceN+z)<=icePalaceRiteReach&&Math.abs(p.height-iceY-y)<=.10&&palaceSupport(p);
  }
  // The original office is now genuinely multi-level. Evaluate the actual
  // mounted floor at its real top, including stair treads, rather than the
  // old flat plot or a client-provided height. Include slabs in body tests.
  function officeSupport(p:Foot,tolerance=.10){
   if(!finite(p))return false;
   const overlap=(b:{min:number[];max:number[]})=>Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27;
   const floors=officeWalk.floors.filter(b=>overlap(b)&&Math.abs(b.max[1]!-p.height)<=tolerance);
   return floors.some(f=>!officeWalk.colliders.concat(officeWalk.floors).some(b=>overlap(b)&&f.max[1]!+.025<b.max[1]!&&f.max[1]!+1.8-.025>b.min[1]!));
  }
  let pineChopSolid:Foot|undefined;
  function outdoorSupport(p:Foot,tolerance=.10,originalLandmarks=true){
   if(pineChopSolid&&Math.abs(p.height-pineChopSolid.height)<.9&&Math.hypot(p.east-pineChopSolid.east,p.north-pineChopSolid.north)<forestChopPropRadius)return false;
   if(island&&isMirrorLakeIce(p.east,p.north)&&Math.hypot(p.east-50,p.north-207)<10)return islandSupport(p,tolerance);
   if(palaceSupport(p,tolerance)||officeSupport(p,tolerance)||palaceTrailSupport(p,tolerance))return true;
   if(Math.abs(p.east-officeE)<officePlot.footprint[0]/2+.27&&Math.abs(p.north-officeN)<officePlot.footprint[1]/2+.27)return false;
   // Never allow the fallback terrain to bypass the castle's actual walls.
   if(palacePlot&&Math.abs(p.east-iceE)<palacePlot.footprint[0]/2+.27&&Math.abs(p.north-iceN)<palacePlot.footprint[1]/2+.27)return false;
   const deck=finite(p)?bridgeFloors.find(b=>p.east>=b.min[0]!&&p.east<=b.max[0]!&&-p.north>=b.min[2]!&&-p.north<=b.max[2]!):undefined;
   const bridge=!!deck&&Math.abs(p.height-deck.max[1]!)<=tolerance;
   // The 4.0 front-ridge extends east of the legacy 448 m town layout. A foot
   // that the certified front facility/front walk actually supports is valid
   // even where the old `canEnter` rectangle ends; water is still refused.
   const frontSurface=p.east>=0?bindings.frontRepair?.surfaceAt(p.east,p.north)??frontWalk.supportAt(p.east,p.north):undefined;
   const frontOwned=frontSurface!==undefined&&Number.isFinite(frontSurface)&&!isWater(p.east,p.north);
   const railHeight=railWalk?.supportNear(p.east,p.north,p.height,tolerance);
   if(railWalk?.blocked(p.east,p.north,p.height))return false;
   if(!finite(p)||p.east<0||!(railHeight!==undefined||bridge||canEnter(p.east,p.north)||frontOwned||(p.east<1&&p.north>=1&&p.north<=worldBounds.depth-1&&!isWater(p.east,p.north))))return false;
   if(bridge&&bridgeWalk.blocked(p.east,p.north,p.height))return false;
   const pineRegion=p.east>=395&&p.east<=440&&p.north>=150&&p.north<=325;
   if(pineRegion&&pineWalk.blocked(p.east,p.north,p.height))return false;
   const base=railHeight??(bridge?deck!.max[1]:pineRegion?pine.fireGroundAt(p.east,p.north)??pineWalk.supportAt(p.east,p.north):bindings.frontRepair?.surfaceAt(p.east,p.north)??frontWalk.supportAt(p.east,p.north));
   if(base===undefined)return false;
   const h=originalLandmarks?originalTownWalk.supportAt(p.east,p.north,p.height,tolerance,base):base;
   if(Math.abs(h-p.height)>tolerance||(originalLandmarks&&originalTownWalk.blocked(p.east,p.north,h)))return false;
   if(!originalLandmarks&&layout.plots.some(plot=>Math.abs(p.east-plot.origin[0])<plot.footprint[0]/2+.27&&Math.abs(p.north-plot.origin[1])<plot.footprint[1]/2+.27))return false;
   return !scenery.blocked(p.east,p.north)&&!scenery.plazaCoverBlocks(p.east,p.north,.27)&&!districts.blocked(p.east,p.north)&&!streets.blocked(p.east,p.north)&&!forest.blocked(p.east,p.north)&&!frontWalk.blocked(p.east,p.north,p.height)&&!front.blocked(p.east,p.north,p.height);
  }
  function supportsStep(domainId:string,from:Foot,to:Foot,elapsedSeconds?:number,originalLandmarks=true){
   if(!finite(from)||!finite(to)||ordinaryStepPastA31Gate(domainId,from,to))return false;
   if(domainId==='west')return westWalk.supportsStep(from,to);
   if(domainId.startsWith('underground/'))return underground?.supportsStep(domainId,from,to,elapsedSeconds)===true;
   if(domainId==='sky')return sky.supportsStep(from,to);
   const distance=Math.hypot(to.east-from.east,to.north-from.north);
   if(distance>10||Math.abs(to.height-from.height)>10)return false;
   const frontDomain=domainId==='town'||domainId==='mountain';
   if(!frontDomain&&domainId!=='summit')return false;
   const checks=Math.max(1,Math.ceil(distance/.20));
   let last=from;
   for(let i=1;i<=checks;i++){
    const t=i/checks,p={east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:from.height+(to.height-from.height)*t};
    if(frontDomain){
     if(!outdoorSupport(p,i===checks?.10:.30,originalLandmarks)||!front.allowsUphill(last,p))return false;
    }else{
     const q=local(p),h=rear.supportNearFeet(q.east,q.north,q.height,.27);
     if(h===undefined||Math.abs(h-q.height)>(i===checks?.10:.30)||rear.blocked(q.east,q.north,q.height,.27,1.8))return false;
    }
    if(Math.abs(p.height-last.height)>.43+.001)return false;
    last=p;
   }
   return true;
  }
  const walkingTransfer:WorldTransferPolicy={
   accepts:(s,t)=>(s==='town'&&t==='west')||(s==='west'&&t==='town')||(s==='town'&&t==='mountain')||(s==='mountain'&&t==='town')||(s==='mountain'&&t==='summit')||(s==='summit'&&t==='mountain'),
   resolve(r){
    const p=r.acceptedPose;
    if(r.sourceDomain==='west'||r.targetDomain==='west'){
     // The only shared wire foot is E0. Do not widen to a teleport strip.
     const valid=p.east===0&&outdoorSupport(p)&&westWalk.supports(p);
     return valid?{kind:'accepted',targetDomain:r.targetDomain,landing:{...p}}:{kind:'rejected',reason:'not-at-supported-west-seam'};
    }
    const crossingSummit=r.sourceDomain==='summit'||r.targetDomain==='summit';
    const valid=crossingSummit?seam&&a31GateFoot(p)&&outdoorSupport(p)&&rearSupport(p):Math.abs(p.north-a31OutdoorMountainNorth)<=.04&&outdoorSupport(p);
    return valid?{kind:'accepted',targetDomain:r.targetDomain,landing:{...p}}:{kind:'rejected',reason:'not-at-supported-seam'};
   }
  };
  const [spawnEast,spawnNorth]=layout.plaza.spawn;
  const spawn={east:spawnEast!,north:spawnNorth!,height:grid.heightAt(spawnEast!,spawnNorth!),yaw:0};
  if(!outdoorSupport(spawn))throw Error('Canonical plaza spawn failed server support.');
  function supportsAirStepLegacy(domainId:string,from:Foot,to:Foot,ground:Foot){
   // Ordinary outdoor jump on an actual supported horizontal route. Do
   // not use an air sample to cross a locked seam, building or fence.
   if(domainId!=='town'&&domainId!=='mountain')return false;
   if(!finite(from)||!finite(to)||!finite(ground))return false;
   const count=Math.max(1,Math.ceil(Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height)/.10));
   for(let i=0;i<=count;i++){
    const t=i/count,p={east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:from.height+(to.height-from.height)*t};
    const foot={...p,height:ground.height};
    if(!outdoorSupport(foot,.10)||originalTownWalk.blocked(p.east,p.north,p.height)||frontWalk.blocked(p.east,p.north,p.height)||front.blocked(p.east,p.north,p.height)||
      (p.east>=395&&p.east<=440&&p.north>=150&&p.north<=325&&pineWalk.blocked(p.east,p.north,p.height)))return false;
    if(p.height<ground.height-.03||p.height>ground.height+1.36)return false;
   }
   return true;
  }
  type AirPoint=Pick<Foot,'east'|'north'|'height'>;
  function airClear(p:AirPoint){
   return !originalTownWalk.blocked(p.east,p.north,p.height)&&!frontWalk.blocked(p.east,p.north,p.height)&&
     !front.blocked(p.east,p.north,p.height)&&
     (!(p.east>=395&&p.east<=440&&p.north>=150&&p.north<=325)||!pineWalk.blocked(p.east,p.north,p.height));
  }
  function supportsContinuousFrontSlopeAir(domainId:string,from:Foot,to:Foot,ground:Foot){
   // Conservative fallback for certified outdoor terrain only. The same
   // walking support still certifies each actual surveyed surface sample.
   const sample=(east:number,north:number):AirPoint|undefined=>{
    if(east<1||Math.abs(north-a31OutdoorMountainNorth)<=.04||
       (domainId==='town'?north>=a31OutdoorMountainNorth:north<a31OutdoorMountainNorth)||
       (island&&isMirrorLakeIce(east,north)&&Math.hypot(east-50,north-207)<10)||
       (east>=395&&east<=440&&north>=150&&north<=325)||
       bridgeFloors.some(b=>east>=b.min[0]!-.27&&east<=b.max[0]!+.27&&-north>=b.min[2]!-.27&&-north<=b.max[2]!+.27)||
       [...layout.plots,...extensionPlots].some(p=>Math.abs(east-p.origin[0]!)<p.footprint[0]!/2+.27&&
         Math.abs(north-p.origin[1]!)<p.footprint[1]!/2+.27))return;
    const height=bindings.frontRepair?.surfaceAt(east,north)??frontWalk.supportAt(east,north);
    if(height===undefined||!Number.isFinite(height))return;
    const foot={east,north,height};
    if(outdoorSupport(foot,.025,false))return foot;
   };
   const planar=(a:AirPoint,b:AirPoint)=>Math.hypot(b.east-a.east,b.north-a.north);
   if(planar(from,ground)>15||planar(to,ground)>15)return false;
   let support=sample(ground.east,ground.north);
   if(!support||Math.abs(support.height-ground.height)>.025)return false;
   const sweep=(a:AirPoint,b:AirPoint,airborne:boolean)=>{
    const n=Math.max(1,Math.ceil((airborne?Math.hypot(planar(a,b),b.height-a.height):planar(a,b))/.10));
    for(let i=1;i<=n;i++){
     const t=i/n,p={east:a.east+(b.east-a.east)*t,north:a.north+(b.north-a.north)*t,
       height:a.height+(b.height-a.height)*t};
     const next=sample(p.east,p.north),prev=support;
     if(!prev||!next||Math.abs(next.height-prev.height)>.55*planar(prev,next)+1e-6||!front.allowsUphill(prev,next))return false;
     if(airborne&&(!airClear(p)||p.height<next.height-.03||p.height<ground.height-.03||p.height>ground.height+1.36))return false;
     support=next;
    }
    return true;
   };
   // Keep continuity anchored at the last authoritative grounded sample;
   // it must not reset at the start of every network packet.
   return sweep(ground,from,false)&&airClear(from)&&from.height>=support!.height-.03&&
     from.height>=ground.height-.03&&from.height<=ground.height+1.36&&sweep(from,to,true);
  }
  function supportsAirStepCandidate(domainId:string,from:Foot,to:Foot,ground:Foot){
   if(domainId!=='town'&&domainId!=='mountain')return false;
   if(!finite(from)||!finite(to)||!finite(ground))return false;
   const count=Math.max(1,Math.ceil(Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height)/.10));
   for(let i=0;i<=count;i++){
    const t=i/count,p={east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:from.height+(to.height-from.height)*t};
    const foot={...p,height:ground.height};
    if(!airClear(p)||p.height<ground.height-.03||p.height>ground.height+1.36)return false;
    if(!outdoorSupport(foot,.10))return supportsContinuousFrontSlopeAir(domainId,from,to,ground);
   }
   return true;
  }
  const supportOrdinaryAir=process.env.PRESENCE_TRIAL_CERTIFIED_SLOPE_AIR==='on'?supportsAirStepCandidate:supportsAirStepLegacy;
  const supportsAirStep=(domainId:string,from:Foot,to:Foot,ground:Foot)=>
   !ordinaryStepPastA31Gate(domainId,{...from,height:ground.height},{...to,height:ground.height})&&supportOrdinaryAir(domainId,from,to,ground);
  const mountedGuestMotion={initialFoot:spawn,supportsStep,supportsAirStep};
  const supportsZodiac=(p:import('../../../src/shared/zodiac-star-stones').StarStoneLocation)=>supportsStep(p.layer,p,p,0,false);
  const ring={layer:'town',east:officeE+5.9,north:officeN-2,height:officeY+.33};
  const sites:MountedStoneSite[]=[];
  function addStone(id:MountedStoneSite['id'],layer:string,base:Foot,stand:Foot,verb:string,steps=0,nightOnly=false){
   const p={...stand,layer};if(!supportsZodiac(p))return;
   sites.push({id,origin:{...base,layer},stand:p,verb,steps,nightOnly});
  }
  if(island){
   const stand={...mirrorTigerStand,layer:'town'},center={east:mirrorTigerCircle.east,north:mirrorTigerCircle.north,height:mirrorTigerCircle.height,layer:'town'};
   const loop=Array.from({length:96},(_,i)=>({...center,east:center.east+mirrorTigerCircle.radius*Math.sin(i*Math.PI/48),north:center.north-mirrorTigerCircle.radius*Math.cos(i*Math.PI/48)}));
   if(loop.every((p,i)=>supportsZodiac(p)&&supportsStep('town',p,loop[(i+1)%loop.length]!))&&supportsZodiac(stand))
    sites.push({id:'tiger',origin:{...stand,north:stand.north+1.20},stand,verb:'沿冰雕环道绕行三匝',steps:3,reach:.65,preparation:{kind:'orbit',center,minRadius:mirrorTigerCircle.minRadius,maxRadius:mirrorTigerCircle.maxRadius}});
  }
  const mouseGuide={...cellarToWorld(cellar.guide),layer:'town'},mouseStand={...cellarToWorld(cellar.stand),layer:'town'};
  if(office.userData.cellar&&supportsZodiac(mouseGuide)&&supportsZodiac(mouseStand))
   sites.push({id:'mouse',origin:{...cellarToWorld(cellar.stone),layer:'town'},stand:mouseStand,verb:'何守仁 · 问地窖旧登记簿',steps:1,reach:.65,preparation:{kind:'guide',entry:mouseGuide,
    stay:p=>p.layer==='town'&&p.east>=officeE-9.7&&p.east<=officeE+9.7&&p.north>=officeN-7.7&&p.north<=officeN+7.7&&p.height>=officeY-3.1&&p.height<=officeY+.5}});
  const snake=west.winch?.survey.snakeStoneReservation;
  if(snake){
   const stand=[...Array.from({length:16},(_,i)=>{const t=i*Math.PI/8,east=snake.east+Math.cos(t)*1.3,north=snake.north+Math.sin(t)*1.3;return {east,north,height:westGroundAt(east,north)};}),snake].find(p=>p.height!==undefined&&westWalk.supports(p as Foot));
   if(stand)addStone('snake','west',snake,stand as Foot,'夜间取蛇石',0,true);
  }
  const horse=underground?.survey.horseSeat;
  if(horse)addStone('horse',horse.domainId,horse.base,horse.stand,'向先民献灯',1);
  for(const [id,frame,layer,verb] of [['rooster',r30DeepFrames.minus165,'underground/warrior-city','饮秦暖的汤']] as const){
   const site=undergroundZodiacSites[id],level=0;
   const base=r30LayerWorld(frame,{...site.base,height:level});
   const stand=r30LayerWorld(frame,{...site.stand,height:level});
   addStone(id,layer,base,stand,verb,1);
  }
  // Actual terrace visitor datum and middle waiting platform, not a
  // different mountain's guessed height. Keep the pickup off the runway.
  const dragonStand=ridgeCloudHandoff.assemblyVisitor;
  addStone('dragon','mountain',{...dragonStand,east:dragonStand.east+.65},dragonStand,'星港迎风面取龙石');
  const rabbitStand=middleStationWaitingPoints.up;
  addStone('rabbit',rabbitStand.north>=a31OutdoorMountainNorth?'mountain':'town',{...rabbitStand,east:rabbitStand.east+.65},rabbitStand,'拂去观景坪积雪',1);
  const dog=underground?.survey.dogSeat;
  if(dog&&supportsZodiac({...dog.stand,layer:dog.domainId}))
   sites.push({id:'dog',origin:{...dog.base,layer:dog.domainId},stand:{...dog.stand,layer:dog.domainId},verb:'俯身向守库者致意',steps:1,reach:.55});
  const monkey=underground?.survey.monkeySeat;
  if(monkey&&underground?.crystal&&supportsZodiac({...monkey.stand,layer:monkey.domainId}))
   sites.push({id:'monkey',origin:{...monkey.base,layer:monkey.domainId},stand:{...monkey.stand,layer:monkey.domainId},verb:'晶簇共鸣中取猴石',steps:0,reach:.35,authoredArt:true});
  // The same survey used by the actual forest-chop activity, not an unrelated
  // mountain guard or personal zodiac token. Only expose the approved pine-camp
  // chop point if the mounted walking geometry certifies it.
  function chopGround(east:number,north:number,fixed?:number){
   if(isWater(east,north)||isLakeSkateIce(east,north))return;
   const height=fixed??pine.fireGroundAt(east,north)??grid.heightAt(east,north);
   return outdoorSupport({east,north,height})?height:undefined;
  }
  const [fireE,fireN]=pine.sites.fire;
  const fireGround=pine.fireGroundAt(fireE,fireN);
  // The original approved fixed chop offsets depend on the fire datum,
  // not on every optional seat/wood-pile reservation being available.
  const chop=fireGround===undefined?undefined:findForestChopSites([{id:pineCampfireId,x:fireE,n:fireN,ground:fireGround,label:'松林火塘',style:'stone',seats:[]}],chopGround).find(s=>s.id===pineCampfireId);
  if(chop){
   const stand={layer:'town',east:chop.x,north:chop.n,height:chop.ground};
   const base={layer:'town',east:chop.props.x,north:chop.props.n,height:chop.props.ground};
   if(supportsZodiac(stand)){
    pineChopSolid=base;
    sites.push({id:'ox',origin:base,stand,verb:'按节奏劈柴',steps:forestChopHits,reach:forestChopRange,preparation:{kind:'chop',minGapMs:minimumRhythmMs,maxGapMs:maximumRhythmMs}});
   }
  }
  const hut=rear.group.getObjectByName('main-summit-hut-and-registration'),furnishings=rear.group.getObjectByName('main-summit-hut-furnishings');
  if(hut&&furnishings?.getObjectByName('stove-firebox')&&furnishings.getObjectByName('hut-bed-frame')){
   const toSite=(east:number,north:number)=>({layer:'summit',...world({east,north,height:800})});
   const bed=toSite(58.15,1009.4),stand=toSite(57.53,1015.55),base=toSite(57.53,1016.42);
   if(supportsZodiac(bed)&&supportsZodiac(stand))
    sites.push({id:'pig',origin:base,stand,verb:'在绝顶小屋休息至天亮',steps:1,reach:.65,preparation:{kind:'overnight',bed,
     nightAt:time=>isOrdinaryTownNight(time,dawnEpoch)===true,stay:p=>p.layer==='summit'&&Math.abs(p.height-800)<.10&&p.east>=origin.east+56.55&&p.east<=origin.east+68.45&&p.north>=origin.north+1007.55&&p.north<=origin.north+1018.45}});
  }
  const xiaoweiRoute=surveyXiaoweiStoryRoute(ring,{...spawn,layer:'town'},(east,north)=>{
   const hs=[officeY+.36,...officeWalk.floors.filter(b=>b.max[1]!>=officeY&&b.max[1]!<=officeY+.5&&east>=b.min[0]!-.27&&east<=b.max[0]!+.27&&-north>=b.min[2]!-.27&&-north<=b.max[2]!+.27).map(b=>b.max[1]!),grid.heightAt(east,north)];
   return hs.find(height=>supportsZodiac({layer:'town',east,north,height}));
  },supportsZodiac,(from,to)=>supportsStep('town',from,to,undefined,false));
  if(process.env.PRESENCE_BOOT_TRACE==='1')console.info('mounted zodiac survey',Date.now()-started);
  const zodiacGeometry:MountedZodiacGeometry|undefined=supportsZodiac(ring)?{sites,ring,supports:supportsZodiac,approach:(from,to)=>from.layer===to.layer&&supportsStep(from.layer,from,to),
   story:xiaoweiRoute?{route:xiaoweiRoute,nightAt:time=>isOrdinaryTownNight(time,dawnEpoch)===true}:undefined,
   available:id=>id==='monkey'?underground?.monkeyAvailable()===true:true,
   canAcquire:(id,c)=>id==='monkey'?underground?.canAcquireMonkey(c)===true:id==='dog'?underground?.canAcquireDog(c)===true:true}:undefined;
  const inventory=context.undergroundInventory;
  const rearHeight=(e:number,n:number)=>{const q=local({east:e,north:n,height:0});return rear.supportNearFeet(q.east,q.north,800,.27);};
  const flightGround=(e:number,n:number)=>rearHeight(e,n)??(e<0?(west.terrainReadyAt(e,n)||westMountain.readyAt(e,n)?westGroundAt(e,n):undefined):grid.terrainReadyAt(e,n)?grid.heightAt(e,n):undefined);
  const aircraft=inventory?createGoalBMountedAircraftWorld(front,sky,{
    groundAt:flightGround,
    blocked(e,n,h,r){
      const q=local({east:e,north:n,height:h});
      if(rear.blocked(q.east,q.north,q.height,r,1.8))return true;
      const base=flightGround(e,n);
      if(base===undefined||h>base+30)return false;
      if(e<0)return h<=base+1.8&&!westWalk.supports({east:e,north:n,height:base});
      return layout.plots.some(p=>Math.abs(e-p.origin[0])<p.footprint[0]/2+r&&Math.abs(n-p.origin[1])<p.footprint[1]/2+r)||
        scenery.blocked(e,n)||districts.blocked(e,n)||streets.blocked(e,n)||forest.blocked(e,n)||frontWalk.blocked(e,n,h,r);
    },
    waterAt:(e,n)=>e>=0&&grid.terrainReadyAt(e,n)&&isWater(e,n),
  }):undefined;
  const createFlightRuntime:MountedFlightFactory|undefined=inventory&&aircraft?.certificate.ok&&aircraft.assemblySupported?
    (tx,fuelSeconds)=>createGoalBMountedFlightRuntime(aircraft,createGoalBInventoryFlightHost({...inventory,fuelSeconds},tx)):undefined;
  const createSkyWingRuntime=aircraft?.certificate.ok&&sky.wingDeparture()?(host:SkyWingHost)=>createGoalBSkyWingRuntime({
    sky,air:aircraft.world,landing(p){
     const f=aircraft.world.surfaceAt(p.east,p.north,0,p.height+.03);
     if(!f||f.kind==='water'||Math.abs(p.height-f.height)>.03)return;
     for(const domainId of ['town','mountain','west','summit'] as const){
      const foot={...p,yaw:0};if(supportsStep(domainId,foot,foot,0))return {domainId,foot:{east:p.east,north:p.north,height:p.height}};
     }
    }
   },host):undefined;
  const pryAt=new Map<string,number>();
  function authorizeMountedCableRepair(r:MountedRepairRequest){
   const line=lines[r.line],registration=domains.get(r.domainId);
   const p=registration&&presenceLocalFootToWorld(registration,r.acceptedFoot);
   if(!line||!registration||!p||!finite(p)||line.domain!==r.domainId||!line.certified()||!line.supported(p))return false;
   // No client impact is sufficient to wake line 1. Line 2 uses the
   // original physical release approaches, after the actual common gate.
   if(r.event.kind==='wake')return r.line===2&&seam&&r.event.impact==='night-window'&&summitReleaseApproaches.some(a=>near(p,a,1.35)&&Math.abs(p.height-a.height)<=.43);
   const state=authority.snapshot(r.line);if(state.stage!=='one-station')return false;
   const anchors=r.line===1?bindings.frontRepair?.anchors:upper?.workshop.repairAnchors;
   const q=r.line===1?p:local(p);
   if(!anchors||!near(q,r.event.kind==='strike-rust'||r.event.kind==='pull-brake'?anchors.brake:r.event.kind==='take-weight'?anchors.weightTower:r.event.kind==='hang-weight'?anchors.weightFrame:anchors.cableWheel))return false;
   if(r.line===2&&!upper?.workshop.repairFootClear(q))return false;
   if(r.event.kind==='pry-cable'){
    const key=r.principalId+':'+r.line,last=pryAt.get(key)??-Infinity;
    if(r.event.effort<=0||r.event.effort>.125000001||r.now-last<240)return false;
    pryAt.set(key,r.now);
   }
   return true;
  }
  return {...policy,...(westAssembly.workshopSites?.length===5?{craterWorkshop:{sites:westAssembly.workshopSites,supports:(p:Foot)=>!disposed&&!!west.group.getObjectByName('b-r30-crater-workstations')&&westWalk.supports(p)}}:{}),frontReleaseReady:lines[1]?.certified()===true,authorizeMountedCableRepair,mountedGuestMotion,createFlightRuntime,createSkyWingRuntime,zodiacGeometry,supportsIceRite,supportsSummitWingClaim:(p:Foot)=>!disposed&&!!rear.group.getObjectByName('main-summit-wing-rack')&&rearSupport(p),worldTransferPolicies:[walkingTransfer,...(underground?[underground.transfer]:[]),...(underground?.transport?[underground.transport.transfer]:[]),...(underground?.crystal?[underground.crystal.transfer]:[])],undergroundRuntime:underground?.runtime,firstShaftPolicy:underground?.firstShaftPolicy,returnShaftPolicy:underground?.returnShaftPolicy,undergroundGameplayRuntime:underground?.gameplay?.runtime,undergroundForgeRuntime:underground?.forge,undergroundVaultRuntime:underground?.vault,undergroundCombatRuntime:underground?.guardian?.runtime,undergroundMineCombatRuntime:underground?.mineCombat?.runtime,undergroundCrystalRuntime:underground?.crystal?.runtime,undergroundPumpRuntime:underground?.pumpFerry?.runtime,dispose,
   certification:{front:!!f,frontPrepared,frontReason:front.frontCablePrepareResult,
     frontTransportReady:front.transportReady,frontPhysical:f?.service.physical===true,
     frontReleaseReady:lines[1]?.certified()===true,rear:!!upper,rearFailure,seam},
   skyDreamVisit:sky.dreamVisitFor,
   skyDreamGeometry:{activate:()=>sky.dreamActive()||sky.setDreamActive(true),local:sky.dialogueLocalFoot},
   lines,front,rear,westWalk,underground,sky,aircraft,starport:surveyMountedStarport(front)} satisfies MountedCablePolicy&Record<string,unknown>;
 }catch(e){dispose();throw e;}
}
