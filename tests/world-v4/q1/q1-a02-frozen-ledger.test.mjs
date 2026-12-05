import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const ledger = JSON.parse(readFileSync(join(here, '../../../assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json'), 'utf8'));

test('Q1-01 frozen ledger keeps the real A02 denominators', () => {
  assert.equal(ledger.schemaVersion, 1);
  assert.equal(ledger.adapter, 'q1-a02-freeze');
  assert.equal(ledger.counts.productionReachable, 761);
  assert.equal(ledger.counts.productionBuilderSources, 760);
  assert.equal(ledger.counts.productionReachable, ledger.counts.productionBuilderSources + 1, '761 = 1 entry + 760 builder sources');
  assert.equal(ledger.counts.candidateAssets, 39);
  assert.equal(ledger.counts.chunks, 12);
  assert.equal(ledger.counts.domains, 6);
  assert.equal(ledger.counts.activityBindings, 15);
  assert.equal(ledger.counts.sourceRevisionMatches, 39);
  assert.equal(ledger.counts.glbRevisionMatches, 39);
});

test('Q1-01 six-state sub-ledger matches the documented 21/18 and 5/7 split', () => {
  assert.equal(ledger.counts.collisionSidecars, 21);
  assert.equal(ledger.counts.collisionMissingAssets, 18);
  assert.equal(ledger.counts.mountedChunks, 5);
  assert.equal(ledger.counts.blockedChunks, 7);
  assert.equal(ledger.counts.blockedBuilders, 15);

  const derivedSidecar = ledger.assets.filter((asset) => asset.collisionHasSidecar).length;
  const derivedMounted = ledger.chunks.filter((chunk) => chunk.states?.mounted?.status === 'complete').length;
  assert.equal(derivedSidecar, 21);
  assert.equal(derivedMounted, 5);
});

test('Q1-01 assets are unique, placed, and traceable to real content hashes', () => {
  const ids = new Set();
  for (const asset of ledger.assets) {
    assert.ok(!ids.has(asset.assetId), `duplicate asset ${asset.assetId}`);
    ids.add(asset.assetId);
    assert.ok(asset.domainId, `${asset.assetId} missing domain`);
    assert.ok(asset.chunkId, `${asset.assetId} missing chunk`);
    assert.ok(['ts-builder', 'glb-capture'].includes(asset.sourceKind), `${asset.assetId} missing source kind`);
    assert.equal(asset.sourceRevisionPrefixMatch, true, `${asset.assetId} source hash drifted from recorded revision`);
    assert.match(asset.sourceSha256_16, /^[0-9a-f]{16}$/, `${asset.assetId} source hash`);
    assert.match(asset.glbSha256_16, /^[0-9a-f]{16}$/, `${asset.assetId} glb hash`);
    assert.ok(asset.glbBytes > 0, `${asset.assetId} glb bytes`);
    assert.equal(asset.owner, 'B/legacy-migration');
    assert.ok(['collision-ready', 'missing-collision-sidecar'].includes(asset.q1Gap));
  }
  assert.equal(ids.size, 39);
});

test('Q1-01 chunks and domains cross-reference without denominator drift', () => {
  assert.equal(new Set(ledger.chunks.map((chunk) => chunk.chunkId)).size, 12);
  assert.equal(new Set(ledger.domains.map((domain) => domain.domainId)).size, 6);
  const domainIds = new Set(ledger.domains.map((domain) => domain.domainId));

  for (const chunk of ledger.chunks) {
    assert.ok(domainIds.has(chunk.domainId), `chunk ${chunk.chunkId} has unknown domain`);
    const chunkAssetIds = ledger.assets.filter((asset) => asset.chunkId === chunk.chunkId).map((asset) => asset.assetId);
    assert.equal(chunk.assets, chunkAssetIds.length);
    assert.deepEqual(chunk.collisionMissingAssets, chunkAssetIds.filter((assetId) => !ledger.assets.find((asset) => asset.assetId === assetId).collisionHasSidecar));
    assert.ok(['mount-complete-support-ready', 'mount-blocked-missing-collision'].includes(chunk.q1Status));
  }

  for (const domain of ledger.domains) {
    const domainAssets = ledger.assets.filter((asset) => asset.domainId === domain.domainId).length;
    const domainChunks = ledger.chunks.filter((chunk) => chunk.domainId === domain.domainId).length;
    assert.equal(domain.assets, domainAssets, `${domain.domainId} asset count`);
    assert.equal(domain.chunks.length, domainChunks, `${domain.domainId} chunk count`);
    assert.deepEqual(domain.collisionMissingAssets, ledger.assets.filter((asset) => asset.domainId === domain.domainId && !asset.collisionHasSidecar).map((asset) => asset.assetId));
  }

  assert.equal(ledger.domains.reduce((sum, domain) => sum + domain.assets, 0), 39);
  assert.equal(ledger.domains.reduce((sum, domain) => sum + domain.chunks.length, 0), 12);
});

test('Q1-01 gaps carry only real missing content, not re-derived duplication', () => {
  assert.equal(ledger.gaps.collisionMissingAssets.length, 18);
  assert.deepEqual(
    ledger.gaps.collisionMissingAssets.map((row) => row.assetId),
    ledger.assets.filter((asset) => !asset.collisionHasSidecar).map((asset) => asset.assetId),
  );
  assert.equal(ledger.gaps.activityUnwired.length, 15);
  assert.deepEqual(
    ledger.gaps.domainsWithoutFullMount,
    ledger.domains.filter((domain) => domain.blockedChunks > 0).map((domain) => domain.domainId),
  );
  assert.ok(ledger.activities.every((binding) => binding.wiringState === 'prepared-only; live acceptance unverified'));
  assert.ok(ledger.blockedBuilders.every((blocker) => /^Q1-0[2-6]$/.test(blocker.q1Lane)));
});

test('Q1-01 provenance records frozen hashes for every AB source', () => {
  for (const key of ['inventory', 'registry', 'sixState', 'activityMap', 'regionLedger']) {
    assert.match(ledger.provenance[key].sha256_16, /^[0-9a-f]{16}$/, `${key} provenance hash`);
  }
  assert.equal(ledger.provenance.inventory.path, '.evidence/world-v4/legacy/a02-inventory-2026-12-05.json');
});
