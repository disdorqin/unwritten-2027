import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';
const { buildQ1PracticeGlide, captureQ1PracticeHost, replayQ1PracticeGlide, q1PracticeGround } = await tsImport('../../../tools/asset-pipeline/export-legacy/q1/q1-practice-glide.mjs', import.meta.url);
const { sampleTownD2R30Height } = await tsImport('../../../tools/voxel-tavern/town-blockout/town-d2-r30-domain.ts', import.meta.url);
const { createSummitGlideTargetRun } = await tsImport('../../../tools/voxel-tavern/town-blockout/main-summit-glide-target.ts', import.meta.url);
const saved = JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-practice-glide.json', import.meta.url)));

test('explicit flight inputs reach original supported arrival plaza and satisfy unchanged target footprint', () => {
  const { installedHost, ...canonical } = saved;
  assert.deepEqual(buildQ1PracticeGlide(), canonical);
  const { controlled: result } = saved;
  assert.equal(result.frames, 5650);
  assert.equal(result.firstOutside, null);
  assert.equal(result.touchdown.height, 347);
  assert.equal(result.touchdown.kind, 'seated');
  assert.equal(result.originalEightMetreSafety, true);
  assert.equal(result.settlement.grade, 'bullseye');
  for (let east = -8; east <= 8; east += .5) for (let north = -8; north <= 8; north += .5) {
    if (Math.hypot(east, north) > 8) continue;
    assert.equal(q1PracticeGround(result.target.east + east, result.target.north + north), 347);
  }
});

test('complete mounted source host preserves the touchdown, clear 8m disk and supported walk back to original gate', async () => {
  const current = await captureQ1PracticeHost();
  assert.deepEqual(current, saved.installedHost);
  assert.deepEqual(current.target, saved.controlled.target);
  assert.equal(current.originalEightMetreSafety, true);
  assert.equal(current.flightBodyBlocks + current.footprintBlocks + current.footprintMissing, 0);
  assert.deepEqual(current.returnPath.at(-1), { east: 300, north: 669, height: 347 });
});

test('neutral escape and early flare on a slope do not register a safe target; datum remains fixed', () => {
  assert.equal(saved.neutral.target, null);
  assert.ok(saved.neutral.firstOutside);
  assert.equal(saved.earlyFlare.phase, 'landed');
  assert.equal(saved.earlyFlare.target, null);
  assert.equal(q1PracticeGround(0, 15, 800), 347);
  assert.equal(sampleTownD2R30Height(0, 15, 800), 800);
  const wrong = replayQ1PracticeGlide('controlled', sampleTownD2R30Height);
  assert.notEqual(wrong.touchdown.height, saved.controlled.touchdown.height);
});

test('source settlement needs D accepted landed receipt and remains idempotent without granting recovery', () => {
  const { target, touchdown } = saved.controlled;
  const run = createSummitGlideTargetRun('accepted-flight', target, q1PracticeGround);
  const receipt = { ...touchdown, touchdown: touchdown.kind, flightId: 'accepted-flight', accepted: true, phase: 'landed' };
  assert.equal(run.settle({ ...receipt, accepted: false }), undefined);
  assert.equal(run.settle({ ...receipt, phase: 'glide' }), undefined);
  assert.equal(run.settle({ ...receipt, flightId: 'different' }), undefined);
  assert.equal(run.settle({ ...receipt, height: 400 }), undefined);
  const first = run.settle(receipt);
  assert.equal(first.grade, 'bullseye');
  assert.deepEqual(run.settle(receipt), first);
  assert.equal(saved.mountAllowed, false);
});

