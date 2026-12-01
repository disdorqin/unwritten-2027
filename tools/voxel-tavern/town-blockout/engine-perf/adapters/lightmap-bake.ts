/**
 * PF04-B: bakes a fixed interior lamp into a lightmap texture for one room.
 *
 * Only planar, axis-aligned surfaces are baked (the authoring format the town
 * interiors use: floor/ceiling/wall planes and simple boxes). Everything else
 * is reported as unsupported and keeps its realtime lighting, matching the
 * "不牺牲真实环境细节" rule: the sun and moving lights stay realtime, only the
 * fixed lamp's direct light and its visible bounce are frozen.
 */

import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
} from 'three';
import {
  encodeLightmapSidecar,
  lightmapAtlasFill,
  lightmapUvBounds,
  packLightmapAtlas,
  planarLightmapFrame,
  type LightmapAxis,
  type LightmapPlacement,
  type LightmapPlanarFrame,
  type LightmapSidecar,
} from '../rendering/lightmap-atlas.ts';

export type LightmapLamp = Readonly<{
  position: readonly [number, number, number];
  color?: readonly [number, number, number];
  /** Luminous intensity in the same arbitrary unit as the demo's exposure. */
  intensity: number;
  /** Optional cutoff distance; sunlight is not baked. */
  distance?: number;
}>;

export interface LightmapBakeOptions {
  readonly meshes: readonly Mesh[];
  readonly room: string;
  readonly revision: string;
  readonly lamp: LightmapLamp;
  readonly atlasSize?: number;
  readonly texelsPerMetre?: number;
  readonly padding?: number;
  readonly ambient?: number;
  readonly maxRays?: number;
  readonly now?: () => number;
}

export interface LightmapBakeResult {
  readonly texture: DataTexture;
  readonly sidecar: LightmapSidecar;
  readonly appliedMeshes: number;
  readonly unsupportedMeshes: readonly string[];
  /** Surfaces whose rectangle did not fit the atlas (never silently dropped). */
  readonly overflow: readonly string[];
  readonly stats: Readonly<{
    meshes: number;
    rectangles: number;
    texels: number;
    rays: number;
    occluded: number;
    fill: number;
    texelsPerMetre: number;
    milliseconds: number;
  }>;
}

const AXES: Record<LightmapAxis, {u: 0 | 1 | 2; v: 0 | 1 | 2; normal: 0 | 1 | 2}> = {
  x: {u: 2, v: 1, normal: 0},
  y: {u: 0, v: 2, normal: 1},
  z: {u: 0, v: 1, normal: 2},
};

function dominantAxis(normal: Vector3): LightmapAxis {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (ax >= ay && ax >= az) return 'x';
  if (ay >= ax && ay >= az) return 'y';
  return 'z';
}

type PlanarSurface = {
  mesh: Mesh;
  /** The authored geometry that receives the uv1 attribute. */
  source: BufferGeometry;
  axis: LightmapAxis;
  frame: LightmapPlanarFrame;
  minU: number;
  minV: number;
  width: number;
  height: number;
  /** World coordinate on the plane's normal axis (planes have zero extent there). */
  planeCoord: number;
  normal: Vector3;
  /** Author-space vertices (one per authored vertex, already in world space). */
  sourcePositions: Float32Array;
};

/**
 * Returns the UV1 attribute plus texel count for one planar mesh, or a reason
 * string when the surface is not a single-axis plane.
 */
