/**
 * A-R06 tests: percentile math and the truthful software-backend gate.
 * Real frame timing/draws come from the headless slice run (documented in the
 * handoff card) — these tests lock the summary semantics without a GPU.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentile } from '../../src/client/engine/rendering/pipeline';
import { decideCompile } from '../../src/client/engine/rendering/materials';

test('R06 percentile p50/p95/p99/max from sorted samples', () => {
  const s = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(percentile(s, 0.5), 5);
  assert.equal(percentile(s, 0.95), 10);
  assert.equal(percentile(s, 1), 10);
  assert.equal(percentile([], 0.95), 0);
  assert.equal(percentile([42], 0.99), 42);
});

test('R06 compile decisions reuse pure core and never double-batch', () => {
  const desc = { chunk: 'c', material: 'm', staticGeometry: true, transparent: false, interactive: false, skinned: false };
  assert.equal(decideCompile('repeated-static', desc), 'instance');
  assert.equal(decideCompile('fixed-static', desc), 'merge');
  assert.equal(decideCompile('dynamic-interactive', desc), 'passthrough');
  assert.equal(decideCompile('unresolved', desc), 'passthrough');
  // Transparent / non-static geometry must not be merged regardless of kind.
  assert.equal(decideCompile('fixed-static', { ...desc, transparent: true }), 'passthrough');
  assert.equal(decideCompile('fixed-static', { ...desc, staticGeometry: false }), 'passthrough');
});
