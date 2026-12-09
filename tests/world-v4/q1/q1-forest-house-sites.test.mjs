import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const doc = JSON.parse(read('assets-source/world-v4/legacy/q1/q1-forest-house-sites.json'));

test('forest lot 70:229 relocates onto a real flat lot with the unchanged 5.3 m gate', () => {
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/asset-pipeline/export-legacy/q1/q1-forest-house-sites.mjs'], { cwd: new URL('../../../', import.meta.url) });
  assert.equal(doc.candidateOnly, true);
  assert.equal(doc.mountAllowed, false);
  assert.equal(doc.authority, 'none');
  assert.equal(doc.gate.thresholdMetres, 5.3);
  assert.equal(doc.gate.changed, false);
  // The original lot is still rejected by the real builder under that gate.
  assert.equal(doc.originalRejection.builderRejected, true);
  assert.equal(doc.originalRejection.reason, 'slope');
  assert.ok(doc.originalRejection.measured.range > 5.3);
  // The relocated lot is accepted by the same builder, with a supported 9-edge ring.
  assert.deepEqual(doc.relocation.location, [80, 233]);
  assert.ok(doc.relocation.altitudeSamples.range <= 5.3);
  assert.equal(doc.relocation.altitudeSamples.heights.length, 9);
  assert.ok(doc.relocation.distanceFromOriginal <= 12);
  assert.ok(doc.relocation.portal.east > 80 && Number.isFinite(doc.relocation.portal.ground));
  // Exactly one accepted house appears; every previously accepted house is unchanged.
  assert.equal(doc.districtDelta.addedSites.length, 1);
  assert.equal(doc.districtDelta.addedSites[0].id, 'old-town:70:229');
  assert.equal(doc.districtDelta.fixedBuilt, doc.districtDelta.baselineBuilt + 1);
  assert.equal(doc.districtDelta.fixedRejected, doc.districtDelta.baselineRejected - 1);
  assert.equal(doc.districtDelta.acceptedSitesUnchanged, doc.districtDelta.baselineBuilt);
});

test('the source keeps the slope gate and applies the relocation by default', () => {
  const layout = read('tools/voxel-tavern/town-blockout/district-layout.ts').toString('utf8');
  assert.match(layout, /Math\.max\(\.\.\.heights\) - Math\.min\(\.\.\.heights\) > 5\.3/);
  assert.match(layout, /export const forestSlopeHouseRelocations/);
  assert.match(layout, /extraRelocations\.get\(address\) \?\? relocations\.get\(address\)/);
  assert.match(layout, /\?\? forestSlopeHouseRelocations\.get\(address\)/);
});
