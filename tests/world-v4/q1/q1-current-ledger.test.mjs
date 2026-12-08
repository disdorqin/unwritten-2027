import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildCurrentLedger } from '../../../tools/asset-pipeline/export-legacy/q1/q1-current-ledger.mjs';

const receipt = JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-current-ledger.json', import.meta.url), 'utf8'));

test('current delivery ledger resolves source receipts and all 15 builders into the 12 original chunks', () => {
  assert.deepEqual(buildCurrentLedger(), receipt);
  assert.equal(receipt.builders.length, 15);
  assert.equal(receipt.chunks.length, 12);
  assert.equal(new Set(receipt.chunks.map(c => c.domainId)).size, 6);
  for (const builder of receipt.builders) {
    for (const id of builder.associatedChunks) assert(receipt.chunks.some(c => c.chunkId === id && c.builderSymbols.includes(builder.symbol)));
  }
  const cave = receipt.builders.find(b => b.symbol === 'createGoalACaveDetailHost');
  assert(cave.deliveredResources.some(r => r.id === 'cave-wall-relief-1'));
  const wreck = receipt.builders.find(b => b.symbol === 'mountR30LiftWreck');
  assert(wreck.deliveredResources.some(r => r.id === 'mine-pool-wreck'));
});

test('legacy source mounts do not certify 4.0 runtime, gameplay or traversal', () => {
  assert.equal(receipt.mountAllowed, false);
  for (const row of [...receipt.chunks, ...receipt.builders]) {
    for (const state of ['imported', 'mounted', 'traversal', 'authority', 'realAcceptance']) assert.equal(row.states[state], 'not-verified-in-4.0');
  }
  assert.equal(receipt.builders.find(b => b.symbol === 'mountSummitGlideTargetVisual').states.exported, 'not-delivered');
  assert.equal(receipt.builders.find(b => b.symbol === 'createGoalBFlightRuntime').remainingOwner, 'D-host-integration');
  assert.equal(receipt.builders.find(b => b.symbol === 'createGoalBFlightRuntime').productionResolution.productionOwner, 'createGoalBMountedFlightRuntime');
  assert.equal(receipt.builders.find(b => b.symbol === 'buildGoalBSkyCityScene').productionResolution.productionOwner, 'mountSkyCityHost');
  assert.equal(receipt.builders.find(b => b.symbol === 'mountProductionRidge').remainingOwner, 'C-D-integration');
  assert(receipt.evidence.some(row => row.path.endsWith('q1-ridge-route-capture.json')));
  assert(receipt.chunks.every(c => c.frozenHistoricalStates));
});
