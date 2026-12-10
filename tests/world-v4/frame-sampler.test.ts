import assert from 'node:assert/strict';
import test from 'node:test';
import type { Application, GraphicsDevice } from 'playcanvas';
import { FrameSampler, isSoftwareBackend, RenderPipeline } from '../../src/client/engine/rendering/pipeline';

test('A41 samples engine tick/update/render/GPU/memory separately at frameend and resets cleanly', () => {
  const listeners = new Map<string, () => void>();
  const stats = {
    frameTime: 16.75, cpuUpdateTime: 4.25, cpuRenderTime: 2.5, gpuFrameTime: 3.125,
    drawCallCount: 44, primitiveCount: 128_000, vramTotalBytes: 8_192, vramTextureBytes: 4_096,
    vramVertexBufferBytes: 2_048, vramIndexBufferBytes: 1_024, vramUniformBufferBytes: 768,
    vramStorageBufferBytes: 256,
  };
  const profiler = { enabled: false };
  const app = {
    stats,
    graphicsDevice: { gpuProfiler: profiler },
    on: (event: string, callback: () => void) => { listeners.set(event, callback); },
    off: (event: string, callback: () => void) => { if (listeners.get(event) === callback) listeners.delete(event); },
  } as unknown as Application;
  const sampler = new FrameSampler(app);
  sampler.setPhase('loading');
  sampler.recordStreamingFrame({ elapsedMs: 1.25, overshootMs: 0.25, completed: 3, failed: 0, pending: 2,
    budget: { samples: 1, completed: 3, failed: 0, p95DrainMs: 1.25, p95OvershootMs: 0.25 } });
  assert.equal(profiler.enabled, true);
  listeners.get('frameend')?.();
  const first = sampler.summarize('webgpu', false);
  assert.deepEqual(sampler.q2Summary(false), first.q2);
  assert.equal(first.frames, 1);
  assert.equal(first.frameMs.p50, 16.75);
  assert.equal(first.cpuUpdateMs.p50, 4.25);
  assert.equal(first.cpuRenderMs.p50, 2.5);
  assert.equal(first.cpuMs.p50, 4.25, 'compatibility alias is explicitly update CPU, not frame duration');
  assert.equal(first.gpuMs?.p50, 3.125);
  assert.equal(first.gpuSamples, 1, 'GPU timings are reported as asynchronous unpaired samples');
  assert.equal(first.draws, 44);
  assert.equal(first.triangles, 128_000);
  assert.equal(first.vramBytes, 8_192);
  assert.equal(first.vramEstimatedBytes, 8_192, 'PlayCanvas VRAM stats are estimates, not hardware allocation proofs');
  assert.deepEqual(first.vramBreakdownEstimatedBytes,
    { textures: 4_096, vertexBuffers: 2_048, indexBuffers: 1_024, uniformBuffers: 768, storageBuffers: 256 },
    'exposes PlayCanvas per-resource-class estimates without relabeling them as physical allocation');
  assert.equal(first.targetEvaluable, true);
  assert.equal(first.q2.frame.phases.loading, 1);
  assert.equal(first.q2.frame.gpu.matched, 0, 'asynchronous GPU timing is not assigned to an unproven frame id');
  assert.equal(first.q2.frame.active.gpuMs, null);
  assert.equal(first.q2.stage.stages.staging?.p50, 8.3, 'fixed histogram conservatively buckets real BudgetQueue drain time');
  assert.equal(first.q2.stage.queueDepth.count, 1);
  assert.match(first.q2.report, /gpuMs: null \(no frame-paired asynchronous GPU samples\)/);

  sampler.reset();
  assert.equal(sampler.summarize('webgpu', false).frames, 0);
  sampler.destroy();
  assert.equal(profiler.enabled, false, 'sampler restores profiler ownership on teardown');
  assert.equal(listeners.has('frameend'), false);
  listeners.get('frameend')?.();
  assert.equal(sampler.summarize('webgpu', false).frames, 0);
});

