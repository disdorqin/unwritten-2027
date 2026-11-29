/**
 * PF04-B offline "contact darkening" for arbitrary static interior meshes.
 *
 * Voxel AO (PF04-A) needs a voxel occupancy grid. Real interiors also contain
 * furniture, window frames and thin non-voxel shells, so this bake casts a
 * deterministic cosine-weighted hemisphere of short rays from every vertex
 * against the static occluder set and multiplies the result into vertex
 * colors. It is meant for development-time baking of closed static interiors
 * (one room at a time); it never touches collision, picking or lighting state,
 * and it refuses non-static or unbounded inputs.
 */

import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Raycaster,
  Matrix3,
  Vector3,
  type Object3D,
} from 'three';
import {hemisphereSamples, orthonormalBasis, rotateSample} from '../rendering/hemisphere-samples.ts';

export interface MeshAoBakeOptions {
  /** Static meshes that can block ambient light. Defaults to the baked mesh itself. */
  readonly occluders?: readonly Object3D[];
  /** Rays per vertex (4..256). Default 24. */
  readonly samples?: number;
  /** Maximum ray length in world units. Default 0.9. */
  readonly radius?: number;
  /** Brightness floor: fully occluded vertices keep this multiplier. Default 0.4. */
  readonly minBrightness?: number;
  /** Offset along the normal to avoid self intersection (world units). Default 0.02. */
  readonly bias?: number;
  /** Multiply into an existing color attribute instead of replacing it. Default false. */
  readonly multiplyExisting?: boolean;
  /** Upper bound of rays for one bake call, to keep dev-time baking bounded. Default 2_000_000. */
  readonly maxRays?: number;
}

export interface MeshAoBakeResult {
  readonly geometry: BufferGeometry;
  /** True when the input geometry had an index buffer that had to be dropped. */
  readonly deindexed: boolean;
  readonly sampleCount: number;
  readonly vertexCount: number;
  readonly rays: number;
  readonly hits: number;
  readonly averageOcclusion: number;
  readonly milliseconds: number;
}

const MIN_SAMPLES = 4;
const MAX_SAMPLES = 256;

/**
 * Bakes hemisphere AO into a cloned, de-indexed geometry's `color` attribute.
 * The source geometry is never mutated. Vertex normals come from the source
 * attribute (computed if missing), transformed by the mesh's normal matrix.
 */
export function bakeMeshAmbientOcclusion(mesh: Mesh, options: MeshAoBakeOptions = {}): MeshAoBakeResult {
  const started = performance.now();
  const samples = clampInteger(options.samples ?? 24, MIN_SAMPLES, MAX_SAMPLES);
  const radius = positive(options.radius ?? 0.9, 'radius');
  const minBrightness = clamp01(options.minBrightness ?? 0.4);
  const bias = nonNegative(options.bias ?? 0.02, 'bias');
  const occluders = options.occluders ?? [mesh];
  if (occluders.length === 0) throw new Error('bakeMeshAmbientOcclusion: at least one occluder is required');

  const source = mesh.geometry;
  if (!source.getAttribute('position')) throw new Error('bakeMeshAmbientOcclusion: geometry has no position attribute');
  const deindexed = source.getIndex() !== null;
  const geometry = deindexed ? source.toNonIndexed() : source.clone();
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();

  mesh.updateWorldMatrix(true, false);
  const worldMatrix = mesh.matrixWorld;
  const normalMatrix = new Matrix3().getNormalMatrix(worldMatrix);
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const vertexCount = positions.count;
  if (vertexCount * samples > (options.maxRays ?? 2_000_000)) {
    throw new Error(`bakeMeshAmbientOcclusion: ${vertexCount * samples} rays exceed maxRays budget`);
  }

  const existing = geometry.getAttribute('color');
  const colors = new Float32Array(vertexCount * 3);
  if (existing && options.multiplyExisting) {
    for (let i = 0; i < vertexCount; i += 1) {
      colors[i * 3] = existing.getX(i);
      colors[i * 3 + 1] = existing.getY(i);
      colors[i * 3 + 2] = existing.getZ(i);
    }
  } else {
    colors.fill(1);
  }

  const directions = hemisphereSamples(samples);
  const raycaster = new Raycaster();
  raycaster.far = radius;
  const origin = new Vector3();
  const direction = new Vector3();
  const rotated = new Float32Array(3);
  let hits = 0;
  let rays = 0;

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    origin.fromBufferAttribute(positions, vertex).applyMatrix4(worldMatrix);
    direction.fromBufferAttribute(normals, vertex);
    if (direction.lengthSq() === 0) direction.set(0, 1, 0);
    direction.normalize();
    direction.applyMatrix3(normalMatrix).normalize();
    const basis = orthonormalBasis(direction.x, direction.y, direction.z);
    const ox = origin.x + direction.x * bias;
    const oy = origin.y + direction.y * bias;
    const oz = origin.z + direction.z * bias;
    let occluded = 0;
    for (let sample = 0; sample < samples; sample += 1) {
      rotateSample(basis, directions[sample * 3]!, directions[sample * 3 + 1]!, directions[sample * 3 + 2]!, direction.x, direction.y, direction.z, rotated, 0);
      const length = Math.hypot(rotated[0]!, rotated[1]!, rotated[2]!) || 1;
      direction.set(rotated[0]! / length, rotated[1]! / length, rotated[2]! / length);
      origin.set(ox, oy, oz);
      raycaster.set(origin, direction);
      rays += 1;
      if (raycaster.intersectObjects(occluders as Object3D[], true).length > 0) occluded += 1;
    }
    hits += occluded;
    const occlusion = occluded / samples;
    const factor = minBrightness + (1 - minBrightness) * (1 - occlusion);
    colors[vertex * 3] *= factor;
    colors[vertex * 3 + 1] *= factor;
    colors[vertex * 3 + 2] *= factor;
  }

  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return {
    geometry,
    deindexed,
    sampleCount: samples,
    vertexCount,
    rays,
    hits,
    averageOcclusion: rays === 0 ? 0 : hits / rays,
    milliseconds: performance.now() - started,
  };
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new Error('bakeMeshAmbientOcclusion: samples must be finite');
  return Math.min(max, Math.max(min, Math.round(value)));
}

function positive(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`bakeMeshAmbientOcclusion: ${name} must be a positive number`);
  return value;
}

function nonNegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new Error(`bakeMeshAmbientOcclusion: ${name} must be a non-negative number`);
  return value;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) throw new Error('bakeMeshAmbientOcclusion: minBrightness must be finite');
  return Math.min(1, Math.max(0, value));
}

