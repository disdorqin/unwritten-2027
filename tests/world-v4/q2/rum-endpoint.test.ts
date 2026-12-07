import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createTelemetryReceiver, validateTelemetryBody } from '../../../src/client/engine/diagnostics/q2/rum-endpoint';
import { createRollingNdjsonSink, createRumHttpRoute } from '../../../src/server/diagnostics/rum-ndjson-sink';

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

test('A47 local NDJSON sink persists only allowlisted aggregates and rotates bounded files asynchronously', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'uw4-rum-sink-'));
  try {
    const filePath = join(directory, 'runtime.ndjson');
    const receiver = createTelemetryReceiver({ maxAggregateLines: 10 });
    const sink = createRollingNdjsonSink(receiver, { filePath, maxFileBytes: 256, maxFiles: 2, maxQueuedLines: 4 });
    for (let seq = 1; seq <= 4; seq++) {
      assert.equal(sink.handle(req(envelope(seq, 'frame_window', 'local-run'))).status, 204);
    }
    await sink.flush();
    const files = (await readdir(directory)).filter((name) => name.startsWith('runtime.ndjson'));
    assert.ok(files.length <= 2, 'rotation retains only the active file and one bounded prior file');
    assert.ok(files.includes('runtime.ndjson'));
    const rows = (await Promise.all(files.map((name) => readFile(join(directory, name), 'utf8'))))
      .flatMap((contents) => contents.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>));
    assert.ok(rows.length > 0 && rows.length <= 4, 'retained rolling files contain only complete JSONL records');
    assert.ok(rows.every((row) => row.type === 'frame_window' && row.domainGroup === 'town'));
    const joined = rows.map((row) => JSON.stringify(row)).join('\n');
    assert.doesNotMatch(joined, /nonce|exactPos|token|cookie|192\.168|"samples":/,
      'disk records contain neither identifiers nor raw sample values');
    assert.deepEqual(sink.stats(), { queued: 0, written: 4, dropped: 0, writeErrors: 0, closed: false });
    await sink.close();
    assert.equal(sink.handle(req(envelope(5, 'frame_window', 'local-run'))).status, 503);
    assert.equal(sink.stats().closed, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('A47 composable HTTP route accepts bounded same-origin POSTs and rejects oversized bodies', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'uw4-rum-http-'));
  const server = createServer();
  try {
    const receiver = createTelemetryReceiver({ allowedOrigins: ['http://127.0.0.1'] });
    const sink = createRollingNdjsonSink(receiver, { filePath: join(directory, 'runtime.ndjson') });
    const route = createRumHttpRoute(sink, { maxBodyBytes: 2_048 });
    server.on('request', (request, response) => {
      if (route.matches(request)) void route.handle(request, response);
      else response.writeHead(404).end();
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}/__uw4/rum`;
    const accepted = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' }, body: envelope() });
    assert.equal(accepted.status, 204);
    const rejected = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tooLarge: 'x'.repeat(3_000) }) });
    assert.equal(rejected.status, 413);
    const method = await fetch(url, { method: 'GET' });
    assert.equal(method.status, 405);
    assert.equal(receiver.stats().accepted, 1, 'oversized and wrong-method requests never reach the receiver');
    await sink.close();
  } finally {
    server.closeAllConnections();
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
