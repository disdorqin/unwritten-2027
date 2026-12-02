/**
 * PF06 runtime loader: rebuilds static geometry from derived pack bytes. It
 * never runs the static compiler, so repeated scene entries cost zero rebuilds
 * and zero authoring-time generation.
 */

import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Uint32BufferAttribute,
  type Material,
  type Side,
} from 'three';
import {decodeStaticPack, type StaticPackMaterial, type StaticPack} from '../assets/static-pack.ts';

export interface StaticPackLoadOptions {
  /** Optional override: return a material for the pack material entry. */
  readonly materialFor?: (material: StaticPackMaterial) => Material | undefined;
}

export interface LoadedStaticPack {
  readonly group: Group;
  readonly meshes: readonly Mesh[];
  readonly materials: readonly Material[];
  readonly stats: {readonly chunks: number; readonly draws: number; readonly triangles: number; readonly vertices: number; readonly bytes: number; readonly revision: string};
  dispose(): void;
}

/** Builds one BufferGeometry from a decoded chunk (positions/normals/colors/index). */
export function geometryFromPackChunk(chunk: StaticPack['chunks'][number]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(chunk.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(chunk.normals, 3));
  if (chunk.colors) geometry.setAttribute('color', new Float32BufferAttribute(chunk.colors, 3));
  geometry.setIndex(new Uint32BufferAttribute(chunk.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** Creates a MeshStandardMaterial matching the pack material entry. */
export function materialFromPack(material: StaticPackMaterial): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: material.color,
    roughness: material.roughness,
    metalness: material.metalness,
    transparent: material.transparent,
    opacity: material.opacity,
    side: material.side as Side,
    vertexColors: material.vertexColors,
    emissive: material.emissive,
    emissiveIntensity: material.emissiveIntensity,
  });
}

/** Decodes pack bytes and builds a ready-to-add group. */
export function loadStaticPack(buffer: Uint8Array, options: StaticPackLoadOptions = {}): LoadedStaticPack {
  return loadStaticPackFromDecoded(decodeStaticPack(buffer), options);
}

/** Builds a group from an already-decoded pack. Hosts that validate the
 * manifest first (revision/packId) avoid paying the decode twice. */
export function loadStaticPackFromDecoded(pack: StaticPack, options: StaticPackLoadOptions = {}): LoadedStaticPack {
  const materialByKey = new Map<string, Material>();
  const overriddenKeys = new Set<string>();
  for (const entry of pack.manifest.materials) {
    const override = options.materialFor?.(entry);
    if (override) overriddenKeys.add(entry.key);
    materialByKey.set(entry.key, override ?? materialFromPack(entry));
  }
  const group = new Group();
  group.name = `static-pack:${pack.manifest.packId}`;
  const meshes: Mesh[] = [];
  for (const chunk of pack.chunks) {
    const geometry = geometryFromPackChunk(chunk);
    const material = materialByKey.get(chunk.materialKey);
    if (!material) {
      geometry.dispose();
      throw new Error(`loadStaticPack: missing material ${chunk.materialKey}`);
    }
    const mesh = new Mesh(geometry, material);
    mesh.name = chunk.chunkId;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    meshes.push(mesh);
  }
  let disposed = false;
  return {
    group,
    meshes,
    materials: [...materialByKey.values()],
    stats: {
      chunks: pack.manifest.stats.chunks,
      draws: pack.manifest.stats.draws,
      triangles: pack.manifest.stats.triangles,
      vertices: pack.manifest.stats.vertices,
      bytes: pack.manifest.totalBytes,
      revision: pack.manifest.revision,
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const [key, material] of materialByKey) {
        if (!overriddenKeys.has(key)) material.dispose();
      }
      group.clear();
    },
  };
}

