/**
 * PF04-B: a small baked-lightmap prototype for one enclosed interior room.
 *
 * The engine already bakes vertex AO for voxel and non-voxel geometry. A
 * lightmap is the next step: fixed interior lamps and their soft bounce are
 * expensive to evaluate every frame, but they never move, so a room can store
 * them as a texture with a second UV channel and keep only the sun/dynamic
 * lights realtime.
 *
 * This file is the pure-core half: rectangle packing, second-UV projection for
 * axis-aligned planar surfaces, and the sidecar format a host can cache and
 * revision-check. No three, no DOM, no device probing.
 */

export const LIGHTMAP_SCHEMA = 'town-engine-perf/lightmap@1';

export type LightmapAxis = 'x' | 'y' | 'z';

export type LightmapRectRequest = Readonly<{
  id: string;
  /** Width/height in metres, already multiplied by the texel density. */
  width: number;
  height: number;
  /** Plane the rectangle belongs to; carried into the placement/sidecar. */
  axis?: LightmapAxis;
  /** Whether the projected frame mirrors the surface. */
  flipped?: boolean;
}>;

export type LightmapPlacement = Readonly<{
  id: string;
  /** Top-left texel of the usable area (origin bottom-left, three UV space). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Winding of the projected plane; the packer never flips it. */
  axis: LightmapAxis;
  flipped: boolean;
}>;

export type LightmapAtlasPlan = Readonly<{
  atlasSize: number;
  padding: number;
  placements: readonly LightmapPlacement[];
  overflow: readonly string[];
  usedHeight: number;
}>;

/**
 * Shelf packer (deterministic order: tallest first, then id). Rectangles are
 * separated by `padding` texels so bilinear taps cannot bleed between rooms.
 */
