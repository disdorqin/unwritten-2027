import type { Scene } from 'three';
import {
  createGoalBWeiyangScene,
  type GoalBWeiyangSceneOptions,
} from './goal-b-weiyang-scene.js';
import {
  createAcceptedDomainSceneMount,
  type AcceptedDomainSnapshot,
} from './goal-b-weiyang-runtime.js';
import { goalBExpeditionHubDomain, goalBExpeditionReachMetres } from './goal-b-expedition-transfer-adapter.js';

type WeiyangScene = Awaited<ReturnType<typeof createGoalBWeiyangScene>>;
type WeiyangFoot = Readonly<{ east: number; north: number; height: number }>;
type WeiyangDeck = keyof WeiyangScene['decks'];

import {validElevatorPresentation,type ElevatorPresentation} from '../../../src/shared/goal-b-elevator-wire';
export type GoalBWeiyangViewerHostOptions = Readonly<{
  scene?: GoalBWeiyangSceneOptions;
  /** Injection seam for deterministic host tests; production defaults to the canonical scene. */
  createScene?: () => WeiyangScene | Promise<WeiyangScene>;
}>;

/**
 * Ordinary-viewer adapter for the existing Weiyang scene. It only mounts,
 * moves, and presents local activities while the server-accepted domain
 * snapshot is the hub. Target selection returns an intent; it never opens a
 * gate, authorizes travel, writes a ship log, or reveals locked truth text.
 */
