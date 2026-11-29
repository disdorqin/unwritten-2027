import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBWeiyangMainRing } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring.ts';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';

function atPort(port: { east: number; north: number; yaw: number }, localNorth: number) {
  const outward = port.yaw + Math.PI;
  return {
    east: port.east - Math.sin(outward) * localNorth,
    north: port.north + Math.cos(outward) * localNorth,
  };
}

test('middle ring connects continuously through all five cabin door thresholds', () => {
  const ring = createGoalBWeiyangMainRing();
  const cabins = createGoalBWeiyangCanonCabins(ring);
  try {
    for (const cabin of cabins.cabins) {
      const maxNorth = 1.2;
      // Start on the annulus just outside its 36 m inner rim; the center lobby
      // is a distinct support area and is not part of this radial threshold path.
      for (let localNorth = -1.5; localNorth <= maxNorth; localNorth += .1) {
        const point = atPort(cabin.port, localNorth);
        const ringWalkable = ring.isWalkable(point.east, point.north, cabin.port.deck);
        const cabinWalkable = cabins.isWalkable(point.east, point.north, cabin.id);
        assert.ok(ringWalkable || cabinWalkable,
          `${cabin.id} threshold drops support at local north ${localNorth.toFixed(1)} m`);
        if (localNorth <= 0) assert.equal(ringWalkable, true, `${cabin.id} ring approach`);
        if (localNorth >= .4) assert.equal(cabinWalkable, true, `${cabin.id} cabin approach`);
      }
      const threshold = atPort(cabin.port, .8);
      assert.equal(cabins.floorHeightAt(threshold.east, threshold.north, cabin.id), cabin.port.height);
      assert.equal(cabins.isWalkable(threshold.east, threshold.north, cabin.id), true);
    }
  } finally {
    cabins.dispose();
    ring.dispose();
  }
});
