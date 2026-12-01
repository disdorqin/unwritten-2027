import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ResourceCache} from '../tools/voxel-tavern/town-blockout/engine-perf/cache/resource-cache.ts';
import {
  VariantSet,
  variantResourceKey,
  variantSlotKey,
  type VariantSlot,
} from '../tools/voxel-tavern/town-blockout/engine-perf/assets/variant-set.ts';
import {
  VariantSwitchController,
  type VariantSwitchResult,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/variant-switch.ts';
import {
  ThreeRenderPort,
  type ThreeHandle,
  type ThreePayload,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-render-port.ts';

type VariantDecision = ReturnType<VariantSet['apply']>;
type AppliedDecision = Extract<VariantDecision, {applied: true}>;
type RejectedDecision = Extract<VariantDecision, {applied: false}>;

function applied(decision: VariantDecision): AppliedDecision {
  if (!decision.applied) throw new Error(`expected applied, got ${decision.reason}`);
  return decision;
}

function rejected(decision: VariantDecision): RejectedDecision {
  if (decision.applied) throw new Error('expected a rejection');
  return decision;
}
function payload(name: string, bytes = 128): ThreePayload {
  const object = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  object.name = name;
  return {object, bytes, owned: true};
}

function lampSlot(): VariantSlot {
  return {
    domainId: 'town',
    assetId: 'tavern-lamp-1',
    stateGroup: 'lamp',
    basePartIds: ['lamp-fixture', 'switch-plate'],
    baseRevision: 'lamp-base-r1',
    initialVariantId: 'off',
    variants: {
      off: {partIds: [], revision: 'lamp-off-r1'},
      on: {partIds: ['bulb-glowing'], revision: 'lamp-on-r1'},
    },
  };
}

function skySlot(): VariantSlot {
  return {
    domainId: 'sky',
    assetId: 'sky-city',
    stateGroup: 'dream',
    basePartIds: ['sky-wall'],
    baseRevision: 'sky-base-r1',
    initialVariantId: 'dream',
    variants: {
      dream: {partIds: ['dream-deck', 'dream-crystals'], revision: 'dream-r1'},
      empty: {partIds: ['empty-clouds'], revision: 'empty-r1'},
    },
  };
}

function oreSlot(): VariantSlot {
  return {
    domainId: 'cave',
    assetId: 'ore-node-7',
    stateGroup: 'ore',
    basePartIds: ['ore-host'],
    baseRevision: 'ore-base-r1',
    initialVariantId: 'intact',
    variants: {
      intact: {partIds: ['ore-crystal'], revision: 'ore-intact-r1'},
      mined: {partIds: ['mined-rubble', 'ore-stain'], revision: 'ore-mined-r1'},
    },
  };
}

function hatchSlot(): VariantSlot {
  return {
    domainId: 'ship',
    assetId: 'hatch-3',
    stateGroup: 'hatch',
    basePartIds: ['hatch-frame', 'hatch-track'],
    baseRevision: 'hatch-base-r1',
    initialVariantId: 'closed',
    variants: {
      closed: {partIds: ['hatch-leaf-closed'], revision: 'hatch-closed-r1'},
      open: {partIds: ['hatch-leaf-open'], revision: 'hatch-open-r1'},
    },
  };
}

function visibleNames(scene: THREE.Scene): string[] {
  return scene.children.filter((child) => child.visible).map((child) => child.name);
}

function stateMessage(slot: VariantSlot, stateId: string, sequence: number) {
  return {
    domainId: slot.domainId,
    assetId: slot.assetId,
    stateGroup: slot.stateGroup,
    stateId,
    sequence,
  };
}

test('variant set rejects stale, unknown and invalid messages without changing the current state', () => {
  const lamp = lampSlot();
  const set = new VariantSet([lamp]);
  const key = variantSlotKey(lamp);
  assert.equal(set.size, 1);
  assert.equal(set.current(key)?.variantId, 'off');
  assert.equal(set.current(key)?.sequence, 0);
  assert.match(variantResourceKey(lamp, 'on'), /bulb-glowing|on-r1/);

  const first = set.apply(stateMessage(lamp, 'on', 1));
  assert.equal(first.applied, true);
  if (!first.applied) throw new Error('unreachable');
  assert.equal(first.changed, true);
  assert.deepEqual(first.activatedPartIds, ['bulb-glowing']);
  assert.deepEqual(first.deactivatedPartIds, []);
  assert.equal(first.baseRevision, 'lamp-base-r1');
  assert.deepEqual(first.basePartIds, ['lamp-fixture', 'switch-plate']);

  const repeated = set.apply(stateMessage(lamp, 'on', 2));
  assert.equal(repeated.applied, true);
  if (!repeated.applied) throw new Error('unreachable');
  assert.equal(repeated.changed, false);
  assert.deepEqual(repeated.activatedPartIds, []);
  assert.deepEqual(repeated.deactivatedPartIds, []);

  const stale = set.apply(stateMessage(lamp, 'off', 1));
  assert.equal(stale.applied, false);
  if (stale.applied) throw new Error('unreachable');
  assert.equal(stale.reason, 'stale-sequence');
  assert.equal(stale.currentSequence, 2);
  assert.equal(stale.currentVariantId, 'on');

  const unknown = set.apply(stateMessage(lamp, 'exploded', 3));
  assert.equal(unknown.applied, false);
  if (unknown.applied) throw new Error('unreachable');
  assert.equal(unknown.reason, 'unknown-variant');
  assert.equal(set.current(key)?.sequence, 2);
  assert.equal(set.current(key)?.variantId, 'on');

  const invalid = set.apply(stateMessage(lamp, 'off', -1));
  assert.equal(invalid.applied, false);
  if (invalid.applied) throw new Error('unreachable');
  assert.equal(invalid.reason, 'invalid-sequence');

  const missing = set.apply({
    domainId: 'town',
    assetId: 'not-a-lamp',
    stateGroup: 'lamp',
    stateId: 'on',
    sequence: 9,
  });
  assert.equal(missing.applied, false);
  if (missing.applied) throw new Error('unreachable');
  assert.equal(missing.reason, 'unknown-slot');

  // Back to off: the diff is the mirror image of the first switch.
  const back = set.apply(stateMessage(lamp, 'off', 4));
  assert.equal(back.applied, true);
  if (!back.applied) throw new Error('unreachable');
  assert.equal(back.changed, true);
  assert.deepEqual(back.activatedPartIds, []);
  assert.deepEqual(back.deactivatedPartIds, ['bulb-glowing']);
});

test('variant set rejects slots with shared part ids or a missing initial variant', () => {
  const base = skySlot();
  assert.throws(
    () =>
      new VariantSet([
        {...base, variants: {dream: {partIds: ['sky-wall'], revision: 'd'}, empty: {partIds: [], revision: 'e'}}},
      ]),
    /declared twice/,
  );
  assert.throws(
    () => new VariantSet([{...base, initialVariantId: 'nightmare'}]),
    /initialVariantId/,
  );
  assert.throws(() => new VariantSet([{...base, baseRevision: ''}]), /baseRevision/);
});

test('a lamp switch builds only the on parts and re-visiting is a cache hit', async () => {
  const scene = new THREE.Scene();
  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const lamp = lampSlot();
  const set = new VariantSet([lamp]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  const builds = new Map<string, number>();
  const build = (id: string) => () => {
    builds.set(id, (builds.get(id) ?? 0) + 1);
    return payload(id);
  };
  controller
    .register(variantSlotKey(lamp), 'off', build('lamp-off'))
    .register(variantSlotKey(lamp), 'on', build('lamp-on'));

  await controller.initialize();
  assert.deepEqual(visibleNames(scene), ['lamp-off']);

  const on = await controller.apply(stateMessage(lamp, 'on', 1));
  assert.ok(on.applied);
  assert.equal(on.changed, true);
  assert.equal(on.rebuilt, true);
  assert.equal(on.cacheHit, false);
  assert.equal(on.switched, true);
  assert.deepEqual(visibleNames(scene), ['lamp-on']);
  assert.equal(builds.get('lamp-on'), 1);
  assert.equal(builds.get('lamp-off'), 1);

  const off = await controller.apply(stateMessage(lamp, 'off', 2));
  assert.equal(off.cacheHit, true);
  assert.equal(off.rebuilt, false);
  assert.equal(off.switched, true);
  assert.deepEqual(visibleNames(scene), ['lamp-off']);
  assert.equal(builds.get('lamp-off'), 1, 'cached payload is reused, not rebuilt');

  const onAgain = await controller.apply(stateMessage(lamp, 'on', 3));
  assert.equal(onAgain.cacheHit, true);
  assert.equal(builds.get('lamp-on'), 1);

  const stale = await controller.apply(stateMessage(lamp, 'off', 2));
  assert.equal(stale.applied, false);
  assert.equal(stale.reason, 'stale-sequence');
  assert.deepEqual(visibleNames(scene), ['lamp-on'], 'stale message must not change what is shown');
  assert.equal(builds.get('lamp-off'), 1);

  const unchanged = await controller.apply(stateMessage(lamp, 'on', 4));
  assert.equal(unchanged.applied, true);
  assert.equal(unchanged.changed, false);
  assert.equal(unchanged.switched, false);
  assert.deepEqual(visibleNames(scene), ['lamp-on']);

  const stats = controller.stats();
  const lampKey = variantSlotKey(lamp);
  assert.deepEqual(Object.keys(stats.buildsByKey).sort(), [`${lampKey}|off`, `${lampKey}|on`]);
  assert.equal(stats.builds, 2);
  assert.equal(stats.cacheHits, 2);
  assert.equal(port.stats().uploads, 2);

  controller.dispose();
  assert.deepEqual(visibleNames(scene), []);
});

test('a resident sky base never rebuilds when dream flips to empty', async () => {
  const scene = new THREE.Scene();
  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const sky = skySlot();
  const set = new VariantSet([sky]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  const built: string[] = [];
  const build = (id: string) => () => {
    built.push(id);
    return payload(id);
  };
  controller
    .register(variantSlotKey(sky), 'dream', build('dream'))
    .register(variantSlotKey(sky), 'empty', build('empty'));

  await controller.initialize();
  const empty = await controller.apply(stateMessage(sky, 'empty', 1));
  assert.equal(empty.changed, true);
  assert.deepEqual(empty.applied ? empty.variantId : null, 'empty');

  // Only variant payloads are ever built; the base revision is bookkeeping for
  // the host's static compiler and must not reach a variant builder.
  assert.deepEqual(built.sort(), ['dream', 'empty']);
  assert.equal(sky.baseRevision, 'sky-base-r1');
  const decisions = controller.stats().buildsByKey;
  const skyKey = variantSlotKey(sky);
  assert.deepEqual(Object.keys(decisions).sort(), [`${skyKey}|dream`, `${skyKey}|empty`]);
  for (const key of Object.keys(decisions)) {
    assert.ok(key.endsWith('|dream') || key.endsWith('|empty'), `${key} must be a variant of the slot`);
  }
  assert.deepEqual(visibleNames(scene), ['empty']);
});

test('harvesting an ore node never touches pick targets or collision proxies', async () => {
  const scene = new THREE.Scene();
  const pickTargets = new THREE.Group();
  pickTargets.name = 'pick-targets';
  const pick = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  pick.name = 'ore-node-7-pick';
  pickTargets.add(pick);
  const collision = new THREE.Group();
  collision.name = 'collision-proxies';
  const collider = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  collider.name = 'ore-node-7-collider';
  collision.add(collider);
  scene.add(pickTargets, collision);

  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const ore = oreSlot();
  const set = new VariantSet([ore]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  controller
    .register(variantSlotKey(ore), 'intact', () => payload('ore-crystal'))
    .register(variantSlotKey(ore), 'mined', () => payload('mined-rubble'));

  await controller.initialize();
  const before = {pick: pickTargets.children.length, collision: collision.children.length, pickParent: pick.parent?.name};

  const mined = await controller.apply(stateMessage(ore, 'mined', 1));
  assert.equal(mined.changed, true);
  assert.deepEqual(visibleNames(scene).sort(), ['mined-rubble', 'pick-targets', 'collision-proxies'].sort());
  assert.equal(pickTargets.children.length, before.pick);
  assert.equal(collision.children.length, before.collision);
  assert.equal(pick.parent?.name, before.pickParent);
  assert.equal(pick.visible, true);
});

test('cycling a hatch reuses cached variants and uploads each payload once', async () => {
  const scene = new THREE.Scene();
  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const hatch = hatchSlot();
  const set = new VariantSet([hatch]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  const builds = new Map<string, number>();
  const build = (id: string) => () => {
    builds.set(id, (builds.get(id) ?? 0) + 1);
    return payload(id);
  };
  const key = variantSlotKey(hatch);
  controller.register(key, 'closed', build('hatch-closed')).register(key, 'open', build('hatch-open'));

  await controller.initialize();
  for (let round = 1; round <= 3; round += 1) {
    const open = await controller.apply(stateMessage(hatch, 'open', round * 2 - 1));
    assert.equal(open.switched, true);
    assert.deepEqual(visibleNames(scene), ['hatch-open']);
    const closed = await controller.apply(stateMessage(hatch, 'closed', round * 2));
    assert.equal(closed.switched, true);
    assert.deepEqual(visibleNames(scene), ['hatch-closed']);
  }
  assert.equal(builds.get('hatch-closed'), 1);
  assert.equal(builds.get('hatch-open'), 1);
  assert.equal(port.stats().uploads, 2);
  assert.equal(controller.stats().cacheHits, 5);
  controller.dispose();
});

test('an async variant superseded by a newer state never flashes', async () => {
  const scene = new THREE.Scene();
  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const hatch = hatchSlot();
  const set = new VariantSet([hatch]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  let resolveOpen: (value: ThreePayload) => void = () => undefined;
  const openPromise = new Promise<ThreePayload>((resolve) => {
    resolveOpen = resolve;
  });
  const key = variantSlotKey(hatch);
  controller
    .register(key, 'closed', () => payload('hatch-closed'))
    .register(key, 'open', () => openPromise);

  await controller.initialize();
  const pending = controller.apply(stateMessage(hatch, 'open', 1));
  await Promise.resolve();
  // The newer authoritative state arrives while the open build is still running.
  const closed = await controller.apply(stateMessage(hatch, 'closed', 2));
  assert.equal(closed.switched, true);
  resolveOpen(payload('hatch-open'));
  const superseded: VariantSwitchResult = await pending;
  assert.equal(superseded.superseded, true);
  assert.equal(superseded.switched, false);
  assert.equal(superseded.reason, 'superseded');
  assert.deepEqual(visibleNames(scene), ['hatch-closed']);
  const openObject = scene.children.find((child) => child.name === 'hatch-open');
  assert.ok(openObject);
  assert.equal(openObject.visible, false, 'a superseded payload must not become visible');
  controller.dispose();
});

test('aborted builds leave the previous variant visible', async () => {
  const scene = new THREE.Scene();
  const cache = new ResourceCache<ThreeHandle>(100_000);
  const port = new ThreeRenderPort({scene});
  const hatch = hatchSlot();
  const set = new VariantSet([hatch]);
  const controller = new VariantSwitchController({set, cache, port, owner: 'fixture'});
  let releaseOpen: (value: ThreePayload) => void = () => undefined;
  let confirmStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    confirmStarted = resolve;
  });
  const key = variantSlotKey(hatch);
  controller
    .register(key, 'closed', () => payload('hatch-closed'))
    .register(key, 'open', () => {
      const pending = new Promise<ThreePayload>((resolve) => {
        releaseOpen = resolve;
      });
      confirmStarted();
      return pending;
    });
  await controller.initialize();
  const pending = controller.apply(stateMessage(hatch, 'open', 1));
  await started;
  controller.dispose();
  releaseOpen(payload('hatch-open'));
  const result = await pending;
  assert.equal(result.reason, 'aborted');
  assert.equal(result.switched, false);
  assert.deepEqual(visibleNames(scene), []);
});

test('cross-domain variant epochs are independent', () => {
  const set = new VariantSet([lampSlot(), skySlot()]);
  const lamp = applied(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'on', sequence: 5}));
  assert.ok(lamp.applied);
  const sky = applied(set.apply({domainId: 'sky', assetId: 'sky-city', stateGroup: 'dream', stateId: 'empty', sequence: 2}));
  assert.ok(sky.applied, 'a high lamp sequence must not stale a different domain');
  const lampAgain = rejected(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'off', sequence: 3}));
  assert.ok(!lampAgain.applied);
  assert.equal(lampAgain.reason, 'stale-sequence');
  assert.equal(set.current(variantSlotKey({domainId: 'sky', assetId: 'sky-city', stateGroup: 'dream'}))?.variantId, 'empty');
});

test('base parts never appear in a transition and the base revision never moves', () => {
  const set = new VariantSet([lampSlot()]);
  const key = variantSlotKey({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp'});
  const on = applied(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'on', sequence: 1}));
  assert.deepEqual(on.basePartIds, ['lamp-fixture', 'switch-plate']);
  assert.equal(on.baseRevision, 'lamp-base-r1');
  assert.deepEqual(on.activatedPartIds, ['bulb-glowing']);
  assert.deepEqual(on.deactivatedPartIds, []);
  const off = applied(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'off', sequence: 2}));
  assert.deepEqual(off.activatedPartIds, []);
  assert.deepEqual(off.deactivatedPartIds, ['bulb-glowing']);
  assert.equal(off.baseRevision, 'lamp-base-r1');
  assert.equal(set.current(key)?.variantId, 'off');
  const collected = [...on.activatedPartIds, ...on.deactivatedPartIds, ...off.activatedPartIds, ...off.deactivatedPartIds];
  assert.ok(collected.every((partId) => !on.basePartIds.includes(partId)), 'base parts must stay out of transitions');
});

test('two state changes in one frame collapse to the latest variant', () => {
  const set = new VariantSet([lampSlot()]);
  set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'on', sequence: 7});
  const off = applied(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'off', sequence: 8}));
  assert.ok(off.applied);
  assert.equal(off.variantId, 'off');
  assert.deepEqual(off.deactivatedPartIds, ['bulb-glowing']);
  const replay = rejected(set.apply({domainId: 'town', assetId: 'tavern-lamp-1', stateGroup: 'lamp', stateId: 'on', sequence: 7}));
  assert.ok(!replay.applied);
  assert.equal(replay.reason, 'stale-sequence');
  assert.equal(set.snapshot().find((entry) => entry.slotKey === off.slotKey)?.variantId, 'off');
});

test('a message for an unknown slot leaves every existing slot untouched', () => {
  const set = new VariantSet([lampSlot()]);
  const before = set.snapshot();
  const decision = rejected(set.apply({domainId: 'void', assetId: 'nothing', stateGroup: 'state', stateId: 'on', sequence: 1}));
  assert.ok(!decision.applied);
  assert.equal(decision.reason, 'unknown-slot');
  assert.deepEqual(set.snapshot(), before);
});
