import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const evidenceDir = resolve(process.env.JA02_EVIDENCE_DIR ?? '.evidence/g1-tavern-step-diagnostic');

/** Read-only reproduction at the real pose observed by the failed plaza→tavern route.
 * This does not move, teleport, alter permissions, or claim a route pass.
 */
test('G1 tavern stalled capsule diagnostic at observed real route pose', async ({ browser }) => {
  test.setTimeout(45000);
  await mkdir(evidenceDir, { recursive: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  const assetRequests: string[] = [];
  const assetResponses: Array<{ url: string; status: number }> = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/\.glb(?:\?|#|$)/i.test(request.url())) assetRequests.push(request.url()); });
  page.on('response', response => { if (/\.glb(?:\?|#|$)/i.test(response.url())) assetResponses.push({ url: response.url(), status: response.status() }); });
  await page.goto('/?name=G1%E9%85%92%E9%A6%86%E8%AF%8A%E6%96%AD', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => (window as any).__uw4Slice?.presence.currentStatus), { timeout: 30000 }).toBe('connected');
  await expect.poll(() => page.evaluate(() => (window as any).__uw4Slice?.loader.report()?.chunks.some((c: any) => c.chunkId === 'town-core' && c.state === 'mounted')), { timeout: 30000 }).toBe(true);
  const result = await page.evaluate(() => {
    const s = (window as any).__uw4Slice;
    const observed = { east: 156.55398340565998, north: 220.9268020881758, height: 16, yaw: 0 };
    const step = (east: number, north: number, maxDrop: number) => {
      let best: any;
      for (const [de, dn] of [[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]]) {
        const hit = s.support.query({ east: east + de, north: north + dn, heightH: observed.height + .43,
          maxDrop, domainId: 'town' });
        if (hit && (!best || hit.topH > best.topH)) best = hit;
      }
      return best;
    };
    const west = Array.from({ length: 12 }, (_, i) => {
      const distance = (i + 1) * .05;
      const east = observed.east - distance, north = observed.north;
      const ordinary = step(east, north, .89), landing = ordinary ?? step(east, north, 4.43);
      const q = { east, north, radius: .27, standH: observed.height, supportHeight: landing?.topH, domainId: 'town' };
      const atLanding = { ...q, standH: landing?.topH ?? observed.height };
      return { distance, east, north,
        ordinary: ordinary && { topH: ordinary.topH, id: ordinary.canonicalId, colliderId: ordinary.colliderId },
        landing: landing && { topH: landing.topH, id: landing.canonicalId, colliderId: landing.colliderId },
        blockedCurrent: s.support.bodyBlocked(q), blockedLanding: s.support.bodyBlocked(atLanding),
        colliders: s.support.bodyBlockingColliders(q).map((c: any) => ({ id: c.id, canonicalId: c.canonicalId,
          sourceCanonicalId: c.sourceCanonicalId, instanceId: c.instanceId, roomId: c.roomId, layerId: c.layerId,
          bottomH: c.bottomH, topH: c.topH, walkable: c.walkable, footprint: c.footprint, polygon: c.polygon })),
        gates: s.support.bodyBlockingTraversalGates(q),
        surfaces: s.support.bodyBlockingSurfaces(q).map((surface: any) => ({ id: surface.id, domainId: surface.domainId,
          roomId: surface.roomId, layerId: surface.layerId, bounds: surface.bounds })),
        landingBlockers: s.support.bodyBlockingColliders(atLanding).map((c: any) => ({ id: c.id, canonicalId: c.canonicalId,
          sourceCanonicalId: c.sourceCanonicalId, instanceId: c.instanceId, roomId: c.roomId, layerId: c.layerId,
          bottomH: c.bottomH, topH: c.topH, walkable: c.walkable, footprint: c.footprint, polygon: c.polygon })),
        landingGates: s.support.bodyBlockingTraversalGates(atLanding),
        landingSurfaces: s.support.bodyBlockingSurfaces(atLanding).map((surface: any) => ({ id: surface.id, domainId: surface.domainId,
          roomId: surface.roomId, layerId: surface.layerId, bounds: surface.bounds })) };
    });
    return { observed, currentDomain: s.presence.currentDomain, mounted: s.loader.report()?.chunks
      .filter((c: any) => c.state === 'mounted').map((c: any) => c.chunkId), west };
  });
  await writeFile(resolve(evidenceDir, 'observed-pose-west-sweep.json'), JSON.stringify({ result, errors, assetRequests, assetResponses }, null, 2));
  expect(errors).toEqual([]);
  expect(result.currentDomain).toBe('town');
  await context.close();
});
