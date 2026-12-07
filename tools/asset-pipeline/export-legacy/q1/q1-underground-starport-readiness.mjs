import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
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
const outPath = resolve(repoRoot, arg('out', 'assets-source/world-v4/legacy/q1/collision/q1-underground-starport-readiness.json'));
const TARGET_DOMAINS = new Set(['underground', 'starport']);
const round = (n) => Math.round(n * 1e6) / 1e6;

// Classification is derived from the REAL authored source of each builder.
// Nothing here emits a collision sidecar; every sidecarEmitted stays false.
// See q1-underground-starport-hook-patch-request.md for AB-facing changes.
const CLASSIFICATION = {
  // ---- starport (2) ----
  'uw.starport.starport.carry-formation.01': {
    collisionKind: 'visual-procession-no-authored-collision',
    readiness: 'decorative-no-authored-collision',
    hookKey: null,
    action: 'AB rules decorative; source states D visual only, A owns town leg, C the return cage, B supplies accepted snapshot. No collider authored here.',
    ruling: 'do not invent collision for the carry actors; route metres come from buildStarportCarryMountainRoute (visual sampling), not a physics surface',
  },
  'uw.starport.starport.flight-site.01': {
    collisionKind: 'external-aircraft-world-model',
    readiness: 'adapter-external-world-model',
    hookKey: 'world.surfaceAt + world.sweep from createStarportReviewWorld',
    action: 'AB consumes createStarportReviewWorld().world (surfaceAt/sweep/recoveryAt) for support; mountStarportFlightSite only draws visual boxes',
    ruling: 'surface truth is terrain grid + sampleNorthRidge350 + plot envelopes; never promote the drawn pad/runway boxes to colliders',
  },
  // ---- underground crystal vault (1) ----
  'uw.underground.underground-crystal.crystal-vault.01': {
    collisionKind: 'decorative-replaces-only-canonical-collision',
    readiness: 'decorative-canonical-authority',
    hookKey: 'canonical underground-crystal-cavern blocks',
    action: 'AB keeps canonical low rock walls/floor/gates/quay/path from underground-crystal-cavern; this module only replaces high decorative u3/vault boxes (goalAVaultReplaces)',
    ruling: 'source comment explicitly says actual collision remains canonical; do not capture this GLB as a collider source',
  },
  // ---- underground dressing (2) ----
  'uw.underground.underground-crystal.palace-dressing.01': {
    collisionKind: 'purely-visual-additive-layer',
    readiness: 'decorative-canonical-authority',
    hookKey: 'Window D existing shell / U-4-U-15 authority',
    action: 'AB keeps canonical scene host physics; source explicitly does not publish a domain, claim colliders, open gates or register interactables',
    ruling: 'world location/depth from U-4/U-15 authority only; no sidecar for additive dressing',
  },
  'uw.underground.underground-crystal.warrior-forge-dressing.01': {
    collisionKind: 'internal-solid-array',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bDressingSolids (new) from warriorForgeDressing.solids',
    action: 'AB exposes warriorForgeDressing.solids (quench trough + repair stand) via userData for world-space capture; hall wall colliders stay the only traversal authority',
    ruling: 'the two authored solids are physical props; capture them, but do not treat decorative trim courses as new traversal colliders',
  },
  // ---- underground mine (7) ----
  'uw.underground.underground-mine.crystal-endcaps.01': {
    collisionKind: 'visual-endcap-no-new-traversal',
    readiness: 'decorative-canonical-authority',
    hookKey: 'canonical crystal cavern route',
    action: 'AB keeps crystal cavern route collision; source states no pickup/ore/new traversal authority',
    ruling: 'endcaps are visual; no sidecar',
  },
  'uw.underground.underground-mine.crystal-side-art.01': {
    collisionKind: 'internal-bounds-array',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bDressingSolids (new) from mount return bounds',
    action: 'AB exposes mountR30CrystalSideArt().bounds dry-stone shoulders/end stop via userData; centre aperture stays an uninterrupted view, not a reward trigger',
    ruling: 'bounding solids are authored real stone shoulders; capture them but keep the route aperture clear',
  },
  'uw.underground.underground-mine.crystal-support.01': {
    collisionKind: 'internal-route-functions-and-solids',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bRouteFloor/solids from crystalRouteFloor + internal solids',
    action: 'AB exposes crystalRouteFloor/crystalRoutePassage and the conservative AABBs for tall non-solid decorations through userData; mouth/return-switch/side-trail constants are the domain contract',
    ruling: 'rotated crystals use conservative actual AABBs; do not emit terrain-only floors that erase the authored solids',
  },
  'uw.underground.underground-mine.crystal-vestibule.01': {
    collisionKind: 'internal-bounds-array',
    readiness: 'adapter-missing-key',
    hookKey: 'userData.bDressingSolids (new) from mount return bounds',
    action: 'AB exposes mountR30CrystalVestibule().bounds posts/lintel via userData; existing switch mesh and authority still own handle/state',
    ruling: 'capture real stone bounds only; handle/state is authority-owned, not visual',
  },
  'uw.underground.underground-mine.first-mine-deep-works.01': {
    collisionKind: 'visual-deep-works-shared-envelope',
    readiness: 'decorative-canonical-authority',
    hookKey: 'canonical mine envelope from src/shared/town-c-first-mine-deep-works',
    action: 'AB keeps canonical mine collision; source states flushed snow tracks have no false ore or collision, shared solid envelope leaves x=-40 approach clear',
    ruling: 'visual layered alcoves/rubble only; no sidecar',
  },
  'uw.underground.underground-mine.interlayer-lift.01': {
    collisionKind: 'dynamic-lift-authority-not-static',
    readiness: 'needs-ab-ruling',
    hookKey: 'r30InterlayerLiftSite + splitR30LiftAperture (shared floor/ceiling aperture)',
    action: 'AB rules lift as dynamic authority: sampleR30InterlayerRide/riderView own endpoints and revision, mount only creates instance visuals; aperture geometry is shared floor/ceiling, not a static collider',
    ruling: 'do not freeze a dynamic lift into a static sidecar; disconnect/reconnect revision reconciliation is a wiring blocker',
  },
  'uw.underground.underground-mine.return-relocation-candidate.01': {
    collisionKind: 'unapproved-candidate-no-live-cut',
    readiness: 'candidate-not-production',
    hookKey: 'r30ReturnRelocationCandidate (productionReady=false)',
    action: 'AB rules candidate only; source states candidate geometry, no live wall cut, required B-certified axis / A-public collision transfer / approved west-wall cut / single lift authority',
    ruling: 'productionReady=false; never capture a proposal as a production collider',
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
    if (/\b(solids|bounds)\s*\.push|Object\.freeze\([^)]*solids|const\s+(solids|bounds)\s*=/ .test(line)) {
      const m = line.match(/\b(solids|bounds)\b/);
      if (m) push(m[1], lineNo, 'solids');
    }
    for (const m of line.matchAll(/function\s+([A-Za-z0-9_]*(?:[Ss]urface|[Rr]oute|[Pp]assage|[Bb]locked|[Ff]loor|[Ss]ample)[A-Za-z0-9_]*)/g)) {
      push(m[1], lineNo, 'function');
    }
    for (const m of line.matchAll(/export\s+(?:function|const)\s+([A-Za-z0-9_]+)/g)) push(m[1], lineNo, 'export');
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

const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
const targets = (ledger.assets || []).filter(
  (a) => TARGET_DOMAINS.has(a.domainId) && a.collisionHasSidecar === false,
);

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
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-underground-starport-readiness.mjs',
  line: 'Q1',
  task: 'Q1-04/05',
  frozenAt: new Date().toISOString(),
  scope: 'underground (10) + starport (2) collision-missing assets that must not be fabricated',
  summary: {
    targets: entries.length,
    expected: 12,
    byStatus,
    sidecarsEmitted: 0,
    unresolvedRemain: entries.length,
  },
  adapterEvidence: {
    captureAdapter: 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts',
    supportDataReads: ['userData.floors', 'userData.colliders', 'userData.anchors'],
    terrainHook: 'terrainAt(east, north) -> { height, walkable, ready }',
    conclusion: 'Of 12 targets, 6 keep canonical authority elsewhere (decorative/external/candidate), 5 need AB to expose internal solids/bounds through userData, 1 (dynamic lift) needs an AB ruling. No sidecar is emitted here.',
  },
  hookPatchRequest: {
    owner: 'AB',
    file: 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts',
    minimalChange: 'In supportData(), also project new opt-in userData.bDressingSolids arrays (warrior-forge, crystal-side-art, crystal-support, crystal-vestibule) into world-space colliders, and expose crystalRouteFloor/crystalRoutePassage via userData.bRouteFloor. Capture-gated by ?bCapture=1. No production behavior change.',
    artifacts: ['assets-source/world-v4/legacy/q1/collision/q1-underground-starport-hook-patch-request.md'],
  },
  assets: entries,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ out: outPath.replace(`${repoRoot}\\`, '').replaceAll('\\', '/'), targets: entries.length, byStatus, sidecarsEmitted: 0 }, null, 2));
