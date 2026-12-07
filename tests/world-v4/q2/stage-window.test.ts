import assert from 'node:assert/strict';
import test from 'node:test';
import { StageWindow } from '../../../src/client/engine/diagnostics/q2/stage-window';

test('Q2-01 stage samples keep finite values, byte totals and a bounded asset allowlist', () => {
  const stages = new StageWindow();
  assert.equal(stages.recordStage({ stage: 'decode', ms: 12.4, bytes: 4096, assetId: 'tavern-wall' }), true);
  assert.equal(stages.recordStage({ stage: 'decode', ms: 4.6, bytes: 1024, assetId: 'tavern-wall' }), true);
  assert.equal(stages.recordStage({ stage: 'upload', ms: 8 }), true);
  assert.equal(stages.recordStage({ stage: 'bogus' as 'fetch', ms: 3 }), false);
  assert.equal(stages.recordStage({ stage: 'fetch', ms: Number.POSITIVE_INFINITY }), false);
  assert.equal(stages.recordQueueDepth(4), true);
  assert.equal(stages.recordOvershoot(2.5), true);
  assert.equal(stages.ingestBudgetSummary({ samples: 30, completed: 28, failed: 2, p95DrainMs: 3.4, p95OvershootMs: 1.2 }), true);
  assert.equal(stages.ingestBudgetSummary({ samples: 30, completed: 28, failed: 2, p95DrainMs: Number.NaN, p95OvershootMs: 1.2 }), false);
  const summary = stages.summary();
  assert.equal(summary.records, 3);
  assert.equal(summary.droppedRecords, 2);
  assert.equal(summary.stages.decode?.count, 2);
  assert.equal(summary.stages.decode?.p95, 12.5);
  assert.equal(summary.bytesByStage.decode, 5120);
  assert.deepEqual(summary.assetIds, ['tavern-wall']);
  assert.equal(summary.queueDepth.p95, 4);
  assert.equal(summary.overshootMs.p95, 4);
  assert.equal(summary.budget?.p95DrainMs, 3.4);
});

test('Q2-01 stage window resets to null budget and empty histograms', () => {
  const stages = new StageWindow();
  stages.recordStage({ stage: 'fetch', ms: 5 });
  stages.ingestBudgetSummary({ samples: 1, completed: 1, failed: 0, p95DrainMs: 1, p95OvershootMs: 0 });
  stages.reset();
  const summary = stages.summary();
  assert.equal(summary.records, 0);
  assert.equal(summary.budget, null);
  assert.deepEqual(summary.stages, {});
  assert.equal(summary.queueDepth.count, 0);
});