function planSurface(mesh: Mesh, texelsPerMetre: number): PlanarSurface | string {
  const source = mesh.geometry;
  if (!source || !source.attributes.position) return 'no positions';
  mesh.updateWorldMatrix(true, false);
  const triangles = source.index ? source.toNonIndexed() : source;
  const position = triangles.getAttribute('position');
  const positions = new Float32Array(position.count * 3);
  const world = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    world.set(position.getX(index), position.getY(index), position.getZ(index)).applyMatrix4(mesh.matrixWorld);
    positions[index * 3] = world.x;
    positions[index * 3 + 1] = world.y;
    positions[index * 3 + 2] = world.z;
  }
  // The authored vertices get the UV1 attribute; keep their world positions too.
  const authored = source.getAttribute('position');
  const sourcePositions = new Float32Array(authored.count * 3);
  for (let index = 0; index < authored.count; index += 1) {
    world.set(authored.getX(index), authored.getY(index), authored.getZ(index)).applyMatrix4(mesh.matrixWorld);
    sourcePositions[index * 3] = world.x;
    sourcePositions[index * 3 + 1] = world.y;
    sourcePositions[index * 3 + 2] = world.z;
  }
  // Every triangle on a planar surface must agree on the dominant axis.
  const normal = new Vector3();
  let axis: LightmapAxis | null = null;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  for (let vertex = 0; vertex < positions.length; vertex += 9) {
    a.set(positions[vertex], positions[vertex + 1], positions[vertex + 2]);
    b.set(positions[vertex + 3], positions[vertex + 4], positions[vertex + 5]);
    c.set(positions[vertex + 6], positions[vertex + 7], positions[vertex + 8]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac);
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();
    const triangleAxis = dominantAxis(normal);
    if (axis === null) axis = triangleAxis;
    else if (axis !== triangleAxis) return 'mixed axes';
  }
  if (axis === null) return 'degenerate';
  normal.set(0, 0, 0);
  for (let vertex = 0; vertex < positions.length; vertex += 9) {
    a.set(positions[vertex], positions[vertex + 1], positions[vertex + 2]);
    b.set(positions[vertex + 3], positions[vertex + 4], positions[vertex + 5]);
    c.set(positions[vertex + 6], positions[vertex + 7], positions[vertex + 8]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const face = new Vector3().crossVectors(ab, ac);
    if (face.lengthSq() > 1e-12) normal.add(face.normalize());
  }
  if (normal.lengthSq() < 1e-9) return 'degenerate normal';
  normal.normalize();
  const frame = planarLightmapFrame([normal.x, normal.y, normal.z]);
  const mapping = AXES[axis];
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let planeSum = 0;
  for (let index = 0; index < sourcePositions.length; index += 3) {
    const u = sourcePositions[index + mapping.u];
    const v = sourcePositions[index + mapping.v];
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
    planeSum += sourcePositions[index + mapping.normal];
  }
  const width = Math.max(1e-4, maxU - minU);
  const height = Math.max(1e-4, maxV - minV);
  if (width * texelsPerMetre > 2048 || height * texelsPerMetre > 2048) return 'surface too large';
  if (triangles !== source) triangles.dispose();
  return {
    mesh,
    source,
    axis,
    frame,
    minU,
    minV,
    width,
    height,
    planeCoord: planeSum / (sourcePositions.length / 3),
    normal,
    sourcePositions,
  };
}

function surfaceUv(surface: PlanarSurface, world: Vector3): readonly [number, number] {
  const mapping = AXES[surface.axis];
  const coords = [world.x, world.y, world.z];
  return [(coords[mapping.u] - surface.minU) / surface.width, (coords[mapping.v] - surface.minV) / surface.height];
}

function surfacePoint(surface: PlanarSurface, u: number, v: number): Vector3 {
  const mapping = AXES[surface.axis];
  const coords = [0, 0, 0];
  coords[mapping.u] = surface.minU + u * surface.width;
  coords[mapping.v] = surface.minV + v * surface.height;
  coords[mapping.normal] = surface.planeCoord;
  return new Vector3(coords[0], coords[1], coords[2]);
}

/**
 * Bakes the lamp into an RGBA8 atlas and returns a `DataTexture` plus the
 * authoring sidecar. The caller keeps ownership of the source geometries; the
 * clones used for measurement are disposed before returning.
 */
