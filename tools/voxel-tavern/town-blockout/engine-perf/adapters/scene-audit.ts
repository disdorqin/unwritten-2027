import * as THREE from 'three';
import {planBatches} from '../rendering/batch-planner';
import type {BatchCandidate, BatchPlan} from '../rendering/batch-planner';
import {hasCustomShader} from './three-material-rules';

/**
 * Read-only audit of a host scene.
 *
 * Future terrain, buildings, forest or traffic content plugs into the engine
 * through the same interfaces; nothing here knows any place or model name. The
 * audit counts what the scene actually contains and reports where the unified
 * draw path would pay off (shared materials, shared geometry, batching,
 * instancing) plus a few structural warnings an owner can act on.
 *
 * The audit is deliberately honest about what it cannot see: geometry is
 * counted per material group (not averaged across a material array), hidden
 * subtrees are measured separately instead of inflating the visible cost,
 * dynamic ancestors and zero-instance meshes are classified, and morph/custom
 * shader content is flagged before the planner can promise a merge.
 */
export interface SceneAuditOptions {
  /** Only count objects whose ancestors and self are visible. Defaults to true. */
  skipInvisible?: boolean;
  /** How many material groups to report, sorted by triangles. Defaults to 24. */
  topGroups?: number;
  /** Never inspect more than this many meshes; prevents pathological scenes. */
  maxMeshes?: number;
}

export interface SceneAuditMaterialGroup {
  materialKey: string;
  name: string;
  type: string;
  transparent: boolean;
  meshes: number;
  triangles: number;
  geometries: number;
}

/** How every visible mesh would be classified by the static compiler. */
export interface SceneAuditClassification {
  /** Single-material, static, drawable meshes the compiler may merge or instance. */
  staticMeshes: number;
  instancedMeshes: number;
  skinnedMeshes: number;
  /** Meshes under a `perfDynamic` ancestor (animated transforms). */
  dynamicMeshes: number;
  /** Meshes whose own `userData.perfDynamic` is set. */
  selfDynamicMeshes: number;
  interactiveMeshes: number;
  transparentMeshes: number;
  multiMaterialMeshes: number;
  morphMeshes: number;
  customShaderMeshes: number;
  /** `InstancedMesh` instances with `count === 0`: they draw nothing. */
  zeroInstanceMeshes: number;
}

/** Content hidden by an invisible ancestor; measured, never batched. */
export interface SceneAuditHidden {
  objects: number;
  meshes: number;
  triangles: number;
}

export interface SceneAudit {
  objects: number;
  meshes: number;
  instancedMeshes: number;
  skinnedMeshes: number;
  transparentMeshes: number;
  triangles: number;
  points: number;
  lines: number;
  materials: {total: number; unique: number; perMesh: number};
  geometries: {total: number; unique: number; sharedRefs: number};
  groups: SceneAuditMaterialGroup[];
  /** Same planner the engine uses; `savedDraws` is the audited upside. */
  batching: BatchPlan;
  /** Exact classification of the meshes the compiler would see. */
  classification: SceneAuditClassification;
  hidden: SceneAuditHidden;
  /** Structural hints for owners. Never throws and never mutates the scene. */
  warnings: string[];
}

type DrawRanges = Readonly<{total: number; perMaterial: Map<string, number>}>;

function drawRangeOf(geometry: THREE.BufferGeometry): Readonly<{start: number; count: number}> {
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  const total = index ? index.count : position ? position.count : 0;
  const requestedStart = Number.isFinite(geometry.drawRange.start) ? Math.max(0, Math.floor(geometry.drawRange.start)) : 0;
  const requestedCount = Number.isFinite(geometry.drawRange.count) ? Math.max(0, Math.floor(geometry.drawRange.count)) : total;
  const start = Math.min(requestedStart, total);
  const count = Math.max(0, Math.min(requestedCount, total - start));
  return {start, count};
}

/**
 * Triangles per material, honouring `geometry.groups` and `drawRange` the same
 * way the renderer does. Averaging a material array across all triangles (the
 * old audit behaviour) hides exactly the hot material the owner must fix.
 */
