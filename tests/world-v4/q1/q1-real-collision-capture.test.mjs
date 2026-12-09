/* Verifies the Q1 real-capture sidecars are traceable, non-fabricated and
   scoped. Structure alone is not proof: source blob SHA, projection key,
   AABB validity and untouched chunk/ledger are all checked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '../../..');
const outDir = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/collision');
const ledgerPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json');

const expected = [
  {
    assetId: 'uw.crater.meteor-crater.floor-worklight.01',
    chunkId: 'meteor-crater',
    key: 'bR30PhysicalSolids',
    sourcePath: 'tools/voxel-tavern/town-blockout/meteor-crater-floor-worklight-chain.ts',
    nodePath: 'Scene/meteor-crater-west-road/meteor-crater-surface/c2-physical-worklights-authority-free',
    minColliders: 18,
  },
  {
    assetId: 'uw.underground.underground-crystal.warrior-forge-dressing.01',
    chunkId: 'underground-crystal',
    key: 'bQ1CaptureColliders',
    sourcePath: 'tools/voxel-tavern/town-blockout/underground-warrior-forge-dressing.ts',
    nodePath: 'Scene/underground-domain-host/u10-local-full-city-review/warrior-city-forge-hall/warrior-forge-batch91-physical-dressing',
    minColliders: 2,
  },
];

const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
const blobSha = rel => execFileSync('git', ['hash-object', rel], { cwd: repoRoot, encoding: 'utf8' }).trim();

test('both real-capture sidecars exist with exact node/path/key provenance', () => {
  for (const e of expected) {
    const p = resolve(outDir, e.assetId + '.collision.json');
    assert.ok(existsSync(p), `${e.assetId}: sidecar missing`);
    const s = readJson(p);
    assert.equal(s.schemaVersion, 1);
    assert.equal(s.assetId, e.assetId);
    assert.equal(s.source, 'q1-real-consumer-capture-only-projection');
    assert.equal(s.projectionContract.requireKey, e.key);
    assert.ok(s.projectionContract.captureKeys.includes(e.key), `${e.assetId}: projection key absent`);
    assert.equal(s.projectionContract.noMeshInference, true);
    assert.equal(s.capturedFrom.nodePath, e.nodePath, `${e.assetId}: node path mismatch`);
    assert.equal(s.capturedFrom.sourcePath, e.sourcePath);
    assert.equal(s.capturedFrom.chunkPath, e.chunkId + '.chunk.json');
    assert.ok(String(s.capturedFrom.chunkCollisionUriBefore).startsWith('unresolved://'));
  }
});

test('sidecar world AABBs are real finite boxes, not placeholders', () => {
  for (const e of expected) {
    const s = readJson(resolve(outDir, e.assetId + '.collision.json'));
    assert.ok(s.colliders.length >= e.minColliders, `${e.assetId}: too few colliders`);
    assert.equal(s.floors.length, 0, `${e.assetId}: unexpected inferred floors`);
    for (const box of s.colliders) {
      assert.equal(box.min.length, 3);
      assert.equal(box.max.length, 3);
      for (let i = 0; i < 3; i++) {
        assert.ok(Number.isFinite(box.min[i]) && Number.isFinite(box.max[i]));
        assert.ok(box.max[i] > box.min[i], `${e.assetId}: degenerate AABB axis ${i}`);
      }
    }
    const m = s.capturedFrom.matrixWorld;
    assert.ok(Array.isArray(m) && m.length === 16, `${e.assetId}: matrixWorld absent`);
    assert.ok(m.every(Number.isFinite));
  }
});

test('sidecar source blob SHA matches the actual builder file (version binding)', () => {
  for (const e of expected) {
    const s = readJson(resolve(outDir, e.assetId + '.collision.json'));
    assert.equal(s.capturedFrom.sourceBlobSha, blobSha(e.sourcePath),
      `${e.assetId}: source changed since capture; stale sidecar`);
  }
});

test('source builders still publish the exact projection keys at mount', () => {
  const crater = readFileSync(resolve(repoRoot, expected[0].sourcePath), 'utf8');
  const forge = readFileSync(resolve(repoRoot, expected[1].sourcePath), 'utf8');
  assert.match(crater, /userData\.bR30PhysicalSolids\s*=\s*solids/);
  assert.match(forge, /userData\.bQ1CaptureColliders\s*=\s*solids\.map/);
});

test('adapter reads projection keys with exactly one matrixWorld transform', () => {
  const adapter = readFileSync(resolve(repoRoot, 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts'), 'utf8');
  assert.match(adapter, /readBoxes\(\['floors',\s*'bQ1CaptureFloors'\]\)/);
  assert.match(adapter, /readBoxes\(\['colliders',\s*'bR30PhysicalSolids',\s*'bQ1CaptureColliders'\]\)/);
  assert.match(adapter, /new Vector3\(x, y, z\)\.applyMatrix4\(node\.matrixWorld\)/);
  assert.equal((adapter.match(/applyMatrix4\(node\.matrixWorld\)/g) ?? []).length, 1,
    'must not transform more than once');
});

test('chunk collision URIs and frozen ledger remain unresolved (no authority mutation)', () => {
  const ledger = readJson(ledgerPath);
  const byId = new Map(ledger.assets.map(a => [a.assetId, a]));
  for (const e of expected) {
    const chunk = readJson(resolve(repoRoot, 'assets-source/world-v4/legacy', e.chunkId + '.chunk.json'));
    const asset = chunk.assets.find(a => a.assetId === e.assetId);
    assert.ok(asset, `${e.assetId}: chunk asset missing`);
    const uri = String(asset.collision.uri);
    const isQ1Sidecar = uri.startsWith('q1/collision/') || uri.startsWith('/vertical-slice/q1/collision/');
    // The frozen ledger keeps the historical unresolved state. The live chunk
    // may already point at the exact Q1-captured sidecar (D's 4.0 candidate
    // does for the crater light chain); it must never claim support it lacks.
    assert.ok(uri.startsWith('unresolved://') || isQ1Sidecar, e.assetId + ': unexpected collision authority');
    if (isQ1Sidecar) assert.equal(asset.collision.supportRequired, false, e.assetId + ': captured sidecar must stay support-free');
    assert.equal(byId.get(e.assetId).collisionHasSidecar, false);
  }
});

test('capture is strictly scoped: only 2 sidecars, other 16 frozen-missing stay empty', () => {
  const sidecars = readdirSync(outDir).filter(f => f.endsWith('.collision.json'));
  assert.equal(sidecars.length, expected.length, 'unexpected extra sidecars emitted');
  const report = readJson(resolve(outDir, 'q1-real-collision-capture-report.json'));
  assert.equal(report.emitted.length, 2);
  assert.equal(report.blocked.length, 0);
  const ledger = readJson(ledgerPath);
  assert.equal(ledger.assets.filter(a => a.collisionHasSidecar === false).length, 18);
});
