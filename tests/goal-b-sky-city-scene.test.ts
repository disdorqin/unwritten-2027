import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGoalBSkyCityScene } from '../tools/voxel-tavern/town-blockout/goal-b-sky-city-scene.ts';

test('GB06/07 candidate composes the surveyed Y750 host without changing production routing', () => {
  const candidate = buildGoalBSkyCityScene();
  try {
    assert.equal(candidate.scene.name, 'goal-b-sky-city-candidate');
    assert.deepEqual(candidate.scene.userData, {
      goalB: true, candidateOnly: true, domain: 'sky-city-Y750', authority: false,
    });
    assert.equal(candidate.site.origin.height, 750);
    assert.equal(candidate.scene.children.length, 0, 'the candidate starts hidden like the public ground view');
    candidate.update({ kind: 'summit' }, 0);
    assert.equal(candidate.host.tier(), 'silhouette');
    assert.equal(candidate.scene.children.length, 1);
    candidate.update({ kind: 'city' }, 1 / 60);
    assert.equal(candidate.host.tier(), 'full');
    assert.equal(candidate.scene.children[0]?.name, 'sky-city-site');
    const touchdown = candidate.site.toWorld({ x: -14, y: 0, z: 36 });
    assert.deepEqual(candidate.host.surfaceAt(touchdown.east, touchdown.north, 0, 750),
      { height: 750, kind: 'roof', slopeDegrees: 0, obstacleAhead: 0 });
    const next = candidate.host.step(touchdown, touchdown.east, touchdown.north);
    assert.deepEqual(next, touchdown);
    candidate.update({ kind: 'ground' }, 2 / 60);
    assert.equal(candidate.host.tier(), 'hidden');
    assert.equal(candidate.scene.children.length, 0);
  } finally {
    candidate.dispose(); candidate.dispose();
  }
  assert.equal(candidate.scene.children.length, 0);
  candidate.update({ kind: 'city' }, 1);
  assert.equal(candidate.scene.children.length, 0, 'disposed candidate cannot remount assets');
});
