import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { createWarriorForgePractice } from '../tools/voxel-tavern/town-blockout/town-c-r30-forge-practice';

test('AX04 forge practice is visible, repeatable, and stays local to the A-owned scene', () => {
  const parent = new Group();
  const practice = createWarriorForgePractice(parent);
  try {
    assert.equal(parent.children.length, 1);
    assert.ok(practice.group.getObjectByName('ax04-practice-ingot'));
    assert.equal(practice.group.children.filter((child) => child.name.startsWith('ax04-practice-hit-')).length, 3);
    assert.equal(practice.press('strike').status, 'idle');
    assert.equal(practice.press('start').status, 'active');
    assert.equal(practice.press('strike').step, 0, 'wrong initial temperature retries without advancing');
    assert.equal(practice.press('left').selected, 0);
    const first = practice.press('strike');
    assert.equal(first.step, 1);
    assert.equal(practice.group.getObjectByName('ax04-practice-hit-0')?.visible, true);
    assert.equal(practice.press('right').selected, 1);
    assert.equal(practice.press('strike').step, 2);
    assert.equal(practice.press('right').selected, 2);
    assert.equal(practice.press('strike').status, 'success');
    assert.equal(practice.press('strike').status, 'success');
    assert.equal(practice.press('reset').status, 'idle');
    assert.equal(practice.press('start').status, 'active');
    assert.equal(practice.press('cancel').status, 'idle');
    const descriptor = practice.group.getObjectByName('ax04-practice-ingot')?.userData.assetDescriptor;
    assert.equal(descriptor.owner, 'goal-a');
    assert.equal(descriptor.kind, 'discrete-visual');
    assert.equal(descriptor.resourceOwner, 'goal-a/warrior-city/ax04');
  } finally {
    practice.dispose();
  }
  assert.equal(parent.children.length, 0);
});
