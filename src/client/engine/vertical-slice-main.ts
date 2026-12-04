/**
 * 4.0 ENGINE G1 candidate — FIRST REAL VERTICAL SLICE (NON-PRODUCTION).
 *
 * Loads B's REAL fixed-SHA legacy assets (town registry, GLBs, collision
 * sidecars) through the production DomainLoader path: real PlayCanvas container
 * loading -> semantic instance -> ENH transform -> real collision sidecar ->
 * atomic mount -> real support query. The player camera follows the existing
 * authority; input flows through the MotionAuthorityPort to the existing WS
 * Presence endpoint. Nothing here regenerates geometry from camera yaw.
 *
 * This is a candidate, not the live entry. It does not claim full-map FPS,
 * mobile parity or G2 completeness. Those gates need the real world + devices.
 */
import { Color, Entity } from 'playcanvas';
import { bootstrap, type EngineHost } from './bootstrap';
import { ChunkStreamPlanner, StreamingResources } from './world/streaming';
import { SupportIndex } from './physics/support';
import { ContainerRegistry, configureDecoders } from './assets/registry';
import { InputBridge } from './player/input';
import { MotionAuthorityPort } from './player/motion-authority';
import { PresenceClient } from './network/presence-client';
import { DomainLoader, type CompiledRegistry, type DomainLoadReport } from './world/domain-loader';
import { MaterialFamilyRegistry } from './rendering/materials';
import { RenderPipeline, FrameSampler, type PerfSummary } from './rendering/pipeline';
import { initialPerfPolicy } from '../../../tools/voxel-tavern/town-blockout/engine-perf/residency';

const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;
const diag = document.getElementById('diag') as HTMLDivElement;

interface SliceState {
  host: EngineHost;
  input: InputBridge;
  planner: ChunkStreamPlanner;
  resources: StreamingResources<unknown>;
  support: SupportIndex;
  containers: ContainerRegistry;
  loader: DomainLoader;
  motion: MotionAuthorityPort;
  presence: PresenceClient | null;
  materials: MaterialFamilyRegistry;
  render: RenderPipeline;
  sampler: FrameSampler;
  camera: Entity;
  report: DomainLoadReport | null;
  sliceBase: string;
  coldFirstFrameMs: number | null;
}

function fmt(r: DomainLoadReport | null): string {
  if (!r) return '(no report)';
  const mounted = r.chunks.filter((c) => c.state === 'mounted').length;
  const failed = r.chunks.filter((c) => c.state === 'failed').length;
  const ents = r.chunks.reduce((s, c) => s + c.runtime.sceneEntities, 0);
  const cols = r.chunks.reduce((s, c) => s + c.runtime.colliders, 0);
  const blocks = r.chunks.reduce((s, c) => s + c.runtime.blockers, 0);
  return `chunks=${r.structural.chunks} mounted=${mounted} failed=${failed} `
    + `sceneEntities=${ents} colliders=${cols} blockers=${blocks} blocked=${r.blocked.length}`;
}

function renderDiag(s: SliceState): void {
  const d = s.host.diagnostics;
  const supportAtSpawn = s.support.query({ east: 0, north: 0, heightH: 2, maxDrop: 4 });
  diag.innerHTML =
    `<b>未写镇 4.0 · G1 真实纵切候选</b> <span class="warn">NON-PRODUCTION</span>\n`
    + `PlayCanvas 2.24.3 (locked) | backend: ${s.host.backend} (${d.attempted.join('>')})\n`
    + `source: B v4-legacy-migration @140d6a3a (read-only fixed SHA)\n`
    + `loader: ${fmt(s.report)}\n`
    + `containers: loaded=${s.containers.loadedCount} pending=${s.containers.pendingCount}\n`
    + `support@(0,0): ${supportAtSpawn ? `topH=${supportAtSpawn.topH.toFixed(2)} (${supportAtSpawn.canonicalId})` : 'none (no walkable floor at origin)'}\n`
    + `input: ${s.input.state.active ? 'active' : 'released'} (pointerLock=OFF)\n`
    + `motion: ${JSON.stringify(s.motion.state)}\n`
    + `presence: ${s.presence?.currentStatus ?? 'offline (no --ws)'}\n`
    + `camera: ${s.camera.getPosition().toString()}`;
}

function setupCamera(host: EngineHost): Entity {
  const camera = new Entity('slice:camera');
  camera.addComponent('camera', { clearColor: new Color(0.07, 0.09, 0.13) });
  camera.setPosition(0, 2, 6);
  camera.lookAt(0, 1, 0);
  host.app.root.addChild(camera);
  return camera;
}

