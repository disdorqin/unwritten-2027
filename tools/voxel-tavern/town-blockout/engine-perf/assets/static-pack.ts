/**
 * PF06 derived static asset pack: a self-describing binary container produced
 * by development-time compilation. Pure core: no three.js import.
 *
 * Layout: magic "TWPK" | u16 version | u32 manifestJsonBytes | manifest JSON |
 * 4-byte padding | chunk data. Each chunk is positions f32*3n, normals f32*3n,
 * optional colors f32*3n, indices u32*m, all little-endian.
 *
 * The manifest is the contract: revision, source scene/compiler, per-chunk
 * counts/offsets and materials. Runtime loaders rebuild BufferGeometry from the
 * bytes; they never run the compiler again.
 */

export const STATIC_PACK_SCHEMA = 'town-engine-perf/static-pack@1' as const;
export const STATIC_PACK_MAGIC = 'TWPK';
export const STATIC_PACK_VERSION = 1;

export interface StaticPackChunk {
  readonly chunkId: string;
  readonly materialKey: string;
  readonly layoutKey: string;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors?: Float32Array;
  readonly indices: Uint32Array;
}

export interface StaticPackChunkInfo {
  readonly chunkId: string;
  readonly materialKey: string;
  readonly layoutKey: string;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly indexCount: number;
  readonly hasColors: boolean;
  readonly byteOffset: number;
  readonly byteLength: number;
}

export interface StaticPackMaterial {
  readonly key: string;
  readonly type: string;
  readonly color: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly transparent: boolean;
  readonly opacity: number;
  readonly side: number;
  readonly vertexColors: boolean;
  readonly emissive: number;
  readonly emissiveIntensity: number;
}

export interface StaticPackManifest {
  readonly schema: typeof STATIC_PACK_SCHEMA;
  readonly packId: string;
  readonly domainId: string;
  readonly revision: string;
  readonly source: {
    readonly scene: string;
    readonly compiler: string;
    readonly notes: readonly string[];
  };
  readonly chunks: readonly StaticPackChunkInfo[];
  readonly materials: readonly StaticPackMaterial[];
  readonly totalBytes: number;
  readonly stats: {readonly chunks: number; readonly draws: number; readonly triangles: number; readonly vertices: number};
}

export interface StaticPack {
  readonly manifest: StaticPackManifest;
  readonly chunks: readonly StaticPackChunk[];
}

export class StaticPackError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`static pack is invalid: ${problems.join('; ')}`);
    this.name = 'StaticPackError';
    this.problems = problems;
  }
}

