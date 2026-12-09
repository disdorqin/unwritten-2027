import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const doc = JSON.parse(read('assets-source/world-v4/legacy/q1/crater/q1-crater-rail-grade.json'));
const crater = JSON.parse(read('assets-source/world-v4/legacy/q1/crater/q1-crater-package.json'));

test('the measured rail design matches the original 46-violation survey without lowering 0.12', () => {
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/asset-pipeline/export-legacy/q1/q1-crater-rail-grade.mjs'], { cwd: new URL('../../../', import.meta.url) });
  assert.equal(doc.candidateOnly, true);
  assert.equal(doc.mountAllowed, false);
  assert.equal(doc.limit, 0.12);
  assert.equal(doc.existing.violations, 46);
  assert.equal(doc.existing.defectSummary, crater.railway.verticalSurvey.violations.length);
  assert.equal(doc.existing.serviceGeometryReady, false);
  assert.equal(crater.railway.serviceGeometryReady, false);
  assert.equal(crater.railway.verticalSurvey.limit, 0.12);
  assert.equal(doc.sampleCount, 600);
  assert.equal(doc.runs.length, 3);
  assert.deepEqual(doc.runs.map((r) => [r.fromIndex, r.toIndex]), [[1, 13], [15, 15], [53, 84]]);
  const [start, edge, mountain] = doc.runs;
  assert.ok(start.maxGrade > 0.4 && start.extraLengthNeeded > 39 && start.fixedEndpointLegal === false);
  assert.ok(Math.abs(edge.maxGrade - 0.12) < 1e-4 && edge.extraLengthNeeded === 0);
  assert.ok(mountain.maxGrade > 0.35 && mountain.extraLengthNeeded > 76 && mountain.fixedEndpointFill > 11);
  // A legal envelope exists, but only with the recorded peak fill; it is not built or accepted.
  assert.equal(doc.globalEnvelope.fillsEverySample, true);
  assert.ok(doc.globalEnvelope.peakFill > 11);
  assert.ok(doc.globalEnvelope.peakAt.east > 0);
  assert.equal(doc.options.length, 3);
});

test('the builder source keeps the 0.12 limit and stays unready', () => {
  const strip = read('tools/voxel-tavern/town-blockout/town-a-r30-rail-strip.ts').toString('utf8');
  assert.match(strip, /surveyRailGrade\(samples:readonly RailSample\[\],limit=\.12,clearance=\.62\)/);
  const crater = read('tools/voxel-tavern/town-blockout/town-crater-rail-extension.ts').toString('utf8');
  assert.match(crater, /const maxGrade = \.12;/);
  assert.match(crater, /const serviceGeometryReady=/);
});
