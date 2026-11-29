/**
 * Voxel AO baking adapter (PF04-A).
 *
 * Takes voxel-aligned, axis-aligned static geometry (the merged output of the
 * static world compiler, or a host voxel mesh), samples occupancy around each
 * face triangle and writes a per-vertex `color` attribute holding the AO
 * multiplier. The material is cloned with `vertexColors: true`; the authored
 * material instance is never mutated.
 *
 * The source is de-indexed before baking so each face corner owns its own
 * vertex: a shared cube corner belongs to three faces with different AO, and
 * a single shared vertex cannot carry three different values. This is the
 * normal trade-off for baked vertex AO (more vertices, one compile-time step).
 *
 * What is intentionally *not* baked: sun direction, shadows, day/night tint.
 * AO is view- and sun-independent contact darkening, so it can sit on top of
 * the live lighting path without freezing the environment.
 */

import {
  BufferAttribute,
  Color,
  MeshStandardMaterial,
  type BufferGeometry,
  type Material,
  type Matrix4,
} from 'three';
import {
  aoBrightness,
  aoForFaceCorners,
  assertStaticBake,
  worldToCell,
  type VoxelGridOptions,
  type VoxelOccupancy,
  type VoxelSide,
} from '../rendering/voxel-ao.ts';

export interface VoxelAoBakeOptions {
  readonly occupancy: VoxelOccupancy;
  readonly grid: VoxelGridOptions;
  /** Darkest multiplier for AO level 0 (default 0.45). */
  readonly minBrightness?: number;
  readonly guards?: { readonly dynamicSun?: boolean };
  /** Reject a whole bake when any vertex is not usable (default: partial bake). */
  readonly allowPartial?: boolean;
}

export interface VoxelAoBakeResult {
  readonly geometry: BufferGeometry;
  readonly vertexCount: number;
  readonly bakedVertices: number;
  readonly skippedVertices: number;
  /** Count of triangles (not vertices) per AO level, level 0..3. */
  readonly levels: readonly [number, number, number, number];
}

function dominantSide(nx: number, ny: number, nz: number): VoxelSide | undefined {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az && ax > 1e-3) return nx > 0 ? 'px' : 'nx';
  if (ay >= ax && ay >= az && ay > 1e-3) return ny > 0 ? 'py' : 'ny';
  if (az >= ax && az >= ay && az > 1e-3) return nz > 0 ? 'pz' : 'nz';
  return undefined;
}

function cornerIndex(
  side: VoxelSide,
  localX: number,
  localY: number,
  localZ: number,
): 0 | 1 | 2 | 3 | undefined {
  const axes = side === 'px' || side === 'nx' ? [2, 1] : side === 'py' || side === 'ny' ? [0, 2] : [0, 1];
  const values = [localX, localY, localZ];
  const onEdge = (value: number): -1 | 1 | undefined => {
    const rounded = Math.round(value);
    if (Math.abs(value - rounded) > 0.02) return undefined;
    return rounded < 1 ? -1 : 1;
  };
  const duSign = onEdge(values[axes[0]]!);
  const dvSign = onEdge(values[axes[1]]!);
  if (duSign === undefined || dvSign === undefined) return undefined;
  if (duSign === -1 && dvSign === -1) return 0;
  if (duSign === 1 && dvSign === -1) return 1;
  if (duSign === 1 && dvSign === 1) return 2;
  return 3;
}

const NORMALS: Record<VoxelSide, readonly [number, number, number]> = {
  px: [1, 0, 0],
  nx: [-1, 0, 0],
  py: [0, 1, 0],
  ny: [0, -1, 0],
  pz: [0, 0, 1],
  nz: [0, 0, -1],
};

/**
 * Returns a **new**, de-indexed geometry with a `color` attribute. Existing
 * vertex colors are multiplied by the AO multiplier so a host that already
 * paints tint keeps it. The input geometry is never mutated.
 */