export function createGoalBWeiyangViewerHost(hostScene: Scene, options: GoalBWeiyangViewerHostOptions = {}) {
  const create = options.createScene ?? (() => createGoalBWeiyangScene(options.scene));
  const mount = createAcceptedDomainSceneMount(hostScene, goalBExpeditionHubDomain, create);

  function liveScene(): WeiyangScene | undefined {
    const status = mount.status();
    if (!status.mounted || status.accepted?.domainId !== goalBExpeditionHubDomain ||
        status.accepted.revision < 0) return;
    return mount.mountedResource();
  }

  async function applyAcceptedDomain(state: AcceptedDomainSnapshot | undefined) {
    return mount.applyAcceptedState(state);
  }

  function step(foot: WeiyangFoot, east: number, north: number, deck: WeiyangDeck) {
    const scene = liveScene();
    if (!scene) return;
    return scene.step(foot, east, north, deck);
  }

  /** Resolve the accepted foot to the closest authored deck; never infer a deck from a client target. */
  function stepAtHeight(foot: WeiyangFoot, east: number, north: number) {
    const scene = liveScene();
    if (!scene || !Number.isFinite(foot?.height)) return;
    const deck = (Object.entries(scene.decks) as [WeiyangDeck, { height: number }][])
      .sort((a, b) => Math.abs(a[1].height - foot.height) - Math.abs(b[1].height - foot.height))[0];
    if (!deck || Math.abs(deck[1].height - foot.height) > .08) return;
    return scene.step(foot, east, north, deck[0]);
  }

  /** Select one of the six registered landing domains at the physical console. */
  function canUseExpeditionConsole(foot: WeiyangFoot) {
    const scene = liveScene();
    if (!scene || ![foot?.east, foot?.north, foot?.height].every(Number.isFinite)) {
      return false;
    }
    const consoleFoot = scene.expeditionPort.consoleApproach;
    return Math.abs(foot.height - consoleFoot.height) <= .08 &&
      Math.hypot(foot.east - consoleFoot.east, foot.north - consoleFoot.north, foot.height - consoleFoot.height) <= goalBExpeditionReachMetres &&
      scene.walkableAt(foot.east, foot.north, 'middle', .28);
  }

  function selectExpeditionTarget(foot: WeiyangFoot, targetDomain: string) {
    const scene = liveScene();
    if (!scene || ![foot?.east, foot?.north, foot?.height].every(Number.isFinite)) {
      return { kind: 'unavailable' as const };
    }
    const target = scene.expeditionPort.directory.flatMap(gate => gate.targets)
      .find(candidate => candidate.domainId === targetDomain);
    if (!target) return { kind: 'invalid-target' as const };
    const onConsoleApproach = canUseExpeditionConsole(foot);
    if (!onConsoleApproach) return { kind: 'out-of-reach' as const };
    if (!scene.selectExpeditionTargetDomain(targetDomain)) return { kind: 'invalid-target' as const };
    return Object.freeze({ kind: 'request-transfer' as const, domainId: target.domainId,
      planetId: target.planetId, label: target.label, sourceDomain: goalBExpeditionHubDomain,
      targetDomain: target.domainId, authority: 'server-required' as const });
  }

  /** Return only from the authored physical throat; the server still decides and resolves the landing. */
  function selectReturnTarget(foot: WeiyangFoot) {
    const scene = liveScene();
    if (!scene || ![foot?.east, foot?.north, foot?.height].every(Number.isFinite)) {
      return { kind: 'unavailable' as const };
    }
    const anchor = scene.expeditionPort.anchor;
    const dx = foot.east - anchor.east, dz = -(foot.north - anchor.north);
    const localEast = dx * Math.cos(anchor.yaw) - dz * Math.sin(anchor.yaw);
    const localSouth = dx * Math.sin(anchor.yaw) + dz * Math.cos(anchor.yaw);
    const atThroat = Math.abs(localEast) <= 1.35 && localSouth >= .9 && localSouth <= 5.8 &&
      Math.abs(foot.height - anchor.height) <= .08 &&
      scene.walkableAt(foot.east, foot.north, 'middle', .28);
    if (!atThroat) return { kind: 'out-of-reach' as const };
    return Object.freeze({ kind: 'request-transfer' as const, sourceDomain: goalBExpeditionHubDomain,
      targetDomain: 'town' as const, authority: 'server-required' as const });
  }

  /** A UI may display these microgames as local-only; none can change story/transfer state. */
  function activitySnapshot() {
    const scene = liveScene();
    if (!scene) return;
    return Object.freeze({
      navigation: scene.navigationActivity.snapshot(),
      equipment: scene.diagnosticActivity.snapshot(),
      lifeBand: scene.lifeBandActivities.snapshot(),
      authority: 'local-only' as const,
    });
  }

  function status() {
    return Object.freeze({ ...mount.status(), ready: !!liveScene(),
      expeditionTargets: liveScene()?.expeditionPort.directory.flatMap(gate => gate.targets).length ?? 0 });
  }

  let presentedScene:WeiyangScene|undefined,frameKey='';
  function presentElevator(frame:ElevatorPresentation){
   const scene=liveScene();if(!scene||!validElevatorPresentation(frame))return false;
   const key=JSON.stringify(frame);if(presentedScene===scene&&frameKey===key)return true;
   const ring=scene.ring;if(!ring.restoreElevatorDock(frame.deck))return false;
   if(frame.target){
    if(frame.occupied){
     if(!ring.boardPassenger({...ring.center,height:ring.decks[frame.deck].height})||!ring.requestElevatorDeck(frame.target))return false;
    }else if(!ring.callElevatorDeck(frame.target))return false;
    for(let s=frame.elapsed;s>1e-8;){const dt=Math.min(.25,s);ring.advanceElevator(dt);s-=dt;}
   }
   presentedScene=scene;frameKey=key;return true;
  }
  function elevatorApproach(foot:WeiyangFoot){
   const scene=liveScene();if(!scene)return;
   const ring=scene.ring,d=(['lower','middle','upper'] as const).find(d=>Math.abs(scene.decks[d].height-foot.height)<=.025);
   if(!d||!scene.walkableAt(foot.east,foot.north,d))return;
   const dx=Math.abs(foot.east-ring.center.east),dn=foot.north-ring.center.north;
   if(dx<=1.22&&Math.abs(dn)<=1.22)return {deck:d,kind:'car' as const};
   if(dx<=1.3&&dn>=-3.4&&dn<=-2.42)return {deck:d,kind:'call' as const};
  }
  return Object.freeze({ applyAcceptedDomain, step, stepAtHeight,presentElevator,elevatorApproach, atDockingApproach:(p:WeiyangFoot)=>liveScene()?.atDockingApproach(p)===true, canUseExpeditionConsole, selectExpeditionTarget, selectReturnTarget, activitySnapshot, status,
    dispose: () => mount.dispose() });
}
