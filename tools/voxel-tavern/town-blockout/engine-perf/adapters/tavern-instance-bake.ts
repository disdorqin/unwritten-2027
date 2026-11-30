/**
 * FF03-C2 reversible per-instance bake for the C2-R02 dungeon tavern.
 *
 * The tavern is authored as nine family `InstancedMesh` batches sharing one
 * unit box. That is a great draw-call shape, but a real room still needs
 * room-scale falloff, contact darkening and soft lamp occlusion. This adapter
 * builds a small occupied-voxel grid from the instance transforms, evaluates
 * contact AO and the two warm pools per piece, and writes the result to
 * `instanceColor` (Three multiplies it into the Lambert diffuse without
 * touching geometry, textures or emissive). It never edits the material
 * definition or the scene graph, and `restore()` puts both the instance
 * colors and the hidden PointLights back.
 *
 * Defaults are deliberately conservative: the bake is opt-in, only hides
 * PointLights named `town-c2-r30-tavern/warm-pool`, and leaves every other
 * light (including the shell crystal) alone.
 */

import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PointLight,
  Quaternion,
  StaticDrawUsage,
  Vector3,
  type Object3D,
} from 'three';

const WARM_LIGHT_NAME = 'town-c2-r30-tavern/warm-pool';
const DEFAULT_LAMP_COLOR = 0xe5a45d;
const DEFAULT_AMBIENT: readonly [number, number, number] = [.30, .31, .36];
const MIN_GRID_SIZE = .25;
const MAX_GRID_SIZE = .35;
const MAX_GRID_CELLS = 2_000_000;
const LAMP_CAVITY_RADIUS = .55;
// Single-bounce stand-in: fully shadowed pieces still receive a fraction of
// the lamp term so a baked room keeps the warm pool instead of crushing to
// the cold ambient floor. Contact AO still supplies the sharp corner shadows.
const SHADOW_FILL = .6;
const CORNER_SIGNS: readonly (readonly [number, number, number])[] = [
  [-.5, -.5, -.5], [.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5],
  [-.5, -.5, .5], [.5, -.5, .5], [-.5, .5, .5], [.5, .5, .5],
];

export interface TavernBakeLamp {
  /** Lamp position in the baked root's local frame (same frame as the PointLights). */
  readonly position: readonly [number, number, number];
  /** Hex (`0xe5a45d`) or linear RGB triplet. Defaults to the tavern's warm amber. */
  readonly color?: number | readonly [number, number, number];
  /** Luminous power used by the `power / (1 + d * d)` falloff. Default 5.5. */
  readonly power?: number;
  /** Range cutoff in metres; 0 means no cutoff. Default 11. */
  readonly distance?: number;
  /** Window-curve exponent at the cutoff. Default 2. */
  readonly decay?: number;
}

export interface TavernInstanceBakeOptions {
  /** Explicit lamp list; omitted means "collect named PointLights under root". */
  readonly lamps?: readonly TavernBakeLamp[];
  /** Cold ambient light added before clamping. Default [.30, .31, .36]. */
  readonly ambient?: readonly [number, number, number];
  /** Contact-AO sampling radius in metres. Default 1.0. */
  readonly aoRadius?: number;
  /** Contact-AO strength (0 leaves colors unchanged). Default .55. */
  readonly aoStrength?: number;
  /** Occupancy voxel edge in metres, clamped to 0.25–0.35. Default .30. */
  readonly gridSize?: number;
  /** Soft-shadow samples per lamp per piece, clamped to 3–5. Default 4. */
  readonly samples?: number;
  /**
   * How the accumulated light is mapped into instance color. `clamp` keeps the
   * historical hard clamp; `reinhard` tone-maps (x / (1 + x)) so a strong lamp
   * keeps a gradient instead of saturating every facing piece to white.
   */
  readonly tone?: 'clamp' | 'reinhard';
  /** Exposure applied before the Reinhard tone map. Default 1. */
  readonly exposure?: number;
  /**
   * Lamp falloff. `smooth` is power / (1 + d²) (the historical bake look);
   * `inverse-square` is power / d², matching three's physical PointLight decay.
   */
  readonly falloff?: 'smooth' | 'inverse-square';
  /**
   * Upper bound for one instance-color channel. Real-time light can exceed 1;
   * the historical bake clamped to 1, which caps the baked room below the lit
   * one. Keep 1 for the old look, raise it to let lamp-facing pieces bloom.
   */
  readonly maxTint?: number;
  /**
   * Hide matching warm-pool PointLights: `true` hides all, a number hides at
   * most that many, `false`/omitted keeps them. Restored by `restore()`.
   */
  readonly removeLights?: boolean | number;
  /**
   * Cheapest orientation layer: dim downward-facing pieces so ceilings and
   * undersides separate from floors without a second light. `0` keeps the old
   * flat ambient; `0.35` dims a fully inverted face by 35% of its tint.
   */
  readonly orientation?: number;
}

