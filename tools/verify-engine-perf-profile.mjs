/**
 * Real-browser performance attribution harness for the town blockout.
 *
 * This tool answers one question with numbers: which stage of a frame actually
 * costs time when the player turns, turns again, or moves fast - CPU JS, index
 * rebuilds, GPU command submission, GPU execution, uploads, shader compiles or
 * long tasks.
 *
 * It measures the *unmodified* production page: the viewer module is served
 * through `page.route` with a small measurement tail appended, so pose, yaw and
 * a render hook are reachable without editing repository source. The injected
 * tail imports the shipped `engine-perf` GPU timer and WebGL probe, which makes
 * this run a real-browser proof of those two modules.
 *
 * Run: node --import tsx tools/verify-engine-perf-profile.mjs --out .evidence/engine-perf/profile.json
 * Options:
 *   --url <url>            base URL (default http://127.0.0.1:5200/town-blockout.html)
 *   --sites a,b,c          site keys from `--list-sites` (default all six)
 *   --steps 36             one turn step is 360/steps degrees
 *   --rounds 2             ABBA rounds per config
 *   --configs default,cullOff,wideCache
 *   --width 1280 --height 720
 *   --swiftshader          render without a real GPU (functional only, never perf evidence)
 *   --cold                 disable the GPU shader/program caches so each arm starts cold
 *   --isolated             one browser (fresh GPU process) per arm; required for honest cold A/B
 *   --browser chrome|msedge
 *   --no-server            do not start the dev server
 *   --settle 2             frames to wait after each pose/yaw step
 *
 * The evidence JSON keeps every raw frame: interval, render submit ms, GPU ms
 * (null when unavailable), draw calls, triangles, uploaded bytes, shader
 * compiles, texture bytes and the frame's scenario mark.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { summarizeSamples } from './voxel-tavern/town-blockout/engine-perf/metrics/frame-sampler.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

function parseArgs(argv) {
  const options = {
    url: 'http://127.0.0.1:5200/town-blockout.html',
    sites: undefined,
    steps: 36,
    rounds: 2,
    configs: ['default', 'cullOff', 'wideCache'],
    width: 1280,
    height: 720,
    swiftshader: false,
    cold: false,
    primeBeforeJump: false,
  shots: process.env.PERF_SHOTS ?? null,
    primeRadius: 60,
    primeBudget: 4,
    primeDraw: false,
    isolated: false,
    browser: 'chrome',
    server: true,
    settleFrames: 2,
    out: path.join(ROOT, '.evidence/engine-perf', `profile-${new Date().toISOString().replace(/[:.]/g, '-')}.json`),
    listSites: false,
    timeoutMs: 180000,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      index += 1;
      return value;
    };
    if (arg === '--url') options.url = next();
    else if (arg === '--sites') options.sites = next().split(',').map((value) => value.trim()).filter(Boolean);
    else if (arg === '--steps') options.steps = Math.max(4, Number(next()) | 0);
    else if (arg === '--rounds') options.rounds = Math.max(1, Number(next()) | 0);
    else if (arg === '--configs') options.configs = next().split(',').map((value) => value.trim()).filter(Boolean);
    else if (arg === '--width') options.width = Math.max(320, Number(next()) | 0);
    else if (arg === '--height') options.height = Math.max(240, Number(next()) | 0);
    else if (arg === '--swiftshader') options.swiftshader = true;
    else if (arg === '--cold') options.cold = true;
    else if (arg === '--prime-before-jump') options.primeBeforeJump = true;
    else if (arg === '--prime-radius') options.primeRadius = Math.max(8, Number(next()) | 0);
    else if (arg === '--prime-budget') options.primeBudget = Math.max(1, Number(next()));
    else if (arg === '--prime-draw') options.primeDraw = true;
    else if (arg === '--audit') options.audit = true;
  else if (arg === '--compile') options.compile = true;
  else if (arg === '--apply-region') options.applyRegion = true;
  else if (arg === '--cell-size') options.cellSize = Number(next());
  else if (arg === '--export-pack') options.exportPack = next();
  else if (arg === '--radius') options.radius = Number(next());
  else if (arg === '--center') options.center = next().split(',').map((value) => Number(value.trim()));
  else if (arg === '--min-merge-members') options.minMergeMembers = Math.max(1, Number(next()) | 0);
  else if (arg === '--max-triangles-per-mesh') options.maxTrianglesPerMesh = Math.max(1, Number(next()) | 0);
    else if (arg === '--isolated') options.isolated = true;
    else if (arg === '--browser') options.browser = next();
    else if (arg === '--no-server') options.server = false;
    else if (arg === '--settle') options.settleFrames = Math.max(1, Number(next()) | 0);
    else if (arg === '--out') options.out = path.resolve(next());
    else if (arg === '--list-sites') options.listSites = true;
    else if (arg === '--timeout') options.timeoutMs = Math.max(30000, Number(next()) | 0);
    else if (arg === '--help' || arg === '-h') {
      console.log('see the header of tools/verify-engine-perf-profile.mjs for options');
      process.exit(0);
    } else throw new Error(`unknown argument ${arg}`);
  }
  return options;
}

/**
 * Sites use the production `#jump` selector so every measurement starts on the
 * same curated, walkable ground the audit used. `lookEast`/`lookNorth` is the
 * heading target: the harness turns the camera exactly toward that world point.
 *
 * The six audit sites are: plaza, crater rim facing town, crater floor, front
 * ridge mid station, cloud terrace and rear mountain. The last three live in
 * the summit/cable domain and need the cable ride path; they are measured once
 * the streaming adapter is wired to that scene.
 */
const SITES = [
  { key: 'plaza', label: '广场', jump: '广场南侧', lookEast: 0, lookNorth: 159 },
  { key: 'craterRim', label: '坑口朝镇', jump: '陨石坑口', lookEast: 0, lookNorth: 20, expect: [2, 159] },
  { key: 'ridgePass', label: '山口', jump: '山口', lookEast: 0, lookNorth: 0, expect: [290, 300] },
  { key: 'northForest', label: '北侧森林街区', jump: '北侧森林街区', lookEast: 159, lookNorth: 219.5, expect: [93, 378] },
  { key: 'iceRink', label: '冰湖雪球场', jump: '冰湖雪球场', lookEast: 0, lookNorth: 0, expect: [350, 92.5] },
  { key: 'station', label: '火车站', jump: '火车站', lookEast: 0, lookNorth: 0, expect: [526, 305] },
];

const CONFIGS = {
  default: { label: '默认', query: 'profile' },
  cullOff: { label: '关行走地形裁剪', query: 'profile&mTerrainCullOff' },
  wideCache: { label: '宽角缓存', query: 'profile&mTurnCacheWide' },
  warmup: { label: '加载期预热全部程序', query: 'profile', setup: ['warmup'] },
  noCheck: { label: '关闭着色器错误回读', query: 'profile', setup: ['noCheck'] },
  warmupNoCheck: { label: '预热+关闭错误回读', query: 'profile', setup: ['warmup', 'noCheck'] },
  siteWarm: { label: '到位后预热当前视野', query: 'profile', siteSetup: ['warmup'] },
  siteWarmNoCheck: { label: '到位后预热+关闭错误回读', query: 'profile', setup: ['noCheck'], siteSetup: ['warmup'] },
  sweepNoCheck: { label: '离屏扫掠预热+关闭错误回读', query: 'profile', setup: ['noCheck'], siteSetup: ['sweep'] },
  sweep: { label: '离屏扫掠预热', query: 'profile', siteSetup: ['sweep'] },
  spinWarm: { label: '到达后驱动真实帧循环转满一周', query: 'profile', siteSetup: ['spin'] },
  noBatches: { label: '关视角批次重组', query: 'profile&viewBatches=off' },
  
  staticPkg: { label: '离线静态包候选', query: 'profile&staticPkg=1' },
  forestImpostor: { label: '前山森林远景替身候选', query: 'profile&perfForestImpostor=1' },
  arrival: { label: '到达即编译候选', query: 'profile&perfArrival=1' },
  lightCap: { label: '灯数封顶候选', query: 'profile&perfLightCap=1' },
  shaderReady: { label: '加载期着色器就绪候选', query: 'profile&perfShaderReady=1', waitEntry: true },
};

