import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { mountR30PalacePatternPractice } from '../tools/voxel-tavern/town-blockout/town-c-r30-palace-pattern-practice';
import { createTownC2R30PalaceShell } from '../tools/voxel-tavern/town-blockout/town-c2-r30-palace-shell';
import { r30DeepFrames, r30LayerWorld } from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';

test('AX05 side-alcove stone-pattern board is A-owned, sight-gated, repeatable, and does not alter C2 shell geometry', () => {
  const parent = new Group();
  const c2Shell = createTownC2R30PalaceShell();
  const originalChildren = c2Shell.group.children.length;
  const practice = mountR30PalacePatternPractice(parent, r30DeepFrames.minus190,
    (east, north, radius, height) => c2Shell.passageLocal(east, north, radius, height));
  assert.equal(practice.kind, 'ready');
  if (practice.kind !== 'ready') return;
  try {
    assert.equal(c2Shell.group.children.length, originalChildren, 'A practice remains a sibling asset; it does not edit C2-owned palace meshes');
    for (const id of ['ax05-stone-pattern-board', 'ax05-stone-motif-0', 'ax05-lock-indicator-0']) assert.ok(practice.group.getObjectByName(id));
    for (const id of ['ax05-board-frame-top','ax05-motif-crack-0','ax05-motif-double-ridge-0','ax05-motif-whorl-0']) assert.ok(practice.group.getObjectByName(id),`distinct voxel-detail ${id} exists`);
    assert.equal(practice.group.children.filter((child) => child.name.startsWith('ax05-board-frame-')).length,4);
    const foot = { ...practice.world, domainId: 'underground/palace' };
    const press = (action: Parameters<typeof practice.press>[0]) => {
      const result = practice.press(action, foot, true);
      if (result === false) throw new Error(`interaction denied for ${action}`);
      return result;
    };
    assert.equal(practice.press('start', { ...foot, domainId: 'underground/city' }, true), false);
    assert.equal(practice.press('start', foot, false), false);
    assert.equal(press('start').status, 'active');
    assert.equal(press('right').selected, 1);
    assert.equal(press('confirm').slot, 1);
    assert.equal(press('right').selected, 2);
    assert.equal(press('confirm').slot, 2);
    assert.equal(press('left').selected, 1);
    assert.equal(press('left').selected, 0);
    assert.equal(press('confirm').status, 'success');
    assert.ok(Math.abs(practice.group.getObjectByName('ax05-stone-motif-0')!.rotation.z-Math.PI/3)<1e-6,'first solved relief remains visibly rotated into its accepted slot');
    assert.ok(Math.abs(practice.group.getObjectByName('ax05-stone-motif-1')!.rotation.z-2*Math.PI/3)<1e-6,'second solved relief remains visibly rotated into its accepted slot');
    assert.equal(practice.group.getObjectByName('ax05-stone-motif-2')!.rotation.z,0);
    assert.equal(press('reset').status, 'idle');
    for(let i=0;i<3;i++)assert.equal(practice.group.getObjectByName(`ax05-stone-motif-${i}`)!.rotation.z,0,'reset clears every relief orientation');
    assert.equal(press('start').status, 'active');
    assert.equal(press('cancel').status, 'idle');
    assert.equal(practice.group.getObjectByName('ax05-stone-pattern-board')?.userData.assetDescriptor.owner, 'goal-a');
  } finally { practice.dispose(); c2Shell.dispose(); }
  assert.equal(parent.children.length, 0);
  const world = r30LayerWorld(r30DeepFrames.minus190, { east: -4, north: 42, height: -2.4 });
  assert.ok(Number.isFinite(world.east));
});
