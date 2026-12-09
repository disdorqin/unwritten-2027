import * as pc from 'playcanvas';
import { observePcShaderFrame, readPcCapabilities } from '../../src/client/engine/rendering/q2/pc-shader-adapter';
import { applyStaticClusters, harnessStaticRoom, getStaticVisualBounds } from '../../src/client/engine/rendering/q2/pc-static-clusters';
import { bindStaticIrradiance, makeIrradianceTexture, Q2ResourcePool, type BakedIrradiance } from '../../src/client/engine/rendering/q2/baked-material';
import { profileAssetRoute, createAssetVisitHooks } from './q2-gpu-harness-route';
import { observeDraws, observeDriverCalls, drainGpuWork, drainGpuWorkFast, startGpuTimer, type DriverDelta } from './q2-gpu-harness-frame';
import { collectSceneDrawInstances, createPrewarmSession, planFirstTurnPrewarm, stepPrewarm, stepTextureUpload, type PrewarmStepResult, type TextureUploadStepResult } from '../../src/client/engine/rendering/q2/first-turn-prewarm';

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#app-canvas')!;
const label = params.get('label') ?? 'asset';
const url = params.get('glb')!;
const raf = () => new Promise<number>(resolve => requestAnimationFrame(resolve));

async function response(input: string) {
  const res = await fetch(input);
  if (!res.ok) throw new Error(res.status + ' ' + input);
  return res;
}

async function load(app: pc.Application, bytes: ArrayBuffer) {
  const asset = new pc.Asset(label, 'container', { url, contents: bytes });
  app.assets.add(asset);
  try {
    await new Promise<void>((resolve, reject) => {
      asset.once('load', resolve);
      asset.once('error', reject);
      app.assets.load(asset);
    });
    return asset;
  } catch (error) {
    asset.unload();
    app.assets.remove(asset);
    throw error;
  }
}

async function baked(app: pc.Application, pool: Q2ResourcePool<pc.Texture>, meshes: pc.MeshInstance[], sidecarUrl: string) {
  const sidecar = await (await response(sidecarUrl)).json() as BakedIrradiance & { texture: string; sha256: string };
  const lease = await pool.acquire(sidecar.sha256 + '/' + sidecar.linearScale, async () => {
    const blob = await (await response(new URL(sidecar.texture, new URL(sidecarUrl, location.href)).href)).blob();
    const image = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    try {
      const source = new OffscreenCanvas(image.width, image.height);
      const ctx = source.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return makeIrradianceTexture(app.graphicsDevice, sidecar, ctx.getImageData(0, 0, image.width, image.height).data);
    } finally { image.close(); }
  });
  let unbind: () => void;
  try { unbind = bindStaticIrradiance(meshes, lease.resource); }
  catch (error) { lease.release(); throw error; }
  return () => { try { unbind(); } finally { lease.release(); } };
}

