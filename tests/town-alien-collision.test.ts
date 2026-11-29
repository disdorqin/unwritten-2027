import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DomainCollider } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import { isBodyBlocked } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/collision';

const box = (role: DomainCollider['role'], center: readonly [number, number, number], halfExtents: readonly [number, number, number]): DomainCollider => ({ role, center, halfExtents });

test('GA22 collision: body tests use vertical overlap and circular footprint against blocking boxes', () => {
  const colliders = [
    box('support', [0, 0, 0], [10, 1, 10]),
    box('blocker', [0, 1, 0], [0.1, 1, 1]),
  ];
  assert.equal(isBodyBlocked(colliders, 0, 0, 0), true, 'inside the wall');
  assert.equal(isBodyBlocked(colliders, 0.4, 0, 1.3), false, 'outside the circular corner clearance');
  assert.equal(isBodyBlocked(colliders, 0.2, 0, 1.2), true, 'within the player radius of the wall');
  assert.equal(isBodyBlocked(colliders, 0, 2, 0), false, 'the body is fully above the wall');
  assert.equal(isBodyBlocked(colliders, 0, -2, 0), false, 'the body is fully below the wall');
});

test('GA22 collision rejects invalid player dimensions and coordinates', () => {
  assert.throws(() => isBodyBlocked([], Number.NaN, 0, 0), /finite/);
  assert.throws(() => isBodyBlocked([], 0, 0, 0, -0.1), /positive/);
  assert.throws(() => isBodyBlocked([], 0, 0, 0, 0.3, 0), /positive/);
});

test('GA22 collision respects rotated station walls without axis-aligned false blocks', () => {
  const rotatedWall: DomainCollider = {
    role: 'blocker', center: [0, 1, 0], halfExtents: [1, 1, 0.1], yaw: Math.PI / 2,
  };
  assert.equal(isBodyBlocked([rotatedWall], 0, 0, 0.8), true, 'long axis is rotated onto world Z');
  assert.equal(isBodyBlocked([rotatedWall], 0.8, 0, 0), false, 'world-X side remains open');
});
