import * as THREE from 'three';
import type { TerrainChunk } from '../core/index';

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

function terrainColor(planetId: string, height: number): THREE.Color {
  // The palette is deliberately low-saturation and shared by chunk, not per-vertex materials.
  if (planetId === 'red-gravel') {
    if (height > 82) return new THREE.Color('#403b38');
    if (height > 65) return new THREE.Color('#9a5f49');
    return new THREE.Color('#bd8060');
  }
  if (planetId === 'silent-signal') {
    if (height > 55) return new THREE.Color('#68747a');
    if (height > 42) return new THREE.Color('#3f4b53');
    return new THREE.Color('#252d35');
  }
  return height > 58 ? new THREE.Color('#728d86') : new THREE.Color('#9ab29d');
}

/** Convert the canonical fixed triangulation to a Three.js render mesh and expose those exact
 * typed arrays to the physics adapter. Neither LOD nor render smoothing may rewrite collision. */
export function createTerrainRenderMesh(chunk: TerrainChunk): TerrainRenderMesh {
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
    const color = terrainColor(chunk.ownerId, height);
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
  geometry.computeVertexNormals();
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