export function bakeVertexAo(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  options: VoxelAoBakeOptions,
): VoxelAoBakeResult {
  assertStaticBake({dynamicSun: options.guards?.dynamicSun});
  const {occupancy, grid} = options;
  const minBrightness = options.minBrightness ?? 0.45;
  const source = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const existingColor = source.getAttribute('color');
  const levels: [number, number, number, number] = [0, 0, 0, 0];
  const colors = new Float32Array(position.count * 3);
  // 不在体素面上的顶点保持原色（没有遮挡证据，不能涂黑）。否则合并批次里
  // 绝大多数非体素对齐顶点会变成 0，整面墙直接被画黑。
  if (existingColor) {
    for (let index = 0; index < position.count; index += 1) {
      colors[index * 3] = existingColor.getX(index);
      colors[index * 3 + 1] = existingColor.getY(index);
      colors[index * 3 + 2] = existingColor.getZ(index);
    }
  } else {
    colors.fill(1);
  }
  let baked = 0;
  let skipped = 0;
  const size = grid.cellSize;
  const ox = grid.originX ?? 0;
  const oy = grid.originY ?? 0;
  const oz = grid.originZ ?? 0;
  const world = (x: number, y: number, z: number): [number, number, number] => [
    matrixWorld.elements[0] * x + matrixWorld.elements[4] * y + matrixWorld.elements[8] * z + matrixWorld.elements[12],
    matrixWorld.elements[1] * x + matrixWorld.elements[5] * y + matrixWorld.elements[9] * z + matrixWorld.elements[13],
    matrixWorld.elements[2] * x + matrixWorld.elements[6] * y + matrixWorld.elements[10] * z + matrixWorld.elements[14],
  ];
  for (let triangle = 0; triangle + 2 < position.count; triangle += 3) {
    const a = world(position.getX(triangle), position.getY(triangle), position.getZ(triangle));
    const b = world(position.getX(triangle + 1), position.getY(triangle + 1), position.getZ(triangle + 1));
    const c = world(position.getX(triangle + 2), position.getY(triangle + 2), position.getZ(triangle + 2));
    const nx = normal ? (normal.getX(triangle) + normal.getX(triangle + 1) + normal.getX(triangle + 2)) / 3 : 0;
    const ny = normal ? (normal.getY(triangle) + normal.getY(triangle + 1) + normal.getY(triangle + 2)) / 3 : 1;
    const nz = normal ? (normal.getZ(triangle) + normal.getZ(triangle + 1) + normal.getZ(triangle + 2)) / 3 : 0;
    const side = dominantSide(nx, ny, nz);
    if (!side) {
      skipped += 3;
      continue;
    }
    const center: [number, number, number] = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const [cellX, cellY, cellZ] = worldToCell(center[0], center[1], center[2], grid);
    const n = NORMALS[side];
    const solid: [number, number, number] = [
      cellX - (n[0] > 0 ? 1 : 0),
      cellY - (n[1] > 0 ? 1 : 0),
      cellZ - (n[2] > 0 ? 1 : 0),
    ];
    const ao = aoForFaceCorners(side, occupancy, solid[0], solid[1], solid[2]);
    let triangleLevel: number | undefined;
    for (let corner = 0; corner < 3; corner += 1) {
      const index = triangle + corner;
      const point = corner === 0 ? a : corner === 1 ? b : c;
      const local = [
        (point[0] - ox) / size - solid[0],
        (point[1] - oy) / size - solid[1],
        (point[2] - oz) / size - solid[2],
      ] as const;
      const cornerSlot = cornerIndex(side, local[0], local[1], local[2]);
      if (cornerSlot === undefined) {
        skipped += 1;
        continue;
      }
      const level = ao.levels[cornerSlot];
      triangleLevel = triangleLevel === undefined ? level : Math.max(triangleLevel, level);
      const multiplier = aoBrightness(level, minBrightness);
      colors[index * 3] = (existingColor ? existingColor.getX(index) : 1) * multiplier;
      colors[index * 3 + 1] = (existingColor ? existingColor.getY(index) : 1) * multiplier;
      colors[index * 3 + 2] = (existingColor ? existingColor.getZ(index) : 1) * multiplier;
      baked += 1;
    }
    if (triangleLevel !== undefined) levels[Math.min(3, Math.max(0, triangleLevel))] += 1;
  }
  const triangleCount = Math.ceil(position.count / 3);
  if (options.allowPartial === false && skipped > 0) {
    throw new Error(`voxel-ao: ${skipped}/${triangleCount * 3} vertices are not on a recognizable voxel face`);
  }
  source.setAttribute('color', new BufferAttribute(colors, 3));
  return {geometry: source, vertexCount: position.count, bakedVertices: baked, skippedVertices: skipped, levels};
}

/**
 * Clones a material so it consumes the baked `color` attribute. Only the
 * standard lit material is supported; anything else returns undefined and the
 * caller keeps its original material (no AO), never silently changing shading.
 */
export function enableBakedVertexColors(material: Material): Material | undefined {
  if (!(material instanceof MeshStandardMaterial)) return undefined;
  if (material.vertexColors) return undefined;
  const clone = material.clone();
  clone.vertexColors = true;
  return clone;
}

/** Convenience for tests/demos: AO multiplier colour as a three Color. */
export function aoColor(level: number, minBrightness = 0.45): Color {
  const value = aoBrightness(level, minBrightness);
  return new Color(value, value, value);
}

/** Exposes corner AO for hosts that build quads themselves. */
export function aoCornersForCell(
  side: VoxelSide,
  occupancy: VoxelOccupancy,
  x: number,
  y: number,
  z: number,
) {
  return aoForFaceCorners(side, occupancy, x, y, z);
}
