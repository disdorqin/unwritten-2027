import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameWindow } from '../../../src/client/engine/diagnostics/q2/frame-window';

test('Q2-01 active frames are phased and bucket-histogrammed, GPU is paired by frame id', () => {
  const window = new FrameWindow(64);
  for (let i = 0; i < 40; i++) {
    assert.equal(window.record({
      frame: i + 1,
      frameMs: i === 7 ? 142 : 16.7,
      cpuUpdateMs: 4.2,
      cpuRenderMs: 3.1,
      phase: 'active',
      draws: 40 + i,
      triangles: 120_000,
    }), true);
    if (i % 4 === 0) assert.equal(window.ingestGpu(i + 1, 6.25), true);
  }
  assert.equal(window.record({ frame: 900, frameMs: 900, cpuUpdateMs: 1, cpuRenderMs: 1, phase: 'hidden' }), true);
  const summary = window.summary();
  assert.equal(summary.frames, 41);
  assert.equal(summary.phases.active, 40);
  assert.equal(summary.phases.hidden, 1);
  assert.equal(summary.active.frames, 40);
  assert.equal(summary.active.frameMs.count, 40);
  assert.equal(summary.active.frameMs.p95, 16.7);
  assert.equal(summary.active.frameMs.over100, 1);
  assert.equal(summary.active.longFrames.over100, 1);
  assert.equal(summary.active.drawsPeak, 79);
  assert.equal(summary.active.trianglesPeak, 120_000);
  assert.equal(summary.active.gpuMs?.count, 10);
  assert.equal(summary.active.gpuMs?.p95, 8.3);
  assert.equal(summary.gpu.matched, 10);
  assert.equal(summary.inactive.frameMs.count, 1);
  assert.ok(Math.abs(summary.active.fps - (40 / (39 * 16.7 + 142) * 1000)) < 1e-6);
});

test('Q2-01 invalid/duplicate samples and late GPU results are counted, never fabricated', () => {
  const window = new FrameWindow(8);
  assert.equal(window.record({ frame: 1, frameMs: Number.NaN, cpuUpdateMs: 1, cpuRenderMs: 1 }), false);
  assert.equal(window.record({ frame: 2, frameMs: 16, cpuUpdateMs: 1, cpuRenderMs: 1, phase: 'bogus' as 'active' }), false);
  assert.equal(window.record({ frame: 3, frameMs: 16, cpuUpdateMs: 1, cpuRenderMs: 1 }), true);
  assert.equal(window.record({ frame: 3, frameMs: 16, cpuUpdateMs: 1, cpuRenderMs: 1 }), false);
  assert.equal(window.ingestGpu(999, 5), false);
  assert.equal(window.ingestGpu(3, null), false);
  const summary = window.summary();
  assert.equal(summary.droppedFrames, 2);
  assert.equal(summary.duplicateFrames, 1);
  assert.equal(summary.gpu.unmatched, 1);
  assert.equal(summary.active.gpuMs, null);
});

test('Q2-01 bounded ring eviction also drops stale GPU pairs', () => {
  const window = new FrameWindow(3);
  for (let i = 1; i <= 5; i++) {
    window.record({ frame: i, frameMs: 16, cpuUpdateMs: 1, cpuRenderMs: 1 });
    window.ingestGpu(i, 4);
  }
  const summary = window.summary();
  assert.equal(summary.frames, 3);
  assert.deepEqual([summary.capacity, summary.gpu.matched], [3, 3]);
  window.reset();
  assert.equal(window.summary().frames, 0);
});
