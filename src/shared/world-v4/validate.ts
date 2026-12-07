import { isNormalized } from './coordinates.js';
import {
  SCHEMA_VERSION,
  type AssetDefinition,
  type AssetKind,
  type Bounds,
  type ChunkManifest,
  type Quat,
  type ValidationIssue,
  type ValidationReport,
  type Vec3,
  type WorldManifest,
} from './schema.js';

const KINDS: AssetKind[] = [
  'fixed-static', 'repeated-static', 'discrete-variant',
  'dynamic-interactive', 'continuous-visual', 'unresolved',
];

function isFiniteVec3(v: unknown): v is Vec3 {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}
function isFiniteQuat(q: unknown): q is Quat {
  return Array.isArray(q) && q.length === 4 && q.every((n) => typeof n === 'number' && Number.isFinite(n));
}
function validBounds(b: unknown): b is Bounds {
  if (!b || typeof b !== 'object') return false;
  const { min, max } = b as Bounds;
  if (!isFiniteVec3(min) || !isFiniteVec3(max)) return false;
  return min.every((v, i) => v <= max[i]);
}

function validateAsset(asset: AssetDefinition, path: string, issues: ValidationIssue[]): void {
  const err = (message: string) => issues.push({ severity: 'error', path, message });
  const warn = (message: string) => issues.push({ severity: 'warning', path, message });

  if (asset.schemaVersion !== SCHEMA_VERSION) err(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (typeof asset.assetId !== 'string' || !asset.assetId.startsWith('uw.')) err('assetId must be a uw.* stable id');
  if (!asset.owner || !asset.revision) err('owner and revision are required');
  if (!KINDS.includes(asset.kind)) err(`kind must be one of ${KINDS.join(', ')}`);
  if (asset.kind === 'unresolved') warn(`asset ${asset.assetId} is unresolved (must appear in blocked list)`);
  if (!asset.source?.path || !asset.source?.licenseId || !asset.source?.sourceRevision) err('source path/licenseId/sourceRevision required');

  if (!Array.isArray(asset.visual?.lods) || asset.visual.lods.length === 0) err('visual.lods must be non-empty');
  else {
    asset.visual.lods.forEach((lod, i) => {
      if (!Number.isInteger(lod.level) || lod.level < 0) err(`lods[${i}].level must be >= 0 integer`);
      if (!lod.uri) err(`lods[${i}].uri required`);
    });
    const levels = asset.visual.lods.map((l) => l.level);
    if (new Set(levels).size !== levels.length) err('duplicate LOD levels');
  }
  if (!validBounds(asset.visual?.bounds)) err('visual.bounds invalid (finite min<=max required)');
  if (!asset.visual?.materialFamily) err('visual.materialFamily required');

  if (!asset.collision?.uri) err('collision.uri required');
  if (typeof asset.collision?.supportRequired !== 'boolean') err('collision.supportRequired must be boolean');

  if (!Array.isArray(asset.anchors)) err('anchors must be an array');
  else asset.anchors.forEach((a, i) => {
    if (!a.id) err(`anchors[${i}].id required`);
    if (!isFiniteVec3(a.position)) err(`anchors[${i}].position must be finite [e,n,h]`);
  });
  if (!Array.isArray(asset.dependencies)) err('dependencies must be an array');
}

export function validateChunk(chunk: ChunkManifest): ValidationReport {
  const issues: ValidationIssue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: 'error', path, message });
  const warn = (path: string, message: string) => issues.push({ severity: 'warning', path, message });

  if (chunk.schemaVersion !== SCHEMA_VERSION) err('schemaVersion', `must be ${SCHEMA_VERSION}`);
  if (!chunk.chunkId || !chunk.domainId) err('chunkId/domainId', 'required');
  if (!validBounds(chunk.bounds)) err('bounds', 'invalid (finite min<=max required)');

  const portalIds = new Set<string>();
  for (const [i, portal] of (chunk.portals ?? []).entries()) {
    const p = `portals/${i}`;
    if (!portal.id || portalIds.has(portal.id)) err(p, 'portal id required and unique within its chunk');
    portalIds.add(portal.id);
    if (!portal.toDomain || portal.toDomain === chunk.domainId) err(`${p}.toDomain`, 'must name a different target domain');
    if (!Number.isFinite(portal.radius) || portal.radius <= 0) err(`${p}.radius`, 'must be a positive finite trigger radius');
    for (const [anchorName, anchor] of [['source', portal.source], ['target', portal.target]] as const) {
      if (!isFiniteVec3(anchor?.position)) err(`${p}.${anchorName}.position`, 'must be finite [e,n,h]');
      for (const scopeName of ['frameId', 'roomId', 'layerId'] as const) {
        const scope = anchor?.[scopeName];
        if (scope !== undefined && (typeof scope !== 'string' || !scope.trim())) {
          err(`${p}.${anchorName}.${scopeName}`, 'must be a non-empty string when present');
        }
      }
    }
  }

  const byKind: Partial<Record<AssetKind, number>> = {};
  const assetIds = new Set<string>();
  for (const asset of chunk.assets ?? []) {
    validateAsset(asset, `assets/${asset.assetId}`, issues);
    if (assetIds.has(asset.assetId)) err(`assets/${asset.assetId}`, 'duplicate assetId in chunk');
    assetIds.add(asset.assetId);
    byKind[asset.kind] = (byKind[asset.kind] ?? 0) + 1;
  }

  const instanceIds = new Set<string>();
  for (const inst of chunk.instances ?? []) {
    const p = `instances/${inst.instanceId}`;
    if (!inst.instanceId) err(p, 'instanceId required');
    if (instanceIds.has(inst.instanceId)) err(p, 'duplicate instanceId');
    instanceIds.add(inst.instanceId);
    if (!assetIds.has(inst.assetId)) err(p, `references missing assetId ${inst.assetId}`);
    if (inst.domainId !== chunk.domainId || inst.chunkId !== chunk.chunkId) err(p, 'domain/chunk mismatch with parent manifest');
    if (inst.roomId !== undefined && (typeof inst.roomId !== 'string' || !inst.roomId.trim())) err(`${p}.roomId`, 'roomId must be a non-empty string when present');
    if (inst.layerId !== undefined && (typeof inst.layerId !== 'string' || !inst.layerId.trim())) err(`${p}.layerId`, 'layerId must be a non-empty string when present');
    if (!isFiniteVec3(inst.transform?.position)) err(`${p}.transform`, 'position must be finite [e,n,h]');
    if (!isFiniteQuat(inst.transform?.rotation)) err(`${p}.transform`, 'rotation must be finite [x,y,z,w]');
    else if (!isNormalized(inst.transform.rotation)) err(`${p}.transform`, 'rotation quaternion not normalized');
    if (!isFiniteVec3(inst.transform?.scale)) err(`${p}.transform`, 'scale must be finite [sx,sy,sz]');
    else if (inst.transform.scale.some((s) => s <= 0)) err(`${p}.transform`, 'non-positive scale (negative winding / mirror must be explicit)');
    if (inst.transform?.position && !withinBounds(chunk.bounds, inst.transform.position)) {
      warn(p, 'instance position outside declared chunk bounds');
    }
  }

  // Dependency DAG check within chunk (missing external deps reported, cycles are errors).
  const deps = new Map<string, string[]>();
  for (const a of chunk.assets ?? []) {
    deps.set(a.assetId, (a.dependencies ?? []).filter((d) => assetIds.has(d)));
    for (const d of a.dependencies ?? []) if (!assetIds.has(d)) warn(`assets/${a.assetId}`, `external dependency ${d} not in chunk (must exist in another chunk)`);
  }
  if (hasCycle(deps)) err('dependencies', 'dependency cycle detected within chunk');

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  return {
    target: chunk.chunkId,
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { assets: chunk.assets?.length ?? 0, instances: chunk.instances?.length ?? 0, chunks: 1, byKind },
  };
}

