import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  Vector3,
} from 'three';
import type {Material} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {ChunkDescriptor, MeshBuilder, Resource} from '../core/contracts';
import {assetChunk} from '../assets/asset-descriptor';
import type {AssetPartDescriptor, AssetRegistry} from '../assets/asset-descriptor';
import type {AssetKind, Bounds3} from '../assets/asset-descriptor';
import {COMPILE_SKIP_LABELS, geometryLayoutKey, materialSignatureKey, planCompile} from '../rendering/compile-plan';
import type {CompileCandidate, CompileExemption, CompilePlan, CompileSkipReason, GeometryLayout, MaterialSignature} from '../rendering/compile-plan';
import {bakeVertexAo, enableBakedVertexColors} from './voxel-ao-bake';
import type {VoxelAoBakeOptions} from './voxel-ao-bake';
import {isCustomShaderMaterial} from './three-material-rules';
import {estimateThreeBytes} from './three-render-port';
import type {ThreePayload} from './three-render-port';

/**
 * Real static world compiler.
 *
 * Input is a host `Object3D` subtree with world matrices already meaningful.
 * Output is a set of chunk-local draw objects (merged buffers and InstancedMesh
 * batches) plus an exact exemption ledger. The compiler:
 *
 *  - bakes fixed geometry into shared buffers per (domain, floor, space, cell,
 *    material signature, attribute layout, shadow/layer policy);
 *  - turns repeated geometry into InstancedMesh placements, so one placement
 *    update never rebuilds geometry;
 *  - splits multi-material groups into per-material parts and merges each;
 *  - keeps transparency, rigid animation, interaction, picking, morph/skinned
 *    and unknown parts exactly where the host authored them;
 *  - never deletes an authored object: `apply()` only masks the proxied ones,
 *    `restore()` puts them back.
 *
 * Nothing here knows a region, building or model name; safety is structural.
 */
export type StaticCompilerOptions = Readonly<{
  root: Object3D;
  owner: string;
  domainId: string;
  /** Default vertical layer for parts without their own floor. */
  floorId?: string;
  /** Default space for parts without their own space. */
  spaceId?: string;
  spaceOf?(mesh: Mesh, bounds: Bounds3): string | undefined;
  floorOf?(mesh: Mesh, bounds: Bounds3): string | undefined;
  /** Grid cell size in metres; smaller means finer culling, more chunks. */
  cellSize?: number;
  /** Extra revision salt for the whole compile (content version). */
  version?: string;
  geometryIdOf?(mesh: Mesh): string;
  kindOf?(mesh: Mesh, material: Material): AssetKind | undefined;
  include?(mesh: Mesh): boolean;
  isDynamic?(node: Object3D): boolean;
  isInteractive?(mesh: Mesh): boolean;
  /** Host pick/collision owner: the object must stay on the original path. */
  pickOf?(mesh: Mesh): string | undefined;
  isExempt?(mesh: Mesh, material: Material): string | undefined;
  compile?: Readonly<{minMergeMembers?: number; maxTrianglesPerBatch?: number; maxMembersPerBatch?: number; maxInstancesPerBatch?: number}>;
  onExemption?(entry: CompileExemptionEntry): void;
  /**
   * PF04-A: bake voxel contact AO into merged static batches. Instanced and
   * non-voxel-aligned batches keep the live lighting path and are counted in
   * the report instead of being silently changed.
   */
  ao?: VoxelAoBakeOptions;
  /**
   * PF02-A: when a registry is supplied, every compiled part is also recorded
   * as an `AssetPartDescriptor` and its chunk id is derived through
   * `assetChunk(...)` instead of being formatted inline. The registry is the
   * host's asset contract; the compiler never owns it and never disposes it.
   */
  assetRegistry?: AssetRegistry;
}>;

export type CompileExemptionEntry = Readonly<{
  id: string;
  name: string;
  reason: CompileSkipReason;
  detail?: string;
}>;

export type CompiledChunk = Readonly<{
  chunkId: string;
  domainId: string;
  floorId: string;
  spaceId: string;
  descriptor: ChunkDescriptor;
  object: Group;
  draws: number;
  triangles: number;
  bytes: number;
  members: number;
}>;

export type StaticCompileReport = Readonly<{
  candidates: number;
  sourceDraws: number;
  drawsAfter: number;
  savedDraws: number;
  triangles: number;
  bytes: number;
  mergeBatches: number;
  instanceBatches: number;
  mergedMembers: number;
  instancedPlacements: number;
  hiddenMembers: number;
  untouchedObjects: number;
  exempt: Readonly<Record<string, number>>;
  chunks: number;
  cellSize: number;
  /** PF02-A: parts registered into the host asset registry. */
  assetsRegistered: number;
  /** PF04-A AO bake accounting; zeros when no occupancy grid was supplied. */
  ao: Readonly<{
    bakedGeometries: number;
    bakedVertices: number;
    skippedVertices: number;
    unsupportedMaterials: number;
    instancedSkipped: number;
  }>;
}>;

export type StaticWorldCompile = Readonly<{
  chunks: readonly CompiledChunk[];
  plan: CompilePlan;
  report: StaticCompileReport;
  exemptions: readonly CompileExemptionEntry[];
  /** Meshes whose original draw is masked while the compiled proxy draws. */
  masked: readonly Mesh[];
  /** Adds every compiled chunk to `parent` and masks the proxied originals. */
  attach(parent: Object3D): void;
  detach(): void;
  /** Masks proxied originals only (proxy visibility is the host's choice). */
  apply(): void;
  /** Restores every masked original; the compiled objects stay allocated. */
  restore(): void;
  dispose(): void;
  /** Residency builder over the compiled chunks: builds are allocation-free. */
  builder(): MeshBuilder<ThreePayload>;
}>;

const IDENTITY = new Matrix4();
const TEMP_BOX = new Box3();
const TEMP_MATRIX = new Matrix4();

type Placement = readonly number[];