async function main(): Promise<void> {
  try {
    const host = await bootstrap({ canvas });
    // Decoders are optional; the copied B GLBs are plain (no Draco/Basis), so
    // skipping decoder init is truthful and avoids a wasm fetch that isn't needed.
    const params = new URLSearchParams(location.search);
    const sliceBase = params.get('assets') ?? '/vertical-slice';
    const wsPath = params.get('ws');

    const planner = new ChunkStreamPlanner({ ...initialPerfPolicy, near: 1e9, middle: 2e9, far: 3e9 });
    const resources = new StreamingResources<unknown>({
      cacheBytes: 64 * 1024 * 1024,
      frameBudget: { ms: 4, bytes: 2 * 1024 * 1024 },
    });
    const support = new SupportIndex();
    const containers = new ContainerRegistry(host.app);
    const materials = new MaterialFamilyRegistry(host.app);
    const render = new RenderPipeline(host.app, {
      clusteredLighting: true, shadows: true, dayNight: false, weather: 'none', backend: host.backend,
    });
    const sampler = new FrameSampler(host.app);
    const camera = setupCamera(host);

    const loader = new DomainLoader({
      app: host.app,
      planner,
      support,
      containers,
      assetBaseUrl: sliceBase,
      fetchSidecar: async (uri) => {
        const res = await fetch(`${sliceBase.replace(/\/$/, '')}/${uri}`);
        if (!res.ok) throw new Error(`sidecar ${uri} -> HTTP ${res.status}`);
        return res.json();
      },
    });

    // Fetch the REAL registry (compiled by B at fixed SHA).
    const regRes = await fetch(`${sliceBase.replace(/\/$/, '')}/town.registry.json`);
    if (!regRes.ok) throw new Error(`registry fetch -> HTTP ${regRes.status}`);
    const registry = await regRes.json() as CompiledRegistry;
    loader.index(registry);

    // Input + authority (no pointer lock, no second physics).
    let presence: PresenceClient | null = null;
    const motion = new MotionAuthorityPort({
      sendInputs: (inputs, baseline) => presence?.sendInputs(inputs, baseline),
      sendAction: (msg) => presence?.sendAction(msg),
    });
    const input = new InputBridge({ canvas });

    if (wsPath) {
      presence = new PresenceClient({
        path: wsPath,
        identity: { code: params.get('code') ?? 'DEMO', name: params.get('name') ?? '访客' },
        onSnapshot: (snap) => motion.onSnapshot(snap, Number(params.get('id') ?? 1)),
      });
      presence.connect();
    }

    const state: SliceState = {
      host, input, planner, resources, support, containers, loader, motion,
      presence, materials, render, sampler, camera, report: null, sliceBase,
      coldFirstFrameMs: null,
    };
    (window as unknown as { __uw4Slice?: SliceState }).__uw4Slice = state;
    // Perf probe: headless/host drives a measured window and reads a REAL summary.
    (window as unknown as { __uw4Perf?: { summary: () => PerfSummary; reset: () => void } }).__uw4Perf = {
      summary: () => sampler.summarize(host.backend, render.software),
      reset: () => { /* sampling window continues; callers compare frame indices */ },
    };

    // Mount all indexed chunks through the REAL async loader (parallel, atomic each).
    const reports = await Promise.all(
      [...(function* () {
        for (const c of registry.chunks) yield loader.mountChunk(c.chunkId, { lod: 0 });
      })()],
    );
    state.report = loader.report();
    void reports;
    renderDiag(state);

    // Kick decoder init only if a GLB actually reports needing it (none here).
    void configureDecoders;

    let frame = 0;
    let lastCpuStart = performance.now();
    host.app.on('update', (dt: number) => {
      const cpuStart = sampler.begin();
      input.update();
      motion.sample(input.state, 0, 0); // neutral move; real x/z fed by anchor-driven test hooks
      motion.projectCamera(camera, 'first');
      // record() the previous frame so its GPU timer query is already read.
      if (frame > 0) sampler.record(lastCpuStart);
      lastCpuStart = cpuStart;
      if (frame === 0) state.coldFirstFrameMs = performance.now() - cpuStart;
      if (++frame % 30 === 0) renderDiag(state);
    });
    host.app.start();
  } catch (err) {
    diag.innerHTML = `<b>G1 纵切候选启动失败</b>\n<span class="err">${String(err)}</span>`;
    console.error(err);
  }
}

void main();
