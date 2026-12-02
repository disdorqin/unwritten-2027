import type { Object3D, Scene, PerspectiveCamera } from 'three';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest.js';
import { buildGoalBFloatingGardenSharedTerrainRooms } from './goal-b-floating-garden-rooms.js';
import type { AcceptedDomainSnapshot } from './goal-b-weiyang-runtime.js';

export type GoalBGardenFoot = Readonly<{ east: number; north: number; height: number }>;
type GardenDomainId = 'alien-garden-dome' | 'alien-garden-isles';
export const GOAL_B_FORMAL_GARDEN_DOMAIN_IDS: readonly GardenDomainId[] = Object.freeze(['alien-garden-dome', 'alien-garden-isles']);
type GardenScene = Readonly<{
  surfaceAt(east: number, north: number, feet: number): Readonly<{ height: number }> | undefined;
  blocked(east: number, north: number, feet: number, radius?: number, bodyHeight?: number): boolean;
  dispose(): void;
  anchors?: Readonly<{ return: Readonly<{ east: number; north: number; height: number }> }>;
  pois?: Readonly<{ anchors: Readonly<{ return: Readonly<{ east: number; north: number; height: number }> }> }>;
}>;
type GardenRoom = Readonly<{ domainId: GardenDomainId; group: Object3D; scene: GardenScene; updateView?: (camera: PerspectiveCamera) => void }>;
type GardenRooms = Awaited<ReturnType<typeof buildGoalBFloatingGardenSharedTerrainRooms>>;

export type GoalBFormalGardenViewerHostOptions = Readonly<{
  /** Test seam for deterministic lifecycle tests; production uses the frozen GA21 builders. */
  buildRooms?: () => GardenRooms | Promise<GardenRooms>;
  maxStep?: number;
  maxRise?: number;
  maxDrop?: number;
}>;

/**
 * Formal viewer lifecycle for the two existing Goal-B 512 m garden domains.
 * It consumes already accepted snapshots only and never grants access,
 * creates Presence, or commits a transfer.
 */