function trianglesByMaterial(mesh: THREE.Mesh): DrawRanges {
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  const perMaterial = new Map<string, number>();
  if (!geometry) return {total: 0, perMaterial};
  const list = materialListOf(mesh);
  const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh === true ? Math.max(0, (mesh as THREE.InstancedMesh).count) : 1;
  const range = drawRangeOf(geometry);
  const end = range.start + range.count;
  if (list.length === 0 || range.count === 0 || instanced === 0) return {total: 0, perMaterial};
  let total = 0;
  if (list.length === 1) {
    // A single material ignores material groups: the renderer draws the whole
    // draw range in one call (BoxGeometry's default groups are just hints).
    const triangles = Math.floor(range.count / 3) * instanced;
    perMaterial.set(list[0]!.uuid, triangles);
    return {total: triangles, perMaterial};
  }
  if (geometry.groups.length === 0) {
    // A material array without groups draws nothing; keep the audit exact.
    return {total: 0, perMaterial};
  }
  for (const group of geometry.groups) {
    const start = Math.max(range.start, group.start);
    const groupEnd = Math.min(end, group.start + group.count);
    const materialIndex = group.materialIndex ?? 0;
    if (groupEnd <= start || materialIndex < 0 || materialIndex >= list.length) continue;
    const triangles = Math.floor((groupEnd - start) / 3) * instanced;
    if (triangles === 0) continue;
    const key = list[materialIndex]!.uuid;
    perMaterial.set(key, (perMaterial.get(key) ?? 0) + triangles);
    total += triangles;
  }
  return {total, perMaterial};
}

function trianglesOfGeometry(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!geometry) return 0;
  const range = drawRangeOf(geometry);
  const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh === true ? Math.max(0, (mesh as THREE.InstancedMesh).count) : 1;
  return Math.floor(range.count / 3) * instanced;
}

