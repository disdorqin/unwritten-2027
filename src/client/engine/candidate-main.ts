import { Entity, StandardMaterial, Color } from 'playcanvas';
import { bootstrap, type EngineHost } from './bootstrap';
import { ChunkStreamPlanner, StreamingResources } from './world/streaming';
import { SupportIndex } from './physics/support';
import { InputBridge } from './player/input';
import { MaterialFamilyRegistry, decideCompile } from './rendering/materials';
import { initialPerfPolicy } from '../../../tools/voxel-tavern/town-blockout/engine-perf/residency';

/**
 * ENGINE candidate host entry. NOT the production entry (town-blockout.html).
 * This proves the 4.0 foundation end-to-end: real device, static floor mesh,
 * canonical support query, input bridge, material family and stream planning.
 * A single box is a wiring probe, NOT full-map performance evidence.
 */
const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;
const diag = document.getElementById('diag') as HTMLDivElement;

interface CandidateState {
  host: EngineHost;
  input: InputBridge;
  planner: ChunkStreamPlanner;
  resources: StreamingResources<unknown>;
  support: SupportIndex;
  materials: MaterialFamilyRegistry;
  camera: Entity;
  streamTick: number;
}

function renderDiagnostics(state: CandidateState): void {
  const d = state.host.diagnostics;
  const backendClass = state.host.backend === 'unknown' ? 'err' : 'ok';
  const support = state.support.query({ east: 0, north: 0, heightH: 1.6, maxDrop: 2 });
  const plans = state.planner.plan({ east: 0, north: 0 });
  diag.innerHTML =
    `<b>未写镇 4.0 ENGINE 候选宿主</b>  <span class="warn">NON-PRODUCTION · 接线探针，非全图性能</span>\n` +
    `PlayCanvas: 2.24.3 (locked)  |  schema: world-v4/1\n` +
    `backend: <span class="${backendClass}">${state.host.backend}</span>  created=${d.created}  attempted=${d.attempted.join('>')}\n` +
    `canvas: ${canvas.width}x${canvas.height} (css ${canvas.clientWidth}x${canvas.clientHeight})\n` +
    `input: ${state.input.state.active ? 'active' : 'released'} (pointerLock=OFF)\n` +
    `support@(0,0): ${support ? `top=${support.topH} (${support.canonicalId})` : 'none'}\n` +
    `chunks: ${plans.length} near=${plans.filter((p) => p.tier === 'near').length}  cache=${state.resources.bytes}B\n` +
    `decision(fixed-static)=${decideCompile('fixed-static', { chunk: 'c', material: 'm', staticGeometry: true, transparent: false, interactive: false, skinned: false })}`;
}

function buildProbeScene(state: CandidateState): void {
  const { app } = state.host;
  const mat = state.materials.get({ id: 'probe-stone', color: 0x6b7280, roughness: 0.9, metalness: 0 });
  const floor = new Entity('probe:floor');
  floor.addComponent('render', { type: 'box', material: mat });
  floor.setLocalScale(32, 0.4, 32);
  floor.setPosition(0, -0.2, 0);
  app.root.addChild(floor);

  // Canonical support mirrors this floor's top surface (0m), not guessed from mesh.
  state.support.insert({
    id: 'probe.floor', canonicalId: 'uw.probe.floor',
    footprint: { west: -16, east: 16, south: -16, north: 16 },
    topH: 0, bottomH: -0.4, walkable: true,
  });

  const camera = new Entity('probe:camera');
  camera.addComponent('camera', { clearColor: new Color(0.06, 0.08, 0.11) });
  camera.setPosition(0, 1.6, 8);
  camera.lookAt(0, 0.8, 0);
  app.root.addChild(camera);
  state.camera = camera;
}

async function main(): Promise<void> {
  let disposeHost: (() => void) | undefined;
  try {
    const host = await bootstrap({ canvas });
    disposeHost = host.destroy;
    const planner = new ChunkStreamPlanner({ ...initialPerfPolicy, near: 128, middle: 384, far: 1536 });
    planner.register({ owner: 'probe', id: 'probe-town', revision: 'r1', west: -16, east: 16, south: -16, north: 16, staticGeometry: true, coverageRequired: true });
    const resources = new StreamingResources<unknown>({ cacheBytes: 8 * 1024 * 1024, frameBudget: { ms: 4, bytes: 512 * 1024 } });
    const state: CandidateState = {
      host,
      input: new InputBridge({ canvas }),
      planner,
      resources,
      support: new SupportIndex(),
      materials: new MaterialFamilyRegistry(host.app),
      camera: new Entity('probe:camera:placeholder'),
      streamTick: 0,
    };
    host.deferCleanup(() => state.input.destroy());
    host.deferCleanup(() => state.materials.clear());
    const onPageHide = () => host.destroy();
    window.addEventListener('pagehide', onPageHide, { once: true });
    host.deferCleanup(() => window.removeEventListener('pagehide', onPageHide));
    buildProbeScene(state);
    renderDiagnostics(state);

    host.app.on('update', (dt: number) => {
      state.input.update();
      if (++state.streamTick % 30 === 0) renderDiagnostics(state);
      void dt;
    });
    (window as unknown as { __uw4Engine?: CandidateState }).__uw4Engine = state;
    host.deferCleanup(() => { delete (window as unknown as { __uw4Engine?: CandidateState }).__uw4Engine; });
    host.app.start();
  } catch (err) {
    disposeHost?.();
    diag.innerHTML = `<b>ENGINE 候选宿主启动失败</b>\n<span class="err">${String(err)}</span>`;
    console.error(err);
  }
}

void main();