/** Appended to the viewer module. Runs inside the real page module scope. */
const MEASUREMENT_TAIL = `
;/* === engine-perf measurement tail (injected by tools/verify-engine-perf-profile.mjs) === */
import { GpuTimer as __epGpuTimer } from './engine-perf/adapters/gpu-timer.ts';
import { WebGLProbe as __epWebGLProbe } from './engine-perf/adapters/webgl-probe.ts';
import { ShaderDigest as __epShaderDigest } from './engine-perf/adapters/shader-digest.ts';
import { ShaderWarmup as __epShaderWarmup, warmBySweep as __epSweepWarm } from './engine-perf/adapters/shader-warmup.ts';
import { auditScene as __epAuditScene } from './engine-perf/adapters/scene-audit.ts';
import { compileStaticWorld as __epCompileStaticWorld, proxyGroupFor as __epProxyGroupFor } from './engine-perf/adapters/static-world-compiler.ts';
const __epProbe = __epWebGLProbe.install(WebGL2RenderingContext.prototype);
const __epDigest = __epShaderDigest.install(WebGL2RenderingContext.prototype);
const __epGpu = __epGpuTimer.tryCreate(renderer.getContext());
const __ep = {
  frames: [],
  marks: [],
  steps: [],
  profile: null,
  lastRenderMs: 0,
  probeInstalled: Boolean(__epProbe && __epProbe.installed),
  digestInstalled: Boolean(__epDigest && __epDigest.installed),
  gpuTimer: Boolean(__epGpu),
  maxFrames: 40000,
};
globalThis.__enginePerf = __ep;
__ep.state = () => ({
  east: x, north: n, ground, yaw, pitch, walking,
  lookAllowed: lookAllowed(), moveAllowed: moveAllowed(),
});
__ep.teleport = (east, north) => settleTownLanding(east, north);
__ep.setYaw = (value) => { yaw = value; };
__ep.setPitch = (value) => { pitch = value; };
__ep.setPose = (east, north, heading, tilt) => {
  const landed = Number.isFinite(east) && Number.isFinite(north) ? settleTownLanding(east, north) : false;
  if (Number.isFinite(heading)) yaw = heading;
  if (Number.isFinite(tilt)) pitch = tilt;
  return landed;
};
__ep.lookAt = (targetEast, targetNorth, tilt) => {
  yaw = Math.atan2(targetEast - x, targetNorth - n);
  if (Number.isFinite(tilt)) pitch = tilt;
  return { yaw, pitch };
};
__ep.jump = (label) => {
  selector.value = label;
  const ok = visitSelectedDestination();
  return { ok, ...__ep.state() };
};
__ep.programs = () => (renderer.info.programs ?? []).map((program) => ({
  id: program.id, key: program.cacheKey, used: program.usedTimes,
}));
__ep.entries = [];
addEventListener('town-entry-ready', (event) => { __ep.entries.push(event.detail ?? null); });
// Polls the entry-ready registry until the preparation is no longer active. A
// legal jump queues a run in the same task, so pending() keeps this honest even
// before the adapter's first onProgress tick.
__ep.waitEntry = async (timeoutMs) => {
  const registry = globalThis.__townEntryReady;
  if (!registry || typeof registry.stats !== 'function') return null;
  const startedAt = performance.now();
  let quiet = 0;
  let last = null;
  while (performance.now() - startedAt < (timeoutMs || 60000)) {
    last = registry.stats();
    const pending = typeof registry.pending === 'function' ? registry.pending() : false;
    const active = pending || (last && (last.phase === 'waiting' || last.phase === 'compile' || last.phase === 'textures'));
    quiet = active ? 0 : quiet + 1;
    if (quiet >= 3) return { ...last, waitedMs: performance.now() - startedAt };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { ...(last || {}), waitTimedOut: true, waitedMs: performance.now() - startedAt };
};
__ep.programDigest = () => {
  const programs = renderer.info.programs ?? [];
  const counts = new Map();
  for (const program of programs) {
    const key = String(program.cacheKey);
    const head = key.slice(0, 10);
    counts.set(head, (counts.get(head) ?? 0) + 1);
  }
  return {
    total: programs.length,
    usedTimesTotal: programs.reduce((sum, program) => sum + (program.usedTimes ?? 0), 0),
    groups: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([key, count]) => ({ key, count })),
  };
};
__ep.setCheckShaderErrors = (value) => {
  renderer.debug.checkShaderErrors = Boolean(value);
  return renderer.debug.checkShaderErrors;
};
__ep.probeRead = () => {
  const frame = __epProbe ? __epProbe.read() : null;
  if (__epProbe) __epProbe.beginFrame();
  return frame;
};
__ep.warmup = async (options = {}) => {
  if (__epProbe) __epProbe.beginFrame();
  const before = (renderer.info.programs ?? []).length;
  const started = performance.now();
  const warmup = new __epShaderWarmup({
    budgetMs: Number.isFinite(options.budgetMs) ? options.budgetMs : 8,
    forceLink: options.forceLink !== false,
    timeoutMs: Number.isFinite(options.timeoutMs) ? options.timeoutMs : 60000,
    readyTimeoutMs: Number.isFinite(options.readyTimeoutMs) ? options.readyTimeoutMs : 1500,
  });
  const stats = await warmup.prepare(renderer, scene, camera);
  const probe = __ep.probeRead();
  return {
    ...stats,
    ms: Math.round(performance.now() - started),
    programsBefore: before,
    programsAfter: (renderer.info.programs ?? []).length,
    compiles: probe ? probe.shaderCompiles : null,
    links: probe ? probe.shaderLinks : null,
  };
};
__ep.sweepWarm = async (options = {}) => {
  if (__epProbe) __epProbe.beginFrame();
  const before = (renderer.info.programs ?? []).length;
  const stats = await __epSweepWarm(renderer, scene, camera, {
    steps: Number.isFinite(options.steps) ? options.steps : 8,
    pitches: Array.isArray(options.pitches) ? options.pitches : [0.18, -0.18],
    resolution: Number.isFinite(options.resolution) ? options.resolution : 48,
    budgetMs: Number.isFinite(options.budgetMs) ? options.budgetMs : 8,
    timeoutMs: Number.isFinite(options.timeoutMs) ? options.timeoutMs : 60000,
  });
  const probe = __ep.probeRead();
  return {
    ...stats,
    programsBefore: before,
    programsAfter: (renderer.info.programs ?? []).length,
    compiles: probe ? probe.shaderCompiles : null,
    links: probe ? probe.shaderLinks : null,
  };
};
__ep.mark = (name) => {
  __ep.marks.push({ name, at: performance.now(), frame: __ep.frames.length, digest: __epDigest ? __epDigest.read() : null });
  return __ep.marks.length;
};
__ep.clear = () => { __ep.frames.length = 0; __ep.marks.length = 0; __ep.steps.length = 0; };
__ep.shaderDigest = () => (__epDigest ? __epDigest.read() : null);
__ep.audit = (options = {}) => __epAuditScene(scene, {
  skipInvisible: options.skipInvisible !== false,
  topGroups: Number.isFinite(options.topGroups) ? options.topGroups : 24,
});
  // Region slice filter: when a centre/radius is supplied the compiler only
  // sees meshes whose world-space bounds centre falls inside that disc. This is
  // how a per-region plan is produced without compiling the whole scene.
  const compileRegionInclude = (options) => {
    if (!Array.isArray(options.center) || options.center.length !== 2) return undefined;
    const [east, north] = options.center;
    if (!Number.isFinite(east) || !Number.isFinite(north)) return undefined;
    const radius = Number.isFinite(options.radius) ? options.radius : 40;
    const maxTrianglesPerMesh = Number.isFinite(options.maxTrianglesPerMesh) ? options.maxTrianglesPerMesh : 30000;
    const ax = east;
    const az = -north;
    return (mesh) => {
      const geometry = mesh.geometry;
      if (!geometry) return false;
      const indexCount = geometry.index ? geometry.index.count : 0;
      const vertexCount = geometry.attributes.position ? geometry.attributes.position.count : 0;
      if ((indexCount || vertexCount) / 3 > maxTrianglesPerMesh) return false;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox;
      const cx = (bounds.min.x + bounds.max.x) / 2;
      const cy = (bounds.min.y + bounds.max.y) / 2;
      const cz = (bounds.min.z + bounds.max.z) / 2;
      const element = mesh.matrixWorld.elements;
      const wx = element[0] * cx + element[4] * cy + element[8] * cz + element[12];
      const wz = element[2] * cx + element[6] * cy + element[10] * cz + element[14];
      const dx = wx - ax;
      const dz = wz - az;
      return dx * dx + dz * dz <= radius * radius;
    };
  };
__ep.compileWorld = (options = {}) => {
  // Runs the real static-world compiler against the live town scene graph. It is
  // deliberately NOT applied: nothing is masked, no frame is rendered from the
  // proxies and the caller's picture must stay byte-identical. The report is a
  // planning number (draws before/after, triangles, exemptions), never a frame
  // rate claim. dispose() releases the merged geometries the compiler created.
  const memoryOf = () => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs ? renderer.info.programs.length : null,
  });
  const objectCount = () => {
    let objects = 0;
    let meshes = 0;
    scene.traverse((object) => {
      objects += 1;
      if (object.isMesh) meshes += 1;
    });
    return { objects, meshes };
  };
  const memoryBefore = memoryOf();
  const sceneBefore = objectCount();
  const startedAt = performance.now();
  const compile = __epCompileStaticWorld({
    root: scene,
    owner: 'town',
    domainId: options.domainId ?? 'town',
    cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
    version: options.version ?? 'region-candidate',
    include: compileRegionInclude(options),
    ...(Number.isFinite(options.minMergeMembers) ? {compile: {minMergeMembers: options.minMergeMembers}} : {}),
  });
  const compileMs = performance.now() - startedAt;
  const memoryCompiled = memoryOf();
  // report.exempt is the full ledger (planner single-member/over-budget plus
  // mesh-level transparent/custom/zero-instance); compile.exemptions only
  // carries the mesh-level entries, so it must not be used for totals.
  const exemptionCounts = {...compile.report.exempt};
  const chunks = compile.chunks.map((chunk) => ({
    chunkId: chunk.chunkId,
    members: chunk.members,
    draws: chunk.draws,
    triangles: chunk.triangles,
    bytes: chunk.bytes,
  }));
  compile.detach();
  compile.dispose();
  const memoryAfterDispose = memoryOf();
  const sceneAfter = objectCount();
  return {
    ms: compileMs,
    sceneBefore,
    sceneAfter,
    memoryBefore,
    memoryCompiled,
    memoryAfterDispose,
    report: compile.report,
    chunks,
    exemptionCounts,
    exemptionSamples: compile.exemptions.slice(0, 40),
  };
};
__ep.exportStaticRegion = async (options = {}) => {
  // Compiles only the meshes around the current landing point into merged
  // static batches and serialises them as a PF06 pack. apply() is never called,
  // so the visible picture and the scene graph are left untouched; the merged
  // geometries are released with dispose() after the bytes are copied out.
  // The exporter is imported lazily so the measurement tail itself stays as
  // small as before for the perf modes.
  const {exportStaticPack: exportPack} = await import('./engine-perf/adapters/static-pack-export.ts');
  const anchor = Array.isArray(options.center)
    ? options.center
    : [__ep.state().east, __ep.state().north];
  const radius = Number.isFinite(options.radius) ? options.radius : 18;
  const maxTrianglesPerMesh = Number.isFinite(options.maxTrianglesPerMesh) ? options.maxTrianglesPerMesh : 30000;
  const ax = anchor[0];
  const az = -anchor[1];
  const include = (mesh) => {
    const geometry = mesh.geometry;
    if (!geometry) return false;
    // Terrain and other region-sized meshes stay on their original path: this
    // pack is for the props/buildings around the landing point, not the ground.
    const indexCount = geometry.index ? geometry.index.count : 0;
    const vertexCount = geometry.attributes.position ? geometry.attributes.position.count : 0;
    const triangles = (indexCount || vertexCount) / 3;
    if (triangles > maxTrianglesPerMesh) return false;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const cx = (bounds.min.x + bounds.max.x) / 2;
    const cy = (bounds.min.y + bounds.max.y) / 2;
    const cz = (bounds.min.z + bounds.max.z) / 2;
    const element = mesh.matrixWorld.elements;
    const wx = element[0] * cx + element[4] * cy + element[8] * cz + element[12];
    const wz = element[2] * cx + element[6] * cy + element[10] * cz + element[14];
    const dx = wx - ax;
    const dz = wz - az;
    return dx * dx + dz * dz <= radius * radius;
  };
  const domainId = options.domainId ?? 'town-plaza';
  // Diagnostics: how much of the live scene is actually inside the requested
  // radius. Without this a "0 chunks" pack reads like a compiler bug when the
  // landing point simply has no releasable props around it.
  const scan = {meshes: 0, instanced: 0, inRadius: 0, tooBig: 0, noMatrixWorld: 0};
  scene.traverse((object) => {
    if (!object.isMesh) return;
    scan.meshes += 1;
    if (object.isInstancedMesh) scan.instanced += 1;
    if (!object.parent) return;
    const element = object.matrixWorld.elements;
    if (!element.every(Number.isFinite)) {
      scan.noMatrixWorld += 1;
      return;
    }
    const geometry = object.geometry;
    if (!geometry) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const cx = (bounds.min.x + bounds.max.x) / 2;
    const cy = (bounds.min.y + bounds.max.y) / 2;
    const cz = (bounds.min.z + bounds.max.z) / 2;
    const wx = element[0] * cx + element[4] * cy + element[8] * cz + element[12];
    const wz = element[2] * cx + element[6] * cy + element[10] * cz + element[14];
    const dx = wx - ax;
    const dz = wz - az;
    if (dx * dx + dz * dz > radius * radius) return;
    scan.inRadius += 1;
    const indexCount = geometry.index ? geometry.index.count : 0;
    const vertexCount = geometry.attributes.position ? geometry.attributes.position.count : 0;
    if ((indexCount || vertexCount) / 3 > maxTrianglesPerMesh) scan.tooBig += 1;
  });
  const startedAt = performance.now();
  const compile = __epCompileStaticWorld({
    root: scene,
    owner: 'town-region',
    domainId,
    cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
    version: 'pf05-region-pack',
    include,
    // A region pack exists to freeze one-off prop meshes too, so a lone mesh
    // is still worth baking: without this the planner sends every unique
    // geometry/material pair down the original path as single-member.
    compile: {
      minMergeMembers: Number.isFinite(options.minMergeMembers) ? options.minMergeMembers : 1,
      maxTrianglesPerBatch: 60000,
    },
  });
  const compileMs = performance.now() - startedAt;
  const packId = options.packId ?? ('plaza-' + Math.round(radius) + 'm');
  const exported = exportPack({
    compile,
    packId,
    domainId,
    scene: 'town:' + packId,
    compiler: 'engine-perf/static-world-compiler@pf05',
    notes: 'radius ' + radius + 'm around ' + anchor[0].toFixed(1) + ',' + anchor[1].toFixed(1),
  });
  const bytes = new Uint8Array(exported.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunk));
  }
  const base64 = btoa(binary);
  compile.detach();
  compile.dispose();
  const manifest = exported.manifest;
  return {
    anchor,
    radius,
    compileMs,
    summary: {
      packId: manifest.packId,
      domainId: manifest.domainId,
      revision: manifest.revision,
      sizeBytes: bytes.byteLength,
      stats: manifest.stats,
      scan,
      candidates: compile.report.candidates,
      exempt: compile.report.exempt,
      materialKeys: manifest.materials.length,
      chunkCount: manifest.chunks.length,
      chunks: manifest.chunks.map((info) => ({
        chunkId: info.chunkId,
        vertices: info.vertexCount,
        triangles: info.triangleCount,
        hasColors: info.hasColors,
        bytes: info.byteLength,
      })),
      source: manifest.source,
    },
    manifest,
    base64,
  };
};
// Primes shader programs and textures for the props around a landing point
// while the player is still standing somewhere else. It drives the real chain
// RetentionWarmup -> RetentionWarmupDriver -> createPrimedWarm -> primeSeam.
// It cannot upload vertex buffers: only a real draw does that, so this hook
// makes no claim about frame time by itself.
__ep.warmRegion = async (options = {}) => {
  const [{RetentionWarmup}, {RetentionWarmupDriver}, {collectSeamTextures}] = await Promise.all([
    import('./engine-perf/streaming/retention-warmup.ts'),
    import('./engine-perf/streaming/warmup-driver.ts'),
    import('./engine-perf/adapters/warmup-prime.ts'),
  ]);
  const state = __ep.state();
  const center = Array.isArray(options.center) ? options.center : [state.east, state.north];
  const radius = Number.isFinite(options.radius) ? options.radius : 60;
  const budgetMs = Number.isFinite(options.budgetMs) ? options.budgetMs : 4;
  const maxTextures = Number.isFinite(options.maxTextures) ? options.maxTextures : 384;
  const ax = center[0];
  const az = -center[1];
  const meshes = [];
  scene.traverse((object) => {
    if (!object.isMesh || !object.parent) return;
    const element = object.matrixWorld.elements;
    const dx = element[12] - ax;
    const dz = element[14] - az;
    if (dx * dx + dz * dz > radius * radius) return;
    meshes.push(object);
  });
  if (meshes.length === 0) return {meshes: 0, skipped: true};
  const target = {traverse(callback) { for (const mesh of meshes) callback(mesh); }};
  const started = performance.now();
  try {
    const programsBefore = renderer.info.programs ? renderer.info.programs.length : 0;
    // renderer.compile needs a real Object3D (it walks traverseVisible), so the
    // region is compiled mesh by mesh instead of through a synthetic container.
    for (const mesh of meshes) renderer.compile(mesh);
    const programsAfter = renderer.info.programs ? renderer.info.programs.length : 0;
    const collected = collectSeamTextures(target, maxTextures);
    let uploaded = 0;
    for (const texture of collected.textures) {
      if (performance.now() - started > budgetMs * 8) break;
      renderer.initTexture(texture);
      uploaded += 1;
    }
    let drawMs = 0;
    if (options.draw) {
      const drawStarted = performance.now();
      const warmCamera = new camera.constructor(camera.fov, 1, 0.1, 6000);
      warmCamera.position.set(center[0], 900, -center[1]);
      warmCamera.up.set(0, 0, -1);
      warmCamera.lookAt(center[0], 0, -center[1]);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      renderer.setViewport(0, 0, 1, 1);
      // Only the destination region is drawn: keeping the rest of the town visible
      // would drag its shadow maps and buffers into the pass (measured at 4.4s),
      // which tests the whole scene rather than the bytes the jump needs.
      const masked = [];
      scene.traverse((object) => {
        if (!object.isMesh || meshes.indexOf(object) >= 0) return;
        if (!object.visible) return;
        masked.push(object);
        object.visible = false;
      });
      try {
        renderer.render(scene, warmCamera);
      } finally {
        for (const object of masked) object.visible = true;
        renderer.setScissorTest(false);
        // getViewport needs a Vector4 (it calls target.copy); the page is sized
      }
      drawMs = performance.now() - drawStarted;
    }
    return {
      meshes: meshes.length,
      programsBefore,
      programsAfter,
      compiledPrograms: programsAfter - programsBefore,
      textures: collected.textures.length,
      uploadedTextures: uploaded,
      ms: performance.now() - started,
      drawMs,
    };
  } catch (error) {
    return {meshes: meshes.length, error: String((error && error.message) || error), ms: performance.now() - started};
  }
};



// Applies the region compiler to the live town scene and measures the next
// rendered frame. This is a single-pair engineering check, not the release
// ABBA evidence: it proves the proxies draw the same buildings from the same
// camera and reports the frame's real renderer.info counts.
__ep.applyRegion = (options = {}) => {
  const state = __ep.state();
  const anchor = Array.isArray(options.center) ? options.center : [state.east, state.north];
  const radius = Number.isFinite(options.radius) ? options.radius : 30;
  const ax = anchor[0];
  const az = -anchor[1];
  const maxTrianglesPerMesh = Number.isFinite(options.maxTrianglesPerMesh) ? options.maxTrianglesPerMesh : 30000;
  const include = (mesh) => {
    const geometry = mesh.geometry;
    if (!geometry || !mesh.parent) return false;
    const indexCount = geometry.index ? geometry.index.count : 0;
    const vertexCount = geometry.attributes.position ? geometry.attributes.position.count : 0;
    if ((indexCount || vertexCount) / 3 > maxTrianglesPerMesh) return false;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const cx = (bounds.min.x + bounds.max.x) / 2;
    const cy = (bounds.min.y + bounds.max.y) / 2;
    const cz = (bounds.min.z + bounds.max.z) / 2;
    const element = mesh.matrixWorld.elements;
    if (!element.every(Number.isFinite)) return false;
    const wx = element[0] * cx + element[4] * cy + element[8] * cz + element[12];
    const wz = element[2] * cx + element[6] * cy + element[10] * cz + element[14];
    const dx = wx - ax;
    const dz = wz - az;
    return dx * dx + dz * dz <= radius * radius;
  };
  const measure = () => {
    renderer.info.reset();
    renderer.render(scene, camera);
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  };
  const before = measure();
  const startedAt = performance.now();
  const compile = __epCompileStaticWorld({
    root: scene,
    owner: 'town-region',
    domainId: options.domainId ?? 'town-region',
    cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 32,
    version: 'pf05-region-apply',
    include,
    compile: { minMergeMembers: 1, maxTrianglesPerBatch: 60000 },
  });
  const compileMs = performance.now() - startedAt;
  const holder = __epProxyGroupFor(scene);
  scene.add(holder);
  compile.attach(holder);
  compile.apply();
  const after = measure();
  const report = compile.report;
  const result = {
    anchor,
    radius,
    compileMs,
    before,
    after,
    report: {
      candidates: report.candidates,
      sourceDraws: report.sourceDraws,
      drawsAfter: report.drawsAfter,
      savedDraws: report.savedDraws,
      triangles: report.triangles,
      mergeBatches: report.mergeBatches,
      instanceBatches: report.instanceBatches,
      exempt: report.exempt,
    },
    chunks: compile.chunks.map((chunk) => ({
      chunkId: chunk.chunkId,
      members: chunk.members,
      draws: chunk.draws,
      triangles: chunk.triangles,
    })),
    masked: compile.masked.length,
    memory: {
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs ? renderer.info.programs.length : null,
    },
  };
  if (options.keep) {
    __ep.__applied = { compile, holder };
  } else {
    compile.restore();
    compile.detach();
    scene.remove(holder);
    compile.dispose();
  }
  return result;
};
__ep.clearApplied = () => {
  const applied = __ep.__applied;
  if (!applied) return false;
  applied.compile.restore();
  applied.compile.detach();
  scene.remove(applied.holder);
  applied.compile.dispose();
  __ep.__applied = null;
  return true;
};
__ep.memory = () => ({
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  programs: renderer.info.programs ? renderer.info.programs.length : null,
  calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  points: renderer.info.render.points,
});
// Light counts are part of three's program cache key (numDir/numPoint/numSpot...),
// so a changing light census recompiles every material. Snapshot it on demand.
__ep.lightDigest = () => {
  const counts = { ambient: 0, hemisphere: 0, directional: 0, point: 0, spot: 0, rectArea: 0 };
  scene.traverseVisible((object) => {
    if (object.isAmbientLight) counts.ambient += 1;
    else if (object.isHemisphereLight) counts.hemisphere += 1;
    else if (object.isDirectionalLight) counts.directional += 1;
    else if (object.isPointLight) counts.point += 1;
    else if (object.isSpotLight) counts.spot += 1;
    else if (object.isRectAreaLight) counts.rectArea += 1;
  });
  return counts;
};
// The counts three bakes into a program key come from the render state, not from
// a naive scene walk: layer tests and WebGLLights filters apply.
__ep.lightState = () => {
  const lights = renderer._currentRenderState?.state?.lights;
  if (!lights) return null;
  return {
    directional: lights.directional ? lights.directional.length : null,
    point: lights.point ? lights.point.length : null,
    spot: lights.spot ? lights.spot.length : null,
    hemisphere: lights.hemisphere ? lights.hemisphere.length : null,
    rectArea: lights.rectArea ? lights.rectArea.length : null,
  };
};
__ep.lightLayers = () => {
  const layers = {};
  scene.traverseVisible((object) => {
    if (!object.isLight) return;
    const mask = object.layers.mask;
    layers[mask] = (layers[mask] ?? 0) + 1;
  });
  return layers;
};
document.addEventListener('town-frame-profile', (event) => { __ep.profile = event.detail; }, true);
const __epRender = renderer.render.bind(renderer);
renderer.render = (sceneArg, cameraArg) => {
  if (__epProbe) __epProbe.beginFrame();
  if (__epGpu) __epGpu.begin();
  const startedAt = performance.now();
  __epRender(sceneArg, cameraArg);
  __ep.lastRenderMs = performance.now() - startedAt;
  if (__epGpu) { __epGpu.end(); __epGpu.poll(); }
};
let __epLastFrameAt = performance.now();
let __epLastPrograms = -1;
const __epSample = (now) => {
  if (__ep.frames.length < __ep.maxFrames) {
    const probe = __epProbe ? __epProbe.read() : null;
    const profile = __ep.profile;
    const programsTotal = renderer.info.programs ? renderer.info.programs.length : null;
    const programChanged = programsTotal !== __epLastPrograms;
    __epLastPrograms = programsTotal;
    __ep.frames.push({
      at: now,
      gapMs: now - __epLastFrameAt,
      renderMs: __ep.lastRenderMs,
      gpuMs: __epGpu ? __epGpu.read() : null,
      lights: programChanged ? __ep.lightDigest() : undefined,
      staticPkg: profile && profile.staticPkg,
    ridgeForestImpostor: profile && profile.ridgeForestImpostor,
      arrival: profile && profile.arrival,
      lightCap: profile && profile.lightCap,
      entry: profile && profile.entry ? profile.entry.phase : null,
      entryGate: profile ? profile.entryGate : null,
      entryPending: profile && profile.entry ? profile.entry.programsPending : null,
      draws: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      points: renderer.info.render.points,
      bufferBytes: probe ? probe.bufferBytes : 0,
      textureBytes: probe ? probe.textureBytes : 0,
      uploadCalls: probe ? probe.uploadCalls : 0,
      shaderCompiles: probe ? probe.shaderCompiles : 0,
      shaderLinks: probe ? probe.shaderLinks : 0,
      textureUploads: probe ? probe.textureUploads : 0,
      programsTotal,
      sceneChildren: scene.children.length,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      detailMs: profile ? profile.detailMs : null,
      movementMs: profile ? profile.movementMs : null,
      weatherMs: profile ? profile.weatherMs : null,
      feedbackMs: profile ? profile.feedbackMs : null,
      mark: __ep.marks.length ? __ep.marks[__ep.marks.length - 1].name : null,
    });
  }
  __epLastFrameAt = now;
  requestAnimationFrame(__epSample);
};
requestAnimationFrame(__epSample);
`;

