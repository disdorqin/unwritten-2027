import * as THREE from 'three';
import {planBatches} from '../rendering/batch-planner';
import type {BatchCandidate, BatchPlan} from '../rendering/batch-planner';

/**
 * Read-only audit of a host scene.
 *
 * Future terrain, buildings, forest or traffic content plugs into the engine
 * through the same interfaces; nothing here knows any place or model name. The
 * audit only counts what the scene actually contains and reports where the
 * unified draw path would pay off (shared materials, shared geometry, batching,
 * instancing) plus a few structural warnings an owner can act on.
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
  /** Structural hints for owners. Never throws and never mutates the scene. */
  warnings: string[];
}

function trianglesOf(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!geometry) return 0;
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  const base = index ? index.count / 3 : position ? position.count / 3 : 0;
  const instances = (mesh as THREE.InstancedMesh).isInstancedMesh === true ? Math.max(1, (mesh as THREE.InstancedMesh).count) : 1;
  return Math.max(0, Math.round(base * instances));
}

function materialListOf(mesh: THREE.Mesh): THREE.Material[] {
  const value = mesh.material as THREE.Material | THREE.Material[] | undefined;
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function candidateFor(mesh: THREE.Mesh, primary: THREE.Material | undefined): BatchCandidate {
  const userData = (mesh.userData ?? {}) as Record<string, unknown>;
  const chunk = typeof userData.perfChunk === 'string' ? userData.perfChunk : 'scene-audit';
  return {
    chunk,
    material: primary?.uuid ?? 'unknown',
    staticGeometry: userData.perfDynamic !== true && (mesh as THREE.SkinnedMesh).isSkinnedMesh !== true,
    transparent: primary?.transparent === true,
    interactive: userData.perfInteractive === true,
    skinned: (mesh as THREE.SkinnedMesh).isSkinnedMesh === true,
    id: `${mesh.name || mesh.type}:${mesh.uuid}`,
    triangles: trianglesOf(mesh),
  };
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

  root.traverse(function visit(object: THREE.Object3D) {
    if (skipInvisible && !object.visible) return;
    objects += 1;
    if (object instanceof THREE.Points) {
      points += 1;
      return;
    }
    if (object instanceof THREE.Line) {
      lines += 1;
      return;
    }
    if (!(object instanceof THREE.Mesh)) return;
    if (meshes >= maxMeshes) {
      truncated = true;
      return;
    }
    meshes += 1;
    if ((object as THREE.InstancedMesh).isInstancedMesh === true) instancedMeshes += 1;
    if ((object as THREE.SkinnedMesh).isSkinnedMesh === true) skinnedMeshes += 1;
    const meshTriangles = trianglesOf(object);
    triangles += meshTriangles;
    const list = materialListOf(object);
    for (const material of list) {
      const key = material.uuid;
      const entry = materials.get(key) ?? {material, meshes: 0, triangles: 0, geometries: new Set<string>()};
      entry.meshes += 1;
      entry.triangles += list.length > 1 ? Math.round(meshTriangles / list.length) : meshTriangles;
      if (object.geometry) entry.geometries.add(object.geometry.uuid);
      materials.set(key, entry);
    }
    if (list.some((material) => material.transparent)) transparentMeshes += 1;
    if (object.geometry) geometryRefs.set(object.geometry.uuid, (geometryRefs.get(object.geometry.uuid) ?? 0) + 1);
    // Instanced meshes already cost one draw; merging them further is not the
    // planner's job, so they never appear as batch candidates.
    if ((object as THREE.InstancedMesh).isInstancedMesh !== true) candidates.push(candidateFor(object, list[0]));
  });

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
    warnings,
  };
}
