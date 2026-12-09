import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const EVIDENCE = resolve(process.env.A42_EVIDENCE_DIR ?? '.evidence/a42-shader-warmup');

test('A42 performs a real one-shot PlayCanvas render after first streamed visual mount', async ({ page }) => {
  test.setTimeout(90_000);
  await mkdir(EVIDENCE, { recursive: true });
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as any).__uw4Perf?.summary), null, { timeout: 20_000 });
  await page.waitForFunction(() => {
    const warmup = (window as any).__uw4Perf?.summary?.().shaderWarmup;
    return warmup?.status === 'rendered';
  }, null, { timeout: 60_000 });
  await page.waitForFunction(() => ((window as any).__uw4Perf.summary().q2.frame.phases.active ?? 0) >= 30, null, { timeout: 20_000 });
  const result = await page.evaluate(() => {
    const summary = (window as any).__uw4Perf.summary();
    return {
      backend: summary.backend,
      software: summary.software,
      shaderWarmup: summary.shaderWarmup,
      postWarmupFrames: summary.frames,
      draws: summary.draws,
      triangles: summary.triangles,
      vramBytes: summary.vramBytes,
      vramEstimatedBytes: summary.vramEstimatedBytes,
      vramBreakdownEstimatedBytes: summary.vramBreakdownEstimatedBytes,
      gpuSamples: summary.gpuSamples,
      residency: summary.residency,
      residencyHistory: summary.residencyHistory,
      assetLoad: summary.assetLoad,
      assetNetwork: summary.assetNetwork,
      support: summary.support,
      world: summary.world,
      q2: { frameCount: summary.q2.frame.frames, activeFrames: summary.q2.frame.phases.active,
        loadingFrames: summary.q2.frame.phases.loading, pairedGpu: summary.q2.frame.gpu,
        stageRecords: summary.q2.stage.records, staging: summary.q2.stage.stages.staging ?? null,
        backendEvidence: summary.q2.capabilities.backendEvidence, assessment: summary.q2.assessment },
    };
  });
  expect(result.shaderWarmup.cameraCount).toBeGreaterThan(0);
  expect(result.shaderWarmup.renderCpuMs).not.toBeNull();
  expect(result.shaderWarmup.q2).toBeDefined();
  expect(['webgl2', 'webgpu', 'unknown']).toContain(result.shaderWarmup.q2.backend);
  expect(result.shaderWarmup.q2.variants).toBeGreaterThanOrEqual(0);
  expect(result.shaderWarmup.q2.ready + result.shaderWarmup.q2.failed + result.shaderWarmup.q2.unverifiable)
    .toBeLessThanOrEqual(result.shaderWarmup.q2.variants);
  expect(result.shaderWarmup.q2.scheduledSteps).toBeGreaterThanOrEqual(0);
  expect(result.shaderWarmup.q2.scheduledSteps).toBeLessThanOrEqual(result.shaderWarmup.q2.variants * 2 + 1);
  expect(result.shaderWarmup.q2.unknownInputCount).toBeGreaterThanOrEqual(result.shaderWarmup.q2.unknownInputs.length);
  expect(result.shaderWarmup.q2.unknownInputs.length).toBeLessThanOrEqual(64);
  expect(result.postWarmupFrames).toBeGreaterThan(0);
  expect(Object.keys(result.vramBreakdownEstimatedBytes)).toEqual(
    ['textures', 'vertexBuffers', 'indexBuffers', 'uniformBuffers', 'storageBuffers']);
  for (const bytes of Object.values(result.vramBreakdownEstimatedBytes) as Array<number | null>) {
    if (bytes !== null) expect(bytes).toBeGreaterThanOrEqual(0);
  }
  expect(result.residency.loadedContainers).toBeGreaterThan(0);
  expect(result.residency.liveInstances).toBeGreaterThan(0);
  expect(result.residency.encodedResourceBytes).toBeGreaterThan(0);
  expect(result.residencyHistory.length).toBeGreaterThan(0);
  expect(result.residencyHistory.length).toBeLessThanOrEqual(120);
  expect(result.residencyHistory.some((event: { kind: string }) => event.kind === 'loaded')).toBe(true);
  expect(result.assetLoad.samples).toBeGreaterThan(0);
  expect(result.assetLoad.succeeded).toBeGreaterThan(0);
  expect(result.assetLoad.p95Ms).toBeGreaterThanOrEqual(0);
  expect(result.assetNetwork.samples).toBeGreaterThanOrEqual(0);
  expect(result.assetNetwork.p95Ms).toBeGreaterThanOrEqual(0);
  expect(result.assetNetwork.sizeOpaque).toBeLessThanOrEqual(result.assetNetwork.samples);
  expect(result.support.colliders).toBeGreaterThan(0);
  expect(result.support.blockers).toBeGreaterThan(0);
  expect(result.world.mounted).toBeGreaterThan(0);
  expect(result.world.sceneEntities).toBeGreaterThan(0);
  expect(result.world.chunkStates.length).toBe(result.world.chunks);
  expect(result.world.chunkStates.some((chunk: { state: string }) => chunk.state === 'mounted')).toBe(true);
  expect(result.q2.frameCount).toBeGreaterThan(0);
  expect(result.q2.activeFrames).toBeGreaterThan(0);
  expect(result.q2.stageRecords).toBeGreaterThan(0);
  expect(result.q2.pairedGpu.matched, 'async GPU values stay unpaired without a proven frame id').toBe(0);
  expect(pageErrors).toEqual([]);
  await writeFile(resolve(EVIDENCE, 'a42-live-render.json'), JSON.stringify({ capturedAt: new Date().toISOString(), result, pageErrors }, null, 2));
  await page.screenshot({ path: resolve(EVIDENCE, 'a42-live-render.png') });
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForFunction(() => !(window as any).__uw4Perf && !(window as any).__uw4Presence && !(window as any).__uw4Slice);
  expect(Boolean(await page.evaluate(() => (window as any).__uw4Perf || (window as any).__uw4Presence || (window as any).__uw4Slice)),
    'pagehide destroys the candidate host and removes host-owned debug globals').toBe(false);
});