async function waitForServer(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: 'GET' });
      if (response.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

function startDevServer() {
  const child = spawn(process.execPath, [
    path.join(ROOT, 'node_modules/vite/bin/vite.js'),
    'tools/voxel-tavern',
    '--port', '5200',
    '--strictPort',
  ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  child.on('exit', (code) => {
    if (code !== 0) console.error(`[perf-profile] dev server exited ${code}: ${output.slice(-2000)}`);
  });
  return child;
}

function launchArgs(options) {
  const args = [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
  ];
  if (options.swiftshader) {
    args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  } else {
    args.push('--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization');
  }
  if (options.cold) {
    // The GPU process keeps shader binaries and linked programs between pages,
    // so an arm measured in a long-lived browser is warm even in a fresh
    // context. These switches restore a cold start per arm; combine with
    // --isolated so every arm gets a fresh GPU process as well.
    args.push('--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache');
  }
  return args;
}

async function preparePage(context) {
  const page = await context.newPage();
  let injected = 0;
  await page.route('**/town-blockout/viewer.ts*', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('engine-perf measurement tail')) return route.fulfill({ response, body });
    injected += 1;
    return route.fulfill({ response, body: `${body}\n${MEASUREMENT_TAIL}` });
  });
  await page.addInitScript(() => {
    try { localStorage.setItem('unwritten.quality.tier.v1', 'smooth'); } catch { /* ignore */ }
  });
  return { page, injected: () => injected };
}

async function waitReady(page, options, url) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: options.timeoutMs });
  // Desktop entry auto-starts; the guide button only appears for embedded chat
  // browsers, so readiness is "the loading gate lifted and a canvas exists".
  try {
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#scene canvas');
      const failed = document.getElementById('town-entry-error');
      return (Boolean(canvas) && !document.body.classList.contains('town-entry-pending')) ||
        Boolean(failed && !failed.hidden);
    }, undefined, { timeout: options.timeoutMs });
  } catch (error) {
    throw new Error(`entry never became ready. page errors: ${errors.slice(-8).join(' | ') || 'none'}`);
  }
  const failure = await page.evaluate(() => {
    const failed = document.getElementById('town-entry-error');
    return failed && !failed.hidden ? failed.textContent?.trim() : null;
  });
  if (failure) throw new Error(`entry failed: ${failure}. page errors: ${errors.slice(-8).join(' | ') || 'none'}`);
  await page.waitForFunction(() => {
    const perf = globalThis.__enginePerf;
    return Boolean(perf) && perf.frames.length > 20 && Boolean(perf.profile);
  }, undefined, { timeout: options.timeoutMs });
  const canvas = page.locator('#scene canvas');
  await canvas.click({ position: { x: 40, y: 40 } });
}

