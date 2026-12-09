import assert from 'node:assert/strict';
import test from 'node:test';
import { createSendDiagnostics } from '../../../src/client/engine/diagnostics/q2/net-send-diagnostics';

const sample = (over = {}) => ({ sent: 0, backpressured: 0, notRotated: 0, unchanged: 0, oldestUnsentMs: null, nowMs: 0, ...over });

test('Q2-net-diag separates backpressure from rotation limiting from nothing-to-send', () => {
  const diag = createSendDiagnostics();
  let t = 0;
  // Pass 1: nothing changed.
  diag.record('a', sample({ unchanged: 4, nowMs: t }));
  // Pass 2: one sent, two refused by backpressure.
  t += 100; diag.record('a', sample({ sent: 1, backpressured: 2, oldestUnsentMs: 150, nowMs: t }));
  // Pass 3: one sent, three outside the rotation.
  t += 100; diag.record('a', sample({ sent: 1, notRotated: 3, oldestUnsentMs: 260, nowMs: t }));

  const [row] = diag.summary();
  assert.equal(row.samples, 3);
  assert.equal(row.sentRecords, 2);
  assert.equal(row.backpressurePasses, 1, 'only the pass that refused for backlog counts');
  assert.equal(row.backpressureRecords, 2);
  assert.equal(row.rotationLimitedPasses, 1, 'rotation limiting is tracked apart from backpressure');
  assert.equal(row.rotationLimitedRecords, 3);
  // Two samples had an age (150, 260); unchanged passes are excluded, not counted as zero.
  assert.equal(row.oldestUnsentP50Ms, 150);
  assert.equal(row.oldestUnsentMaxMs, 260);
});

test('Q2-net-diag pass rate uses the measured span, not the sample count', () => {
  const diag = createSendDiagnostics();
  for (let i = 0; i < 3; i++) diag.record('a', sample({ sent: 1, nowMs: i * 50 }));
  const [row] = diag.summary();
  // 2 intervals over 100 ms = 20 passes/s.
  assert.equal(Math.round(row.passesPerSecond!), 20);
});

test('Q2-net-diag bounded window drops the oldest samples', () => {
  const diag = createSendDiagnostics({ window: 3 });
  for (let i = 0; i < 5; i++) diag.record('a', sample({ sent: 1, oldestUnsentMs: i * 10, nowMs: i }));
  const [row] = diag.summary();
  assert.equal(row.samples, 3, 'window cap holds');
  assert.equal(row.sentRecords, 3);
  assert.equal(row.oldestUnsentP50Ms, 30, 'only the retained window is summarised');
});

test('Q2-net-diag caps tracked observers instead of growing without limit', () => {
  const diag = createSendDiagnostics({ maxObservers: 2 });
  diag.record('a', sample({ sent: 1 }));
  diag.record('b', sample({ sent: 1 }));
  diag.record('c', sample({ sent: 1 }));
  assert.equal(diag.summary().length, 2);
  assert.equal(diag.totals().droppedObservers, 1, 'a refused observer is counted, not silently lost');
});

test('Q2-net-diag totals aggregate observers and keep a worst case', () => {
  const diag = createSendDiagnostics();
  diag.record('a', sample({ sent: 2, oldestUnsentMs: 40, nowMs: 0 }));
  diag.record('b', sample({ backpressured: 1, oldestUnsentMs: 900, nowMs: 0 }));
  const t = diag.totals();
  assert.equal(t.observers, 2);
  assert.equal(t.sentRecords, 2);
  assert.equal(t.backpressureRecords, 1);
  assert.equal(t.oldestUnsentMaxMs, 900);
});

test('Q2-net-diag rejects malformed input rather than recording a silent zero', () => {
  const diag = createSendDiagnostics();
  assert.throws(() => diag.record('', sample()), /observerId/);
  assert.throws(() => diag.record('a', sample({ sent: -1 })), /sent/);
  assert.throws(() => diag.record('a', sample({ sent: 1.5 })), /sent/);
  assert.throws(() => diag.record('a', sample({ nowMs: Number.NaN })), /nowMs/);
  assert.throws(() => diag.record('a', sample({ oldestUnsentMs: -5 })), /oldestUnsentMs/);
  assert.throws(() => createSendDiagnostics({ window: 0 }), /window/);
  assert.throws(() => createSendDiagnostics({ maxObservers: 0 }), /maxObservers/);
});

test('Q2-net-diag reset clears every observer', () => {
  const diag = createSendDiagnostics();
  diag.record('a', sample({ sent: 1 }));
  diag.reset();
  assert.equal(diag.summary().length, 0);
  assert.equal(diag.totals().droppedObservers, 0);
});
