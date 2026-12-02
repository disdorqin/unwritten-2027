import type { Scene } from 'three';
import { GOAL_A_DOMAINS } from './alien-world/core/goal-a-domains.js';
import type { TerrainLod } from './alien-world/core/index.js';
import { blocked } from './alien-world/core/terrain-handoff.js';
import { supportAtRegion } from './alien-world/geometry/goal-a-region.js';
import { createGoalADomainHost } from './alien-world/geometry/goal-a-domain-host.js';
import type { AcceptedDomainSnapshot } from './goal-b-weiyang-runtime.js';

export type GoalAFoot = Readonly<{ east: number; north: number; height: number }>;
export type GoalAFormalViewerHostOptions = Readonly<{ lod?: TerrainLod }>;
export type GoalAFormalViewerHostState = Readonly<{
  accepted?: AcceptedDomainSnapshot;
  mountedDomain?: string;
  ready: boolean;
  failure?: string;
  disposed: boolean;
}>;

/**
 * Ordinary-viewer lifecycle for the four existing GA21 domains. It consumes
 * accepted snapshots only; it never creates presence, identity, authorization,
 * transfer completion or story state.
 */
export function createGoalAFormalViewerHost(scene: Scene, options: GoalAFormalViewerHostOptions = {}) {
  if (!scene) throw new TypeError('A target Three.js scene is required.');
  const lod = options.lod ?? 2;
  let disposed = false;
  let accepted: AcceptedDomainSnapshot | undefined;
  let active: ReturnType<typeof createGoalADomainHost> | undefined;
  let failure: string | undefined;
  let transition = 0;

  function unmount() {
    const previous = active;
    active = undefined;
    const root = previous?.currentScene()?.root;
    if (root) scene.remove(root);
    previous?.dispose();
  }
  function currentScene() { return active?.currentScene(); }
  function current(): GoalAFormalViewerHostState {
    return Object.freeze({ accepted, mountedDomain: currentScene()?.domain.id, ready: !!currentScene(), failure, disposed });
  }
  function readyInfo() { return active?.ready(); }

  async function applyAcceptedSnapshot(snapshot: AcceptedDomainSnapshot | undefined): Promise<boolean> {
    if (disposed) return false;
    if (snapshot === undefined) {
      // Disconnect removes rendered resources but keeps the revision watermark.
      transition++;
      unmount(); failure = undefined;
      return true;
    }
    if (!snapshot || typeof snapshot.domainId !== 'string' || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) return false;
    if (accepted && snapshot.revision < accepted.revision) return false;
    if (accepted && snapshot.revision === accepted.revision && snapshot.domainId !== accepted.domainId) return false;
    const same = accepted?.revision === snapshot.revision && accepted.domainId === snapshot.domainId;
    accepted = Object.freeze({ domainId: snapshot.domainId, revision: snapshot.revision });
    const domain = GOAL_A_DOMAINS.find(candidate => candidate.id === snapshot.domainId);
    if (!domain) {
      transition++; unmount(); failure = undefined;
      return true;
    }
    if (same && currentScene()?.domain.id === domain.id) return true;

    const generation = ++transition;
    unmount(); failure = undefined;
    const candidate = createGoalADomainHost(lod);
    const result = candidate.prepare(domain.id, lod);
    if (generation !== transition || disposed) { candidate.dispose(); return false; }
    if (result.status !== 'ready') {
      candidate.dispose(); failure = result.status === 'failed' ? result.reason : 'host disposed during prepare';
      return false;
    }
    const mounted = candidate.currentScene();
    if (!mounted || mounted.domain.id !== domain.id) { candidate.dispose(); failure = 'prepared scene/domain mismatch'; return false; }
    active = candidate;
    scene.add(mounted.root);
    return true;
  }

  /** Move only in short local steps over real support slabs/GA21 fine terrain. */
  function stepAtFoot(foot: GoalAFoot, east: number, north: number): GoalAFoot | undefined {
    const mounted = currentScene();
    if (!mounted || ![foot?.east, foot?.north, foot?.height, east, north].every(Number.isFinite)) return;
    const distance = Math.hypot(east - foot.east, north - foot.north);
    if (distance > .35 + 1e-8) return;
    const { bounds } = mounted.domain;
    const steps = Math.max(1, Math.ceil(distance / .04));
    let cursor = { east: foot.east, north: foot.north, height: foot.height };
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, x = foot.east + (east - foot.east) * t, z = foot.north + (north - foot.north) * t;
      if (x < bounds.minEast || x > bounds.maxEast || z < bounds.minNorth || z > bounds.maxNorth) return;
      const support = supportAtRegion(mounted, x, z, { footHeight: cursor.height, maxRise: .22, maxDrop: .35 });
      if (!support || blocked(mounted.colliders, { east: x, north: z, height: support.height }, .28, 1.7, true, .22)) return;
      cursor = { east: x, north: z, height: support.height };
    }
    return Object.freeze(cursor);
  }

  /** Return-anchor proximity yields an intent only; server resolves and accepts the transfer. */
  function returnIntent(foot: GoalAFoot) {
    const host = active, mounted = currentScene();
    if (disposed || !host || !mounted || ![foot?.east, foot?.north, foot?.height].every(Number.isFinite)) return { kind: 'unavailable' as const };
    const result = host.returnAt(foot.east, foot.north, foot.height);
    if (result.status !== 'candidate-return') return result.status === 'not-at-return'
      ? { kind: 'out-of-reach' as const, distance: result.distance }
      : { kind: 'unavailable' as const };
    return Object.freeze({ kind: 'request-transfer' as const, sourceDomain: result.domainId,
      targetDomain: 'weiyang-hub' as const, authority: 'server-required' as const,
      anchorId: result.anchorId, terrainRevision: result.terrainRevision });
  }

  function dispose() {
    if (disposed) return;
    disposed = true; transition++; unmount(); failure = undefined;
  }

  return Object.freeze({ applyAcceptedSnapshot, stepAtFoot, returnIntent, current, readyInfo, dispose });
}