test('production scheduler summary is computed on demand, not every recorded frame',()=>{
 const app={graphicsDevice:{},on(){},off(){}} as unknown as Application;
 let reads=0;
 const sampler=new FrameSampler(app,()=>({samples:120,completed:7,failed:0,p95DrainMs:1.25,p95OvershootMs:.25+(++reads-1)}));
 for(let i=0;i<600;i++)sampler.recordStreamingFrame({elapsedMs:0,overshootMs:0,completed:0,failed:0,pending:0});
 assert.equal(reads,0);
 const first=sampler.summarize('webgl2',false);assert.equal(reads,1);assert.equal(first.q2.stage.stages.staging?.count,600);
 assert.deepEqual(first.q2.stage.budget,{samples:120,completed:7,failed:0,p95DrainMs:1.25,p95OvershootMs:.25});
 const second=sampler.summarize('webgl2',false);assert.equal(reads,2);assert.equal(second.q2.stage.budget?.p95OvershootMs,1.25);
 sampler.destroy();
});

test('A41 locked PC frameend samples current device draws and zero CPU render on skipped render ticks',()=>{
 const listeners=new Map<string,()=>void>();
 const device={gpuProfiler:{enabled:false},_drawCallsPerFrame:3};
 const stats={frameTime:16,cpuUpdateTime:2,cpuRenderTime:7,drawCallCount:99,primitiveCount:123};
 const app={stats,graphicsDevice:device,on:(event:string,cb:()=>void)=>listeners.set(event,cb),off:(event:string)=>listeners.delete(event)} as unknown as Application;
 const sampler=new FrameSampler(app);
 listeners.get('postrender')?.();listeners.get('frameend')?.();
 const actual=sampler.summarize('webgl2',false);assert.equal(actual.draws,3);assert.equal(actual.cpuRenderMs.p50,7);assert.equal(actual.triangles,null);
 sampler.reset();device._drawCallsPerFrame=0;listeners.get('frameend')?.();
 const idle=sampler.summarize('webgl2',false);assert.equal(idle.draws,0);assert.equal(idle.cpuRenderMs.p50,0);
 sampler.destroy();assert.equal(listeners.size,0);
});
test('A41 unknown graphics identity remains unevaluable; known software is classified', () => {
  const noIdentity = { renderer: '' } as unknown as GraphicsDevice;
  const software = { renderer: 'ANGLE (Google, Vulkan 1.3, SwiftShader Device)' } as unknown as GraphicsDevice;
  const hardware = { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060)' } as unknown as GraphicsDevice;
  assert.equal(isSoftwareBackend(noIdentity), null);
  assert.equal(isSoftwareBackend(software), true);
  assert.equal(isSoftwareBackend(hardware), false);
});

test('A41 overlapping real load activities remain classified as loading until all settle', () => {
  const listeners = new Map<string, () => void>();
  const app = {
    stats: { frameTime: 16, cpuUpdateTime: 4, cpuRenderTime: 2, drawCallCount: 1 },
    graphicsDevice: { gpuProfiler: { enabled: false } },
    on: (event: string, callback: () => void) => { listeners.set(event, callback); },
    off: (event: string, callback: () => void) => { if (listeners.get(event) === callback) listeners.delete(event); },
  } as unknown as Application;
  const sampler = new FrameSampler(app);
  const endStream = sampler.beginLoading();
  const endWarmup = sampler.beginLoading();
  endStream();
  listeners.get('frameend')?.();
  assert.equal(sampler.summarize('test', null).q2.frame.phases.loading, 1,
    'a settled stream cannot hide a still-running shader warmup');
  endWarmup();
  listeners.get('frameend')?.();
  assert.equal(sampler.summarize('test', null).q2.frame.phases.active, 1);
  endWarmup(); // release is idempotent
  sampler.destroy();
});

