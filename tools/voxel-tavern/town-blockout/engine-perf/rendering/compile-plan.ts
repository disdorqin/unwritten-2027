import type {AssetKind} from '../assets/asset-descriptor';

/**
 * Static compile planning: the decision half of the static world compiler.
 *
 * It never touches Three, arrays or world state. A host (see
 * `adapters/static-world-compiler.ts`) walks its scene, describes every
 * drawable part, and asks this planner which parts may share one draw:
 *
 *  - `instance`: identical geometry repeated under one material/layout. One
 *    InstancedMesh keeps its own matrix buffer, so a placement update never
 *    rebuilds geometry.
 *  - `merge`: distinct fixed geometries under one material/layout, baked into
 *    one buffer inside one spatial cell.
 *  - `passthrough`: everything the planner cannot prove safe - transparency,
 *    skinning, morph targets, custom shaders, interaction, rigid animation,
 *    continuous visual effects, unknown models. They keep the host draw path.
 *
 * Safety rules are structural, not name-based: no region or model name appears
 * here, so new content participates without touching the planner.
 */
export type MaterialSignature = Readonly<{
  /** Canonical key; two materials may share a draw only when it matches. */
  key: string;
  type: string;
  transparent: boolean;
  opacity: number;
  alphaTest: number;
  side: number;
  depthWrite: boolean;
  depthTest: boolean;
  vertexColors: boolean;
  flatShading: boolean;
  toneMapped: boolean;
  blending: number;
  /** Base look: two materials that differ only by color must not share a draw. */
  color: number;
  emissive: number;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  map: string | null;
  normalMap: string | null;
  emissiveMap: string | null;
  aoMap: string | null;
  alphaMap: string | null;
  /** Custom shader hooks, vertex displacement or clipping: never merged. */
  custom: boolean;
}>;

export type AttributeLayout = Readonly<{
  name: string;
  itemSize: number;
  normalized: boolean;
  type: string;
}>;

export type GeometryLayout = Readonly<{
  /** Canonical key of the attribute layout plus index/morph presence. */
  key: string;
  attributes: readonly AttributeLayout[];
  indexed: boolean;
  morphTargets: number;
  /** Groups mean several materials or draw ranges: split before merging. */
  groups: number;
  instancedAttributes: number;
}>;

/** A part that the host has already classified as a drawable candidate. */
export type CompileCandidate = Readonly<{
  id: string;
  /** Residency chunk: spatial cell inside one floor/space. */
  chunkId: string;
  domainId: string;
  floorId: string;
  spaceId: string;
  kind: AssetKind;
  material: MaterialSignature;
  layout: GeometryLayout;
  /** Stable geometry/prototype identity: equal ids may be instanced. */
  geometryId: string;
  triangles: number;
  bytes?: number;
  castsShadow: boolean;
  receivesShadow: boolean;
  /** Camera layers of the source: a merge must not change what can see it. */
  layers?: number;
  renderOrder?: number;
  /** Placement matrices for a repeated part (16 numbers each). */
  placements?: readonly (readonly number[])[];
  /**
   * False when a mirrored transform or similar makes instancing unsafe.
   * Such a candidate may still merge (with winding handled by the compiler).
   */
  instanceable?: boolean;
  /** Host-declared exemption reason; forces passthrough when present. */
  exemption?: string;
}>;

export type CompileSkipReason =
  | 'ineligible-kind'
  | 'dynamic-ancestor'
  | 'transparent'
  | 'custom-shader'
  | 'skinned'
  | 'morph'
  | 'multi-material'
  | 'unstable-layout'
  | 'negative-determinant'
  | 'exempt'
  | 'interactive'
  | 'pick-owner'
  | 'no-bounds'
  | 'single-member'
  | 'over-budget'
  | 'zero-instances';

export type CompileBatch = Readonly<{
  key: string;
  mode: 'merge' | 'instance';
  chunkId: string;
  domainId: string;
  floorId: string;
  spaceId: string;
  materialKey: string;
  layoutKey: string;
  geometryId: string | null;
  memberIds: readonly string[];
  placements: number;
  triangles: number;
  bytes: number;
  castsShadow: boolean;
  receivesShadow: boolean;
  layers: number;
  renderOrder: number;
}>;

export type CompileExemption = Readonly<{id: string; reason: CompileSkipReason}>;

