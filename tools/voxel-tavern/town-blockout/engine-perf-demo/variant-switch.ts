import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

import {VariantSet, variantSlotKey, type VariantSlot, type VariantStateMessage} from '../engine-perf/assets/variant-set.ts';
import {ResourceCache} from '../engine-perf/cache/resource-cache.ts';
import {ThreeRenderPort, type ThreeHandle, type ThreePayload} from '../engine-perf/adapters/three-render-port.ts';
import {VariantSwitchController, type VariantSwitchResult} from '../engine-perf/adapters/variant-switch.ts';

const hud = document.querySelector('#hud') as HTMLDivElement;
const view = document.querySelector('#view') as HTMLCanvasElement;
const stopAtOff = new URLSearchParams(location.search).get('stop') === 'off';

const renderer = new WebGLRenderer({canvas: view, antialias: false, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(640, 360, false);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = 3;
renderer.toneMappingExposure = 1.05;

const scene = new Scene();
scene.background = new Color(0x101725);
const camera = new PerspectiveCamera(42, 640 / 360, 0.1, 60);
camera.position.set(4.6, 3.1, 4.9);
camera.lookAt(0, 1.5, 0);

scene.add(new AmbientLight(0xffffff, 0.5));
scene.add(new HemisphereLight(0xbfd7ff, 0x2a2418, 1.1));
const key = new DirectionalLight(0xfff4e0, 1.6);
key.position.set(3.4, 6.2, 2.6);
scene.add(key);

const ground = new Mesh(new PlaneGeometry(8, 8), new MeshStandardMaterial({color: 0x333a45, roughness: 0.94}));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Shared base: never part of any variant, so a switch cannot rebuild it.
const base = new Mesh(new BoxGeometry(1.3, 0.6, 1.3), new MeshStandardMaterial({color: 0x8d8577, roughness: 0.8}));
base.position.y = 0.3;
base.name = 'beacon-base';
scene.add(base);

const column = new BoxGeometry(0.62, 2.6, 0.62);
function buildColumn(active: boolean): ThreePayload {
  const material = new MeshStandardMaterial({
    color: active ? 0x4fd2ff : 0x8a8577,
    emissive: active ? 0x1d6f8a : 0x000000,
    emissiveIntensity: active ? 0.7 : 0,
    roughness: 0.55,
    metalness: 0.05,
  });
  const mesh = new Mesh(column, material);
  mesh.position.y = 1.9;
  mesh.castShadow = false;
  mesh.name = active ? 'beacon-on' : 'beacon-off';
  const group = new Group();
  group.name = active ? 'variant:on' : 'variant:off';
  group.add(mesh);
  return {object: group, owned: true};
}

const slot: VariantSlot = {
  domainId: 'demo',
  assetId: 'beacon',
  stateGroup: 'power',
  basePartIds: ['beacon-base'],
  baseRevision: 'base-1',
  variants: {
    off: {partIds: ['beacon-off'], revision: 'v1'},
    on: {partIds: ['beacon-on'], revision: 'v1'},
  },
  initialVariantId: 'off',
};
const slotKey = variantSlotKey(slot);
const set = new VariantSet([slot]);

const cache = new ResourceCache<ThreeHandle>(4 * 1024 * 1024);
const port = new ThreeRenderPort({scene, renderer});
const controller = new VariantSwitchController({set, cache, port, owner: 'demo'});
controller.register(slotKey, 'off', () => buildColumn(false));
controller.register(slotKey, 'on', () => buildColumn(true));

type Journal = Readonly<{
  step: string;
  applied: boolean;
  reason: string | null;
  changed: boolean;
  rebuilt: boolean;
  cacheHit: boolean;
  switched: boolean;
}>;

const journal: Journal[] = [];
function record(step: string, result: VariantSwitchResult): void {
  journal.push({
    step,
    applied: result.applied,
    reason: result.reason,
    changed: result.changed,
    rebuilt: result.rebuilt,
    cacheHit: result.cacheHit,
    switched: result.switched,
  });
}

const initial = await controller.initialize();
for (const result of initial) record('initialize', result);

if (!stopAtOff) {
  record('on#1', await controller.apply({domainId: 'demo', assetId: 'beacon', stateGroup: 'power', stateId: 'on', sequence: 1}));
  record('off#2', await controller.apply({domainId: 'demo', assetId: 'beacon', stateGroup: 'power', stateId: 'off', sequence: 2}));
  record('on#3', await controller.apply({domainId: 'demo', assetId: 'beacon', stateGroup: 'power', stateId: 'on', sequence: 3}));
  // Same sequence again: the authoritative stream already moved on.
  record('on#1-stale', await controller.apply({domainId: 'demo', assetId: 'beacon', stateGroup: 'power', stateId: 'on', sequence: 1}));
  record('unknown#4', await controller.apply({domainId: 'demo', assetId: 'beacon', stateGroup: 'power', stateId: 'sparkle', sequence: 4}));
}

let glError = 0;
let frames = 0;
function frame(): void {
  renderer.render(scene, camera);
  frames += 1;
  glError = renderer.getContext().getError();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function stats() {
  return {
    ...controller.stats(),
    journal,
    frames,
    glError,
    baseVisible: base.visible && base.material instanceof MeshStandardMaterial,
    baseColor: base.material instanceof MeshStandardMaterial ? base.material.color.getHexString() : null,
    active: controller.current(slotKey)?.variantId ?? null,
    activeName: controller.current(slotKey)?.meshKey.id ?? null,
  };
}

hud.textContent = 'variant-switch ready';
Object.defineProperty(window, '__variantSwitch', {
  value: {ready: true, stats, stopAtOff},
});
