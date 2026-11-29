/**
 * PF02-A 联合样板：一栋可走建筑 + 重复树木 + 路灯 + 一条仍在动的门。
 *
 * 目的：证明编译器不是「合批规划器」——真实 three 场景被编译成
 *   * 合并批次（建筑砖墙/地板/屋顶各一 draw）
 *   * 实例批次（树干/树冠、灯杆/灯头）
 *   * 原路径保留（动态门、透明窗、拾取物）
 * 且动态门在编译后仍被动画驱动、拾取与显示层状态可恢复、体素 AO 只压暗接触面。
 */
import * as THREE from 'three';
import {
  compileStaticWorld,
  type StaticWorldCompile,
} from '../engine-perf/adapters/static-world-compiler.ts';
import { addBox, createSetOccupancy, type VoxelGridOptions } from '../engine-perf/rendering/voxel-ao.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const hud = document.querySelector<HTMLDivElement>('#hud');
if (!canvas || !hud) throw new Error('missing canvas');
const renderer = new THREE.WebGLRenderer({canvas, antialias: false, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101725);
// 把样板整体放到正坐标，避免像元被负数格子切开；一个 32m 格足以容纳整栋建筑。
const OFFSET = 48;
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(OFFSET + 8, 20, OFFSET + 9);
camera.lookAt(OFFSET + 0.5, 0.5, OFFSET);

scene.add(new THREE.AmbientLight(0xffffff, 1.35));
scene.add(new THREE.HemisphereLight(0x9cc4ff, 0x3c4a2a, 0.55));

// 记录编译器报告进 DOM，供 Playwright 读取。
const sourceRoot = new THREE.Group();
sourceRoot.name = 'sample-source';
sourceRoot.position.set(OFFSET, 0, OFFSET);
scene.add(sourceRoot);

const wallMaterial = new THREE.MeshStandardMaterial({name: 'sample-wall', color: 0xb9b2a4, roughness: 0.9, metalness: 0});
const floorMaterial = new THREE.MeshStandardMaterial({name: 'sample-floor', color: 0x7a5a3c, roughness: 0.95, metalness: 0});
const trunkMaterial = new THREE.MeshStandardMaterial({name: 'sample-trunk', color: 0x4a3320, roughness: 1});
const leafMaterial = new THREE.MeshStandardMaterial({name: 'sample-leaf', color: 0x2f6b33, roughness: 0.95});
const poleMaterial = new THREE.MeshStandardMaterial({name: 'sample-pole', color: 0x2b2f36, roughness: 0.6, metalness: 0.55});
const bulbMaterial = new THREE.MeshStandardMaterial({
  name: 'sample-bulb',
  color: 0xffe6b0,
  emissive: 0xffd27a,
  emissiveIntensity: 1.6,
  roughness: 0.4,
});
const doorMaterial = new THREE.MeshStandardMaterial({name: 'sample-door', color: 0x6b4a2a, roughness: 0.8});
const glassMaterial = new THREE.MeshStandardMaterial({
  name: 'sample-window',
  color: 0x9fd8ff,
  transparent: true,
  opacity: 0.45,
  roughness: 0.15,
  metalness: 0.1,
});

const box = (
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  name?: string,
  segments?: [number, number, number],
) => {
  const geometry = segments
    ? new THREE.BoxGeometry(width, height, depth, segments[0], segments[1], segments[2])
    : new THREE.BoxGeometry(width, height, depth);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  return mesh;
};

// --- 建筑：墙/地板分开成多个网格但共享材质，期望各自合并成一个 draw。
// 不建屋顶，保证正俯视角能看到室内地板 AO 与动态门。
// 几何全部对齐 0.5m 体素格：体素 AO 只认落在格面上的轴对齐面，墙/地板
// 若停在半格中间会被判为“不可识别”，AO 覆盖率接近 0。
const walls = [
  box(6, 3, 1, wallMaterial, 0, 1.5, 3.0, 'wall-front', [2, 2, 1]),
  box(6, 3, 1, wallMaterial, 0, 1.5, -3.0, 'wall-back', [2, 2, 1]),
  box(1, 3, 6, wallMaterial, 3.0, 1.5, 0, 'wall-right', [1, 2, 2]),
  box(1, 3, 6, wallMaterial, -3.0, 1.5, 0, 'wall-left', [1, 2, 2]),
];
// 两块同材质地板（顶面在 y=0.5）→ 合并成一个 draw，且地板顶点被烘焙 AO。
const floors = [
  box(3, 0.5, 6, floorMaterial, 1.5, 0.25, 0, 'floor-right', [3, 1, 6]),
  box(3, 0.5, 6, floorMaterial, -1.5, 0.25, 0, 'floor-left', [3, 1, 6]),
];
sourceRoot.add(...walls, ...floors);

// 窗：透明材质只应原样保留（不能进合并批次），并带 pick 目标。
const windowMesh = box(1.4, 1.1, 0.08, glassMaterial, 0.9, 1.9, 3.56, 'window');
windowMesh.userData.pickId = 'window-front';
sourceRoot.add(windowMesh);

// 门：动态物体（动画驱动），必须保留在原路径，不能烘焙，也不能被遮掉。
const door = new THREE.Group();
door.name = 'door-group';
door.position.set(-1.6, 0.05, 2.44);
const doorPanel = box(1.1, 2.3, 0.12, doorMaterial, 0, 1.15, 0, 'door-panel');
const doorHinge = new THREE.Group();
doorHinge.add(doorPanel);
door.add(doorHinge);
door.userData.perfDynamic = true;
door.traverse((node) => { node.userData.perfDynamic = true; });
sourceRoot.add(door);

// 树：两棵共享几何，期望实例化成 2 个 draw（树干 + 树冠）。
const trunkGeometry = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6);
const leafGeometry = new THREE.ConeGeometry(1.5, 2.6, 7);
const treePositions = [[4.2, 0, 3.6], [-4.4, 0, 2.6]];
for (let index = 0; index < treePositions.length; index += 1) {
  const [x, , z] = treePositions[index]!;
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.set(x, 1.1, z);
  trunk.name = `tree-trunk-${index}`;
  const leaves = new THREE.Mesh(leafGeometry, leafMaterial);
  leaves.position.set(x, 3.1, z);
  leaves.name = `tree-leaves-${index}`;
  sourceRoot.add(trunk, leaves);
}

