import { createPresenceServer } from './server.js';
import {createMountedZodiacRuntime} from './mounted-zodiac-runtime.js';
import {createZodiacStarStoneFileStore} from './zodiac-star-stone-store.js';
import { createCableLineAuthority,releaseWakeFront } from './cable-line-authority.js';
import {createSummitPassportGuestAuthority} from './summit-passport-guest.js';
import {createSummitPassportFileStore} from './summit-passport-store.js';
import {access,stat,mkdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import type { RequestListener } from 'node:http';
import { mountainPresenceBounds } from '../shared/za22-mountain-domain.js';
import { summitPresenceBounds,isSummitCableReleaseRecord } from '../shared/za22-summit-presence-domain.js';
import {authorizeOutdoorCableRepair,authorizeRearCableRepair} from '../shared/za22-summit-repair-position.js';
import { westPresenceBounds } from '../shared/za22-west-domain.js';
import { skyCityPresenceBounds } from '../shared/sky-city-presence-domain.js';
import { minePresenceBounds } from '../shared/underground-mine-presence-domain.js';
import { secondMinePresenceBounds } from '../shared/underground-second-mine-presence-domain.js';
import { readTownNightOptions } from './town-night-config.js';
import { readTownWeatherOptions } from './town-weather-config.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultPresenceWorldDomains } from './world-domain-registry.js';
import {createCableLineFileStore} from './cable-line-file-store.js';
import {createAnonymousGuestLedger} from './anonymous-guest-ledger.js';
import {createWorldDomainTransferRouter,type WorldTransferPolicy} from './world-domain-transfer-router.js';
import {composeMountedUndergroundRuntimes,type MountedCablePolicy} from './mounted-cable-policy.js';
import {createUndergroundWaterState,type UndergroundWaterState} from './underground-water-state.js';
import {createInterlayerFileStore,type InterlayerStore} from './underground-interlayer-transport.js';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {MountedFlightRuntime} from './mounted-flight-port.js';
import {createUndergroundInventoryStore} from './underground-inventory-store.js';
import {createReturnShaftFileStore,type ReturnStore} from './underground-return-transport.js';
import {createUndergroundFirstShaftFileStore} from './underground-first-shaft-runtime.js';

export type PresenceWorldTransferResolver = NonNullable<
  NonNullable<Parameters<typeof createPresenceServer>[0]>['resolveWorldDomainTransfer']
>;
export type PresenceCableRideResolver = NonNullable<
  NonNullable<Parameters<typeof createPresenceServer>[0]>['resolveCableRideRequest']
>;
import {createIcePalacePuzzleStore} from './ice-palace-puzzle-authority.js';
export type PresenceStartOptions = Readonly<{
  nativeIcePuzzleCandidate?:boolean;
  mountedScopedNativeAperture?:NonNullable<NonNullable<Parameters<typeof createPresenceServer>[0]>['mountedScopedNativeAperture']>;
  originalTourRail?:import("./policy/original-tour-mount.js").OriginalTourMount;
  /** Explicit 3.5 operator release exception. Never accepted from clients. */
  wakeFrontOnStart?:boolean;
  /** Explicit HTTPS reverse-proxy entry, still bound to loopback. */
  secureGuestCookie?:boolean;
  /** Separate browser session namespace for the independent HTTPS preview, never inferred from the port. */
  isolatedPreviewGuestCookie?:boolean;
  /** Explicit, server-owned F2 policy; absent keeps forging closed. */
  forgePolicy?:import('./mounted-forge-runtime.js').MountedForgePolicy;
  /** Original story authority only. Absent is locked, never a default grant. */
  readFlightKeyOne?:(principal:string)=>boolean;
  /**
   * Optional adapter to an already-existing authenticated server policy.
   * Omitted by every current entry point, so formal transfers remain locked.
   * This resolver is wired only to the primary authority; legacy isolated
   * ports are intentionally not given a second transfer authority.
   */
  resolveWorldDomainTransfer?: PresenceWorldTransferResolver;
  /** Optional single-server cable policy. The callback must validate the server-accepted pose,
   * active domain/revision, real station schedule and supported landing; omission stays locked. */
  resolveCableRideRequest?: PresenceCableRideResolver;
  /** Server-owned policies only, supplied by the real geometry/receipt owner. */
  worldTransferPolicies?: readonly WorldTransferPolicy[];
  /** Trusted mounted service factory, using the same durable reducer and dawn epoch. */
  createCablePolicy?: (context:Readonly<{nativeIcePuzzleCandidate?:boolean;authority:ReturnType<typeof createCableLineAuthority>;now:()=>number;dawnEpoch:number;guestDirectory?:string;water?:UndergroundWaterState;undergroundInventory?:ReturnType<typeof createUndergroundInventoryStore>;forgePolicy?:import('./mounted-forge-runtime.js').MountedForgePolicy;firstShaft?:{store:ReturnType<typeof createUndergroundFirstShaftFileStore>;nightWindowOpen:()=>boolean};returnShaft?:{store:ReturnStore};interlayer?:{store:InterlayerStore;checkpoint:(id:string)=>GuestCheckpoint|undefined}}>)=>MountedCablePolicy|Promise<MountedCablePolicy>;
}>;

const legacyPresenceRoomPorts = Object.freeze([
  'PRESENCE_MOUNTAIN_PORT', 'PRESENCE_WEST_PORT', 'PRESENCE_SUMMIT_PORT',
  'PRESENCE_SKY_PORT', 'PRESENCE_MINE_PORT', 'PRESENCE_MINE2_PORT',
] as const);

export const unifiedPresenceDomainEndpoints = Object.freeze([
  { path: '/presence-mountain', domainId: 'mountain' },
  { path: '/presence-west', domainId: 'west' },
  { path: '/presence-summit', domainId: 'summit' },
  { path: '/presence-sky', domainId: 'sky' },
  { path: '/presence-mine', domainId: 'mine' },
  { path: '/presence-mine-2', domainId: 'underground/mine-2' },
] as const);

/** Explicit opt-in only. One unified authority cannot coexist with legacy room servers. */
export function unifiedPresenceModeEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (env.PRESENCE_UNIFIED_DOMAINS !== 'on') return false;
  const conflictingPorts = legacyPresenceRoomPorts.filter(name => env[name]);
  if (conflictingPorts.length) {
    throw new Error(`PRESENCE_UNIFIED_DOMAINS=on cannot be combined with separate room ports: ${conflictingPorts.join(', ')}`);
  }
  return true;
}

