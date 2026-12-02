import {
  IMPOSTOR_LOD_RULES,
  chooseImpostorRepresentation,
  impostorDirectionIndex,
  projectedHeightPx,
  type Representation,
} from '../assets/impostor-manifest';

/**
 * Tree/rock placements handled by the impostor field.
 *
 * `height` is the prototype height in metres multiplied by the placement scale;
 * the planner never reads the 3D geometry, so a field can be planned from the
 * same authoring data that drives the real vegetation pass.
 */
export interface ImpostorTreePlacement {
  readonly id: string;
  readonly prototypeId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly height: number;
  readonly scale?: number;
  /** Yaw of the 3D tree; the impostor column is chosen from the camera angle. */
  readonly yaw?: number;
}

/** Minimal camera sample; the planner never touches a THREE camera. */
export interface ImpostorCameraSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly forwardX: number;
  readonly forwardY: number;
  readonly forwardZ: number;
  readonly fovYRadians: number;
  readonly viewportHeightPx: number;
  /**
   * Trees whose direction is within this cosine of "behind the camera" are
   * culled. 0 means everything in the rear hemisphere is culled.
   */
  readonly cullCosine?: number;
}

export type ImpostorTier = 'near' | 'impostor' | 'culled';

export interface ImpostorTreeDecision {
  readonly id: string;
  readonly prototypeId: string;
  readonly tier: ImpostorTier;
  /** Projected height in pixels at decision time (0 when culled). */
  readonly projectedPx: number;
  /** Atlas column for the impostor tier; -1 for near/culled trees. */
  readonly tileIndex: number;
  readonly heldByHysteresis: boolean;
  readonly distance: number;
  readonly height: number;
}

export interface ImpostorLodStats {
  readonly total: number;
  readonly near: number;
  readonly impostor: number;
  readonly culled: number;
  readonly heldByHysteresis: number;
  readonly tiles: number;
}

export interface ImpostorLodPlan {
  readonly trees: readonly ImpostorTreeDecision[];
  /** Only impostor-tier trees, grouped by prototype (draw grouping hint). */
  readonly byPrototype: ReadonlyMap<string, readonly ImpostorTreeDecision[]>;
  readonly stats: ImpostorLodStats;
}

export interface ImpostorLodOptions {
  /** Overrides the manifest threshold (defaults to the frozen 32 px rule). */
  readonly impostorPx?: number;
  /** Prototype -> atlas columns; unknown prototypes default to 8. */
  readonly columnsByPrototype?: Readonly<Record<string, number>>;
}

const DEFAULT_COLUMNS = 8;

function normalized(dx: number, dy: number, dz: number): [number, number, number] | undefined {
  const length = Math.hypot(dx, dy, dz);
  if (!(length > 1e-6)) return undefined;
  return [dx / length, dy / length, dz / length];
}

/**
 * Plans one frame of near/far/culled decisions for an impostor field.
 *
 * Pure and deterministic: callers may run it in a worker and only upload the
 * changed instance slots. `previous` carries the chosen tier per tree so the
 * projected-height jitter around the threshold cannot flip a tree every frame.
 */
export function planImpostorLod(
  placements: readonly ImpostorTreePlacement[],
  camera: ImpostorCameraSample,
  previous: ReadonlyMap<string, Representation> = new Map(),
  options: ImpostorLodOptions = {},
): ImpostorLodPlan {
  const rules = IMPOSTOR_LOD_RULES;
  const threshold = options.impostorPx ?? rules.impostorPx;
  const cullCosine = camera.cullCosine ?? 0;
  const columns = options.columnsByPrototype ?? {};
  const decisions: ImpostorTreeDecision[] = [];
  const byPrototype = new Map<string, ImpostorTreeDecision[]>();
  const tiles = new Set<string>();
  let near = 0;
  let impostor = 0;
  let culled = 0;
  let held = 0;

  for (const placement of placements) {
    const dx = placement.x - camera.x;
    const dy = placement.y - camera.y;
    const dz = placement.z - camera.z;
    const distance = Math.hypot(dx, dy, dz);
    const direction = normalized(dx, dy, dz);
    const viewLength = normalized(camera.forwardX, camera.forwardY, camera.forwardZ);
    let tier: ImpostorTier;
    let projectedPx = 0;
    let heldByHysteresis = false;

    if (!direction || !viewLength) {
      tier = 'culled';
    } else {
      const facing = direction[0] * viewLength[0] + direction[1] * viewLength[1] + direction[2] * viewLength[2];
      if (facing < cullCosine) {
        tier = 'culled';
      } else {
        const scale = placement.scale ?? 1;
        const height = placement.height * scale;
        projectedPx = projectedHeightPx({
          height,
          distance,
          fovYRadians: camera.fovYRadians,
          viewportHeightPx: camera.viewportHeightPx,
        });
        const choice = chooseImpostorRepresentation(previous.get(placement.id) ?? null, projectedPx);
        heldByHysteresis = choice.heldByHysteresis;
        tier = choice.representation === 'impostor' ? 'impostor' : 'near';
      }
    }

    const visible = tier !== 'culled';
    const tileIndex = tier === 'impostor'
      ? impostorDirectionIndex(Math.atan2(camera.x - placement.x, camera.z - placement.z), columns[placement.prototypeId] ?? DEFAULT_COLUMNS)
      : -1;
    if (tier === 'near') near += 1;
    else if (tier === 'impostor') impostor += 1;
    else culled += 1;
    if (heldByHysteresis) held += 1;
    if (tileIndex >= 0) tiles.add(`${placement.prototypeId}:${tileIndex}`);

    const decision: ImpostorTreeDecision = {
      id: placement.id,
      prototypeId: placement.prototypeId,
      tier,
      projectedPx: visible ? projectedPx : 0,
      tileIndex,
      heldByHysteresis,
      distance,
      height: placement.height * (placement.scale ?? 1),
    };
    decisions.push(decision);
    if (tier === 'impostor') {
      const group = byPrototype.get(placement.prototypeId);
      if (group) group.push(decision);
      else byPrototype.set(placement.prototypeId, [decision]);
    }
  }

  return {
    trees: decisions,
    byPrototype,
    stats: {total: placements.length, near, impostor, culled, heldByHysteresis: held, tiles: tiles.size},
  };
}

/** Previous-tier bookkeeping after a plan has been committed to the field. */
export function impostorTierMemory(plan: ImpostorLodPlan): Map<string, Representation> {
  const memory = new Map<string, Representation>();
  for (const tree of plan.trees) {
    if (tree.tier === 'near') memory.set(tree.id, 'full');
    else if (tree.tier === 'impostor') memory.set(tree.id, 'impostor');
  }
  return memory;
}
