import {readD19LandingReadyIntent,D19_LANDING_READY_PINS} from '../../../shared/world-v4/space/d19-landing-wire';
import {readD19ThresholdReadyIntent} from '../../../shared/world-v4/space/d19-threshold-wire';
import {createNativeWeiyangMotionEnvelope} from './native-weiyang-motion';
import {createCraterDisplayReader} from '../../../shared/crater-workshop-display-wire';
import {originalTourTransport} from './original-tour-transport';
import {createCraterWorkshopBridge,isCraterWorkshopEvent,type CraterWorkshopAction} from './crater-workshop-bridge';
import {readMineGate,type MineGateStage} from '../../../shared/original-crystal-winch';
import {readOriginalCreatures,readMineSnowState,type MineSnowState,type OriginalSnakeId,type SnakeView} from '../world/original-r30-snake';
/**
 * J-A01: FORMAL town Presence client for the 4.0 PlayCanvas candidate host.
 *
 * This is a PC adaptation of the REAL town protocol
 * (tools/voxel-tavern/town-blockout/town-presence.ts) WITHOUT the Three
 * renderer: it reuses the same pure wire modules —
 *   - persistent-guest-handshake (same-origin HttpOnly guest cookie),
 *   - town-presence-motion (12-byte PresenceRecord + 1+12N snapshot codec),
 *   - town-presence-poll (S3 HTTPS polling fallback, same session),
 *   - world-domain-transfer-client (server-owned domain transfer),
 * and the same server semantics (src/presence/server.ts):
 *   - WS join {type:'join',name[,resumeToken]} -> self join with
 *     persistentGuest / worldDomain / worldRevision / clientLedGuestMotion,
 *   - 12B pose upload at 10 Hz (WS) or 2 Hz (POLL), dedupe + moving edge,
 *   - snapshots decoded into roster-filtered actors with the original
 *     interpolation/extrapolation and out-of-order sequence rejection,
 *   - world-domain-motion-correction IGNORED under the negotiated
 *     client-led ordinary movement policy (except protected mine recovery),
 *   - cross-domain transfers only ever applied from a server 'accepted'
 *     result — the host decides the actual scene switch.
 *
 * Hard boundaries (第三轮联合总装令 J-A01):
 *   - no second server, no protocol fork, no invented authority frames;
 *   - ordinary movement is CLIENT-LED: this client publishes the local pose
 *     and never re-projects the local player from snapshots;
 *   - no automatic pointer lock and no desktop takeover here (input safety
 *     stays in InputBridge);
 *   - G1 scope: the candidate host lives in the default 'town' domain
 *     (identity wire mapping); domain mappers for other rooms are the host's
 *     job when those rooms actually mount.
 */
import { createPersistentGuestHandshake } from '../../../../tools/voxel-tavern/town-blockout/persistent-guest-handshake';
import {
  POLL_JOIN_URL, POLL_LEAVE_URL, POLL_URL, base64ToArrayBuffer, buildPollBody, parsePollMessages,
  pollIntervalMs, pollSampleIntervalSeconds, fastInteriorPollMotion, pushPollEvent, requeuePollEvents, retryablePollEvents,
} from '../../../../tools/voxel-tavern/town-blockout/town-presence-poll';
import {
  presenceRecordBytes, presenceMaxVisible, pushPresenceSample, samplePresencePose,
  visitPresenceSnapshot, writePresencePose, type PresencePose, type PresenceSample,
} from '../../../../tools/voxel-tavern/town-blockout/town-presence-motion';
import {
  createWorldDomainTransferClient, type WorldDomainTransferReply,
} from '../../../../tools/voxel-tavern/town-blockout/world-domain-transfer-client';
import { MASCOT_ACTOR_ID } from '../../../../src/presence/protocol';
import {palaceScope,readIcePuzzleState,readIcePuzzleAction,sameIcePuzzleAction,type IcePuzzleState,type IcePuzzleAction} from '../../../shared/ice-palace-puzzle';
import {createIcePalaceRiteBridge} from './ice-palace-rite-bridge';
import {atIcePalaceRite,type IcePalaceRite} from '../../../shared/ice-palace-rites';
import {readD09FleetPacket,readD09FleetIntent,type D09FleetPacket} from '../../../shared/world-v4/space/d09-fleet-wire';
import {readD09ExpeditionPacket,readD09ExpeditionIntent,type D09ExpeditionPacket} from '../../../shared/world-v4/space/d09-expedition-wire';
import {readD07ServicePacket,readD07ServiceIntent,serviceLeafIds,type D07ServicePacket} from '../../../shared/world-v4/space/d07-service-wire';
import {d07NarrowMotionAt} from '../../../shared/world-v4/space/d07-approach-support';
import {readD07JointIntent,readD07JointPacket,type D07JointPacket} from '../../../shared/world-v4/space/d07-joint-wire';
import {deferOriginalPumpPress,takeOriginalPumpPress,type DeferredPumpPress} from './original-pump-wire';
import {deferOriginalDeepPress,takeOriginalDeepPress,type DeferredDeepPress} from './original-deep-press';
import {candidateMotionCapability,candidateFootPrefix,readCandidateFoot,decodeCandidateNear,candidateNearMask} from '../../../presence/candidate-motion-wire';
import {isCableDockOffer,type CableDockOffer,isCableStationScene,type CableStationScene} from '../../../shared/cable-ride';
import { createCableTransportBridge } from './cable-transport-bridge';
import {createTownEnvironmentBridge} from './town-environment-bridge';
import {createZodiacActivityBridge,type ZodiacIntent} from './zodiac-activity-bridge';
import {createOriginalSnowWallBridge} from './original-snow-wall-bridge';
import {SNOWBALL_EVENT_PREFIX} from '../../../presence/snowball-events';
import {readX01SeatFrame,type X01SeatFrame} from '../../../shared/world-v4/space/x01-seat-wire';
import {createSpaceMissionBridge,isSpaceMissionAction,type SpaceMissionPresentation} from './space-mission-bridge';
import {createSkyDreamBridge} from './sky-dream-bridge';
import type {SpaceMissionPilot} from '../../../presence/mounted-space-mission';
import { createUndergroundMotionBridge } from './underground-motion-bridge';
import {originalWaterlineSite,sameOriginalOreIntent,type OriginalOreIntent} from '../world/original-workface-ore';
import { sameUndergroundDeparture,type UndergroundDepartureOffer } from '../../../shared/underground-protected-wire';
import { sameWinchOffer,type WinchOffer } from './underground-winch-wire';
import type { CableRideAction,CableRideLine,CableRideCabin } from '../../../shared/cable-ride';
import { createLegacyTransportBridge, sameProtectedArrival, type LegacyTransportIntent, type ProtectedArrival } from './legacy-transport-bridge';
import { defaultPresenceWorldDomains, validatePresenceWorldDomains, worldFootToPresenceLocal, presenceLocalFootToWorld } from '../../../../src/presence/world-domain-registry';

export type PresenceStatus =
  | 'idle' | 'connecting' | 'connected' | 'polling' | 'reconnecting' | 'closed' | 'error';

/** Interpolated remote actor as consumed by the PC host each frame. */
export interface RemoteActor {
  id: number;
  name: string;
  east: number;
  north: number;
  height: number;
  yaw: number;
}

export interface SelfJoinInfo {
  id: number;
  name: string;
  clientLedGuestMotion: boolean;
  persistentGuest: boolean;
  worldDomain: string;
  worldRevision: number;
  worldResumeToken?: string;
  restoredWorldFoot?: PresencePose;
  spaceMissionConsoleAnchor?:Readonly<{east:number;north:number;height:number}>;
  epochMs?: number;
  fireworks: boolean;
  bell: boolean;
  snowfight: boolean;
  plazaPhoto: boolean;
}

export type ChatEvent = { id: number; name: string; scope: string; text: string };
export type RejectionEvent = { kind: string; reason: string };

export interface FormalPresenceOptions {
  /** Display name (server applies the same 24-char validation). */
  name: string | (() => string);
  /** Same-origin base for /presence* endpoints; default uses location. */
  origin?: string;
  /** WS factory injection for tests (default: browser WebSocket). */
  socketFactory?: (url: string) => WebSocketLike;
  /** fetch injection for tests (default: global fetch). */
  fetchImpl?: typeof fetch;
  /** clock injection for tests (default: performance.now). */
  now?: () => number;
  visibility?: () => DocumentVisibilityState;
  /** Domains present in this candidate's indexed world. Server authority still decides transfers. */
  knownDomains?: ReadonlySet<string>;
  candidateMotion?:boolean;
  /** Revalidate the latest local foot at the actual wire boundary. Undefined
   * means withhold this sample, including forced interaction publication. */
  certifyOutgoingFoot?(domain:string,foot:Readonly<PresencePose>):PresencePose|undefined;
  onStatus?(status: PresenceStatus, detail?: string): void;
  onSelfJoin?(info: SelfJoinInfo): void;
  /** Guest-mode server correction; client-led accepts only protected mine anchor recovery. */
  onMotionCorrection?(foot: PresencePose): void;
  onAnnounce?(text: string): void;
  onChat?(event: ChatEvent): void;
  onRejection?(event: RejectionEvent): void;
  /** Any formal frame not consumed by this client (snowfight/bell/weather/...). */
  onCableLineChanged?(line:1|2):void;
  onEvent?(message: Record<string, unknown>): void;
  /** A server-accepted world domain transfer (host owns the scene switch). */
  onWorldDomainTransferAccepted?(reply: Extract<WorldDomainTransferReply, { kind: 'accepted' }>): void;
  /** Roster changed (join/leave) so the host can re-sync remote visuals. */
  onRosterChange?(): void;
  /** Host scene/route admission. Absent means all new protected actions denied. */
  allowLegacyTransport?(action: LegacyTransportIntent | 'controls'): boolean;
  originalTourArtReady?:()=>boolean;
  observeOriginalTourClock?:(ms:number,receipt:number)=>void;
  allowCableRide?(action:CableRideAction,line:CableRideLine,cabin:CableRideCabin):boolean;
  /** True only for the exact staged target V/S lease owned by the host. */
  allowProtectedArrival?(arrival: ProtectedArrival): boolean;
  allowUndergroundDeparture?(offer:UndergroundDepartureOffer):boolean;
  allowFirstShaftWinch?(offer:WinchOffer):boolean;
  /** Host must verify the actual mounted activity and current grounded foot. */
  allowZodiacAction?(intent:ZodiacIntent):boolean;
  /** Device download policy only; never changes the server-owned mission. */
  spaceMissionResourcesAllowed?: boolean;
  /** Exact admitted PC ship/scene lease; absence denies mission controls. */
  allowSpaceMissionControl?(state:SpaceMissionPresentation):boolean;
}

export interface WebSocketLike {
  readyState: number;
  bufferedAmount: number;
  binaryType: string;
  send(data: ArrayBuffer | Uint8Array | string): void;
  close(code?: number, reason?: string): void;
  onmessage: ((event: { data: ArrayBuffer | string }) => void) | null;
  onclose: (() => void) | null;
  onerror: ((err?: unknown) => void) | null;
  onopen: (() => void) | null;
}

const OPEN = 1;
const sampleInterval = 0.1; // WS: 10 Hz, matching town-presence.ts.
const retryDelays = [1000, 2000, 5000, 10000, 30000] as const;
const maximumBufferedBytes = 1024;

const defaultDomain = 'town';
// Same canonical v1 domain table as the sole Node server. Expanded frames
// require explicit version negotiation; never silently widen/clamp v1.
const wireDomains = validatePresenceWorldDomains(defaultPresenceWorldDomains);
const validDomainId = (value: unknown): value is string => typeof value === 'string'
  && value.length <= 64 && /^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/.test(value);

export class FormalPresenceClient {
  private readonly getName: () => string;
  private readonly socketFactory: (url: string) => WebSocketLike;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly visibility: () => DocumentVisibilityState;
  private readonly knownDomains: ReadonlySet<string>;

