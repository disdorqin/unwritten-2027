import {
  chooseImpostorRepresentation,
  impostorDirectionIndex,
  impostorElevationIndex,
  projectedHeightPx,
} from '../assets/impostor-manifest';
import type {ImpostorPrototype, Representation} from '../assets/impostor-manifest';
import type {ImpostorCameraSample} from './impostor-lod';

/**
 * F-F04: pure planner for the front-ridge vegetation far-view switch.
 *
 * The host owns the real 3D `InstancedMesh` per kind. This planner decides, per
 * authored tree, whether that tree keeps drawing the real 3D prototype or is
 * replaced by the baked atlas billboard for the current camera. It reuses the
 * shipped PF02-C rules (`IMPOSTOR_LOD_RULES`: 32px in / 38.4px out) and the
 * manifest tile layout, and adds the two safety gates the production scene
 * needs:
 *
 * - **view band**: the manifest currently bakes a single elevation row
 *   (`elevations: [0]`). A camera that looks steeply down (cable car, aerial
 *   overview) would see a side-on billboard for a top-down tree, so anything
 *   outside the baked band falls back to the real 3D mesh. Re-baking more
 *   elevation rows widens the band automatically;
 * - **behind-camera stays 3D**: culled trees are *not* hidden, because the host
 *   renders more than one camera per frame (`viewer.ts` plaza group photo uses a
 *   second camera on the same scene). Removing them from the 3D buffer would
 *   punch holes in that pass. They stay 3D and only lose impostor budget, which
 *   is why the budget is spent nearest-first.
 *
 * Everything here is pure and deterministic: no three objects, no DOM, no
 * timers. The adapter compacts the source instance buffers from `near`.
 */

/** Tier of a tree for the current frame. */
export type VegetationImpostorTier = 'near' | 'impostor';

/**
 * Why a tree is on the tier it is. `detail` = the shipped LOD rules kept it 3D
 * (too large on screen, or hysteresis hold); the other reasons are explicit
 * fall-backs that must be visible in evidence.
 */
export type VegetationImpostorReason =
  | 'detail'
  | 'kind'
  | 'prototype'
  | 'elevation'
  | 'behind-camera'
  | 'budget';

/** One authored tree, derived by the adapter from the source instance matrices. */
export interface VegetationImpostorTree {
  /** Stable key; also used for hysteresis memory. */
  readonly id: string;
  readonly kind: string;
  /** Source instance slot inside the kind's `InstancedMesh`. */
  readonly slot: number;
  /** Manifest prototype key the kind's geometry was baked into. */
  readonly prototypeId: string;
  /** World-space origin of the source instance (prototype pivot at y). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** World height of the instance in metres (prototype height x instance scale). */
  readonly height: number;
  readonly scale: number;
}

export interface VegetationImpostorPlanOptions {
  /**
   * Kinds that may switch to the atlas. Every other kind is always 3D.
   * Omitted/empty keeps the whole shot on the real 3D path.
   */
  readonly kinds?: readonly string[];
  /** Instance budget across all prototypes; spent nearest-first. */
  readonly maxImpostorInstances?: number;
  /**
   * Extra degrees around the baked elevation rows that still count as inside
   * the band (a Y-billboard tolerates a small off-axis look). Default 30.
   */
  readonly elevationMarginDegrees?: number;
  /** Hard cap on the accepted camera elevation regardless of baked rows. Default 60. */
  readonly maxElevationDegrees?: number;
}

/** One tree's decision this frame. */
export interface VegetationImpostorDecision {
  readonly id: string;
  readonly kind: string;
  readonly slot: number;
  readonly prototypeId: string;
  readonly tier: VegetationImpostorTier;
  readonly reason: VegetationImpostorReason;
  readonly projectedPx: number;
  readonly distance: number;
  /** Camera elevation above the tree base, degrees (negative = looking up). */
  readonly elevationDegrees: number;
  readonly tile: number;
  readonly column: number;
  readonly row: number;
  readonly heldByHysteresis: boolean;
}

/** One planned billboard instance. */
export interface VegetationImpostorInstance {
  readonly id: string;
  readonly kind: string;
  readonly slot: number;
  readonly prototypeKey: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly tile: number;
  readonly column: number;
  readonly row: number;
  /** Object->camera azimuth used for the column, radians. */
  readonly azimuthRadians: number;
  readonly elevationDegrees: number;
  readonly projectedPx: number;
  readonly distance: number;
}

