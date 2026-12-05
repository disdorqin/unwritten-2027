import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameWindow } from '../../../src/client/engine/diagnostics/q2/frame-window';
import { RumSession, validateEnvelope, EVENT_TYPES } from '../../../src/client/engine/diagnostics/q2/rum-payload';

function session(overrides: Partial<ConstructorParameters<typeof RumSession>[0]> = {}): RumSession {
  return new RumSession({
    buildId: 'q2-06', manifestRevision: 'e2db9d469', domainGroup: 'town', regionGroup: 'town',
    backend: 'webgpu', deviceClass: 'desktop', quality: 'high', transport: 'ws',
    random: () => 'nonce-abc123', detailedRate: 1, ...overrides,
  });
}

test('Q2-06 consent gate clears pending data and never reports before opt-in', () => {
  const rum = session();
  assert.equal(rum.consented, false);
  assert.equal(rum.enqueue('lifecycle', { code: 'session_start' }), false);
  rum.setConsent(true);
  assert.equal(rum.sessionNonce, 'nonce-abc123');
  assert.equal(rum.enqueue('lifecycle', { code: 'session_start' }), true);
  assert.equal(rum.drain().length, 1);
  rum.setConsent(false);
  assert.equal(rum.enqueue('lifecycle', { code: 'end' }), false);
  assert.equal(rum.drain().length, 0);
});

test('Q2-06 frame_window uses fixed histogram buckets and validates against the white-list schema', () => {
  const frames = new FrameWindow(64);
  for (let i = 0; i < 40; i++) frames.record({ frame: i + 1, frameMs: 16.7, cpuUpdateMs: 4, cpuRenderMs: 3, gpuMs: 5 });
  const rum = session();
  rum.setConsent(true);
  assert.equal(rum.frameWindow(frames.summary(), 30_000), true);
  const packet = rum.drain()[0]!;
  const parsed = JSON.parse(packet.text) as Record<string, unknown>;
  const validated = validateEnvelope(parsed);
  assert.equal(validated.ok, true, validated.error);
  const samples = parsed.samples as Record<string, unknown>;
  assert.equal((samples.histogram as number[]).length, 10);
  assert.deepEqual(samples.bucketUpperMs, [8.3, 12.5, 16.7, 20, 25, 33.4, 50, 100, 250, 1000]);
  assert.equal(samples.gpuN, 40);
  assert.equal(parsed.type, 'frame_window');
});

test('Q2-06 bounded pending queue and strict field rejection', () => {
  const rum = session({ maxPendingBytes: 4096 });
  rum.setConsent(true);
  for (let i = 0; i < 4; i++) assert.equal(rum.enqueue('lifecycle', { code: 'tick' }), true);
  for (let i = 0; i < 2; i++) assert.equal(rum.enqueue('lifecycle', { code: 'tick' }), false);
  assert.equal(rum.drain().length, 4);
  assert.equal(rum.dropCount, 2);
  const base = {
    schemaVersion: 1, buildId: 'q2', manifestRevision: 'rev', sessionNonce: 'n1', seq: 1, type: 'frame_window',
    windowMs: 30000, phase: 'active', domainGroup: 'town', regionGroup: 'town', backend: 'webgpu',
    deviceClass: 'desktop', quality: 'high', transport: 'ws', samples: { n: 1 },
  };
  assert.equal(validateEnvelope(base).ok, true);
  assert.equal(validateEnvelope({ ...base, chat: 'hello' }).ok, false);
  assert.equal(validateEnvelope({ ...base, buildId: 'https://evil.example/x' }).ok, false);
  assert.equal(validateEnvelope({ ...base, samples: { url: 'https://evil.example/?token=abc' } }).ok, false);
  assert.equal(validateEnvelope({ ...base, samples: { frameMs: Number.NaN } }).ok, false);
  assert.equal(validateEnvelope({ ...base, type: 'unknown' }).ok, false);
  assert.deepEqual(EVENT_TYPES.includes('incident'), true);
});

test('Q2-06 detailed sampling is deterministic and disabled without consent', () => {
  const rum = session({ detailedRate: 0.5 });
  assert.equal(rum.shouldSendDetailed('frame_window'), false);
  rum.setConsent(true);
  assert.equal(rum.shouldSendDetailed('frame_window'), rum.shouldSendDetailed('frame_window'));
});