type SourcePart = {
  id: string;
  mesh: Mesh;
  geometry: BufferGeometry;
  material: Material;
  world: Matrix4;
  triangles: number;
  negative: boolean;
  placements?: readonly Placement[];
  candidate: CompileCandidate;
};

/**
 * Deterministic authored path (names plus child indices). Unlike uuid it is
 * identical across reloads, which keeps resource ids and chunk revisions
 * stable for already-resident content.
 */
function stablePath(object: Object3D, root: Object3D): string {
  const segments: string[] = [];
  let node: Object3D | null = object;
  while (node && node !== root) {
    const parent: Object3D | null = node.parent;
    const index = parent ? parent.children.indexOf(node) : 0;
    segments.push(`${node.name || node.type}#${index}`);
    node = parent;
  }
  return segments.reverse().join('/');
}

/** Order-independent digest of placement matrices for cache invalidation. */
function placementDigest(placements: readonly (readonly number[])[] | undefined): string {
  if (!placements || placements.length === 0) return '-';
  return placements
    .map((placement) => placement.reduce((sum, value) => sum + Math.round(value * 1000), 0))
    .sort((left, right) => left - right)
    .join(',');
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash ^ 0x9e3779b9).toString(36).padStart(7, '0');
}

function visibleInHierarchy(object: Object3D, root: Object3D): boolean {
  let node: Object3D | null = object;
  while (node) {
    if (!node.visible) return false;
    if (node === root) return true;
    node = node.parent;
  }
  return true;
}

function findFlaggedAncestor(mesh: Mesh, root: Object3D, isDynamic?: (node: Object3D) => boolean): Object3D | undefined {
  // A mesh may carry the flag itself (a single-mesh animated prop) or inherit
  // it from a parent group (a door with hinge + leaf children). Both must stay
  // on the original path, so the walk starts at the mesh, not its parent.
  let node: Object3D | null = mesh;
  while (node) {
    const userData = node.userData as Record<string, unknown> | undefined;
    if (userData?.perfDynamic === true || isDynamic?.(node) === true) return node;
    if (node === root) return undefined;
    node = node.parent;
  }
  return undefined;
}

function textureKey(material: Record<string, unknown>, field: string): string | null {
  const value = material[field] as {isTexture?: boolean; uuid?: string} | undefined;
  return value?.isTexture === true && typeof value.uuid === 'string' ? value.uuid : null;
}

function colorOf(value: unknown): number | undefined {
  const color = value as {getHex?: () => number} | undefined;
  return typeof color?.getHex === 'function' ? color.getHex() : undefined;
}

/** Canonical signature of everything that decides whether two parts can share
 * one draw. Unknown/custom material behaviour fails safe (custom=true). */
export function describeMaterialSignature(material: Material): MaterialSignature {
  const record = material as unknown as Record<string, unknown>;
  const custom = isCustomShaderMaterial(material);
  const body = {
    type: material.type,
    transparent: material.transparent === true,
    opacity: typeof material.opacity === 'number' ? material.opacity : 1,
    alphaTest: typeof material.alphaTest === 'number' ? material.alphaTest : 0,
    side: material.side,
    depthWrite: typeof material.depthWrite === 'boolean' ? material.depthWrite : true,
    depthTest: typeof material.depthTest === 'boolean' ? material.depthTest : true,
    vertexColors: material.vertexColors === true,
    flatShading: record.flatShading === true,
    toneMapped: material.toneMapped !== false,
    blending: material.blending,
    color: colorOf(record.color) ?? 0xffffff,
    emissive: colorOf(record.emissive) ?? 0,
    emissiveIntensity: typeof record.emissiveIntensity === 'number' ? record.emissiveIntensity : 1,
    roughness: typeof record.roughness === 'number' ? record.roughness : 1,
    metalness: typeof record.metalness === 'number' ? record.metalness : 0,
    map: textureKey(record, 'map'),
    normalMap: textureKey(record, 'normalMap'),
    emissiveMap: textureKey(record, 'emissiveMap'),
    aoMap: textureKey(record, 'aoMap'),
    alphaMap: textureKey(record, 'alphaMap'),
    custom,
  };
  return {...body, key: materialSignatureKey(body)};
}

/** Attribute layout of a geometry, or undefined when it cannot be merged. */
export function describeGeometryLayout(geometry: BufferGeometry): GeometryLayout | undefined {
  const attributes: {name: string; itemSize: number; normalized: boolean; type: string}[] = [];
  for (const name of Object.keys(geometry.attributes).sort()) {
    const attribute = geometry.attributes[name];
    if (!attribute || !(attribute instanceof BufferAttribute)) return undefined;
    attributes.push({
      name,
      itemSize: attribute.itemSize,
      normalized: attribute.normalized === true,
      type: attribute.array.constructor.name,
    });
  }
  const morphTargets = Object.values(geometry.morphAttributes).some((targets) => (targets ?? []).length > 0) ? 1 : 0;
  const instancedAttributes = Object.keys(geometry.attributes).filter((name) => (geometry.attributes[name] as {isInstancedBufferAttribute?: boolean} | undefined)?.isInstancedBufferAttribute === true).length;
  const body = {attributes, indexed: Boolean(geometry.index), morphTargets: 0, groups: geometry.groups.length, instancedAttributes};
  return {...body, key: geometryLayoutKey(body)};
}

/** Layout of the same buffers once primitive groups are stripped. */
function withoutGroups(layout: GeometryLayout): GeometryLayout {
  const body = {...layout, groups: 0};
  return {...body, key: geometryLayoutKey(body)};
}

function triangleCount(geometry: BufferGeometry): number {
  const index = geometry.index;
  const position = geometry.getAttribute('position');
  const total = index ? index.count : position ? position.count : 0;
  return Math.max(0, Math.floor(total / 3));
}

