import {readD19LandingSource,type D19LandingSource} from '../../shared/world-v4/space/d19-landing-source';
import {readVerifiedD19Threshold} from '../../shared/world-v4/space/d19-threshold-source';
import {attachD19Threshold,attachD19BerthSupport,readD19BerthRoute} from '../../shared/world-v4/space/d09-expedition-support';
import {isolatedNativeApertureGrant,selectScopedNativeAperture,mountScopedNativeAperture} from './world/scoped-native-aperture-selection';
import {shouldPrepareNativeD09,clipD09MobileRetreat} from './network/native-weiyang-motion';
import { validName } from '../../shared/presence-name';
import {originalTourRestoreHeight} from './world/original-tour-restore-foot';
import {loadOriginalSecondShaft,secondShaftDomain,secondShaftChunk,syncSecondShaftRoots,syncSecondShaftTravel,secondShaftArrivalMounted,nearOriginalSecondShaft,needsOriginalUpperShaftIntake} from './world/original-second-shaft';
import {loadOriginalR30Corridors} from './world/original-r30-corridors';
import {loadOriginalWarriorCity,originalWarriorCityChunk,originalWarriorForgeRoot} from './world/original-warrior-city';
import {originalDepthPortal} from './world/original-depth-portals';
import {loadOriginalCrystal,originalCrystalChunk,originalCrystalDomain,originalCrystalDynamicRoot,syncOriginalCrystalArt,originalCrystalMonkeyAtOrigin} from './world/original-crystal';
import {createOriginalCrystalMouthHost,originalCrystalDoor} from './world/original-crystal-portal';
import {syncOriginalMineGateArt} from './world/original-crystal-mine-mouth';
import {syncOriginalWarriorForgeArt} from './world/original-warrior-forge-art';
import {loadOriginalPalace,originalPalaceChunk,originalPalaceDomain,originalPalaceDynamicRoot,syncOriginalPalaceArt} from './world/original-palace';
import {loadOriginalSecondMineGallery,secondMineGalleryChunk} from './world/original-second-mine-gallery';
import {loadOriginalRiverBanks,originalRiverNearChunk,originalRiverPumpRoot} from './world/original-river-banks';
import {originalFerryOffer,originalFerryChunk,originalFerryRoot,prepareOriginalFerryArrival,originalFerryCommitMatches,waitForOriginalFerryWorkset} from './world/original-ferry-interaction';
import {originalFerrySelection,syncOriginalFerryArt} from './world/original-ferry-selection';
import {originalPumpOffer,syncOriginalPumpArt} from './world/original-pump-interaction';
import {createOriginalPumpInput} from './player/original-pump-input';
import {loadOriginalRiverCenter,originalRiverCenterChunk,syncOriginalRiverWater} from './world/original-river-center';
import {createGuardStaging} from './world/original-guard-staging';
import {createOriginalCraterWorkshopRuntime} from './world/original-crater-workshop-runtime';
import {createOriginalCraterFloorWorklights} from './world/original-crater-floor-worklights';
import {createLegacyTownGroundVisual} from './world/legacy-town-ground-visual';
import {originalTourArtFor,leaseOriginalTourArt} from './world/original-tour-host-art';
import {loadOriginalTourSelection,retireMisplacedTourStation} from './world/original-tour-intake';
import {originalTourPackagePins,originalTourTrackAsset,originalTourTrackChunk} from '../../shared/world-v4/original-tour-package';
import {tourRailBodyBlocks} from '../../shared/world-v4/tour-rail-body';
import type {TourRailRide} from './world/tour-rail-ride';
import {nearMineWinch} from '../../shared/original-crystal-winch';
import {originalDeepInteraction} from './world/original-deep-interaction';
import {originalOrbitalDoor} from './world/original-orbital-door';
import {loadOriginalWeiyangRooms} from './world/original-weiyang-rooms';
import {createOriginalIcePalacePuzzleProjection} from './world/original-ice-palace-puzzle-projection';
import {appendOriginalIcePalaceCore,originalIcePalaceCoreChunk} from './world/original-ice-palace-core';
import {atIcePalaceRite,type IcePalaceRite} from '../../shared/ice-palace-rites';
import {readVerifiedD09Ship,readVerifiedD09Expedition,type D09ExpeditionVerified} from '../../shared/world-v4/space/d09-expedition-support';
import {d09Ships,d09HatchPose,type D09Ship,readVerifiedD09Candidate} from '../../shared/world-v4/space/d09-hatch-geometry';
import {d09NativeShipSelection,d09NativeShipChunk,d09NativeShipLeaf,createD09ShipPresentation} from './world/d09-native-ship-candidate';
import {d09NativeExpeditionSelection,d09NativeExpeditionChunk,d09NativeExpeditionLeaf,createD09ExpeditionPresentation} from './world/d09-native-expedition-candidate';
import {readVerifiedD07ServiceRoute,type D07ServiceVerified} from '../../shared/world-v4/space/d07-service-route-support';
import {serviceLeafIds} from '../../shared/world-v4/space/d07-service-wire';
import {d07NativeServiceCandidate,createD07ServicePresentation} from './world/d07-native-service-candidate';
import {d07NativeApproachCandidate,readVerifiedD07Candidate,d07NativeLowerPin,createD07CandidatePresentation} from './world/d07-native-approach-candidate';
import {createSkyDreamHud} from './player/sky-dream-hud';
import {createOriginalGuardianHud,projectOriginalGuardianHud} from './player/original-guardian-hud';
import {syncOriginalSkyDreamArt,originalSkyDreamOffer} from './world/original-sky-dream-art';
import {createOriginalWeiyangElevatorArt} from './world/original-weiyang-elevator-art';
import {createWeiyangElevatorHud} from './interaction/weiyang-elevator-hud';
import {weiyangElevatorOffers,sameElevatorIntent} from '../../shared/weiyang-elevator-presentation';
import type {ElevatorPacket} from '../../shared/goal-b-elevator-wire';
import actorFloor from './world/original-mine-actor-floor.preview.json';
import {createOriginalSnakeArt,createOriginalMineCreatureScope,originalCreatureIds,meleeSpecies,offeredSnowSite,originalSnowGatherRay,type OriginalSnakeId} from './world/original-r30-snake';
import {createOriginalWorkfaceOre,originalOreIntent,originalWaterlineSite} from './world/original-workface-ore';
import {undergroundCampPickaxe} from '../../shared/underground-camp-pickaxe';
import {starportDepartureOffer,skyWingDepartureOffer} from './player/starport-departure-offer';
import {createStarportPreviewLease} from './player/starport-preview-lease';
import {originalCloudRunwayStart} from '../../shared/original-cloud-runway';
import {createFittedStarportAssemblySite,type StarportAssemblyPart} from '../../shared/starport-assembly';
import {readSummitPassportReply,type SummitPassportProgress} from '../../shared/summit-passport';
import {campRecoveryChunk} from './world/original-mine-camp-recovery';
import {originalPalaceRecoveryFootMatches} from './world/original-underground-recovery-domain';
import {prepareOriginalMineRecovery,originalMineRecoveryCommitMatches} from './world/prepare-original-mine-recovery';
import {originalReturnPassengerCameraFoot} from './world/original-return-shaft';
import {createReturnCageDraw,returnShaftInstance,originalReturnWestChunk} from './world/original-upper-tile';
import {loadOriginalLowerReturn,lowerReturnChunks} from './world/original-lower-return-intake';
import {upperSite,repairStep,upperRepairAnchors} from './world/upper-cable-affordance';
/**
 * 4.0 ENGINE G1 candidate — J-A01 FORMAL PROTOCOL VERTICAL SLICE (NON-PRODUCTION).
 *
 * Loads B's REAL fixed-SHA legacy assets (town registry, GLBs, collision
 * sidecars) through the production DomainLoader path, and runs the FORMAL
 * town Presence protocol (same modules as the original viewer, no Three):
 *   - persistent guest handshake + WS join (+resumeToken),
 *   - 12-byte pose upload at 10 Hz (WS) / 2 Hz (POLL fallback),
 *   - client-led ordinary movement: LocalWalkSim is the SINGLE motion owner
 *     (real 7.5/11.3 m/s, gravity 22, 1.255 m jump, 0.43 m steps, capsule
 *     probing against the SAME canonical sidecar colliders),
 *   - camera follows the local sim immediately; snapshots only paint REMOTE
 *     players — never the local player, no per-frame snapback,
 *   - real keyboard (WASD/arrows/Space/Shift) + touch (left stick move,
 *     right stick look, jump button), drag-look on desktop, no auto lock.
 *
 * This is a candidate, not the live entry. It does not claim full-map FPS,
 * mobile parity or G2 completeness. Those gates need the real world + devices.
 */
import {activeGameplayLink,confirmedCabinView,confirmedRailView,firstWorldFrame,mayRevealStartupFrame,originalPlazaStartupChunks,missingOriginalPlazaStartupChunks,originalOutdoorFarClip,originalPlazaStartupActive,originalPlazaFrontChunks,holdPassivePlazaDraws,originalWorldWaitNotice,clearRecoveredWorldWait} from './rendering/first-world-frame';
import { Color, Entity, KeyboardMouseSource, LAYERID_WORLD, Ray, Vec3 } from 'playcanvas';
import { bootstrap, type EngineHost } from './bootstrap';
import { SupportIndex } from './physics/support';
import {createOriginalTownLightTrail} from './world/original-town-light-trail';
import {createOriginalFrontRepairArt} from './world/original-front-repair-art';
import {createTerrainGrid} from '../../../tools/voxel-tavern/town-blockout/terrain';
import { createLegacyTownTerrainSupportFactory, legacyTownTerrainSourceRevision, legacyTownTerrainOwnedSources, LEGACY_TOWN_TERRAIN_SOURCES, prepareLegacyTownTerrainSamples } from './physics/legacy-town-terrain';
import { createNorthRidgeTerrainSupportProvider } from './physics/north-ridge-terrain';
import { ContainerRegistry } from './assets/registry';
import { isCoveredDrawSetChanged } from './rendering/host-startup-retry';
import { InputBridge, releaseOnTouchRotation, reloadCachedTouchHost, acceptsGameplayKey, admitWalkKey } from './player/input';
import {createCraterWorkshopHud} from './player/crater-workshop-hud';
import { createPilotHud, createSceneInteractionHud } from './player/scene-interaction-hud';
import {createTownChatHud} from './player/town-chat-hud';
import { browserAllowsNewSpaceResources, newSpaceDomain } from './player/space-device-admission';
import { createLegacyPilotInput } from './player/legacy-pilot-input';
import { spaceMissionHud, createSpaceMissionInput, spaceMissionSceneReady } from './player/space-mission-input';
import { createSpaceMissionTouchControls } from './player/space-mission-touch-controls';
import { X01_COCKPIT_VIEW,X01_BERTH_HANDOFF_TICK } from '../../shared/world-v4/space/x01-prelaunch-wire';
import { x01CockpitFoot } from '../../shared/world-v4/space/x01-seat-wire';
import { createX01MissionScene } from './space/x01-mission-scene';
import { createFirstShaftWinchInput } from './player/first-shaft-winch-input';
import { firstShaftWinchAnchors } from './world/first-shaft-winch-intake';
import {firstWinchChunk} from './world/original-first-winch-intake';
import {loadOriginalFirstBed,originalFirstBedChunk} from './world/original-first-bed-intake';
import {firstFallPoolOwner,firstFallBed,isFirstFallWater,isFirstFallBed,certifyFirstFallBed,idleFirstFallInput,firstFallGalleryHeading} from './world/first-fall-landing';
import { sameWinchOffer,type WinchOffer } from './network/underground-winch-wire';
import { LocalWalkSim, createAuthoredRidgeStepper, applyWalkCamera, walkInputFrom } from './player/walk-sim';
import {createUndergroundTripHud} from './player/underground-trip-hud';
import { FormalPresenceClient, type RemoteActor } from './network/formal-presence';
import { createHostSidecarFetch } from './network/host-sidecar-fetch';
import {originalSkyWireFoot} from './network/original-sky-wire-foot';
import {loadOriginalSkyCore,originalSkyChunk} from './world/original-sky-core-intake';
import {composeOriginalSkyIntake,createOriginalSkyEastRimSupport} from './world/original-sky-east-link';
import {originalSkyNeighborhoodStatusUri} from '../../shared/original-sky-annex-link-pins';
import {originalOfficeContactHeight,originalOfficeWireFoot} from './network/original-office-wire-foot';
import {originalR30WireFoot} from './network/original-r30-wire-foot';
import {findZodiacAction,sameZodiacIntent} from './network/zodiac-activity-bridge';
import {townNightWeatherAt} from '../../shared/town-night-weather-cycle';
import {createOriginalSummitDockScene} from './world/original-summit-dock-scene';
import {createOriginalSummitWingScene} from './world/original-summit-wing-scene';
import {createOriginalCloudTerraceScene,retireOriginalCloudTerracePreview} from './world/original-cloud-terrace-scene';
import {createOriginalSummitRegistrationScene} from './world/original-summit-registration-scene';
import {streetLampNight} from './world/original-street-lamps';
import {createCableSceneVisual} from './world/occupied-upper-cabin';
import {originalRiderScenicFoot} from './world/original-rider-scenic-focus';
import {bindUpperRepairParts} from './world/upper-repair-parts';
import {upperPartsId,loadOriginalUpperWorkshop} from './world/original-upper-workshop-intake';
import {createRidgeTreeLeases} from './world/original-front-forest-runtime';
import {loadOriginalRearEastCliff,nearOriginalRearEastCliff} from './world/original-rear-entry';
import {loadMountedFrontRidge,loadMountedMountainRoute,mountainIntakeGate,mountainActivation,mountainCrossing,originalFrontRepairAnchors,originalFrontDockRestoreNeedsOwner,originalFrontDockRestoreOwner,rebindOriginalMiddleStation} from './world/mounted-mountain-route';
import {bindWestLipFence,westLipFenceOwner} from './world/west-lip-fence';
import {loadOriginalWestCraterWalk,westActivation,westCrossing,originalWestScenicNeighbors} from './world/original-west-crater-walk';
import {loadQ1RearArt} from './world/rear-art-intake';
import {createOriginalSummitTrailLights} from './world/original-summit-trail-lights';
import {prepareQ1FormalActivityIntent} from '../world-v4/legacy/q1/activity-adapter';
import {createZodiacDropVisual} from './interaction/zodiac-drop-visual';
import {createZodiacOxSite} from './interaction/zodiac-ox-site';
import {createZodiacOfficeSite} from './interaction/zodiac-office-site';
import {loadOriginalTownOffice} from './world/original-town-office';
import {createOriginalSnowWallArt} from './world/original-snow-wall-art';
import {createOriginalRailWayfinding} from './world/original-rail-wayfinding';
import {createOriginalRearHikingGuides} from './world/original-rear-hiking-guides';
import {startupBytes} from './world/startup-resource';
import {includeMirrorIceEdge,mirrorEdgeOwner,originalMirrorIceEdge} from './world/original-mirror-ice-edge';
import {selectOriginalMirrorTown} from './world/original-mirror-town';
import {createPlazaFireworks,plazaFireworksOffer} from './interaction/plaza-fireworks';
import {createZodiacTigerSite,tigerCircle} from './interaction/zodiac-tiger-site';
import {ordinaryStepPastA31Gate} from '../../../tools/voxel-tavern/town-blockout/town-a31-gate-handoff';
import {createOriginalXiaoweiStory} from './world/original-xiaowei-story';
import {createOriginalIceSlide} from './interaction/original-ice-slide';
import type {StarStoneLocation} from '../../shared/zodiac-star-stones';
import { sameProtectedArrival, type ProtectedArrival } from './network/legacy-transport-bridge';
import { sameUndergroundDeparture,type UndergroundDepartureOffer } from '../../../src/shared/underground-protected-wire';
import { DomainLoader, type CompiledRegistry, type DomainLoadReport, type PreparedWorkset } from './world/domain-loader';
import { AdaptiveStreamingBudget, predictStreamFoot } from './world/streaming';
import { DomainTransitionWorksets } from './world/domain-transition-worksets';
import { closedPreparationId, loadClosedPreparation, prepareClosedSelection } from './world/closed-candidate-intake';
import {prepareClosedSkyCoreVisual} from './world/closed-sky-core-visual';
import {loadJoinedHostIntake,prepareJoinedHost} from './world/d-joined-host-intake';
import {sampleSkyColdWeather,skyColdWalkScale} from './world/sky-cold-weather';
import {createTownEnvironmentHost} from './world/town-environment-host';
import {createOriginalTownSnowfall,originalSnowCapacity} from './world/original-town-falling-snow';
import {createCeremonyHost} from './world/ceremony/host';
import {createOriginalLighthouseBeacon} from './rendering/original-lighthouse-beacon';
import {originalTavernVisualPair,syncPinnedTavernBatches,updatePinnedTavernDetail} from './rendering/q2-pinned-clusters';
import {createOriginalTownClockFace} from './world/original-town-clock-face';
import {createOriginalClocktowerWings} from './world/original-clocktower-wings';
import {createOriginalPostPlaques} from './world/original-town-post-plaques';
import {createOriginalStreetLamps} from './world/original-street-lamps';
import {createOriginalPlazaScenery} from './world/original-plaza-scenery';
import {createOriginalClocktowerLanterns} from './world/original-clocktower-lanterns';
import {createOriginalFrontRopes} from './world/original-front-ropes';
import {createOriginalTownStreetscape} from './world/original-town-streetscape';
import {createOriginalTownHousing} from './world/original-town-housing';
import {createOriginalTownObstacleLeases,loadOriginalTownObstacles} from './world/original-town-obstacles';
import {createPinnedHorizonVisual} from './world/pinned-horizon-visual';
import originalTavernStreetBanner from '../../shared/original-tavern-street-banner-pin.json';
import {createOriginalTourPassengerLook} from './player/original-tour-passenger-look';
import {createOriginalFarCableTowers} from './world/original-far-cable-towers';
import {createOriginalTownBirthForestCells} from './world/original-town-birth-forest-cells';
import {mountOriginalMineProductionRock} from './world/original-mine-production-rock';
import {createOriginalTownStampMarkers} from './world/original-town-stamp-markers';
import {createOriginalTavernNpc} from './world/original-town-npc';
import {createOriginalTownWindows,originalWindowSites} from './world/original-town-windows';
import {createOriginalTownClouds,isOriginalMainCloudDomain} from './world/original-town-clouds';
import {createOriginalFirstMineDeepWorksArt,originalMineCutRoot} from './world/original-first-mine-deep-works-art';
import { loadFullClosedUnderground,prepareFullClosedUnderground } from './world/closed-full-underground-intake';
import {loadFullClosedHlod,prepareFullClosedHlod} from './world/closed-full-hlod-intake';
import { loadClosedHlod, preparePreferredClosedHlod } from './world/closed-hlod-intake';
import { requestPreparedPortalTransfer, requestPreparedProtectedArrival, findReadyDomainPortal, createPortalHudLookup, withinPortalReach, exactPortalLanding, hostGroundingMode, resolveHostGrounding, unresolvedAuthoritativeRestore, canGroundFromPendingWorkset, retainCurrentPortalLease, type HostGroundingMode, type DomainPortalBinding } from './world/domain-portal-transfer';
import { MaterialFamilyRegistry } from './rendering/materials';
import { RenderPipeline, FrameSampler, type PerfSummary, type ShaderWarmupResult } from './rendering/pipeline';
import {createHostWarmupOwner} from './rendering/host-warmup-owner';
import {retryHostStartup} from './rendering/host-startup-retry';
import {currentMobileFacts} from './rendering/mobile-quality';
import { ChunkStreamPlanner, StreamingResources } from './world/streaming';
import { enToRender } from '../../../src/shared/world-v4/coordinates';
import { initialPerfPolicy } from '../../../tools/voxel-tavern/town-blockout/engine-perf/residency';
import { ActivityRegistry, findInteractable } from './interaction/activities';

const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;
const diag = document.getElementById('diag') as HTMLDivElement;
const announce = document.getElementById('announce') as HTMLDivElement | null;
const diagnosticsQuery=new URLSearchParams(location.search);
const detailedDiagnostics=diagnosticsQuery.get('diag')==='1'||diagnosticsQuery.has('prepare');
diag.classList.toggle('diagnostic',detailedDiagnostics);
const touchJump = document.getElementById('touch-jump') as HTMLButtonElement | null;
const sceneInteract = document.getElementById('scene-interact') as HTMLButtonElement | null;
const tripHud=document.getElementById('underground-trip');
const tripLabel=document.getElementById('underground-trip-label');
const tripProgress=document.getElementById('underground-trip-progress') as HTMLProgressElement|null;
const shaftWinch = document.getElementById('shaft-winch') as HTMLButtonElement | null;
const pilotPanel = document.getElementById('legacy-pilot-controls');
const missionPanel = document.getElementById('space-mission-status');
const loadingCover = document.getElementById('loading-cover');
const loadingCoverStatus = document.getElementById('loading-cover-status');

interface SliceState {
  host: EngineHost;
  input: InputBridge;
  support: SupportIndex;
  containers: ContainerRegistry;
  loader: DomainLoader;
  presence: FormalPresenceClient;
  materials: MaterialFamilyRegistry;
  render: RenderPipeline;
  sampler: FrameSampler;
  camera: Entity;
  sim: LocalWalkSim;
  report: DomainLoadReport | null;
  sliceBase: string;
  log: string[];
  restoreJoin?: {domain:string;revision:number;foot:{east:number;north:number;height:number;yaw:number}|null;restored:boolean};
  activities: ActivityRegistry;
  anchors: Map<string, [number, number, number]>;
  nearbyInteraction: ReturnType<typeof findInteractable>;
  domainWorksets: DomainTransitionWorksets;
  streaming: StreamingResources<unknown>;
  shaderWarmup: ShaderWarmupResult | null;
  mobileQuality?: ReturnType<RenderPipeline['installMobileQuality']>;
  startupViewGate?: string;
  craterWorkshops?: ReturnType<ReturnType<typeof createOriginalCraterWorkshopRuntime>['diagnostics']>;
  startupPrewarm?: {status:'waiting'|'preparing'|'ready'|'failed';steps:number;wallMs?:number;error?:string;result?:Awaited<ReturnType<RenderPipeline['warmCoveredFirstTurn']>>};
  transitionPrewarm?: {domain:string; status:'fenced'|'fallback'; steps?:number; wallMs:number};
  deviceRecovery: {phase:'ready'|'lost'|'rebuilding'|'failed';generation:number;expected:number;rebuilt:number;cancelledFresh:string[]};
  /** Explicit local closed-resource preparation; never an authority grant. */
  townEnvironment?: ReturnType<ReturnType<typeof createTownEnvironmentHost>['current']>;
  zodiacOxStatus?: ReturnType<ReturnType<typeof createZodiacOxSite>['sync']>;
  closedPreparation?: {status: 'preparing' | 'prepared' | 'rejected'; progress?:unknown; result?: Awaited<ReturnType<typeof prepareClosedSelection>>; residual?: number; error?: string};
}

const SPAWN = { east: 240, north: 470, height: 5.6 }; // pinewood floor region (real B sidecar support)

function fmt(r: DomainLoadReport | null): string {
  if (!r) return '(no report)';
  const mounted = r.chunks.filter((c) => c.state === 'mounted').length;
  const failed = r.chunks.filter((c) => c.state === 'failed').length;
  const ents = r.chunks.reduce((s, c) => s + c.runtime.sceneEntities, 0);
  const cols = r.chunks.reduce((s, c) => s + c.runtime.colliders, 0);
  const blocks = r.chunks.reduce((s, c) => s + c.runtime.blockers, 0);
  return `chunks=${r.structural.chunks} mounted=${mounted} failed=${failed} `
    + `sceneEntities=${ents} colliders=${cols} blockers=${blocks} blocked=${r.blocked.length}`;
}

function refreshAnnouncement(s:SliceState):void{
  if(announce){const next=detailedDiagnostics?s.log.join('\n'):s.log.filter(t=>!t.startsWith('event: ')&&!t.startsWith('已入镇 #')).slice(-2).join('\n');if(announce.textContent!==next)announce.textContent=next;}
}
function say(s: SliceState, text: string): void {
  s.log.push(text);
  if (s.log.length > 5) s.log.shift();
  refreshAnnouncement(s);
}

function renderDiag(s: SliceState): void {
  const p = s.presence;
  if(!detailedDiagnostics){
    const connected=p.currentStatus==='connected'||p.currentStatus==='polling';
    const next=connected?`在线 ${p.onlineCount} 人 · 已连接`:'正在连接小镇…';
    if(diag.dataset.connected!==String(connected))diag.dataset.connected=String(connected);
    if(diag.textContent!==next)diag.textContent=next;
    return;
  }
  const pose = s.sim.pose;
  const currentReport=s.loader.report();
  const supportAtFoot = s.support.query({ east: pose.east, north: pose.north, heightH: pose.height + 0.5, maxDrop: 1 });
  let html =
    `<b>未写镇 4.0 · G1 纵切候选（正式协议）</b> <span class="warn">NON-PRODUCTION</span>\n`
    + `PlayCanvas 2.24.3 | backend: ${s.host.backend}\n`
    + `source: B compiled legacy-world registry\n`
    + `loader: ${fmt(currentReport)} · loading=${currentReport.chunks.filter(c=>c.state==='loading').map(c=>c.chunkId).join(',')||'-'} · pending-assets=${s.containers.pendingCount}\n`
    + `presence: ${p.currentStatus} transport=${p.transportKind} self=${p.id ?? '-'} `
    + `online=${p.onlineCount} clientLed=${p.clientLedGuestMotion} rev=${p.domainRevisionValue}\n`
    + `guest=${p.guestMode ?? '…'} resume=${p.resumeToken ? 'held' : '-'} `
    + `transferPending=${p.transferPending()} transportOwner=${p.legacyTransportState.owner ?? '-'}${p.legacyTransportLocked ? ' · walk held' : ''}\n`
    + `local: E${pose.east.toFixed(2)} N${pose.north.toFixed(2)} H${pose.height.toFixed(2)} `
    + `yaw=${(pose.yaw * 180 / Math.PI).toFixed(1)}° grounded=${pose.grounded} blocked=${s.sim.blockedCount}\n`
    + `support@foot: ${supportAtFoot ? `topH=${supportAtFoot.topH.toFixed(2)}` : 'none'}\n`
    + `input: ${s.input.state.active ? 'active' : 'released'} (pointerLock=${s.input.pointerLocked?'ON':'OFF'})`;
  const queue = s.streaming.lastFrameBudgetResult;
  const budget = s.streaming.frameBudgetSummary;
  html += `\nframe-stage: pending=${s.streaming.pending} total=${budget.completed} failed=${budget.failed} `
    + `p95Drain=${budget.p95DrainMs.toFixed(2)}ms p95Over=${budget.p95OvershootMs.toFixed(2)}ms `
    + `last=${queue?.completed ?? 0}/${queue?.failures.length ?? 0}`;
  const warm = s.shaderWarmup;
  html += `\nshader-warmup: ${warm ? `${warm.status} cameras=${warm.cameraCount} draws=${warm.draws ?? 'n/a'} cpu=${warm.renderCpuMs?.toFixed(2) ?? 'n/a'}ms` : 'pending'}`;
  if (warm?.q2) html += `\nQ2 shader-port: backend=${warm.q2.backend} renderer=${warm.q2.renderer ?? 'unknown'} `
    + `variants=${warm.q2.variants} ready=${warm.q2.ready} failed=${warm.q2.failed} `
    + `unverifiable=${warm.q2.unverifiable} skipped=${warm.q2.skipped} steps=${warm.q2.scheduledSteps} `
    + `unknown=${warm.q2.unknownInputCount} versionMismatch=${warm.q2.versionMismatchCount} `
    + `software=${warm.q2.software === null ? 'unknown' : warm.q2.software} `
    + `realReady=${warm.q2.realReady}`;
  const q2 = s.sampler.q2Summary(s.render.software);
  html += `\nQ2 local: ${q2.frame.phases.active} active/${q2.frame.phases.loading} loading/${q2.frame.phases.hidden} hidden; `
    + `staging n=${q2.stage.stages.staging?.count ?? 0} gpuPaired=${q2.frame.gpu.matched}; ${q2.assessment.kind}`;
  // Preserve every diagnostic field and cadence while parsing/replacing the
  // DOM at most once, instead of reparsing the growing panel four/five times.
  diag.innerHTML=html;
  const failures=currentReport.chunks.filter(c=>c.error||c.blocked.length).slice(0,4);
  if(failures.length){const detail=document.createElement('div');detail.textContent=failures.map(c=>c.chunkId+': '+(c.error??c.blocked[0])).join('\n');diag.appendChild(detail);}
}

function setupCamera(host: EngineHost): Entity {
  const camera = new Entity('slice:camera');
  // The 3.6 first-person camera used a 58-degree vertical field of view.
  camera.addComponent('camera', { clearColor: new Color(0.07, 0.09, 0.13), fov:58 });
  camera.setPosition(0, 2, 6);
  camera.lookAt(0, 1, 0);
  host.app.root.addChild(camera);
  return camera;
}

/** Remote players are painted from snapshots only — never predicted locally. */
class RemoteAvatarHost {
  private readonly entities = new Map<number, Entity>();
  private readonly applied = new Map<number, Pick<RemoteActor,'east'|'north'|'height'|'yaw'>>();
  constructor(private readonly root: Entity) {}
  sync(actors: readonly RemoteActor[]): void {
    const seen = new Set<number>();
    for (const actor of actors) {
      seen.add(actor.id);
      let entity = this.entities.get(actor.id);
      if (!entity) {
        entity = new Entity(`remote:${actor.id}:${actor.name}`);
        entity.addComponent('render', { type: 'capsule' });
        entity.setLocalScale(0.5, 1.7, 0.5);
        this.root.addChild(entity);
        this.entities.set(actor.id, entity);
      }
      const old=this.applied.get(actor.id);
      // Snapshot pose is immutable between network deliveries. Avoid dirtying
      // scene transforms/allocating conversion arrays for the same position.
      if(old&&old.east===actor.east&&old.north===actor.north&&old.height===actor.height&&old.yaw===actor.yaw)continue;
      this.applied.set(actor.id,{east:actor.east,north:actor.north,height:actor.height,yaw:actor.yaw});
      const [x, y, z] = enToRender([actor.east, actor.height + 0.85, actor.north]);
      entity.setPosition(x, y, z);
      entity.setEulerAngles(0, -actor.yaw * 180 / Math.PI, 0);
    }
    for (const [id, entity] of this.entities) {
      if (!seen.has(id)) {
        entity.destroy();
        this.entities.delete(id);
        this.applied.delete(id);
      }
    }
  }
  get count(): number { return this.entities.size; }
  clear(): void {
    for (const entity of this.entities.values()) entity.destroy();
    this.entities.clear();
    this.applied.clear();
  }
}

