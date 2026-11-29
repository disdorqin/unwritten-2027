/**
 * PF06: turns a development-time `StaticWorldCompile` into a derived pack.
 * Runs offline (Node or a build page); the runtime only loads the bytes.
 */

import type {BufferGeometry, Material, Mesh} from 'three';
import {
  STATIC_PACK_SCHEMA,
  encodeStaticPack,
  staticPackRevision,
  type StaticPack,
  type StaticPackChunk,
  type StaticPackChunkInfo,
  type StaticPackManifest,
  type StaticPackMaterial,
} from '../assets/static-pack.ts';
import type {StaticWorldCompile} from './static-world-compiler.ts';

export interface StaticPackExportOptions {
  readonly compile: StaticWorldCompile;
  readonly packId: string;
  readonly domainId: string;
  readonly scene: string;
  readonly compiler?: string;
  readonly notes?: readonly string[];
}

export interface StaticPackExport {
  readonly buffer: Uint8Array;
  readonly manifest: StaticPackManifest;
  readonly chunks: number;
  readonly revision: string;
  /** Instanced batches stay on the live instanced path and are not packed. */
  readonly skippedInstanced: number;
}

/** Serializes a three material into the pack material table (deterministic key). */
export function serializePackMaterial(material: Material): StaticPackMaterial {
  const anyMaterial = material as Material & {
    color?: {getHex: () => number};
    roughness?: number;
    metalness?: number;
    emissive?: {getHex: () => number};
    emissiveIntensity?: number;
  };
  const color = anyMaterial.color ? anyMaterial.color.getHex() : 0xffffff;
  const roughness = typeof anyMaterial.roughness === 'number' ? anyMaterial.roughness : 1;
  const metalness = typeof anyMaterial.metalness === 'number' ? anyMaterial.metalness : 0;
  const emissive = anyMaterial.emissive ? anyMaterial.emissive.getHex() : 0;
  const emissiveIntensity = typeof anyMaterial.emissiveIntensity === 'number' ? anyMaterial.emissiveIntensity : 1;
  const key = `mat:${material.type}:${color.toString(16)}:${roughness.toFixed(3)}:${metalness.toFixed(3)}:${material.transparent ? 1 : 0}:${material.opacity.toFixed(3)}:${material.side}:${material.vertexColors ? 1 : 0}:${emissive.toString(16)}:${emissiveIntensity.toFixed(3)}`;
  return {key, type: material.type, color, roughness, metalness, transparent: material.transparent, opacity: material.opacity, side: material.side, vertexColors: material.vertexColors, emissive, emissiveIntensity};
}

function readAttribute(geometry: BufferGeometry, name: 'position' | 'normal' | 'color'): Float32Array | undefined {
  const attribute = geometry.getAttribute(name);
  if (!attribute) return undefined;
  const out = new Float32Array(attribute.count * 3);
  for (let index = 0; index < attribute.count; index += 1) {
    out[index * 3] = attribute.getX(index);
    out[index * 3 + 1] = attribute.getY(index);
    out[index * 3 + 2] = attribute.getZ(index);
  }
  return out;
}

function readIndices(geometry: BufferGeometry): Uint32Array {
  const index = geometry.getIndex();
  if (!index) {
    const count = geometry.getAttribute('position').count;
    const sequential = new Uint32Array(count);
    for (let vertex = 0; vertex < count; vertex += 1) sequential[vertex] = vertex;
    return sequential;
  }
  return Uint32Array.from(index.array as ArrayLike<number>);
}