function boundsOf(mesh: Mesh, geometry: BufferGeometry): Bounds3 | undefined {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return undefined;
  TEMP_BOX.copy(box).applyMatrix4(mesh.matrixWorld);
  const values = [TEMP_BOX.min.x, TEMP_BOX.min.y, TEMP_BOX.min.z, TEMP_BOX.max.x, TEMP_BOX.max.y, TEMP_BOX.max.z];
  if (!values.every((value) => Number.isFinite(value))) return undefined;
  return {minX: TEMP_BOX.min.x, minY: TEMP_BOX.min.y, minZ: TEMP_BOX.min.z, maxX: TEMP_BOX.max.x, maxY: TEMP_BOX.max.y, maxZ: TEMP_BOX.max.z};
}

/** World-space bounds of one compiled part, including every instance placement. */
function assetPartBounds(
  mesh: Mesh,
  geometry: BufferGeometry,
  placements: readonly number[][] | undefined,
  rootWorld: Matrix4,
): Bounds3 | undefined {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return undefined;
  if (!placements || placements.length === 0) return boundsOf(mesh, geometry);
  const union = new Box3();
  for (const placement of placements) {
    TEMP_BOX.copy(box).applyMatrix4(TEMP_MATRIX.fromArray(placement as number[]).premultiply(rootWorld));
    union.union(TEMP_BOX);
  }
  if (union.isEmpty()) return undefined;
  const values = [union.min.x, union.min.y, union.min.z, union.max.x, union.max.y, union.max.z];
  if (!values.every((value) => Number.isFinite(value))) return undefined;
  return {minX: union.min.x, minY: union.min.y, minZ: union.min.z, maxX: union.max.x, maxY: union.max.y, maxZ: union.max.z};
}

/**
 * PF02-A contract record for one compiled part. Revisions are the same layout
 * and material keys the planner uses, so an unchanged scene produces identical
 * resource keys across compiles; the transform revision hashes the local matrix.
 */
function assetPartFor(args: Readonly<{
  mesh: Mesh;
  geometry: BufferGeometry;
  owner: string;
  domainId: string;
  floorId: string;
  spaceId: string;
  assetId: string;
  partId: string;
  kind: AssetKind;
  layoutKey: string;
  materialKey: string;
  localWorld: Matrix4;
  castsShadow: boolean;
  receivesShadow: boolean;
  placements: readonly number[][] | undefined;
  rootWorld: Matrix4;
  prototypeId?: string;
  stateGroup?: string;
}>): AssetPartDescriptor | undefined {
  const bounds = assetPartBounds(args.mesh, args.geometry, args.placements, args.rootWorld);
  if (!bounds) return undefined;
  const transformRev = fnv1a(args.localWorld.elements.map((value) => (Object.is(value, -0) ? 0 : value).toFixed(6)).join(','));
  return {
    owner: args.owner,
    domainId: args.domainId,
    spaceId: args.spaceId,
    floorId: args.floorId,
    assetId: args.assetId,
    partId: args.partId,
    geometryRev: args.layoutKey,
    materialRev: args.materialKey,
    transformRev,
    bounds,
    kind: args.kind,
    coverageRequired: false,
    castsShadow: args.castsShadow,
    receivesShadow: args.receivesShadow,
    ...(args.prototypeId === undefined ? {} : {prototypeId: args.prototypeId}),
    ...(args.stateGroup === undefined ? {} : {stateGroup: args.stateGroup}),
  };
}

/**
 * Extracts one material group as its own indexed geometry with remapped
 * attributes. Multi-material source meshes therefore lose no triangle and each
 * group merges under its own material. Returns undefined when the group cannot
 * be described as plain buffer attributes.
 */
export function extractGroupGeometry(geometry: BufferGeometry, group: Readonly<{start: number; count: number; materialIndex?: number}>): BufferGeometry | undefined {
  const index = geometry.index;
  const position = geometry.getAttribute('position');
  if (!position) return undefined;
  const start = Math.max(0, Math.floor(group.start));
  const count = Math.max(0, Math.floor(group.count));
  if (count === 0) return undefined;
  const source = index ? index.array : undefined;
  const remap = new Map<number, number>();
  const indices: number[] = [];
  for (let offset = 0; offset < count; offset += 1) {
    const vertex = source ? Number(source[start + offset]) : start + offset;
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= position.count) return undefined;
    let mapped = remap.get(vertex);
    if (mapped === undefined) {
      mapped = remap.size;
      remap.set(vertex, mapped);
    }
    indices.push(mapped);
  }
  const result = new BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name];
    if (!attribute || !(attribute instanceof BufferAttribute)) return undefined;
    const Ctor = (attribute.array as unknown as {constructor: new (length: number) => ArrayLike<number>}).constructor;
    const filled = new Ctor(remap.size * attribute.itemSize) as unknown as {
      [index: number]: number;
      length: number;
      constructor: {name: string};
    };
    const target = filled as unknown as {[index: number]: number};
    const data = attribute.array as unknown as {[index: number]: number};
    for (const [oldIndex, newIndex] of remap) {
      for (let component = 0; component < attribute.itemSize; component += 1) {
        target[newIndex * attribute.itemSize + component] = data[oldIndex * attribute.itemSize + component];
      }
    }
    const cloned = new BufferAttribute(filled as unknown as Float32Array, attribute.itemSize, attribute.normalized === true);
    if (attribute.name) cloned.name = attribute.name;
    result.setAttribute(name, cloned);
  }
  result.setIndex(indices);
  return result;
}

/** Index-triangle winding swap, used after a negative-determinant bake. */
function flipWinding(geometry: BufferGeometry): void {
  const index = geometry.index;
  if (!index) return;
  const array = index.array as unknown as {[index: number]: number};
  for (let offset = 0; offset + 2 < index.count; offset += 3) {
    const a = array[offset + 1];
    array[offset + 1] = array[offset + 2];
    array[offset + 2] = a;
  }
  index.needsUpdate = true;
}

function ensureIndexed(geometry: BufferGeometry): boolean {
  if (geometry.index) return true;
  const position = geometry.getAttribute('position');
  if (!position) return false;
  const count = position.count;
  const Ctor = count > 65_535 ? Uint32Array : Uint16Array;
  const indices = new Ctor(count);
  for (let vertex = 0; vertex < count; vertex += 1) indices[vertex] = vertex;
  geometry.setIndex(new BufferAttribute(indices, 1));
  return true;
}