  private readonly guestHandshake: ReturnType<typeof createPersistentGuestHandshake>;
  private readonly transfer: ReturnType<typeof createWorldDomainTransferClient>;
  private readonly legacyTransport: ReturnType<typeof createLegacyTransportBridge>;
  private readonly skyDream=createSkyDreamBridge();
  get skyDreamState(){return this.haveId&&this.domain==='sky'?this.skyDream.view():undefined;}
  get skyDreamDialogue(){return this.skyDreamState?.active?this.skyDream.conversation():undefined;}
  requestSkyDream(action:'begin'|'cancel'|'finish'){
    if(!this.haveId||this.domain!=='sky'||this.guestHandshake.mode()!=='persistent'||this.transfer.pending())return false;
    if(action==='cancel')return this.skyDream.cancel(m=>this.sendEvent(m));
    if(this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||!this.sendPose(0,true))return false;
    return this.skyDream[action](m=>this.sendEvent(m));
  }
  private station?:{value:CableStationScene;domain:string;revision:number;until:number};
  private stationSeq=-1;
  get cableStationScene(){const s=this.station;return s&&s.domain===this.domain&&s.revision===this.domainRevision&&s.until>=this.now()?s.value:undefined;}
  private dockHint?:{value:CableDockOffer;until:number};
  get cableDockOffer(){
    const h=this.dockHint;
    return h&&h.until>=this.now()&&h.value.domain===this.domain&&h.value.revision===this.domainRevision?h.value:undefined;
  }
  private readonly workshop:ReturnType<typeof createCraterWorkshopBridge>;
  private workshopSupported=false;
  private readonly craterDisplay:ReturnType<typeof createCraterDisplayReader>;
  private readonly tour:ReturnType<typeof originalTourTransport>;
  private tourSupported=false;
  private readonly cable: ReturnType<typeof createCableTransportBridge>;
  private protectedTransportDomains = new Set<string>();
  private undergroundMotionSupported=false;
  private readonly nativeWeiyangMotion=createNativeWeiyangMotionEnvelope();
  private scopedNativeOffer?:Readonly<{group:'river'|'city';principalId:string;generation:number;openVisualSha256:string}>;
  private scopedNativeSerial=0;
  get scopedNativeApertureOffer(){return this.haveId&&this.guestHandshake.mode()==='persistent'?this.scopedNativeOffer:undefined;}
  get scopedNativeApertureSerial(){return this.scopedNativeSerial;}
  reportScopedNativeApertureReady(group:'river'|'city',generation:number,openVisualSha256:string){
    const offer=this.scopedNativeApertureOffer;if(!offer||offer.group!==group||offer.generation!==generation||offer.openVisualSha256!==openVisualSha256)return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'scoped-native-aperture-ready',group,generation,openVisualSha256}));if(sent&&this.poll&&!this.poll.inFlight)void this.flushPoll(this.poll);return sent;
  }
  private nativeIcePuzzleSupported=false;
  private icePuzzleState?:{state:IcePuzzleState;version:number;receivedAt:number;revision:number};
  get icePuzzleView(){const v=this.icePuzzleState;return this.nativeIcePuzzleSupported&&this.haveId&&this.domain==='town'&&this.guestHandshake.mode()==='persistent'&&v?.revision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=2000?v.state:undefined;}
  requestIcePuzzle(raw:IcePuzzleAction){
    const s=this.icePuzzleView,a=readIcePuzzleAction(raw),channel=this.poll;
    if(!s?.offer||!a||!sameIcePuzzleAction(a,s.offer)||this.visibility()!=='visible'||!this.publishReady||this.legacyTransportLocked||this.transfer.pending()||channel&&(channel.inFlight||!channel.session)||!this.sendPose(0,true,true))return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'ice-palace-puzzle-action',domainRevision:this.domainRevision,expectedRevision:s.revision,intent:a}));
    if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  private readonly icePalaceRites=createIcePalaceRiteBridge(()=>this.now(),()=>crypto.randomUUID());
  get icePalaceRiteView(){return this.haveId&&this.domain==='town'&&this.guestHandshake.mode()==='persistent'&&!this.transfer.pending()&&!this.legacyTransportLocked?this.icePalaceRites.read():undefined;}
  requestIcePalaceRite(rite:IcePalaceRite){
    const channel=this.poll;
    if(!this.icePalaceRiteView||this.visibility()!=='visible'||!this.publishReady||!atIcePalaceRite(rite,this.local)||
       !this.icePalaceRites.canRequest(rite)||channel&&(channel.inFlight||!channel.session)||!this.sendPose(0,true,true))return false;
    const sent=this.icePalaceRites.request(rite,m=>this.sendEvent(m));if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  private nativeD07Supported=false;
  private nativeD09FleetSupported=false;
  private d09FleetJoinSerial=0;
  get nativeD09FleetJoinSerial(){return this.d09FleetJoinSerial;}
  private d09FleetView?:{packet:D09FleetPacket;version:number;receivedAt:number};
  private nativeD09ExpeditionSupported=false;
  private d09ExpeditionView?:{packet:D09ExpeditionPacket;version:number;receivedAt:number};
  private nativeD07ServiceSupported=false;
  private d07ServiceView?:{packet:D07ServicePacket;version:number;receivedAt:number};
  private d07View?:{packet:D07JointPacket;version:number;receivedAt:number};
  get nativeD09FleetCandidateSupported(){return this.nativeD07ServiceCandidateSupported&&this.nativeD09FleetSupported;}
  get d09Fleet(){const v=this.d09FleetView;return this.nativeD09FleetCandidateSupported&&this.domain==='weiyang-hub'&&v?.packet.domainRevision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=2000?v.packet:undefined;}
  requestD09Fleet(raw:unknown){
    const v=this.d09Fleet,a=readD09FleetIntent(raw),channel=this.poll;
    if(!v?.ready||!v.gate?.offer||!a||a.ship!==v.ship||a.epoch!==v.epoch||a.action!==v.gate.offer||a.expectedRevision!==v.gate.revision||
      this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session||!this.sendPose(0,true,channel?.inFlight===true&&!channel.pendingState))return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d09-fleet-action',domainRevision:this.domainRevision,intent:a}));
    if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  private d19ReadyKey:string|undefined;
  private d19ReadyAt=-Infinity;
  /** Only call after DomainLoader has verified the actual committed V root
   * and the distinct registered S surfaces. This is presentation readiness;
   * it never manufactures a source lease or authorizes a pilot. */
  reportD19ThresholdReady(mountedGeneration:number):boolean{
    const v=this.d09Fleet,channel=this.poll;
    if(this.options.spaceMissionResourcesAllowed===false||!v?.ready||v.ship!=='expedition'||!v.threshold||
      this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session)return false;
    const a=readD19ThresholdReadyIntent({ship:'expedition',epoch:v.epoch,mountedGeneration,...v.threshold});if(!a)return false;
    const key=[v.domainRevision,a.epoch,a.visualLease,a.supportLease,a.mountedGeneration].join(':');
    if(key===this.d19ReadyKey&&this.now()-this.d19ReadyAt<1000)return true;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d19-threshold-ready',domainRevision:this.domainRevision,intent:a}));
    if(sent){this.d19ReadyKey=key;this.d19ReadyAt=this.now();if(channel&&!channel.inFlight)void this.flushPoll(channel);}
    return sent;
  }
  private d19LandingReadyKey:string|undefined;
  private d19LandingReadyAt=-Infinity;
  reportD19LandingReady(mountedGeneration:number):boolean{
    const v=this.d09Fleet,channel=this.poll;
    if(this.options.spaceMissionResourcesAllowed===false||!v?.ready||v.ship!=='expedition'||!v.threshold||v.landing!==true||
      this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session)return false;
    const a=readD19LandingReadyIntent({ship:'expedition',epoch:v.epoch,mountedGeneration,...v.threshold,...D19_LANDING_READY_PINS});if(!a)return false;
    const key=[v.domainRevision,a.epoch,a.visualLease,a.supportLease,a.mountedGeneration].join(':');
    if(key===this.d19LandingReadyKey&&this.now()-this.d19LandingReadyAt<1000)return true;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d19-landing-ready',domainRevision:this.domainRevision,intent:a}));
    if(sent){this.d19LandingReadyKey=key;this.d19LandingReadyAt=this.now();if(channel&&!channel.inFlight)void this.flushPoll(channel);}
    return sent;
  }
  get nativeD09ExpeditionCandidateSupported(){return this.nativeD07ServiceCandidateSupported&&this.nativeD09ExpeditionSupported;}
  get d09Expedition(){const v=this.d09ExpeditionView;return this.nativeD09ExpeditionCandidateSupported&&this.domain==='weiyang-hub'&&v?.packet.domainRevision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=2000?v.packet:undefined;}
  requestD09Expedition(raw:unknown){
    const v=this.d09Expedition,a=readD09ExpeditionIntent(raw),channel=this.poll;
    if(!v?.offer||!a||a.action!==v.offer||a.expectedRevision!==v.revision||this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session||!this.sendPose(0,true,channel?.inFlight===true&&!channel.pendingState))return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d09-expedition-action',domainRevision:this.domainRevision,intent:a}));
    if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  get nativeD07ServiceCandidateSupported(){return this.nativeD07CandidateSupported&&this.nativeD07ServiceSupported;}
  nativeD07NarrowAt(p:{east:number;north:number;height:number}){
    return this.nativeD09FleetCandidateSupported&&p.height>=-6.24&&p.height<=-5.73&&p.east>=201.5&&p.east<=310.5&&p.north>=421.5&&p.north<=449.5||this.nativeD09ExpeditionCandidateSupported&&p.height>=-6.24&&p.height<=-5.73&&p.east>=255.5&&p.east<=276&&p.north>=421.5&&p.north<=449.5||d07NarrowMotionAt(p)||this.nativeD07ServiceCandidateSupported&&Math.abs(p.height+6)<=.05&&Math.abs(p.east-256)<=4.5&&p.north>=318.6&&p.north<=425.3;
  }
  clipNativeD07GroundStep(from:{east:number;north:number;height:number},to:{east:number;north:number}){
    if(!this.nativeD07CandidateSupported||this.domain!=='weiyang-hub'||!this.nativeD07NarrowAt(from)&&!this.nativeD07NarrowAt({...to,height:from.height}))return;
    return this.nativeWeiyangMotion.clip(this.domain,this.domainRevision,from,to);
  }
  private acceptNativeWeiyangFoot(domain:unknown,revision:unknown,version:unknown,foot:unknown){
    const p=foot as PresencePose|undefined,registration=wireDomains.get(this.domain);
    if(this.nativeD07CandidateSupported&&this.domain==='weiyang-hub'&&domain===this.domain&&revision===this.domainRevision&&
      this.haveId&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)&&p&&registration&&Number.isFinite(p.yaw)&&worldFootToPresenceLocal(registration,p)&&typeof version==='number')
      this.nativeWeiyangMotion.accept(this.domain,this.domainRevision,version,p);
  }
  get d07Service(){const v=this.d07ServiceView;return this.nativeD07ServiceCandidateSupported&&this.domain==='weiyang-hub'&&v?.packet.domainRevision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=2000?v.packet:undefined;}
  requestD07Service(raw:unknown){
    const v=this.d07Service,a=readD07ServiceIntent(raw),offer=v?.offer,channel=this.poll;
    if(!offer||!a||a.action!==offer.action||a.gate!==offer.gate||a.expectedRevision!==offer.expectedRevision||this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session||!this.sendPose(0,true,channel?.inFlight===true&&!channel.pendingState))return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d07-service-action',domainRevision:this.domainRevision,intent:a}));
    if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  get nativeD07MotionWaitForPoll(){return this.nativeD07CandidateSupported&&this.domain==='weiyang-hub'&&this.nativeD07NarrowAt(this.local)&&!!this.poll?.inFlight;}
  get nativeD07CandidateSupported(){return this.haveId&&this.nativeD07Supported&&this.guestHandshake.mode()==='persistent';}
  get d07Joint(){const v=this.d07View;return this.nativeD07CandidateSupported&&this.domain==='weiyang-hub'&&v?.packet.domainRevision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=2000?v.packet:undefined;}
  requestD07Joint(raw:unknown):boolean{
    const v=this.d07Joint,a=readD07JointIntent(raw),channel=this.poll;
    if(!v||!a||a.action!==v.offer||a.expectedRevision!==v.revision||this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session||!this.sendPose(0,true,channel?.inFlight===true&&!channel.pendingState))return false;
    const sent=this.sendEvent(JSON.stringify({type:'event',kind:'d07-joint-action',domainRevision:this.domainRevision,intent:a}));
    if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  private readonly undergroundMotion:ReturnType<typeof createUndergroundMotionBridge>;
  private readonly environment:ReturnType<typeof createTownEnvironmentBridge>;
  private readonly zodiac:ReturnType<typeof createZodiacActivityBridge>;
  private readonly spaceMission:ReturnType<typeof createSpaceMissionBridge>;
  private x01SeatView?:{frame:X01SeatFrame;version:number;receivedAt:number};
  private spaceMissionConsole?:Readonly<{east:number;north:number;height:number}>;
  get spaceMissionConsoleAnchor(){return this.spaceMissionConsole?{...this.spaceMissionConsole}:undefined;}

  // Authoritative cable-line repair frames. The server is the only writer;
  // this client mirrors the last frame per line for the repair HUD.
  private readonly cableLines = new Map<1 | 2, {
    line: 1 | 2; stage: string; version: number; openedAt: number | null; wokeAt: number | null;
    state: Record<string, unknown>;
  }>();
  private serverEpochMs: number | undefined;
  private joinedAtMonotonic: number | undefined;

  getCableLineState(line: 1 | 2) {
    const frame = this.cableLines.get(line);
    return frame ? { line: frame.line, stage: frame.stage, version: frame.version, openedAt: frame.openedAt,
      wokeAt: frame.wokeAt, ...frame.state } as Record<string, unknown> : undefined;
  }
  cableServerNow() {
    return this.serverEpochMs === undefined ? undefined
      : this.serverEpochMs + (this.now() - (this.joinedAtMonotonic ?? this.now()));
  }
  sendCableRepair(line: 1 | 2, event: Readonly<Record<string, unknown>>) {
    if(line===2&&(this.domain!=='summit'||event.kind==='wake'))return false;
    return this.sendPositionalCableEvent({type:'event',kind:'cable-repair',line,event});
  }
  sendSummitPassport(action:'status'|'cloud-stamp'|'summit-stamp'|'register-summit'|'claim-wing'){
    const domain=action==='cloud-stamp'?'mountain':'summit';
    return this.domain===domain&&this.guestHandshake.mode()==='persistent'&&!this.transfer.pending()&&!this.legacyTransportLocked&&
      this.sendPositionalCableEvent({type:'event',kind:'summit-passport',
        ...(action==='claim-wing'?{action:'status',claimWing:true}:{action})});
  }
  sendSummitCableRelease(){
    return this.domain==='summit'&&this.sendPositionalCableEvent({type:'event',kind:'cable-release-summit'});
  }
  private sendPositionalCableEvent(payload: Record<string, unknown>){
    if (!this.active || this.disposed || this.legacyTransportLocked || this.transfer.pending()) return false;
    // Standing still deduplicates pose traffic. Refresh the authoritative foot
    // before a positional repair, just as boarding and the winch do.
    if (!this.sendPose(0,true)) return false;
    return this.sendEvent(JSON.stringify(payload));
  }

  private status: PresenceStatus = 'idle';
  private socket: WebSocketLike | undefined;
  private socketJoined = false;
  private connectingGuest = false;
  private active = false;
  private disposed = false;

  private selfId: number | null = null;
  private joinedName: string | undefined;
  private haveId = false;
  private clientLed = false;
  private domain = defaultDomain;
  private domainRevision = 0;
  private worldResumeToken: string | undefined;
  private restoredFoot: PresencePose | undefined;

  private readonly local: PresencePose = { east: 0, north: 0, height: 0, yaw: 0 };
  private readonly outgoing = new DataView(new ArrayBuffer(presenceRecordBytes));
  // The durable initial checkpoint has sequence zero; the first real
  // walking sample must not alias that unconfirmed server record.
  private seq = 1;
  private remaining = 0;
  private lastPosition = -1;
  private lastHeightYaw = -1;
  private lastPoseSentAt = -Infinity;
  private moving = false;
  private parkedSample?: PresencePose;

  private readonly roster = new Map<number, string>();
  private readonly actorSamples = new Map<number, PresenceSample[]>();
  private readonly actorPose = new Map<number, PresencePose>();
  private readonly actors = new Map<number, RemoteActor>();
  private remoteStamp = 0;
  private snapshotEpoch = 0;
  private candidateMotion=false;

  private inRoom = false;
  private publishReady = true;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryAt: number | undefined;
  private retryIndex = 0;
  private wsTimeout: ReturnType<typeof setTimeout> | undefined;

  private poll: {
    session: string; timer: ReturnType<typeof setInterval> | undefined; inFlight: boolean;
    outEvents: (string | Uint8Array)[]; pendingState?: ArrayBuffer; lastFlushAt?:number; pendingPump?:DeferredPumpPress; pendingDeep?:DeferredDeepPress;
  } | undefined;
  private pollRetryTimer: ReturnType<typeof setTimeout> | undefined;
  private receivingFrom: 'ws' | 'poll' = 'ws';
  private readonly pollRttSamples: number[] = [];

  constructor(private readonly options: FormalPresenceOptions) {
    this.getName = typeof options.name === 'function' ? options.name : () => options.name as string;
    this.socketFactory = options.socketFactory ?? ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    // Bind the receiver: bare `fetch` invoked as a method throws
    // "Illegal invocation" in real browsers (works only in test doubles).
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
    this.now = options.now ?? (() => performance.now());
    this.craterDisplay=createCraterDisplayReader(this.now);
    this.workshop=createCraterWorkshopBridge({now:this.now,context:()=>({domain:this.domain,revision:this.domainRevision,pose:this.local,allowed:this.craterWorkshopAvailable}),
      id:()=>crypto.randomUUID(),send:m=>this.sendEvent(m),clearQueued:id=>{if(this.poll)this.poll.outEvents=this.poll.outEvents.filter(e=>{if(!isCraterWorkshopEvent(e))return true;return JSON.parse(e as string).requestId!==id;});},
      result:m=>this.options.onEvent?.(m)});
    this.environment=createTownEnvironmentBridge(this.now,message=>this.sendEvent(message));
    this.zodiac=createZodiacActivityBridge(this.now);
    this.spaceMission=createSpaceMissionBridge(this.now);
    this.visibility = options.visibility ?? (() => document.visibilityState);
    this.knownDomains = options.knownDomains ?? new Set([defaultDomain]);
    this.guestHandshake = createPersistentGuestHandshake(this.fetchImpl as typeof fetch);
    this.transfer = createWorldDomainTransferClient(message => this.sendEvent(message));
    this.legacyTransport = createLegacyTransportBridge(message => this.sendEvent(message), this.now);
    this.undergroundMotion=createUndergroundMotionBridge((d,f)=>{const registration=wireDomains.get(d);return !!registration&&!!worldFootToPresenceLocal(registration,f);},this.now);
    this.tour=originalTourTransport(()=>this.now(),foot=>{const d=wireDomains.get(this.domain);return this.domain==='town'&&!!d&&!!worldFootToPresenceLocal(d,foot);});
    this.cable=createCableTransportBridge(message=>this.sendEvent(message),()=>this.recoverAuthority(),foot=>{const d=wireDomains.get(this.domain);return !!d&&!!worldFootToPresenceLocal(d,foot);});
  }

  // ---------------------------------------------------------------- lifecycle

  private setStatus(status: PresenceStatus, detail?: string): void {
    this.status = status;
    this.options.onStatus?.(status, detail);
  }

  get currentStatus(): PresenceStatus { return this.status; }
  get transportKind(): 'ws' | 'poll' | 'off' {
    if (this.socketJoined) return 'ws';
    if (this.poll && this.haveId) return 'poll';
    return 'off';
  }
  /** Client-observed successful POLL request/response latency; WS RTT is not inferred. */
  get networkDiagnostics(): { transport: 'ws' | 'poll' | 'off'; pollRttMs: { samples: number; p50: number | null; p95: number | null; last: number | null } } {
    const sorted = [...this.pollRttSamples].sort((a, b) => a - b);
    const at = (p: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]! : null;
    return { transport: this.transportKind, pollRttMs: {
      samples: sorted.length, p50: at(0.5), p95: at(0.95), last: this.pollRttSamples.at(-1) ?? null,
    } };
  }
  get id(): number | null { return this.selfId; }
  get clientLedGuestMotion(): boolean { return this.clientLed; }
  get currentDomain(): string { return this.domain; }
  get domainRevisionValue(): number { return this.domainRevision; }
  get onlineCount(): number { return this.roster.size + (this.haveId ? 1 : 0); }
  get guestMode(): 'persistent' | 'legacy' | undefined { return this.guestHandshake.mode(); }
  get resumeToken(): string | undefined { return this.worldResumeToken; }
  get restoredWorldFoot(): PresencePose | undefined { return this.restoredFoot; }
  /** Re-read the durable server checkpoint after an ambiguous accepted result. */
  recoverAuthority(): void {
    if(!this.active||this.disposed)return;
    this.publishReady=false;
    // Explicit authority recovery is not a failed background WS probe.
    if(this.poll&&!this.socketJoined){
      const session=this.poll.session;
      this.teardown(false);this.setStatus('reconnecting');
      // Explicitly retire the old session before joining with the same
      // durable principal. A best-effort leave cannot create a landing.
      void (async()=>{
        if(session)try{await this.fetchImpl(this.presenceOrigin()+POLL_LEAVE_URL,{method:'POST',headers:{'x-presence-session':session},keepalive:true});}catch{/* normal retry waits for old session expiration */}
        if(this.active&&!this.disposed)await this.startPoll();
      })();
      return;
    }
    this.connectionLost();
  }
  /** Changes only when a published remote actor pose or membership changes. */
  get remoteActorsRevision():number { return this.remoteStamp; }
  remoteActors(): readonly RemoteActor[] { return [...this.actors.values()]; }
  transferPending(): number { return this.transfer.pending(); }
  get legacyTransportState() { return this.legacyTransport.snapshot(); }
  get weiyangElevator(){return this.legacyTransport.elevatorFresh();}
  get occupiedCableCabin(){return this.cable.cabinView();}
  get cableRideState(){return this.cable.snapshot();}
  get occupiedTourSeat(){return this.tour.seat();}
  get originalTourPassengerView(){return this.tour.passengerView();}
  get tourOffer(){const a=this.tour.offer();return a==='board'&&!this.options.originalTourArtReady?.()?undefined:a;}
  requestTourRide(){const a=this.tourOffer;if(!a||!this.haveId||this.domain!=='town'||this.visibility()!=='visible'||this.guestHandshake.mode()!=='persistent'||this.transfer.pending()||this.spaceMission.locked()||this.cable.locked()||this.legacyTransport.locked()||this.undergroundMotion.locked())return false;
    if(a==='board'&&!this.sendPose(0,true))return false;return this.tour.request(a,msg=>this.sendEvent(msg));}
  get legacyTransportLocked(): boolean { return this.tour.locked()||this.spaceMission.locked()||this.cable.locked()||this.legacyTransport.locked()||this.undergroundMotion.locked(); }
  get initialTransportHandshakeOnly():boolean{return this.legacyTransport.initialHandshakeOnly()&&!this.tour.locked()&&!this.spaceMission.locked()&&!this.cable.locked()&&!this.undergroundMotion.locked();}
  get spaceMissionPresentation(){return this.spaceMission.read();}
  /** Immutable live view for the trusted render/input host only. */
  get spaceMissionView(){return this.spaceMission.view();}
  get spaceMissionPrelaunchView(){return this.spaceMission.prelaunchView();}
  get spaceMissionLocked(){return this.spaceMission.locked();}
  /** A short-lived authority presentation, never itself a departure credential. */
  get x01SeatStatus(){const v=this.x01SeatView;return this.haveId&&this.domain==='weiyang-hub'&&this.guestHandshake.mode()==='persistent'&&v?.frame.domainRevision===this.domainRevision&&this.now()>=v.receivedAt&&this.now()-v.receivedAt<=1500?v.frame:undefined;}
  private get x01Available(){return this.options.spaceMissionResourcesAllowed!==false&&this.spaceMission.enabled()&&this.domain==='weiyang-hub'&&!this.spaceMission.locked()&&this.spaceMission.terminal()===undefined;}
  get spaceMissionSeatable(){return this.x01Available&&this.x01SeatStatus?.seatable===true&&!this.x01SeatStatus.seated;}
  get spaceMissionSeated(){return this.x01Available&&this.x01SeatStatus?.seated===true;}
  get spaceMissionDepartable(){return this.x01Available&&this.x01SeatStatus?.departureReady===true;}
  private requestX01(kind:'space-mission-seat'|'space-mission-depart'){
   if(!this.haveId||this.domain!=='weiyang-hub'||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||
     this.transfer.pending()||this.spaceMission.locked()||this.cable.locked()||this.legacyTransport.locked()||this.undergroundMotion.locked()||this.poll?.inFlight||!this.sendPose(0,true))return false;
   const sent=this.sendEvent(JSON.stringify({type:'event',kind,domainRevision:this.domainRevision}));
   if(sent&&this.poll)void this.flushPoll(this.poll);return sent;
  }
  requestSpaceSeat(){return this.spaceMissionSeatable&&this.requestX01('space-mission-seat');}
  requestSpaceDeparture(){return this.spaceMissionDepartable&&this.requestX01('space-mission-depart');}
  releaseSpaceMissionControl(){return this.spaceMission.send(undefined,m=>this.sendEvent(m),false);}
  controlSpaceMission(pilot:SpaceMissionPilot):boolean{
    const s=this.spaceMission.view();if(!s||!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||this.cable.locked()||this.legacyTransport.locked()||this.undergroundMotion.locked()||this.options.allowSpaceMissionControl?.(s)!==true)return false;
    if(this.poll?.inFlight)return false;
    const sent=this.spaceMission.send(pilot,m=>this.sendEvent(m),true);
    if(sent&&this.poll)void this.flushPoll(this.poll);return sent;
  }
  releaseSpaceMission():boolean{
    if(!this.haveId)return false;
    const sent=this.spaceMission.send(undefined,m=>this.sendEvent(m),false);
    if(sent&&this.poll&&!this.poll.inFlight)void this.flushPoll(this.poll);return sent;
  }
  get legacyTransportPresentation() { if(this.tour.locked())return this.tour.seat();return this.spaceMission.locked()?undefined:this.cable.locked()?this.cable.presentation():this.legacyTransport.presentation(); }
  get legacyTransportControlOwner() { return this.tour.locked()||this.spaceMission.locked()||this.cable.locked()?undefined:this.legacyTransport.controlOwner(); }
  get legacyTransportStreamPoint() { if(this.tour.locked())return this.tour.stream();return this.spaceMission.locked()?undefined:this.cable.locked()?this.cable.streamPoint():this.legacyTransport.streamPoint(); }
  get protectedArrival() { return this.tour.locked()||this.spaceMission.locked()||this.cable.locked()?undefined:this.undergroundMotion.locked()?this.undergroundMotion.arrival():this.legacyTransport.arrival(); }
  get undergroundProtectedTrip(){return this.tour.locked()||this.spaceMission.locked()||this.cable.locked()||this.legacyTransport.locked()?undefined:this.undergroundMotion.presentation();}
  get returnCabinPresentation(){return this.undergroundMotion.returnCabinPresentation();}
  get firstShaftPresentation(){return this.undergroundMotion.firstShaftPresentation();}
  get firstShaftWinchOffer(){return this.legacyTransportLocked?undefined:this.undergroundMotion.winchOffer();}
  holdFirstShaftWinch(offer:WinchOffer):boolean{
    if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.transfer.pending()||this.legacyTransportLocked||
      !sameWinchOffer(offer,this.firstShaftWinchOffer)||this.options.allowFirstShaftWinch?.(offer)!==true)return false;
    // Original winding requires <=200ms accepted sample gaps. Reuse the
    // existing single POLL request, flushing only while the user holds E;
    // never accumulate crank events behind an in-flight request.
    const channel=this.poll;
    if(channel&&(channel.inFlight||!channel.session))return false;
    if(!this.sendPose(0,true))return false;
    const sent=this.undergroundMotion.holdWinch(offer,message=>this.sendEvent(message));
    if(sent&&channel)void this.flushPoll(channel);
    return sent;
  }
  releaseFirstShaftWinch():boolean{
    const sent=this.undergroundMotion.releaseWinch(message=>this.sendEvent(message));
    if(sent&&this.poll&&!this.poll.inFlight)void this.flushPoll(this.poll);
    return sent;
  }
  get undergroundPickaxeOffer(){return this.legacyTransportLocked?undefined:this.undergroundMotion.pickaxeOffer();}
  requestUndergroundPickaxe():boolean{
    if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||
      !this.undergroundPickaxeOffer||!this.sendPose(0,true))return false;
    return this.undergroundMotion.claimPickaxe(message=>this.sendEvent(message));
  }
  private snakeMap=new Map<OriginalSnakeId,SnakeView>();
  private snakes:SnakeView[]=[];
  originalCreature(id:OriginalSnakeId){return !this.legacyTransportLocked&&this.currentDomain==='underground/mine'?this.snakeMap.get(id):undefined;}
  private snow:MineSnowState|undefined;private crystalGate:{domain:string;revision:number;stage:MineGateStage}|undefined;
  get originalCrystalGate(){const gate=this.crystalGate;return !this.legacyTransportLocked&&this.haveId&&!this.transfer.pending()&&gate&&gate.domain===this.currentDomain&&gate.revision===this.domainRevisionValue?gate.stage:undefined;}
  requestOriginalCrystalWinch(){
    if(this.currentDomain!=='underground/mine'||this.originalCrystalGate!=='closed'||!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||!this.sendPose(0,true))return false;
    return this.undergroundMotion.crystalWinch(msg=>this.sendEvent(msg));
  }
  get originalSnow(){return !this.legacyTransportLocked&&this.currentDomain==='underground/mine'?this.snow:undefined;}
  requestMineSnow(intent:{action:'snow-combat';operation:'gather';siteId:string}|{action:'snow-combat';operation:'throw';direction:{east:number;north:number;height:number}}){
   const s=this.originalSnow;if(!s||!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||(intent.operation==='gather'?!s.gatherSiteIds.has(intent.siteId):s.ammo<1)||!this.sendPose(0,true))return false;
   return this.undergroundMotion.snowAction(intent,msg=>this.sendEvent(msg));
  }
  get originalSnakeViews(){return !this.legacyTransportLocked&&this.currentDomain==='underground/mine'?this.snakes:[];}
  requestOriginalSnake(id:OriginalSnakeId){
   if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||!this.originalSnakeViews.some(a=>a.id===id&&a.pickaxe&&a.hits)||!this.sendPose(0,true))return false;
   return this.undergroundMotion.strikeSnake(id,message=>this.sendEvent(message));
  }
  get craterWorkshopDisplay(){return this.haveId&&this.workshopSupported&&this.visibility()==='visible'?this.craterDisplay.read(this.domain,this.domainRevision):undefined;}
  get craterWorkshopAvailable(){return this.workshopSupported&&this.haveId&&this.domain==='west'&&this.guestHandshake.mode()==='persistent'&&this.visibility()==='visible'&&this.publishReady&&!this.legacyTransportLocked&&!this.transfer.pending();}
  requestCraterWorkshop(action:CraterWorkshopAction,pitch:number){
    if(!this.craterWorkshopAvailable||this.workshop.busy()||!this.sendPose(0,true,true))return false;
    return this.workshop.request(action,(this.seq+65535)&65535,this.local.yaw,pitch);
  }
  get originalOreView(){return this.legacyTransportLocked?undefined:this.undergroundMotion.oreView();}
  get waterlineOreView(){return this.legacyTransportLocked?undefined:this.undergroundMotion.oreView(true);}
  requestOriginalOre(intent:OriginalOreIntent):boolean{
    if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.visibility()!=='visible'||this.transfer.pending()||
      (!sameOriginalOreIntent(intent,this.originalOreView)&&!sameOriginalOreIntent(intent,this.waterlineOreView,originalWaterlineSite))||!this.sendPose(0,true))return false;
    return this.undergroundMotion.useOre(intent,message=>this.sendEvent(message));
  }
  // U lane projects only fresh private snapshots. Actual interaction still
  // needs a mounted target, accepted foot and server-authorized operation.
  get undergroundDeepGameplay(){return this.haveId&&this.guestHandshake.mode()==='persistent'&&this.visibility()==='visible'&&!this.transfer.pending()&&!this.legacyTransportLocked?this.undergroundMotion.deepView():undefined;}
  requestUndergroundDeepGameplay(intent:unknown):boolean{
    const view=this.undergroundDeepGameplay,channel=this.poll;
    if(!view||!this.publishReady||channel&&!channel.session)return false;
    if(channel?.inFlight){
      if(channel.pendingDeep||this.selfId===null)return false;
      const pending=deferOriginalDeepPress(intent,view,{domain:this.domain,revision:this.domainRevision,session:channel.session,peerId:this.selfId,now:this.now(),foot:this.local});
      if(!pending)return false;
      channel.pendingDeep=pending;return true;
    }
    // A POLL action is delivered with its own certified pose, not a stale or
    // later overwritten state. WS keeps its original bounded dedupe.
    if(!this.sendPose(0,true,!!channel))return false;
    const sent=this.undergroundMotion.requestDeepGameplay(intent,message=>this.sendEvent(message));
    if(sent&&channel)void this.flushPoll(channel);return sent;
  }
  /** Only a fresh authenticated underground snapshot supplies dynamic water. */
  get undergroundFerry(){return this.haveId&&this.guestHandshake.mode()==='persistent'&&this.visibility()==='visible'&&!this.transfer.pending()&&!this.tour.locked()&&!this.spaceMission.locked()&&!this.cable.locked()&&!this.legacyTransport.locked()?this.undergroundMotion.ferryView():undefined;}
  requestUndergroundFerry(intent:unknown):boolean{
    const v=this.undergroundFerry,channel=this.poll;if(!v||channel&&!channel.session)return false;
    // Native taps may land during a POLL. Keep the ordinary server action and
    // a fresh certified foot for its next single request, never replay it.
    if(v.owned?!this.undergroundMotion.locked():this.legacyTransportLocked||!this.publishReady||!this.sendPose(0,true,channel?.inFlight===true&&!channel.pendingState))return false;
    const sent=this.undergroundMotion.requestFerry(intent,m=>this.sendEvent(m));if(sent&&channel&&!channel.inFlight)void this.flushPoll(channel);return sent;
  }
  get undergroundPump(){return this.haveId&&this.guestHandshake.mode()==='persistent'&&!this.transfer.pending()?this.undergroundMotion.pumpView():undefined;}
  requestUndergroundPump(intent:unknown):boolean{
    const channel=this.poll;
    const view=this.undergroundPump;
    if(!view||this.visibility()!=='visible'||this.legacyTransportLocked||!this.publishReady||channel&&!channel.session)return false;
    if(channel?.inFlight){
      if(channel.pendingPump)return false;
      const pending=deferOriginalPumpPress(intent,view,{domain:this.domain,revision:this.domainRevision,session:channel.session,now:this.now(),foot:this.local});
      if(!pending)return false;
      channel.pendingPump=pending;return true;
    }
    if(!this.sendPose(0,true))return false;
    const sent=this.undergroundMotion.requestPump(intent,m=>this.sendEvent(m));if(sent&&channel)void this.flushPoll(channel);return sent;
  }
  releaseUndergroundPump(intent:import('./original-pump-wire').PumpIntent):boolean{
    if(!this.undergroundPump||intent.role!=='pump'||intent.hold!==false)return false;
    const sent=this.undergroundMotion.requestPump(intent,m=>this.sendEvent(m));if(sent&&this.poll&&!this.poll.inFlight)void this.flushPoll(this.poll);return sent;
  }
  get undergroundRiverWater(){return this.haveId&&this.guestHandshake.mode()==='persistent'&&this.visibility()==='visible'&&!this.transfer.pending()?this.undergroundMotion.pumpView()?.river:undefined;}
  get undergroundDepartureOffers(){return this.legacyTransportLocked?[]:this.undergroundMotion.departures();}
  requestUndergroundDeparture(offer:UndergroundDepartureOffer):boolean{
    if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.transfer.pending()||this.legacyTransportLocked||
      !this.knownDomains.has(offer.targetDomain)||!this.undergroundDepartureOffers.some(a=>sameUndergroundDeparture(a,offer))||
      this.options.allowUndergroundDeparture?.(offer)!==true||!this.sendPose(0,true))return false;
    return this.undergroundMotion.request(offer,message=>this.sendEvent(message));
  }
  requestCableRide(action:CableRideAction,line:CableRideLine,cabin:CableRideCabin){
    const allowed=this.haveId&&this.guestHandshake.mode()==='persistent'&&!this.transfer.pending()&&!this.spaceMission.locked()&&!this.legacyTransport.locked()&&!this.undergroundMotion.locked()&&this.options.allowCableRide?.(action,line,cabin)===true;
    const ready=allowed&&action==='board'&&!this.cable.locked()&&this.sendPose(0,true);
    return this.cable.request(action,line,cabin,allowed,ready);
  }
  requestLegacyTransport(action: LegacyTransportIntent): boolean {
    if (!this.haveId || this.guestHandshake.mode() !== 'persistent' || this.transfer.pending() || this.spaceMission.locked() || this.cable.locked() || this.undergroundMotion.locked()) return false;
    const allowed = this.options.allowLegacyTransport?.(action) === true;
    if (!allowed && action.intent.action !== 'release') return false;
    const sourcePoseReady = !this.legacyTransport.locked() && this.sendPose(0, true);
    // Preserve any just-enqueued POLL source record for the acquiring action;
    // the first accepted owner packet will clear obsolete pending poses.
    return this.legacyTransport.request(action, allowed, sourcePoseReady);
  }
  controlLegacyTransport(input: {pitch:number;turn:number;throttle:'off'|'cruise'|'full'}): boolean {
    return this.haveId && !this.transfer.pending() && !this.spaceMission.locked() && !this.cable.locked() && !this.undergroundMotion.locked()
      && this.legacyTransport.control(input, this.options.allowLegacyTransport?.('controls') === true);
  }
  releaseLegacyTransport(): boolean { return this.legacyTransport.release(); }

  connect(): void {
    if (this.disposed || this.active) return;
    this.active = true;
    this.setStatus('connecting');
    void this.connectWs();
  }

  private scheduleConnection(): void {
    // Faithful to town-presence.ts: in persistent-guest mode an active poll
    // session stays authoritative — no background WS probing beside it.
    if (!this.active || this.socket || this.connectingGuest || this.retryTimer !== undefined ||
        this.visibility() !== 'visible' || (this.guestHandshake.mode() === 'persistent' && this.poll)) return;
    if (this.retryAt === undefined) { void this.connectWs(); return; }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (!this.active || this.socket) return;
      this.retryAt = undefined;
      void this.connectWs();
    }, Math.max(0, this.retryAt - this.now()));
  }

  private resetRetry(): void {
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.retryAt = undefined;
    this.retryIndex = 0;
  }

  private connectionLost(): void {
    if (this.poll && !this.socketJoined) {
      // A background WS probe failed while the poll session runs: keep polling.
      const probe = this.socket;
      this.socket = undefined;
      if (this.wsTimeout !== undefined) clearTimeout(this.wsTimeout);
      this.wsTimeout = undefined;
      if (probe) { try { probe.close(); } catch { /* probe already dead */ } }
      this.retryAt = this.now() + retryDelays[this.retryIndex];
      this.retryIndex = Math.min(this.retryIndex + 1, retryDelays.length - 1);
      this.scheduleConnection();
      return;
    }
    this.teardown(false);
    this.setStatus('reconnecting');
    if (!this.active) return;
    this.retryAt = this.now() + retryDelays[this.retryIndex];
    this.retryIndex = Math.min(this.retryIndex + 1, retryDelays.length - 1);
    this.scheduleConnection();
    void this.startPoll();
  }

  private async connectWs(): Promise<void> {
    if (this.connectingGuest) return;
    this.connectingGuest = true;
    try { await this.guestHandshake.ensure(); } catch { this.connectingGuest = false; this.connectionLost(); return; }
    this.connectingGuest = false;
    if (!this.active || this.socket || this.visibility() !== 'visible') return;
    if (this.guestHandshake.mode() === 'persistent' && this.poll) return;
    let ws: WebSocketLike;
    try { ws = this.socketFactory(this.presenceUrl('ws')); } catch (err) { this.setStatus('error', String(err)); this.connectionLost(); return; }
    this.socket = ws;
    this.socketJoined = false;
    if (!this.poll) this.setStatus(this.retryAt === undefined ? 'connecting' : 'reconnecting');
    try { ws.binaryType = 'arraybuffer'; } catch { /* fixture sockets may not care */ }
    this.wsTimeout = setTimeout(() => { if (this.socket === ws) this.connectionLost(); }, 3000);
    ws.onopen = () => {
      if (this.socket !== ws) return;
      try {
        ws.send(JSON.stringify({
          type: 'join', name: this.getName(), ...(this.options.allowCableRide?{cableDockHints:true,cableScene:true}:{}),
          ...(this.options.candidateMotion?{candidateMotion:candidateMotionCapability,zodiacLease:'zodiac-lease-v1'}:{}),
          ...(this.worldResumeToken ? { resumeToken: this.worldResumeToken } : {}),
        }));
      } catch { this.connectionLost(); }
    };
    ws.onmessage = event => { if (this.socket === ws) this.receive(event.data); };
    ws.onerror = () => { /* onclose follows in real transports */ };
    ws.onclose = () => { if (this.socket === ws) this.connectionLost(); };
  }

  private presenceOrigin(): string {
    return this.options.origin ?? (typeof location !== 'undefined' ? location.origin : 'http://127.0.0.1:8090');
  }

  private presenceUrl(scheme: 'ws'): string {
    return this.presenceOrigin().replace(/^http/, 'ws') + '/presence';
  }

  close(): void {
    this.releaseSpaceMission();
    this.releaseLegacyTransport();
    this.disposed = true;
    this.active = false;
    this.resetRetry();
    this.teardown(true);
    this.setStatus('closed');
  }

  private teardown(graceful: boolean): void {
    this.skyDream.reset();
    this.workshop.clear();this.workshopSupported=false;
    if(this.cableLines.delete(2))this.options.onCableLineChanged?.(2);
    this.environment.disconnect();
    this.originalSnowWalls.disconnect();
    this.zodiac.disconnect();
    this.x01SeatView=undefined;this.spaceMission.disconnect();
    this.legacyTransport.disconnect();
    this.undergroundMotion.disconnect();
    this.station=undefined;this.stationSeq=-1;this.dockHint=undefined;this.tourSupported=false;this.tour.disconnect();this.cable.disconnect();
    this.transfer.disconnect();
    if (this.wsTimeout !== undefined) clearTimeout(this.wsTimeout);
    this.wsTimeout = undefined;
    this.stopPoll(graceful);
    const active = this.socket;
    this.socket = undefined;
    this.socketJoined = false;
    this.haveId = false;
    this.scopedNativeOffer=undefined;this.icePalaceRites.join(false);this.nativeIcePuzzleSupported=false;this.icePuzzleState=undefined;
    this.candidateMotion=false;
    this.selfId = null;
    this.joinedName = undefined;
    this.clientLed = false;
    this.clearRemoteState();
    if (active) {
      try {
        if (graceful && active.readyState === OPEN) active.send(JSON.stringify({ type: 'leave' }));
        active.close(1000, 'client leave');
      } catch { /* transport already failing */ }
    }
  }

  // ------------------------------------------------------------------- frames

  private receive(data: unknown): void {
    if (typeof data === 'string') {
      let message: Record<string, unknown>;
      try { message = JSON.parse(data) as Record<string, unknown>; } catch { return; }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;
      this.receiveMessage(message);
      return;
    }
    if (!(data instanceof ArrayBuffer)) return;
    if (!this.haveId) return;
    const bytes=new Uint8Array(data);
    if(bytes[0]===SNOWBALL_EVENT_PREFIX&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)&&this.originalSnowWalls.receive(data))return;
    if(this.candidateMotion&&this.receivingFrom==='ws'&&this.socketJoined){
      if(bytes[0]===candidateFootPrefix){
        const a=readCandidateFoot(bytes),d=wireDomains.get(this.domain);
        if(a&&d&&a.record.id===this.selfId&&a.revision===this.domainRevision){
          const p=presenceLocalFootToWorld(d,{east:a.record.east/100,north:a.record.north/100,height:a.record.height/100});
          if(p){const foot={...p,yaw:a.record.yaw*Math.PI*2/65536};this.acceptNativeWeiyangFoot(this.domain,a.revision,a.version,foot);this.options.onEvent?.({type:'world-domain-foot',domain:this.domain,revision:a.revision,version:a.version,foot});}
        }
        return;
      }
      if(bytes[0]&candidateNearMask){const near=decodeCandidateNear(data);if(near)this.receiveSnapshot(near,true);return;}
    }
    this.receiveSnapshot(data);
  }

  get townEnvironment(){return this.environment.snapshot();}
  private readonly originalSnowWalls=createOriginalSnowWallBridge();
  get originalSnowWallBlocks(){return this.haveId&&this.domain==='town'?this.originalSnowWalls.read():undefined;}

  private receiveMessage(message: Record<string, unknown>): void {
    if(this.haveId&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))this.environment.receive(message);
    if (message.type === 'cable-line' && (message.line === 1 || message.line === 2)) {
      if(message.line===2&&(!this.haveId||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined)))return;
      const state = message.state && typeof message.state === 'object' ? message.state as Record<string, unknown> : {};
      this.cableLines.set(message.line, {
        line: message.line, stage: typeof message.stage === 'string' ? message.stage : 'dormant',
        version: typeof message.version === 'number' ? message.version : 0,
        openedAt: typeof message.openedAt === 'number' ? message.openedAt : null,
        wokeAt: typeof message.wokeAt === 'number' ? message.wokeAt : null,
        state,
      });
      this.options.onCableLineChanged?.(message.line);
      return;
    }
    if(message.type==='crater-workshop-display'){
      if(this.haveId&&this.workshopSupported&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))this.craterDisplay.receive(message,this.domain,this.domainRevision);
      return;
    }
    if(message.type==='crater-workshop-view'||message.type==='crater-workshop-receipt'||message.type==='crater-workshop-state'){
      if(this.haveId&&this.workshopSupported&&this.domain==='west'&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)){
        if(message.type!=='crater-workshop-state')this.workshop.receive(message);
        else if(message.domainRevision===this.domainRevision)this.options.onEvent?.(message);
      }
      return;
    }
    if (message.type === 'world-domain-transfer-result') {
      const result = this.transfer.receive(message, reply => {
        const registration = wireDomains.get(reply.domain);
        return validDomainId(reply.domain) && this.knownDomains.has(reply.domain) && !!registration
          && !!worldFootToPresenceLocal(registration, reply.landing) && reply.revision === this.domainRevision + 1;
      });
      if (result && result.kind === 'accepted') {
        const reply = result;
        // Both the target wire frame and the roster change at the server
        // commit boundary. Never reinterpret a source sample in a target frame.
        if (reply.domain !== this.domain) this.clearRemoteState();
        if (this.poll) this.poll.pendingState = undefined;
        this.workshop.clear();this.icePalaceRites.changeDomain();this.icePuzzleState=undefined;
        this.domain = reply.domain;
        this.domainRevision = reply.revision;
        this.nativeWeiyangMotion.reset(this.domain,this.domainRevision,reply.landing);
        // The previous self-join checkpoint cannot ground a new domain revision.
        this.restoredFoot = undefined;
        this.spaceMissionConsole=reply.domain==='weiyang-hub'&&reply.spaceMissionConsoleAnchor?{...reply.spaceMissionConsoleAnchor}:undefined;
        this.zodiac.join(this.domain,this.domainRevision);
        this.skyDream.reset(this.domain,this.domainRevision);
        this.x01SeatView=undefined;this.spaceMission.join(this.domain,this.domainRevision,this.spaceMission.enabled(),false);
        this.tour.join(this.domainRevision,this.tourSupported&&this.domain==='town',false);
        this.cable.join(this.domain,this.domainRevision,this.cable.supported(),null);
        this.undergroundMotion.join(this.domain,this.domainRevision,this.undergroundMotionSupported);
        this.legacyTransport.join(this.domain, this.domainRevision, this.protectedTransportDomains.has(this.domain));
        // The server consumes one sequence for the authoritative landing.
        this.seq = (this.seq + 1) & 65535;
        Object.assign(this.local, reply.landing);
        this.parkedSample = undefined;
        this.lastPosition = this.lastHeightYaw = -1;
        this.remaining = 0;
        this.moving = false;
        this.options.onWorldDomainTransferAccepted?.(reply);
      } else if (result && result.kind === 'rejected') {
        this.options.onRejection?.({ kind: 'world-domain-transfer-result', reason: result.reason });
      }
      return;
    }
    if(message.type==='event'&&message.kind==='ice-palace-puzzle-runtime'){
      if(!this.nativeIcePuzzleSupported||!this.haveId||this.domain!=='town'||this.guestHandshake.mode()!=='persistent'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined)||message.domainRevision!==this.domainRevision)return;
      const s=readIcePuzzleState(message.state),v=message.version,old=this.icePuzzleState;
      if(!s||typeof v!=='number'||!Number.isSafeInteger(v)||v<0||old?.revision===this.domainRevision&&(v<=old.version||s.revision<old.state.revision))return;
      this.icePuzzleState={state:s,version:v,receivedAt:this.now(),revision:this.domainRevision};return;
    }
    if(message.type==='ice-palace-rite'||message.type==='ice-palace-rite-result'){
      if(this.haveId&&this.domain==='town'&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))this.icePalaceRites.receive(message);
      return;
    }
    if(message.type==='event'&&(message.kind==='sky-dream-state'||message.kind==='sky-dream-dialogue')){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))this.skyDream.receive(message);
      return;
    }
    if(message.type==='event'&&message.kind==='space-mission-runtime'){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)&&this.spaceMission.receive(message)){
        this.publishReady=false;if(this.poll)this.poll.pendingState=undefined;
      }
      return;
    }
    if(message.type==='event'&&message.kind==='zodiac-star-runtime'){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))this.zodiac.receive(message.state,this.receivingFrom==='ws'?message.sequence:undefined);
      return;
    }
    if(message.type==='event'&&message.kind==='zodiac-star-heartbeat'){
      if(this.haveId&&this.options.candidateMotion&&this.guestHandshake.mode()==='persistent'&&this.receivingFrom==='ws'&&this.socketJoined)this.zodiac.renew(message);
      return;
    }
    if(message.type==='event'&&message.kind==='cable-station-view'){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)&&
         message.domain===this.domain&&message.revision===this.domainRevision&&typeof message.seq==='number'&&Number.isSafeInteger(message.seq)&&message.seq>this.stationSeq){
        this.stationSeq=message.seq;
        this.station=isCableStationScene(message.state,this.domain)?{value:message.state,domain:this.domain,revision:this.domainRevision,until:this.now()+2200}:undefined;
      }return;
    }
    if(message.type==='event'&&message.kind==='cable-dock-offer'){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined)){
        const x=message.state;
        this.dockHint=isCableDockOffer(x)&&x.domain===this.domain&&x.revision===this.domainRevision?{value:x,until:this.now()+2800}:undefined;
      }return;
    }
    if(message.type==='tour-rail-clock'){
      if(this.haveId&&this.tourSupported&&this.domain==='town'&&message.revision===this.domainRevision&&Number.isSafeInteger(message.serverMs)&&Number(message.serverMs)>=0&&this.guestHandshake.mode()==='persistent'&&(this.receivingFrom==='ws'?this.socketJoined:!this.socketJoined))
        this.options.observeOriginalTourClock?.(Number(message.serverMs),this.now());
      return;
    }
    if(message.type==='tour-rail-dock'||message.type==='tour-rail-runtime'||message.type==='tour-rail-result'){
      if(!this.haveId||this.domain!=='town'||this.guestHandshake.mode()!=='persistent'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      if(this.tour.receive(message)&&typeof message.serverMs==='number')this.options.observeOriginalTourClock?.(message.serverMs,this.now());
      if(this.tour.locked()){this.publishReady=false;if(this.poll)this.poll.pendingState=undefined;}
      if(this.tour.needsRecovery()){this.tour.disconnect();this.recoverAuthority();}
      return;
    }
    if(message.type==='cable-ride-result'||(message.type==='event'&&message.kind==='cable-ride-runtime')){
      if(!this.haveId||this.guestHandshake.mode()!=='persistent'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      if(message.type==='cable-ride-result')this.cable.receiveResult(message);else this.cable.receiveRuntime(message.state);
      if(this.cableRideState.ride&&this.poll)this.poll.pendingState=undefined;
      return;
    }
    if(message.type==='event'&&message.kind==='underground-runtime'){
      if(!this.haveId||this.guestHandshake.mode()!=='persistent'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const update=this.undergroundMotion.receive(message.state);
      if(update.accepted){this.snakeMap=readOriginalCreatures(message.state);this.snakes=[...this.snakeMap.values()];this.snow=readMineSnowState(message.state);const domain=this.currentDomain,stage=readMineGate(message.state,domain);this.crystalGate=stage?{domain,revision:this.domainRevisionValue,stage}:undefined;}
      if(update.accepted&&this.undergroundMotion.locked()&&this.poll)this.poll.pendingState=undefined;
      if(update.recover){this.publishReady=false;this.recoverAuthority();return;}
      this.options.onEvent?.(message);return;
    }
    if(message.type==='event'&&message.kind==='d09-fleet-runtime'){
      if(!this.nativeD09FleetCandidateSupported||this.domain!=='weiyang-hub'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const packet=readD09FleetPacket(message.state),version=message.version,prior=this.d09FleetView;
      if(!packet||packet.domainRevision!==this.domainRevision||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)return;
      if(prior?.packet.domainRevision===this.domainRevision&&(version<=prior.version||packet.epoch<prior.packet.epoch||packet.epoch===prior.packet.epoch&&
        (prior.packet.ship!==packet.ship||prior.packet.ready&&!packet.ready||prior.packet.gate&&packet.gate&&(packet.gate.revision<prior.packet.gate.revision||packet.gate.revision===prior.packet.gate.revision&&(packet.gate.step!==prior.packet.gate.step||packet.gate.phase!==prior.packet.gate.phase)))))return;
      this.d09FleetView={packet,version,receivedAt:this.now()};return;
    }
    if(message.type==='event'&&message.kind==='d09-expedition-runtime'){
      if(!this.nativeD09ExpeditionCandidateSupported||this.domain!=='weiyang-hub'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const packet=readD09ExpeditionPacket(message.state),version=message.version,prior=this.d09ExpeditionView;
      if(!packet||packet.domainRevision!==this.domainRevision||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)return;
      if(prior?.packet.domainRevision===this.domainRevision&&(version<=prior.version||packet.revision<prior.packet.revision||packet.revision===prior.packet.revision&&(packet.step!==prior.packet.step||packet.phase!==prior.packet.phase)))return;
      this.d09ExpeditionView={packet,version,receivedAt:this.now()};return;
    }
    if(message.type==='event'&&message.kind==='d07-service-runtime'){
      if(!this.nativeD07ServiceCandidateSupported||this.domain!=='weiyang-hub'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const packet=readD07ServicePacket(message.state),version=message.version,prior=this.d07ServiceView;
      if(!packet||packet.domainRevision!==this.domainRevision||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)return;
      if(prior?.packet.domainRevision===this.domainRevision&&(version<=prior.version||packet.revision<prior.packet.revision||
        packet.revision===prior.packet.revision&&(packet.phase!==prior.packet.phase||packet.gate!==prior.packet.gate||serviceLeafIds.some(id=>packet.steps[id]!==prior.packet.steps[id]))))return;
      this.d07ServiceView={packet,version,receivedAt:this.now()};return;
    }
    if(message.type==='event'&&message.kind==='d07-joint-runtime'){
      if(!this.nativeD07CandidateSupported||this.domain!=='weiyang-hub'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const packet=readD07JointPacket(message.state),version=message.version,prior=this.d07View;
      if(!packet||packet.domainRevision!==this.domainRevision||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)return;
      if(prior?.packet.domainRevision===this.domainRevision&&(version<=prior.version||packet.revision<prior.packet.revision||
        packet.revision===prior.packet.revision&&(packet.left!==prior.packet.left||packet.right!==prior.packet.right||packet.phase!==prior.packet.phase)))return;
      this.d07View={packet,version,receivedAt:this.now()};return;
    }
    if (message.type === 'event' && ['flight-runtime','sky-wing-runtime','weiyang-elevator-runtime'].includes(String(message.kind))) {
      // Only packets from the active authenticated transport, exact domain
      // and revision, and strictly increasing version enter the old clients.
      if (!this.haveId || this.guestHandshake.mode() !== 'persistent' ||
          (this.receivingFrom === 'ws' ? !this.socketJoined : this.socketJoined)) return;
      const update = this.legacyTransport.receive(message.kind, message.state);
      if (update.accepted && this.legacyTransport.locked() && this.poll) this.poll.pendingState = undefined;
      if (update.recover) {
        // The protected server commit has advanced the durable accepted foot.
        // Never resume on the old local floor or an interpolated camera point.
        this.publishReady = false;
        this.recoverAuthority();
      }
      return;
    }
    if (message.type === 'world-domain-motion-correction') {
      // Ordinary client-led movement still disables snapbacks. The sole
      // exception returns a protected mine's irrecoverable presentation to
      // its last certified floor; a superseded transport cannot apply it.
      const mineRecovery=message.reason==='mine-authority-anchor-recovery';
      if ((this.receivingFrom === 'ws' ? !this.socketJoined : this.socketJoined) ||
          (mineRecovery ? !this.clientLed ||
            (this.domain!=='underground/mine'&&this.domain!=='underground/mine-2') ||
            !this.publishReady || this.transfer.pending() || this.legacyTransportLocked
            : this.clientLed)) return;
      const foot = (message as { foot?: PresencePose }).foot;
      const domain = (message as { domain?: string }).domain;
      const revision = (message as { revision?: number }).revision;
      const registration = wireDomains.get(this.domain);
      if (this.haveId && this.guestHandshake.mode() === 'persistent' &&
          domain === this.domain && revision === this.domainRevision && foot && registration &&
          Number.isFinite(foot.yaw) && worldFootToPresenceLocal(registration, foot)) {
        Object.assign(this.local, foot, { yaw: this.local.yaw });
        this.parkedSample = undefined;
        if(mineRecovery&&this.poll)this.poll.pendingState=undefined;
        this.lastPosition = this.lastHeightYaw = -1;
        this.remaining = 0;
        this.options.onMotionCorrection?.({ ...foot });
      }
      return;
    }
    if (message.type === 'world-domain-motion-status') {
      // Presentation/certification feedback only: client-led hosts keep moving.
      this.options.onEvent?.(message);
      return;
    }
    if (message.type === 'world-domain-foot') {
      this.acceptNativeWeiyangFoot(message.domain,message.revision,message.version,message.foot);
      this.options.onEvent?.(message);
      return;
    }
    if(message.type==='event'&&message.kind==='x01-seat-runtime'){
      if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.domain!=='weiyang-hub'||(this.receivingFrom==='ws'?!this.socketJoined:this.socketJoined))return;
      const frame=readX01SeatFrame(message.state),version=message.version,prior=this.x01SeatView;
      if(!frame||frame.domainRevision!==this.domainRevision||typeof version!=='number'||!Number.isSafeInteger(version)||version<0||prior&&version<=prior.version)return;
      this.x01SeatView={frame,version,receivedAt:this.now()};return;
    }
    if(message.type==='space-mission-departure-result'){
      if(this.haveId&&this.guestHandshake.mode()==='persistent'&&message.accepted===false&&
         message.domain===this.domain&&message.revision===this.domainRevision){
        this.options.onRejection?.({kind:'space-mission-departure',reason:String(message.reason??'not-accepted')});
      }
      return;
    }
    if (message.type === 'plaza-photo-rejected' || message.type === 'fireworks-rejected' ||
        message.type === 'bell-rejected' || message.type === 'snowfight-rejected' ||
        message.type === 'personal-firework-rejected') {
      this.options.onRejection?.({ kind: message.type, reason: String(message.reason ?? '') });
      return;
    }
    if (message.type === 'clock') return; // no cable clock in the G1 slice
    if (this.haveId && message.type === 'chat') {
      const id = message.id;
      if (typeof id === 'number' && this.roster.has(id)) {
        this.options.onChat?.({
          id, name: this.roster.get(id)!, scope: String(message.scope ?? 'town'), text: String(message.text ?? ''),
        });
      }
      return;
    }
    if (this.haveId && message.type === 'event') {
      this.options.onEvent?.(message);
      return;
    }
    if (!Number.isInteger(message.id) || (message.id as number) < 1 || (message.id as number) > 65535) return;
    const id = message.id as number;
    if (message.type === 'join' && typeof message.name === 'string') {
      if (message.self === true) { this.acceptSelfJoin(message); return; }
      if (this.roster.has(id) || this.roster.size < 64) {
        if (!this.roster.has(id)) {
          this.roster.set(id, message.name);
          this.options.onAnnounce?.(`${message.name} 进镇了`);
          this.options.onRosterChange?.();
        }
      }
    } else if (message.type === 'leave') {
      const name = this.roster.get(id);
      this.roster.delete(id);
      this.actorSamples.delete(id);
      this.actorPose.delete(id);
      if(this.actors.delete(id))this.remoteStamp++;
      this.options.onRosterChange?.();
      if (name) this.options.onAnnounce?.(`${name} 离镇了`);
    }
  }

  private acceptSelfJoin(message: Record<string, unknown>): void {
    const id = message.id as number;
    if (typeof message.epochMs === 'number') {
      this.serverEpochMs = message.epochMs;
      this.joinedAtMonotonic = this.now();
    }
    const joinedDomain = message.worldDomain ?? (this.guestHandshake.mode() === 'persistent' ? undefined : defaultDomain);
    const registration = typeof joinedDomain === 'string' ? wireDomains.get(joinedDomain) : undefined;
    if (!validDomainId(joinedDomain) || !this.knownDomains.has(joinedDomain) || !registration) {
      this.connectionLost();
      return;
    }
    if (this.guestHandshake.mode() === 'persistent') {
      if (message.persistentGuest !== true ||
          !Number.isSafeInteger(message.worldRevision) || Number(message.worldRevision) < 0) {
        this.connectionLost();
        return;
      }
      if (joinedDomain !== this.domain) this.clearRemoteState();
      this.domain = joinedDomain;
      this.domainRevision = Number(message.worldRevision);
      this.restoredFoot = undefined;
      this.nativeWeiyangMotion.reset(this.domain,this.domainRevision);
      const restored = message.restoredWorldFoot as PresencePose | undefined;
      if (restored) {
        if (!Number.isFinite(restored.yaw) || !worldFootToPresenceLocal(registration, restored)) {
          this.connectionLost();
          return;
        }
        this.restoredFoot = { ...restored };
        this.nativeWeiyangMotion.reset(this.domain,this.domainRevision,restored);
        // Durable checkpoints are already world ENH, not wire-local metres.
        Object.assign(this.local, restored);
      }
    }
    this.domain = joinedDomain;
    if (typeof message.worldResumeToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(message.worldResumeToken)) {
      this.worldResumeToken = message.worldResumeToken;
    }
    if (this.receivingFrom === 'ws') {
      this.socketJoined = true;
      if (this.poll) this.stopPoll(true); // WS promoted: retire the poll session.
      if (this.wsTimeout !== undefined) clearTimeout(this.wsTimeout);
      this.wsTimeout = undefined;
    }
    const protectedDomains = message.protectedTransportDomains;
    if (protectedDomains !== undefined && (!Array.isArray(protectedDomains) ||
        protectedDomains.some(d => !['mountain','sky','weiyang-hub'].includes(d)) ||
        new Set(protectedDomains).size !== protectedDomains.length)) {
      this.connectionLost();
      return;
    }
    this.protectedTransportDomains = new Set(message.persistentGuest === true && Array.isArray(protectedDomains) ? protectedDomains : []);
    this.station=undefined;this.stationSeq=-1;this.dockHint=undefined;
    this.workshop.clear();this.craterDisplay.clear();this.workshopSupported=message.persistentGuest===true&&message.craterWorkshopSupported===true;
    this.tourSupported=message.persistentGuest===true&&message.originalTourSupported===true;
    this.tour.join(this.domainRevision,this.tourSupported&&this.domain==='town',message.persistentGuest===true&&this.domain==='town'&&message.originalTourRiding===true);
    if(!this.cable.join(this.domain,this.domainRevision,message.persistentGuest===true&&message.cableRideSupported===true,message.cableRide,this.restoredFoot)){this.recoverAuthority();return;}
    this.haveId = true;
    const scoped=message.scopedNativeAperture as {group?:unknown;principalId?:unknown;generation?:unknown;openVisualSha256?:unknown}|undefined;
    this.scopedNativeOffer=message.persistentGuest===true&&scoped&&(scoped.group==='river'||scoped.group==='city')&&typeof scoped.principalId==='string'&&/^[a-f0-9]{32}$/.test(scoped.principalId)&&typeof scoped.generation==='number'&&Number.isSafeInteger(scoped.generation)&&scoped.generation>0&&typeof scoped.openVisualSha256==='string'&&/^[a-f0-9]{64}$/.test(scoped.openVisualSha256)?Object.freeze({group:scoped.group,principalId:scoped.principalId,generation:scoped.generation,openVisualSha256:scoped.openVisualSha256}):undefined;
    this.scopedNativeSerial++;
    this.icePalaceRites.join(message.persistentGuest===true&&message.icePalaceRites===true);this.nativeIcePuzzleSupported=message.persistentGuest===true&&message.nativeIcePuzzleSupported===true;this.icePuzzleState=undefined;
    this.candidateMotion=this.options.candidateMotion===true&&this.receivingFrom==='ws'&&message.candidateMotion===candidateMotionCapability;
    this.environment.join(message);
    this.originalSnowWalls.join(message.freeSnowWalls===true||message.snowfight===true);
    this.zodiac.join(this.domain,this.domainRevision);
    this.skyDream.reset(this.domain,this.domainRevision);
    this.x01SeatView=undefined;this.spaceMission.join(this.domain,this.domainRevision,message.persistentGuest===true&&message.spaceMissionSupported===true,message.spaceMissionActive===true);
    const missionConsole=message.spaceMissionConsoleAnchor as {east?:unknown;north?:unknown;height?:unknown}|undefined;
    this.spaceMissionConsole=message.spaceMissionSupported===true&&missionConsole&&typeof missionConsole==='object'&&
      [missionConsole.east,missionConsole.north,missionConsole.height].every(v=>typeof v==='number'&&Number.isFinite(v))
      ?{east:missionConsole.east as number,north:missionConsole.north as number,height:missionConsole.height as number}:undefined;
    if(this.spaceMission.locked())this.publishReady=false;
    this.nativeD07Supported=message.persistentGuest===true&&message.nativeD07CandidateSupported===true;this.d07View=undefined;this.nativeD07ServiceSupported=message.persistentGuest===true&&message.nativeD07ServiceCandidateSupported===true;this.d07ServiceView=undefined;this.nativeD09ExpeditionSupported=message.persistentGuest===true&&message.nativeD09ExpeditionCandidateSupported===true;this.d09ExpeditionView=undefined;this.nativeD09FleetSupported=message.persistentGuest===true&&message.nativeD09FleetCandidateSupported===true;this.d09FleetView=undefined;this.d09FleetJoinSerial++;this.d19ReadyKey=undefined;this.d19ReadyAt=-Infinity;
    this.undergroundMotionSupported=message.persistentGuest===true&&message.undergroundMotionSupported===true;
    this.undergroundMotion.join(this.domain,this.domainRevision,this.undergroundMotionSupported,true);
    if(this.cable.locked()||this.undergroundMotion.locked())this.publishReady=false;
    this.legacyTransport.join(this.domain, this.domainRevision, this.protectedTransportDomains.has(this.domain));
    this.selfId = id;
    this.joinedName = message.name as string;
    this.clientLed = message.clientLedGuestMotion === true;
    this.parkedSample = undefined;
    this.lastPosition = this.lastHeightYaw = -1;
    this.moving = false;
    this.remaining = 0;
    if (this.receivingFrom === 'ws') this.resetRetry();
    this.setStatus(this.socketJoined ? 'connected' : 'polling');
    this.options.onSelfJoin?.({
      id, name: message.name as string,
      clientLedGuestMotion: this.clientLed,
      persistentGuest: message.persistentGuest === true,
      worldDomain: this.domain,
      worldRevision: this.domainRevision,
      worldResumeToken: this.worldResumeToken,
      restoredWorldFoot: this.restoredFoot ? { ...this.restoredFoot } : undefined,
      spaceMissionConsoleAnchor:this.spaceMissionConsole?{...this.spaceMissionConsole}:undefined,
      epochMs: typeof message.epochMs === 'number' ? message.epochMs : undefined,
      fireworks: message.fireworks === true,
      bell: message.bell === true,
      snowfight: message.snowfight === true,
      plazaPhoto: message.plazaPhoto === true,
    });
  }

  private clearRemoteState(): void {
    this.snapshotEpoch++;
    this.roster.clear(); this.actorSamples.clear(); this.actorPose.clear();
    if(this.actors.size){this.actors.clear();this.remoteStamp++;}
    this.options.onRosterChange?.();
  }

  private receiveSnapshot(data: ArrayBuffer, delta=false): void {
    const stamp = ++this.snapshotEpoch;
    const time = this.now();
    const registration = wireDomains.get(this.domain);
    if (!registration) return;
    const seen = new Set<number>();
    const valid = visitPresenceSnapshot(data, (id, east, north, height, yaw, sequence) => {
      if (id === MASCOT_ACTOR_ID||delta&&!this.actorSamples.has(id)) return; // deltas never add AOI members
      const name = this.roster.get(id);
      if (name === undefined) return; // unknown peers are not painted
      const world = presenceLocalFootToWorld(registration, { east, north, height });
      if (!world) return;
      seen.add(id);
      let history = this.actorSamples.get(id);
      if (!history) { history = []; this.actorSamples.set(id, history); }
      pushPresenceSample(history, { ...world, yaw, seq: sequence, time });
    });
    if (!valid) return;
    // A snapshot is a full interest-set replacement. A peer outside AOI
    // is not a ghost avatar at its last location, even if roster remains.
    for (const id of this.actorSamples.keys()) if (!delta&&!seen.has(id)) {
      this.actorSamples.delete(id); this.actorPose.delete(id); if(this.actors.delete(id))this.remoteStamp++;
    }
    for (const [id, history] of this.actorSamples) {
      if (!history.length) { this.actorSamples.delete(id); continue; }
      let pose = this.actorPose.get(id);
      if (!pose) { pose = { east: 0, north: 0, height: 0, yaw: 0 }; this.actorPose.set(id, pose); }
      samplePresencePose(history, time, pose);
      const name = this.roster.get(id);
      if (name === undefined) continue;
      const old=this.actors.get(id);
      if(!old||old.name!==name||old.east!==pose.east||old.north!==pose.north||old.height!==pose.height||old.yaw!==pose.yaw){
        this.actors.set(id, { id, name, east: pose.east, north: pose.north, height: pose.height, yaw: pose.yaw });this.remoteStamp++;
      }
    }
    if (stamp === this.snapshotEpoch) {
      // Drop actors whose latest snapshot no longer contains them.
      for (const id of [...this.actors.keys()]) {
        if (!this.actorSamples.has(id) || !this.roster.has(id)) {if(this.actors.delete(id))this.remoteStamp++;}
      }
    }
  }

  // ------------------------------------------------------------- pose publish

  /** Host publishes the local foot each frame (client-led motion). */
  sample(active: boolean, east: number, north: number, height: number, yaw: number, ready = true): void {
    // Retire an unsent deep press on any intervening movement/readiness loss,
    // even if the player later returns to the same coordinates before POLL.
    const pending=this.poll?.pendingDeep,q=pending?.context.foot;
    if(q&&(!active||!ready||this.legacyTransportLocked||east!==q.east||north!==q.north||height!==q.height||yaw!==q.yaw))this.poll!.pendingDeep=undefined;
    this.publishReady = ready && !this.legacyTransportLocked;
    if (active && this.publishReady && this.transfer.pending() === 0) {
      this.local.east = east;
      this.local.north = north;
      this.local.height = height;
      this.local.yaw = yaw;
    }
    if (this.inRoom === active) return;
    this.inRoom = active;
    if (active) this.scheduleConnection();
    else { this.resetRetry(); this.teardown(true); }
  }

  update(dt: number): void {
    if(this.tour.stale()){this.tour.disconnect();this.recoverAuthority();return;}
    if (!this.socket && !this.poll) return;
    if(this.haveId && (this.legacyTransport.needsRecovery()||this.undergroundMotion.needsRecovery())) {
      this.publishReady=false;
      this.recoverAuthority();
      return;
    }
    this.environment.update();
    this.sendPose(dt);
  }

  private sendPose(dt: number, force = false, fresh = false): boolean {
    if(this.workshop.busy()){if(!force)return false;this.workshop.clear();}
    const active = this.socket;
    if (!this.haveId || !this.publishReady || this.legacyTransportLocked || this.transfer.pending() > 0 || (!this.poll && active?.readyState !== OPEN)) return false;
    this.remaining -= dt;
    const fastPoll=this.poll&&(fastInteriorPollMotion(this.domain,this.clientLed,this.guestHandshake.mode()==='persistent')||
       this.clientLed&&this.nativeD07CandidateSupported&&this.domain==='weiyang-hub'&&this.nativeD07NarrowAt(this.local));
    const interval = this.poll&&!fastPoll ? pollSampleIntervalSeconds : sampleInterval;
    if (!this.poll && (active?.bufferedAmount ?? 0) > maximumBufferedBytes) return false;
    // An empty idle tick reserved no wire bandwidth. Rephase the existing
    // WS slot on the first changed local sample, never <100ms after an
    // actual send. The original body, quantization and authority checks
    // still run below. Legacy, POLL and sustained motion keep their cadence.
    const p=this.parkedSample,q=this.local;
    const wakeIdle=!force&&!this.poll&&this.remaining>0&&p&&
      (q.east!==p.east||q.north!==p.north||q.height!==p.height||q.yaw!==p.yaw)&&
      this.now()-this.lastPoseSentAt>=sampleInterval*1000;
    if (!force && this.remaining > 0 && !wakeIdle) return false;
    if (!force&&!wakeIdle) this.remaining = this.remaining > -interval ? this.remaining+interval : interval;
    this.parkedSample=undefined;
    const registration = wireDomains.get(this.domain);
    // No collision work for render frames that cannot send. Forced actions
    // always certify again, before the stationary dedupe or event dispatch.
    const foot=this.options.certifyOutgoingFoot?this.options.certifyOutgoingFoot(this.domain,this.local):this.local;
    const wire = foot&&registration&&worldFootToPresenceLocal(registration,foot);
    if (!wire || !foot || !Number.isFinite(foot.yaw)) return false;
    writePresencePose({ ...wire, yaw: foot.yaw }, this.seq, this.outgoing);
    const position = this.outgoing.getUint32(2, true);
    const heightYaw = this.outgoing.getUint32(6, true);
    const changed = position !== this.lastPosition || heightYaw !== this.lastHeightYaw;
    if (force && !fresh && !changed && this.now() - this.lastPoseSentAt < 500) return true;
    // Overnight/orbit preparation requires a fresh certified foot at the server.
    // Preserve stationary dedupe elsewhere, including ordinary guide/pickup.
    const activePreparationHeartbeat = !force && !changed && !this.moving &&
      this.visibility() === 'visible' && this.now() - this.lastPoseSentAt >= 1000 &&
      (this.nativeIcePuzzleSupported&&this.domain==='town'&&palaceScope(this.local)||this.domain==='town'&&this.guestHandshake.mode()==='persistent'&&(['lever','harvest','solstice'] as const).some(r=>atIcePalaceRite(r,this.local,2))||this.zodiac.read()?.sites.some(s => s.resting && (s.preparationKind === 'overnight' || s.preparationKind === 'orbit'))||
        this.d07Joint?.actuating===true||this.d07Service?.actuating===true||this.d09Expedition?.actuating===true||this.d09Fleet?.gate?.actuating===true||this.nativeD07ServiceCandidateSupported&&this.domain==='weiyang-hub'&&this.nativeD07NarrowAt(this.local));
    if (!force && !changed && !this.moving && !activePreparationHeartbeat) {
      // A quantization/blocked-foot miss on the expedited probe may not
      // re-arm it every render frame. Wait for the next original tick.
      if(!wakeIdle&&!this.poll&&this.clientLed&&this.candidateMotion)this.parkedSample=p?Object.assign(p,q):{...q};
      return false;
    }
    if (this.poll) this.poll.pendingState = this.outgoing.buffer.slice(0);
    else {
      try { active!.send(this.outgoing.buffer.slice(0) as ArrayBuffer); }
      catch { this.connectionLost(); return false; }
    }
    // Only an actual forced publication starts a new sampling interval.
    if (force||wakeIdle) this.remaining = interval;
    this.seq = (this.seq + 1) & 65535;
    this.moving = changed && this.lastPosition !== -1;
    this.lastPosition = position;
    this.lastHeightYaw = heightYaw;
    this.lastPoseSentAt = this.now();
    // Only changed, ordinary protected-interior footsteps trigger a bounded
    // immediate HTTP exchange. A forced positional action still uses the
    // ordered state-before-event queue, and a slow/stalled poll never bursts.
    const channel=this.poll;
    if(fastPoll&&channel&&!force&&changed&&!channel.inFlight&&channel.session&&
       (channel.lastFlushAt===undefined||this.lastPoseSentAt-channel.lastFlushAt>=sampleInterval*1000-1))
      void this.flushPoll(channel);
    return true;
  }

  // ---------------------------------------------------------------- events

  sendEvent(bytes: string | Uint8Array): boolean {
    if (!this.haveId) return false;
    if (this.poll) {
      if(isSpaceMissionAction(bytes))this.poll.outEvents=this.poll.outEvents.filter(e=>!isSpaceMissionAction(e));
      pushPollEvent(this.poll.outEvents, bytes);
      return true;
    }
    const active = this.socket;
    if (active?.readyState !== OPEN || active.bufferedAmount > maximumBufferedBytes) return false;
    try { active.send(bytes); return true; }
    catch { this.connectionLost(); return false; }
  }

  sendChat(text: string, scope:'near'|'town'='town'): boolean {
    return this.sendEvent(JSON.stringify({ type: 'chat', scope, text }));
  }

  requestFireworks(): boolean {
    return this.sendEvent(JSON.stringify({ type: 'event', kind: 'fireworks', seed: 1, theme: 'ice-blue' }));
  }

  requestBellStart(): boolean {
    return this.sendEvent(JSON.stringify({ type: 'event', kind: 'bell-start' }));
  }

  get zodiacActivity(){return this.haveId&&this.guestHandshake.mode()==='persistent'?this.zodiac.read():undefined;}
  requestZodiacAction(intent:ZodiacIntent):boolean{
    if(!this.haveId||this.guestHandshake.mode()!=='persistent'||this.transfer.pending()||this.legacyTransportLocked||
      this.options.allowZodiacAction?.(intent)!==true||!this.zodiac.permits(intent,true)||!this.sendPose(0,true))return false;
    return this.sendEvent(JSON.stringify({type:'event',kind:'zodiac-star-action',domainRevision:this.domainRevision,intent}));
  }

  /** Server-owned domain transfer; only an 'accepted' result ever moves us. */
  requestWorldDomainTransfer(targetDomain: string): Promise<WorldDomainTransferReply> {
    if (!validDomainId(targetDomain) || !this.knownDomains.has(targetDomain) || !wireDomains.has(targetDomain)) {
      return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'unknown-domain' });
    }
    if (this.legacyTransportLocked) return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'transport-owned-motion' });
    if (this.transfer.pending() > 0) return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'transfer-in-flight' });
    // Refresh the exact source record immediately before the request. WS
    // preserves frame order; POLL processes pendingState before events.
    // Thereafter no new source record races the server's commit CAS.
    if (!this.sendPose(0, true)) return Promise.resolve({ kind: 'rejected', requestId: '', reason: 'source-pose-not-ready' });
    return this.requestTransferCommit(targetDomain);
  }

  /** Protected arrival consumes the original server record, NOT a new
   * client-led pedestrian sample or an interpolated flight camera point. */
  requestProtectedArrival(expected: ProtectedArrival): Promise<WorldDomainTransferReply> {
    const reject=(reason:string)=>Promise.resolve({kind:'rejected' as const,requestId:'',reason});
    const current=this.protectedArrival;
    if (!this.haveId || this.guestHandshake.mode()!=='persistent' || !sameProtectedArrival(current,expected)
      || !current || current.sourceDomain!==this.domain || current.sourceRevision!==this.domainRevision
      || !this.legacyTransportLocked) return reject('protected-arrival-not-current');
    if (!this.knownDomains.has(current.targetDomain)||!wireDomains.has(current.targetDomain)) return reject('unknown-domain');
    if (this.transfer.pending()>0) return reject('transfer-in-flight');
    if (this.options.allowProtectedArrival?.(current)!==true) return reject('protected-target-not-prepared');
    // The old mounted flight/wing authority already owns the accepted source
    // record. Do not force a new walk pose, even on POLL.
    if (this.poll) this.poll.pendingState=undefined;
    return this.requestTransferCommit(current.targetDomain);
  }

  private requestTransferCommit(targetDomain:string): Promise<WorldDomainTransferReply> {
    return this.transfer.request(targetDomain).then(reply => {
      // Timeout is ambiguous: the server may already have committed. Recover
      // via the original durable guest/resume handshake, never client rollback.
      if (reply.kind === 'rejected' && ['timeout','domain-mismatch','invalid-accepted-result'].includes(reply.reason) && this.haveId && this.active) this.connectionLost();
      return reply;
    });
  }

  // ---------------------------------------------------------------- polling

  private stopPoll(sendLeave: boolean): void {
    if (this.pollRetryTimer !== undefined) clearTimeout(this.pollRetryTimer);
    this.pollRetryTimer = undefined;
    const channel = this.poll;
    this.poll = undefined;
    if (!channel) return;
    if (channel.timer !== undefined) clearInterval(channel.timer);
    if (sendLeave && channel.session) {
      void this.fetchImpl(this.presenceOrigin() + POLL_LEAVE_URL, {
        method: 'POST', headers: { 'x-presence-session': channel.session }, keepalive: true,
      }).catch(() => { /* offline leave: server recycles on poll timeout */ });
    }
  }

  private retryPollLater(): void {
    if (this.pollRetryTimer !== undefined || !this.active) return;
    this.pollRetryTimer = setTimeout(() => {
      this.pollRetryTimer = undefined;
      if (this.active && !this.poll && !this.socketJoined) void this.startPoll();
    }, 2000);
  }

  private feedPollMessages(payload: unknown): boolean {
    const messages = parsePollMessages(payload);
    if (!messages) return false;
    this.receivingFrom = 'poll';
    try {
      for (const message of messages) {
        if (message.t === 'text') this.receive(message.d);
        else this.receive(base64ToArrayBuffer(message.d));
      }
    } finally { this.receivingFrom = 'ws'; }
    return true;
  }

  private pollDeadline(){
    // Bound headers and body reads before the server's 10 s idle reaper.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    return {signal:controller.signal, dispose:()=>clearTimeout(timer)};
  }

  private async pollJoin(channel: NonNullable<FormalPresenceClient['poll']>): Promise<boolean> {
    let deadline:ReturnType<FormalPresenceClient['pollDeadline']>|undefined;
    try {
      await this.guestHandshake.ensure();
      if (this.poll !== channel || this.socketJoined) return false;
      deadline=this.pollDeadline();
      const response = await this.fetchImpl(this.presenceOrigin() + POLL_JOIN_URL, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal:deadline.signal,
        body: JSON.stringify({
          name: this.getName(), ...(this.options.allowCableRide?{cableDockHints:true,cableScene:true}:{}),
          ...(this.worldResumeToken ? { resumeToken: this.worldResumeToken } : {}),
        }),
      });
      if (!response.ok) return false;
      const data = await response.json() as { session?: unknown };
      if (typeof data.session !== 'string' || this.poll !== channel) return false;
      channel.session = data.session;
      if (!this.feedPollMessages(data)) return false;
      this.setStatus('polling');
      return this.haveId;
    } catch { return false; }
    finally { deadline?.dispose(); }
  }

  private async startPoll(): Promise<void> {
    if (this.poll || !this.active) return;
    const channel: NonNullable<FormalPresenceClient['poll']> = {
      session: '', timer: undefined, inFlight: false, outEvents: [],
    };
    this.poll = channel;
    if (!await this.pollJoin(channel) || this.poll !== channel) {
      if (this.poll === channel) this.poll = undefined;
      this.retryPollLater();
      return;
    }
    channel.timer = setInterval(() => { void this.flushPoll(channel); }, pollIntervalMs);
  }

  private async flushPoll(channel: NonNullable<FormalPresenceClient['poll']>): Promise<void> {
    if (channel.inFlight || this.poll !== channel || !channel.session) return;
    channel.inFlight = true;channel.lastFlushAt=this.now();
    const state = channel.pendingState;
    channel.pendingState = undefined;
    const events = channel.outEvents;
    channel.outEvents = [];
    const requestStartedAt = this.now();
    const deadline = this.pollDeadline();
    let delivered=false;
    try {
      const response = await this.fetchImpl(this.presenceOrigin() + POLL_URL, {
        method: 'POST', signal:deadline.signal,
        headers: { 'content-type': 'application/json', 'x-presence-session': channel.session },
        body: buildPollBody(state, events),
      });
      if (this.poll !== channel) return;
      if (response.status === 401 || response.status === 410) {
        // Session recycled: replay safe events and re-join the room.
        requeuePollEvents(channel.outEvents, retryablePollEvents(events).filter(e=>!isSpaceMissionAction(e)));
        channel.outEvents = retryablePollEvents(channel.outEvents).filter(e=>!isSpaceMissionAction(e));
        this.workshop.clear();this.x01SeatView=undefined;this.spaceMission.disconnect();this.skyDream.reset();this.zodiac.disconnect();this.originalSnowWalls.disconnect();
        this.transfer.disconnect();
        channel.session = '';
        this.haveId = false;
        if (!await this.pollJoin(channel) && this.poll === channel) {
          this.stopPoll(false);
          this.retryPollLater();
        }
        return;
      }
      if (!response.ok) throw new Error('poll failed');
      const payload: unknown = await response.json();
      const elapsed = this.now() - requestStartedAt;
      if (Number.isFinite(elapsed) && elapsed >= 0) {
        this.pollRttSamples.push(elapsed);
        if (this.pollRttSamples.length > 120) this.pollRttSamples.shift();
      }
      if (this.poll === channel && !this.feedPollMessages(payload)) throw new Error('invalid poll messages');
      delivered=this.poll===channel;
    } catch {
      if (this.poll === channel) {
        this.workshop.clear();
        requeuePollEvents(channel.outEvents, retryablePollEvents(events).filter(e=>!isSpaceMissionAction(e)));
        channel.outEvents = retryablePollEvents(channel.outEvents).filter(e=>!isSpaceMissionAction(e));
      }
    } finally {
      deadline.dispose(); channel.inFlight = false;
      const pendingPump=channel.pendingPump;channel.pendingPump=undefined;
      if(delivered&&pendingPump&&this.poll===channel&&!deadline.signal.aborted){
        const intent=takeOriginalPumpPress(pendingPump,this.undergroundPump,{domain:this.domain,revision:this.domainRevision,session:channel.session,now:this.now(),foot:this.local});
        if(intent)this.requestUndergroundPump(intent);
      }
      const pendingDeep=channel.pendingDeep;channel.pendingDeep=undefined;
      if(delivered&&pendingDeep&&this.poll===channel&&!channel.inFlight&&!deadline.signal.aborted&&this.selfId!==null){
        const intent=takeOriginalDeepPress(pendingDeep,this.undergroundDeepGameplay,{domain:this.domain,revision:this.domainRevision,session:channel.session,peerId:this.selfId,now:this.now(),foot:this.local});
        if(intent)this.requestUndergroundDeepGameplay(intent);
      }
      // Resume from the network task instead of waiting for another renderer-delayed tick.
      if(deadline.signal.aborted&&this.poll===channel&&channel.session){
        if(channel.timer!==undefined)clearInterval(channel.timer);
        channel.timer=setInterval(()=>void this.flushPoll(channel),pollIntervalMs);
        queueMicrotask(()=>void this.flushPoll(channel));
      }
    }
  }
}

export { presenceRecordBytes, presenceMaxVisible, writePresencePose, visitPresenceSnapshot, pushPresenceSample, samplePresencePose };
export type { PresencePose, PresenceSample, WorldDomainTransferReply };
