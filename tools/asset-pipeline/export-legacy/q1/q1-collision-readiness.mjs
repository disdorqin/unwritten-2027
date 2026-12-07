import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');
const legacy = resolve(repoRoot, 'assets-source/world-v4/legacy');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  if (hit.includes('=')) return hit.slice(hit.indexOf('=') + 1);
  const next = args[args.indexOf(hit) + 1];
  return next && !next.startsWith('--') ? next : fallback;
}

const ledgerPath = resolve(repoRoot, arg('ledger', 'assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json'));
const outPath = resolve(repoRoot, arg('out', 'assets-source/world-v4/legacy/q1/collision/q1-collision-readiness.json'));
const TARGET_DOMAINS = new Set(['crater', 'mountain']);
const round = (n) => Math.round(n * 1e6) / 1e6;

const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
const targets = (ledger.assets || []).filter(
  (a) => TARGET_DOMAINS.has(a.domainId) && a.collisionHasSidecar === false,
);

const CLASSIFICATION = {
  'uw.crater.meteor-crater.floor-worklight.01': {
    collisionKind: 'userData-physical-solids',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bR30PhysicalSolids',
    action: 'extend supportData to project userData.bR30PhysicalSolids into world-space colliders',
    ruling: 'physical lamp posts/shafts must block; do not emit terrain-only floors over them',
  },
  'uw.crater.meteor-crater.interior-dressing.01': {
    collisionKind: 'decorative-no-authored-collision',
    readiness: 'needs-ab-ruling',
    hookKey: null,
    action: 'AB rules whether these repeated props need collision; builder exposes no floors/colliders/blocked()',
    ruling: 'do not invent collision for dressing; if none is required, close as decorative',
  },
  'uw.mountain.front-ridge.ridge-proxy.01': {
    collisionKind: 'visual-shell-terrain-truth',
    readiness: 'adapter-terrainAt-ready',
    hookKey: 'terrainAt',
    action: 'sample canonical terrainAt inside the AABB; never use the proxy shell mesh as collision',
    ruling: 'source comment states the shell is not the terrain truth; collisions come from grid.heightAt',
  },
  'uw.mountain.main-summit.cloud-terrace-art.01': {
    collisionKind: 'blocked-fn-and-anchor',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bCollisionSolids + anchors',
    action: 'expose ring/furnishing solids and cloudStoneRingAnchor via userData for capture',
    ruling: 'builder returns blocked()/inspect() but no userData boxes; capture cannot see it yet',
  },
  'uw.mountain.main-summit.wing-rack.01': {
    collisionKind: 'internal-physical-solids',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bCollisionSolids',
    action: 'expose frameColliders + wing collider via userData so supportData can world-transform them',
    ruling: 'frameColliders stay internal to the builder; no userData key exists to capture',
  },
  'uw.mountain.north-ridge.middle-station.01': {
    collisionKind: 'internal-physical-solids-and-surface',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bCollisionSolids + middleStationSurfaceAt',
    action: 'expose station solids and the authored surfaceAt function for canonical floors',
    ruling: 'solids and surfaceAt are internal; supportData sees neither',
  },
};

