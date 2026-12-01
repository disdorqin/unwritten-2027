/**
 * PF05 non-surface region evidence: the certified first mine, mounted through the
 * real host that the town viewer uses, compiled in place and rendered once before
 * and once after `apply()` so the numbers come from `renderer.info`, not from the
 * planner's own counters.
 *
 * The harness never touches the town viewer: it mounts the same domain host on a
 * throwaway scene. Proxies are baked in root-local space, so they are attached to
 * `proxyGroupFor(root)` (a holding group that carries the source root's world
 * transform) and every object is restored/detached after the measurement.
 */
import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import {mountWestCraterRoad} from '../town-za22-crater-road';
import {mountUndergroundDomainHost} from '../underground-domain-host';
import {compileStaticWorld, describeSceneAssetParts, proxyGroupFor} from '../engine-perf/adapters/static-world-compiler';
import {AssetRegistry} from '../engine-perf/assets/asset-descriptor';

const status = document.getElementById('status') as HTMLDivElement;
const renderer = new WebGLRenderer({antialias: false});
renderer.setPixelRatio(1);
renderer.setSize(960, 540, false);
renderer.setClearColor(0x07090d, 1);
renderer.domElement.style.width = '100%';
renderer.domElement.style.height = '100%';
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color('#07090d');
const camera = new PerspectiveCamera(55, 960 / 540, 0.05, 4000);
scene.add(new AmbientLight(0xffffff, 1.1));
scene.add(new HemisphereLight(0xdfe9ff, 0x2a2118, 1.0));
const headlamp = new DirectionalLight(0xffe9c0, 1.35);
headlamp.position.set(4, 6, 6);
scene.add(headlamp);

interface RegionStats {
  readonly kind: string;
  readonly registration: string;
  readonly sceneObjects: number;
  readonly sceneMeshes: number;
  readonly radius: number;
  readonly callsBefore: number;
  readonly trianglesBefore: number;
  readonly callsAfter: number;
  readonly trianglesAfter: number;
  readonly candidates: number;
  readonly chunks: number;
  readonly drawsAfterPlan: number;
  readonly mergeBatches: number;
  readonly instanceBatches: number;
  readonly masked: number;
  readonly maskedTriangles: number;
  readonly proxyTriangles: number;
  readonly remainingSourceTriangles: number;
  readonly exemptions: Record<string, number>;
  readonly assetParts: number;
  readonly assetKinds: Record<string, number>;
  readonly assetRegistered: number;
  readonly compileMs: number;
  readonly glError: number;
}

declare global {
  interface Window {
    __undergroundRegion?: {ready: boolean; stats: RegionStats | null; error: string | null};
  }
}
window.__undergroundRegion = {ready: false, stats: null, error: null};

function countScene(root: Object3D): {objects: number; meshes: number} {
  let objects = 0;
  let meshes = 0;
  root.traverse((object) => {
    objects += 1;
    if ((object as {isMesh?: boolean}).isMesh === true) meshes += 1;
  });
  return {objects, meshes};
}

function trianglesOf(geometry: {index?: {count: number} | null; getAttribute(name: string): {count: number}}): number {
  return geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3;
}