export function bakeRoomLightmap(options: LightmapBakeOptions): LightmapBakeResult {
  const started = options.now?.() ?? performance.now();
  const atlasSize = options.atlasSize ?? 256;
  const texelsPerMetre = options.texelsPerMetre ?? 24;
  const padding = options.padding ?? 2;
  const ambient = options.ambient ?? 0.16;
  const lampColor = options.lamp.color ?? [1, 0.92, 0.8];
  const lamp = new Vector3(...options.lamp.position);
  const unsupported: string[] = [];
  const surfaces: PlanarSurface[] = [];
  for (const mesh of options.meshes) {
    if (Array.isArray(mesh.material)) {
      unsupported.push(`${mesh.name || 'mesh'}: multi-material`);
      continue;
    }
    const planned = planSurface(mesh, texelsPerMetre);
    if (typeof planned === 'string') {
      unsupported.push(`${mesh.name || `mesh#${mesh.id}`}: ${planned}`);
      continue;
    }
    if (planned.normal.dot(new Vector3(...options.lamp.position).sub(planned.mesh.position)) < 0) {
      // Surfaces facing away from the lamp get only ambient; still baked so a
      // later reposition of the room does not change which surfaces exist.
    }
    surfaces.push(planned);
  }
  const plan = packLightmapAtlas(
    surfaces.map((surface) => ({
      id: surface.mesh.name || `mesh#${surface.mesh.id}`,
      width: surface.width * texelsPerMetre + 1,
      height: surface.height * texelsPerMetre + 1,
      axis: surface.axis,
      flipped: surface.frame.flipped,
    })),
    atlasSize,
    padding,
  );
  const placementById = new Map(plan.placements.map((placement) => [placement.id, placement]));
  const data = new Uint8Array(atlasSize * atlasSize * 4);
  // Ambient floor for every texel keeps unsupported/unbaked areas neutral.
  const ambientByte = Math.round(Math.min(1, ambient) * 255);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = ambientByte;
    data[index + 1] = ambientByte;
    data[index + 2] = ambientByte;
    data[index + 3] = 255;
  }
  const raycaster = new Raycaster();
  const occluders = options.meshes.filter((mesh): mesh is Mesh => !Array.isArray(mesh.material));
  const maxRays = options.maxRays ?? 2_000_000;
  let rays = 0;
  let occluded = 0;
  let texels = 0;
  const irradiance = new Float32Array(3);
  const sun = new Vector3();
  for (const surface of surfaces) {
    const id = surface.mesh.name || `mesh#${surface.mesh.id}`;
    const placement = placementById.get(id);
    if (!placement) continue;
    const bounds = lightmapUvBounds(placement, atlasSize);
    const widthPx = placement.width;
    const heightPx = placement.height;
    const uv1 = new Float32Array((surface.sourcePositions.length / 3) * 2);
    for (let vertex = 0; vertex < surface.sourcePositions.length; vertex += 3) {
      const world = new Vector3(
        surface.sourcePositions[vertex],
        surface.sourcePositions[vertex + 1],
        surface.sourcePositions[vertex + 2],
      );
      const [u, v] = surfaceUv(surface, world);
      const attributeIndex = vertex / 3;
      uv1[attributeIndex * 2] = bounds.u0 + Math.min(1, Math.max(0, u)) * (bounds.u1 - bounds.u0);
      uv1[attributeIndex * 2 + 1] = bounds.v0 + Math.min(1, Math.max(0, v)) * (bounds.v1 - bounds.v0);
    }
    surface.source.setAttribute('uv1', new BufferAttribute(uv1, 2));
    // Bake each texel's world position through the same planar mapping.
    for (let y = 0; y < heightPx; y += 1) {
      for (let x = 0; x < widthPx; x += 1) {
        const point = surfacePoint(surface, (x + 0.5) / widthPx, (y + 0.5) / heightPx);
        sun.subVectors(lamp, point);
        const distance = sun.length();
        if (distance < 1e-5) continue;
        sun.multiplyScalar(1 / distance);
        const cosine = Math.max(0, surface.normal.dot(sun));
        if (cosine <= 0) continue;
        if (options.lamp.distance !== undefined && distance > options.lamp.distance) continue;
        rays += 1;
        if (rays > maxRays) continue;
        raycaster.set(point.clone().addScaledVector(surface.normal, 0.02), sun);
        raycaster.far = distance - 0.05;
        const hits = raycaster.intersectObjects(occluders, false);
        if (hits.length > 0) {
          occluded += 1;
          continue;
        }
        const intensity = options.lamp.intensity / Math.max(0.25, distance * distance);
        irradiance[0] = ambient + intensity * cosine * lampColor[0];
        irradiance[1] = ambient + intensity * cosine * lampColor[1];
        irradiance[2] = ambient + intensity * cosine * lampColor[2];
        const offset = ((placement.y + y) * atlasSize + placement.x + x) * 4;
        data[offset] = Math.round(Math.min(1, irradiance[0]) * 255);
        data[offset + 1] = Math.round(Math.min(1, irradiance[1]) * 255);
        data[offset + 2] = Math.round(Math.min(1, irradiance[2]) * 255);
        data[offset + 3] = 255;
        texels += 1;
      }
    }
  }
  dilatePlacements(data, atlasSize, plan.placements, padding);
  const texture = new DataTexture(data, atlasSize, atlasSize, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  // three selects the UV set through Texture.channel; channel 1 = uv1.
  texture.channel = 1;
  const sidecar = encodeLightmapSidecar({
    atlasSize,
    padding,
    texelsPerMetre,
    rooms: [options.room],
    placements: plan.placements.map((placement) => ({
      ...placement,
      room: options.room,
      revision: options.revision,
    })),
    generatedAt: new Date().toISOString(),
  });
  const milliseconds = (options.now?.() ?? performance.now()) - started;
  return {
    texture,
    sidecar,
    appliedMeshes: surfaces.length,
    unsupportedMeshes: unsupported,
    overflow: plan.overflow,
    stats: {
      meshes: options.meshes.length,
      rectangles: plan.placements.length,
      texels,
      rays,
      occluded,
      fill: lightmapAtlasFill(plan),
      texelsPerMetre,
      milliseconds,
    },
  };
}

/**
 * Applies a bake to the meshes it covered: clones the standard material so the
 * authored material is untouched, and swaps in the baked lightmap + UV1.
 */
export function applyRoomLightmap(
  meshes: readonly Mesh[],
  bake: LightmapBakeResult,
  intensity = 1.4,
): readonly MeshStandardMaterial[] {
  const created: MeshStandardMaterial[] = [];
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!(material instanceof MeshStandardMaterial)) continue;
    if (!mesh.geometry.getAttribute('uv1')) continue;
    const clone = material.clone();
    clone.lightMap = bake.texture;
    clone.lightMapIntensity = intensity;
    clone.needsUpdate = true;
    mesh.material = clone;
    created.push(clone);
  }
  return created;
}

