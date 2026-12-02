import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3, OrthographicCamera, PerspectiveCamera, Vector3} from './helpers/town-three-r183.ts';
import {ThreeVisibility} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/three-visibility';

function box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): Box3 {
  return new Box3(new Vector3(cx - hx, cy - hy, cz - hz), new Vector3(cx + hx, cy + hy, cz + hz));
}

function camera(): PerspectiveCamera {
  const view = new PerspectiveCamera(60, 1, 0.1, 500);
  view.position.set(0, 0, 0);
  view.updateMatrixWorld();
  return view;
}

test('three visibility: frustum test is conservative and fail-open', () => {
  const adapter = new ThreeVisibility();
  const revision = adapter.update(camera());
  assert.equal(adapter.currentRevision, revision);
  const front = adapter.test('front', box(0, 0, -20, 1, 1, 1));
  assert.equal(front.inFrustum, true);
  assert.equal(front.draw, true);
  const behind = adapter.test('behind', box(0, 0, 20, 1, 1, 1));
  assert.equal(behind.inFrustum, false);
  assert.equal(behind.draw, false);
  const sideways = adapter.test('sideways', box(200, 0, -20, 1, 1, 1));
  assert.equal(sideways.draw, false);
  const empty = adapter.test('empty', new Box3());
  assert.equal(empty.draw, true);
  const noCamera = new ThreeVisibility().test('no-camera', box(0, 0, -20, 1, 1, 1));
  assert.equal(noCamera.draw, true);
});

test('three visibility: frustum margin keeps near-edge chunks drawable', () => {
  const view = camera();
  const edge = box(34, 0, -20, 1, 1, 1);
  const strict = new ThreeVisibility();
  strict.update(view);
  assert.equal(strict.test('edge', edge).inFrustum, false);
  const padded = new ThreeVisibility({frustumMargin: 40});
  padded.update(view);
  assert.equal(padded.test('edge', edge).inFrustum, true);
});

test('three visibility: a covering nearer box becomes an occlusion proof', () => {
  const adapter = new ThreeVisibility();
  const wall = box(0, 0, -10, 20, 20, 0.5);
  const revision = adapter.update(camera(), [{id: 'wall', box: wall}]);
  const result = adapter.test('chip', box(0, 0, -20, 0.5, 0.5, 0.5));
  assert.equal(result.inFrustum, true);
  assert.equal(result.occlusion, 'occluded');
  assert.equal(result.occluderId, 'wall');
  assert.equal(result.draw, false);
  assert.equal(result.revision, revision);
  assert.equal(adapter.isVisible('chip', box(0, 0, -20, 0.5, 0.5, 0.5)), false);
  assert.equal(adapter.stats.hidden, 2);
});

test('three visibility: an offset occluder does not cover the target', () => {
  const adapter = new ThreeVisibility();
  adapter.update(camera(), [{id: 'wall', box: box(6, 0, -10, 2, 2, 0.5)}]);
  const result = adapter.test('chip', box(0, 0, -20, 0.5, 0.5, 0.5));
  assert.equal(result.occlusion, 'unknown');
  assert.equal(result.draw, true);
  assert.equal(result.occluderId, undefined);
});

test('three visibility: proofs expire with the revision', () => {
  const adapter = new ThreeVisibility();
  adapter.update(camera(), [{id: 'wall', box: box(0, 0, -10, 20, 20, 0.5)}]);
  const chip = box(0, 0, -20, 0.5, 0.5, 0.5);
  assert.equal(adapter.test('chip', chip).draw, false);
  adapter.update(camera(), []);
  const next = adapter.test('chip', chip);
  assert.equal(next.draw, true);
  assert.equal(next.revision, adapter.currentRevision);
});

test('three visibility: orthographic cameras fall back to frustum only', () => {
  const ortho = new OrthographicCamera(-50, 50, 50, -50, 0.1, 500);
  ortho.position.set(0, 0, 0);
  ortho.updateMatrixWorld();
  const adapter = new ThreeVisibility();
  adapter.update(ortho, [{id: 'wall', box: box(0, 0, -10, 20, 20, 0.5)}]);
  const covered = adapter.test('chip', box(0, 0, -20, 0.5, 0.5, 0.5));
  assert.equal(covered.inFrustum, true);
  assert.equal(covered.occlusion, 'unknown');
  assert.equal(covered.draw, true);
  assert.equal(adapter.test('behind', box(0, 0, 20, 1, 1, 1)).draw, false);
});

test('three visibility: setOccluders rejects malformed entries and self-occlusion', () => {
  const adapter = new ThreeVisibility();
  adapter.update(camera());
  adapter.setOccluders([
    {id: '', box: box(0, 0, -10, 20, 20, 0.5)},
    {id: 'empty', box: new Box3()},
    {id: 'wall', box: box(0, 0, -10, 20, 20, 0.5)},
  ]);
  const self = adapter.test('wall', box(0, 0, -10, 20, 20, 0.5));
  assert.equal(self.occlusion, 'unknown');
  assert.equal(self.draw, true);
});
