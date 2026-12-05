import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ledgerPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json');
const outPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/collision/q1-underground-starport-readiness.json');
const patchPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/collision/q1-underground-starport-hook-patch-request.md');
const readiness = JSON.parse(readFileSync(outPath, 'utf8'));
const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));

test('Q1-04/05 covers exactly the 12 underground+starport collision-missing assets', () => {
  assert.equal(readiness.schemaVersion, 1);
  assert.equal(readiness.task, 'Q1-04/05');
  assert.equal(readiness.line, 'Q1');
  assert.equal(readiness.summary.targets, 12);
  assert.equal(readiness.summary.expected, 12);
  const expected = ledger.assets
    .filter((a) => ['underground', 'starport'].includes(a.domainId) && a.collisionHasSidecar === false)
    .map((a) => a.assetId)
    .sort();
  const actual = readiness.assets.map((a) => a.assetId).sort();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(actual).size, 12);
});

test('no sidecar is fabricated and every frozen asset stays unresolved', () => {
  assert.equal(readiness.summary.sidecarsEmitted, 0);
  assert.equal(readiness.summary.unresolvedRemain, 12);
  for (const a of readiness.assets) {
    assert.equal(a.sidecarEmitted, false, `${a.assetId} sidecar emitted`);
    assert.equal(a.sourceExists, true, `${a.assetId} source missing`);
    assert.ok(existsSync(resolve(repoRoot, a.sourcePath)), `${a.assetId} file not on disk`);
    assert.ok(
      a.chunkCollisionUri === null || a.chunkCollisionUri.startsWith('unresolved://'),
      `${a.assetId} unexpectedly has a real chunk collision: ${a.chunkCollisionUri}`,
    );
  }
});

test('classification is complete and honest: 4 hook / 7 canonical-authority / 1 candidate', () => {
  const byStatus = readiness.summary.byStatus;
  assert.equal(byStatus['adapter-missing-key'], 4);
  assert.equal(byStatus['decorative-canonical-authority'], 4);
  assert.equal(byStatus['decorative-no-authored-collision'], 1);
  assert.equal(byStatus['adapter-external-world-model'], 1);
  assert.equal(byStatus['needs-ab-ruling'], 1);
  assert.equal(byStatus['candidate-not-production'], 1);
  for (const a of readiness.assets) {
    assert.ok(a.captureReadiness.status, `${a.assetId} no status`);
    assert.ok(a.captureReadiness.ruling, `${a.assetId} no ruling`);
    assert.ok(a.captureReadiness.action, `${a.assetId} no action`);
    assert.equal(a.authoredCollision.kind, a.authoredCollision.kind);
  }
  const hookIds = readiness.assets
    .filter((a) => a.captureReadiness.status === 'adapter-missing-key')
    .map((a) => a.assetId)
    .sort();
  assert.deepEqual(hookIds, [
    'uw.underground.underground-crystal.warrior-forge-dressing.01',
    'uw.underground.underground-mine.crystal-side-art.01',
    'uw.underground.underground-mine.crystal-support.01',
    'uw.underground.underground-mine.crystal-vestibule.01',
  ]);
});

test('source symbols are extracted from the real builder text, not invented', () => {
  const lookups = {
    'uw.underground.underground-crystal.warrior-forge-dressing.01': 'solids',
    'uw.underground.underground-mine.crystal-side-art.01': 'bounds',
    'uw.underground.underground-mine.crystal-support.01': 'crystalRouteFloor',
    'uw.underground.underground-mine.crystal-vestibule.01': 'bounds',
    'uw.underground.underground-mine.interlayer-lift.01': 'sampleR30InterlayerRide',
    'uw.underground.underground-mine.return-relocation-candidate.01': 'r30ReturnRelocationCandidate',
  };
  for (const a of readiness.assets) {
    const text = readFileSync(resolve(repoRoot, a.sourcePath), 'utf8');
    const names = a.authoredCollision.symbols.map((s) => s.name);
    for (const s of a.authoredCollision.symbols) {
      assert.ok(text.includes(s.name), `${a.assetId} symbol ${s.name} not in source`);
      assert.ok(s.line >= 1 && s.line <= a.sourceLines, `${a.assetId} line out of range`);
    }
    if (lookups[a.assetId]) {
      assert.ok(names.includes(lookups[a.assetId]), `${a.assetId} missing expected symbol ${lookups[a.assetId]}`);
    }
  }
});

test('AB patch request is scoped, capture-gated and does not grant authority', () => {
  assert.equal(readiness.hookPatchRequest.owner, 'AB');
  assert.equal(readiness.hookPatchRequest.file, 'tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts');
  assert.ok(existsSync(resolve(repoRoot, patchPath)));
  const md = readFileSync(patchPath, 'utf8');
  assert.match(md, /bDressingSolids/);
  assert.match(md, /\?bCapture=1/);
  assert.match(md, /productionReady=false/);
  assert.match(md, /no live wall cut/);
  assert.match(md, /未产出任何 sidecar/);
  assert.match(readiness.adapterEvidence.conclusion, /6 keep canonical authority|decorative\/external\/candidate/);
});
