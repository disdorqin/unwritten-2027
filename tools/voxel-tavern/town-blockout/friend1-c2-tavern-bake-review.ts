import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  InstancedMesh,
  PerspectiveCamera,
  PointLight,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import {createWarriorCityShell} from './underground-warrior-city-shell.js';
import {mountTownC2R30Tavern} from './town-c2-r30-tavern.js';
import {
  bakeTavernInstanceLighting,
  type TavernInstanceBakeOptions,
  type TavernInstanceBakeResult,
} from './engine-perf/adapters/tavern-instance-bake.js';

/**
 * FF03 local A/B review for the C2-R02 dungeon tavern. It uses the same shell,
 * night ambient/moon/fog and the three certified vantages as the A review page,
 * then swaps only the tavern's lighting model:
 *
 *   realtime: two PointLights named `town-c2-r30-tavern/warm-pool`
 *   baked:    per-instance warm falloff + contact AO, warm pools hidden
 *
 * `?bake=1` opens in baked mode. B toggles at runtime, 1–3 select a vantage.
 * Review-only; no production mount, no authority, no registration.
 */
type Mode = 'realtime' | 'baked';

interface Vantage {
  readonly name: string;
  readonly east: number;
  readonly north: number;
  readonly yaw: number;
}

interface BakeState {
  readonly mode: Mode;
  readonly pieces: number;
  readonly draws: number;
  readonly tris: number;
  readonly realLights: number;
  readonly instanceColorMeshes: number;
  readonly frames: number;
  readonly lastFrameMs: number;
  readonly averageTint: number;
  readonly siteCertified: boolean;
  readonly views: readonly Vantage[];
  readonly bakeMs: number;
  readonly lightsRemoved: number;
  readonly minTint: number;
  readonly maxTint: number;
  readonly gridCells: number;
}

interface BrightnessMeasurement {
  readonly averageLuminance: number;
  readonly meanRgb: readonly [number, number, number];
  readonly histogram: readonly number[];
  readonly width: number;
  readonly height: number;
  readonly sampleCount: number;
}

interface FrameTiming {
  readonly count: number;
  readonly median: number;
  readonly p95: number;
  readonly min: number;
  readonly max: number;
  readonly average: number;
}

const BAKE_OPTIONS: TavernInstanceBakeOptions = Object.freeze({
  // Cold basement floor, then a Reinhard tone map so the two warm pools keep a
  // radial gradient instead of hard-clamping every lamp-facing brick to white.
  ambient: [.62, .63, .69] as const,
  aoRadius: 1.0,
  aoStrength: .32,
  gridSize: .30,
  samples: 4,
  falloff: 'inverse-square',
  maxTint: 2.0,
  removeLights: 2,
  // Power matches the real PointLights (6.5/5.5); exposure does the lifting.
  lamps: [
    {position: [125, 3.24, -22.7], color: 0xe5a45d, power: 13.0, distance: 11, decay: 2},
    {position: [121.2, .8, -22.3], color: 0xe5a45d, power: 11.0, distance: 11, decay: 2},
  ],
});

const views: readonly Vantage[] = Object.freeze([
  {name: '门口', east: 125, north: 16.0, yaw: 0},
  {name: '吧台', east: 125, north: 20.4, yaw: 0},
  {name: '室内回望', east: 127.2, north: 21.4, yaw: Math.PI},
]);

const query = new URLSearchParams(location.search);
const night = true;
const scene = new Scene();
scene.name = 'friend1-c2-tavern-bake-review';
const shell = createWarriorCityShell();
scene.add(shell.group);
const tavern = mountTownC2R30Tavern({
  site: {domainId: 'review:ff03:c2-tavern-bake', east: 0, north: 0, height: 0, yaw: 0},
  supportsSite: () => true,
  readNight: () => night,
  readLightBudget: () => (night ? 2 : 0),
});
scene.add(tavern.group);

const ambient = new AmbientLight(0xffffff, .62);
const moon = new DirectionalLight(0xbcd0e8, .35);
moon.position.set(20, 40, 10);
scene.add(ambient, moon);

const camera = new PerspectiveCamera(68, 1, .06, 400);
const renderer = new WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
document.querySelector('#scene')!.append(renderer.domElement);

let selected = 0;
let yaw = views[0]!.yaw;
let foot = {east: views[0]!.east, north: views[0]!.north, height: 0};
const keys = new Set<string>();
let frames = 0, lastFrameMs = 0, last = performance.now();
let mode: Mode = query.get('bake') === '1' ? 'baked' : 'realtime';
let bakeResult: TavernInstanceBakeResult | null = null;
let bakeMs = 0;

function lighting() {
  scene.background = new Color(0x1c2027);
  scene.fog = new Fog(0x1c2027, 40, 190);
  ambient.intensity = .34;
  moon.intensity = .22;
}

function choose(index: number) {
  selected = index;
  const view = views[index]!;
  foot = {east: view.east, north: view.north, height: 0};
  yaw = view.yaw;
}

function applyBake() {
  bakeResult?.restore();
  bakeResult = bakeTavernInstanceLighting(tavern.group, BAKE_OPTIONS);
  bakeMs = bakeResult.milliseconds;
}

function clearBake() {
  bakeResult?.restore();
  bakeResult = null;
  bakeMs = 0;
}

function setMode(next: Mode) {
  if (next === mode) return;
  if (next === 'baked') applyBake();
  else clearBake();
  mode = next;
}

function setView(index: number) {
  const safe = Math.max(0, Math.min(views.length - 1, Math.floor(index)));
  choose(safe);
}