export interface TavernInstanceBakeResult {
  readonly instances: number;
  readonly meshes: number;
  readonly gridCells: number;
  readonly solidCells: number;
  readonly lightsRemoved: number;
  /** Mean linear luminance of the baked per-instance tint. */
  readonly averageTint: number;
  readonly minTint: number;
  readonly maxTint: number;
  readonly milliseconds: number;
  /** Idempotent: removes instanceColor and restores the hidden lights. */
  restore(): void;
}

interface InstanceEntry {
  readonly mesh: InstancedMesh;
  readonly index: number;
  readonly center: Vector3;
  readonly half: Vector3;
  readonly rotation: Quaternion;
  readonly min: Vector3;
  readonly max: Vector3;
  readonly cells: number[];
}

interface MeshBatch {
  readonly mesh: InstancedMesh;
  readonly entries: InstanceEntry[];
  readonly colors: Float32Array;
  readonly previous: InstancedBufferAttribute | null;
}

interface ResolvedLamp {
  readonly position: Vector3;
  readonly color: Color;
  readonly power: number;
  readonly distance: number;
  readonly decay: number;
}

interface VoxelGrid {
  readonly cellSize: number;
  readonly origin: Vector3;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly counts: Uint16Array;
}

interface AoOffset {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly weight: number;
}

interface SavedLight {
  readonly light: PointLight;
  readonly visible: boolean;
}

/**
 * Bakes warm-pool lighting and contact AO into `instanceColor` on every
 * InstancedMesh under `root`. Returns statistics plus an idempotent restore.
 */
