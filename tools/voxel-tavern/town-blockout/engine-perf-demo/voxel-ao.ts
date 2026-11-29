/**
 * PF04-A real pixel check: two identical voxel rooms, the left one gets baked
 * vertex AO, the right one keeps flat white vertex colors. The page samples
 * floor luminance near the wall/floor junction and in the open centre, so the
 * verifier can prove AO actually darkens corners in a real WebGL frame.
 */

import {
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  aoBrightness,
  aoForFaceCorners,
  createSetOccupancy,
  sideTangents,
  type VoxelSide,
} from '../engine-perf/rendering/voxel-ao.ts';

const ROOM = 8;
const WALL = 3;
const OFFSET = 13;

const occupancy = createSetOccupancy();
for (let x = 0; x < ROOM; x += 1) for (let z = 0; z < ROOM; z += 1) occupancy.add(x, -1, z);
for (let y = 0; y < WALL; y += 1) {
  for (let z = 0; z < ROOM; z += 1) {
    occupancy.add(0, y, z);
    occupancy.add(ROOM - 1, y, z);
  }
  for (let x = 0; x < ROOM; x += 1) {
    occupancy.add(x, y, 0);
    occupancy.add(x, y, ROOM - 1);
  }
}
for (let y = 0; y < WALL; y += 1) occupancy.add(4, y, 4);

const CORNERS = new Float32Array(4 * 3);
const INDEX = [0, 1, 2, 0, 2, 3];

function quadFor(side: VoxelSide, x: number, y: number, z: number): Float32Array {
  const x1 = x + 1;
  const y1 = y + 1;
  const z1 = z + 1;
  switch (side) {
    case 'px':
      CORNERS.set([x1, y, z, x1, y1, z, x1, y1, z1, x1, y, z1]);
      break;
    case 'nx':
      CORNERS.set([x, y, z1, x, y1, z1, x, y1, z, x, y, z]);
      break;
    case 'py':
      CORNERS.set([x, y1, z, x, y1, z1, x1, y1, z1, x1, y1, z]);
      break;
    case 'ny':
      CORNERS.set([x, y, z, x1, y, z, x1, y, z1, x, y, z1]);
      break;
    case 'pz':
      CORNERS.set([x, y, z1, x1, y, z1, x1, y1, z1, x, y1, z1]);
      break;
    case 'nz':
      CORNERS.set([x1, y, z, x, y, z, x, y1, z, x1, y1, z]);
      break;
  }
  return CORNERS;
}

/** AO slot per corner: tangents and local offset decide (-1,+1) quadrant. */
function cornerSlot(side: VoxelSide, x: number, y: number, z: number, point: ArrayLike<number>): number {
  const [tu, tv] = sideTangents(side);
  const lx = point[0]! - x;
  const ly = point[1]! - y;
  const lz = point[2]! - z;
  const du = lx * tu[0] + ly * tu[1] + lz * tu[2] >= 0.5 ? 1 : -1;
  const dv = lx * tv[0] + ly * tv[1] + lz * tv[2] >= 0.5 ? 1 : -1;
  if (du === -1 && dv === -1) return 0;
  if (du === 1 && dv === -1) return 1;
  if (du === 1 && dv === 1) return 2;
  return 3;
}

interface RoomMesh {
  geometry: BufferGeometry;
  quads: number;
}

