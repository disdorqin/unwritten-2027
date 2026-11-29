import test from 'node:test';
import assert from 'node:assert/strict';
import {warmBySweep} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/shader-warmup';
import type {SweepRendererLike, SweepCameraLike} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/shader-warmup';

type RotationStub = {x: number; y: number; z: number; order: string; set(x: number, y: number, z: number, order?: string): void};

function sweepStubs(overrides: {noRender?: boolean} = {}) {
  const targets: unknown[] = [];
  const disposed: unknown[] = [];
  const calls: Array<{x: number; y: number}> = [];
  const rotation: RotationStub = {
    x: 0.4, y: -1.2, z: 0, order: 'YXZ',
    set(x: number, y: number, z: number, order?: string) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.order = order ?? this.order;
    },
  };
  const camera = {rotation, updateMatrixWorld: () => {}} as unknown as SweepCameraLike;
  const renderer = {
    info: {programs: [] as Array<Record<string, unknown>>},
    render: overrides.noRender ? undefined : (_scene: unknown, cam: SweepCameraLike) => {
      const euler = cam.rotation as RotationStub;
      calls.push({x: euler.x, y: euler.y});
    },
    setRenderTarget: (target: unknown) => {
      targets.push(target);
    },
    getRenderTarget: () => 'previous-target',
  } as unknown as SweepRendererLike;
  return {
    renderer,
    camera,
    rotation,
    targets,
    disposed,
    calls,
    createTarget: () => ({dispose: () => {
      disposed.push('target');
    }}),
  };
}

test('shader sweep: renders every direction into an offscreen target and restores state', async () => {
  const stubs = sweepStubs();
  const stats = await warmBySweep(stubs.renderer, {}, stubs.camera, {steps: 4, pitches: [0.2, -0.2], createTarget: stubs.createTarget, now: () => 0});
  assert.equal(stats.ok, true);
  assert.equal(stats.directions, 8);
  assert.equal(stats.renders, 8);
  assert.equal(stubs.calls.length, 8);
  assert.equal(stats.renderMs.length, 8);
  assert.deepEqual(stubs.calls[0], {x: 0.2, y: 0});
  assert.notEqual(stubs.targets[0], 'previous-target', 'renders into the tiny target');
  assert.equal(stubs.targets.at(-1), 'previous-target', 'previous render target restored');
  assert.equal(stubs.disposed.length, 1, 'offscreen target disposed');
  assert.deepEqual({x: stubs.rotation.x, y: stubs.rotation.y, z: stubs.rotation.z, order: stubs.rotation.order}, {x: 0.4, y: -1.2, z: 0, order: 'YXZ'});
});

test('shader sweep: reports a missing render hook and an exhausted timeout', async () => {
  const broken = sweepStubs({noRender: true});
  const failed = await warmBySweep(broken.renderer, {}, broken.camera, {createTarget: broken.createTarget});
  assert.equal(failed.ok, false);
  assert.match(failed.error ?? '', /renderer\.render/);

  let clock = 0;
  const stubs = sweepStubs();
  const stats = await warmBySweep(stubs.renderer, {}, stubs.camera, {steps: 8, pitches: [0], createTarget: stubs.createTarget, timeoutMs: 5, now: () => (clock += 10)});
  assert.equal(stats.timedOut, true);
  assert.ok(stats.renders < 8);
});
