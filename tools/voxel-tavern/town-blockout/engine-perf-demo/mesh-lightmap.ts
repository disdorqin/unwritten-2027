/**
 * PF04-B lightmap demo: one fixed interior lamp, two ways to light the room.
 *
 * `?mode=realtime` keeps the point light with a realtime shadow map;
 * `?mode=baked` removes it and uses the baked lightmap + a dim hemisphere.
 * The page exposes bake statistics and the texture histogram so the verifier
 * can prove light actually reached the atlas (headless readPixels is not
 * reliable on this machine; see the PF02-A notes).
 */

import {
  AmbientLight,
  Color,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  applyRoomLightmap,
  bakeRoomLightmap,
  type LightmapBakeResult,
} from '../engine-perf/adapters/lightmap-bake.ts';

type Mode = 'realtime' | 'baked';

type RuntimeStats = {
  mode: Mode;
  meshes: number;
  unsupported: readonly string[];
  overflow: readonly string[];
  atlasSize: number;
  lightmappedMeshes: number;
  uv1Meshes: number;
  pointLights: number;
  shadowCastingLights: number;
  rectangles: number;
  texels: number;
  rays: number;
  occluded: number;
  bakeMs: number;
  atlasLitTexels: number;
  atlasMaxChannel: number;
  atlasMeanChannel: number;
  draws: number;
  triangles: number;
  renderCalls: number;
  glError: number;
  uv1Ranges: readonly {name: string; minU: number; maxU: number; minV: number; maxV: number}[];
};

declare global {
  interface Window {
    __meshLightmap?: {ready: boolean; error?: string; stats?: RuntimeStats};
  }
}

const hud = document.querySelector<HTMLDivElement>('#hud') as HTMLDivElement;
if (!hud) throw new Error('missing hud');
const mode: Mode = new URLSearchParams(location.search).get('mode') === 'baked' ? 'baked' : 'realtime';

const renderer = new WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(960, 540);
renderer.outputColorSpace = SRGBColorSpace;
renderer.shadowMap.enabled = mode === 'realtime';
renderer.shadowMap.type = PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x0b111a);

const camera = new PerspectiveCamera(58, 960 / 540, 0.05, 60);
camera.position.set(2.2, 1.72, 2.55);
camera.lookAt(new Vector3(-0.35, 1.05, -0.8));

const wallMaterial = new MeshStandardMaterial({color: 0xc9c0b0, roughness: 0.94, side: DoubleSide});
const floorMaterial = new MeshStandardMaterial({color: 0x8a6849, roughness: 0.96, side: DoubleSide});
const ceilingMaterial = new MeshStandardMaterial({color: 0xb4ab9c, roughness: 0.98, side: DoubleSide});

const room: Mesh[] = [];
function add(name: string, geometry: PlaneGeometry, material: MeshStandardMaterial, x: number, y: number, z: number, rotateY = 0, rotateX = 0): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotateX, rotateY, 0);
  mesh.receiveShadow = true;
  mesh.castShadow = mode === 'realtime' && name !== 'floor' && name !== 'ceiling';
  scene.add(mesh);
  room.push(mesh);
  return mesh;
}

add('floor', new PlaneGeometry(6, 6), floorMaterial, 0, 0, 0, 0, -Math.PI / 2);
add('ceiling', new PlaneGeometry(6, 6), ceilingMaterial, 0, 2.8, 0, 0, Math.PI / 2);
add('wall-north', new PlaneGeometry(6, 2.8), wallMaterial, 0, 1.4, -3);
add('wall-south', new PlaneGeometry(6, 2.8), wallMaterial, 0, 1.4, 3, Math.PI);
add('wall-west', new PlaneGeometry(6, 2.8), wallMaterial, -3, 1.4, 0, Math.PI / 2);
add('wall-east', new PlaneGeometry(6, 2.8), wallMaterial, 3, 1.4, 0, -Math.PI / 2);
add('divider', new PlaneGeometry(1.9, 2.8), wallMaterial, 0.4, 1.4, -1.35, Math.PI / 2);

const hemisphere = new HemisphereLight(0xdcebff, 0x3d3128, 0.28);
scene.add(hemisphere);
scene.add(new AmbientLight(0xffffff, 0.05));