async function frameCount(page) {
  return page.evaluate(() => globalThis.__enginePerf.frames.length);
}

async function waitFrames(page, count) {
  const start = await frameCount(page);
  await page.waitForFunction(
    ({ start, count }) => globalThis.__enginePerf.frames.length >= start + count,
    { start, count },
    { timeout: 30000 },
  );
}

async function mark(page, name) {
  await page.evaluate((value) => globalThis.__enginePerf.mark(value), name);
}

async function turnBy(page, fromYaw, delta, steps, settle) {
  for (let step = 1; step <= steps; step += 1) {
    const yaw = fromYaw + (delta * step) / steps;
    await page.evaluate((value) => {
      const perf = globalThis.__enginePerf;
      perf.steps.push({ at: performance.now(), yaw: value, frame: perf.frames.length });
      perf.setYaw(value);
    }, yaw);
    await waitFrames(page, settle);
  }
}

async function goToSite(page, site) {
  const result = await page.evaluate((label) => globalThis.__enginePerf.jump(label), site.jump);
  await waitFrames(page, 6);
  await page.evaluate(({ lookEast, lookNorth }) => globalThis.__enginePerf.lookAt(lookEast, lookNorth, -0.05), site);
  await waitFrames(page, 30);
  const state = await page.evaluate(() => globalThis.__enginePerf.state());
  const drift = site.expect
    ? Math.hypot(state.east - site.expect[0], state.north - site.expect[1])
    : null;
  if (!result.ok) throw new Error(`jump to ${site.jump} failed: ${JSON.stringify(state)}`);
  if (drift !== null && drift > 6) {
    console.warn(`[perf-profile] ${site.key}: landed ${drift.toFixed(1)}m from the curated point; recording actual position`);
  }
  return { ...state, requestedJump: site.jump, jumpOk: result.ok, driftFromCurated: drift };
}

