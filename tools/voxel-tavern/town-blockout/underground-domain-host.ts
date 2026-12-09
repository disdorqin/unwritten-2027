import { Group, Vector3 } from 'three';
import {surveyGoalACaveWallSites} from './goal-a-cave-wall-sites.js';
import { resolveUndergroundShaftRegistration } from '../../../src/presence/underground-shaft-registration.js';
import { undergroundCampPickaxe,resolveUndergroundCampPickaxeSite,type UndergroundCampPickaxeResult } from '../../../src/shared/underground-camp-pickaxe.js';
import { createUndergroundMineLayout, type UndergroundMineSpec } from './underground-mine-layout';
import { mountUndergroundMineDomain } from './underground-domain-scene';
import { createUndergroundCampRemains } from './underground-camp-remains';
import {
  createUndergroundCampOfferings, undergroundCampOfferingLighting,
} from './underground-camp-offerings';
import { surveyZa31CraterWinch } from './town-za31-crater-winch';
import type { mountWestCraterRoad } from './town-za22-crater-road';
import type { AcceptedUndergroundWaterSnapshot } from '../../../src/shared/town-c-water-snapshot-port.js';
import type { UndergroundWater90OreVisual } from './town-c2-underground-water-minus90.js';
import { resolveR30ShaftContract } from './town-c-r30-shaft-contract.js';
import {createR30FirstShaftPort} from './town-c-r30-first-shaft.js';
import {r30DeepFrames,r30DeepLocalFeet,r30DeepWorldFeet,r30DepthLinks,r30DeepRoomProposals} from './town-c-r30-deep-layer-contract.js';
import {createR30DeepHost} from './town-c-r30-deep-host.js';
import type {R30PumpHouseBridge} from './town-c-r30-pump-port.js';
import {mountR30InterlayerLift,r30InterlayerLiftSite,splitR30LiftAperture,sampleR30InterlayerRide,r30InterlayerRiderView,type R30InterlayerRide} from './town-c-r30-interlayer-lift.js';
import {createR30C2Consumer,type R30DeepRoomPort} from './town-c-r30-c2-consumer.js';
import {createR30OreActions} from './town-c-r30-ore-actions.js';
import {createR30CrystalHost,type R30CrystalBridge} from './town-c-r30-crystal-host.js';
import {makeR30CrystalFrame} from './town-c-r30-crystal-support.js';
import {r30GateSwitchBlocks} from './underground-crystal-gate.js';
import {mountR30HorseSeat,type R30HorseSeatBridge} from './town-c-r30-horse-seat.js';
import {createR30DeepAssembly,type R30DeepAssemblyBridge,r30LinkDomain} from './town-c-r30-deep-assembly.js';
import {mountR30ThinWallArt} from './town-c-r30-thin-wall-art.js';
import {mountR30ReturnBay} from './town-c-r30-return-bay.js';
import {mountU36FirstMineDressing} from './town-c-r36-first-mine-dressing';
import {mountProductionReturnShaft} from './town-c-r30-return-shaft-production';
import {r30ReturnRelocationCandidate as returnPlan} from './town-c-r30-return-relocation-candidate';
import {mountR30MainlineHost,type R30MainlineBridge} from './town-c-r30-mainline-host.js';
import {mountR30TutorialCart,type R30TutorialCartBridge} from './town-c-r30-tutorial-cart.js';
import {mountR30ApproachStory} from './town-c-r30-approach-story.js';
import {createR30CampReceiptReader,type R30CampStoryBridge} from './town-c-r30-camp-receipts.js';
import {createR30MineAcoustics,type R30MineAudioBridge} from './town-c-r30-mine-acoustics.js';
import type {UndergroundRecoveryFireSite} from './underground-recovery-fires.js';
import type {UndergroundMiningTargetView} from '../../../src/shared/underground-mining.js';
import {surveyR30Ore} from './town-c-r30-ore-survey.js';
import {mountR30ShallowGallery} from './town-c-r30-shallow-gallery.js';
import {mountR30DeepBank} from './town-c-r30-deep-bank.js';
import {mountR30WaterReadout} from './town-c-r30-water-readout.js';
import {mountR30DeepRetreat} from './town-c-r30-deep-retreat.js';
import {mountR30CrouchRoute} from './town-c-r30-crouch-route.js';
import {mountR30MineSnow} from './town-c-r30-mine-snow.js';
import {mountR30ShallowWayfinding} from './town-c-r30-shallow-wayfinding.js';
import {surveyR30Encounters} from './town-c-r30-encounter-survey.js';
import {mountR30EncounterArt,type R30EncounterBridge} from './town-c-r30-encounter-art.js';
import {mountR30OreArt,type R30OreBridge} from './town-c-r30-ore-art.js';
import {mountR30WorkfaceDressing} from './town-c-r30-workface-dressing.js';
import { createGoalACaveDetailHost } from './goal-a-cave-detail-host.js';
import { loadGoalACaveDetailTemplates, type LoadedGoalACaveDetails } from './goal-a-cave-detail-loader.js';
import type { GoalACaveDetailLayer } from './underground-cave-detail-set.js';

type Road = ReturnType<typeof mountWestCraterRoad>;
type Mine = ReturnType<typeof createUndergroundMineLayout>;
type Point = Readonly<{ east: number; north: number; height: number }>;

/** The B-01 certified first-mine spec (worked fixture of the domain-scene suite). */
export const undergroundMineSpec: UndergroundMineSpec = {
  pool: { length: 4, width: 6, depth: 1.2, shaftAperture: { width: 2, length: 2 } },
  shoreLength: 8,
  gallery: { length: 20, drop: 1, railGauge: 1, railWidth: .08 },
  collapse: { length: 3, width: 1.2, height: 1.3 },
  camp: { length: 10, side: 'right', extension: 5, openBackForExpansion: true, crystalGate: true, thinWalls:true,supportAnnex:true,returnBay:true,runningMainline:true },
  walker: { radius: .27, standingHeight: 1.8, crouchingHeight: 1.1, maxGrade: .2 },
};

/** Certified B-01 registration values: the crater lives in the town's west domain,
 * the mine landing is its own domain, and the depth line sits between them. */
export const undergroundCraterDomainId = 'west';
export const undergroundMineLanding: Point & Readonly<{ domainId: string }> =
  { domainId: 'underground/mine', east: -119, north: 189, height: -90 };
const shaftDepthLine = -73;
const winchHorizontalReach = .7;
const winchVerticalReach = .3;
const craterDepth = 35;

/**
 * Build the shaft survey from the mounted west route: the road's live rim anchor,
 * its surveyed winch operation foot, and the certified mine landing. Returns
 * undefined when the mounted winch survey cannot be taken (nothing to register).
 */
export function buildUndergroundShaftSurvey(road: Road) {
  const winch = surveyZa31CraterWinch(road);
  if (!winch) return undefined;
  const { anchor } = road;
  return {
    crater: {
      domainId: undergroundCraterDomainId,
      fixtureRim: { east: 0, north: 0, height: 0, yaw: 0 },
      liveRim: { east: anchor.east, north: anchor.north, rimHeight: anchor.rimHeight, yaw: anchor.yaw },
    },
    fixtureShaftFoot: { east: 0, north: 0, height: -craterDepth, yaw: 0 },
    liveWinchFoot: {
      domainId: undergroundCraterDomainId, ...winch.useFoot,
      horizontalReach: winchHorizontalReach, verticalReach: winchVerticalReach,
    },
    mineLanding: undergroundMineLanding,
    depthLine: shaftDepthLine,
  } as const;
}