/**
 * Extends each rect's edge texels into the padding so bilinear taps at the
 * border cannot sample the neutral atlas background (which otherwise shows up
 * as a dark seam around every surface).
 */
function dilatePlacements(data: Uint8Array, atlasSize: number, placements: readonly LightmapPlacement[], padding: number): void {
  const copy = (dx: number, dy: number, sx: number, sy: number): void => {
    if (dx < 0 || dy < 0 || dx >= atlasSize || dy >= atlasSize) return;
    const target = (dy * atlasSize + dx) * 4;
    const source = (sy * atlasSize + sx) * 4;
    data[target] = data[source];
    data[target + 1] = data[source + 1];
    data[target + 2] = data[source + 2];
    data[target + 3] = data[source + 3];
  };
  for (const placement of placements) {
    const left = placement.x;
    const right = placement.x + placement.width - 1;
    const top = placement.y;
    const bottom = placement.y + placement.height - 1;
    for (let pad = 1; pad <= padding; pad += 1) {
      for (let y = top; y <= bottom; y += 1) {
        copy(left - pad, y, left, y);
        copy(right + pad, y, right, y);
      }
      for (let x = left - pad; x <= right + pad; x += 1) {
        copy(x, top - pad, x, top);
        copy(x, bottom + pad, x, bottom);
      }
    }
  }
}
