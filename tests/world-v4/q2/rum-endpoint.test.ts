import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelemetryReceiver, validateTelemetryBody } from '../../../src/client/engine/diagnostics/q2/rum-endpoint';

function envelope(seq = 1, type = 'frame_window', nonce = 'nonce-1'): string {
  return JSON.stringify({
    schemaVersion: 1, buildId: 'q2-06', manifestRevision: 'e2db9d469', sessionNonce: nonce, seq, type,
    windowMs: 30_000, phase: 'active', domainGroup: 'town', regionGroup: 'town', backend: 'webgpu',
    deviceClass: 'desktop', quality: 'high', transport: 'ws', samples: { n: 40, over25: 1 },
  });
}

const req = (bodyText: string, nowMs = 1_700_000_000_000) => ({ bodyText, contentType: 'application/json', nowMs });

test('Q2-06 receiver accepts valid envelope and stores only whitelisted aggregate fields', () => {
  const receiver = createTelemetryReceiver();
  const result = receiver.handle(req(envelope()));
  assert.equal(result.status, 204);
  assert.equal(receiver.stats().accepted, 1);
  const lines = receiver.aggregate();
  assert.equal(lines.length, 1);
  const line = lines[0]!;
  assert.match(line, /"regionGroup":"town"/);
  assert.match(line, /"sampleKeys":\["n","over25"\]/);
  assert.doesNotMatch(line, /chat|token|https:|192\.168|exactPos/);
});

test('Q2-06 malformed, oversized, wrong-content-type and unknown-field requests are rejected', () => {
  const receiver = createTelemetryReceiver();
  assert.equal(receiver.handle(req('not json')).status, 400);
  assert.equal(receiver.handle({ ...req(envelope()), contentLength: 20_000 }).status, 413);
  assert.equal(receiver.handle({ ...req(envelope()), contentType: 'text/plain' }).status, 415);
  assert.equal(receiver.handle(req('{"schemaVersion":1,"secret":"x"}')).status, 400);
  assert.equal(receiver.handle(req(envelope().replace('"n":40', '"n":Number.NaN'))).status, 400);
  assert.equal(validateTelemetryBody(envelope()).ok, true);
  assert.equal(validateTelemetryBody('x'.repeat(20_000)).ok, false);
});

test('Q2-06 idempotency key and per-nonce rate limit prevent replay flooding', () => {
  const receiver = createTelemetryReceiver({ nonceRatePerMinute: 2 });
  assert.equal(receiver.handle(req(envelope(1))).status, 204);
  assert.equal(receiver.handle(req(envelope(1))).status, 204);
  assert.equal(receiver.stats().duplicates, 1);
  assert.equal(receiver.stats().accepted, 1);
  assert.equal(receiver.handle(req(envelope(2))).status, 204);
  assert.equal(receiver.handle(req(envelope(3))).status, 429);
  assert.equal(receiver.handle(req(envelope(4), 1_700_000_060_000)).status, 204);
});

test('Q2-06 severe incident cap and origin allowlist are enforced without touching game state', () => {
  const receiver = createTelemetryReceiver({ incidentsPerMinute: 1, allowedOrigins: ['https://town.example'] });
  const base = { ...req(envelope(1, 'incident')), origin: 'https://evil.example' };
  assert.equal(receiver.handle(base).status, 403);
  const allowed = { ...base, origin: 'https://town.example' };
  assert.equal(receiver.handle(allowed).status, 204);
  assert.equal(receiver.handle({ ...allowed, bodyText: envelope(2, 'incident') }).status, 429);
  assert.equal(receiver.handle({ ...allowed, bodyText: envelope(3, 'frame_window') }).status, 204);
  receiver.reset();
  assert.equal(receiver.aggregate().length, 0);
  assert.equal(receiver.stats().accepted, 0);
});
