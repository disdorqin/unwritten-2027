import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalARegionScene } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import { createRedGeologyState, RED_GEOLOGY_SEQUENCE, stepRedGeology, updateRedGeologyTrayState } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/red-geology-sampling';
import * as THREE from 'three';

test('AX06 red-gravel geology activity supports wrong-feature retry and repeatable three-sample closure', () => {
  let state = createRedGeologyState();
  assert.equal(stepRedGeology(state, 'analyze').outcome, 'ignored');
  state = stepRedGeology(state, 'start').state;
  assert.equal(stepRedGeology(state, 'analyze').outcome, 'retry');
  state = stepRedGeology(state, 'left').state; // lens 0
  assert.equal(stepRedGeology(state, 'analyze').state.sample, 0);
  state = stepRedGeology(state, 'right').state; // lens 1
  state = stepRedGeology(state, 'right').state; // lens 2
  assert.equal(state.lens, RED_GEOLOGY_SEQUENCE[0]);
  state = stepRedGeology(state, 'analyze').state;
  state = stepRedGeology(state, 'left').state;
  state = stepRedGeology(state, 'left').state;
  assert.equal(state.lens, RED_GEOLOGY_SEQUENCE[1]);
  state = stepRedGeology(state, 'analyze').state;
  state = stepRedGeology(state, 'right').state;
  assert.equal(state.lens, RED_GEOLOGY_SEQUENCE[2]);
  state = stepRedGeology(state, 'analyze').state;
  assert.equal(state.status, 'success');
  assert.equal(stepRedGeology(state, 'reset').state.status, 'idle');
  assert.equal(stepRedGeology(stepRedGeology(state, 'reset').state, 'start').state.status, 'active');
  const cancelled = stepRedGeology(state, 'cancel');
  assert.equal(cancelled.outcome, 'cancelled');
  assert.match(cancelled.state.message, /练习已取消/);
  assert.equal(cancelled.state.status, 'idle');
});

test('AX06 actual sample tray is mounted in quarry station and uses disposable local status models', () => {
  const scene = createGoalARegionScene('alien-red-quarry', 8);
  try {
    scene.root.updateMatrixWorld(true);
    const tray = scene.root.getObjectByName('goal-a/red-quarry/ax06-sample-tray');
    assert.ok(tray && (tray as THREE.Group).isGroup);
    for (let i = 0; i < 3; i++) {
      const specimen: THREE.Object3D | undefined = tray.getObjectByName(`ax06-rock-sample-${i}`);
      assert.ok(specimen && (specimen as THREE.Mesh).isMesh);
      assert.equal(specimen.userData.assetDescriptor.owner, 'goal-a');
      assert.ok(tray.getObjectByName(`ax06-sample-light-${i}`));
    }
    updateRedGeologyTrayState(tray as THREE.Group, { status: 'active', sample: 1, lens: 0, message: '' });
    const recorded = tray.getObjectByName('ax06-sample-light-0') as THREE.Mesh;
    assert.equal((recorded.material as THREE.MeshStandardMaterial).emissive.getHexString(), '3d9066');
  } finally { scene.dispose(); }
  assert.equal(scene.isDisposed(), true);
});