export function bakeTavernInstanceLighting(
  root: Object3D,
  options: TavernInstanceBakeOptions = {},
): TavernInstanceBakeResult {
  const started = performance.now();
  root.updateWorldMatrix(true, true);

  const gridSize = clamp(options.gridSize ?? .30, MIN_GRID_SIZE, MAX_GRID_SIZE);
  const aoRadius = positive(options.aoRadius ?? 1.0, 'aoRadius');
  const aoStrength = clamp01(options.aoStrength ?? .55);
  const samples = clampInteger(options.samples ?? 4, 3, 5);
  const ambient = ambientTuple(options.ambient ?? DEFAULT_AMBIENT);
  const exposure = options.exposure === undefined ? 1 : positive(options.exposure, 'exposure');
  const reinhard = options.tone === 'reinhard';
  const inverseSquare = options.falloff === 'inverse-square';
  const maxTint = options.maxTint === undefined ? 1 : Math.max(1, positive(options.maxTint, 'maxTint'));
  const orientation = clamp01(options.orientation ?? 0);
  const worldUp = new Vector3(0, 1, 0);
  const batches = collectBatches(root);
  if (batches.length === 0) throw new Error('bakeTavernInstanceLighting: no InstancedMesh under root');

  const lamps = resolveLamps(root, options.lamps);
  const grid = buildGrid(batches, lamps, gridSize, aoRadius);
  // A real point light must not be occluded by its own lantern housing. The
  // A module places the warm pools inside small emissive fixtures; without
  // this cavity the DDA shadows almost every room piece from its own lamp.
  carveLampCavities(grid, lamps);
  const aoOffsets = buildAoOffsets(grid.cellSize, aoRadius);
  const aoWeight = aoOffsets.reduce((sum, offset) => sum + offset.weight, 0);
  if (aoWeight <= 0) throw new Error('bakeTavernInstanceLighting: empty AO kernel');

  // The two tavern pools are the only lights this adapter is allowed to hide.
  const warmLights = findWarmLights(root);
  const removeCount = removeLightCount(options.removeLights, warmLights.length);
  const savedLights: SavedLight[] = warmLights.slice(0, removeCount).map(light => ({
    light,
    visible: light.visible,
  }));
  for (const saved of savedLights) saved.light.visible = false;

  let instances = 0;
  let tintSum = 0;
  let tintMin = Number.POSITIVE_INFINITY;
  let tintMax = Number.NEGATIVE_INFINITY;

  for (const batch of batches) {
    const { mesh, entries, colors } = batch;
    // Temporarily remove this piece's own voxels so AO and shadows never count
    // the emitter as its own occluder.
    for (const entry of entries) {
      for (const cell of entry.cells) {
        const count = grid.counts[cell]!;
        grid.counts[cell] = count > 0 ? count - 1 : 0;
      }
      const occlusion = contactAo(entry, grid, aoOffsets, aoWeight);
      const ao = 1 - aoStrength * occlusion;
      const rgb = [
        ambient[0]!,
        ambient[1]!,
        ambient[2]!,
      ];
      for (let lampIndex = 0; lampIndex < lamps.length; lampIndex += 1) {
        const lamp = lamps[lampIndex]!;
        const light = lampAt(entry, lamp, grid, samples, lampIndex, inverseSquare);
        rgb[0]! += light * lamp.color.r;
        rgb[1]! += light * lamp.color.g;
        rgb[2]! += light * lamp.color.b;
      }
      // Orientation layer: a voxel's world up tells whether it is a floor, a
      // wall or a ceiling. Only the downward half is dimmed so the count of
      // real lights stays zero and the room keeps the warmer floor-to-ceiling
      // gradient of the reference without a global exposure change.
      const upY = orientation > 0 ? worldUp.clone().applyQuaternion(entry.rotation).y : 1;
      const orient = 1 - orientation * clamp01((1 - upY) * .5);
      const r = Math.min(maxTint, toneMap(rgb[0]! * exposure, reinhard)) * ao * orient;
      const g = Math.min(maxTint, toneMap(rgb[1]! * exposure, reinhard)) * ao * orient;
      const b = Math.min(maxTint, toneMap(rgb[2]! * exposure, reinhard)) * ao * orient;
      const offset = entry.index * 3;
      colors[offset] = r;
      colors[offset + 1] = g;
      colors[offset + 2] = b;
      const luminance = r * .2126 + g * .7152 + b * .0722;
      tintSum += luminance;
      if (luminance < tintMin) tintMin = luminance;
      if (luminance > tintMax) tintMax = luminance;
      for (const cell of entry.cells) grid.counts[cell] = grid.counts[cell]! + 1;
    }
    instances += entries.length;
    mesh.instanceColor = new InstancedBufferAttribute(colors, 3);
    mesh.instanceColor.setUsage(StaticDrawUsage);
    mesh.instanceColor.needsUpdate = true;
  }

  let solidCells = 0;
  for (let cell = 0; cell < grid.counts.length; cell += 1) {
    if (grid.counts[cell]! > 0) solidCells += 1;
  }

  let restored = false;
  const result: TavernInstanceBakeResult = {
    instances,
    meshes: batches.length,
    gridCells: grid.counts.length,
    solidCells,
    lightsRemoved: savedLights.length,
    averageTint: instances === 0 ? 0 : tintSum / instances,
    minTint: instances === 0 ? 0 : tintMin,
    maxTint: instances === 0 ? 0 : tintMax,
    milliseconds: performance.now() - started,
    restore() {
      if (restored) return;
      restored = true;
      for (const batch of batches) {
        batch.mesh.instanceColor = batch.previous;
        if (batch.previous) batch.previous.needsUpdate = true;
      }
      for (const saved of savedLights) saved.light.visible = saved.visible;
    },
  };
  return result;
}

