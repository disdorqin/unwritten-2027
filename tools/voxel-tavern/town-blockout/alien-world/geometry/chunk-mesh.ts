import * as THREE from 'three';
import { type TerrainChunk, type TerrainSampler } from '../core/index';
import {materialForTerrainVertex} from '../core/terrain-surfaces';

export interface TerrainCollisionMesh {
  readonly ownerId: string;
  readonly revision: string;
  readonly bounds: TerrainChunk['bounds'];
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly coverageRequired: true;
}

export interface TerrainRenderMesh {
  readonly ownerId: string;
  readonly revision: string;
  readonly bounds: TerrainChunk['bounds'];
  readonly lod: TerrainChunk['lod'];
  readonly geometry: THREE.BufferGeometry;
  readonly collision: TerrainCollisionMesh;
  dispose(): void;
}

function sharedTerrainNormals(chunk: TerrainChunk, sampler: TerrainSampler, positions: Float32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  const step = chunk.spacing;
  const clampEast = (east: number) => Math.max(sampler.bounds.minEast, Math.min(sampler.bounds.maxEast, east));
  const clampNorth = (north: number) => Math.max(sampler.bounds.minNorth, Math.min(sampler.bounds.maxNorth, north));
  for (let i = 0; i < positions.length; i += 3) {
    const east = positions[i], north = -positions[i + 2];
    const west = clampEast(east - step), right = clampEast(east + step);
    const south = clampNorth(north - step), northward = clampNorth(north + step);
    const riseEast = right === west ? 0 : (sampler.sample(right, north).height - sampler.sample(west, north).height) / (right - west);
    const riseNorth = northward === south ? 0 : (sampler.sample(east, northward).height - sampler.sample(east, south).height) / (northward - south);
    const inv = 1 / Math.hypot(riseEast, 1, riseNorth);
    normals[i] = -riseEast * inv;
    normals[i + 1] = inv;
    normals[i + 2] = riseNorth * inv;
  }
  return normals;
}

function terrainColor(planetId: string, height: number, east: number, north: number, seed: number): THREE.Color {
  const m=materialForTerrainVertex(planetId,seed,east,north,height);
  return new THREE.Color(m.srgb).multiplyScalar(m.multiplier);
}

/** Convert the canonical fixed triangulation to a Three.js render mesh and expose those exact
 * typed arrays to the physics adapter. Neither LOD nor render smoothing may rewrite collision. */
export function createTerrainRenderMesh(chunk: TerrainChunk, sampler?: TerrainSampler): TerrainRenderMesh {
  if (chunk.isDisposed()) throw new Error('cannot render a disposed terrain chunk');
  const positions = chunk.positions.slice();
  const indices = chunk.indices.slice();
  const vertexCount = positions.length / 3;
  const colors = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const tileSize = 16;
  for (let i = 0; i < vertexCount; i++) {
    const offset = i * 3;
    const east = positions[offset];
    const height = positions[offset + 1];
    const north = -positions[offset + 2];
    const color = terrainColor(chunk.ownerId, height, east, north, sampler?.seed ?? 0);
    colors[offset] = color.r;
    colors[offset + 1] = color.g;
    colors[offset + 2] = color.b;
    uv[i * 2] = east / tileSize;
    uv[i * 2 + 1] = north / tileSize;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  if (sampler) geometry.setAttribute('normal', new THREE.BufferAttribute(sharedTerrainNormals(chunk, sampler, positions), 3));
  else geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  let disposed = false;
  const collision: TerrainCollisionMesh = Object.freeze({
    ownerId: chunk.ownerId, revision: chunk.revision, bounds: chunk.bounds,
    positions, indices, coverageRequired: true,
  });
  return Object.freeze({
    ownerId: chunk.ownerId, revision: chunk.revision, bounds: chunk.bounds, lod: chunk.lod,
    geometry, collision,
    dispose: () => {
      if (disposed) return;
      geometry.dispose();
      positions.fill(0);
      indices.fill(0);
      disposed = true;
    },
  });
}