function buildRoom(aoBaked: boolean, offsetX: number): RoomMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let quads = 0;
  const sides: VoxelSide[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  const deltas: Record<VoxelSide, readonly [number, number, number]> = {
    px: [1, 0, 0],
    nx: [-1, 0, 0],
    py: [0, 1, 0],
    ny: [0, -1, 0],
    pz: [0, 0, 1],
    nz: [0, 0, -1],
  };
  for (let x = 0; x < ROOM; x += 1) {
    for (let y = -1; y < WALL; y += 1) {
      for (let z = 0; z < ROOM; z += 1) {
        if (!occupancy.isSolid(x, y, z)) continue;
        for (const side of sides) {
          const [dx, dy, dz] = deltas[side];
          if (occupancy.isSolid(x + dx, y + dy, z + dz)) continue;
          const cornerData = quadFor(side, x, y, z);
          const ao = aoBaked ? aoForFaceCorners(side, occupancy, x, y, z) : undefined;
          const base = positions.length / 3;
          for (let corner = 0; corner < 4; corner += 1) {
            positions.push(cornerData[corner * 3]! + offsetX, cornerData[corner * 3 + 1]!, cornerData[corner * 3 + 2]!);
            normals.push(dx, dy, dz);
            const level = ao ? ao.levels[cornerSlot(side, x, y, z, [cornerData[corner * 3], cornerData[corner * 3 + 1], cornerData[corner * 3 + 2]])] : 3;
            const brightness = aoBaked ? aoBrightness(level) : 1;
            colors.push(brightness, brightness, brightness);
          }
          for (const step of INDEX) indices.push(base + step);
          quads += 1;
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return {geometry, quads};
}

const renderer = new WebGLRenderer({antialias: false, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(960, 540);
renderer.outputColorSpace = SRGBColorSpace;
renderer.setClearColor(0x0b0d14, 1);
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.add(new HemisphereLight(0x8899ff, 0x2c3322, 1.4));
const sun = new DirectionalLight(0xfff2dd, 2.2);
sun.position.set(6, 14, 9);
scene.add(sun);

const material = new MeshStandardMaterial({color: 0xffffff, roughness: 0.85, metalness: 0.02, vertexColors: true});
const started = performance.now();
const bakedRoom = buildRoom(true, 0);
const flatRoom = buildRoom(false, OFFSET);
const bakeMs = performance.now() - started;
scene.add(new Mesh(bakedRoom.geometry, material));
scene.add(new Mesh(flatRoom.geometry, material));

// Straight down: the floor is fully visible, walls are edge-on and cannot
// occlude the sampled corner pixels.
const camera = new PerspectiveCamera(50, 960 / 540, 0.1, 200);
camera.up.set(0, 0, -1);
camera.position.set(9.5, 28, 4.5);
camera.lookAt(9.5, 0, 4.5);
camera.updateMatrixWorld(true);

function luminanceAt(world: Vector3): number {
  const ndc = world.clone().project(camera);
  const px = Math.round((ndc.x * 0.5 + 0.5) * 960);
  const py = Math.round((ndc.y * 0.5 + 0.5) * 540);
  const gl = renderer.getContext();
  const buffer = new Uint8Array(4);
  let total = 0;
  let count = 0;
  for (let oy = -3; oy <= 3; oy += 1) {
    for (let ox = -3; ox <= 3; ox += 1) {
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
  // Sample a visible floor cell that touches both walls (cell 1,1) and a fully
  // open floor cell away from the centre pillar (cell 3,3).
  const aoCorner = luminanceAt(new Vector3(1.5, 0.05, 1.5));
  const aoCenter = luminanceAt(new Vector3(3, 0.05, 3));
  const flatCorner = luminanceAt(new Vector3(1.5 + OFFSET, 0.05, 1.5));
  const flatCenter = luminanceAt(new Vector3(3 + OFFSET, 0.05, 3));
  const gl = renderer.getContext();
  const glError = gl.getError();
  stats = {
    quads: bakedRoom.quads + flatRoom.quads,
    vertices: bakedRoom.geometry.getAttribute('position').count + flatRoom.geometry.getAttribute('position').count,
    bakeMs: Number(bakeMs.toFixed(2)),
    aoCorner: Number(aoCorner.toFixed(2)),
    aoCenter: Number(aoCenter.toFixed(2)),
    flatCorner: Number(flatCorner.toFixed(2)),
    flatCenter: Number(flatCenter.toFixed(2)),
    draws: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    glError,
  };
  if (status) status.textContent = `ready quads=${stats.quads} ao=${stats.aoCorner}/${stats.aoCenter} flat=${stats.flatCorner}/${stats.flatCenter}`;
} catch (thrown) {
  error = thrown instanceof Error ? thrown.message : String(thrown);
  if (status) status.textContent = `error ${error}`;
}

(globalThis as {__voxelAo?: unknown}).__voxelAo = {ready: error === undefined, error, stats};
