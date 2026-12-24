import {createScopedNativeApertureTransaction,type CScopedNativeOwnerPort} from '../server/c-scoped-native-aperture-transaction.js';
import type {ScopedApertureSource,CScopedFoot} from '../server/c-scoped-aperture-readiness.js';
import type {CScopedContact} from './c-scoped-aperture-admission.js';
import { zodiacOrbitIdleMs } from './mounted-zodiac-runtime.js';
import {createSkyDreamDialogueHost,parseSkyDreamDialogueIntent} from './sky-dream-dialogue-host.js';
import {skyDreamCandidateLines,skyDreamCandidateHandoff} from './sky-dream-dialogue-candidate.js';
import {createCraterWorkshopPresence} from './crater-workshop-presence.js';
import {craterDisplayNear,craterDisplayIntervalMs,type CraterWorkshopFrame} from '../shared/crater-workshop-display-wire.js';
import {createCalibration,bellowsBand} from '../shared/crater-surface-play.js';
import {createWorkshopAim} from '../shared/crater-workshop-aim.js';
import {townDayMs} from '../shared/town-night-window.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { performance } from 'node:perf_hooks';
import { sledMaximumSpeed } from '../shared/sled-speed.js';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { createTownNightWindow, type TownNightSchedule, type TownNightWindowState } from '../shared/town-night-window.js';
import {
  BASE_TIER, CELL_METRES, MASCOT_ACTOR_ID, MAX_SESSIONS, MAX_VISIBLE, POLL_JOIN_PATH, POLL_LEAVE_PATH,
  POLL_PATH, POLL_SESSION_TIMEOUT_MS, PRESENCE_PATH, RECORD_BYTES, TOWN_BOUNDS,
  checkTiers, readRecord, validName, writeSnapshot, type PresenceRecord, type PresenceTier,
} from './protocol.js';
import {
  fireworksCooldownMs, fireworksShowMs, fireworksSiteRangeMetres, isFireworksSeed, isFireworksTheme, publicFireworksStand, type FireworksTheme,
} from './firework-sites.js';
import { createPresenceEgress } from './egress.js';
import {candidateMotionCapability,candidateNearLimit,candidateNearLimitFor,candidateNearLimitV1,candidateNearRadius,writeCandidateFoot,writeCandidateNear} from './candidate-motion-wire.js';
import {planNearMotion,nearMotionBudget} from './near-motion-rotation.js';
import { shouldPublishSnapshot, type SnapshotPublication } from './snapshot-publication.js';
import { createUndergroundWaterState, type UndergroundWaterState } from './underground-water-state.js';
import type { AcceptedUndergroundWaterSnapshot } from '../shared/town-c-water-snapshot-port.js';
import { createIceThroneAuthority } from './ice-throne-authority.js';
import { isIcePalaceThroneRecord } from './ice-throne-site.js';
import {
  createCableLineAuthority, type CableLineFrame,
} from './cable-line-authority.js';
import {parseGuardianIntent} from '../shared/vault-guardian-protocol.js';
import {parseMineCombatIntent} from './mounted-mine-combat-runtime.js';
import {parseMountedCrystalIntent} from './mounted-crystal-runtime.js';
import {createIcePalacePuzzleAuthority,type createIcePalacePuzzleStore} from './ice-palace-puzzle-authority.js';
import {palaceScope} from '../shared/ice-palace-puzzle.js';
import {atIcePalaceRite} from '../shared/ice-palace-rites.js';
import { createIcePalaceRiteAuthority } from './ice-palace-rite-authority.js';
import { createIcePalaceFragment } from './ice-palace-fragment.js';
import type {
  Za36CableRepairEvent, Za36CableRepairLine,
} from '../shared/za36-cable-repair.js';
import { isCableCarView, type CableCarView, type MountedRidePose, isCableRideLanding, isCableRideRequest, isCableRideSnapshot,
  type CableRideAction, type CableRideLanding, type CableRideLine, type CableRideSnapshot } from '../shared/cable-ride.js';