export type CompilePlan = Readonly<{
  batches: readonly CompileBatch[];
  exemptions: readonly CompileExemption[];
  drawsBefore: number;
  drawsAfter: number;
  savedDraws: number;
  triangles: number;
  bytes: number;
  stats: Readonly<{
    candidates: number;
    merged: number;
    instanceBatches: number;
    mergeBatches: number;
    instancedPlacements: number;
    passthrough: number;
    exemptionCounts: Readonly<Record<string, number>>;
  }>;
}>;

export type CompileOptions = Readonly<{
  /** A merge must pay off from this many distinct geometries on. */
  minMergeMembers?: number;
  /** One merged batch stays below this triangle count so culling works. */
  maxTrianglesPerBatch?: number;
  maxMembersPerBatch?: number;
  /** One InstancedMesh stays below this placement count. */
  maxInstancesPerBatch?: number;
}>;

const DEFAULT_OPTIONS: Required<CompileOptions> = Object.freeze({
  minMergeMembers: 2,
  maxTrianglesPerBatch: 60_000,
  maxMembersPerBatch: 4_096,
  maxInstancesPerBatch: 8_192,
});

const PASSTHROUGH_KINDS: ReadonlySet<AssetKind> = new Set<AssetKind>(['rigid', 'visual', 'unknown']);