function scanSource(sourcePath) {
  const absolute = resolve(repoRoot, sourcePath);
  if (!existsSync(absolute)) return { exists: false, lines: 0, symbols: [], imports: [] };
  const text = readFileSync(absolute, 'utf8');
  const imports = [...text.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)].map((m) => m[1]);
  const lines = text.split(/\r?\n/);
  const symbols = [];
  const seen = new Set();
  const push = (name, line, category) => {
    const key = `${category}:${name}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    symbols.push({ name, line, category });
  };
  lines.forEach((line, index) => {
    const lineNo = index + 1;
    for (const m of line.matchAll(/userData\.([A-Za-z0-9_]+)/g)) push(m[1], lineNo, 'userData');
    if (/\b(solids|frameColliders)\s*\.=\s*|bR30PhysicalSolids|frameColliders\.push|solids\.push/.test(line)) {
      const m = line.match(/\b(solids|frameColliders|bR30PhysicalSolids)\b/);
      if (m) push(m[1], lineNo, 'solids');
    }
    for (const m of line.matchAll(/function\s+([A-Za-z0-9_]*(?:[Bb]locked|[Ss]urfaceAt|[Ss]tand|[Rr]each|[Ff]oot)[A-Za-z0-9_]*)/g)) {
      push(m[1], lineNo, 'function');
    }
    for (const m of line.matchAll(/export\s+const\s+([A-Z_][A-Z0-9_]*)\s*=/g)) push(m[1], lineNo, 'const');
    for (const m of line.matchAll(/const\s+([A-Za-z0-9_]*(?:[Aa]nchor|[Ss]urface|[Ss]olids|[Cc]ollider)[A-Za-z0-9_]*)\s*=/g)) push(m[1], lineNo, 'const');
  });
  return { exists: true, lines: lines.length, symbols, imports };
}

function resolveLocalImport(fromSourcePath, specifier) {
  const base = resolve(dirname(resolve(repoRoot, fromSourcePath)), specifier);
  const candidates = [base, `${base}.ts`, base.replace(/\.js$/, '.ts'), `${base}.tsx`];
  return candidates.find((p) => existsSync(p) && p.endsWith('.ts'));
}

function dependencyEvidence(sourcePath, imports) {
  const out = [];
  for (const specifier of imports.slice(0, 8)) {
    const absolute = resolveLocalImport(sourcePath, specifier);
    if (!absolute) continue;
    const relative = absolute.replace(`${repoRoot}\\`, '').replaceAll('\\', '/');
    const scan = scanSource(relative);
    if (!scan.symbols.length) continue;
    out.push({ sourcePath: relative, symbols: scan.symbols });
  }
  return out;
}

function loadChunk(chunkId) {
  const path = resolve(legacy, `${chunkId}.chunk.json`);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}

const entries = targets.map((asset) => {
  const chunk = loadChunk(asset.chunkId);
  const manifestAsset = chunk?.assets?.find((a) => a.assetId === asset.assetId);
  const instance = chunk?.instances?.find((i) => i.assetId === asset.assetId);
  const bounds = manifestAsset?.visual?.bounds ?? null;
  const position = instance?.transform?.position ?? null;
  const rotation = instance?.transform?.rotation ?? null;
  const identityRotation = !rotation || (rotation[0] === 0 && rotation[1] === 0 && rotation[2] === 0 && rotation[3] === 1);
  const worldAabb = bounds && position
    ? {
        min: [round(position[0] + bounds.min[0]), round(position[1] + bounds.min[1]), round(position[2] + bounds.min[2])],
        max: [round(position[0] + bounds.max[0]), round(position[1] + bounds.max[1]), round(position[2] + bounds.max[2])],
      }
    : null;
  const scan = scanSource(asset.sourcePath);
  const mapping = CLASSIFICATION[asset.assetId];
  if (!mapping) throw new Error(`missing classification for ${asset.assetId}`);
  return {
    assetId: asset.assetId,
    domainId: asset.domainId,
    chunkId: asset.chunkId,
    kind: asset.kind,
    sourcePath: asset.sourcePath,
    sourceExists: scan.exists,
    sourceLines: scan.lines,
    glbUri: asset.glbUri,
    glbSha256_16: asset.glbSha256_16,
    registryRevision: asset.registryRevision,
    collisionUri: asset.collisionUri,
    chunkCollisionUri: manifestAsset?.collision?.uri ?? null,
    instancePositionENH: position,
    identityRotation,
    visualLocalBounds: bounds,
    worldAabbENH: worldAabb,
    authoredCollision: {
      kind: mapping.collisionKind,
      symbols: scan.symbols,
      dependencies: dependencyEvidence(asset.sourcePath, scan.imports),
    },
    captureReadiness: {
      status: mapping.readiness,
      hookKey: mapping.hookKey,
      action: mapping.action,
      ruling: mapping.ruling,
    },
    sidecarEmitted: false,
  };
});

const byStatus = {};
for (const entry of entries) {
  byStatus[entry.captureReadiness.status] = (byStatus[entry.captureReadiness.status] || 0) + 1;
}

const output = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-collision-readiness.mjs',
  line: 'Q1',
  task: 'Q1-03',
  frozenAt: new Date().toISOString(),
  scope: 'crater + mountain collision-missing assets that must not be fabricated',
  summary: {
    targets: entries.length,
    expected: 6,
    byStatus,
    sidecarsEmitted: 0,
    unresolvedRemain: entries.length,
  },
  adapterEvidence: {
    captureAdapter: 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts',
    supportDataReads: ['userData.floors', 'userData.colliders', 'userData.anchors'],
    terrainHook: 'terrainAt(east, north) -> { height, walkable, ready }',
    defaultChunksInCaptureTool: ['town-core.chunk.json', 'town-street.chunk.json', 'town-landmark.chunk.json'],
    conclusion: 'Current supportData only projects userData.floors/colliders/anchors; the six targets author collision in internal closures or terrain, so no sidecar can be captured without a hook patch.',
  },
  hookPatchRequest: {
    owner: 'AB',
    file: 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts',
    minimalChange: 'In supportData(), also project userData.bR30PhysicalSolids and userData.bCollisionSolids into floors/colliders world boxes; expose userData.anchors for cloudStoneRingAnchor-style anchors. No production behavior change; capture-gated by ?bCapture=1.',
    artifacts: ['assets-source/world-v4/legacy/q1/collision/q1-hook-patch-request.md'],
  },
  assets: entries,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ out: outPath.replace(`${repoRoot}\\`, '').replaceAll('\\', '/'), targets: entries.length, byStatus, sidecarsEmitted: 0 }, null, 2));