export interface VegetationImpostorKindStats {
  near: number;
  impostor: number;
}

export interface VegetationImpostorPlanStats {
  total: number;
  near: number;
  impostor: number;
  byKind: Record<string, VegetationImpostorKindStats>;
  byPrototype: Record<string, VegetationImpostorKindStats>;
  /** Trees whose kind is not allowed to switch. */
  unsupportedKind: number;
  /** Trees whose manifest prototype is unknown (atlas missing / not loaded). */
  missingPrototype: number;
  /** Trees that fell back to 3D because the camera left the baked view band. */
  elevationGated: number;
  /** Trees behind the camera; kept 3D for the second-camera passes. */
  behindCamera: number;
  /** Trees that wanted a billboard but lost the instance budget. */
  budgetSkipped: number;
  /** Trees kept on the 3D path by the 32/38.4px hysteresis band on this update. */
  heldByHysteresis: number;
  /** Billboard quads planned (2 triangles each). */
  quads: number;
}

export interface VegetationImpostorPlan {
  /** One decision per input tree, in input order. */
  readonly decisions: readonly VegetationImpostorDecision[];
  /** Billboard instances, ordered by prototype then source slot (stable). */
  readonly instances: readonly VegetationImpostorInstance[];
  /**
   * Per kind: source instance slots that must keep drawing the real 3D mesh,
   * ascending. Missing kind = no tree of that kind was planned. A kind present
   * with an empty array = every tree of that kind is on the billboard path.
   */
  readonly near: ReadonlyMap<string, readonly number[]>;
  readonly stats: VegetationImpostorPlanStats;
}

export interface VegetationImpostorPlanInput {
  readonly trees: readonly VegetationImpostorTree[];
  readonly prototypes: readonly ImpostorPrototype[];
  readonly camera: ImpostorCameraSample;
  /** Per-tree representation from the previous frame (hysteresis memory). */
  readonly previous?: ReadonlyMap<string, Representation>;
  readonly options?: VegetationImpostorPlanOptions;
}

interface BudgetedTree {
  readonly tree: VegetationImpostorTree;
  readonly order: number;
  readonly prototype: ImpostorPrototype;
  readonly tile: number;
  readonly column: number;
  readonly row: number;
  readonly projectedPx: number;
  readonly distance: number;
  readonly elevationDegrees: number;
  readonly azimuthRadians: number;
  readonly held: boolean;
  keep: boolean;
}

const DEFAULT_MAX_INSTANCES = 2048;
const DEFAULT_ELEVATION_MARGIN_DEGREES = 20;
const DEFAULT_MAX_ELEVATION_DEGREES = 55;

/**
 * Accepted camera-elevation band for one prototype, in degrees, derived from the
 * baked elevation rows plus the margin and capped by `maxElevationDegrees`.
 */
export function prototypeViewBandDegrees(
  prototype: ImpostorPrototype,
  elevationMarginDegrees = DEFAULT_ELEVATION_MARGIN_DEGREES,
  maxElevationDegrees = DEFAULT_MAX_ELEVATION_DEGREES,
): {min: number; max: number} {
  const rows = prototype.elevations.length > 0 ? prototype.elevations : [0];
  const minRow = Math.min(...rows);
  const maxRow = Math.max(...rows);
  const cap = Math.abs(maxElevationDegrees);
  return {
    min: Math.max(-cap, minRow - Math.abs(elevationMarginDegrees)),
    max: Math.min(cap, maxRow + Math.abs(elevationMarginDegrees)),
  };
}

/** World height of one prototype instance (bounds height x instance scale). */
export function prototypeInstanceHeight(prototype: ImpostorPrototype, scale = 1): number {
  return Math.max(0.001, prototype.bounds.maxY - prototype.bounds.minY) * scale;
}

function emptyKindStats(): VegetationImpostorKindStats {
  return {near: 0, impostor: 0};
}

function bump(target: Record<string, VegetationImpostorKindStats>, key: string, tier: VegetationImpostorTier): void {
  const entry = target[key] ?? (target[key] = emptyKindStats());
  entry[tier] += 1;
}

