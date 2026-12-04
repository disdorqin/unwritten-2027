/* B-R06/R07: build real collision sidecars for A's fixed SHA contract.
   Sources are never invented: (1) real mounted builder userData.floors/colliders from
   the live 3.x consumer; (2) real supportAt samples at an asset's canonical footprint.
   No sidecar is emitted when neither source yields canonical evidence. */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3187';
const CHUNKS = ['town-core.chunk.json', 'town-street.chunk.json', 'town-landmark.chunk.json'];
const OUT = resolve('assets-source/world-v4/legacy/collision');

const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  const supportGroups = await page.evaluate(() => globalThis.__bLegacyCapture.supportData({ limit: 20000 }));

  const unresolved = [];
  for (const file of CHUNKS) {
    const chunk = JSON.parse(readFileSync(resolve('assets-source/world-v4/legacy', file), 'utf8'));
    for (const asset of chunk.assets) {
      if (!String(asset.collision?.uri).startsWith('unresolved://')) continue;
      const module = asset.source?.path?.split('/').pop()?.replace(/\.ts$/, '') ?? '';
      unresolved.push({ asset, chunkId: chunk.chunkId, module });
    }
  }

  const emitted = [];
  const blocked = [];
  for (const { asset, chunkId, module } of unresolved) {
    // Only tavern-surfaces has a directly attributable real mounted group with
    // explicit builder collision. Other town-fill builders expose none.
    const group = module.includes('tavern') ? supportGroups.find(item => item.path === 'Scene/tavern') : undefined;
    if (group && (group.floors.length || group.colliders.length)) {
      const sidecar = {
        schemaVersion: 1,
        assetId: asset.assetId,
        source: 'real-consumer-userData-capture',
        note: 'Explicit floors/colliders read from the mounted legacy builder in the real 3.x viewer; world-space render AABBs. No mesh inference.',
        capturedFrom: { url: url.href, nodePath: group.path, nodeUuid: group.uuid },
        floors: group.floors,
        colliders: group.colliders,
      };
      mkdirSync(OUT, { recursive: true });
      writeFileSync(resolve(OUT, `${asset.assetId}.collision.json`), JSON.stringify(sidecar, null, 2));
      emitted.push({ assetId: asset.assetId, chunkId, floors: group.floors.length, colliders: group.colliders.length, kind: 'real-userData' });
      continue;
    }
    blocked.push({ assetId: asset.assetId, chunkId, module,
      reason: 'Real mounted builder exposes no explicit floors/colliders; terrain sampler remains the canonical footing. Sidecar not invented.' });
  }

  const report = {
    schemaVersion: 1,
    adapter: 'b-collision-sidecars',
    generatedAt: new Date().toISOString(),
    sourceUrl: url.href,
    realGroups: supportGroups.map(item => ({ path: item.path, uuid: item.uuid, floors: item.floors.length, colliders: item.colliders.length })),
    emitted, blocked,
    honestyNote: 'Only tavern-surfaces received a real userData sidecar. Remaining town-fill assets stay unresolved and are NOT declared walkable. A fixed SHA 54889ab30390d96bbffe83863d5be694feebf302 contract.',
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, 'b-sidecar-report.json'), JSON.stringify(report, null, 2));
  console.log('B_COLLISION_SIDECARS', JSON.stringify({ emitted: emitted.length, blocked: blocked.length,
    realGroups: report.realGroups.length }));
} finally {
  await browser.close();
}
