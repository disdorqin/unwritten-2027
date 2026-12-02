/**
 * PF04-B real pixel check: two identical non-voxel rooms (plane floor, box
 * walls and a crate), the left one baked with per-vertex hemisphere AO, the
 * right one flat. Proves contact darkening near the floor/wall junction in a
 * real WebGL frame with a same-geometry control room.
 */

import {
  BoxGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import {bakeMeshAmbientOcclusion} from '../engine-perf/adapters/mesh-ao-bake.ts';
import {enableBakedVertexColors} from '../engine-perf/adapters/voxel-ao-bake.ts';

const OFFSET = 14;
const SAMPLES = 16;
const RADIUS = 1.6;

const scene = new Scene();
scene.add(new HemisphereLight(0x8fa7ff, 0x2b3120, 1.35));
const sun = new DirectionalLight(0xfff1d6, 2.1);
sun.position.set(6, 12, 8);
scene.add(sun);

const renderer = new WebGLRenderer({antialias: false, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(960, 540);
renderer.outputColorSpace = SRGBColorSpace;
renderer.setClearColor(0x0b0d14, 1);
document.body.appendChild(renderer.domElement);

interface Room {
  group: Group;
  bakedMaterial: MeshStandardMaterial;
  flatMaterial: MeshStandardMaterial;
  meshes: Mesh[];
}

function buildRoom(offsetX: number): Room {
  const group = new Group();
  group.position.x = offsetX;
  const wallMaterial = new MeshStandardMaterial({color: 0xd8d2c4, roughness: 0.9, side: DoubleSide});
  const floorMaterial = new MeshStandardMaterial({color: 0x9a7b57, roughness: 0.85, side: DoubleSide});
  const crateMaterial = new MeshStandardMaterial({color: 0x6f8f5a, roughness: 0.8, side: DoubleSide});
  const floor = new Mesh(new PlaneGeometry(10, 10, 16, 16), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(5, 0, 0);
  const back = new Mesh(new BoxGeometry(10, 3, 0.2, 6, 3, 1), wallMaterial);
  back.position.set(5, 1.5, -4.9);
  const left = new Mesh(new BoxGeometry(0.2, 3, 10, 1, 3, 6), wallMaterial);
  left.position.set(0.1, 1.5, 0);
  const right = new Mesh(new BoxGeometry(0.2, 3, 10, 1, 3, 6), wallMaterial);
  right.position.set(9.9, 1.5, 0);
  const crate = new Mesh(new BoxGeometry(1.4, 0.8, 1.4), crateMaterial);
  crate.position.set(3.2, 0.4, 1.2);
  group.add(floor, back, left, right, crate);
  scene.add(group);
  return {group, bakedMaterial: new MeshStandardMaterial({vertexColors: true, roughness: 0.9, side: DoubleSide}), flatMaterial: new MeshStandardMaterial({color: 0xffffff, roughness: 0.9, side: DoubleSide}), meshes: [floor, back, left, right, crate]};
}

const bakedRoom = buildRoom(0);
const flatRoom = buildRoom(OFFSET);
scene.updateMatrixWorld(true);

const bakeStart = performance.now();
const occluders = [...bakedRoom.meshes];
let bakedVertices = 0;
let bakedMeshes = 0;
for (const mesh of bakedRoom.meshes) {
  const result = bakeMeshAmbientOcclusion(mesh, {occluders, samples: SAMPLES, radius: RADIUS, minBrightness: 0.35, bias: 0.02});
  bakedVertices += result.vertexCount;
  bakedMeshes += 1;
  mesh.geometry = result.geometry;
  const material = enableBakedVertexColors(mesh.material as MeshStandardMaterial);
  mesh.material = material ?? bakedRoom.bakedMaterial;
}
const bakeMs = performance.now() - bakeStart;
for (const mesh of flatRoom.meshes) mesh.material = flatRoom.flatMaterial;

const camera = new PerspectiveCamera(50, 960 / 540, 0.1, 200);
camera.position.set(12, 5.5, 18);
camera.lookAt(12, 1.2, -1);
camera.updateMatrixWorld(true);

function luminanceAt(world: Vector3): number {
  const ndc = world.clone().project(camera);
  const px = Math.round((ndc.x * 0.5 + 0.5) * 960);
  const py = Math.round((ndc.y * 0.5 + 0.5) * 540);
  const gl = renderer.getContext();
  const buffer = new Uint8Array(4);
  let total = 0;
  let count = 0;
  for (let oy = -2; oy <= 2; oy += 1) {
    for (let ox = -2; ox <= 2; ox += 1) {
      gl.readPixels(px + ox, py + oy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
      total += buffer[0]! + buffer[1]! + buffer[2]!;
      count += 3;
    }
  }
  return total / count;
}

const status = document.getElementById('status');
let stats: Record<string, unknown> | undefined;
let error: string | undefined;
try {
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  const floorNear = (x: number) => luminanceAt(new Vector3(x + 2.5, 0.02, -4.3));
  const floorOpen = (x: number) => luminanceAt(new Vector3(x + 7.4, 0.02, 3.4));
  const wallBottom = (x: number) => luminanceAt(new Vector3(x + 2.5, 0.4, -4.79));
  const wallTop = (x: number) => luminanceAt(new Vector3(x + 2.5, 2.5, -4.79));
  stats = {
    bakedMeshes,
    bakedVertices,
    bakeMs: Number(bakeMs.toFixed(1)),
    triangles: renderer.info.render.triangles,
    draws: renderer.info.render.calls,
    aoFloorNear: Number(floorNear(0).toFixed(2)),
    aoFloorOpen: Number(floorOpen(0).toFixed(2)),
    aoWallBottom: Number(wallBottom(0).toFixed(2)),
    aoWallTop: Number(wallTop(0).toFixed(2)),
    flatFloorNear: Number(floorNear(OFFSET).toFixed(2)),
    flatFloorOpen: Number(floorOpen(OFFSET).toFixed(2)),
    flatWallBottom: Number(wallBottom(OFFSET).toFixed(2)),
    flatWallTop: Number(wallTop(OFFSET).toFixed(2)),
    glError: renderer.getContext().getError(),
  };
  if (status) status.textContent = `ready baked=${bakedMeshes} aoFloor=${stats.aoFloorNear}/${stats.aoFloorOpen} aoWall=${stats.aoWallBottom}/${stats.aoWallTop}`;
} catch (thrown) {
  error = thrown instanceof Error ? thrown.message : String(thrown);
  if (status) status.textContent = `error ${error}`;
}

(globalThis as {__meshAo?: unknown}).__meshAo = {ready: error === undefined, error, stats};


