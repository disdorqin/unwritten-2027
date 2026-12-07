import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const legacy = resolve(repoRoot, 'assets-source/world-v4/legacy');
const path = resolve(legacy, 'q1/collision/q1-collision-readiness.json');
const packet = JSON.parse(readFileSync(path, 'utf8'));
const ledger = JSON.parse(readFileSync(resolve(legacy, 'q1/q1-a02-frozen-ledger.json'), 'utf8'));

const targets = packet.assets;
const byId = new Map(targets.map((a) => [a.assetId, a]));
const ledgerMissing = ledger.assets
  .filter((a) => ['crater', 'mountain'].includes(a.domainId) && a.collisionHasSidecar === false)
  .map((a) => a.assetId)
  .sort();

test('readiness packet covers exactly the 6 crater/mountain collision-missing assets', () => {
  assert.equal(packet.task, 'Q1-03');
  assert.equal(targets.length, 6);
  assert.equal(packet.summary.expected, 6);
  assert.equal(packet.summary.sidecarsEmitted, 0);
  assert.equal(packet.summary.unresolvedRemain, 6);
  assert.deepEqual(targets.map((a) => a.assetId).sort(), ledgerMissing);
  const statuses = Object.values(packet.summary.byStatus).reduce((a, b) => a + b, 0);
  assert.equal(statuses, 6);
});

test('no sidecar was fabricated and every chunk manifest is still unresolved', () => {
  for (const entry of targets) {
    assert.equal(entry.sidecarEmitted, false, entry.assetId);
    assert.match(entry.chunkCollisionUri ?? '', /^unresolved:\/\//, entry.assetId);
    const record = ledger.assets.find((a) => a.assetId === entry.assetId);
    assert.equal(record.collisionHasSidecar, false, entry.assetId);
    assert.equal(existsSync(resolve(legacy, entry.glbUri)), true, entry.glbUri);
    assert.equal(existsSync(resolve(repoRoot, entry.sourcePath)), true, entry.sourcePath);
  }
});

test('each target pins a finite world AABB and identity instance transform', () => {
  for (const entry of targets) {
    assert.equal(entry.instancePositionENH.length, 3, entry.assetId);
    assert.equal(entry.identityRotation, true, entry.assetId);
    const box = entry.worldAabbENH;
    assert.ok(box, entry.assetId);
    for (let i = 0; i < 3; i += 1) {
      assert.ok(Number.isFinite(box.min[i]) && Number.isFinite(box.max[i]), `${entry.assetId}[${i}]`);
      assert.ok(box.min[i] < box.max[i], `${entry.assetId}[${i}]`);
    }
  }
});

test('collision evidence matches the authored source, not the visual mesh', () => {
  const worklight = byId.get('uw.crater.meteor-crater.floor-worklight.01');
  assert.equal(worklight.authoredCollision.kind, 'userData-physical-solids');
  assert.ok(worklight.authoredCollision.symbols.some((s) => s.name === 'bR30PhysicalSolids'));
  assert.equal(worklight.captureReadiness.hookKey, 'userData.bR30PhysicalSolids');

  const wing = byId.get('uw.mountain.main-summit.wing-rack.01');
  assert.equal(wing.authoredCollision.kind, 'internal-physical-solids');
  assert.ok(wing.authoredCollision.symbols.some((s) => s.name === 'frameColliders'));

  const station = byId.get('uw.mountain.north-ridge.middle-station.01');
  assert.equal(station.authoredCollision.kind, 'internal-physical-solids-and-surface');
  assert.ok(station.authoredCollision.symbols.some((s) => s.name === 'middleStationSurfaceAt'));
  assert.ok(station.authoredCollision.symbols.some((s) => s.name === 'solids'));

  const terrace = byId.get('uw.mountain.main-summit.cloud-terrace-art.01');
  const ringDep = terrace.authoredCollision.dependencies.find((d) => d.sourcePath.endsWith('main-summit-cloud-terrace-ring.ts'));
  assert.ok(ringDep);
  assert.ok(ringDep.symbols.some((s) => s.name === 'cloudStoneRingAnchor'));
});

test('terrain shell and decorative dressing are classified honestly', () => {
  const ridge = byId.get('uw.mountain.front-ridge.ridge-proxy.01');
  assert.equal(ridge.authoredCollision.kind, 'visual-shell-terrain-truth');
  assert.equal(ridge.captureReadiness.status, 'adapter-terrainAt-ready');
  assert.match(ridge.captureReadiness.ruling, /terrain|heightAt|壳/i);

  const dressing = byId.get('uw.crater.meteor-crater.interior-dressing.01');
  assert.equal(dressing.authoredCollision.kind, 'decorative-no-authored-collision');
  assert.equal(dressing.authoredCollision.symbols.length, 0);
  assert.equal(dressing.captureReadiness.status, 'needs-ab-ruling');
});

test('adapter evidence and the AB hook request are recorded', () => {
  assert.ok(packet.adapterEvidence.supportDataReads.includes('userData.floors'));
  assert.ok(packet.adapterEvidence.supportDataReads.includes('userData.colliders'));
  assert.equal(packet.adapterEvidence.supportDataReads.includes('userData.bR30PhysicalSolids'), false);
  assert.ok(packet.adapterEvidence.defaultChunksInCaptureTool.length >= 3);
  assert.equal(packet.hookPatchRequest.owner, 'AB');
  for (const artifact of packet.hookPatchRequest.artifacts) {
    assert.equal(existsSync(resolve(repoRoot, artifact)), true, artifact);
  }
});
