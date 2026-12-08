import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeScenario, assessScenarioCoverage, runScenarioDiagnostics, type ScenarioInput } from '../../../src/client/engine/diagnostics/q2';

function run(phase: ScenarioInput['phase'], iteration = 1, extra: Partial<ScenarioInput> = {}) {
  return summarizeScenario({
    phase, iteration, sessionId: 'session-' + iteration, conditionId: 'fixture-only',
    frames: [{ frame: 1, frameMs: 16.2 }], ...extra,
  });
}

test('exact ranks preserve second-long stalls and correlate only frame-tagged timings', () => {
  const frames = Array.from({ length: 99 }, (_, frame) => ({ frame, frameMs: frame + 1, draws: 12 }));
  const summary = run('cold-turn', 1, {
    frames: [...frames, { frame: 99, frameMs: 2172, draws: 153 },
      { frame: 100, frameMs: 3100, phase: 'loading' }, { frame: 99, frameMs: 18 }],
    gpuSamples: [{ frame: 99, ms: 24 }, { frame: 300, ms: 80 }],
    stages: [{ stage: 'compile', frame: 99, ms: 1800 }, { stage: 'decode', ms: 200 }, { stage: 'upload', bytes: 0, ms: 1 }],
    budget: { samples: 100, completed: 4, failed: 0, p95DrainMs: 8, p95OvershootMs: 2 },
  });
  assert.equal(summary.active.frameMs?.p50, 50);
  assert.equal(summary.active.frameMs?.p95, 95);
  assert.equal(summary.active.frameMs?.p99, 99);
  assert.equal(summary.active.frameMs?.max, 2172);
  assert.equal(summary.active.longFrames.over1000, 1);
  assert.equal(summary.active.cpuRenderMs, null);
  assert.equal(summary.active.draws?.max, 153);
  assert.equal(summary.active.triangles, null);
  assert.equal(summary.active.gpuMs?.count, 1);
  assert.equal(summary.rejectedGpuResults, 1);
  assert.equal(summary.rejectedFrames, 1);
  assert.equal(summary.loading.frameMs?.max, 3100);
  assert.deepEqual(summary.stalls[0]?.stages.map(s => s.stage), ['compile']);
  assert.equal(summary.stages.compile?.ms?.p99, 1800);
  assert.equal(summary.stages.compile?.measuredBytes, null);
  assert.equal(summary.stages.upload?.measuredBytes, 0);
  assert.equal(summary.budget?.p95OvershootMs, 2);
});

test('reports observed releases separately from whole-working-set resident drift', () => {
  const summary = run('roundtrip', 1, {
    memory: [{ checkpoint: 'before', gpuBytes: 20 }, { checkpoint: 'peak', cpuBytes: 100, gpuBytes: 250 },
      { checkpoint: 'after-release', gpuBytes: 40 }],
    releases: [{ resource: 'vb/tavern', gpuBytes: 210 }],
  });
  assert.deepEqual(summary.retainedDelta, { cpuBytes: null, gpuBytes: 20, objects: null, leases: null });
  assert.deepEqual(summary.releases, [{ resource: 'vb/tavern', gpuBytes: 210 }]);
  assert.equal(run('cold-start').releases, null);
});

test('coverage requires isolated cold starts, warm turns in the same sessions, active steady time and five real returns', () => {
  const runs = [];
  for (let i = 1; i <= 3; i++) {
    for (const phase of ['cold-start', 'cold-turn', 'hot-turn'] as const) runs.push(run(phase, i));
  }
  runs.push(run('steady', 1, { frames: Array.from({ length: 3000 }, (_, frame) => ({ frame, frameMs: 20 })) }));
  for (let i = 1; i <= 5; i++) runs.push(run('roundtrip', i, { sessionId: 'trip-session', trip: { from: 'a', via: 'b', returnedTo: 'a' } }));
  assert.deepEqual(assessScenarioCoverage(runs), { complete: true, missing: [] });
  assert.equal(assessScenarioCoverage([...runs, runs[0]!]).complete, false);
  const bad = [...runs];
  bad[3] = run('cold-start', 2, { sessionId: 'session-1' });
  bad[9] = run('steady', 1, { frames: [{ frame: 2, frameMs: 60_000, phase: 'hidden' }] });
  bad[10] = run('roundtrip', 1, { sessionId: 'trip-session', trip: { from: 'a', via: 'b', returnedTo: 'b' } });
  assert.ok(assessScenarioCoverage(bad).missing.includes('cold-start#2'));
  assert.ok(assessScenarioCoverage(bad).missing.includes('steady:60s-active'));
  assert.ok(assessScenarioCoverage(bad).missing.includes('roundtrip#1'));
  assert.equal(assessScenarioCoverage([...runs, run('steady', 1, { conditionId: 'different-device' })]).complete, false);
});

test('serial session driver closes on failure and requires actual route and duration evidence', async () => {
  let open = 0;
  let closed = 0;
  const result = await runScenarioDiagnostics('fixture-only', async i => {
    assert.equal(open++, 0);
    return { sessionId: String(i), async close() { closed++; open--; }, async capture(phase, _iteration, min) {
      if (phase === 'steady') assert.equal(min, 60_000);
      return { frames: [{ frame: 1, frameMs: 16 }] };
    } };
  });
  assert.equal(closed, 3);
  assert.deepEqual(result.runs.map(r => r.phase), [
    'cold-start', 'cold-turn', 'hot-turn', 'cold-start', 'cold-turn', 'hot-turn',
    'cold-start', 'cold-turn', 'hot-turn', 'steady', ...Array(5).fill('roundtrip'),
  ]);
  assert.equal(result.coverage.complete, false);
  await assert.rejects(runScenarioDiagnostics('failure', async () => ({
    sessionId: 'bad-route', async close() { closed++; }, async capture() { throw new Error('route blocked'); },
  })), /route blocked/);
  assert.equal(closed, 4);
});
