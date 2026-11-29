/// <reference types="vite/client" />
import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  DynamicDrawUsage,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ImpostorField} from '../engine-perf/adapters/impostor-render';
import {
  IMPOSTOR_LOD_RULES,
  type Representation,
} from '../engine-perf/assets/impostor-manifest';
import {
  impostorTierMemory,
  planImpostorLod,
  type ImpostorCameraSample,
  type ImpostorTreePlacement,
} from '../engine-perf/rendering/impostor-lod';
import type {ImpostorCandidate, ImpostorManifest} from '../engine-perf/assets/impostor-manifest';
import manifest from '../../../../assets-source/impostor/front-ridge/manifest.json';
import pineAtlasUrl from '../../../../assets-source/impostor/front-ridge/front-ridge-pine.png';

/**
 * Same-position A/B for PF02-C step 2 (functional evidence, not an FPS run).
 *
 * `?mode=baseline` draws every tree with the simplified 3D proxy.
 * `?mode=hybrid` keeps only near trees as 3D and hands far trees to the real
 * ImpostorField; both modes use one renderer/camera/tree layout, so the
 * draw/triangle counters are directly comparable.
 */

const MANIFEST = manifest as unknown as ImpostorManifest;
const PINE = MANIFEST.prototypes.find((prototype) => prototype.key === 'front-ridge-pine');
if (!PINE) throw new Error('front-ridge-pine missing from the baked manifest');
const TREE_HEIGHT = PINE.bounds.maxY - PINE.bounds.minY;
const COLUMNS = 8;
const IMPOSTOR_PX = IMPOSTOR_LOD_RULES.impostorPx;

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 540;
const FOV = 55;

const mode = new URLSearchParams(window.location.search).get('mode') === 'baseline' ? 'baseline' : 'hybrid';
const statusNode = document.getElementById('status');
if (!statusNode) throw new Error('missing status node');

const renderer = new WebGLRenderer({
  canvas: document.getElementById('lod-canvas') as HTMLCanvasElement,
  antialias: false,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.setSize(VIEW_WIDTH, VIEW_HEIGHT);

const scene = new Scene();
scene.background = new Color(0x101725);
const camera = new PerspectiveCamera(FOV, VIEW_WIDTH / VIEW_HEIGHT, 0.5, 2400);
camera.position.set(0, 16, -90);
camera.lookAt(new Vector3(0, 4, 60));
camera.updateMatrixWorld(true);

scene.add(new HemisphereLight(0xdbeafe, 0x3f3f46, 1.1));
const sun = new DirectionalLight(0xffffff, 1.6);
sun.position.set(80, 160, -40);
scene.add(sun);

// Deterministic tree field: dense far ring (impostor candidates) plus a few
// near trees, and a handful behind the camera to exercise the cull branch.
const TREES: ImpostorTreePlacement[] = [];
{
  let seed = 0x5eed1234;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let index = 0; index < 260; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = index < 60 ? 25 + random() * 110 : 152 + random() * 108;
    const scale = 0.82 + random() * 0.5;
    TREES.push({
      id: `pine-${index.toString().padStart(3, '0')}`,
      prototypeId: 'front-ridge-pine',
      x: Math.cos(angle) * radius,
      y: 0,
      z: Math.sin(angle) * radius,
      height: TREE_HEIGHT,
      scale,
    });
  }
  for (let index = 0; index < 4; index += 1) {
    TREES.push({
      id: `rear-${index}`,
      prototypeId: 'front-ridge-pine',
      x: -30 + index * 20,
      y: 0,
      z: -140 - index * 10,
      height: TREE_HEIGHT,
      scale: 1,
    });
  }
}
const byId = new Map(TREES.map((tree) => [tree.id, tree]));

/** Simplified 3D tree proxy used only as the A/B "full geometry" stand-in. */
function buildTreeProxy(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const trunk = new CylinderGeometry(0.24, 0.34, 1.8, 8, 1, false);
  trunk.translate(0, 0.9, 0);
  parts.push(trunk);
  const tiers: Array<[number, number, number]> = [
    [1.7, 2.6, 2.5],
    [1.4, 2.3, 4.0],
    [1.05, 2.0, 5.3],
    [0.65, 1.6, 6.4],
  ];
  for (const [radius, height, y] of tiers) {
    const cone = new ConeGeometry(radius, height, 10, 1, true);
    cone.translate(0, y, 0);
    parts.push(cone);
  }
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('failed to merge the tree proxy');
  return merged;
}

const proxyGeometry = buildTreeProxy();
const proxyMaterial = new MeshStandardMaterial({color: 0x2f5f3a, roughness: 0.9, metalness: 0});
const nearMesh = new InstancedMesh(proxyGeometry, proxyMaterial, TREES.length);
nearMesh.instanceMatrix.setUsage(DynamicDrawUsage);
nearMesh.frustumCulled = false;
nearMesh.name = 'near-trees-3d';
scene.add(nearMesh);

const matrix = new Matrix4();
let nearSignature = '';

function writeNear(instanceIds: readonly string[]): void {
  const signature = `${instanceIds.length}:${instanceIds.join(',')}`;
  if (signature === nearSignature) return;
  nearSignature = signature;
  instanceIds.forEach((id, index) => {
    const tree = byId.get(id);
    if (!tree) return;
    const scale = tree.scale ?? 1;
    matrix.makeScale(scale, scale, scale);
    matrix.setPosition(tree.x, tree.y, tree.z);
    nearMesh.setMatrixAt(index, matrix);
  });
  nearMesh.count = instanceIds.length;
  nearMesh.instanceMatrix.needsUpdate = true;
}

const loader = new TextureLoader();
const field = new ImpostorField({
  prototypes: [PINE],
  loadTexture: () => loader.loadAsync(pineAtlasUrl),
  parent: scene,
  maxInstances: TREES.length,
  now: () => performance.now(),
});
// The atlas is baked unlit (neutral daylight); this harness exposes a lighting
// tint so far impostors match the 3D proxy under the same hemisphere + sun.
// A production host passes its day/night tint here instead of a constant.
field.setTint(new Color(2.5, 2.6, 2.3));

let fieldLoaded = false;

function cameraSample(): ImpostorCameraSample {
  const forward = new Vector3();
  camera.getWorldDirection(forward);
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    forwardX: forward.x,
    forwardY: forward.y,
    forwardZ: forward.z,
    fovYRadians: (FOV * Math.PI) / 180,
    viewportHeightPx: VIEW_HEIGHT,
    cullCosine: 0,
  };
}

