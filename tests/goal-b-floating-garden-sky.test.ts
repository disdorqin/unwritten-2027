import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Raycaster, RepeatWrapping, Vector3, PerspectiveCamera } from 'three';
import { buildGoalBFloatingGardenSky } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-sky.ts';

test('GB24 deterministic garden sky is visual-only, raycast-free and releases owned GPU resources once', () => {
  const first = buildGoalBFloatingGardenSky();
  const second = buildGoalBFloatingGardenSky();
  const firstPixels = first.texture.image.data as Uint8Array;
  const secondPixels = second.texture.image.data as Uint8Array;
  assert.equal(first.texture.image.width, 512);
  assert.equal(first.texture.image.height, 256);
  assert.equal(first.texture.wrapS, RepeatWrapping, 'equirectangular texture repeats cleanly at the longitude seam');
  assert.deepEqual(firstPixels, secondPixels, 'a fixed build produces identical sky pixels');
  for (let y = 0; y < first.texture.image.height; y += 1) {
    const row: number = y * first.texture.image.width * 4;
    const seam: number = row + (first.texture.image.width - 1) * 4;
    assert.deepEqual([...firstPixels.slice(row, row + 4)], [...firstPixels.slice(seam, seam + 4)]);
  }
  assert.equal(first.shell.frustumCulled, false);
  assert.equal(first.shell.renderOrder, -1000);
  assert.equal(first.group.userData.support, false);
  assert.equal(first.group.userData.collision, false);
  const camera=new PerspectiveCamera(66,1,.06,850);camera.position.set(265,73.65,-289);
  first.fitCamera(camera);
  assert.ok(first.shell.position.distanceTo(camera.position)<1e-6);
  assert.ok(first.shell.scale.x*1600<camera.far);
  const day=buildGoalBFloatingGardenSky(true);
  assert.notDeepEqual(day.texture.image.data,firstPixels);
  day.dispose();

  const hits = new Raycaster(new Vector3(0, 0, 0), new Vector3(0, 1, 0))
    .intersectObject(first.shell, false);
  assert.deepEqual(hits, [], 'visual sky shell cannot intercept a gameplay ray');

  let geometryDisposals = 0;
  let materialDisposals = 0;
  let textureDisposals = 0;
  first.shell.geometry.addEventListener('dispose', () => { geometryDisposals += 1; });
  first.shell.material.addEventListener('dispose', () => { materialDisposals += 1; });
  first.texture.addEventListener('dispose', () => { textureDisposals += 1; });
  first.dispose();
  first.dispose();
  second.dispose();
  assert.equal(first.group.children.length, 0);
  assert.deepEqual([geometryDisposals, materialDisposals, textureDisposals], [1, 1, 1]);
});