async function runScenario(page, site, options, config = {}, configName = 'default') {
  const stepCount = options.steps;
  const fullTurn = Math.PI * 2;
  const state = await goToSite(page, site);
  const entry = config.waitEntry
    ? await page.evaluate((timeoutMs) => globalThis.__enginePerf.waitEntry(timeoutMs), options.entryTimeoutMs ?? 60000)
    : null;
  if (entry) console.log(`[perf-profile] ${site.key} entry ${JSON.stringify({phase: entry.phase, supported: entry.supported, totalMs: entry.totalMs, materials: entry.materials, textures: entry.textures, programsBefore: entry.programsBefore, programsAfter: entry.programsAfter, timedOut: entry.timedOut, waitedMs: entry.waitedMs})}`);
  const entries = await page.evaluate(() => globalThis.__enginePerf.entries.slice());
  const siteSetup = [];
  // primeBeforeJump hook (measurement only): warm the destination region while
  // the player is still somewhere else, so this arm can be compared against a
  // cold arm with every other condition unchanged.
  if (options.primeBeforeJump) {
    const curated = site.expect ?? [0, 0];
    const prime = await page.evaluate(({center, radius, budgetMs, draw}) => globalThis.__enginePerf.warmRegion({center, radius, budgetMs, draw}), {center: curated, radius: options.primeRadius, budgetMs: options.primeBudget, draw: options.primeDraw});
    siteSetup.push({step: 'primeBeforeJump', result: prime});
    await waitFrames(page, 3);
  }
  for (const step of config.siteSetup ?? []) {
    if (step === 'warmup') {
      const result = await page.evaluate(() => globalThis.__enginePerf.warmup());
      siteSetup.push({ step, result });
      await waitFrames(page, 4);
    } else if (step === 'sweep') {
      const result = await page.evaluate(() => globalThis.__enginePerf.sweepWarm());
      siteSetup.push({ step, result });
      console.log(`[perf-profile] ${site.key} sweepWarm renders=${result.renders} ms=${result.durationMs} added=${result.addedPrograms} timedOut=${result.timedOut}`);
      await waitFrames(page, 4);
    } else if (step === 'spin') {
      const result = await page.evaluate(async () => {
        const ep = globalThis.__enginePerf;
        const before = ep.programs().length;
        const start = ep.state();
        const started = performance.now();
        const framesPerDirection = 2;
        const directions = 24;
        for (let i = 0; i < directions; i += 1) {
          ep.setYaw(start.yaw + (i / directions) * Math.PI * 2 + 0.013);
          for (let f = 0; f < framesPerDirection; f += 1) {
            await new Promise((resolve) => requestAnimationFrame(() => resolve()));
          }
        }
        ep.setYaw(start.yaw);
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
        return { directions, framesPerDirection, ms: Math.round(performance.now() - started), programsBefore: before, programsAfter: ep.programs().length };
      });
      siteSetup.push({ step, result });
      console.log(`[perf-profile] ${site.key} spinWarm ${JSON.stringify(result)}`);
    }
  }
  if (!state.walking) console.warn(`[perf-profile] ${site.key}: player is not walking; turn culling would be inactive`);
  const yaw0 = state.yaw;
  await mark(page, 'still');
  await waitFrames(page, 90);
  if (options.shots) {
    const dir = options.shots.replace(/[\\/]$/, '');
    await page.screenshot({ path: dir + '/' + configName + '-' + site.key + '.png' });
  }
  await mark(page, 'firstTurn');
  await turnBy(page, yaw0, fullTurn, stepCount, options.settleFrames);
  await mark(page, 'repeatTurn');
  await turnBy(page, yaw0, fullTurn, stepCount, options.settleFrames);
  await mark(page, 'walkStraight');
  await page.keyboard.down('w');
  try { await waitFrames(page, 90); } finally { await page.keyboard.up('w'); }
  await mark(page, 'walkTurn');
  await page.keyboard.down('w');
  try {
    await turnBy(page, yaw0, Math.PI, Math.max(8, Math.round(stepCount / 2)), options.settleFrames);
  } finally { await page.keyboard.up('w'); }
  await mark(page, 'end');
  return { ...state, yaw0, siteSetup, entry, entries };
}