interface DraftDecision {
  readonly tree: VegetationImpostorTree;
  readonly order: number;
  readonly tier: VegetationImpostorTier;
  readonly reason: VegetationImpostorReason;
  readonly projectedPx: number;
  readonly distance: number;
  readonly elevationDegrees: number;
  readonly tile: number;
  readonly column: number;
  readonly row: number;
  readonly heldByHysteresis: boolean;
}

/**
 * Plans one frame of the vegetation switch. Decisions come back in input order
 * and instances in (prototype, slot) order so a caller can feed trees in source
 * slot order and diff the instance list by index cheaply.
 */
export function planVegetationImpostorFrame(input: VegetationImpostorPlanInput): VegetationImpostorPlan {
  const {trees, prototypes, camera} = input;
  const options = input.options ?? {};
  const previous = input.previous;
  const kinds = new Set(options.kinds ?? []);
  const maxInstances = Math.max(0, Math.floor(options.maxImpostorInstances ?? DEFAULT_MAX_INSTANCES));
  const margin = options.elevationMarginDegrees ?? DEFAULT_ELEVATION_MARGIN_DEGREES;
  const hardCap = options.maxElevationDegrees ?? DEFAULT_MAX_ELEVATION_DEGREES;

  const prototypeByKey = new Map<string, ImpostorPrototype>();
  for (const prototype of prototypes) prototypeByKey.set(prototype.key, prototype);

  const drafts: DraftDecision[] = [];
  const budgeted: BudgetedTree[] = [];
  const stats: VegetationImpostorPlanStats = {
    total: trees.length,
    near: 0,
    impostor: 0,
    byKind: {},
    byPrototype: {},
    unsupportedKind: 0,
    missingPrototype: 0,
    elevationGated: 0,
    behindCamera: 0,
    budgetSkipped: 0,
    heldByHysteresis: 0,
    quads: 0,
  };

  const cameraForwardLength = Math.hypot(camera.forwardX, camera.forwardY, camera.forwardZ) || 1;
  const forwardX = camera.forwardX / cameraForwardLength;
  const forwardY = camera.forwardY / cameraForwardLength;
  const forwardZ = camera.forwardZ / cameraForwardLength;

  const nearDraft = (tree: VegetationImpostorTree, order: number, reason: VegetationImpostorReason,
    projectedPx: number, distance: number, elevationDegrees: number, heldByHysteresis = false): void => {
    drafts.push({
      tree, order, tier: 'near', reason, projectedPx, distance, elevationDegrees,
      tile: -1, column: -1, row: -1, heldByHysteresis,
    });
  };

  for (let order = 0; order < trees.length; order++) {
    const tree = trees[order];
    if (!kinds.has(tree.kind)) {
      stats.unsupportedKind++;
      nearDraft(tree, order, 'kind', 0, 0, 0);
      continue;
    }
    const prototype = prototypeByKey.get(tree.prototypeId);
    if (!prototype) {
      stats.missingPrototype++;
      nearDraft(tree, order, 'prototype', 0, 0, 0);
      continue;
    }
    const dx = tree.x - camera.x;
    const dy = tree.y - camera.y;
    const dz = tree.z - camera.z;
    const distance = Math.hypot(dx, dy, dz);
    const horizontal = Math.hypot(dx, dz);
    const elevationDegrees = Math.atan2(camera.y - tree.y, Math.max(1e-3, horizontal)) * (180 / Math.PI);
    if (!(distance > 1e-4)) {
      nearDraft(tree, order, 'detail', 0, 0, elevationDegrees);
      continue;
    }
    const facing = (dx * forwardX + dy * forwardY + dz * forwardZ) / distance;
    if (facing < 0) {
      stats.behindCamera++;
      nearDraft(tree, order, 'behind-camera', 0, distance, elevationDegrees);
      continue;
    }
    const band = prototypeViewBandDegrees(prototype, margin, hardCap);
    const projectedPx = projectedHeightPx({
      height: tree.height,
      distance,
      fovYRadians: camera.fovYRadians,
      viewportHeightPx: camera.viewportHeightPx,
    });
    if (elevationDegrees < band.min || elevationDegrees > band.max) {
      stats.elevationGated++;
      nearDraft(tree, order, 'elevation', projectedPx, distance, elevationDegrees);
      continue;
    }
    const choice = chooseImpostorRepresentation(previous?.get(tree.id) ?? null, projectedPx);
    if (choice.representation === 'full') {
      if (choice.heldByHysteresis) stats.heldByHysteresis++;
      nearDraft(tree, order, 'detail', projectedPx, distance, elevationDegrees, choice.heldByHysteresis);
      continue;
    }
    const row = impostorElevationIndex(prototype.elevations, elevationDegrees);
    // The bake frames the prototype from the camera position azimuth, so the
    // selected column must use the object->camera direction, not the reverse.
    const azimuthRadians = Math.atan2(camera.x - tree.x, camera.z - tree.z);
    const column = impostorDirectionIndex(azimuthRadians, prototype.columns);
    budgeted.push({
      tree,
      order,
      prototype,
      tile: row * prototype.columns + column,
      column,
      row,
      projectedPx,
      distance,
      elevationDegrees,
      azimuthRadians,
      held: choice.heldByHysteresis,
      keep: true,
    });
  }

  // Budget is spent nearest-first so a far coat of billboards never starves the
  // trees that are about to cross back into the 3D path.
  budgeted.sort((a, b) => a.distance - b.distance || (a.tree.id < b.tree.id ? -1 : a.tree.id > b.tree.id ? 1 : 0));
  for (let i = 0; i < budgeted.length; i++) {
    if (i >= maxInstances) {
      budgeted[i].keep = false;
      stats.budgetSkipped++;
    }
  }

  const instances: VegetationImpostorInstance[] = [];
  for (const item of budgeted) {
    if (!item.keep) {
      nearDraft(item.tree, item.order, 'budget', item.projectedPx, item.distance, item.elevationDegrees);
      continue;
    }
    if (item.held) stats.heldByHysteresis++;
    drafts.push({
      tree: item.tree, order: item.order, tier: 'impostor', reason: 'detail', projectedPx: item.projectedPx,
      distance: item.distance, elevationDegrees: item.elevationDegrees,
      tile: item.tile, column: item.column, row: item.row, heldByHysteresis: item.held,
    });
  }

  drafts.sort((a, b) => a.order - b.order);

  const nearSlots = new Map<string, number[]>();
  const decisions: VegetationImpostorDecision[] = [];
  for (const draft of drafts) {
    const tree = draft.tree;
    decisions.push({
      id: tree.id,
      kind: tree.kind,
      slot: tree.slot,
      prototypeId: tree.prototypeId,
      tier: draft.tier,
      reason: draft.reason,
      projectedPx: draft.projectedPx,
      distance: draft.distance,
      elevationDegrees: draft.elevationDegrees,
      tile: draft.tile,
      column: draft.column,
      row: draft.row,
      heldByHysteresis: draft.heldByHysteresis,
    });
    bump(stats.byKind, tree.kind, draft.tier);
    if (prototypeByKey.has(tree.prototypeId)) bump(stats.byPrototype, tree.prototypeId, draft.tier);
    if (draft.tier === 'near') {
      stats.near++;
      const slots = nearSlots.get(tree.kind) ?? [];
      slots.push(tree.slot);
      nearSlots.set(tree.kind, slots);
    } else {
      stats.impostor++;
    }
  }

  for (const item of budgeted) {
    if (!item.keep) continue;
    instances.push({
      id: item.tree.id,
      kind: item.tree.kind,
      slot: item.tree.slot,
      prototypeKey: item.prototype.key,
      x: item.tree.x,
      y: item.tree.y,
      z: item.tree.z,
      scale: item.tree.scale,
      tile: item.tile,
      column: item.column,
      row: item.row,
      azimuthRadians: item.azimuthRadians,
      elevationDegrees: item.elevationDegrees,
      projectedPx: item.projectedPx,
      distance: item.distance,
    });
  }
  instances.sort((a, b) => {
    if (a.prototypeKey !== b.prototypeKey) return a.prototypeKey < b.prototypeKey ? -1 : 1;
    return a.slot - b.slot;
  });
  stats.quads = stats.impostor * 2;
  return {decisions, instances, near: nearSlots, stats};
}

/**
 * Turns one plan into the per-tree representation map
 * `planVegetationImpostorFrame` expects on the next frame, so hysteresis memory
 * has a single definition.
 */
export function vegetationImpostorRepresentations(plan: VegetationImpostorPlan): Map<string, Representation> {
  const representations = new Map<string, Representation>();
  for (const decision of plan.decisions) {
    representations.set(decision.id, decision.tier === 'impostor' ? 'impostor' : 'full');
  }
  return representations;
}
