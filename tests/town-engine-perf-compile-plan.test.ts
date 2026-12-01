import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPILE_SKIP_LABELS,
  geometryLayoutKey,
  layoutsCompatible,
  materialSignatureKey,
  planCompile,
  type AttributeLayout,
  type CompileCandidate,
  type GeometryLayout,
  type MaterialSignature,
} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/compile-plan';

const POSITION: AttributeLayout = {name: 'position', itemSize: 3, normalized: false, type: 'Float32Array'};

function material(overrides: Partial<Omit<MaterialSignature, 'key'>> = {}): MaterialSignature {
  const body = {
    type: 'MeshStandardMaterial',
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
    emissive: 0,
    emissiveIntensity: 1,
    roughness: 1,
    metalness: 0,
    map: null,
    normalMap: null,
    emissiveMap: null,
    aoMap: null,
    alphaMap: null,
    custom: false,
    ...overrides,
  };
  return {...body, key: materialSignatureKey(body)};
}

function layout(overrides: Partial<Omit<GeometryLayout, 'key'>> = {}): GeometryLayout {
  const body = {
    attributes: [POSITION],
    indexed: true,
    morphTargets: 0,
    groups: 0,
    instancedAttributes: 0,
    ...overrides,
  };
  return {...body, key: geometryLayoutKey(body)};
}

function candidate(overrides: Partial<CompileCandidate> = {}): CompileCandidate {
  return {
    id: 'a',
    chunkId: 'town/surface/plaza/0/0',
    domainId: 'town',
    floorId: 'surface',
    spaceId: 'plaza',
    kind: 'static',
    material: material(),
    layout: layout(),
    geometryId: 'g-a',
    triangles: 12,
    bytes: 100,
    castsShadow: true,
    receivesShadow: true,
    ...overrides,
  };
}

test('two compatible parts merge into one deterministic batch', () => {
  const plan = planCompile([candidate({id: 'a', geometryId: 'g-a'}), candidate({id: 'b', geometryId: 'g-b'})]);
  assert.equal(plan.batches.length, 1);
  assert.equal(plan.batches[0]!.mode, 'merge');
  assert.deepEqual(plan.batches[0]!.memberIds, ['a', 'b']);
  assert.equal(plan.batches[0]!.triangles, 24);
  assert.equal(plan.drawsBefore, 2);
  assert.equal(plan.drawsAfter, 1);
  assert.equal(plan.savedDraws, 1);
  assert.equal(plan.stats.merged, 2);
  assert.equal(plan.stats.mergeBatches, 1);
  assert.equal(plan.exemptions.length, 0);
});

test('a single part is never merged but stays counted as a draw', () => {
  const plan = planCompile([candidate()]);
  assert.equal(plan.batches.length, 0);
  assert.deepEqual(plan.exemptions, [{id: 'a', reason: 'single-member'}]);
  assert.equal(plan.drawsAfter, 1);
  assert.equal(plan.savedDraws, 0);
  assert.equal(plan.stats.passthrough, 1);
});

test('repeated geometry becomes one InstancedMesh with summed placements', () => {
  const placements: number[][] = [];
  for (let index = 0; index < 4; index += 1) placements.push([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, index, 0, 0, 1]);
  const plan = planCompile([
    candidate({id: 'a', geometryId: 'rock', placements: placements.slice(0, 2)}),
    candidate({id: 'b', geometryId: 'rock', placements: placements.slice(2)}),
  ]);
  assert.equal(plan.batches.length, 1);
  const batch = plan.batches[0]!;
  assert.equal(batch.mode, 'instance');
  assert.equal(batch.placements, 4);
  assert.equal(batch.geometryId, 'rock');
  assert.equal(plan.stats.instanceBatches, 1);
  assert.equal(plan.stats.instancedPlacements, 4);
  assert.equal(plan.stats.mergeBatches, 0);
  assert.equal(plan.drawsAfter, 1);
});

test('incompatible attribute layouts never share one buffer', () => {
  const left = candidate({id: 'a'});
  const right = candidate({id: 'b', layout: layout({indexed: false})});
  assert.equal(layoutsCompatible(left.layout, right.layout), false);
  const plan = planCompile([left, right]);
  assert.equal(plan.batches.length, 0);
  assert.equal(plan.exemptions.length, 2);
});

test('materials that differ in any draw state stay apart', () => {
  for (const overrides of [
    {map: 'tex-a'},
    {vertexColors: true},
    {flatShading: true},
    {custom: true},
    {alphaTest: 0.5},
    {side: 2},
  ] as const) {
    const plan = planCompile([candidate({id: 'a'}), candidate({id: 'b', material: material(overrides)})]);
    assert.equal(plan.batches.length, 0, JSON.stringify(overrides));
    assert.equal(plan.exemptions.length, 2, JSON.stringify(overrides));
  }
});

