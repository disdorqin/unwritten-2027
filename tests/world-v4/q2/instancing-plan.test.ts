import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildInstancingPlan, formatInstancingReport, materialSignature, spatialCell, type ChunkDescriptorInput } from '../../../src/client/engine/rendering/q2/instancing-plan';

const fixture = (name: string): ChunkDescriptorInput =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}.chunk.json`, import.meta.url), 'utf8')) as ChunkDescriptorInput;

test('Q2-03 repeated-static clusters by asset/material/spatial cell; fixed-static merges; dynamic stays passthrough', () => {
  const chunks = [fixture('repeated-forest'), fixture('static-floor'), fixture('dynamic-door')];
  const plan = buildInstancingPlan(chunks, { cellSize: 64, preserveBoundary: true });
  assert.equal(plan.source.instances, 5);
  assert.equal(plan.clusters.length, 1);
  assert.equal(plan.clusters[0]?.count, 3);
  assert.match(plan.clusters[0]!.materialSignature, /foliage-bark\|pass=default\|alpha=opaque\|uv2=0\|shadow=1/);
  assert.equal(plan.merge.batches.length, 0);
  assert.equal(plan.merge.skipped[0]?.reason, 'single-member');
  assert.ok(plan.passthrough.some((entry) => entry.reason === 'kind:dynamic-interactive'));
  assert.ok(plan.drawsAfterEstimate <= plan.drawsBefore);
  assert.deepEqual(buildInstancingPlan(chunks, { cellSize: 64 }), plan);
});

test('Q2-03 material signature partitions pass/alpha/UV2/shadow and rejects transparent or skinned geometry', () => {
  const base = { assetId: 'a', kind: 'fixed-static', visual: { materialFamily: 'wood', pass: 'depth', alphaTest: 0.5, lightMapUv2: true, castShadow: false } };
  assert.equal(materialSignature(base), 'wood|pass=depth|alpha=test:0.5|uv2=1|shadow=0');
  const chunk: ChunkDescriptorInput = {
    chunkId: 'c', domainId: 'd',
    bounds: { min: [0, 0, 0], max: [100, 20, 100] },
    assets: [
      { assetId: 'glass', kind: 'repeated-static', visual: { materialFamily: 'glass', transparent: true } },
      { assetId: 'skin', kind: 'fixed-static', visual: { materialFamily: 'cloth', skinned: true } },
    ],
    instances: [
      { instanceId: 'i-glass', assetId: 'glass', transform: { position: [20, 0, 20] } },
      { instanceId: 'i-skin', assetId: 'skin', transform: { position: [40, 0, 40] } },
    ],
  };
  const plan = buildInstancingPlan([chunk]);
  assert.deepEqual(plan.passthrough.map((entry) => entry.reason).sort(), ['skinned', 'transparent']);
  assert.equal(plan.clusters.length, 0);
});

test('Q2-03 boundary and malformed instances never enter a batch', () => {
  const chunk: ChunkDescriptorInput = {
    chunkId: 'c', domainId: 'd',
    bounds: { min: [0, 0, 0], max: [100, 20, 100] },
    assets: [{ assetId: 'tree', kind: 'repeated-static', visual: { materialFamily: 'foliage' } }],
    instances: [
      { instanceId: 'edge', assetId: 'tree', transform: { position: [2, 0, 50] } },
      { instanceId: 'broken', assetId: 'tree', transform: { position: [Number.NaN, 0, 50] } },
      { instanceId: 'ghost', assetId: 'missing' },
    ],
  };
  const plan = buildInstancingPlan([chunk]);
  assert.deepEqual(plan.boundaryPreserved, ['edge']);
  assert.deepEqual(plan.passthrough.map((entry) => entry.reason).sort(), ['boundary', 'missing-asset-definition', 'missing-or-invalid-transform']);
  assert.equal(spatialCell([64, 0, -32], 32), '2:0:-1');
  assert.equal(spatialCell(undefined, 32), null);
});

test('Q2-03 real legacy chunk descriptors produce a structural report without GLB/GPU claims', () => {
  const path = new URL('../../../assets-source/world-v4/legacy/town-core.chunk.json', import.meta.url);
  const chunk = JSON.parse(readFileSync(path, 'utf8')) as ChunkDescriptorInput;
  const plan = buildInstancingPlan([chunk]);
  assert.ok(plan.source.instances > 0);
  assert.equal(plan.drawsBefore, plan.source.instances);
  const report = formatInstancingReport(plan, ['assets-source/world-v4/legacy/town-core.chunk.json']);
  assert.match(report, /ESTIMATE ONLY/);
  assert.match(report, /Q2-03 instancing \/ merge structural plan/);
});