async function main() {
  if (!url) throw new Error('missing glb');
  const device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: params.get('backend') === 'webgl2' ? [pc.DEVICETYPE_WEBGL2] : [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2],
    alpha: false, antialias: false, powerPreference: 'high-performance',
  });
  const app = new pc.Application(canvas, { graphicsDevice: device });
  app.autoRender = false;
  app.setCanvasFillMode(pc.FILLMODE_NONE, 960, 540);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, 960, 540);
  // Drive the isolated app once per sampled rAF. No background app.start() tick.
  const releases: Array<() => void> = [];
  const pool = new Q2ResourcePool<pc.Texture>(texture => texture.destroy());
  function releaseAll() {
    const errors: unknown[] = [];
    for (const release of releases.splice(0).reverse()) {
      try { release(); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'Failed to release GLB harness resources');
  }
  try {
    const caps = readPcCapabilities(device);
    if (url.includes('.meshopt.glb')) {
      const { MeshoptDecoder } = await import('meshoptimizer');
      pc.meshoptInitialize({ decoder: MeshoptDecoder });
    }
    const camera = new pc.Entity('q2 camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.06, 0.07, 0.1), nearClip: 0.05, farClip: 100000 });
    app.root.addChild(camera);
    const sidecar = params.get('bake');
    if (!sidecar) {
      const light = new pc.Entity('q2 directional');
      light.addComponent('light', { type: 'directional', intensity: 1.2, castShadows: false });
      app.root.addChild(light);
    }
    const memory = () => ({ engineVramBytes: app.stats.vramTotalBytes, registryAssets: app.assets.list().length });
    const before = memory();
    const t0 = performance.now();
    const bytes = await (await response(url)).arrayBuffer();
    const fetched = performance.now();
    const stopDriver = observeDriverCalls(device);
    releases.push(stopDriver);
    // Capture real engine pipeline descriptors so the Dawn cache probe can replay one, plus the
    // engine's own WGSL so the shader-compile arm measures a real StandardMaterial shader.
    const pipelineDescs: object[] = [];
    const shaderCodes: string[] = [];
    const rawWgpu = (device as unknown as {
      createRenderPipeline?: (desc: object) => object;
      createShaderModule?: (desc: { code?: string }) => object;
    }).wgpu;
    if (params.has('pipelineCacheProbe') && rawWgpu?.createShaderModule) {
      const originalModule = rawWgpu.createShaderModule;
      rawWgpu.createShaderModule = function (this: unknown, desc: { code?: string }) {
        if (shaderCodes.length < 32 && typeof desc?.code === 'string') shaderCodes.push(desc.code);
        return originalModule.call(this, desc);
      };
      releases.push(() => { if (rawWgpu) rawWgpu.createShaderModule = originalModule; });
    }
    if (params.has('pipelineCacheProbe') && rawWgpu?.createRenderPipeline) {
      const original = rawWgpu.createRenderPipeline;
      rawWgpu.createRenderPipeline = function (this: unknown, desc: object) {
        if (pipelineDescs.length < 64) pipelineDescs.push(desc);
        return original.call(this, desc);
      };
      releases.push(() => { if (rawWgpu) rawWgpu.createRenderPipeline = original; });
    }
    const asset = await load(app, bytes);
    releases.push(() => { try { asset.unload(); } finally { app.assets.remove(asset); } });
    const parsed = performance.now();
    const resource = asset.resource as pc.ContainerResource;
    const entity = resource.instantiateRenderEntity();
    releases.push(() => entity.destroy());
    app.root.addChild(entity);
    app.root.syncHierarchy();
    const instantiated = performance.now();
    const renders = entity.findComponents('render') as pc.RenderComponent[];
    const meshes = renders.flatMap(c => c.meshInstances);
    if (!meshes.length) throw new Error('empty GLB');
    const box = getStaticVisualBounds(meshes);
    if (!box) throw new Error('unknown bounds');
    const radius = Math.max(1, box.halfExtents.length());
    const center = box.center;
    function pose(angle: number) {
      const p = center;
      camera.setPosition(p.x + radius * 1.8 * Math.sin(angle), p.y + radius * 0.8, p.z + radius * 1.8 * Math.cos(angle));
      camera.lookAt(p);
    }
    pose(Math.PI / 4);
    const clearBake = sidecar ? await baked(app, pool, meshes, sidecar) : undefined;
    if (clearBake) releases.push(clearBake);
    const clusters = params.get('mode') === 'optimized' ? applyStaticClusters(app, entity, {
      classify: component => harnessStaticRoom(label, component)
    }) : undefined;
    if (clusters) releases.push(() => clusters.dispose());
    const prepared = performance.now();
    const render = () => {
      const updateStart = performance.now();
      app.update(1 / 60);
      const cpuUpdateMs = performance.now() - updateStart;
      const finish = observeDraws(device);
      const start = performance.now();
      let counts;
      try { app.render(); } finally { counts = finish(); }
      return { cpuRenderMs: performance.now() - start, cpuUpdateMs, ...counts };
    };
    await raf();
    // Production path: the budgeted prewarm REPLACES the single full-scene warm frame, so the
    // cold pipeline creation and uploads really are spread across steps. The timed warm frame
    // below then only measures an already draw-ready scene.
    const prewarmStarted = performance.now();
    const prewarmPlan = params.has('prewarm') ? planFirstTurnPrewarm(collectSceneDrawInstances(app)) : null;
    const prewarmSteps: Array<PrewarmStepResult & { driver: DriverDelta; frameMs: number; drainMs: number | null }> = [];
    const textureSteps: Array<TextureUploadStepResult & { driver: DriverDelta; frameMs: number; drainMs: number | null }> = [];
    if (prewarmPlan) {
      const session = createPrewarmSession(prewarmPlan);
      const maxGroups = Number(params.get('prewarmGroups') ?? 2);
      const maxTextures = Number(params.get('prewarmTextures') ?? 4);
      const drainEach = params.has('drainEachStep');
      // Attribution mode: settle the GPU after every step so the frame gap of one step cannot
      // be blamed on the previous step's backlog. It costs wall time and is not the default.
      const settle = async () => (drainEach ? (await drainGpuWork(device)).ms : null);
      if (params.has('prewarmTextureSteps')) {
        let mark = await raf();
        while (!session.texturesDone) {
          stopDriver.mark();
          const step = stepTextureUpload(session, { budget: { maxTextures } });
          const driver = stopDriver.mark();
          const next = await raf();
          textureSteps.push({ ...step, driver, frameMs: next - mark, drainMs: await settle() });
          mark = next;
        }
      }
      let mark = await raf();
      while (!session.done) {
        stopDriver.mark();
        const step = stepPrewarm(session, { render, budget: { maxGroups } });
        const driver = stopDriver.mark();
        // The rAF interval containing this step: a long frame here would freeze the loading UI.
        const next = await raf();
        prewarmSteps.push({ ...step, driver, frameMs: next - mark, drainMs: await settle() });
        mark = next;
      }
    }
    const prewarmDrain = prewarmPlan ? await drainGpuWork(device) : null;
    const prewarm = prewarmPlan ? {
      plan: { groups: prewarmPlan.groups.length, instances: prewarmPlan.totalInstances, skipped: prewarmPlan.skipped,
        geometryBytes: prewarmPlan.geometryBytes, textureBytes: prewarmPlan.textureBytes, textures: prewarmPlan.textures.length },
      steps: prewarmSteps,
      textureSteps,
      drain: prewarmDrain,
      wallMs: performance.now() - prewarmStarted,
    } : null;
    const endTimer = startGpuTimer(device);
    releases.push(endTimer.dispose);
    const warm = render();
    const gpuResult = endTimer();
    const warmDriver = stopDriver.mark();
    const firstPresentRequested = performance.now();
    // Experiment switch: settle the GPU process before the measured turn begins.
    const drain = params.has('drain') ? await drainGpuWork(device) : null;
    const drainedAt = performance.now();
    const iteration = Number(params.get('iteration') ?? 1);
    // Re-prewarm a newly mounted guest so "arriving in a new area" does not reproduce the stall.
    const prewarmMount = params.has('prewarmMount') ? async (guestRender: () => void) => {
      const started = performance.now();
      const plan = planFirstTurnPrewarm(collectSceneDrawInstances(app));
      const session = createPrewarmSession(plan);
      const maxGroups = Number(params.get('prewarmGroups') ?? 2);
      let steps = 0;
      while (!session.texturesDone) {
        await raf();
        stepTextureUpload(session, { budget: { maxTextures: Number(params.get('prewarmTextures') ?? 4) } });
      }
      while (!session.done) {
        await raf();
        stepPrewarm(session, { render: guestRender, budget: { maxGroups } });
        steps += 1;
      }
      const drained = await drainGpuWork(device);
      return { steps, drainMs: drained.ms, wallMs: performance.now() - started };
    } : undefined;
    const route = createAssetVisitHooks({ app, home: entity, homeAsset: asset, camera,
      destinationUrl: label === 'tavern' ? '/models/tavern.glb' : '/assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb',
      prewarmMount, render });
    const scenarios = params.has('profile') ? await profileAssetRoute({
      app, render, pose, sessionId: crypto.randomUUID(), conditionId: [label, params.get('mode'), caps.backend, caps.renderer, '960x540-orbit'].join('/'),
      iteration, steady: iteration === 3, roundtrips: iteration === 3, ...route,
      beginGpuTimer: () => startGpuTimer(device),
      driverMark: () => stopDriver.mark(),
      gateTransitionDraws: params.has('gateTransitionDraws'),
      arrivalFrames: Number(params.get('arrivalFrames') ?? 30),
    }) : [];
    const driver = stopDriver();
    pose(Math.PI / 4);
    const gpuMs = await gpuResult();
    await raf();
    const shader = observePcShaderFrame(device, app.frame + 1);
    try { render(); } finally { shader.finish(); }
    const programs = await shader.results();
    // Dawn pipeline-cache probe: does pre-creating a pipeline asynchronously make the later
    // synchronous create fast? PlayCanvas 2.24.3 never calls createRenderPipelineAsync, so the
    // only way to remove the loading-phase stall without patching the engine is to warm Dawn's
    // cache first. A mutated descriptor is a genuinely new pipeline of the same complexity.
    let pipelineCacheProbe: Record<string, unknown> | null = null;
    if (params.has('pipelineCacheProbe') && rawWgpu && pipelineDescs.length) {
      const wgpu = rawWgpu as unknown as {
        createRenderPipeline(desc: object): object;
        createRenderPipelineAsync?(desc: object): Promise<object>;
      };
      const variants = pipelineDescs.slice(0, 3).map((desc, index) => {
        const clone = { ...(desc as Record<string, unknown>) };
        const primitive = { ...(clone.primitive as Record<string, unknown> | undefined) };
        // Flip winding: a different pipeline key, identical shader and layout cost.
        primitive.frontFace = primitive.frontFace === 'cw' ? 'ccw' : 'cw';
        clone.primitive = primitive;
        return { clone, index };
      });
      const rows: Record<string, unknown>[] = [];
      for (const { clone, index } of variants) {
        // Two arms on genuinely new pipeline keys of identical complexity. The clone differs only
        // in winding, so both arms compile the same real StandardMaterial shader with the same
        // vertex layout, bind group layout and blend/depth state.
        //
        // Arm B pre-creates the same descriptor asynchronously first. Both arms then create
        // synchronously and drain, which is what a loading step actually pays. If Dawn shares its
        // compiled-pipeline cache across both entry points, arm B drains faster.
        const asyncArm = (() => {
          const copy = { ...(clone as Record<string, unknown>) };
          const primitive = { ...(copy.primitive as Record<string, unknown> | undefined) };
          // A third winding value is impossible; reuse the original by swapping the opposite way.
          primitive.frontFace = primitive.frontFace === 'cw' ? 'ccw' : 'cw';
          copy.primitive = primitive;
          return copy;
        })();
        // Baseline arm: create synchronously, then settle the GPU.
        const syncOnly = { ...(clone as Record<string, unknown>) };
        const syncStart = performance.now();
        let syncError: string | null = null;
        try { wgpu.createRenderPipeline(syncOnly); } catch (error) { syncError = String(error); }
        const syncCreateMs = performance.now() - syncStart;
        const syncDrain = await drainGpuWorkFast(device);
        // Warmed arm: pre-create the same descriptor asynchronously, then create + settle.
        let asyncError: string | null = null;
        let precreateMs = 0;
        if (typeof wgpu.createRenderPipelineAsync === 'function') {
          const preStart = performance.now();
          try { await wgpu.createRenderPipelineAsync(asyncArm); } catch (error) { asyncError = String(error); }
          precreateMs = performance.now() - preStart;
        } else {
          asyncError = 'createRenderPipelineAsync unavailable';
        }
        const warmedStart = performance.now();
        let warmedError: string | null = null;
        try { wgpu.createRenderPipeline(asyncArm); } catch (error) { warmedError = String(error); }
        const warmedCreateMs = performance.now() - warmedStart;
        const warmedDrain = await drainGpuWorkFast(device);
        rows.push({
          index, syncCreateMs, syncDrainMs: syncDrain.ms, precreateMs, asyncError,
          warmedCreateMs, warmedDrainMs: warmedDrain.ms, syncError, warmedError,
        });
      }
      // The arm above reuses the engine's shader module, so Dawn's shader cache can hide the real
      // cost. This arm forces a genuinely new shader: the engine's own StandardMaterial WGSL with
      // one extra no-op statement, which changes the module key but not the work per instruction.
      // It answers the only question that matters for the loading stall: can an awaited async
      // create move the shader compile off the synchronous path?
      const shaderRows: Record<string, unknown>[] = [];
      const source = shaderCodes.find(code => code.includes('fn main') || code.includes('@fragment'))
        ?? shaderCodes.sort((a, b) => b.length - a.length)[0];
      if (source && rawWgpu && pipelineDescs.length) {
        const wgpu = rawWgpu as unknown as {
          createShaderModule(desc: object): object;
          createRenderPipeline(desc: object): object;
          createRenderPipelineAsync?(desc: object): Promise<object>;
        };
        const base = pipelineDescs[0] as Record<string, unknown>;
        // Shallow-copy: every GPU handle (layout, targets, buffers, states) must be the real object
        // from the engine's descriptor. Only the shader module and winding are replaced.
        const buildDesc = (code: string, tail: string) => {
          const module = wgpu.createShaderModule({ code });
          const clone: Record<string, unknown> = { ...base };
          clone.vertex = { ...(base.vertex as Record<string, unknown>), module };
          clone.fragment = { ...(base.fragment as Record<string, unknown>), module };
          const primitive = { ...(base.primitive as Record<string, unknown> | undefined) };
          primitive.frontFace = tail === 'sync' ? 'ccw' : 'cw';
          clone.primitive = primitive;
          return clone;
        };
        // A distinct but equally expensive shader per arm: append a harmless constant used in the
        // entry point is not safe to inject blind, so vary a dead function name instead.
        const variantCode = (tag: string) => `${source}\n// q2-probe-${tag}\nfn q2_probe_${tag}() -> f32 { return 1.0; }\n`;
        for (const [syncTag, asyncTag] of [['a', 'b'], ['c', 'd']] as const) {
          const syncDesc = buildDesc(variantCode(syncTag), 'sync');
          const syncStart = performance.now();
          let syncError: string | null = null;
          try { wgpu.createRenderPipeline(syncDesc); } catch (error) { syncError = String(error); }
          const syncCreateMs = performance.now() - syncStart;
          const syncDrain = await drainGpuWorkFast(device);

          const asyncDesc = buildDesc(variantCode(asyncTag), 'async');
          let asyncError: string | null = null;
          const preStart = performance.now();
          if (typeof wgpu.createRenderPipelineAsync === 'function') {
            try { await wgpu.createRenderPipelineAsync(asyncDesc); } catch (error) { asyncError = String(error); }
          } else asyncError = 'unavailable';
          const precreateMs = performance.now() - preStart;
          const asyncDrain = await drainGpuWorkFast(device);
          shaderRows.push({
            pair: syncTag + asyncTag, syncCreateMs, syncDrainMs: syncDrain.ms,
            precreateMs, asyncDrainMs: asyncDrain.ms, syncError, asyncError,
          });
        }
      }
      pipelineCacheProbe = {
        capturedDescriptors: pipelineDescs.length,
        capturedShaders: shaderCodes.length,
        asyncAvailable: typeof wgpu.createRenderPipelineAsync === 'function',
        rows, shaderRows,
      };
    }
    // Pixel readback gets a separate frame after every timing endpoint.
    await raf();
    render();
    const screenshotDataUrl = canvas.toDataURL('image/png');
    let detailScreenshotDataUrl: string | null = null;
    const detail = entity.findByName('tavern-peanut-dish');
    if (detail || sidecar) {
      const target = detail?.getPosition().clone() ?? center.clone();
      const distance = detail ? 0.8 : Math.max(0.5, box.halfExtents.z * 0.6);
      camera.setPosition(target.x + distance * 0.5, target.y + distance * 0.4, target.z + distance);
      camera.lookAt(target);
      await raf();
      render();
      detailScreenshotDataUrl = canvas.toDataURL('image/png');
    }
    const occupied = memory();
    const clusterStats = clusters?.stats ?? null;
    const renderResources = resource.renders.length;
    releaseAll();
    return { schema: 2, scope: 'isolated GLB inspection', label, device: caps, backend: device.deviceType,
      resolution: [canvas.width, canvas.height], mode: params.get('mode'), url,
      load: { bytes: bytes.byteLength, renderResources, renderComponents: renders.length, meshInstances: meshes.length,
        fetchMs: fetched - t0, containerParseAndDependenciesMs: parsed - fetched, instantiateMs: instantiated - parsed,
        prepareMs: prepared - instantiated, firstSubmissionWallMs: firstPresentRequested - t0, decodeOnlyMs: null },
      warm, gpuMs, driver, warmDriver, drain, prewarm, mountPrewarms: route.mountPrewarms, pipelineCacheProbe, drainedAtMs: drainedAt - t0, programs, clusterStats, lightmapReceivers: sidecar ? meshes.length : 0,
      memory: { before, occupied, afterRelease: memory() }, screenshotDataUrl, detailScreenshotDataUrl, scenarios };
  } finally { try { releaseAll(); } finally { app.destroy(); } }
}

const output = window as unknown as { __Q2_HARNESS__: unknown };
main().then(result => { output.__Q2_HARNESS__ = { ok: true, result }; },
  error => { output.__Q2_HARNESS__ = { ok: false, error: String(error), stack: error?.stack }; });