/** Bakes one part into a single-material, indexed, group-free geometry. */
function bakePart(part: SourcePart, placement?: Placement): BufferGeometry | undefined {
  const geometry = part.geometry.clone();
  const matrix = placement ? TEMP_MATRIX.fromArray(placement as number[]) : part.world;
  if (!ensureIndexed(geometry)) {
    geometry.dispose();
    return undefined;
  }
  geometry.applyMatrix4(matrix);
  if (matrix.determinant() < 0) flipWinding(geometry);
  geometry.clearGroups();
  return geometry;
}

type ChunkBuild = {
  chunkId: string;
  domainId: string;
  floorId: string;
  spaceId: string;
  members: SourcePart[];
  batches: Map<string, SourcePart[]>;
  bounds: {minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number};
  draws: number;
  triangles: number;
  bytes: number;
};

export function compileStaticWorld(options: StaticCompilerOptions): StaticWorldCompile {
  const root = options.root;
  const cellSize = options.cellSize ?? 64;
  if (!(cellSize > 0)) throw new RangeError('cellSize must be positive');
  const floorDefault = options.floorId ?? 'surface';
  const spaceDefault = options.spaceId ?? 'surface';
  const version = options.version ?? '';
  root.updateWorldMatrix(true, true);
  // Baked geometry lives in root-local space so a compiled chunk can be
  // re-parented anywhere the host keeps its world (usually the same scene).
  const rootInverse = new Matrix4().copy(root.matrixWorld).invert();

  const parts: SourcePart[] = [];
  const exemptions: CompileExemptionEntry[] = [];
  const exemption = (mesh: Mesh, reason: CompileSkipReason, detail?: string): void => {
    const entry: CompileExemptionEntry = {id: mesh.uuid, name: mesh.name || mesh.type, reason, detail};
    exemptions.push(entry);
    options.onExemption?.(entry);
  };
  let objects = 0;
  let untouchedObjects = 0;
  let sourceDraws = 0;
  let registeredParts = 0;

  root.traverse((node) => {
    objects += 1;
    const mesh = node as Mesh;
    if (!mesh.isMesh || !mesh.geometry) {
      if (node !== root) untouchedObjects += 1;
      return;
    }
    if (!visibleInHierarchy(mesh, root)) return;
    if (options.include && !options.include(mesh)) return;
    const skinned = (mesh as Mesh & {isSkinnedMesh?: boolean}).isSkinnedMesh === true;
    if (skinned) {
      sourceDraws += 1;
      exemption(mesh, 'skinned');
      return;
    }
    const dynamicAncestor = findFlaggedAncestor(mesh, root, options.isDynamic);
    if (dynamicAncestor) {
      sourceDraws += 1;
      exemption(mesh, 'dynamic-ancestor', dynamicAncestor.name || dynamicAncestor.type);
      return;
    }
    if ((mesh.userData as Record<string, unknown> | undefined)?.perfInteractive === true || options.isInteractive?.(mesh) === true) {
      sourceDraws += 1;
      exemption(mesh, 'interactive');
      return;
    }
    if (options.pickOf?.(mesh)) {
      sourceDraws += 1;
      exemption(mesh, 'pick-owner', options.pickOf(mesh));
      return;
    }
    const geometry = mesh.geometry as BufferGeometry;
    const materialOrArray = mesh.material as Material | Material[] | undefined;
    if (!materialOrArray) {
      sourceDraws += 1;
      exemption(mesh, 'exempt', 'missing material');
      return;
    }
    const bounds = boundsOf(mesh, geometry);
    if (!bounds) {
      sourceDraws += 1;
      exemption(mesh, 'no-bounds');
      return;
    }
    const localWorld = new Matrix4().copy(rootInverse).multiply(mesh.matrixWorld);
    const localDeterminant = localWorld.determinant();
    const instancedMesh = mesh as InstancedMesh & {isInstancedMesh?: boolean};
    const isInstanced = instancedMesh.isInstancedMesh === true;
    const placements = isInstanced
      ? Array.from({length: Math.max(0, Math.floor(instancedMesh.count))}, (_, instanceIndex) => {
          const matrix = new Matrix4();
          instancedMesh.getMatrixAt(instanceIndex, matrix);
          return matrix.premultiply(mesh.matrixWorld).premultiply(rootInverse).toArray();
        })
      : localDeterminant < 0
        ? undefined
        : [localWorld.toArray()];
    if (isInstanced && (placements?.length ?? 0) === 0) {
      // Nothing is drawn, so this never counts as a source draw.
      exemption(mesh, 'zero-instances');
      return;
    }
    if (isInstanced && localDeterminant < 0) {
      sourceDraws += 1;
      exemption(mesh, 'negative-determinant', 'mirrored instance node');
      return;
    }
    const materialArray = Array.isArray(materialOrArray);
    const materials = materialArray ? materialOrArray : [materialOrArray];
    if (materialArray && materials.length > 1 && geometry.groups.length === 0) {
      sourceDraws += 1;
      exemption(mesh, 'multi-material', 'material array without geometry groups');
      return;
    }
    // A material array with real group ranges is what the renderer draws as
    // several draws. One material (or a one-entry array) is a single draw even
    // when the geometry still carries the default groups of a primitive.
    const splitGroups = materialArray && materials.length > 1 && geometry.groups.length > 0;
    const wholeRange = {
      start: 0,
      count: geometry.index ? geometry.index.count : geometry.getAttribute('position').count,
      materialIndex: 0,
    };
    const groups = splitGroups ? geometry.groups : [wholeRange];
    const dynamicUserData = mesh.userData as Record<string, unknown> | undefined;
    const declarativeKind = (dynamicUserData?.perfKind as AssetKind | undefined) ?? options.kindOf?.(mesh, materials[0]);
    const layout = describeGeometryLayout(geometry);
    const cellX = Math.floor(((bounds.minX + bounds.maxX) / 2) / cellSize);
    const cellZ = Math.floor(((bounds.minZ + bounds.maxZ) / 2) / cellSize);
    const spaceId = options.spaceOf?.(mesh, bounds) ?? spaceDefault;
    const floorId = options.floorOf?.(mesh, bounds) ?? floorDefault;
    const chunkId = `${options.domainId}/${floorId}/${spaceId}/${cellX}/${cellZ}`;

    // A mesh is all-or-nothing: compiling some groups while the rest stay on
    // the original path would draw those groups twice and hide the others.
    // Groups whose material index has no material are skipped by the renderer.
    const live: {group: (typeof groups)[number]; material: Material}[] = [];
    for (const group of groups) {
      const materialIndex = group.materialIndex ?? 0;
      if (materialIndex < 0 || materialIndex >= materials.length) continue;
      live.push({group, material: materials[materialIndex]!});
    }
    const meshSkip = ((): {reason: CompileSkipReason; detail?: string} | undefined => {
      for (const entry of live) {
        const exemptReason = options.isExempt?.(mesh, entry.material);
        if (exemptReason) return {reason: 'exempt', detail: exemptReason};
        const signature = describeMaterialSignature(entry.material);
        if (signature.transparent) return {reason: 'transparent'};
        if (signature.custom) return {reason: 'custom-shader'};
      }
      if (!layout) return {reason: 'unstable-layout'};
      if (layout.morphTargets > 0) return {reason: 'morph'};
      if (layout.instancedAttributes > 0) return {reason: 'unstable-layout', detail: 'instanced attributes'};
      if (!isInstanced && localDeterminant === 0) return {reason: 'no-bounds', detail: 'degenerate transform'};
      if (placements?.some((placement) => TEMP_MATRIX.fromArray(placement as number[]).determinant() < 0)) {
        return {reason: 'negative-determinant', detail: 'mirrored instance'};
      }
      return undefined;
    })();
    if (meshSkip) {
      sourceDraws += Math.max(1, live.length);
      exemption(mesh, meshSkip.reason, meshSkip.detail);
      return;
    }
    if (!layout) {
      // Unreachable once meshSkip passed; narrows the type for the loop below.
      exemption(mesh, 'unstable-layout');
      return;
    }
    const split = splitGroups && groups.length > 1;
    const negative = localDeterminant < 0;
    const meshPath = stablePath(mesh, root);
    for (let groupIndex = 0; groupIndex < live.length; groupIndex += 1) {
      const {group, material} = live[groupIndex]!;
      sourceDraws += 1;
      const partGeometry = split ? extractGroupGeometry(geometry, group) : geometry;
      if (!partGeometry) {
        exemption(mesh, 'unstable-layout', 'group extraction failed');
        continue;
      }
      const signature = describeMaterialSignature(material);
      const signatureKey = signature.key;
      const partLayout = split ? describeGeometryLayout(partGeometry) : withoutGroups(layout);
      if (!partLayout) {
        if (split) partGeometry.dispose();
        exemption(mesh, 'unstable-layout');
        continue;
      }
      const kind: AssetKind = declarativeKind ?? 'static';
      const triangles = split
        ? Math.max(0, Math.floor(group.count / 3))
        : triangleCount(partGeometry);
      const id = `${meshPath}#${groupIndex}`;
      let partChunkId = chunkId;
      if (options.assetRegistry) {
        const descriptor = assetPartFor({
          mesh,
          geometry: partGeometry,
          owner: options.owner,
          domainId: options.domainId,
          floorId,
          spaceId,
          assetId: meshPath,
          partId: `g${groupIndex}`,
          kind: isInstanced ? 'instance' : kind,
          layoutKey: partLayout.key,
          materialKey: signatureKey,
          localWorld,
          castsShadow: mesh.castShadow === true,
          receivesShadow: mesh.receiveShadow === true,
          placements,
          rootWorld: root.matrixWorld,
          prototypeId: isInstanced ? `${partLayout.key}|${signatureKey}` : undefined,
          stateGroup: (mesh.userData as Record<string, unknown> | undefined)?.perfStateGroup as string | undefined,
        });
        // A variant part without a state group cannot satisfy the asset
        // contract; leave it out of the registry instead of inventing a group.
        if (descriptor && !(descriptor.kind === 'variant' && descriptor.stateGroup === undefined)) {
          options.assetRegistry.register(descriptor);
          registeredParts += 1;
          // Registry-derived id: same string today, but the host's asset
          // contract, not this adapter, owns the identity format.
          partChunkId = assetChunk(descriptor, `${cellX}/${cellZ}`).id;
        }
      }
      const candidate: CompileCandidate = {
        id,
        chunkId: partChunkId,
        domainId: options.domainId,
        floorId,
        spaceId,
        kind,
        material: signature,
        layout: partLayout,
        geometryId: options.geometryIdOf?.(mesh) ?? `${geometry.uuid}/${groupIndex}/${signatureKey}`,
        triangles,
        bytes: estimateThreeBytes(mesh),
        castsShadow: mesh.castShadow === true,
        receivesShadow: mesh.receiveShadow === true,
        layers: mesh.layers.mask,
        renderOrder: mesh.renderOrder,
        placements,
        instanceable: !negative,
      };
      parts.push({
        id,
        mesh,
        geometry: partGeometry,
        material,
        world: localWorld.clone(),
        triangles,
        negative,
        placements,
        candidate,
      });
    }
  });

  const basePlan = planCompile(parts.map((part) => part.candidate), options.compile);
  // One ledger for the host: planner exemptions plus mesh-level exemptions.
  const mergedExemptions: CompileExemption[] = [
    ...basePlan.exemptions,
    ...exemptions.map((entry) => ({id: entry.id, reason: entry.reason})),
  ];
  const mergedCounts: Record<string, number> = {...basePlan.stats.exemptionCounts};
  for (const entry of exemptions) mergedCounts[entry.reason] = (mergedCounts[entry.reason] ?? 0) + 1;
  const plan: CompilePlan = {
    ...basePlan,
    exemptions: mergedExemptions,
    drawsAfter: basePlan.batches.length + mergedExemptions.length,
    savedDraws: basePlan.drawsBefore - (basePlan.batches.length + mergedExemptions.length),
    stats: {...basePlan.stats, passthrough: mergedExemptions.length, exemptionCounts: mergedCounts},
  };
  const byId = new Map(parts.map((part) => [part.id, part]));
  const chunks = new Map<string, ChunkBuild>();
  const owner = options.owner;

  for (const batch of plan.batches) {
    const members = batch.memberIds.map((id) => byId.get(id)).filter((part): part is SourcePart => part !== undefined);
    if (!members.length) continue;
    let chunk = chunks.get(batch.chunkId);
    if (!chunk) {
      chunk = {
        chunkId: batch.chunkId,
        domainId: batch.domainId,
        floorId: batch.floorId,
        spaceId: batch.spaceId,
        members: [],
        batches: new Map(),
        bounds: {minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity},
        draws: 0,
        triangles: 0,
        bytes: 0,
      };
      chunks.set(batch.chunkId, chunk);
    }
    chunk.members.push(...members);
    chunk.batches.set(batch.key, members);
    chunk.draws += 1;
    chunk.triangles += batch.triangles;
    chunk.bytes += batch.bytes;
    for (const member of members) {
      const candidateBounds = boundsOf(member.mesh, member.geometry);
      if (!candidateBounds) continue;
      chunk.bounds.minX = Math.min(chunk.bounds.minX, candidateBounds.minX);
      chunk.bounds.minY = Math.min(chunk.bounds.minY, candidateBounds.minY);
      chunk.bounds.minZ = Math.min(chunk.bounds.minZ, candidateBounds.minZ);
      chunk.bounds.maxX = Math.max(chunk.bounds.maxX, candidateBounds.maxX);
      chunk.bounds.maxY = Math.max(chunk.bounds.maxY, candidateBounds.maxY);
      chunk.bounds.maxZ = Math.max(chunk.bounds.maxZ, candidateBounds.maxZ);
    }
  }

  const compiled: CompiledChunk[] = [];
  const disposables: BufferGeometry[] = [];
  const instanceGeometries = new Map<BufferGeometry, BufferGeometry>();
  const aoMaterials = new Map<Material, Material>();
  const aoReport = {bakedGeometries: 0, bakedVertices: 0, skippedVertices: 0, unsupportedMaterials: 0, instancedSkipped: 0};
  for (const chunk of [...chunks.values()].sort((left, right) => (left.chunkId < right.chunkId ? -1 : 1))) {
    const group = new Group();
    group.name = `compiled:${chunk.chunkId}`;
    group.matrixAutoUpdate = false;
    for (const [batchKey, members] of chunk.batches) {
      const first = members[0]!;
      const mode = plan.batches.find((batch) => batch.key === batchKey)?.mode ?? 'merge';
      if (mode === 'instance') {
        // One material still has one draw: strip primitive default groups so
        // an InstancedMesh never turns into several draws.
        let geometry = first.geometry;
        if (geometry.groups.length > 0) {
          const cached = instanceGeometries.get(first.geometry);
          if (cached) {
            geometry = cached;
          } else {
            geometry = first.geometry.clone();
            geometry.clearGroups();
            instanceGeometries.set(first.geometry, geometry);
            disposables.push(geometry);
          }
        }
        const placements = members
          .flatMap((member) => member.placements ?? [member.world.toArray()])
          .slice()
          .sort((left, right) => {
            for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
              const delta = (left[index] ?? 0) - (right[index] ?? 0);
              if (delta !== 0) return delta;
            }
            return left.length - right.length;
          });
        const instanced = new InstancedMesh(geometry, first.material, placements.length);
        placements.forEach((placement, instanceIndex) => instanced.setMatrixAt(instanceIndex, TEMP_MATRIX.fromArray(placement as number[])));
        instanced.instanceMatrix.needsUpdate = true;
        instanced.castShadow = first.candidate.castsShadow;
        instanced.receiveShadow = first.candidate.receivesShadow;
        instanced.layers.mask = first.candidate.layers ?? 1;
        instanced.renderOrder = first.candidate.renderOrder ?? 0;
        instanced.name = `compiled-instance:${batchKey}`;
        // Keep frustum culling: three computes an InstancedMesh bounding sphere
        // from its instance matrices, so a batch that leaves the view is skipped
        // instead of drawing every instance. (Disabling it made an underground
        // measurement draw +61k triangles versus the frame it replaced.)
        instanced.frustumCulled = true;
        instanced.matrixAutoUpdate = false;
        instanced.updateMatrix();
        group.add(instanced);
        if (options.ao) aoReport.instancedSkipped += 1;
      } else {
        const baked: BufferGeometry[] = [];
        for (const member of members) {
          const geometry = bakePart(member, member.placements?.[0]);
          if (geometry) baked.push(geometry);
        }
        let merged = baked.length > 0 ? mergeGeometries(baked) : null;
        for (const geometry of baked) geometry.dispose();
        if (!merged) continue;
        merged.computeBoundingSphere();
        merged.computeBoundingBox();
        let batchMaterial: Material = first.material;
        if (options.ao) {
          const aoMaterial = aoMaterials.get(first.material) ?? enableBakedVertexColors(first.material);
          if (aoMaterial) {
            aoMaterials.set(first.material, aoMaterial);
            const result = bakeVertexAo(merged, root.matrixWorld, options.ao);
            aoReport.bakedGeometries += 1;
            aoReport.bakedVertices += result.bakedVertices;
            aoReport.skippedVertices += result.skippedVertices;
            merged.dispose();
            merged = result.geometry;
            batchMaterial = aoMaterial;
          } else {
            aoReport.unsupportedMaterials += 1;
          }
        }
        disposables.push(merged);
        const mesh = new Mesh(merged, batchMaterial);
        mesh.castShadow = first.candidate.castsShadow;
        mesh.receiveShadow = first.candidate.receivesShadow;
        mesh.layers.mask = first.candidate.layers ?? 1;
        mesh.renderOrder = first.candidate.renderOrder ?? 0;
        mesh.name = `compiled-merge:${batchKey}`;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
      }
    }
    const descriptor: ChunkDescriptor = {
      owner,
      id: chunk.chunkId,
      revision: `c${fnv1a([
        ...chunk.members.map((member) => [
          member.id,
          member.candidate.layout.key,
          member.candidate.material.key,
          member.triangles,
          member.candidate.kind,
          placementDigest(member.placements),
        ].join(':')),
        version,
      ].sort().join('|'))}`,
      west: chunk.bounds.minX,
      east: chunk.bounds.maxX,
      south: -chunk.bounds.maxZ,
      north: -chunk.bounds.minZ,
      staticGeometry: true,
      coverageRequired: false,
    };
    compiled.push({
      chunkId: chunk.chunkId,
      domainId: chunk.domainId,
      floorId: chunk.floorId,
      spaceId: chunk.spaceId,
      descriptor,
      object: group,
      draws: group.children.length,
      triangles: chunk.triangles,
      bytes: chunk.bytes,
      members: chunk.members.length,
    });
  }

  // Mask an authored mesh only when every one of its groups is compiled: a
  // half-compiled multi-material mesh would otherwise draw twice (or lose the
  // group that stayed on the original path).
  const partsByMesh = new Map<Mesh, SourcePart[]>();
  for (const part of parts) {
    const list = partsByMesh.get(part.mesh);
    if (list) list.push(part);
    else partsByMesh.set(part.mesh, [part]);
  }
  // Membership must come from the emitted batches, not from the chunk set: an
  // exempted part (single-member, transparent, mirrored instance...) can share
  // a chunk id with real members, and masking it would delete geometry that no
  // proxy draws. This is what left the sky city 13k triangles short.
  const compiledIds = new Set(plan.batches.flatMap((batch) => batch.memberIds));
  const masked: Mesh[] = [];
  for (const [mesh, list] of partsByMesh) {
    if (list.length > 0 && list.every((part) => compiledIds.has(part.id))) masked.push(mesh);
  }

  const maskState = new Map<Mesh, number>();
  let applied = false;
  let attached = false;
  const apply = (): void => {
    if (applied) return;
    applied = true;
    for (const mesh of masked) {
      if (!maskState.has(mesh)) maskState.set(mesh, mesh.layers.mask);
      mesh.layers.mask = 0;
    }
  };
  const restore = (): void => {
    if (!applied) return;
    applied = false;
    for (const [mesh, mask] of maskState) mesh.layers.mask = mask;
    maskState.clear();
  };

  const exemptionCounts: Record<string, number> = {};
  for (const entry of plan.exemptions) exemptionCounts[entry.reason] = (exemptionCounts[entry.reason] ?? 0) + 1;
  const report: StaticCompileReport = {
    candidates: plan.stats.candidates,
    sourceDraws,
    drawsAfter: plan.drawsAfter,
    savedDraws: sourceDraws - plan.drawsAfter,
    triangles: plan.triangles,
    bytes: plan.bytes,
    mergeBatches: plan.stats.mergeBatches,
    instanceBatches: plan.stats.instanceBatches,
    mergedMembers: plan.stats.merged,
    instancedPlacements: plan.stats.instancedPlacements,
    hiddenMembers: masked.length,
    untouchedObjects,
    exempt: exemptionCounts,
    chunks: compiled.length,
    cellSize,
    ao: aoReport,
    assetsRegistered: registeredParts,
  };

  const byChunk = new Map(compiled.map((chunk) => [chunk.chunkId, chunk]));
  const builder = (): MeshBuilder<ThreePayload> => ({
    async build({key}): Promise<Resource<ThreePayload>> {
      const chunk = byChunk.get(key.id);
      if (!chunk) throw new RangeError(`no compiled chunk ${key.id}`);
      return {value: {object: chunk.object, bytes: chunk.bytes, owned: false}, bytes: chunk.bytes, dispose: () => undefined};
    },
  });

  let parent: Object3D | undefined;
  return {
    chunks: compiled,
    plan,
    report,
    exemptions,
    masked,
    attach(target: Object3D): void {
      if (!attached) {
        for (const chunk of compiled) target.add(chunk.object);
        attached = true;
        parent = target;
      }
      apply();
    },
    detach(): void {
      if (!attached || !parent) return;
      for (const chunk of compiled) chunk.object.removeFromParent();
      attached = false;
      parent = undefined;
      restore();
    },
    apply,
    restore,
    dispose(): void {
      restore();
      for (const chunk of compiled) chunk.object.removeFromParent();
      for (const geometry of disposables) geometry.dispose();
      disposables.length = 0;
      instanceGeometries.clear();
      for (const material of aoMaterials.values()) material.dispose();
      aoMaterials.clear();
      for (const part of parts) {
        if (part.geometry !== part.mesh.geometry && !instanceGeometries.has(part.geometry)) part.geometry.dispose();
      }
      chunks.clear();
    },
    builder,
  };
}