/**
 * Registration port backed by the mounted geometry itself: the shaft foot must
 * sit on the crater floor the surface reports, the winch foot must be the one
 * the mounted route surveyed, and the mine pool must be the certified landing
 * at the layout's own pool level. Anything else stays unregistered.
 */
export function createUndergroundRegistrationPort(road: Road, mine: Mine) {
  const winch = surveyZa31CraterWinch(road);
  return {
    supportsFoot(role: 'shaft' | 'winch' | 'mine-pool', foot: Point & Readonly<{ domainId: string }>) {
      if (role === 'shaft') {
        if (foot.domainId !== undergroundCraterDomainId) return false;
        const height = road.heightAt(foot.east, foot.north);
        return height !== undefined && Math.abs(height - foot.height) < .01;
      }
      if (role === 'winch') {
        if (!winch || foot.domainId !== undergroundCraterDomainId) return false;
        return Math.abs(foot.east - winch.useFoot.east) < 1e-6 &&
          Math.abs(foot.north - winch.useFoot.north) < 1e-6 &&
          Math.abs(foot.height - winch.useFoot.height) < 1e-6;
      }
      return foot.domainId === undergroundMineLanding.domainId &&
        foot.east === undergroundMineLanding.east &&
        foot.north === undergroundMineLanding.north &&
        foot.height === undergroundMineLanding.height &&
        mine.anchors.poolLanding[1] === undergroundMineLanding.height;
    },
    acceptsShaftHandoff(connection: Readonly<{
      shaftFoot: Point; firstFallLanding: Point; depthLine: number;
    }>) {
      const { anchor } = road;
      return connection.depthLine === shaftDepthLine &&
        Math.abs(connection.shaftFoot.east - anchor.east) < 1e-6 &&
        Math.abs(connection.shaftFoot.north - anchor.north) < 1e-6 &&
        Math.abs(connection.shaftFoot.height - (anchor.rimHeight - craterDepth)) < 1e-6 &&
        connection.firstFallLanding.east === undergroundMineLanding.east &&
        connection.firstFallLanding.north === undergroundMineLanding.north &&
        connection.firstFallLanding.height === undergroundMineLanding.height;
    },
  };
}

/**
 * Viewer-side bridge for the interactive camp (batch 3). The domain host
 * owns camp state (offerings, relic catalogue, pickaxe grant); the viewer
 * owns the body: footing, sitting, aim and announcements.
 */
export type UndergroundCampBridge = Readonly<{
  now(): number;
  readWorldFoot(): Point | undefined;
  sit(roomId: string): boolean;
  stand(roomId: string): boolean;
  onSeatedChange(active: boolean): void;
  isAimingAt(world: Point): boolean;
  showPickupNotice(): void;
  onRested(roomId: string): void;
  /** The existing per-profile grantToolOnce receipt; no separate inventory.
   * The legacy viewer omits this port until A supplies the presence route. */
  storyReceipts?:R30CampStoryBridge;
  /** Only the explicitly legacy mine room may use the old session-local tool. */
  legacyPickaxeAllowed?:()=>boolean;
  pickaxeReceipt?:Readonly<{
    read():Readonly<{playerId:string;domainId:string;claimed:boolean}>|undefined;
    claim(playerId:string,siteId:typeof undergroundCampPickaxe.siteId):Promise<UndergroundCampPickaxeResult>;
  }>;
  /**
   * Lamp authority seam (ruling 2026-11-22): the single lamp ledger lives
   * with the shaft-head lamp room on the presence side; the camp holds no
   * inventory. The viewer supplies the read from its presence state; while
   * it is unsupplied the offering honestly resolves as 'no-lamp'.
   */
  readLampHeld?: () => boolean;
  /** Called after a successful offering so presence can record placement. */
  onLampPlaced?: () => void;
}>;

/**
 * The underground domain host (branch window C, round 1): resolves the shaft
 * registration against the mounted west route and mounts the certified mine
 * domain scene. It owns no movement, E handling or teleport authority — entry
 * crossings stay with the descent driver and the presence handoff. When the
 * registration is not ready the mine stays unmounted and the result says why;
 * nothing is force-mounted. Light is never granted from render state: the
 * light reader reports the camp offerings state (batch 3) — niches light
 * only through an accepted offering, and without a camp bridge it reports
 * no lit niches and no budget, so camp lamps stay dark.
 */