function collectBatches(root: Object3D): MeshBatch[] {
  const batches: MeshBatch[] = [];
  const matrix = new Matrix4();
  const instanceMatrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();
  const corner = new Vector3();

  root.traverse(object => {
    const mesh = object as InstancedMesh;
    if (mesh.isInstancedMesh !== true || mesh.count <= 0) return;
    const entries: InstanceEntry[] = [];
    for (let index = 0; index < mesh.count; index += 1) {
      mesh.getMatrixAt(index, instanceMatrix);
      matrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix);
      matrix.decompose(position, rotation, scale);
      const half = new Vector3(Math.abs(scale.x) * .5, Math.abs(scale.y) * .5, Math.abs(scale.z) * .5);
      const min = new Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
      const max = new Vector3(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);
      for (const sign of CORNER_SIGNS) {
        corner.set(sign[0], sign[1], sign[2]).applyMatrix4(matrix);
        min.min(corner);
        max.max(corner);
      }
      entries.push({
        mesh,
        index,
        center: position.clone(),
        half,
        rotation: rotation.clone(),
        min,
        max,
        cells: [],
      });
    }
    if (entries.length === 0) return;
    batches.push({
      mesh,
      entries,
      colors: new Float32Array(mesh.count * 3),
      previous: mesh.instanceColor,
    });
  });
  return batches;
}

function resolveLamps(root: Object3D, explicit: readonly TavernBakeLamp[] | undefined): ResolvedLamp[] {
  if (explicit !== undefined) {
    const lamps: ResolvedLamp[] = [];
    for (const lamp of explicit) {
      const [x, y, z] = lamp.position;
      if (![x, y, z].every(Number.isFinite)) throw new Error('bakeTavernInstanceLighting: lamp position must be finite');
      const position = new Vector3(x, y, z).applyMatrix4(root.matrixWorld);
      lamps.push({
        position,
        color: lampColor(lamp.color),
        power: nonNegative(lamp.power ?? 5.5, 'lamp.power'),
        distance: nonNegative(lamp.distance ?? 11, 'lamp.distance'),
        decay: positive(lamp.decay ?? 2, 'lamp.decay'),
      });
    }
    return lamps;
  }

  const lamps: ResolvedLamp[] = [];
  root.traverse(object => {
    const light = object as PointLight;
    if (light.isPointLight !== true || light.name !== WARM_LIGHT_NAME) return;
    lamps.push({
      position: new Vector3().setFromMatrixPosition(light.matrixWorld),
      color: light.color.clone(),
      power: nonNegative(light.intensity, 'lamp.power'),
      distance: nonNegative(light.distance, 'lamp.distance'),
      decay: positive(light.decay, 'lamp.decay'),
    });
  });
  return lamps;
}

function lampColor(source: number | readonly [number, number, number] | undefined): Color {
  if (source === undefined) return new Color(DEFAULT_LAMP_COLOR);
  if (typeof source === 'number') {
    if (!Number.isFinite(source)) throw new Error('bakeTavernInstanceLighting: lamp color must be finite');
    return new Color(source);
  }
  const [r, g, b] = source;
  if (![r, g, b].every(Number.isFinite)) throw new Error('bakeTavernInstanceLighting: lamp color must be finite');
  return new Color(clamp01(r), clamp01(g), clamp01(b));
}