/**
 * Proxies are baked in root-local space, so the object that holds them must
 * carry the source root's world transform. Attaching them to a plain scene
 * group draws them at the origin instead of at the region (this bit the sky
 * city harness). Build the holding group with this helper.
 */
export function proxyGroupFor(sourceRoot: Object3D): Group {
  sourceRoot.updateWorldMatrix(true, true);
  const group = new Group();
  group.name = 'engine-perf-static-proxies';
  group.matrixAutoUpdate = false;
  group.matrix.copy(sourceRoot.matrixWorld);
  return group;
}

/**
 * Convenience wrapper for the common case: one owner/domain subtree compiled
 * into chunks registered against the residency descriptors. The ids stay
 * stable across recompiles of the same content, so a host can diff them.
 */
export function compiledChunkDescriptors(compile: StaticWorldCompile): ChunkDescriptor[] {
  return compile.chunks.map((chunk) => chunk.descriptor);
}

/** Diagnostic helper: exact world bounds of one compiled chunk draw set. */
export function compiledChunkBounds(chunk: CompiledChunk): Bounds3 {
  TEMP_BOX.setFromObject(chunk.object, true);
  return {minX: TEMP_BOX.min.x, minY: TEMP_BOX.min.y, minZ: TEMP_BOX.min.z, maxX: TEMP_BOX.max.x, maxY: TEMP_BOX.max.y, maxZ: TEMP_BOX.max.z};
}