export function createGoalBFormalGardenViewerHost(target: Scene, options: GoalBFormalGardenViewerHostOptions = {}) {
  if (!target) throw new TypeError('A target Three.js scene is required.');
  const buildRooms = options.buildRooms ?? (() => buildGoalBFloatingGardenSharedTerrainRooms({ environmentArt: true }));
  const maxStep = options.maxStep ?? .35, maxRise = options.maxRise ?? .22, maxDrop = options.maxDrop ?? .35;
  let disposed = false;
  let accepted: AcceptedDomainSnapshot | undefined;
  let active: { rooms: GardenRooms; room: GardenRoom } | undefined;
  let failure: string | undefined;
  let transition = 0;

  function unmount() {
    const previous = active;
    active = undefined;
    if (!previous) return;
    target.remove(previous.room.group);
    previous.rooms.dispose();
  }
  function current() {
    return Object.freeze({ accepted, mountedDomain: active?.room.domainId, ready: !!active, failure, disposed });
  }
  function readyInfo() {
    if (!active) return undefined;
    const manifest = getGoalBExpeditionManifest(active.room.domainId)!;
    const anchor = returnAnchor(active.room);
    return Object.freeze({ domainId: active.room.domainId, revision: accepted?.revision,
      bounds: manifest.bounds, origin: manifest.origin, return: anchor,
      terrainRevision: active.rooms.terrain[active.room.domainId].sampler.revision });
  }

  async function applyAcceptedSnapshot(snapshot: AcceptedDomainSnapshot | undefined): Promise<boolean> {
    if (disposed) return false;
    if (snapshot === undefined) {
      transition++; unmount(); failure = undefined;
      return true;
    }
    if (!snapshot || typeof snapshot.domainId !== 'string' || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) return false;
    if (accepted && snapshot.revision < accepted.revision) return false;
    if (accepted && snapshot.revision === accepted.revision && snapshot.domainId !== accepted.domainId) return false;
    const same = accepted?.revision === snapshot.revision && accepted.domainId === snapshot.domainId;
    accepted = Object.freeze({ domainId: snapshot.domainId, revision: snapshot.revision });
    const domainId = snapshot.domainId;
    if (!isGardenDomain(domainId)) { transition++; unmount(); failure = undefined; return true; }
    if (same && active?.room.domainId === domainId) return true;

    const generation = ++transition;
    unmount(); failure = undefined;
    let rooms: GardenRooms | undefined;
    try {
      rooms = await buildRooms();
      if (generation !== transition || disposed) { rooms.dispose(); return false; }
      const room = rooms.getRoom(domainId);
      if (!room || room.domainId !== domainId || !room.group || !room.scene) {
        rooms.dispose(); failure = 'prepared garden scene/domain mismatch'; return false;
      }
      active = { rooms, room: room as unknown as GardenRoom };
      target.add(room.group);
      return true;
    } catch (error) {
      rooms?.dispose();
      if (generation === transition && !disposed) failure = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  /** Short, collision-tested local steps over the scene's actual GA21 support. */
  function stepAtFoot(foot: GoalBGardenFoot, east: number, north: number): GoalBGardenFoot | undefined {
    const room = active?.room;
    if (!room || ![foot?.east, foot?.north, foot?.height, east, north].every(Number.isFinite)) return;
    const distance = Math.hypot(east - foot.east, north - foot.north);
    if (distance > maxStep + 1e-8) return;
    const { bounds } = getGoalBExpeditionManifest(room.domainId)!;
    const steps = Math.max(1, Math.ceil(distance / .04));
    let cursor = { east: foot.east, north: foot.north, height: foot.height };
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, x = foot.east + (east - foot.east) * t, z = foot.north + (north - foot.north) * t;
      if (x < 0 || x > bounds.width || z < 0 || z > bounds.depth) return;
      const support = room.scene.surfaceAt(x, z, cursor.height);
      if (!support || !Number.isFinite(support.height) || support.height - cursor.height > maxRise || cursor.height - support.height > maxDrop ||
          room.scene.blocked(x, z, support.height, .28, 1.7)) return;
      cursor = { east: x, north: z, height: support.height };
    }
    return Object.freeze(cursor);
  }

  /** Emits only a server-required intent at the authored return fixture. */
  function returnIntent(foot: GoalBGardenFoot) {
    const room = active?.room;
    if (disposed || !room || ![foot?.east, foot?.north, foot?.height].every(Number.isFinite)) return { kind: 'unavailable' as const };
    const anchor = returnAnchor(room);
    if (!anchor) return { kind: 'unavailable' as const };
    const distance = Math.hypot(foot.east - anchor.east, foot.north - anchor.north);
    if (distance > 2.1 || Math.abs(foot.height - anchor.height) > .55) return { kind: 'out-of-reach' as const, distance };
    return Object.freeze({ kind: 'request-transfer' as const, sourceDomain: room.domainId,
      targetDomain: 'weiyang-hub' as const, authority: 'server-required' as const,
      anchorId: `${room.domainId}:return`, terrainRevision: active!.rooms.terrain[room.domainId].sampler.revision });
  }

  function dispose() {
    if (disposed) return;
    disposed = true; transition++; unmount(); failure = undefined;
  }
  return Object.freeze({ supports: isGardenDomain, domainIds: GOAL_B_FORMAL_GARDEN_DOMAIN_IDS,
    applyAcceptedSnapshot, stepAtFoot, returnIntent, current, readyInfo,updateView:(camera:PerspectiveCamera)=>active?.room.updateView?.(camera), dispose });
}

function isGardenDomain(domainId: string): domainId is GardenDomainId {
  return domainId === 'alien-garden-dome' || domainId === 'alien-garden-isles';
}

function returnAnchor(room: GardenRoom) {
  const manifest = getGoalBExpeditionManifest(room.domainId);
  if (!manifest) return undefined;
  const sceneAnchor = room.scene.anchors?.return ?? room.scene.pois?.anchors.return;
  if (sceneAnchor) return sceneAnchor;
  // The existing isles POI builder authors this gate in its `pois` group;
  // canonical height is obtained from its exact rendered/support scene.
  const support = room.scene.surfaceAt(manifest.return.east, manifest.return.north, 0);
  return support ? Object.freeze({ east: manifest.return.east, north: manifest.return.north, height: support.height }) : undefined;
}