function selectFrames(frames, fromMark, toMark) {
  const from = frames.findIndex((frame) => frame.mark === fromMark);
  const to = from < 0 ? -1 : frames.findIndex((frame, index) => index > from && frame.mark === toMark);
  return from < 0 ? [] : frames.slice(from, to < 0 ? frames.length : to);
}

function summarizeScenario(frames, fromMark, toMark) {
  const selected = selectFrames(frames, fromMark, toMark);
  const summary = summarizeSamples(selected.map((frame) => ({
    atMs: frame.at,
    frameMs: frame.gapMs,
    longTaskMs: frame.longTaskMs ?? 0,
    counters: {
      frameMs: frame.gapMs,
      cpuStages: {
        render: frame.renderMs,
        detail: frame.detailMs ?? 0,
        movement: frame.movementMs ?? 0,
        weather: frame.weatherMs ?? 0,
        feedback: frame.feedbackMs ?? 0,
      },
      gpuMs: frame.gpuMs,
      draws: frame.draws,
      triangles: frame.triangles,
      uploadBytes: frame.bufferBytes,
      cacheHits: 0,
      cacheMisses: 0,
    },
  })));
  const bufferBytes = selected.reduce((total, frame) => total + frame.bufferBytes, 0);
  const textureBytes = selected.reduce((total, frame) => total + frame.textureBytes, 0);
  const shaderCompiles = selected.reduce((total, frame) => total + frame.shaderCompiles, 0);
  const textureUploads = selected.reduce((total, frame) => total + frame.textureUploads, 0);
  const trimmed = selected.slice(2).map((frame) => frame.gapMs);
  return {
    ...summary,
    frames: selected.length,
    bufferBytes,
    textureBytes,
    shaderCompiles,
    textureUploads,
    slowest: selected
      .map((frame, index) => ({ index, at: frame.at, gapMs: frame.gapMs, renderMs: frame.renderMs, detailMs: frame.detailMs, gpuMs: frame.gpuMs, bufferBytes: frame.bufferBytes, drawCalls: frame.draws }))
      .sort((left, right) => right.gapMs - left.gapMs)
      .slice(0, 5),
    p95WithoutWarmup: trimmed.length ? summarizeSamples(trimmed.map((gapMs, index) => ({ atMs: index, frameMs: gapMs }))).p95 : null,
  };
}

async function runConfig(browser, options, configName) {
  const config = CONFIGS[configName];
  if (!config) throw new Error(`unknown config ${configName}`);
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: 1,
  });
  const { page, injected } = await preparePage(context);
  const url = `${options.url}${options.url.includes('?') ? '&' : '?'}${config.query}`;
  const startedAt = Date.now();
  await waitReady(page, options, url);
  const armSetup = [];
  for (const step of config.setup ?? []) {
    if (step === 'noCheck') {
      armSetup.push({ step, result: await page.evaluate(() => globalThis.__enginePerf.setCheckShaderErrors(false)) });
    } else if (step === 'warmup') {
      const result = await page.evaluate(() => globalThis.__enginePerf.warmup());
      armSetup.push({ step, result });
      console.log(`[perf-profile] ${configName} warmup ${JSON.stringify(result)}`);
      await waitFrames(page, 4);
    }
  }
  const memoryStart = await page.evaluate(() => globalThis.__enginePerf.memory());
  const sites = options.sites ?? SITES.map((site) => site.key);
  const scenarios = [];
  for (const siteKey of sites) {
    const site = SITES.find((candidate) => candidate.key === siteKey);
    if (!site) throw new Error(`unknown site ${siteKey}; use --list-sites to print keys`);
    const before = await frameCount(page);
    const state = await runScenario(page, site, options, config, configName);
    const frames = await page.evaluate(() => globalThis.__enginePerf.frames);
    const slice = frames.slice(before);
    const marks = await page.evaluate(() => globalThis.__enginePerf.marks);
    const steps = await page.evaluate(() => globalThis.__enginePerf.steps);
    const summary = Object.fromEntries(
      ['still', 'firstTurn', 'repeatTurn', 'walkStraight', 'walkTurn'].map((name) => [name, summarizeScenario(slice, name, name === 'walkTurn' ? 'end' : undefined)]),
    );
    scenarios.push({
      site: site.key,
      label: site.label,
      requested: { jump: site.jump, lookEast: site.lookEast, lookNorth: site.lookNorth },
      landed: state,
      siteSetup: state.siteSetup ?? [],
      marks: marks.slice(-6),
      turnSteps: steps.length,
      summary,
      frames: slice,
    });
    const first = summary.firstTurn;
    console.log(`[perf-profile] ${configName} ${site.key}: still p95 ${summary.still.p95.toFixed(1)}ms | firstTurn p95 ${first.p95.toFixed(1)}ms max ${first.max.toFixed(1)}ms | repeatTurn p95 ${summary.repeatTurn.p95.toFixed(1)}ms | buffers ${first.bufferBytes}B compiles ${first.shaderCompiles} | render ${first.stageP95.render.toFixed(1)}ms detail ${first.stageP95.detail.toFixed(1)}ms gpu ${first.gpuMsP95 === null ? 'n/a' : first.gpuMsP95.toFixed(1)}`);
  }
  const memoryEnd = await page.evaluate(() => globalThis.__enginePerf.memory());
  const lightsEnd = await page.evaluate(() => globalThis.__enginePerf.lightDigest());
  const lightState = await page.evaluate(() => globalThis.__enginePerf.lightState());
  const lightLayers = await page.evaluate(() => globalThis.__enginePerf.lightLayers());
  const programs = await page.evaluate(() => globalThis.__enginePerf.programs());
  const shaderDigest = await page.evaluate(() => (globalThis.__enginePerf.shaderDigest ? globalThis.__enginePerf.shaderDigest() : null));
  const programKeys = new Set(programs.map((program) => program.key));
  const result = {
    config: configName,
    label: config.label,
    url,
    armSetup,
    programs: { count: programs.length, uniqueKeys: programKeys.size, compilesTotal: programs.reduce((sum, program) => sum + (program.used ?? 0), 0) },
    programKeys: programs.map((program) => program.key),
    shaderDigest,
    viewport: { width: options.width, height: options.height },
    injectedViewer: injected(),
    probeInstalled: await page.evaluate(() => globalThis.__enginePerf.probeInstalled),
    gpuTimerAvailable: await page.evaluate(() => globalThis.__enginePerf.gpuTimer),
    swiftShader: options.swiftshader,
    elapsedMs: Date.now() - startedAt,
    memoryStart,
    memoryEnd,
    lightsEnd,
    lightState,
    lightLayers,
    scenarios,
  };
  await context.close();
  return result;
}