// 路灯：三根共享杆/灯头，期望实例化成 2 个 draw。
const poleGeometry = new THREE.CylinderGeometry(0.08, 0.12, 3.4, 6);
const bulbGeometry = new THREE.SphereGeometry(0.26, 8, 6);
for (let index = 0; index < 3; index += 1) {
  const x = -3.6 + index * 3.6;
  const z = 4.4;
  const pole = new THREE.Mesh(poleGeometry, poleMaterial);
  pole.position.set(x, 1.7, z);
  pole.name = `lamp-pole-${index}`;
  const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
  bulb.position.set(x, 3.5, z);
  bulb.name = `lamp-bulb-${index}`;
  sourceRoot.add(pole, bulb);
}

// --- 体素占据：地面 + 墙/地板，供 AO 判断接触暗部。世界格 = (局部 + OFFSET) / 0.5。
const GRID: VoxelGridOptions = {cellSize: 0.5, originX: 0, originY: 0, originZ: 0};
const occupancy = createSetOccupancy();
const cells = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) => {
  const shifted = (value: number): number => value + OFFSET;
  return {
    minX: Math.floor(shifted(minX) / 0.5), maxX: Math.ceil(shifted(maxX) / 0.5) - 1,
    minY: Math.floor(minY / 0.5), maxY: Math.ceil(maxY / 0.5) - 1,
    minZ: Math.floor(shifted(minZ) / 0.5), maxZ: Math.ceil(shifted(maxZ) / 0.5) - 1,
  };
};
addBox(occupancy, cells(-7, 7, -1, -0.01, -7, 7)); // 地面：延伸到建筑外，让墙脚/地板边缘有接触遮挡
for (const wall of walls) {
  const p = wall.position;
  const g = (wall.geometry as THREE.BoxGeometry).parameters;
  addBox(occupancy, cells(p.x - g.width / 2, p.x + g.width / 2, 0, 3, p.z - g.depth / 2, p.z + g.depth / 2));
}
addBox(occupancy, cells(-3, 3, 0, 0.5, -3, 3));

const compile: StaticWorldCompile = compileStaticWorld({
  root: sourceRoot,
  owner: 'sample',
  domainId: 'sample-town',
  cellSize: 64,
  version: 'pf02a-sample',
  isDynamic: (object) => object.userData.perfDynamic === true,
  pickOf: (object) => (typeof object.userData.pickId === 'string' ? object.userData.pickId : undefined),
  ao: {occupancy, grid: GRID, minBrightness: 0.45},
});

const proxyRoot = new THREE.Group();
proxyRoot.name = 'sample-proxies';
// 编译产物保留在 root 的局部空间（设计如此，便于宿主把整块挂回原 parent）；
// 这里把代理组放到与 sourceRoot 相同的世界变换下。
proxyRoot.position.copy(sourceRoot.position);
scene.add(proxyRoot);

// 顶点色：这是真正被写进 GPU 的数据，比值与画面目检互为佐证。

const bakedBrightnessAt = (x: number, y: number, z: number, radius = 0.9): number => {
  const point = new THREE.Vector3(x, y, z);
  const world = new THREE.Vector3();
  let sum = 0;
  let count = 0;
  // 代理组刚 attach，父级矩阵还没被渲染循环更新；先刷新整条链，否则
  // 顶点会被当成 root 局部坐标去和世界探针比较。
  proxyRoot.updateMatrixWorld(true);
  for (const chunk of compile.chunks) {
    chunk.object.updateMatrixWorld(true);
    for (const child of chunk.object.children) {
      const mesh = child as THREE.Mesh;
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) continue;
      const position = mesh.geometry.getAttribute('position');
      const color = mesh.geometry.getAttribute('color');
      if (!position || !color) continue;
      for (let index = 0; index < position.count; index += 1) {
        world.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
        if (Math.abs(world.y - y) > 0.5) continue;
        if (world.distanceTo(point) > radius) continue;
        sum += color.getX(index);
        count += 1;
      }
    }
  }
  return count > 0 ? sum / count : 0;
};