function number(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Canonical material key. Order is fixed so equal materials hash equally. */
export function materialSignatureKey(material: Omit<MaterialSignature, 'key'>): string {
  return JSON.stringify([
    material.type,
    material.transparent,
    number(material.opacity, 1),
    number(material.alphaTest, 0),
    material.side,
    material.depthWrite,
    material.depthTest,
    material.vertexColors,
    material.flatShading,
    material.toneMapped,
    material.blending,
    number(material.color, 0xffffff),
    number(material.emissive, 0),
    number(material.emissiveIntensity, 1),
    number(material.roughness, 1),
    number(material.metalness, 0),
    material.map,
    material.normalMap,
    material.emissiveMap,
    material.aoMap,
    material.alphaMap,
    material.custom,
  ]);
}

export function geometryLayoutKey(layout: Omit<GeometryLayout, 'key'>): string {
  const attributes = layout.attributes
    .map((attribute) => `${attribute.name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}:${attribute.type}`)
    .sort()
    .join('|');
  return JSON.stringify([attributes, layout.indexed, layout.morphTargets, layout.groups, layout.instancedAttributes]);
}

/** Two parts may share a baked buffer only with the same attribute layout. */
export function layoutsCompatible(left: GeometryLayout, right: GeometryLayout): boolean {
  return left.key === right.key;
}

function ineligibleReason(candidate: CompileCandidate): CompileSkipReason | undefined {
  if (candidate.exemption) return 'exempt';
  if ((candidate.placements?.length ?? 1) === 0) return 'zero-instances';
  if (PASSTHROUGH_KINDS.has(candidate.kind)) return 'ineligible-kind';
  if (candidate.material.transparent) return 'transparent';
  if (candidate.material.custom) return 'custom-shader';
  if (candidate.layout.morphTargets > 0) return 'morph';
  if (candidate.layout.groups > 1) return 'multi-material';
  if (candidate.layout.instancedAttributes > 0) return 'unstable-layout';
  return undefined;
}

type InstanceBucket = {geometryId: string; candidates: CompileCandidate[]; placements: number};
type Group = {key: string; materialKey: string; layoutKey: string; chunkId: string; domainId: string; floorId: string; spaceId: string; castsShadow: boolean; receivesShadow: boolean; layers: number; renderOrder: number; instances: Map<string, InstanceBucket>; loose: CompileCandidate[]};

function groupOf(candidate: CompileCandidate, groups: Map<string, Group>): Group {
  const key = JSON.stringify([
    candidate.chunkId,
    candidate.material.key,
    candidate.layout.key,
    candidate.castsShadow,
    candidate.receivesShadow,
    candidate.layers ?? 1,
    candidate.renderOrder ?? 0,
  ]);
  let group = groups.get(key);
  if (!group) {
    group = {
      key,
      materialKey: candidate.material.key,
      layoutKey: candidate.layout.key,
      chunkId: candidate.chunkId,
      domainId: candidate.domainId,
      floorId: candidate.floorId,
      spaceId: candidate.spaceId,
      castsShadow: candidate.castsShadow,
      receivesShadow: candidate.receivesShadow,
      layers: candidate.layers ?? 1,
      renderOrder: candidate.renderOrder ?? 0,
      instances: new Map(),
      loose: [],
    };
    groups.set(key, group);
  }
  return group;
}

function placementsOf(candidate: CompileCandidate): number {
  return candidate.placements?.length ?? 1;
}

function bytesOf(candidate: CompileCandidate): number {
  return number(candidate.bytes, 0);
}

function splitMerged(
  group: Group,
  members: CompileCandidate[],
  options: Required<CompileOptions>,
): {batches: CompileBatch[]; leftover: readonly string[]} {
  const batches: CompileBatch[] = [];
  let current: CompileCandidate[] = [];
  let triangles = 0;
  let bytes = 0;
  const flush = (): void => {
    if (!current.length) return;
    batches.push({
      key: `${group.key}#${batches.length}`,
      mode: 'merge',
      chunkId: group.chunkId,
      domainId: group.domainId,
      floorId: group.floorId,
      spaceId: group.spaceId,
      materialKey: group.materialKey,
      layoutKey: group.layoutKey,
      geometryId: null,
      memberIds: current.map((member) => member.id),
      placements: current.length,
      triangles,
      bytes,
      castsShadow: group.castsShadow,
      receivesShadow: group.receivesShadow,
      layers: group.layers,
      renderOrder: group.renderOrder,
    });
    current = [];
    triangles = 0;
    bytes = 0;
  };
  for (const member of members) {
    const memberTriangles = Math.max(0, number(member.triangles, 0));
    const overflow = current.length > 0
      && (triangles + memberTriangles > options.maxTrianglesPerBatch || current.length >= options.maxMembersPerBatch);
    if (overflow) flush();
    current.push(member);
    triangles += memberTriangles;
    bytes += bytesOf(member);
  }
  flush();
  // A remainder smaller than minMergeMembers would add a draw without saving
  // one; keep those parts on their authored path instead.
  const last = batches[batches.length - 1];
  if (last && last.memberIds.length < options.minMergeMembers) {
    batches.pop();
    return {batches, leftover: last.memberIds};
  }
  return {batches, leftover: []};
}

function instanceBatches(group: Group, options: Required<CompileOptions>): CompileBatch[] {
  const batches: CompileBatch[] = [];
  for (const geometryId of [...group.instances.keys()].sort()) {
    const bucket = group.instances.get(geometryId)!;
    if (bucket.placements < 2) continue;
    const sorted = bucket.candidates.slice().sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    let part: CompileCandidate[] = [];
    let placements = 0;
    let triangles = 0;
    let bytes = 0;
    const flush = (): void => {
      if (!part.length) return;
      batches.push({
        key: `${group.key}!${geometryId}#${batches.length}`,
        mode: 'instance',
        chunkId: group.chunkId,
        domainId: group.domainId,
        floorId: group.floorId,
        spaceId: group.spaceId,
        materialKey: group.materialKey,
        layoutKey: group.layoutKey,
        geometryId,
        memberIds: part.map((member) => member.id),
        placements,
        triangles,
        bytes,
        castsShadow: group.castsShadow,
        receivesShadow: group.receivesShadow,
        layers: group.layers,
        renderOrder: group.renderOrder,
      });
      part = [];
      placements = 0;
      triangles = 0;
      bytes = 0;
    };
    for (const candidate of sorted) {
      const count = placementsOf(candidate);
      const candidateTriangles = Math.max(0, number(candidate.triangles, 0)) * count;
      if (part.length > 0 && placements + count > options.maxInstancesPerBatch) flush();
      part.push(candidate);
      placements += count;
      triangles += candidateTriangles;
      bytes += bytesOf(candidate);
    }
    flush();
  }
  return batches;
}

/**
 * Deterministic plan: same candidates in any order produce the same batches.
 * Candidates that cannot share a draw are reported with a reason so the host
 * keeps them visible on the original path.
 */
export function planCompile(candidates: readonly CompileCandidate[], options: CompileOptions = {}): CompilePlan {
  const resolved: Required<CompileOptions> = {...DEFAULT_OPTIONS, ...options};
  const groups = new Map<string, Group>();
  const exemptions: CompileExemption[] = [];
  const exemptionCounts: Record<string, number> = {};
  let eligible = 0;
  let mergedMembers = 0;

  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== 'string' || candidate.id.length === 0) {
      exemptions.push({id: String(candidate?.id ?? '?'), reason: 'unstable-layout'});
      exemptionCounts['unstable-layout'] = (exemptionCounts['unstable-layout'] ?? 0) + 1;
      continue;
    }
    const reason = ineligibleReason(candidate);
    if (reason) {
      exemptions.push({id: candidate.id, reason});
      exemptionCounts[reason] = (exemptionCounts[reason] ?? 0) + 1;
      continue;
    }
    eligible += 1;
    const group = groupOf(candidate, groups);
    if (candidate.instanceable === false) {
      group.loose.push(candidate);
      continue;
    }
    const bucket = group.instances.get(candidate.geometryId);
    if (bucket) {
      bucket.candidates.push(candidate);
      bucket.placements += placementsOf(candidate);
    } else {
      group.instances.set(candidate.geometryId, {geometryId: candidate.geometryId, candidates: [candidate], placements: placementsOf(candidate)});
    }
  }

  const batches: CompileBatch[] = [];
  for (const key of [...groups.keys()].sort()) {
    const group = groups.get(key)!;
    for (const [geometryId, bucket] of group.instances) {
      if (bucket.placements >= 2) continue;
      // Single placements cannot be instanced; they join the merge pool.
      group.loose.push(...bucket.candidates);
      group.instances.delete(geometryId);
    }
    batches.push(...instanceBatches(group, resolved));
    const loose = group.loose.slice().sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    if (loose.length >= resolved.minMergeMembers) {
      const split = splitMerged(group, loose, resolved);
      batches.push(...split.batches);
      mergedMembers += loose.length - split.leftover.length;
      for (const id of split.leftover) exemptions.push({id, reason: 'single-member'});
      if (split.leftover.length) exemptionCounts['single-member'] = (exemptionCounts['single-member'] ?? 0) + split.leftover.length;
    } else {
      for (const member of loose) exemptions.push({id: member.id, reason: 'single-member'});
      if (loose.length) exemptionCounts['single-member'] = (exemptionCounts['single-member'] ?? 0) + loose.length;
    }
  }

  const drawsBefore = candidates.length;
  const drawsAfter = batches.length + exemptions.length;
  const triangles = batches.reduce((sum, batch) => sum + batch.triangles, 0);
  const bytes = batches.reduce((sum, batch) => sum + batch.bytes, 0);
  const passthrough = exemptions.length;
  return {
    batches,
    exemptions,
    drawsBefore,
    drawsAfter,
    savedDraws: drawsBefore - drawsAfter,
    triangles,
    bytes,
    stats: {
      candidates: candidates.length,
      merged: mergedMembers,
      instanceBatches: batches.filter((batch) => batch.mode === 'instance').length,
      mergeBatches: batches.filter((batch) => batch.mode === 'merge').length,
      instancedPlacements: batches.filter((batch) => batch.mode === 'instance').reduce((sum, batch) => sum + batch.placements, 0),
      passthrough,
      exemptionCounts,
    },
  };
}

/** Human-readable reason table, for compile reports and audit warnings. */
export const COMPILE_SKIP_LABELS: Readonly<Record<CompileSkipReason, string>> = Object.freeze({
  'ineligible-kind': 'rigid/visual/unknown parts keep the original draw path',
  'dynamic-ancestor': 'animated or host-driven parent',
  transparent: 'transparency and blending order',
  'custom-shader': 'custom shader hooks or clipping',
  skinned: 'skinned mesh',
  morph: 'morph targets',
  'multi-material': 'multi-material groups split by material',
  'unstable-layout': 'attribute layout cannot be shared',
  'negative-determinant': 'negative determinant needs winding handling',
  exempt: 'host exemption',
  interactive: 'interactive object keeps its own draw and pick path',
  'pick-owner': 'host pick/collision owner keeps its own draw path',
  'no-bounds': 'missing or non-finite world bounds',
  'single-member': 'no second member to share a draw',
  'over-budget': 'batch budget exceeded',
  'zero-instances': 'zero instances',
});
