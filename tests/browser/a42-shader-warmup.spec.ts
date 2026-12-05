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
    };
  });
  expect(result.shaderWarmup.cameraCount).toBeGreaterThan(0);
  expect(result.shaderWarmup.renderCpuMs).not.toBeNull();
  expect(result.postWarmupFrames).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
  await writeFile(resolve(EVIDENCE, 'a42-live-render.json'), JSON.stringify({ result, pageErrors }, null, 2));
  await page.screenshot({ path: resolve(EVIDENCE, 'a42-live-render.png') });
});
