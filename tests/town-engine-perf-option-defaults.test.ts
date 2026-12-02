import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
  PERF_OPTION_DEFAULTS,
  defineOptionDefaults,
  describeOptionDefaults,
  optionDefaults,
  resetOptionDefaults,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/option-defaults.ts';
import {initialPerfPolicy} from '../tools/voxel-tavern/town-blockout/engine-perf/residency.ts';
import {IMPOSTOR_LOD_RULES} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest.ts';
import {
  planCompile,
  type CompileCandidate,
  type GeometryLayout,
  type MaterialSignature,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/compile-plan.ts';

const MATERIAL: MaterialSignature = {
  key: 'mat:test',
  type: 'standard',
  transparent: false,
  opacity: 1,
  alphaTest: 0,
  side: 0,
  depthWrite: true,
  depthTest: true,
  vertexColors: false,
  flatShading: false,
  toneMapped: true,
  blending: 1,
  color: 0xffffff,
  emissive: 0x000000,
  emissiveIntensity: 1,
  roughness: 1,
  metalness: 0,
  map: null,
  normalMap: null,
  emissiveMap: null,
  aoMap: null,
  alphaMap: null,
  custom: false,
};

const LAYOUT: GeometryLayout = {
  key: 'layout:test',
  attributes: [{name: 'position', itemSize: 3, normalized: false, type: 'float32'}],
  indexed: true,
  morphTargets: 0,
  groups: 0,
  instancedAttributes: 0,
};

function member(id: string): CompileCandidate {
  return {
    id,
    chunkId: 'town/0/0/0/0',
    domainId: 'town',
    floorId: '0',
    spaceId: '0',
    kind: 'static',
    material: MATERIAL,
    layout: LAYOUT,
    geometryId: `geometry-${id}`,
    triangles: 12,
    castsShadow: true,
    receivesShadow: true,
  };
}

test('residency defaults match the residency policy', () => {
  assert.deepEqual(PERF_OPTION_DEFAULTS.residency, {
    near: initialPerfPolicy.near,
    middle: initialPerfPolicy.middle,
    far: initialPerfPolicy.far,
    hysteresis: initialPerfPolicy.hysteresis,
    simulation: initialPerfPolicy.simulation,
  });
});

test('impostor defaults match the manifest LOD rules', () => {
  assert.equal(PERF_OPTION_DEFAULTS.impostor.fullDetailPx, IMPOSTOR_LOD_RULES.fullDetailPx);
  assert.equal(PERF_OPTION_DEFAULTS.impostor.impostorPx, IMPOSTOR_LOD_RULES.impostorPx);
  assert.equal(PERF_OPTION_DEFAULTS.impostor.hysteresis, IMPOSTOR_LOD_RULES.hysteresis);
});

test('compile defaults match the planner: two members are the merge minimum', () => {
  const plan = planCompile([member('a'), member('b')]);
  assert.equal(plan.batches.length, 1);
  assert.equal(plan.batches[0]!.mode, 'merge');
  assert.equal(PERF_OPTION_DEFAULTS.compile.minMergeMembers, 2);
  // A lone candidate stays on the original path, which is what minMergeMembers=2 means.
  assert.equal(planCompile([member('a')]).batches.length, 0);
});

test('the declared compile budgets are the documented numbers', () => {
  assert.deepEqual(PERF_OPTION_DEFAULTS.compile, {
    minMergeMembers: 2,
    maxTrianglesPerBatch: 60000,
    maxMembersPerBatch: 4096,
    maxInstancesPerBatch: 8192,
  });
  assert.equal(PERF_OPTION_DEFAULTS.cellSize, 64);
});

test('defineOptionDefaults overrides one group without touching the others', () => {
  resetOptionDefaults();
  const changed = defineOptionDefaults({residency: {near: 96}, compile: {maxMembersPerBatch: 1024}});
  assert.equal(changed.residency.near, 96);
  assert.equal(changed.residency.middle, PERF_OPTION_DEFAULTS.residency.middle);
  assert.equal(changed.compile.maxMembersPerBatch, 1024);
  assert.equal(changed.compile.minMergeMembers, 2);
  assert.equal(changed.impostor.impostorPx, 32);
  resetOptionDefaults();
});

test('invalid overrides are rejected and leave the previous defaults installed', () => {
  resetOptionDefaults();
  assert.throws(() => defineOptionDefaults({residency: {near: -1}}), RangeError);
  assert.throws(() => defineOptionDefaults({residency: {near: 500}}), RangeError); // near must be < middle
  assert.throws(() => defineOptionDefaults({compile: {maxMembersPerBatch: 1.5}}), RangeError);
  assert.throws(() => defineOptionDefaults({impostor: {hysteresis: 1}}), RangeError);
  assert.throws(() => defineOptionDefaults({cellSize: 0}), RangeError);
  assert.deepEqual(optionDefaults(), PERF_OPTION_DEFAULTS);
});

test('optionDefaults returns the installed frozen value', () => {
  resetOptionDefaults();
  const current = optionDefaults();
  assert.equal(current, PERF_OPTION_DEFAULTS);
  assert.ok(Object.isFrozen(current));
  assert.ok(Object.isFrozen(current.residency));
  assert.ok(Object.isFrozen(current.compile));
  assert.ok(Object.isFrozen(current.impostor));
});

test('describeOptionDefaults is deterministic and covers every group', () => {
  resetOptionDefaults();
  const lines = describeOptionDefaults();
  assert.equal(lines.length, 4);
  assert.match(lines[0]!, /^cellSize 64m$/);
  assert.match(lines[1]!, /residency near 128m/);
  assert.match(lines[2]!, /maxTriangles 60000/);
  assert.match(lines[3]!, /impostor full 96px/);
  assert.deepEqual(describeOptionDefaults(), lines);
});