function packLayoutKey(geometry: BufferGeometry): string {
  const attributes = Object.keys(geometry.attributes)
    .sort()
    .map((name) => {
      const attribute = geometry.getAttribute(name);
      return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`;
    });
  const groups = geometry.groups.map((group) => `${group.start}:${group.count}:${group.materialIndex ?? -1}`);
  return `layout:${attributes.join(',')}:idx${geometry.getIndex() ? 1 : 0}:morph${geometry.morphAttributes.position?.length ?? 0}:g${groups.join('|')}`;
}

function isMesh(object: unknown): object is Mesh {
  return Boolean(object && (object as Mesh).isMesh && (object as Mesh).geometry && (object as Mesh).material);
}

function isInstancedMesh(object: unknown): boolean {
  return Boolean(object && (object as Mesh & {isInstancedMesh?: boolean}).isInstancedMesh === true);
}

/**
 * Compiles nothing itself: it consumes the already compiled chunks, flattens
 * their proxy batch meshes into pack chunks and computes the revision.
 */
export function exportStaticPack(options: StaticPackExportOptions): StaticPackExport {
  const chunks: StaticPackChunk[] = [];
  const chunkInfo: StaticPackChunkInfo[] = [];
  const materials = new Map<string, StaticPackMaterial>();
  let offset = 0;
  let triangles = 0;
  let vertices = 0;
  let batchIndex = 0;
  let skippedInstanced = 0;
  for (const compiled of options.compile.chunks) {
    const meshes = compiled.object.children.filter((child): child is Mesh => isMesh(child) && !isInstancedMesh(child));
    skippedInstanced += compiled.object.children.filter(isInstancedMesh).length;
    for (const mesh of meshes) {
      const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
      if (Array.isArray(mesh.material)) throw new Error('exportStaticPack: proxy batches must have a single material');
      const serialized = serializePackMaterial(material);
      materials.set(serialized.key, serialized);
      const positions = readAttribute(mesh.geometry, 'position');
      if (!positions) throw new Error(`exportStaticPack: ${compiled.chunkId} batch has no positions`);
      if (!mesh.geometry.getAttribute('normal')) {
        // Derived batches inherit whatever the source authored; some props ship
        // without normals and used an unlit material. The pack format stores
        // normals for every chunk, so derive them on the throwaway merge
        // geometry instead of pretending the source had them.
        mesh.geometry.computeVertexNormals();
      }
      const normals = readAttribute(mesh.geometry, 'normal');
      if (!normals) throw new Error(`exportStaticPack: ${compiled.chunkId} batch has no normals`);
      const colors = readAttribute(mesh.geometry, 'color');
      const indices = readIndices(mesh.geometry);
      const vertexCount = positions.length / 3;
      const chunkId = `${compiled.chunkId}#${batchIndex}`;
      batchIndex += 1;
      const byteLength = vertexCount * 24 + (colors ? vertexCount * 12 : 0) + indices.length * 4;
      const chunk: StaticPackChunk = {
        chunkId,
        materialKey: serialized.key,
        layoutKey: packLayoutKey(mesh.geometry),
        positions,
        normals,
        colors,
        indices,
      };
      chunks.push(chunk);
      chunkInfo.push({chunkId, materialKey: serialized.key, layoutKey: chunk.layoutKey, vertexCount, triangleCount: indices.length / 3, indexCount: indices.length, hasColors: Boolean(colors), byteOffset: offset, byteLength});
      offset += byteLength;
      vertices += vertexCount;
      triangles += indices.length / 3;
    }
  }
  const baseManifest: StaticPackManifest = {
    schema: STATIC_PACK_SCHEMA,
    packId: options.packId,
    domainId: options.domainId,
    revision: 'pending',
    source: {scene: options.scene, compiler: options.compiler ?? 'engine-perf/static-world-compiler', notes: options.notes ?? []},
    chunks: chunkInfo,
    materials: [...materials.values()].sort((a, b) => a.key.localeCompare(b.key)),
    totalBytes: offset,
    stats: {chunks: chunks.length, draws: chunks.length, triangles, vertices},
  };
  const first = encodeStaticPack({manifest: baseManifest, chunks});
  const revision = staticPackRevision(first);
  const manifest = {...baseManifest, revision};
  const buffer = encodeStaticPack({manifest, chunks} satisfies StaticPack);
  return {buffer, manifest, chunks: chunks.length, revision, skippedInstanced};
}