export function mountUndergroundDomainHost(options: Readonly<{
  /** Optional demand gate for first construction of hidden remote rooms only. */
  deferRemoteHostsUntil?: () => boolean;
  parent: Group; road: Road; campBridge?: UndergroundCampBridge;
  returnShaftRide?:Pick<Parameters<typeof mountProductionReturnShaft>[0],'read'|'now'>;
  /** Accepted movement/Presence foot only, never inferred from camera height. */
  readAcceptedDomainFoot?:()=> (Point&Readonly<{domainId:string}>)|undefined;
  crystalBridge?:R30CrystalBridge;
  horseSeatBridge?:R30HorseSeatBridge;
  mainlineBridge?:R30MainlineBridge;
  /** Original two-push U7 authority; distinct from the U19 freight route. */
  tutorialCartBridge?:R30TutorialCartBridge;
  /** Residual public light budget AFTER headlamp, camp and other consumers. */
  readIntroLightBudget?:()=>number;
  /** Original U-13 recovery registration and self contact receipt.
   * No heal request or health value is authored by this scene. */
  audioBridge?:R30MineAudioBridge;
  recoveryBridge?:Readonly<{
    acceptsSite(site:UndergroundRecoveryFireSite):boolean;
    readContact():Readonly<{fireId:string;layer:string;foot:Point}>|undefined;
  }>;
  oreBridge?:R30OreBridge;
  encounterBridge?:R30EncounterBridge;
  /** Sole existing mining authority's accepted layer snapshot. */
  readAcceptedMiningTargets?:()=>readonly UndergroundMiningTargetView[]|undefined;
  /** C2 scene roots and A/total-control room/mouth acceptance. */
  deepAssemblyBridge?:R30DeepAssemblyBridge;
  /** Actual pinned C2 source; room/route acceptance comes from A. */
  deepRooms?:R30DeepRoomPort;
  /** Browser visual adapter; defaults on in a browser, remains inert in headless tests. */
  enableCaveDetails?:boolean;
  /** C2 certifies its actual roof opening; C certifies the upper mesh cut.
   * The existing transport authority supplies the accepted trip and clock. */
  interlayerRide?:Readonly<{read:()=>R30InterlayerRide|undefined;now:()=>number;lowerOpeningCertified:()=>boolean;readPlayerId?:()=>string|undefined}>;
  /** Production water loop (batch 103, interface aligned to C2's fix
   * round): the mine presence room relays the single presence-side
   * tonight() snapshot; the host forwards the raw snapshot reader
   * plus the scene's display parameters into the scene adapter,
   * which validates the snapshot via the certified port (single
   * validation point). Absent bridge (or no snapshot yet) leaves
   * the scene's baseline untouched. */
  pumpHouseBridge?:R30PumpHouseBridge;
  waterBridge?: Readonly<{
    readWaterSnapshot?: () => AcceptedUndergroundWaterSnapshot | undefined;
    highWaterOffsetM?: number;
    oreVisuals?: readonly UndergroundWater90OreVisual[];
  }>;
}>) {
  const { parent, road } = options;
  const campBridge = options.campBridge;
  const survey = buildUndergroundShaftSurvey(road);
  if (!survey) return { kind: 'unregistered', reason: 'winch-survey' } as const;
  const mine = createUndergroundMineLayout(undergroundMineSpec);
  const registration = resolveUndergroundShaftRegistration(
    survey, createUndergroundRegistrationPort(road, mine));
  if (registration.kind !== 'ready') return { kind: 'unregistered', reason: registration.kind } as const;

  // Batch 3 camp state, owned here: offerings drive the light reader, so a
  // lamp offered at a niche lights that niche through the scene's own sync.
  // The lamp itself answers to the single lamp ledger (lamp room, presence
  // side — ruling 2026-11-22): the bridge reads whether this session holds
  // a lamp, and while that read is unsupplied the offering honestly
  // resolves as 'no-lamp'. The camp never keeps a lamp inventory.
  let toLocal: ((world: Point) => readonly [number, number, number] | undefined) | undefined;
  let toWorldPoint: ((local: readonly [number, number, number]) => Point | undefined) | undefined;
  let offerings: ReturnType<typeof createUndergroundCampOfferings> | undefined;
  let nicheEmpties = new Set<string>();
  if (campBridge) {
    const data = createUndergroundCampRemains({
      mine, camp: undergroundMineSpec.camp, walker: undergroundMineSpec.walker,
    });
    const niches = data.memorial.niches.map(({ id, hasSpentLamp }) => ({ id, hasSpentLamp }));
    data.dispose();
    nicheEmpties = new Set(niches.filter((niche) => !niche.hasSpentLamp).map((niche) => niche.id));
    offerings = createUndergroundCampOfferings(niches);
  }
  const storyReceipts=campBridge?.storyReceipts?createR30CampReceiptReader(campBridge.storyReceipts,nicheEmpties,()=>options.readAcceptedDomainFoot?.()):undefined;
  const recordedRelics = new Set<string>();
  let pickaxeTaken = false;
  const pickaxeReceipt=campBridge?.pickaxeReceipt;
  const usePickaxeReceipt=()=>!!pickaxeReceipt&&campBridge?.legacyPickaxeAllowed?.()!==true;
  function readPickaxeReceipt(){
    const s=pickaxeReceipt?.read(),f=options.readAcceptedDomainFoot?.();
    if(!s||!f||s.domainId!==undergroundMineLanding.domainId||f.domainId!==s.domainId||
      typeof s.playerId!=='string'||!s.playerId.trim()||typeof s.claimed!=='boolean'||![f.east,f.north,f.height].every(Number.isFinite))return;
    return s;
  }
  // Only an acknowledged, in-flight grant may hide the tool while the
  // corresponding receipt stream catches up. Different profiles cannot
  // inherit that local presentation suppression.
  let acknowledgedPickaxePlayer:string|undefined;
  function availablePickaxe(){
    if(!usePickaxeReceipt())return !pickaxeTaken;
    const s=readPickaxeReceipt();if(!s)return false;
    if(acknowledgedPickaxePlayer!==s.playerId)acknowledgedPickaxePlayer=undefined;
    return !s.claimed&&acknowledgedPickaxePlayer!==s.playerId;
  }

  const readLights = () => {
    if(storyReceipts)return storyReceipts.lights();
    if (!offerings) {
      return { litNicheIds: new Set<string>(), extraCampLightCount: 0, remainingBudget: 0 };
    }
    const snap = offerings.snapshot();
    const used = snap.litNicheIds.length + snap.extraCampLightCount;
    return {
      litNicheIds: new Set(snap.litNicheIds),
      extraCampLightCount: snap.extraCampLightCount,
      remainingBudget: Math.max(0, undergroundCampOfferingLighting.visibleLightLimit - used),
    };
  };

  let mineSeated=false;
  const campRuntime = campBridge && offerings ? {    actions: {
      promptRange: 1.15,
      restAfterMs: 2500,
      now: campBridge.now,
      readFooting: () => {
        // Default town startup mounts the mine while viewer.ts's player x/n/
        // ground lexical bindings are still in their initialization phase.
        // A camp has no authorized footing before the rigid transform exists;
        // an early synchronous sync() must not kill the entire town entry.
        if (!toLocal) return undefined;
        if(storyReceipts){const foot=options.readAcceptedDomainFoot?.();return storyReceipts.read()&&foot?toLocal(foot):undefined}
        if(usePickaxeReceipt()){
          const f=options.readAcceptedDomainFoot?.();
          return f?.domainId===undergroundMineLanding.domainId?toLocal(f):undefined;
        }
        let foot: Point | undefined;
        try { foot = campBridge.readWorldFoot(); }
        catch (error) {
          // This is strictly an initialization-time signal, NOT a general
          // exception swallowing policy. All other host/camp bugs propagate.
          if (error instanceof ReferenceError &&
              /^Cannot access '(?:x|n|ground)' before initialization$/.test(error.message)) {
            return undefined;
          }
          throw error;
        }
        return foot ? toLocal(foot) : undefined;
      },
      sit: (room: { id: string }) => campBridge.sit(room.id),
      stand: (room: { id: string }) => campBridge.stand(room.id),
      setSeatedAmbience: (active: boolean) => {mineSeated=active;campBridge.onSeatedChange(active)},
      onRested: (room: { id: string }) => campBridge.onRested(room.id),
      lookAtBowl: (bowl: { position: readonly [number, number, number] }) => {
        const world = toWorldPoint?.(bowl.position);
        return world !== undefined && campBridge.isAimingAt(world);
      },
      ...(storyReceipts?{readBowlKnown:()=>storyReceipts.read()?.bowlKnown===true}:{}),
      recordRelic: (entry: { id: string }) => {
        if(storyReceipts)return storyReceipts.recordBowl(entry.id);
        if (recordedRelics.has(entry.id)) return 'already-recorded' as const;
        recordedRelics.add(entry.id);
        return 'recorded' as const;
      },
      canOfferLamp: (nicheId: string) =>
        storyReceipts?storyReceipts.canOffer(nicheId):nicheEmpties.has(nicheId) && !(offerings?.snapshot().litNicheIds.includes(nicheId) ?? false),
      offerLamp: (nicheId: string) => {
        if(storyReceipts)return storyReceipts.offerLamp(nicheId);
        const offered = offerings?.offerLamp(
          nicheId, () => campBridge.readLampHeld?.() === true).kind === 'offered';
        if (offered) campBridge.onLampPlaced?.();
        return offered;
      },
    },
    pickaxe: {
      available: availablePickaxe,
      receiptDriven: !!pickaxeReceipt,
      aimedAt: (point: readonly [number, number, number]) => {
        const world = toWorldPoint?.(point);
        return world !== undefined && campBridge.isAimingAt(world);
      },
      claim: async (siteId: string) => {
        if (siteId !== undergroundCampPickaxe.siteId) return 'rejected' as const;
        if(pickaxeReceipt&&usePickaxeReceipt()){
          const s=readPickaxeReceipt();
          if(!s)return 'rejected' as const;
          if(s.claimed||acknowledgedPickaxePlayer===s.playerId)return 'already-granted' as const;
          const result=await pickaxeReceipt.claim(s.playerId,undergroundCampPickaxe.siteId);
          const current=readPickaxeReceipt();
          if(current?.playerId!==s.playerId)return 'rejected' as const;
          if(result!=='granted'&&result!=='already-granted')return 'rejected' as const;
          acknowledgedPickaxePlayer=s.playerId;
          return result;
        }
        if (pickaxeTaken) return 'already-granted' as const;
        pickaxeTaken = true;
        return 'granted' as const;
      },
      showPickupNotice: () => campBridge.showPickupNotice(),
    },
  } : undefined;

  // Batch 4: crystal gate + recovery fire. The gate stage reader is
  // supplied so the gate geometry mounts; it reports 'closed' until the
  // encounter-gated gate authority (mine encounter + crystal domain) is
  // wired — that authority, not this reader, owns advancement. The one
  // recovery fire is the layout's certified campfire anchor; contact
  // confirmation belongs to the server vitals, so the ring never claims
  // contact from the client. Ore points are NOT supplied: the certified
  // distribution itself reports its production points missing, and this
  // host does not invent them.
  const yawAxis = new Vector3(0, 1, 0);
  const rotateLocal = (local: readonly [number, number, number]) =>
    new Vector3(local[0], local[1], local[2]).applyAxisAngle(yawAxis, road.anchor.yaw);
  const poolRotated = rotateLocal(mine.anchors.poolLanding);
  const rootPosition = new Vector3(
    undergroundMineLanding.east - poolRotated.x,
    undergroundMineLanding.height - poolRotated.y,
    -undergroundMineLanding.north - poolRotated.z);
  const worldOf = (local: readonly [number, number, number]): Point => {
    const world = rotateLocal(local).add(rootPosition);
    return { east: world.x, north: -world.z, height: world.y };
  };
  const campFireWorld = worldOf(mine.anchors.campRecovery.position);
  const localPickaxe=resolveUndergroundCampPickaxeSite(mine,undergroundMineSpec.camp);
  const pickaxeContract=localPickaxe?{siteId:localPickaxe.id,domainId:undergroundMineLanding.domainId,
   aim:worldOf(localPickaxe.aim),approach:worldOf(localPickaxe.approach),
   // Server checks horizontal tool position and actual floor datum, not
   // the height of the head lying on the table.
   site:{domainId:undergroundMineLanding.domainId,...worldOf([localPickaxe.aim[0],localPickaxe.approach[1],localPickaxe.aim[2]])}}:undefined;
  const recoverySite:UndergroundRecoveryFireSite={
    fire:{id:'fire/camp-recovery',point:{layer:undergroundMineLanding.domainId,...campFireWorld},
      healPerSecond:6,recovery:true},
    radius:2.5,tone:'warm',
  };
  function readRecoveryContact(){
    const bridge=options.recoveryBridge;
    if(bridge?.acceptsSite(recoverySite)!==true)return;
    const accepted=options.readAcceptedDomainFoot?.(),s=bridge.readContact();
    if(!s||!accepted||accepted.domainId!==recoverySite.fire.point.layer||
       s.layer!==accepted.domainId||s.fireId!==recoverySite.fire.id||
       ![accepted.east,accepted.north,accepted.height,s.foot.east,s.foot.north,s.foot.height].every(Number.isFinite)||
       Math.hypot(s.foot.east-accepted.east,s.foot.north-accepted.north,s.foot.height-accepted.height)>.25)return;
    return {fireId:s.fireId,layer:s.layer};
  }
  const recoveryRuntime = {
    sites:[recoverySite],
    supportsFire:()=>true, // physical authored anchor, not authority registration
    readConfirmedContact:readRecoveryContact,
  };
  let crystalHost:ReturnType<typeof createR30CrystalHost>|undefined;
  const readGateStage = () => crystalHost?.stage()??'closed';

  // Water loop consumption (interface aligned to C2's fix round): the
  // host forwards the bridge's raw snapshot reader as the adapter's
  // AcceptedWaterReader, plus the scene's display parameters; the
  // adapter validates the snapshot via the certified port (single
  // validation point — the host does not pre-validate). The high-water
  // rise defaults to C2's fixture value (1 m) until the scene
  // difference verification certifies a layout datum.
  const waterRuntime = options.waterBridge ? {
    highWaterOffsetM: options.waterBridge.highWaterOffsetM ?? 1,
    readAcceptedWater: () => options.waterBridge?.readWaterSnapshot?.(),
    oreVisuals: options.waterBridge.oreVisuals,
  } : undefined;

  const mounted = mountUndergroundMineDomain({
    parent, registration, mine,
    camp: undergroundMineSpec.camp, walker: undergroundMineSpec.walker,
    // The mine's local frame rides the crater fixture frame (the road anchor yaw);
    // no separate certified mine yaw exists in the registry yet.
    mineYaw: road.anchor.yaw,
    acceptsMineGeometry: placement =>
      placement.domainId === undergroundMineLanding.domainId &&
      placement.landing.height === undergroundMineLanding.height &&
      placement.localPool[1] === undergroundMineLanding.height,
    readLights,
    campRuntime,
    recoveryRuntime,
    readGateStage,
    ...(waterRuntime ? { waterRuntime } : {}),
  });
  if (mounted.kind !== 'ready') return { kind: 'unregistered', reason: mounted.kind } as const;
  const caveDetails=createGoalACaveDetailHost();
  const caveUnregister=new Map<GoalACaveDetailLayer,Readonly<{target:Group;unregister:()=>void}>>();
  let caveAssets:LoadedGoalACaveDetails|undefined,caveDisposed=false;
  // Wall sites are surveyed once per mounted root, never per frame.
  function registerCaveLayer(layer:GoalACaveDetailLayer,target:Group|undefined){
    const current=caveUnregister.get(layer);
    if(!target){current?.unregister();caveUnregister.delete(layer);return}
    if(current?.target===target)return;
    current?.unregister();
    const [pose,...additional]=surveyGoalACaveWallSites(layer,target);
    const unregister=pose?caveDetails.register(layer,target,{...pose,additional}):()=>undefined;
    caveUnregister.set(layer,{target,unregister});
  }
  // The -90 crystal pocket is a separate mounted domain, not the mine root.
  if(options.enableCaveDetails!==false&&typeof window!=='undefined'){
    void loadGoalACaveDetailTemplates().then((loaded)=>{
      if(caveDisposed){loaded.dispose();return}
      caveAssets=loaded;caveDetails.setTemplates(loaded.templates);
    }).catch(()=>undefined); // Missing static asset leaves the existing scene unchanged.
  }
  // World -> mine-local passage query, for the movement host: the layout's own
  // queryPassage decides floor, clearance and crouch, never a guessed height.
  const originW = mounted.toWorld([0, 0, 0]);
  const basisXW = mounted.toWorld([1, 0, 0]);
  const basisZW = mounted.toWorld([0, 0, 1]);
  const thinWalls=mountR30ThinWallArt(mounted.group,worldOf,mine.expansion?.hasThinWalls===true);
  const returnShaft=options.returnShaftRide&&mine.hasReturnBay?mountProductionReturnShaft({road,mine:mounted.group,parent,installMineCut:mounted.installReturnBayCut,...options.returnShaftRide}):undefined;
  const disposeU36Art=options.enableCaveDetails!==false ? mountU36FirstMineDressing(mounted.group,!!returnShaft) : undefined;
  const returnBay=mountR30ReturnBay(mounted.group,mine.hasReturnBay&&!returnShaft,worldOf);
  let openThinWalls:ReadonlySet<string>=new Set();
  let interlayerLift:ReturnType<typeof mountR30InterlayerLift>|undefined;
  let shallowGallery:ReturnType<typeof mountR30ShallowGallery>|undefined;
  let deepBank:ReturnType<typeof mountR30DeepBank>|undefined;
  let waterReadout:ReturnType<typeof mountR30WaterReadout>|undefined;
  let approachStory:ReturnType<typeof mountR30ApproachStory>|undefined;
  let workfaceDressing:ReturnType<typeof mountR30WorkfaceDressing>|undefined;
  let horseSeat:Extract<ReturnType<typeof mountR30HorseSeat>,{kind:'ready'}>|undefined;
  const gateLayout=mine.expansion?.gate;
  const gateWinchLocal=gateLayout&&[gateLayout.position[0]-gateLayout.width/2-.28,gateLayout.position[1],gateLayout.position[2]-.78] as const;
  function queryMineClearance(east:number,north:number,radius:number,bodyHeight:number){
    if (!originW || !basisXW || !basisZW) return undefined;
    const dx = east - originW.east, dn = north - originW.north;
    const bxE = basisXW.east - originW.east, bxN = basisXW.north - originW.north;
    const bzE = basisZW.east - originW.east, bzN = basisZW.north - originW.north;
    const localX = dx * bxE + dn * bxN;
    const localZ = dx * bzE + dn * bzN;
    if(mounted.wreck?.blocks(localX,localZ,radius))return;
    if(returnShaft&&localX<-2.27&&returnPlan.rooms.some(r=>localX>=r.minX-radius&&localX<=r.maxX+radius&&localZ>=r.minZ-radius&&localZ<=r.maxZ+radius)){
      const q=returnShaft.room.passageAt(localX,localZ,radius,bodyHeight);return q?{...q,zone:'gallery' as const,encounter:false}:undefined;
    }
    const passage=mine.queryPassage(localX, localZ, radius,
      bodyHeight,readGateStage(),openThinWalls,!!returnShaft);
    if(passage&&workfaceDressing?.kind==='ready'&&workfaceDressing.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    // The camp's real furnishings (including R30 hearth) own their collision
    // locally. Keep the original passage metadata when the standing capsule fits.
    if(passage?.zone==='camp'&&!mounted.camp?.queryPassage(localX,localZ,
      radius,bodyHeight))return;
    if(passage&&horseSeat?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&gateWinchLocal&&r30GateSwitchBlocks(localX-gateWinchLocal[0],passage.floor-gateWinchLocal[1],localZ-gateWinchLocal[2],radius,bodyHeight))return;
    if(passage&&thinWalls.blocks(localX,localZ,radius))return;
    if(passage&&mounted.workbay?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&mounted.supportAnnex?.blocksRearStorage(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&mounted.galleryArt?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&approachStory?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&shallowGallery?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&deepBank?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&waterReadout?.blocks(localX,localZ,passage.floor,radius,bodyHeight))return;
    if(passage&&interlayerLift?.blocks(undergroundMineLanding.domainId,{east,north,height:passage.floor}))return;
    return passage;
  }
  approachStory=mountR30ApproachStory(mounted.group,{enabled:mine.expansion?.deepWorks===true,frames:mounted.galleryArt?.frames??[],toWorld:worldOf,
    support:(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return q?.waterDepth===0?q.floor:undefined},
    readAcceptedFoot:options.readIntroLightBudget?options.readAcceptedDomainFoot:undefined,readRemainingLightBudget:options.readIntroLightBudget});
  shallowGallery=mountR30ShallowGallery(mounted.group,(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01},mine.expansion?.deepWorks===true);
  const shallowWayfinding=mine.expansion?.deepWorks?mountR30ShallowWayfinding(mounted.group,shallowGallery,(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01}):undefined;
  deepBank=mountR30DeepBank(mounted.group,(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01},mine.expansion?.deepWorks===true);
  waterReadout=mine.expansion?.deepWorks?mountR30WaterReadout(mounted.group,deepBank):undefined;
  const tutorialCart=mine.expansion?.deepWorks?mountR30TutorialCart({parent,toWorld:worldOf,bridge:options.tutorialCartBridge,
    supports:(p,r,h)=>{const q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01}}):undefined;
  let tutorialLastFrame=performance.now();
  const mainline=mine.expansion?.hasRunningMainline?mountR30MainlineHost({parent,worldOf,bridge:options.mainlineBridge,
    supports:(p,r,h)=>{const q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01}}):undefined;
  function passageAt(east:number,north:number,posture:'standing'|'crouching'='standing'){
    if(posture!=='standing'&&posture!=='crouching')return undefined;
    const h=posture==='crouching'?undergroundMineSpec.walker.crouchingHeight:undergroundMineSpec.walker.standingHeight;
    const q=queryMineClearance(east,north,undergroundMineSpec.walker.radius,h);
    if(q&&tutorialCart?.kind==='ready'&&tutorialCart.blocks(east,north,q.floor,undergroundMineSpec.walker.radius,h))return;
    if(q&&mainline?.kind==='ready'&&(mainline.scene.blocks(east,north,q.floor,undergroundMineSpec.walker.radius,h)||mainline.motion.blocked(east,north,q.floor,undergroundMineSpec.walker.radius,h)||
      (mainline.prep.kind==='ready'&&mainline.prep.blocks(east,north,q.floor,undergroundMineSpec.walker.radius,h))))return;
    return q;
  }
  if(mounted.camp&&mine.expansion?.deepWorks){
    const seat=mountR30HorseSeat(mounted.group,{toWorld:worldOf,bridge:options.horseSeatBridge,
      supports:(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return q?.zone==='camp'&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01},
      readFoot:()=>{const f=options.readAcceptedDomainFoot?.();if(f?.domainId!==undergroundMineLanding.domainId)return;const q=passageAt(f.east,f.north);return q&&Math.abs(q.floor-f.height)<.025?f:undefined}});
    if(seat.kind==='ready')horseSeat=seat;
  }
  const soundSites:Parameters<typeof createR30MineAcoustics>[0][number][]=[];
  const hearth=mounted.camp?.r30Hearth.at;
  if(hearth)soundSites.push({id:'camp-hearth',kind:'hearth',point:worldOf([hearth[0],hearth[1]+.3,hearth[2]]),radius:8});
  for(const [id,x,z,radius,kind] of [
    ['pool-drip',1.6,5.7,7,'drip'],['bank-drip-1',5.8,119,9,'drip'],
    ['bank-drip-2',5.8,132,9,'drip'],['gate-rumble',0,136.5,22,'rumble']
  ] as const){
   const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,.05,.1);
   if(!q||(kind==='drip'&&q.waterDepth<=0))continue;
   soundSites.push({id,kind,point:{...p,height:q.floor+(kind==='drip'?1.25:1.0)},radius});
  }
  const acoustics=options.audioBridge?createR30MineAcoustics(soundSites,options.audioBridge,()=>options.readAcceptedDomainFoot?.(),()=>mineSeated):undefined;
  const deepRetreat=mountR30DeepRetreat(mounted.group,(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01&&!(mainline?.kind==='ready'&&mainline.scene.blocks(p.east,p.north,q.floor,r,h))},mine.expansion?.deepWorks===true);
  const crouchRoute=mountR30CrouchRoute(mounted.group,mine.crouchInterval,(x,z,posture)=>{const p=worldOf([x,-91,z]);return passageAt(p.east,p.north,posture)},mine.expansion?.deepWorks===true);
  const oreSurvey=surveyR30Ore(mounted.group,worldOf,p=>{const q=passageAt(p.east,p.north);return !!q&&q.waterDepth===0&&Math.abs(q.floor-p.height)<.01});
  const oreArt=oreSurvey.kind==='ready'?mountR30OreArt(mounted.group,oreSurvey,options.oreBridge):undefined;
  workfaceDressing=mountR30WorkfaceDressing(mounted.group,(x,z,r,h)=>{const p=worldOf([x,-91,z]),q=queryMineClearance(p.east,p.north,r,h);return q?.waterDepth===0?q.floor:undefined});
  const oreActions=oreSurvey.kind==='ready'&&oreArt&&options.oreBridge?.interaction?createR30OreActions({survey:oreSurvey,art:oreArt,bridge:options.oreBridge,interaction:options.oreBridge.interaction,
    readFoot:()=>options.readAcceptedDomainFoot?.(),supports:p=>{const q=passageAt(p.east,p.north);return !!q&&Math.abs(q.floor-p.height)<.025}}):undefined;
  const safeCenters=[campFireWorld,...(mine.supportStation?[worldOf([mine.supportStation.x,mine.supportStation.y,mine.supportStation.z])]:[])];
  const encounterSurvey=oreSurvey.kind==='ready'?surveyR30Encounters(worldOf,p=>passageAt(p.east,p.north),oreSurvey,safeCenters):undefined;
  const encounterArt=encounterSurvey?.ready?mountR30EncounterArt(mounted.group,encounterSurvey,options.encounterBridge,(e,n)=>passageAt(e,n)):undefined;
  const mineSnow=encounterSurvey?.ready?mountR30MineSnow(mounted.group,encounterSurvey.groups,(e,n)=>passageAt(e,n)):undefined;
  if (originW && basisXW && basisZW) {
    const bxE = basisXW.east - originW.east, bxN = basisXW.north - originW.north;
    const bzE = basisZW.east - originW.east, bzN = basisZW.north - originW.north;
    toLocal = (world: Point) => [
      (world.east - originW.east) * bxE + (world.north - originW.north) * bxN,
      world.height - originW.height,
      (world.east - originW.east) * bzE + (world.north - originW.north) * bzN,
    ] as const;
    toWorldPoint = (local) => mounted.toWorld(local);
  }
  // R30: publish the actual mounted shaft/room seam to B, C2 and A. This
  // report does not open the well, grant movement, or replace entry authority.
  const winch = surveyZa31CraterWinch(road);
  const shaftContract = winch ? resolveR30ShaftContract({
    registration, winch, mineYaw: road.anchor.yaw,
    toWorld: local => mounted.toWorld(local),
    supportsMineFoot: local => {
      const p = mine.queryPassage(local[0],local[2],undergroundMineSpec.walker.radius,
        undergroundMineSpec.walker.standingHeight,'closed');
      return !!p && Math.abs(p.floor-local[1]) <= .01;
    },
    supportAt: (east,north) => road.heightAt(east,north),
    lampRoom: road.lampRoom?.footprint,
  }) : { kind: 'unregistered-shaft' as const };
  // The port needs the mounted crater group; an isolated survey/fake road has
  // no group and must not be able to author the mouth seam.
  const firstShaft=road.group?createR30FirstShaftPort(road,registration):undefined;
  const registeredSeam=shaftContract.kind==='ready'&&shaftContract.deep.kind==='registered';
  interlayerLift=registeredSeam?mountR30InterlayerLift(mounted.group):undefined;
  const crystalFrame=registeredSeam?makeR30CrystalFrame(mounted.toWorld,road.anchor.yaw):undefined;
  const mineThreshold=mounted.toWorld([0,-91,139.5])!,switchLocal=gateWinchLocal??[-2.28,-91,138.02];
  const mineWinch=mounted.toWorld(switchLocal)!;
  const mineWinchAim=mounted.toWorld([switchLocal[0]+.16,switchLocal[1]+1.08,switchLocal[2]])!;
  const mineWinchApproach=mounted.toWorld([switchLocal[0]+.65,switchLocal[1],switchLocal[2]])!;
  crystalHost=createR30CrystalHost({parent,frame:crystalFrame,mineThreshold,mineWinch,mineWinchAim,mineWinchApproach,
    supportsMineThreshold:()=>!!mine.queryPassage(0,139.5,.27,1.8,'open'),
    installMouth:mounted.installCrystalMouth,bridge:options.crystalBridge,readAcceptedFoot:options.readAcceptedDomainFoot,
    supportsMineInteractionFoot:p=>{const q=passageAt(p.east,p.north);return !!q&&Math.abs(q.floor-p.height)<.025}});
  let lowerApertureOpen=false;
  const site=r30InterlayerLiftSite.aperture.lower;
  const deepHost=createR30DeepHost({parent,seamRegistered:registeredSeam,pumpBridge:options.pumpHouseBridge,
    liftAperture:options.interlayerRide?{site:{lower:site,height:0,ceiling:site.ceiling},readOpen:()=>lowerApertureOpen,
      split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN})
        .map(r=>({minE:r.minX,maxE:r.maxX,minN:r.minZ,maxN:r.maxZ}))}:undefined,
    readAcceptedWater:()=>options.waterBridge?.readWaterSnapshot?.(),
    readAcceptedFoot:options.readAcceptedDomainFoot,
    blocks:(domain,point,radius)=>interlayerLift?.blocks(domain,point,radius)===true||deepAssembly.blocksLayerBoundary(domain,point,radius)});
  const c2Consumer=options.deepRooms&&!options.deepAssemblyBridge?createR30C2Consumer(options.deepRooms,deepHost):undefined;
  const deepBridge=c2Consumer?.bridge??options.deepAssemblyBridge;
  const deepAssembly=createR30DeepAssembly({parent,seamRegistered:registeredSeam,
    bridge:deepBridge,readAcceptedFoot:options.readAcceptedDomainFoot,
    supportsSecondMine:p=>deepHost.supportsArrival('underground/mine-2',p),secondMineMouthReady:mouth=>deepHost.acceptsMouth(mouth)});
  // Existing viewer already invokes mounted.sync()/dispose(). Preserve its
  // entry point and lifecycle, even before A supplies accepted domain feet.
  /** Swept local move for the single public movement owner. This returns a
   * legal proposal only; no player pose or authority is changed here. */
  function resolveMineStep(from:Point,to:Readonly<{east:number;north:number}>,posture:'standing'|'crouching'){
    if(![from.east,from.north,from.height,to.east,to.north].every(Number.isFinite))return;
    const distance=Math.hypot(to.east-from.east,to.north-from.north);
    if(distance>3)return; // a frame step, never a teleport across a wall
    const initial=passageAt(from.east,from.north,posture);
    if(!initial||Math.abs(initial.floor-from.height)>.25)return;
    const count=Math.max(1,Math.ceil(distance/.08));let previous=initial;
    for(let i=1;i<=count;i++){
      const p=passageAt(from.east+(to.east-from.east)*i/count,from.north+(to.north-from.north)*i/count,posture);
      if(!p||Math.abs(p.floor-previous.floor)>.22)return;
      previous=p;
    }
    return {foot:{...to,height:previous.floor},posture,clearance:previous.clearance,
      eyeHeight:posture==='crouching'?1.0:1.67,requiresCrouch:previous.requiresCrouch};
  }
  /** A's single domain-indexed underground floor query. The accepted
   * domain is the only selector; never infer a floor from elevation. */
  function domainPassageAt(domain:string,east:number,north:number,posture:'standing'|'crouching'='standing'){
    const foot=options.readAcceptedDomainFoot?.();
    if(!foot||foot.domainId!==domain||![foot.east,foot.north,foot.height,east,north].every(Number.isFinite)||
      (posture!=='standing'&&posture!=='crouching'))return;
    if(domain===undergroundMineLanding.domainId)return passageAt(east,north,posture);
    if(domain==='underground/crystal')return crystalHost?.passageAt(domain,east,north,posture);
    if(domain==='underground/mine-2'){
      const p=deepHost.passageAt(domain,east,north,undergroundMineSpec.walker.radius,posture==='crouching'?undergroundMineSpec.walker.crouchingHeight:undergroundMineSpec.walker.standingHeight);
      return p?{...p,requiresCrouch:p.clearance<undergroundMineSpec.walker.standingHeight}:undefined;
    }
    const q=deepAssembly.passageAt(domain,east,north,undergroundMineSpec.walker.radius,
      posture==='crouching'?undergroundMineSpec.walker.crouchingHeight:undergroundMineSpec.walker.standingHeight);
    return q?{...q,requiresCrouch:q.clearance<undergroundMineSpec.walker.standingHeight}:undefined;
  }
  type DomainFoot=Point&Readonly<{domainId:string}>;
  function probeUndergroundStep(from:DomainFoot,to:Readonly<{east:number;north:number}>,posture:'standing'|'crouching',prediction:boolean){
    const accepted=options.readAcceptedDomainFoot?.();
    if(!accepted||from.domainId!==accepted.domainId||![from.east,from.north,from.height,to.east,to.north,accepted.east,accepted.north,accepted.height].every(Number.isFinite))return;
    // A predicted pose is only local display/motion, not an action receipt.
    // Bound both ends to the latest accepted foot; delayed updates freeze
    // motion rather than minting a new server-authoritative coordinate.
    const limit=prediction?2:.025;
    if(Math.hypot(from.east-accepted.east,from.north-accepted.north,from.height-accepted.height)>limit)return;
    if(prediction&&Math.hypot(to.east-accepted.east,to.north-accepted.north)>limit)return;
    const distance=Math.hypot(to.east-from.east,to.north-from.north);
    if(distance>3)return;
    const initial=domainPassageAt(from.domainId,from.east,from.north,posture);
    if(!initial)return;
    // The registered first-fall receipt is at the water surface (-90),
    // while the real pool supports the walking body on its bed (-91.2).
    // Permit exactly a vertical settle at that accepted arrival point;
    // never waive the ordinary step height or horizontal collision.
    if(from.domainId===undergroundMineLanding.domainId&&distance<=.001&&
       Math.hypot(from.east-undergroundMineLanding.east,from.north-undergroundMineLanding.north,from.height-undergroundMineLanding.height)<=.001&&
       'zone' in initial&&initial.zone==='pool'&&'waterDepth' in initial&&typeof initial.waterDepth==='number'&&initial.waterDepth>0&&
       Math.abs(initial.floor+initial.waterDepth-from.height)<.001&&Math.hypot(from.east-accepted.east,from.north-accepted.north,from.height-accepted.height)<=.025){
      return {foot:{east:from.east,north:from.north,height:initial.floor,domainId:from.domainId},posture,clearance:initial.clearance,
       eyeHeight:posture==='crouching'?1:1.67,requiresCrouch:initial.requiresCrouch,waterSettle:true as const};
    }
    if(Math.abs(initial.floor-from.height)>.25)return;
    const count=Math.max(1,Math.ceil(distance/.08));let previous=initial;
    for(let i=1;i<=count;i++){
      const p=domainPassageAt(from.domainId,from.east+(to.east-from.east)*i/count,from.north+(to.north-from.north)*i/count,posture);
      if(!p||Math.abs(p.floor-previous.floor)>.22)return;
      previous=p;
    }
    return {foot:{...to,height:previous.floor,domainId:from.domainId},posture,clearance:previous.clearance,
      eyeHeight:posture==='crouching'?1:1.67,requiresCrouch:previous.requiresCrouch};
  }
  function resolveUndergroundStep(from:DomainFoot,to:Readonly<{east:number;north:number}>,posture:'standing'|'crouching'){
    return probeUndergroundStep(from,to,posture,false);
  }
  function predictUndergroundStep(from:DomainFoot,to:Readonly<{east:number;north:number}>,posture:'standing'|'crouching'){
    return probeUndergroundStep(from,to,posture,true);
  }
  /** Automatic posture is restricted to the original surveyed collapsed
   * gallery. A blocked standing query elsewhere (furniture, gate, wall,
   * another domain) is NOT permission to reduce the body capsule.
   * Both client prediction and server verification call this same sweep. */
  function collapsePostureAt(domain:string,east:number,north:number){
    if(domain!==undergroundMineLanding.domainId||domainPassageAt(domain,east,north,'standing'))return;
    const local=toLocal?.({east,north,height:undergroundMineLanding.height});
    if(!local||Math.abs(local[0])>.8||local[2]<mine.crouchInterval[0]-.001||local[2]>mine.crouchInterval[1]+.001)return;
    const crouched=domainPassageAt(domain,east,north,'crouching');
    return crouched?.requiresCrouch===true?crouched:undefined;
  }
  function automaticUndergroundStep(from:DomainFoot,to:Readonly<{east:number;north:number}>,prediction:boolean){
    const standing=probeUndergroundStep(from,to,'standing',prediction);
    if(standing)return standing;
    if(from.domainId!==undergroundMineLanding.domainId)return;
    const crouched=probeUndergroundStep(from,to,'crouching',prediction);
    if(!crouched)return;
    const steps=Math.max(1,Math.ceil(Math.hypot(to.east-from.east,to.north-from.north)/.08));
    let low=false;
    for(let i=0;i<=steps;i++){
      const e=from.east+(to.east-from.east)*i/steps,n=from.north+(to.north-from.north)*i/steps;
      if(domainPassageAt(from.domainId,e,n,'standing'))continue;
      if(!collapsePostureAt(from.domainId,e,n))return;
      low=true;
    }
    return low?crouched:undefined;
  }
  /** Narrow transport consumer for the sole external movement owner.
   * These are support proposals, never trip allocation or a pose commit.
   * Read the live accepted receipt, not a caller-supplied arrival coordinate. */
  function interlayerDeparture(toDomain:string){
    const port=options.interlayerRide,from=options.readAcceptedDomainFoot?.();
    if(!port||!interlayerLift||!from||!port.lowerOpeningCertified()||!deepHost.lowerApertureReady()||!mounted.hasUpperLiftAperture?.())return;
    const {upper,lower}=r30InterlayerLiftSite;
    const pair=from.domainId===upper.domainId&&toDomain===lower.domainId?[upper,lower]:
      from.domainId===lower.domainId&&toDomain===upper.domainId?[lower,upper]:undefined;
    if(!pair)return;
    const [a,b]=pair;
    const live=port.read(),cue=live&&sampleR30InterlayerRide(live,port.now());
    if(live&&(!cue||!cue.arrived))return;
    // A normal player need not hit a 2.5cm horizontal pin. Remain within
    // the real cage floor and validate their actual accepted foot, without
    // snapping it to the centre. Vertical mismatch stays strict.
    if(![from.east,from.north,from.height].every(Number.isFinite)||Math.hypot(from.east-a.foot.east,from.north-a.foot.north)>.4||Math.abs(from.height-a.foot.height)>.025)return;
    const local=domainPassageAt(a.domainId,from.east,from.north);
    if(!local||Math.abs(local.floor-from.height)>.025)return;
    const destination=b.domainId===lower.domainId?deepHost.supportsArrival(b.domainId,b.foot):
      Math.abs((passageAt(b.foot.east,b.foot.north)?.floor??Infinity)-b.foot.height)<.025;
    if(!destination)return;
    return {linkId:r30InterlayerLiftSite.id,from:{domainId:a.domainId,east:from.east,north:from.north,height:from.height},to:{domainId:b.domainId,...b.foot}};
  }
  function interlayerArrival(riderId:string,tripId:number){
    const port=options.interlayerRide,live=port?.read();
    if(!port||!live||!riderId||live.riderId!==riderId||live.id!==tripId||!sampleR30InterlayerRide(live,port.now())?.arrived)return;
    const accepted=options.readAcceptedDomainFoot?.();
    if(accepted?.domainId!==live.fromDomain)return;
    const proposal=interlayerDeparture(live.toDomain);
    const current=port.read();
    if(!proposal||!current||current.id!==live.id||current.riderId!==live.riderId||current.fromDomain!==live.fromDomain||current.toDomain!==live.toDomain||current.departedAt!==live.departedAt||current.travelMs!==live.travelMs||current.linkId!==live.linkId)return;
    return {...proposal,tripId:live.id,riderId:live.riderId};
  }
  let riderView:ReturnType<typeof r30InterlayerRiderView>;
  let remoteHostStartupAllowed=!options.deferRemoteHostsUntil;
  const undergroundStageTrace=typeof location!=="undefined"&&["localhost","127.0.0.1"].includes(location.hostname)&&new URLSearchParams(location.search).get("pStageTimeTrace")==="1";
  let undergroundStageAt=0;
  const undergroundStage=(kind:string)=>{if(!undergroundStageTrace)return;const end=performance.now(),start=undergroundStageAt;undergroundStageAt=end;if(end-start>=2)document.dispatchEvent(new CustomEvent("town-cpu-stage-trace",{detail:{kind:"underground/"+kind,start,ms:end-start}}));};
  const composed={...mounted,sync(){
    if(undergroundStageTrace)undergroundStageAt=performance.now();
    remoteHostStartupAllowed ||= options.deferRemoteHostsUntil?.()===true;
    riderView=undefined;horseSeat?.sync();approachStory?.sync();if(tutorialCart?.kind==='ready'){const t=performance.now();tutorialCart.sync();tutorialCart.update(Math.max(0,Math.min(.15,(t-tutorialLastFrame)/1000)));tutorialLastFrame=t}encounterArt?.sync();oreArt?.sync();if(mainline?.kind==='ready')mainline.sync();openThinWalls=thinWalls.sync(options.readAcceptedMiningTargets?.());
    undergroundStage("first-mine-extras");
    if(remoteHostStartupAllowed){crystalHost?.sync();registerCaveLayer("crystal-cavern",crystalHost?.mounted?.group);}
    undergroundStage("crystal-and-registration");
    mounted.sync();acoustics?.sync();waterReadout?.sync(mounted.waterOverlay?.stats());
    undergroundStage("first-mine-sync");
    if(remoteHostStartupAllowed){deepHost.sync();registerCaveLayer("deep-mine",deepHost.mounted?.group);}
    undergroundStage("second-mine-and-registration");
    if(remoteHostStartupAllowed){deepAssembly.sync();registerCaveLayer("warrior-city",deepAssembly.mountedLayerRoot("minus165"));registerCaveLayer("vault",deepAssembly.mountedLayerRoot("minus190"));}
    undergroundStage("deep-assembly");
    // When the physically connected passage is active, retain the adjacent
    // second-mine geometry without enabling its movement domain.
    if(deepHost.mounted&&deepAssembly.activeDomain()===r30LinkDomain(r30DepthLinks[0])&&deepAssembly.openLinks().includes(r30DepthLinks[0].id))
      deepHost.mounted.group.visible=true;
    interlayerLift?.showDomain(deepHost.status()==='ready'?'underground/mine-2':undefined);
    if(options.interlayerRide&&interlayerLift){
      const lower=options.interlayerRide.lowerOpeningCertified()&&deepHost.lowerApertureReady();
      const opened=lower&&mounted.installUpperLiftAperture();
      const port=options.interlayerRide,ride=port.read(),now=port.now();
      riderView=r30InterlayerRiderView(ride,now,port.readPlayerId?.(),options.readAcceptedDomainFoot?.(),opened);
      const cue=interlayerLift.present(ride,now,opened,!!riderView);
      // Receiving geometry is visual-only until the server changes domain.
      if(riderView&&riderView.height<r30InterlayerLiftSite.lower.foot.height+6&&deepHost.mounted)
        deepHost.mounted.group.visible=true;
      lowerApertureOpen=!!cue&&!cue.arrived;
      deepHost.mounted?.syncLiftAperture();
    }
    undergroundStage("interlayer-lift");
  },dispose(){disposeU36Art?.();returnShaft?.dispose();firstShaft?.dispose();caveDisposed=true;caveDetails.dispose();for(const entry of caveUnregister.values())entry.unregister();caveUnregister.clear();caveAssets?.dispose();caveAssets=undefined;horseSeat?.dispose();acoustics?.dispose();approachStory?.dispose();if(tutorialCart?.kind==='ready')tutorialCart.dispose();deepRetreat.dispose();mineSnow?.dispose();waterReadout?.dispose();crouchRoute.dispose();deepBank?.dispose();shallowWayfinding?.dispose();shallowGallery?.dispose();encounterArt?.dispose();oreArt?.dispose();workfaceDressing?.kind==='ready'&&workfaceDressing.dispose();if(mainline?.kind==='ready')mainline.dispose();returnBay.dispose();thinWalls.dispose();deepAssembly.dispose();c2Consumer?.dispose();crystalHost?.dispose();interlayerLift?.dispose();deepHost.dispose();mounted.dispose()}};
  return {
    kind: 'ready', registration, mounted:composed, passageAt, shaftContract,firstShaft,returnShaft,deepHost,interlayerLift,crystalHost,deepAssembly,thinWalls,returnBay,mainline,tutorialCart,approachStory,acoustics,soundSites,oreSurvey,oreArt,oreActions,encounterSurvey,encounterArt,mineSnow,shallowGallery,shallowWayfinding,deepBank,crouchRoute,waterReadout,deepRetreat,workfaceDressing,caveDetails:caveDetails.status,
    crouchGuidance(){const foot=options.readAcceptedDomainFoot?.();if(foot?.domainId!==undergroundMineLanding.domainId)return;const local=toLocal?.(foot);if(!local)return;const q=passageAt(foot.east,foot.north,'crouching');if(!q||Math.abs(q.floor-foot.height)>.25)return;return crouchRoute.guidance(local[0],local[2])},
    // Layout contract only. The actual city/palace receiving shells and
    // movement/presence host must approve before mounting or allowing travel.
    deepLayerContract:shaftContract.kind==='ready'&&shaftContract.deep.kind==='registered'
      ?{frames:r30DeepFrames,localFeet:r30DeepLocalFeet,worldFeet:r30DeepWorldFeet,
        links:r30DepthLinks,roomProposals:r30DeepRoomProposals,productionReady:false as const}:undefined,
    resolveMineStep,domainPassageAt,resolveUndergroundStep,predictUndergroundStep,
    resolveAutomaticUndergroundStep:(from:DomainFoot,to:Readonly<{east:number;north:number}>)=>automaticUndergroundStep(from,to,false),
    predictAutomaticUndergroundStep:(from:DomainFoot,to:Readonly<{east:number;north:number}>)=>automaticUndergroundStep(from,to,true),
    collapsePostureAt,interlayerDeparture,interlayerArrival,interlayerView:()=>riderView,
    canStandUpInDomain:(domain:string,east:number,north:number)=>domainPassageAt(domain,east,north,'standing')!==undefined,
    canStandUp:(east:number,north:number)=>passageAt(east,north,'standing')!==undefined,
    floorAt: (east: number, north: number,posture:'standing'|'crouching'='standing') => passageAt(east, north,posture)?.floor,
    toLocal: (world: Point) => toLocal?.(world),
    offeringsSnapshot: () => storyReceipts?{litNicheIds:[...storyReceipts.lights().litNicheIds],extraCampLightCount:storyReceipts.lights().extraCampLightCount}:offerings?.snapshot(),
    campFireWorld,pickaxeContract,horseSeat,recoverySite,readRecoveryContact,
  } as const;
}
