import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';

const root = process.cwd();
const require = createRequire(import.meta.url);
const { PNG } = require(resolve(dirname(require.resolve('playwright-core/package.json')), 'lib/utilsBundle.js'));
const out = resolve(root, 'artifacts/q2-gpu-harness', new Date().toISOString().replace(/:/g, '-'));
mkdirSync(out, { recursive: true });
const cRef = 'c8531bf1c1537cbef12c19dbd521e3327c1fca2d';
const dRef = '2a18b61f63f28cdd4143b94f2b337d471dbb4731';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const native = 'underground/native-lighting/';
const assets = [
  { label: 'tavern', path: 'assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb' },
  { label: 'forest-isles', path: 'assets-source/world-v4/legacy/runtime/garden/alien-garden-isles.glb' },
  { label: 'shared-tavern-public', path: 'public/models/tavern.glb' },
  { label: 'residence', ref: cRef, path: native + 'r5-city-house-bath/interior-uv2.glb', bake: 'interior-bake.json' },
  { label: 'c-baked-dormitory-uv2', ref: cRef, path: native + 'camp-dormitory/lower-uv2.glb', bake: 'lower-bake.json' },
  { label: 'underground', ref: cRef, path: 'underground/hlod/camp-campus/street.glb', compressed: 'underground/hlod/camp-campus/street.meshopt.glb' },
  { label: 'd-stair', ref: dRef, path: 'space/weiyang-service-r2/stair-entry-landing-lod0.glb' },
];
function prepare(asset, mode) {
  const file = mode === 'optimized' && asset.compressed ? asset.compressed : asset.path;
  if (!asset.ref) return { glb: '/' + file.replace(/^public\//, ''), sha256: hash(readFileSync(resolve(root, file))) };
  const prefix = 'artifacts/q2-gpu-harness/sources/' + asset.ref + '/';
  const read = (tree, relative) => {
    if (relative.startsWith('/') || relative.split('/').includes('..') || relative.includes(':')) throw Error('invalid source ' + relative);
    const bytes = execFileSync('git', ['show', asset.ref + ':' + tree + '/world-v4/' + relative], { maxBuffer: 64 << 20 });
    const dest = resolve(root, prefix, relative);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    return bytes;
  };
  const bytes = read('public/models', file);
  const directory = posix.dirname(file);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const uris = [...(gltf.buffers ?? []), ...(gltf.images ?? [])].map(item => item.uri).filter(uri => uri && !uri.startsWith('data:'));
  for (const uri of new Set(uris)) read('public/models', posix.join(directory, decodeURIComponent(uri)));
  const info = { glb: '/' + prefix + file, sha256: hash(bytes) };
  if (asset.bake) {
    const relative = posix.join(directory, asset.bake);
    const sidecar = JSON.parse(read('assets-source', relative));
    const png = read('public/models', posix.join(directory, sidecar.texture));
    if (sidecar.uv2Sha256 !== info.sha256 || sidecar.sha256 !== hash(png)) throw Error('sidecar hash mismatch');
    info.bake = '/' + prefix + relative;
  }
  return info;
}

function compare(a, b) {
  const x = PNG.sync.read(a);
  const y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) throw Error('frame sizes differ');
  let changed = 0, foreground = 0, maxDelta = 0, sum = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    let delta = 0;
    for (let k = 0; k < 4; k++) {
      const diff = Math.abs(x.data[i+k] - y.data[i+k]);
      delta = Math.max(delta, diff);
      sum += diff;
    }
    if (delta) changed++;
    if ([0,1,2].some(k => x.data[i+k] !== x.data[k])) foreground++;
    maxDelta = Math.max(delta, maxDelta);
  }
  return { changedPixels: changed, pixels: x.width*x.height, foregroundPixelsRelativeToCorner: foreground,
    maxChannelDelta: maxDelta, meanAbsoluteChannelDelta: sum / x.data.length };
}

const selected = process.env.Q2_ASSETS?.split(',') ?? assets.map(a => a.label);
if (selected.some(label => !assets.some(a => a.label === label))) throw Error('unknown Q2_ASSETS label');
const requested = process.env.Q2_BACKEND ?? 'auto';
const sourceFiles = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'src/client/engine/rendering/q2', 'src/client/engine/diagnostics/q2', 'tools/voxel-tavern/q2-gpu-harness*'], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
const sourceDigest = hash(Buffer.from(sourceFiles.map(file => file + ':' + hash(readFileSync(file))).join('\n')));
const iterations = Number(process.env.Q2_ITERATIONS ?? 1);
if (!Number.isInteger(iterations) || iterations <= 0) throw Error('invalid Q2_ITERATIONS');
const server = await createServer({ configFile: false, root, optimizeDeps: { include: ['playcanvas', 'meshoptimizer'] },
  server: { host: '127.0.0.1', port: Number(process.env.Q2_HARNESS_PORT ?? 3199), strictPort: true, watch: null }, logLevel: 'error' });
