/**
 * Q2 real GLB fact reader. Parses the actual glTF 2.0 JSON chunk of a real
 * .glb on disk (Node fs injected) and extracts FIRST-HAND mesh facts:
 *   - per-primitive triangle counts (from real index/position accessors)
 *   - EXT_mesh_gpu_instancing real instance counts (TRANSLATION accessor)
 *   - TEXCOORD_1 / KHR_materials_unlit / lightmap sidecar presence
 *   - material family, alpha mode, texture slots, compression extensions
 *   - EXT_meshopt_compression / KHR_texture_basisu required extensions
 *
 * These facts feed the existing Q2 pure decision modules
 * (buildInstancingPlan / decideLightmapBinding / decideCompression /
 * decideHlod / analyseTextureSharing) so decisions are driven by REAL mesh
 * instances, not by chunk single-placement guesses. No data is fabricated.
 */
import { Mat4, Quat, Vec3 } from 'playcanvas';
import type { ChunkAsset, ChunkDescriptorInput, ChunkInstance, ChunkAssetVisual } from './instancing-plan';

export interface GlbJsonAccess {
  bufferViews: readonly { byteLength?: number; byteOffset?: number; byteStride?: number; buffer?: number; extensions?: Record<string, unknown> }[];
  accessors: readonly {
    count: number;
    type?: string;
    componentType?: number;
    sparse?: unknown;
    bufferView?: number;
    byteOffset?: number;
  }[];
  materials?: readonly Record<string, unknown>[];
  textures?: readonly unknown[];
  images?: readonly unknown[];
  meshes?: readonly {
    name?: string;
    primitives: readonly {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode?: number;
    }[];
  }[];
  nodes?: readonly {
    name?: string;
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
    extensions?: Record<string, unknown>;
  }[];
  extensionsUsed?: readonly string[];
  extensionsRequired?: readonly string[];
}

export interface GlbPrimitiveFacts {
  /** Index within its own mesh (glTF primitive order). */
  primitiveIndex: number;
  /** Global index across all meshes; used to key assets and node instances. */
  globalIndex: number;
  triangles: number;
  materialIndex: number | null;
  materialId: string;
  textureSlots: readonly string[];
  alpha: 'opaque' | 'test' | 'blend' | 'unknown';
  uv0: boolean;
  uv1: boolean;
  skin: boolean;
  morph: boolean;
}

export interface GlbNodeFacts {
  nodeIndex: number;
  nodeName: string;
  meshIndex: number;
  instanceCount: number | null;
  instanced: boolean;
  /** Instance origins in asset space, including the full glTF parent chain. Null if decoding is unavailable. */
  positions: readonly (readonly number[])[] | null;
  /** Retained for existing reports. */
  firstPosition: readonly number[] | null;
  /** Primitive indices of the mesh this node instances (real mesh->primitive map). */
  primitiveIndices: readonly number[];
}

export interface GlbFacts {
  source: string;
  bytes: number;
  gltfVersion: number;
  meshCount: number;
  primitiveCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  imageCount: number;
  primitives: readonly GlbPrimitiveFacts[];
  instancedNodes: readonly GlbNodeFacts[];
  meshNodes: readonly GlbNodeFacts[];
  extensionsUsed: readonly string[];
  extensionsRequired: readonly string[];
  meshoptRequired: boolean;
  ktx2Required: boolean;
  hasUv2: boolean;
  hasUnlit: boolean;
  /** SHA-256 of the whole file bytes, computed by injected hasher. */
  contentHash: string | null;
}

export interface ReadGlbOptions {
  /** Inject fs.readFileSync-compatible reader (keeps this module isomorphic). */
  readFile: (path: string) => Uint8Array;
  /** Inject crypto hash of bytes; omitted -> contentHash null. */
  hash?: (bytes: Uint8Array) => string;
}

function parseJson(bytes: Uint8Array): { json: GlbJsonAccess; version: number; binOffset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  if (magic !== 'glTF') throw new Error('not-a-glb');
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error('unsupported-glb-version');
  const jsonLen = view.getUint32(12, true);
  const jsonBytes = bytes.subarray(20, 20 + jsonLen);
  const text = new TextDecoder('utf-8').decode(jsonBytes);
  // BIN chunk header sits right after the JSON chunk (length + type).
  const binOffset = 20 + jsonLen + 8;
  return { json: JSON.parse(text) as GlbJsonAccess, version, binOffset };
}

function nodeTransforms(json: GlbJsonAccess): Map<number, Mat4> {
  const nodes = json.nodes ?? [];
  const parents = new Map<number, number>();
  nodes.forEach((node, i) => node.children?.forEach(child => parents.set(child, i)));
  const world = new Map<number, Mat4>();
  const pending = new Set<number>();
  function visit(i: number): Mat4 {
    const cached = world.get(i);
    if (cached) return cached;
    if (pending.has(i)) throw new Error('cyclic-glTF-node');
    pending.add(i);
    const node = nodes[i];
    const local = new Mat4();
    if (node.matrix) local.set(node.matrix);
    else local.setTRS(new Vec3(node.translation ?? [0, 0, 0]),
      new Quat(node.rotation ?? [0, 0, 0, 1]), new Vec3(node.scale ?? [1, 1, 1]));
    const parent = parents.get(i);
    const result = parent === undefined ? local : new Mat4().mul2(visit(parent), local);
    world.set(i, result);
    pending.delete(i);
    return result;
  }
  nodes.forEach((_, i) => visit(i));
  return world;
}