function buildGrid(
  batches: readonly MeshBatch[],
  lamps: readonly ResolvedLamp[],
  cellSize: number,
  aoRadius: number,
): VoxelGrid {
  const min = new Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
  const max = new Vector3(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);
  for (const batch of batches) {
    for (const entry of batch.entries) {
      min.min(entry.min);
      max.max(entry.max);
    }
  }
  for (const lamp of lamps) {
    min.min(lamp.position);
    max.max(lamp.position);
  }
  const margin = Math.max(1, aoRadius + cellSize * 2);
  min.subScalar(margin);
  max.addScalar(margin);
  const nx = Math.ceil((max.x - min.x) / cellSize) + 1;
  const ny = Math.ceil((max.y - min.y) / cellSize) + 1;
  const nz = Math.ceil((max.z - min.z) / cellSize) + 1;
  const cells = nx * ny * nz;
  if (!Number.isFinite(cells) || cells <= 0 || cells > MAX_GRID_CELLS) {
    throw new Error(`bakeTavernInstanceLighting: grid would be ${cells} cells (max ${MAX_GRID_CELLS})`);
  }

  const grid: VoxelGrid = {
    cellSize,
    origin: min,
    nx,
    ny,
    nz,
    counts: new Uint16Array(cells),
  };
  for (const batch of batches) {
    for (const entry of batch.entries) {
      const x0 = clampInteger(cellCoordinate(entry.min.x, min.x, cellSize), 0, nx - 1);
      const x1 = clampInteger(cellCoordinate(entry.max.x, min.x, cellSize), 0, nx - 1);
      const y0 = clampInteger(cellCoordinate(entry.min.y, min.y, cellSize), 0, ny - 1);
      const y1 = clampInteger(cellCoordinate(entry.max.y, min.y, cellSize), 0, ny - 1);
      const z0 = clampInteger(cellCoordinate(entry.min.z, min.z, cellSize), 0, nz - 1);
      const z1 = clampInteger(cellCoordinate(entry.max.z, min.z, cellSize), 0, nz - 1);
      for (let z = z0; z <= z1; z += 1) {
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const cell = x + nx * (y + ny * z);
            if (grid.counts[cell]! < 0xffff) grid.counts[cell] = grid.counts[cell]! + 1;
            entry.cells.push(cell);
          }
        }
      }
    }
  }
  return grid;
}

function carveLampCavities(grid: VoxelGrid, lamps: readonly ResolvedLamp[]): void {
  const radiusSq = LAMP_CAVITY_RADIUS * LAMP_CAVITY_RADIUS;
  for (const lamp of lamps) {
    const x0 = clampInteger(cellCoordinate(lamp.position.x - LAMP_CAVITY_RADIUS, grid.origin.x, grid.cellSize), 0, grid.nx - 1);
    const x1 = clampInteger(cellCoordinate(lamp.position.x + LAMP_CAVITY_RADIUS, grid.origin.x, grid.cellSize), 0, grid.nx - 1);
    const y0 = clampInteger(cellCoordinate(lamp.position.y - LAMP_CAVITY_RADIUS, grid.origin.y, grid.cellSize), 0, grid.ny - 1);
    const y1 = clampInteger(cellCoordinate(lamp.position.y + LAMP_CAVITY_RADIUS, grid.origin.y, grid.cellSize), 0, grid.ny - 1);
    const z0 = clampInteger(cellCoordinate(lamp.position.z - LAMP_CAVITY_RADIUS, grid.origin.z, grid.cellSize), 0, grid.nz - 1);
    const z1 = clampInteger(cellCoordinate(lamp.position.z + LAMP_CAVITY_RADIUS, grid.origin.z, grid.cellSize), 0, grid.nz - 1);
    for (let z = z0; z <= z1; z += 1) {
      const cz = grid.origin.z + (z + .5) * grid.cellSize;
      for (let y = y0; y <= y1; y += 1) {
        const cy = grid.origin.y + (y + .5) * grid.cellSize;
        for (let x = x0; x <= x1; x += 1) {
          const cx = grid.origin.x + (x + .5) * grid.cellSize;
          if ((cx - lamp.position.x) ** 2 + (cy - lamp.position.y) ** 2 + (cz - lamp.position.z) ** 2 >= radiusSq) continue;
          grid.counts[x + grid.nx * (y + grid.ny * z)] = 0;
        }
      }
    }
  }
}

function buildAoOffsets(cellSize: number, radius: number): AoOffset[] {
  const reach = Math.ceil(radius / cellSize);
  const offsets: AoOffset[] = [];
  for (let z = -reach; z <= reach; z += 1) {
    for (let y = -reach; y <= reach; y += 1) {
      for (let x = -reach; x <= reach; x += 1) {
        const distance = Math.hypot(x, y, z) * cellSize;
        if (distance > radius) continue;
        const weight = (1 - distance / radius) ** 2;
        if (weight <= 0) continue;
        offsets.push({ x, y, z, weight });
      }
    }
  }
  return offsets;
}

