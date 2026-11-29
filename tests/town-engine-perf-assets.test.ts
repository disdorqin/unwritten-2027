import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AssetRegistry,
  VariantStateTracker,
  assetBaseResourceKey,
  assetChunk,
  assetPartKey,
  assetResourceKey,
  boundsCenter,
  boundsSpan,
  boundsVolume,
  describeBoundsIssue,
  validateAssetPart,
  type AssetPartDescriptor,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/asset-descriptor';

function part(overrides: Partial<AssetPartDescriptor> = {}): AssetPartDescriptor {
  return {
    owner: 'world',
    domainId: 'town',
    floorId: 'surface',
    spaceId: 'plaza',
    assetId: 'inn',
    partId: 'wall',
    geometryRev: 'g1',
    materialRev: 'm1',
    transformRev: 't1',
    bounds: {minX: 0, minY: 0, minZ: 0, maxX: 2, maxY: 3, maxZ: 4},
    kind: 'static',
    coverageRequired: true,
    castsShadow: true,
    receivesShadow: true,
    ...overrides,
  };
}

test('identity keys are stable and include space, floor and asset part', () => {
  const descriptor = part();
  const spec = assetPartKey(descriptor);
  assert.equal(spec, JSON.stringify(['world', 'town', 'plaza', 'surface', 'inn', 'wall']));
  assert.equal(assetPartKey({...descriptor}), spec);
  assert.notEqual(assetPartKey({...descriptor, floorId: 'basement'}), spec);
  assert.notEqual(assetPartKey({...descriptor, spaceId: 'crater'}), spec);
});

test('resource keys separate static base from discrete variant state', () => {
  const base = part({kind: 'variant', stateGroup: 'lamp', variantId: 'off', prototypeId: 'p'});
  const on = part({kind: 'variant', stateGroup: 'lamp', variantId: 'on', prototypeId: 'p'});
  assert.equal(assetBaseResourceKey(base), assetBaseResourceKey(on));
  assert.notEqual(assetResourceKey(base), assetResourceKey(on));
  const moved = part({kind: 'variant', stateGroup: 'lamp', variantId: 'off', prototypeId: 'p', transformRev: 't2'});
  assert.notEqual(assetResourceKey(base), assetResourceKey(moved));
  // Re-registering identical content never changes the resource identity.
  assert.equal(assetResourceKey(base), assetResourceKey({...base}));
  const boundToInstance = part({...base, kind: 'instance' as const});
  assert.equal(assetBaseResourceKey({...base, kind: 'instance'}), assetBaseResourceKey(boundToInstance));
});

test('chunks stay distinct for the same XZ on different floors or spaces', () => {
  const upper = assetChunk(part({floorId: 'roof', spaceId: 'building-inn'}), '0/0');
  const lower = assetChunk(part({floorId: 'basement', spaceId: 'building-inn'}), '0/0');
  assert.notEqual(upper.id, lower.id);
  assert.equal(upper.id, 'town/roof/building-inn/0/0');
  assert.equal(upper.domainId, 'town');
  assert.equal(upper.floorId, 'roof');
  assert.equal(upper.spaceId, 'building-inn');
  assert.equal(upper.revision, 'g1.m1.t1');
  assert.equal(upper.west, 0);
  assert.equal(upper.east, 2);
  assert.equal(upper.south, -4);
  assert.equal(upper.north, -0);
  assert.equal(upper.staticGeometry, true);
  assert.equal(assetChunk(part({kind: 'rigid'}), 'cell').staticGeometry, false);
});

test('3D bounds helpers handle span, centre, volume and invalid boxes', () => {
  const bounds = part().bounds;
  assert.deepEqual(boundsSpan(bounds), {width: 2, height: 3, depth: 4});
  assert.deepEqual(boundsCenter(bounds), {x: 1, y: 1.5, z: 2});
  assert.equal(boundsVolume(bounds), 24);
  assert.equal(describeBoundsIssue(bounds), undefined);
  assert.match(describeBoundsIssue({minX: 1, minY: 0, minZ: 0, maxX: 0, maxY: 1, maxZ: 1}) ?? '', /inverted/);
  assert.match(describeBoundsIssue({minX: NaN, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1}) ?? '', /finite/);
});

test('validation reports every missing or inconsistent field', () => {
  assert.deepEqual(validateAssetPart(part()), []);
  const invalid = validateAssetPart(part({owner: ''}));
  assert.ok(invalid.some((issue) => issue.field === 'owner'));
  assert.ok(validateAssetPart(part({kind: 'instance'})).some((issue) => issue.field === 'prototypeId'));
  assert.ok(validateAssetPart(part({kind: 'variant', stateGroup: 'lamp'})).some((issue) => issue.field === 'variantId'));
  assert.deepEqual(validateAssetPart(part({kind: 'instance', prototypeId: 'lamp'})), []);
  assert.deepEqual(validateAssetPart(part({kind: 'variant', stateGroup: 'lamp', variantId: 'on'})), []);
});

