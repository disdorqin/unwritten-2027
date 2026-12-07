import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapAbFrames,
  abFramesToLocalEnvelope,
  type AbFrameSample,
} from '../../../src/client/engine/diagnostics/q2/rum-ab-adapter';
import { RumSession } from '../../../src/client/engine/diagnostics/q2/rum-payload';

function sample(frame: number, frameMs = 16.7): AbFrameSample {
  return {
    frame, frameMs,
    cpuUpdateMs: 2.1, cpuRenderMs: 4.3,
    gpuMs: null, draws: 82, triangles: 26148,
    vramBytes: 1024, t: frame * 16.7,
  };
}

test('maps real AB frame fields into Q2 fixed-bucket summary', () => {
  const result = mapAbFrames([sample(1), sample(2, 33.4), sample(3, 60)]);
  assert.equal(result.accepted, 3);
  assert.equal(result.rejected.length, 0);
  assert.equal(result.summary.active.frames, 3);
  assert.equal(result.summary.active.drawsPeak, 82);
  assert.equal(result.summary.active.trianglesPeak, 26148);
  assert.equal(result.summary.active.longFrames.over25, 2);
  assert.equal(result.summary.active.longFrames.over50, 1);
});

test('rejects non-finite / negative frames without inventing values', () => {
  const result = mapAbFrames([
    sample(1),
    { ...sample(2), frameMs: Number.NaN },
    { ...sample(3), cpuRenderMs: -1 },
    { ...sample(4), triangles: Number.POSITIVE_INFINITY },
  ]);
  assert.equal(result.accepted, 2);
  assert.equal(result.rejected.length, 2);
  assert.deepEqual(result.rejected.map((r) => r.reason), [
    'invalid-frameMs', 'invalid-cpuRenderMs',
  ]);
  assert.equal(result.summary.active.frames, 2, 'Infinity triangles become null, never fabricated');
});

test('dedupes frame indices (no double counting)', () => {
  const result = mapAbFrames([sample(1), sample(1), sample(2)]);
  assert.equal(result.accepted, 2);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].reason, 'duplicate-frame');
});

test('asynchronous GPU results require the submitted frame identity across phase boundaries', () => {
  const mapping = mapAbFrames([sample(1), { ...sample(2), gpuMs: 6000 },
    { ...sample(3), gpuFrame: 1, gpuMs: 42 }], { phaseOf: f => f.frame === 1 ? 'loading' : 'active' });
  assert.equal(mapping.summary.gpu.matched, 1);
  assert.equal(mapping.summary.active.gpuMs, null);
});

test('phase mapping preserves AB loading/active phases', () => {
  const result = mapAbFrames([sample(1), sample(2)], {
    phaseOf: (s) => (s.frame === 1 ? 'loading' : 'active'),
  });
  assert.equal(result.summary.phases.loading, 1);
  assert.equal(result.summary.phases.active, 1);
});

test('local envelope requires explicit consent; default off', () => {
  const session = new RumSession({
    buildId: 'v4-q2', manifestRevision: 'abc123', domainGroup: 'town',
    regionGroup: 'eu', backend: 'webgl2', deviceClass: 'desktop',
    quality: 'high', transport: 'offline',
  });
  const result = abFramesToLocalEnvelope(session, [sample(1)], 1000);
  assert.equal(result.reason, 'no-consent');
  assert.equal(result.envelope, null);
  assert.equal(session.consented, false, 'adapter never flips consent');
});

test('consented session produces a schema-valid local envelope, no transport', () => {
  const session = new RumSession({
    buildId: 'v4-q2', manifestRevision: 'abc123', domainGroup: 'town',
    regionGroup: 'eu', backend: 'webgl2', deviceClass: 'desktop',
    quality: 'high', transport: 'offline',
  });
  session.setConsent(true);
  const result = abFramesToLocalEnvelope(session, [sample(1), sample(2)], 1000);
  assert.equal(result.reason, 'ok');
  assert.ok(result.envelope);
  assert.equal(result.envelope!.type, 'frame_window');
  assert.equal(result.envelope!.transport, 'offline', 'online upload stays off by default');
  assert.equal(result.envelope!.seq, 0);
});
