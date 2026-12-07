#!/usr/bin/env node
/**
 * Build the A02 source-to-candidate reconciliation from the static legacy
 * inventory, compiled registry, six-state snapshot, and activity port map.
 * This is an evidence generator only: it never rewrites game assets or runtime
 * registries. Every `live` field remains UNVERIFIED unless the source ledger
 * already contains a stronger, independently recorded state.
 *
 * Usage:
 *   node tools/asset-pipeline/inventory/b-a02-reconcile.mjs \
 *     --inventory .evidence/world-v4/legacy/a02-inventory-2026-12-05.json \
 *     --out .evidence/world-v4/legacy/a02-reconciliation-2026-12-05.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';

const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const root = resolve(process.cwd());
const inventoryPath = resolve(root, arg('--inventory', '.evidence/world-v4/legacy/inventory.json'));
const outPath = resolve(root, arg('--out', '.evidence/world-v4/legacy/a02-reconciliation.json'));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const rel = (path) => relative(root, path).split(sep).join('/');
const inventory = readJson(inventoryPath);
const registry = readJson(resolve(root, 'assets-source/world-v4/legacy/legacy-world.registry.json'));
const sixState = readJson(resolve(root, 'assets-source/world-v4/legacy/runtime/legacy-world-six-state.json'));
const activityMap = readJson(resolve(root, 'assets-source/world-v4/legacy/runtime/b-activity-port-map.json'));

const tsByPath = new Map(inventory.entries.map((entry) => [entry.assetId, entry]));
const glbByPath = new Map(inventory.glbAssets.map((entry) => [entry.path, entry]));
const chunkByAsset = new Map();
for (const chunk of registry.chunks) {
  for (const instance of chunk.instances ?? []) {
    const placements = chunkByAsset.get(instance.assetId) ?? [];
    placements.push({
      instanceId: instance.instanceId,
      chunkId: instance.chunkId,
      domainId: instance.domainId,
      transform: instance.transform,
      sixState: sixState.chunks.find((row) => row.chunkId === instance.chunkId) ?? null,
    });
    chunkByAsset.set(instance.assetId, placements);
  }
}

const productionSources = inventory.entries
  .filter((entry) => entry.status === 'production-import-reachable')
  .map((entry) => ({
    path: entry.assetId,
    role: entry.assetId === inventory.entry ? 'production-entry' : 'production-reachable-builder-source',
    sourceRevision: entry.sourceRevision,
    kind: entry.kind,
    renderMount: entry.renderMount,
    collision: entry.collision,
    entryReturn: entry.entryReturn,
    authority: entry.authority,
    live: entry.live,
  }));

const candidates = Object.values(registry.sharedAssets).map((asset) => {
  const source = tsByPath.get(asset.source?.path) ?? null;
  return {
    assetId: asset.assetId,
    owner: asset.owner,
    revision: asset.revision,
    source: asset.source,
    sourceInventory: source ? {
      status: source.status,
      sourceRevision: source.sourceRevision,
      kind: source.kind,
      renderMount: source.renderMount,
      collision: source.collision,
      entryReturn: source.entryReturn,
      authority: source.authority,
      live: source.live,
    } : null,
    sourceArtifact: !source && asset.source?.path ? glbByPath.get(asset.source.path) ?? null : null,
    domainIds: [...new Set((chunkByAsset.get(asset.assetId) ?? []).map((placement) => placement.domainId))],
    placements: chunkByAsset.get(asset.assetId) ?? [],
    visual: asset.visual,
    collision: asset.collision,
    dependencies: asset.dependencies ?? [],
    acceptance: 'registry-import/mount evidence is separate from traversability, authority, and public live acceptance',
  };
});

const report = {
  schemaVersion: 1,
  generatedFrom: {
    inventory: rel(inventoryPath),
    registry: 'assets-source/world-v4/legacy/legacy-world.registry.json',
    sixState: 'assets-source/world-v4/legacy/runtime/legacy-world-six-state.json',
    activityMap: 'assets-source/world-v4/legacy/runtime/b-activity-port-map.json',
  },
  counts: {
    legacyTypeScriptFiles: inventory.totals.tsFiles,
    productionReachableTypeScriptModules: productionSources.length,
    productionEntryModule: inventory.entry,
    productionReachableBuilderSources: productionSources.filter((entry) => entry.role === 'production-reachable-builder-source').length,
    nonProductionReachableTypeScriptModules: inventory.entries.length - productionSources.length,
    glbGltfFiles: inventory.totals.glbGlftAssets,
    candidateRegistryAssets: candidates.length,
    candidatePlacements: candidates.reduce((sum, asset) => sum + asset.placements.length, 0),
    candidateChunks: registry.chunks.length,
    candidateDomains: [...new Set(registry.chunks.map((chunk) => chunk.domainId))],
    activityBindings: activityMap.bindings.length,
  },
  scopeNote: 'Production-reachable is a static TypeScript import-graph property, not a count of unique historical models or proof that every module mounts. The historical 760 denominator excludes the single root entry module: 761 reachable modules = 1 entry + 760 builder/source modules. Candidate registry rows are unique assets; placements, GLB files, and modules have separate denominators.',
  acceptanceNote: 'Mounted/loaded status never implies walkable support, a legal return path, server authority acceptance, cross-client state, or hardware performance. Preserve blocked and unverified rows as such.',
  productionSources,
  candidateAssets: candidates,
  chunks: sixState.chunks.map((row) => ({
    chunkId: row.chunkId,
    domainId: row.domainId,
    assets: row.assets,
    instances: row.instances,
    export: row.states.exported,
    import: row.states.imported,
    mount: row.states.mounted,
    traversal: row.states.traversal,
    authority: row.states.authority,
    realAcceptance: row.realAcceptance,
  })),
  glbGltfAssets: inventory.glbAssets,
  activities: activityMap.bindings.map((binding) => ({ ...binding, wiringState: 'prepared-only; live acceptance unverified' })),
};

if (productionSources.length !== inventory.totals.productionReachable) {
  throw new Error(`production source count mismatch: rows=${productionSources.length}, summary=${inventory.totals.productionReachable}`);
}
if (!productionSources.some((entry) => entry.path === inventory.entry) || report.counts.productionReachableBuilderSources !== productionSources.length - 1) {
  throw new Error('production entry / builder-source denominator mismatch');
}
if (candidates.length !== Object.keys(registry.sharedAssets).length) {
  throw new Error(`candidate asset count mismatch: rows=${candidates.length}`);
}
if (candidates.some((asset) => !asset.sourceInventory && !asset.sourceArtifact)) {
  throw new Error(`candidate source path did not resolve to an inventoried TS source or GLB: ${candidates.filter((asset) => !asset.sourceInventory && !asset.sourceArtifact).map((asset) => asset.assetId).join(', ')}`);
}
if (candidates.some((asset) => asset.placements.some((placement) => !placement.instanceId || !placement.chunkId || !placement.domainId))) {
  throw new Error('candidate placement is missing a unique instance, chunk, or domain scope');
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ out: rel(outPath), counts: report.counts }, null, 2));