const lamp = {position: [0, 2.46, 0.25] as const, color: [1, 0.9, 0.72] as const, intensity: 7.5, distance: 11};

let bake: LightmapBakeResult | undefined;
let realtimeLight: PointLight | undefined;
if (mode === 'baked') {
  bake = bakeRoomLightmap({
    meshes: room,
    room: 'lightmap-demo',
    revision: 'pf04b-demo-r1',
    lamp,
    atlasSize: 512,
    texelsPerMetre: 32,
    ambient: 0.14,
  });
  applyRoomLightmap(room, bake, 1.5);
} else {
  realtimeLight = new PointLight(0xffe0b4, lamp.intensity, lamp.distance, 2);
  realtimeLight.position.set(...lamp.position);
  realtimeLight.castShadow = true;
  realtimeLight.shadow.mapSize.set(512, 512);
  realtimeLight.shadow.camera.near = 0.1;
  realtimeLight.shadow.camera.far = 12;
  realtimeLight.shadow.bias = -0.004;
  scene.add(realtimeLight);
}

function atlasHistogram(result: LightmapBakeResult | undefined): {lit: number; max: number; mean: number} {
  if (!result) return {lit: 0, max: 0, mean: 0};
  const data = result.texture.image.data as Uint8Array;
  let lit = 0;
  let max = 0;
  let sum = 0;
  const ambientFloor = Math.round(0.14 * 255) + 8;
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index];
    max = Math.max(max, red);
    sum += red;
    if (red > ambientFloor) lit += 1;
  }
  return {lit, max, mean: sum / (data.length / 4)};
}

function frame(): void {
  renderer.info.reset();
  renderer.render(scene, camera);
  const histogram = atlasHistogram(bake);
  let uv1Meshes = 0;
  for (const mesh of room) if (mesh.geometry.getAttribute('uv1')) uv1Meshes += 1;
  let lightmappedMeshes = 0;
  for (const mesh of room) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (material instanceof MeshStandardMaterial && material.lightMap) lightmappedMeshes += 1;
  }
  const pointLights = realtimeLight ? 1 : 0;
  const stats: RuntimeStats = {
    mode,
    meshes: room.length,
    unsupported: bake?.unsupportedMeshes ?? [],
    overflow: bake?.overflow ?? [],
    atlasSize: bake?.sidecar.atlasSize ?? 0,
    lightmappedMeshes,
    uv1Meshes,
    pointLights,
    shadowCastingLights: realtimeLight ? 1 : 0,
    rectangles: bake?.stats.rectangles ?? 0,
    texels: bake?.stats.texels ?? 0,
    rays: bake?.stats.rays ?? 0,
    occluded: bake?.stats.occluded ?? 0,
    bakeMs: bake?.stats.milliseconds ?? 0,
    atlasLitTexels: histogram.lit,
    atlasMaxChannel: histogram.max,
    atlasMeanChannel: histogram.mean,
    draws: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    renderCalls: renderer.info.render.calls,
    glError: renderer.getContext().getError(),
    uv1Ranges: room.map((mesh) => {
      const attribute = mesh.geometry.getAttribute('uv1');
      if (!attribute) return {name: mesh.name || 'mesh', minU: 0, maxU: 0, minV: 0, maxV: 0};
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (let index = 0; index < attribute.count; index += 1) {
        const u = attribute.getX(index);
        const v = attribute.getY(index);
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
        minV = Math.min(minV, v);
        maxV = Math.max(maxV, v);
      }
      return {name: mesh.name || 'mesh', minU, maxU, minV, maxV};
    }),
  };
  hud.textContent = `mode=${mode} draws=${stats.draws} tris=${stats.triangles} lightmap=${lightmappedMeshes}/${stats.meshes} lit=${stats.atlasLitTexels} bake=${stats.bakeMs.toFixed(1)}ms`;
  window.__meshLightmap = {ready: true, stats};
}

try {
  renderer.render(scene, camera);
  frame();
} catch (error) {
  window.__meshLightmap = {ready: true, error: error instanceof Error ? error.message : String(error)};
  hud.textContent = `error: ${String(error)}`;
}
