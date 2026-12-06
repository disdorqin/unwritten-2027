import assert from 'node:assert/strict';
import test from 'node:test';
import { detectTimingCapabilities } from '../../../src/client/engine/diagnostics/q2/capabilities';
import { FrameWindow } from '../../../src/client/engine/diagnostics/q2/frame-window';
import { StageWindow } from '../../../src/client/engine/diagnostics/q2/stage-window';
import { assessBottleneck, formatLocalReport } from '../../../src/client/engine/diagnostics/q2/report';

const browser = { requestAnimationFrame: () => 0, performance: {}, PerformanceObserver: class {} };

test('Q2-01 capability detection never infers hardware from UA and keeps unknown null', () => {
  const absent = detectTimingCapabilities({ windowLike: browser });
  assert.equal(absent.backend, null);
  assert.equal(absent.gpu.source, null);
  assert.equal(absent.parallelShaderCompile, null);
  assert.equal(absent.cpu.raf, true);

  const device = {
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060)',
    gpuProfiler: { enabled: true },
    gl: { getExtension: (name: string) => name === 'KHR_parallel_shader_compile' ? {} : null },
  };
  const detected = detectTimingCapabilities({ device, windowLike: browser });
  assert.equal(detected.backend, 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060)');
  assert.equal(detected.gpu.source, 'playcanvas-gpuProfiler');
  assert.equal(detected.parallelShaderCompile, true);
  assert.deepEqual(detected.unknown, []);
});

test('Q2-01 report keeps unavailable GPU null and attributes a stage-dominated sample', () => {
  const frame = new FrameWindow(64);
  for (let i = 0; i < 40; i++) {
    frame.record({ frame: i + 1, frameMs: 16.7, cpuUpdateMs: 4.2, cpuRenderMs: 3.1 });
  }
  const stages = new StageWindow();
  stages.recordStage({ stage: 'decode', ms: 120, bytes: 8192, assetId: 'tavern-wall' });
  const input = {
    frame: frame.summary(),
    stage: stages.summary(),
    capabilities: detectTimingCapabilities({ windowLike: browser }),
    software: null,
    buildId: 'q2-01-test',
    manifestRevision: 'e2db9d469',
  };
  assert.equal(assessBottleneck(input).kind, 'streaming');
  const report = formatLocalReport(input);
  assert.match(report, /backend=unknown software=null/);
  assert.match(report, /gpuMs: null/);
  assert.match(report, /bottleneck=streaming/);
  assert.match(report, /NOT a real-device gate/);
});

test('Q2-01 GPU dominance requires a real frame-paired sample', () => {
  const frame = new FrameWindow(64);
  for (let i = 0; i < 40; i++) {
    frame.record({ frame: i + 1, frameMs: 16.7, cpuUpdateMs: 4.2, cpuRenderMs: 3.1, gpuMs: 16.7 });
  }
  assert.equal(assessBottleneck({
    frame: frame.summary(),
    stage: new StageWindow().summary(),
    capabilities: detectTimingCapabilities({ windowLike: browser }),
  }).kind, 'gpu');
});