test('A42 schedules one real PlayCanvas loop render for shader warmup and restores render policy', async () => {
  const listeners = new Map<string, () => void>();
  const app = {
    autoRender: true,
    renderNextFrame: false,
    stats: { cpuRenderTime: 2.75, drawCallCount: 12 },
    graphicsDevice: { renderer: 'test-gpu' },
    scene: { clusteredLightingEnabled: false, lighting: { shadowsEnabled: false }, ambientLight: {}, exposure: 1 },
    on: (event: string, callback: () => void) => { listeners.set(event, callback); },
    off: (event: string, callback: () => void) => { if (listeners.get(event) === callback) listeners.delete(event); },
  } as unknown as Application;
  const pipeline = new RenderPipeline(app, { clusteredLighting: false, shadows: false, dayNight: false, weather: 'none', backend: 'test' });
  const promise = pipeline.warmShaders([{ enabled: true, camera: { enabled: true } } as unknown as import('playcanvas').Entity]);
  assert.equal(app.autoRender, false);
  assert.equal(app.renderNextFrame, true, 'asks the normal PlayCanvas frame loop for one render');
  listeners.get('frameend')?.();
  const result = await promise;
  assert.deepEqual({ status: result.status, cameraCount: result.cameraCount, renderCpuMs: result.renderCpuMs, draws: result.draws },
    { status: 'rendered', cameraCount: 1, renderCpuMs: 2.75, draws: 12 });
  assert.equal(result.q2?.backend, 'unknown', 'unknown graphics-device identity is preserved, not guessed');
  assert.equal(result.q2?.realReady, false);
  assert.equal(app.autoRender, true);
  assert.equal(app.renderNextFrame, false);
  assert.equal(listeners.has('frameend'), false);
  pipeline.destroy();
});

test('A42 destroy aborts queued Q2 evidence after the one-shot frame and restores host state', async () => {
  const listeners = new Map<string, () => void>();
  const app = {
    autoRender: true,
    renderNextFrame: false,
    stats: { cpuRenderTime: 2.75, drawCallCount: 12 },
    graphicsDevice: { isWebGPU: true, isWebGL2: false, renderer: null },
    root: { findComponents: (kind: string) => kind === 'render' ? [{ meshInstances: [{ id: 1,
      material: { id: 1, blendType: 0, alphaTest: 0, hasShaderChunks: false },
      mesh: { vertexBuffer: { format: { elements: [] } } } }] }] : [] },
    scene: { clusteredLightingEnabled: false, lighting: { shadowsEnabled: false }, ambientLight: {}, exposure: 1 },
    on: (event: string, callback: () => void) => { listeners.set(event, callback); },
    off: (event: string, callback: () => void) => { if (listeners.get(event) === callback) listeners.delete(event); },
  } as unknown as Application;
  const pipeline = new RenderPipeline(app, { clusteredLighting: false, shadows: false, dayNight: false, weather: 'none', backend: 'test' });
  let scheduleCalls = 0;
  let pendingSignal: AbortSignal | undefined;
  const promise = pipeline.warmShaders([{ enabled: true, camera: { enabled: true } } as unknown as import('playcanvas').Entity],
    (_id, run, signal) => {
      scheduleCalls += 1;
      if (scheduleCalls === 1) { run(); return Promise.resolve(); }
      pendingSignal = signal;
      return new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
      });
    });
  listeners.get('frameend')?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(scheduleCalls, 2, 'first queued evidence step dispatches a probe, second waits for its async completion');
  pipeline.destroy();
  const result = await promise;
  assert.equal(result.status, 'skipped');
  assert.equal(pendingSignal?.aborted, true, 'destroy aborts the remaining frame-budget work');
  assert.equal(app.autoRender, true);
  assert.equal(app.renderNextFrame, false);
  assert.equal(listeners.has('frameend'), false);
});
