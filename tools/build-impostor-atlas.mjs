import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {chromium} from 'playwright';

/**
 * PF02-C offline atlas builder.
 *
 * Renders the real front-ridge vegetation prototypes in a real browser (the
 * bake page lives in `engine-perf-demo`, served by the normal Vite dev server),
 * writes one PNG atlas per prototype and a manifest next to it. Nothing here
 * runs during gameplay: the runtime only consumes the manifest.
 *
 * Usage:
 *   node tools/build-impostor-atlas.mjs [--out assets-source/impostor/front-ridge]
 *     [--port 5212] [--tile 128] [--columns 8] [--elevations 0] [--kinds a,b]
 *
 * Exit code 1 means no usable atlas was produced; the runtime then keeps the
 * simplified 3D path (the documented failure fallback).
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : fallback;
};

const PORT = Number(value('--port', '5212'));
const OUT_DIR = value('--out', 'assets-source/impostor/front-ridge');
const TILE = Number(value('--tile', '128'));
const COLUMNS = Number(value('--columns', '8'));
const ELEVATIONS = value('--elevations', '0').split(',').map(Number);
const KINDS = value('--kinds', '');
const ALPHA_CUTOFF = 0.5;
const DOMAIN = 'front-ridge';
const SPACE = 'front-ridge/south-face';
const MANIFEST_FILE = 'manifest.json';
const SCHEMA = 'town-engine-perf/impostor-manifest@1';
const PAGE_URL = `http://127.0.0.1:${PORT}/town-blockout/engine-perf-demo/impostor.html`;

function fnv1a(buffer) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < buffer.length; i++) {
    hash ^= buffer[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function pngSize(buffer) {
  if (buffer.length < 24) return null;
  const signature = buffer.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') return null;
  return {width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20)};
}

async function waitForServer(url, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function startServer() {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'tools/voxel-tavern', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const ready = await waitForServer(PAGE_URL);
  if (!ready) {
    child.kill();
    throw new Error('vite dev server did not become ready');
  }
  return child;
}

const result = {ok: false, out: OUT_DIR, prototypes: [], problems: [], errors: []};
let server = null;
let browser = null;
try {
  const source = readFileSync('tools/voxel-tavern/town-blockout/front-ridge-vegetation.ts');
  const sourceRevision = `front-ridge-vegetation.ts@${createHash('sha1').update(source).digest('hex').slice(0, 12)}`;
  if (!flag('--no-server')) server = await startServer();
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=d3d11'],
  });
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto(PAGE_URL, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(
    () => window.__impostorReady === true || typeof window.__impostorError === 'string',
    null,
    {timeout: 60000},
  );
  const pageError = await page.evaluate(() => window.__impostorError ?? null);
  if (pageError) throw new Error(pageError);
  const baked = await page.evaluate((options) => window.__impostorBake(options), {
    tileSize: TILE,
    columns: COLUMNS,
    elevations: ELEVATIONS,
    kinds: KINDS ? KINDS.split(',') : undefined,
  });
  if (!Array.isArray(baked) || baked.length === 0) throw new Error('bake returned no prototypes');
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join('; ')}`);

  const outDir = OUT_DIR;
  mkdirSync(outDir, {recursive: true});
  const prototypes = [];
  for (const entry of baked) {
    const dataURL = String(entry.atlasDataURL ?? '');
    const comma = dataURL.indexOf(',');
    if (!dataURL.startsWith('data:image/png;base64,') || comma < 0) {
      result.problems.push(`${entry.key}: bake did not return a PNG data URL`);
      continue;
    }
    const buffer = Buffer.from(dataURL.slice(comma + 1), 'base64');
    const size = pngSize(buffer);
    if (!size) {
      result.problems.push(`${entry.key}: not a PNG`);
      continue;
    }
    const columns = entry.columns ?? COLUMNS;
    const rows = entry.rows ?? ELEVATIONS.length;
    if (size.width !== columns * TILE || size.height !== rows * TILE) {
      result.problems.push(`${entry.key}: atlas is ${size.width}x${size.height}, expected ${columns * TILE}x${rows * TILE}`);
      continue;
    }
    const coverage = (entry.coverage ?? []).map((value) => Number(value));
    if (coverage.length !== columns * rows) {
      result.problems.push(`${entry.key}: coverage length ${coverage.length} != ${columns * rows}`);
      continue;
    }
    if (coverage.some((value) => !(value > 0.01 && value <= 1))) {
      result.problems.push(`${entry.key}: suspicious tile coverage ${coverage.join(',')}`);
      continue;
    }
    if (buffer.length < 1000) {
      result.problems.push(`${entry.key}: atlas PNG too small (${buffer.length} bytes)`);
      continue;
    }
    const atlasFile = `${entry.key}.png`;
    writeFileSync(join(outDir, atlasFile), buffer);
    prototypes.push({
      key: String(entry.key),
      domainId: DOMAIN,
      spaceId: SPACE,
      sourceRevision,
      atlasFile,
      atlasRevision: fnv1a(buffer),
      atlasWidth: size.width,
      atlasHeight: size.height,
      tileSize: TILE,
      columns,
      elevations: (entry.elevations ?? ELEVATIONS).map(Number),
      pivot: entry.pivot ?? {x: 0, y: 0, z: 0},
      bounds: entry.bounds,
      alphaCutoff: ALPHA_CUTOFF,
      lighting: 'view-aligned-neutral',
      colorSpace: 'srgb',
      memoryBytes: Math.round(size.width * size.height * 4 * (4 / 3)),
      coverage,
      note: `baked from ${entry.key} source (${Math.round(entry.triangles ?? 0)} triangles), padding 2px, camera-aligned neutral light, no sun direction`,
    });
    result.prototypes.push({key: entry.key, atlasFile, bytes: buffer.length, width: size.width, height: size.height});
  }
  if (prototypes.length === 0) throw new Error('no prototype passed validation');
  const manifest = {
    schema: SCHEMA,
    version: 1,
    generatedAt: new Date().toISOString(),
    generator: 'tools/build-impostor-atlas.mjs (Playwright + Vite bake page, no runtime dependency)',
    prototypes,
  };
  writeFileSync(join(outDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2), 'utf8');
  result.ok = result.problems.length === 0;
  result.manifest = join(outDir, MANIFEST_FILE);
} catch (error) {
  result.errors.push(error instanceof Error ? error.message : String(error));
} finally {
  try {
    await browser?.close();
  } catch {
    // best effort
  }
  server?.kill();
}

mkdirSync(dirname(join(OUT_DIR, 'x')), {recursive: true});
console.log(JSON.stringify(result, null, 2));
if (!result.ok) {
  console.error('IMPOSTOR ATLAS BAKE FAIL');
  process.exitCode = 1;
} else {
  console.log('IMPOSTOR ATLAS BAKE PASS');
}