function toCandidates(trees: readonly ImpostorTreePlacement[]): ImpostorCandidate[] {
  return trees.map((tree) => ({
    key: tree.id,
    prototypeKey: tree.prototypeId,
    x: tree.x,
    y: tree.y,
    z: tree.z,
    height: tree.height,
    scale: tree.scale ?? 1,
  }));
}

interface FrameSnapshot {
  near: number;
  far: number;
  culled: number;
  held: number;
}

let previousTiers = new Map<string, Representation>();

function updateHybrid(): FrameSnapshot {
  const plan = planImpostorLod(TREES, cameraSample(), previousTiers, {
    columnsByPrototype: {'front-ridge-pine': COLUMNS},
  });
  previousTiers = impostorTierMemory(plan);
  const shown: ImpostorTreePlacement[] = [];
  const near: string[] = [];
  for (const decision of plan.trees) {
    const tree = byId.get(decision.id);
    if (!tree) continue;
    const far = fieldLoaded && decision.tier === 'impostor' && decision.projectedPx < IMPOSTOR_PX;
    if (far) shown.push(tree);
    else if (decision.tier !== 'culled') near.push(tree.id);
  }
  writeNear(near);
  field.group.visible = shown.length > 0;
  if (shown.length > 0) {
    field.update(
      {
        position: {x: camera.position.x, y: camera.position.y, z: camera.position.z},
        fov: FOV,
        viewportHeightPx: VIEW_HEIGHT,
      },
      toCandidates(shown),
    );
  }
  return {near: near.length, far: shown.length, culled: plan.stats.culled, held: plan.stats.heldByHysteresis};
}

function updateBaseline(): FrameSnapshot {
  field.group.visible = false;
  const all = TREES.map((tree) => tree.id);
  writeNear(all);
  return {near: all.length, far: 0, culled: 0, held: 0};
}

const info = renderer.info;

function renderFrame(): FrameSnapshot {
  const snapshot = mode === 'baseline' ? updateBaseline() : updateHybrid();
  info.autoReset = false;
  info.reset();
  renderer.render(scene, camera);
  statusNode!.textContent = [
    `mode ${mode}`,
    `trees ${TREES.length}  near ${snapshot.near}  impostor ${snapshot.far}  culled ${snapshot.culled}`,
    `calls ${info.render.calls}  triangles ${info.render.triangles}`,
  ].join('\n');
  return snapshot;
}

interface Measurement {
  mode: string;
  calls: number;
  triangles: number;
  near: number;
  far: number;
  culled: number;
  held: number;
  loaded: boolean;
}

function measure(): Measurement {
  const snapshot = renderFrame();
  return {
    mode,
    calls: info.render.calls,
    triangles: info.render.triangles,
    near: snapshot.near,
    far: snapshot.far,
    culled: snapshot.culled,
    held: snapshot.held,
    loaded: fieldLoaded,
  };
}

function loop(): void {
  renderFrame();
  requestAnimationFrame(loop);
}

void field.ready().then(() => {
  fieldLoaded = true;
});

(window as unknown as {__impostorLod: unknown}).__impostorLod = {
  mode,
  measure,
  ready: () => field.ready().then(() => { fieldLoaded = true; }),
  glError: () => (renderer.getContext() as WebGL2RenderingContext).getError(),
};

renderFrame();
requestAnimationFrame(loop);
