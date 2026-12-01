import * as THREE from 'three';
import {PerfEngine} from '../engine-perf/core/engine';
import type {ChunkDescriptor} from '../engine-perf/core/contracts';
import {ThreeRenderPort} from '../engine-perf/adapters/three-render-port';
import type {ThreeHandle, ThreePayload} from '../engine-perf/adapters/three-render-port';
import {WorkerMeshBuilder} from '../engine-perf/adapters/worker-builder';
import type {WorkerPort} from '../engine-perf/adapters/worker-builder';
import {ThreeVisibility} from '../engine-perf/adapters/three-visibility';

/**
 * Real-browser integration harness for engine-perf.
 *
 * This is deliberately not a performance benchmark: it proves the streaming
 * pipeline works end to end in a browser (chunks registered, built on real
 * workers, uploaded through the Three render port, swapped on foot movement).
 * FPS numbers from this page are never used as evidence.
 */

const CHUNK_SIZE = 64;
const HALF = CHUNK_SIZE / 2;
const RADIUS = 4;
const BUDGET = {ms: 2, bytes: 512 * 1024};
const WORKER_SOURCE = `
function addBox(positions, normals, indices, base, cx, cy, cz, hx, hy, hz) {
  const corners = [
    [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz],
    [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
  ];
  const faces = [
    {normal: [0, 1, 0], corners: [4, 5, 6, 7]},
    {normal: [0, -1, 0], corners: [0, 3, 2, 1]},
    {normal: [0, 0, 1], corners: [3, 2, 6, 7]},
    {normal: [0, 0, -1], corners: [0, 4, 7, 1]},
    {normal: [1, 0, 0], corners: [1, 7, 6, 2]},
    {normal: [-1, 0, 0], corners: [0, 3, 5, 4]},
  ];
  let vertex = base;
  for (const face of faces) {
    const quad = face.corners.map((index) => corners[index]);
    for (const corner of [quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]]) {
      positions.push(corner[0], corner[1], corner[2]);
      normals.push(face.normal[0], face.normal[1], face.normal[2]);
      indices.push(vertex++);
    }
  }
}
self.onmessage = (event) => {
  const message = event.data;
  if (!message || message.type !== 'build') return;
  let seed = (message.seed >>> 0) || 1;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const positions = [];
  const normals = [];
  const indices = [];
  const boxes = 48;
  for (let box = 0; box < boxes; box += 1) {
    const hx = 1 + rand() * 3;
    const hy = 1 + rand() * 6;
    const hz = 1 + rand() * 3;
    const cx = (rand() - 0.5) * 56;
    const cz = (rand() - 0.5) * 56;
    addBox(positions, normals, indices, box * 36, cx, hy, cz, hx, hy, hz);
  }
  const output = {positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices)};
  self.postMessage({taskId: message.taskId, ok: true, output}, [output.positions.buffer, output.normals.buffer, output.indices.buffer]);
};
`;

const status = document.getElementById('status') as HTMLDivElement | null;
const canvas = document.getElementById('demo-canvas') as HTMLCanvasElement;

const renderer = new THREE.WebGLRenderer({canvas, antialias: false, powerPreference: 'high-performance'});
renderer.setPixelRatio(1);
renderer.setSize(canvas.clientWidth || 960, canvas.clientHeight || 540, false);
renderer.setClearColor(0x0b1220);
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0b1220, 200, 700);
const camera = new THREE.PerspectiveCamera(65, (canvas.clientWidth || 960) / (canvas.clientHeight || 540), 0.5, 1200);
const sky = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.1);
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(200, 400, -150);
scene.add(sky, sun);

const material = new THREE.MeshLambertMaterial({color: 0xd6d3c8});
const foot = {east: 0, north: 0};
const errors: string[] = [];
const workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], {type: 'text/javascript'}));

function portFor(worker: Worker): WorkerPort {
  const port: WorkerPort = {
    postMessage: (message, transfer) => worker.postMessage(message, transfer ? [...(transfer as unknown as Transferable[])] : []),
    terminate: () => worker.terminate(),
    onmessage: null,
    onerror: null,
  };
  worker.onmessage = (event) => port.onmessage?.({data: event.data});
  worker.onerror = (event) => port.onerror?.({message: event.message});
  return port;
}

const builder = new WorkerMeshBuilder<ThreePayload>({
  workerCount: 2,
  timeoutMs: 8000,
  createWorker: () => portFor(new Worker(workerUrl)),
  messageFor: (request) => ({
    message: {type: 'build', id: request.key.id, seed: seedOf(request.key.id)},
  }),
  assemble: (output, request) => {
    const data = output as {positions: Float32Array; normals: Float32Array; indices: Uint32Array};
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const object = new THREE.Mesh(geometry, material);
    // The worker builds each chunk around its local origin; place it at the
    // chunk's world cell so the demo streams real world-space geometry.
    const [cellEast, cellNorth] = request.key.id.split(':').map((part) => Number(part));
    object.position.set(cellEast * CHUNK_SIZE, 0, -cellNorth * CHUNK_SIZE);
    const bytes = data.positions.byteLength + data.normals.byteLength + data.indices.byteLength;
    return {value: {object, bytes, owned: true}, bytes, dispose: () => {}};
  },
  onError: (error, info) => errors.push(`${info.stage}:${error.message}`),
});