// The town night clock is core game canon (one game day = 10 minutes:
// 6 daylight, 4 night; the thirteenth bell sounds 60 s after dusk), so it
// defaults ON. TOWN_NIGHT_SCHEDULE / TOWN_NIGHT_BEACON_RECEIPT override it.
// dawnEpoch matches townWeatherEpoch (Date.UTC(2026, 0, 1)) so the day cycle
// and the weather schedule share one epoch.
// The beacon drift table: the thirteenth bell sounds 50 s after dusk on the
// first night and drifts +11 s per night across a 12-night cycle, then wraps
// (canon: 入夜约 1 分钟后响, 漂移按 12 个游戏日绕一圈). Every offset keeps
// offset + 60 s cue/overlap inside the 4-minute night.
const defaultTownNightSchedule = JSON.stringify({
  dawnEpoch: Date.UTC(2026, 0, 1),
  beaconOffsetsAfterDusk: Array.from({ length: 12 }, (_, day) => 50_000 + day * 11_000),
  cueFreshnessMs: 60_000,
});
const defaultTownNightBeaconReceipt = '/tmp/town-night-beacon-receipt.json';

export async function startPresence(requestListener?: RequestListener, ceremonyStartAt?: number,
  options: PresenceStartOptions = {}) {
  const unifiedDomains = unifiedPresenceModeEnabled();
  if((options.resolveCableRideRequest||options.createCablePolicy)&&!unifiedDomains){
    throw new Error('A server cable ride resolver requires the single unified Presence authority.');
  }
  const host = process.env.PRESENCE_HOST ?? '0.0.0.0';
  const durableGuests=process.env.PRESENCE_PERSISTENT_GUESTS==='on';
  if(durableGuests&&(!unifiedDomains||!['127.0.0.1','::1'].includes(host)))throw Error('Persistent guests require explicit unified local-loopback authority.');
  if(options.originalTourRail&&(!durableGuests||!unifiedDomains))throw Error('Original train requires unified durable guest authority');
  if(options.createCablePolicy&&!durableGuests)throw Error('Mounted cable policy requires persistent guest authority.');
  if(durableGuests&&options.resolveCableRideRequest)throw Error('Persistent rides require a certified mounted cable policy factory.');
  if(durableGuests&&options.resolveWorldDomainTransfer)throw Error('Persistent guests must use the authenticated policy router, not a raw transfer callback.');
  let guestDirectory:string|undefined;
  if(durableGuests){
    guestDirectory=process.env.PRESENCE_GUEST_LEDGER_DIR;
    if(!guestDirectory||!(await stat(guestDirectory)).isDirectory())throw Error('Persistent guests need a provisioned durable ledger directory.');
    await access(guestDirectory,constants.R_OK|constants.W_OK);
  }
  const townNight = readTownNightOptions(
    process.env.TOWN_NIGHT_SCHEDULE || defaultTownNightSchedule,
    process.env.TOWN_NIGHT_BEACON_RECEIPT || defaultTownNightBeaconReceipt,
  );
  const townWeather = readTownWeatherOptions(townNight!.dawnEpoch!,
    process.env.TOWN_WEATHER_WARNING_RECEIPT || join(tmpdir(), 'unwritten-town-weather-warning-receipt.json'));
  // Persistent cable epochs are loaded under the guest-ledger writer lock.
  // Explicit total-control opt-in to location-gated guest passports.
  // No implicit identity from nickname, temporary storage, or client claims.
  let passport:ReturnType<typeof createSummitPassportGuestAuthority>|undefined;
  if(process.env.PRESENCE_SUMMIT_PASSPORT==='on'){
    if(guestDirectory)throw Error('Legacy passport credentials cannot be combined with unified durable guests.');
    const secret=process.env.PRESENCE_SUMMIT_PASSPORT_SECRET,dir=process.env.PRESENCE_SUMMIT_PASSPORT_DIR;
    if(!secret||!/^([0-9a-fA-F]{64})$/.test(secret)||!dir||!process.env.PRESENCE_SUMMIT_PORT)throw Error('Passport needs persistent 32-byte secret, durable directory and summit room');
    if(!(await stat(dir)).isDirectory())throw Error('Passport storage must be a provisioned directory');
    await access(dir,constants.R_OK|constants.W_OK);
    passport=createSummitPassportGuestAuthority(Buffer.from(secret,'hex'),createSummitPassportFileStore(dir));
  }
  if(options.nativeIcePuzzleCandidate&&(!guestDirectory||!options.createCablePolicy))throw Error('Native ice puzzle requires mounted durable guest host');
  if(options.mountedScopedNativeAperture&&(!guestDirectory||!options.createCablePolicy||!options.isolatedPreviewGuestCookie||!options.secureGuestCookie))throw Error('Native C aperture requires isolated mounted preview');
  const guestLedger=guestDirectory?createAnonymousGuestLedger(guestDirectory,{secureCookie:options.secureGuestCookie===true,previewCookie:options.isolatedPreviewGuestCookie===true}):undefined;
  let server:Awaited<ReturnType<typeof createPresenceServer>>;
  let cableLineAuthority:ReturnType<typeof createCableLineAuthority>;
  let cablePolicy:MountedCablePolicy|undefined;
  try{
  cableLineAuthority=createCableLineAuthority(Date.now,guestDirectory?createCableLineFileStore(guestDirectory):undefined);
  const water=createUndergroundWaterState({dawnEpoch:townNight!.dawnEpoch!,now:Date.now});
  const undergroundInventory=guestDirectory&&guestLedger?createUndergroundInventoryStore(guestDirectory):undefined;
  let mountedZodiac:ReturnType<typeof createMountedZodiacRuntime>|undefined;
  const forgePolicy=options.forgePolicy??(guestDirectory&&options.createCablePolicy?{recipe:{iceCrystalShards:2,stardustOre:2},heating:{durationMs:8000,min:.25,max:.9,initialLevel:.62,heatPerStoke:.26,decayPerSecond:.075,orePerStoke:1,refundRounding:'down' as const},ring:{snapshot:(area?:string)=>mountedZodiac?.authority.snapshot(area)??{ringCount:0,goatRevealed:false,firstKeyLit:false,stones:[]}}}:undefined);
  cablePolicy=await options.createCablePolicy?.({nativeIcePuzzleCandidate:options.nativeIcePuzzleCandidate,authority:cableLineAuthority,now:Date.now,dawnEpoch:townNight!.dawnEpoch!,guestDirectory,water,forgePolicy:forgePolicy&&{...forgePolicy,materialLedger:true},...(guestDirectory&&guestLedger?{undergroundInventory,returnShaft:{store:createReturnShaftFileStore(guestDirectory)},firstShaft:{store:createUndergroundFirstShaftFileStore(guestDirectory),nightWindowOpen:()=>server?.townNightFeed?.snapshot().canEnterRestricted===true},interlayer:{store:createInterlayerFileStore(guestDirectory),checkpoint:guestLedger.checkpointForPrincipal}}:{})});
  if(options.nativeIcePuzzleCandidate&&!cablePolicy?.supportsIceRite)throw Error('Native ice puzzle original mounted source missing');
  if(options.wakeFrontOnStart){
    if(!guestLedger)throw Error('Front release wake requires durable guest authority');
    if(releaseWakeFront(cableLineAuthority,cablePolicy?.frontReleaseReady===true))console.info('Operator release: front cable woken to one-station; repair remains required.');
  }
  if(guestDirectory&&cablePolicy?.zodiacGeometry)mountedZodiac=createMountedZodiacRuntime({geometry:cablePolicy.zodiacGeometry,store:createZodiacStarStoneFileStore(join(guestDirectory,'zodiac-star-stones-v1.json')),now:Date.now,ceremonyStartAt,nightOpen:()=>server?.townNightFeed?.snapshot().canEnterRestricted===true});
  if(guestLedger&&cablePolicy?.prepareAcceptedDomains&&!await cablePolicy.prepareAcceptedDomains(guestLedger.acceptedDomains()))throw Error('Persisted expedition geometry not ready');
  let mountedFlight:MountedFlightRuntime|undefined;
  let mountedGoalB:import('./mounted-goal-b-transport-port.js').MountedGoalBTransport|undefined;
  const goalBFactory=cablePolicy?.createGoalBTransport;
  const wingTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='sky'&&['town','mountain','west','summit'].includes(t),
    resolve:(r,id)=>mountedGoalB?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};
  const flightFactory=undergroundInventory&&cablePolicy?.createFlightRuntime;
  const flightTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='mountain'&&t==='sky',resolve:(r,id)=>mountedFlight?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};
  const first=cablePolicy?.firstShaftPolicy,returnShaft=cablePolicy?.returnShaftPolicy;
  const shaftTransfer:WorldTransferPolicy={accepts:(s,t)=>!!(first?.transfer.accepts(s,t)||returnShaft?.transfer.accepts(s,t)),resolve:(r,id)=>{
   if(returnShaft?.runtime.blocksMotion({principalId:id,domainId:r.sourceDomain,domainRevision:r.sourceRevision,foot:r.acceptedPose,now:Date.now()}))return returnShaft.transfer.resolve(r,id);
   return first?.transfer.accepts(r.sourceDomain,r.targetDomain)?first.transfer.resolve(r,id):{kind:'rejected',reason:'no-shaft-receipt'};
  }};
  const guestRouter=guestLedger?createWorldDomainTransferRouter({domains:defaultPresenceWorldDomains,
    principalForPeer:()=>undefined,policies:[...(options.worldTransferPolicies??[]),...(cablePolicy?.worldTransferPolicies??[]),
      ...(first||returnShaft?[shaftTransfer]:[]),...(flightFactory?[flightTransfer]:[]),...(goalBFactory?[wingTransfer]:[])],authenticatedPrincipal:true}):undefined;
  const resolveWorldDomainTransfer=guestRouter??options.resolveWorldDomainTransfer;
  const passportDir=guestDirectory&&cablePolicy?.mountedGuestMotion?join(guestDirectory,'summit-passports'):undefined;
  if(passportDir)await mkdir(passportDir,{recursive:true});
  server = await createPresenceServer({
    worldDomains: defaultPresenceWorldDomains,
    defaultWorldDomain: 'town',
    ...(unifiedDomains ? { worldDomainEndpoints: unifiedPresenceDomainEndpoints } : {}),
    ...(guestLedger?{anonymousGuest:guestLedger}:{}),
    ...(options.mountedScopedNativeAperture?{mountedScopedNativeAperture:options.mountedScopedNativeAperture}:{}),
    ...((cablePolicy?.originalTourRail??options.originalTourRail)?{originalTourRail:cablePolicy?.originalTourRail??options.originalTourRail}:{}),
    ...(mountedZodiac?{mountedZodiac}:{}),
    ...(cablePolicy?.skyDreamVisit?{skyDreamVisit:cablePolicy.skyDreamVisit}:{}),
    ...(cablePolicy?.skyDreamGeometry?{skyDreamGeometry:cablePolicy.skyDreamGeometry}:{}),
    ...(cablePolicy?.mountedSpaceMission?{mountedSpaceMission:cablePolicy.mountedSpaceMission}:{}),
    ...(cablePolicy?.spaceMissionDepart?{mountedSpaceDepart:cablePolicy.spaceMissionDepart}:{}),
    ...(cablePolicy?.spaceMissionSeat?{mountedSpaceSeat:cablePolicy.spaceMissionSeat}:{}),
    ...(cablePolicy?.spaceMissionSeatStatus?{mountedSpaceSeatStatus:cablePolicy.spaceMissionSeatStatus}:{}),
    ...(cablePolicy?.spaceMissionSeatDisconnect?{mountedSpaceSeatDisconnect:cablePolicy.spaceMissionSeatDisconnect}:{}),
    ...(cablePolicy?.spaceMissionConsoleAnchor?{spaceMissionConsoleAnchor:cablePolicy.spaceMissionConsoleAnchor}:{}),
    ...(undergroundInventory&&cablePolicy?.craterWorkshop?{craterWorkshop:{...cablePolicy.craterWorkshop,inventory:undergroundInventory,dawnEpoch:townNight!.dawnEpoch!}}:{}),
    ...(goalBFactory?{mountedGoalBTransport:async ports=>mountedGoalB=await goalBFactory(ports)}:{}),
    ...(flightFactory&&undergroundInventory?{mountedFlight:{inventory:undergroundInventory,readKeyOne:mountedZodiac?()=>mountedZodiac!.authority.snapshot().firstKeyLit:options.readFlightKeyOne??(forgePolicy?()=>forgePolicy.ring.snapshot().firstKeyLit:undefined),create:(tx,fuel)=>mountedFlight=flightFactory(tx,fuel)}}:{}),
    ...(options.nativeIcePuzzleCandidate&&guestDirectory&&guestLedger&&cablePolicy?.supportsIceRite?{mountedIcePalacePuzzle:createIcePalacePuzzleStore(guestDirectory)}:{}),
    ...(undergroundInventory&&cablePolicy?.supportsIceRite?{mountedIcePalace:{inventory:undergroundInventory,supports:cablePolicy.supportsIceRite}}:{}),
    ...(resolveWorldDomainTransfer ? {resolveWorldDomainTransfer} : {}),
    ...(cablePolicy?{readCableDockOffer:cablePolicy.readCableDockOffer,readCableStationScene:cablePolicy.readCableStationScene,resolveCableRideRequest:cablePolicy.resolveCableRideRequest,resolveCableRidePose:cablePolicy.resolveCableRidePose,
      authorizeMountedCableRepair:cablePolicy.authorizeMountedCableRepair,mountedGuestMotion:cablePolicy.mountedGuestMotion,
      // Casual world: ordinary movement must not snap back to a pedestrian
      // prediction anchor. Strict mode remains an explicit rollback option.
      clientLedGuestMotion:process.env.PRESENCE_CLIENT_LED_MOTION!=='0',
      undergroundRuntime:composeMountedUndergroundRuntimes(cablePolicy.undergroundRuntime,cablePolicy.firstShaftPolicy?.runtime,cablePolicy.returnShaftPolicy?.runtime,cablePolicy.undergroundGameplayRuntime,cablePolicy.undergroundForgeRuntime,cablePolicy.undergroundVaultRuntime,cablePolicy.undergroundCombatRuntime,cablePolicy.undergroundMineCombatRuntime,cablePolicy.undergroundCrystalRuntime,cablePolicy.undergroundPumpRuntime)}:
      options.resolveCableRideRequest?{resolveCableRideRequest:options.resolveCableRideRequest}:{}),
    ...(undergroundInventory&&cablePolicy?.supportsSummitWingClaim?{summitWingInventory:{store:undergroundInventory,supportsFoot:cablePolicy.supportsSummitWingClaim}}:{}),
    cableLineAuthority,
    ...(passport?{summitPassportGuest:{authority:passport,room:'town' as const}}:{}),
    ...(passportDir?{summitPassportHost:{cloudDeckHeight:347,resolvePosition:()=>undefined,persistence:{resolveProfileKey:()=>undefined,store:createSummitPassportFileStore(passportDir)}}}:{}),
    requireSummitCableRelease:true,
    authorizeCableRepair:authorizeOutdoorCableRepair,
    host,
    port: Number(process.env.PRESENCE_PORT ?? 8090),
    tiers: process.env.PRESENCE_TIERS ? JSON.parse(process.env.PRESENCE_TIERS) : undefined,
    candidateMotion:durableGuests&&process.env.PRESENCE_CANDIDATE_MOTION==='on',
    testFireworks: process.env.TEST_FIREWORKS === 'on',
    ownerKey: process.env.OWNER_KEY,
    onMascotClaimRejected: total => console.info('Mascot actor rejected claims:', total),
    requestListener,
    townNight,
    // The underground river state is authored once, on the same dawn
    // anchor as the night clock; the mine room follows it via the feed.
    undergroundWater: { dawnEpoch: townNight!.dawnEpoch!,state:water },
    // G-09 reuses the exact ZB-17 dawn origin; no second weather calendar.
    townOutdoorWeather: townWeather,
    ceremonyStartAt,
  });}catch(e){try{cablePolicy?.firstShaftPolicy?.dispose();cablePolicy?.dispose?.();}finally{guestLedger?.close();}throw e;}
  const separateRooms: Awaited<ReturnType<typeof createPresenceServer>>[] = [];
  try {
    if (!unifiedDomains) for (const [port, domainId, bounds] of [[process.env.PRESENCE_MOUNTAIN_PORT, 'mountain', mountainPresenceBounds],
      [process.env.PRESENCE_WEST_PORT, 'west', westPresenceBounds],
      [process.env.PRESENCE_SUMMIT_PORT, 'summit', summitPresenceBounds],
      [process.env.PRESENCE_SKY_PORT, 'sky', skyCityPresenceBounds],
      [process.env.PRESENCE_MINE_PORT, 'mine', minePresenceBounds],
      [process.env.PRESENCE_MINE2_PORT, 'underground/mine-2', secondMinePresenceBounds]] as const) {
      if (port) separateRooms.push(await createPresenceServer({
        host, port: Number(port), ...bounds,
        // Separate legacy Three rooms retain their original one-centimetre
        // sky codec. The unified 4.0 host and FormalPresence share the new one.
        worldDomains: domainId==='sky' ? defaultPresenceWorldDomains.map(d=>d.id==='sky'
          ? {...d,...skyCityPresenceBounds,scale:{east:1,north:1,height:1}} : d) : defaultPresenceWorldDomains,
        defaultWorldDomain: domainId,
        ceremonyStartAt: 0, townNightFeed: server.townNightFeed,
        townOutdoorWeatherFeed: server.townOutdoorWeatherFeed,
        ...(passport&&bounds===mountainPresenceBounds?{summitPassportGuest:{authority:passport,room:'mountain' as const}}:{}),
        ...(passport&&bounds===summitPresenceBounds?{summitPassportGuest:{authority:passport,room:'summit' as const}}:{}),
        // The mountain has the same repair state as the outdoor town. Other
        // isolated gameplay rooms retain their previous independent behavior.
        ...(bounds === mountainPresenceBounds || bounds === westPresenceBounds ? { cableLineAuthority, requireSummitCableRelease:true,authorizeCableRepair:authorizeOutdoorCableRepair } : {}),
        ...(bounds===summitPresenceBounds?{summitRoom:true,cableLineAuthority,requireSummitCableRelease:true,authorizeCableRepair:authorizeRearCableRepair,
          // Release remains off until total-control certifies the walking route and full sweep.
          ...(process.env.PRESENCE_SUMMIT_RELEASE==='on'?{authorizeSummitCableRelease:isSummitCableReleaseRecord}:{})}:{}),
        // Only the mine room follows the river state; the other rooms
        // never see a water field.
        ...(bounds === minePresenceBounds
          ? { undergroundWaterFeed: server.undergroundWaterFeed } : {}),
      }));
    }
  } catch (error) {
    await Promise.allSettled([server, ...separateRooms].map(room => room.close()));
    throw error;
  }
  console.log(`Town presence listening on ${server.address().port}`);
  const signals=['SIGINT','SIGTERM'] as const;
  let closing:Promise<void>|undefined;
  const close=()=>closing??=(async()=>{for(const signal of signals)process.removeListener(signal,onSignal);try{await Promise.all([server,...separateRooms].map(room=>room.close()));}finally{cablePolicy?.firstShaftPolicy?.dispose();cablePolicy?.dispose?.();}})();
  const onSignal=()=>{void close().catch(error=>{console.error(error);process.exitCode=1;});};
  for(const signal of signals)process.once(signal,onSignal);
  return {address:server.address,stats:server.stats,close};
}