export function packLightmapAtlas(
  requests: readonly LightmapRectRequest[],
  atlasSize: number,
  padding = 2,
): LightmapAtlasPlan {
  if (!(atlasSize > 0) || atlasSize % 1 !== 0) throw new Error('lightmap atlasSize must be a positive integer');
  if (!(padding >= 0) || padding % 1 !== 0) throw new Error('lightmap padding must be a non-negative integer');
  const sorted = [...requests].sort((a, b) => b.height - a.height || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placements: LightmapPlacement[] = [];
  const overflow: string[] = [];
  let cursorX = padding;
  let cursorY = padding;
  let shelfHeight = 0;
  let usedHeight = 0;
  for (const request of sorted) {
    const width = Math.max(1, Math.ceil(request.width));
    const height = Math.max(1, Math.ceil(request.height));
    if (width + padding * 2 > atlasSize) {
      overflow.push(request.id);
      continue;
    }
    if (cursorX + width + padding > atlasSize) {
      cursorX = padding;
      cursorY += shelfHeight + padding;
      shelfHeight = 0;
    }
    if (cursorY + height + padding > atlasSize) {
      overflow.push(request.id);
      continue;
    }
    placements.push({
      id: request.id,
      x: cursorX,
      y: cursorY,
      width,
      height,
      axis: request.axis ?? 'y',
      flipped: request.flipped ?? false,
    });
    cursorX += width + padding;
    shelfHeight = Math.max(shelfHeight, height);
    usedHeight = Math.max(usedHeight, cursorY + height);
  }
  return {atlasSize, padding, placements, overflow, usedHeight};
}

/** Fraction of the atlas covered by usable rectangles (0..1). */
export function lightmapAtlasFill(plan: LightmapAtlasPlan): number {
  let covered = 0;
  for (const placement of plan.placements) covered += placement.width * placement.height;
  return covered / (plan.atlasSize * plan.atlasSize);
}

/** Second-UV bounds of one placement in three's [0,1] texture space. */
export function lightmapUvBounds(placement: LightmapPlacement, atlasSize: number): Readonly<{
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}> {
  return {
    u0: placement.x / atlasSize,
    v0: placement.y / atlasSize,
    u1: (placement.x + placement.width) / atlasSize,
    v1: (placement.y + placement.height) / atlasSize,
  };
}

export type LightmapPlanarFrame = Readonly<{
  axis: LightmapAxis;
  /** In-plane horizontal unit vector and vertical unit vector (world space). */
  right: readonly [number, number, number];
  up: readonly [number, number, number];
  /** This frame mirrors the geometry (UV.u must be flipped to keep text). */
  flipped: boolean;
}>;

/**
 * Picks the dominant axis of a planar surface and builds an in-plane frame
 * whose `right`/`up` keep authored text readable from the lit side.
 */
export function planarLightmapFrame(normal: readonly [number, number, number]): LightmapPlanarFrame {
  const ax = Math.abs(normal[0]);
  const ay = Math.abs(normal[1]);
  const az = Math.abs(normal[2]);
  if (ax >= ay && ax >= az) {
    const flipped = normal[0] < 0;
    return {axis: 'x', right: [0, 0, flipped ? 1 : -1], up: [0, 1, 0], flipped};
  }
  if (ay >= ax && ay >= az) {
    return {axis: 'y', right: [1, 0, 0], up: [0, 0, normal[1] < 0 ? 1 : -1], flipped: false};
  }
  const flipped = normal[2] < 0;
  return {axis: 'z', right: [flipped ? -1 : 1, 0, 0], up: [0, 1, 0], flipped};
}

/** World point → rect-local UV (0..1 inside the placement). */
export function planarLightmapUv(
  point: readonly [number, number, number],
  origin: readonly [number, number, number],
  frame: LightmapPlanarFrame,
  width: number,
  height: number,
): readonly [number, number] {
  const dx = point[0] - origin[0];
  const dy = point[1] - origin[1];
  const dz = point[2] - origin[2];
  const right = frame.right[0] * dx + frame.right[1] * dy + frame.right[2] * dz;
  const up = frame.up[0] * dx + frame.up[1] * dy + frame.up[2] * dz;
  return [right / width, up / height];
}

export type LightmapSidecar = Readonly<{
  schema: typeof LIGHTMAP_SCHEMA;
  atlasSize: number;
  padding: number;
  texelsPerMetre: number;
  rooms: readonly string[];
  placements: readonly (LightmapPlacement & {room: string; revision: string})[];
  generatedAt: string;
  revision: string;
}>;

export function encodeLightmapSidecar(sidecar: Omit<LightmapSidecar, 'schema' | 'revision'> & {revision?: string}): LightmapSidecar {
  const text = JSON.stringify({
    schema: LIGHTMAP_SCHEMA,
    atlasSize: sidecar.atlasSize,
    padding: sidecar.padding,
    texelsPerMetre: sidecar.texelsPerMetre,
    rooms: [...sidecar.rooms].sort(),
    placements: sidecar.placements.map((placement) => ({
      id: placement.id,
      room: placement.room,
      revision: placement.revision,
      axis: placement.axis,
      flipped: placement.flipped,
      x: placement.x,
      y: placement.y,
      width: placement.width,
      height: placement.height,
    })),
    generatedAt: sidecar.generatedAt,
  });
  return {...sidecar, schema: LIGHTMAP_SCHEMA, revision: sidecar.revision ?? fnv1a(text)};
}

/** Returns problems; an empty list means a host may swap the lightmap in. */
export function validateLightmapSidecar(sidecar: unknown): readonly string[] {
  const problems: string[] = [];
  if (typeof sidecar !== 'object' || sidecar === null) return ['sidecar must be an object'];
  const value = sidecar as Partial<LightmapSidecar>;
  if (value.schema !== LIGHTMAP_SCHEMA) problems.push(`schema must be ${LIGHTMAP_SCHEMA}`);
  if (!Number.isInteger(value.atlasSize) || (value.atlasSize ?? 0) <= 0) problems.push('atlasSize must be a positive integer');
  if (!Number.isFinite(value.texelsPerMetre) || (value.texelsPerMetre ?? 0) <= 0) problems.push('texelsPerMetre must be positive');
  if (!Array.isArray(value.rooms) || value.rooms.length === 0) problems.push('rooms must list at least one room');
  if (!Array.isArray(value.placements) || value.placements.length === 0) problems.push('placements must not be empty');
  if (typeof value.revision !== 'string' || value.revision.trim().length === 0) problems.push('revision must be a non-empty string');
  const seen = new Set<string>();
  const atlasSize = value.atlasSize ?? 0;
  for (const placement of value.placements ?? []) {
    if (seen.has(placement.id)) problems.push(`duplicate placement ${placement.id}`);
    seen.add(placement.id);
    if (placement.axis !== 'x' && placement.axis !== 'y' && placement.axis !== 'z') {
      problems.push(`${placement.id} has an invalid axis`);
    }
    if (typeof placement.flipped !== 'boolean') problems.push(`${placement.id} must carry flipped`);
    if (placement.x < 0 || placement.y < 0) problems.push(`${placement.id} has a negative origin`);
    if (placement.width <= 0 || placement.height <= 0) problems.push(`${placement.id} has a non-positive size`);
    if (placement.x + placement.width > atlasSize || placement.y + placement.height > atlasSize) {
      problems.push(`${placement.id} leaves the ${atlasSize}px atlas`);
    }
  }
  return problems;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
