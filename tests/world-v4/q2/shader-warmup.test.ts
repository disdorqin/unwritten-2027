import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWarmupSession,
  planWarmup,
  requestWarmupCancel,
  stepWarmup,
  formatWarmupReport,
  type ShaderCompilePort,
  type ShaderCompileEvidence,
  type AttemptStatus,
  type WarmupBackend,
} from '../../../src/client/engine/rendering/q2/shader-warmup';
import { inventoryVariants, type ShaderMaterialSpec } from '../../../src/client/engine/rendering/q2/shader-variants';

function specs(): ShaderMaterialSpec[] {
  return [
    { materialId: 'a', pass: 'forward', alpha: 'opaque', lightCount: 2, shadows: false, vertexFeatures: [], textureSlots: [], workingSet: 'current' },
    { materialId: 'b', pass: 'forward', alpha: 'opaque', lightCount: 4, shadows: true, vertexFeatures: ['instancing'], textureSlots: [], workingSet: 'current' },
    { materialId: 'c', pass: 'forward', alpha: 'opaque', lightCount: 2, shadows: false, vertexFeatures: [], textureSlots: ['diffuse'], workingSet: 'predicted' },
  ];
}

interface FakeOptions {
  backend?: WarmupBackend;
  evidence?: Partial<ShaderCompileEvidence>;
  pollStatus?: AttemptStatus;
}

function fakePort(options: FakeOptions = {}): ShaderCompilePort & { begun: string[]; cancelled: string[] } {
  const backend = options.backend ?? 'webgl2';
  const begun: string[] = [];
  const cancelled: string[] = [];
  return {
    begun,
    cancelled,
    backend: () => backend,
    parallelCompileAvailable: () => backend === 'webgl2',
    beginCompile: (variant, language) => {
      begun.push(`${variant.key}:${language}`);
      return { id: `att-${begun.length}`, variantKey: variant.key, language };
    },
    poll: () => options.pollStatus ?? 'complete',
    evidence: () => ({
      linkStatus: true,
      submitted: backend === 'webgpu',
      source: backend === 'webgpu' ? 'webgpu-pipeline-submit' : 'webgl2-link-status',
      error: null,
      ...options.evidence,
    }),
    cancel: (attempt) => { cancelled.push(attempt.id); },
  };
}

test('Q2-02 WebGL2 real link evidence warms variants current-before-predicted within budget', () => {
  const port = fakePort();
  const plan = planWarmup(inventoryVariants(specs()), port, { maxAttemptsPerStep: 2 });
  assert.equal(plan.backend, 'webgl2');
  assert.equal(plan.totalVariants, 3);
  assert.deepEqual(plan.stages.map((stage) => stage.workingSet), ['current', 'predicted']);

  const currentKeys = new Set(plan.stages[0].variants.map((variant) => variant.key));
  let session = createWarmupSession(plan);
  session = stepWarmup(session, plan, port, { remainingAttempts: 2 });
  assert.equal(session.records.length, 2, 'budget caps dispatch to 2');
  assert.ok(session.records.every((record) => currentKeys.has(record.attempt.variantKey)), 'current variants dispatched first');
  assert.equal(session.phase, 'warming', 'results are polled on a later step, never fabricated in the dispatch step');

  session = stepWarmup(session, plan, port, { remainingAttempts: 2 });
  assert.equal(session.records.length, 3);
  assert.equal(session.phase, 'warming', 'third variant dispatched after first two resolved');
  session = stepWarmup(session, plan, port, { remainingAttempts: 2 });
  assert.equal(session.phase, 'done');
  assert.equal(session.realReady, true);
  assert.equal(session.visualReadyClaimed, false);
});

test('Q2-02 claim-only evidence is unverifiable, never ready (no empty warm)', () => {
  const port = fakePort({ evidence: { linkStatus: null, source: 'claim-only', submitted: false } });
  const plan = planWarmup(inventoryVariants(specs()), port, { maxAttemptsPerStep: 3 });
  let session = stepWarmup(createWarmupSession(plan), plan, port, { remainingAttempts: 3 });
  session = stepWarmup(session, plan, port, { remainingAttempts: 3 });
  assert.equal(session.phase, 'done');
  assert.equal(session.realReady, false);
  assert.ok(session.records.every((record) => record.verdict === 'unverifiable'));
  assert.equal(session.visualReadyClaimed, false);
});

test('Q2-02 WebGPU requires real submit; link without submit stays unverifiable', () => {
  const noSubmit = fakePort({ backend: 'webgpu', evidence: { submitted: false, source: 'webgpu-pipeline-submit' } });
  const planNo = planWarmup(inventoryVariants(specs()), noSubmit, { maxAttemptsPerStep: 3 });
  let sessionNo = stepWarmup(createWarmupSession(planNo), planNo, noSubmit, { remainingAttempts: 3 });
  sessionNo = stepWarmup(sessionNo, planNo, noSubmit, { remainingAttempts: 3 });
  assert.equal(sessionNo.realReady, false);
  assert.ok(sessionNo.records.every((record) => record.verdict === 'unverifiable'));

  const submitted = fakePort({ backend: 'webgpu', evidence: { submitted: true, source: 'webgpu-pipeline-submit' } });
  const planYes = planWarmup(inventoryVariants(specs()), submitted, { maxAttemptsPerStep: 3 });
  let sessionYes = stepWarmup(createWarmupSession(planYes), planYes, submitted, { remainingAttempts: 3 });
  sessionYes = stepWarmup(sessionYes, planYes, submitted, { remainingAttempts: 3 });
  assert.equal(sessionYes.realReady, true);
  assert.ok(sessionYes.records.every((record) => record.attempt.language === 'wgsl'));
});

test('Q2-02 unknown backend defers all variants instead of faking a compile', () => {
  const port = fakePort({ backend: 'unknown' });
  const plan = planWarmup(inventoryVariants(specs()), port);
  assert.equal(plan.totalVariants, 0);
  assert.equal(plan.skipped.length, 3);
  assert.equal(port.begun.length, 0);
  assert.equal(createWarmupSession(plan).phase, 'done');
});

test('Q2-02 non-blocking poll keeps attempts pending and cancels abort in-flight work', () => {
  const port = fakePort({ pollStatus: 'pending' });
  const plan = planWarmup(inventoryVariants(specs()), port, { maxAttemptsPerStep: 3 });
  let session = stepWarmup(createWarmupSession(plan), plan, port, { remainingAttempts: 3 });
  assert.equal(session.phase, 'warming');
  assert.equal(session.realReady, false);
  session = requestWarmupCancel(session, port);
  assert.equal(session.phase, 'cancelled');
  assert.equal(port.cancelled.length, 3);
  assert.ok(session.records.every((record) => record.verdict === 'failed'));
});

test('Q2-02 report states offline boundary and external hardware gate', () => {
  const port = fakePort();
  const plan = planWarmup(inventoryVariants(specs()), port, { maxAttemptsPerStep: 3 });
  const report = formatWarmupReport(plan, createWarmupSession(plan));
  assert.match(report, /NOT a real compile trace/);
  assert.match(report, /external pending/);
  assert.match(report, /realReady=false/);
});

test('Q2-02 invalid budget configuration is rejected', () => {
  const port = fakePort();
  assert.throws(() => planWarmup(inventoryVariants(specs()), port, { maxAttemptsPerStep: 0 }), /positive integer/);
});
