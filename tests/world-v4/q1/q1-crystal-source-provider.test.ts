import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { createQ1CrystalSourceProvider } from '../../../src/client/world-v4/legacy/q1/q1-crystal-source-provider';
import { mountR30CrystalSideArt } from '../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-side-art';
import { mountR30CrystalVestibule } from '../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-vestibule';
import { crystalLocal, crystalRoutePassage } from '../../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-support';
import { crystalCavernToWorld } from '../../../tools/voxel-tavern/town-blockout/underground-crystal-cavern';

test('candidate provider retains original curved route and mounted obstacle predicates in rotated frames', () => {
  const root = new Group();
  const sideArt = mountR30CrystalSideArt(root);
  const vestibule = mountR30CrystalVestibule(root);
  try {
    for (const yaw of [0, 0.7, -2.1]) {
      const frame = { east: 31, north: -98, height: -91, yaw, domainId: 'underground/crystal' };
      const provider = createQ1CrystalSourceProvider({ frame, sideArt, vestibule });
      let accepted = 0;
      let rejected = 0;
      for (let n = -10; n <= 98; n += 2) for (let e = -10; e <= 10; e += 0.5) {
        for (const radius of [0.04, 0.27]) {
          const height = 1.8;
          const world = crystalCavernToWorld(frame, [e, 0, n]);
          const position = crystalLocal(frame, world);
          const local = crystalRoutePassage(position.east, position.north, radius, height);
          const blocked = local && (sideArt.blocks(position.east, position.north, local.floor, radius, height) || vestibule.blocks(position.east, position.north, local.floor, radius, height));
          const actual = provider.passageAt(world, radius, height);
          if (!local || blocked) {
            assert.equal(actual, undefined);
            rejected++;
          } else {
            assert.ok(actual);
            assert.ok(Math.abs(actual.floor - (local.floor + frame.height)) < 1e-9);
            accepted++;
          }
        }
      }
      assert.ok(accepted > 0 && rejected > 0);
      assert.equal(provider.passageAt({ east: NaN, north: 0, height: 0 }, 0.27, 1.8), undefined);
      assert.equal(provider.passageAt({ east: 0, north: 0, height: 0 }, 0, 1.8), undefined);
    }
    // An AABB around a rotated source has corners outside its true predicate.
    // Find such a point from real mounted bounds so broad-phase boxes cannot be
    // accidentally substituted for the original narrow-phase function.
    let foundConservativeCorner = false;
    for (const box of sideArt.bounds) {
      const c = Math.abs(Math.cos(box.angle));
      const s = Math.abs(Math.sin(box.angle));
      const width = box.w * c + box.d * s;
      const depth = box.w * s + box.d * c;
      for (const eastSign of [-1, 1]) for (const northSign of [-1, 1]) {
        const east = box.e + eastSign * width * 0.49;
        const north = box.n + northSign * depth * 0.49;
        if (!sideArt.blocks(east, north, box.y - box.h / 2 + 0.03, 0.001, 0.01)) {
          foundConservativeCorner = true;
        }
      }
      if (foundConservativeCorner) break;
    }
    assert.ok(foundConservativeCorner, 'rotated broad-phase boxes contain non-blocking points');
  } finally {
    sideArt.dispose();
    vestibule.dispose();
  }
});