function materialListOf(mesh: THREE.Mesh): THREE.Material[] {
  const value = mesh.material as THREE.Material | THREE.Material[] | undefined;
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function hasMorphTargets(geometry: THREE.BufferGeometry | undefined): boolean {
  if (!geometry) return false;
  const attributes = geometry.morphAttributes as unknown as Record<string, readonly unknown[] | undefined>;
  for (const key of Object.keys(attributes)) {
    if ((attributes[key] ?? []).length > 0) return true;
  }
  return false;
}

function isDynamicNode(object: THREE.Object3D): boolean {
  return (object.userData as Record<string, unknown> | undefined)?.perfDynamic === true;
}

function isInteractiveNode(mesh: THREE.Mesh): boolean {
  return (mesh.userData as Record<string, unknown> | undefined)?.perfInteractive === true;
}

/** Cheap structural count of a subtree that an invisible ancestor prunes. */
function measureSubtree(node: THREE.Object3D): SceneAuditHidden {
  let objects = 1;
  let meshes = 0;
  let triangles = 0;
  const stack: THREE.Object3D[] = [node];
  while (stack.length) {
    const current = stack.pop()!;
    if (current !== node) objects += 1;
    if (current instanceof THREE.Mesh) {
      meshes += 1;
      triangles += trianglesOfGeometry(current);
    }
    for (const child of current.children) stack.push(child);
  }
  return {objects, meshes, triangles};
}

export function auditScene(root: THREE.Object3D, options: SceneAuditOptions = {}): SceneAudit {
  const skipInvisible = options.skipInvisible ?? true;
  const topGroups = Math.max(1, options.topGroups ?? 24);
  const maxMeshes = Math.max(1, options.maxMeshes ?? 20000);

  const materials = new Map<string, {material: THREE.Material; meshes: number; triangles: number; geometries: Set<string>}>();
  const geometryRefs = new Map<string, number>();
  const candidates: BatchCandidate[] = [];
  let objects = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let skinnedMeshes = 0;
  let transparentMeshes = 0;
  let triangles = 0;
  let points = 0;
  let lines = 0;
  let truncated = false;
  const classification: SceneAuditClassification = {
    staticMeshes: 0,
    instancedMeshes: 0,
    skinnedMeshes: 0,
    dynamicMeshes: 0,
    selfDynamicMeshes: 0,
    interactiveMeshes: 0,
    transparentMeshes: 0,
    multiMaterialMeshes: 0,
    morphMeshes: 0,
    customShaderMeshes: 0,
    zeroInstanceMeshes: 0,
  };
  const hidden: SceneAuditHidden = {objects: 0, meshes: 0, triangles: 0};

  type Frame = Readonly<{object: THREE.Object3D; visible: boolean; dynamic: boolean}>;
  const stack: Frame[] = [{object: root, visible: true, dynamic: false}];
  while (stack.length) {
    const frame = stack.pop()!;
    const object = frame.object;
    const selfVisible = object.visible !== false;
    const effectiveVisible = skipInvisible ? frame.visible && selfVisible : true;
    const effectiveDynamic = frame.dynamic || isDynamicNode(object);
    if (!effectiveVisible) {
      // Invisible ancestor: the whole subtree is not drawn. Measure it once
      // instead of descending, so hidden content is visible in the report.
      const measured = measureSubtree(object);
      hidden.objects += measured.objects;
      hidden.meshes += measured.meshes;
      hidden.triangles += measured.triangles;
      continue;
    }
    objects += 1;
    // Push in reverse so the stack pops children in authored order (pre-order).
    for (let childIndex = object.children.length - 1; childIndex >= 0; childIndex -= 1) {
      stack.push({object: object.children[childIndex]!, visible: effectiveVisible, dynamic: effectiveDynamic});
    }
    if (object instanceof THREE.Points) {
      points += 1;
      continue;
    }
    if (object instanceof THREE.Line) {
      lines += 1;
      continue;
    }
    if (!(object instanceof THREE.Mesh)) continue;
    if (meshes >= maxMeshes) {
      truncated = true;
      continue;
    }
    meshes += 1;
    const instanced = (object as THREE.InstancedMesh).isInstancedMesh === true;
    const skinned = (object as THREE.SkinnedMesh).isSkinnedMesh === true;
    const list = materialListOf(object);
    const morph = hasMorphTargets(object.geometry as THREE.BufferGeometry | undefined);
    const custom = hasCustomShader(list);
    const multiMaterial = list.length > 1;
    const transparent = list.some((material) => material.transparent === true);
    const interactive = isInteractiveNode(object);
    const instances = instanced ? Math.max(0, (object as THREE.InstancedMesh).count) : 1;
    const zeroInstances = instanced && instances === 0;
    if (instanced) {
      instancedMeshes += 1;
      classification.instancedMeshes += 1;
    }
    if (skinned) {
      skinnedMeshes += 1;
      classification.skinnedMeshes += 1;
    }
    if (effectiveDynamic) {
      classification.dynamicMeshes += 1;
      if (isDynamicNode(object)) classification.selfDynamicMeshes += 1;
    }
    if (interactive) classification.interactiveMeshes += 1;
    if (transparent) {
      transparentMeshes += 1;
      classification.transparentMeshes += 1;
    }
    if (multiMaterial) classification.multiMaterialMeshes += 1;
    if (morph) classification.morphMeshes += 1;
    if (custom) classification.customShaderMeshes += 1;
    if (zeroInstances) classification.zeroInstanceMeshes += 1;

    const counts = trianglesByMaterial(object);
    triangles += counts.total;
    for (const material of list) {
      const key = material.uuid;
      const entry = materials.get(key) ?? {material, meshes: 0, triangles: 0, geometries: new Set<string>()};
      entry.meshes += 1;
      entry.triangles += counts.perMaterial.get(key) ?? 0;
      if (object.geometry) entry.geometries.add(object.geometry.uuid);
      materials.set(key, entry);
    }
    if (object.geometry) geometryRefs.set(object.geometry.uuid, (geometryRefs.get(object.geometry.uuid) ?? 0) + 1);

    const reasons: string[] = [];
    if (skinned) reasons.push('skinned');
    if (effectiveDynamic) reasons.push('dynamic');
    if (transparent) reasons.push('transparent');
    if (interactive) reasons.push('interactive');
    if (multiMaterial) reasons.push('multi-material');
    if (morph) reasons.push('morph');
    if (custom) reasons.push('custom-shader');
    if (zeroInstances) reasons.push('zero-instances');
    if (reasons.length === 0) classification.staticMeshes += 1;
    // Instanced meshes with instances already cost one draw; merging them is
    // not the planner's job. Zero-instance meshes draw nothing at all.
    if (instanced) continue;
    candidates.push({
      chunk: typeof (object.userData as Record<string, unknown>).perfChunk === 'string' ? (object.userData as Record<string, string>).perfChunk : 'scene-audit',
      material: list[0]?.uuid ?? 'unknown',
      staticGeometry: reasons.length === 0,
      transparent,
      interactive,
      skinned,
      ineligibleReason: reasons[0],
      id: `${object.name || object.type}:${object.uuid}`,
      triangles: counts.total,
    });
  }

  const batching = planBatches(candidates);
  const groups: SceneAuditMaterialGroup[] = [...materials.values()]
    .map((entry) => ({
      materialKey: entry.material.uuid,
      name: entry.material.name || '(unnamed)',
      type: entry.material.type,
      transparent: entry.material.transparent === true,
      meshes: entry.meshes,
      triangles: entry.triangles,
      geometries: entry.geometries.size,
    }))
    .sort((a, b) => b.triangles - a.triangles || b.meshes - a.meshes)
    .slice(0, topGroups);

  const uniqueGeometries = geometryRefs.size;
  const sharedRefs = [...geometryRefs.values()].filter((count) => count > 1).reduce((sum, count) => sum + count, 0);
  const perMesh = meshes === 0 ? 0 : materials.size / meshes;
  const warnings: string[] = [];
  if (perMesh > 0.5) warnings.push(`material-per-mesh ${materials.size}/${meshes}: share materials to cut program variants`);
  if (meshes > 0 && uniqueGeometries / meshes > 0.9) {
    warnings.push(`geometry-per-mesh ${uniqueGeometries}/${meshes}: consider instancing or merged static geometry`);
  }
  if (instancedMeshes === 0 && meshes > 50) warnings.push('no InstancedMesh found; repeated props are drawn individually');
  if (batching.savedDraws === 0 && meshes > 20) warnings.push('no batchable static meshes: mark static geometry eligible for batching');
  if (skinnedMeshes > 0) warnings.push(`${skinnedMeshes} skinned meshes stay on the original draw path (expected)`);
  if (transparentMeshes > 0) warnings.push(`${transparentMeshes} transparent meshes stay unbatched (expected)`);
  if (hidden.meshes > 0) warnings.push(`${hidden.meshes} meshes under invisible ancestors (${hidden.triangles} triangles) are not drawn`);
  if (classification.dynamicMeshes > 0) {
    warnings.push(`${classification.dynamicMeshes} dynamically animated meshes keep their original path (${classification.dynamicMeshes - classification.selfDynamicMeshes} via an animated parent)`);
  }
  if (classification.multiMaterialMeshes > 0) warnings.push(`${classification.multiMaterialMeshes} multi-material meshes must be split per material group before merging`);
  if (classification.morphMeshes > 0) warnings.push(`${classification.morphMeshes} morph-target meshes stay on the original draw path`);
  if (classification.customShaderMeshes > 0) warnings.push(`${classification.customShaderMeshes} custom-shader meshes stay on the original draw path`);
  if (classification.zeroInstanceMeshes > 0) warnings.push(`${classification.zeroInstanceMeshes} InstancedMesh with 0 instances draw nothing and are excluded from batching`);
  if (truncated) warnings.push(`audit truncated at ${maxMeshes} meshes`);

  return {
    objects,
    meshes,
    instancedMeshes,
    skinnedMeshes,
    transparentMeshes,
    triangles,
    points,
    lines,
    materials: {total: meshes, unique: materials.size, perMesh},
    geometries: {total: meshes, unique: uniqueGeometries, sharedRefs},
    groups,
    batching,
    classification,
    hidden,
    warnings,
  };
}