async function runAudit(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: 1,
  });
  const { page, injected } = await preparePage(context);
  const url = `${options.url}${options.url.includes('?') ? '&' : '?'}profile`;
  const startedAt = Date.now();
  await waitReady(page, options, url);
  const keys = options.sites ?? SITES.map((site) => site.key);
  const sites = [];
  for (const key of keys) {
    const site = SITES.find((candidate) => candidate.key === key);
    if (!site) throw new Error(`unknown site ${key}; use --list-sites to print keys`);
    const state = await goToSite(page, site);
    await waitFrames(page, 12);
    const sample = await page.evaluate(() => {
      const ep = globalThis.__enginePerf;
      return { audit: ep.audit(), render: ep.memory(), programs: ep.programs().length, frame: ep.frames.length };
    });
    const audit = sample.audit;
    sites.push({
      site: key,
      label: site.label,
      landed: state,
      frame: sample.frame,
      programs: sample.programs,
      render: sample.render,
      audit,
    });
    console.log(`[audit] ${site.key}: meshes ${audit.meshes} tris ${audit.triangles} draws ${sample.render.calls} hiddenMeshes ${audit.hidden.meshes} dyn ${audit.classification.dynamicMeshes} multi ${audit.classification.multiMaterialMeshes} zero ${audit.classification.zeroInstanceMeshes} static ${audit.classification.staticMeshes} batches ${audit.batching.batches.length} saved ${audit.batching.savedDraws} materials ${audit.materials.unique} warnings ${audit.warnings.length}`);
  }
  await context.close();
  return { sites, injected: injected(), elapsedMs: Date.now() - startedAt, url };
}

async function runExport(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: 1,
  });
  const { page, injected } = await preparePage(context);
  const url = `${options.url}${options.url.includes('?') ? '&' : '?'}profile`;
  await waitReady(page, options, url);
  const key = (options.sites ?? ['plaza'])[0];
  const site = SITES.find((candidate) => candidate.key === key);
  if (!site) throw new Error(`unknown site ${key}; use --list-sites to print keys`);
  const state = await goToSite(page, site);
  await waitFrames(page, 6);
  const exported = await page.evaluate((spec) => {
    const ep = globalThis.__enginePerf;
    return ep.exportStaticRegion(spec);
  }, {
    radius: Number.isFinite(options.radius) ? options.radius : 18,
    center: Array.isArray(options.center) && options.center.length === 2 ? options.center : undefined,
    cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
    minMergeMembers: Number.isFinite(options.minMergeMembers) ? options.minMergeMembers : 1,
    maxTrianglesPerMesh: Number.isFinite(options.maxTrianglesPerMesh) ? options.maxTrianglesPerMesh : 30000,
  });
  await context.close();
  return { site: key, label: site.label, landed: state, injected: injected(), exported, url };
}

async function runCompile(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: 1,
  });
  const { page, injected } = await preparePage(context);
  const url = `${options.url}${options.url.includes('?') ? '&' : '?'}profile`;
  const startedAt = Date.now();
  await waitReady(page, options, url);
  const keys = options.sites ?? SITES.map((site) => site.key);
  const destinations = await page.evaluate(() => [...document.querySelectorAll('select')].map((select) => ({
    id: select.id || null,
    options: [...select.options].map((option) => ({ value: option.value, label: option.textContent.trim() })),
  })));
  const sites = [];
  for (const key of keys) {
    const site = SITES.find((candidate) => candidate.key === key);
    if (!site) throw new Error(`unknown site ${key}; use --list-sites to print keys`);
    const state = await goToSite(page, site);
    if (Array.isArray(options.center) && options.center.length === 2) {
      // Compile a slice around the requested centre instead of the curated site.
      await page.evaluate(([east, north]) => globalThis.__enginePerf.teleport(east, north), options.center);
    }
    await waitFrames(page, 6);
    const sample = await page.evaluate((settings) => {
      const ep = globalThis.__enginePerf;
      return { compile: ep.compileWorld(settings), render: ep.memory(), frame: ep.frames.length };
    }, {
      cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
      center: options.center,
      radius: options.radius,
      minMergeMembers: options.minMergeMembers,
      maxTrianglesPerMesh: options.maxTrianglesPerMesh,
    });
    const compiled = sample.compile;
    const report = compiled.report;
    sites.push({
      site: key,
      label: site.label,
      landed: state,
      frame: sample.frame,
      render: sample.render,
      compile: compiled,
    });
    console.log(`[compile] ${site.key}: meshes ${report.candidates} chunks ${compiled.chunks.length} draws ${report.sourceDraws}->${report.drawsAfter} saved ${report.savedDraws} tris ${report.triangles} merge ${report.mergeBatches} inst ${report.instanceBatches} exempt ${Object.values(report.exempt).reduce((sum, count) => sum + count, 0)} ms ${Math.round(compiled.ms)} geometries ${compiled.memoryBefore.geometries}->${compiled.memoryCompiled.geometries}->${compiled.memoryAfterDispose.geometries}`);
  }
  await context.close();
  return { sites, destinations, injected: injected(), elapsedMs: Date.now() - startedAt, url };
}