export function validateWorld(world: WorldManifest, chunks: ChunkManifest[]): ValidationReport {
  const issues: ValidationIssue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: 'error', path, message });
  if (world.schemaVersion !== SCHEMA_VERSION) err('schemaVersion', `must be ${SCHEMA_VERSION}`);
  if (!world.worldId) err('worldId', 'required');
  const declared = new Set<string>();
  for (const d of world.domains ?? []) {
    if (!d.domainId || !d.legacyDomainId) err(`domain/${d.domainId}`, 'domainId and legacyDomainId required');
    for (const c of d.chunks ?? []) {
      if (declared.has(c)) err(`domains/${d.domainId}/chunks`, `duplicate chunk ${c}`);
      declared.add(c);
    }
  }
  const loaded = new Set(chunks.map((c) => c.chunkId));
  for (const c of declared) if (!loaded.has(c)) err('world', `declared chunk ${c} has no manifest`);
  for (const c of loaded) if (!declared.has(c)) err('world', `loaded chunk ${c} not declared in worldManifest`);

  const sub = chunks.map(validateChunk);
  for (const r of sub) issues.push(...r.errors, ...r.warnings);
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const byKind: Partial<Record<AssetKind, number>> = {};
  let assets = 0, instances = 0;
  for (const r of sub) {
    assets += r.stats.assets;
    instances += r.stats.instances;
    for (const [k, v] of Object.entries(r.stats.byKind)) byKind[k as AssetKind] = (byKind[k as AssetKind] ?? 0) + (v ?? 0);
  }
  return { target: world.worldId, ok: errors.length === 0, errors, warnings, stats: { assets, instances, chunks: chunks.length, byKind } };
}

function withinBounds(b: Bounds, p: Vec3): boolean {
  return p.every((v, i) => v >= b.min[i] - 1e-6 && v <= b.max[i] + 1e-6);
}

function hasCycle(graph: Map<string, string[]>): boolean {
  const state = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const dep of graph.get(id) ?? []) if (visit(dep)) return true;
    state.set(id, 2);
    return false;
  };
  for (const id of graph.keys()) if (visit(id)) return true;
  return false;
}

export function formatReport(report: ValidationReport): string {
  const lines = [
    `validate ${report.target}: ${report.ok ? 'OK' : 'FAILED'}`,
    `  assets=${report.stats.assets} instances=${report.stats.instances} chunks=${report.stats.chunks}`,
    `  kinds=${JSON.stringify(report.stats.byKind)}`,
    `  errors=${report.errors.length} warnings=${report.warnings.length}`,
  ];
  for (const e of report.errors) lines.push(`  ERROR ${e.path}: ${e.message}`);
  for (const w of report.warnings) lines.push(`  WARN  ${w.path}: ${w.message}`);
  return lines.join('\n');
}