const port = new ThreeRenderPort({
  scene,
  renderer: {info: {render: renderer.info.render}},
  makeDrawReady: (object, view) => {
    // Real make-draw-ready work: bind the material then compile this subtree.
    if (view) renderer.compile(object, view as THREE.Camera);
  },
});
const visibility = new ThreeVisibility();
const engine = new PerfEngine<ThreePayload, ThreeHandle>({
  builder,
  port,
  cacheBytes: 96 * 1024 * 1024,
  budget: BUDGET,
  maxBuildsPerFrame: 4,
  maxBuildsInFlight: 6,
  warmTimeoutMs: 2000,
  onError: (error) => errors.push(`${error.stage}:${error.error}`),
});

function seedOf(id: string): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function chunkDescriptors(): ChunkDescriptor[] {
  const chunks: ChunkDescriptor[] = [];
  for (let ix = -RADIUS; ix <= RADIUS; ix += 1) {
    for (let iz = -RADIUS; iz <= RADIUS; iz += 1) {
      const east = ix * CHUNK_SIZE;
      const north = iz * CHUNK_SIZE;
      chunks.push({
        owner: 'demo',
        id: `${ix}:${iz}`,
        revision: 'r1',
        west: east - HALF,
        east: east + HALF,
        south: north - HALF,
        north: north + HALF,
        staticGeometry: true,
        coverageRequired: false,
      });
    }
  }
  return chunks;
}

for (const chunk of chunkDescriptors()) engine.register(chunk);

let frames = 0;
let last = performance.now();
const drawStats = {triangles: 0, calls: 0, hidden: 0};
const chunkBoxes = new Map<string, THREE.Box3>();
for (const chunk of chunkDescriptors()) {
  chunkBoxes.set(chunk.id, new THREE.Box3(new THREE.Vector3(chunk.west, 0, -chunk.north), new THREE.Vector3(chunk.east, 24, -chunk.south)));
}

function viewCamera(): void {
  camera.position.set(foot.east, 14, -foot.north);
  camera.lookAt(foot.east, 14, -foot.north - 100);
  camera.updateMatrixWorld();
}

function tick(now: number): void {
  const frameMs = Math.min(100, now - last);
  last = now;
  viewCamera();
  const revision = visibility.update(camera);
  const plan = engine.prepareFrame({east: foot.east, north: foot.north, frameMs, nowMs: now, camera});
  const commit = engine.commitReady(BUDGET);
  let hidden = 0;
  for (const [id, box] of chunkBoxes) {
    if (!visibility.isVisible(id, box)) hidden += 1;
  }
  renderer.render(scene, camera);
  drawStats.triangles = renderer.info.render.triangles;
  drawStats.calls = renderer.info.render.calls;
  drawStats.hidden = hidden;
  frames += 1;
  if (frames % 10 === 0) {
    const stats = engine.stats();
    if (status) {
      status.textContent = `frames ${frames} | shown ${stats.shown}/${stats.chunks} | gpu ${(stats.gpuBytes / 1024 / 1024).toFixed(1)}MB | draws ${drawStats.calls} | tris ${drawStats.triangles} | hidden ${hidden} | revision ${revision} | plan ${plan.scheduled}/${plan.pruned} | up ${commit.uploadsCompleted}`;
    }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

type IntegrationStats = {
  frames: number;
  foot: {east: number; north: number};
  engine: ReturnType<typeof engine.stats>;
  port: ReturnType<typeof port.stats>;
  builder: ReturnType<typeof builderStats>;
  visibility: {frames: number; tests: number; hidden: number};
  draw: {calls: number; triangles: number; hiddenChunks: number};
  errors: string[];
};

function builderStats(): {workers: number; inFlight: number; queued: number; crashes: number} {
  const internal = builder as unknown as {workers: unknown[]; inFlight: Map<unknown, unknown>; queue: unknown[]; crashes: number};
  return {
    workers: internal.workers.length,
    inFlight: internal.inFlight.size,
    queued: internal.queue.length,
    crashes: internal.crashes ?? 0,
  };
}

declare global {
  interface Window {
    __enginePerfIntegration?: {
      ready: boolean;
      setFoot(east: number, north: number): void;
      waitFrames(count: number): Promise<void>;
      stats(): IntegrationStats;
      reset(): void;
    };
  }
}

window.__enginePerfIntegration = {
  ready: true,
  setFoot(east: number, north: number) {
    foot.east = east;
    foot.north = north;
  },
  waitFrames(count: number) {
    return new Promise<void>((resolve) => {
      const target = frames + Math.max(1, count);
      const check = () => (frames >= target ? resolve() : requestAnimationFrame(check));
      check();
    });
  },
  stats(): IntegrationStats {
    return {
      frames,
      foot: {...foot},
      engine: engine.stats(),
      port: port.stats(),
      builder: builderStats(),
      visibility: {...visibility.stats},
      draw: {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, hiddenChunks: drawStats.hidden},
      errors: [...errors],
    };
  },
  reset() {
    frames = 0;
    errors.length = 0;
  },
};

if (status) status.textContent = 'ready';