function instancePositions(bytes: Uint8Array, json: GlbJsonAccess, binOffset: number,
  accessorIndex: number | undefined, count: number, transform: Mat4): number[][] | null {
  const point = new Vec3();
  if (accessorIndex === undefined) {
    transform.getTranslation(point);
    return Array.from({length: count}, () => [point.x, point.y, point.z]);
  }
  const accessor = json.accessors[accessorIndex];
  if (!accessor || accessor.type !== 'VEC3' || accessor.componentType !== 5126 || accessor.sparse
    || accessor.count !== count || accessor.bufferView === undefined) return null;
  const buffer = json.bufferViews[accessor.bufferView];
  if (!buffer || (buffer.buffer ?? 0) !== 0 || buffer.extensions?.EXT_meshopt_compression
    || buffer.byteLength === undefined) return null;
  const stride = buffer.byteStride ?? 12;
  const offset = accessor.byteOffset ?? 0;
  const start = binOffset + (buffer.byteOffset ?? 0);
  if (stride < 12 || offset < 0 || (count - 1) * stride + offset + 12 > buffer.byteLength
    || start + buffer.byteLength > bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, buffer.byteLength);
  const positions: number[][] = [];
  for (let i = 0; i < count; i++) {
    const n = offset + i * stride;
    point.set(view.getFloat32(n, true), view.getFloat32(n + 4, true), view.getFloat32(n + 8, true));
    transform.transformPoint(point, point);
    positions.push([point.x, point.y, point.z]);
  }
  return positions;
}

function accessorCount(json: GlbJsonAccess, index: number | undefined): number | null {
  if (index === undefined || index < 0 || index >= json.accessors.length) return null;
  const accessor = json.accessors[index];
  return accessor && Number.isSafeInteger(accessor.count) && accessor.count > 0 ? accessor.count : null;
}

function materialFacts(json: GlbJsonAccess, index: number | undefined): {
  id: string; textureSlots: readonly string[]; alpha: GlbPrimitiveFacts['alpha'];
} {
  if (index === undefined || !json.materials || index < 0 || index >= json.materials.length) {
    return { id: 'unknown', textureSlots: [], alpha: 'unknown' };
  }
  const m = json.materials[index]!;
  const id = typeof m.name === 'string' && m.name ? m.name : `material-${index}`;
  const slots: string[] = [];
  const pbr = m.pbrMetallicRoughness as Record<string, unknown> | undefined;
  if (pbr && typeof pbr === 'object') {
    if (pbr.baseColorTexture) slots.push('color');
    if (pbr.metallicRoughnessTexture) slots.push('orm');
  }
  if (m.normalTexture) slots.push('normal');
  if (m.occlusionTexture) slots.push('occlusion');
  if (m.emissiveTexture) slots.push('emissive');
  const alphaMode = m.alphaMode;
  const alpha: GlbPrimitiveFacts['alpha'] =
    alphaMode === 'BLEND' ? 'blend' : alphaMode === 'MASK' ? 'test' : 'opaque';
  return { id, textureSlots: slots, alpha };
}