/** Asset descriptor of a compiled chunk, useful for the host registry. */
export function chunkAssetPart(compileChunk: CompiledChunk, owner: string): AssetPartDescriptor {
  return {
    domainId: compileChunk.domainId,
    floorId: compileChunk.floorId,
    spaceId: compileChunk.spaceId,
    assetId: compileChunk.chunkId,
    partId: 'compiled',
    owner,
    geometryRev: compileChunk.descriptor.revision,
    materialRev: 'compiled',
    transformRev: 'compiled',
    bounds: compiledChunkBounds(compileChunk),
    kind: 'static',
    coverageRequired: false,
    castsShadow: true,
    receivesShadow: true,
  };
}

/**
 * PF02-A: descriptors for the parts the compiler is *not* allowed to batch
 * (animated doors, lifts, lifts' platforms, interactive props, visuals...).
 * They keep the original path but still need an owner, space, floor, bounds,
 * stability revisions and a static/dynamic class. This pass registers them so
 * the host can query one asset contract for the whole domain, including the
 * parts that stay live. IDs and revisions use the same conventions as the
 * compiler, so a part that later becomes batchable keeps its identity.
 */
export type SceneAssetPartOptions = Readonly<{
  root: Object3D;
  owner: string;
  domainId: string;
  floorId?: string;
  spaceId?: string;
  /** Prefix for part ids; multi-material meshes append `:g<index>`. */
  partIdPrefix?: string;
  spaceOf?(mesh: Mesh, bounds: Bounds3): string | undefined;
  floorOf?(mesh: Mesh, bounds: Bounds3): string | undefined;
  kindOf?(mesh: Mesh, material: Material, dynamic: boolean): AssetKind | undefined;
  include?(mesh: Mesh): boolean;
  isDynamic?(node: Object3D): boolean;
  registry?: AssetRegistry;
}>;