async function runApply(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: 1,
  });
  const { page, injected } = await preparePage(context);
  const url = `${options.url}${options.url.includes('?') ? '&' : '?'}profile`;
  const startedAt = Date.now();
  await waitReady(page, options, url);
  const keys = options.sites ?? ['plaza'];
  const evidenceDir = path.resolve('.evidence/engine-perf');
  await mkdir(evidenceDir, { recursive: true });
  const sites = [];
  for (const key of keys) {
    const site = SITES.find((candidate) => candidate.key === key);
    if (!site) throw new Error(`unknown site ${key}; use --list-sites to print keys`);
    const state = await goToSite(page, site);
    await waitFrames(page, 8);
    const beforeShot = path.join(evidenceDir, `pf05-region-apply-${key}-before.png`);
    await page.screenshot({ path: beforeShot });
    const applied = await page.evaluate(({ radius, cellSize }) => globalThis.__enginePerf.applyRegion({
      radius,
      cellSize,
      keep: true,
    }), {
      radius: Number.isFinite(options.radius) ? options.radius : 30,
      cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 32,
    });
    await waitFrames(page, 3);
    const afterShot = path.join(evidenceDir, `pf05-region-apply-${key}-after.png`);
    await page.screenshot({ path: afterShot });
    const cleared = await page.evaluate(() => globalThis.__enginePerf.clearApplied());
    sites.push({
      site: key,
      label: site.label,
      landed: state,
      applied,
      cleared,
      screenshots: { before: beforeShot, after: afterShot },
    });
    console.log(
      `[apply] ${key}: calls ${applied.before.calls}->${applied.after.calls} `
      + `tris ${applied.before.triangles}->${applied.after.triangles} `
      + `masked ${applied.masked} chunks ${applied.chunks.length} ms ${Math.round(applied.compileMs)}`,
    );
  }
  await context.close();
  return { sites, injected: injected(), url, elapsedMs: Date.now() - startedAt };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.listSites) {
    for (const site of SITES) console.log(`${site.key}\t${site.label}\tjump=${site.jump}\tlookAt=${site.lookEast},${site.lookNorth}`);
    return;
  }
  let server;
  if (options.server) {
    const healthy = await waitForServer('http://127.0.0.1:5200/town-blockout.html', 1200);
    if (!healthy) {
      console.log('[perf-profile] starting vite dev server on 5200');
      server = startDevServer();
      if (!await waitForServer('http://127.0.0.1:5200/town-blockout.html', 60000)) throw new Error('dev server did not come up');
    }
  }
  const browser = await chromium.launch({
    channel: options.browser === 'msedge' ? 'msedge' : 'chrome',
    headless: true,
    args: launchArgs(options),
  });
  const browserVersion = browser.version();
  const runs = [];
  let browserClosed = false;
  if (options.audit) {
    try {
      const audited = await runAudit(browser, options);
      const evidence = {
        schema: 'town-engine-perf/scene-audit@1',
        generatedAt: new Date().toISOString(),
        browser: 'chromium ' + browserVersion,
        options: { sites: options.sites ?? SITES.map((site) => site.key), width: options.width, height: options.height },
        notes: [
          'Counts come from the real town scene via the same auditScene the compiler uses.',
          'draws/triangles are renderer.info values for the last rendered frame at the site, not a budget claim.',
          'hidden.* measures subtrees behind invisible ancestors; they are not drawn and are never batched.',
          'classification separates dynamic ancestors, multi-material, morph, custom shader and zero-instance meshes.',
          'savedDraws is the planner upside reported by the audit; it is not a measured frame-rate gain.',
        ],
        ...audited,
      };
      await mkdir(path.dirname(options.out), { recursive: true });
      await writeFile(options.out, JSON.stringify(evidence, null, 2));
      console.log(`[audit] evidence -> ${options.out}`);
    } finally {
      await browser.close();
      if (server) server.kill();
    }
    return;
  }
  if (options.exportPack) {
    try {
      const result = await runExport(browser, options);
      const {base64, manifest, ...summary} = result.exported;
      const packPath = path.resolve(options.exportPack);
      const manifestPath = packPath.replace(/\.pack$/i, '') + '.manifest.json';
      await mkdir(path.dirname(packPath), {recursive: true});
      await writeFile(packPath, Buffer.from(base64, 'base64'));
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
      const evidence = {
        schema: 'town-engine-perf/region-pack@1',
        generatedAt: new Date().toISOString(),
        browser: 'chromium ' + browserVersion,
        options: {
          url: options.url,
          site: result.site,
          radius: result.exported.radius,
          center: result.exported.anchor,
          cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
          width: options.width,
          height: options.height,
        },
        notes: [
          'This pack was compiled from the live town scene graph for the meshes around the landing point; apply() was never called and no frame was rendered from the compiler output.',
          'Region-sized meshes (terrain) and meshes over 30k triangles are deliberately kept on their original path: the pack carries nearby props/buildings only.',
          'Pack stats are compiler counts, not measured renderer.info values; runtime load evidence comes from tools/verify-static-pack.mjs --page region.',
        ],
        site: result.site,
        label: result.label,
        landed: result.landed,
        packPath,
        manifestPath,
        ...summary,
      };
      await mkdir(path.dirname(options.out), {recursive: true});
      await writeFile(options.out, JSON.stringify(evidence, null, 2));
      const stats = summary.summary.stats;
      console.log(
        `[export] ${result.site}: ${summary.summary.chunkCount} chunks, ${stats.triangles} tris, ${(summary.summary.sizeBytes / 1048576).toFixed(2)} MiB -> ${packPath}`,
      );
      console.log(`[export] evidence -> ${options.out}`);
    } finally {
      await browser.close();
      if (server) server.kill();
    }
    return;
  }
  if (options.applyRegion) {
    try {
      const applied = await runApply(browser, options);
      const evidence = {
        schema: 'town-engine-perf/region-apply@1',
        generatedAt: new Date().toISOString(),
        browser: 'chromium ' + browserVersion,
        options: {
          url: options.url,
          sites: options.sites ?? ['plaza'],
          radius: Number.isFinite(options.radius) ? options.radius : 30,
          cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 32,
          width: options.width,
          height: options.height,
        },
        notes: [
          'apply() runs on the live town scene graph for one frame, with the real camera: before/after are renderer.info values for that frame, not plan counts.',
          'This is a single pair, not the release ABBA evidence: no repeated turns, no second device, no rollback drill yet.',
          'The radius filter keeps terrain and meshes over 30k triangles on their original path; the numbers describe nearby props/buildings only.',
          'The compiler is restored and disposed immediately after the screenshots; the scene graph is left as it was.',
        ],
        ...applied,
      };
      await mkdir(path.dirname(options.out), { recursive: true });
      await writeFile(options.out, JSON.stringify(evidence, null, 2));
      console.log(`[apply] evidence -> ${options.out}`);
    } finally {
      await browser.close();
      if (server) server.kill();
    }
    return;
  }
  if (options.compile) {
    try {
      const compiled = await runCompile(browser, options);
      const evidence = {
        schema: 'town-engine-perf/region-compile@1',
        generatedAt: new Date().toISOString(),
        browser: 'chromium ' + browserVersion,
        options: {
          sites: options.sites ?? SITES.map((site) => site.key),
          cellSize: Number.isFinite(options.cellSize) ? options.cellSize : 64,
          width: options.width,
          height: options.height,
        },
        notes: [
          'compileStaticWorld runs on the live town scene graph at each site, with apply() never called: sources stay visible and no frame is rendered from proxies.',
          'drawsBefore->drawsAfter, triangles and bytes are compiler plan counts; they are not measured renderer.info values.',
          'exempt meshes and unsupported candidates stay on their original path and are counted in drawsAfter.',
          'memoryBefore/memoryCompiled/memoryAfterDispose come from renderer.info.memory and show whether the compiler released its derived geometries.',
          'A same-quality frame comparison requires the viewer story integration; these numbers are planning evidence only.',
        ],
        ...compiled,
      };
      await mkdir(path.dirname(options.out), { recursive: true });
      await writeFile(options.out, JSON.stringify(evidence, null, 2));
      console.log(`[compile] evidence -> ${options.out}`);
    } finally {
      await browser.close();
      if (server) server.kill();
    }
    return;
  }
  try {
    for (let round = 0; round < options.rounds; round += 1) {
      const order = round % 2 === 0 ? options.configs : [...options.configs].reverse();
      for (const configName of order) {
        console.log(`[perf-profile] round ${round + 1}/${options.rounds} config ${configName}`);
        if (options.isolated) {
          // A persistent browser lets the GPU process cache linked programs, so
          // the first arm eats every cold-start stall. One browser per arm keeps
          // the paired comparison honest.
          const scoped = await chromium.launch({
            channel: options.browser === 'msedge' ? 'msedge' : 'chrome',
            headless: true,
            args: launchArgs(options),
          });
          try {
            runs.push({ round: round + 1, browser: 'chromium ' + scoped.version(), ...(await runConfig(scoped, options, configName)) });
          } finally {
            await scoped.close();
          }
        } else {
          runs.push({ round: round + 1, ...(await runConfig(browser, options, configName)) });
        }
      }
    }
  } finally {
    if (!browserClosed) {
      await browser.close();
      browserClosed = true;
    }
    if (server) server.kill();
  }
  const evidence = {
    schema: 'town-engine-perf/profile@1',
    generatedAt: new Date().toISOString(),
    browser: 'chromium ' + browserVersion,
    options: { sites: options.sites ?? SITES.map((site) => site.key), steps: options.steps, settleFrames: options.settleFrames, rounds: options.rounds, configs: options.configs, cold: options.cold, isolated: options.isolated },
    notes: [
      'gapMs is the wall-clock frame interval between animation frames (vsync capped).',
      'renderMs is the JS time spent inside renderer.render (command submission, not GPU execution).',
      'gpuMs comes only from EXT_disjoint_timer_query_webgl2 and is null when unavailable.',
      'bufferBytes counts bufferData/bufferSubData payloads: index rebuilds and attribute uploads.',
      'swiftShader runs are functional evidence only and must not be used as performance proof.',
      'cold+isolated arms each get a fresh GPU process with shader/program caches disabled, so the first arm does not warm the driver for the rest.',
    ],
    runs,
  };
  await mkdir(path.dirname(options.out), { recursive: true });
  await writeFile(options.out, JSON.stringify(evidence, null, 2));
  console.log(`[perf-profile] evidence -> ${options.out}`);
}

const run = process.argv[2] === '--production-turn'
  ? import('./verify-engine-perf-production-turn.mjs').then(({productionTurnProfile}) => productionTurnProfile(process.argv[3],process.argv[4]))
  : main();
run.catch((error) => {
  console.error(error);
  process.exit(1);
});