const report = { handoff: 'a12732045', head: execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  sourceDigest, requestedBackend: requested, localTimeUtc: new Date().toISOString(), sourceScope: 'isolated inspection; fresh browser profile per sample; OS/driver caches uncontrolled',
  results: [], comparisons: [] };
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  for (const asset of assets.filter(a => selected.includes(a.label))) {
    for (let iteration = 1; iteration <= iterations; iteration++) {
      let reference;
      for (const mode of ['baseline', 'optimized']) {
        let browser;
        const record = { label: asset.label, ref: asset.ref ?? report.head, iteration, mode };
        try {
          const { sha256, ...source } = prepare(asset, mode);
          browser = await chromium.launch({ channel: process.env.Q2_BROWSER_CHANNEL ?? 'chrome', headless: true });
          const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
          const issues = [];
          page.on('pageerror', e => issues.push(String(e)));
          page.on('console', msg => { if (msg.type() === 'error') issues.push(msg.text().slice(0,400)); });
          page.on('response', res => { if (res.status() >= 400) issues.push(res.status() + ' ' + res.url()); });
          const query = new URLSearchParams({ ...source, label: asset.label, backend: requested, mode, iteration: String(iteration) });
          if (process.env.Q2_PROFILE === '1') query.set('profile','1');
          if (process.env.Q2_DRAIN === '1') query.set('drain','1');
          if (process.env.Q2_PREWARM === '1') query.set('prewarm','1');
          if (process.env.Q2_PREWARM_GROUPS) query.set('prewarmGroups', process.env.Q2_PREWARM_GROUPS);
          if (process.env.Q2_PREWARM_TEXTURE_STEPS === '1') query.set('prewarmTextureSteps','1');
          if (process.env.Q2_PREWARM_TEXTURES) query.set('prewarmTextures', process.env.Q2_PREWARM_TEXTURES);
          if (process.env.Q2_DRAIN_EACH_STEP === '1') query.set('drainEachStep','1');
          if (process.env.Q2_PREWARM_MOUNT === '1') query.set('prewarmMount','1');
          if (process.env.Q2_GATE_TRANSITION === '1') query.set('gateTransitionDraws','1');
          if (process.env.Q2_PIPELINE_CACHE_PROBE === '1') query.set('pipelineCacheProbe','1');
          await page.goto(base + 'q2-gpu-harness.html?' + query);
          await page.waitForFunction(() => window.__Q2_HARNESS__, undefined, { timeout: 150000 });
          const envelope = await page.evaluate(() => window.__Q2_HARNESS__);
          if (!envelope.ok) throw Error(envelope.error + ' ' + (envelope.stack ?? ''));
          const { screenshotDataUrl, detailScreenshotDataUrl, ...result } = envelope.result;
          const pixels = Buffer.from(screenshotDataUrl.split(',')[1], 'base64');
          const detailPixels = detailScreenshotDataUrl ? Buffer.from(detailScreenshotDataUrl.split(',')[1], 'base64') : null;
          const screenshot = [asset.label, iteration, mode].join('-') + '.png';
          writeFileSync(resolve(out,screenshot), pixels);
          if (detailPixels) writeFileSync(resolve(out, 'detail-' + screenshot), detailPixels);
          Object.assign(record, { ...result, screenshot, sha256, issues, browserVersion: browser.version() });
          if (mode === 'baseline') reference = { pixels, detailPixels, device: JSON.stringify(result.device) };
          else if (reference && reference.device === JSON.stringify(result.device)) {
            const diff = compare(reference.pixels,pixels);
            report.comparisons.push({ label: asset.label, iteration, ...diff });
            if (reference.detailPixels && detailPixels) {
              const detailDiff = compare(reference.detailPixels, detailPixels);
              report.comparisons.push({ label: asset.label + '-detail', iteration, ...detailDiff });
              if (detailDiff.changedPixels) throw Error('detail pixel parity failed');
            }
            if (!diff.foregroundPixelsRelativeToCorner) throw Error('uniform baseline framebuffer');
            if (diff.changedPixels > 0) throw Error('pixel parity failed');
          }
          if (mode === 'optimized' && (!reference || reference.device !== JSON.stringify(result.device))) throw Error('device comparison inconclusive');
          if (!result.programs.length || result.programs.some(p => p.error || p.linkStatus !== true)) throw Error('shader evidence incomplete');
          if (issues.length || !result.warm.draws) throw Error('render validation failed: ' + issues.join(' | '));
          console.log(asset.label, mode, result.device.backend, result.warm.draws, 'draws', result.load.bytes, 'GLB bytes');
        } catch (error) {
          record.error = String(error);
          console.error(asset.label, mode, record.error);
          process.exitCode = 1;
        } finally {
          await browser?.close();
          report.results.push(record);
          writeFileSync(resolve(out,'evidence.json'), JSON.stringify(report,null,2));
        }
      }
    }
  }
} finally { await server.close(); }
console.log('Evidence', out);