function contactAo(entry: InstanceEntry, grid: VoxelGrid, offsets: readonly AoOffset[], maxWeight: number): number {
  let total = 0;
  for (let axis = 0; axis < 3; axis += 1) {
    for (let sign = -1; sign <= 1; sign += 2) {
      const face = new Vector3(
        axis === 0 ? entry.half.x * sign : 0,
        axis === 1 ? entry.half.y * sign : 0,
        axis === 2 ? entry.half.z * sign : 0,
      ).applyQuaternion(entry.rotation).add(entry.center);
      let occupied = 0;
      for (const offset of offsets) {
        const cell = cellIndexAt(
          grid,
          face.x + offset.x * grid.cellSize,
          face.y + offset.y * grid.cellSize,
          face.z + offset.z * grid.cellSize,
        );
        if (cell >= 0 && grid.counts[cell]! > 0) occupied += offset.weight;
      }
      total += Math.min(1, occupied / maxWeight);
    }
  }
  return total / 6;
}

function lampAt(
  entry: InstanceEntry,
  lamp: ResolvedLamp,
  grid: VoxelGrid,
  samples: number,
  lampIndex: number,
  inverseSquare: boolean,
): number {
  if (lamp.power <= 0) return 0;
  const toLamp = lamp.position.clone().sub(entry.center);
  const centerDistance = toLamp.length();
  if (centerDistance <= 1e-6) return 1;
  if (lamp.distance > 0 && centerDistance >= lamp.distance) return 0;
  const direction = toLamp.divideScalar(centerDistance);
  // Sample from the piece's lamp-facing surface, not its center: brick and
  // shelf pieces are often embedded in a backing layer, so a center-origin
  // DDA starts inside neighboring geometry and shadows almost every piece.
  const localDirection = direction.clone().applyQuaternion(entry.rotation.clone().invert());
  const support = Math.abs(localDirection.x) * entry.half.x +
    Math.abs(localDirection.y) * entry.half.y +
    Math.abs(localDirection.z) * entry.half.z;
  const face = entry.center.clone().addScaledVector(direction, Math.min(centerDistance - .02, support + .10));
  const clear = support + .12 >= centerDistance;
  const window = lamp.distance > 0
    ? Math.max(0, 1 - (centerDistance / lamp.distance) ** 4) ** lamp.decay
    : 1;
  const attenuation = (inverseSquare
    ? lamp.power / Math.max(centerDistance * centerDistance, 1e-4)
    : lamp.power / (1 + centerDistance * centerDistance)) * window;
  if (attenuation <= 0) return 0;
  let visible = 0;
  for (let sample = 0; sample < samples; sample += 1) {
    const seed = Math.imul(entry.index + 1, 73856093) ^ Math.imul(lampIndex + 1, 19349663) ^
      Math.imul(sample + 1, 83492791);
    const origin = new Vector3(
      face.x + (hash01(seed) - .5) * .16,
      face.y + (hash01(seed ^ 0x9e37) - .5) * .16,
      face.z + (hash01(seed ^ 0x85eb) - .5) * .16,
    );
    const target = new Vector3(
      lamp.position.x + (hash01(seed ^ 0xc2b2) - .5) * .36,
      lamp.position.y + (hash01(seed ^ 0x27d4) - .5) * .36,
      lamp.position.z + (hash01(seed ^ 0x1656) - .5) * .36,
    );
    const visibility = clear || !ddaBlocked(grid, origin, target) ? 1 : SHADOW_FILL;
    visible += attenuation * visibility;
  }
  return visible / samples;
}