export type SceneAssetPartReport = Readonly<{
  parts: readonly AssetPartDescriptor[];
  registeredKeys: readonly string[];
  skipped: number;
}>;

export function describeSceneAssetParts(options: SceneAssetPartOptions): SceneAssetPartReport {
  const {root} = options;
  root.updateWorldMatrix(true, true);
  const rootWorld = root.matrixWorld;
  const rootInverse = new Matrix4().copy(rootWorld).invert();
  const prefix = options.partIdPrefix ?? 'mesh';
  const floorDefault = options.floorId ?? 'ground';
  const spaceDefault = options.spaceId ?? 'world';
  const parts: AssetPartDescriptor[] = [];
  let skipped = 0;
  const registeredKeys: string[] = [];
  const placements: number[][] = [];
  const instanceMatrix = new Matrix4();
  const localMatrix = new Matrix4();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    if (!visibleInHierarchy(mesh, root)) return;
    if (options.include && !options.include(mesh)) return;
    const geometry = mesh.geometry;
    if (!geometry) return;
    const layout = describeGeometryLayout(geometry);
    if (!layout) { skipped += 1; return; }
    const dynamic = findFlaggedAncestor(mesh, root, options.isDynamic) !== undefined;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.length === 0) return;
    const groups = materials.length > 1 ? geometry.groups : [];
    const instanced = (mesh as unknown as {isInstancedMesh?: boolean}).isInstancedMesh === true;
    if (instanced) {
      placements.length = 0;
      localMatrix.copy(rootInverse).multiply(mesh.matrixWorld);
      for (let index = 0; index < (mesh as InstancedMesh).count; index += 1) {
        (mesh as InstancedMesh).getMatrixAt(index, instanceMatrix);
        TEMP_MATRIX.copy(localMatrix).multiply(instanceMatrix);
        placements.push(TEMP_MATRIX.toArray());
      }
    }
    const groupCount = groups.length > 0 ? groups.length : 1;
    for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
      const material = materials[groups.length > 0 ? groups[groupIndex].materialIndex ?? 0 : 0] ?? materials[0];
      if (!material) continue;
      const signature = describeMaterialSignature(material);
      const bounds = assetPartBounds(mesh, geometry, instanced ? placements : undefined, rootWorld);
      if (!bounds) continue;
      const kind: AssetKind =
        options.kindOf?.(mesh, material, dynamic) ??
        (instanced ? 'instance' : dynamic ? 'rigid' : 'static');
      const spaceId = options.spaceOf?.(mesh, bounds) ?? spaceDefault;
      const floorId = options.floorOf?.(mesh, bounds) ?? floorDefault;
      const partId = groupCount > 1 ? `${prefix}:g${groupIndex}` : prefix;
      const part = assetPartFor({
        mesh,
        geometry,
        owner: options.owner,
        domainId: options.domainId,
        floorId,
        spaceId,
        assetId: stablePath(mesh, root),
        partId,
        kind,
        layoutKey: layout.key,
        materialKey: materialSignatureKey(signature),
        ...(instanced ? {prototypeId: `${layout.key}|${materialSignatureKey(signature)}`} : {}),
        localWorld: localMatrix.copy(rootInverse).multiply(mesh.matrixWorld),
        castsShadow: mesh.castShadow,
        receivesShadow: mesh.receiveShadow,
        placements: instanced ? placements : undefined,
        rootWorld,
      });
      if (!part) continue;
      parts.push(part);
      if (options.registry) registeredKeys.push(options.registry.register(part));
    }
  });
  return {parts, registeredKeys, skipped};
}
