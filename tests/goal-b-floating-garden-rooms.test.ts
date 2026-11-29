import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { buildGoalBFloatingGardenRooms } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-rooms.ts';

const support = (height: number) => (_east: number, _north: number) => height;
const open = () => false;
const loader = { loadAsync: async () => ({ scene: new Group() }) } as never;

test('GB23 registers dome and isles as isolated frozen 512 m room candidates', async () => {
  const rooms = await buildGoalBFloatingGardenRooms({
    dome: { supportAt: support(18), blocked: open },
    isles: { supportAt: support(42), blocked: open },
    loader,
  });
  try {
    assert.deepEqual(rooms.domainIds, ['alien-garden-dome', 'alien-garden-isles']);
    assert.equal(rooms.wireEnabled, false);
    assert.equal(rooms.authority, false);
    assert.equal(rooms.getRoom('alien-garden-dome')?.origin.east, 0);
    assert.equal(rooms.getRoom('alien-garden-isles')?.origin.east, 768);
    assert.deepEqual(rooms.getRoom('alien-garden-dome')?.bounds, { width: 512, depth: 512, maxHeight: 512 });
    assert.deepEqual(rooms.getRoom('alien-garden-isles')?.bounds, { width: 512, depth: 512, maxHeight: 512 });
    assert.notEqual(rooms.getRoom('alien-garden-dome')?.group, rooms.getRoom('alien-garden-isles')?.group);
    assert.deepEqual(rooms.getRoom('alien-garden-dome')?.scene.surfaceAt(208, 192, 18),
      { height: 18, kind: 'canonical-ground' });
    assert.deepEqual(rooms.getRoom('alien-garden-isles')?.scene.surfaceAt(64, 64, 42),
      { height: 42, kind: 'canonical-ground' });
    assert.equal(rooms.getRoom('other-domain'), undefined);
  } finally {
    rooms.dispose(); rooms.dispose();
  }
  assert.equal(rooms.getRoom('alien-garden-dome'), undefined);
  assert.equal(rooms.getRoom('alien-garden-isles'), undefined);
});

test('GB23 room candidate fails closed if either destination has no canonical support', async () => {
  await assert.rejects(() => buildGoalBFloatingGardenRooms({
    dome: { supportAt: () => undefined, blocked: open },
    isles: { supportAt: support(42), blocked: open }, loader,
  }), /Canonical support missing/);
  await assert.rejects(() => buildGoalBFloatingGardenRooms({
    dome: { supportAt: support(18), blocked: open },
    isles: { supportAt: () => undefined, blocked: open }, loader,
  }), /supported Goal-A base sample/);
});
