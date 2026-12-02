/**
 * Voxel ambient occlusion (PF04-A).
 *
 * Pure core: occupancy sampling, per-corner AO levels for an exposed voxel
 * face, greedy quad-merge keys that must include AO/material/UV, and the
 * static-only assertions that keep sun direction out of baked data.
 *
 * AO convention: level 0 is fully occluded, level 3 is fully open.
 * The brightness curve keeps the darkest corners visibly darker without
 * turning interiors black (0.45 at level 0 by default).
 */

export type VoxelSide = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export const VOXEL_SIDES: readonly VoxelSide[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

export interface VoxelOccupancy {
  /** True when the voxel cell (integer grid coordinates) is solid. */
  isSolid(x: number, y: number, z: number): boolean;
}

export interface VoxelGridOptions {
  /** Edge length of one voxel in world units. */
  readonly cellSize: number;
  /** World offset of the integer grid origin. */
  readonly originX?: number;
  readonly originY?: number;
  readonly originZ?: number;
}

export interface BoxTriple {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

/**
 * Occupancy set built from explicit integer cells, with a box helper for
 * tests and for hosts that only need a coarse room shell.
 */
export function createSetOccupancy(
  cells: Iterable<readonly [number, number, number]> = [],
): VoxelOccupancy & { add(x: number, y: number, z: number): void; size: number } {
  const solid = new Set<string>();
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  for (const cell of cells) solid.add(key(cell[0], cell[1], cell[2]));
  return {
    isSolid: (x, y, z) => solid.has(key(x, y, z)),
    add: (x, y, z) => {
      solid.add(key(x, y, z));
    },
    get size() {
      return solid.size;
    },
  };
}

/** Fills every integer cell with minX <= x <= maxX (inclusive). */
export function addBox(
  occupancy: { add(x: number, y: number, z: number): void },
  box: BoxTriple,
): void {
  for (let x = Math.round(box.minX); x <= Math.round(box.maxX); x += 1) {
    for (let y = Math.round(box.minY); y <= Math.round(box.maxY); y += 1) {
      for (let z = Math.round(box.minZ); z <= Math.round(box.maxZ); z += 1) {
        occupancy.add(x, y, z);
      }
    }
  }
}

/** Normal offset of each side in integer voxel coordinates. */
export function sideNormal(side: VoxelSide): readonly [number, number, number] {
  switch (side) {
    case 'px':
      return [1, 0, 0];
    case 'nx':
      return [-1, 0, 0];
    case 'py':
      return [0, 1, 0];
    case 'ny':
      return [0, -1, 0];
    case 'pz':
      return [0, 0, 1];
    case 'nz':
      return [0, 0, -1];
  }
}

/** The two tangent axes for a face, in corner order (u, v). */
export function sideTangents(side: VoxelSide): readonly [readonly [number, number, number], readonly [number, number, number]] {
  switch (side) {
    case 'px':
      return [
        [0, 0, 1],
        [0, 1, 0],
      ];
    case 'nx':
      return [
        [0, 0, -1],
        [0, 1, 0],
      ];
    case 'py':
      return [
        [1, 0, 0],
        [0, 0, 1],
      ];
    case 'ny':
      return [
        [1, 0, 0],
        [0, 0, -1],
      ];
    case 'pz':
      return [
        [-1, 0, 0],
        [0, 1, 0],
      ];
    case 'nz':
      return [
        [1, 0, 0],
        [0, 1, 0],
      ];
  }
}

/** AO level from the classic three-neighbour rule (side, side, corner). */
export function aoLevel(side1: boolean, side2: boolean, corner: boolean): 0 | 1 | 2 | 3 {
  if (side1 && side2) return 0;
  const occluders = Number(side1) + Number(side2) + Number(corner);
  return (3 - occluders) as 0 | 1 | 2 | 3;
}

/** Brightness multiplier for an AO level; 3 = 1.0, 0 = min. */
export function aoBrightness(level: number, min = 0.45): number {
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return min + ((1 - min) * clamped) / 3;
}

export interface AoCorners {
  /** Corner (u=0,v=0), (u=1,v=0), (u=1,v=1), (u=0,v=1) in that order. */
  readonly levels: readonly [number, number, number, number];
}

/**
 * Per-corner AO for the face of a solid voxel at (x,y,z) looking outward.
 * Each corner samples the two edge neighbours and the diagonal one cell in
 * front of the face (classic three-sample rule), so a corner wedged between
 * two walls drops to 0 while an open face stays at 3.
 */
export function aoForFaceCorners(
  side: VoxelSide,
  occupancy: VoxelOccupancy,
  x: number,
  y: number,
  z: number,
): AoCorners {
  const n = sideNormal(side);
  const [tu, tv] = sideTangents(side);
  const front: [number, number, number] = [x + n[0], y + n[1], z + n[2]];
  const solid = (du: number, dv: number): boolean =>
    occupancy.isSolid(
      front[0] + du * tu[0] + dv * tv[0],
      front[1] + du * tu[1] + dv * tv[1],
      front[2] + du * tu[2] + dv * tv[2],
    );
  const corner = (du: -1 | 1, dv: -1 | 1): number =>
    aoLevel(solid(du, 0), solid(0, dv), solid(du, dv));
  return { levels: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] };
}

/** Stable merge key for a flat voxel quad: AO and material and UV must match. */
export function voxelQuadKey(parts: {
  readonly materialId: string;
  readonly side: VoxelSide;
  readonly uv: readonly [number, number, number, number];
  readonly levels: readonly [number, number, number, number];
}): string {
  return JSON.stringify([parts.materialId, parts.side, parts.uv, parts.levels]);
}

export interface MergeRect {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly key: string;
}

/**
 * Greedy rectangle merge over a 2D face mask. `keyAt` must return the quad's
 * full merge key (material + UV + AO levels); returning null marks a hole.
 * Quads only merge when the entire key is identical, which is what keeps AO
 * gradients and material changes from being smoothed away.
 */
export function mergeFaceMask(
  width: number,
  height: number,
  keyAt: (u: number, v: number) => string | null,
): MergeRect[] {
  const used: boolean[] = new Array(width * height).fill(false);
  const rects: MergeRect[] = [];
  for (let v = 0; v < height; v += 1) {
    for (let u = 0; u < width; u += 1) {
      const index = v * width + u;
      if (used[index]) continue;
      const key = keyAt(u, v);
      if (key === null) continue;
      let u1 = u;
      while (u1 + 1 < width) {
        if (used[v * width + u1 + 1] || keyAt(u1 + 1, v) !== key) break;
        u1 += 1;
      }
      let v1 = v;
      outer: while (v1 + 1 < height) {
        for (let uu = u; uu <= u1; uu += 1) {
          if (used[(v1 + 1) * width + uu] || keyAt(uu, v1 + 1) !== key) break outer;
        }
        v1 += 1;
      }
      for (let vv = v; vv <= v1; vv += 1) {
        for (let uu = u; uu <= u1; uu += 1) used[vv * width + uu] = true;
      }
      rects.push({ u0: u, v0: v, u1, v1, key });
    }
  }
  return rects;
}

export interface StaticBakeGuards {
  /** A continuous day/night sun must never be baked into static data. */
  readonly dynamicSun?: boolean;
  /** Dynamic bodies/doors must keep their real-time lighting. */
  readonly dynamicAgentCount?: number;
}

/**
 * Throws when a host tries to bake something that belongs to the dynamic
 * lighting path. Kept as a core guard so adapters cannot forget it.
 */
export function assertStaticBake(guards: StaticBakeGuards): void {
  if (guards.dynamicSun) {
    throw new Error('voxel-ao: refusing to bake a dynamic sun direction into static data');
  }
}

/** Converts a world position to integer voxel coordinates. */
export function worldToCell(
  x: number,
  y: number,
  z: number,
  options: VoxelGridOptions,
): readonly [number, number, number] {
  const size = options.cellSize;
  return [
    Math.floor((x - (options.originX ?? 0)) / size),
    Math.floor((y - (options.originY ?? 0)) / size),
    Math.floor((z - (options.originZ ?? 0)) / size),
  ];
}