/** FNV-1a 32-bit over bytes, hex encoded; used for revision and integrity. */
export function staticPackRevision(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash ^= bytes[index]!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function align4(value: number): number {
  return (value + 3) & ~3;
}

function chunkByteLength(chunk: StaticPackChunk): number {
  const vertices = chunk.positions.length / 3;
  const colorBytes = chunk.colors ? vertices * 12 : 0;
  return vertices * 12 + vertices * 12 + colorBytes + chunk.indices.length * 4;
}

/** Validates manifest invariants (counts, offsets, material references). */
export function validateStaticPack(manifest: StaticPackManifest, chunks: readonly StaticPackChunk[]): readonly string[] {
  const problems: string[] = [];
  if (manifest.schema !== STATIC_PACK_SCHEMA) problems.push(`schema must be ${STATIC_PACK_SCHEMA}`);
  if (!manifest.packId) problems.push('packId is required');
  if (!manifest.domainId) problems.push('domainId is required');
  if (!manifest.revision) problems.push('revision is required');
  const materialKeys = new Set(manifest.materials.map((material) => material.key));
  if (materialKeys.size !== manifest.materials.length) problems.push('material keys must be unique');
  const chunkIds = new Set<string>();
  let offset = 0;
  let triangles = 0;
  let vertices = 0;
  if (manifest.chunks.length !== manifest.stats.chunks) problems.push('stats.chunks does not match chunk list');
  if (manifest.chunks.length !== chunks.length) problems.push('manifest/chunk list length mismatch');
  for (let index = 0; index < manifest.chunks.length; index += 1) {
    const info = manifest.chunks[index]!;
    const chunk = chunks[index];
    if (!chunk) {
      problems.push(`chunk ${index} is missing from payload`);
      continue;
    }
    if (chunkIds.has(info.chunkId)) problems.push(`duplicate chunkId ${info.chunkId}`);
    chunkIds.add(info.chunkId);
    if (!materialKeys.has(info.materialKey)) problems.push(`chunk ${info.chunkId} references unknown material ${info.materialKey}`);
    const count = chunk.positions.length / 3;
    if (chunk.positions.length % 3 !== 0) problems.push(`chunk ${info.chunkId} positions are not xyz triples`);
    if (chunk.normals.length !== chunk.positions.length) problems.push(`chunk ${info.chunkId} normals/positions length mismatch`);
    if (chunk.colors && chunk.colors.length !== chunk.positions.length) problems.push(`chunk ${info.chunkId} colors/positions length mismatch`);
    if (chunk.indices.length % 3 !== 0) problems.push(`chunk ${info.chunkId} indices are not triangles`);
    if (count !== info.vertexCount) problems.push(`chunk ${info.chunkId} vertexCount mismatch`);
    if (chunk.indices.length !== info.indexCount) problems.push(`chunk ${info.chunkId} indexCount mismatch`);
    if (count > 65535 && chunk.indices.some((value) => value >= count)) problems.push(`chunk ${info.chunkId} has out-of-range index`);
    if (count <= 65535 && chunk.indices.length > 0 && Math.max(...chunk.indices) >= count) problems.push(`chunk ${info.chunkId} has out-of-range index`);
    const bytes = chunkByteLength(chunk);
    if (bytes !== info.byteLength) problems.push(`chunk ${info.chunkId} byteLength mismatch`);
    if (info.byteOffset !== offset) problems.push(`chunk ${info.chunkId} byteOffset is not contiguous`);
    offset += info.byteLength;
    triangles += info.triangleCount;
    vertices += count;
    if (info.triangleCount !== chunk.indices.length / 3) problems.push(`chunk ${info.chunkId} triangleCount mismatch`);
    if (info.hasColors !== Boolean(chunk.colors)) problems.push(`chunk ${info.chunkId} hasColors mismatch`);
  }
  if (manifest.totalBytes !== offset) problems.push('totalBytes does not match chunk payload');
  if (manifest.stats.triangles !== triangles) problems.push('stats.triangles mismatch');
  if (manifest.stats.vertices !== vertices) problems.push('stats.vertices mismatch');
  if (manifest.stats.draws !== manifest.chunks.length) problems.push('stats.draws must equal chunk count');
  return problems;
}

/** Encodes a pack into a fresh byte buffer. Throws StaticPackError on invalid input. */
export function encodeStaticPack(pack: StaticPack): Uint8Array {
  const problems = validateStaticPack(pack.manifest, pack.chunks);
  if (problems.length > 0) throw new StaticPackError(problems);
  const manifestBytes = new TextEncoder().encode(JSON.stringify(pack.manifest));
  const header = 4 + 2 + 4;
  const dataStart = align4(header + manifestBytes.length);
  const total = dataStart + pack.manifest.totalBytes;
  const buffer = new Uint8Array(total);
  const view = new DataView(buffer.buffer);
  for (let index = 0; index < 4; index += 1) buffer[index] = STATIC_PACK_MAGIC.charCodeAt(index);
  view.setUint16(4, STATIC_PACK_VERSION, true);
  view.setUint32(6, manifestBytes.length, true);
  buffer.set(manifestBytes, header);
  let offset = dataStart;
  for (const chunk of pack.chunks) {
    buffer.set(new Uint8Array(chunk.positions.buffer, chunk.positions.byteOffset, chunk.positions.byteLength), offset);
    offset += chunk.positions.byteLength;
    buffer.set(new Uint8Array(chunk.normals.buffer, chunk.normals.byteOffset, chunk.normals.byteLength), offset);
    offset += chunk.normals.byteLength;
    if (chunk.colors) {
      buffer.set(new Uint8Array(chunk.colors.buffer, chunk.colors.byteOffset, chunk.colors.byteLength), offset);
      offset += chunk.colors.byteLength;
    }
    buffer.set(new Uint8Array(chunk.indices.buffer, chunk.indices.byteOffset, chunk.indices.byteLength), offset);
    offset += chunk.indices.byteLength;
  }
  return buffer;
}

/** Decodes and validates a pack. Throws StaticPackError with exact problems. */
export function decodeStaticPack(buffer: Uint8Array): StaticPack {
  if (buffer.byteLength < 10) throw new StaticPackError(['buffer is too short']);
  for (let index = 0; index < 4; index += 1) {
    if (buffer[index] !== STATIC_PACK_MAGIC.charCodeAt(index)) throw new StaticPackError(['magic is not TWPK']);
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const version = view.getUint16(4, true);
  if (version !== STATIC_PACK_VERSION) throw new StaticPackError([`unsupported version ${version}`]);
  const manifestLength = view.getUint32(6, true);
  const manifestStart = 10;
  const manifestEnd = manifestStart + manifestLength;
  if (manifestEnd > buffer.byteLength) throw new StaticPackError(['manifest overruns buffer']);
  let manifest: StaticPackManifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(buffer.subarray(manifestStart, manifestEnd))) as StaticPackManifest;
  } catch (error) {
    throw new StaticPackError([`manifest is not JSON: ${error instanceof Error ? error.message : String(error)}`]);
  }
  const dataStart = align4(manifestEnd);
  const chunks: StaticPackChunk[] = [];
  let offset = dataStart;
  for (const info of manifest.chunks) {
    const vertices = info.vertexCount;
    const positionBytes = vertices * 12;
    const normalBytes = vertices * 12;
    const colorBytes = info.hasColors ? vertices * 12 : 0;
    const indexBytes = info.indexCount * 4;
    const end = offset + positionBytes + normalBytes + colorBytes + indexBytes;
    if (end > buffer.byteLength) throw new StaticPackError([`chunk ${info.chunkId} overruns buffer`]);
    const positions = new Float32Array(buffer.slice(offset, offset + positionBytes).buffer);
    offset += positionBytes;
    const normals = new Float32Array(buffer.slice(offset, offset + normalBytes).buffer);
    offset += normalBytes;
    let colors: Float32Array | undefined;
    if (info.hasColors) {
      colors = new Float32Array(buffer.slice(offset, offset + colorBytes).buffer);
      offset += colorBytes;
    }
    const indices = new Uint32Array(buffer.slice(offset, offset + indexBytes).buffer);
    offset += indexBytes;
    chunks.push({chunkId: info.chunkId, materialKey: info.materialKey, layoutKey: info.layoutKey, positions, normals, colors, indices});
  }
  const problems = validateStaticPack(manifest, chunks);
  if (problems.length > 0) throw new StaticPackError(problems);
  return {manifest, chunks};
}

