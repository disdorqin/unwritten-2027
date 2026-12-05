/* Q1 real collision capture from the live 3.x viewer (capture-only, read-only).
   Sources are NEVER invented. Each binding must match an exact scene node path,
   carry an explicit capture-only userData projection key, and yield non-empty
   real AABBs. Outputs stay in q1/collision/ as AB-promotion candidates. */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3191';
const OUT = resolve('assets-source/world-v4/legacy/q1/collision');
const FROZEN = resolve('assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json');

// Exact, reviewed bindings: assetId -> real mounted node + explicit proof key.
// No name-substring transfer, no cross-asset inference.
const BINDINGS = [
  {
    assetId: 'uw.crater.meteor-crater.floor-worklight.01',
    chunkId: 'meteor-crater',
    nodeName: 'c2-physical-worklights-authority-free',
    nodePath: 'Scene/meteor-crater-west-road/meteor-crater-surface/c2-physical-worklights-authority-free',
    requireKey: 'bR30PhysicalSolids',
    minColliders: 6,
    sourcePath: 'tools/voxel-tavern/town-blockout/meteor-crater-floor-worklight-chain.ts',
    note: '18 group-local physical envelopes on the mounted C2 worklight authority-free group, transformed once by its real matrixWorld into world AABBs. No terrain/walk inference.',
  },
  {
    assetId: 'uw.underground.underground-crystal.warrior-forge-dressing.01',
    chunkId: 'underground-crystal',
    nodeName: 'warrior-forge-batch91-physical-dressing',
    nodePath: 'Scene/underground-domain-host/u10-local-full-city-review/warrior-city-forge-hall/warrior-forge-batch91-physical-dressing',
    requireKey: 'bQ1CaptureColliders',
    minColliders: 2,
    sourcePath: 'tools/voxel-tavern/town-blockout/underground-warrior-forge-dressing.ts',
    note: 'Real authored quench-trough and booster-rack solid envelopes, projected group-local at mount, transformed once by the real matrixWorld. Existing forge hall wall colliders remain the collision authority.',
  },
];

const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');

function blobSha(path) {
  try { return execFileSync('git', ['hash-object', path], { encoding: 'utf8' }).trim(); }
  catch { return 'unavailable'; }
}
function sha16(obj) {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
let groups = [];
let matrices = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  await page.waitForTimeout(1200);
  const captured = await page.evaluate(() => {
    const api = globalThis.__bLegacyCapture;
    const all = api.supportData({ limit: 6000 });
    const matrices = {};
    for (const g of all) matrices[g.path] = api.matrix(g.uuid);
    return { all, matrices };
  });
  groups = captured.all;
  matrices = captured.matrices;
  if (pageErrors.length) throw new Error('viewer page errors: ' + pageErrors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

const frozen = JSON.parse(readFileSync(FROZEN, 'utf8'));
const frozenById = new Map(frozen.assets.map(a => [a.assetId, a]));
const emitted = [];
const blocked = [];
mkdirSync(OUT, { recursive: true });

for (const binding of BINDINGS) {
  const group = groups.find(g => g.path === binding.nodePath);
  if (!group) {
    blocked.push({ assetId: binding.assetId, reason: 'exact node path absent from live capture scene' });
    continue;
  }
  if (!group.captureKeys.includes(binding.requireKey)) {
    blocked.push({ assetId: binding.assetId, reason: `required projection key ${binding.requireKey} absent`, got: group.captureKeys });
    continue;
  }
  if (group.colliders.length < binding.minColliders || group.floors.length) {
    blocked.push({ assetId: binding.assetId, reason: 'projection yielded no/insufficient real colliders or unexpected floors',
      colliders: group.colliders.length, floors: group.floors.length });
    continue;
  }
  const chunkPath = resolve('assets-source/world-v4/legacy', binding.chunkId + '.chunk.json');
  const chunk = JSON.parse(readFileSync(chunkPath, 'utf8'));
  const asset = chunk.assets.find(a => a.assetId === binding.assetId);
  if (!asset || !String(asset.collision?.uri).startsWith('unresolved://')) {
    blocked.push({ assetId: binding.assetId, reason: 'chunk asset missing or not unresolved://' });
    continue;
  }
  const frozenAsset = frozenById.get(binding.assetId);
  if (!frozenAsset || frozenAsset.collisionHasSidecar !== false) {
    blocked.push({ assetId: binding.assetId, reason: 'frozen ledger does not mark this asset sidecar-missing' });
    continue;
  }
  const sidecar = {
    schemaVersion: 1,
    assetId: binding.assetId,
    source: 'q1-real-consumer-capture-only-projection',
    note: binding.note,
    projectionContract: {
      space: 'group-local source AABB -> single matrixWorld transform -> world AABB',
      requireKey: binding.requireKey,
      captureKeys: group.captureKeys,
      noMeshInference: true,
    },
    capturedFrom: {
      url: url.href,
      nodeName: binding.nodeName,
      nodePath: group.path,
      nodeUuid: group.uuid,
      matrixWorld: matrices[group.path] ?? null,
      sourcePath: binding.sourcePath,
      sourceBlobSha: blobSha(binding.sourcePath),
      chunkPath: binding.chunkId + '.chunk.json',
      chunkCollisionUriBefore: asset.collision.uri,
    },
    floors: group.floors,
    colliders: group.colliders,
  };
  const outPath = resolve(OUT, `${binding.assetId}.collision.json`);
  writeFileSync(outPath, JSON.stringify(sidecar, null, 2));
  emitted.push({ assetId: binding.assetId, chunkId: binding.chunkId,
    floors: group.floors.length, colliders: group.colliders.length,
    captureKeys: group.captureKeys, sha16: sha16(sidecar),
    outPath: 'assets-source/world-v4/legacy/q1/collision/' + `${binding.assetId}.collision.json` });
}

const report = {
  schemaVersion: 1,
  adapter: 'q1-real-collision-capture',
  generatedAt: new Date().toISOString(),
  sourceUrl: url.href,
  liveSupportGroupCount: groups.length,
  emitted, blocked,
  honestyNote: 'Only exact, reviewed node bindings with an explicit capture-only projection key and real non-empty AABBs are emitted. Unmatched sources (other 16 frozen-missing assets) remain unresolved and are NOT represented here. Outputs are AB-promotion candidates; no chunk/registry/authority was modified.',
};
writeFileSync(resolve(OUT, 'q1-real-collision-capture-report.json'), JSON.stringify(report, null, 2));
console.log('Q1_REAL_CAPTURE ' + JSON.stringify({ emitted: emitted.length, blocked: blocked.length,
  liveGroups: groups.length }));
if (blocked.length) console.log('BLOCKED', JSON.stringify(blocked));