test('unsafe kinds are exempt with exact reasons', () => {
  const kinds: CompileCandidate['kind'][] = ['rigid', 'visual', 'unknown'];
  for (const kind of kinds) {
    const plan = planCompile([candidate({id: kind, kind}), candidate({id: `${kind}-2`, kind})]);
    assert.equal(plan.exemptions.length, 2, kind);
    assert.ok(plan.exemptions.every((entry) => entry.reason === 'ineligible-kind'), `${kind} -> ineligible-kind`);
  }
  // S2 variant parts compile; switching the visible variant is the host's job.
  const variants = planCompile([
    candidate({id: 'v1', kind: 'variant', geometryId: 'g-v'}),
    candidate({id: 'v2', kind: 'variant', geometryId: 'g-w'}),
  ]);
  assert.equal(variants.batches.length, 1);
  assert.equal(variants.batches[0]!.mode, 'merge');
  const transparent = planCompile([candidate({id: 'a', material: material({transparent: true})})]);
  assert.equal(transparent.exemptions[0]!.reason, 'transparent');
  const morph = planCompile([candidate({id: 'a', layout: layout({morphTargets: 1})})]);
  assert.equal(morph.exemptions[0]!.reason, 'morph');
  const unsupported = planCompile([candidate({id: 'a', layout: layout({groups: 2})})]);
  assert.equal(unsupported.exemptions[0]!.reason, 'multi-material');
  const emptyPlacements = planCompile([candidate({id: 'a', placements: []})]);
  assert.equal(emptyPlacements.exemptions[0]!.reason, 'zero-instances');
});

test('budgets split batches without dropping triangles', () => {
  const members = [0, 1, 2, 3, 4].map((index) => candidate({id: `m${index}`, geometryId: `g-m${index}`}));
  const byMembers = planCompile(members, {maxMembersPerBatch: 2});
  assert.equal(byMembers.batches.length, 2);
  assert.equal(byMembers.exemptions.length, 1);
  assert.equal(byMembers.drawsAfter, 3);
  const triangles = byMembers.batches.reduce((sum, batch) => sum + batch.triangles, 0);
  assert.equal(triangles, 4 * 12);
  const heavy = [0, 1, 2, 3].map((index) => candidate({id: `h${index}`, geometryId: `g-h${index}`, triangles: 40}));
  const byTriangles = planCompile(heavy, {maxTrianglesPerBatch: 100});
  assert.deepEqual(byTriangles.batches.map((batch) => batch.memberIds.length), [2, 2]);
  assert.equal(byTriangles.batches.reduce((sum, batch) => sum + batch.triangles, 0), 160);
});

test('instance placements respect the per-batch cap', () => {
  const placements = (count: number): number[][] => Array.from({length: count}, (_, index) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, index, 0, 0, 1]);
  const plan = planCompile([
    candidate({id: 'a', geometryId: 'rock', placements: placements(5)}),
    candidate({id: 'b', geometryId: 'rock', placements: placements(5)}),
    candidate({id: 'c', geometryId: 'rock', placements: placements(5)}),
  ], {maxInstancesPerBatch: 6});
  assert.equal(plan.batches.length, 3);
  assert.ok(plan.batches.every((batch) => batch.mode === 'instance' && batch.placements === 5));
});

test('different chunks or shadow policies never share a batch', () => {
  const plan = planCompile([
    candidate({id: 'a', geometryId: 'g-0a'}),
    candidate({id: 'b', geometryId: 'g-0b'}),
    candidate({id: 'c', geometryId: 'g-1a', chunkId: 'town/surface/plaza/1/0'}),
    candidate({id: 'd', geometryId: 'g-1b', chunkId: 'town/surface/plaza/1/0'}),
    candidate({id: 'e', geometryId: 'g-2a', castsShadow: false}),
    candidate({id: 'f', geometryId: 'g-2b', castsShadow: false}),
  ]);
  assert.equal(plan.batches.length, 3);
  assert.deepEqual(plan.batches.map((batch) => batch.memberIds.length).sort(), [2, 2, 2]);
  assert.equal(plan.stats.mergeBatches, 3);
});

test('the plan is order independent and byte/triangle totals stay exact', () => {
  const members = [0, 1, 2, 3].map((index) => candidate({id: `p${index}`, geometryId: `g-p${index}`, bytes: 50}));
  const forward = planCompile(members);
  const reversed = planCompile([...members].reverse());
  assert.equal(JSON.stringify(forward), JSON.stringify(reversed));
  assert.equal(forward.triangles, 48);
  assert.equal(forward.bytes, 200);
  assert.equal(forward.stats.candidates, 4);
  assert.equal(forward.stats.merged, 4);
});

test('materials that differ only by base color never share a batch', () => {
  const red = material({color: 0xff0000});
  const green = material({color: 0x00ff00});
  assert.notEqual(red.key, green.key);
  const plan = planCompile([
    candidate({id: 'a', geometryId: 'g-a', material: red}),
    candidate({id: 'b', geometryId: 'g-b', material: green}),
  ]);
  assert.equal(plan.batches.length, 0);
  assert.deepEqual(plan.exemptions.map((entry) => entry.reason).sort(), ['single-member', 'single-member']);
});

test('every skip reason has a human-readable label', () => {
  const reasons = Object.keys(COMPILE_SKIP_LABELS);
  assert.ok(reasons.length >= 15);
  for (const reason of reasons) assert.ok((COMPILE_SKIP_LABELS as Record<string, string>)[reason]!.length > 0);
});
