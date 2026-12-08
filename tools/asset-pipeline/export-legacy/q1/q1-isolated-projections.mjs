// Capture mounted source projections as evidence, without promoting collision authority.
// Run with node --import tsx. Use --write to refresh the checked-in receipt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { summit, crystal } from './q1-isolated-host.mjs';

const output = 'assets-source/world-v4/legacy/q1/collision/q1-isolated-projections.json';
const root = 'tools/voxel-tavern/town-blockout/';
const specs = [
  ['main-summit-wing-rack', 'main-summit-wing-rack.ts', 'frame only; wing cloth remains dynamic'],
  ['cloud-terrace-starport-stone-ring', 'main-summit-cloud-terrace-ring.ts', 'two feet; walkable plinth remains a separate provider'],
  ['r30-crystal-side-trail-rockwork', 'town-c-r30-crystal-side-art.ts', 'conservative local obstacle envelopes'],
  ['r30-crystal-continuous-spine', 'town-c-r30-crystal-support.ts', 'obstacle envelopes only; sampled sloped floor remains a function'],
  ['r30-crystal-vestibule', 'town-c-r30-crystal-vestibule.ts', 'obstacle envelopes; local-space blocking remains authoritative'],
];
const groups = [...summit(), ...crystal()];
const sources = specs.map(([name, source, semantics]) => {
  const instances = groups.filter(group => group.name === name);
  assert.ok(instances.length, name + ' missing');
  for (const group of instances) {
    assert.equal(group.matrixWorld.length, 16);
    assert.equal(group.localColliders.length, group.colliders.length);
    for (const box of [...group.localColliders, ...group.colliders]) {
      assert.ok([...box.min, ...box.max].every(Number.isFinite));
      assert.ok(box.min.every((value, axis) => value < box.max[axis]));
    }
  }
  return { name, sourcePath: root + source,
    sourceBlobSha: execFileSync('git', ['hash-object', root + source], { encoding: 'utf8' }).trim(),
    semantics, instances };
});
const wing = sources[0].instances;
assert.equal(wing.length, 2);
assert.deepEqual(wing[0].matrixWorld, wing[1].matrixWorld);
assert.deepEqual(wing[0].localColliders, wing[1].localColliders);
const receipt = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-isolated-projections.mjs',
  candidateOnly: true,
  mountAllowed: false,
  scope: 'Isolated source hosts, no player session or authoritative domain transition',
  worldBounds: 'Conservative AABBs after one matrixWorld transform. Preserve local envelopes and source provider for rotated or sampled collision.',
  wingRack: 'Two independently mounted nodes have identical transforms and local envelopes. Both instances are recorded; runtime ownership and deduplication require review.',
  sources,
};
if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n');
else assert.deepEqual(receipt, JSON.parse(readFileSync(output, 'utf8')));
console.log(JSON.stringify(sources.map(({name, instances}) => ({name, instances: instances.length, count: instances[0].colliders.length}))));