async function main(): Promise<void> {
  let disposeHost: (() => void) | undefined;
  try {
    const params = new URLSearchParams(location.search);
    const localMineRockMode=['127.0.0.1','[::1]','localhost'].includes(location.hostname)?params.get('daotMineRock'):null;
    // Exact verified V-only art is the ordinary version. The local proof starts with the original shell.
    let mineRockRequested=localMineRockMode!=='proof';
    // Q2 measured the real desktop entry with covered startup (893f5da24).
    // Default only this startup path in the candidate; keep mobile and portal
    // prewarm explicitly opt-in until their own route/device evidence passes.
    // `prewarm=off` preserves the A/B baseline and emergency candidate fallback.
    const coveredPrewarmEnabled=!!loadingCover&&params.get('prewarm')==='covered'&&!params.has('prepare');
    const pcSpaceResources=browserAllowsNewSpaceResources();
    let coverActive=coveredPrewarmEnabled||!!loadingCover&&!params.has('prepare')&&params.get('prewarm')!=='off'&&pcSpaceResources;
    // Mobile keeps its original engine, frame budget, input and authority gates.
    // The only extra owner is a visible HTML message, not a rendering activity.
    const passiveDisplay=!!loadingCover&&!coverActive&&!params.has('prepare');
    if(loadingCover)loadingCover.hidden=!(coverActive||passiveDisplay);
    let startupRecovery=false;
    let coveredWarmAbort:AbortController|undefined;
    if(loadingCoverStatus)loadingCoverStatus.textContent='正在初始化图形设备…';
    const host = await bootstrap({ canvas,preferred:params.get('backend')==='webgl2'?'webgl2':'auto' });
    if(loadingCoverStatus)loadingCoverStatus.textContent='正在读取原小镇资源清单…';
    disposeHost = host.destroy;
    const beforeCoverAuto=host.app.autoRender,beforeCoverNext=host.app.renderNextFrame;
    let passivePlazaDrawHeld=false;
    const restorePassivePlazaDraw=()=>{
      if(!passivePlazaDrawHeld)return;passivePlazaDrawHeld=false;
      host.app.autoRender=beforeCoverAuto;host.app.renderNextFrame=true;
    };
    // Do not upload the full workset in one ordinary draw before Q2 batches it.
    if(coverActive){host.app.autoRender=false;host.app.renderNextFrame=false;}
    const sliceBase = params.get('assets') ?? '/vertical-slice';

    const support = new SupportIndex();
    const streaming = new StreamingResources<unknown>({ cacheBytes: 32 * 1024 * 1024,
      frameBudget: { ms: 2, bytes: 512 * 1024 } });
    const adaptiveBudget = new AdaptiveStreamingBudget(streaming.budget, 16.67);
    // Explicit diagnostic only: the reviewed pins must be configured before
    // the first decode. Legacy town resources are not in the shared pool.
    const textureDiagnostic=params.get('prepare')==='c-p01-textures';
    const fullDiagnostic=params.get('prepare')==='c-full-closed';
    // The reviewed original town office and mirror island belong to the
    // ordinary town, not to a new permission-bearing world. Keep closed
    // preparation isolated and retain the old office-only regression route.
    const legacyFinal=!params.has('prepare')&&params.get('runtime')!=='office';
    const officeSelection=!params.has('prepare')?await loadOriginalTownOffice({signal:AbortSignal.timeout(20_000),fetchBytes:startupBytes}):undefined;
    const normalMountain=!params.has('prepare');
    const mountainAbort=new AbortController();
    host.deferCleanup(()=>mountainAbort.abort());
    let ownsMountainStep:Awaited<ReturnType<typeof loadMountedMountainRoute>>['ownsFrontAt']|undefined;
    let westReady=false;
    const activeVisualDependencies=new Map(officeSelection?.visualDependencies??[]);
    const joinedDiagnostic=params.get('prepare')==='c-joined-host';
    const joinedIntake=joinedDiagnostic?await loadJoinedHostIntake(AbortSignal.timeout(30_000)):undefined;
    const fullHlodKind=params.get('prepare')==='c-full-hlod-scale'?'scale':params.get('prepare')==='c-full-hlod-legacy'?'legacy':undefined;
    let fullHlodSelection:Awaited<ReturnType<typeof loadFullClosedHlod>>|undefined;
    let fullSelection:Awaited<ReturnType<typeof loadFullClosedUnderground>>|undefined;
    let textureSelection:Awaited<ReturnType<typeof loadClosedHlod>>|undefined,textureError:string|undefined;
    if(textureDiagnostic){
      try{textureSelection=await loadClosedHlod(AbortSignal.timeout(15_000),true);}
      catch(error){textureError=String(error);}
    }
    if(fullDiagnostic){
      try{fullSelection=await loadFullClosedUnderground(AbortSignal.timeout(20_000));}
      catch(error){textureError=String(error);}
    }
    if(fullHlodKind){
      try{fullHlodSelection=await loadFullClosedHlod(fullHlodKind,AbortSignal.timeout(20_000));}
      catch(error){textureError=String(error);}
    }
    const sharedSelection=fullHlodSelection??fullSelection??textureSelection;
    const containers = new ContainerRegistry(host.app, sharedSelection||joinedIntake?0:12, sharedSelection||joinedIntake?0:64 * 1024 * 1024,
      (task) => streaming.scheduleFrameTask(task), 4, { gpuEstimatedBytes: 384 * 1024 * 1024, retainedBufferBytes: 384 * 1024 * 1024 });
    if(legacyFinal&&params.get('frontRidgeMips')==='on')containers.enableOriginalFrontRidgeMipmaps();
    if(sharedSelection)containers.enableVerifiedTextureSharing(sharedSelection.envelope.resources);
    if(joinedIntake)containers.enableVerifiedTextureSharing(joinedIntake.selection.resources);
    let deviceGeneration = 0;
    let deviceWasLost = false;
    let contextLost=false,disposed=false;
    let closedPreparationAbort:AbortController|undefined;
    const materials = new MaterialFamilyRegistry(host.app);
    const render = new RenderPipeline(host.app, {
      clusteredLighting: true, shadows: true, dayNight: false, weather: 'none', backend: host.backend,
    });
    host.deferCleanup(() => containers.clear());
    host.deferCleanup(() => streaming.clear());
    host.deferCleanup(() => materials.clear());
    host.deferCleanup(() => render.destroy());
    const sampler = new FrameSampler(host.app,()=>streaming.frameBudgetSummary);
    const endCoverLoading=coverActive?sampler.beginLoading():()=>{};
    host.deferCleanup(() => sampler.destroy());
    const camera = setupCamera(host);
    const normalFarClip=camera.camera!.farClip;
    // The original cabin lamp illuminates the actual nearby iron/wood and
    // rock. One local non-shadowing light, disabled in every other area.
    const secondShaftLamp=new Entity('original-second-shaft-local-lamp');
    secondShaftLamp.enabled=false;
    secondShaftLamp.addComponent('light',{type:'omni',color:new Color(1,.86,.66),intensity:2.2,range:8,castShadows:false,layers:[LAYERID_WORLD]});
    host.app.root.addChild(secondShaftLamp);host.deferCleanup(()=>secondShaftLamp.destroy());
    const townEnvironmentHost=createTownEnvironmentHost(host.app,camera);
    const frontRepairArt=createOriginalFrontRepairArt(host.app,support);
    host.deferCleanup(()=>frontRepairArt.destroy());
    host.deferCleanup(townEnvironmentHost.destroy);
    const fallingSnow=createOriginalTownSnowfall(host.app,()=>Math.min(1,(state.mobileQuality?.controller?.budget.particles.maxCount??originalSnowCapacity)/originalSnowCapacity));
    host.deferCleanup(fallingSnow.destroy);
    const lighthouseBeacon=createOriginalLighthouseBeacon(host.app);host.deferCleanup(lighthouseBeacon.destroy);
    const originalTownClock=createOriginalTownClockFace(host.app);
    const originalClocktowerWings=createOriginalClocktowerWings();
    host.deferCleanup(originalClocktowerWings.dispose);
    const originalPostPlaques=createOriginalPostPlaques(host.app);
    host.deferCleanup(()=>originalTownClock.destroy());
    host.deferCleanup(()=>originalPostPlaques.destroy());
    const originalWindows=createOriginalTownWindows(host.app);
    host.deferCleanup(originalWindows.destroy);
    const calmWindows=matchMedia('(prefers-reduced-motion: reduce)');
    const originalTownClouds=createOriginalTownClouds(host.app);
    host.deferCleanup(originalTownClouds.destroy);
    let ceremony:ReturnType<typeof createCeremonyHost>|undefined,ceremonyFailed=false;
    host.deferCleanup(()=>ceremony?.destroy());
    const originalDeepWorksArt=createOriginalFirstMineDeepWorksArt(host.app,{pool:containers,error:e=>say(state,'原矿井首道拱架未就绪：'+String(e))});
    host.deferCleanup(originalDeepWorksArt.destroy);
    let deepWorksRoot:Entity|undefined;
    let mineRockOwner:Entity|undefined,mineRockAbort:AbortController|undefined;
    host.deferCleanup(()=>mineRockAbort?.abort());

    const streamPlanner=new ChunkStreamPlanner({ ...initialPerfPolicy, near: 128, middle: 320, far: 768, hysteresis: 48 });
    const isolatedMode=legacyFinal?await fetch('/vertical-slice/original-ice-puzzle-mode.json',{signal:AbortSignal.timeout(3000),cache:'no-store'}).then(async r=>r.ok?await r.json():undefined).catch(()=>undefined):undefined;
    const scopedNativeMode=isolatedMode?.scopedNativeAperture==='river'||isolatedMode?.scopedNativeAperture==='city'?isolatedMode.scopedNativeAperture:undefined;
    const loader = new DomainLoader({
      app: host.app,
      planner: streamPlanner,
      support,
      containers,
      visualDependencies:normalMountain||officeSelection?activeVisualDependencies:joinedIntake?.selection.visualDependencies??sharedSelection?.visualDependencies,
      worksetBudget:joinedIntake?.budget??(scopedNativeMode?{visualBytes:256*1024*1024,supportBytes:64*1024*1024,predictedBytes:32*1024*1024,predictedChunks:4}:undefined),
      // C's reviewed exact-tavern pin: preserves S and falls back to original V.
      enablePinnedQ2Clusters: !params.has('prepare') && params.get('q2') !== 'off',
      scheduleVisualInstance: (task) => streaming.scheduleFrameTask({...task,run:()=>{
        const visual=task.run();
        // glTF has no hidden-node flag. Set the closed default off-scene
        // before the atomic V/S commit, not after the first rendered frame.
        if(task.id.endsWith(':'+originalPalaceDynamicRoot+':instantiate')&&!syncOriginalPalaceArt(visual,undefined))throw Error('original palace dynamic hierarchy incomplete');
        if(task.id.endsWith(':'+originalWarriorForgeRoot+':instantiate'))syncOriginalWarriorForgeArt(visual,undefined);
        if(task.id.endsWith(':original-crystal-gate-winch.scene:instantiate')&&normalMountain&&!syncOriginalMineGateArt(visual))throw Error('original mine gate hierarchy incomplete');
        if(task.id.endsWith(':'+originalCrystalDynamicRoot+':instantiate')&&!syncOriginalCrystalArt(visual))throw Error('original crystal dynamic hierarchy incomplete');
        if(task.id.endsWith(':'+originalSkyChunk+'.scene:instantiate'))syncOriginalSkyDreamArt(visual,false);
        return visual;
      }}),
      resourceIdentity: () => ({ decoderGeneration: 'playcanvas-2.24.3-default',
        backendGeneration: host.backend, deviceGeneration }),
      assetBaseUrl: sliceBase,
      // Spawn certification depends only on the birth/walk placement's true V/S.
      // Distant terrain and the 16 MB tavern are independent transactions.
      requireCompleteChunks: new Set(['town-street',secondShaftChunk,originalWarriorCityChunk,originalPalaceChunk,originalCrystalChunk,'original-weiyang-ring-lower','original-weiyang-ring-middle','original-weiyang-ring-upper',d09NativeExpeditionChunk,originalIcePalaceCoreChunk,...d09Ships.map(d09NativeShipChunk)]),maxConcurrentChunkMounts:2,backgroundNonProtectedMounts:true,criticalMountTimeoutMs:90_000,
      fetchSidecar: createHostSidecarFetch(sliceBase),
    });

    const crystalMouth=createOriginalCrystalMouthHost(loader,e=>say(state,'原晶门矿口未就绪：'+String(e)));
    host.deferCleanup(crystalMouth.dispose);

    // One PlayCanvas host indexes every currently manifested captured domain.
    // Authority remains per-domain/server; this only unifies legacy rendering.
    let registry:CompiledRegistry=joinedIntake?.town??await (async()=>{
      const uri = `${sliceBase.replace(/\/$/, '')}/legacy-world.registry.json`;
      return JSON.parse(new TextDecoder().decode(await startupBytes(uri))) as CompiledRegistry;
    })();
    // Candidate metadata is not a permission. On a mobile viewer never index
    // new PC-only space chunks or their V/S resource dependencies.
    if(!pcSpaceResources)registry.chunks=registry.chunks.filter(c=>!newSpaceDomain(c.domainId));
    if(normalMountain)registry=rebindOriginalMiddleStation(retireOriginalCloudTerracePreview(registry));
    const originalIcePuzzleEnabled=legacyFinal&&isolatedMode?.enabled===true;
    if(legacyFinal){const mirror=selectOriginalMirrorTown(registry,originalIcePuzzleEnabled),core=appendOriginalIcePalaceCore(mirror.registry,originalIcePuzzleEnabled);registry=core.registry;for(const [uri,pins] of [...mirror.visualDependencies,...core.visualDependencies])activeVisualDependencies.set(uri,pins);}
    if(legacyFinal)registry=includeMirrorIceEdge(registry);
    // Operator-selected formal candidate, not a query-parameter travel bypass.
    const originalTourSelection=legacyFinal?await (async()=>{
      const response=await fetch('/vertical-slice/original-tour-mode.json',{signal:AbortSignal.timeout(10_000),cache:'no-store'});
      if(!response.ok)throw Error('original railway capability HTTP '+response.status);
      const mode=await response.json();
      return mode.enabled===true?loadOriginalTourSelection(AbortSignal.timeout(20_000)):undefined;
    })():undefined;
    if(originalTourSelection)registry=retireMisplacedTourStation(registry,originalTourSelection.registry);
    // Authored placement IDs, not load partitions, identify the exact art.
    // Node suffixes are the source GLB root IDs in town-walk-subtrees.index.json.
    const streetPlacement='uw.town.town-street.original-town-walk.01.i01';
    const tavernInteriorPlacement='uw.town.town-core.tavern-captured.01.i01';
    const tavernFallbackPlacement=streetPlacement+'.node-51';
    const knownTavernPair=registry.sharedAssets?.[originalTavernVisualPair.textured]?.visual.lods[0]?.sha256===originalTavernVisualPair.texturedSha&&
      registry.sharedAssets?.[originalTavernVisualPair.fallback]?.visual.lods[0]?.sha256===originalTavernVisualPair.fallbackSha;
    const streetSubtrees:Readonly<Record<string,number>>={
      'post-office':164,memorial:184,'long-hall':201,cabins:204,'lantern-workshop':207,lighthouse:242,
    };
    const placementOwners=new Map(registry.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,c.chunkId] as const)));
    const mountedPlacement=(instanceId:string)=>{
      const owner=placementOwners.get(instanceId);
      return owner?loader.getSlot(owner)?.mounted?.roots.find(r=>r.name===instanceId):undefined;
    };
    const syncTavernDraws=()=>{if(knownTavernPair)syncPinnedTavernBatches(host.app,mountedPlacement(tavernInteriorPlacement));};
    host.app.scene.on('precull',syncTavernDraws);
    host.deferCleanup(()=>{host.app.scene.off('precull',syncTavernDraws);});
    const streetMount=(name:string)=>{
      const rootId=streetSubtrees[name];
      const shard=rootId===undefined?undefined:streetPlacement+'.node-'+rootId;
      return mountedPlacement(shard&&placementOwners.has(shard)?shard:streetPlacement);
    };
    const townBuildingMounts=new Map<string,Entity>();
    const reconcileTownBuilding=(key:string,id:string,active:boolean,bind:(node:Entity|undefined)=>void)=>{
      const root=active?(id==='tavern'?mountedPlacement(tavernInteriorPlacement):streetMount(id)):undefined;
      if(root===townBuildingMounts.get(key))return;
      if(root)townBuildingMounts.set(key,root);else townBuildingMounts.delete(key);
      try{bind(root?.findByName(id) as Entity|undefined);}
      catch(e){say(state,'原建筑动态接线失败 '+id+'：'+String(e));}
    };
    loader.index(registry);
    if(originalTourSelection)loader.indexVerifiedSelection(originalTourSelection);
    if(officeSelection)loader.indexVerifiedSelection(officeSelection);

    // The exact canonical 1m S grid is a reproducible CPU-derived artifact.
    // Hydrate it from bounded IndexedDB before the first town chunk can mount;
    // cache failure falls back to the builder's original sampler.
    const terrainSourceRevision = legacyTownTerrainSourceRevision(registry);
    const [preparedTownTerrain,originalTownObstacleData]=await Promise.all([prepareLegacyTownTerrainSamples({sourceRevision:terrainSourceRevision}),legacyFinal?loadOriginalTownObstacles(startupBytes,AbortSignal.timeout(15_000)):undefined]);
    console.info(`[terrain-cache] ${preparedTownTerrain.cacheHit ? 'hit' : terrainSourceRevision ? 'source' : 'source-unversioned'} samples=${preparedTownTerrain.samples.elevation.length}`);

    // S is sourced from the original 1 m Float32 town height triangles, not
    // the legacy 4 m horizontal AABB tiles. Each exact provider is leased to
    // a mounted chunk and only supersedes its explicitly certified coarse terrain sources.
    const terrainScopes = new Map(registry.chunks.flatMap(chunk => {
      if (chunk.domainId !== 'town') return [];
      const assetIds = chunk.assets?.map(asset => asset.assetId) ?? chunk.assetIds ?? [];
      const sourceCanonicalIds = legacyTownTerrainOwnedSources(chunk.chunkId, assetIds);
      if (!sourceCanonicalIds.length) return [];
      return [[chunk.chunkId, { chunkId: chunk.chunkId,
        bounds: { west: chunk.bounds.min[0], east: chunk.bounds.max[0], south: chunk.bounds.min[1], north: chunk.bounds.max[1],
          bottomH: chunk.bounds.min[2], topH: chunk.bounds.max[2] }, sourceCanonicalIds }] as const];
    }));
    const terrainBounds=[...terrainScopes.values()].map(scope=>scope.bounds);
    if(!terrainBounds.length)throw Error('original town terrain ownership missing');
    const townGroundBounds=terrainBounds.reduce((all,b)=>({
      west:Math.min(all.west,b.west),east:Math.max(all.east,b.east),south:Math.min(all.south,b.south),north:Math.max(all.north,b.north),
      bottomH:Math.min(all.bottomH,b.bottomH),topH:Math.max(all.topH,b.topH),
    }));
    const townGround=createLegacyTownGroundVisual(host.app,preparedTownTerrain.samples,townGroundBounds);
    host.deferCleanup(townGround.destroy);
    const trailGrid=createTerrainGrid({samples:preparedTownTerrain.samples});
    const originalSnowWalls=createOriginalSnowWallArt(host.app);
    host.deferCleanup(originalSnowWalls.dispose);
    const snowWallGround=(east:number,north:number)=>{
      if(!townGround.readyAt(east,north))return;
      const h=trailGrid.heightAt(east,north);
      return loader.hasMountedGroundAt('town',east,north,h+.12)?h:undefined;
    };
    let trailStorage:Storage|undefined;try{trailStorage=localStorage;}catch{/* original local progress is optional */}
    const rearHikingGuides=createOriginalRearHikingGuides(host.app,support);
    const railWayfinding=createOriginalRailWayfinding(host.app);host.deferCleanup(railWayfinding.dispose);
    host.deferCleanup(rearHikingGuides.dispose);
    const rearHikingGround=(east:number,north:number,height:number)=>loader.hasMountedGroundAt('summit',east,north,height+.12);
    const townLightTrail=createOriginalTownLightTrail(host.app,support,trailGrid.heightAt,trailStorage);
    host.deferCleanup(townLightTrail.destroy);
    let stampMarkers:ReturnType<typeof createOriginalTownStampMarkers>|undefined,stampMarkersFailed=false;
    host.deferCleanup(()=>stampMarkers?.destroy());
    const originalStreetLamps=createOriginalStreetLamps(host.app,support,camera);
    host.deferCleanup(originalStreetLamps.destroy);
    const originalPlazaScenery=createOriginalPlazaScenery(host.app,support);
    host.deferCleanup(originalPlazaScenery.destroy);
    const clocktowerLanterns=createOriginalClocktowerLanterns(host.app,support,e=>say(state,'钟楼灯串未就绪：'+String(e)));
    host.deferCleanup(clocktowerLanterns.dispose);
    let frontSurveyRopes:ReturnType<typeof createOriginalFrontRopes>|undefined,frontSurveyRopesFailed=false;
    host.deferCleanup(()=>frontSurveyRopes?.destroy());
    const farCableTowers=createOriginalFarCableTowers(host.app.root,containers,e=>say(state,'原前山远景塔架未就绪：'+String(e)));
    host.deferCleanup(farCableTowers.dispose);
    const birthForest=createOriginalTownBirthForestCells(host.app.root,containers,e=>say(state,'原镇林地未就绪：'+String(e)));
    host.deferCleanup(birthForest.dispose);
    const townHousing=createOriginalTownHousing(host.app.root,containers,e=>say(state,'原镇住宅未就绪：'+String(e)));
    host.deferCleanup(townHousing.dispose);
    const townObstacleLeases=originalTownObstacleData&&createOriginalTownObstacleLeases(support,originalTownObstacleData,trailGrid.heightAt);
    if(townObstacleLeases)host.deferCleanup(townObstacleLeases.dispose);
    const townStreetscape=createOriginalTownStreetscape(host.app.root,containers,e=>say(state,'原镇沿街景物未就绪：'+String(e)));
    host.deferCleanup(townStreetscape.dispose);
    const banner=originalTavernStreetBanner;
    const tavernStreetBanner=createPinnedHorizonVisual(host.app.root,containers,{assetId:'original-tavern-street-banner',
      uri:banner.visual.uri,contentHash:banner.visual.sha256,byteLength:banner.visual.bytes,
      verifiedPins:[{...banner.visual,kind:'V'},{...banner.atlas,kind:'V'}]},e=>say(state,'原未写酒馆街旗未就绪：'+String(e)));
    host.deferCleanup(tavernStreetBanner.dispose);
    const railPassengerLook=createOriginalTourPassengerLook();
    // Original 64m cell centers; 150m is the authored far threshold.
    const farCableCells=[[352,608],[352,672],[544,352],[480,352],[480,416],[480,480],[416,544]] as const;
    // C-A: original 3.6 tavern roles as one pure-visual V (no S, no actor system).
    const originalTavernNpc=createOriginalTavernNpc(host.app);
    host.deferCleanup(originalTavernNpc.destroy);
    let streetLampTownActive=false;
    const sceneryTerrainReady=(e:number,n:number)=>legacyFinal&&streetLampTownActive&&townGround.readyAt(e,n);
    const streetLampReady=(e:number,n:number,h:number)=>sceneryTerrainReady(e,n)&&loader.hasTraversableChunkAt('town',e,n,h+.12);
    // The original poles block their own footprint; mounting must not require that footprint to be walkable.
    const retainedSceneryReady=(e:number,n:number,h:number)=>sceneryTerrainReady(e,n)&&loader.hasMountedGroundAt('town',e,n,h+.12);
    let ridgeVisualOwnership:Pick<Awaited<ReturnType<typeof loadMountedMountainRoute>>,'ownsRidgeCell'|'townRidgeOwners'|'scenicNeighbors'>|undefined;
    let makeTerrainProvider: ReturnType<typeof createLegacyTownTerrainSupportFactory> | null = null;
    const terrainLeases = new Map<string, () => void>();
    const northRidgeScopes = new Map(registry.chunks.flatMap(chunk => {
      // Only the authored station chunk currently carries visible station
      // geometry and a matching sidecar. The scenic front-ridge proxy is V-only;
      // do not attach hidden ground to it before the terrain mesh is mounted.
      if (chunk.domainId !== 'mountain' || chunk.chunkId !== 'north-ridge') return [];
      return [[chunk.chunkId, { west: chunk.bounds.min[0], east: chunk.bounds.max[0],
        south: chunk.bounds.min[1], north: chunk.bounds.max[1], bottomH: 18, topH: 350 }] as const];
    }));
    const northRidgeLeases = new Map<string, () => void>();
    let originalSkySelection:Awaited<ReturnType<typeof loadOriginalSkyCore>>|undefined;
    let retireSkyDecks:(()=>void)|undefined;
    let upperParts:ReturnType<typeof bindUpperRepairParts>|undefined,dropUpperParts:(()=>void)|undefined;
    let dropWestLipFence:(()=>void)|undefined;
    let tourRoot:import('playcanvas').Entity|undefined,retireTour:(()=>void)|undefined;
    const guardStaging=createGuardStaging(host.app,loader,e=>say(state,'原岗亭箱炉恢复失败：'+String(e)));
    host.deferCleanup(guardStaging.dispose);
    const craterWorkshops=createOriginalCraterWorkshopRuntime(host.app,loader,e=>say(state,'原工坊显示未就绪：'+String(e)));
    host.deferCleanup(craterWorkshops.dispose);
    const craterFloorLights=createOriginalCraterFloorWorklights(host.app,loader,e=>say(state,'原坑底灯具恢复失败：'+String(e)));
    host.deferCleanup(craterFloorLights.dispose);
    let ridgeTrees: ReturnType<typeof createRidgeTreeLeases> | undefined;
    host.deferCleanup(()=>ridgeTrees?.destroy());
    const syncCrystalMouth=()=>{
      const domain=state.presence?.currentDomain;
      const active=normalMountain&&!disposed&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&
        (domain===firstFallBed.domainId||domain===originalCrystalDomain);
      crystalMouth.sync(active?state.presence?.originalCrystalGate:undefined,active);
    };
    const syncTerrainLeases = (mountedIds: ReadonlySet<string>) => {
      syncCrystalMouth();
      ridgeTrees?.sync(mountedIds);
      townGround.setMounted([...terrainScopes.keys()].some(id=>mountedIds.has(id)));
      townGround.setOwners(ridgeVisualOwnership?.ownsRidgeCell,ridgeVisualOwnership?.townRidgeOwners.filter(x=>mountedIds.has(x.id))??[]);
      const nextTour=originalTourSelection&&mountedIds.has(originalTourTrackChunk)?loader.getSlot(originalTourTrackChunk)?.mounted?.roots.find(e=>e.name===originalTourTrackAsset+'.i01'):undefined;
      if(nextTour!==tourRoot){
        retireTour?.();
        if(nextTour&&originalTourSelection){
          const bounds=originalTourSelection.registry.chunks.find(c=>c.chunkId===originalTourTrackChunk)!.bounds;
          let cars:TourRailRide['vehicles']=[],releaseArt:(()=>void)|undefined,releaseBody:(()=>void)|undefined,untrack:(()=>void)|undefined;
          try{
            releaseArt=leaseOriginalTourArt(host.app.root,nextTour,originalTourPackagePins[2].sha256,originalTourSelection.clockAt,v=>{cars=v;});
            releaseBody=support.registerSurface({id:'original-tour-moving-body',domainId:'town',chunkId:originalTourTrackChunk,obstacleOnly:true,sourceResource:'inline',bounds:{west:bounds.min[0]-8,east:bounds.max[0]+8,south:bounds.min[1]-8,north:bounds.max[1]+8,bottomH:bounds.min[2]-4,topH:bounds.max[2]+8},sample:()=>null,blocksBody:q=>tourRailBodyBlocks(cars,q.east,q.north,q.standH,q.bodyHeight,q.radius)});
            const release=()=>{untrack?.();releaseBody?.();releaseArt?.();cars=[];if(retireTour===release){tourRoot=undefined;retireTour=undefined;}};
            untrack=loader.trackScopedCompanion(originalTourTrackChunk,release);
            tourRoot=nextTour;retireTour=release;
          }catch(e){untrack?.();releaseBody?.();releaseArt?.();say(state,'原铁路动态实体未就绪：'+String(e));}
        }
      }
      if(!dropWestLipFence&&mountedIds.has(westLipFenceOwner)){
        const release=bindWestLipFence(support),untrack=loader.trackScopedCompanion(westLipFenceOwner,()=>dropWestLipFence?.());
        dropWestLipFence=()=>{untrack();release();dropWestLipFence=undefined;};
      }else if(!mountedIds.has(westLipFenceOwner))dropWestLipFence?.();
      const parts=mountedIds.has('original-upper-workshop-r1')?loader.getSlot('original-upper-workshop-r1')?.mounted?.roots.find(e=>e.name===upperPartsId):undefined;
      if(parts!==upperParts?.root){dropUpperParts?.();
        if(parts){try{
          const binding=bindUpperRepairParts(parts);upperParts=binding;
          const untrack=loader.trackScopedCompanion('original-upper-workshop-r1',()=>dropUpperParts?.());
          dropUpperParts=()=>{untrack();binding.release();upperParts=dropUpperParts=undefined;};
          binding.present(state.presence?.getCableLineState(2));
        }catch(err){parts.enabled=false;say(state,'缆车维修件显示未就绪：'+String(err));}}
      }
      if(!mountedIds.has(originalSkyChunk))retireSkyDecks?.();
      else if(originalSkySelection&&!retireSkyDecks){
        const releases:(()=>void)[]=[];
        try{
          for(const s of originalSkySelection.extraSurfaces)releases.push(support.registerSurface(s));
          let untrack:()=>void=()=>{};
          const retire=()=>{untrack();if(retireSkyDecks===retire)retireSkyDecks=undefined;for(const release of releases.splice(0).reverse())release();};
          untrack=loader.trackScopedCompanion(originalSkyChunk,retire);
          retireSkyDecks=retire;
        }catch(e){for(const release of releases.reverse())release();throw e;}
      }
      for (const [chunkId, release] of terrainLeases) {
        if (!mountedIds.has(chunkId)) { release(); terrainLeases.delete(chunkId); }
      }
      for (const [chunkId, scope] of terrainScopes) {
        if (!mountedIds.has(chunkId) || terrainLeases.has(chunkId)) continue;
        makeTerrainProvider ??= createLegacyTownTerrainSupportFactory(preparedTownTerrain.samples);
        terrainLeases.set(chunkId, support.registerSurface(makeTerrainProvider(scope)));
      }
      if(legacyFinal&&mountedIds.has(mirrorEdgeOwner)&&!terrainLeases.has(mirrorEdgeOwner)){
        makeTerrainProvider ??= createLegacyTownTerrainSupportFactory(preparedTownTerrain.samples);
        const edge=originalMirrorIceEdge(makeTerrainProvider,terrainBounds,
          (e,n)=>loader.getSlot(mirrorEdgeOwner)?.state==='mounted'&&townGround.readyAt(e,n));
        terrainLeases.set(mirrorEdgeOwner,support.registerSurface(edge));
      }
      for (const [chunkId, release] of northRidgeLeases) {
        if (!mountedIds.has(chunkId)) { release(); northRidgeLeases.delete(chunkId); }
      }
      for (const [chunkId, bounds] of northRidgeScopes) {
        if (!mountedIds.has(chunkId) || northRidgeLeases.has(chunkId)) continue;
        northRidgeLeases.set(chunkId, support.registerSurface(createNorthRidgeTerrainSupportProvider(chunkId, bounds)));
      }
      originalStreetLamps.syncMounted(streetLampReady,retainedSceneryReady);
      originalPlazaScenery.syncMounted(streetLampReady,retainedSceneryReady);
    };
    host.deferCleanup(() => syncTerrainLeases(new Set()));
    // Lazy summit/art and explicit preparation domains may not exist in the
    // startup registry. At teardown release the actual indexed owner set.
    host.deferCleanup(()=>{
      mountainAbort.abort();
      for(const domain of new Set(loader.report().chunks.map(c=>c.domainId)))loader.exitDomain(domain);
    });
    const onPageHide = (event: PageTransitionEvent) => { reloadCachedTouchHost(event); host.destroy(); };
    window.addEventListener('pagehide', onPageHide, { once: true });
    host.deferCleanup(() => window.removeEventListener('pagehide', onPageHide));

    // Real input: explicit desktop entry or touch; no automatic pointer lock.
    const input = new InputBridge({ canvas, panels:[document.getElementById('town-chat')!,document.getElementById('sky-dream-dialogue')!], stickFeedback:document.getElementById('touch-stick-feedback') });
    const coarsePointer=matchMedia('(pointer: coarse)');
    const desktopEnter=document.querySelector<HTMLButtonElement>('#desktop-enter')!;
    const enterDesktop=(event:MouseEvent)=>{if(!desktopEnter.disabled&&!coarsePointer.matches)input.enterDesktop(event);};
    desktopEnter.addEventListener('click',enterDesktop);
    host.deferCleanup(()=>desktopEnter.removeEventListener('click',enterDesktop));
    const paintInteraction=createSceneInteractionHud(sceneInteract,shaftWinch,document.getElementById('touch-reticle'),()=>coarsePointer.matches);
    const guardianHud=createOriginalGuardianHud(document.body);host.deferCleanup(guardianHud.dispose);
    if(coverActive)input.release();
    const closeCover=()=>{if(!coverActive)return;coverActive=false;host.app.autoRender=beforeCoverAuto;host.app.renderNextFrame=beforeCoverNext;if(loadingCover)loadingCover.hidden=!startupRecovery;endCoverLoading();input.release('startup-cover-closed');};
    host.deferCleanup(()=>{if(coverActive){coveredWarmAbort?.abort();closeCover();}});
    host.deferCleanup(() => input.destroy());
    // Blur/Esc releases input; an explicit user gesture on the canvas resumes
    // it (never auto: the player must click/tap back in).
    const resumeInput = (event:PointerEvent) => {
      if(coverActive||startupRecovery||!event.isTrusted)return;
      if(event.pointerType==='mouse')canvas.focus({preventScroll:true});
      input.resumeFromUserGesture();
    };
    // Capture before PlayCanvas' pointerdown so the first new thumb works immediately.
    canvas.addEventListener('pointerdown', resumeInput, true);
    host.deferCleanup(() => canvas.removeEventListener('pointerdown', resumeInput, true));
    const resumeFromKey = (e: KeyboardEvent) => {
      admitWalkKey(e,canvas,input,!coverActive&&!startupRecovery);
    };
    window.addEventListener('keydown', resumeFromKey);
    host.deferCleanup(() => window.removeEventListener('keydown', resumeFromKey));
    if (touchJump) {
      const down = (e: PointerEvent) => {
        if (e.pointerType === 'touch') e.preventDefault();
        // A trusted jump-button press is an explicit gesture just like a
        // canvas tap. A touch-only visitor must not need a keyboard or a
        // preliminary canvas click after a focus/visibility release.
        if (coverActive || !e.isTrusted || document.hidden || touchJump.disabled) return;
        input.resumeFromUserGesture();
        if (input.state.active) input.setTouchJump(true);
      };
      const up = () => input.setTouchJump(false);
      touchJump.addEventListener('pointerdown', down);
      touchJump.addEventListener('pointerup', up);
      touchJump.addEventListener('pointercancel', up);
      touchJump.addEventListener('pointerleave', up);
      host.deferCleanup(() => {
        touchJump.removeEventListener('pointerdown', down);
        touchJump.removeEventListener('pointerup', up);
        touchJump.removeEventListener('pointercancel', up);
        touchJump.removeEventListener('pointerleave', up);
      });
    }

    // Client-led local motion: the sim is the single owner of the local player.
    let seamAttempt:ReturnType<typeof mountainCrossing>;
    let seamRetry:{domain:string;revision:number;target:string;east:number;north:number;until:number}|undefined;
    let walkingSeamPending=false;
    let seamHandshakeInput:{domain:string;revision:number}|undefined;
    const sim = new LocalWalkSim(SPAWN, support,(from,to)=>{
      const narrow=presence.clipNativeD07GroundStep(from,to);
      const retreat=clipD09MobileRetreat(from,narrow??to,!pcSpaceResources&&presence.currentDomain==='weiyang-hub'&&d09MobileFailedRevision===presence.domainRevisionValue);
      if(retreat)return retreat;if(narrow)return narrow;
      if(from.grounded&&westWell&&presence.currentDomain==='west'&&westWell.rim(from,to))return from;
      const west=westReady?westCrossing(presence.currentDomain,from,to):undefined;
      if(west){seamAttempt=west;return west.point;}
      const d=presence.currentDomain;
      if(!ownsMountainStep&&d!=='mountain'&&d!=='summit')return;
      // Airborne feet use the original ground underneath for seam identity.
      const ground=from.grounded?from.height:support.query({domainId:d,east:from.east,north:from.north,heightH:from.height+.43,maxDrop:1.8})?.topH;
      if(ground===undefined)return;
      const source={...from,height:ground},cross=mountainCrossing(d,source,to);
      const certified=!!cross&&ownsMountainStep?.(cross.point)===true;
      if(ordinaryStepPastA31Gate(d,source,{...to,height:ground})&&(!from.grounded||!certified))return from;
      // A domain plane is not a new world-wide wall: the existing original
      // mountain must actually own the cell AND elevation under this step.
      if(!cross||!certified)return;
      seamAttempt=cross;
      return cross?.point;
    });
    const plazaStartupChunks=legacyFinal&&loadingCover?originalPlazaStartupChunks(registry.chunks):[];
    const plazaWaiting=()=>plazaStartupChunks.length>0&&originalPlazaStartupActive(presence.currentDomain,sim.pose,state.startupViewGate==='released');
    const plazaFrontMetadataPending=()=>plazaWaiting()&&!ridgeVisualOwnership;
    const missingPlazaStartup=()=>!plazaWaiting()?[]:missingOriginalPlazaStartupChunks(
      [...plazaStartupChunks,...originalPlazaFrontChunks(ridgeVisualOwnership?.townRidgeOwners??[],sim.pose)],
      presence.currentDomain,sim.pose,false,id=>{
        const slot=loader.getSlot(id);return slot?.state==='mounted'&&!!slot.mounted?.roots.length;
      });
    let prepareWell:(Awaited<ReturnType<typeof loadOriginalFirstBed>>['prepareWinch'])|undefined;
    let westWell:ReturnType<NonNullable<typeof prepareWell>>|undefined;
    let wellErrorRoots:readonly Entity[]|undefined;
    let worldGroundReady = false;
    const groundTrace: unknown[] = [];
    let lastTraceHeight: number | undefined;
    let passportProgress:SummitPassportProgress|undefined,passportReadAt=0,passivePassportRead=false;
    let groundingMode: HostGroundingMode = 'unresolved';
    let previousStreamPose = { east: sim.pose.east, north: sim.pose.north, height: sim.pose.height };
    let streamElapsedSeconds = 0;
    let lastStreamFrame = -12;

    // FORMAL Presence (persistent guest + WS + 12B + POLL fallback).
    const state: SliceState = {
      host, input, support, containers, loader, materials, render, sampler, camera, sim,
      presence: null as unknown as FormalPresenceClient,
      report: null, sliceBase, log: [], activities: new ActivityRegistry(), anchors: new Map(), nearbyInteraction: null,
      domainWorksets: new DomainTransitionWorksets(),
      streaming, shaderWarmup: null,...(coverActive?{startupPrewarm:{status:'waiting' as const,steps:0}}:{}),deviceRecovery:{phase:'ready',generation:0,expected:0,rebuilt:0,cancelledFresh:[]},
    };
    const normalWarmup=createHostWarmupOwner({
      beginLoading:()=>()=>{}, // ordinary warmup does not lock movement
      start:()=>render.warmShaders([camera],(id,run,signal)=>streaming.scheduleFrameTask({id,priority:5,bytes:0,estimatedMs:.05,signal,run})),
      cancelNative:()=>render.cancelOrdinaryWarmup(),
      accept:result=>{state.shaderWarmup=result;renderDiag(state);},
      error:error=>say(state,'Shader warmup error: '+String(error)),
    });
    host.deferCleanup(normalWarmup.cancel);
    if(loadingCoverStatus)loadingCoverStatus.textContent='正在连接服务器并校验出生点地形…';
    // Bound the initial waiting phase. Failure reveals the original host UI,
    // never creates a false ready state or changes the grounding/authority gate.
    const showStartupRecovery=()=>{startupRecovery=true;if(loadingCover)loadingCover.hidden=false;if(loadingCoverStatus)loadingCoverStatus.textContent='地形资源尚未准备完成，正在重新加载…';document.getElementById('startup-recovery-actions')?.removeAttribute('hidden');input.release('startup-recovery');};
    const coverWait=coverActive?setTimeout(()=>{if(!coverActive||coveredWarmAbort)return;state.startupPrewarm={status:'failed',steps:0,error:'initial world readiness timed out'};showStartupRecovery();closeCover();},30_000):undefined;
    host.deferCleanup(()=>clearTimeout(coverWait));
    const onDeviceLost = () => {
      if(disposed)return;
      coveredWarmAbort?.abort();normalWarmup.cancel();render.invalidatePrewarmCoverage();
      contextLost=true;deviceWasLost=true;deviceGeneration++;occupiedCabin.clear();craterWorkshops.clear();
      townLightTrail.syncMounted(()=>false);
      streetLampTownActive=false;originalStreetLamps.syncMounted(()=>false);originalPlazaScenery.syncMounted(()=>false);
      clocktowerLanterns.update(()=>false);
      const cancelledFresh=loader.report().chunks.filter(c=>c.state==='loading'&&c.runtime.lod===-1).map(c=>c.chunkId);
      state.deviceRecovery={phase:'lost',generation:deviceGeneration,expected:0,rebuilt:0,cancelledFresh};
      loader.cancelVisualRecovery();
      // Only uncommitted first loads can be retired here. Hot swaps retain
      // their mounted V/S; a late callback cannot commit after unmount.
      for(const id of cancelledFresh)loader.unmountChunk(id);
      releasePortalLease();state.domainWorksets.cancelPreparedTarget();
      preparedProtectedArrival=undefined;closedPreparationAbort?.abort();
      streaming.setPaused(true);input.release('device-lost');releaseProtectedControls();
      presence.sample(true,sim.pose.east,sim.pose.north,sim.pose.height,sim.pose.yaw,false);
      say(state,'GPU设备丢失：暂停移动、交互及新资源准备。');
    };
    const onDeviceRestored = () => {
      if(!contextLost||disposed)return;
      contextLost=false;streaming.setPaused(!pageVisible);
      const epoch=deviceGeneration;
      state.deviceRecovery={phase:'rebuilding',generation:epoch,expected:0,rebuilt:0,cancelledFresh:[...state.deviceRecovery.cancelledFresh]};
      const current=()=>!disposed&&!contextLost&&epoch===deviceGeneration;
      const endLoading=sampler.beginLoading();
      void (async()=>{
        // Retire superseded stream/closed worksets before C's mounted snapshot.
        const deadline=performance.now()+30_000;
        while(current()&&(streamBusy||state.closedPreparation?.status==='preparing'||pendingTransferDomain)){
          if(performance.now()>=deadline)throw Error('previous workset did not retire');
          await new Promise(r=>setTimeout(r,16));
        }
        if(!current())return;
        const expected=loader.report().chunks.filter(c=>c.state==='mounted'||c.state==='blocked').length;
        state.deviceRecovery.expected=expected;
        const chunks=await loader.refreshMountedResources();
        if(!current())return;
        const rebuilt=chunks.filter(c=>!c.error&&(c.state==='mounted'||c.state==='blocked')).length;
        state.deviceRecovery.rebuilt=rebuilt;
        if(rebuilt!==expected)throw Error('incomplete mounted-resource refresh '+rebuilt+'/'+expected);
        state.report=loader.report();
        syncTerrainLeases(new Set(state.report.chunks.filter(c=>c.state==='mounted').map(c=>c.chunkId)));
        // Keep the original authoritative landing transaction and local pose.
        state.shaderWarmup=null;input.release();
        lastStreamFrame=-12;visibilityResumed=true;deviceWasLost=false;
        state.deviceRecovery.phase='ready';
        say(state,'GPU恢复：实际资源重建 '+rebuilt+'/'+expected+'，请重新操作。');
      })().catch(error=>{
        if(!current())return;
        state.deviceRecovery.phase='failed';
        input.release();say(state,'GPU恢复未通过，保持移动锁定，请重新加载：'+String(error));
      }).finally(endLoading);
    };
    host.deferCleanup(()=>{disposed=true;loader.cancelVisualRecovery();closedPreparationAbort?.abort();});
    host.device.on('devicelost', onDeviceLost);
    host.device.on('devicerestored', onDeviceRestored);
    host.deferCleanup(() => host.device.off('devicelost', onDeviceLost));
    host.deferCleanup(() => host.device.off('devicerestored', onDeviceRestored));
    // Cancel only an in-flight preparation on hide, never an already sent
    // authority transaction whose durable result still needs reconciliation.
    let preparingPortal: AbortController | undefined;
    let pageVisible = !document.hidden;
    let visibilityResumed = false;
    streaming.setPaused(!pageVisible);
    const onVisibilityChange = () => {
      const wasVisible = pageVisible;
      pageVisible = !document.hidden;
      if (wasVisible !== pageVisible) adaptiveBudget.resetWindow();
      if (!wasVisible && pageVisible) visibilityResumed = true;
      if (!pageVisible) {preparingPortal?.abort();coveredWarmAbort?.abort();normalWarmup.cancel();}
      streaming.setPaused(!pageVisible||contextLost);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    host.deferCleanup(() => document.removeEventListener('visibilitychange', onVisibilityChange));
    // The saved/resumed authoritative domain replaces this initial spawn value
    // in onSelfJoin before the client can issue a transfer.
    let streamedDomain = 'town';
    let pendingTransferDomain: string | undefined;
    let portalLease: PreparedWorkset | undefined;
    let portalAbort: AbortController | undefined;
    let preparedProtectedArrival:ProtectedArrival|undefined;
    let preparedDeparture:UndergroundDepartureOffer|undefined;
    // Water is a protected arrival, not a walkable floor.
    let firstFallSettling:{revision:number;bedSentAt?:number;ack:boolean}|undefined;
    let firstFallOwner=firstFallPoolOwner(registry);
    // Fixed initial admitted registry, NOT the closed diagnostic staging set.
    const admittedDomains=new Set(registry.chunks.map(chunk=>chunk.domainId));
    const cityDomain='underground/warrior-city',firstDepthLink='underground/link/minus140-to-minus165',secondDepthLink='underground/link/minus165-to-minus190';
    const depthIndexed=new Set<string>();
    // Known saved domains are not traversal permissions. Each route waits
    // for its verified metadata and the actual mounted receiving V/S.
    const depthDomains=[cityDomain,firstDepthLink,secondDepthLink,originalPalaceDomain];
    if(normalMountain)for(const domain of depthDomains)admittedDomains.add(domain);
    const depthRouteActive=()=>depthDomains.includes(presence.currentDomain);
    const palaceStateReady=()=>presence.currentDomain!==originalPalaceDomain||!!presence.undergroundDeepGameplay?.vault;
    const tryDepthCorridors=mountainIntakeGate(()=>loadOriginalR30Corridors({signal:mountainAbort.signal}),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);depthIndexed.add(firstDepthLink);depthIndexed.add(secondDepthLink);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原地下连接廊未就绪：'+String(e));});
    let activeScopedNative:{group:'river'|'city';generation:number;openVisualSha256:string;mount:Awaited<ReturnType<typeof mountScopedNativeAperture>>;serial:number}|undefined;
    async function selectIsolatedNative(group:'river'|'city',selection:Awaited<ReturnType<typeof loadOriginalWarriorCity>>){
      const offer=presence.scopedNativeApertureOffer;
      if(scopedNativeMode!==group||offer?.group!==group)return {ordinary:selection};
      const prepared=await selectScopedNativeAperture({grant:isolatedNativeApertureGrant(group,offer.principalId,offer.generation),original:selection,signal:mountainAbort.signal});
      if(prepared.openV.sha256!==offer.openVisualSha256)throw Error('isolated native host/client source mismatch');
      const mount=await mountScopedNativeAperture({app:host.app,loader,support,containers,prepared,signal:mountainAbort.signal,retirementAllowed:()=>false});
      if(!mount.ready())throw Error('isolated native owner readiness missing');
      activeScopedNative={group,generation:offer.generation,openVisualSha256:offer.openVisualSha256,mount,serial:-1};
      return {};
    }
    const tryWarriorCity=mountainIntakeGate(async()=>selectIsolatedNative('city',await loadOriginalWarriorCity(mountainAbort.signal)),selection=>{
      if(mountainAbort.signal.aborted)return;
      if(selection.ordinary)loader.indexVerifiedSelection(selection.ordinary);depthIndexed.add(cityDomain);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原武士城未就绪：'+String(e));});
    const tryPalace=mountainIntakeGate(()=>loadOriginalPalace(mountainAbort.signal,()=>presence.currentDomain===originalPalaceDomain?presence.undergroundDeepGameplay:undefined),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);depthIndexed.add(originalPalaceDomain);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原宝库未就绪：'+String(e));});
    // The ordinary host also admits verified metadata lazily. Re-read only
    // when its authored portal revision changes; never cache V/S readiness,
    // accepted feet or authority. Action dispatch still checks live gates.
    const hudPortals=createPortalHudLookup(domain=>loader.getPortals(domain),undefined,domain=>loader.portalMetadataRevision(domain));
    // This is a known original wire domain, not a permission or a movement target.
    // A restored summit guest must be allowed to negotiate the original room before streaming its assets.
    if(normalMountain){admittedDomains.add('summit');admittedDomains.add('west');admittedDomains.add('sky');admittedDomains.add(firstFallBed.domainId);admittedDomains.add(secondShaftDomain);admittedDomains.add(originalCrystalDomain);}
    // Admit verified geometry metadata only; server still owns story/transfer authorization.
    let readWeiyangElevator:()=>ElevatorPacket|undefined=()=>undefined;
    if(normalMountain)admittedDomains.add('weiyang-hub');
    let weiyangIndexed=false,d07NativeSelected=false;
    let d07Presentation:ReturnType<typeof createD07CandidatePresentation>|undefined,d07PresentationRevision=-1;
    let d07ServiceVerified:D07ServiceVerified|undefined,d07ServiceSelected=false,d07ServicePresentation:ReturnType<typeof createD07ServicePresentation>|undefined,d07ServicePresentationRevision=-1;
    const d07Root=(name:string)=>loader.getSlot('original-weiyang-ring-lower')?.mounted?.roots.find(r=>r.name===name);
    const tryWeiyangIntake=mountainIntakeGate(async()=>{
      const original=await loadOriginalWeiyangRooms({signal:mountainAbort.signal,readElevator:()=>readWeiyangElevator()});
      if(!presence.nativeD07CandidateSupported)return original;
      const readNative=async(path:string)=>{
        const url=path.startsWith('/models/')?path:'/__uw4/native-d07-source/'+path;
        const r=await fetch(url,{signal:mountainAbort.signal});if(!r.ok)throw Error('D07 native source HTTP '+r.status);return r.arrayBuffer();
      };
      const verified=await readVerifiedD07Candidate(readNative);
      if(!presence.nativeD07CandidateSupported)throw Error('D07 isolated candidate capability changed');
      const approach=d07NativeApproachCandidate(original,verified,()=>{
        const p=presence.d07Joint;
        return p&&d07Presentation?.revision()===p.revision&&d07PresentationRevision===p.domainRevision?d07Presentation.pair():undefined;
      });
      if(!presence.nativeD07ServiceCandidateSupported)return approach;
      // Only the new D09 mobile route opts into the source-pinned 1K AO,
      // before its shared D07/TLS texture pool can decode any source.
      if(!pcSpaceResources&&(presence.nativeD09ExpeditionCandidateSupported||presence.nativeD09FleetCandidateSupported))containers.enableNativeD09MobileVisual();
      d07ServiceVerified=await readVerifiedD07ServiceRoute(readNative);
      if(!presence.nativeD07ServiceCandidateSupported)throw Error('D07 service capability changed');
      return d07NativeServiceCandidate(approach,d07ServiceVerified,id=>{
        const p=presence.d07Service;
        return p&&d07ServicePresentation?.revision()===p.revision&&d07ServicePresentationRevision===p.domainRevision?d07ServicePresentation.step(id):0;
      },presence.nativeD09FleetCandidateSupported);
    },selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);weiyangIndexed=true;
      d07ServiceSelected=!!d07ServiceVerified&&selection.registry.chunks.some(c=>c.instances.some(i=>i.instanceId==='dock-outer-airlock-left'));
      d07NativeSelected=selection.registry.chunks.some(c=>c.assets?.some(a=>a.visual.lods.some(l=>l.sha256===d07NativeLowerPin.sha256)));
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原未央号舱室未就绪：'+String(e));});
    let d09IntakeRevision:number|undefined,d09MobileFailedRevision:number|undefined,d09AttemptRevision:number|undefined;
    const failD09Mobile=(revision:number|undefined,e:unknown)=>{
      if(revision===undefined||pcSpaceResources||presence.currentDomain!=='weiyang-hub'||revision!==presence.domainRevisionValue||d09MobileFailedRevision===revision)return;
      d09MobileFailedRevision=revision;
      const message=worldGroundReady&&sim.pose.east<=260.3?'远征舰资源未就绪，可通过已认证外气闸原路退回；再次进入端口可重试。':'远征舰资源未就绪，当前脚点未认证，请重连后重试。';
      say(state,message+' '+String(e));
    };
    const mobileD09Preparing=()=>!pcSpaceResources&&presence.currentDomain==='weiyang-hub'&&d09IntakeRevision===presence.domainRevisionValue&&d09MobileFailedRevision!==presence.domainRevisionValue&&loader.getSlot(d09NativeExpeditionChunk)?.state!=='mounted';
    let d09NativeSelected=false,d09Presentation:ReturnType<typeof createD09ExpeditionPresentation>|undefined,d09PresentationRevision=-1;
    const d09Root=(name:string)=>loader.getSlot(d09NativeExpeditionChunk)?.mounted?.roots.find(r=>r.name===name);
    const tryD09Intake=mountainIntakeGate(async()=>{
      d09AttemptRevision=presence.domainRevisionValue;
      const service=d07ServiceVerified;if(!service||!presence.nativeD09ExpeditionCandidateSupported)throw Error('D09 isolated service selection not ready');
      const mobileAbort=!pcSpaceResources?new AbortController():undefined;
      const relay=()=>mobileAbort?.abort();
      mountainAbort.signal.addEventListener('abort',relay,{once:true});
      if(mountainAbort.signal.aborted)relay();
      const timer=mobileAbort?setTimeout(()=>mobileAbort.abort(new Error('D09 mobile exact source timeout')),45000):undefined;
      const signal=mobileAbort?.signal??mountainAbort.signal;
      try{
        const read=async(path:string)=>{const url=path.startsWith('/models/')?path:'/__uw4/native-d07-source/'+path;const r=await fetch(url,{signal});if(!r.ok)throw Error('D09 native source HTTP '+r.status);return r.arrayBuffer();};
        const mobileRead=mobileAbort?{yieldControl:async()=>{
          // A real event-loop turn permits re-paint and heartbeat processing.
          await new Promise<void>(r=>setTimeout(r,0));signal.throwIfAborted();
        }}:{};
        // Release the original registry parse before allocating the larger
        // near-ship V/S selection on memory-constrained devices.
        const [v,h]=mobileAbort?await (async()=>{
          const h=await readVerifiedD09Candidate(read);signal.throwIfAborted();
          return [await readVerifiedD09Expedition(read,mobileRead),h] as const;
        })():await Promise.all([readVerifiedD09Expedition(read),readVerifiedD09Candidate(read)]);
        signal.throwIfAborted();
        if(!presence.nativeD09ExpeditionCandidateSupported)throw Error('D09 capability changed');
        return d09NativeExpeditionSelection(v,h,service,()=>{const p=presence.d09Expedition;return p&&d09Presentation?.revision()===p.revision&&d09PresentationRevision===p.domainRevision?d09Presentation.step():0;});
      }finally{if(timer!==undefined)clearTimeout(timer);mountainAbort.signal.removeEventListener('abort',relay);}
    },selection=>{if(mountainAbort.signal.aborted)return;loader.indexVerifiedSelection(selection);d09NativeSelected=true;},
    e=>{if(!mountainAbort.signal.aborted){if(pcSpaceResources)say(state,'远征舰舱室资源未就绪：'+String(e));else failD09Mobile(d09AttemptRevision,e);}});
    // Fleet mode is optional isolated QA. Server accepted port-foot chooses
    // a single near berth; the client cannot choose a ship via the wire.
    let fleetNear:{ship:D09Ship;epoch:number;domainRevision:number;joinSerial:number;presentation:ReturnType<typeof createD09ShipPresentation>;source:D09ExpeditionVerified;hatch:Awaited<ReturnType<typeof readVerifiedD09Candidate>>;landing?:D19LandingSource;moving?:boolean;movingReady?:boolean;motionMission?:string}|undefined;
    let fleetLoad:{ship:D09Ship;epoch:number;domainRevision:number;joinSerial:number;controller:AbortController}|undefined,fleetRetryAt=0,fleetFailedEpoch:number|undefined,fleetSeenJoin=-1;
    const fleetRoot=(ship:D09Ship,name:string)=>loader.getSlot(d09NativeShipChunk(ship))?.mounted?.roots.find(r=>r.name===name);
    const retireFleetNear=()=>{
      if(!fleetNear)return true;
      // Never drop a current mounted support under a local predicted foot.
      if(presence.currentDomain==='weiyang-hub'&&sim.pose.north>422.5&&Math.abs(sim.pose.east-(d09HatchPose(fleetNear.ship,0).leaf.position[0]+.85))<3)return false;
      if(!loader.removeD09NearChunk(d09NativeShipChunk(fleetNear.ship)))return false;
      fleetNear=undefined;return true;
    };
    const syncD09Fleet=()=>{
      const p=presence.d09Fleet,joinSerial=presence.nativeD09FleetJoinSerial;
      const launch=presence.spaceMissionPrelaunchView;
      if(launch&&fleetNear?.landing&&fleetNear.ship==='expedition'&&fleetNear.epoch===launch.generation&&fleetNear.domainRevision===launch.domainRevision){
        // Once authoritative motion starts, the old static hatch presentation
        // never overwrites the leaf or makes a moving vessel a static platform.
        fleetNear.moving=true;fleetNear.motionMission=launch.missionId;
        fleetNear.movingReady=loader.applyD19Prelaunch(fleetNear.source,fleetNear.landing,fleetNear.hatch,launch);
        return;
      }
      if(fleetNear?.moving&&presence.currentDomain==='weiyang-hub'){
        const handoff=presence.spaceMissionView;
        if(handoff?.missionId===fleetNear.motionMission&&handoff)loader.retireD19Moving(handoff);
        return;
      }
      if(presence.spaceMissionLocked&&presence.spaceMissionView)return;
      if(fleetSeenJoin!==joinSerial){
        fleetSeenJoin=joinSerial;fleetFailedEpoch=undefined;fleetRetryAt=0;
        fleetLoad?.controller.abort();fleetLoad=undefined;fleetNear?.presentation.suspend();
      }
      if(!p||!d07ServiceVerified||mountainAbort.signal.aborted){fleetNear?.presentation.suspend();return;}
      const ship=p.ship;
      if(!ship||fleetFailedEpoch!==p.epoch||Math.abs(sim.pose.east-(d09HatchPose(ship,0).leaf.position[0]+.85))>5||sim.pose.north<419)fleetFailedEpoch=undefined;
      if(fleetLoad&&(fleetLoad.ship!==ship||fleetLoad.epoch!==p.epoch||fleetLoad.domainRevision!==p.domainRevision||fleetLoad.joinSerial!==joinSerial)){fleetLoad.controller.abort();fleetLoad=undefined;fleetRetryAt=0;}
      if(fleetNear&&(fleetNear.ship!==ship||fleetNear.epoch!==p.epoch||fleetNear.domainRevision!==p.domainRevision||fleetNear.joinSerial!==joinSerial)){
        fleetNear.presentation.suspend();
        // Exact same immutable ship after genuine rejoin: rebind its
        // authority/serial while preserving mounted S beneath the occupant.
        // Do not accept a pending or different lease's gate state.
        if(fleetNear.ship===ship&&p.ready&&(fleetNear.joinSerial!==joinSerial||fleetNear.domainRevision!==p.domainRevision)){
          fleetNear.epoch=p.epoch;fleetNear.domainRevision=p.domainRevision;fleetNear.joinSerial=joinSerial;
          fleetNear.presentation=createD09ShipPresentation(ship,id=>fleetRoot(ship,id),p.domainRevision);
        }else if(!retireFleetNear())return;
      }
      if(fleetNear){
        const slot=loader.getSlot(d09NativeShipChunk(fleetNear.ship));
        if(!slot?.mounted&&(slot?.state==='failed'||slot?.state==='blocked')&&retireFleetNear()){
          fleetFailedEpoch=p.epoch;say(state,'舰船源未就绪，可在原港口安全退回。');return;
        }
        if(p.ready&&p.gate)fleetNear.presentation.apply(p.gate);else fleetNear.presentation.suspend();
        if(p.ready&&pcSpaceResources&&p.ship==='expedition'&&p.threshold){
          const mounted=loader.readD19ThresholdMount(d09NativeShipChunk('expedition'));
          if(mounted)presence.reportD19ThresholdReady(mounted.mountedGeneration);
          if(p.landing===true&&fleetNear.landing){
           const ready=loader.readD19LandingMount(d09NativeShipChunk('expedition'));
           if(ready)presence.reportD19LandingReady(ready.mountedGeneration);
          }
        }
        return;
      }
      if(!ship||!p.ready||fleetLoad||fleetFailedEpoch===p.epoch||performance.now()<fleetRetryAt)return;
      const center=d09HatchPose(ship,0).leaf.position[0]+.85;
      if(Math.abs(sim.pose.east-center)>5||sim.pose.north<419||sim.pose.north>449)return;
      const controller=new AbortController(),pending={ship,epoch:p.epoch,domainRevision:p.domainRevision,joinSerial,controller};
      fleetLoad=pending;const abort=()=>controller.abort();mountainAbort.signal.addEventListener('abort',abort,{once:true});
      const read=async(path:string)=>{const url=path.startsWith('/models/')?path:'/__uw4/native-d07-source/'+path;const r=await fetch(url,{signal:controller.signal});if(!r.ok)throw Error('舰船精确资源 HTTP '+r.status);return r.arrayBuffer();};
      const service=d07ServiceVerified;
      const timer=!pcSpaceResources?setTimeout(()=>controller.abort(new Error('D09 fleet mobile exact source timeout')),45000):undefined;
      const staged=pcSpaceResources?Promise.all([readVerifiedD09Ship(ship,read),readVerifiedD09Candidate(read)]):(async()=>{
        const h=await readVerifiedD09Candidate(read);controller.signal.throwIfAborted();
        const v=await readVerifiedD09Ship(ship,read,{yieldControl:async()=>{await new Promise<void>(r=>setTimeout(r,0));controller.signal.throwIfAborted();}});return [v,h] as const;
      })();
      void staged.then(async ([v,h])=>{
        let q=presence.d09Fleet;if(controller.signal.aborted||fleetLoad!==pending||presence.nativeD09FleetJoinSerial!==pending.joinSerial||!q?.ready||q.ship!==ship||q.epoch!==pending.epoch||q.domainRevision!==pending.domainRevision)return;
        const threshold=q.threshold;
        let selected=threshold&&ship==='expedition'?attachD19Threshold(v,await readVerifiedD19Threshold(read)):v;
        const wantsLanding=q.landing===true;
        let landing:D19LandingSource|undefined;
        if(wantsLanding){
          if(ship!=='expedition'||!threshold)throw Error('D19 dynamic landing source not selected');
          const [source,route]=await Promise.all([readD19LandingSource(read),readD19BerthRoute(read)]);
          selected=attachD19BerthSupport(selected,source,route.initialFold,route);landing=source;
        }
        q=presence.d09Fleet;if(controller.signal.aborted||fleetLoad!==pending||presence.nativeD09FleetJoinSerial!==pending.joinSerial||!q?.ready||q.ship!==ship||q.epoch!==pending.epoch||q.domainRevision!==pending.domainRevision||
          q.threshold?.visualLease!==threshold?.visualLease||q.threshold?.supportLease!==threshold?.supportLease||(q.landing===true)!==wantsLanding)return;
        const near={ship,epoch:q.epoch,domainRevision:q.domainRevision,joinSerial:pending.joinSerial,presentation:createD09ShipPresentation(ship,id=>fleetRoot(ship,id),q.domainRevision),source:selected,hatch:h,landing};
        const selection=d09NativeShipSelection(selected,h,service,()=>{
          const live=presence.d09Fleet;return live?.ready&&live.ship===ship&&live.epoch===near.epoch&&live.domainRevision===near.domainRevision&&presence.nativeD09FleetJoinSerial===near.joinSerial&&live.gate?.revision===near.presentation.revision()?near.presentation.step():0;
        },true,landing);
        loader.indexVerifiedSelection(selection);fleetNear=near;
      }).catch(e=>{if(fleetLoad===pending&&!mountainAbort.signal.aborted){fleetRetryAt=performance.now()+5000;fleetFailedEpoch=p.epoch;say(state,'舰船资源未就绪，可在港口安全返回：'+String(e));}})
        .finally(()=>{if(timer!==undefined)clearTimeout(timer);mountainAbort.signal.removeEventListener('abort',abort);if(fleetLoad===pending)fleetLoad=undefined;});
    };
    const skyEastRimSupport=createOriginalSkyEastRimSupport(support,id=>!!loader.getSlot(id)?.mounted);
    const trySkyIntake=mountainIntakeGate(async()=>{
      const m=await loadOriginalSkyCore({signal:mountainAbort.signal,rimSupport:skyEastRimSupport});
      // If an older server has no optional neighborhood, don't block the
      // already proven core and connector on that additions-only probe.
      const cfg=await fetch(originalSkyNeighborhoodStatusUri,{signal:mountainAbort.signal,cache:'no-store'})
        .then(r=>r.ok?r.json():undefined).catch(()=>{mountainAbort.signal.throwIfAborted();return undefined;});
      const neighborhood=cfg?.enabled===true?(await import('./world/original-sky-academy-intake')).originalSkyAnnexNeighbourhoodSelection():undefined;
      return {m,neighborhood};
    },({m,neighborhood})=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(composeOriginalSkyIntake(m,neighborhood));
      originalSkySelection=m;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原天空城资源未就绪：'+String(e));});
    let crystalIndexed=false;
    const tryCrystalIntake=mountainIntakeGate(()=>loadOriginalCrystal(mountainAbort.signal),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);crystalIndexed=true;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原晶洞资源未就绪：'+String(e));});
    let installedBed:import('./physics/support').SupportSurfaceProvider|undefined;
    let installedSecondStation:import('./physics/support').SupportSurfaceProvider|undefined;
    let installedSecondGallery:import('./physics/support').SupportSurfaceProvider|undefined;
    let installedRiverBanks:ReadonlyMap<string,import('./physics/support').SupportSurfaceProvider>|undefined;
    const trySecondShaft=mountainIntakeGate(()=>loadOriginalSecondShaft(mountainAbort.signal),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);installedSecondStation=selection.sourceGridSurfaces.get(secondShaftChunk);admittedDomains.add(secondShaftDomain);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原第二井下口未就绪：'+String(e));});
    const trySecondGallery=mountainIntakeGate(()=>loadOriginalSecondMineGallery(mountainAbort.signal,installedSecondStation!),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);installedSecondGallery=selection.sourceGridSurfaces.get(secondMineGalleryChunk);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原第二矿井铁廊未就绪：'+String(e));});
    const tryRiverBanks=mountainIntakeGate(()=>loadOriginalRiverBanks(mountainAbort.signal,installedSecondGallery!),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);loader.indexVerifiedSelection(originalFerrySelection());installedRiverBanks=selection.sourceGridSurfaces;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原暗河岸未就绪：'+String(e));});
    const tryRiverCenter=mountainIntakeGate(async()=>selectIsolatedNative('river',await loadOriginalRiverCenter(mountainAbort.signal,installedRiverBanks!,()=>presence.undergroundRiverWater)),selection=>{
      if(mountainAbort.signal.aborted)return;
      if(selection.ordinary)loader.indexVerifiedSelection(selection.ordinary);
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原暗河中心未就绪：'+String(e));});
    const tryFirstBed=mountainIntakeGate(()=>loadOriginalFirstBed(mountainAbort.signal),selection=>{
      if(mountainAbort.signal.aborted)return;
      loader.indexVerifiedSelection(selection);firstFallOwner=originalFirstBedChunk;installedBed=selection.sourceGridSurfaces.get(originalFirstBedChunk);if(!winchAnchors.length)prepareWell=selection.prepareWinch;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原首井水底资源未就绪：'+String(e));});
    let firstFallExitYaw:number|undefined;
    let lowerReturnReady=false,returnDraw:ReturnType<typeof createReturnCageDraw>|undefined,returnVisualReady=false,returnGeometry:Parameters<typeof originalReturnPassengerCameraFoot>[0]|undefined;
    const tryLowerReturn=mountainIntakeGate(()=>loadOriginalLowerReturn(mountainAbort.signal,installedBed!,undefined,()=>crystalMouth.readStage()),selection=>{
      if(mountainAbort.signal.aborted)return;
      if(loader.report().chunks.some(c=>c.domainId===firstFallBed.domainId&&c.chunkId!==originalFirstBedChunk))throw Error('mine already has another rock owner');
      loader.indexVerifiedSelection(selection);sim.bindMinePosture(selection.camp.usesOriginalLow);
      firstFallExitYaw=firstFallGalleryHeading(selection.waypoints);lowerReturnReady=true;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'原地下返井通路未就绪：'+String(e));});
    let westApproachSurfaceId:string|undefined;
    const tryWestIntake=mountainIntakeGate(()=>loadOriginalWestCraterWalk({signal:mountainAbort.signal}),m=>{
      if(mountainAbort.signal.aborted)return;
      const seam=m.registry.chunks.find(chunk=>chunk.domainId==='town'&&chunk.chunkId==='original-town-west-seam');
      const street=terrainScopes.get('town-street');
      if(!seam||!street||seam.bounds.max[0]>=street.bounds.west)throw Error('original west approach ownership missing');
      loader.indexVerifiedSelection(m);
      // The whole town-core used to cover the original continuous grid up to
      // the narrow western seam. Splitting that owner left its real V without S.
      // Restore only the approach between the verified seam and the street.
      const provider=(makeTerrainProvider??=createLegacyTownTerrainSupportFactory(preparedTownTerrain.samples))({
        chunkId:'original-town-west-approach',bounds:{west:seam.bounds.max[0],east:street.bounds.west,
          south:seam.bounds.min[1],north:seam.bounds.max[1],
          bottomH:townGroundBounds.bottomH,topH:townGroundBounds.topH},
        sourceCanonicalIds:LEGACY_TOWN_TERRAIN_SOURCES,
      });
      const sample=provider.sample;
      const otherScopes=terrainBounds.filter(scope=>scope.west<provider.bounds.east&&scope.east>provider.bounds.west&&
        scope.south<provider.bounds.north&&scope.north>provider.bounds.south);
      host.deferCleanup(support.registerSurface({...provider,sample:(east,north)=>{
        if(east<=provider.bounds.west||east>=provider.bounds.east||
          otherScopes.some(b=>east>=b.west&&east<=b.east&&north>=b.south&&north<=b.north)||
          !townGround.readyAt(east,north))return null;
        return sample(east,north);
      }}));
      westApproachSurfaceId=provider.id;
      returnGeometry=m.returnGeometry;returnDraw=createReturnCageDraw(m.returnGeometry,e=>say(state,'原返井机械绑定失败：'+String(e)));westReady=true;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'西部原始资源未就绪：'+String(e));});
    let frontRidge:ReturnType<typeof loadMountedFrontRidge>|undefined;
    const ensureFrontRidge=()=>frontRidge??=(loadMountedFrontRidge({signal:mountainAbort.signal}).then(front=>{
      mountainAbort.signal.throwIfAborted();
      loader.indexVerifiedSelection({registry:front.registry,visualDependencies:front.pins,sourceGridSurfaces:front.surfaces});
      ridgeVisualOwnership=front;
      ridgeTrees=createRidgeTreeLeases(host.app,support,front.surfaces);
      return front;
    }).catch(e=>{frontRidge=undefined;throw e;}));
    const tryFrontRidge=mountainIntakeGate(ensureFrontRidge,()=>{},e=>{
      if(!mountainAbort.signal.aborted)say(state,'前山远景未就绪：'+String(e));
    });
    const tryMountainIntake=mountainIntakeGate(async()=>loadMountedMountainRoute({signal:mountainAbort.signal},await ensureFrontRidge()),m=>{
      if(mountainAbort.signal.aborted)return;
      // C's atomic registry admission keeps a failed index from leaving
      // partial pins/source-grid providers in the sole Host's next retry.
      loader.indexVerifiedSelection({registry:m.registry,visualDependencies:m.pins,sourceGridSurfaces:m.surfaces});
      ownsMountainStep=m.ownsFrontAt;ridgeVisualOwnership=m;
    },e=>{if(!mountainAbort.signal.aborted)say(state,'山体原始资源未就绪：'+String(e));});
    // Do not put decorative metadata on the town startup critical path.
    // Only the original accepted summit domain can request the four visual
    // selections. Physical V/S and original authority must already be indexed.
    const tryWorkshopIntake=mountainIntakeGate(()=>loadOriginalUpperWorkshop(mountainAbort.signal),selection=>{
      mountainAbort.signal.throwIfAborted();
      if(presence.currentDomain!=='summit')throw Error('已离开山顶');
      loader.indexVerifiedSelection(selection);
    },e=>{if(!mountainAbort.signal.aborted&&presence.currentDomain==='summit')say(state,'山顶检修房未就绪：'+String(e));});
    const tryEastCliff=mountainIntakeGate(()=>loadOriginalRearEastCliff({signal:mountainAbort.signal}),selection=>{
      mountainAbort.signal.throwIfAborted();
      if(presence.currentDomain!=='summit')throw Error('已离开山顶');
      loader.indexVerifiedSelection(selection);
    },e=>{if(!mountainAbort.signal.aborted&&presence.currentDomain==='summit')say(state,'东崖栈道未就绪：'+String(e));});
    let rearArtReady=false,rearArtBusy=false,rearArtRetryAt=0;
    let summitTrailLights:ReturnType<typeof createOriginalSummitTrailLights>|undefined,summitTrailLightsFailed=false;
    host.deferCleanup(()=>summitTrailLights?.destroy());
    function warmMountain(domain:string,p:{east:number;north:number;height:number}){
      if(normalMountain&&!mountainAbort.signal.aborted&&mountainActivation(domain,p))void tryMountainIntake(performance.now());
      else if(normalMountain&&legacyFinal&&domain==='town'&&
        (state.startupViewGate==='released'||plazaWaiting())&&worldGroundReady&&!deviceWasLost&&!document.hidden&&!mountainAbort.signal.aborted)void tryFrontRidge(performance.now());
      if(normalMountain&&domain==='summit'&&ownsMountainStep&&!mountainAbort.signal.aborted)void tryWorkshopIntake(performance.now());
      if(normalMountain&&domain==='summit'&&ownsMountainStep&&!mountainAbort.signal.aborted&&nearOriginalRearEastCliff(p))void tryEastCliff(performance.now());
      if(!normalMountain||domain!=='summit'||!ownsMountainStep||rearArtReady||rearArtBusy||mountainAbort.signal.aborted||performance.now()<rearArtRetryAt)return;
      rearArtBusy=true;
      void loadQ1RearArt({signal:mountainAbort.signal}).then(async selection=>{
        mountainAbort.signal.throwIfAborted();
        if(presence.currentDomain!=='summit')return;
        await loader.indexVerifiedVisualAlternatives(selection,mountainAbort.signal);
        rearArtReady=true;
      }).catch(e=>{rearArtRetryAt=performance.now()+30_000;if(!mountainAbort.signal.aborted)say(state,'后山美术未就绪：'+String(e));}).finally(()=>{rearArtBusy=false;});
    }
    const originalSummitDocks=createOriginalSummitDockScene(host.app,containers,support,e=>say(state,'原山顶缆车站台未就绪：'+String(e)));
    host.deferCleanup(originalSummitDocks.destroy);
    const originalSummitWing=createOriginalSummitWingScene(host.app,containers,support,e=>say(state,'原山顶雪翼架未就绪：'+String(e)));
    host.deferCleanup(originalSummitWing.destroy);
    const originalSummitLodge=createOriginalSummitRegistrationScene(host.app,containers,support,e=>say(state,'原护照屋未就绪：'+String(e)));
    host.deferCleanup(originalSummitLodge.destroy);
    const originalCloudTerrace=createOriginalCloudTerraceScene(host.app,containers,support,e=>say(state,'原云海台未就绪：'+String(e)));
    host.deferCleanup(originalCloudTerrace.destroy);
    const originalCloudStamp=createOriginalSummitRegistrationScene(host.app,containers,support,e=>say(state,'原云台护照碑未就绪：'+String(e)),true);
    host.deferCleanup(originalCloudStamp.destroy);
    const occupiedCabin=createCableSceneVisual(host.app.root,containers,e=>say(state,'缆车车厢显示未就绪：'+String(e)));
    let cabinNight=false,cabinWasVisible=false;
    const hideCabin=()=>{if(document.hidden)occupiedCabin.clear();};
    document.addEventListener('visibilitychange',hideCabin);
    host.deferCleanup(()=>{document.removeEventListener('visibilitychange',hideCabin);occupiedCabin.clear();});
    let winchAnchors=firstShaftWinchAnchors(registry);
    const iceSlide=createOriginalIceSlide();
    const zodiacDrops=createZodiacDropVisual(host.app);
    host.deferCleanup(zodiacDrops.dispose);
    const zodiacOx=createZodiacOxSite(host.app,support);
    host.deferCleanup(zodiacOx.dispose);
    const zodiacOffice=createZodiacOfficeSite(host.app,officeSelection);
    host.deferCleanup(zodiacOffice.dispose);
    const plazaShow=createPlazaFireworks(host.app);
    const zodiacTiger=createZodiacTigerSite(host.app);
    host.deferCleanup(zodiacTiger.dispose);
    const xiaoweiStory=createOriginalXiaoweiStory(host.app);
    host.deferCleanup(xiaoweiStory.dispose);
    const releasePortalLease = () => {
      portalAbort?.abort(); portalAbort = undefined;
      portalLease?.release(); portalLease = undefined;
      preparedDeparture=undefined;
    };
    host.deferCleanup(releasePortalLease);
    let joinedRevision = -1;
    let recoveringAuthority = true;
    // Existing plaza bell action; the server remains the authority for start,
    // capacity and rejection. This is UI affordance only, not local gameplay.
    state.activities.register({ semanticId: 'plaza.bell.start', actionId: 'bell-start', radius: 7 });
    const chat=createTownChatHud({canvas,release:()=>input.release(),send:(text,scope)=>presence.sendChat(text,scope),available:()=>!coverActive&&!disposed&&!deviceWasLost&&!recoveringAuthority&&!document.hidden});
    host.deferCleanup(chat.dispose);
    const presence:FormalPresenceClient = new FormalPresenceClient({
      name: validName(params.get('name')) ?? `小镇游客${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`,
      knownDomains: admittedDomains,
      candidateMotion:true,
      spaceMissionResourcesAllowed:pcSpaceResources,
      certifyOutgoingFoot:(domain,foot)=>{
        if(deviceWasLost||recoveringAuthority||document.hidden||domain!==streamedDomain||sim.needsEscape)return;
        if(!sim.pose.grounded||!worldGroundReady)return {...foot};
        const exact=domain==='sky'?originalSkyWireFoot(foot,support):domain==='town'&&officeSelection&&loader.getSlot('uw.c.legacy.town-office')?.state==='mounted'?originalOfficeWireFoot(foot,support):originalR30WireFoot(domain,foot,support);
        return exact?.original?(exact.foot?{...exact.foot,yaw:foot.yaw}:undefined):{...foot};
      },
      originalTourArtReady:()=>!!originalTourArtFor(host.app.root),
      observeOriginalTourClock:(ms,receipt)=>{originalTourArtFor(host.app.root)?.observe(ms,receipt);},
      allowCableRide:(action,line,cabin)=>{const offer=eligibleCableDock();return offer?.action===action&&offer.line===line&&offer.cabin===cabin;},
      // FormalPresenceClient fails closed without this callback. Keep the
      // public wire action behind the same mounted, identity-matched scene
      // lease as the local pilot-input controller.
      allowSpaceMissionControl:projection=>presence.spaceMissionLocked&&!coverActive&&!disposed&&!document.hidden&&
        !recoveringAuthority&&!deviceWasLost&&spaceMissionSceneReady(projection,missionScene.lease(projection)),
      // Both launch offers require a live authority packet and a certified foot.
      allowLegacyTransport: action=>action==='controls'?pilotControlsAllowed():
        action.kind==='weiyang-elevator'?eligibleWeiyangElevator().some(a=>sameElevatorIntent(a,action.intent)):
        action.kind==='sky-wing'?action.intent.action==='launch'&&canReturnByWing():
        action.kind==='flight'&&(action.intent.action==='place'?starportPart()===action.intent.part:
          (action.intent.action==='ignite'||action.intent.action==='launch')&&departureFromStarport()===action.intent.action),
      allowFirstShaftWinch: a=>winchSourceReady(a)&&sameWinchOffer(a,presence.firstShaftWinchOffer),
      allowZodiacAction: intent=>sameZodiacIntent(intent,eligibleZodiac()?.intent),
      allowUndergroundDeparture: a=>sameUndergroundDeparture(a,preparedDeparture)&&
        departureSourceReady(a)&&pendingTransferDomain===a.targetDomain&&portalLease?.ready()===true&&
        protectedTargetReady(a.kind,a.targetDomain,a.foot,portalLease),
      allowProtectedArrival: a=>sameProtectedArrival(a,preparedProtectedArrival)&&
        !recoveringAuthority&&!document.hidden&&!deviceWasLost&&pendingTransferDomain===a.targetDomain&&
        portalLease?.ready()===true&&protectedTargetReady(a.receipt?.kind,a.targetDomain,a.foot,portalLease),
      onStatus: (status, detail) => {
        chat.setConnected(status==='connected'||status==='polling');
        if (status === 'error') say(state, `连接错误：${detail ?? ''}`);
        if (status !== 'connected' && status !== 'polling') {
          recoveringAuthority = true;
          coveredWarmAbort?.abort();normalWarmup.cancel();
          portalAbort?.abort();
          input.release('presence-disconnected');
        }
      },
      onSelfJoin: info => {
        const changedAuthority = streamedDomain !== info.worldDomain || joinedRevision !== info.worldRevision || recoveringAuthority;
        streamedDomain = info.worldDomain;
        joinedRevision = info.worldRevision;
        state.restoreJoin={domain:info.worldDomain,revision:info.worldRevision,foot:info.restoredWorldFoot?{...info.restoredWorldFoot}:null,restored:!!info.restoredWorldFoot};
        recoveringAuthority = false;
        firstFallSettling=info.restoredWorldFoot&&(firstFallOwner||normalMountain)&&isFirstFallWater(info.worldDomain,info.restoredWorldFoot)?{revision:info.worldRevision,ack:false}:undefined;
        if (changedAuthority || info.restoredWorldFoot) {
          groundingMode = hostGroundingMode(info.worldDomain, info.worldRevision, !!info.restoredWorldFoot);
        }
        if (changedAuthority) {
          coveredWarmAbort?.abort();normalWarmup.cancel();
          if (info.restoredWorldFoot) portalLease?.commit({domainId: info.worldDomain, ...info.restoredWorldFoot});
          releasePortalLease();
          state.domainWorksets.clear(); worldGroundReady = false;
        }
        sim.setDomainId(streamedDomain);
        say(state, `已入镇 #${info.id}（${info.clientLedGuestMotion ? 'client-led' : 'server-led'}，rev ${info.worldRevision}）`);
        // A server-restored durable checkpoint repositions the player (the
        // ONLY non-local landing source; ordinary walking never teleports).
        if (info.restoredWorldFoot) {
          sim.teleport(info.restoredWorldFoot);
          sim.restoreHeading(info.restoredWorldFoot.yaw);
          worldGroundReady = false;
        }
      },
      onAnnounce: text => say(state, text),
      onCableLineChanged:line=>{if(line===1)frontRepairArt.present(presence.getCableLineState(1));else upperParts?.present(presence.getCableLineState(2));},
      onEvent: event => {
        if(event.kind==='fireworks'&&plazaShow.accept(event,presence.cableServerNow()??Date.now()))return;
        const passport=readSummitPassportReply(event);
        if(passport){
          passportProgress=passport.progress;
          if(passivePassportRead&&passport.action==='status'){passivePassportRead=false;return;}
          say(state,passport.result==='ok'?'护照进度已由服务端确认。':'护照请求未受理：'+passport.result);
          return;
        }
        const f=event.foot as {east:number;north:number;height:number}|undefined;
        if(firstFallSettling?.bedSentAt!==undefined&&event.type==='world-domain-foot'&&event.domain===presence.currentDomain&&event.revision===firstFallSettling.revision&&f&&isFirstFallBed(presence.currentDomain,f))firstFallSettling.ack=true;
        // Normal foot acknowledgements are high-frequency state, not player messages.
        if(event.type==='world-domain-foot')return;
        if(event.type==='crater-workshop-state')return;
        if(event.type==='crater-workshop-receipt'){say(state,event.accepted?'工坊操作已由服务端确认。':'工坊未受理：'+String(event.reason??'状态变化'));return;}
        const detail = event as { reason?: unknown; certified?: unknown };
        say(state, `event: ${String(event.kind ?? event.type ?? 'unknown')}` +
          (detail.reason !== undefined ? ' / ' + String(detail.reason) : '') +
          (detail.certified !== undefined ? ' / certified=' + String(detail.certified) : ''));
      },
      onChat: event => {chat.receive(event);say(state, `${event.name}：${event.text}`);},
      onRejection: event => {
        if(event.kind==='space-mission-departure'){
          const reason=event.reason==='unavailable'?'远征服务暂不可用':
            event.reason==='unconfirmed-foot'?'当前位置尚未由服务器确认，请站稳后重试':
            event.reason==='mission-active'?'当前远征已经开始':
            event.reason==='console-or-orbital-prerequisite'?'请完成轨道准备并靠近远征导航控制台':
            '远征出发未获服务器确认';
          say(state,reason);return;
        }
        say(state, `请求被拒（${event.kind}：${event.reason}）`);
      },
      onMotionCorrection: foot => sim.teleport(foot),
      onWorldDomainTransferAccepted: reply => {
        const campCommit=originalMineRecoveryCommitMatches(preparedProtectedArrival,streamedDomain,joinedRevision,reply);
        if((campCommit||originalFerryCommitMatches(preparedProtectedArrival,streamedDomain,joinedRevision,reply))&&portalLease?.ready()&&portalLease.commit({domainId:reply.domain,...reply.landing})){
          normalWarmup.cancel();joinedRevision=reply.revision;groundingMode='authoritative';input.release(campCommit?'camp-landing':'ferry-landing');
          sim.setDomainId(reply.domain);sim.teleport(reply.landing);sim.restoreHeading(reply.landing.yaw);
          previousStreamPose={east:reply.landing.east,north:reply.landing.north,height:reply.landing.height};
          streamElapsedSeconds=0;lastStreamFrame=-12;worldGroundReady=false;releasePortalLease();return;
        }
        // Server acceptance is the only source of this transition. Keep the
        // source foot/workset resident while the target landing obtains real S.
        const sourceScope = loader.getSpatialScopeAt(streamedDomain, sim.pose.east, sim.pose.north, sim.pose.height);
        const targetScope = loader.getSpatialScopeAt(reply.domain, reply.landing.east,
          reply.landing.north, reply.landing.height);
        const accepted = state.domainWorksets.accept({
          sourceDomain: streamedDomain,
          sourceFoot: { east: sim.pose.east, north: sim.pose.north, height: sim.pose.height, ...sourceScope },
          targetDomain: reply.domain,
          ...(targetScope ? { targetFoot: { east: reply.landing.east, north: reply.landing.north,
            height: reply.landing.height, ...targetScope } } : {}),
        });
        // A duplicate, stale, same-domain, or otherwise invalid accepted event
        // must not partially mutate the local authority view. The transfer
        // state machine owns the only commit point for the visual/physics host.
        if (!accepted) {
          // The server has already committed; reconcile via its resume
          // handshake instead of locally inventing a source rollback.
          recoveringAuthority = true;
          input.release();
          presence.recoverAuthority();
          say(state, `域转场已获服务器接受但本地事务不匹配，恢复权威检查点。`);
          return;
        }
        normalWarmup.cancel();
        streamedDomain = reply.domain;
        joinedRevision = reply.revision;
        groundingMode = 'authoritative';
        firstFallSettling=firstFallOwner&&preparedProtectedArrival?.receipt?.kind==='first-shaft'&&isFirstFallWater(reply.domain,reply.landing)?{revision:reply.revision,ack:false}:undefined;
        const seamless=walkingSeamPending&&Math.hypot(sim.pose.east-reply.landing.east,sim.pose.north-reply.landing.north,sim.pose.height-reply.landing.height)<=.035;
        seamHandshakeInput=seamless&&presence.initialTransportHandshakeOnly?{domain:reply.domain,revision:reply.revision}:undefined;
        if(!seamless)input.release('non-walking-transfer');
        sim.setDomainId(reply.domain);
        sim.teleport(reply.landing);
        // Only the first descent is a new arrival. Reconnects and other transfers
        // retain the authoritative saved heading; the landing foot is unchanged.
        if(!seamless)sim.restoreHeading(firstFallSettling&&firstFallExitYaw!==undefined?firstFallExitYaw:reply.landing.yaw);
        previousStreamPose = { east: reply.landing.east, north: reply.landing.north, height: reply.landing.height };
        streamElapsedSeconds = 0;
        lastStreamFrame = -12;
        worldGroundReady = false;
      },
      onRosterChange: () => { /* avatars re-sync each frame from snapshots */ },
    });
    state.presence = presence;
    presence.connect();
    host.deferCleanup(() => presence.close());
    // The original protected transport owner overrides ordinary walk input.
    // Keep the accepted source support mounted; flight positions only guide P.
    // The existing server continues to validate every original control intent.
    const pilotHostOwner=()=>!coverActive&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&
      !pendingTransferDomain&&!state.domainWorksets.pending&&worldGroundReady&&
      admittedDomains.has(presence.currentDomain)?presence.legacyTransportControlOwner:undefined;
    const paintPilot=createPilotHud(pilotPanel);
    const pilotControlsAllowed=()=>input.state.active&&pilotHostOwner()!==undefined;
    // Accepted X01 mission scene. It renders only the server projection and
    // issues a lease; without a mounted, identity-matched lease the pilot input
    // stays unarmed, so a snapshot alone can never authorize flight.
    const missionScene=createX01MissionScene(host.app,containers,e=>say(state,'宇宙场景未就绪：'+String(e)),pcSpaceResources);
    let announcedMissionTerminal='';
    host.deferCleanup(()=>missionScene.dispose());
    // Space controls never reuse the walking keys: they are captured only while
    // the accepted mission owns input and a matching scene lease is mounted.
    const onSpaceKeyDown=(e:KeyboardEvent)=>{
      if(e.repeat||!presence.spaceMissionLocked)return;
      if(!missionInput.armed()&&!missionInput.keyDown(e.code))return;
      if(missionInput.keyDown(e.code))e.preventDefault();
    };
    const onSpaceKeyUp=(e:KeyboardEvent)=>{if(presence.spaceMissionLocked)missionInput.keyUp(e.code);};
    const onSpaceGesture=(e:PointerEvent)=>{
      if(!presence.spaceMissionLocked||!e.isTrusted)return;
      if(missionScene.lease(presence.spaceMissionView))missionInput.arm();
    };
    window.addEventListener('keydown',onSpaceKeyDown);
    window.addEventListener('keyup',onSpaceKeyUp);
    canvas.addEventListener('pointerdown',onSpaceGesture);
    host.deferCleanup(()=>{missionInput.disarm();window.removeEventListener('keydown',onSpaceKeyDown);
      window.removeEventListener('keyup',onSpaceKeyUp);canvas.removeEventListener('pointerdown',onSpaceGesture);});
    const missionInput=createSpaceMissionInput({
      owner:()=>presence.spaceMissionView,
      scene:()=>missionScene.lease(presence.spaceMissionView),
      allowed:()=>presence.spaceMissionLocked&&!coverActive&&!disposed&&!document.hidden&&!recoveringAuthority&&!deviceWasLost,
      send:pilot=>presence.controlSpaceMission(pilot)===true,
      release:()=>presence.releaseSpaceMission()===true,
    });
    const touchPointer=matchMedia('(pointer: coarse)');
    const missionTouchControls=createSpaceMissionTouchControls(document.getElementById('space-mission-controls'),missionInput,
      ()=>touchPointer.matches);
    host.deferCleanup(()=>missionTouchControls.destroy());
    const pilotInput=createLegacyPilotInput({owner:()=>presence.legacyTransportControlOwner,
      allowed:pilotControlsAllowed,send:i=>presence.controlLegacyTransport(i),release:()=>presence.releaseLegacyTransport()});
    const onPilotKeyDown=(e:KeyboardEvent)=>{
      if(coverActive||e.repeat||!acceptsGameplayKey(e,canvas)||!presence.legacyTransportControlOwner||
        !/^(Key[ADWS]|Digit[123])$/.test(e.code))return;
      input.resumeFromUserGesture();
      if(pilotInput.keyDown(e.code))e.preventDefault();
    };
    const onPilotKeyUp=(e:KeyboardEvent)=>{pilotInput.keyUp(e.code);};
    const onPilotGesture=(e:PointerEvent)=>{
      if(!coverActive&&e.isTrusted&&presence.legacyTransportControlOwner){input.resumeFromUserGesture();pilotInput.arm();}
    };
    const onThrottle=(e:MouseEvent)=>{
      if(coverActive||!e.isTrusted||!(e.target instanceof Element)||!presence.legacyTransportControlOwner)return;
      const mode=e.target.closest<HTMLButtonElement>('button[data-throttle]')?.dataset.throttle;
      if(mode!=='off'&&mode!=='cruise'&&mode!=='full')return;
      input.resumeFromUserGesture();pilotInput.throttle(mode);
    };
    window.addEventListener('keydown',onPilotKeyDown);
    window.addEventListener('keyup',onPilotKeyUp);
    canvas.addEventListener('pointerdown',onPilotGesture);
    pilotPanel?.addEventListener('click',onThrottle);
    host.deferCleanup(()=>{
      pilotInput.disarm();
      window.removeEventListener('keydown',onPilotKeyDown);
      window.removeEventListener('keyup',onPilotKeyUp);
      canvas.removeEventListener('pointerdown',onPilotGesture);
      pilotPanel?.removeEventListener('click',onThrottle);
    });
    // Blur/hidden/pagehide release the original authority control lease.
    const winchSourceReady=(a:WinchOffer)=>{
      if(coverActive||disposed||recoveringAuthority||deviceWasLost||document.hidden||presence.currentDomain!=='west'||!admittedDomains.has('west')||
        presence.legacyTransportLocked||pendingTransferDomain||state.domainWorksets.pending||!worldGroundReady||!sim.pose.grounded||a.busy||winchAnchors.length!==1||westWell&&!westWell.live())return false;
      const s=a.sourceFoot,p=sim.pose,h=a.handle,w=winchAnchors[0]!;
      if(Math.hypot(p.east-s.east,p.north-s.north,p.height-s.height)>.035||
         certifiedPortalFoot('west',p)===undefined||certifiedPortalFoot('west',s)===undefined)return false;
      const chunk=loader.getChunkStatesAt('west',h.east,h.north,h.height).find(c=>c.chunkId===w.chunkId&&c.state==='mounted');
      const root=host.app.root.findByName(w.instanceId);
      if(!chunk||!root||!root.enabled)return false;
      const local=new Vec3(...enToRender(w.position)),world=root.getWorldTransform().transformPoint(local);
      return Math.hypot(world.x-h.east,-world.z-h.north,world.y-h.height)<=.025;
    };
    const eligibleWinch=()=>{
      const a=presence.firstShaftWinchOffer;return a&&winchSourceReady(a)?a:undefined;
    };
    const winchInput=createFirstShaftWinchInput({offer:()=>input.state.active?eligibleWinch():undefined,send:a=>presence.holdFirstShaftWinch(a),
      release:()=>presence.releaseFirstShaftWinch(),now:()=>performance.now(),
      schedule:(f,ms)=>{const timer=window.setTimeout(f,ms);return ()=>window.clearTimeout(timer); }});
    const pumpArt=()=>loader.getSlot(originalRiverNearChunk)?.mounted?.roots.find(r=>r.name===originalRiverPumpRoot);
    const pumpOffer=()=>{
      if(presence.currentDomain!==secondShaftDomain||coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending||!worldGroundReady||sim.needsEscape)return;
      const root=pumpArt();
      return originalPumpOffer({domain:presence.currentDomain,view:presence.undergroundPump,pose:sim.pose,locked:presence.legacyTransportLocked,
        certified:()=>certifiedPortalFoot(presence.currentDomain,sim.pose)!==undefined,
        mounted:node=>!!root?.enabled&&root.findByName(node)?.enabled===true});
    };
    const pumpInput=createOriginalPumpInput({offer:()=>input.state.active?pumpOffer()?.intent:undefined,view:()=>presence.undergroundPump,
      send:i=>presence.requestUndergroundPump(i),release:i=>presence.releaseUndergroundPump(i),now:()=>performance.now(),
      schedule:(f,ms)=>{const timer=window.setTimeout(f,ms);return ()=>window.clearTimeout(timer);}});
    let winchPointer:number|undefined;
    const stopWinch=()=>{winchInput.stop();pumpInput.stop();winchPointer=undefined;};
    const releaseProtectedControls = () => {
      iceSlide.stop();
      presence.releaseSpaceMission();
      stopWinch();
      const wasArmed=pilotInput.armed();pilotInput.disarm();
      if(!wasArmed)presence.releaseLegacyTransport();
    };
    host.deferCleanup(releaseOnTouchRotation(() => { input.release(); releaseProtectedControls(); }));
    const onProtectedVisibility = () => { if (document.hidden) releaseProtectedControls(); };
    const onProtectedEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') releaseProtectedControls(); };
    window.addEventListener('blur', releaseProtectedControls);
    window.addEventListener('keydown', onProtectedEscape);
    document.addEventListener('visibilitychange', onProtectedVisibility);
    const onProtectedLeave=(event:PointerEvent)=>{if(event.pointerType!=='touch'&&event.pointerType!=='pen')releaseProtectedControls();};
    const onProtectedFocus=(event:FocusEvent)=>{if(event.target!==canvas&&event.target!==document.body)releaseProtectedControls();};
    document.addEventListener('focusin',onProtectedFocus);
    canvas.addEventListener('pointerleave', onProtectedLeave);
    host.deferCleanup(() => {
      window.removeEventListener('blur', releaseProtectedControls);
      window.removeEventListener('keydown', onProtectedEscape);
      document.removeEventListener('visibilitychange', onProtectedVisibility);
      document.removeEventListener('focusin',onProtectedFocus);
      canvas.removeEventListener('pointerleave', onProtectedLeave);
    });
    const officeContactHeight=(domain:string,p:{east:number;north:number;height?:number})=>domain==='town'&&p.height!==undefined&&officeSelection&&loader.getSlot('uw.c.legacy.town-office')?.mounted
      ?originalOfficeContactHeight({...p,height:p.height},support):undefined;
    const zodiacDropReady=(p:StarStoneLocation,dropped=false)=>!disposed&&!deviceWasLost&&!recoveringAuthority&&
      p.layer===presence.currentDomain&&admittedDomains.has(p.layer)&&
      (certifiedPortalFoot(p.layer,p)!==undefined||dropped&&officeContactHeight(p.layer,p)!==undefined);
    const eligibleZodiac=()=>{
      const view=presence.zodiacActivity;
      if(!view)return;
      if(coverActive||disposed||document.hidden||recoveringAuthority||deviceWasLost||!worldGroundReady||!sim.pose.grounded||
        presence.legacyTransportLocked||pendingTransferDomain||state.domainWorksets.pending||!admittedDomains.has(presence.currentDomain))return;
      const p=sim.pose;
      const crystalRoot=loader.getSlot(originalCrystalChunk)?.mounted?.roots.find(r=>r.name===originalCrystalDynamicRoot);
      const monkeyReady=()=>presence.currentDomain===originalCrystalDomain&&presence.originalCrystalGate==='open'&&originalCrystalMonkeyAtOrigin(view)&&
        loader.getSlot(originalCrystalChunk)?.state==='mounted'&&crystalRoot?.findByName('r30-monkey-seat/stone')?.enabled===true;
      const offer=findZodiacAction(view,{layer:presence.currentDomain,east:p.east,north:p.north,height:p.height},
        (point,id,kind)=>(kind==='story'&&id==='goat'&&xiaoweiStory.ready(point)||kind==='drop'&&zodiacDrops.has(id)||kind==='site'&&id==='ox'&&zodiacOx.ready(point)||(kind==='site'||kind==='prepare-site')&&(id==='dragon'||id==='rabbit'||id==='pig'||id==='snake'||id==='horse'||id==='rooster'||id==='dog')&&zodiacDrops.originReady(id,point,kind==='prepare-site')||kind==='ring'&&zodiacOffice.ready(point,kind)||id==='mouse'&&(kind==='site'||kind==='prepare-site')&&zodiacOffice.ready(point,kind)||id==='tiger'&&(kind==='site'||kind==='prepare-site')&&zodiacTiger.ready(point)||kind==='site'&&id==='monkey'&&monkeyReady())&&zodiacDropReady(point,kind==='drop'),presence.townEnvironment?.epochMs,site=>site.id==='monkey'&&monkeyReady());
      // Most frames are nowhere near an activity. Never traverse the full S
      // index for an offer that already failed original distance/source gates.
      if(!offer)return;
      const dropped=offer.intent.action==='pickup'&&view.stones.some(s=>s.id===offer.intent.id&&s.phase==='dropped');
      return zodiacDropReady({...p,layer:presence.currentDomain},dropped)?offer:undefined;
    };
    // Actual installed front repair fixture anchors, surveyed from the
    // original mounted policy (including its footprint relocation). The
    // geometry regression checks these against the real server builder.
    // These are UI proximity only; no authority is granted by the client.
    function cableRepairStep() {
      const p=sim.pose,line=presence.currentDomain==='summit'?2:1;
      if(!p.grounded||presence.currentDomain!==(line===1?'town':'summit')||!worldGroundReady||coverActive||disposed||document.hidden||recoveringAuthority||deviceWasLost||pendingTransferDomain||state.domainWorksets.pending||presence.legacyTransportLocked)return;
      const s=presence.getCableLineState(line);if(!s)return;
      const at=(a:{east:number;north:number})=>Math.hypot(p.east-a.east,p.north-a.north)<=2.24&&(line!==1||certifiedPortalFoot('town',p)!==undefined);
      if(line===2){
        const site=upperSite(p,s.stage,()=>certifiedPortalFoot('summit',p)!==undefined,()=>loader.getChunkStatesAt('summit',p.east,p.north,p.height).some(c=>c.chunkId==='original-upper-workshop-r1'&&c.state==='mounted'&&c.runtime.colliders>0));
        if(site==='release')return {label:'E · 解锁山顶缆车',send:()=>presence.sendSummitCableRelease()};
        if(site!=='repair')return;
      }
      const step=line===1&&s.stage==='dormant'&&at(originalFrontRepairAnchors.brake)?{label:'E · 撞击唤醒缆车',event:{kind:'wake',impact:'snowball'}}:
        s.stage==='one-station'?repairStep(s,line===1?originalFrontRepairAnchors:upperRepairAnchors,at):undefined;
      if(step)return {label:step.label,send:()=>presence.sendCableRepair(line,step.event)};
    }
    function cableRepairAction() {
      const step = cableRepairStep();
      if (!step) return false;
      if (!step.send()) { say(state, '缆车修复请求未发送：连接未就绪。'); return false; }
      say(state, step.label.replace('E · ', '') + '：等待服务端确认。');
      return true;
    }
    function eligibleCableDock(){
      const offer=presence.cableDockOffer;
      if(!offer||coverActive||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      const ride=presence.cableRideState;
      if(ride.pending||ride.recovery)return;
      if(offer.action==='board'){
        const p=sim.pose,a=offer.anchor;
        if(presence.legacyTransportLocked||!worldGroundReady||!p.grounded||Math.hypot(p.east-a.east,p.north-a.north)>.5||Math.abs(p.height-a.height)>.15||certifiedPortalFoot(offer.domain,p)===undefined)return;
      }else if(!ride.ride||ride.ride.line!==offer.line||ride.ride.cabin!==offer.cabin)return;
      return certifiedPortalFoot(offer.domain,offer.anchor)!==undefined?offer:undefined;
    }
    const passportSites=[
      ['mountain','cloud-stamp',306,659,347,'云台护照盖章','cloudStamped'],
      ['summit','summit-stamp',350,1674,800,'山顶护照盖章','summitStamped'],
      ['summit','register-summit',362.5,1690,800,'山顶护照登记','summitRegistered'],
      ['summit','claim-wing',366.62,1692.10,800,'领取雪翼','snowWingClaimed'],
    ] as const;
    const passportOffer=()=>{
      const p=sim.pose,domain=presence.currentDomain;
      if(!worldGroundReady||!p.grounded)return;
      const near=passportSites.find(([d,,e,n,h,,done])=>d===domain&&!passportProgress?.[done]&&
        Math.abs(p.height-h)<.15&&Math.hypot(p.east-e,p.north-n)<.72);
      return near&&certifiedPortalFoot(domain,p)!==undefined?near:undefined;
    };
    const rack=createFittedStarportAssemblySite({east:324,north:657,height:347});
    const rackPartName:Record<StarportAssemblyPart,string>={'snow-wing':'雪翼',booster:'助推器','navigation-core':'导航芯'};
    const starportPreview=createStarportPreviewLease(async signal=>{
      await trySkyIntake(performance.now());
      signal.throwIfAborted();
      if(!originalSkySelection)throw Error('sky metadata not yet ready');
      return loader.stageWorkset([originalSkyChunk],signal);
    });
    const leaveStarport=()=>starportPreview.clear();
    const onStarportVisibility=()=>{if(document.hidden)leaveStarport();};
    document.addEventListener('visibilitychange',onStarportVisibility);
    host.deferCleanup(()=>{document.removeEventListener('visibilitychange',onStarportVisibility);leaveStarport();});
    const starportSource=()=>normalMountain&&!coverActive&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&!pendingTransferDomain&&
      !presence.legacyTransportLocked&&worldGroundReady&&sim.pose.grounded&&streamedDomain==='mountain'&&presence.currentDomain==='mountain';
    const canReturnByWing=()=>normalMountain&&presence.currentDomain==='sky'&&streamedDomain==='sky'&&
      !coverActive&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&!pendingTransferDomain&&!state.domainWorksets.pending&&
      !presence.legacyTransportLocked&&worldGroundReady&&sim.pose.grounded&&
      skyWingDepartureOffer(presence.legacyTransportState.wing,presence.domainRevisionValue,sim.pose)&&
      certifiedPortalFoot('sky',sim.pose)!==undefined;
    const nearRunway=()=>Math.hypot(sim.pose.east-originalCloudRunwayStart.east,sim.pose.north-originalCloudRunwayStart.north,sim.pose.height-originalCloudRunwayStart.height)<=1;
    const departureFromStarport=()=>{
      if(!starportSource()||(!nearRunway()&&Math.hypot(sim.pose.east-324,sim.pose.north-657)>5))return;
      return starportDepartureOffer(presence.legacyTransportState.flight,{domain:presence.currentDomain,revision:presence.domainRevisionValue,
        foot:sim.pose,certifiedGround:certifiedPortalFoot('mountain',sim.pose)!==undefined,sourceMounted:true,
        skyArrivalMounted:starportPreview.ready(),rack,runwayStart:originalCloudRunwayStart});
    };
    const starportPart=()=>{
      const p=sim.pose;
      if(presence.currentDomain!=='mountain'||!worldGroundReady||!p.grounded||Math.hypot(p.east-324,p.north-657)>5)return;
      const view=presence.legacyTransportState.flight;
      if(view?.domainRevision!==presence.domainRevisionValue)return;
      const part=view.assembly?.carried.find(part=>{
        const site=rack.sockets[part];
        return rack.approachable(p,site)&&Math.hypot(p.east-site.east,p.north-site.north,p.height-site.height)<=rack.reach;
      });
      return part&&certifiedPortalFoot('mountain',p)!==undefined?part:undefined;
    };
    const oreArt=createOriginalWorkfaceOre(host.app.root,containers,e=>say(state,'原矿石显示未就绪：'+String(e)));
    const lateOreArt=createOriginalWorkfaceOre(host.app.root,containers,e=>say(state,'原星尘显示未就绪：'+String(e)),originalWaterlineSite);
    host.deferCleanup(oreArt.dispose);host.deferCleanup(lateOreArt.dispose);
    const workfaceVisible=()=>{
      const p=sim.pose;
      return presence.currentDomain==='underground/mine'&&Math.hypot(p.east+52.73,p.north-165.84)<9&&
        loader.getSlot('original-lower-return-mine-cut')?.state==='mounted';
    };
    const waterlineVisible=()=>{const p=sim.pose,f=originalWaterlineSite.face;return presence.currentDomain==='underground/mine'&&Math.hypot(p.east-f.east,p.north-f.north)<8&&
      loader.getSlot('original-lower-return-mine-cut')?.state==='mounted'&&!!loader.getSlot('original-lower-return-mine-cut')?.mounted?.roots.some(r=>r.name==='original-mine-waterline-props.scene');};
    const mineOreOffer=()=>{
      const p=sim.pose,offer=!p.grounded?undefined:workfaceVisible()?originalOreIntent(presence.originalOreView,p,oreArt.shown):
        waterlineVisible()?originalOreIntent(presence.waterlineOreView,p,lateOreArt.shown,originalWaterlineSite):undefined;
      return offer&&certifiedPortalFoot('underground/mine',p)!==undefined?offer:undefined;
    };
    const snakeArt=new Map(originalCreatureIds.map(id=>[id,createOriginalSnakeArt(id,host.app.root,containers,e=>say(state,'原矿井生物未就绪：'+String(e)))]));
    const mineCreatureScope=createOriginalMineCreatureScope(snakeArt);
    host.deferCleanup(mineCreatureScope.dispose);
    const nearbySnake=(id:OriginalSnakeId)=>{
      const a=presence.originalCreature(id),p=sim.pose;
      if(!a?.hits||presence.currentDomain!=='underground/mine'||Math.hypot(a.east-p.east,a.north-p.north)>14||loader.getSlot('original-lower-return-mine-cut')?.state!=='mounted')return {};
      const terrain=support.query({east:a.east,north:a.north,domainId:'underground/mine',heightH:-90.8,maxDrop:.5})?.topH;
      // Only display approved original creatures on their reviewed original
      // floor. A small snake may move somewhere a standing player cannot.
      // This table never supplies a player support or movement decision.
      if(terrain!==undefined)return {a,h:terrain};
      const x=Math.round((a.east-actorFloor.x0)/actorFloor.step),z=Math.round((a.north-actorFloor.n0)/actorFloor.step);
      const row=actorFloor.rows[z]?.find(([l,r])=>x>=l&&x<=r);
      return row?{a,h:row[2]/100}:{};
    };
    const snowActionRay=new Ray(),snowGatherRay=new Ray();
    const snakeOffer=(aimedSnowOnly=false)=>{
      if(presence.currentDomain!=='underground/mine'||!presence.originalSnakeViews.length)return;
      const p=sim.pose;
      if(!p.grounded||certifiedPortalFoot('underground/mine',p)===undefined)return;
      if(aimedSnowOnly)snowActionRay.set(camera.getPosition(),camera.forward);
      return originalCreatureIds.find(id=>{
        const {a,h}=nearbySnake(id),snow=meleeSpecies(id)==='snow-clump';if(!a||!(snow?(presence.originalSnow?.ammo??0)>0:a.pickaxe)||!a.hits||h===undefined||!snakeArt.get(id)?.visible())return false;
        const de=a.east-p.east,dn=a.north-p.north,d=Math.hypot(de,dn);
        return d<=(snow?9:2.2)&&d>=.01&&Math.abs(h-p.height)<=.37&&(de*Math.sin(p.yaw)+dn*Math.cos(p.yaw))/d>=Math.cos(.32)&&
          (!aimedSnowOnly||snow&&snakeArt.get(id)?.aimed(snowActionRay));
      });
    };
    const deepOffer=(dispatch=false,donateStored=false)=>{
      if(sim.needsEscape||!worldGroundReady||presence.legacyTransportLocked)return;
      const domain=presence.currentDomain,p=sim.pose,d=camera.forward;
      return originalDeepInteraction({domain,pose:p,view:presence.undergroundDeepGameplay,
        certified:()=>certifiedPortalFoot(domain,p)!==undefined,
        cameraDirection:{east:d.x,north:-d.z,height:d.y},
        requestId:()=>dispatch?crypto.randomUUID():'display-only',donateStored,
        mounted:(node,at)=>loader.getChunkStatesAt(domain,at.east,at.north,at.height).some(c=>
          c.state==='mounted'&&loader.getSlot(c.chunkId)?.mounted?.roots.some(r=>{
            const e=r.findByName(node);return r.enabled&&!!e&&e.enabled;
          })===true)
      });
    };
    const crystalWinchOffer=()=>{
      const stage=presence.originalCrystalGate,p=sim.pose;
      if(!stage||presence.currentDomain!=='underground/mine'||!p.grounded||!nearMineWinch(p)||!certifiedPortalFoot('underground/mine',p)||!loader.getSlot('original-lower-return-mine-cut')?.mounted?.roots.some(r=>r.name==='original-crystal-gate-winch.scene'))return;
      return {stage,cleared:presence.originalSnakeViews.length===28&&presence.originalSnakeViews.every(v=>v.hits===0)};
    };
    const snowSiteOffer=()=>{
      if(!sim.pose.grounded||presence.currentDomain!=='underground/mine'||!certifiedPortalFoot('underground/mine',sim.pose))return;
      if(!loader.getSlot('original-lower-return-mine-cut')?.mounted?.roots.some(r=>r.name==='original-mine-snow-sources.scene'))return;
      const site=offeredSnowSite(presence.originalSnow,sim.pose);if(!site)return;
      const reach=originalSnowGatherRay(site,sim.pose,snowGatherRay);
      return reach!==undefined&&![...snakeArt.values()].some(art=>art.aimed(snowGatherRay,reach))?site:undefined;
    };
    // Do not let a snow source override the aimed live creature when the
    // player already has ammunition. Ground aim still offers gathering.
    const mineEncounterOffer=()=>{
      const site=snowSiteOffer(),creature=snakeOffer(!!site);
      return creature?{creature}:site?{site}:undefined;
    };
    const minePickaxeOffer=()=>{
      const site=presence.undergroundPickaxeOffer,p=sim.pose;
      return site&&p.grounded&&Math.hypot(p.east-site.east,p.north-site.north)<=undergroundCampPickaxe.horizontalReach&&
        Math.abs(p.height-site.height)<=undergroundCampPickaxe.verticalReach&&certifiedPortalFoot('underground/mine',p)!==undefined;
    };
    const atPlazaStand=()=>plazaFireworksOffer(presence.currentDomain,sim.pose,()=>certifiedPortalFoot('town',sim.pose)!==undefined);
    const windowStandReady=(east:number,north:number,height:number)=>certifiedPortalFoot('town',{east,north,height})!==undefined;
    const windowOffer=()=>legacyFinal&&presence.currentDomain==='town'&&sim.pose.grounded&&worldGroundReady&&
      !presence.legacyTransportLocked&&!deviceWasLost&&!recoveringAuthority&&!sim.needsEscape&&certifiedPortalFoot('town',sim.pose)!==undefined
      ?originalWindows.offer(sim.pose,windowStandReady):undefined;

    const craterOffer=()=>{
      if(!presence.craterWorkshopAvailable||!worldGroundReady)return;
      const p=sim.pose,offer=craterWorkshops.offer(p,presence.craterWorkshopDisplay);
      return offer&&certifiedPortalFoot('west',p)!==undefined?offer:undefined;
    };
    const craterPackHud=createCraterWorkshopHud(document.getElementById('crater-workshop-pack'),action=>{
      if(coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending||!worldGroundReady||!sim.pose.grounded||!presence.craterWorkshopAvailable||!presence.craterWorkshopDisplay||certifiedPortalFoot('west',sim.pose)===undefined)return false;
      if(action.kind==='operate'&&craterOffer()?.site.id!==action.station)return false;
      return presence.requestCraterWorkshop(action,sim.pose.pitch);
    });
    host.deferCleanup(craterPackHud.dispose);
    const ferryArt=()=>loader.getSlot(originalFerryChunk)?.mounted?.roots.find(r=>r.name===originalFerryRoot);
    let ferrySpeculationEnd=0;
    const ferryOffer=()=>{
      if(coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      const domain=presence.currentDomain,p=sim.pose;
      return originalFerryOffer({domain,view:presence.undergroundFerry,locked:presence.legacyTransportLocked,foot:p,
        certified:()=>worldGroundReady&&!sim.needsEscape&&certifiedPortalFoot(domain,p)!==undefined,
        artReady:()=>!!ferryArt()?.enabled});
    };
    const operateFerry=async(offer:NonNullable<ReturnType<typeof ferryOffer>>)=>{
      if(!offer.target)return presence.requestUndergroundFerry(offer.intent);
      const domain=presence.currentDomain,revision=presence.domainRevisionValue;
      const current=()=>!disposed&&!recoveringAuthority&&!document.hidden&&!deviceWasLost&&presence.currentDomain===domain&&presence.domainRevisionValue===revision&&presence.undergroundFerry?.revision===offer.intent.expectedRevision&&!presence.legacyTransportLocked&&!!ferryArt()?.enabled;
      pendingTransferDomain=domain;input.release();let sent=false;
      try{
        const ready=await prepareDomainTarget(domain,offer.target,current,'ferry');
        if(!ready||!current()||!worldGroundReady||!sim.pose.grounded||sim.needsEscape||certifiedPortalFoot(domain,sim.pose)===undefined)return false;
        sent=presence.requestUndergroundFerry(offer.intent);
        if(sent)ferrySpeculationEnd=performance.now()+8000;
        return sent;
      }finally{pendingTransferDomain=undefined;if(!sent)releasePortalLease();}
    };
    const originalTrailOffer=()=>{
      const p=sim.pose;
      const s=townLightTrail.offer(presence.currentDomain,p,legacyFinal&&worldGroundReady&&p.grounded&&!presence.legacyTransportLocked&&!sim.needsEscape);
      return s&&certifiedPortalFoot('town',p)!==undefined?s:undefined;
    };
    const dreamHud=createSkyDreamHud(document.getElementById('sky-dream-dialogue')!,()=>input.release(),action=>presence.requestSkyDream(action));
    host.deferCleanup(dreamHud.dispose);
    readWeiyangElevator=()=>presence.currentDomain==='weiyang-hub'&&!deviceWasLost?presence.weiyangElevator:undefined;
    const elevatorArt=createOriginalWeiyangElevatorArt(host.app.root);
    const eligibleWeiyangElevator=()=>{
      if(presence.currentDomain!=='weiyang-hub'||streamedDomain!=='weiyang-hub'||coverActive||disposed||deviceWasLost||recoveringAuthority||document.hidden||pendingTransferDomain||state.domainWorksets.pending)return [];
      const frame=readWeiyangElevator();
      return weiyangElevatorOffers(frame,sim.pose,worldGroundReady&&sim.pose.grounded&&certifiedPortalFoot('weiyang-hub',sim.pose)!==undefined);
    };
    // The mounted native cockpit is the actual source visual root. Never
    // pretend a static berth root moved merely because a packet has a tick.
    const x01PilotView=()=>{
      const p=presence.d09Fleet,near=fleetNear,launch=presence.spaceMissionPrelaunchView;
      if(!pcSpaceResources||!p?.ready||!near||near.ship!=='expedition'||near.epoch!==p.epoch||near.domainRevision!==p.domainRevision||
        !presence.spaceMissionSeated&&!launch||launch&&!near.movingReady)return false;
      const root=fleetRoot('expedition',X01_COCKPIT_VIEW.root);if(!root)return false;
      const origin=root.getPosition(),height=X01_COCKPIT_VIEW.height+(launch?.heightDelta??0);
      if(Math.hypot(origin.x-X01_COCKPIT_VIEW.east,origin.z+X01_COCKPIT_VIEW.north)>.02||Math.abs(origin.y-height)>.05)return false;
      const eye=X01_COCKPIT_VIEW.eyeOffset;
      camera.setPosition(origin.x+eye.x,origin.y+eye.y,origin.z+eye.z);
      camera.setEulerAngles(-5,0,0);return true;
    };
    const eligibleSpaceMissionDeparture=(): 'seat'|'depart'|undefined=>{
      const near=fleetNear,p=presence.d09Fleet;
      if(!pcSpaceResources||presence.currentDomain!=='weiyang-hub'||!near||near.ship!=='expedition'||!p?.ready||p.ship!==near.ship||p.epoch!==near.epoch||p.domainRevision!==near.domainRevision||!fleetRoot(near.ship,d09NativeShipLeaf(near.ship))||
        !worldGroundReady||!sim.pose.grounded||sim.needsEscape||presence.legacyTransportLocked||!certifiedPortalFoot('weiyang-hub',sim.pose)||
        Math.hypot(sim.pose.east-x01CockpitFoot.east,sim.pose.north-x01CockpitFoot.north)>.18||Math.abs(sim.pose.height-x01CockpitFoot.height)>.025)return;
      return presence.spaceMissionDepartable?'depart':presence.spaceMissionSeatable?'seat':undefined;
    };
    const elevatorHud=createWeiyangElevatorHud(intent=>presence.requestLegacyTransport({kind:'weiyang-elevator',intent}),()=>input.release());
    host.deferCleanup(()=>{elevatorArt.dispose();elevatorHud.dispose();});
    const dreamRoot=()=>loader.getSlot(originalSkyChunk)?.mounted?.roots.find(r=>r.name===originalSkyChunk+'.scene');
    const dreamOffer=()=>presence.currentDomain==='sky'&&worldGroundReady&&sim.pose.grounded&&
      !presence.legacyTransportLocked&&!dreamHud.open()&&certifiedPortalFoot('sky',sim.pose)!==undefined?
      originalSkyDreamOffer(dreamRoot(),presence.skyDreamState,sim.pose):undefined;
    const iceSlideLive=()=>legacyFinal&&presence.currentStatus==='connected'&&presence.currentDomain==='town'&&streamedDomain==='town'&&
      !disposed&&!coverActive&&!startupRecovery&&!document.hidden&&!deviceWasLost&&!recoveringAuthority&&!presence.legacyTransportLocked&&
      !pendingTransferDomain&&!state.domainWorksets.pending&&worldGroundReady&&!sim.needsEscape&&
      loader.getSlot('ice-palace')?.state==='mounted';
    const certifyIceSlideFoot=(foot:{east:number;north:number;height:number})=>certifiedPortalFoot('town',foot)!==undefined;
    const icePuzzleProjection=originalIcePuzzleEnabled?createOriginalIcePalacePuzzleProjection(support,()=>presence.icePuzzleView):undefined;
    if(icePuzzleProjection)host.deferCleanup(()=>icePuzzleProjection.dispose());
    const icePuzzleOffer=()=>{
      const p=presence.icePuzzleView;
      if(!icePuzzleProjection?.ready()||!p?.offer||!iceSlideLive()||!sim.pose.grounded||!certifiedPortalFoot('town',sim.pose))return;
      const label=p.offer.kind==='push'?'E · 推雪块':p.offer.kind==='key'?'E · 拾取冰钥匙':'E · 以冰钥匙开启';
      return {intent:p.offer,label};
    };
    const iceRiteOffer=()=>{
      const p=presence.icePalaceRiteView;
      if(!p||p.busy||!iceSlideLive()||loader.getSlot(originalIcePalaceCoreChunk)?.state!=='mounted'||!sim.pose.grounded||!certifiedPortalFoot('town',sim.pose))return;
      const labels:Record<IcePalaceRite,string>={lever:p.state.frozen?'E · 关闭镜湖冰窗':'E · 开启镜湖冰窗',harvest:'E · 采收冰晶碎片',solstice:'E · 完成冬至仪式'};
      const rites:IcePalaceRite[]=['lever','harvest','solstice'];
      const rite=rites.find(r=>atIcePalaceRite(r,sim.pose)&&(r==='lever'?p.state.leverAvailable:r==='harvest'?p.state.harvestAvailable:p.state.solsticeRite==='ready'));
      return rite?{rite,label:labels[rite]}:undefined;
    };
    const d09FleetOffer=()=>{
      const p=presence.d09Fleet,near=fleetNear;
      if(!near||!p?.ready||p.ship!==near.ship||p.epoch!==near.epoch||p.domainRevision!==near.domainRevision||presence.nativeD09FleetJoinSerial!==near.joinSerial||!p.gate?.offer||
        p.gate.revision!==near.presentation.revision()||!fleetRoot(near.ship,d09NativeShipLeaf(near.ship))||!worldGroundReady||!sim.pose.grounded||sim.needsEscape||
        presence.legacyTransportLocked||coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      if(!certifiedPortalFoot('weiyang-hub',sim.pose))return;
      const name={'interceptor':'截击舰','escort':'护卫舰','expedition':'远征舰','transport-engineering':'工程运输舰'}[near.ship];
      return {intent:{ship:near.ship,epoch:near.epoch,action:p.gate.offer,expectedRevision:p.gate.revision},label:'E · '+name+(p.gate.offer==='open'?'开启舱门':'关闭舱门')};
    };
    const d09Offer=()=>{
      const p=presence.d09Expedition;
      if(!d09NativeSelected||!p?.offer||d09Presentation?.revision()!==p.revision||d09PresentationRevision!==p.domainRevision||
        !d09Root(d09NativeExpeditionLeaf)||!worldGroundReady||!sim.pose.grounded||sim.needsEscape||presence.legacyTransportLocked||coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      if(!certifiedPortalFoot('weiyang-hub',sim.pose))return;
      return {intent:{ship:'expedition' as const,action:p.offer,expectedRevision:p.revision},label:'E · 远征舰'+(p.offer==='open'?'开启舱门':'关闭舱门')};
    };
    const d07ServiceOffer=()=>{
      if(mobileD09Preparing())return;
      const p=presence.d07Service;
      if(!d07ServiceSelected||!p?.offer||d07ServicePresentation?.revision()!==p.revision||d07ServicePresentationRevision!==p.domainRevision||
        !serviceLeafIds.every(d07Root)||!worldGroundReady||!sim.pose.grounded||sim.needsEscape||presence.legacyTransportLocked||coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      if(!certifiedPortalFoot('weiyang-hub',sim.pose))return;
      const name={west:'西门',inner:'内气闸',outer:'外气闸'}[p.offer.gate];
      return {intent:p.offer,label:'E · '+name+({balance:'平衡压力',open:'复核气压后开启',close:'关闭'} as const)[p.offer.action]};
    };
    const d07Offer=()=>{
      const p=presence.d07Joint;
      if(!d07NativeSelected||!p?.offer||d07Presentation?.revision()!==p.revision||d07PresentationRevision!==p.domainRevision||
         !d07Root('df2-joint-left')||!d07Root('df2-joint-right')||!worldGroundReady||!sim.pose.grounded||sim.needsEscape||
         presence.legacyTransportLocked||coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return;
      if(!certifiedPortalFoot('weiyang-hub',sim.pose))return;
      return {intent:{action:p.offer,expectedRevision:p.revision},label:'E · '+({balance:'平衡气闸压力',open:'复核气压后开启',close:'关闭气闸'} as const)[p.offer]};
    };
    const triggerInteraction = () => {
      if (coverActive || startupRecovery || disposed || document.hidden || deviceWasLost || recoveringAuthority || pendingTransferDomain || state.domainWorksets.pending) return false;
      if(dreamHud.open())return true;
      const nativeFleet=d09FleetOffer();if(nativeFleet){input.release();if(!presence.requestD09Fleet(nativeFleet.intent))say(state,'舱门操作未受理，请在原位等待复核。');return true;}
      const nativeExpedition=d09Offer();if(nativeExpedition){input.release();if(!presence.requestD09Expedition(nativeExpedition.intent))say(state,'舱门操作未受理，请在原位等待复核。');return true;}
      const nativeService=d07ServiceOffer();if(nativeService){input.release();if(!presence.requestD07Service(nativeService.intent))say(state,'服务气闸未受理，请在原位等待复核。');return true;}
      const nativeJoint=d07Offer();if(nativeJoint){input.release();if(!presence.requestD07Joint(nativeJoint.intent))say(state,'气闸操作未受理，请在原位等待复核。');return true;}
      const elevatorOffers=eligibleWeiyangElevator();
      if(elevatorOffers.length){if(elevatorOffers.length===1){input.release();presence.requestLegacyTransport({kind:'weiyang-elevator',intent:elevatorOffers[0]});}else input.release();return true;}
      if(presence.tourOffer&&(presence.tourOffer==='exit'||worldGroundReady&&sim.pose.grounded&&certifiedPortalFoot('town',sim.pose)!==undefined)&&presence.requestTourRide())return true;
      if (cableRepairAction()) return true;
      const cable=eligibleCableDock();
      if(cable){
        void presence.requestCableRide(cable.action,cable.line,cable.cabin).then(r=>{
          if(r.kind!=='accepted')say(state,'缆车未受理：请在站台等候下一班。');
        }).catch(e=>say(state,'缆车请求异常：'+String(e)));
        return true;
      }
      const ferry=ferryOffer();if(ferry){void operateFerry(ferry).then(sent=>{if(!sent)say(state,'渡船请求未受理。');}).catch(e=>say(state,'渡船请求异常：'+String(e)));return true;}
      if(presence.legacyTransportLocked){
        const a=eligibleProtectedArrival();
        if(!a)return false;
        void requestProtectedArrival(a).then(reply=>{
          if(reply.kind==='rejected')say(state,'运输抵达未通过：'+reply.reason);
        }).catch(error=>say(state,'运输抵达异常：'+String(error)));
        return true;
      }
      if(!worldGroundReady)return false;
      const icePuzzle=icePuzzleOffer();if(icePuzzle&&!iceSlide.active()){if(!presence.requestIcePuzzle(icePuzzle.intent))say(state,'冰宫机关请求未发送。');return true;}
      const iceRite=iceRiteOffer();if(iceRite&&!iceSlide.active()){if(!presence.requestIcePalaceRite(iceRite.rite))say(state,'冰宫操作未发送，请在原处稍候。');return true;}
      if(iceSlide.active()){iceSlide.stop();return true;}
      if(iceSlide.start(sim.pose,iceSlideLive(),certifyIceSlideFoot)){say(state,'坐稳，沿冰滑道滑到底');return true;}
      const pump=pumpOffer();if(pump){if(pump.intent.hold)return false;if(!presence.requestUndergroundPump(pump.intent))say(state,'泵房操作未受理。');return true;}
      if(dreamOffer()){if(!presence.requestSkyDream('begin'))say(state,'居民暂未回应。');return true;}
      const workshop=craterOffer();
      if(workshop){if(!presence.requestCraterWorkshop({kind:'operate',station:workshop.site.id},sim.pose.pitch))say(state,'工坊请求未发送。');return true;}
      if(atPlazaStand()){
        const seed=crypto.getRandomValues(new Uint32Array(1))[0]!;
        if(!presence.sendEvent(JSON.stringify({type:'event',kind:'fireworks',seed,theme:'ice-blue'})))say(state,'烟花请求未发出：连接未就绪。');
        return true;
      }
      const deep=deepOffer(true);if(deep){if(!presence.requestUndergroundDeepGameplay(deep.intent))say(state,'地下操作未受理。');return true;}
      const lever=crystalWinchOffer();if(lever?.stage==='closed'&&lever.cleared){presence.requestOriginalCrystalWinch();return true;}
      const mineEncounter=mineEncounterOffer(),site=mineEncounter?.site;if(site){presence.requestMineSnow({action:'snow-combat',operation:'gather',siteId:site});return true;}
      const snake=mineEncounter?.creature;if(snake){const f=camera.forward;const sent=meleeSpecies(snake)==='snow-clump'?presence.requestMineSnow({action:'snow-combat',operation:'throw',direction:{east:f.x,north:-f.z,height:f.y}}):presence.requestOriginalSnake(snake);if(!sent)say(state,"原矿井攻击未发送。");return true;}
      const mineral=mineOreOffer();
      if(mineral){
        if(!presence.requestOriginalOre(mineral))say(state,'矿石操作未发送。');
        return true;
      }
      if(minePickaxeOffer()){
        if(!presence.requestUndergroundPickaxe())say(state,'镐子领取请求未发送。');
        return true;
      }
      if(canReturnByWing()){
        if(!presence.requestLegacyTransport({kind:'sky-wing',intent:{action:'launch'}}))say(state,'雪翼返航请求未发送。');
        return true;
      }
      const launchAction=departureFromStarport();
      if(launchAction){
        if(!presence.requestLegacyTransport({kind:'flight',intent:{action:launchAction}}))say(state,'飞行请求未发送。');
        return true;
      }
      const part=starportPart();
      if(part){
        if(!presence.requestLegacyTransport({kind:'flight',intent:{action:'place',part}}))say(state,'装配请求未发送。');
        return true;
      }
      const passport=passportOffer();
      if(passport){
        passivePassportRead=false;
        if(!presence.sendSummitPassport(passport[1]))say(state,'连接未就绪，护照请求未发送。');
        return true;
      }
      const departure=eligibleUndergroundDeparture();
      if(departure){
        void requestUndergroundDeparture(departure).then(sent=>say(state,sent?'运输请求已发送，等待原服务端裁定。':'运输目标或起点未就绪。')).catch(error=>say(state,'运输请求异常：'+String(error)));
        return true;
      }
      const portal = orbitalDoor()??crystalDoor()??depthDoor()??findReadyDomainPortal(loader.getPortals(presence.currentDomain), presence.currentDomain, portalSourceStillReady);
      if (portal) {
        void requestPortalTransfer(portal).then(reply => {
          if (reply.kind === 'rejected') say(state, '入口未通过：' + reply.reason);
        }).catch(error => say(state, '入口异常：' + String(error)));
        return true;
      }
      const x01Offer=eligibleSpaceMissionDeparture();
      if(x01Offer){
        input.release();
        if(x01Offer==='seat'){if(presence.requestSpaceSeat())say(state,'驾驶位就座请求已发送，等待真实舱室复核…');}
        else if(presence.requestSpaceDeparture())say(state,'远征出发请求已发送，等待服务端裁定…');
        return true;
      }
      const zodiac=eligibleZodiac();
      if(zodiac){
        const {action,id,revision}=zodiac.intent;
        const intent=action==='prepare'||action==='pickup'
          ?prepareQ1FormalActivityIntent({semanticId:'zodiac.stone.pickup',operation:action,stone:id,revision})
          :prepareQ1FormalActivityIntent({semanticId:'zodiac.stone.deposit',operation:action,stone:id,revision});
        // The Q1 adapter translates only; FormalPresenceClient still re-reads
        // the current mounted offer and owns authenticated dispatch.
        const queued=!!intent&&sameZodiacIntent(intent.args[0],zodiac.intent)&&presence.requestZodiacAction(intent.args[0]);
        if(queued)say(state,'星石请求已发送，等待原服务端裁定。');
        return queued;
      }
      if (presence.currentDomain !== 'town') return false;
      const binding = state.nearbyInteraction;
      if(!binding){
        const trail=originalTrailOffer();
        if(trail&&townLightTrail.activate(trail.id,'town',sim.pose,true)){
          const progress=townLightTrail.progress();say(state,trail.label+'已点亮 · '+progress.lit+' / '+progress.total+'（本机记忆）');return true;
        }
        const opened=windowOffer()?originalWindows.interact(sim.pose,windowStandReady):undefined;
        if(opened){say(state,opened.open?'窗户已打开':'窗户已关闭');return true;}
      }
      if (!binding || binding.actionId !== 'bell-start') return false;
      const queued = presence.requestBellStart();
      say(state, queued ? '钟楼铃场请求已发送，等待服务器权限裁定…' : '铃场请求未发送：当前Presence连接不可用。');
      return queued;
    };
    const donateForgeStock=()=>{
      if(coverActive||startupRecovery||disposed||document.hidden||deviceWasLost||recoveringAuthority||pendingTransferDomain||state.domainWorksets.pending)return false;
      const offer=deepOffer(true,true);if(!offer)return false;
      if(!presence.requestUndergroundDeepGameplay(offer.intent))say(state,'公账捐赠请求未发送。');
      return true;
    };
    const interactDown = (event: KeyboardEvent) => {
      if (!acceptsGameplayKey(event,canvas) || event.repeat || event.code !== 'KeyE' || !state.input.state.active) return;
      if(event.isTrusted&&(event.target===canvas||event.target===document.body)&&pumpOffer()?.intent.hold){if(pumpInput.begin())event.preventDefault();return;}
      if(event.isTrusted&&(event.target===canvas||event.target===document.body)&&eligibleWinch()){
        if(winchInput.begin())event.preventDefault();return;
      }
      // Launch only from the exhibition console domain; the authority still
      // re-checks the certified foot, the earned orbital read and the console.
      if ((event.shiftKey&&donateForgeStock())||triggerInteraction()) event.preventDefault();
    };
    window.addEventListener('keydown', interactDown);
    host.deferCleanup(() => window.removeEventListener('keydown', interactDown));
    const onSceneInteract=(event:MouseEvent)=>{
      if(!event.isTrusted||sceneInteract?.hidden)return;
      input.resumeFromUserGesture();
      if(event.shiftKey&&!coarsePointer.matches&&donateForgeStock())return;
      if(!sceneInteract?.textContent?.startsWith('E · 捐入公账 '))triggerInteraction();
    };
    sceneInteract?.addEventListener('click', onSceneInteract);
    host.deferCleanup(() => sceneInteract?.removeEventListener('click', onSceneInteract));
    const winchDown=(event:PointerEvent)=>{
      if(!event.isTrusted||event.button!==0||!shaftWinch||shaftWinch.hidden||winchInput.active()||pumpInput.active())return;
      input.resumeFromUserGesture();
      if(pumpOffer()?.intent.hold?pumpInput.begin():winchInput.begin()){
        winchPointer=event.pointerId;shaftWinch.setPointerCapture?.(event.pointerId);event.preventDefault();
      }
    };
    const onForgeDonateClick=(event:MouseEvent)=>{
      if(event.isTrusted&&coarsePointer.matches&&!shaftWinch?.hidden)donateForgeStock();
    };
    shaftWinch?.addEventListener('click',onForgeDonateClick);
    host.deferCleanup(()=>shaftWinch?.removeEventListener('click',onForgeDonateClick));
    const winchUp=(event:PointerEvent)=>{if(event.pointerId===winchPointer)stopWinch();};
    const winchKeyUp=(event:KeyboardEvent)=>{if(event.code==='KeyE'&&winchPointer===undefined)stopWinch();};
    window.addEventListener('keyup',winchKeyUp);
    shaftWinch?.addEventListener('pointerdown',winchDown);
    for(const type of ['pointerup','pointercancel','lostpointercapture','pointerleave'] as const)shaftWinch?.addEventListener(type,winchUp);
    host.deferCleanup(()=>{
      stopWinch();window.removeEventListener('keyup',winchKeyUp);
      shaftWinch?.removeEventListener('pointerdown',winchDown);
      for(const type of ['pointerup','pointercancel','lostpointercapture','pointerleave'] as const)shaftWinch?.removeEventListener(type,winchUp);
    });

    const remotes = new RemoteAvatarHost(host.app.root);
    let remoteActorsRevision=-1;
    host.deferCleanup(() => remotes.clear());
    const debugSlice=Object.assign(state,{get x01Scene(){return {diagnostics:missionScene.diagnostics(),lease:!!missionScene.lease(presence.spaceMissionView),camera:{...camera.getPosition()}};}});
    Object.defineProperties(debugSlice,{groundTrace:{get:()=>groundTrace.slice()},worldGroundReady:{get:()=>worldGroundReady},groundingMode:{get:()=>groundingMode},streamedDomain:{get:()=>streamedDomain},pendingWorkset:{get:()=>state.domainWorksets.pending}});
    // Same-visit A/B keeps the real guest transport ticket and light rig unchanged.
    if(localMineRockMode==='proof')Object.defineProperty(debugSlice,'daotSetMineRockProof',{
      value:(on:boolean)=>{mineRockRequested=on===true;},
    });
    (window as unknown as { __uw4Slice?: SliceState }).__uw4Slice = debugSlice;
    (window as unknown as { __uw4Perf?: { summary: () => PerfSummary & { streaming: typeof state.streaming.frameBudgetSummary;
      residency: ContainerRegistry['residencyDiagnostics'];
      residencyHistory: ContainerRegistry['residencyHistory'];
      assetLoad: ContainerRegistry['assetLoadDiagnostics'];
      assetNetwork: ContainerRegistry['assetNetworkDiagnostics'];
      support: SupportIndex['diagnostics'];
      world: { chunks: number; mounted: number; blocked: number; failed: number; sceneEntities: number; colliders: number; blockers: number;
        chunkStates: Array<{ chunkId: string; domainId: string; state: string; lod: number; sceneEntities: number; colliders: number; blockers: number }> };
      shaderWarmup: ShaderWarmupResult | null;
      network: FormalPresenceClient['networkDiagnostics']; mobileQuality?:unknown }; reset: () => void } }).__uw4Perf = {
      summary: () => {
        const world = loader.report();
        return { ...sampler.summarize(host.backend, render.software),
          streaming: state.streaming.frameBudgetSummary,
          residency: containers.residencyDiagnostics,
          residencyHistory: containers.residencyHistory,
          assetLoad: containers.assetLoadDiagnostics,
          assetNetwork: containers.assetNetworkDiagnostics,
          support: support.diagnostics,
          world: { chunks: world.structural.chunks, mounted: world.runtime.chunks,
            blocked: world.chunks.filter((chunk) => chunk.state === 'blocked').length,
            failed: world.chunks.filter((chunk) => chunk.state === 'failed').length,
            sceneEntities: world.runtime.sceneEntities, colliders: world.runtime.colliders,
            blockers: world.chunks.reduce((count, chunk) => count + chunk.runtime.blockers, 0),
            chunkStates: world.chunks.map((chunk) => ({ chunkId: chunk.chunkId,
              domainId: chunk.domainId, state: chunk.state,
              lod: chunk.runtime.lod, sceneEntities: chunk.runtime.sceneEntities,
              colliders: chunk.runtime.colliders, blockers: chunk.runtime.blockers })) },
          shaderWarmup: state.shaderWarmup, network: presence.networkDiagnostics,
          mobileQuality:state.mobileQuality&&{decision:state.mobileQuality.decision,actual:state.mobileQuality.controller?.diagnostics()} };
      },
      reset: () => { sampler.reset(); streaming.resetDiagnostics(); containers.resetDiagnostics(); },
    };
    const certifiedPortalFoot = (domainId: string, foot: DomainPortalBinding['targetFoot']): number | undefined => {
      if (foot.height === undefined) return undefined;
      const scope = loader.getSpatialScopeAt(domainId, foot.east, foot.north, foot.height);
      if (!scope) return undefined;
      for (const key of ['frameId', 'roomId', 'layerId'] as const) {
        if (foot[key] !== undefined && foot[key] !== scope[key]) return undefined;
      }
      if (!loader.hasTraversableChunkAt(domainId, foot.east, foot.north, foot.height + 0.12)) return undefined;
      const query = { east: foot.east, north: foot.north, domainId,
        ...(scope.roomId ? { roomId: scope.roomId } : {}),
        ...(scope.layerId ? { layerId: scope.layerId } : {}) };
      return exactPortalLanding(foot.height, (heightH, maxDrop) => support.query({ ...query, heightH, maxDrop }),
        height => !support.bodyBlocked({ ...query, standH: height, supportHeight: height, radius: 0.27 }));
    };
    // Original continuous terrain is not a DomainLoader chunk. Only resume
    // an already accepted checkpoint here; authored portal/arrival checks
    // still require their original mounted workset.
    const restoredWestApproachHeight=()=>{
      const saved=presence.restoredWorldFoot,foot=sim.pose,id=westApproachSurfaceId;
      if(!saved||!id||presence.currentDomain!=='town'||presence.legacyTransportLocked||
        saved.east!==foot.east||saved.north!==foot.north||saved.height!==foot.height)return;
      const query={east:foot.east,north:foot.north,domainId:'town'};
      return exactPortalLanding(foot.height,(heightH,maxDrop)=>{
        const hit=support.query({...query,heightH,maxDrop});
        return hit?.surfaceId===id?hit:undefined;
      },height=>!support.bodyBlocked({...query,standH:height,supportHeight:height,radius:.27}));
    };
    const orbitalDoor=()=>normalMountain&&!disposed&&!deviceWasLost&&!document.hidden&&!recoveringAuthority&&!presence.legacyTransportLocked&&worldGroundReady?
      originalOrbitalDoor(presence.currentDomain,sim.pose,sim.pose.grounded,(domain,p)=>certifiedPortalFoot(domain,p)!==undefined):undefined;
    const depthDoor=()=>normalMountain&&palaceStateReady()?originalDepthPortal({domain:presence.currentDomain,foot:sim.pose,grounded:sim.pose.grounded,locked:presence.legacyTransportLocked,
      admitted:domain=>domain===secondShaftDomain?!!installedRiverBanks:domain===firstDepthLink?depthIndexed.has(domain)&&depthIndexed.has(cityDomain)&&!!installedRiverBanks:domain===secondDepthLink?depthIndexed.has(domain)&&depthIndexed.has(cityDomain)&&depthIndexed.has(originalPalaceDomain):depthIndexed.has(domain),sourceReady:portalSourceStillReady}):undefined;
    const crystalDoor=(sourceReady:(p:DomainPortalBinding)=>boolean=portalSourceStillReady)=>{
      const v=presence.undergroundDeepGameplay;
      if(!normalMountain||!worldGroundReady||!v)return;
      return originalCrystalDoor({domain:presence.currentDomain,stage:v.crystalStage,crossing:v.crystalCrossing,
        indexed:crystalIndexed&&lowerReturnReady,mineMouthReady:crystalMouth.ready(),grounded:sim.pose.grounded,
        locked:presence.legacyTransportLocked,foot:sim.pose,sourceReady});
    };
    const portalSourceStillReady = (portal: DomainPortalBinding): boolean => {
      // Re-read the private server offer after asynchronous target preparation.
      // Do not allow an authored threshold alone to authorize a crystal transfer.
      if(portal.portalId.startsWith('original-crystal/')&&crystalDoor(()=>true)?.portalId!==portal.portalId)return false;
      if((portal.portalId==='original-s1-to-docking'||portal.portalId==='original-docking-to-s1')&&orbitalDoor()?.portalId!==portal.portalId)return false;
      if (disposed || document.hidden || recoveringAuthority || presence.legacyTransportLocked || !worldGroundReady || !sim.pose.grounded || deviceWasLost || presence.currentDomain !== portal.fromDomain) return false;
      if (!withinPortalReach(portal, sim.pose)) return false;
      const currentScope = loader.getSpatialScopeAt(portal.fromDomain, sim.pose.east, sim.pose.north, sim.pose.height);
      const anchorScope = loader.getSpatialScopeAt(portal.fromDomain, portal.sourceAnchor.east,
        portal.sourceAnchor.north, portal.sourceAnchor.height ?? sim.pose.height);
      if (!currentScope || !anchorScope) return false;
      for (const key of ['frameId', 'roomId', 'layerId'] as const) {
        if (portal.sourceAnchor[key] !== undefined
          && (portal.sourceAnchor[key] !== currentScope[key] || portal.sourceAnchor[key] !== anchorScope[key])) return false;
        if (currentScope[key] !== anchorScope[key]) return false;
      }
      if (certifiedPortalFoot(portal.fromDomain, { ...sim.pose, ...currentScope }) === undefined) return false;
      if (certifiedPortalFoot(portal.fromDomain, portal.sourceAnchor) === undefined) return false;
      return true; // the unchanged inclusive reach predicate was checked first
    };
    const poolBedReady=(lease?:PreparedWorkset)=>certifyFirstFallBed(firstFallOwner,support,f=>certifiedPortalFoot(f.domainId,f)!==undefined,lease);
    const protectedTargetReady=(kind:string|undefined,domain:string,foot:DomainPortalBinding['targetFoot'],lease:PreparedWorkset)=>{
      if(kind==='lift'&&domain===secondShaftDomain&&!secondShaftArrivalMounted(lease.chunkIds,loader.getSlot(secondShaftChunk)?.mounted?.roots))return false;
      if(kind==='reconnect-fire'&&!(domain==='underground/mine'&&lease.chunkIds.includes(campRecoveryChunk)||domain===originalPalaceDomain&&originalPalaceRecoveryFootMatches(foot)&&lease.chunkIds.includes(originalPalaceChunk)))return false;
      if(kind==='first-shaft')return foot.height!==undefined&&isFirstFallWater(domain,{...foot,height:foot.height})&&(!normalMountain||lease.chunkIds.includes(lowerReturnChunks[0]))&&poolBedReady(lease);
      return foot.height!==undefined&&lease.query({domainId:domain,...foot,height:foot.height})&&certifiedPortalFoot(domain,foot)!==undefined;
    };
    const prepareDomainTarget = async (targetDomain:string,foot:DomainPortalBinding['targetFoot'],validateSource:()=>boolean,kind?:string): Promise<boolean> => {
      if (disposed || recoveringAuthority || deviceWasLost || document.hidden || !validateSource() || !admittedDomains.has(targetDomain) || foot.height === undefined) return false;
      if(targetDomain==='sky'&&presence.currentDomain==='weiyang-hub'&&!originalSkySelection){
        await trySkyIntake(performance.now());
        if(!originalSkySelection||!validateSource())return false;
      }
      if(targetDomain==='weiyang-hub'&&!weiyangIndexed){
        await tryWeiyangIntake(performance.now());
        if(!weiyangIndexed||!validateSource())return false;
      }
      if(kind==='first-shaft'&&(!firstFallOwner||normalMountain&&!lowerReturnReady||!isFirstFallWater(targetDomain,{...foot,height:foot.height})))return false;
      const targetScope = loader.getSpatialScopeAt(targetDomain,foot.east,foot.north,foot.height);
      if (!targetScope) return false;
      for (const key of ['frameId', 'roomId', 'layerId'] as const) {
        if (foot[key] !== undefined && foot[key] !== targetScope[key]) return false;
      }
      const targetFoot = { ...foot, ...targetScope, height: foot.height, domainId: targetDomain };
      const controller = new AbortController();
      portalAbort = controller;
      preparingPortal = controller;
      const current = () => !disposed && !recoveringAuthority && !deviceWasLost && !document.hidden
        && portalAbort === controller && !controller.signal.aborted && validateSource();
      const timer = setTimeout(() => controller.abort(), 20_000);
      const endLoading = sampler.beginLoading();
      // Only the explicit A/B mode may cover an ordinary, authenticated transition.
      // The existing preparation lease/input lock still decides if travel is legal.
      const coverTarget=coveredPrewarmEnabled&&!!loadingCover&&!coverActive&&!kind&&targetDomain!==presence.currentDomain;
      if(coverTarget)normalWarmup.cancel();
      const restoreAuto=host.app.autoRender,restoreNext=host.app.renderNextFrame;
      const restoreLabel=loadingCoverStatus?.textContent??'';
      if(coverTarget&&loadingCover){
        coverActive=true;coveredWarmAbort=controller;loadingCover.hidden=false;input.release();
        host.app.autoRender=false;host.app.renderNextFrame=false;
        if(loadingCoverStatus)loadingCoverStatus.textContent='正在准备目标区域…';
      }
      try {
        while (streamBusy && !controller.signal.aborted) await new Promise(resolve => setTimeout(resolve, 16));
        if (!current()) return false;
        const ids = loader.getChunkStatesAt(targetDomain, targetFoot.east, targetFoot.north, targetFoot.height).map(c => c.chunkId);
        if(kind==='first-shaft'&&isFirstFallWater(targetDomain,targetFoot)&&(!firstFallOwner||!ids.includes(firstFallOwner)))return false;
        if (!ids.length) return false;
        // A same-domain dock can already be loading in the ordinary background
        // stream. Don't reject the first tap, and don't steal its active V/S.
        if(kind==='ferry'&&!await waitForOriginalFerryWorkset(()=>ids.some(id=>{
          const slot=loader.getSlot(id);
          return !!slot?.inFlight||!!slot?.mounted&&slot.state!=='mounted';
        }),current))return false;
        const lease = retainCurrentPortalLease(await loader.stageWorkset(ids, controller.signal), current);
        if (!lease) return false;
        portalLease = lease;
        state.report = loader.report();
        syncTerrainLeases(new Set(state.report.chunks.filter(chunk => chunk.state === 'mounted').map(chunk => chunk.chunkId)));
        const stillReady=()=>current()&&lease.ready()&&protectedTargetReady(kind,targetDomain,targetFoot,lease);
        if(!stillReady())return false;
        if(coverTarget){
          const started=performance.now(),revision=presence.domainRevisionValue;
          try {
            const prepared=await render.warmCoveredMountedDelta({signal:controller.signal,timeoutMs:2500,maxSteps:24,
              isLoadingCovered:()=>coverActive&&!!loadingCover&&!loadingCover.hidden&&!input.state.active&&!disposed
                &&!document.hidden&&!deviceWasLost&&!recoveringAuthority&&portalAbort===controller
                &&presence.domainRevisionValue===revision&&lease.ready()});
            state.transitionPrewarm={domain:targetDomain,status:'fenced',steps:prepared.steps.length,wallMs:prepared.wallMs};
          }catch(error){
            // GPU warm-up is an optimization, never a new permission gate.
            state.transitionPrewarm={domain:targetDomain,status:'fallback',wallMs:performance.now()-started};
            if(current())say(state,'跨区增量预热未确认，恢复原渲染：'+String(error));
          }
        }
        return stillReady();
      } catch (error) {
        say(state, '目标工作集未就绪：' + String(error));
        return false;
      } finally {
        clearTimeout(timer);
        if (preparingPortal === controller) preparingPortal = undefined;
        if(coverTarget&&coveredWarmAbort===controller){
          coveredWarmAbort=undefined;coverActive=false;
          if(!disposed){host.app.autoRender=restoreAuto;host.app.renderNextFrame=restoreNext;input.release();}
          if(loadingCover)loadingCover.hidden=true;
          if(loadingCoverStatus)loadingCoverStatus.textContent=restoreLabel;
        }
        endLoading();
      }
    };
    const releaseRejectedTarget=(targetDomain:string)=>{
      // An ambiguous commit is resolved by the original durable checkpoint.
      if(recoveringAuthority||presence.currentDomain===targetDomain)return;
      releasePortalLease();
      syncTerrainLeases(new Set(loader.report().chunks.filter(chunk=>chunk.state==='mounted').map(chunk=>chunk.chunkId)));
    };
    const departureSourceReady=(a:UndergroundDepartureOffer)=>{
      if(recoveringAuthority||deviceWasLost||document.hidden||presence.legacyTransportLocked||!worldGroundReady||!sim.pose.grounded||
        !admittedDomains.has(a.targetDomain)||!presence.undergroundDepartureOffers.some(b=>sameUndergroundDeparture(a,b)))return false;
      const p=sim.pose,s=a.sourceFoot;
      return Math.hypot(p.east-s.east,p.north-s.north,p.height-s.height)<=.035&&
        certifiedPortalFoot(presence.currentDomain,p)!==undefined&&certifiedPortalFoot(presence.currentDomain,s)!==undefined;
    };
    const eligibleUndergroundDeparture=()=>{
      if(pendingTransferDomain||state.domainWorksets.pending)return;
      const ready=presence.undergroundDepartureOffers.filter(a=>departureSourceReady(a)&&
        (a.kind!=='return-shaft'||!normalMountain||returnVisualReady)&&
        (a.kind!=='first-shaft'||!normalMountain||lowerReturnReady&&westWell?.live()===true)&&
        (a.kind!=='first-shaft'||!!firstFallOwner&&isFirstFallWater(a.targetDomain,a.foot))&&
        loader.getSpatialScopeAt(a.targetDomain,a.foot.east,a.foot.north,a.foot.height));
      // Ambiguous actions never choose a different transport on the user's behalf.
      return ready.length===1?ready[0]:undefined;
    };
    const requestUndergroundDeparture=async(a:UndergroundDepartureOffer)=>{
      if(!sameUndergroundDeparture(a,eligibleUndergroundDeparture()))return false;
      pendingTransferDomain=a.targetDomain;input.release();
      let sent=false;
      try{
        const ready=await prepareDomainTarget(a.targetDomain,a.foot,()=>departureSourceReady(a),a.kind);
        if(!ready||!departureSourceReady(a))return false;
        preparedDeparture=a;
        sent=presence.requestUndergroundDeparture(a);
        return sent;
      }finally{
        pendingTransferDomain=undefined;
        if(!sent)releasePortalLease();
      }
    };
    const eligibleProtectedArrival=()=>{
      if(recoveringAuthority||deviceWasLost||document.hidden||pendingTransferDomain||state.domainWorksets.pending)return;
      const a=presence.protectedArrival;
      if(!a||!admittedDomains.has(a.targetDomain)||a.receipt?.kind==='first-shaft'&&(!firstFallOwner||!isFirstFallWater(a.targetDomain,a.foot))||!loader.getSpatialScopeAt(a.targetDomain,a.foot.east,a.foot.north,a.foot.height))return;
      return a;
    };
    const requestProtectedArrival=(a:ProtectedArrival)=>{
      if(!sameProtectedArrival(a,eligibleProtectedArrival()))
        return Promise.resolve({kind:'rejected' as const,requestId:'',reason:'protected-arrival-not-ready'});
      // The original arrival owner must be able to claim the target itself.
      if(a.targetDomain==='sky')leaveStarport();
      pendingTransferDomain=a.targetDomain;input.release();
      const current=()=>!recoveringAuthority&&!deviceWasLost&&!document.hidden?presence.protectedArrival:undefined;
      if(a.receipt?.kind==='ferry')return prepareOriginalFerryArrival(a,{
        readCurrent:current,
        prepare:async()=>{
          let ready=portalLease?.ready()===true&&protectedTargetReady('ferry',a.targetDomain,a.foot,portalLease)&&sameProtectedArrival(a,current());
          if(!ready){releasePortalLease();ready=await prepareDomainTarget(a.targetDomain,a.foot,()=>sameProtectedArrival(a,current()),'ferry');}
          if(ready)preparedProtectedArrival=a;return ready;
        },
        release:()=>{if(!recoveringAuthority)releasePortalLease();},
        request:()=>presence.requestProtectedArrival(a),
      }).finally(()=>{preparedProtectedArrival=undefined;pendingTransferDomain=undefined;});
      if(a.receipt?.kind==='reconnect-fire')return prepareOriginalMineRecovery(a,{
        readCurrent:current,
        prepare:async()=>{
          releasePortalLease();
          const ready=await prepareDomainTarget(a.targetDomain,a.foot,()=>sameProtectedArrival(a,current()),'reconnect-fire');
          if(ready)preparedProtectedArrival=a;
          return ready;
        },
        release:()=>{if(!recoveringAuthority)releasePortalLease();},
        request:()=>presence.requestProtectedArrival(a),
      }).finally(()=>{preparedProtectedArrival=undefined;pendingTransferDomain=undefined;});
      return requestPreparedProtectedArrival({
        worksets:state.domainWorksets,currentDomain:presence.currentDomain,expected:a,readCurrent:current,
        prepareTarget:async()=>{
          // Reuse the retained boarding lease if it still covers the exact
          // arrival. Otherwise release that speculation and prepare again.
          let ready=portalLease?.ready()===true&&protectedTargetReady(a.receipt?.kind,a.targetDomain,a.foot,portalLease)&&sameProtectedArrival(a,current());
          if(!ready){releasePortalLease();ready=await prepareDomainTarget(a.targetDomain,a.foot,()=>sameProtectedArrival(a,current()),a.receipt?.kind);}
          preparedDeparture=undefined;
          if(ready)preparedProtectedArrival=a;
          return ready;
        },
        releasePreparedTarget:()=>releaseRejectedTarget(a.targetDomain),
        request:()=>presence.requestProtectedArrival(a),
      }).finally(()=>{preparedProtectedArrival=undefined;pendingTransferDomain=undefined;});
    };
    const requestPortalTransfer = (portal: DomainPortalBinding,walkingSeam=false) => {
      if (deviceWasLost || recoveringAuthority || presence.legacyTransportLocked || pendingTransferDomain || state.domainWorksets.pending) {
        return Promise.resolve({ kind: 'rejected' as const, requestId: '', reason: 'transition-in-progress' });
      }
      pendingTransferDomain = portal.toDomain;
      walkingSeamPending=walkingSeam;
      if(!walkingSeam)input.release();
      const sourceScope = loader.getSpatialScopeAt(portal.fromDomain,
        sim.pose.east, sim.pose.north, sim.pose.height);
      return requestPreparedPortalTransfer({
        worksets: state.domainWorksets,
        currentDomain: presence.currentDomain,
        currentFoot: { east: sim.pose.east, north: sim.pose.north, height: sim.pose.height,
          ...(sourceScope?.frameId ? { frameId: sourceScope.frameId } : {}),
          ...(sourceScope?.roomId ? { roomId: sourceScope.roomId } : {}),
          ...(sourceScope?.layerId ? { layerId: sourceScope.layerId } : {}) },
        sourceReady: portalSourceStillReady(portal),
        portal,
        prepareTarget: () => prepareDomainTarget(portal.toDomain,portal.targetFoot,()=>portalSourceStillReady(portal),walkingSeam?'walking-seam':undefined),
        validateSource: () => portalSourceStillReady(portal),
        releasePreparedTarget: () => releaseRejectedTarget(portal.toDomain),
        request: domain => presence.requestWorldDomainTransfer(domain),
      }).finally(() => { pendingTransferDomain = undefined;walkingSeamPending=false; });
    };
    const requestPortalById = (portalId: string) => {
      const portal = loader.getPortals(presence.currentDomain).find(candidate => candidate.portalId === portalId);
      if (!portal) return Promise.resolve({ kind: 'rejected' as const, requestId: '', reason: 'unknown-authored-portal' });
      return requestPortalTransfer(portal);
    };
    (window as unknown as { __uw4Presence?: { chat: (t: string) => boolean; fireworks: () => boolean;
      bell: () => boolean; transfer: (portalId: string) => Promise<unknown> } }).__uw4Presence = {
      chat: text => presence.sendChat(text),
      fireworks: () => presence.requestFireworks(),
      bell: () => presence.requestBellStart(),
      transfer: requestPortalById,
    };
    host.deferCleanup(() => {
      const globals = window as unknown as Record<string, unknown>;
      delete globals.__uw4Slice;
      delete globals.__uw4Perf;
      delete globals.__uw4Presence;
    });

    // Registry indexing above is metadata-only. DomainLoader now streams only
    // the server's current domain and one bounded V+S transition per pump.
    state.report = loader.report();
    renderDiag(state);

    // Do not ground before the join selects the authoritative domain and foot.
    // The frame loop below waits for the matching mounted S.

    let frame = 0;
    const undergroundTripHud=createUndergroundTripHud();
    host.deferCleanup(()=>{if(tripHud)tripHud.hidden=true;});
    let previousTransportLocked = false;
    let streamBusy = false;
    const KEY = KeyboardMouseSource.keyCode;
    const ridgeStepper=createAuthoredRidgeStepper();
    const skyFrost=document.getElementById('sky-frost');
    const onUpdate = (dt: number) => {
      if (visibilityResumed) {
        previousStreamPose = { east: sim.pose.east, north: sim.pose.north, height: sim.pose.height };
        streamElapsedSeconds = 0;
        lastStreamFrame = -12;
        visibilityResumed = false;
      }
      if (pageVisible) streamElapsedSeconds += Number.isFinite(dt) && dt > 0 ? dt : 0;
      if (pageVisible&&!coverActive&&!startupRecovery) streaming.setFrameBudget(adaptiveBudget.observe(dt * 1000, true));
      const drain = state.streaming.drainFrame();
      if (pageVisible) sampler.recordStreamingFrame({ elapsedMs: drain.elapsedMs, overshootMs: drain.overshootMs,
        completed: drain.completed, failed: drain.failures.length, pending: state.streaming.pending });
      if(!coverActive&&!startupRecovery)input.update();
      // Client-led frame: real input -> local physics -> camera + publish.
      const walk = walkInputFrom(input.state, dt, KEY);
      // Only cancel a speculative walking-seam prepare, never an already
      // sent authoritative commit. Esc/backward intent can leave a stalled
      // streaming boundary instead of waiting out the entire load timeout.
      if(walkingSeamPending&&preparingPortal&&seamRetry){
        const yaw=sim.pose.yaw,dx=Math.sin(yaw)*walk.forward+Math.cos(yaw)*walk.right,dn=Math.cos(yaw)*walk.forward-Math.sin(yaw)*walk.right;
        const outward=seamRetry.target==='west'?-dx:seamRetry.domain==='west'?dx:seamRetry.target==='summit'||seamRetry.domain==='town'?dn:-dn;
        if(!input.state.active||outward<-.15)preparingPortal.abort();
      }
      // The original authority requires <=6m/s while circling. Keep both
      // keyboard and touch controllable on the actual ring (no auto walk).
      if(zodiacTiger.orbit()&&Math.hypot(sim.pose.east-tigerCircle.east,sim.pose.north-tigerCircle.north)<3.5&&Math.abs(sim.pose.height-tigerCircle.height)<.12){walk.forward*=.60;walk.right*=.60;walk.sprintHeld=false;}
      sim.setDomainId(presence.currentDomain);
      syncCrystalMouth();
      const viewDomain=presence.currentDomain;
      // In 3.6 the original moving car, not its boarding foot, drove visual
      // terrain detail. Keep the same distinction from walking/authority.
      const acceptedTourSeat=presence.occupiedTourSeat;
      const riderScenery=pageVisible&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&presence.legacyTransportLocked?
        originalRiderScenicFoot(viewDomain,presence.domainRevisionValue,presence.cableRideState,presence.occupiedCableCabin,acceptedTourSeat?{eye:acceptedTourSeat}:undefined):undefined;
      const sceneFocus=riderScenery??sim.pose;
      if(pageVisible&&!deviceWasLost&&!document.hidden)townGround.step(sceneFocus.east,sceneFocus.north,viewDomain);
      if(frame%6===0){
        const showTrail=legacyFinal&&presence.currentDomain==='town'&&!deviceWasLost&&!recoveringAuthority&&!document.hidden;
        const trailTerrain=(e:number,n:number)=>showTrail&&townGround.readyAt(e,n);
        townLightTrail.syncMounted((e,n,h)=>trailTerrain(e,n)&&loader.hasTraversableChunkAt('town',e,n,h+.12),
          (e,n,h)=>trailTerrain(e,n)&&loader.hasMountedGroundAt('town',e,n,h+.12));
        const env=presence.townEnvironment;townLightTrail.update(env?.epochMs??NaN,env?.dawnEpoch);
      }
      const streetLampNextActive=presence.currentDomain==='town'&&!deviceWasLost&&!recoveringAuthority;
      townHousing.update(legacyFinal&&streetLampNextActive&&!params.has('prepare'),!document.hidden);
      townObstacleLeases?.sync(streetLampNextActive&&townHousing.isReady(),streetLampNextActive&&townStreetscape.isReady());
      if(streetLampNextActive!==streetLampTownActive||frame%6===0){streetLampTownActive=streetLampNextActive;
        originalStreetLamps.syncMounted(streetLampReady,retainedSceneryReady);originalPlazaScenery.syncMounted(streetLampReady,retainedSceneryReady);}
      // Roles are drawn only in the town domain; visibility, never a walk-in claim.
      originalTavernNpc.setVisible(legacyFinal&&presence.currentDomain==='town'&&!deviceWasLost&&!recoveringAuthority&&!document.hidden);
      // A changing visual LOD must not freeze an already grounded player.
      // Initial grounding still requires real V/S; outside this ground mesh's
      // extent, the authored landmark/ridge/strip workset owns the view.
      const townVisualReady=presence.currentDomain!=='town'||worldGroundReady||townGround.readyAt(sim.pose.east,sim.pose.north,48)||(!townGround.coversAt(sim.pose.east,sim.pose.north)&&loader.hasTraversableChunkAt('town',sim.pose.east,sim.pose.north,sim.pose.height+.12));
      // Only the original accepted pool-water landing uses this path. It
      // keeps all ordinary input locked until the old server certifies bed
      // contact; no fake S, extra gravity engine or invented authority.
      if(firstFallSettling&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&!worldGroundReady){
        const f=firstFallSettling;
        if(f.revision!==presence.domainRevisionValue||presence.currentDomain!==firstFallBed.domainId){
          firstFallSettling=undefined;presence.recoverAuthority();
        }else if(poolBedReady(portalLease)){
          if(!f.ack&&f.bedSentAt===undefined&&!presence.legacyTransportLocked){
            if(!isFirstFallBed(presence.currentDomain,sim.pose)||!sim.pose.grounded){
              sim.update(Math.min(.05,Math.max(0,dt)),idleFirstFallInput);
            }
            if(isFirstFallBed(presence.currentDomain,sim.pose)&&sim.pose.grounded){
              // A single exact bed sample, before any horizontal movement.
              f.bedSentAt=performance.now();
            }
          }
          if(f.ack&&isFirstFallBed(presence.currentDomain,sim.pose)&&sim.pose.grounded){
            const committed=!portalLease||portalLease.commit(firstFallBed);
            if(committed){
              releasePortalLease();
              state.report=loader.report();
              syncTerrainLeases(new Set(state.report.chunks.filter(c=>c.state==='mounted').map(c=>c.chunkId)));
              if(poolBedReady()){
                firstFallSettling=undefined;worldGroundReady=true;
                state.domainWorksets.completeWhenTargetReady(presence.currentDomain,true);
                input.release();
              }
            }
          }
        }
        if(firstFallSettling===f&&f.bedSentAt!==undefined&&performance.now()-f.bedSentAt>6000){
          firstFallSettling=undefined;recoveringAuthority=true;input.release();presence.recoverAuthority();
        }
      }
      const restored=unresolvedAuthoritativeRestore(groundingMode,presence.currentDomain,streamedDomain,presence.restoredWorldFoot,worldGroundReady);
      if (canGroundFromPendingWorkset(groundingMode,presence.currentDomain,streamedDomain,presence.restoredWorldFoot,worldGroundReady)&&!firstFallSettling && townVisualReady && !deviceWasLost && !recoveringAuthority && !worldGroundReady && state.domainWorksets.pending) {
        const landingH = certifiedPortalFoot(presence.currentDomain, sim.pose);
        if (landingH !== undefined) {
          portalLease?.commit({domainId: presence.currentDomain, ...sim.pose});
          releasePortalLease();
          // A different accepted landing may not belong to the reserved
          // target chunk. Re-check after release, since rollback can remove S.
          state.report = loader.report();
          syncTerrainLeases(new Set(state.report.chunks.filter(chunk => chunk.state === 'mounted').map(chunk => chunk.chunkId)));
          const retainedH = certifiedPortalFoot(presence.currentDomain, sim.pose);
          if (retainedH !== undefined) {
            sim.teleport({ ...sim.pose, height: retainedH });
            worldGroundReady = true;
            state.domainWorksets.completeWhenTargetReady(presence.currentDomain, true);
          }
        }
      }
      if (!firstFallSettling && townVisualReady && !deviceWasLost && !recoveringAuthority && !presence.cableRideState.locked && !worldGroundReady) {
        if(restored){
          // Never let a temporary client V/S streaming gap apply gravity to a
          // host-restored checkpoint. Keep the accepted foot until its exact
          // support is mounted; this does not certify contact or enable input.
          const needsDock=normalMountain&&originalFrontDockRestoreNeedsOwner(presence.currentDomain,restored);
          // Ridge support at the saved center can be present a frame before
          // the dock (and its capsule rim). Keep the old signed foot until
          // the whole deck is mounted, then apply the unchanged certification.
          const height=needsDock&&!loader.getSlot(originalFrontDockRestoreOwner)?.mounted
            ?undefined:(certifiedPortalFoot(presence.currentDomain,restored)??officeContactHeight(presence.currentDomain,restored)??
              (presence.currentDomain==='town'&&originalTourSelection&&loader.getSlot(originalTourTrackChunk)?.state==='mounted'
                ?originalTourRestoreHeight(restored,support):undefined));
          const saved=presence.restoredWorldFoot!;
          if(height!==undefined){
            sim.teleport({...sim.pose,...restored,height});sim.restoreHeading(saved.yaw);
            worldGroundReady=true;
            state.domainWorksets.completeWhenTargetReady(presence.currentDomain,true);
          }else{sim.teleport({...sim.pose,...restored});sim.restoreHeading(saved.yaw);}
        }else if(!state.domainWorksets.pending){
          const height = resolveHostGrounding(groundingMode,
            () => certifiedPortalFoot(presence.currentDomain, sim.pose) ?? restoredWestApproachHeight(),
            () => {
              // Compatibility for an unpositioned initial town join only.
              if (presence.currentDomain !== 'town' || presence.legacyTransportLocked || !loader.hasTraversableChunkAt('town', sim.pose.east, sim.pose.north, sim.pose.height + 6)) return undefined;
              const scope = loader.getSpatialScopeAt('town', sim.pose.east, sim.pose.north, sim.pose.height + 6);
              const query = { east: sim.pose.east, north: sim.pose.north, domainId: 'town',
                ...(scope?.roomId ? { roomId: scope.roomId } : {}), ...(scope?.layerId ? { layerId: scope.layerId } : {}) };
              const hit = scope && support.query({ ...query, heightH: sim.pose.height + 6, maxDrop: 12 });
              return hit && !support.bodyBlocked({ ...query, standH: hit.topH, supportHeight: hit.topH, radius: 0.27 }) ? hit.topH : undefined;
            });
          if (height !== undefined) {
            // Never select a different deck or layer for a restored checkpoint.
            sim.teleport({ ...sim.pose, height });
            worldGroundReady = true;
            state.domainWorksets.completeWhenTargetReady(presence.currentDomain, true);
          }
        }
      }
      // Freeze input while the source pose is used by an outstanding portal
      // request. The local sim remains the only walking owner otherwise.
      const transportLocked = presence.legacyTransportLocked;
      // No authority or arrival point is inferred here. A successful send,
      // leaving the strip or invalidation yields the pin to the normal arrival owner.
      starportPreview.tick(starportSource()&&nearRunway()&&presence.legacyTransportState.flight?.launchReady&&
        certifiedPortalFoot('mountain',sim.pose)!==undefined?presence.domainRevisionValue:undefined);
      // A rejected departure or an empty call has no passenger owner.
      // An accepted board retains the independently pinned target until arrival.
      if(preparedDeparture&&!pendingTransferDomain&&!transportLocked)releasePortalLease();
      if(touchJump)touchJump.disabled=coverActive||startupRecovery||deviceWasLost||transportLocked||recoveringAuthority||!worldGroundReady||!!pendingTransferDomain||!!state.domainWorksets.pending;
      // Preserve an already admitted walk gesture across a same-foot seam's
      // temporary owner-snapshot barrier. Motion is STILL frozen until the
      // protected snapshot arrives. Any actual protected owner, recovery,
      // acquisition or other lock retains the original input release rule.
      const seamHandshakeCurrent=seamHandshakeInput?.domain===presence.currentDomain&&seamHandshakeInput.revision===presence.domainRevisionValue;
      const passiveHandshake=seamHandshakeCurrent&&presence.initialTransportHandshakeOnly;
      const actualTransportLocked=transportLocked&&!passiveHandshake;
      if (actualTransportLocked !== previousTransportLocked) {
        input.release('transport-owner-changed');
        previousTransportLocked = actualTransportLocked;
      }
      if(seamHandshakeInput&&!passiveHandshake)seamHandshakeInput=undefined;
      const activePilot=pilotInput.sync();
      // HUD follows live authority, not the input-armed flag, so a released pilot can tap back in.
      paintPilot(pilotHostOwner()?.kind);
      if(activePilot)pilotInput.update(input.state.leftStick[0]??0,input.state.leftStick[1]??0);
      // A mission snapshot can lock locomotion without a mounted combat scene.
      // Never enable blind pilot input on the old ground/diagnostic camera.
      // The actual mission scene owner must supply a matching live lease first.
      if(missionPanel&&frame%6===0){
        const label=document.hidden||params.has('prepare')?undefined:pcSpaceResources
          ?(presence.spaceMissionPrelaunchView
            ?'原远征舰 · '+(presence.spaceMissionPrelaunchView.tick<1740?'泊位约束升空':'清空后展开坡板')+' · '+presence.spaceMissionPrelaunchView.tick+'/'+X01_BERTH_HANDOFF_TICK+' · 驾驶控制锁定'
            :presence.spaceMissionSeated&&!presence.spaceMissionDepartable?'驾驶位已确认 · 等待实际原船体 V/S 和独占出舱许可'
            :spaceMissionHud(presence.spaceMissionLocked,presence.spaceMissionView,
            !!missionScene.lease(presence.spaceMissionView),missionInput.armed()))
          :presence.spaceMissionLocked?'宇宙远征仅限电脑。请用同一存档在电脑继续。':undefined;
        missionPanel.hidden=label===undefined;
        if(missionPanel.textContent!==(label??''))missionPanel.textContent=label??'';
      }
      missionTouchControls.update(presence.spaceMissionLocked&&!coverActive&&!disposed&&!document.hidden&&!recoveringAuthority&&!deviceWasLost&&
        spaceMissionSceneReady(presence.spaceMissionView,missionScene.lease(presence.spaceMissionView)));
      warmMountain(presence.currentDomain,sim.pose);
      const wingLanding=presence.currentDomain==='sky'?presence.protectedArrival:undefined;
      if(normalMountain&&wingLanding&&!mountainAbort.signal.aborted){
        warmMountain(wingLanding.targetDomain,wingLanding.foot);
        if(westActivation(wingLanding.targetDomain,wingLanding.foot))void tryWestIntake(performance.now());
      }
      ridgeTrees?.update(viewDomain,sceneFocus);
      // An authenticated saved mine foot can already be beyond the pool.
      // Load its original workset before asking that same workset to ground it.
      // This stages bytes only; landing still needs the exact scoped V/S.
      const restoreOriginalCamp=groundingMode==='authoritative'&&!recoveringAuthority&&!deviceWasLost;
      const recoveryToMine=presence.protectedArrival?.receipt?.kind==='reconnect-fire'&&presence.protectedArrival?.targetDomain===firstFallBed.domainId;
      // A cold lower-room join has no first-mine metadata yet. Stage it
      // near the original lift, or its upper destination can never be offered.
      const preloadUpperShaft=needsOriginalUpperShaftIntake(presence.currentDomain,presence.domainRevisionValue,
        sim.pose,worldGroundReady&&sim.pose.grounded,presence.protectedArrival);
      // The pool GLB is only the bed and wreck. Index its surrounding mine
      // before stageWorkset captures the first descent, not after settling.
      const approachingPool=presence.protectedArrival?.receipt?.kind==='first-shaft'||
        presence.currentDomain==='west'&&Math.hypot(sim.pose.east+120,sim.pose.north-185)<32;
      if(normalMountain&&installedBed&&!lowerReturnReady&&firstFallOwner===originalFirstBedChunk&&!firstFallSettling&&(approachingPool||preloadUpperShaft||(worldGroundReady||restoreOriginalCamp)&&(presence.currentDomain===firstFallBed.domainId||presence.currentDomain===originalCrystalDomain||recoveryToMine))&&!mountainAbort.signal.aborted)void tryLowerReturn(performance.now());
      if(normalMountain&&!mountainAbort.signal.aborted&&(presence.currentDomain===originalCrystalDomain||presence.currentDomain===firstFallBed.domainId&&presence.originalCrystalGate==='open'))void tryCrystalIntake(performance.now());
      const crystalRoot=loader.getSlot(originalCrystalChunk)?.mounted?.roots.find(r=>r.name===originalCrystalDynamicRoot);
      syncOriginalCrystalArt(crystalRoot,!deviceWasLost&&!recoveringAuthority&&!document.hidden&&presence.currentDomain===originalCrystalDomain?presence.originalCrystalGate:undefined,originalCrystalMonkeyAtOrigin(presence.zodiacActivity));
      if(normalMountain&&!mountainAbort.signal.aborted&&(presence.currentDomain==='sky'||presence.protectedArrival?.targetDomain==='sky'))void trySkyIntake(performance.now());
      if(presence.currentDomain!=='weiyang-hub'&&(fleetLoad||fleetNear)){fleetLoad?.controller.abort();fleetLoad=undefined;retireFleetNear();}
      if(normalMountain&&!mountainAbort.signal.aborted&&presence.currentDomain==='weiyang-hub')void tryWeiyangIntake(performance.now());
      if(d07NativeSelected&&presence.currentDomain==='weiyang-hub'&&streamedDomain==='weiyang-hub'&&!deviceWasLost&&!document.hidden){
        const revision=presence.domainRevisionValue;
        if(d07PresentationRevision!==revision){d07Presentation=createD07CandidatePresentation(d07Root,revision);d07PresentationRevision=revision;}
        const p=presence.d07Joint;if(p)d07Presentation?.applyWire(p);
        // D09 exact source decoding/22-root staging is substantial. Do it
        // only at the sealed port (or a real cold restore), never midway
        // through the D07 service interlock whose owner needs timely ACKs.
        if(d07ServiceSelected&&presence.nativeD09FleetCandidateSupported)syncD09Fleet();
        if(d07ServiceSelected&&presence.nativeD09ExpeditionCandidateSupported&&!presence.nativeD09FleetCandidateSupported){
          if(!pcSpaceResources&&d09MobileFailedRevision===revision&&sim.pose.north<419){
            // Actual southbound retreat is complete before an unready
            // optional stage can be armed again. Never retry mid-interlock.
            if(!loader.getSlot(d09NativeExpeditionChunk)?.mounted)loader.unmountChunk(d09NativeExpeditionChunk);
            d09MobileFailedRevision=undefined;d09IntakeRevision=undefined;
          }
          if(d09MobileFailedRevision!==revision&&shouldPrepareNativeD09(sim.pose,worldGroundReady,presence.d07Service?.phase))d09IntakeRevision=revision;
          if(d09IntakeRevision===revision&&d09MobileFailedRevision!==revision){
            void tryD09Intake(performance.now());
            const slot=loader.getSlot(d09NativeExpeditionChunk);
            if(!pcSpaceResources&&!slot?.mounted&&(slot?.state==='failed'||slot?.state==='blocked'))failD09Mobile(revision,slot.error??slot.state);
          }
        }
        if(d09NativeSelected){
          if(d09PresentationRevision!==revision){d09Presentation=createD09ExpeditionPresentation(d09Root,revision);d09PresentationRevision=revision;}
          const q=presence.d09Expedition;if(q)d09Presentation?.apply(q);
        }
        if(d07ServiceSelected&&d07ServiceVerified){
          if(d07ServicePresentationRevision!==revision){d07ServicePresentation=createD07ServicePresentation(d07ServiceVerified,d07Root,revision);d07ServicePresentationRevision=revision;}
          const service=presence.d07Service;if(service)d07ServicePresentation?.applyWire(service);
        }
      }
      syncOriginalSkyDreamArt(dreamRoot(),presence.currentDomain==='sky'&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&presence.skyDreamState?.active===true);
      dreamHud.sync(presence.currentDomain==='sky'&&!recoveringAuthority&&!deviceWasLost&&!document.hidden?presence.skyDreamDialogue:undefined);
      elevatorArt.sync(presence.currentDomain==='weiyang-hub'&&streamedDomain==='weiyang-hub'&&!deviceWasLost&&!document.hidden&&
        ['lower','middle','upper'].some(d=>loader.getSlot('original-weiyang-ring-'+d)?.state==='mounted'),readWeiyangElevator());
      elevatorHud.sync(eligibleWeiyangElevator());
      if(normalMountain&&!mountainAbort.signal.aborted&&(presence.currentDomain===firstFallBed.domainId||presence.currentDomain===secondShaftDomain||presence.protectedArrival?.targetDomain===secondShaftDomain||depthRouteActive()))void trySecondShaft(performance.now());
      if(normalMountain&&!mountainAbort.signal.aborted&&(presence.currentDomain===secondShaftDomain||presence.protectedArrival?.targetDomain===secondShaftDomain||depthRouteActive())){
        if(installedSecondStation)void trySecondGallery(performance.now());
        if(installedSecondGallery)void tryRiverBanks(performance.now());
        if(installedRiverBanks)void tryRiverCenter(performance.now());
        syncOriginalPumpArt(pumpArt(),presence.undergroundPump);
        syncOriginalRiverWater(loader.getSlot(originalRiverCenterChunk)?.mounted?.roots,presence.undergroundRiverWater);
        if(ferrySpeculationEnd&&presence.undergroundFerry?.owned)ferrySpeculationEnd=0;
        else if(ferrySpeculationEnd&&performance.now()>=ferrySpeculationEnd&&!pendingTransferDomain){ferrySpeculationEnd=0;releasePortalLease();}
      }
      if(normalMountain&&!mountainAbort.signal.aborted&&(presence.currentDomain===secondShaftDomain||depthRouteActive())){
        void tryDepthCorridors(performance.now());void tryWarriorCity(performance.now());
      }
      if(activeScopedNative&&activeScopedNative.serial!==presence.scopedNativeApertureSerial&&activeScopedNative.mount.ready()&&
        presence.reportScopedNativeApertureReady(activeScopedNative.group,activeScopedNative.generation,activeScopedNative.openVisualSha256))activeScopedNative.serial=presence.scopedNativeApertureSerial;
      const forgeRoot=loader.getSlot(originalWarriorCityChunk)?.mounted?.roots.find(r=>r.name===originalWarriorForgeRoot);
      syncOriginalWarriorForgeArt(forgeRoot,presence.currentDomain===cityDomain?presence.undergroundDeepGameplay?.forge?.heat:undefined);
      if(normalMountain&&!mountainAbort.signal.aborted&&depthRouteActive())void tryPalace(performance.now());
      const palaceRoot=loader.getSlot(originalPalaceChunk)?.mounted?.roots.find(r=>r.name===originalPalaceDynamicRoot);
      const palaceView=presence.currentDomain===originalPalaceDomain?presence.undergroundDeepGameplay:undefined;
      syncOriginalPalaceArt(palaceRoot,palaceView);
      guardianHud.sync(palaceRoot&&worldGroundReady&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&!coverActive&&!startupRecovery
        ?projectOriginalGuardianHud(presence.currentDomain,sim.pose,palaceView):undefined);
      const lowerStation=loader.getSlot(secondShaftChunk)?.mounted;
      let secondLiftEye:ReturnType<typeof syncSecondShaftTravel>;
      if(lowerStation){const a=presence.protectedArrival,t=presence.undergroundProtectedTrip;
        syncSecondShaftRoots(lowerStation.roots,t,a?.targetDomain===secondShaftDomain&&a.receipt?.kind==='lift'&&a.receipt.tripId===t?.tripId);
        secondLiftEye=syncSecondShaftTravel(lowerStation.roots,t,presence.currentDomain,presence.domainRevisionValue,sim.pose,!deviceWasLost&&!recoveringAuthority&&!document.hidden&&presence.legacyTransportLocked);}
      if(normalMountain&&!firstFallOwner&&!mountainAbort.signal.aborted&&(presence.currentDomain===firstFallBed.domainId||presence.currentDomain===originalCrystalDomain||recoveryToMine||preloadUpperShaft||presence.currentDomain==='west'&&Math.hypot(sim.pose.east+120,sim.pose.north-185)<32))void tryFirstBed(performance.now());
      if(prepareWell&&presence.currentDomain==='west'&&Math.hypot(sim.pose.east+120,sim.pose.north-185)<32){
        const prep=prepareWell;prepareWell=undefined;
        try{const w=prep();loader.indexVerifiedSelection(w);westWell=w;winchAnchors=w.anchors;}catch(e){say(state,'原首井设备未就绪：'+String(e));}
      }
      if(returnDraw){
        const current=presence.currentDomain,w=originalReturnWestChunk,l='original-lower-return-receiving-room';
        const roots=[w,l].map(c=>loader.getSlot(c)?.mounted?.roots.find(r=>r.name===returnShaftInstance(c)));
        const active=current==='west'?0:current==='underground/mine'?1:-1;
        roots.forEach((r,i)=>{if(r&&i!==active)r.enabled=false});
        returnVisualReady=returnDraw(roots[active],presence.returnCabinPresentation);
      }
      if(westWell){
        const mounted=presence.currentDomain==='west'&&loader.getSlot(firstWinchChunk)?.mounted;
        const roots=mounted?mounted.roots:undefined;
        if(!roots)wellErrorRoots=undefined;
        if(!roots||roots!==wellErrorRoots)try{westWell.present(roots,roots?presence.firstShaftPresentation:undefined);}catch(e){wellErrorRoots=roots;say(state,'原首井机械绑定失败：'+String(e));}
      }
      if(normalMountain&&!mountainAbort.signal.aborted&&(westActivation(presence.currentDomain,sim.pose)||lowerReturnReady&&presence.currentDomain===firstFallBed.domainId))void tryWestIntake(performance.now());
      seamAttempt=undefined;
      if(icePuzzleProjection){const fore=loader.getSlot('ice-palace')?.mounted?.roots.find(r=>!!r.findByName('石窟冰门')),core=loader.getSlot(originalIcePalaceCoreChunk)?.mounted?.roots[0];icePuzzleProjection.sync(presence.currentDomain==='town'?fore:undefined,presence.currentDomain==='town'?core:undefined);}
      const walkReady=townVisualReady&&!coverActive&&!startupRecovery&&worldGroundReady&&!deviceWasLost&&!recoveringAuthority&&!transportLocked&&
        !pendingTransferDomain&&!state.domainWorksets.pending&&!dreamHud.open()&&palaceStateReady();
      // The same mounted sky contact controls fog, snow and walking. An
      // indoor roof or unknown S is always sheltered; do not add a new gate.
      const coldFoot=sim.pose, coldDomain=presence.currentDomain;
      const coldScope=coldDomain==='sky'&&walkReady?loader.getSpatialScopeAt(coldDomain,coldFoot.east,coldFoot.north,coldFoot.height):undefined;
      const cold=sampleSkyColdWeather(presence.townEnvironment,coldDomain,coldFoot,
        legacyFinal&&walkReady&&!!coldScope&&loader.getSlot(originalSkyChunk)?.state==='mounted'&&!document.hidden,coldScope?.roomId,
        ()=>!support.bodyBlocked({east:coldFoot.east,north:coldFoot.north,radius:.08,standH:coldFoot.height+1.81,
          bodyHeight:Math.max(.1,900-coldFoot.height-1.81),domainId:'sky'}));
      if(cold&&coldFoot.grounded)walk.speedScale=skyColdWalkScale(cold.weather,coldFoot.yaw,walk.forward,walk.right);
      if(d07NativeSelected&&presence.currentDomain==='weiyang-hub'&&presence.nativeD07NarrowAt(sim.pose)){
        walk.speedScale=Math.min(walk.speedScale??1,.82);walk.sprintHeld=false;walk.jumpPressed=false;
        const preparingD09=!presence.nativeD09FleetCandidateSupported&&presence.nativeD09ExpeditionCandidateSupported&&d09IntakeRevision===presence.domainRevisionValue&&
          (pcSpaceResources||d09MobileFailedRevision!==presence.domainRevisionValue)&&
          (!d09NativeSelected||loader.getSlot(d09NativeExpeditionChunk)?.state!=='mounted');
        // Hold true local horizontal contact until the exact new support is
        // mounted. Do not suppress regular Presence foot sampling/heartbeat.
        if(preparingD09||presence.nativeD07MotionWaitForPoll){walk.forward=0;walk.right=0;}
      }
      if(skyFrost){const level=cold?String(cold.frost):'0';if(skyFrost.style.opacity!==level)skyFrost.style.opacity=level;}
      const iceSlideInput=iceSlide.active()?iceSlide.drive(sim.pose,dt,walkReady&&iceSlideLive()):undefined;
      const inputForStep=iceSlideInput??walk,stepFoot=sim.pose;
      // Only the exact mounted original analytic front ridge owns this
      // cadence, not town floors, station decks, jump, sky/space or mine.
      const groundOwner=legacyFinal&&walkReady&&!iceSlideInput&&stepFoot.grounded&&
        (viewDomain==='town'||viewDomain==='mountain')&&Math.hypot(inputForStep.forward,inputForStep.right)>1e-4
        ?support.query({east:stepFoot.east,north:stepFoot.north,heightH:stepFoot.height+.04,maxDrop:.08,domainId:viewDomain}):undefined;
      const ridgeActive=!!groundOwner?.surfaceId?.startsWith('ridge-s:front-r2/')&&Math.abs(groundOwner.topH-stepFoot.height)<=.04;
      if(!walkReady)ridgeStepper.reset();
      const pose=walkReady?ridgeStepper.update(sim,dt,inputForStep,ridgeActive,()=>!!seamAttempt):sim.pose;
      const seam=seamAttempt as ReturnType<typeof mountainCrossing>;
      if(seam&&pose.grounded&&!sim.needsEscape&&Math.abs(pose.north-seam.point.north)<.00001&&Math.abs(pose.east-seam.point.east)<.00001&&!presence.legacyTransportLocked&&!(seamRetry&&seamRetry.domain===presence.currentDomain&&seamRetry.revision===presence.domainRevisionValue&&seamRetry.target===seam.target&&Math.hypot(seamRetry.east-pose.east,seamRetry.north-pose.north)<1&&performance.now()<seamRetry.until)){
        // Publish the locally accepted, unmodified foot before preparing the receiving domain.
        presence.sample(true,pose.east,pose.north,pose.height,pose.yaw);
        const anchor={east:pose.east,north:pose.north,height:pose.height};
        const attempt={domain:presence.currentDomain,revision:presence.domainRevisionValue,target:seam.target,east:pose.east,north:pose.north,until:performance.now()+1500};
        seamRetry=attempt;
        void requestPortalTransfer({portalId:seam.target==='west'||presence.currentDomain==='west'?'original-west-walk':'original-mountain-walk',fromDomain:presence.currentDomain,toDomain:seam.target,sourceAnchor:anchor,targetFoot:anchor,radius:.08},true).then(result=>{if(result.kind==='rejected')attempt.until=performance.now()+1500;}).catch(e=>{attempt.until=performance.now()+1500;say(state,'山路衔接未通过：'+String(e));});
      }
      // Ground-integrity trace: record the frame where the local body loses
      // ground and why, so a restore or an eviction can be told apart.
      {
        const h=sim.pose.height,g=sim.pose.grounded;
        if(lastTraceHeight!==undefined&&Math.abs(h-lastTraceHeight)>.3){
          const foot={east:sim.pose.east,north:sim.pose.north,height:h},scope=loader.getSpatialScopeAt(presence.currentDomain,foot.east,foot.north,lastTraceHeight),
            supportHit=support.query({domainId:presence.currentDomain,...(scope?.roomId?{roomId:scope.roomId}:{}),...(scope?.layerId?{layerId:scope.layerId}:{}),...foot,heightH:h+.01,maxDrop:12});
          groundTrace.push({at:Math.round(performance.now()),dt,from:lastTraceHeight,to:h,foot,grounded:g,ready:worldGroundReady,
            groundingMode,restoredWorldFoot:presence.restoredWorldFoot?{...presence.restoredWorldFoot}:undefined,
            supportHit:supportHit&&{canonicalId:supportHit.canonicalId,chunkId:supportHit.chunkId,instanceId:supportHit.instanceId,topH:supportHit.topH,drop:supportHit.drop},
            supportBodyBlocked:supportHit?support.bodyBlocked({domainId:presence.currentDomain,east:foot.east,north:foot.north,standH:supportHit.topH,supportHeight:supportHit.topH,radius:.27}):undefined,
            covered:loader.hasTraversableChunkAt(presence.currentDomain,foot.east,foot.north,lastTraceHeight+.12),
            domain:presence.currentDomain,revision:presence.domainRevisionValue,scope,
            chunks:loader.getChunkStatesAt(presence.currentDomain,foot.east,foot.north,lastTraceHeight).map(c=>({id:c.chunkId,state:c.state,colliders:c.runtime.colliders,blocked:c.blocked}))});
        }
        if(groundTrace.length>40)groundTrace.shift();
        lastTraceHeight=h;
      }
      if (!coveredWarmAbort && !deviceWasLost && !recoveringAuthority && frame - lastStreamFrame >= 12 && !streamBusy && !pendingTransferDomain) {
        lastStreamFrame = frame;
        const elapsed = Math.max(Number.isFinite(dt) ? dt : 0, streamElapsedSeconds);
        streamElapsedSeconds = 0;
        const domain=presence.currentDomain,transportPrediction=presence.legacyTransportStreamPoint;
        // While the accepted upper cabin owns movement, follow it for residency
        // only. Keep the old walking foot as a prediction, never as the active deck.
        const followsCabin=(!!presence.cableRideState.ride||!!presence.occupiedTourSeat)&&transportPrediction?.domainId===domain;
        const streamFoot=followsCabin&&transportPrediction?transportPrediction:pose;
        const predicted = predictStreamFoot(streamFoot, previousStreamPose, elapsed, 1.5);
        previousStreamPose = { east: streamFoot.east, north: streamFoot.north, height: streamFoot.height };
        const streamUpdate = loader.updateFromFoot(streamFoot, {
          activeDomains: state.domainWorksets.activeDomains(domain),
          domainFeet: state.domainWorksets.domainFeet(domain, streamFoot),
          scenicNeighbors:riderScenery||worldGroundReady&&!presence.legacyTransportLocked?[
            ...(westReady?originalWestScenicNeighbors(domain,riderScenery??pose):[]),
            ...(ridgeVisualOwnership?.scenicNeighbors(domain,riderScenery??pose)??[]),
          ]:undefined,
          firstBackgroundChunkId:missingPlazaStartup().find(id=>loader.getSlot(id)?.state!=='loading')??
            (legacyFinal&&domain==='town'&&state.startupViewGate==='released'&&worldGroundReady&&
            !loader.getSlot('town-skyline')?.mounted?'town-skyline':undefined),
          predictedFeet: [{ domainId: domain, ...predicted },
            ...(followsCabin?[{domainId:domain,...pose}]:transportPrediction?[transportPrediction]:[])],
          // The existing residency index already honours this set when it
          // ranks and evicts; until now no caller supplied it. A foot is only
          // as durable as the chunk that certifies it, so keep the chunks under
          // the live (and restored) foot out of ordinary eviction. This is the
          // shipped protection mechanism, not a second lease.
          suspendedUnreadyChunkIds:(!pcSpaceResources&&presence.nativeD09ExpeditionCandidateSupported&&
            (d09IntakeRevision!==presence.domainRevisionValue||d09MobileFailedRevision===presence.domainRevisionValue))
            ?new Set([d09NativeExpeditionChunk]):undefined,
          protectedChunkIds: (()=>{
            const ids=new Set<string>();
            if(fleetNear?.moving&&presence.currentDomain==='weiyang-hub')ids.add(d09NativeShipChunk('expedition'));
            for(const foot of [streamFoot, ...(followsCabin?[pose]:[])]){
              for(const chunk of loader.getChunkStatesAt(domain, foot.east, foot.north, foot.height)) ids.add(chunk.chunkId);
            }
            return ids;
          })(),
        });
        streamBusy = true;
        // Background streaming leaves gameplay active; keep its long frames in the active evidence.
        const endStreamLoading = ()=>{};
        void streamUpdate.then(report => {
          state.report = report;
          syncTerrainLeases(new Set(report.chunks.filter(chunk => chunk.state === 'mounted').map(chunk => chunk.chunkId)));
          if(coverActive && !presence.cableRideState.locked && !coveredWarmAbort && !deviceWasLost && !recoveringAuthority && !document.hidden &&
             worldGroundReady && !plazaFrontMetadataPending() && missingPlazaStartup().length===0 && report.chunks.some(chunk=>chunk.state==='mounted'&&chunk.runtime.sceneEntities>0)){
            if(presence.legacyTransportLocked||pendingTransferDomain||state.domainWorksets.pending){
              state.startupPrewarm={status:'failed',steps:0,error:'protected motion owns input'};closeCover();
            }else{
              const controller=new AbortController(),epoch=deviceGeneration,revision=presence.domainRevisionValue,domain=presence.currentDomain;
              coveredWarmAbort=controller;clearTimeout(coverWait);input.release('covered-warmup');
              state.startupPrewarm={status:'preparing',steps:0};
              if(loadingCoverStatus)loadingCoverStatus.textContent='正在分批准备图形资源…';
              const end=sampler.beginLoading(),started=performance.now(),timer=setTimeout(()=>controller.abort(),30_000);
              const guard=()=>coverActive&&!!loadingCover&&!loadingCover.hidden&&!input.state.active&&!disposed&&!document.hidden&&!deviceWasLost&&!recoveringAuthority&&epoch===deviceGeneration&&revision===presence.domainRevisionValue&&domain===presence.currentDomain&&worldGroundReady&&!presence.legacyTransportLocked;
              void retryHostStartup(timeoutMs=>render.warmCoveredFirstTurn(camera,{signal:controller.signal,isLoadingCovered:guard,timeoutMs,maxSteps:512,onStep:()=>{
                if(state.startupPrewarm?.status!=='preparing')return;
                state.startupPrewarm.steps++;
                if(loadingCoverStatus)loadingCoverStatus.textContent='正在分批准备图形资源 · 已提交 '+state.startupPrewarm.steps+' 批';
              }}),{signal:controller.signal,guard,timeoutMs:30_000}).then(result=>{
                if(!guard()||!result.ready)throw Error('covered GPU readiness not proven');
                state.shaderWarmup=result.finalFrame;
                state.startupPrewarm={status:'ready',steps:result.prewarm.steps.length,wallMs:performance.now()-started,result};
              }).catch(error=>{
                state.startupPrewarm={status:'failed',steps:state.startupPrewarm?.steps??0,wallMs:performance.now()-started,error:String(error)};
                if(!disposed&&!isCoveredDrawSetChanged(error)){showStartupRecovery();say(state,'图形预热未完成：'+String(error));}
              }).finally(()=>{
                clearTimeout(timer);coveredWarmAbort=undefined;end();closeCover();
                if(!disposed){adaptiveBudget.resetWindow();sampler.reset();renderDiag(state);}
              });
            }
          }
          if (!coverActive && !coveredWarmAbort && !normalWarmup.pending() && !state.shaderWarmup &&
              (!passiveDisplay||!plazaWaiting()||!plazaFrontMetadataPending()&&missingPlazaStartup().length===0) && report.chunks.some(chunk => chunk.state === 'mounted' && chunk.runtime.sceneEntities > 0)) {
            const epoch=deviceGeneration,domain=presence.currentDomain,revision=presence.domainRevisionValue;
            normalWarmup.start(()=>!disposed&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&
              epoch===deviceGeneration&&domain===presence.currentDomain&&revision===presence.domainRevisionValue);
          }
          if (!state.anchors.has('plaza.bell.start')) {
            const bellFloor = support.query({ east: 224, north: 190, heightH: 64, maxDrop: 64 });
            if (bellFloor) state.anchors.set('plaza.bell.start', [224, 190, bellFloor.topH]);
          }
        }).catch(err => say(state, `分区流送错误：${String(err)}`)).finally(() => { endStreamLoading(); streamBusy = false; });
      }
      guardStaging.sync(normalMountain&&!deviceWasLost&&!recoveringAuthority&&!document.hidden,presence.currentDomain);
      craterWorkshops.sync(!deviceWasLost&&!recoveringAuthority&&!document.hidden&&westReady,presence.currentDomain,performance.now(),presence.craterWorkshopDisplay);
      craterFloorLights.sync(!deviceWasLost&&!recoveringAuthority&&!document.hidden&&westReady,presence.currentDomain,presence.townEnvironment);
      if(presence.currentDomain==='west'&&frame%12===0)state.craterWorkshops=craterWorkshops.diagnostics();
      const canInteract = !dreamHud.open() && !sim.needsEscape && townVisualReady && !coverActive && !startupRecovery && worldGroundReady && !deviceWasLost && !recoveringAuthority && !transportLocked && !pendingTransferDomain && !state.domainWorksets.pending && palaceStateReady();
      desktopEnter.hidden=coarsePointer.matches||input.pointerLocked||(!input.supportsPointerLock&&input.state.active)||!document.getElementById('town-chat')?.hidden||transportLocked;
      desktopEnter.disabled=!canInteract||startupRecovery;
      const enterLabel=!canInteract?'正在准备游戏…':input.supportsPointerLock?'进入小镇 · 自由转向':'进入小镇 · 拖动转向';
      if(desktopEnter.textContent!==enterLabel)desktopEnter.textContent=enterLabel;
      plazaShow.draw(presence.cableServerNow()??Date.now(),!coverActive&&!deviceWasLost&&!document.hidden&&presence.currentDomain==='town');
      const snowWallVisible=legacyFinal&&worldGroundReady&&!coverActive&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&streamedDomain==='town';
      if(!snowWallVisible||frame%12===0)originalSnowWalls.update(snowWallVisible?presence.originalSnowWallBlocks:undefined,snowWallGround);
      if(!snowWallVisible||frame%12===0)railWayfinding.update(sim.pose,snowWallVisible,(east,north,reference)=>{
        const h=support.query({east,north,heightH:reference+3,maxDrop:6,domainId:'town'})?.topH;
        return h!==undefined&&loader.hasMountedGroundAt('town',east,north,h+.12)?h:undefined;
      });
      const zodiacView=!deviceWasLost&&!recoveringAuthority&&!document.hidden&&!params.has('prepare')?presence.zodiacActivity:undefined;
      state.zodiacOxStatus=zodiacOx.sync(zodiacView,(point,requireClear)=>{
        const hit=support.query({east:point.east,north:point.north,heightH:point.height+.12,maxDrop:.24,domainId:'town'});
        const ownerPrefix='legacy-town.canonical-terrain.v1:';
        const ownerChunk=hit?.canonicalId.startsWith(ownerPrefix)?hit.canonicalId.slice(ownerPrefix.length):undefined;
        // A support response is authoritative only while its exact source chunk owns a live lease.
        if(!hit||!ownerChunk||!terrainLeases.has(ownerChunk))return false;
        if(requireClear)return zodiacDropReady(point);
        return Math.abs(hit.topH-point.height)<.025;
      });
      const originalStarSource=streamedDomain==='summit'&&originalSummitLodge.furnishingsMounted()?'pig':
        streamedDomain==='mountain'&&originalCloudTerrace.mounted('mountain')?'dragon':
        streamedDomain==='town'&&loader.getSlot('north-ridge')?.mounted?.roots.some(r=>r.name==='uw.mountain.north-ridge.middle-station.01.i01')?'rabbit':
        streamedDomain==='west'&&zodiacView?.sites.some(site=>site.id==='snake'&&zodiacDropReady(site.stand))?'snake':
        streamedDomain==='underground/mine'&&loader.getSlot('original-lower-return-mine-cut')?.mounted?.roots.some(r=>r.name===originalMineCutRoot)?'horse':
        streamedDomain===cityDomain&&loader.getSlot(originalWarriorCityChunk)?.mounted?.roots.some(r=>r.findByName('town-c2-r30-rooster/cold-granite'))?'rooster':
        streamedDomain===originalPalaceDomain&&loader.getSlot(originalPalaceChunk)?.mounted?.roots.some(r=>r.findByName('vault-guardian'))?'dog':undefined;
      zodiacDrops.sync(zodiacView,zodiacDropReady,originalStarSource,p=>zodiacDropReady(p,true));
      zodiacOffice.sync(zodiacView,loader.getSlot('uw.c.legacy.town-office')?.state==='mounted',zodiacDropReady);
      zodiacTiger.sync(zodiacView,legacyFinal&&loader.getSlot('mirror-lake-core')?.state==='mounted',zodiacDropReady,pose,state.townEnvironment?.phase==='nightfall'||state.townEnvironment?.phase==='deep-night',presence.townEnvironment?.epochMs??0);
      xiaoweiStory.sync(!coverActive&&worldGroundReady&&streamedDomain==='town'?zodiacView:undefined,pose,presence.cableServerNow(),zodiacDropReady);
      const zodiac=canInteract?eligibleZodiac():undefined;
      const winch=canInteract?eligibleWinch():undefined;
      const currentPumpOffer=pumpOffer(),pumpHold=currentPumpOffer?.intent.hold===true;
      if((!winch&&!pumpHold)||!input.state.active)stopWinch();
      state.nearbyInteraction = canInteract && presence.currentDomain === 'town'
        ? findInteractable(state.activities, state.anchors, pose.east, pose.north, pose.height) : null;
      {
        const portal = canInteract ? orbitalDoor()??crystalDoor()??depthDoor()??findReadyDomainPortal(hudPortals(presence.currentDomain),
          presence.currentDomain, portalSourceStillReady) : undefined;
        const arrival=eligibleProtectedArrival(),departure=canInteract?eligibleUndergroundDeparture():undefined;
        const cable=eligibleCableDock();
        const repairStep = cableRepairStep();
        const workshop=canInteract?craterOffer():undefined;
        craterPackHud.paint(canInteract&&presence.craterWorkshopAvailable?presence.craterWorkshopDisplay?.pack:undefined,workshop?.site.id==='calibration');
        const passport = canInteract?passportOffer():undefined;
        oreArt.update(canInteract&&workfaceVisible()?presence.originalOreView:undefined);
        lateOreArt.update(canInteract&&waterlineVisible()?presence.waterlineOreView:undefined);
        mineCreatureScope.sync(presence.currentDomain==='underground/mine',canInteract,nearbySnake);
        const stockDonation=canInteract&&presence.currentDomain===cityDomain?deepOffer(false,true):undefined;
        const deep=canInteract&&stockDonation&&input.state.keys[KEY.SHIFT]>0&&!coarsePointer.matches?stockDonation:
          canInteract?deepOffer():undefined;
        const lever=canInteract&&crystalWinchOffer(),mineEncounter=canInteract?mineEncounterOffer():undefined;
        const snowSite=mineEncounter?.site,creature=mineEncounter?.creature;
        const mineral = canInteract?mineOreOffer():undefined;
        const starportAction=canInteract?departureFromStarport():undefined;
        const part = canInteract?starportPart():undefined;
        const tourOffer=(!coverActive&&!deviceWasLost&&!recoveringAuthority&&!document.hidden&&!pendingTransferDomain&&!state.domainWorksets.pending)?presence.tourOffer:undefined;
        const missionDeparture=canInteract&&eligibleSpaceMissionDeparture();
        const trailLight=canInteract?originalTrailOffer():undefined;
        const windowLight=canInteract&&!trailLight?windowOffer():undefined;
        const liftOffers=eligibleWeiyangElevator(),ferry=ferryOffer(),nativeJoint=canInteract?(d09FleetOffer()??d09Offer()??d07ServiceOffer()??d07Offer()):undefined;
        const icePuzzle=canInteract?icePuzzleOffer():undefined,iceRite=canInteract?iceRiteOffer():undefined;
        const label = nativeJoint?nativeJoint.label:liftOffers.length?(liftOffers.length>1?'E · 选择甲板':liftOffers[0]!.action==='exit'?'E · 确认电梯抵达':'E · 呼叫电梯'):tourOffer&&(tourOffer==='exit'||canInteract&&sim.pose.grounded)?(tourOffer==='exit'?'E · 到站下火车':'E · 乘巡游列车'):repairStep ? repairStep.label : cable?(cable.action==='exit'?'E · 到站下车':'E · 登乘'+(cable.cabin+1)+'号车厢'):arrival ? (arrival.receipt?.kind==='wake'?'E · 回到小镇苏醒':arrival.receipt?.kind==='reconnect-fire'?'E · 恢复 · 返回篝火':'E · 确认受理抵达 '+arrival.targetDomain) :
          ferry?ferry.label:currentPumpOffer?currentPumpOffer.label:
          departure ? (departure.mode==='call'?'E · 呼叫升降笼':'E · 乘坐升降笼') :
          deep?deep.label:
          lever&&lever.stage!=='open'?(lever.stage==='ajar'?'晶门正在开启':lever.cleared?'E · 转动晶门绞盘':'清除矿井生物后可转动绞盘'):snowSite?'E · 收集雪球':creature?({'snow-clump':'E · 投掷雪球','rock-snake':'E · 挥镐击退岩蛇','skeleton-miner':'E · 挥镐击退骷髅矿工','zombie-miner':'E · 挥镐击退僵尸矿工'}[meleeSpecies(creature)]):
          mineral?(mineral.operation==='strike'?(waterlineVisible()?'E · 开采星尘 '+presence.waterlineOreView?.hits:'E · 开采矿石 '+presence.originalOreView?.hits)+'/3':'E · 拾取矿核'):
          canInteract&&minePickaxeOffer()?'E · 拾取营地旧镐':
          canInteract&&dreamOffer()?'E · 与居民交谈':
          canInteract&&canReturnByWing()?'E · 展开雪翼返航':
          starportAction==='ignite'?'E · 点火':
          starportAction==='launch'?'E · 从云台跑道起飞':
          part?'E · 安装'+rackPartName[part]:
          passport?'E · '+passport[5]:
          iceSlide.active()?'E · 停止滑行':icePuzzle?icePuzzle.label:iceRite?iceRite.label:canInteract&&iceSlide.offer(sim.pose,iceSlideLive(),certifyIceSlideFoot)?'E · 坐上冰滑梯':
          workshop?'E · '+workshop.site.label:canInteract&&atPlazaStand()?'E · 点放广场烟花':portal ? (portal.portalId==='original-crystal/mine-to-crystal'?'E · 进入晶洞':portal.portalId==='original-crystal/crystal-to-mine'?'E · 返回矿道':'E · 前往 ' + portal.toDomain) : missionDeparture?(missionDeparture==='seat'?'E · 就座驾驶位':'E · 远征出发'):zodiac ? 'E · '+zodiac.label : state.nearbyInteraction ? 'E · 与钟楼铃场互动' : trailLight ? 'E · 点亮'+trailLight.label : windowLight ? 'E · '+windowLight.label : '';
        paintInteraction(label,pumpHold?3*(presence.undergroundPump?.pumpedMs??0)/5200:winch?.turns,pumpHold?'pump':'winch',stockDonation?.label);
      }
      if(tripHud&&tripLabel&&tripProgress){
        const presentation=worldGroundReady&&!deviceWasLost&&!recoveringAuthority&&!document.hidden?presence.undergroundProtectedTrip:undefined;
        const hud=undergroundTripHud.sample(presentation,presence.protectedArrival,!!eligibleProtectedArrival());
        tripHud.hidden=!hud;
        if(hud){
          const label=hud.label+' · '+hud.phase;
          if(tripLabel.textContent!==label)tripLabel.textContent=label;
          if(tripProgress.value!==hud.percent)tripProgress.value=hud.percent;
        }
      }
      // The legacy clients interpolate accepted transport snapshots for V
      // only. Local walk simulation and Presence publication keep pose.
      const showCabins=normalMountain&&!document.hidden&&!deviceWasLost&&!recoveringAuthority&&(presence.currentDomain==='summit'||presence.currentDomain==='town');
      const cabin=showCabins?presence.occupiedCableCabin:undefined,station=showCabins?presence.cableStationScene:undefined;
      if((cabin||station)&&(!cabinWasVisible||frame%30===0)){
        const env=presence.townEnvironment,phase=env&&env.dawnEpoch!==undefined?townNightWeatherAt(env.epochMs,env.dawnEpoch).phaseName:undefined;
        cabinNight=phase==='nightfall'||phase==='deep-night';
      }
      cabinWasVisible=!!(cabin||station);const cabinDraw=occupiedCabin.update(cabin,station,cabinNight);
      if(frame%6===0)originalSummitDocks.update(showCabins&&presence.currentDomain==='summit'&&(worldGroundReady||cabin)?cabin??pose:undefined,streetLampNight(presence.townEnvironment)===true);
      if(frame%6===0){
        const foot=presence.currentDomain==='summit'&&worldGroundReady&&!presence.legacyTransportLocked?pose:undefined;
        originalSummitWing.update(foot,passportProgress?.snowWingClaimed===true);
        originalSummitLodge.update(foot,'summit',streetLampNight(presence.townEnvironment)===true);
        const cloud=normalMountain&&worldGroundReady&&!presence.legacyTransportLocked&&(presence.currentDomain==='mountain'||presence.currentDomain==='summit')?pose:undefined;
        originalCloudTerrace.update(cloud,presence.currentDomain,streetLampNight(presence.townEnvironment)===true);
        originalCloudStamp.update(cloud,presence.currentDomain);
        const t=performance.now();
        if(foot?.grounded&&passportProgress?.snowWingClaimed===undefined&&t>passportReadAt&&Math.abs(foot.height-800)<2&&Math.hypot(foot.east-366.62,foot.north-1692.10)<28){
          passportReadAt=t+5000;passivePassportRead=presence.sendSummitPassport('status');
        }
      }
      const rideEye=returnVisualReady&&returnGeometry&&presence.legacyTransportLocked?originalReturnPassengerCameraFoot(returnGeometry,presence.undergroundProtectedTrip,presence.returnCabinPresentation):undefined;
      const ferryView=presence.undergroundFerry;
      const ferryFoot=presence.currentDomain===secondShaftDomain?syncOriginalFerryArt(loader.getSlot(originalFerryChunk)?.mounted?.roots,ferryView):undefined;
      const ferryEye=presence.legacyTransportLocked&&ferryView?.owned?ferryFoot:undefined;
      const tourArt=originalTourArtFor(host.app.root);
      tourArt?.render(performance.now());
      const railPassenger=presence.originalTourPassengerView;
      const railLook=railPassengerLook(railPassenger,input.state.active&&!coverActive&&!document.hidden?walk:undefined,tourArt?.eye());
      const transportView=presence.legacyTransportPresentation;
      const sameCabinView=cabinDraw&&transportView?{...transportView,east:cabinDraw.east,north:cabinDraw.north,height:cabinDraw.height}:transportView;
      applyWalkCamera(camera,railLook??sameCabinView??(ferryEye?{...pose,...ferryEye}:secondLiftEye?{...pose,...secondLiftEye}:rideEye?{...pose,...rideEye}:iceSlide.seated(pose)??(sim.crouching?{...pose,height:pose.height-.6}:pose)),'first');
      // Accepted mission state owns the view and the input while it is active.
      const projection=presence.spaceMissionView;
      if(projection&&projection.outcome!=='active'){
        missionScene.clear();
        const terminalKey=projection.missionId+':'+projection.outcome;
        if(announcedMissionTerminal!==terminalKey){
          announcedMissionTerminal=terminalKey;
          say(state,projection.outcome==='victory'?'X01胜利已保存；远征权限已开放，返回未央枢纽可继续行星探索。':'X01任务已结束；已返回未央枢纽，可继续游览。');
        }
      }else if(missionScene.update(projection,dt)&&presence.spaceMissionLocked){
        missionScene.applyCamera(camera);
        if(missionInput.armed())missionInput.update();
      }else {missionInput.sync();x01PilotView();}
      const shaftLampOn=!document.hidden&&!deviceWasLost&&!recoveringAuthority&&!!(secondLiftEye||worldGroundReady&&!transportLocked&&pose.grounded&&nearOriginalSecondShaft(presence.currentDomain,pose));
      if(shaftLampOn){const eye=camera.getPosition();secondShaftLamp.setPosition(eye.x,eye.y+.45,eye.z);}
      if(secondShaftLamp.enabled!==shaftLampOn)secondShaftLamp.enabled=shaftLampOn;
      lighthouseBeacon.attach(streetMount('lighthouse'));lighthouseBeacon.update(presence.townEnvironment,presence.currentDomain);
      const originalTownActive=legacyFinal&&!deviceWasLost&&presence.currentDomain==='town';
      townStreetscape.update(originalTownActive&&state.startupViewGate==='released'&&!contextLost&&!pendingTransferDomain&&!params.has('prepare'),worldGroundReady&&!recoveringAuthority&&!document.hidden);
      tavernStreetBanner.update(originalTownActive&&townStreetscape.isReady()&&!pendingTransferDomain,worldGroundReady&&!recoveringAuthority&&!document.hidden);
      const rearGuideActive=legacyFinal&&presence.currentDomain==='summit'&&streamedDomain==='summit'&&worldGroundReady&&!coverActive&&!recoveringAuthority&&!deviceWasLost&&!document.hidden&&!transportLocked;
      if(!rearGuideActive||frame%12===0)rearHikingGuides.update(pose,rearGuideActive,rearHikingGround);
      if(frame%6===0)frontRepairArt.sync(originalTownActive&&worldGroundReady&&!recoveringAuthority&&!document.hidden,pose);
      const showStampMarkers=originalTownActive&&worldGroundReady&&!recoveringAuthority&&!document.hidden;
      if(showStampMarkers&&!stampMarkers&&!stampMarkersFailed){
        try{stampMarkers=createOriginalTownStampMarkers(host.app,trailGrid.heightAt,trailStorage);}catch(e){stampMarkersFailed=true;say(state,'原盖戳牌显示未就绪：'+String(e));}
      }
      stampMarkers?.update(camera.getPosition(),showStampMarkers);
      // The two reviewed V versions occupy the same author space. Keep the
      // raw street shard only until exact textured V/S has been committed.
      if(originalTownActive&&knownTavernPair){
        const textured=mountedPlacement(tavernInteriorPlacement);
        updatePinnedTavernDetail(host.app,textured,camera.getPosition());
        const fallback=mountedPlacement(tavernFallbackPlacement);
        if(fallback){
          const wantFallback=!textured?.enabled;
          if(fallback.enabled!==wantFallback)fallback.enabled=wantFallback;
        }
      }
      // The original R31 public horizon is visual only; it never confers
      // entrance or a support lease. Restore the source camera's horizon
      // reach only while this original town view is actually resident.
      const originalHorizon=originalTownActive&&!!loader.getSlot('town-skyline')?.mounted?.roots.length;
      const farClip=originalOutdoorFarClip(legacyFinal,presence.currentDomain,normalFarClip);
      if(camera.camera!.farClip!==farClip)camera.camera!.farClip=farClip;
      const showSurveyRopes=originalHorizon&&!!ridgeVisualOwnership&&!document.hidden;
      if(showSurveyRopes&&!frontSurveyRopes&&!frontSurveyRopesFailed){
        try{frontSurveyRopes=createOriginalFrontRopes(host.app);}catch(e){frontSurveyRopesFailed=true;say(state,'原前山缆线显示未就绪：'+String(e));}
      }
      frontSurveyRopes?.setVisible(showSurveyRopes);
      const towerEye=camera.getPosition();
      farCableTowers.update(showSurveyRopes&&farCableCells.every(([e,n])=>(towerEye.x-e)**2+(towerEye.z+n)**2>=150**2));
      const earlyForest=originalTownActive&&state.startupViewGate==='released'&&!contextLost&&!pendingTransferDomain;
      const allowForest=worldGroundReady&&!recoveringAuthority&&!document.hidden;
      birthForest.update(allowForest&&(originalHorizon||earlyForest),towerEye.x,-towerEye.z,allowForest&&originalHorizon);
      reconcileTownBuilding('clock-face','clocktower',originalTownActive,originalTownClock.attach);
      reconcileTownBuilding('clocktower-wings','clocktower',originalTownActive,originalClocktowerWings.attach);
      originalClocktowerWings.update(towerEye);
      clocktowerLanterns.update(retainedSceneryReady);
      reconcileTownBuilding('post-plaques','post-office',originalTownActive,originalPostPlaques.attach);
      originalTownClock.update(presence.townEnvironment?.epochMs);
      originalStreetLamps.update(presence.townEnvironment,legacyFinal&&streetLampTownActive&&
        worldGroundReady&&!transportLocked&&!document.hidden,dt);
      for(const {id} of originalWindowSites)reconcileTownBuilding('windows:'+id,id,originalTownActive,source=>originalWindows.attach(id,source,knownTavernPair));
      originalWindows.update(dt,calmWindows.matches);
      const townEnvironmentFrame=presence.townEnvironment;
      const ceremonyReady=worldGroundReady&&!deviceWasLost&&!recoveringAuthority&&!state.domainWorksets.pending&&!transportLocked;
      const ceremonyVisible=!document.hidden&&!coverActive&&!startupRecovery&&state.startupViewGate==='released';
      if(legacyFinal&&!ceremony&&!ceremonyFailed&&presence.currentDomain==='town'&&ceremonyReady&&ceremonyVisible&&Number.isFinite(townEnvironmentFrame?.epochMs)){
        // Allocate decorative textures after the actual playable view, never in the foreground loading gate.
        try{ceremony=createCeremonyHost({app:host.app,camera,root:host.app.root,groundHeightAt:(east,north)=>trailGrid.heightAt(east,north)});}
        catch(e){ceremonyFailed=true;say(state,'跨年装饰未就绪：'+String(e));}
      }
      ceremony?.update({epochMs:townEnvironmentFrame?.epochMs,domain:presence.currentDomain,worldReady:ceremonyReady,visible:ceremonyVisible,dt});
      originalTownClouds.update(townEnvironmentFrame,legacyFinal&&isOriginalMainCloudDomain(presence.currentDomain)&&
        worldGroundReady&&!params.has('prepare')&&!deviceWasLost&&!recoveringAuthority&&!document.hidden);
      const nextDeepWorksRoot=legacyFinal&&!deviceWasLost&&presence.currentDomain==='underground/mine'
        ?loader.getSlot('original-lower-return-mine-cut')?.mounted?.roots.find(r=>r.name===originalMineCutRoot):undefined;
      if(nextDeepWorksRoot!==deepWorksRoot){
        deepWorksRoot=nextDeepWorksRoot;
        try{originalDeepWorksArt.attach(deepWorksRoot);}catch(e){say(state,'原矿井深作区纹理恢复失败：'+String(e));}
      }
      originalDeepWorksArt.updateFirstFrame(!!nextDeepWorksRoot&&worldGroundReady&&!document.hidden&&!recoveringAuthority);
      const nextMineRock=mineRockRequested&&worldGroundReady&&crystalMouth.ready()&&!document.hidden&&!recoveringAuthority?nextDeepWorksRoot:undefined;
      if(nextMineRock!==mineRockOwner){
        mineRockAbort?.abort();mineRockOwner=nextMineRock;
        if(nextMineRock){
          const controller=new AbortController();mineRockAbort=controller;
          void mountOriginalMineProductionRock({app:host.app,containers,owner:nextMineRock,signal:controller.signal,
            identity:{backendGeneration:host.backend,deviceGeneration},onSourceChange:()=>{
              if(mineRockAbort===controller&&!controller.signal.aborted)mineRockOwner=undefined;
            }}).catch(e=>{if(!controller.signal.aborted&&mineRockOwner===nextMineRock)say(state,'原矿井岩壁未就绪：'+String(e));});
        }
      }
      // Do not contaminate closed resource diagnostics or another world's look.
      if(frame%6===0){
        const domain=presence.currentDomain;
        // A signed aerial seat is an outdoor viewer, not a failed walking
        // foot. Use the matched car's coordinates, not the last dock or an
        // invented ground lease. Other and recovering transports stay gated.
        const ride=cabin&&confirmedCabinView(presence.cableRideState,cabin,domain,presence.domainRevisionValue)?cabin:undefined;
        const scope=ride?undefined:loader.getSpatialScopeAt(domain,pose.east,pose.north,pose.height);
        townEnvironmentHost.apply(townEnvironmentFrame,domain,ride??pose,
          !params.has('prepare')&&!deviceWasLost&&!recoveringAuthority&&(!!ride||worldGroundReady&&!transportLocked&&!!scope),scope?.roomId,cold);
        state.townEnvironment=townEnvironmentHost.current();
        const summitLanterns=normalMountain&&domain==='summit'&&worldGroundReady&&!deviceWasLost&&!recoveringAuthority&&!document.hidden;
        if(summitLanterns&&!summitTrailLights&&!summitTrailLightsFailed){try{summitTrailLights=createOriginalSummitTrailLights(host.app);}catch(e){summitTrailLightsFailed=true;say(state,'原山道夜灯未就绪：'+String(e));}}
        summitTrailLights?.update(townEnvironmentFrame,summitLanterns);
      }
      // WebGL2 has a linked-draw and real screenshot witness. Do not enable
      // a new effect on WebGPU until a hardware run does not fall back.
      fallingSnow.update(legacyFinal&&host.backend==='webgl2'&&(presence.currentDomain==='town'||presence.currentDomain==='sky')&&pageVisible&&worldGroundReady&&
        !deviceWasLost&&!recoveringAuthority&&!transportLocked&&townEnvironmentFrame?.weather
        ?(presence.currentDomain==='sky'?cold?.fallingSnow:state.townEnvironment?.fallingSnow):undefined,dt,performance.now());
      presence.sample(true, pose.east, pose.north, pose.height, pose.yaw,
        (!sim.needsEscape&&(worldGroundReady||!!firstFallSettling?.bedSentAt&&isFirstFallBed(presence.currentDomain,pose)&&poolBedReady(portalLease)) && !startupRecovery && !deviceWasLost && !recoveringAuthority && !transportLocked && streamedDomain === presence.currentDomain && palaceStateReady()));

      presence.update(dt);
      // No per-frame roster copy or entity walk while the published
      // remote actor view is unchanged. Removal/transfer/reconnect changes
      // the revision too; do not leave stale avatars behind.
      if(remoteActorsRevision!==presence.remoteActorsRevision){remotes.sync(presence.remoteActors());remoteActorsRevision=presence.remoteActorsRevision;}
      const holdPlaza=passiveDisplay&&plazaWaiting()&&holdPassivePlazaDraws(passiveDisplay,true,
        worldGroundReady&&!plazaFrontMetadataPending()&&missingPlazaStartup().length===0,
        !deviceWasLost&&!recoveringAuthority&&!document.hidden&&!presence.legacyTransportLocked&&!pendingTransferDomain&&!state.domainWorksets.pending);
      if(holdPlaza&&!passivePlazaDrawHeld){passivePlazaDrawHeld=true;host.app.autoRender=false;host.app.renderNextFrame=false;}
      else if(!holdPlaza)restorePassivePlazaDraw();
      sampler.setPhase(deviceWasLost||recoveringAuthority?'recovering':coverActive||passivePlazaDrawHeld||startupRecovery||!worldGroundReady||pendingTransferDomain||state.domainWorksets.pending?'loading':'active');
      if (++frame % 30 === 0) renderDiag(state);
    };
    if(coverActive||passiveDisplay||!!loadingCover&&!params.has('prepare')){
      let finished=false;
      // Error fallback restores the unmodified mobile UI; no gameplay-ready claim is made.
      const release=()=>{if(finished)return;finished=true;restorePassivePlazaDraw();state.startupViewGate='released';if(passiveDisplay&&loadingCover)loadingCover.hidden=true;host.app.off('frameend',show);clearTimeout(fallback);};
      const show=()=>{
        if(!passiveDisplay&&!coverActive&&!startupRecovery)return worldGroundReady?release():undefined;
        if(document.hidden||disposed||deviceWasLost||recoveringAuthority||coveredWarmAbort||
           !activeGameplayLink(presence.currentStatus)||pendingTransferDomain||state.domainWorksets.pending){state.startupViewGate=document.hidden?'hidden':disposed?'disposed':deviceWasLost?'device-lost':recoveringAuthority?'authority-recovery':coveredWarmAbort?'warmup':pendingTransferDomain||state.domainWorksets.pending?'transition':'connection';return;}
        const car=presence.occupiedCableCabin,domain=presence.currentDomain;
        const rider=car&&confirmedCabinView(presence.cableRideState,car,domain,presence.domainRevisionValue);
        const railPassenger=presence.originalTourPassengerView,railArt=originalTourArtFor(host.app.root);
        const railRider=confirmedRailView(domain,presence.legacyTransportLocked,railPassenger,
          !!railArt?.eye(),!!tourRoot&&loader.getSlot(originalTourTrackChunk)?.state==='mounted');
        const protectedRider=!!rider||railRider;
        // Other accepted transport retains its own UI, not a walking/cable-ready proof.
        if(passiveDisplay&&!railPassenger&&!presence.cableRideState.locked&&presence.legacyTransportLocked&&
           (presence.legacyTransportPresentation||presence.undergroundProtectedTrip||presence.spaceMissionView||presence.undergroundFerry?.owned&&ferryArt()?.enabled))return release();
        // A locked survival reconnect is not a walking grant. Reveal its
        // confirmation UI only after the real source is visible and the
        // authoritative camp or town target has indexed original geometry.
        const recoveryOffer=eligibleProtectedArrival();
        const recoveryPrompt=recoveryOffer?.receipt?.kind==='reconnect-fire'&&(recoveryOffer.targetDomain==='underground/mine'||recoveryOffer.sourceDomain===originalPalaceDomain&&recoveryOffer.targetDomain===originalPalaceDomain&&originalPalaceRecoveryFootMatches(recoveryOffer.foot))||
          recoveryOffer?.receipt?.kind==='wake'&&recoveryOffer.targetDomain==='town';
        const protectedCampPrompt=!!(recoveryOffer?.receipt?.kind==='reconnect-fire'&&recoveryPrompt&&
          presence.legacyTransportLocked&&loader.getSlot(recoveryOffer.targetDomain===originalPalaceDomain?originalPalaceChunk:campRecoveryChunk)?.state==='mounted');
        if(!mayRevealStartupFrame(protectedRider,protectedCampPrompt,!!(passiveDisplay||startupRecovery),
          presence.legacyTransportLocked&&!recoveryPrompt,worldGroundReady&&sim.pose.grounded)){state.startupViewGate=presence.legacyTransportLocked?'transport-lock':!worldGroundReady?'ground-not-certified':!sim.pose.grounded?'not-grounded':'covered';return;}
        const missingArchitecture=protectedRider||protectedCampPrompt?[]:missingPlazaStartup();
        if(missingArchitecture.length||(!protectedRider&&!protectedCampPrompt&&plazaFrontMetadataPending())){
          state.startupViewGate='plaza-architecture-loading';
          const label='正在恢复原小镇建筑与前山 · 剩余 '+missingArchitecture.length+' 项';
          if(loadingCoverStatus&&loadingCoverStatus.textContent!==label)loadingCoverStatus.textContent=label;
          return;
        }
        if(passivePlazaDrawHeld){restorePassivePlazaDraw();return;}
        // Ground is intentionally NOT a prerequisite for an accepted protected rider.
        if(!passiveDisplay&&!host.app.autoRender){host.app.autoRender=beforeCoverAuto;host.app.renderNextFrame=true;}
        const frame=sampler.latestFrame;
        if(!frame?.rendered||!frame.draws||!camera.camera){state.startupViewGate='no-rendered-frame';return;}
        const roots=(state.report?.chunks??[]).filter(c=>c.domainId===domain&&c.state==='mounted'&&c.runtime.sceneEntities>0).flatMap(c=>loader.getSlot(c.chunkId)?.mounted?.roots??[]);
        if(!protectedRider&&domain==='town'&&townGround.coversAt(sim.pose.east,sim.pose.north)){if(!townGround.readyAt(sim.pose.east,sim.pose.north)){state.startupViewGate='town-ground-visual';return;}roots.push(townGround.root);}
        const carRoot=rider&&occupiedCabin.drawRoot(car);if(carRoot)roots.push(carRoot);
        if(railRider&&tourRoot)roots.push(tourRoot);
        if(!firstWorldFrame(frame,host.app.scene.layers.getLayerById(LAYERID_WORLD)?.getCulledInstances(camera.camera.camera),roots)){state.startupViewGate='no-visible-world-root';return;}
        if(startupRecovery){startupRecovery=false;if(loadingCover)loadingCover.hidden=true;document.getElementById('startup-recovery-actions')?.setAttribute('hidden','');
          state.log=clearRecoveredWorldWait(state.log);refreshAnnouncement(state);}
        if(!passiveDisplay){clearTimeout(coverWait);state.startupPrewarm=undefined;closeCover();}release();
      };
      const fallback=passiveDisplay?setTimeout(()=>{say(state,originalWorldWaitNotice);showStartupRecovery();},30000):undefined;
      host.app.on('frameend',show);host.deferCleanup(release);
    }
    host.app.on('update', onUpdate);
    host.deferCleanup(() => host.app.off('update', onUpdate));
    // Mobile device admission is independent of performance tiering: the
    // existing PC-only content gate remains in place before resource fetch.
    // Install C/Q2's one render-only controller AFTER the ordinary update.
    if(!params.has('prepare')&&!pcSpaceResources){
      state.mobileQuality=render.installMobileQuality(sampler,{
        facts:currentMobileFacts(host.device),
        // Retain at least original smooth-tier CSS detail; pacing can fall to
        // 30Hz without first shrinking the game below its original resolution.
        minimumPixelRatio:1,
        cacheRegistry:containers,
        // Only verified coarsenable middle-tier visuals may downgrade.
        // Keep canonical residency/physics tiers; do not also scale the planner.
        lodPlanner:{setVisualDistanceScale:scale=>{loader.visualLodDistanceScale=scale;},visualDistanceScale:()=>loader.visualLodDistanceScale},
        active:()=>pageVisible&&!coverActive&&!deviceWasLost&&!recoveringAuthority&&worldGroundReady&&!pendingTransferDomain&&!state.domainWorksets.pending&&!disposed,
        // No frame-paired GPU completion evidence yet. Do not use async
        // profiler readings or CPU-only time to falsely prove 60Hz headroom.
      });
      // LOD budget readback and teardown are owned by the same render port.
    }
    host.app.start();
    const preparationId = closedPreparationId(params.get('prepare'));
    if (preparationId) {
      // The regular host, current guest and source workset stay in place.
      // Only the exact fixed closed selection can be requested from the
      // isolated local candidate server. No inspection-anchor teleport.
      const controller = new AbortController();
      closedPreparationAbort=controller;
      host.deferCleanup(() => controller.abort());
      const timeout = setTimeout(() => controller.abort(), fullDiagnostic||fullHlodKind?220_000:90_000);
      state.closedPreparation = {status:'preparing'};
      const endLoading = sampler.beginLoading();
      void (async () => {
        if(joinedIntake){
          const deadline=performance.now()+40_000;
          while(!worldGroundReady||streamBusy||loader.report().chunks.filter(c=>c.domainId==='town'&&c.state==='mounted').length!==3){
            controller.signal.throwIfAborted();if(performance.now()>=deadline)throw Error('pinned town source did not mount');await new Promise(r=>setTimeout(r,20));
          }
          const result=await prepareJoinedHost({app:host.app,loader,containers,support,intake:joinedIntake,signal:controller.signal});
          state.closedPreparation={status:'prepared',result,residual:result.diagnostic.residual};return;
        }
        if(preparationId==='d-p01-core-visual'){
          const result=await prepareClosedSkyCoreVisual(host.app,containers,support,controller.signal,{backendGeneration:host.backend,deviceGeneration});
          const residual=host.app.root.findByName('d-p01-original-core-diagnostic')?1:0;
          state.closedPreparation={status:'prepared',result,residual};return;
        }
        if(fullHlodKind){
          if(!fullHlodSelection)throw Error('full HLOD selection unavailable: '+textureError);
          const result=await prepareFullClosedHlod(host.app,loader,containers,fullHlodSelection,controller.signal,progress=>{
            if(state.closedPreparation?.status==='preparing')state.closedPreparation.progress=progress;
          });
          const residual=loader.report().chunks.filter(c=>fullHlodSelection!.envelope.chunkIds.includes(c.chunkId)&&c.runtime.lod>=0).length;
          state.closedPreparation={status:'prepared',result,residual};return;
        }
        if(fullDiagnostic){
          if(!fullSelection)throw Error('full closed underground selection unavailable: '+textureError);
          const result=await prepareFullClosedUnderground(loader,containers,support,fullSelection,controller.signal,progress=>{
            if(state.closedPreparation?.status==='preparing')state.closedPreparation.progress=progress;
          });
          const residual=loader.report().chunks.filter(c=>fullSelection!.envelope.chunkIds.includes(c.chunkId)&&c.runtime.lod>=0).length;
          state.closedPreparation={status:'prepared',result,residual};return;
        }
        const shared=preparationId==='c-p01-textures';
        const compressed=preparationId==='c-p01-hlod-meshopt'||shared;
        if(shared&&!textureSelection)throw Error('verified texture selection unavailable: '+textureError);
        const hlod = shared?textureSelection:preparationId==='c-p01-hlod'||compressed?await loadClosedHlod(controller.signal,compressed):undefined;
        const candidate = hlod?.registry??await loadClosedPreparation(preparationId,controller.signal);
        const result = await prepareClosedSelection(loader,candidate,preparationId,controller.signal,hlod?async()=>{
          const pool=shared?containers.textureSharingDiagnostics:null;
          if(shared&&(!pool||pool.references<=pool.textures||pool.hits<=0||pool.verifiedResources<=0))throw Error('verified texture sharing did not occur');
          const rendered=await preparePreferredClosedHlod(host.app,loader,hlod,controller.signal,compressed);
          return {...rendered,...(shared?{texturePool:pool,visualDependencyGlbs:hlod.visualDependencies.size}:{} )};
        }:preparationId==='d-p02-station-exact'?async()=>{
          const p={east:269.95,north:355.5,standH:-5.932,radius:.27,bodyHeight:1.8};
          const crateBlocked=support.bodyBlockingSurfaces({...p,domainId:'candidate-weiyang-service'}).some(s=>s.instanceId==='expedition-outfit-14'&&s.id.includes(':obstacle:'));
          const wrongDomainClear=support.bodyBlockingSurfaces({...p,domainId:'town'}).every(s=>s.instanceId!=='expedition-outfit-14');
          const candidateIds=new Set(candidate.chunks.map(c=>c.chunkId));
          const meshProviders=loader.report().chunks.filter(c=>candidateIds.has(c.chunkId)).reduce((n,c)=>n+c.runtime.colliders,0)-12;
          if(!crateBlocked||!wrongDomainClear||meshProviders!==20)throw Error('D-P02 mounted exact source S/body probe mismatch');
          return {meshProviders,crateBlocked,wrongDomainClear};
        }:undefined);
        if(shared){
          const pool=containers.textureSharingDiagnostics;
          if(!pool||pool.references!==0||pool.textures!==0||pool.gpuEstimatedBytes!==0)throw Error('closed texture references remain after exit');
          Object.assign(result,{texturePoolAfter:pool});
        }
        const ids = new Set(candidate.chunks.map(c=>c.chunkId));
        const residual = loader.report().chunks.filter(c=>ids.has(c.chunkId)&&c.state==='mounted').length;
        state.closedPreparation={status:'prepared',result,residual};
      })().catch(error=>{state.closedPreparation={status:'rejected',progress:state.closedPreparation?.progress,error:String(error)};})
        .finally(()=>{closedPreparationAbort=undefined;clearTimeout(timeout);endLoading();state.report=loader.report();renderDiag(state);});
    }
  } catch (err) {
    disposeHost?.();
    if(loadingCover)loadingCover.hidden=false;
    if(loadingCoverStatus)loadingCoverStatus.textContent='进入失败：'+(err instanceof Error?err.message:'初始化未完成');
    document.getElementById('startup-recovery-actions')?.removeAttribute('hidden');
    diag.textContent = '未写镇 4.0 启动失败：'+String(err);
    console.error(err);
  }
}

void main();