test('registry tracks dirty parts by resource revision, not by touch', () => {
  const registry = new AssetRegistry();
  registry.register(part());
  registry.register(part({partId: 'trim'}));
  assert.equal(registry.size, 2);
  assert.deepEqual(registry.list().map((entry) => entry.partId), ['trim', 'wall']);
  assert.deepEqual(registry.drainDirty().map((entry) => entry.partId).sort(), ['trim', 'wall']);
  assert.equal(registry.drainDirty().length, 0);
  // Registering the same content again is not a change.
  registry.register(part());
  assert.equal(registry.drainDirty().length, 0);
  // A material revision bumps the resource key and re-dirties exactly that part.
  registry.register(part({materialRev: 'm2'}));
  assert.deepEqual(registry.drainDirty().map((entry) => entry.partId), ['wall']);
  assert.equal(registry.size, 2);
  assert.equal(registry.remove(part()), true);
  assert.equal(registry.remove(part()), false);
  assert.deepEqual(registry.list().map((entry) => entry.partId), ['trim']);
  assert.equal(registry.nextSequence(), 1);
  assert.equal(registry.nextSequence(), 2);
  registry.clear();
  assert.equal(registry.size, 0);
});

test('registry filters queries and rejects invalid parts loudly', () => {
  const registry = new AssetRegistry();
  registry.register(part({partId: 'wall', kind: 'static'}));
  registry.register(part({partId: 'door', kind: 'rigid', spaceId: 'entrance'}));
  assert.deepEqual(registry.list({kind: 'rigid'}).map((entry) => entry.partId), ['door']);
  assert.deepEqual(registry.list({spaceId: 'plaza'}).map((entry) => entry.partId), ['wall']);
  assert.deepEqual(registry.list({floorId: 'basement'}), []);
  assert.throws(() => registry.register(part({owner: ''})), /invalid asset part/);
});

test('variant tracker rejects stale sequences and reports stale parts per base', () => {
  const tracker = new VariantStateTracker();
  const lamp = part({partId: 'lamp', kind: 'variant', stateGroup: 'lamp', prototypeId: 'lamp', variantId: 'off'});
  const wall = part({partId: 'wall'});
  const sky = part({partId: 'sky', kind: 'variant', stateGroup: 'sky', prototypeId: 'sky', variantId: 'dream'});
  assert.equal(tracker.apply({domainId: 'town', assetId: 'inn', stateGroup: 'lamp', variantId: 'on', sequence: 1}), true);
  assert.equal(tracker.variantOf('town', 'inn', 'lamp'), 'on');
  // The authored lamp still shows 'off' while the authoritative state is 'on'.
  assert.deepEqual(tracker.staleParts([lamp, wall, sky]).map((entry) => entry.partId).sort(), ['lamp', 'sky']);
  assert.equal(tracker.apply({domainId: 'town', assetId: 'inn', stateGroup: 'lamp', variantId: 'off', sequence: 1}), false);
  assert.equal(tracker.apply({domainId: 'town', assetId: 'inn', stateGroup: 'lamp', variantId: 'off', sequence: 2}), true);
  assert.equal(tracker.variantOf('town', 'inn', 'lamp'), 'off');
  assert.equal(tracker.apply({domainId: 'town', assetId: 'inn', stateGroup: 'sky', variantId: 'empty', sequence: 1}), true);
  assert.throws(() => tracker.apply({domainId: 'town', assetId: 'inn', stateGroup: 'lamp', variantId: 'on', sequence: -1}), /sequence/);
  // After the authoritative state returned to 'off' only the sky is stale.
  assert.deepEqual(tracker.staleParts([lamp, wall, sky]).map((entry) => entry.partId).sort(), ['sky']);
  assert.equal(tracker.staleParts([]).length, 0);
  tracker.clear();
  assert.equal(tracker.variantOf('town', 'inn', 'lamp'), undefined);
});

test('kind and revisions are part of resources while identity ignores them', () => {
  const descriptor = part();
  const keys = new Set([
    assetResourceKey(descriptor),
    assetResourceKey({...descriptor, geometryRev: 'g2'}),
    assetResourceKey({...descriptor, transformRev: 't2'}),
    assetResourceKey({...descriptor, kind: 'instance', prototypeId: 'p'}),
  ]);
  assert.equal(keys.size, 4);
  assert.equal(assetPartKey(descriptor), assetPartKey({...descriptor, kind: 'rigid'}));
});