function countWarmLights(): number {
  let count = 0;
  tavern.group.traverse(object => {
    const light = object as PointLight;
    if (light.isPointLight === true && light.name === 'town-c2-r30-tavern/warm-pool' && light.visible) count += 1;
  });
  return count;
}

function countInstanceColorMeshes(): number {
  let count = 0;
  tavern.group.traverse(object => {
    const mesh = object as InstancedMesh;
    if (mesh.isInstancedMesh === true && mesh.instanceColor !== null) count += 1;
  });
  return count;
}

function state(): BakeState {
  const stats = tavern.stats();
  return {
    mode,
    pieces: stats.pieceCount,
    draws: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
    realLights: countWarmLights(),
    instanceColorMeshes: countInstanceColorMeshes(),
    frames,
    lastFrameMs,
    averageTint: bakeResult?.averageTint ?? 0,
    siteCertified: stats.siteCertified,
    views,
    bakeMs,
    lightsRemoved: bakeResult?.lightsRemoved ?? 0,
    minTint: bakeResult?.minTint ?? 0,
    maxTint: bakeResult?.maxTint ?? 0,
    gridCells: bakeResult?.gridCells ?? 0,
  };
}

let readbackCanvas: HTMLCanvasElement | null = null;
function measure(): BrightnessMeasurement {
  const source = renderer.domElement;
  const canvas = readbackCanvas ?? (readbackCanvas = document.createElement('canvas'));
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context || canvas.width === 0 || canvas.height === 0) {
    return {
      averageLuminance: 0,
      meanRgb: [0, 0, 0],
      histogram: new Array<number>(16).fill(0),
      width: canvas.width,
      height: canvas.height,
      sampleCount: 0,
    };
  }
  context.drawImage(source, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const histogram = new Array<number>(16).fill(0);
  let luminanceSum = 0, redSum = 0, greenSum = 0, blueSum = 0;
  const sampleCount = pixels.length / 4;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const r = pixels[offset]!, g = pixels[offset + 1]!, b = pixels[offset + 2]!;
    const luminance = r * .2126 + g * .7152 + b * .0722;
    luminanceSum += luminance;
    redSum += r;
    greenSum += g;
    blueSum += b;
    histogram[Math.min(15, Math.floor(luminance / 16))]! += 1;
  }
  return {
    averageLuminance: sampleCount === 0 ? 0 : luminanceSum / sampleCount,
    meanRgb: sampleCount === 0
      ? [0, 0, 0]
      : [redSum / sampleCount, greenSum / sampleCount, blueSum / sampleCount],
    histogram,
    width: canvas.width,
    height: canvas.height,
    sampleCount,
  };
}

function benchmarkFrames(count = 120): Promise<FrameTiming> {
  const target = Math.max(10, Math.min(600, Math.floor(count)));
  return new Promise(resolve => {
    const durations: number[] = [];
    let previous = performance.now();
    const tick = (now: number) => {
      durations.push(now - previous);
      previous = now;
      if (durations.length < target) {
        requestAnimationFrame(tick);
        return;
      }
      durations.sort((a, b) => a - b);
      const pick = (quantile: number) => durations[Math.min(durations.length - 1, Math.floor(quantile * (durations.length - 1)))]!;
      resolve({
        count: target,
        median: pick(.5),
        p95: pick(.95),
        min: durations[0]!,
        max: durations[durations.length - 1]!,
        average: durations.reduce((sum, duration) => sum + duration, 0) / durations.length,
      });
    };
    requestAnimationFrame(tick);
  });
}

addEventListener('keydown', event => {
  if (/^Digit[1-3]$/.test(event.code)) setView(Number(event.code.slice(-1)) - 1);
  else if (event.code === 'KeyB' && !event.repeat) setMode(mode === 'baked' ? 'realtime' : 'baked');
  else keys.add(event.code);
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('blur', () => keys.clear());
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
choose(0);
lighting();
if (mode === 'baked') applyBake();

function render(time: number) {
  lastFrameMs = time - last;
  last = time;
  frames += 1;
  const dt = Math.min(.05, lastFrameMs / 1000);
  if (keys.has('ArrowLeft')) yaw -= dt * 1.8;
  if (keys.has('ArrowRight')) yaw += dt * 1.8;
  const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
  const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
  const dx = (Math.sin(yaw) * forward + Math.cos(yaw) * side) * dt * 2.6;
  const dn = (Math.cos(yaw) * forward - Math.sin(yaw) * side) * dt * 2.6;
  const east = foot.east + dx, north = foot.north + dn;
  if (tavern.canStand(east, north)) foot = {...foot, east, north};
  camera.position.set(foot.east, foot.height + 1.65, -foot.north);
  camera.lookAt(new Vector3(foot.east + Math.sin(yaw), foot.height + 1.65, -foot.north - Math.cos(yaw)));
  renderer.render(scene, camera);
  if (frames % 10 === 0) {
    const stats = tavern.stats();
    document.querySelector('#hud')!.textContent =
      `${views[selected]!.name} · ${mode === 'baked' ? '烘焙' : '实时'} · ${foot.east.toFixed(2)}/${foot.north.toFixed(2)} · ` +
      `${renderer.info.render.calls} draws · ${stats.pieceCount} pieces · ${countWarmLights()} real lights`;
  }
  requestAnimationFrame(render);
}

Object.defineProperty(window, '__tavernBake', {
  value: Object.freeze({
    state,
    setView,
    setMode,
    measure,
    benchmarkFrames,
  }),
});
Object.defineProperty(window, '__tavernBakeReady', {value: true});
requestAnimationFrame(render);
