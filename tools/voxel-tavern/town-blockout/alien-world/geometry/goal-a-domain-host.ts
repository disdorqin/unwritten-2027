import { GOAL_A_DOMAINS, type GoalADomainManifest } from '../core/goal-a-domains.js';
import { createGoalARegionScene, supportAtRegion, type GoalARegionScene } from './goal-a-region.js';
import type { TerrainLod } from '../core/index.js';
import {blocked} from '../core/terrain-handoff.js';

export type GoalADomainHostReady = Readonly<{
  domainId: GoalADomainManifest['id'];
  planetId: GoalADomainManifest['planetId'];
  terrainRevision: string;
  bounds: GoalADomainManifest['bounds'];
  entry: Readonly<{ id: string; east: number; north: number; height: number; yaw: number }>;
  return: Readonly<{ id: string; east: number; north: number; height: number; yaw: number }>;
  visualChunks: number;
  supportChunks: number;
}>;
export type GoalADomainHostState = 'idle' | 'ready' | 'failed' | 'disposed';
export type GoalADomainPrepareResult =
  | Readonly<{ status: 'ready'; info: GoalADomainHostReady }>
  | Readonly<{ status: 'failed'; reason: string }>
  | Readonly<{ status: 'disposed' }>;
export type GoalADomainReturnResult =
  | Readonly<{ status: 'candidate-return'; domainId: string; anchorId: string; terrainRevision: string; east: number; north: number; height: number }>
  | Readonly<{ status: 'not-at-return'; domainId: string; distance: number }>
  | Readonly<{ status: 'not-ready' | 'disposed' }>;

/**
 * Goal-A local candidate lifecycle for total-control review. It owns one mounted
 * terrain/POI scene, but deliberately does not call viewer, transfer, Presence,
 * respawn, persistence or multiplayer authorities.
 */
export function createGoalADomainHost(defaultLod: TerrainLod = 8) {
  let state: GoalADomainHostState = 'idle';
  let mounted: GoalARegionScene | undefined;
  let descriptor: GoalADomainHostReady | undefined;
  let failure = '';

  function infoFor(scene: GoalARegionScene): GoalADomainHostReady {
    const { domain, sampler } = scene;
    const entrySupport = supportAtRegion(scene, domain.entry.east, domain.entry.north);
    const returnSupport = supportAtRegion(scene, domain.return.east, domain.return.north);
    if (!entrySupport || !returnSupport) throw new Error('entry/return anchors lack mounted support');
    return Object.freeze({
      domainId: domain.id, planetId: domain.planetId, terrainRevision: domain.terrainRevision,
      bounds: domain.bounds,
      entry: Object.freeze({ ...domain.entry, height: entrySupport.height }),
      return: Object.freeze({ ...domain.return, height: returnSupport.height }),
      visualChunks: scene.terrain.length, supportChunks: scene.supportChunks.length,
    });
  }

  function prepare(domainId: string, lod: TerrainLod = defaultLod, signal?: AbortSignal): GoalADomainPrepareResult {
    if (state === 'disposed') return Object.freeze({ status: 'disposed' });
    const domain = GOAL_A_DOMAINS.find((candidate) => candidate.id === domainId);
    if (!domain) {
      failure = `unknown Goal-A domain: ${domainId}`;
      state = mounted ? 'ready' : 'failed';
      return Object.freeze({ status: 'failed', reason: failure });
    }
    let next: GoalARegionScene | undefined;
    try {
      next = createGoalARegionScene(domain, lod, signal);
      const nextDescriptor = infoFor(next);
      const old = mounted;
      mounted = next; descriptor = nextDescriptor; failure = ''; state = 'ready';
      old?.dispose();
      return Object.freeze({ status: 'ready', info: nextDescriptor });
    } catch (error) {
      next?.dispose();
      failure = error instanceof Error ? error.message : String(error);
      state = mounted ? 'ready' : 'failed';
      return Object.freeze({ status: 'failed', reason: failure });
    }
  }

  function ready(): GoalADomainHostReady | undefined { return descriptor; }
  function currentScene(): GoalARegionScene | undefined { return mounted; }
  function returnAt(east: number, north: number, height: number, radius = 1.25): GoalADomainReturnResult {
    if (state === 'disposed') return Object.freeze({ status: 'disposed' });
    if (!mounted || !descriptor || state !== 'ready') return Object.freeze({ status: 'not-ready' });
    if (![east, north, height, radius].every(Number.isFinite) || radius <= 0)
      return Object.freeze({ status: 'not-at-return', domainId: descriptor.domainId, distance: Number.POSITIVE_INFINITY });
    const distance = Math.hypot(east - descriptor.return.east, north - descriptor.return.north);
    // A return needs an actually grounded foot, not a floating coordinate.
    const support = supportAtRegion(mounted,east,north,{footHeight:height,maxRise:.1,maxDrop:.1});
    if(distance>Math.min(radius,1.25)||!support||Math.abs(support.height-height)>.1||blocked(mounted.colliders,{east,north,height:support.height},.32,1.7,true,.32))
      return Object.freeze({ status: 'not-at-return', domainId: descriptor.domainId, distance });
    return Object.freeze({ status: 'candidate-return', domainId: descriptor.domainId, anchorId: descriptor.return.id,
      terrainRevision: descriptor.terrainRevision, east, north, height: support.height });
  }
  function dispose() {
    if (state === 'disposed') return;
    mounted?.dispose(); mounted = undefined; descriptor = undefined; state = 'disposed';
  }
  return Object.freeze({ prepare, ready, currentScene, returnAt, dispose, getState: () => state, getFailure: () => failure });
}