import { createCableRideStore } from './cable-ride-store.js';
import {originalTourHostSession} from './policy/original-tour-host-session.js';
import {originalTourPresence} from './policy/original-tour-presence.js';
import type {OriginalTourMount} from './policy/original-tour-mount.js';
import {createSkyDreamOrbitalRead} from './sky-dream-orbital-read.js';
import {desktopX01Request,type X01SeatContext,type X01SeatStatus} from '../shared/world-v4/space/x01-seat-wire.js';
import type {AnonymousGuestLedger,GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {MountedFlightFactory,MountedFlightContext} from './mounted-flight-port.js';
import {parseSpaceMissionIntent,type MountedSpaceMissionRuntime,type SpaceMissionContact} from './mounted-space-mission.js';
import type {MountedGoalBTransportFactory,MountedGoalBTransport,GoalBContact} from './mounted-goal-b-transport-port.js';
import type {SkyWingRecord} from '../shared/goal-b-sky-wing-wire.js';
import {validGoalBFlightIntent} from '../shared/goal-b-flight-wire.js';
import type {MountedRepairRequest,MountedGuestMotion} from './mounted-cable-policy.js';
import type {MountedUndergroundRuntime,UndergroundContext} from './underground-interlayer-transport.js';
import {parseUndergroundDepartureOffer,sameUndergroundDeparture,matchesUndergroundDepartureIntent,type UndergroundDepartureOffer} from '../shared/underground-protected-wire.js';
import {projectUndergroundTrip,projectReturnCabin} from './underground-trip-presentation.js';
import {parseMineGameplayIntent,parseForgeIntent,parseMaterialStockIntent,parseVaultNavigationIntent} from '../shared/underground-gameplay-protocol.js';
import { isSummitPassportAction } from '../shared/summit-passport.js';
import {summitWingPickupAvailability} from '../shared/summit-wing-pickup.js';
import type {createUndergroundInventoryStore} from './underground-inventory-store.js';
import {summitGuestPassportPosition,type SummitPassportRoom,type createSummitPassportGuestAuthority} from './summit-passport-guest.js';
import { snowWallBuildLayers } from '../shared/snow-stock.js';
import {
  createSummitPassportAuthority, summitPassportUnavailable, type SummitPassportHost,
} from './summit-passport-authority.js';
import { personalFireworkCooldownMs, personalFireworkRestricted, readPersonalFirework } from './personal-fireworks.js';
import { decodeSnowballClientEvent, encodeSnowballRelay, SNOWBALL_EVENT_PREFIX, type SnowballThrow } from './snowball-events.js';
import {
  SNOWFIGHT_POINTS, SNOWFIGHT_TEAM_NAMES, SnowWallField, SnowfightMatch, WALL_CELL, buildHalfAllows,
  classifyFreeWallSite, classifyWallSite, freeWallTeam, sledWallImpact, sledWallMaximumReportSpeed, wallCellCentre,
} from './snowfight.js';
import {
  SNOWFIGHT_PLACE, SNOWFIGHT_SLED_SMASH, SNOWFIGHT_WALL_HIT, decodeSnowfightClientEvent, encodeWallClear,
  encodeWallSet,
} from './snowfight-events.js';
import { createTestFireworksSchedule } from './test-fireworks.js';
import { createIdempotentRequestCache, IdempotencyKeyConflict } from '../shared/idempotent-request-cache.js';
import { validatePresenceWorldDomains, presenceLocalFootToWorld, worldFootToPresenceLocal,
  type PresenceWorldDomain } from './world-domain-registry.js';
import { createTownNightBeaconHost } from './town-night-beacon.js';
import { createTownOutdoorWeatherHost } from './town-outdoor-weather.js';
import type { TownOutdoorWeatherState } from '../shared/town-outdoor-weather.js';
import {
  ceremonyLandingAnnouncement, ceremonyLandingCentre, ceremonyLandingLeadMs, ceremonyLandingOuterRadius,
  ceremonyLateWindowMs, townCeremonyMidnight, type CeremonyArrival,
} from './ceremony-arrival.js';
import {
  inPlazaPhotoRequestZone, plazaPhotoCountdownMs, plazaPhotoGatherMs, plazaPhotoLineup, plazaPhotoLockMs,
  type PlazaPhotoInvite, type PlazaPhotoNotice, type PlazaPhotoPerson,
} from './plaza-photo.js';
import {
  applyBellTouch, bellStandings, bellTitleDue, createBellMatch, defaultBellConfig, dropBell, endBellMatch,
  inBellVenue, tryBellTouch, type BellConfig, type BellState, type BellStateEvent,
} from './bell-game.js';

/** S2 连接日志出口：每个连接事件调用一次，参数为一行完整的 JSON 文本。 */
export type PresenceConnectionLog = (line: string) => void;

export type PresenceTownNightOptions = Readonly<{
  /** Same authoritative calendar anchor as the G-09 weather cycle. */
  dawnEpoch?: number;
  scheduleAt: (now: number) => TownNightSchedule | undefined;
  restoredBeaconAt?: number | null;
  saveBeacon?: (at: number) => void;
  onSaveError?: (error: unknown) => void;
}>;

type TownNightFeed = Readonly<{
  snapshot(): TownNightWindowState;
  subscribe(receive: (frame: string) => void): () => void;
}>;

type TownWeatherFeed = Readonly<{
  dawnEpoch: number;
  snapshot(): TownOutdoorWeatherState;
  subscribe(receive: (frame: string) => void): () => void;
}>;

/** Underground river state feed (design: 地下重入变化). The primary
 * room authors the single water state; the mine room follows it, so
 * tonight() is computed at exactly one point fleet-wide. */
type UndergroundWaterFeed = Readonly<{
  snapshot(): AcceptedUndergroundWaterSnapshot;
  subscribe(receive: (frame: string) => void): () => void;
}>;

type TownWeatherOptions = Readonly<{
  dawnEpoch: number;
  restoredWarningAt?: number | null;
  saveWarning?: (at: number) => void;
  onSaveError?: (error: unknown) => void;
}>;

type Options = {
  host?: string;
  port?: number;
  width?: number;
  depth?: number;
  height?: number;
  tiers?: readonly PresenceTier[];
  /** Explicit candidate-only opt-in; legacy WS and POLL remain byte-compatible. */
  candidateMotion?:boolean;
  now?: () => number;
  wallNow?: () => number;
  townNight?: PresenceTownNightOptions;
  /** Secondary rooms consume the primary town's committed frames. */
  townNightFeed?: TownNightFeed;
  /** One server-owned cable authority for the town and connected mountain rooms. */
  cableLineAuthority?: ReturnType<typeof createCableLineAuthority>;
  /** Production forbids line-2 impact wake. Only the summit host may authorize release from its accepted wire pose. */
  requireSummitCableRelease?: boolean;
  authorizeSummitCableRelease?: (record: Readonly<PresenceRecord>) => boolean;
  authorizeCableRepair?: (line:Za36CableRepairLine,event:Za36CableRepairEvent,record?:Readonly<PresenceRecord>)=>boolean;
  /** Optional host-side cable ride authority. Omission keeps board/exit requests locked. */
  anonymousGuest?: AnonymousGuestLedger&Partial<{
    wingFor(id:string,owner:object):SkyWingRecord|undefined;
    commitWing(id:string,owner:object,checkpoint:GuestCheckpoint,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean):boolean;
    contactsForDomain(domain:string):readonly {principalId:string;domainId:string;foot:NonNullable<GuestCheckpoint['foot']>}[];
  }>;
  originalTourRail?:OriginalTourMount; // only when original model, route and station floor are mounted
  craterWorkshop?:NonNullable<import('./mounted-cable-policy.js').MountedCablePolicy['craterWorkshop']>&{inventory:ReturnType<typeof createUndergroundInventoryStore>;dawnEpoch:number};
  mountedGoalBTransport?:MountedGoalBTransportFactory;
  /** Optional exact D19/D22 mounted source port. Absent in the old world. */
  mountedSpaceMission?:MountedSpaceMissionRuntime;
  /** Production X01 departure authority. Returns true only after it has written
   * the durable departure and admitted the mission for this exact guest. */
  mountedSpaceDepart?:(principal:string,context:X01SeatContext)=>boolean;
  mountedSpaceSeat?:(principal:string,context:X01SeatContext)=>boolean;
  mountedSpaceSeatStatus?:(principal:string,context:X01SeatContext)=>X01SeatStatus;
  mountedSpaceSeatDisconnect?:(principal:string)=>void;
 /** Read-only current mounted console approach; never grants departure. */
 spaceMissionConsoleAnchor?:()=>Readonly<{east:number;north:number;height:number}>|undefined;
  readCableStationScene?:import('./mounted-cable-policy.js').ReadCableStationScene;
  readCableDockOffer?:import('./mounted-cable-policy.js').ReadCableDockOffer;
  resolveCableRidePose?: (ride:CableRideSnapshot)=>MountedRidePose|undefined;
  authorizeMountedCableRepair?: (request:MountedRepairRequest)=>boolean;
  mountedGuestMotion?:MountedGuestMotion;
  /** Author-reviewed, isolated mounted source only. Not a public flag,
   * wire assertion, portal, or fallback when the native owner is absent. */
  mountedScopedNativeAperture?:Readonly<{
    modelsRoot:string;source:ScopedApertureSource;owner:CScopedNativeOwnerPort;generation:number;drain?:boolean;
    originalVisitorAllowed:(principalId:string)=>boolean;
  }>;
  /** Must return zero outside this visitor's authoritative dream. */
  skyDreamVisit?:(id:string,owner:object,foot:NonNullable<GuestCheckpoint['foot']>)=>0|1|2|4;
  skyDreamGeometry?:import('./mounted-cable-policy.js').MountedCablePolicy['skyDreamGeometry'];
  /** Opt-in relaxed locomotion for a cooperative visitor build. */
  clientLedGuestMotion?:boolean;
  undergroundRuntime?:MountedUndergroundRuntime;
  mountedZodiac?:ReturnType<typeof import('./mounted-zodiac-runtime.js').createMountedZodiacRuntime>;
  mountedFlight?:Readonly<{inventory:ReturnType<typeof createUndergroundInventoryStore>;create:MountedFlightFactory;readKeyOne?:(principal:string)=>boolean}>;
  mountedIcePalacePuzzle?:ReturnType<typeof createIcePalacePuzzleStore>;
  mountedIcePalace?:Readonly<{inventory:ReturnType<typeof createUndergroundInventoryStore>;supports:(rite:import('../shared/ice-palace-rites.js').IcePalaceRite,foot:CableRideLanding)=>boolean}>;
  /** Server-authenticated durable principal, when the guest authority is enabled. */
  resolveCableRideRequest?: (request: Readonly<{
    playerId: string;
    principalId?: string;
    requestId: string;
    action: CableRideAction;
    line: CableRideLine;
    cabin: 0 | 1;
    domainId: string;
    domainRevision: number;
    acceptedFoot: Readonly<{ east: number; north: number; height: number; yaw: number }>;
    acceptedAt: number;
    now: number;
    ride: CableRideSnapshot | undefined;
  }>) => Promise<Readonly<{ kind: 'accepted'; rideEpochMs: number } | { kind: 'accepted'; landing: CableRideLanding } | { kind: 'rejected'; reason: string }>> |
    Readonly<{ kind: 'accepted'; rideEpochMs: number } | { kind: 'accepted'; landing: CableRideLanding } | { kind: 'rejected'; reason: string }>;
  /** Maximum age of the server-accepted Presence foot used to authorize cable interaction. */
  cableRidePoseMaxAgeMs?: number;
  summitRoom?: boolean;
  /** Author weather only in the primary room, using the same wall clock and dawn anchor as ZB-17. */
  townOutdoorWeather?: TownWeatherOptions;
  /** Secondary rooms relay primary-town weather rather than running a second schedule. */
  townOutdoorWeatherFeed?: TownWeatherFeed;
  /** Author the underground river state only in the primary room, on the ZB-17 dawn anchor. */
  undergroundWater?: Readonly<{ dawnEpoch: number; state?: UndergroundWaterState }>;
  /** The mine room follows the primary room's river state rather than running a second one. */
  undergroundWaterFeed?: UndergroundWaterFeed;
  /** Optional G-09 server-authoritative shot-time wind. Leave disabled until clients support relay kind 3. */
  snowballWindForThrow?: (shot: Readonly<SnowballThrow>, epoch: number) => Readonly<{ east: number; north: number }> | undefined;
  testFireworks?: boolean;
  /** Enables legacy team matches in an isolated room. */
  formalSnowfight?: boolean;
  ownerKey?: string;
  onMascotClaimRejected?: (total: number) => void;
  requestListener?: RequestListener;
  ceremonyStartAt?: number;
  bellConfig?: Partial<BellConfig>;
  summitPassportHost?: SummitPassportHost;
  summitWingInventory?:{store:ReturnType<typeof createUndergroundInventoryStore>;supportsFoot:(foot:CableRideLanding)=>boolean};
  /** Optional, explicitly approved location-gated guest passport, shared across outdoor rooms. */
  summitPassportGuest?: {authority:ReturnType<typeof createSummitPassportGuestAuthority>;room:SummitPassportRoom};
  /** S2 结构化连接日志的注入点；默认 console.log。 */
  connectionLog?: PresenceConnectionLog;
  /** One server-owned domain catalog. Transfers stay locked unless an authority is wired. */
  worldDomains?: readonly PresenceWorldDomain[];
  defaultWorldDomain?: string;
  /** Optional WS/POLL endpoint aliases in the same server; /presence remains the default-domain endpoint. */
  worldDomainEndpoints?: readonly Readonly<{ domainId: string; path: string }>[];
  /** Restricted initial domains require an explicit server-side permit; omission keeps them closed. */
  authorizeInitialWorldDomain?: (domainId: string, transport: 'ws' | 'poll',
    request: IncomingMessage, join?: Readonly<Record<string, unknown>>) => boolean | Promise<boolean>;
  /** Resolves only from the peer's server-accepted source pose; clients cannot submit a landing. */
  resolveWorldDomainTransfer?: (request: Readonly<{
    playerId: string;
    principalId?: string;
    requestId: string;
    sourceDomain: string;
    sourceRevision: number;
    acceptedPose: Readonly<{ east: number; north: number; height: number; yaw: number }>;
    targetDomain: string;
  }>) => Promise<Readonly<{ kind: 'accepted'; targetDomain: string; landing: Readonly<{
    east: number; north: number; height: number; yaw: number;
  }>; rollback?: () => void | Promise<void> } | { kind: 'rejected'; reason: string }>> | Readonly<{ kind: 'accepted'; targetDomain: string; landing: Readonly<{
    east: number; north: number; height: number; yaw: number;
  }>; rollback?: () => void | Promise<void> } | { kind: 'rejected'; reason: string }>;
};

type PollFrame = { t: 'text'; d: string } | { t: 'bin'; d: Uint8Array };
type PollEndpointAction = 'join' | 'poll' | 'leave';
type PollEndpointRoute = Readonly<{ domainId: string; action: PollEndpointAction }>;

function requestPath(url: string | undefined) {
  if (!url) return undefined;
  try { return new URL(url, 'http://presence.local').pathname; }
  catch { return undefined; }
}

type Peer = {
  cableScene?:boolean;
  stationView?:{next:number;seq:number;last:string;refresh:number};
  cableDockHints?:boolean;
  cableHintNext?:number;
  cableHintSent?:{value:import('../shared/cable-ride.js').CableDockOffer;time:number};
  transport: 'ws' | 'poll';
  socket?: WebSocket;
  /** 轮询通道的待发队列（WS 通道为空）；快照帧只保留最新一帧。 */
  outbox: PollFrame[];
  outboxBytes: number;
  /** 轮询会话令牌与最近一次轮询时刻（now() 时钟）。 */
  session?: string;
  lastPollAt: number;
  /** S2 连接日志：断开原因码，由各断开路径在回收前置入，remove() 统一记录。 */
  dropReason?: string;
  id: number;
  worldDomain: string;
  worldRevision: number;
  resumeTicket?: PresenceResumeTicket;
  guestRequest?: IncomingMessage;
  x01Desktop?:boolean;
  guestPrincipal?: string;
  guestCheckpoint?: GuestCheckpoint;
  scopedNativeReady?:number;
  guestExpiresAt?: number;
  guestMotionAt?:number;
  guestPresentation?:{anchor:PresenceRecord;record:PresenceRecord;at:number;domain:string;revision:number};
  guestMotionCarry?:{record:PresenceRecord;at:number;domain:string;revision:number;metres:number};
  guestAir?:{startedAt:number;firstElapsed:number;ground:PresenceRecord};
  guestCorrectionAt?:number;
  guestCheckpointAt?:number;
  undergroundSequence?:number;
  undergroundDepartureAck?:{sequence:number;domainRevision:number;accepted:boolean};
  undergroundVersion?:number;
  undergroundSnapshotAt?:number;
  name?: string;
  record?: PresenceRecord;
  recordAt?: number;
  passportProfileKey?: string;
  version: number;
  visible: { id: number; version: number }[];
  candidateMotion?:boolean;
  /** Per-peer fast-lane ceiling from the negotiated capability version, so a
   * client that only understands six-record frames is never sent sixteen. */
  candidateNearLimit?:number;
  /** Exact advertised capability string, echoed back so a v1 client keeps v1. */
  candidateCapability?:string;
  zodiacLease?:boolean;
  joinTimer?: ReturnType<typeof setTimeout>;
  alive: boolean;
  tokens: number;
  tokenAt: number;
  throws: TokenBucket;
  chat: TokenBucket;
  poseRate: TokenBucket;
  snowPlace: TokenBucket;
  nextSnowfightRequest: number;
  pose: number;
  floodAt: number;
  floodCount: number;
  pendingThrows: Map<number, PendingThrow>;
  nextClockSample: number;
  nextBellRequest: number;
  nextFireworksRequest: number;
  nextPersonalFireworks: number;
  nextFirecracker: number;
  nextPhotoRequest: number;
  joinedAt?: number;
  ceremonyWarned?: boolean;
  ceremonyArrival?: CeremonyArrival;
  ownerChallenge?: { nonce: string; expiresAt: number };
  ownerFailures?: number;
  ownerRetryAt?: number;
};

type PresenceResumeTicket = {
  token: string;
  guestPrincipal?: string;
  id: number;
  name: string;
  worldDomain: string;
  worldRevision: number;
  record?: PresenceRecord;
  active: boolean;
  expiresAt: number;
};

type TokenBucket = { tokens: number; at: number };
type PendingThrow = { expiresAt: number; recipients: Set<Peer>; confirmed: boolean };

const centimetresPerCell = CELL_METRES * 100;
const backlogLimit = 32 * 1024;
const rateBurst = 2;
const throwRate = 4;
const throwBurst = 6;
const throwWindowMs = 3000;
const eventFloodPerSecond = 128;
const pollOutboxLimitBytes = 512 * 1024;
const pollBodyLimitBytes = 64 * 1024;
const pollEventsPerRequest = 64;
const worldResumeTtlMs = 5 * 60_000;
const worldResumeTicketLimit = 4096;
const eventVisibleLimits = [MAX_VISIBLE, 40, 32] as const;
const fallbackLoadTier = { minOnline: 49, radius: 48, hz: 2.5 } as const;

function consume(bucket: TokenBucket, now: number, rate: number, capacity: number) {
  bucket.tokens = Math.min(capacity, bucket.tokens + (now - bucket.at) * rate / 1000);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens--;
  return true;
}

function horizontalDistanceSquared(a: PresenceRecord, b: PresenceRecord) {
  return (a.east - b.east) ** 2 + (a.north - b.north) ** 2;
}

function metresToLimit(value: number): number {
  if (!Number.isFinite(value) || value <= 0 || value > 900) throw new Error('Invalid presence coordinate limit.'); // follows TOWN_BOUNDS.height (ZD-05: island surface Y750)
  return Math.round(value * 100);
}

function isCableRepairLine(value: unknown): value is Za36CableRepairLine {
  return value === 1 || value === 2;
}

const cableWakeImpacts: ReadonlySet<string> = new Set(['sled', 'snow-wall', 'snowball', 'night-window']);

/** Shape-check a client cable-repair event before it reaches the authority. */
function isCableRepairEvent(value: unknown): value is Za36CableRepairEvent {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  const event = value as { kind: unknown; impact?: unknown; effort?: unknown; index?: unknown };
  switch (event.kind) {
    case 'wake':
      return typeof event.impact === 'string' && cableWakeImpacts.has(event.impact);
    case 'strike-rust':
    case 'pull-brake':
    case 'release-cable':
    case 'tighten-cable':
      return true;
    case 'pry-cable':
      return typeof event.effort === 'number' && Number.isFinite(event.effort);
    case 'take-weight':
    case 'hang-weight':
      return Number.isInteger(event.index);
    default:
      return false;
  }
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function bytesOf(data: RawData): Uint8Array {
  if (Array.isArray(data)) return Buffer.concat(data);
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}

export async function createPresenceServer(options: Options = {}) {
  const tiers = checkTiers(options.tiers ?? [BASE_TIER]);
  const now = options.now ?? (() => performance.now());
  const wallNow = options.wallNow ?? Date.now;
  // Presentation never confers an action, transfer or durable checkpoint.
  function pendingPresentation(p:Peer){
    const s=p.guestPresentation;
    return s&&s.anchor===p.record&&s.domain===p.worldDomain&&s.revision===p.worldRevision?s:undefined;
  }
  // Rail seat is a server-generated display record only. Keep the last
  // accepted walking foot and durable boarding checkpoint untouched.
  const tourDisplay=new WeakMap<Peer,PresenceRecord>();
  function displayedRecord(p:Peer){return p.guestCheckpoint?.tourRail?(tourDisplay.get(p)??p.record):pendingPresentation(p)?.record??p.record;}
  const nightConfig = options.townNight;
  if (nightConfig && options.townNightFeed) throw new Error('A presence room cannot author and follow the same night clock.');
  const nightListeners = new Set<(frame: string) => void>();
  const townNight = nightConfig && createTownNightBeaconHost(createTownNightWindow({
    now: wallNow,
    scheduleAt: nightConfig.scheduleAt,
    saveBeacon: nightConfig.saveBeacon,
  }, nightConfig.restoredBeaconAt), cue => publishTownNight(JSON.stringify(cue)));
  const ownedNightFeed: TownNightFeed | undefined = townNight && {
    snapshot: townNight.snapshot,
    subscribe(receive) {
      nightListeners.add(receive);
      return () => { nightListeners.delete(receive); };
    },
  };
  const nightFeed = ownedNightFeed ?? options.townNightFeed;
  const weatherConfig = options.townOutdoorWeather;
  if (weatherConfig && options.townOutdoorWeatherFeed) {
    throw new Error('A presence room cannot author and follow the same outdoor weather.');
  }
  if (weatherConfig && nightConfig?.dawnEpoch !== undefined &&
      weatherConfig.dawnEpoch !== nightConfig.dawnEpoch) {
    throw new Error('Outdoor weather must use the town night dawn anchor.');
  }
  const weatherListeners = new Set<(frame: string) => void>();
  const townWeather = weatherConfig && createTownOutdoorWeatherHost({
    now: wallNow,
    dawnEpoch: weatherConfig.dawnEpoch,
    saveWarning: weatherConfig.saveWarning,
    broadcast: frame => publishTownWeather(JSON.stringify(frame)),
  }, weatherConfig.restoredWarningAt);
  const ownedWeatherFeed: TownWeatherFeed | undefined = townWeather && {
    dawnEpoch: weatherConfig!.dawnEpoch,
    snapshot: townWeather.snapshot,
    subscribe(receive) {
      weatherListeners.add(receive);
      return () => { weatherListeners.delete(receive); };
    },
  };
  const weatherFeed = ownedWeatherFeed ?? options.townOutdoorWeatherFeed;
  const waterConfig = options.undergroundWater;
  if (waterConfig && options.undergroundWaterFeed) {
    throw new Error('A presence room cannot author and follow the same underground water.');
  }
  if (waterConfig && nightConfig?.dawnEpoch !== undefined &&
      waterConfig.dawnEpoch !== nightConfig.dawnEpoch) {
    throw new Error('Underground water must use the town night dawn anchor.');
  }
  const waterListeners = new Set<(frame: string) => void>();
  const undergroundWater = waterConfig && (waterConfig.state ?? createUndergroundWaterState({
    dawnEpoch: waterConfig.dawnEpoch, now: wallNow,
  }));
  const ownedWaterFeed: UndergroundWaterFeed | undefined = undergroundWater && {
    snapshot: undergroundWater.tonight,
    subscribe(receive) {
      waterListeners.add(receive);
      return () => { waterListeners.delete(receive); };
    },
  };
  const waterFeed = ownedWaterFeed ?? options.undergroundWaterFeed;
  let lastWaterSnapshot: AcceptedUndergroundWaterSnapshot | undefined;
  let weatherErrorReported = false;
  let lastTownNightWindow = townNight?.snapshot();
  let nightErrorReported = false;
  const connectionLog = options.connectionLog ?? ((line: string) => console.log(line));
  const summitPassport = options.summitPassportHost && createSummitPassportAuthority(options.summitPassportHost);
  /**
   * S2 结构化连接日志：一行一个 JSON，字段只有时间戳/传输/peer/步骤/结果码。
   * 与客户端四步故障码（PG-1/WS-2/FR-3/HB-4）对位：attempt≈页面/握手到达、
   * session≈握手与会话建立、join≈首帧完成、drop≈心跳超时或会话回收。
   * 绝不记录聊天文本、昵称、IP 或任何口令类信息。
   */
  function connLog(transport: 'ws' | 'poll' | '-', peer: number | '-', step: 'attempt' | 'session' | 'join' | 'drop', result: string) {
    try {
      connectionLog(JSON.stringify({ ts: new Date().toISOString(), transport, peer, step, result }));
    } catch { /* 日志出口异常不得影响连接服务本身。 */ }
  }
  const egress = createPresenceEgress();
  const fireworks = options.testFireworks ? createTestFireworksSchedule() : undefined;
  const horizontalWireScale=options.summitRoom?4:1;
  const verticalWireScale=options.summitRoom?2:1;
  const wireCell=centimetresPerCell/horizontalWireScale;
  const eastLimit = metresToLimit(options.width ?? TOWN_BOUNDS.width);
  const northLimit = metresToLimit(options.depth ?? TOWN_BOUNDS.depth);
  const heightLimit = metresToLimit(options.height ?? TOWN_BOUNDS.height);
  const fallbackDomain: PresenceWorldDomain = {
    id: options.defaultWorldDomain ?? 'town',
    width: Math.min(options.width ?? TOWN_BOUNDS.width, 655.35),
    depth: Math.min(options.depth ?? TOWN_BOUNDS.depth, 655.35),
    height: Math.min(options.height ?? TOWN_BOUNDS.height, 655.35),
  };
  const worldDomains = validatePresenceWorldDomains(options.worldDomains ?? [fallbackDomain]);
  const selectedDefaultDomain = options.defaultWorldDomain ?? worldDomains.keys().next().value;
  if (!selectedDefaultDomain || !worldDomains.has(selectedDefaultDomain)) {
    throw new Error('Default presence world domain is not registered.');
  }
  const defaultWorldDomain: string = selectedDefaultDomain;
  const worldDomainEndpoints = new Map<string, string>([[PRESENCE_PATH, defaultWorldDomain]]);
  const pollEndpoints = new Map<string, PollEndpointRoute>([
    [POLL_JOIN_PATH, { domainId: defaultWorldDomain, action: 'join' }],
    [POLL_PATH, { domainId: defaultWorldDomain, action: 'poll' }],
    [POLL_LEAVE_PATH, { domainId: defaultWorldDomain, action: 'leave' }],
  ]);
  const endpointDomains = new Set([defaultWorldDomain]);
  const endpointPaths = new Set<string>([PRESENCE_PATH]);
  const aliasPaths = new Set<string>();
  for (const entry of options.worldDomainEndpoints ?? []) {
    if (!entry || typeof entry.domainId !== 'string' || !worldDomains.has(entry.domainId) ||
        entry.domainId === defaultWorldDomain || endpointDomains.has(entry.domainId) ||
        typeof entry.path !== 'string' || entry.path.length > 128 ||
        !/^(?:\/presence\/[a-z0-9][a-z0-9/_-]*|\/presence-[a-z0-9][a-z0-9/_-]*)$/.test(entry.path) ||
        entry.path.endsWith('/') || entry.path.split('/').includes('poll') || endpointPaths.has(entry.path) ||
        [...aliasPaths].some(path => entry.path.startsWith(`${path}/`) || path.startsWith(`${entry.path}/`))) {
      throw new Error('Invalid, duplicate, or ambiguous presence domain endpoint.');
    }
    endpointDomains.add(entry.domainId);
    endpointPaths.add(entry.path);
    aliasPaths.add(entry.path);
    worldDomainEndpoints.set(entry.path, entry.domainId);
    pollEndpoints.set(`${entry.path}/poll/join`, { domainId: entry.domainId, action: 'join' });
    pollEndpoints.set(`${entry.path}/poll`, { domainId: entry.domainId, action: 'poll' });
    pollEndpoints.set(`${entry.path}/poll/leave`, { domainId: entry.domainId, action: 'leave' });
  }
  const transferReplies = createIdempotentRequestCache<Readonly<Record<string, unknown>>>({ maxEntriesPerPlayer: 64 });
  const cableRideStore = createCableRideStore();
  const cableRideReplies = createIdempotentRequestCache<Readonly<Record<string, unknown>>>({ now, ttlMs: worldResumeTtlMs, maxEntriesPerPlayer: 64 });
  const cableRideQueues = new Map<string, Promise<unknown>>();
  const cableRidePoseMaxAgeMs = options.cableRidePoseMaxAgeMs ?? 2_000;
  if (!Number.isFinite(cableRidePoseMaxAgeMs) || cableRidePoseMaxAgeMs <= 0 || cableRidePoseMaxAgeMs > 10_000) {
    throw new Error('Invalid cable ride accepted-pose freshness limit.');
  }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
  const fallbackListener: RequestListener = (_req, res) => { res.writeHead(404).end(); };
  const http = createServer((req, res) => {
    const path=requestPath(req.url);
    if(options.anonymousGuest&&(path==='/presence/guest'||path==='/presence/guest/revoke')){options.anonymousGuest.respond(req,res);return;}
    const route = pollEndpoints.get(requestPath(req.url) ?? '');
    if (route) {
      void handlePoll(req, res, route);
      return;
    }
    (options.requestListener ?? fallbackListener)(req, res);
  });
  const peers = new Map<number, Peer>();
  const pollSessions = new Map<string, Peer>();
  const worldResumeTickets = new Map<string, PresenceResumeTicket>();
  let crownOwner: number | null = null;
  // Cable repair authority (window B's module): one repair state machine
  // per line, this server the only writer. The wire frame is B's
  // CableLineFrame plus the full snapshot the client repair host syncs
  // from; flags stay derived inside the authority, never set here.
  const cableLine = options.cableLineAuthority ?? createCableLineAuthority(wallNow);
  const cableLineWire = (frame: CableLineFrame,peer:Peer) =>
    JSON.stringify({ ...frame, state: cableLine.snapshotFor(frame.line,peer) });
  // Ice palace rites: the authority validates the caller's alcove pose and
  // delegates to policy stores. None of the three stores (ice window, forge
  // inventory, solstice) exists yet, so snapshots honestly report every rite
  // unavailable until its store lands; the transport and pose gate are live.
  const iceMaterials=options.mountedIcePalace;
  function icePeer(peerId:number){
    const p=peers.get(peerId);
    if(!p?.name||!p.record||p.worldDomain!=='town'||!p.guestPrincipal||!options.anonymousGuest?.principal(p.guestPrincipal,p)||
       p.recordAt===undefined||now()<p.recordAt||now()-p.recordAt>cableRidePoseMaxAgeMs||cableRideStore.get(String(p.id))||p.guestAir||pendingPresentation(p)||trainLocked(p)||flightBlocks(p)||goalBBlocked(p))return;
    return p;
  }
  function supportsIce(peerId:number,rite:import('../shared/ice-palace-rites.js').IcePalaceRite,principal?:string){
    const p=icePeer(peerId),r=p?.record,d=worldDomains.get('town');
    if(!p||!r||!d||principal&&p.guestPrincipal!==principal)return false;
    const f=presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    return !!f&&iceMaterials?.supports(rite,{...f,yaw:r.yaw*Math.PI*2/65536})===true;
  }
  const icePalaceRites = createIcePalaceRiteAuthority({
    groundPeer: peerId => {
      const peer = peers.get(peerId);
      if(iceMaterials){const p=icePeer(peerId);return p?.record?{pose:p.record,profileKey:p.guestPrincipal}:undefined;}
      return peer?.record ? { pose: peer.record } : undefined;
    },
    ...(iceMaterials?{
      iceWindow:{read:()=>iceMaterials.inventory.iceWindow(wallNow()),async operate(c){
       const p=icePeer(c.peerId);return !!p?.guestPrincipal&&supportsIce(c.peerId,'lever')&&iceMaterials.inventory.operateIceWindow(p.guestPrincipal,c.requestId,wallNow(),nightFeed?.snapshot().canEnterRestricted===true);
      }},
      forgeInventory:{canHarvest:id=>iceMaterials.inventory.canHarvestIce(id,wallNow()),async harvest(c){
       return iceMaterials.inventory.harvestIce(c.profileKey,c.requestId,wallNow(),()=>supportsIce(c.peerId,'harvest',c.profileKey));
      }},
    }:{}),
  });
  // A guest may join outside town, then naturally walk back to the crystal.
  // The original join-only snapshot is insufficient; near the three real
  // stands publish only changed old rite frames, never an invented grant.
  const iceRiteSent=new WeakMap<Peer,string>();let iceRiteViewAt=0;
  function publishNearbyIceRites(time:number){
    if(!iceMaterials||time<iceRiteViewAt)return;iceRiteViewAt=time+1000;
    for(const p of peers.values()){
      const r=icePeer(p.id)?.record;
      if(!r){iceRiteSent.delete(p);continue;}
      const f={east:r.east/100,north:r.north/100,height:r.height/100};
      if(!(['lever','harvest','solstice'] as const).some(rite=>atIcePalaceRite(rite,f,2))){iceRiteSent.delete(p);continue;}
      const frame=JSON.stringify({type:'ice-palace-rite',state:icePalaceRites.snapshot(p.id).rites});
      if(iceRiteSent.get(p)===frame)continue;iceRiteSent.set(p,frame);send(p,frame);
    }
  }
  const icePuzzle=options.mountedIcePalacePuzzle&&iceMaterials?createIcePalacePuzzleAuthority({
    store:options.mountedIcePalacePuzzle,now,
    mounted:f=>options.mountedGuestMotion?.supportsStep('town',{...f,yaw:0},{...f,yaw:0},0)===true,
    contact(id){const p=[...peers.values()].find(x=>x.guestPrincipal===id),c=p&&icePeer(p.id),r=c?.record;
      if(!c||!r||c.recordAt===undefined)return;
      return {id,revision:c.worldRevision,acceptedAt:c.recordAt,grounded:true,foot:{east:r.east/100,north:r.north/100,height:r.height/100}};
    }
  }):undefined;
  let icePuzzleAt=0;
  const icePuzzleSent=new WeakMap<Peer,{version:number;at:number;signature:string}>();
  function publishIcePuzzle(p:Peer,time:number,force=false){
    if(!icePuzzle||!p.guestPrincipal||p.worldDomain!=='town'||!p.record)return;
    const f={east:p.record.east/100,north:p.record.north/100,height:p.record.height/100};if(!palaceScope(f))return;
    const state=icePuzzle.view(p.guestPrincipal);if(!state)return;
    const sig=JSON.stringify(state),old=icePuzzleSent.get(p);if(!force&&old?.signature===sig&&time-old.at<1000)return;
    const version=(old?.version??0)+1;icePuzzleSent.set(p,{version,at:time,signature:sig});
    send(p,JSON.stringify({type:'event',kind:'ice-palace-puzzle-runtime',domainRevision:p.worldRevision,version,state}));
  }
  function tickIcePuzzle(time:number){if(!icePuzzle||time<icePuzzleAt)return;icePuzzleAt=time+100;for(const p of peers.values())try{publishIcePuzzle(p,time);}catch{/* reject unavailable puzzle */}}
  // The palace wreckage fragment is room-local: one per room, consumed by
  // the first admitted pickup, then gone for everyone in the room.
  const icePalaceFragment = createIcePalaceFragment();
  const iceThrone = createIceThroneAuthority(({ ownerId, message }) => {
    const oldOwner = crownOwner;
    crownOwner = ownerId;
    for (const id of [oldOwner, ownerId]) {
      if (id === null) continue;
      const actor = peers.get(id);
      if (actor) broadcast(poseMessage(actor, true));
    }
    broadcast(JSON.stringify({ type: 'event', kind: 'announce', message }));
  });
  const ceremonyStartAt = options.ceremonyStartAt ?? townCeremonyMidnight;
  const ceremonyEndAt = ceremonyStartAt + ceremonyLateWindowMs;
  const ceremonyWaiting = new Set<Peer>();
  const snowMatch = new SnowfightMatch();
  const snowWalls = new SnowWallField(snowWallBuildLayers);
  let snowStateAt = 0;
  let snowDecayAt = 0;
  const ceremonyPreannouncement = JSON.stringify({ type: 'event', kind: 'announce', message: ceremonyLandingAnnouncement });
  const bellConfig: BellConfig = { ...defaultBellConfig, ...options.bellConfig };
  let bell: BellState | undefined;
  let bellAnnounced = new Set<string>();
  const bellNames = new Map<number, string>();
  let bellSyncAt = 0;
  let owner: Peer | undefined;
  let mascot: { id: number; record: PresenceRecord; version: number; pose: number } | undefined;
  let mascotUntil = 0;
  let nextMascotSample = 0;
  let mascotVersion = 0;
  let rejectedMascotClaims = 0;
  let fireworksOccupiedUntil = 0;
  const personalFireworkBudget = { tokens: 10, at: now() };
  let photo: { invite: PlazaPhotoInvite; ended: boolean; optedOut: Set<number> } | undefined;
  let photoId = 0;
  let nextId = 1;
  let online = 0;
  let tier = tiers[0];
  let tierIndex = 0;
  let egressBytesPerSecond = 0;
  let lastTick = now();
  let lastNearTick=lastTick;
  const nearVersions=new WeakMap<Peer,Map<number,number>>();
  const nearInterest=new WeakMap<Peer,{domain:string;revision:number;ids:Set<number>;cursor?:number}>();
  let candidateFootFrames=0,candidateNearFrames=0,candidateNearRecords=0;
  let closing = false;
  let stop: Promise<void> | undefined;
  const flightOptions=options.mountedFlight,flightLedger=options.anonymousGuest;
  const flightVersion=new WeakMap<Peer,number>(),flightBusy=new WeakSet<Peer>(),flightSnapshotBusy=new WeakSet<Peer>();
  function flightPeer(id:string){return [...peers.values()].find(p=>p.name&&p.guestPrincipal===id&&p.worldDomain==='mountain'&&flightLedger?.principal(id,p)===id);}
  function flightContext(id:string):MountedFlightContext|undefined{
    const p=flightPeer(id),d=worldDomains.get('mountain'),r=p?.record;
    if(!p||!d||!r||cableRideStore.get(String(p.id)))return;
    const foot=presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!foot)return;
    return {principalId:id,domainId:p.worldDomain,domainRevision:p.worldRevision,foot,
      fresh:p.recordAt!==undefined&&now()>=p.recordAt&&now()-p.recordAt<=cableRidePoseMaxAgeMs,connected:true};
  }
  const mountedFlight=flightOptions&&flightLedger&&flightOptions.create({
    context:flightContext,
    readFlight(id){const p=flightPeer(id);return p&&flightLedger.flightFor(id,p);},
    readIgnition:id=>flightPeer(id)?{keyOne:flightOptions.readKeyOne?.(id)===true,layersOverlap:nightFeed?.snapshot().layersOverlap===true}:undefined,
    flightPermitted:id=>flightOptions.inventory.readAssembly(id)?.ignited===true,
    canEnterSky:id=>flightOptions.inventory.readAssembly(id)?.ignited===true,
    now,tickSeconds:()=>.1,
    commitFlight(id,expected,next,landing,guard){
      const p=flightPeer(id),c=p?.guestCheckpoint,granted=flightOptions.inventory.fuelSeconds(id);
      if(!p||!c||granted===undefined||c.domain!=='mountain'||c.revision!==p.worldRevision)return false;
      const foot=landing&&{...landing.foot,yaw:next.state.flight!.heading};
      const d=worldDomains.get('mountain'),local=foot&&d&&worldFootToPresenceLocal(d,foot);
      if(landing&&(landing.domainId!=='mountain'||!foot||!local||!options.mountedGuestMotion?.supportsStep('mountain',foot,foot,0)))return false;
      const checkpoint=flightLedger.commitFlight(id,p,c,expected,next,granted,foot,()=>guard()&&flightPeer(id)===p&&p.guestCheckpoint===c);
      if(!checkpoint)return false;
      p.guestCheckpoint=checkpoint;
      if(local&&foot){
        p.record={id:p.id,east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100),yaw:Math.round(((foot.yaw%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*65536)&65535,seq:((p.record?.seq??0)+1)&65535};
        p.recordAt=now();p.guestMotionAt=p.recordAt;p.version++;syncWorldResumeTicket(p);
        send(p,JSON.stringify({type:'world-domain-foot',domain:'mountain',revision:p.worldRevision,version:p.version,foot}));
      }
      return true;
    },
  },id=>{const p=flightPeer(id),granted=flightOptions.inventory.fuelSeconds(id);return p&&granted!==undefined?flightLedger.availableFuel(id,p,granted):undefined;});
  const goalBLedger=options.anonymousGuest;
  const goalBBusy=new WeakSet<Peer>(),goalBFault=new WeakSet<Peer>(),goalBVersions=new WeakMap<Peer,number>();
  function goalBPeer(id:string){return [...peers.values()].find(p=>p.name&&p.guestPrincipal===id&&['sky','weiyang-hub'].includes(p.worldDomain)&&goalBLedger?.principal(id,p)===id);}
  const tourPeers=new WeakMap<Peer,{rev:number;at:number;clock:ReturnType<OriginalTourMount['clockAt']>;wire:ReturnType<typeof originalTourPresence>}>();
  const dockTime=new WeakMap<Peer,number>(),lastDock=new WeakMap<Peer,string>();
  let lastTourClock=-Infinity;
  function publishTourClock(time:number){
    if(!options.originalTourRail||time-lastTourClock<150)return;
    lastTourClock=time;const serverMs=wallNow();
    for(const p of peers.values())if(p.name&&p.guestPrincipal&&p.worldDomain==='town'){
      if(p.transport==='poll'){
        const i=p.outbox.findIndex(f=>f.t==='text'&&f.d.startsWith('{"type":"tour-rail-clock",'));
        if(i>=0){const [old]=p.outbox.splice(i,1);if(old?.t==='text')p.outboxBytes-=Buffer.byteLength(old.d);}
      }
      send(p,JSON.stringify({type:'tour-rail-clock',revision:p.worldRevision,serverMs}));
    }
  }
  // Only an original-station AOI is sampled; never construct vehicle clocks for distant peers.
  function tourDock(p:Peer,time:number){
    const mount=options.originalTourRail,c=p.guestCheckpoint,r=p.record,domain=worldDomains.get(p.worldDomain);
    if(!mount?.nearStation||!p.guestPrincipal||!p.name||!c||!r||!domain||p.worldDomain!=='town'||c.revision!==p.worldRevision||time-(dockTime.get(p)??-Infinity)<350)return;
    dockTime.set(p,time);const f=presenceLocalFootToWorld(domain,{east:r.east/100,north:r.north/100,height:r.height/100});let offer:'board'|'exit'|null=null;
    if(f&&(trainLocked(p)||mount.nearStation(f.east,f.north,f.height))&&tourPort(p,true)){
      const clk=tourPeers.get(p)!.clock,stop=clk.currentStop;
      if(trainLocked(p)){if(stop&&mount.exitable?.(stop.id))offer='exit';}
      else if(!p.guestAir&&!pendingPresentation(p)&&p.recordAt!==undefined&&!c.ride&&clk.canBoard(f.east,f.north,f.height)&&mount.stand(f.east,f.north,f.height))offer='board';
    }
    if(offer||lastDock.has(p)){send(p,JSON.stringify({type:'tour-rail-dock',revision:p.worldRevision,serverMs:wallNow(),action:offer}));if(offer)lastDock.set(p,offer);else lastDock.delete(p);}
  }
  const trainLocked=(p:Peer)=>!!p.guestCheckpoint?.tourRail;
  function tourPort(p:Peer,create=false){
    const mount=options.originalTourRail,ledger=options.anonymousGuest,id=p.guestPrincipal,domain=worldDomains.get(p.worldDomain);
    if(!mount||!ledger||!id||!domain||p.worldDomain!=='town'||!p.name||p.dropReason||peers.get(p.id)!==p||!p.guestCheckpoint||p.guestCheckpoint.domain!=='town'||p.guestCheckpoint.revision!==p.worldRevision||ledger.principal(id,p)!==id)return;
    let h=tourPeers.get(p);if(h&&h.rev!==p.worldRevision){h.wire.close();tourPeers.delete(p);h=undefined;}
    const t=wallNow();if(h){if(t<h.at)return;h.clock.update((t-h.at)/1000);h.at=t;return h.wire;}
    if(!create)return;
    if(!trainLocked(p)){
      const r=p.record,f=r&&presenceLocalFootToWorld(domain,{east:r.east/100,north:r.north/100,height:r.height/100});
      if(!f||!mount.nearStation?.(f.east,f.north,f.height))return;
    }
    const clock=mount.clockAt(t);
    const session=originalTourHostSession<GuestCheckpoint>(clock,{
      checkpoint:()=>p.guestCheckpoint,wallMs:wallNow,newId:()=>randomBytes(16).toString('hex'),
      accepted(){const r=p.record;if(!r||p.dropReason||peers.get(p.id)!==p||ledger.principal(id,p)!==id)return;const foot=presenceLocalFootToWorld(domain,{east:r.east/100,north:r.north/100,height:r.height/100});if(!foot)return;
        return {domainId:p.worldDomain,revision:p.worldRevision,foot:{...foot,yaw:r.yaw*2*Math.PI/65536},connected:true,grounded:!p.guestAir&&!pendingPresentation(p),fresh:p.recordAt!==undefined&&now()>=p.recordAt&&now()-p.recordAt<=cableRidePoseMaxAgeMs,busy:!!cableRideStore.get(String(p.id))||cableRideQueues.has(String(p.id))||!!p.guestCheckpoint?.ride||spaceBlocks(p)||flightBlocks(p)||goalBBlocked(p)};
      },
      certify:(east,north,height)=>!!worldFootToPresenceLocal(domain,{east,north,height})&&mount.stand(east,north,height),
      commitWalk:(from,to)=>p.guestCheckpoint===from&&persistGuest(p,to),
      commitTicket:(from,to,guard)=>{if(p.guestCheckpoint!==from||!ledger.commitTourRail(id,p,from,to,guard))return false;p.guestCheckpoint=to;return true;},
    });
    const wire=originalTourPresence(session,{revision:()=>p.worldRevision,ticket:()=>p.guestCheckpoint?.tourRail?.id,allowed:()=>allowEvent(p,now()),now:wallNow,send:m=>send(p,JSON.stringify(m)),
      present:seat=>{
        if(!seat||!trainLocked(p)){tourDisplay.delete(p);return;}
        const local=worldFootToPresenceLocal(domain,seat);if(!local)return;
        const old=tourDisplay.get(p)??p.record;
        const next={id:p.id,east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100),
          yaw:Math.round(((seat.yaw%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*65536)&65535,seq:((old?.seq??0)+1)&65535};
        if(!old||old.east!==next.east||old.north!==next.north||old.height!==next.height||old.yaw!==next.yaw){tourDisplay.set(p,next);p.version++;}
      },land:()=>{tourDisplay.delete(p);const foot=p.guestCheckpoint?.foot;if(foot)goalBCorrection(p,foot);}});
    tourPeers.set(p,{rev:p.worldRevision,at:t,clock,wire});if(trainLocked(p))wire.resume();return wire;
  }
  function goalBContext(id:string):GoalBContact|undefined{
    const p=goalBPeer(id),r=p?.record,d=p&&worldDomains.get(p.worldDomain);
    if(!p||!r||!d||cableRideStore.get(String(p.id)))return;
    const f=presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!f)return;
    return {principalId:id,domainId:p.worldDomain,domainRevision:p.worldRevision,foot:{...f,yaw:r.yaw*Math.PI*2/65536},fresh:p.recordAt!==undefined&&now()>=p.recordAt&&now()-p.recordAt<=cableRidePoseMaxAgeMs,connected:true,grounded:!p.guestAir&&!pendingPresentation(p),acceptedAt:p.recordAt};
  }
  function d07Contact(p:Peer){
    if(!mountedGoalB?.nativeD07||p.worldDomain!=='weiyang-hub')return;
    const id=p.guestPrincipal,c=id&&goalBContext(id);
    if(!c||c.domainId!=='weiyang-hub'||!c.grounded||!c.fresh||c.acceptedAt===undefined)return;
    return {principal:c.principalId,domain:c.domainId,revision:c.domainRevision,foot:c.foot,grounded:true,acceptedAt:c.acceptedAt};
  }
  const dreamTickets=new WeakMap<object,{id:string;ticket:object;revision:number}>();
  const dreamActive=(p:Peer)=>{
    try{return !!p.guestPrincipal&&!!options.skyDreamGeometry&&goalBLedger?.skyDreamActiveFor(p,p.guestPrincipal)===true&&
      p.worldDomain==='sky'&&p.worldRevision===p.guestCheckpoint?.revision&&options.skyDreamGeometry.activate()===true;}catch{return false;}
  };
  const dreamHost=createSkyDreamDialogueHost({
    context(owner){
      const p=owner as Peer,id=p.guestPrincipal,c=id&&goalBContext(id);
      if(!id||!c||goalBPeer(id)!==p||!c.fresh||p.guestAir||pendingPresentation(p)||trainLocked(p)||spaceBlocks(p)||flightBlocks(p)||goalBBlocked(p)||
        !dreamActive(p)||!options.mountedGuestMotion?.supportsStep('sky',c.foot,c.foot,0))return;
      const local=options.skyDreamGeometry?.local(c.foot);if(!local)return;
      return {principal:id,domain:c.domainId,revision:c.domainRevision,local,fresh:c.fresh,connected:c.connected};
    },
    dreamActive:owner=>dreamActive(owner as Peer),
    readMask:(owner,id)=>goalBLedger?.skyDreamFor(owner,id),
    commitMask:(owner,id,before,after,guard)=>goalBLedger?.commitSkyDream(owner,id,before,after,guard)===true,
    lineDelivered:(owner,ticket)=>dreamTickets.get(owner)?.ticket===ticket,
    walkedAll:(owner,id)=>goalBLedger?.skyWalkFor(owner,id)===7,
  });
  function publishSkyDream(p:Peer){
    if(!options.skyDreamGeometry||!p.guestPrincipal||p.worldDomain!=='sky')return;
    send(p,JSON.stringify({type:'event',kind:'sky-dream-state',domainRevision:p.worldRevision,active:dreamActive(p),mask:goalBLedger?.skyDreamFor(p,p.guestPrincipal)}));
  }
  function receiveSkyDream(p:Peer,m:Record<string,unknown>){
    if(!options.skyDreamGeometry||!p.guestPrincipal||m.domainRevision!==p.worldRevision||!allowEvent(p,now()))return;
    const intent=parseSkyDreamDialogueIntent(m.intent);if(!intent)return;
    try{
      if(intent.action==='cancel'){dreamHost.cancel(p);dreamTickets.delete(p);return;}
      if(intent.action==='begin'){
        dreamTickets.delete(p);
        const handle=dreamHost.begin(p);if(!handle)return;
        const id=randomBytes(24).toString('hex');
        const lines=handle.handoff?skyDreamCandidateHandoff:skyDreamCandidateLines[handle.who];
        if(send(p,JSON.stringify({type:'event',kind:'sky-dream-dialogue',domainRevision:p.worldRevision,who:handle.who,handoff:handle.handoff,lines,ticket:{id},review:'candidate'})))
          dreamTickets.set(p,{id,ticket:handle.ticket,revision:p.worldRevision});
        else dreamHost.cancel(p);
        return;
      }
      const t=dreamTickets.get(p),wire=intent.ticket as Record<string,unknown>;
      if(!t||t.revision!==p.worldRevision||Object.keys(wire).length!==1||wire.id!==t.id)return;
      if(dreamHost.finish(p,t.ticket)){
        dreamTickets.delete(p);
        publishSkyDream(p);
      }
    }catch{dreamHost.cancel(p);dreamTickets.delete(p);}
  }
  if(options.mountedGoalBTransport&&(!goalBLedger?.wingFor||!goalBLedger.commitWing||!goalBLedger.contactsForDomain))throw Error('Mounted Goal B needs durable guest writer ports');
  let mountedGoalB:MountedGoalBTransport|undefined;
  function goalBBlocked(p:Peer){
    if(!mountedGoalB||!p.guestPrincipal||!['sky','weiyang-hub'].includes(p.worldDomain))return false;
    try{return goalBFault.has(p)||goalBBusy.has(p)||mountedGoalB.blocksMotion(p.guestPrincipal);}catch{return true;}
  }
  function goalBContacts(){
    const byId=new Map((goalBLedger?.contactsForDomain?.('weiyang-hub')??[]).map(c=>[c.principalId,c]));
    for(const p of peers.values())if(p.guestPrincipal&&p.worldDomain==='weiyang-hub'){
      const c=goalBContext(p.guestPrincipal);if(c)byId.set(c.principalId,{principalId:c.principalId,domainId:c.domainId,foot:c.foot});
    }
    return [...byId.values()];
  }
  function goalBCorrection(p:Peer,foot:NonNullable<GuestCheckpoint['foot']>){
    const d=worldDomains.get(p.worldDomain),local=d&&worldFootToPresenceLocal(d,foot);
    if(!local)throw Error('Unsafe committed transport exit');
    p.record={id:p.id,east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100),
      yaw:Math.round(((foot.yaw%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*65536)&65535,seq:((p.record?.seq??0)+1)&65535};
    p.recordAt=now();p.guestMotionAt=p.recordAt;p.version++;syncWorldResumeTicket(p);
    send(p,JSON.stringify({type:'world-domain-foot',domain:p.worldDomain,revision:p.worldRevision,version:p.version,foot}));
  }
  mountedGoalB=await options.mountedGoalBTransport?.({
    orbitalAllowed:createSkyDreamOrbitalRead({
      active(id){
        const p=goalBPeer(id),c=goalBContext(id);
        if(!p||!c||p.guestAir||pendingPresentation(p)||p.worldRevision!==p.guestCheckpoint?.revision||
           p.worldDomain!==p.guestCheckpoint.domain||p.guestCheckpoint.ride)return;
        return {principal:c.principalId,owner:p,domain:c.domainId,fresh:c.fresh,connected:c.connected};
      },
      skyDreamFor:(owner,id)=>goalBLedger?.skyDreamFor(owner,id),
      readAssembly:id=>flightOptions?.inventory.readAssembly(id),
    }),
    fleetDurableRecovery(id){
      // The committed guest landing deliberately has no fresh recordAt.
      // Bind only that authenticated, unchanged durable exact foot and the
      // ORIGINAL earned orbital proof. This is *not* a motion permission;
      // its only caller may recover the source before stationary certification.
      const p=goalBPeer(id),c=goalBContext(id),cp=p?.guestCheckpoint,d=p&&worldDomains.get(p.worldDomain);
      if(!p||!c||!d||p.recordAt!==undefined||p.guestAir||pendingPresentation(p)||p.guestPrincipal!==id||!p.record||
         c.domainId!=='weiyang-hub'||cp?.domain!==c.domainId||cp.revision!==c.domainRevision||cp.ride||!cp.foot||
         JSON.stringify(goalBLedger?.checkpointForPrincipal(id))!==JSON.stringify(cp))return;
      const local=worldFootToPresenceLocal(d,cp.foot);
      if(!local||p.record.east!==Math.round(local.east*100)||p.record.north!==Math.round(local.north*100)||p.record.height!==Math.round(local.height*100))return;
      if(goalBLedger?.skyDreamFor(p,id)!==15)return;
      const assembly=flightOptions?.inventory.readAssembly(id);
      if(!assembly||assembly.ignited!==true||!Number.isSafeInteger(assembly.revision)||assembly.revision<4||
         assembly.installed.length!==3||!assembly.installed.includes('booster')||!assembly.installed.includes('snow-wing')||!assembly.installed.includes('navigation-core'))return;
      return cp;
    },
    now,wallNow,context:goalBContext,checkpoint:id=>goalBLedger!.checkpointForPrincipal(id),
    checkpointWalk(id){const p=goalBPeer(id),c=goalBContext(id);if(!p||!c?.fresh||mountedGoalB?.blocksMotion(id)||!p.guestCheckpoint||p.guestCheckpoint.ride)return false;
      const cp={domain:c.domainId,revision:c.domainRevision,foot:c.foot};return persistGuest(p,cp);},
    contacts:goalBContacts,
    readWing(id){const p=goalBPeer(id);return p&&goalBLedger!.wingFor!(id,p);},
    commitWing(id,prior,next,guard){const p=goalBPeer(id),cp=p?.guestCheckpoint;if(!p||!cp)return false;
      return goalBLedger!.commitWing!(id,p,cp,prior,next,()=>goalBPeer(id)===p&&p.guestCheckpoint===cp&&guard());},
    commitGuest(id,source,target){const p=goalBPeer(id);if(!p||JSON.stringify(p.guestCheckpoint)!==JSON.stringify(source)||!goalBLedger!.commit(id,p,source,target))return false;
      p.guestCheckpoint=target;return true;},
  });
  function publishGoalB(p:Peer,exitFoot?:NonNullable<GuestCheckpoint['foot']>){
    if(!mountedGoalB||!p.guestPrincipal||!['sky','weiyang-hub'].includes(p.worldDomain)||goalBFault.has(p))return;
    try{const v=(goalBVersions.get(p)??0)+1,m=mountedGoalB.snapshot(p.guestPrincipal,p.worldRevision,v,exitFoot);
      if(m){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',...m}));}
      if(mountedGoalB.nativeD09Fleet&&p.worldDomain==='weiyang-hub'){
        const state=mountedGoalB.nativeD09Fleet.packet(p.guestPrincipal,p.worldRevision);
        if(state){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',kind:'d09-fleet-runtime',version:v,state}));}
      }
      if(mountedGoalB.nativeD09Expedition&&p.worldDomain==='weiyang-hub'){
        const state=mountedGoalB.nativeD09Expedition.packet(p.guestPrincipal,p.worldRevision);
        if(state){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',kind:'d09-expedition-runtime',version:v,state}));}
      }
      if(mountedGoalB.nativeD07Service&&p.worldDomain==='weiyang-hub'){
        const state=mountedGoalB.nativeD07Service.packet(p.guestPrincipal,p.worldRevision);
        if(state){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',kind:'d07-service-runtime',version:v,state}));}
      }
      publishX01Seat(p);
      if(mountedGoalB.nativeD07&&p.worldDomain==='weiyang-hub'){
        const state=mountedGoalB.nativeD07.packet(p.guestPrincipal,p.worldRevision);
        if(state){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',kind:'d07-joint-runtime',version:v,state}));}
      }
    }catch{goalBFault.add(p);}
  }
  async function receiveGoalBAction(p:Peer,m:Record<string,unknown>){
    if(!mountedGoalB||!p.guestPrincipal||m.domainRevision!==p.worldRevision||goalBBusy.has(p)||goalBFault.has(p)||!allowEvent(p,now()))return;
    const c=goalBContext(p.guestPrincipal);if(!c?.fresh)return;
    if(m.kind==='d19-landing-ready'){
      if(!mountedGoalB.nativeD09Fleet||!d07Contact(p))return;
      try{mountedGoalB.nativeD09Fleet.acknowledgeD19Landing(c.principalId,c.domainRevision,m.intent);}catch{/* fail closed */}
      return;
    }
    if(m.kind==='d19-threshold-ready'){
      if(!mountedGoalB.nativeD09Fleet||!d07Contact(p))return;
      try{mountedGoalB.nativeD09Fleet.acknowledgeD19Threshold(c.principalId,c.domainRevision,m.intent);}catch{/* fail closed */}
      return;
    }
    if(m.kind==='d09-fleet-action'){
      if(!mountedGoalB.nativeD09Fleet||!d07Contact(p))return;
      try{mountedGoalB.nativeD09Fleet.action(c.principalId,c.domainRevision,m.intent);publishGoalB(p);}catch{/* fail closed */}
      return;
    }
    if(m.kind==='d09-expedition-action'){
      if(!mountedGoalB.nativeD09Expedition||!d07Contact(p))return;
      try{mountedGoalB.nativeD09Expedition.action(c.principalId,c.domainRevision,m.intent);publishGoalB(p);}catch{/* fail closed */}
      return;
    }
    if(m.kind==='d07-service-action'){
      if(!mountedGoalB.nativeD07Service||!d07Contact(p))return;
      try{mountedGoalB.nativeD07Service.action(c.principalId,c.domainRevision,m.intent);publishGoalB(p);}catch{/* fail closed */}
      return;
    }
    if(m.kind==='d07-joint-action'){
      if(!mountedGoalB.nativeD07||!d07Contact(p))return;
      try{mountedGoalB.nativeD07.action(c.principalId,c.domainRevision,m.intent);publishGoalB(p);}catch{/* fail closed; never advance game authority */}return;
    }
    goalBBusy.add(p);
    try{
      const r=await mountedGoalB.action(c.principalId,c.domainRevision,m.kind as 'sky-wing-action'|'weiyang-elevator-action',m.intent);
      if(peers.get(p.id)!==p||p.worldRevision!==c.domainRevision)return;
      if(r.accepted&&r.exitFoot)goalBCorrection(p,r.exitFoot);
      publishGoalB(p,r.accepted?r.exitFoot:undefined);
    }catch{
      // If the guest CAS succeeded but journal finalize failed, do not
      // resume ordinary movement from the obsolete floor. Reconnect/restart
      // reads the exact durable guest checkpoint and reconciles the journal.
      goalBFault.add(p);
    }finally{goalBBusy.delete(p);}
  }
  let lastGoalBTick=now(),goalBTickBusy=false;
  function tickGoalB(time:number){
    if(!mountedGoalB||goalBTickBusy||time-lastGoalBTick<100)return;
    lastGoalBTick=time;goalBTickBusy=true;
    const active=[...peers.values()].filter(p=>p.guestPrincipal&&!spaceBlocks(p)&&['sky','weiyang-hub'].includes(p.worldDomain));
    for(const p of active)if(goalBBlocked(p))p.recordAt=time;
    void mountedGoalB.tick(active.flatMap(p=>p.guestPrincipal&&!goalBFault.has(p)?[p.guestPrincipal]:[]))
      .then(()=>{for(const p of active)if(peers.get(p.id)===p)publishGoalB(p);})
      .catch(()=>{for(const p of active)goalBFault.add(p);}).finally(()=>{goalBTickBusy=false;});
  }
  function flightBlocks(p:Peer){
    if(p.worldDomain!=='mountain'||!p.guestPrincipal)return false;
    try{const row=flightLedger?.flightFor(p.guestPrincipal,p),f=row?.state.flight;
      return !!f&&(f.phase!=='landed'||(mountedFlight?mountedFlight.awaitingSky(p.guestPrincipal):f.touchdown==='roof'));
    }catch{return true;}
  }
  function flightAllowsTransfer(p:Peer,target:string){
    if(spaceBlocks(p))return false;
    if(goalBBlocked(p)){
      if(!p.guestPrincipal||goalBFault.has(p)||goalBBusy.has(p)||!mountedGoalB?.allowsTransfer(p.guestPrincipal,target))return false;
    }
    return !flightBlocks(p)||!!(p.guestPrincipal&&mountedFlight&&target==='sky'&&mountedFlight.awaitingSky(p.guestPrincipal));
  }
  async function publishFlight(p:Peer){
    if(!mountedFlight||p.worldDomain!=='mountain'||!p.guestPrincipal||flightSnapshotBusy.has(p))return;
    flightSnapshotBusy.add(p);
    try{const version=(flightVersion.get(p)??0)+1,state=await mountedFlight.snapshot(p.guestPrincipal,version);
      if(state&&peers.get(p.id)===p&&state.domainRevision===p.worldRevision&&p.worldDomain==='mountain'){
        flightVersion.set(p,version);send(p,JSON.stringify({type:'event',kind:'flight-runtime',state}));
      }
    }catch{/* no uncommitted snapshot */}finally{flightSnapshotBusy.delete(p);}
  }
  async function receiveFlightAction(p:Peer,m:Record<string,unknown>){
    if(!mountedFlight||!p.guestPrincipal||m.domainRevision!==p.worldRevision||!validGoalBFlightIntent(m.intent)||!allowEvent(p,now()))return;
    const c=flightContext(p.guestPrincipal);if(!c?.fresh)return;
    if(m.intent.action==='launch'){
      checkpointGuestWalk(p,true);
      if(!p.guestCheckpoint?.foot||Math.hypot(p.guestCheckpoint.foot.east-c.foot.east,p.guestCheckpoint.foot.north-c.foot.north,p.guestCheckpoint.foot.height-c.foot.height)>.035)return;
    }
    try{await mountedFlight.action(c,m.intent);await publishFlight(p);}catch{/* rejected or failed durable commit */}
  }
  let lastFlightTick=now();
  function tickFlights(time:number){
    if(!mountedFlight||time-lastFlightTick<100)return;
    lastFlightTick=time;
    for(const p of peers.values()){
      if(!p.guestPrincipal||spaceBlocks(p)||!flightBlocks(p)||flightBusy.has(p))continue;
      const id=p.guestPrincipal;
      if(mountedFlight.awaitingSky(id)){p.recordAt=time;continue;}
      flightBusy.add(p);p.recordAt=time;
      void mountedFlight.tick(id).catch(()=>false).finally(()=>{flightBusy.delete(p);});
    }
  }

  // Existing Node timer is the sole scheduler. The mounted source supplies
  // accepted state and atomic commits; no client position/tick starts a mission.
  const spaceRuntime=options.mountedSpaceMission;
  const spaceFault=new WeakSet<Peer>(),spaceVersions=new WeakMap<Peer,number>();
  function spaceContext(p:Peer):SpaceMissionContact|undefined{
    if(!spaceRuntime||!p.name||!p.guestPrincipal||options.anonymousGuest?.principal(p.guestPrincipal,p)!==p.guestPrincipal)return;
    const time=now();
    return {principalId:p.guestPrincipal,domainId:p.worldDomain,domainRevision:p.worldRevision,connected:true,
      fresh:!p.guestAir&&!pendingPresentation(p)&&p.recordAt!==undefined&&time>=p.recordAt&&time-p.recordAt<=cableRidePoseMaxAgeMs};
  }
  function spaceBlocks(p:Peer){
    const c=spaceContext(p);if(!c)return false;
    try{return spaceFault.has(p)||spaceRuntime!.blocksMotion(c);}catch{spaceFault.add(p);return true;}
  }
  function spaceConflicts(p:Peer){
    if(flightBlocks(p)||goalBBlocked(p)||cableRideStore.get(String(p.id))||p.guestCheckpoint?.ride)return true;
    if(!(p.worldDomain==='west'||p.worldDomain.startsWith('underground/'))||!options.undergroundRuntime)return false;
    try{const c=authenticatedContact(p,true);return !c||options.undergroundRuntime.blocksMotion(c);}catch{return true;}
  }
  function publishSpaceMission(p:Peer,c:SpaceMissionContact){
    if(spaceFault.has(p))return;
    try{
      const state=spaceRuntime!.snapshot(c);if(!state)return;
      const version=(spaceVersions.get(p)??0)+1;
      const payload=JSON.stringify({type:'event',kind:'space-mission-runtime',version,state});
      if(Buffer.byteLength(payload)>64*1024)throw Error('space snapshot too large');
      // Only superseding mission snapshots may coalesce. Do not discard
      // reliable gameplay/transfer events or another session's frames.
      if(p.transport==='poll'){
        const prefix='{"type":"event","kind":"space-mission-runtime",';
        const i=p.outbox.findIndex(f=>f.t==='text'&&f.d.startsWith(prefix));
        if(i>=0){const [old]=p.outbox.splice(i,1);if(old?.t==='text')p.outboxBytes-=Buffer.byteLength(old.d);}
      }
      if(send(p,payload))spaceVersions.set(p,version);
    }catch{spaceFault.add(p);}
  }
  function receiveSpaceMissionAction(p:Peer,m:Record<string,unknown>){
    const c=spaceContext(p),intent=parseSpaceMissionIntent(m.intent);
    if(!c||!intent||m.domainRevision!==c.domainRevision||!spaceBlocks(p)||spaceFault.has(p)||!c.fresh||
       spaceConflicts(p)||!allowEvent(p,now()))return;
    try{if(spaceRuntime!.action(c,intent,now()))publishSpaceMission(p,c);}catch{spaceFault.add(p);}
  }
  let lastSpaceTick=now(),spaceFrame=0;
  function rejectSpaceMissionDeparture(p:Peer,reason:string){
    send(p,JSON.stringify({type:'space-mission-departure-result',domain:p.worldDomain,revision:p.worldRevision,accepted:false,reason}));
  }
  const x01SeatFrames=new WeakMap<Peer,{key:string;at:number;version:number}>();
  function x01Context(p:Peer):{principal:string;context:X01SeatContext}|undefined{
    const c=spaceContext(p);
    if(!c?.fresh||c.domainId!=='weiyang-hub'||spaceFault.has(p)||spaceConflicts(p))return;
    const domain=worldDomains.get(c.domainId),record=p.record;
    if(!domain||!record)return;
    const foot=presenceLocalFootToWorld(domain,{east:record.east/100,north:record.north/100,height:record.height/100});
    if(!foot)return;
    return {principal:c.principalId,context:{domainId:c.domainId,domainRevision:c.domainRevision,foot,pc:p.x01Desktop===true}};
  }
  function publishX01Seat(p:Peer,force=false){
    if(!options.mountedSpaceSeatStatus||p.worldDomain!=='weiyang-hub')return;
    const q=x01Context(p);
    let status:X01SeatStatus={seatable:false,seated:false,departureReady:false};
    if(q)try{status=options.mountedSpaceSeatStatus(q.principal,q.context);}catch{/* keep closed */}
    const state={domain:p.worldDomain,domainRevision:p.worldRevision,...status},key=JSON.stringify(state);
    const old=x01SeatFrames.get(p),t=now();
    if(!force&&old?.key===key&&t-old.at<500)return;
    const version=(old?.version??0)+1;
    if(send(p,JSON.stringify({type:'event',kind:'x01-seat-runtime',version,state})))x01SeatFrames.set(p,{key,at:t,version});
  }
  function receiveX01Seat(p:Peer,m:Record<string,unknown>){
    if(!options.mountedSpaceSeat||m.domainRevision!==p.worldRevision||Object.keys(m).sort().join(',')!=='domainRevision,kind,type'||!allowEvent(p,now()))return;
    const q=x01Context(p);
    if(q&&!spaceBlocks(p))try{options.mountedSpaceSeat(q.principal,q.context);}catch{/* rejected */}
    publishX01Seat(p,true);
  }
  function receiveSpaceMissionDeparture(p:Peer,m:Record<string,unknown>){
    // Always use current actual certified foot and the server-owned explicit
    // seat/lease in the production authority, never wire position or flags.
    if(!spaceRuntime||!options.mountedSpaceDepart){rejectSpaceMissionDeparture(p,'unavailable');return;}
    if(m.domainRevision!==p.worldRevision||Object.keys(m).sort().join(',')!=='domainRevision,kind,type'||!allowEvent(p,now()))return;
    const q=x01Context(p);
    if(!q){rejectSpaceMissionDeparture(p,'unconfirmed-foot');return;}
    const c=spaceContext(p)!;
    try{if(spaceRuntime.blocksMotion(c)){rejectSpaceMissionDeparture(p,'mission-active');return;}}catch{spaceFault.add(p);rejectSpaceMissionDeparture(p,'host-fault');return;}
    let admitted=false;
    try{
      // Old isolated wire-only test adapters without the seat module keep
      // their historical callback shape. Production always installs it.
      if(options.mountedSpaceSeat&&!q.context.pc){rejectSpaceMissionDeparture(p,'desktop-only');return;}
      const contact=options.mountedSpaceSeat?q.context:{domainId:q.context.domainId,domainRevision:q.context.domainRevision,foot:q.context.foot};
      admitted=options.mountedSpaceDepart(q.principal,contact);
    }catch{/* fail closed */}
    if(admitted)publishSpaceMission(p,c);
    else rejectSpaceMissionDeparture(p,options.mountedSpaceSeat?'original-seat-or-orbital-prerequisite':'console-or-orbital-prerequisite');
  }
  function tickSpaceMissions(time:number){
    if(!spaceRuntime||time-lastSpaceTick<50)return;
    lastSpaceTick+=50;
    if(time-lastSpaceTick>=50)lastSpaceTick=time;
    const publish=++spaceFrame%2===0;
    for(const p of peers.values()){
      if(!spaceBlocks(p)||spaceFault.has(p))continue;
      const c=spaceContext(p);if(!c)continue;
      // No overlapping legacy transport owner. A source inconsistency locks
      // movement and requires recovery; it must not advance two reducers.
      if(spaceConflicts(p)){spaceFault.add(p);continue;}
      try{
        p.recordAt=time;
        spaceRuntime.tick(c,time);
        if(publish)publishSpaceMission(p,c);
      }catch{spaceFault.add(p);try{spaceRuntime.disconnect(c.principalId);}catch{/* isolate faulty source */}}
    }
  }

  function send(peer: Peer, data: string | Uint8Array) {
    const bytes = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
    if (peer.transport === 'poll') {
      // 快照是状态而非事件：队列里只保留最新一帧，慢轮询者不会积压旧位置。
      if (typeof data !== 'string' && data[0] !== SNOWBALL_EVENT_PREFIX) {
        const stale = peer.outbox.findIndex(frame => frame.t === 'bin' && frame.d[0] !== SNOWBALL_EVENT_PREFIX);
        if (stale >= 0) {
          peer.outboxBytes -= (peer.outbox[stale] as { d: Uint8Array }).d.byteLength;
          peer.outbox.splice(stale, 1);
        }
      }
      if (peer.outboxBytes + bytes > pollOutboxLimitBytes) return false;
      peer.outbox.push(typeof data === 'string' ? { t: 'text', d: data } : { t: 'bin', d: data });
      peer.outboxBytes += bytes;
      egress.record(now(), bytes);
      return true;
    }
    const socket = peer.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > backlogLimit) return false;
    socket.send(data);
    egress.record(now(), bytes);
    return true;
  }

  function sweepWorldResumeTickets(time = now()) {
    for (const [token, ticket] of worldResumeTickets) {
      if (!ticket.active && ticket.expiresAt <= time) {
        worldResumeTickets.delete(token);
        transferReplies.clearPlayer(String(ticket.id));
        cableRideReplies.clearPlayer(String(ticket.id));
        cableRideStore.clear(String(ticket.id));
      }
    }
  }

  function issueWorldResumeTicket(peer: Peer, prior?: PresenceResumeTicket) {
    if (!options.worldDomainEndpoints?.length || !peer.name) return undefined;
    sweepWorldResumeTickets();
    if (!prior && worldResumeTickets.size >= worldResumeTicketLimit) {
      // Evict oldest suspended tickets only; never revoke a live peer's credential.
      const oldest = [...worldResumeTickets].find(([, ticket]) => !ticket.active);
      if (oldest) {
        worldResumeTickets.delete(oldest[0]);
        transferReplies.clearPlayer(String(oldest[1].id));
        cableRideReplies.clearPlayer(String(oldest[1].id));
        cableRideStore.clear(String(oldest[1].id));
      } else return undefined;
    }
    const token = randomBytes(32).toString('base64url');
    if (prior) worldResumeTickets.delete(prior.token);
    const ticket: PresenceResumeTicket = prior ?? {
      token, guestPrincipal:peer.guestPrincipal,id: peer.id, name: peer.name!, worldDomain: peer.worldDomain,
      worldRevision: peer.worldRevision, record: peer.record && { ...peer.record }, active: true, expiresAt: 0,
    };
    ticket.token = token;
    ticket.id = peer.id;
    ticket.name = peer.name!;
    ticket.worldDomain = peer.worldDomain;
    ticket.worldRevision = peer.worldRevision;
    ticket.record = peer.record && { ...peer.record };
    ticket.active = true;
    ticket.expiresAt = 0;
    peer.resumeTicket = ticket;
    worldResumeTickets.set(token, ticket);
    return token;
  }

  function syncWorldResumeTicket(peer: Peer) {
    const ticket = peer.resumeTicket;
    if (!ticket) return;
    ticket.name = peer.name ?? ticket.name;
    ticket.worldDomain = peer.worldDomain;
    ticket.worldRevision = peer.worldRevision;
    ticket.record = peer.record && { ...(peer.guestAir?.ground??peer.record) };
  }

  function resumeWorldPeer(peer: Peer, tokenValue: unknown, name: string) {
    if (tokenValue === undefined) return { attempted: false as const };
    if (typeof tokenValue !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(tokenValue) ||
        peer.worldDomain !== defaultWorldDomain || options.summitRoom) return { attempted: true as const };
    sweepWorldResumeTickets();
    const ticket = worldResumeTickets.get(tokenValue);
    if (!ticket || ticket.active || ticket.expiresAt <= now() || ticket.name !== name || ticket.guestPrincipal!==peer.guestPrincipal || (peer.guestCheckpoint&&(ticket.worldDomain!==peer.guestCheckpoint.domain||ticket.worldRevision!==peer.guestCheckpoint.revision)) || peers.has(ticket.id)) {
      return { attempted: true as const };
    }
    worldResumeTickets.delete(ticket.token);
    peers.delete(peer.id);
    peer.id = ticket.id;
    peer.worldDomain = ticket.worldDomain;
    peer.worldRevision = ticket.worldRevision;
    peer.record = ticket.record && { ...ticket.record };
    peer.recordAt = peer.record ? now() : undefined;
    peer.resumeTicket = ticket;
    peers.set(peer.id, peer);
    return { attempted: true as const, ticket };
  }

  /** 协议错误时断开该对等端：WS 关连接（1008），轮询直接回收会话。 */
  function failPeer(peer: Peer) {
    peer.dropReason ??= 'protocol-error';
    if (peer.transport === 'ws') peer.socket?.close(1008);
    else remove(peer);
  }

  /** 对等端主动离开（leave 消息）：与 failPeer 同路，只是 WS 侧用普通关闭。 */
  function closePeer(peer: Peer) {
    peer.dropReason ??= 'leave';
    if (peer.transport === 'ws') peer.socket?.close();
    else remove(peer);
  }

  function drainOutbox(peer: Peer) {
    const messages = peer.outbox.map(frame => frame.t === 'text'
      ? { t: 'text', d: frame.d }
      : { t: 'bin', d: Buffer.from(frame.d).toString('base64') });
    peer.outbox = [];
    peer.outboxBytes = 0;
    return messages;
  }

  function createPeer(transport: 'ws' | 'poll', socket?: WebSocket,
    initialDomain: string = defaultWorldDomain,guestRequest?:IncomingMessage): Peer {
    while (nextId === MASCOT_ACTOR_ID || peers.has(nextId)) nextId = nextId % 65535 + 1;
    const id = nextId;
    nextId = nextId % 65535 + 1;
    const t = now();
    const peer: Peer = {
      transport, socket, id, worldDomain: initialDomain, worldRevision: 0,guestRequest,x01Desktop:desktopX01Request(guestRequest?.headers),
      visible: [], version: 0, alive: true, tokens: rateBurst,
      tokenAt: t, outbox: [], outboxBytes: 0, lastPollAt: t,
      throws: { tokens: throwBurst, at: t }, chat: { tokens: 2, at: t }, poseRate: { tokens: 5, at: t },
      snowPlace: { tokens: 6, at: t }, nextSnowfightRequest: 0, pose: 0,
      floodAt: t, floodCount: 0, pendingThrows: new Map(),
      nextClockSample: 0, nextBellRequest: 0, nextPhotoRequest: 0, nextFireworksRequest: 0, nextPersonalFireworks: 0, nextFirecracker: 0,
    };
    peers.set(id, peer);
    return peer;
  }

  function readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', chunk => {
        size += (chunk as Buffer).byteLength;
        if (size > pollBodyLimitBytes) { reject(new Error('body too large')); req.destroy(); return; }
        chunks.push(chunk as Buffer);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  /**
   * S3 备用通道端点（与 WS 共用 peers 与全部接收逻辑，只是传输换成 HTTP 往返）：
   * - POST /presence/poll/join {name} → {session, id, messages}（messages 为入队帧：text 原文 / bin base64）
   * - POST /presence/poll（头 x-presence-session）{state?: base64(12B), events?: [{t,d}]} → {messages}
   * - POST /presence/poll/leave（头 x-presence-session）→ {}
   */
  async function handlePoll(req: IncomingMessage, res: ServerResponse, route: PollEndpointRoute) {
    const reply = (status: number, payload: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    };
    if (req.method !== 'POST') {
      if (route.action === 'join') connLog('poll', '-', 'attempt', 'method');
      reply(405, { error: 'method' });
      return;
    }
    const origin = req.headers.origin;
    if (origin) {
      try {
        const source = new URL(origin);
        if ((source.protocol !== 'https:' && source.protocol !== 'http:') || source.host !== req.headers.host) {
          if (route.action === 'join') connLog('poll', '-', 'attempt', 'origin');
          reply(403, { error: 'origin' });
          return;
        }
      } catch {
        if (route.action === 'join') connLog('poll', '-', 'attempt', 'origin');
        reply(403, { error: 'origin' });
        return;
      }
    }
    let body: { name?: unknown; cableScene?:unknown; cableDockHints?:unknown; state?: unknown; events?: unknown; presenceFrame?:unknown; passportCredential?:unknown; resumeToken?:unknown };
    try { body = JSON.parse(await readBody(req) || '{}') as typeof body; }
    catch {
      if (route.action === 'join') connLog('poll', '-', 'attempt', 'body');
      reply(400, { error: 'body' });
      return;
    }

    if (route.action === 'join') {
      if (route.domainId !== defaultWorldDomain) {
        let authorized = false;
        try { authorized = await options.authorizeInitialWorldDomain?.(route.domainId, 'poll', req, body) ?? false; }
        catch { authorized = false; }
        if (!authorized) { reply(403, { error: 'domain-locked' }); return; }
      }
      if (closing || peers.size >= MAX_SESSIONS) {
        connLog('poll', '-', 'attempt', 'full');
        reply(503, { error: 'full' });
        return;
      }
      connLog('poll', '-', 'attempt', 'accepted');
      const peer = createPeer('poll', undefined, route.domainId,req);
      connLog('poll', peer.id, 'session', 'ok');
      receiveText(peer, Buffer.from(JSON.stringify({ type: 'join', name: body.name,cableScene:body.cableScene, cableDockHints:body.cableDockHints, presenceFrame:body.presenceFrame,
        passportCredential:body.passportCredential, resumeToken:body.resumeToken }), 'utf8'));
      if (!peer.name || !peers.has(peer.id)) { reply(400, { error: 'name' }); return; }
      const session = randomBytes(16).toString('hex');
      peer.session = session;
      pollSessions.set(session, peer);
      reply(200, { session, id: peer.id, messages: drainOutbox(peer) });
      return;
    }

    const token = req.headers['x-presence-session'];
    const peer = typeof token === 'string' ? pollSessions.get(token) : undefined;
    if (!peer || !peers.has(peer.id)) {
      connLog('poll', '-', 'session', 'unknown');
      reply(401, { error: 'session' });
      return;
    }
    if(options.anonymousGuest&&(!peer.guestPrincipal||!options.anonymousGuest.ownsRequest(req,peer.guestPrincipal,peer)||wallNow()>=(peer.guestExpiresAt??0))){reply(401,{error:'guest'});return;}
    peer.lastPollAt = now();

    if (route.action === 'leave') {
      peer.dropReason ??= 'leave';
      remove(peer);
      reply(200, {});
      return;
    }
    if (typeof body.state === 'string') {
      const bytes = Buffer.from(body.state, 'base64');
      if (bytes.byteLength === RECORD_BYTES) receiveState(peer, bytes);
      if (!peers.has(peer.id)) { reply(410, { error: 'gone' }); return; }
    }
    if (Array.isArray(body.events)) {
      for (const item of body.events.slice(0, pollEventsPerRequest)) {
        if (!peers.has(peer.id)) break;
        const frame = item as { t?: unknown; d?: unknown };
        if (frame.t === 'text' && typeof frame.d === 'string') {
          const pending = receiveText(peer, Buffer.from(frame.d, 'utf8'));
          if (pending) await pending;
        } else if (!options.summitRoom&&frame.t === 'bin' && typeof frame.d === 'string') {
          const bytes = Buffer.from(frame.d, 'base64');
          if (bytes.byteLength === RECORD_BYTES && bytes.readUInt16LE(0) === MASCOT_ACTOR_ID) {
            receiveState(peer, bytes);
          } else if (bytes.byteLength > 0 && bytes[0] === SNOWBALL_EVENT_PREFIX) {
            // 与 WS 分发同口径：snowfight 帧（放墙/命中/撞穿）先行裁定，其余才是雪球。
            if (bytes[1] === SNOWFIGHT_PLACE || bytes[1] === SNOWFIGHT_WALL_HIT ||
              bytes[1] === SNOWFIGHT_SLED_SMASH) receiveSnowfight(peer, bytes);
            else receiveSnowball(peer, bytes);
          }
        }
      }
    }
    if (!peers.has(peer.id)) { reply(410, { error: 'gone' }); return; }
    reply(200, { messages: drainOutbox(peer) });
  }

  function broadcast(data: string, exclude?: Peer) {
    for (const peer of peers.values()) if (peer !== exclude && peer.name) send(peer, data);
  }

  function publishTownNight(frame: string) {
    broadcast(frame);
    for (const receive of nightListeners) receive(frame);
  }

  function publishTownWeather(frame: string) {
    broadcast(frame);
    for (const receive of weatherListeners) receive(frame);
  }

  function publishUndergroundWater(frame: string) {
    broadcast(frame);
    for (const receive of waterListeners) receive(frame);
  }

  function updateUndergroundWater() {
    if (!undergroundWater) return;
    const snapshot = undergroundWater.tonight();
    if (lastWaterSnapshot?.nightOrdinal === snapshot.nightOrdinal &&
        lastWaterSnapshot?.level === snapshot.level &&
        lastWaterSnapshot?.phase === snapshot.phase) return;
    lastWaterSnapshot = snapshot;
    publishUndergroundWater(JSON.stringify({ type: 'event', kind: 'underground-water', state: snapshot }));
  }

  function updateTownWeather() {
    if (!townWeather) return;
    try {
      townWeather.tick();
      weatherErrorReported = false;
    } catch (error) {
      // A failed durable warning receipt must not be followed by a false cue.
      // Retry while the warning remains fresh without killing player sessions.
      if (!weatherErrorReported) {
        weatherErrorReported = true;
        if (weatherConfig?.onSaveError) weatherConfig.onSaveError(error);
        else console.error('Town weather warning could not advance:', error);
      }
    }
  }

  function updateTownNight() {
    if (!townNight) return;
    let state;
    try {
      state = townNight.tick();
      nightErrorReported = false;
    } catch (error) {
      // A failed receipt write leaves the cue uncommitted. Retry while it is fresh.
      if (!nightErrorReported) {
        nightErrorReported = true;
        if (nightConfig?.onSaveError) nightConfig.onSaveError(error);
        else console.error('Town night beacon could not advance:', error);
      }
      return;
    }
    if (lastTownNightWindow?.phase === state.phase && lastTownNightWindow.layersOverlap === state.layersOverlap &&
        lastTownNightWindow.beaconAt === state.beaconAt && lastTownNightWindow.morningBellAt === state.morningBellAt) return;
    lastTownNightWindow = state;
    publishTownNight(JSON.stringify({ type: 'event', kind: 'town-night-window', state }));
  }

  function updateFireworks(time: number) {
    const event = fireworks?.update(online, time, wallNow(), () => randomBytes(4).readUInt32LE());
    if (event) broadcast(JSON.stringify(event));
  }

  function inCeremonyArrivalWindow(time: number) {
    return time >= ceremonyStartAt - ceremonyLandingLeadMs && time < ceremonyEndAt;
  }

  function blocksCeremonyArrival(east: number, north: number) {
    const dx = Math.max(0, Math.abs(east - ceremonyLandingCentre[0]) - WALL_CELL / 2);
    const dn = Math.max(0, Math.abs(north - ceremonyLandingCentre[1]) - WALL_CELL / 2);
    return Math.hypot(dx, dn) <= ceremonyLandingOuterRadius;
  }

  function clearCeremonyWalls(time: number) {
    if (!inCeremonyArrivalWindow(time)) return;
    const cleared = snowWalls.clearWhere(block => block.team === freeWallTeam &&
      blocksCeremonyArrival(wallCellCentre(block.gx), wallCellCentre(block.gy)));
    for (const frame of encodeWallClear(cleared)) broadcastBinary(frame);
  }

  function updateCeremony(time: number) {
    if (!inCeremonyArrivalWindow(time) || !ceremonyWaiting.size) return;
    clearCeremonyWalls(time);
    for (const peer of ceremonyWaiting) {
      if (time < ceremonyStartAt && !peer.ceremonyWarned) {
        if (!send(peer, ceremonyPreannouncement)) continue;
        peer.ceremonyWarned = true;
      }
      if (!peer.ceremonyArrival) {
        const edge = peer.joinedAt! >= ceremonyStartAt;
        const occupied = new Set([...peers.values()].flatMap(other =>
          other.ceremonyArrival?.edge === edge ? [other.ceremonyArrival.slot] : []));
        let slot = 0;
        while (occupied.has(slot)) slot++;
        peer.ceremonyArrival = { type: 'event', kind: 'ceremony-arrival', startAt: ceremonyStartAt, slot, edge };
      }
      if (send(peer, JSON.stringify(peer.ceremonyArrival))) ceremonyWaiting.delete(peer);
    }
  }

  function bellStateEvent(): BellStateEvent | undefined {
    if (!bell) return undefined;
    const holderPeer = bell.holderId === null ? undefined : peers.get(bell.holderId);
    return {
      type: 'event', kind: 'bell-state',
      phase: bell.phase,
      endsAt: bell.endsAt,
      holderSince: bell.holderSince,
      holder: holderPeer?.name && holderPeer.record ? {
        id: holderPeer.id, name: holderPeer.name,
        east: holderPeer.record.east / 100, north: holderPeer.record.north / 100, height: holderPeer.record.height / 100,
      } : null,
      loose: bell.loose ? { ...bell.loose } : null,
      pickableAt: bell.pickableAt,
      totals: [...bell.totals.entries()],
    };
  }

  function publishBell() {
    const event = bellStateEvent();
    if (event) broadcast(JSON.stringify(event));
  }

  function requestBell(peer: Peer) {
    const throttleNow = performance.now();
    if (throttleNow < peer.nextBellRequest) return;
    peer.nextBellRequest = throttleNow + 500;
    if (bell?.phase === 'running') {
      send(peer, JSON.stringify({ type: 'bell-rejected', reason: 'busy' }));
      return;
    }
    const position = peer.record;
    if (!position || !inBellVenue({ east: position.east / 100, north: position.north / 100 })) {
      send(peer, JSON.stringify({ type: 'bell-rejected', reason: 'position' }));
      return;
    }
    bell = createBellMatch(Date.now(), bellConfig);
    bellAnnounced = new Set();
    bellNames.clear();
    bellSyncAt = Date.now();
    publishBell();
  }

  function requestBellTouch(peer: Peer) {
    if (!bell || bell.phase !== 'running' || !peer.record) return;
    const holderPeer = bell.holderId === null ? undefined : peers.get(bell.holderId);
    const result = tryBellTouch(bell, peer.id,
      { east: peer.record.east / 100, north: peer.record.north / 100 },
      holderPeer?.record ? { east: holderPeer.record.east / 100, north: holderPeer.record.north / 100 } : null,
      Date.now(), bellConfig);
    if (!result.ok) return;
    if (peer.name) bellNames.set(peer.id, peer.name);
    applyBellTouch(bell, peer.id, Date.now());
    publishBell();
  }

  function dropHeldBell(holder: Peer, dirEast: number, dirNorth: number, pickupDelayMs?: number) {
    if (!bell || bell.phase !== 'running' || bell.holderId !== holder.id || !holder.record) return;
    dropBell(bell,
      { east: holder.record.east / 100, north: holder.record.north / 100 },
      dirEast, dirNorth, Date.now(), bellConfig, pickupDelayMs);
    publishBell();
  }

  function updateBell(wallNow: number) {
    if (!bell || bell.phase !== 'running') return;
    const due = bellTitleDue(bell, wallNow, bellAnnounced, bellConfig);
    if (due) {
      bellAnnounced.add(due.key);
      const name = bellNames.get(due.id) ?? peers.get(due.id)?.name;
      if (name) broadcast(JSON.stringify({ type: 'event', kind: 'bell-title', id: due.id, name, tier: due.tier }));
    }
    if (wallNow >= bell.endsAt) {
      endBellMatch(bell, wallNow);
      publishBell();
      const standings = bellStandings(bell, wallNow)
        .map(({ id, ms }) => ({ id, name: bellNames.get(id) ?? peers.get(id)?.name ?? '', ms }))
        .filter(entry => entry.name);
      broadcast(JSON.stringify({
        type: 'event', kind: 'bell-end',
        winner: standings[0] ?? null, standings: standings.slice(0, 8),
      }));
      return;
    }
    if (wallNow - bellSyncAt >= 5000) {
      bellSyncAt = wallNow;
      publishBell();
    }
  }

  function relevantPeers(peer: Peer, radius: number, limit: number, heightGate = false) {
    const state = displayedRecord(peer);
    if (!state) return [];
    const radiusSquared = (radius * 100 / horizontalWireScale) ** 2;
    const nearby: { peer: Peer; distance: number }[] = [];
    for (const candidate of peers.values()) {
      const candidateState = displayedRecord(candidate);
      if (candidate === peer || !candidateState || candidate.worldDomain !== peer.worldDomain) continue;
      if (heightGate && Math.abs(state.height - candidateState.height) > 1000/verticalWireScale) continue;
      const distance = horizontalDistanceSquared(state, candidateState);
      if (distance <= radiusSquared) nearby.push({ peer: candidate, distance });
    }
    nearby.sort((a, b) => a.distance - b.distance || a.peer.id - b.peer.id);
    return nearby.slice(0, limit).map(entry => entry.peer);
  }

  function allowEvent(peer: Peer, time: number) {
    if (time - peer.floodAt >= 1000) {
      peer.floodAt = time;
      peer.floodCount = 0;
    }
    if (++peer.floodCount <= eventFloodPerSecond) return true;
    failPeer(peer);
    return false;
  }

  function receiveSnowball(peer: Peer, bytes: Uint8Array) {
    if(trainLocked(peer))return;
    if (!peer.name) { failPeer(peer); return; }
    const time = now();
    if (!allowEvent(peer, time)) return;
    const event = decodeSnowballClientEvent(bytes);
    if (!event || !peer.record) return;

    if (event.kind === 'hit') {
      const thrower = peers.get(event.throwerId);
      const pending = thrower?.pendingThrows.get(event.ballId);
      if (!thrower || !pending || pending.expiresAt <= time || pending.confirmed || !pending.recipients.has(peer)) return;
      pending.confirmed = true;
      iceThrone.confirmedHit(time, peer.id, event.throwerId, event.ballId);
      const relay = encodeSnowballRelay({ ...event, confirmerId: peer.id });
      send(thrower, relay);
      for (const recipient of pending.recipients) send(recipient, relay);
      // 持铃人被雪球命中：铃按投掷方向滚出（D3 规则，服务端权威触发）。
      if (bell?.phase === 'running' && bell.holderId === peer.id && peer.record && thrower.record) {
        dropHeldBell(peer,
          (peer.record.east - thrower.record.east) / 100,
          (peer.record.north - thrower.record.north) / 100);
      }
      const victimPos = peer.record ? { east: peer.record.east / 100, north: peer.record.north / 100 } : undefined;
      for (const matchEvent of snowMatch.onHit(peer.id, event.throwerId, victimPos)) {
        if (matchEvent.type === 'streak') {
          const name = peers.get(matchEvent.playerId)?.name;
          if (name) announceSnowfight(`${name} 三连中！`);
        } else if (matchEvent.type === 'capture-reset') broadcastSnowfightState();
      }
      return;
    }

    if (!consume(peer.throws, time, throwRate, throwBurst)) return;
    const feet = peer.record;
    event.east = Math.min(eastLimit / 100, event.east);
    event.north = Math.min(northLimit / 100, event.north);
    event.height = Math.min(heightLimit / 100, event.height);
    const handDistanceSquared = (event.east - feet.east / 100) ** 2
      + (event.north - feet.north / 100) ** 2 + (event.height - feet.height / 100 - 1.5) ** 2;
    if (handDistanceSquared > 9) return;
    for (const [ballId, pending] of peer.pendingThrows) {
      if (pending.expiresAt <= time) peer.pendingThrows.delete(ballId);
    }
    if (peer.pendingThrows.has(event.ballId)) return;
    // Wind is snapshotted only after all origin/rate/identity checks. Client
    // packets are still legacy 16 B and contain no trusted weather field.
    // An unconfigured or invalid authority falls back to the old 18 B relay.
    let wind: Readonly<{ east: number; north: number }> | undefined;
    if (options.snowballWindForThrow) {
      try {
        const sampled = options.snowballWindForThrow(event, wallNow());
        if (sampled && Number.isFinite(sampled.east) && Number.isFinite(sampled.north) &&
            Math.abs(sampled.east) <= 2 && Math.abs(sampled.north) <= 2) wind = sampled;
      } catch { /* Fail closed: old no-wind relay, never crash the presence room. */ }
    }
    const relay = encodeSnowballRelay({ ...event, throwerId: peer.id,
      ...(wind && { windEast: wind.east, windNorth: wind.north }),
    });
    const recipients = new Set<Peer>();
    for (const recipient of relevantPeers(peer, tier.radius, eventVisibleLimits[tierIndex])) {
      if (send(recipient, relay)) recipients.add(recipient);
    }
    peer.pendingThrows.set(event.ballId, { expiresAt: time + throwWindowMs, recipients, confirmed: false });
  }

  function broadcastBinary(data: Uint8Array) {
    for (const peer of peers.values()) if (peer.name) send(peer, data);
  }

  function announceSnowfight(message: string) {
    broadcast(JSON.stringify({ type: 'event', kind: 'announce', message }));
  }

  function sendSnowfightStateTo(peer: Peer) {
    send(peer, JSON.stringify({ type: 'snowfight', ...snowMatch.state(now()) }));
  }

  function broadcastSnowfightState() {
    snowStateAt = now();
    for (const peer of peers.values()) if (peer.name) sendSnowfightStateTo(peer);
  }

  function rejectSnowfight(peer: Peer, reason: string) {
    send(peer, JSON.stringify({ type: 'snowfight-rejected', reason }));
  }

  function handleMatchEvents(events: ReturnType<SnowfightMatch['tick']>) {
    for (const event of events) {
      if (event.type === 'phase' && event.phase === 'battle') {
        announceSnowfight('建造结束 · 开打！在光圈里站满 5 秒占领据点');
        broadcastSnowfightState();
      } else if (event.type === 'captured') {
        announceSnowfight(`${SNOWFIGHT_TEAM_NAMES[event.team]}占领${SNOWFIGHT_POINTS[event.index].label}！`);
        broadcastSnowfightState();
      } else if (event.type === 'score' || event.type === 'capture-reset') {
        broadcastSnowfightState();
      } else if (event.type === 'finished') {
        const [a, b] = event.scores;
        announceSnowfight(event.winner === 'draw'
          ? `团队雪仗结束 · ${a} : ${b} 平局！`
          : `团队雪仗结束 · ${SNOWFIGHT_TEAM_NAMES[event.winner]}胜 ${a} : ${b}！`);
        const cleared = snowWalls.clearWhere(block => block.team !== freeWallTeam);
        for (const frame of encodeWallClear(cleared)) broadcastBinary(frame);
        broadcastSnowfightState();
      }
    }
  }

  function updateSnowfight(time: number) {
    const matchActive = snowMatch.phase === 'build' || snowMatch.phase === 'battle';
    if (matchActive) {
      const positions = new Map<number, { east: number; north: number }>();
      for (const peer of peers.values()) {
        if (peer.name && peer.record) positions.set(peer.id, { east: peer.record.east / 100, north: peer.record.north / 100 });
      }
      handleMatchEvents(snowMatch.tick(time, positions));
    }
    if (time - snowDecayAt >= 1000) {
      snowDecayAt = time;
      for (const peer of peers.values()) {
        if (peer.name && peer.record) snowWalls.refreshFor(peer.id, peer.record.east / 100, peer.record.north / 100, time);
      }
      const removed = snowWalls.decay(time);
      for (const frame of encodeWallClear(removed)) broadcastBinary(frame);
      if (matchActive && time - snowStateAt >= 1000) broadcastSnowfightState();
    }
  }

  function requestSnowfightStart(peer: Peer) {
    if (options.formalSnowfight !== true) return;
    const wallNow = performance.now();
    if (wallNow < peer.nextSnowfightRequest) return;
    peer.nextSnowfightRequest = wallNow + 1000;
    if (snowMatch.phase === 'build' || snowMatch.phase === 'battle') {
      sendSnowfightStateTo(peer);
      return;
    }
    const cleared = snowWalls.clearWhere(block => block.team !== freeWallTeam);
    for (const frame of encodeWallClear(cleared)) broadcastBinary(frame);
    snowMatch.start([...peers.values()].filter(other => other.name).map(other => other.id), now());
    announceSnowfight('团队雪仗开始 · 先堆墙备战，三分钟后开打！');
    broadcastSnowfightState();
  }

  function receiveSnowfight(peer: Peer, bytes: Uint8Array) {
    if(trainLocked(peer))return;
    if (!peer.name) { failPeer(peer); return; }
    const time = now();
    if (!allowEvent(peer, time)) return;
    const event = decodeSnowfightClientEvent(bytes);
    if (!event || event.kind === 'wall-hit') return;
    if (event.kind === 'place') {
      const matchActive = snowMatch.phase === 'build' || snowMatch.phase === 'battle';
      const team = matchActive ? snowMatch.teamOf(peer.id) : freeWallTeam;
      if (team === undefined) {
        rejectSnowfight(peer, 'phase');
        return;
      }
      const east = wallCellCentre(event.gx);
      const north = wallCellCentre(event.gy);
      if (team !== freeWallTeam && snowMatch.phase === 'build' && !buildHalfAllows(team, east)) {
        rejectSnowfight(peer, 'half');
        return;
      }
      const site = team === freeWallTeam ? classifyFreeWallSite(east, north) : classifyWallSite(east, north);
      if (site) {
        rejectSnowfight(peer, site);
        return;
      }
      if (team === freeWallTeam && inCeremonyArrivalWindow(Date.now()) && blocksCeremonyArrival(east, north)) {
        rejectSnowfight(peer, 'phase');
        return;
      }
      if (!consume(peer.snowPlace, time, 4, 6)) {
        rejectSnowfight(peer, 'rate');
        return;
      }
      const placed = snowWalls.place(event.gx, event.gy, peer.id, team, time);
      if ('reason' in placed) {
        rejectSnowfight(peer, placed.reason);
        return;
      }
      for (const frame of encodeWallClear(placed.cleared)) broadcastBinary(frame);
      broadcastBinary(encodeWallSet(placed.block));
      return;
    }
    if (event.kind === 'sled-smash') {
      if (event.speed > sledWallMaximumReportSpeed || !peer.record) return;
      const impact = sledWallImpact(event.speed);
      if (impact.layers === 0) return;
      // 位置记录 10 Hz、30 m/s 下每 100 ms 位移 3 m；6 m 容差覆盖记录滞后，
      // 同时把裁定范围钉在墙边，杜绝隔图遥报。
      const distance = Math.hypot(peer.record.east / 100 - wallCellCentre(event.gx),
        peer.record.north / 100 - wallCellCentre(event.gy));
      if (distance > 6) return;
      const removed = snowWalls.breakTop(event.gx, event.gy, impact.layers);
      for (const frame of encodeWallClear(removed)) broadcastBinary(frame);
      return;
    }
  }

  function receiveChat(peer: Peer, text: unknown, requestedScope: unknown) {
    if (typeof text !== 'string') return;
    const clean = text.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim();
    if (!clean || [...clean].length > 100 || !consume(peer.chat, now(), 1 / 1.5, 2)) return;
    const scope = requestedScope === 'town' ? 'town' : 'near';
    const relay = JSON.stringify({ type: 'chat', id: peer.id, name: peer.name, scope, text: clean });
    if (scope === 'town') {
      for (const recipient of peers.values()) if (recipient !== peer && recipient.name && recipient.worldDomain === peer.worldDomain) send(recipient, relay);
    }
    else for (const recipient of relevantPeers(peer, 40, MAX_SESSIONS, true)) send(recipient, relay);
  }

  function poseMessage(actor: { id: number; pose: number }, crownChanged = false) {
    const crowned = actor.id === crownOwner;
    return JSON.stringify({
      type: 'pose', id: actor.id, pose: actor.pose,
      ...(crowned || crownChanged ? { crowned } : {}),
    });
  }

  function observeIceThrone(peer: Peer, time: number) {
    if (!peer.record || !peer.name) return;
    iceThrone.observe(time, peer.id, peer.name, !pendingPresentation(peer)&&peer.pose === 1 && isIcePalaceThroneRecord(peer.record));
  }

  function receivePose(peer: Peer, pose: unknown) {
    // The existing pose event carries pose 7 (sled) or 8 (drift); 6 stays reserved.
    if (typeof pose !== 'number' || !Number.isInteger(pose) || pose < 0 || pose > 8 || pose === 6 ||
        peer.pose === pose || !consume(peer.poseRate, now(), 5, 5)) return;
    peer.pose = pose;
    if(!options.summitRoom)observeIceThrone(peer, now());
    const relay = poseMessage(peer);
    for (const recipient of relevantPeers(peer, tier.radius, eventVisibleLimits[tierIndex])) send(recipient, relay);
  }

  function issueOwnerChallenge(peer: Peer) {
    const time = now();
    if (!options.ownerKey || peer === owner || time < (peer.ownerRetryAt ?? 0)) return;
    if (peer.ownerRetryAt !== undefined) {
      peer.ownerRetryAt = undefined;
      peer.ownerFailures = 0;
    }
    const nonce = randomBytes(24).toString('hex');
    peer.ownerChallenge = { nonce, expiresAt: time + 120_000 };
    send(peer, JSON.stringify({ type: 'owner-challenge', nonce }));
  }

  function releaseMascot() {
    if (!mascot) return;
    mascot = undefined;
    broadcast(JSON.stringify({ type: 'leave', id: MASCOT_ACTOR_ID }));
  }

  function remove(peer: Peer) {
    if (!peers.delete(peer.id)) return;
    // Flush the last server-validated pedestrian foot before releasing the identity.
    checkpointGuestWalk(peer,true);
    if(peer.guestPrincipal){
      icePuzzle?.disconnect(peer.guestPrincipal);
      mountedGoalB?.disconnect(peer.guestPrincipal);mountedFlight?.disconnect(peer.guestPrincipal);
      try{options.mountedSpaceSeatDisconnect?.(peer.guestPrincipal);spaceRuntime?.disconnect(peer.guestPrincipal);}catch{/* preserve identity cleanup */}
      try{if(peer.name&&options.anonymousGuest?.principal(peer.guestPrincipal,peer)===peer.guestPrincipal)options.undergroundRuntime?.disconnect?.(peer.guestPrincipal);}catch{/* preserve transport cleanup */}
      options.anonymousGuest?.release(peer.guestPrincipal,peer);
    }
    const ticket = peer.resumeTicket;
    const resumable = !!ticket && !!peer.name && peer.dropReason !== 'leave' && peer.dropReason !== 'protocol-error' &&
      peer.dropReason !== 'invalid-name';
    if (ticket && resumable) {
      syncWorldResumeTicket(peer);
      ticket.active = false;
      ticket.expiresAt = now() + worldResumeTtlMs;
    } else {
      if (ticket) worldResumeTickets.delete(ticket.token);
      transferReplies.clearPlayer(String(peer.id));
      cableRideReplies.clearPlayer(String(peer.id));
      cableRideStore.clear(String(peer.id));
    }
    cableLine.releaseActor(peer);
    summitPassport?.forget(peer.id);
    if (peer.session) pollSessions.delete(peer.session);
    connLog(peer.transport, peer.id, 'drop', peer.dropReason ?? (peer.name ? 'closed' : 'unjoined'));
    snowMatch.removePlayer(peer.id);
    iceThrone.remove(now(), peer.id);
    ceremonyWaiting.delete(peer);
    // 持铃人离镇：铃原地掉落、立即拾取，不让对局卡死。
    if (bell?.phase === 'running' && bell.holderId === peer.id) dropHeldBell(peer, 0, 0, 0);
    if (peer === owner) {
      owner = undefined;
      releaseMascot();
    }
    clearTimeout(peer.joinTimer);
    if (!peer.name) return;
    online--;
    for (const recipient of peers.values()) if (recipient !== peer && recipient.name && recipient.worldDomain === peer.worldDomain) {
      send(recipient, JSON.stringify({ type: 'leave', id: peer.id }));
    }
    updateFireworks(now());
  }

  function requestFireworks(peer: Peer, seed: number, theme: FireworksTheme) {
    const now = performance.now();
    if (now < peer.nextFireworksRequest) return;
    peer.nextFireworksRequest = now + 500;
    const position = peer.record;
    const { east, north } = publicFireworksStand;
    // Allow one sample of walking between the advertised stand and the latest pose.
    if (!position ||
        (position.east / 100 - east) ** 2 + (position.north / 100 - north) ** 2 > (fireworksSiteRangeMetres + .7) ** 2) {
      send(peer, JSON.stringify({ type: 'fireworks-rejected', reason: 'position' }));
      return;
    }
    const waitMs = Math.max(fireworksOccupiedUntil, peer.nextPersonalFireworks) - now;
    if (waitMs > 0) {
      send(peer, JSON.stringify({ type: 'fireworks-rejected', reason: 'cooldown', waitMs: Math.ceil(waitMs) }));
      return;
    }
    const startDelayMs = 250;
    fireworksOccupiedUntil = now + startDelayMs + fireworksShowMs;
    peer.nextPersonalFireworks = now + startDelayMs + fireworksCooldownMs;
    const event = JSON.stringify({
      type: 'event', kind: 'fireworks', from: peer.id, seed, theme, startAt: wallNow() + startDelayMs,
    });
    for (const recipient of peers.values()) if (recipient.name) send(recipient, event);
  }

  function requestPersonalFirework(peer: Peer, message: unknown) {
    const event = readPersonalFirework(message);
    if (!event) return;
    const time = now();
    if (!allowEvent(peer, time)) return;
    const position = peer.record;
    // The existing presence poses also cover indoor or vehicle areas whose position alone is ambiguous.
    const onTrainOrInBath = peer.pose === 5 || peer.pose === 2;
    if (!position || onTrainOrInBath ||
        Math.hypot(event.east - position.east / 100, event.north - position.north / 100) > 2.4 ||
        Math.abs(event.height - position.height / 100) > 2.2 ||
        personalFireworkRestricted(position.east / 100, position.north / 100, position.height / 100) ||
        personalFireworkRestricted(event.east, event.north, event.height)) {
      send(peer, JSON.stringify({ type: 'personal-firework-rejected', seed: event.seed, reason: 'position' }));
      return;
    }
    const startAt = Date.now();
    const festival = startAt >= ceremonyStartAt - 10_000 && startAt < ceremonyEndAt;
    if (time < peer.nextFirecracker || !consume(personalFireworkBudget, time, 16, 10)) {
      send(peer, JSON.stringify({ type: 'personal-firework-rejected', seed: event.seed, reason: 'cooldown' }));
      return;
    }
    peer.nextFirecracker = time + personalFireworkCooldownMs * (festival ? 2 : 1);
    const data = JSON.stringify({ ...event, type: 'event', kind: 'personal-firework', from: peer.id, startAt: startAt + 120 });
    send(peer, data);
    const recipients = Math.min(eventVisibleLimits[tierIndex], egressBytesPerSecond > 300_000 ? 16 : MAX_VISIBLE);
    for (const recipient of relevantPeers(peer, tier.radius, recipients)) send(recipient, data);
  }

  function photoPerson(peer: Peer): PlazaPhotoPerson | undefined {
    const { name, record } = peer;
    if (!name || !record) return;
    return { id: peer.id, name, east: record.east / 100, north: record.north / 100, height: record.height / 100 };
  }

  function publishPhoto(notice: PlazaPhotoNotice) {
    const data = JSON.stringify(notice);
    for (const peer of peers.values()) if (peer.name) send(peer, data);
  }

  function updatePhoto(now: number) {
    if (!photo) return;
    if (now > photo.invite.captureAt + 1_000) {
      photo = undefined;
      return;
    }
    if (photo.ended || now < photo.invite.captureAt - plazaPhotoLockMs) return;
    photo.ended = true;
    const people: PlazaPhotoPerson[] = [];
    for (const peer of peers.values()) {
      if (photo.optedOut.has(peer.id)) continue;
      const person = photoPerson(peer);
      if (person) people.push(person);
    }
    publishPhoto({ ...photo.invite, kind: 'plaza-photo-lineup', people: plazaPhotoLineup(people) });
  }

  function requestPhoto(peer: Peer) {
    const throttleNow = performance.now();
    if (throttleNow < peer.nextPhotoRequest) return;
    peer.nextPhotoRequest = throttleNow + 500;
    const now = wallNow();
    updatePhoto(now);
    if (photo) {
      send(peer, JSON.stringify({ type: 'plaza-photo-rejected', reason: 'busy' }));
      return;
    }
    const person = photoPerson(peer);
    if (!person || !inPlazaPhotoRequestZone(person.east, person.north, person.height)) {
      send(peer, JSON.stringify({ type: 'plaza-photo-rejected', reason: 'position' }));
      return;
    }
    const invite: PlazaPhotoInvite = {
      type: 'event', kind: 'plaza-photo-invite', id: ++photoId,
      captureAt: now + plazaPhotoGatherMs + plazaPhotoCountdownMs,
    };
    photo = { invite, ended: false, optedOut: new Set() };
    publishPhoto(invite);
  }

  async function requestWorldDomainTransfer(peer: Peer, requestId: unknown, targetDomain: unknown) {
    if (!peer.name || typeof requestId !== 'string' || typeof targetDomain !== 'string' ||
        !/^[\w:.-]{8,128}$/.test(requestId)) return;
    if (!allowEvent(peer, now())) return;
    if(options.anonymousGuest&&(!peer.guestPrincipal||!options.anonymousGuest.principal(peer.guestPrincipal,peer)))return;
    if(trainLocked(peer)){send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'train-in-transit'}));return;}
    const sourceDomain = peer.worldDomain;
    const sourceRevision = peer.worldRevision;
    if(!flightAllowsTransfer(peer,targetDomain)){send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'flight-in-transit'}));return;}
    const underground=undergroundContext(peer);
    try{
      if(underground&&options.undergroundRuntime&&!options.undergroundRuntime.allowsTransfer(underground,targetDomain)){
        send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'lift-in-transit'}));return;
      }
    }catch{send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'unavailable'}));return;}
    const requestKey = String(peer.id);
    let reply: Readonly<Record<string, unknown>>;
    let committedRoster = false;
    try {
      reply = await transferReplies.run(requestKey, requestId, `domain-transfer:${targetDomain}`, async () => {
        const domain = worldDomains.get(targetDomain);
        if (!domain) return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'invalid-target' };
        const survivalRecovery=underground&&options.undergroundRuntime?.recoveryLanding?.(underground,targetDomain);
        const recovery=survivalRecovery??(underground&&options.undergroundRuntime?.transportLanding?.(underground,targetDomain));
        if (targetDomain === sourceDomain&&!recovery) return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'wrong-domain' };
        if (cableRideStore.get(String(peer.id))) {
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'riding' };
        }
        if (!options.resolveWorldDomainTransfer&&!recovery) {
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'locked' };
        }
        const accepted = peer.record;
        const sourceRegistration = worldDomains.get(sourceDomain);
        const acceptedWorldFoot = accepted && sourceRegistration && presenceLocalFootToWorld(sourceRegistration, {
          east: accepted.east / 100, north: accepted.north / 100, height: accepted.height / 100,
        });
        if (!accepted || !acceptedWorldFoot || (options.anonymousGuest&&(peer.recordAt===undefined||now()<peer.recordAt||now()-peer.recordAt>cableRidePoseMaxAgeMs))) {
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'unavailable' };
        }
        // A survival ticket can still be visible until the next contact tick.
        // Do not commit the same accepted landing as another domain revision.
        const alreadyAtRecovery=survivalRecovery&&targetDomain===sourceDomain&&worldFootToPresenceLocal(domain,survivalRecovery);
        if(alreadyAtRecovery&&accepted.east===Math.round(alreadyAtRecovery.east*100)&&
          accepted.north===Math.round(alreadyAtRecovery.north*100)&&accepted.height===Math.round(alreadyAtRecovery.height*100))
          return {type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'recovery-already-arrived'};
        let decision;
        try {
          decision = recovery?(options.mountedGuestMotion?.supportsStep(targetDomain,recovery,recovery,0)?{kind:'accepted' as const,targetDomain,landing:recovery}:{kind:'rejected' as const,reason:'unsafe-recovery'}):await options.resolveWorldDomainTransfer!({
            playerId: String(peer.id), principalId:peer.guestPrincipal,requestId, sourceDomain, sourceRevision,
            acceptedPose: { ...acceptedWorldFoot, yaw: accepted.yaw / 65535 * Math.PI * 2 },
            targetDomain,
          });
        } catch {
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'unavailable' };
        }
        if (decision.kind !== 'accepted') {
          const reason = /^[a-z0-9-]{1,48}$/.test(decision.reason) ? decision.reason : 'locked';
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason };
        }
        const rollbackPrepared = async () => {
          try { await decision.rollback?.(); } catch { /* source remains authoritative even if cleanup fails */ }
        };
        // Preparation can yield while a protected underground journey is
        // acquired without changing the accepted pedestrian record. Recheck
        // the original owner's current transfer permission before committing.
        let undergroundStillAllows=true;
        if(underground&&options.undergroundRuntime){
          try{const c=undergroundContext(peer);undergroundStillAllows=!!c&&options.undergroundRuntime.allowsTransfer(c,targetDomain);}
          catch{undergroundStillAllows=false;}
        }
        if (peers.get(peer.id)!==peer || peer.worldDomain !== sourceDomain || peer.worldRevision !== sourceRevision ||
            peer.record !== accepted || peer.guestAir || pendingPresentation(peer) || !undergroundStillAllows ||
            trainLocked(peer)||cableRideStore.get(String(peer.id))||!flightAllowsTransfer(peer,targetDomain)) {
          await rollbackPrepared();
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'conflict' };
        }
        const landing = decision.landing;
        const localLanding = worldFootToPresenceLocal(domain, landing);
        if (decision.targetDomain !== targetDomain || !localLanding ||
            !Number.isFinite(landing.yaw) || !Number.isSafeInteger(sourceRevision + 1)) {
          await rollbackPrepared();
          return { type: 'world-domain-transfer-result', requestId, kind: 'rejected', reason: 'unsafe-landing' };
        }

        // This is the sole write boundary: room membership, revision and the
        // v1-compatible local pose change together only after host acceptance.
        const nextRecord: PresenceRecord = {
          id: peer.id,
          east: Math.round(localLanding.east * 100), north: Math.round(localLanding.north * 100),
          height: Math.round(localLanding.height * 100),
          yaw: Math.round(((landing.yaw % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) /
            (Math.PI * 2) * 65536) & 0xffff,
          seq: (accepted.seq + 1) & 0xffff,
        };
        if(options.anonymousGuest){
          const next:GuestCheckpoint={domain:targetDomain,revision:sourceRevision+1,foot:{...landing}};
          if(!persistGuest(peer,next)){await rollbackPrepared();return {type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'conflict'};}
        }
        for (const recipient of peers.values()) {
          if (recipient !== peer && recipient.name && recipient.worldDomain === sourceDomain) {
            send(recipient, JSON.stringify({ type: 'leave', id: peer.id }));
          }
        }
        peer.worldDomain = targetDomain;
        peer.worldRevision = sourceRevision + 1;
        peer.record = nextRecord;
        peer.recordAt = now();peer.guestMotionAt=peer.recordAt;
        syncWorldResumeTicket(peer);
        peer.version++;
        peer.visible = [];
        committedRoster = true;
        for (const recipient of peers.values()) {
          if (recipient !== peer && recipient.name && recipient.worldDomain === targetDomain) {
            send(recipient, JSON.stringify({ type: 'join', id: peer.id, name: peer.name }));
          }
        }
        return { type: 'world-domain-transfer-result', requestId, kind: 'accepted',
          domain: targetDomain, revision: peer.worldRevision,
          landing: { east: landing.east, north: landing.north, height: landing.height, yaw: landing.yaw },
          ...(targetDomain==='weiyang-hub'?(()=>{try{const a=options.spaceMissionConsoleAnchor?.();return a&&[a.east,a.north,a.height].every(Number.isFinite)?{spaceMissionConsoleAnchor:a}:{};}catch{return {};}})():{}) };
      });
    } catch (error) {
      reply = { type: 'world-domain-transfer-result', requestId, kind: 'rejected',
        reason: error instanceof IdempotencyKeyConflict ? 'conflict' : 'unavailable' };
    }
    if(reply.kind==='accepted'&&(reply.domain!==peer.worldDomain||reply.revision!==peer.worldRevision))reply={type:'world-domain-transfer-result',requestId,kind:'rejected',reason:'stale-replay'};
    if (peers.get(peer.id)===peer){
      send(peer, JSON.stringify(reply));
      // Publish after the domain-result frame, never before the client
      // installs the new accepted revision. Reconcile the durable well
      // arrival here so the first inventory view is immediately usable.
      if(reply.kind==='accepted'){
        // The moving visitor needs the destination roster as well as the
        // destination peers needing its join. Order after accepted so the
        // client never decodes a destination snapshot in its source frame.
        // Do not repeat roster changes on idempotent request replay.
        if (committedRoster && sourceDomain !== peer.worldDomain) {
          for (const other of peers.values()) {
            if (other === peer || !other.name) continue;
            if (other.worldDomain === sourceDomain) send(peer, JSON.stringify({ type: 'leave', id: other.id }));
            if (other.worldDomain === peer.worldDomain) send(peer, JSON.stringify({ type: 'join', id: other.id, name: other.name, pose: other.pose, ...(other.id === crownOwner ? { crowned: true } : {}) }));
          }
        }
        publishSkyDream(peer);
        refreshUnderground(peer,true);
      }
    }
  }

  function undergroundContext(peer:Peer):UndergroundContext|undefined{
    if(!(peer.worldDomain==='west'||peer.worldDomain.startsWith('underground/')))return;
    return authenticatedContact(peer);
  }
  function authenticatedContact(peer:Peer,lockCheckOnly=false):UndergroundContext|undefined{
    if(trainLocked(peer)||peer.guestAir||(!lockCheckOnly&&pendingPresentation(peer))||!options.undergroundRuntime||!peer.name||!peer.guestPrincipal||!peer.record||options.anonymousGuest?.principal(peer.guestPrincipal,peer)!==peer.guestPrincipal)return;
    const d=worldDomains.get(peer.worldDomain),r=peer.record;
    const foot=d&&presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!foot)return;
    return {principalId:peer.guestPrincipal,domainId:peer.worldDomain,domainRevision:peer.worldRevision,
      foot:{...foot,yaw:r.yaw*Math.PI*2/65536},now:wallNow()};
  }
  const craterAnchors=new WeakMap<Peer,{record:PresenceRecord;revision:number;at:number;foot:{east:number;north:number;height:number};sequence:number;yaw:number}>();
  const craterPorts=new WeakMap<Peer,ReturnType<typeof createCraterWorkshopPresence>>();
  const craterAim=options.craterWorkshop&&createWorkshopAim(options.craterWorkshop.sites);
  function craterContact(p:Peer){
    const mount=options.craterWorkshop,a=craterAnchors.get(p);
    if(!mount||!a||p.dropReason||peers.get(p.id)!==p||p.worldDomain!=='west'||p.worldRevision!==a.revision||
      p.record!==a.record||p.recordAt===undefined||now()-p.recordAt>1000||now()<p.recordAt||p.guestAir||pendingPresentation(p)||
      !p.guestPrincipal||options.anonymousGuest?.principal(p.guestPrincipal,p)!==p.guestPrincipal||
      p.guestCheckpoint?.domain!=='west'||p.guestCheckpoint.revision!==p.worldRevision||p.guestCheckpoint.ride||trainLocked(p)||
      cableRideStore.get(String(p.id))||cableRideQueues.has(String(p.id))||spaceBlocks(p)||flightBlocks(p)||goalBBlocked(p))return;
    const ctx:UndergroundContext={principalId:p.guestPrincipal,domainId:'west',domainRevision:a.revision,foot:{...a.foot,yaw:a.yaw},now:wallNow()};
    if(options.undergroundRuntime?.blocksMotion(ctx)||!mount.supports(a.foot))return;
    return {sequence:a.sequence,domain:'west',grounded:true,at:a.at,eyeHeight:1.6,yaw:a.yaw,foot:a.foot};
  }
  function receiveCraterWorkshop(p:Peer,m:Record<string,unknown>){
    const mount=options.craterWorkshop,id=p.guestPrincipal;
    if(!mount||!craterAim||!id||p.worldDomain!=='west'||!allowEvent(p,now()))return;
    let port=craterPorts.get(p);
    if(!port){
      port=createCraterWorkshopPresence({owner:id,session:randomBytes(12).toString('hex'),aim:craterAim,store:mount.inventory,now:wallNow,
        day:()=>Math.max(0,Math.floor((wallNow()-mount.dawnEpoch)/townDayMs)),domainRevision:()=>p.worldRevision,
        mounted:()=>!!craterContact(p),accepted:()=>craterContact(p),send:m=>send(p,JSON.stringify(m))});
      craterPorts.set(p,port);
    }
    try{if(port.event(m))craterDisplayCache=undefined;}catch{port.clear();}
  }
  // Bounded, read-only display. Stationary observers need no extra movement
  // heartbeat; the last accepted anchor remains valid until a correction,
  // transport owner, revision or domain change. This is NOT an action lease.
  const craterDisplaySent=new WeakMap<Peer,{next:number;sequence:number;revision:number;visible:boolean}>();
  let craterDisplayCache:{at:number;day:number;machine:import('./crater-workshop-machines.js').CraterMachines|undefined}|undefined;
  function publishCraterDisplay(p:Peer){
    const mount=options.craterWorkshop;
    if(!mount||p.worldDomain!=='west'||!p.guestPrincipal)return;
    const t=now(),last=craterDisplaySent.get(p),s=last?.revision===p.worldRevision?last:{next:0,sequence:0,revision:p.worldRevision,visible:false};
    if(t<s.next)return;s.next=t+craterDisplayIntervalMs;craterDisplaySent.set(p,s);
    const a=craterAnchors.get(p);
    let snapshot:import('../shared/crater-workshop-display-wire.js').CraterDisplaySnapshot|null=null;
    if(a&&a.record===p.record&&a.revision===p.worldRevision&&p.recordAt!==undefined&&!p.dropReason&&p.guestCheckpoint?.domain==='west'&&p.guestCheckpoint.revision===p.worldRevision&&!p.guestAir&&!pendingPresentation(p)&&
       craterDisplayNear(a.foot,mount.sites)&&!trainLocked(p)&&!p.guestCheckpoint?.ride&&!cableRideStore.get(String(p.id))&&!cableRideQueues.has(String(p.id))&&
       !spaceBlocks(p)&&!flightBlocks(p)&&!goalBBlocked(p)&&options.anonymousGuest?.principal(p.guestPrincipal,p)===p.guestPrincipal){
      const wall=wallNow(),day=Math.max(0,Math.floor((wall-mount.dawnEpoch)/townDayMs));
      const stock=mount.inventory.craterStock(p.guestPrincipal),pack=mount.inventory.craterPack(p.guestPrincipal);
      if(stock&&pack){
       if(!craterDisplayCache||craterDisplayCache.day!==day||wall<craterDisplayCache.at||wall-craterDisplayCache.at>=craterDisplayIntervalMs){
        craterDisplayCache={at:wall,day,machine:mount.inventory.craterMachines(day,wall)};
       }
       const m=craterDisplayCache.machine;
       if(m){const workshop:CraterWorkshopFrame={dayIndex:day,bellows:{pressure:m.pressure,stroke:m.pressure,heldMs:m.heldMs,cast:m.cast,inBand:m.pressure>=bellowsBand.low&&m.pressure<=bellowsBand.high},calibration:{angles:m.angles,locked:createCalibration(day,m.angles).locked()},scale:{kg:stock.scaleKg},sorting:{bins:stock.bins},track:{thrown:m.thrown}};
        snapshot={revision:stock.revision,workshop,pack};}
      }
    }
    if(!snapshot&&!s.visible)return;
    const wire=JSON.stringify({type:'crater-workshop-display',domainRevision:p.worldRevision,sequence:s.sequence+1,state:snapshot});
    if(Buffer.byteLength(wire)>1024)return;
    if(p.transport==='poll'){
      const i=p.outbox.findIndex(f=>f.t==='text'&&f.d.startsWith('{"type":"crater-workshop-display",'));
      if(i>=0){const [old]=p.outbox.splice(i,1);if(old?.t==='text')p.outboxBytes-=Buffer.byteLength(old.d);}
    }
    if(send(p,wire)){s.sequence++;s.visible=!!snapshot;}
  }
  const zodiacCheckedAt=new WeakMap<Peer,number>();
  const zodiacPublished=new WeakMap<Peer,SnapshotPublication&{sequence:number;fullAt:number}>();
  // The legacy client expires snapshots at 3500ms. At tier 2 (400ms
  // ticks), 2000ms + at most one 1000ms check cycle + POLL latency
  // ordinarily fits that lease; changed payloads retain the old cadence.
  const zodiacHeartbeatMs=2000;
  function zodiacContact(peer:Peer){
    const context=authenticatedContact(peer);if(!context)return;
    const blocked=options.undergroundRuntime?.blocksMotion(context)===true;
    const life=options.undergroundRuntime?.snapshot(context).survival as {down?:unknown;spawn?:unknown}|undefined;
    const age=now()-(peer.recordAt??Infinity),fresh=age>=0&&age<=cableRidePoseMaxAgeMs;
    const canHold=!fresh&&age>=0&&age<=zodiacOrbitIdleMs&&options.mountedZodiac?.hasActiveOrbit(peer.id)===true;
    const eligible=(fresh||canHold)&&!blocked&&!spaceBlocks(peer)&&!flightBlocks(peer)&&!goalBBlocked(peer)&&!cableRideStore.get(String(peer.id));
    return {peerId:peer.id,context,available:fresh&&eligible,orbitHold:canHold&&eligible,
      down:!!(life?.down||life?.spawn),motionVersion:peer.version};
  }
  function publishZodiac(peer:Peer,force=false){
    if(!options.mountedZodiac)return;
    const time=now(),lastCheck=zodiacCheckedAt.get(peer);
    if(!force&&lastCheck!==undefined&&time>=lastCheck&&time-lastCheck<1000)return;
    const c=zodiacContact(peer);if(!c)return;
    zodiacCheckedAt.set(peer,time);
    const state=options.mountedZodiac.snapshot(c),payload=JSON.stringify({type:'event',kind:'zodiac-star-runtime',state});
    const prior=zodiacPublished.get(peer);
    if(!shouldPublishSnapshot(prior,payload,time,zodiacHeartbeatMs,force))return;
    // Ordered WS only; renew the exact previous state, never a changed view.
    // Periodic full snapshots also recover clients that lost local presentation.
    const compact=peer.zodiacLease&&prior&&!force&&prior.payload===payload&&time>=prior.fullAt&&time-prior.fullAt<12000;
    const sequence=compact?prior.sequence:(prior?.sequence??0)+1;
    const wire=compact?JSON.stringify({type:'event',kind:'zodiac-star-heartbeat',domainId:peer.worldDomain,domainRevision:peer.worldRevision,sequence}):peer.zodiacLease?JSON.stringify({type:'event',kind:'zodiac-star-runtime',state,sequence}):payload;
    if(send(peer,wire))zodiacPublished.set(peer,{at:time,payload,sequence,fullAt:compact?prior.fullAt:time});
    else zodiacCheckedAt.delete(peer); // Backpressure must not acknowledge a lost state.
  }
  function receiveZodiacAction(peer:Peer,message:Record<string,unknown>){
    if(!options.mountedZodiac||!allowEvent(peer,now())||message.domainRevision!==peer.worldRevision||peer.recordAt===undefined||now()<peer.recordAt||now()-peer.recordAt>cableRidePoseMaxAgeMs)return;
    try{const c=zodiacContact(peer);if(c&&options.mountedZodiac.action(c,message.intent))publishZodiac(peer,true);}catch{/* no grant on failure */}
  }
  function refreshUnderground(peer:Peer,force=false){
    const pending=pendingPresentation(peer);
    const c=pending&&(peer.worldDomain==='west'||peer.worldDomain.startsWith('underground/'))?authenticatedContact(peer,true):undergroundContext(peer),runtime=options.undergroundRuntime;
    if(!c||!runtime)return false;
    const time=now();
    try{
      const riding=runtime.blocksMotion(c);
      if(pending)return riding; // Check existing locks without granting a new contact.
      if(riding)peer.recordAt=time; // cabin owns the fixed source pose until dock CAS
      if(force||time-(peer.undergroundSnapshotAt??-Infinity)>=1000){
        peer.undergroundSnapshotAt=time;
        if(options.anonymousGuest?.principal(c.principalId,peer)){
          const state=runtime.snapshot(c);
          const arrival=riding?runtime.protectedArrival?.(c):undefined;
          const target=arrival&&worldDomains.get(arrival.targetDomain);
          const protectedMotion={locked:riding,arrival:arrival&&target&&worldFootToPresenceLocal(target,arrival.foot)&&runtime.allowsTransfer(c,arrival.targetDomain)?arrival:null};
          // Predictions only, based on the same mounted server geometry. Never
          // derive a departure from presentation feet or from a client target.
          const departures=riding?[]:(runtime.protectedDepartures?.(c)??[]).filter(a=>{
            const d=worldDomains.get(a.targetDomain);return !!d&&!!worldFootToPresenceLocal(d,a.foot);
          }).map(a=>({...a,sourceFoot:c.foot}));
          const departureAck=peer.undergroundDepartureAck?.domainRevision===c.domainRevision?peer.undergroundDepartureAck:undefined;
          send(peer,JSON.stringify({type:'event',kind:'underground-runtime',state:{...state,domainId:c.domainId,
           domainRevision:c.domainRevision,playerId:c.principalId,protectedMotion,protectedTrip:projectUndergroundTrip(c,state,riding,protectedMotion.arrival),returnCabin:projectReturnCabin(c,state),departures,departureAck,version:peer.undergroundVersion=(peer.undergroundVersion??0)+1}}));
        }
      }
      return riding;
    }catch{return true;} // fail closed on storage/geometry errors
  }
  async function receiveUndergroundAction(peer:Peer,message:Record<string,unknown>){
    const c=undergroundContext(peer),runtime=options.undergroundRuntime,time=now();
    if(!c||!runtime||!options.anonymousGuest?.principal(c.principalId,peer)||cableRideStore.get(String(peer.id))||
       !allowEvent(peer,time)||message.domainRevision!==peer.worldRevision||
       typeof message.sequence!=='number'||!Number.isSafeInteger(message.sequence)||message.sequence<1||message.sequence<=(peer.undergroundSequence??0)||
       peer.recordAt===undefined||time<peer.recordAt||time-peer.recordAt>cableRidePoseMaxAgeMs)return;
    const intent=message.intent as Record<string,unknown>|undefined;
    if(!intent||typeof intent!=='object'||
       !(intent.action==='lift'&&['depart','arrive'].includes(String(intent.operation))&&
         ['underground/mine','underground/mine-2'].includes(String(intent.targetDomain))||
         c.domainId==='underground/mine-2'&&(intent.action==='pump'||intent.action==='ferry')||
         intent.action==='return-shaft'&&intent.operation==='depart'&&(c.domainId==='west'||c.domainId==='underground/mine')||
         intent.action==='first-shaft'&&['crank','release','depart'].includes(String(intent.operation))&&c.domainId==='west'||
         c.domainId.startsWith('underground/')&&!!parseMineGameplayIntent(intent)||
         c.domainId==='underground/mine'&&!!parseMineCombatIntent(intent)||
         ['underground/mine','underground/crystal'].includes(c.domainId)&&!!parseMountedCrystalIntent(intent)||
         c.domainId==='underground/warrior-city'&&!!(parseForgeIntent(intent)||parseMaterialStockIntent(intent))||c.domainId==='underground/palace'&&!!(parseVaultNavigationIntent(intent)||parseGuardianIntent(intent))))return;
    peer.undergroundSequence=message.sequence;
    try{
      // A passenger is bound to the server-controlled transport until its
      // domain commit. Only the transport's own arrival/retry may proceed;
      // a fresh client pose must not authorize inventory or interaction work.
      if(runtime.blocksMotion(c)&&intent.action!=='lift'&&intent.action!=='first-shaft'&&intent.action!=='ferry')return;
      // The optional v4 preflight echo is only a constraint, never permission.
      // Recompute the current original port offer before allocating a trip;
      // in particular a call must not turn into boarding after a dock race.
      let prepared:UndergroundDepartureOffer|undefined;
      if(message.expectedDeparture!==undefined){
        const validFoot=(domainId:string,p:{east:number;north:number;height:number})=>{
          const d=worldDomains.get(domainId);return !!d&&!!worldFootToPresenceLocal(d,p);
        };
        const expected=parseUndergroundDepartureOffer(message.expectedDeparture,c.domainId,validFoot);
        const available=runtime.blocksMotion(c)?[]:runtime.protectedDepartures?.(c)??[];
        const matches=available.filter(a=>sameUndergroundDeparture(expected,parseUndergroundDepartureOffer({...a,sourceFoot:c.foot},c.domainId,validFoot),.025));
        if(!expected||!matchesUndergroundDepartureIntent(expected,intent)||matches.length!==1){
          peer.undergroundDepartureAck={sequence:message.sequence,domainRevision:c.domainRevision,accepted:false};
          refreshUnderground(peer,true);return;
        }
        prepared=expected;
      }
      // The receipt's source foot must survive restart before its trip is published.
      const old=peer.guestCheckpoint?.foot;
      if(!runtime.blocksMotion(c)&&(!old||Math.hypot(old.east-c.foot.east,old.north-c.foot.north,old.height-c.foot.height)>.005||Math.abs(old.yaw-c.foot.yaw)>.005)&&
        !persistGuest(peer,{domain:c.domainId,revision:c.domainRevision,foot:{...c.foot}}))return;
      const accepted=await runtime.action(c,message.intent,message.sequence,prepared);
      if(intent.operation==='depart'&&['first-shaft','return-shaft','lift'].includes(String(intent.action))&&
       peers.get(peer.id)===peer&&peer.worldDomain===c.domainId&&peer.worldRevision===c.domainRevision&&peer.undergroundSequence===message.sequence)
        peer.undergroundDepartureAck={sequence:message.sequence,domainRevision:c.domainRevision,accepted:accepted===true};
      refreshUnderground(peer,true);
    }catch{/* no grant on failure */}
  }

  const scopedSetup=options.mountedScopedNativeAperture;
  // A preview rollback cannot strand a disconnected/expired guest on the
  // removed owner. Restart in the same generation with drain, then disable.
  if(options.anonymousGuest?.durableScopedEntries().some(r=>!scopedSetup||r.group!==scopedSetup.source.group||r.generation!==scopedSetup.generation||!scopedSetup.originalVisitorAllowed(r.principalId)))throw Error('Outstanding isolated C owner occupancy; restore exact generation and drain before rollback');

  const scopedPeer=(id:string)=>[...peers.values()].find(p=>p.guestPrincipal===id);
  function scopedContact(id:string):CScopedContact|undefined{
    const p=scopedPeer(id),ledger=options.anonymousGuest;
    if(!p?.record||p.recordAt===undefined||p.dropReason||!ledger||ledger.principal(id,p)!==id||
       p.guestAir||pendingPresentation(p)||trainLocked(p)||p.guestCheckpoint?.ride)return;
    const d=worldDomains.get(p.worldDomain),r=p.record,foot=d&&presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!foot)return;const age=now()-p.recordAt;
    return {principalId:id,domainId:p.worldDomain,domainRevision:p.worldRevision,foot,connected:true,fresh:age>=0&&age<=2000,grounded:true,acceptedAt:wallNow()-age};
  }
  function scopedOriginalContact(c:CScopedContact){
    const p=scopedPeer(c.principalId),r=p?.record;
    return !!p&&!!r&&p.scopedNativeReady===scopedSetup?.generation&&!!scopedSetup?.originalVisitorAllowed(c.principalId)&&
      !options.undergroundRuntime?.blocksMotion({principalId:c.principalId,domainId:c.domainId,domainRevision:c.domainRevision,foot:{...c.foot,yaw:r.yaw*Math.PI*2/65536},now:wallNow()});
  }
  const scopedNative=scopedSetup&&options.anonymousGuest&&createScopedNativeApertureTransaction(scopedSetup.modelsRoot,scopedSetup.source,scopedSetup.owner,{
    contact:scopedContact,checkpoint:id=>scopedPeer(id)?.guestCheckpoint,
    originalContactAllowed:scopedOriginalContact,
    originalEntrySupports:c=>options.mountedGuestMotion?.supportsStep(c.domainId,{...c.foot,yaw:0},{...c.foot,yaw:0},0)===true,
    readEntry:id=>{const p=scopedPeer(id);return p&&options.anonymousGuest?.scopedEntryFor(id,p);},
    commitEntry:(c,r)=>{const p=scopedPeer(c.principalId);return !!p?.guestCheckpoint&&options.anonymousGuest?.commitScopedEntry(c.principalId,p,p.guestCheckpoint,undefined,r,()=>scopedOriginalContact(c))===true;},
    clearEntry:(c,r)=>{const p=scopedPeer(c.principalId);return !!p?.guestCheckpoint&&options.anonymousGuest?.commitScopedEntry(c.principalId,p,p.guestCheckpoint,r,undefined,()=>scopedOriginalContact(c))===true;},
    durableEntries:()=>options.anonymousGuest!.durableScopedEntries(),
  });
  if(scopedNative&&scopedSetup&&(!scopedNative.replace(scopedSetup.generation)||scopedSetup.drain&&!scopedNative.beginDrain()))throw Error('Exact isolated C native owner transaction unavailable');
  /** undefined = existing original motion path; false = do not accept or
   * publish presentation/air fallback; true = same guest checkpoint CAS
   * already committed, before the shared accepted wire foot is published. */
  function scopedNativeStep(peer:Peer,record:PresenceRecord,domain:NonNullable<ReturnType<typeof worldDomains.get>>):boolean|undefined{
    const ledger=options.anonymousGuest,id=peer.guestPrincipal,prior=peer.record,cp=peer.guestCheckpoint;
    if(!ledger||!id||!prior||!cp||!["underground/mine-2","underground/warrior-city"].includes(peer.worldDomain))return;
    const receipt=ledger.scopedEntryFor(id,peer);
    if(!receipt&&(!scopedNative||peer.worldDomain!==scopedSetup?.source.domainId))return;
    if(!scopedNative||peer.worldDomain!==scopedSetup?.source.domainId)return false;
    const from=presenceLocalFootToWorld(domain,{east:prior.east/100,north:prior.north/100,height:prior.height/100}),to=presenceLocalFootToWorld(domain,{east:record.east/100,north:record.north/100,height:record.height/100});
    if(!from||!to)return receipt?false:undefined;
    const a={...from,yaw:prior.yaw*Math.PI*2/65536},b={...to,yaw:record.yaw*Math.PI*2/65536};
    try{
      if(!receipt){
        // Keep every already certified ordinary source path untouched,
        // including the existing city mainline. Only a rejected old step
        // at the reviewed entry can request the isolated same-guest owner.
        if(!scopedSetup.originalVisitorAllowed(id)||options.mountedGuestMotion?.supportsStep(peer.worldDomain,a,b,Math.max(0,Math.min(3,(now()-(peer.guestMotionAt??now()))/1000)))===true)return;
        if(Math.hypot(a.east-scopedSetup.source.oldSafeFoot.east,a.north-scopedSetup.source.oldSafeFoot.north,a.height-scopedSetup.source.oldSafeFoot.height)>.35)return;
        checkpointGuestWalk(peer,true);
        if(!scopedNative.admit(id,wallNow()))return;
      }
      const r=ledger.scopedEntryFor(id,peer),expected=peer.guestCheckpoint;
      if(!r||!expected||options.undergroundRuntime?.blocksStep?.(id,peer.worldDomain,a,b)===true)return false;
      const next={domain:peer.worldDomain,revision:peer.worldRevision,foot:b};
      if(!ledger.commitScopedStep(id,peer,expected,next,r,()=>scopedNative.supportsStep(id,a,b,wallNow())))return false;
      peer.guestCheckpoint=next;peer.guestMotionAt=now();peer.guestPresentation=undefined;peer.guestAir=undefined;peer.guestMotionCarry=undefined;
      return true;
    }catch{return false;}
  }
  function persistGuest(peer:Peer,next:GuestCheckpoint){
    if(!options.anonymousGuest)return true;
    if(!peer.guestPrincipal||!peer.guestCheckpoint)return false;
    try{if(!options.anonymousGuest.commit(peer.guestPrincipal,peer,peer.guestCheckpoint,next))return false;peer.guestCheckpoint=next;return true;}catch{return false;}
  }

  /** Persist only server-validated walking records, never an unchecked legacy
   * pose or the passenger's client position. Bound disk writes to changed
   * checkpoints every five seconds and flush on graceful disconnect. */
  function checkpointGuestWalk(peer:Peer,flush=false){
    if(!options.anonymousGuest||!options.mountedGuestMotion||!peer.guestCheckpoint||
       !peer.record||peer.guestAir||pendingPresentation(peer)||trainLocked(peer)||peer.guestCheckpoint.ride||cableRideStore.get(String(peer.id))||spaceBlocks(peer)||flightBlocks(peer)||goalBBlocked(peer))return;
    const time=now();
    if(!flush&&time-(peer.guestCheckpointAt??time)<5000)return;
    const d=worldDomains.get(peer.worldDomain),r=peer.record;
    const foot=d&&presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!foot||peer.guestCheckpoint.domain!==peer.worldDomain||peer.guestCheckpoint.revision!==peer.worldRevision)return;
    const next={...foot,yaw:r.yaw*Math.PI*2/65536};
    const old=peer.guestCheckpoint.foot;
    peer.guestCheckpointAt=time;
    if(old&&Math.hypot(old.east-next.east,old.north-next.north,old.height-next.height)<.01&&Math.abs(old.yaw-next.yaw)<.01)return;
    persistGuest(peer,{domain:peer.worldDomain,revision:peer.worldRevision,foot:next});
  }

  /** The mounted car, not the passenger's wire position, owns a durable ride.
   * Update on the normal snapshot clock even when the passenger sends nothing. */
  function refreshMountedRide(peer:Peer){
    if(!options.resolveCableRidePose)return false;
    const ride=cableRideStore.get(String(peer.id));
    if(!ride)return false;
    let foot:MountedRidePose|undefined;
    try{foot=options.resolveCableRidePose(ride);}catch{/* keep the last valid foot and lock */}
    const domain=worldDomains.get(peer.worldDomain);
    if(!foot||!isCableRideLanding(foot)||!domain||ride.domain!==peer.worldDomain||ride.domainRevision!==peer.worldRevision||
        !presenceLocalFootToWorld(domain,foot)){peer.recordAt=undefined;return true;}
    if(peer.cableDockHints&&ride.line===2&&isCableCarView(foot.carView))cableView.set(peer,foot.carView);else cableView.delete(peer);
    const old=peer.record,next:PresenceRecord={id:peer.id,east:Math.round(foot.east*100),north:Math.round(foot.north*100),height:Math.round(foot.height*100),
      yaw:Math.round(((foot.yaw%(Math.PI*2)+Math.PI*2)%(Math.PI*2))/(Math.PI*2)*65536)&65535,seq:((old?.seq??0)+1)&65535};
    if(!old||old.east!==next.east||old.north!==next.north||old.height!==next.height||old.yaw!==next.yaw){
      peer.record=next;peer.version++;syncWorldResumeTicket(peer);
    }
    peer.recordAt=now();
    return true;
  }
  function publishCableStationScene(peer:Peer){
    if(!peer.cableScene||!options.readCableStationScene||!peer.guestPrincipal||!peer.record)return;
    const t=now(),s=peer.stationView??={next:0,seq:0,last:'',refresh:0};
    if(t<s.next)return;s.next=t+350;
    const r=peer.record;
    let scene;
    if(peer.recordAt!==undefined&&!pendingPresentation(peer))try{scene=options.readCableStationScene(peer.worldDomain,{east:r.east/100,north:r.north/100,height:r.height/100});}catch{/* fail closed */}
    if(!scene&&!s.last)return;
    const signature=scene?peer.worldRevision+':'+JSON.stringify(scene):'';
    if(signature===s.last&&t<s.refresh)return;
    const wire=JSON.stringify({type:'event',kind:'cable-station-view',domain:peer.worldDomain,revision:peer.worldRevision,seq:++s.seq,state:scene??null});
    if(Buffer.byteLength(wire)>512)return;
    if(peer.transport==='poll'){
      const i=peer.outbox.findIndex(f=>f.t==='text'&&f.d.startsWith('{"type":"event","kind":"cable-station-view",'));
      if(i>=0){const [old]=peer.outbox.splice(i,1);if(old?.t==='text')peer.outboxBytes-=Buffer.byteLength(old.d);}
    }
    if(send(peer,wire)){
      s.last=signature;s.refresh=t+1300;
    }
  }
  function publishCableDockHint(peer:Peer){
    if(!peer.cableDockHints||!options.readCableDockOffer||!peer.guestPrincipal||!peer.record)return;
    const t=now();if(t<(peer.cableHintNext??0))return;peer.cableHintNext=t+350;
    let offer;
    // A stationary guest waiting for the next cabin may have no recent pose packet.
    // This is a hint only: board still sends a new foot and the request enforces its original 2s limit.
    if(peer.recordAt!==undefined&&!peer.guestAir&&!pendingPresentation(peer)){
      const r=peer.record;
      try{offer=options.readCableDockOffer(peer.worldDomain,peer.worldRevision,{east:r.east/100,north:r.north/100,height:r.height/100,yaw:r.yaw*Math.PI*2/65536},cableRideStore.get(String(peer.id)));}catch{/* no action when original service is unavailable */}
    }
    const last=peer.cableHintSent;
    if(!offer&&!last)return;
    if(offer&&last&&t-last.time<1500){
      const a=offer,b=last.value;
      if(a.action===b.action&&a.line===b.line&&a.cabin===b.cabin&&a.domain===b.domain&&a.revision===b.revision&&
        Math.hypot(a.anchor.east-b.anchor.east,a.anchor.north-b.anchor.north,a.anchor.height-b.anchor.height)<.15)return;
    }
    if(send(peer,JSON.stringify({type:'event',kind:'cable-dock-offer',state:offer??null})))peer.cableHintSent=offer?{value:offer,time:t}:undefined;
  }
  const cableView=new WeakMap<Peer,CableCarView>();
  const cableRuntimeSent=new WeakMap<Peer,{rideId:string;version:number;wireVersion:number;view?:CableCarView}>();
  function publishCableRuntime(peer:Peer){
    const ride=cableRideStore.get(String(peer.id)),r=peer.record,d=worldDomains.get(peer.worldDomain);
    if(!peer.guestPrincipal||!ride||!r||!d||peer.recordAt===undefined||
       ride.domain!==peer.worldDomain||ride.domainRevision!==peer.worldRevision)return;
    const foot=presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!foot)return;
    const last=cableRuntimeSent.get(peer);
    const view=ride.line===2&&peer.cableDockHints?cableView.get(peer):undefined;
    if(last?.rideId===ride.rideId&&last.version===peer.version&&last.view?.heading===view?.heading&&last.view?.doorOpen===view?.doorOpen)return;
    const wireVersion=Math.max(peer.version,(last?.wireVersion??-1)+1);
    if(send(peer,JSON.stringify({type:'event',kind:'cable-ride-runtime',state:{
      rideId:ride.rideId,domainId:ride.domain,domainRevision:ride.domainRevision,version:wireVersion,...(view?{carView:view}:{}),
      foot:{...foot,yaw:r.yaw*Math.PI*2/65536}
    }})))cableRuntimeSent.set(peer,{rideId:ride.rideId,version:peer.version,wireVersion,view});
  }
  function acceptMountedRepair(peer:Peer,line:1|2,event:Za36CableRepairEvent){
    const time=now(),p=peer.record,principalId=peer.guestPrincipal;
    if(!options.authorizeMountedCableRepair||!principalId||!options.anonymousGuest?.principal(principalId,peer)||!p||peer.recordAt===undefined||
       time<peer.recordAt||time-peer.recordAt>cableRidePoseMaxAgeMs||cableRideStore.get(String(peer.id)))return false;
    try{return options.authorizeMountedCableRepair({principalId,domainId:peer.worldDomain,domainRevision:peer.worldRevision,
      acceptedFoot:{east:p.east/100,north:p.north/100,height:p.height/100,yaw:p.yaw*Math.PI*2/65536},line,event,now:wallNow()})===true;}catch{return false;}
  }

  // A cable request can await the mounted resolver. Revalidate the
  // other original motion owners on both sides of that await, even if
  // the last accepted pedestrian record itself did not change.
  function cableConflicts(peer:Peer){
    if(trainLocked(peer)||peer.guestAir||pendingPresentation(peer)||spaceBlocks(peer)||flightBlocks(peer)||goalBBlocked(peer))return true;
    if(options.anonymousGuest&&options.undergroundRuntime){
      try{const contact=authenticatedContact(peer);return !contact||options.undergroundRuntime.blocksMotion(contact);}
      catch{return true;}
    }
    return false;
  }
  async function requestCableRide(peer: Peer, value: unknown) {
    if (!isCableRideRequest(value)) return;
    const {requestId,action,line,cabin}=value,playerId=String(peer.id);
    const currentRide=()=>cableRideStore.get(playerId)??null;
    const rejected=(reason:string):Readonly<Record<string,unknown>>=>({type:'cable-ride-result',requestId,action,line,cabin,
      kind:'rejected',reason:reason.slice(0,64),ride:currentRide()});
    if(!peer.name||peer.dropReason||!allowEvent(peer,now()))return;
    const fingerprint=`${action}:${line}:${cabin}`;
    let reply:Readonly<Record<string,unknown>>;
    try{
      const previous=cableRideQueues.get(playerId)??Promise.resolve();
      const task=previous.catch(()=>undefined).then(()=>cableRideReplies.run(playerId,requestId,fingerprint,async()=>{
        refreshMountedRide(peer);
        const time=now(),ride=currentRide();
        if(!options.resolveCableRideRequest)return rejected('locked');
        if(options.anonymousGuest&&(!peer.guestPrincipal||!options.anonymousGuest.principal(peer.guestPrincipal,peer)))return rejected('locked');
        if(peers.get(peer.id)!==peer)return rejected('disconnected');
        if(!peer.record||peer.recordAt===undefined||time<peer.recordAt||time-peer.recordAt>cableRidePoseMaxAgeMs)return rejected('stale-pose');
        if(action==='board'&&ride)return rejected('already-riding');
        if(cableConflicts(peer))return rejected('protected-transport');
        if(action==='exit'&&!ride)return rejected('not-riding');
        if(ride&&(ride.line!==line||ride.cabin!==cabin))return rejected('ride-mismatch');
        if(ride&&(ride.domain!==peer.worldDomain||ride.domainRevision!==peer.worldRevision))return rejected('domain-changed');
        const acceptedRecord=peer.record, acceptedDomain=peer.worldDomain, acceptedRevision=peer.worldRevision;
        const acceptedFoot=Object.freeze({east:acceptedRecord.east/100,north:acceptedRecord.north/100,
          height:acceptedRecord.height/100,yaw:acceptedRecord.yaw*Math.PI*2/65_536});
        let decision:Awaited<ReturnType<NonNullable<Options['resolveCableRideRequest']>>>;
        try{decision=await options.resolveCableRideRequest({playerId,principalId:peer.guestPrincipal,requestId,action,line,cabin,domainId:peer.worldDomain,
          domainRevision:acceptedRevision,acceptedFoot,acceptedAt:peer.recordAt,now:wallNow(),ride:ride??undefined});}
        catch{return rejected('unavailable');}
        if(peers.get(peer.id)!==peer||peer.dropReason)return rejected('disconnected');
        if(peer.recordAt===undefined||now()<peer.recordAt||now()-peer.recordAt>cableRidePoseMaxAgeMs)return rejected('stale-pose');
        // Resolver I/O may yield while a fresh pose or transfer is accepted.
        // Commit only against the exact server state that was authorized.
        if(peer.record!==acceptedRecord||peer.worldDomain!==acceptedDomain||peer.worldRevision!==acceptedRevision||currentRide()!==ride) {
          return rejected('state-changed');
        }
        if(cableConflicts(peer))return rejected('protected-transport');
        if(decision.kind==='rejected')return rejected(typeof decision.reason==='string'&&decision.reason?decision.reason:'host-rejected');
        if(action==='board'){
          if(!('rideEpochMs'in decision)||!Number.isSafeInteger(decision.rideEpochMs))return rejected('unsafe-ride-state');
          const snapshot: CableRideSnapshot={rideId:randomBytes(16).toString('hex'),line,cabin,domain:peer.worldDomain,
            domainRevision:peer.worldRevision,boardedAt:wallNow(),rideEpochMs:decision.rideEpochMs};
          if(!isCableRideSnapshot(snapshot))return rejected('unsafe-ride-state');
          if(options.anonymousGuest){
            const domain=worldDomains.get(peer.worldDomain),world=domain&&presenceLocalFootToWorld(domain,acceptedFoot);
            if(!world||!persistGuest(peer,{domain:peer.worldDomain,revision:peer.worldRevision,foot:{...world,yaw:acceptedFoot.yaw},ride:snapshot}))return rejected('unavailable');
          }
          cableRideStore.set(playerId,snapshot);
          refreshMountedRide(peer);
          return {type:'cable-ride-result',requestId,action,line,cabin,kind:'accepted',ride:snapshot};
        }
        if(!('landing'in decision)||!isCableRideLanding(decision.landing))return rejected('unsafe-landing');
        const domain=worldDomains.get(peer.worldDomain),landing=decision.landing;
        if(!domain||landing.east<0||landing.north<0||landing.height<0||landing.east>domain.width||
           landing.north>domain.depth||landing.height>domain.height)return rejected('unsafe-landing');
        const accepted=peer.record;
        const nextRecord:PresenceRecord={id:peer.id,east:Math.round(landing.east*100),north:Math.round(landing.north*100),
          height:Math.round(landing.height*100),yaw:Math.round(((landing.yaw%(Math.PI*2)+Math.PI*2)%(Math.PI*2))/(Math.PI*2)*65_536)&0xffff,
          seq:(accepted.seq+1)&0xffff};
        if(options.anonymousGuest){
          const world=presenceLocalFootToWorld(domain,landing);
          if(!world||!persistGuest(peer,{domain:peer.worldDomain,revision:peer.worldRevision,foot:{...world,yaw:landing.yaw}}))return rejected('unavailable');
        }
        peer.record=nextRecord;peer.recordAt=time;peer.guestMotionAt=time;peer.version++;syncWorldResumeTicket(peer);cableRideStore.clear(playerId);
        return {type:'cable-ride-result',requestId,action,line,cabin,kind:'accepted',ride:null,
          landing:{east:nextRecord.east/100,north:nextRecord.north/100,height:nextRecord.height/100,yaw:nextRecord.yaw*Math.PI*2/65_536}};
      }));
      cableRideQueues.set(playerId,task);
      reply=await task;
      if(cableRideQueues.get(playerId)===task)cableRideQueues.delete(playerId);
    }catch(error){
      cableRideQueues.delete(playerId);
      reply={type:'cable-ride-result',requestId,action,line,cabin,kind:'rejected',reason:error instanceof IdempotencyKeyConflict?'request-conflict':'unavailable',ride:currentRide()};
    }
    // Idempotent replay may arrive after the player has already dismounted or
    // the ride ended. Never replay a stale acceptance that could resurrect a
    // client-side cabin lock or teleport back to an old server landing.
    if(reply.kind==='accepted'&&action==='board'){
      const granted=reply.ride;
      if(!isCableRideSnapshot(granted)||currentRide()?.rideId!==granted.rideId){
        reply={type:'cable-ride-result',requestId,action,line,cabin,kind:'rejected',reason:'stale-replay',ride:currentRide()};
      }
    }else if(reply.kind==='accepted'&&action==='exit'){
      const landing=isCableRideLanding(reply.landing)?reply.landing:undefined,record=peer.record;
      const matches=landing&&record&&Math.round(landing.east*100)===record.east&&Math.round(landing.north*100)===record.north&&
        Math.round(landing.height*100)===record.height&&
        (Math.round(((landing.yaw%(Math.PI*2)+Math.PI*2)%(Math.PI*2))/(Math.PI*2)*65_536)&0xffff)===record.yaw;
      if(currentRide()||!matches)reply={type:'cable-ride-result',requestId,action,line,cabin,kind:'rejected',reason:'stale-replay',ride:currentRide()};
    }
    if(peers.get(peer.id)===peer)send(peer,JSON.stringify(reply));
  }

  function receiveText(peer: Peer, bytes: Uint8Array) {
    if(peer.guestExpiresAt!==undefined&&wallNow()>=peer.guestExpiresAt){failPeer(peer);return;}
    let message: unknown;
    try { message = JSON.parse(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')); }
    catch { failPeer(peer); return; }
    if (!message || typeof message !== 'object' || !('type' in message)) {
      failPeer(peer);
      return;
    }
    if (peer.worldDomain !== defaultWorldDomain &&
        message.type !== 'join' && message.type !== 'leave' && message.type !== 'clock' && message.type !== 'pose' &&
        !(message.type === 'event' && 'kind' in message && (['world-domain-transfer','cable-ride-request'].includes(String(message.kind))||(!!options.anonymousGuest&&['cable-repair','cable-release-summit','underground-action','scoped-native-aperture-ready','summit-passport','flight-action','zodiac-star-action','sky-wing-action','weiyang-elevator-action','d07-joint-action','d07-service-action','d09-expedition-action','d09-fleet-action','d19-threshold-ready','d19-landing-ready','space-mission-action','space-mission-depart','space-mission-seat','sky-dream-dialogue','crater-workshop-view','crater-workshop-action','crater-workshop-carry'].includes(String(message.kind)))))) return;
    // Do not interpret compressed coordinates as old town game positions.
    if(options.summitRoom&&peer.name&&!['leave','chat','clock','pose'].includes(String(message.type))&&!(message.type==='event'&&'kind' in message&&['cable-release-summit','cable-repair','cable-ride-request','summit-passport'].includes(String(message.kind))))return;
    if(message.type==='event'&&'kind' in message&&message.kind==='scoped-native-aperture-ready'){
      if(peer.name&&peer.guestPrincipal&&scopedSetup&&scopedNative&&scopedSetup.originalVisitorAllowed(peer.guestPrincipal)&&
         'generation' in message&&message.generation===scopedSetup.generation&&'group' in message&&message.group===scopedSetup.source.group&&
         'openVisualSha256' in message&&message.openVisualSha256===scopedSetup.source.nativeOwnerPins?.open.sha256&&
         options.anonymousGuest?.principal(peer.guestPrincipal,peer)===peer.guestPrincipal)peer.scopedNativeReady=scopedSetup.generation;
      return;
    }
    if (message.type === 'event' && 'kind' in message && message.kind === 'fireworks' && peer.name) {
      if(trainLocked(peer))return;
      if ('seed' in message && isFireworksSeed(message.seed) && 'theme' in message && isFireworksTheme(message.theme)) {
        requestFireworks(peer, message.seed, message.theme);
      }
      return;
    }
    if (message.type === 'owner-challenge-request' && peer.name) {
      if (allowEvent(peer, now())) issueOwnerChallenge(peer);
      return;
    }
    if (message.type === 'owner-mascot-stop' && peer.name) {
      if (peer === owner) releaseMascot();
      return;
    }
    if (message.type === 'owner-proof' && peer.name) {
      if (!allowEvent(peer, now())) return;
      const challenge = peer.ownerChallenge;
      peer.ownerChallenge = undefined;
      const proof = 'proof' in message ? message.proof : undefined;
      const key = options.ownerKey;
      let accepted = false;
      if (key && challenge && now() < challenge.expiresAt && typeof proof === 'string' && /^[0-9a-f]{64}$/.test(proof)) {
        const expected = createHash('sha256').update(key).update(challenge.nonce).digest();
        accepted = timingSafeEqual(expected, Buffer.from(proof, 'hex')) && (!owner || owner === peer);
        if (accepted) {
          owner = peer;
          nextMascotSample = 0;
        }
      }
      if (!accepted && challenge) {
        peer.ownerFailures = (peer.ownerFailures ?? 0) + 1;
        if (peer.ownerFailures >= 5) peer.ownerRetryAt = now() + 600_000;
      }
      send(peer, JSON.stringify({ type: 'owner-result', accepted }));
      if (!accepted) issueOwnerChallenge(peer);
      return;
    }
    if (message.type === 'leave' && peer.name) {
      closePeer(peer);
      return;
    }
    if (message.type === 'chat' && peer.name) {
      if (allowEvent(peer, now())) {
        receiveChat(peer, 'text' in message ? message.text : undefined, 'scope' in message ? message.scope : undefined);
      }
      return;
    }
    if (message.type === 'event' && 'kind' in message && peer.name) {
      if(message.kind==='tour-rail-action'){try{tourPort(peer,true)?.event(message);}catch{/* fail closed: keep the durable ticket until a valid exit */}return;}
      if(message.kind==='crater-workshop-view'||message.kind==='crater-workshop-action'||message.kind==='crater-workshop-carry'){receiveCraterWorkshop(peer,message as Record<string,unknown>);return;}
      if(trainLocked(peer)&&message.kind!=='world-domain-transfer')return;
      // A presentation-only foot is never authority for a position-dependent
      // event. Chat and visual pose messages have their own handlers.
      if(pendingPresentation(peer)||(options.clientLedGuestMotion&&options.anonymousGuest&&peer.recordAt===undefined)){
        if(message.kind==='world-domain-transfer')send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId:'requestId' in message?message.requestId:undefined,kind:'rejected',reason:'unconfirmed-foot'}));
        return;
      }
      // Airborne samples cannot grant grounded action or transfer authority.
      if(peer.guestAir&&message.kind==='world-domain-transfer'){send(peer,JSON.stringify({type:'world-domain-transfer-result',requestId:'requestId' in message?message.requestId:undefined,kind:'rejected',reason:'airborne'}));return;}
      if(peer.guestAir&&['flight-action','sky-wing-action','weiyang-elevator-action','d07-joint-action','d07-service-action','d09-expedition-action','d09-fleet-action','d19-threshold-ready','d19-landing-ready','zodiac-star-action','underground-action','cable-ride-request','cable-release-summit','cable-repair','summit-passport'].includes(String(message.kind)))return;
      if (message.kind === 'world-domain-transfer') {
        const requestId = 'requestId' in message ? message.requestId : undefined;
        const targetDomain = 'targetDomain' in message ? message.targetDomain : undefined;
        void requestWorldDomainTransfer(peer, requestId, targetDomain);
        return;
      }
      if(message.kind==='space-mission-seat'){receiveX01Seat(peer,message as Record<string,unknown>);return;}
      if(message.kind==='space-mission-depart'){receiveSpaceMissionDeparture(peer,message as Record<string,unknown>);return;}
      if(message.kind==='space-mission-action'){receiveSpaceMissionAction(peer,message as Record<string,unknown>);return;}
      if(spaceBlocks(peer))return;
      if(message.kind==='sky-dream-dialogue'){receiveSkyDream(peer,message as Record<string,unknown>);return;}
      if(message.kind==='flight-action'){void receiveFlightAction(peer,message as Record<string,unknown>);return;}
      if(message.kind==='sky-wing-action'||message.kind==='weiyang-elevator-action'||message.kind==='d07-joint-action'||message.kind==='d07-service-action'||message.kind==='d09-expedition-action'||message.kind==='d09-fleet-action'||message.kind==='d19-threshold-ready'||message.kind==='d19-landing-ready'){void receiveGoalBAction(peer,message as Record<string,unknown>);return;}
      if((flightBlocks(peer)||goalBBlocked(peer))&&message.kind!=='world-domain-transfer')return;
      if(message.kind==='zodiac-star-action'){receiveZodiacAction(peer,message as Record<string,unknown>);return;}
      if(message.kind==='underground-action'){void receiveUndergroundAction(peer,message as Record<string,unknown>);return;}
      if(message.kind==='cable-ride-request'){
        void requestCableRide(peer,message);
        return;
      }
      if (message.kind === 'cable-release-summit') {
        if(options.anonymousGuest){if(allowEvent(peer,now())&&acceptMountedRepair(peer,2,{kind:'wake',impact:'night-window'}))cableLine.applyEvent(2,{kind:'wake',impact:'night-window'},peer);return;}
        if (allowEvent(peer, now()) && peer.record && options.authorizeSummitCableRelease?.(peer.record) === true) {
          cableLine.applyEvent(2, {kind:'wake',impact:'night-window'});
        }
        return;
      }
      if (message.kind === 'cable-repair') {
        const line = 'line' in message ? message.line : undefined;
        const event = 'event' in message ? message.event : undefined;
        if (allowEvent(peer, now()) && isCableRepairLine(line) && isCableRepairEvent(event)) {
          if(options.anonymousGuest){if(event.kind!=='wake'&&acceptMountedRepair(peer,line,event))cableLine.applyEvent(line,event,peer);return;}
          // The production summit route must first be released by the verified summit host.
          if (line===2 && event.kind==='wake' && options.requireSummitCableRelease) return;
          if(options.summitRoom&&line!==2)return;
          if(options.authorizeCableRepair&&!options.authorizeCableRepair(line,event,peer.record))return;
          // The shared authority publishes once to every attached room, including this one.
          cableLine.applyEvent(line, event,peer);
        }
        return;
      }
      if (message.kind === 'summit-passport') {
        const action = 'action' in message ? message.action : undefined;
        if (allowEvent(peer, now()) && isSummitPassportAction(action)) {
          if(options.anonymousGuest){
            const principal=peer.guestPrincipal;
            if(!summitPassport||!options.mountedGuestMotion||!principal||!options.anonymousGuest.principal(principal,peer))return;
            const room=peer.worldDomain;
            const position=(room==='mountain'||room==='summit')&&!cableRideStore.get(String(peer.id))?summitGuestPassportPosition(room,peer.record,now()-(peer.recordAt??-Infinity),peer.pose):undefined;
            const claim=action==='status'&&'claimWing' in message&&message.claimWing===true;
            const equipment=options.summitWingInventory,revision=peer.worldRevision;
            return summitPassport.requestProfile('persistent-guest:'+principal,position,action).then(reply=>{
              if(peers.get(peer.id)!==peer||!options.anonymousGuest?.principal(principal,peer))return;
              if(!equipment)return send(peer,JSON.stringify(claim?{...reply,result:'unavailable'}:reply));
              const guard=()=>{
                if(peer.worldDomain!=='summit'||peer.worldRevision!==revision||cableRideStore.get(String(peer.id))||!options.anonymousGuest?.principal(principal,peer))return false;
                const p=summitGuestPassportPosition('summit',peer.record,now()-(peer.recordAt??-Infinity),peer.pose);
                return !!p&&p.area==='summit'&&summitWingPickupAvailability(p,false,reply.progress)==='available'&&
                  equipment.supportsFoot({east:p.east+300,north:p.north+676,height:p.height,yaw:0});
              };
              let result=reply.result;
              if(claim&&result==='ok'){
                if(!reply.progress.snowWingEligible)result='previous-stamp';
                else try{if(!equipment.store.claimSummitWing(principal,guard))result='position';}catch{result='storage';}
              }
              send(peer,JSON.stringify({...reply,result,progress:{...reply.progress,snowWingClaimed:reply.progress.snowWingEligible&&equipment.store.snowWingClaimed(principal)}}));
            });
          }
          if('claimWing' in message&&message.claimWing===true){send(peer,JSON.stringify(summitPassportUnavailable(action)));return;}
          const guest = options.summitPassportGuest;
          if (guest) return guest.authority.request(peer.passportProfileKey,summitGuestPassportPosition(guest.room,peer.record,now()-(peer.recordAt??-Infinity),peer.pose),action).then(reply => {
            if (peers.get(peer.id) === peer) send(peer, JSON.stringify(reply));
          });
          if (summitPassport) return summitPassport.request(peer.id, action).then(reply => {
            if (peers.get(peer.id) === peer) send(peer, JSON.stringify(reply));
          });
          send(peer, JSON.stringify(summitPassportUnavailable(action)));
        }
        return;
      }
      if(message.kind==='ice-palace-puzzle-action'){
        const p=icePeer(peer.id),m=message as unknown as {domainRevision?:unknown;expectedRevision?:unknown;intent?:unknown};
        if(icePuzzle&&p?.guestPrincipal&&m.domainRevision===p.worldRevision&&Number.isSafeInteger(m.expectedRevision)&&allowEvent(peer,now())){
          icePuzzle.action(p.guestPrincipal,m.expectedRevision as number,m.intent);publishIcePuzzle(p,now(),true);
        }return;
      }
      if (message.kind === 'ice-palace-rite') {
        if (allowEvent(peer, now())) {
          const requestId = 'requestId' in message && typeof message.requestId === 'string' ? message.requestId : undefined;
          return icePalaceRites.request(peer.id, message).then(accepted => {
            if (peers.get(peer.id) !== peer) return;
            if (requestId) send(peer, JSON.stringify({ type: 'ice-palace-rite-result', requestId, accepted }));
            send(peer, JSON.stringify({ type: 'ice-palace-rite', state: icePalaceRites.snapshot(peer.id).rites }));
          });
        }
        return;
      }
      if (message.kind === 'ice-palace-fragment') {
        if (allowEvent(peer, now())) {
          const requestId = 'requestId' in message && typeof message.requestId === 'string' ? message.requestId : undefined;
          const accepted = icePalaceFragment.request(peer.id, peer.record, message);
          if (requestId) send(peer, JSON.stringify({ type: 'ice-palace-fragment-result', requestId, accepted }));
          if (accepted) broadcast(JSON.stringify(icePalaceFragment.frame()));
        }
        return;
      }
      if (message.kind === 'bell-start') {
        if (allowEvent(peer, now())) requestBell(peer);
        return;
      }
      if (message.kind === 'bell-touch') {
        if (allowEvent(peer, now())) requestBellTouch(peer);
        return;
      }
      if (message.kind === 'snowfight-start') {
        requestSnowfightStart(peer);
        return;
      }
      if (message.kind === 'grand-prix') {
        // 3.0 D2 town leaderboard relay: the server only validates and relays;
        // timing authority stays with the finishing client, boards are per-client.
        if (allowEvent(peer, now())) {
          const totalMs = 'totalMs' in message ? message.totalMs : undefined;
          if (typeof totalMs === 'number' && Number.isInteger(totalMs) && totalMs >= 45_000 && totalMs <= 1_800_000) {
            broadcast(JSON.stringify({ type: 'event', kind: 'grand-prix', id: peer.id, name: peer.name, totalMs, at: Date.now() }));
          }
        }
        return;
      }
      if (message.kind === 'personal-firework') {
        requestPersonalFirework(peer, message);
        return;
      }
      if (message.kind === 'plaza-photo-request') {
        if (allowEvent(peer, now())) requestPhoto(peer);
        return;
      }
      if (message.kind === 'plaza-photo-opt-out') {
        if (photo && !photo.ended && 'id' in message && message.id === photo.invite.id) photo.optedOut.add(peer.id);
        return;
      }
    }
    if (message.type === 'clock' && peer.name && 'sentAt' in message &&
        typeof message.sentAt === 'number' && Number.isFinite(message.sentAt) && message.sentAt >= 0) {
      const now = performance.now();
      if (now < peer.nextClockSample) return;
      peer.nextClockSample = now + 750;
      send(peer, JSON.stringify({ type: 'clock', sentAt: message.sentAt, epochMs: wallNow() }));
      return;
    }
    if (message.type === 'pose' && peer.name) {
      if (!trainLocked(peer)&&allowEvent(peer, now())) receivePose(peer, 'pose' in message ? message.pose : undefined);
      return;
    }
    if (message.type !== 'join' || peer.name || !('name' in message)) {
      failPeer(peer);
      return;
    }
    const requestedFrame='presenceFrame' in message?message.presenceFrame:undefined;
    if((options.summitRoom&&requestedFrame!=='summit-v1')||(!options.summitRoom&&requestedFrame!==undefined)){failPeer(peer);return;}
    const name = validName(message.name);
    if (!name) { peer.dropReason ??= 'invalid-name'; failPeer(peer); return; }
    if(options.anonymousGuest){
      if(peer.worldDomain!==defaultWorldDomain||!peer.guestRequest){failPeer(peer);return;}
      let auth;try{auth=options.anonymousGuest.bind(peer.guestRequest,peer);}catch{failPeer(peer);return;}
      if(!auth){send(peer,JSON.stringify({type:'world-domain-resume-result',accepted:false}));failPeer(peer);return;}
      peer.guestPrincipal=auth.principal;peer.guestCheckpoint=auth.checkpoint;peer.guestExpiresAt=auth.expiresAt;
      // Discard the raw HTTP request, including the cookie, after binding.
      peer.guestRequest=undefined;
    }
    const resumed = resumeWorldPeer(peer, 'resumeToken' in message ? message.resumeToken : undefined, name);
    if (resumed.attempted && !resumed.ticket && !peer.guestPrincipal) {
      send(peer, JSON.stringify({ type: 'world-domain-resume-result', accepted: false }));
      failPeer(peer);
      return;
    }
    if(peer.guestCheckpoint){
      let checkpoint=peer.guestCheckpoint;
      if(options.mountedGuestMotion&&!checkpoint.foot){
        const initial=options.mountedGuestMotion.initialFoot;
        const registered=worldDomains.get(defaultWorldDomain);
        if(checkpoint.domain!==defaultWorldDomain||checkpoint.revision!==0||!registered||!worldFootToPresenceLocal(registered,initial)||
           !persistGuest(peer,{domain:checkpoint.domain,revision:0,foot:{...initial}})){failPeer(peer);return;}
        checkpoint=peer.guestCheckpoint!;
      }
      if(!resumed.ticket){
        const registration=worldDomains.get(checkpoint.domain),foot=checkpoint.foot;
        const local=registration&&foot&&worldFootToPresenceLocal(registration,foot);
        if(!registration||((checkpoint.revision>0||checkpoint.ride)&&!local)){failPeer(peer);return;}
        peer.worldDomain=checkpoint.domain;peer.worldRevision=checkpoint.revision;
        if(local&&foot)peer.record={id:peer.id,east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100),yaw:Math.round(((foot.yaw%(Math.PI*2)+Math.PI*2)%(Math.PI*2))/(Math.PI*2)*65536)&65535,seq:0};
        // Durable checkpoint is a committed landing, not a fresh movement pose.
        peer.recordAt=undefined;
      }
      peer.recordAt=undefined;peer.guestMotionAt=now();
      if(checkpoint.ride){cableRideStore.set(String(peer.id),checkpoint.ride);refreshMountedRide(peer);}
      else cableRideStore.clear(String(peer.id));
    }
    clearTimeout(peer.joinTimer);
    peer.name = name;
    peer.cableScene=!!options.readCableStationScene&&'cableScene' in message&&message.cableScene===true;
    peer.cableDockHints=!!options.readCableDockOffer&&'cableDockHints' in message&&message.cableDockHints===true;
    const advertisedNearLimit=options.candidateMotion===true&&peer.transport==='ws'&&'candidateMotion' in message
      ?candidateNearLimitFor(message.candidateMotion):undefined;
    peer.candidateMotion=advertisedNearLimit!==undefined;
    peer.candidateNearLimit=advertisedNearLimit;
    peer.candidateCapability=advertisedNearLimit!==undefined?String((message as Record<string,unknown>).candidateMotion):undefined;
    peer.zodiacLease=peer.candidateMotion&&'zodiacLease' in message&&message.zodiacLease==='zodiac-lease-v1';
    const resumeToken = issueWorldResumeTicket(peer, resumed.ticket);
    const restoredCableRide=resumed.ticket||peer.guestPrincipal?cableRideStore.get(String(peer.id))??null:null;
    const passportGuest=options.summitPassportGuest?.authority.bind('passportCredential' in message?message.passportCredential:undefined);
    if(passportGuest)peer.passportProfileKey=passportGuest.profileKey;
    const joinedAt = wallNow();
    peer.joinedAt = joinedAt;
    // Bound the first periodic checkpoint to at most five seconds, but
    // spread simultaneous joins over the existing 64-client capacity.
    // Later checkpoints and graceful-disconnect flush retain original semantics.
    peer.guestCheckpointAt = now()-Math.floor(((peer.id-1)%64)*5000/64);
    if (joinedAt < ceremonyEndAt) ceremonyWaiting.add(peer);
    online++;
    connLog(peer.transport, peer.id, 'join', 'ok');
    const resumeRegistration=worldDomains.get(peer.worldDomain);
    const resumeWorldFoot=resumeRegistration&&(resumed.ticket||restoredCableRide)&&peer.record?presenceLocalFootToWorld(resumeRegistration,{east:peer.record.east/100,north:peer.record.north/100,height:peer.record.height/100}):undefined;
    send(peer, JSON.stringify({ type: 'join', id: peer.id, name, self: true, epochMs: joinedAt, tier: tierIndex, fireworks: true, plazaPhoto: true, bell: true, snowfight: true, freeSnowWalls: true, firecrackers: true, iceThrone: true, cableLine: true, icePalaceRites: true,...(icePuzzle&&peer.guestPrincipal?{nativeIcePuzzleSupported:true}:{}),
      worldDomain: peer.worldDomain, worldRevision: peer.worldRevision,
      ...(peer.candidateMotion?{candidateMotion:peer.candidateCapability??candidateMotionCapability}:{}),
      clientLedGuestMotion:!!(options.clientLedGuestMotion&&options.anonymousGuest&&options.mountedGuestMotion),
      ...(resumeToken ? { worldResumeToken: resumeToken } : {}),
      ...(peer.guestCheckpoint?{persistentGuest:true,restoredWorldFoot:resumeWorldFoot&&peer.record?{...resumeWorldFoot,yaw:peer.record.yaw*Math.PI*2/65536}:peer.guestCheckpoint.foot}:{}),
      originalTourSupported:!!(peer.guestPrincipal&&options.originalTourRail),originalTourRiding:trainLocked(peer),
      craterWorkshopSupported:!!(peer.guestPrincipal&&options.craterWorkshop),
      undergroundMotionSupported:!!(peer.guestPrincipal&&options.undergroundRuntime),
      cableRideSupported:!!options.resolveCableRideRequest,
      cableRide:restoredCableRide,
      // Advertise only installed original protected-runtime publishers.
      // A v4 client must not publish restored walk feet before the first
      // accepted owner snapshot in one of these domains. Older viewers
      // ignore this additive field; it grants no permission.
      ...(peer.guestPrincipal&&spaceRuntime?{spaceMissionSupported:true,spaceMissionActive:spaceBlocks(peer)}:{}),
      ...(peer.guestPrincipal&&spaceRuntime?(()=>{try{const a=options.spaceMissionConsoleAnchor?.();return a&&[a.east,a.north,a.height].every(Number.isFinite)?{spaceMissionConsoleAnchor:a}:{};}catch{return {};}})():{}),
      ...(peer.guestPrincipal&&mountedGoalB?.nativeD09Fleet?{nativeD09FleetCandidateSupported:true}:{}),
      ...(peer.guestPrincipal&&scopedSetup?.originalVisitorAllowed(peer.guestPrincipal)?{scopedNativeAperture:{group:scopedSetup.source.group,principalId:peer.guestPrincipal,generation:scopedSetup.generation,openVisualSha256:scopedSetup.source.nativeOwnerPins!.open.sha256}}:{}),
      ...(peer.guestPrincipal&&mountedGoalB?.nativeD09Expedition?{nativeD09ExpeditionCandidateSupported:true}:{}),
      ...(peer.guestPrincipal&&mountedGoalB?.nativeD07Service?{nativeD07ServiceCandidateSupported:true}:{}),
      ...(peer.guestPrincipal&&mountedGoalB?.nativeD07?{nativeD07CandidateSupported:true}:{}),
      ...(peer.guestPrincipal ? {protectedTransportDomains:[
        ...(mountedFlight?['mountain']:[]),
        ...(mountedGoalB?['sky','weiyang-hub']:[]),
      ]}:{}),
      ...(options.summitRoom?{presenceFrame:'summit-v1',fireworks:false,plazaPhoto:false,bell:false,snowfight:false,freeSnowWalls:false,firecrackers:false,iceThrone:false,icePalaceRites:false}:{}),
      ...(summitPassport || passportGuest ? { summitPassport: true } : {}),
      ...(passportGuest?{passportCredential:passportGuest.credential}:{}),
      townNightWindow: nightFeed?.snapshot(),
      undergroundWater: waterFeed?.snapshot(),
      townOutdoorWeather: weatherFeed?.snapshot(),
      townOutdoorWeatherDawnEpoch: weatherFeed?.dawnEpoch,
    }));
    if(trainLocked(peer)){try{tourPort(peer,true);}catch{/* restore remains locked on failure */}}
    publishSkyDream(peer);
    // Publish an existing terminal receipt on resume too: it is no longer a
    // movement lock, but the client still needs the durable victory/defeat to
    // suppress a duplicate launch offer and show the right campaign state.
    const space=spaceContext(peer);if(space)publishSpaceMission(peer,space);
    if (photo && !photo.ended && wallNow() < photo.invite.captureAt - plazaPhotoLockMs) send(peer, JSON.stringify(photo.invite));
    const bellEvent = bellStateEvent();
    if (bellEvent) send(peer, JSON.stringify(bellEvent));
    send(peer, cableLineWire(cableLine.hello(1),peer));
    send(peer, cableLineWire(cableLine.hello(2),peer));
    send(peer, JSON.stringify({ type: 'ice-palace-rite', state: icePalaceRites.snapshot(peer.id).rites }));
    send(peer, JSON.stringify(icePalaceFragment.frame()));
    for (const other of peers.values()) {
      if (other !== peer && other.name && other.worldDomain === peer.worldDomain) {
        send(peer, JSON.stringify({ type: 'join', id: other.id, name: other.name, pose: other.pose, ...(other.id === crownOwner ? { crowned: true } : {}) }));
      }
    }
    issueOwnerChallenge(peer);
    for (const recipient of peers.values()) if (recipient !== peer && recipient.name && recipient.worldDomain === peer.worldDomain) {
      send(recipient, JSON.stringify({ type: 'join', id: peer.id, name }));
    }
    if (snowMatch.phase === 'build' || snowMatch.phase === 'battle') {
      snowMatch.addPlayer(peer.id);
      sendSnowfightStateTo(peer);
      broadcastSnowfightState();
    }
    clearCeremonyWalls(joinedAt);
    const blocks = snowWalls.snapshot();
    for (let i = 0; i < blocks.length; i += 20) {
      send(peer, Buffer.concat(blocks.slice(i, i + 20).map(block => encodeWallSet(block))));
    }
    updateFireworks(now());
    updateCeremony(joinedAt);
  }

  function receiveState(peer: Peer, bytes: Uint8Array) {
    // A subsequent sample, even if rejected, invalidates the previous eye.
    if(options.craterWorkshop&&peer.worldDomain==='west')craterAnchors.delete(peer);
    if(peer.guestExpiresAt!==undefined&&wallNow()>=peer.guestExpiresAt){failPeer(peer);return;}
    const record = readRecord(bytes);
    if (!peer.name || !record) { failPeer(peer); return; }
    const domain = worldDomains.get(peer.worldDomain);
    const time = now();
    if(options.summitRoom&&(record.id===MASCOT_ACTOR_ID||record.east>eastLimit||record.north>northLimit||record.height>heightLimit))return;
    if (record.id === MASCOT_ACTOR_ID) {
      if (peer !== owner) {
        rejectedMascotClaims++;
        if (rejectedMascotClaims === 1 || rejectedMascotClaims % 100 === 0)
          options.onMascotClaimRejected?.(rejectedMascotClaims);
        return;
      }
      if (time < nextMascotSample || !peer.record || mascot?.record.seq === record.seq) return;
      if (record.east > eastLimit || record.north > northLimit || record.height > heightLimit ||
          // Follow permits a 30 m gap with room for one position sample in flight.
          horizontalDistanceSquared(peer.record, record) > 3_200 ** 2 ||
          Math.abs(peer.record.height - record.height) > 500) return;
      nextMascotSample = time + 1000 / BASE_TIER.hz;
      mascotUntil = time + 2250;
      mascot = { id: MASCOT_ACTOR_ID, record, version: ++mascotVersion, pose: 0 };
      return;
    }
    peer.tokens = Math.min(rateBurst, peer.tokens + (time - peer.tokenAt) * BASE_TIER.hz / 1000);
    peer.tokenAt = time;
    if (peer.tokens < 1) return;
    peer.tokens--;
    if(options.anonymousGuest&&(!domain||record.east>Math.min(eastLimit,Math.round(domain.width*100))||record.north>Math.min(northLimit,Math.round(domain.depth*100))||record.height>Math.min(heightLimit,Math.round(domain.height*100))))return;
    record.id = peer.id;
    record.east = Math.min(eastLimit, record.east);
    record.north = Math.min(northLimit, record.north);
    record.height = Math.min(heightLimit, record.height);
    // Keep the legacy frame's established clamp behavior, but clamp within
    // this peer's registered local domain as well (never interpret a global
    // multi-domain coordinate inside the old 12-byte pose frame).
    if (domain) {
      record.east = Math.min(record.east, Math.round(domain.width * 100));
      record.north = Math.min(record.north, Math.round(domain.depth * 100));
      record.height = Math.min(record.height, Math.round(domain.height * 100));
    }
    if(trainLocked(peer)||spaceBlocks(peer)||flightBlocks(peer)||goalBBlocked(peer)||refreshMountedRide(peer)||refreshUnderground(peer))return;
    if (displayedRecord(peer)?.seq === record.seq) return;
    const priorD07=d07Contact(peer);
    const scopedStep=domain&&scopedNativeStep(peer,record,domain);
    if(scopedStep===false)return;
    if(scopedStep===true){/* durable source movement already certified */}
    else if(options.clientLedGuestMotion&&options.anonymousGuest&&options.mountedGuestMotion&&peer.record&&domain){
      const certified=peer.record, pending=pendingPresentation(peer);
      const last=pending?.record??certified;
      const decode=(r:PresenceRecord)=>{
        const p=presenceLocalFootToWorld(domain,{east:r.east/100,north:r.north/100,height:r.height/100});
        return p&&{...p,yaw:r.yaw*Math.PI*2/65536};
      };
      const a=decode(certified),b=decode(record),previous=decode(last);
      const elapsed=Math.max(0,(time-(pending?.at??peer.guestMotionAt??time))/1000);
      // Cooperative local locomotion uses its real physics, not a pedestrian
      // 3D speed gate. Limit presentation bursts and preserve domain bounds.
      // A visual sled pose is NOT a board/transport permission.
      const plausible=!!a&&!!b&&!!previous&&
        Math.hypot(b.east-previous.east,b.north-previous.north)<=sledMaximumSpeed*Math.min(3,elapsed)+1.5;
      let supported=false;
      if(plausible&&a&&b){
        try{
          const motion=options.mountedGuestMotion;
          // The outdoor client has the complete locally rendered walking
          // geometry and its own collision engine. On these open domains
          // certify actual landed support, not an imaginary straight line
          // from a stale airborne anchor. Preserve special gate sweeps.
          // Underground and expedition interiors keep their path policy.
          const open=['town','mountain','summit','sky'].includes(peer.worldDomain);
          // West's walk sweep models steps and gates, not a natural fall.
          // Recover a pending descent but still certify the landing and
          // retain the original protected underground sweep below.
          const westFall=peer.worldDomain==='west'&&pending&&previous&&a.height-b.height>.43&&a.height-previous.height>.10;
          supported=(motion.supportsStep(peer.worldDomain,open?b:a,b,open?0:Math.min(3,elapsed))===true||
            !!westFall&&motion.supportsStep(peer.worldDomain,b,b,0)===true)&&
            options.undergroundRuntime?.blocksStep?.(peer.guestPrincipal??'',peer.worldDomain,a,b)!==true&&
            (peer.worldDomain!=='town'||!icePuzzle||icePuzzle.permitsStep(peer.guestPrincipal??'',a,b))&&
            (peer.worldDomain!=='weiyang-hub'||!mountedGoalB?.nativeD09Expedition||mountedGoalB.nativeD09Expedition.permitsStep(peer.guestPrincipal??'',peer.worldRevision,a,b))&&
            (peer.worldDomain!=='weiyang-hub'||!mountedGoalB?.nativeD09Fleet||mountedGoalB.nativeD09Fleet.permitsStep(peer.guestPrincipal??'',peer.worldRevision,a,b));
        }catch{/* keep a presentation-only foot; never grant on exception */}
      }
      if(!supported){
        peer.recordAt=undefined;
        options.mountedZodiac?.observeOrbitContact(peer.id,undefined);
        if(plausible){
          peer.guestPresentation={anchor:certified,record,at:time,domain:peer.worldDomain,revision:peer.worldRevision};
          peer.version++;
          if(!pending&&!options.summitRoom)observeIceThrone(peer,time);
        }
        if(!pending||!plausible)send(peer,JSON.stringify({type:'world-domain-motion-status',domain:peer.worldDomain,revision:peer.worldRevision,seq:record.seq,certified:false,reason:plausible?'awaiting-ground-support':'presentation-budget'}));
        // Both natural mines require a sweep from the last certified foot;
        // their mounted policy cannot certify a segment longer than 3 m.
        // Past that bound a presentation-only walk cannot recover by walking
        // further. Restore presentation to the still-supported safe anchor,
        // but keep the pending flag and recordAt undefined until a fresh
        // client pose passes the original motion and interaction gates.
        if(plausible&&a&&b&&(peer.worldDomain==='underground/mine'||peer.worldDomain==='underground/mine-2')&&
          Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)>3&&
          (peer.guestCorrectionAt===undefined||time-peer.guestCorrectionAt>=250)){
          let safe=false;
          try{safe=options.mountedGuestMotion.supportsStep(peer.worldDomain,a,a,0)===true;}catch{/* never correct to unsupported ground */}
          if(safe){
            peer.guestCorrectionAt=time;
            peer.guestPresentation={anchor:certified,record:certified,at:time,domain:peer.worldDomain,revision:peer.worldRevision};
            send(peer,JSON.stringify({type:'world-domain-motion-correction',domain:peer.worldDomain,revision:peer.worldRevision,reason:'mine-authority-anchor-recovery',foot:a}));
          }
        }
        return;
      }
      peer.guestPresentation=undefined;
      peer.guestAir=undefined;
      peer.guestMotionCarry=undefined;
      peer.guestMotionAt=time;
    }else if(options.mountedGuestMotion){
      const previous=peer.record;
      const from=domain&&previous&&presenceLocalFootToWorld(domain,{east:previous.east/100,north:previous.north/100,height:previous.height/100});
      const to=domain&&presenceLocalFootToWorld(domain,{east:record.east/100,north:record.north/100,height:record.height/100});
      const elapsed=Math.max(0,Math.min(.6,(time-(peer.guestMotionAt??time))/1000));
      // A short network bunching interval is not the player's simulation
      // interval. Carry only unused server-earned distance from the last
      // accepted moving ground sample, never from idle or another domain.
      // Preserve the original maximum per packet, geometry and air rules.
      const oldCarry=peer.guestMotionCarry;
      const groundedOutdoor=!peer.guestAir&&['town','mountain','west','summit'].includes(peer.worldDomain);
      const carry=groundedOutdoor&&oldCarry&&oldCarry.record===previous&&oldCarry.at===peer.guestMotionAt&&
        oldCarry.domain===peer.worldDomain&&oldCarry.revision===peer.worldRevision?oldCarry.metres:0;
      const budget=Math.min(9,15*elapsed+carry);
      const distance=from&&to?Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height):Infinity;
      let supported=false;
      let rejection=from&&to&&previous?'distance-budget':'invalid-foot';
      let groundRejection: string|undefined;
      let airAnchor=from;
      const airAge=peer.guestAir?time-peer.guestAir.startedAt:undefined;
      const elapsedRawMs=time-(peer.guestMotionAt??time);
      if(from&&to&&previous&&distance<=budget+.06){
        try{
          const a={...from,yaw:previous.yaw*Math.PI*2/65536},b={...to,yaw:record.yaw*Math.PI*2/65536};
          const motion=options.mountedGuestMotion,air=peer.guestAir;
          const shadow=air&&domain?presenceLocalFootToWorld(domain,{east:air.ground.east/100,north:air.ground.north/100,height:air.ground.height/100}):undefined;
          const base=shadow?{...shadow,yaw:a.yaw}:a;
          airAnchor=base;
          const iceDoorClear=peer.worldDomain!=='town'||!icePuzzle||icePuzzle.permitsStep(peer.guestPrincipal??'',base,b);
          const groundSupported=motion.supportsStep(peer.worldDomain,base,b,elapsed)===true&&iceDoorClear;
          supported=groundSupported&&options.undergroundRuntime?.blocksStep?.(peer.guestPrincipal??'',peer.worldDomain,base,b)!==true&&
            (peer.worldDomain!=='weiyang-hub'||!mountedGoalB?.nativeD09Expedition||mountedGoalB.nativeD09Expedition.permitsStep(peer.guestPrincipal??'',peer.worldRevision,base,b))&&
            (peer.worldDomain!=='weiyang-hub'||!mountedGoalB?.nativeD09Fleet||mountedGoalB.nativeD09Fleet.permitsStep(peer.guestPrincipal??'',peer.worldRevision,base,b));
          rejection=groundRejection=groundSupported?'underground-block':'ground-support';
          if(supported)peer.guestAir=undefined;
          else if(iceDoorClear&&!(peer.worldDomain==='weiyang-hub'&&mountedGoalB?.nativeD09Fleet)&&motion.supportsAirStep&&distance<=15*elapsed+.06){
            // Idle heartbeat time before the first observed airborne sample
            // is a movement budget, not time spent in the air.
            const startedAt=air?.startedAt??time,firstElapsed=air?.firstElapsed??elapsed;
            const rise=b.height-base.height;
            if(!(rise>.10&&rise<=1.36))rejection='air-height';
            else if(time-startedAt>1050)rejection='air-expired';
            else if(Math.abs(b.height-a.height)>9*elapsed+.08)rejection='air-vertical-speed';
            else if(Math.hypot(b.east-base.east,b.north-base.north)>15*((time-startedAt)/1000+firstElapsed)+.08)rejection='air-horizontal-budget';
            else if(!motion.supportsAirStep(peer.worldDomain,a,b,base))rejection='air-sweep';
            else{
              peer.guestAir=air??{startedAt,firstElapsed,ground:{...previous}};
              supported=true;
            }
          }
        }catch{rejection='motion-policy-exception';}
      }
      if(!supported){
        peer.guestMotionCarry=undefined;
        peer.recordAt=undefined;
        options.mountedZodiac?.observeOrbitContact(peer.id,undefined);
        if(from&&previous&&(peer.guestCorrectionAt===undefined||time-peer.guestCorrectionAt>=250)){
          peer.guestCorrectionAt=time;
          const safe=peer.guestAir?.ground??previous;
          const safeFoot=domain&&presenceLocalFootToWorld(domain,{east:safe.east/100,north:safe.north/100,height:safe.height/100});
          if(safeFoot){
            if(peer.guestAir){peer.record={...safe};peer.guestAir=undefined;peer.guestMotionAt=time;peer.version++;syncWorldResumeTicket(peer);}
            // Isolated QA only: expose the exact server decision to the same
            // guest so the browser can pair a correction with its sent seq.
            const diagnostic=process.env.PRESENCE_MOTION_TRACE==='1'?{
              rejection,groundRejection,seq:record.seq,previousSeq:previous.seq,
              elapsedRawMs,elapsed,carry,budget,distance,airAge,airAnchor,from,candidate:to,pose:peer.pose,
            }:undefined;
            send(peer,JSON.stringify({type:'world-domain-motion-correction',domain:peer.worldDomain,revision:peer.worldRevision,foot:{...safeFoot,yaw:safe.yaw*Math.PI*2/65536},...(diagnostic?{diagnostic}:{})}));
          }
        }
        return;
      }
      peer.guestMotionCarry=groundedOutdoor&&!peer.guestAir&&distance>.06
        ?{record,at:time,domain:peer.worldDomain,revision:peer.worldRevision,metres:Math.min(1.5,Math.max(0,budget-distance))}
        :undefined;
      peer.guestMotionAt=time;
    }
    const priorSkyFoot=peer.record;
    peer.record = record;
    peer.recordAt=time;
    if(scopedStep===true&&scopedNative&&scopedSetup&&peer.guestPrincipal&&priorSkyFoot&&domain){
      const before=presenceLocalFootToWorld(domain,{east:priorSkyFoot.east/100,north:priorSkyFoot.north/100,height:priorSkyFoot.height/100});
      const after=peer.guestCheckpoint?.foot,old=scopedSetup.source.oldSafeFoot;
      const gap=(p:CScopedFoot)=>Math.hypot(p.east-old.east,p.north-old.north,p.height-old.height);
      if(before&&after&&gap(after)<.035&&gap(after)<gap(before))scopedNative.releaseAtSource(peer.guestPrincipal,wallNow());
    }
    if(priorD07){const next=d07Contact(peer);if(next)try{mountedGoalB?.nativeD07?.observeAccepted(priorD07,next);mountedGoalB?.nativeD07Service?.observeAccepted(priorD07,next);}catch{/* no crossing receipt on failure */}}
    const walkLedger=options.anonymousGuest,walkId=peer.guestPrincipal,wc=peer.guestCheckpoint;
    if(peer.worldDomain==='sky'&&domain&&options.mountedGuestMotion&&options.skyDreamVisit&&walkLedger&&walkId&&wc?.domain==='sky'&&wc.revision===peer.worldRevision&&dreamActive(peer)&&
      priorSkyFoot&&(record.east!==priorSkyFoot.east||record.north!==priorSkyFoot.north)&&!wc.ride&&!wc.tourRail&&!peer.guestAir&&!pendingPresentation(peer)&&!spaceBlocks(peer)&&!flightBlocks(peer)&&!goalBBlocked(peer)){
      try{if(walkLedger.skyWalkFor(peer,walkId)!==7){const w=presenceLocalFootToWorld(domain,{east:record.east/100,north:record.north/100,height:record.height/100});
        if(w){const foot={...w,yaw:record.yaw*Math.PI*2/65536},bit=options.skyDreamVisit(walkId,peer,foot);
         if(bit&&walkLedger.commitSkyWalk(peer,walkId,wc,foot,bit))peer.guestCheckpoint={...wc,foot};}}}catch{/* leave visit unearned */}
    }
    if(options.craterWorkshop&&options.mountedGuestMotion&&peer.worldDomain==='west'&&domain&&!peer.guestAir&&!pendingPresentation(peer)){
      const foot=presenceLocalFootToWorld(domain,{east:record.east/100,north:record.north/100,height:record.height/100});
      if(foot)craterAnchors.set(peer,{record,revision:peer.worldRevision,at:wallNow(),foot,sequence:record.seq,yaw:record.yaw*Math.PI*2/65536});
    }
    checkpointGuestWalk(peer);
    syncWorldResumeTicket(peer);
    peer.version++;
    // Timed orbit is a continuous physical activity, not an AOI rendering
    // update. Reuse this exact accepted record at the original input cadence,
    // even when a crowded room's complete roster snapshot runs at 2.5Hz.
    if(options.mountedZodiac?.hasActiveOrbit(peer.id))try{
      options.mountedZodiac.observeOrbitContact(peer.id,zodiacContact(peer));
    }catch{options.mountedZodiac.observeOrbitContact(peer.id,undefined);}
    // Once the sole unified service has accepted a domain transition, echo its
    // normalized v1 pose to this peer only. This lets existing scene hosts read
    // the server's current Presence record without changing the 12-byte frame;
    // it is not a claim that Presence simulates collision or walking physics.
    if (options.worldDomainEndpoints?.length && (peer.worldRevision > 0||options.anonymousGuest) && domain) {
      const foot = presenceLocalFootToWorld(domain, { east: record.east / 100, north: record.north / 100, height: record.height / 100 });
      if (foot&&!peer.guestAir){
        const compact=peer.candidateMotion?writeCandidateFoot(record,peer.worldRevision,peer.version):undefined;
        if(compact){if(send(peer,compact))candidateFootFrames++;}
        else send(peer,JSON.stringify({type:'world-domain-foot',domain:peer.worldDomain,revision:peer.worldRevision,version:peer.version,foot:{...foot,yaw:record.yaw*Math.PI*2/65536}}));
      }
    }
    if(!options.summitRoom)observeIceThrone(peer, time);
  }

  /** A fast lane changes poses of already visible near WS actors only.
   * Full AOI membership and all reliable actions still use original frames.
   * Backpressure skips an unsent sample, never advances its published version. */
  function sendNearSnapshots(limit:number){
    const byId=new Map<number,{peer:Peer;record:PresenceRecord}>();
    for(const p of peers.values())if(p.name){const record=displayedRecord(p);if(record)byId.set(p.id,{peer:p,record});}
    // A synchronous publication pass has one immutable displayed foot per
    // live peer. Reuse it across all observers, never across ticks/actions.
    for(const {peer:p,record:state} of byId.values()){
      if(!p.candidateMotion||p.transport!=='ws'||!p.visible.length||!p.socket||p.socket.bufferedAmount>backlogLimit/2)continue;
      const scale=worldDomains.get(p.worldDomain)?.scale;
      const eastScale=options.summitRoom?horizontalWireScale:scale?.east??1;
      const northScale=options.summitRoom?horizontalWireScale:scale?.north??1;
      const heightScale=options.summitRoom?verticalWireScale:scale?.height??1;
      const previous=nearVersions.get(p);if(!previous)continue;
      const old=nearInterest.get(p),current=old?.domain===p.worldDomain&&old.revision===p.worldRevision?old:undefined,retained=current?.ids;
      const nearby:{id:number;peer:Peer;record:PresenceRecord;rank:number}[]=[];
      for(const member of p.visible){
        const other=byId.get(member.id);if(!other||other.peer.worldDomain!==p.worldDomain)continue;
        const {peer:q,record:r}=other;
        if(previous.get(q.id)===q.version)continue;
        const distance=((state.east-r.east)*eastScale/100)**2+((state.north-r.north)*northScale/100)**2;
        if(distance>candidateNearRadius**2||Math.abs(state.height-r.height)*heightScale>1000)continue;
        nearby.push({id:q.id,peer:q,record:r,rank:Math.sqrt(distance)-(retained?.has(q.id)?.75:0)});
      }
      // Clean near records consume no bandwidth slot. A successful ordered
      // write advances the rotation cursor; skipped/backpressured sends don't.
      // The ceiling is this peer's negotiated capability, not the wire maximum.
      const plan=planNearMotion(nearby,current?.cursor,Math.min(p.candidateNearLimit??candidateNearLimitV1,limit));
      const changed=plan.selected;
      if(!changed.length)continue;
      if(send(p,writeCandidateNear(changed.map(q=>q.record)))){
        nearInterest.set(p,{domain:p.worldDomain,revision:p.worldRevision,ids:new Set(changed.slice(0,2).map(q=>q.id)),cursor:plan.nextCursor});
        candidateNearFrames++;candidateNearRecords+=changed.length;
        for(const q of changed)previous.set(q.id,q.peer.version);
      }
    }
  }
  function sendSnapshots() {
    try{
      const runtime=options.undergroundRuntime;
      if(runtime?.observe){
        const contacts:UndergroundContext[]=[],connected=new Set<string>();
        for(const p of peers.values()){
          if(p.name&&p.guestPrincipal&&options.anonymousGuest?.principal(p.guestPrincipal,p)===p.guestPrincipal)connected.add(p.guestPrincipal);
          const c=authenticatedContact(p);if(c)contacts.push(c);
        }
        runtime.observe(contacts,connected);
      }
      runtime?.tick?.();
    }catch{/* storage failure: retry without granting */}
    try{
      if(options.mountedZodiac){
        const connected=new Set<number>(),contacts:NonNullable<ReturnType<typeof zodiacContact>>[]=[];
        for(const p of peers.values()){
          if(p.name&&p.guestPrincipal&&options.anonymousGuest?.principal(p.guestPrincipal,p)===p.guestPrincipal)connected.add(p.id);
          const c=zodiacContact(p);if(c)contacts.push(c);
        }
        options.mountedZodiac.observe(contacts,connected);
      }
    }catch{/* storage failure */}
    for(const peer of peers.values())if(peer.name){if(refreshMountedRide(peer))publishCableRuntime(peer);publishCableDockHint(peer);publishCableStationScene(peer);try{publishCraterDisplay(peer);}catch{/* display never grants */}refreshUnderground(peer);void publishFlight(peer);try{publishZodiac(peer);}catch{/* storage failure */}}
    const grid = new Map<string, Peer[]>();
    const cellStride = Math.ceil(eastLimit / wireCell) + 1;
    const displayed=new Map<Peer,PresenceRecord>();
    const cellKey=(domain:string,east:number,north:number)=>domain+':'+(east+north*cellStride);
    for (const peer of peers.values()) {
      const state = displayedRecord(peer);
      if (!state) continue;
      displayed.set(peer,state);
      const key = cellKey(peer.worldDomain,Math.floor(state.east / wireCell),Math.floor(state.north / wireCell));
      const bucket = grid.get(key);
      if (bucket) bucket.push(peer);
      else grid.set(key, [peer]);
    }

    const radius = tier.radius * 100 / horizontalWireScale;
    const radiusSquared = radius * radius;
    for (const [peer,state] of displayed) {
      const prior=peer.candidateMotion?new Set(peer.visible.map(v=>v.id)):undefined;
      const nearby: { peer: Peer; rank: number }[] = [];
      const minX = Math.floor(Math.max(0, state.east - radius) / wireCell);
      const maxX = Math.floor(Math.min(eastLimit, state.east + radius) / wireCell);
      const minN = Math.floor(Math.max(0, state.north - radius) / wireCell);
      const maxN = Math.floor(Math.min(northLimit, state.north + radius) / wireCell);
      for (let north = minN; north <= maxN; north++) {
        for (let east = minX; east <= maxX; east++) {
          for (const other of grid.get(cellKey(peer.worldDomain,east,north)) ?? []) {
            if (other === peer || other.worldDomain !== peer.worldDomain) continue;
            const position = displayed.get(other)!;
            const distance = (position.east - state.east) ** 2 + (position.north - state.north) ** 2;
            if (distance <= radiusSquared) nearby.push({ peer: other, rank:prior?Math.sqrt(distance)-(prior.has(other.id)?150/horizontalWireScale:0):distance });
          }
        }
      }
      // Retain near-equivalent AOI members under dense sub-metre movement.
      // Never retain a peer outside the actual domain/radius. Legacy clients
      // keep their original strict nearest ordering.
      nearby.sort((a,b)=>a.rank-b.rank||a.peer.id-b.peer.id);
      const visible: { id: number; record?: PresenceRecord; version: number; pose: number }[] =
        nearby.slice(0, eventVisibleLimits[tierIndex]).map(({peer:p})=>({id:p.id,record:displayed.get(p),version:p.version,pose:p.pose}));
      if (peer.worldDomain === defaultWorldDomain && mascot && horizontalDistanceSquared(state, mascot.record) <= radiusSquared &&
          Math.abs(state.height - mascot.record.height) <= 1000) {
        if (visible.length === eventVisibleLimits[tierIndex]) visible.pop();
        visible.push(mascot);
      }
      visible.sort((a, b) => a.id - b.id);
      // The negotiated ordered WS delta has already published these exact
      // record versions. Suppress a redundant full frame only when the
      // complete membership is unchanged AND all versions were sent.
      // A membership change, unsent/backpressured record, legacy WS or POLL
      // retains the original full-snapshot replacement semantics.
      const published=peer.candidateMotion?nearVersions.get(peer):undefined;
      if (visible.length === peer.visible.length &&
          visible.every((other, i) => other.id === peer.visible[i].id &&
            (other.version === peer.visible[i].version || published?.get(other.id)===other.version))) continue;
      if (send(peer, writeSnapshot(visible.map(other => other.record!)))) {
        // The returning peer may have cached another pose before it moved beyond interest.
        for (const other of visible) if (other.id !== MASCOT_ACTOR_ID && !peer.visible.some(previous => previous.id === other.id)) {
          send(peer, poseMessage(other));
        }
        peer.visible = visible.map(other => ({ id: other.id, version: other.version }));
        if(peer.candidateMotion)nearVersions.set(peer,new Map(peer.visible.map(v=>[v.id,v.version])));
      }
    }
  }

  http.on('upgrade', async (req, socket, head) => {
    const routeDomain = worldDomainEndpoints.get(requestPath(req.url) ?? '');
    if (!routeDomain) { connLog('ws', '-', 'attempt', 'path'); refuse(socket, '404 Not Found'); return; }
    if (routeDomain !== defaultWorldDomain) {
      let authorized = false;
      try { authorized = await options.authorizeInitialWorldDomain?.(routeDomain, 'ws', req) ?? false; }
      catch { authorized = false; }
      if (!authorized) { connLog('ws', '-', 'attempt', 'domain-locked'); refuse(socket, '403 Forbidden'); return; }
      if (socket.destroyed) return;
    }
    const origin = req.headers.origin;
    if (origin) {
      try {
        const source = new URL(origin);
        if ((source.protocol !== 'https:' && source.protocol !== 'http:') || source.host !== req.headers.host) {
          connLog('ws', '-', 'attempt', 'origin');
          refuse(socket, '403 Forbidden');
          return;
        }
      } catch { connLog('ws', '-', 'attempt', 'origin'); refuse(socket, '403 Forbidden'); return; }
    }
    if (closing || peers.size >= MAX_SESSIONS) { connLog('ws', '-', 'attempt', 'full'); refuse(socket, '503 Service Unavailable'); return; }
    connLog('ws', '-', 'attempt', 'accepted');
    wss.handleUpgrade(req, socket, head, ws => {
      const peer = createPeer('ws', ws, routeDomain,req);
      connLog('ws', peer.id, 'session', 'ok');
      peer.joinTimer = setTimeout(() => { connLog('ws', peer.id, 'join', 'timeout'); ws.close(1008); }, 5000);
      ws.on('error', () => { peer.dropReason ??= 'socket-error'; remove(peer); ws.terminate(); });
      ws.on('close', () => remove(peer));
      ws.on('pong', () => { peer.alive = true; });
      ws.on('message', (data, binary) => {
        if (!peers.has(peer.id)) return;
        const bytes = bytesOf(data);
        if (!binary) receiveText(peer, bytes);
        else if(options.summitRoom){if(bytes.byteLength===RECORD_BYTES)receiveState(peer,bytes);}
        else if (bytes.byteLength === RECORD_BYTES || bytes[0] !== SNOWBALL_EVENT_PREFIX) receiveState(peer, bytes);
        else if (bytes[1] === SNOWFIGHT_PLACE || bytes[1] === SNOWFIGHT_WALL_HIT ||
          bytes[1] === SNOWFIGHT_SLED_SMASH) receiveSnowfight(peer, bytes);
        else receiveSnowball(peer, bytes);
      });
    });
  });

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
      http.off('error', reject);
      resolve();
    });
  });
  const stopFollowingCable = cableLine.subscribe(frame => {for(const peer of peers.values())if(peer.name)send(peer,cableLineWire(frame,peer));});
  const stopFollowingNight = options.townNightFeed?.subscribe(frame => broadcast(frame));
  const stopFollowingWater = options.undergroundWaterFeed?.subscribe(frame => broadcast(frame));
  const stopFollowingWeather = options.townOutdoorWeatherFeed?.subscribe(frame => broadcast(frame));
  const tick = setInterval(() => {
    const time = now();
    sweepWorldResumeTickets(time);
    tickFlights(time);tickGoalB(time);tickSpaceMissions(time);
    if(options.originalTourRail){publishTourClock(time);for(const p of peers.values()){try{if(trainLocked(p))tourPort(p,true)?.tick();tourDock(p,time);}catch{/* isolate a failed rail clock or mounted geometry read */}}}
    // 轮询会话回收：超时未轮询的对等端视为离线（WS 侧由心跳负责）。
    for (const peer of [...peers.values()]) {
      if (peer.transport === 'poll' && time - peer.lastPollAt > POLL_SESSION_TIMEOUT_MS) {
        peer.dropReason ??= 'poll-timeout';
        remove(peer);
      }
    }
    updateFireworks(time);
    iceThrone.tick(time);
    const epoch = wallNow();
    updateTownNight();
    updateUndergroundWater();
    try{iceMaterials?.inventory.tickIceWindow(epoch);publishNearbyIceRites(time);tickIcePuzzle(time);}catch{/* keep last durable state */}
    updateTownWeather();
    updateCeremony(epoch);
    updateBell(epoch);
    if (photo) updatePhoto(epoch);
    if (mascot && time >= mascotUntil) releaseMascot();
    const pressure = egress.sample(time, online);
    egressBytesPerSecond = pressure.bytesPerSecond;
    let nextTier = 0;
    for (let i = 1; i < tiers.length; i++) if (online >= tiers[i].minOnline) nextTier = i;
    if (pressure.forced) nextTier = Math.max(nextTier, 2);
    if (tierIndex !== nextTier) {
      tierIndex = nextTier;
      broadcast(JSON.stringify({ type: 'tier', tier: tierIndex, egressBytesPerSecond }));
    }
    tier = tiers[tierIndex] ?? fallbackLoadTier;
    if(!online)return;
    const fullDue=time-lastTick>=1000/tier.hz;
    if(fullDue){
      lastTick+=1000/tier.hz;
      if(time-lastTick>=1000/tier.hz)lastTick=time;
      sendSnapshots();
      lastNearTick=time;
    }else if(options.candidateMotion&&tier.hz<10){
      const near=nearMotionBudget(pressure.bytesPerSecond,pressure.forced,online);
      if(time-lastNearTick>=near.intervalMs){
        lastNearTick+=near.intervalMs;
        if(time-lastNearTick>=near.intervalMs)lastNearTick=time;
        sendNearSnapshots(near.limit);
      }
    }
  }, 10);
  const heartbeat = setInterval(() => {
    for (const peer of peers.values()) {
      const socket = peer.socket;
      if (!socket) continue;
      if (!peer.alive) { peer.dropReason ??= 'heartbeat-timeout'; socket.terminate(); continue; }
      if (socket.readyState === WebSocket.OPEN) {
        peer.alive = false;
        socket.ping();
        egress.record(now(), 0);
      }
    }
  }, 20_000);

  return {
    address: () => http.address() as AddressInfo,
    stats: () => ({ online, tier: tierIndex, egressBytesPerSecond, candidateFootFrames,candidateNearFrames,candidateNearRecords }),
    townNightFeed: ownedNightFeed,
    undergroundWaterFeed: ownedWaterFeed,
    townOutdoorWeatherFeed: ownedWeatherFeed,
    close() {
      if (stop) return stop;
      closing = true;
      clearInterval(tick);
      clearInterval(heartbeat);
      stopFollowingCable();
      stopFollowingNight?.();
      stopFollowingWater?.();
      stopFollowingWeather?.();
      nightListeners.clear();
      weatherListeners.clear();
      for (const peer of peers.values()) {
        peer.dropReason ??= 'server-shutdown';
        cableLine.releaseActor(peer);
        clearTimeout(peer.joinTimer);
        remove(peer);
        peer.socket?.terminate();
      }
      cableRideStore.clearAll();
      cableRideQueues.clear();
      wss.close();
      stop = new Promise<void>((resolve, reject) => http.close(error => error ? reject(error) : resolve()))
        .then(() => summitPassport?.flush()).then(()=>options.summitPassportGuest?.authority.flush()).finally(()=>options.anonymousGuest?.close());
      return stop;
    },
  };
}