function ddaBlocked(grid: VoxelGrid, from: Vector3, to: Vector3): boolean {
  const size = grid.cellSize;
  let x = cellCoordinate(from.x, grid.origin.x, size);
  let y = cellCoordinate(from.y, grid.origin.y, size);
  let z = cellCoordinate(from.z, grid.origin.z, size);
  const endX = cellCoordinate(to.x, grid.origin.x, size);
  const endY = cellCoordinate(to.y, grid.origin.y, size);
  const endZ = cellCoordinate(to.z, grid.origin.z, size);
  if (x < 0 || y < 0 || z < 0 || x >= grid.nx || y >= grid.ny || z >= grid.nz) return false;
  if (endX < 0 || endY < 0 || endZ < 0 || endX >= grid.nx || endY >= grid.ny || endZ >= grid.nz) return false;
  if (x === endX && y === endY && z === endZ) return false;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const deltaX = dx !== 0 ? Math.abs(size / dx) : Number.POSITIVE_INFINITY;
  const deltaY = dy !== 0 ? Math.abs(size / dy) : Number.POSITIVE_INFINITY;
  const deltaZ = dz !== 0 ? Math.abs(size / dz) : Number.POSITIVE_INFINITY;
  let maxX = dx !== 0
    ? (grid.origin.x + (stepX > 0 ? x + 1 : x) * size - from.x) / dx
    : Number.POSITIVE_INFINITY;
  let maxY = dy !== 0
    ? (grid.origin.y + (stepY > 0 ? y + 1 : y) * size - from.y) / dy
    : Number.POSITIVE_INFINITY;
  let maxZ = dz !== 0
    ? (grid.origin.z + (stepZ > 0 ? z + 1 : z) * size - from.z) / dz
    : Number.POSITIVE_INFINITY;

  const limit = grid.nx + grid.ny + grid.nz + 3;
  for (let step = 0; step < limit; step += 1) {
    if (maxX <= maxY && maxX <= maxZ) {
      x += stepX;
      maxX += deltaX;
    } else if (maxY <= maxZ) {
      y += stepY;
      maxY += deltaY;
    } else {
      z += stepZ;
      maxZ += deltaZ;
    }
    if (x < 0 || y < 0 || z < 0 || x >= grid.nx || y >= grid.ny || z >= grid.nz) return false;
    if (x === endX && y === endY && z === endZ) return false;
    if (grid.counts[x + grid.nx * (y + grid.ny * z)]! > 0) return true;
  }
  return false;
}

function cellIndexAt(grid: VoxelGrid, x: number, y: number, z: number): number {
  const ix = cellCoordinate(x, grid.origin.x, grid.cellSize);
  const iy = cellCoordinate(y, grid.origin.y, grid.cellSize);
  const iz = cellCoordinate(z, grid.origin.z, grid.cellSize);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= grid.nx || iy >= grid.ny || iz >= grid.nz) return -1;
  return ix + grid.nx * (iy + grid.ny * iz);
}

function cellCoordinate(value: number, origin: number, size: number): number {
  return Math.floor((value - origin) / size);
}

function findWarmLights(root: Object3D): PointLight[] {
  const lights: PointLight[] = [];
  root.traverse(object => {
    const light = object as PointLight;
    if (light.isPointLight === true && light.name === WARM_LIGHT_NAME) lights.push(light);
  });
  return lights;
}

function removeLightCount(remove: boolean | number | undefined, available: number): number {
  if (remove === undefined || remove === false) return 0;
  if (remove === true) return available;
  if (!Number.isFinite(remove) || remove <= 0) return 0;
  return Math.min(available, Math.floor(remove));
}

function ambientTuple(value: readonly [number, number, number]): readonly [number, number, number] {
  const [r, g, b] = value;
  if (![r, g, b].every(Number.isFinite)) throw new Error('bakeTavernInstanceLighting: ambient must be finite');
  return [clamp01(r), clamp01(g), clamp01(b)];
}

function hash01(seed: number): number {
  let value = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampInteger(value: number, min: number, max: number): number {
  return clamp(Math.round(value), min, max);
}

function toneMap(value: number, reinhard: boolean): number {
  if (!reinhard) return clamp01(value);
  return clamp01(value / (1 + value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function positive(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`bakeTavernInstanceLighting: ${name} must be a positive number`);
  }
  return value;
}

function nonNegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`bakeTavernInstanceLighting: ${name} must be a non-negative number`);
  }
  return value;
}