async function main(): Promise<void> {
  // The domain host registers the mine against the live crater road, exactly as
  // the viewer does. A flat west height function keeps this harness independent
  // of the town terrain grid while preserving the registration checks.
  const road = mountWestCraterRoad(400, () => 0, {za34DistantPaletteCandidate: false});
  scene.add(road.group);
  const parent = new Group();
  parent.name = 'underground-domain-host';
  scene.add(parent);
  const host = mountUndergroundDomainHost({parent, road});
  if (host.kind !== 'ready') throw new Error(`underground host not ready: ${host.kind}`);
  // Measure the mine itself: the crater road/terrain around it is a different
  // region and would dominate both draw calls and triangles.
  road.group.visible = false;
  const root = (host.mounted as unknown as {group?: Object3D}).group;
  if (root === undefined) throw new Error('underground mounted group missing');

  // The mine is a set of interiors, so compile only the mine group (not the whole
  // crater road), then frame the camera from its world bounds.
  const bounds = new Box3().setFromObject(root);
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5;
  camera.near = Math.max(0.05, radius / 400);
  camera.far = Math.max(50, radius * 12);
  const eye = new Vector3(1, 0.55, 1).normalize().multiplyScalar(Math.max(1.2, radius * 0.32));
  camera.position.copy(center).add(eye);
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  headlamp.position.copy(center).add(new Vector3(3, 5, 4));

  root.updateWorldMatrix(true, true);
  const counted = countScene(root);

  renderer.info.reset();
  renderer.render(scene, camera);
  const callsBefore = renderer.info.render.calls;
  const trianglesBefore = renderer.info.render.triangles;

  // Mine carts, lamps and doors kept on the live path still belong to the
  // asset contract; register them before compiling so proxies stay out.
  const registry = new AssetRegistry();
  const assets = describeSceneAssetParts({
    root,
    owner: 'underground',
    domainId: 'underground/mine',
    floorId: 'mine',
    spaceId: 'mine',
    registry,
  });
  const assetKinds: Record<string, number> = {};
  for (const part of assets.parts) {
    assetKinds[part.kind] = (assetKinds[part.kind] ?? 0) + 1;
  }

  const startedAt = performance.now();
  const compile = compileStaticWorld({
    root,
    owner: 'underground',
    domainId: 'underground/mine',
    floorId: 'mine',
    spaceId: 'mine',
    cellSize: 8,
    version: 'pf05-underground',
  });
  const compileMs = performance.now() - startedAt;

  const proxyParent = proxyGroupFor(root);
  scene.add(proxyParent);
  compile.attach(proxyParent);
  compile.apply();

  renderer.info.reset();
  renderer.render(scene, camera);
  const callsAfter = renderer.info.render.calls;
  const trianglesAfter = renderer.info.render.triangles;

  let proxyTriangles = 0;
  for (const chunk of compile.chunks) {
    for (const child of chunk.object.children) {
      const mesh = child as {isMesh?: boolean; isInstancedMesh?: boolean; count?: number; geometry?: Parameters<typeof trianglesOf>[0]};
      if (mesh.isMesh !== true || mesh.geometry === undefined) continue;
      proxyTriangles += trianglesOf(mesh.geometry) * (mesh.isInstancedMesh === true ? (mesh.count ?? 0) : 1);
    }
  }
  let maskedTriangles = 0;
  root.traverse((object) => {
    const mesh = object as {isMesh?: boolean; isInstancedMesh?: boolean; count?: number; layers?: {mask: number}; geometry?: Parameters<typeof trianglesOf>[0]};
    if (mesh.isMesh !== true || mesh.geometry === undefined) return;
    if (mesh.layers === undefined || mesh.layers.mask !== 0) return;
    maskedTriangles += trianglesOf(mesh.geometry) * (mesh.isInstancedMesh === true ? (mesh.count ?? 0) : 1);
  });

  let remainingSourceTriangles = 0;
  root.traverse((object) => {
    const mesh = object as {isMesh?: boolean; isInstancedMesh?: boolean; count?: number; layers?: {mask: number}; geometry?: Parameters<typeof trianglesOf>[0]};
    if (mesh.isMesh !== true || mesh.geometry === undefined) return;
    if (mesh.layers !== undefined && mesh.layers.mask === 0) return;
    remainingSourceTriangles += trianglesOf(mesh.geometry) * (mesh.isInstancedMesh === true ? (mesh.count ?? 0) : 1);
  });

  compile.restore();
  compile.detach();
  scene.remove(proxyParent);
  compile.dispose();

  const stats: RegionStats = {
    kind: host.kind,
    registration: host.registration.kind,
    sceneObjects: counted.objects,
    sceneMeshes: counted.meshes,
    radius,
    callsBefore,
    trianglesBefore,
    callsAfter,
    trianglesAfter,
    candidates: compile.report.candidates,
    chunks: compile.chunks.length,
    drawsAfterPlan: compile.report.drawsAfter,
    mergeBatches: compile.report.mergeBatches,
    instanceBatches: compile.report.instanceBatches,
    masked: compile.report.hiddenMembers,
    maskedTriangles,
    proxyTriangles,
    remainingSourceTriangles,
    exemptions: {...compile.report.exempt},
    assetParts: assets.parts.length,
    assetKinds,
    assetRegistered: assets.registeredKeys.length,
    compileMs,
    glError: renderer.getContext().getError(),
  };
  status.textContent =
    `underground meshes=${stats.sceneMeshes} calls ${stats.callsBefore}->${stats.callsAfter} ` +
    `tris ${stats.trianglesBefore}->${stats.trianglesAfter} chunks=${stats.chunks} compile=${stats.compileMs.toFixed(1)}ms`;
  window.__undergroundRegion = {ready: true, stats, error: null};
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  status.textContent = `error: ${message}`;
  window.__undergroundRegion = {ready: false, stats: null, error: message};
});
