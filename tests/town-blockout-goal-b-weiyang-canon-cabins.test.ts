import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBWeiyangMainRing } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring.ts';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';

function worldAtPort(port: { east: number; north: number; yaw: number }, north: number) {
  const theta = port.yaw + Math.PI;
  return { east: port.east - Math.sin(theta) * north, north: port.north + Math.cos(theta) * north };
}

test('five canonical cabins mount on frozen ports with clear walk-in entries', () => {
  const ring = createGoalBWeiyangMainRing();
  const hostBefore = [...ring.group.children];
  const cabins = createGoalBWeiyangCanonCabins(ring);
  try {
    assert.deepEqual(cabins.cabins.map(cabin => cabin.id), ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    assert.deepEqual(cabins.cabins.map(cabin => cabin.label), ['对接环', '舰桥', '广播室', '船长室', '轮机核心']);
    assert.equal(cabins.cabins.filter(cabin => cabin.source === 'legacy-orbital').length, 2);
    assert.equal(cabins.cabins.filter(cabin => cabin.source === 'goal-b-local-fixture').length, 3);

    for (const cabin of cabins.cabins) {
      const walkIn = worldAtPort(cabin.port, .9);
      assert.equal(cabins.floorHeightAt(walkIn.east, walkIn.north, cabin.id), cabin.port.height,
        `${cabin.id} has floor support at its assigned deck`);
      assert.equal(cabins.isWalkable(walkIn.east, walkIn.north, cabin.id), true, `${cabin.id} entry is walkable`);
      assert.equal(cabin.port.clearWidth, 2.28);
      assert.equal(cabin.port.clearHeight, 2.53);
      assert.ok(ring.group.getObjectByName(`goal-b-weiyang-cabin-${cabin.id}`));
    }
    assert.ok(ring.group.getObjectByName('broadcast-frequency-display'));
    assert.ok(ring.group.getObjectByName('reactor-disabled-core'));
    assert.equal(cabins.isWalkable(cabins.cabins[0]!.port.east, cabins.cabins[0]!.port.north, 'docking'), false,
      'the seam exactly at the door plane is not reported as a supported capsule center');
  } finally {
    cabins.dispose();
    cabins.dispose();
  }
  assert.deepEqual(ring.group.children, hostBefore, 'disposing the adapter preserves a caller-owned ring');
  ring.dispose();
});

test('local fixture cabins keep their visual status separate from authority and dispose safely', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const ring = cabins.group;
  assert.ok(ring.getObjectByName('goal-b-weiyang-docking-visual-fixture'));
  assert.ok(ring.getObjectByName('goal-b-weiyang-broadcast-visual-fixture'));
  assert.ok(ring.getObjectByName('goal-b-weiyang-reactor-visual-fixture'));
  assert.equal(ring.getObjectByName('broadcast-frequency-display')?.visible, true);
  assert.equal(ring.getObjectByName('reactor-disabled-core')?.visible, true);
  cabins.dispose();
  assert.equal(ring.parent, null);
  assert.equal(ring.getObjectByName('goal-b-weiyang-cabin-docking'), undefined);
});
