import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { buildFinalRoutes } from '../../../tools/asset-pipeline/export-legacy/q1/q1-final-routes.mjs';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const contract = JSON.parse(read('assets-source/world-v4/legacy/q1/q1-final-routes.json'));
const route = id => contract.routes.find(row => row.id === id);

test('final source resolution follows actual production callers at pinned Q1/C/D revisions', () => {
  assert.deepEqual(buildFinalRoutes(), contract);
  assert.equal(contract.mountAllowed, false);
  assert.equal(contract.validation.productionTraversalProven, false);
  assert.deepEqual(contract.builderResolutions.map(row => row.productionOwner), ['createGoalBMountedFlightRuntime', 'mountSkyCityHost']);
  for (const row of contract.builderResolutions) {
    assert.equal(row.candidateCallerScope, 'isolated-test');
    assert.equal(row.ownerKnown, true);
    assert.equal(row.existingNativeCodeWired, true);
    assert.equal(row.v4HostAcceptance, 'pending-D');
    for (const key of row.sourceEvidence) assert.ok(contract.sources[key], key);
  }
});

test('existing source geometry references resolve with hashes; closed roads and absent glide targets cannot become routes', () => {
  function walk(value) {
    if (!value || typeof value !== 'object') return;
    if (value.file && value.pointer) {
      const body = read(value.file);
      assert.equal(createHash('sha256').update(body).digest('hex'), value.sha256LF);
      const found = value.pointer.slice(1).split('/').reduce((node, key) => node[key], JSON.parse(body));
      assert.notEqual(found, undefined, value.pointer);
    }
    for (const child of Object.values(value)) walk(child);
  }
  walk(contract.routes);
  assert.equal(route('summit.south-road').status, 'blocked');
  assert.equal(route('summit.south-road').entry, null);
  assert.equal(route('summit.practice-glide').landing, null);
  assert.equal(route('summit.practice-glide').return, null);
  assert.notEqual(route('summit.practice-glide').id, route('goalB.sky-wing-return').id);
});

test('cable and flight entry/return stay bound to original owner and coordinate frame', () => {
  assert.equal(route('cable.front').domain, 'town');
  assert.equal(route('cable.summit').domain, 'summit');
  assert.equal(route('cable.front').line, 1);
  assert.equal(route('cable.summit').line, 2);
  const hiking = route('summit.hiking');
  assert.deepEqual(hiking.forward, hiking.return.source);
  assert.deepEqual(hiking.entry, {east:300, north:669, height:347});
  assert.equal(route('goalB.flight').domain, 'mountain');
  assert.equal(route('goalB.flight').return.domain, 'mountain');
  assert.equal(route('goalB.sky-wing-return').domain, 'sky');
  assert.equal(route('goalB.sky-wing-return').entry.east, undefined);
  for (const row of contract.routes) assert.ok(row.closedUnless.length, row.id);
});
