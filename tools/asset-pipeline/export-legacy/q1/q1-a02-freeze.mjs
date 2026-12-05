#!/usr/bin/env node
/**
 * Q1-01: freeze the real A02 legacy-world ledger for the Q1 line.
 *
 * This reads the AB-owned, read-only sources (A02 static inventory, compiled
 * legacy registry, candidate six-state snapshot, activity port map, and the
 * object/region ledger) and emits a Q1-local frozen diff ledger. It never
 * rewrites AB registries, game assets, or runtime authority.
 *
 * The frozen ledger records:
 *   - the actual 761 production-reachable entry graph (1 entry + 760 sources)
 *   - 39/39 candidate source resolution, with source and GLB content hashes
 *   - the 12 chunks / 6 domains six-state sub-ledger
 *   - the 15 prepared-only activity bindings
 *   - the real gaps: assets missing collision sidecars, and builders that
 *     cannot be exported as static geometry (dynamic/state/continuous visual)
 *
 * Usage:
 *   node tools/asset-pipeline/export-legacy/q1/q1-a02-freeze.mjs \
 *     --inventory .evidence/world-v4/legacy/a02-inventory-2026-12-05.json \
 *     [--out assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const root = resolve(process.cwd());
const inventoryPath = resolve(root, arg('--inventory', '.evidence/world-v4/legacy/a02-inventory-2026-12-05.json'));
const outPath = resolve(root, arg('--out', 'assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json'));

const legacyRoot = resolve(root, 'assets-source/world-v4/legacy');
const registryPath = resolve(legacyRoot, 'legacy-world.registry.json');
const sixStatePath = resolve(legacyRoot, 'runtime/legacy-world-six-state.json');
const activityPath = resolve(legacyRoot, 'runtime/b-activity-port-map.json');
const regionLedgerPath = resolve(legacyRoot, 'runtime/object-region-ledger.json');
const collisionDir = resolve(legacyRoot, 'collision');

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const rel = (path) => relative(root, path).split(sep).join('/');
const sha16 = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 16);
const fileSha16 = (path) => (existsSync(path) ? sha16(readFileSync(path)) : null);
const jsonSha16 = (path) => sha16(readFileSync(path));

const inventory = readJson(inventoryPath);
const registry = readJson(registryPath);
const sixState = readJson(sixStatePath);
const activityMap = readJson(activityPath);
const regionLedger = readJson(regionLedgerPath);

const sixByChunk = new Map(sixState.chunks.map((row) => [row.chunkId, row]));
const placementByAsset = new Map();
for (const chunk of registry.chunks) {
  for (const assetId of chunk.assetIds ?? []) {
    placementByAsset.set(assetId, { chunkId: chunk.chunkId, domainId: chunk.domainId });
  }
  for (const instance of chunk.instances ?? []) {
    if (!placementByAsset.has(instance.assetId)) {
      placementByAsset.set(instance.assetId, { chunkId: instance.chunkId, domainId: instance.domainId });
    }
  }
}

const collisionFiles = new Set(
  readdirSync(collisionDir)
    .filter((name) => name.endsWith('.collision.json'))
    .map((name) => name.slice(0, -'.collision.json'.length)),
);

const inventoryByAsset = new Map((inventory.entries ?? []).map((entry) => [entry.assetId, entry]));
const reachable = (inventory.entries ?? []).filter((entry) => entry.status === 'production-import-reachable');
const builderSources = reachable.filter((entry) => entry.assetId !== inventory.entry);

const assets = Object.values(registry.sharedAssets).map((asset) => {
  const placement = placementByAsset.get(asset.assetId) ?? null;
  const sourcePath = asset.source?.path ?? null;
  const sourceAbs = sourcePath ? resolve(root, sourcePath) : null;
  const sourceExists = sourceAbs ? existsSync(sourceAbs) : false;
  const lod = asset.visual?.lods?.[0] ?? null;
  const glbRel = lod?.uri ? resolve(legacyRoot, lod.uri) : null;
  const glbExists = glbRel ? existsSync(glbRel) : false;
  const collisionUri = asset.collision?.uri ?? null;
  const collisionId = collisionUri ? collisionUri.split('/').pop() : null;
  const hasSidecar = Boolean(collisionId && collisionFiles.has(asset.assetId));
  const sourceEntry = inventoryByAsset.get(asset.assetId) ?? null;
  const sourceSha = sourceExists ? fileSha16(sourceAbs) : null;
  const sourceRevision = asset.source?.sourceRevision ?? null;
  const revisionMatches = Boolean(sourceSha && sourceRevision && sourceRevision.toLowerCase().startsWith(sourceSha.toLowerCase()));
  return {
    assetId: asset.assetId,
    domainId: placement?.domainId ?? null,
    chunkId: placement?.chunkId ?? null,
    kind: asset.kind ?? null,
    owner: asset.owner ?? null,
    registryRevision: asset.revision ?? null,
    sourcePath,
    sourceKind: sourcePath ? (sourcePath.endsWith('.glb') ? 'glb-capture' : 'ts-builder') : null,
    sourceRevision,
    sourceRevisionPrefixMatch: revisionMatches,
    sourceExists,
    sourceSha256_16: sourceSha,
    licenseId: asset.source?.licenseId ?? null,
    glbUri: lod?.uri ?? null,
    glbBytes: glbExists ? statSync(glbRel).size : lod?.byteLength ?? null,
    glbSha256_16: glbExists ? fileSha16(glbRel) : null,
    materialFamily: asset.visual?.materialFamily ?? null,
    collisionUri,
    collisionHasSidecar: hasSidecar,
    collisionSupportRequired: asset.collision?.supportRequired ?? null,
    anchors: Array.isArray(asset.anchors) ? asset.anchors.length : 0,
    dependencies: asset.dependencies ?? [],
    staticExportReachable: Boolean(sourceEntry),
    q1Gap: hasSidecar ? 'collision-ready' : 'missing-collision-sidecar',
  };
});

const assetsByChunk = new Map();
for (const asset of assets) {
  if (!asset.chunkId) continue;
  const rows = assetsByChunk.get(asset.chunkId) ?? [];
  rows.push(asset.assetId);
  assetsByChunk.set(asset.chunkId, rows);
}

const chunks = (registry.chunks ?? []).map((chunk) => {
  const row = sixByChunk.get(chunk.chunkId) ?? null;
  const chunkAssets = assetsByChunk.get(chunk.chunkId) ?? [];
  const missing = chunkAssets.filter((assetId) => !assets.find((a) => a.assetId === assetId)?.collisionHasSidecar);
  const mountStatus = row?.states?.mounted?.status ?? 'unknown';
  return {
    chunkId: chunk.chunkId,
    domainId: chunk.domainId,
    bounds: chunk.bounds ?? null,
    assets: chunkAssets.length,
    instances: chunk.instances?.length ?? 0,
    states: row?.states ?? null,
    realAcceptance: row?.realAcceptance ?? null,
    unresolvedCollisionAssets: row?.states?.mounted?.unresolvedCollisionAssets ?? [],
    collisionMissingAssets: missing,
    q1Status: mountStatus === 'complete' ? 'mount-complete-support-ready' : 'mount-blocked-missing-collision',
  };
});

const domains = [...new Set((registry.chunks ?? []).map((chunk) => chunk.domainId))].sort().map((domainId) => {
  const domainChunks = chunks.filter((chunk) => chunk.domainId === domainId);
  const domainAssets = assets.filter((asset) => asset.domainId === domainId);
  const region = regionLedger.regions?.[domainId] ?? null;
  return {
    domainId,
    chunks: domainChunks.map((chunk) => chunk.chunkId),
    assets: domainAssets.length,
    mountedChunks: domainChunks.filter((chunk) => chunk.states?.mounted?.status === 'complete').length,
    blockedChunks: domainChunks.filter((chunk) => chunk.states?.mounted?.status !== 'complete').length,
    collisionMissingAssets: domainAssets.filter((asset) => !asset.collisionHasSidecar).map((asset) => asset.assetId),
    regionLedger: region
      ? {
          exported: region.exported,
          unresolvedCollision: region.unresolvedCollision,
          withAnchors: region.withAnchors,
          textureWarnings: region.textureWarnings,
        }
      : null,
  };
});

const activityBindings = (activityMap.bindings ?? []).map((binding) => ({
  semanticId: binding.semanticId,
  actionId: binding.actionId,
  port: binding.port,
  radius: binding.radius,
  source: binding.source,
  stateSource: binding.stateSource,
  wiringState: 'prepared-only; live acceptance unverified',
}));

function q1LaneFor(blocker) {
  const text = `${blocker.module} ${blocker.owner} ${blocker.callSite}`.toLowerCase();
  if (/tavern/.test(text)) return 'Q1-02';
  if (/crater|town-b/.test(text)) return 'Q1-03';
  if (/summit|ridge|mirror|glide|a31/.test(text)) return 'Q1-03';
  if (/underground|town-c|palace|vault|shaft|lift|mine/.test(text)) return 'Q1-04';
  if (/sky|flight|weiyang|garden|starport|alien|goal-b/.test(text)) return 'Q1-05';
  return 'Q1-06';
}

const blockedBuilders = (regionLedger.blocked ?? []).map((blocker) => ({
  module: blocker.module,
  export: blocker.export,
  callSite: blocker.callSite,
  owner: blocker.owner,
  condition: blocker.condition,
  class: blocker.class,
  fix: blocker.fix,
  q1Lane: q1LaneFor(blocker),
}));

const report = {
  schemaVersion: 1,
  adapter: 'q1-a02-freeze',
  frozenAt: new Date().toISOString(),
  owner: 'Q1/v4-qoder-legacy',
  provenance: {
    inventory: { path: rel(inventoryPath), sha256_16: fileSha16(inventoryPath), generatedAt: inventory.generatedAt ?? null, baseline: inventory.baseline ?? null, release: inventory.release ?? null, sourceRoot: inventory.sourceRoot ?? null },
    registry: { path: rel(registryPath), sha256_16: jsonSha16(registryPath) },
    sixState: { path: rel(sixStatePath), sha256_16: jsonSha16(sixStatePath), createdAt: sixState.createdAt ?? null },
    activityMap: { path: rel(activityPath), sha256_16: jsonSha16(activityPath), aFixedSHA: activityMap.aFixedSHA ?? null },
    regionLedger: { path: rel(regionLedgerPath), sha256_16: jsonSha16(regionLedgerPath), generatedAt: regionLedger.generatedAt ?? null },
  },
  honesty: [
    'Frozen from AB-owned read-only evidence; this file is a Q1 reconciliation ledger, not a new runtime or authority.',
    'production-reachable 761 = 1 entry module + 760 builder/source modules (static import-graph property).',
    'candidate registry rows are unique assets; placements, GLB files, and modules keep separate denominators.',
    'mount/import never implies traversability, server authority, cross-client state, or hardware performance.',
    'collision-ready means a real sidecar exists; it does not yet prove a legal walkable/return path.',
    'dynamic/state/continuous-visual builders are intentionally not static-exported; they need real mount capture or an activity/state port.',
  ],
  counts: {
    legacyTypeScriptFiles: inventory.totals?.tsFiles ?? null,
    productionReachable: reachable.length,
    productionEntry: inventory.entry ?? null,
    productionBuilderSources: builderSources.length,
    candidateAssets: assets.length,
    chunks: chunks.length,
    domains: domains.length,
    activityBindings: activityBindings.length,
    sourceRevisionMatches: assets.filter((asset) => asset.sourceRevisionPrefixMatch).length,
    glbRevisionMatches: assets.filter((asset) => asset.glbSha256_16 && asset.registryRevision && asset.glbSha256_16 === asset.registryRevision).length,
    collisionSidecars: assets.filter((asset) => asset.collisionHasSidecar).length,
    collisionMissingAssets: assets.filter((asset) => !asset.collisionHasSidecar).length,
    mountedChunks: chunks.filter((chunk) => chunk.states?.mounted?.status === 'complete').length,
    blockedChunks: chunks.filter((chunk) => chunk.states?.mounted?.status !== 'complete').length,
    blockedBuilders: blockedBuilders.length,
  },
  domains,
  chunks,
  assets,
  activities: activityBindings,
  blockedBuilders,
  gaps: {
    collisionMissingAssets: assets.filter((asset) => !asset.collisionHasSidecar).map((asset) => ({ assetId: asset.assetId, domainId: asset.domainId, chunkId: asset.chunkId })),
    dynamicStateMissing: blockedBuilders.filter((blocker) => ['dynamic-visual-controller', 'dynamic-interactive', 'continuous-visual', 'state-variant-visual', 'runtime-certified-route', 'assembled-scene'].includes(blocker.class)),
    activityUnwired: activityBindings.map((binding) => binding.semanticId),
    domainsWithoutFullMount: domains.filter((domain) => domain.blockedChunks > 0).map((domain) => domain.domainId),
  },
};

if (reachable.length !== inventory.totals?.productionReachable) {
  throw new Error(`production reachable mismatch: rows=${reachable.length}, summary=${inventory.totals?.productionReachable}`);
}
if (builderSources.length !== reachable.length - 1) {
  throw new Error('builder-source denominator mismatch');
}
if (assets.length !== Object.keys(registry.sharedAssets).length) {
  throw new Error(`candidate asset mismatch: rows=${assets.length}, registry=${Object.keys(registry.sharedAssets).length}`);
}
if (assets.some((asset) => !asset.sourceExists && !asset.glbSha256_16)) {
  throw new Error(`candidate source did not resolve to a real TS source or GLB: ${assets.filter((asset) => !asset.sourceExists && !asset.glbSha256_16).map((asset) => asset.assetId).join(', ')}`);
}
if (chunks.length !== 12 || domains.length !== 6) {
  throw new Error(`chunk/domain denominator mismatch: chunks=${chunks.length}, domains=${domains.length}`);
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ out: rel(outPath), counts: report.counts }, null, 2));
