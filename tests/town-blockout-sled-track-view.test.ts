import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from './helpers/town-three-r183.ts';
import { createTownSnowField, snowFieldTrackCapacity } from '../tools/voxel-tavern/town-blockout/town-snow-field.ts';
import { createSledTrackView } from '../tools/voxel-tavern/town-blockout/town-sled-track-view.ts';

const fieldForTest = () => createTownSnowField({ gridWidth: 3, gridDepth: 3, surfaces: new Uint8Array(9), heightAt: () => 0 });
function positions(view: ReturnType<typeof createSledTrackView>) {
  const g = view.mesh.geometry, p = g.getAttribute('position'), idx = g.getIndex()!;
  return Array.from({length: g.drawRange.count}, (_, i) => {
    const v = idx.getX(i);
    return [p.getX(v), p.getY(v), p.getZ(v)];
  });
}
test('full track history: append at capacity samples only the new straight segment, preserves order', () => {
  const field = fieldForTest();
  let calls = 0;
  const view = createSledTrackView(new Scene(), () => { calls++; return 0; });
  for (let i = 0; i < snowFieldTrackCapacity; i++) field.addTrack(i, 0, i + 1, 0, .55);
  view.sync(field, 0, 0);
  assert.equal(calls, snowFieldTrackCapacity * 12);
  const before = positions(view);
  calls = 0;
  field.addTrack(snowFieldTrackCapacity, 0, snowFieldTrackCapacity + 1, 0, .55);
  view.sync(field, .01, 0);
  assert.equal(calls, 12);
  const after = positions(view);
  assert.deepEqual(after.slice(0, -12), before.slice(12));
  assert.equal(after.length, snowFieldTrackCapacity * 12);
  calls = 0;
  field.update(.25, true);
  view.sync(field, .51, 0);
  assert.equal(calls, 0, 'fading does not resample geometry on stable terrain');
  assert.deepEqual(positions(view), after);
  field.update(400, true);
  view.sync(field, .52, 0);
  assert.equal(view.mesh.visible, false);
  assert.equal(view.mesh.geometry.drawRange.count, 0);
});

test('drift joins rebuild only the adjoining strip and new segment, terrain audit is bounded', () => {
  const field = fieldForTest();
  let calls = 0, elevation = 0;
  const view = createSledTrackView(new Scene(), () => { calls++; return elevation; });
  field.addTrack(0, 0, 1, 0, .55, true);
  view.sync(field, 0, 0);
  const before = positions(view);
  calls = 0;
  field.addTrack(1, 0, 1, 1, .55, true);
  view.sync(field, .01, 0);
  assert.equal(calls, 24);
  assert.notDeepEqual(positions(view).slice(0, 12), before);
  calls = 0; elevation = 1;
  view.sync(field, .02, 1);
  assert.equal(calls, 24);
  assert.ok(positions(view).every(v => v[1] === Math.fround(1.028)));
});

test('legacy ground callback rechecks a full field in bounded slices, not one 19,200-sample frame', () => {
  const field = fieldForTest();
  let calls = 0;
  const view = createSledTrackView(new Scene(), () => { calls++; return 0; });
  for (let i = 0; i < snowFieldTrackCapacity; i++) field.addTrack(i, 0, i + 1, 0, .55);
  view.sync(field, 0);
  calls = 0;
  view.sync(field, .5);
  assert.equal(calls, 64 * 12);
  for (let i = 1; i < 25; i++) {
    calls = 0;
    view.sync(field, .5 + i / 60);
    assert.equal(calls, 64 * 12);
  }
  calls = 0;
  view.sync(field, .92);
  assert.equal(calls, 0);
});