const frameCalls = (): number => {
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.render(scene, camera);
  return renderer.info.render.calls;
};

const auditBase = () => ({
  sourceDraws: compile.report.sourceDraws,
  drawsAfter: compile.report.drawsAfter,
  mergedMembers: compile.report.mergedMembers,
  instanceBatches: compile.report.instanceBatches,
  mergeBatches: compile.report.mergeBatches,
  instancedPlacements: compile.report.instancedPlacements,
  exempt: compile.report.exempt,
  chunks: compile.chunks.length,
  aoBakedGeometries: compile.report.ao?.bakedGeometries ?? 0,
  aoBakedVertices: compile.report.ao?.bakedVertices ?? 0,
  maskedCount: compile.masked.length,
  sourceVisible: sourceRoot.visible,
  doorMask: doorPanel.layers.mask,
});

const hudTick = (time: number): void => {
  // 门仍由动画驱动：编译只能保留它，不能冻结。
  doorHinge.rotation.y = Math.sin(time * 0.0016) * 1.15;
  renderer.render(scene, camera);
  requestAnimationFrame(hudTick);
};
requestAnimationFrame(hudTick);

const probeChecks = () => {
  const before = {
    doorAngle: doorHinge.rotation.y,
    masked: compile.masked.filter((mesh) => mesh.layers.mask === 0).length,
  };
  // 回退：restore 后原网格必须恢复可见层，代理组移出场景。
  compile.restore();
  const maskedAfterRestore = compile.masked.filter((mesh) => mesh.layers.mask === 0).length;
  compile.detach();
  return {
    doorAngleBefore: before.doorAngle,
    maskedDuring: before.masked,
    maskedAfterRestore,
    sourceVisibleAfterRestore: sourceRoot.visible,
    doorMaskAfterRestore: doorPanel.layers.mask,
    proxiesDetached: proxyRoot.children.length,
  };
};
(window as unknown as {__compilerSampleProbe?: unknown}).__compilerSampleProbe = probeChecks;

// 编译后立刻测：默认帧缓冲在 headless 下读不回像素，所以证据取自动画后
// 仍在转动的门 + 合并几何上的顶点色（AO 真正写进 GPU 的数据）。
const start = (): void => {
  renderer.render(scene, camera);
  const callsBefore = frameCalls();
  compile.attach(proxyRoot);
  const callsAfter = frameCalls();

  // 墙角（两面墙相邻）与墙中同高顶点对比：AO 只应压暗接触角。
  const wallCorner = {x: OFFSET + 2.5, y: 1.5, z: OFFSET + 3.0};

  requestAnimationFrame(() => {
    const doorAngle0 = doorHinge.rotation.y;
    setTimeout(() => {
      const doorAngle1 = doorHinge.rotation.y;
      const wallCornerBrightness = bakedBrightnessAt(wallCorner.x, wallCorner.y, wallCorner.z);
      let aoMin = Number.POSITIVE_INFINITY;
      let aoMax = Number.NEGATIVE_INFINITY;
      let aoVertices = 0;
      for (const chunk of compile.chunks) {
        chunk.object.updateMatrixWorld(true);
        for (const child of chunk.object.children) {
          const mesh = child as THREE.Mesh;
          if ((mesh as THREE.InstancedMesh).isInstancedMesh) continue;
          const color = mesh.geometry.getAttribute('color');
          if (!color) continue;
          for (let index = 0; index < color.count; index += 1) {
            const value = color.getX(index);
            aoMin = Math.min(aoMin, value);
            aoMax = Math.max(aoMax, value);
            aoVertices += 1;
          }
        }
      }
      const payload = {
        ...auditBase(),
        callsBefore,
        callsAfter,
        wallCornerBrightness,
        wallCornerProbe: wallCorner,
        aoMinColor: Number.isFinite(aoMin) ? aoMin : 0,
        aoMaxColor: Number.isFinite(aoMax) ? aoMax : 0,
        aoVertexCount: aoVertices,
        doorAngle0,
        doorAngle1,
        doorMasked: (doorPanel.layers.mask & 1) !== 0,
        glError: renderer.getContext().getError(),
        width: renderer.domElement.width,
        height: renderer.domElement.height,
      };
      (window as unknown as {__compilerSample?: unknown}).__compilerSample = payload;
      hud.textContent = `draws ${payload.callsBefore} -> ${payload.callsAfter} | corner ${payload.wallCornerBrightness.toFixed(2)} ao[${payload.aoMinColor.toFixed(2)},${payload.aoMaxColor.toFixed(2)}]`;
    }, 260);
  });
};
requestAnimationFrame(start);
