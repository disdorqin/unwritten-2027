import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('K05-4 one PlayCanvas candidate mounts every manifested legacy-domain visual', async ({ browser }) => {
  test.setTimeout(90000);
  const evidenceDir = resolve('.evidence/world-v4/k05-4');
  await mkdir(evidenceDir, { recursive: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?name=旧世界挂载验收', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await expect.poll(() => page.evaluate(() => (window as any).__uw4Slice?.report?.structural?.chunks ?? 0), { timeout: 70000 }).toBe(12);
  const report = await page.evaluate(() => {
    const s = (window as any).__uw4Slice;
    const r = s.loader.report();
    return {
      presenceDomain: s.presence.currentDomain,
      backend: s.host.backend,
      softwareRendering: s.render.software,
      structural: r.structural,
      runtime: r.runtime,
      chunks: r.chunks.map((c: any) => ({ chunkId: c.chunkId, state: c.state, structural: c.structural, runtime: c.runtime, blocked: c.blocked })),
    };
  });
  expect(report.structural).toEqual({ chunks: 12, assets: 39, instances: 39 });
  expect(report.runtime.sceneEntities).toBe(39);
  expect(report.chunks).toHaveLength(12);
  expect(report.chunks.every((chunk: any) => chunk.state !== 'failed')).toBe(true);
  expect(errors).toEqual([]);
  await writeFile(resolve(evidenceDir, 'legacy-world-mount.json'), JSON.stringify({
    verifiedAt: new Date().toISOString(), ...report,
    pageErrors: errors,
    hardwarePerformance: 'not measured by this headless functional test',
  }, null, 2) + '\n');
  await context.close();
});
