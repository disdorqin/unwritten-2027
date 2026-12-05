import assert from 'node:assert/strict';
import test from 'node:test';
import type { Application, GraphicsDevice } from 'playcanvas';
import { FrameSampler, isSoftwareBackend } from '../../src/client/engine/rendering/pipeline';

test('A41 samples engine tick/update/render/GPU/memory separately at frameend and resets cleanly', () => {
  const listeners = new Map<string, () => void>();
  const stats = {
    frameTime: 16.75, cpuUpdateTime: 4.25, cpuRenderTime: 2.5, gpuFrameTime: 3.125,
    drawCallCount: 44, primitiveCount: 128_000, vramTotalBytes: 8_192,
  };
  const profiler = { enabled: false };
  const app = {
    stats,
    graphicsDevice: { gpuProfiler: profiler },
    on: (event: string, callback: () => void) => { listeners.set(event, callback); },
    off: (event: string, callback: () => void) => { if (listeners.get(event) === callback) listeners.delete(event); },
  } as unknown as Application;
  const sampler = new FrameSampler(app);
  assert.equal(profiler.enabled, true);
  listeners.get('frameend')?.();
  const first = sampler.summarize('webgpu', false);
  assert.equal(first.frames, 1);
  assert.equal(first.frameMs.p50, 16.75);
  assert.equal(first.cpuUpdateMs.p50, 4.25);
  assert.equal(first.cpuRenderMs.p50, 2.5);
  assert.equal(first.cpuMs.p50, 4.25, 'compatibility alias is explicitly update CPU, not frame duration');
  assert.equal(first.gpuMs?.p50, 3.125);
  assert.equal(first.draws, 44);
  assert.equal(first.triangles, 128_000);
  assert.equal(first.vramBytes, 8_192);
  assert.equal(first.targetEvaluable, true);

  sampler.reset();
  assert.equal(sampler.summarize('webgpu', false).frames, 0);
  sampler.destroy();
  assert.equal(profiler.enabled, false, 'sampler restores profiler ownership on teardown');
  assert.equal(listeners.has('frameend'), false);
  listeners.get('frameend')?.();
  assert.equal(sampler.summarize('webgpu', false).frames, 0);
});

test('A41 unknown graphics identity remains unevaluable; known software is classified', () => {
  const noIdentity = { renderer: '' } as unknown as GraphicsDevice;
  const software = { renderer: 'ANGLE (Google, Vulkan 1.3, SwiftShader Device)' } as unknown as GraphicsDevice;
  const hardware = { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060)' } as unknown as GraphicsDevice;
  assert.equal(isSoftwareBackend(noIdentity), null);
  assert.equal(isSoftwareBackend(software), true);
  assert.equal(isSoftwareBackend(hardware), false);
});
