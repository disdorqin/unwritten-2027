/* J-B01: emit REAL canonical-terrain sidecars for the town domain.
   Samples the 3.x consumer's canonical terrain (outdoorSurfaceAt/outdoorWalkable
   via the opt-in read-only hook) on a grid clipped to each unresolved asset's
   world AABB, then writes schema-v1 collision sidecars in the same raw THREE
   [E,H,-N] convention as the other legacy sidecars.
   This is the "independent terrain/road provider" path sanctioned by control:
   real sampled canonical heights, no invented per-mesh floors. */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.B_CAPTURE_PORT ?? 3187);
const URL = `http://127.0.0.1:${PORT}/tools/voxel-tavern/town-blockout.html?bCapture=1`;
const ASSETS = resolve('assets-source/world-v4/legacy');
const STEP = Number(process.env.B_TERRAIN_STEP ?? 4);
const THICK = 0.6;

const round = (v) => Number(v.toFixed(3));

function loadJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }

function regionsFromRegistry() {
  const reg = loadJson(join(ASSETS, 'town.registry.json'));
  const out = [];
  for (const chunk of reg.chunks) {
    for (const asset of chunk.assets) {
      if (!String(asset.collision.uri).startsWith('unresolved://')) continue;
      const inst = (chunk.instances ?? []).find((i) => i.assetId === asset.assetId);
      if (!inst) throw new Error(`no instance for ${asset.assetId}`);
      const [px, py, pz] = inst.transform.position;
      const [qx, qy, qz, qw] = inst.transform.rotation ?? [0, 0, 0, 1];
      if (qx || qy || qz || qw !== 1) throw new Error(`non-identity rotation on ${asset.assetId}; AABB path invalid`);
      const b = asset.visual.bounds;
      out.push({
        assetId: asset.assetId,
        chunkId: chunk.chunkId,
        eMin: px + b.min[0], eMax: px + b.max[0],
        nMin: py + b.min[1], nMax: py + b.max[1],
        hMin: pz + b.min[2], hMax: pz + b.max[2],
      });
    }
  }
  return out;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto(URL);
await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 150000 });
await page.waitForTimeout(2000); // let the town grid finish warming

const regions = regionsFromRegistry();
console.log('regions', regions.length);

const sampled = await page.evaluate((specs) => {
  const capture = globalThis.__bLegacyCapture;
  const out = {};
  for (const spec of specs) {
    const tiles = [];
    for (let e = spec.eMin; e <= spec.eMax; e += spec.step) {
      for (let n = spec.nMin; n <= spec.nMax; n += spec.step) {
        const t = capture.terrainAt(e, n);
        if (!t || !Number.isFinite(t.height) || !t.walkable) continue;
        tiles.push([e, n, t.height]);
      }
    }
    out[spec.assetId] = tiles;
  }
  return out;
}, regions.map((r) => ({ ...r, step: STEP })));

await browser.close();

const report = { sampledAt: new Date().toISOString(), step: STEP, thickness: THICK, errors, emitted: [], empty: [] };
for (const spec of regions) {
  const tiles = sampled[spec.assetId] ?? [];
  if (tiles.length === 0) { report.empty.push(spec.assetId); continue; }
  const floors = tiles.map(([e, n, h]) => ({
    min: [round(e - STEP / 2), round(h - THICK), round(-(n + STEP / 2))],
    max: [round(e + STEP / 2), round(h), round(-(n - STEP / 2))],
  }));
  const sidecar = {
    schemaVersion: 1,
    assetId: spec.assetId,
    source: 'canonical-3x-terrain-grid',
    note: `Floors sampled from the real mounted 3.x consumer's canonical terrain contract (outdoorSurfaceAt + outdoorWalkable), grid step ${STEP}m, clipped to this asset's world AABB. Real heights only; non-walkable area has no floor by design.`,
    capturedFrom: { entry: 'town-blockout.html', hook: 'bCapture=1 read-only', sampledAt: report.sampledAt, gridStep: STEP },
    floors,
    colliders: [],
  };
  const path = join(ASSETS, 'collision', `uw.${spec.assetId}.collision.json`.replace(/^uw\.uw\./, 'uw.'));
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(sidecar, null, 1) + '\n');
  renameSync(tmp, path);
  report.emitted.push({ assetId: spec.assetId, chunkId: spec.chunkId, floors: floors.length, file: resolve(path) });
}

// register real URIs into the chunk manifests
const byAsset = new Map(report.emitted.map((e) => [e.assetId, e]));
for (const file of ['town-core.chunk.json', 'town-landmark.chunk.json', 'town-street.chunk.json']) {
  const p = join(ASSETS, file);
  const manifest = loadJson(p);
  let changed = 0;
  for (const asset of manifest.assets) {
    if (String(asset.collision.uri).startsWith('unresolved://') && byAsset.has(asset.assetId)) {
      asset.collision.uri = `collision/${byAsset.get(asset.assetId).file.split(/[\\/]/).pop()}`;
      changed++;
    }
  }
  if (changed) { writeFileSync(p, JSON.stringify(manifest, null, 2) + '\n'); }
  console.log(file, 'registered', changed);
}

mkdirSync('assets-source/world-v4/legacy/runtime', { recursive: true });
writeFileSync('assets-source/world-v4/legacy/collision/b-terrain-sidecar-report.json', JSON.stringify(report, null, 2) + '\n');
console.log('EMITTED', report.emitted.map((e) => `${e.assetId}:${e.floors}`).join(' | '));
console.log('EMPTY', report.empty.join(',') || 'none');
if (errors.length) console.log('PAGE_ERRORS', errors.slice(0, 5));
