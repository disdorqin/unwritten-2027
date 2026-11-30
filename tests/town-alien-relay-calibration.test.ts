import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createGoalARegionScene } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import {
  createRelayCalibrationState, RELAY_CALIBRATION_SEQUENCE, stepRelayCalibration,
} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/relay-calibration';

function apply(state: ReturnType<typeof createRelayCalibrationState>, ...actions: Parameters<typeof stepRelayCalibration>[1][]) {
  let current = state;
  const outcomes: string[] = [];
  for (const action of actions) {
    const result = stepRelayCalibration(current, action);
    current = result.state;
    outcomes.push(result.outcome);
  }
  return { state: current, outcomes };
}

test('AX07 relay calibration provides a retryable three-band loop with no persistent state', () => {
  const idle = createRelayCalibrationState();
  assert.equal(idle.status, 'idle');
  assert.equal(stepRelayCalibration(idle, 'lock').outcome, 'ignored');
  const failed = apply(idle, 'start', 'lock'); // default mid-band is wrong for the first high-band stage
  assert.deepEqual(failed.outcomes, ['started', 'retry']);
  assert.equal(failed.state.status, 'active');
  assert.equal(failed.state.locked.length, 0);

  let state = stepRelayCalibration(idle, 'start').state;
  for (const expected of RELAY_CALIBRATION_SEQUENCE) {
    while (state.selected !== expected) state = stepRelayCalibration(state, 'right').state;
    state = stepRelayCalibration(state, 'lock').state;
  }
  assert.equal(state.status, 'success');
  assert.equal(state.locked.length, 3);
  assert.equal(stepRelayCalibration(state, 'lock').outcome, 'ignored');
  assert.equal(stepRelayCalibration(state, 'reset').state.status, 'idle');
  assert.equal(stepRelayCalibration(stepRelayCalibration(idle, 'start').state, 'cancel').state.status, 'idle');
  assert.equal(idle.status, 'idle', 'actions replace frozen state rather than mutating it');
});

test('AX07 relay console has three visible controls and feedback lamps within its existing collision envelope', () => {
  const scene = createGoalARegionScene('alien-signal-relay', 8);
  try {
    scene.root.updateMatrixWorld(true);
    for (let i = 0; i < 3; i++) {
      assert.ok(scene.root.getObjectByName(`relay-frequency-knob-${i}`));
      assert.ok(scene.root.getObjectByName(`relay-frequency-lamp-${i}`));
    }
    assert.ok(scene.root.getObjectByName('relay-calibration-status-strip'));
    const focus = scene.root.getObjectByName('goal-a:silent-signal:relay-station');
    assert.ok(focus);
    const local = new THREE.Vector3(2.3, 0.85, -2.2);
    const consoleOrigin = focus.localToWorld(local);
    const enclosing = scene.colliders.find((box) => box.role === 'blocker'
      && Math.abs(box.center[0] - consoleOrigin.x) < 0.01
      && Math.abs(box.center[1] - consoleOrigin.y) < 0.01);
    assert.ok(enclosing,'original console blocker moves with the actual interior equipment');
    const monitor=scene.root.getObjectByName('kenney-relay-spectrum-monitor') as THREE.Mesh;
    assert.ok(monitor?.isMesh);assert.equal(monitor.geometry.index?.count,522);
    const focusPoint=focus.localToWorld(new THREE.Vector3(2.3,1.34,-2.94));
    const eye=new THREE.Vector3(376.4,consoleOrigin.y+.35+1.65-.85,-343.4);
    const direction=focusPoint.clone().sub(eye),distance=direction.length();
    const ray=new THREE.Raycaster(eye,direction.normalize(),0,distance+.15);
    const hits=ray.intersectObject(scene.root,true);
    assert.ok(hits.length>0&&hits[0]!.distance>distance-.7,'no shell wall between accepted player and console');
  } finally {
    scene.dispose();
    assert.equal(scene.isDisposed(), true);
  }
});