/** Read first-hand facts from a real GLB on disk. Never fabricates counts. */
export function readGlbFacts(source: string, options: ReadGlbOptions): GlbFacts {
  const bytes = options.readFile(source);
  const { json, version, binOffset } = parseJson(bytes);
  const primitives: GlbPrimitiveFacts[] = [];
  const meshPrimitiveIndices = new Map<number, number[]>();
  let triangleCount = 0;

  json.meshes?.forEach((mesh, meshIndex) => {
    meshPrimitiveIndices.set(meshIndex, []);
    mesh.primitives.forEach((prim, primitiveIndex) => {
      meshPrimitiveIndices.get(meshIndex)!.push(primitives.length);
      const indexCount = accessorCount(json, prim.indices);
      const positionCount = accessorCount(json, prim.attributes.POSITION);
      const count = indexCount ?? positionCount ?? 0;
      // TRIANGLES is glTF default mode 4; other modes are not triangles.
      const triangles = (prim.mode ?? 4) === 4 ? Math.floor(count / 3) : 0;
      triangleCount += triangles;
      const mat = materialFacts(json, prim.material);
      primitives.push({
        primitiveIndex,
        globalIndex: primitives.length,
        triangles,
        materialIndex: prim.material ?? null,
        materialId: `${mat.id}#mesh${meshIndex}p${primitiveIndex}`,
        textureSlots: mat.textureSlots,
        alpha: mat.alpha,
        uv0: prim.attributes.TEXCOORD_0 !== undefined,
        uv1: prim.attributes.TEXCOORD_1 !== undefined,
        skin: prim.attributes.JOINTS_0 !== undefined,
        morph: Boolean((mesh as unknown as Record<string, unknown>).weights),
      });
    });
  });

  const transforms = nodeTransforms(json);
  const meshNodes: GlbNodeFacts[] = [];
  json.nodes?.forEach((node, nodeIndex) => {
    if (node.mesh === undefined) return;
    const ext = node.extensions?.EXT_mesh_gpu_instancing as {attributes?: Record<string, number>} | undefined;
    const attrs = ext?.attributes ?? {};
    const counts = Object.values(attrs).map(i => accessorCount(json, i));
    const instanceCount = !ext ? 1 : counts.length && counts.every(n => n === counts[0]) ? counts[0] : null;
    const positions = instanceCount === null ? null
      : instancePositions(bytes, json, binOffset, attrs.TRANSLATION, instanceCount, transforms.get(nodeIndex)!);
    meshNodes.push({
      nodeIndex, nodeName: node.name ?? `node-${nodeIndex}`, meshIndex: node.mesh,
      instanceCount, instanced: Boolean(ext), positions, firstPosition: positions?.[0] ?? null,
      primitiveIndices: meshPrimitiveIndices.get(node.mesh) ?? [],
    });
  });
  const instancedNodes = meshNodes.filter(n => n.instanced);

  const extensionsUsed = [...(json.extensionsUsed ?? [])];
  const extensionsRequired = [...(json.extensionsRequired ?? [])];
  return {
    source,
    bytes: bytes.length,
    gltfVersion: version,
    meshCount: json.meshes?.length ?? 0,
    primitiveCount: primitives.length,
    triangleCount,
    materialCount: json.materials?.length ?? 0,
    textureCount: json.textures?.length ?? 0,
    imageCount: json.images?.length ?? 0,
    primitives,
    instancedNodes,
    meshNodes,
    extensionsUsed,
    extensionsRequired,
    meshoptRequired: extensionsRequired.some((e) => /meshopt/i.test(e)) || extensionsUsed.some((e) => /meshopt/i.test(e)),
    ktx2Required: extensionsUsed.includes('KHR_texture_basisu') || extensionsRequired.includes('KHR_texture_basisu'),
    hasUv2: primitives.some((p) => p.uv1),
    hasUnlit: extensionsUsed.includes('KHR_materials_unlit'),
    contentHash: options.hash ? options.hash(bytes) : null,
  };
}

/** Convert real GLB instancing facts into the existing chunk descriptor input. */
export function glbFactsToChunkInput(facts: GlbFacts, options: { cellSize?: number } = {}): ChunkDescriptorInput {
  const assets: ChunkAsset[] = facts.primitives.map((p) => {
    const visual: ChunkAssetVisual = {
      materialFamily: p.materialId.split('#')[0],
      skinned: p.skin || p.morph,
      transparent: p.alpha === 'blend',
      alphaTest: p.alpha === 'test' ? 0.5 : undefined,
      uv2: p.uv1,
      lightMapUv2: p.uv1,
      triangles: p.triangles,
      pass: 'default',
    };
    // GPU-instanced primitives are repeated-static; others are fixed-static so
    // the existing planner routes them to instance clusters / merge batches.
    const instanced = facts.instancedNodes.some((n) => n.primitiveIndices.includes(p.globalIndex));
    return {
      assetId: `glb:${facts.source}:prim${p.globalIndex}`,
      kind: instanced ? 'repeated-static' : 'fixed-static',
      visual,
    };
  });

  const instances: ChunkInstance[] = [];
  for (const node of facts.meshNodes) {
    for (let i = 0; i < (node.instanceCount ?? 0); i++) {
      for (const pi of node.primitiveIndices) {
        const position = node.positions?.[i];
        instances.push({
          instanceId: `glb:${facts.source}:node${node.nodeIndex}:i${i}:prim${pi}`,
          assetId: `glb:${facts.source}:prim${pi}`,
          transform: position ? {position} : undefined,
        });
      }
    }
  }
  return {
    chunkId: `glb:${facts.source}`,
    domainId: 'real-asset',
    assets,
    instances,
  };
}

/** Summarise real facts for reports; no estimates presented as measured. */
export function formatGlbFacts(facts: GlbFacts): string {
  const realInstances = facts.instancedNodes.reduce((n, node) => n + (node.instanceCount ?? 0), 0);
  return [
    `source=${facts.source}`,
    `bytes=${facts.bytes} meshes=${facts.meshCount} primitives=${facts.primitiveCount} triangles=${facts.triangleCount}`,
    `materials=${facts.materialCount} textures=${facts.textureCount} images=${facts.imageCount}`,
    `gpu_instances=${realInstances} instanced_nodes=${facts.instancedNodes.length} uv2=${facts.hasUv2} unlit=${facts.hasUnlit}`,
    `extensions=${facts.extensionsUsed.join(',') || 'none'}`,
    `meshopt=${facts.meshoptRequired} ktx2=${facts.ktx2Required} hash=${facts.contentHash ?? 'not-computed'}`,
  ].join('\n');
}
