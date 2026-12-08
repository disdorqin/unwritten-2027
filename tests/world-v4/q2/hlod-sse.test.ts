import assert from 'node:assert/strict';
import test from 'node:test';
import { decideHlod, screenSpaceError, visibilitySample } from '../../../src/client/engine/rendering/q2/hlod-sse';

test('Q2-05 SSE follows e*H/(2*d*tan(fovY/2)) and keeps invalid inputs finite-safe', () => {
  const fov = Math.PI / 3;
  const expected = 2 * 1080 / (2 * 100 * Math.tan(fov / 2));
  assert.ok(Math.abs(screenSpaceError(2, 100, fov, 1080) - expected) < 1e-9);
  assert.equal(screenSpaceError(2, 0, fov, 1080), Number.POSITIVE_INFINITY);
  assert.equal(screenSpaceError(2, 100, Number.NaN, 1080), Number.POSITIVE_INFINITY);
  assert.equal(screenSpaceError(-1, 100, fov, 1080), Number.POSITIVE_INFINITY);
});

test('Q2-05 hysteresis and draw-ready gating prevent flicker and hanging parents', () => {
  const ready = { parentReady: true, childrenReady: true };
  assert.equal(decideHlod({ sse: 2.5, current: 'parent', ...ready }), 'parent');
  assert.equal(decideHlod({ sse: 3.1, current: 'parent', ...ready }), 'children');
  assert.equal(decideHlod({ sse: 2.5, current: 'children', ...ready }), 'children');
  assert.equal(decideHlod({ sse: 1.9, current: 'children', ...ready }), 'parent');
  assert.equal(decideHlod({ sse: 4, current: 'parent', parentReady: true, childrenReady: false }), 'hold');
  assert.equal(decideHlod({ sse: 1, current: 'children', parentReady: false, childrenReady: true }), 'hold');
  assert.equal(decideHlod({ sse: Number.NaN, current: 'parent', ...ready }), 'hold');
  assert.equal(decideHlod({ sse: 4, current: 'parent', ...ready, refineAbove: 2, coarsenBelow: 3 }), 'hold');
});

test('Q2-05 visibility sample carries SSE/decision data only, no scheduler or physics mutation', () => {
  const sample = visibilitySample('island', 120, 3, Math.PI / 3, 1080, true, true);
  assert.equal(sample.id, 'island');
  assert.equal(sample.distance, 120);
  assert.ok(sample.sse > 0);
  assert.ok(['parent', 'children', 'hold'].includes(sample.decision));
});

test('room and near/mid/far draw-ready switches preserve the entire ready level through hysteresis', async () => {
  const {createVisualLod} = await import('../../../src/client/engine/rendering/q2/hlod-sse');
  const ready = [true, false, false];
  const members = [0, 1, 2].map(i => [{visible: i === 0}, {visible: i === 0}]);
  const controller = createVisualLod([4, 1, 0].map((worldError, i) => ({
    worldError, members: members[i], drawReady: () => ready[i],
  })), 0, 'dormitory');
  const view = {distance: 2, viewportHeight: 100, verticalFovRadians: Math.PI / 2, visibleRooms: null};
  assert.equal(controller.update(view).level, 0);
  ready[1] = true;
  assert.equal(controller.update(view).level, 1);
  ready[2] = true;
  assert.equal(controller.update(view).level, 2);
  assert.deepEqual(members.map(group => group.map(m => m.visible)), [[false,false], [false,false], [true,true]]);
  assert.equal(controller.update({...view, distance: 20}).level, 2);
  assert.equal(controller.update({...view, distance: 35}).level, 1);
  assert.equal(controller.update({...view, distance: 40, visibleRooms: new Set(['hall'])}).visible, false);
  assert.ok(members.flat().every(m => !m.visible));
  assert.deepEqual(controller.update({...view, distance: 200}), {level: 0, visible: true});
  controller.dispose();
  assert.deepEqual(members.map(group => group.map(m => m.visible)), [[true,true], [false,false], [false,false]]);
});
