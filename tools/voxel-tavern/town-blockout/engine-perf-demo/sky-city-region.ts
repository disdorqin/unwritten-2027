import {Color, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {mountSkyCityHost} from '../sky-city-host';
import {skyCityApproachSite} from '../sky-city-approach';
import {compileStaticWorld, describeSceneAssetParts, proxyGroupFor} from '../engine-perf/adapters/static-world-compiler';
import {AssetRegistry} from '../engine-perf/assets/asset-descriptor';

/**
 * PF05 evidence for a non-surface landing zone: the sky city is a separate
 * viewer host (never reachable through the 36 surface jump destinations), so
 * this harness mounts the real host, shows its full tier, and compiles that
 * scene with the same static compiler the other regions use. It reports real
 * renderer.info numbers before/after applying the proxies — not plan counts.
 */

const status = document.querySelector<HTMLElement>('#status')!;
const renderer = new WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = 'srgb';
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color('#adc2dd');
const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 4000);
camera.position.set(78, 792, 82);
camera.lookAt(0, 748, 0);
scene.add(new HemisphereLight(0xcfe1ff, 0x3a3a46, 1.55));
const sun = new DirectionalLight(0xfff1dd, 2.3);
sun.position.set(120, 860, 90);
scene.add(sun);

const host = mountSkyCityHost(scene, skyCityApproachSite);

interface RegionStats {
  readonly tier: string;
  readonly sceneObjects: number;
  readonly sceneMeshes: number;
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
    __skyCityRegion?: {
      ready: boolean;
      stats: RegionStats | null;
      error: string | null;
      dreamSupported?: boolean;
      setDream?: (active: boolean) => boolean;
      frameCost?: () => {calls: number; triangles: number};
    };
  }
}
window.__skyCityRegion = {ready: false, stats: null, error: null};

function countScene(root: Group): {objects: number; meshes: number} {
  let objects = 0;
  let meshes = 0;
  root.traverse((object) => {
    objects += 1;
    if ((object as {isMesh?: boolean}).isMesh === true) meshes += 1;
  });
  return {objects, meshes};
}

async function main(): Promise<void> {
  // `show('full')` completes every staged component synchronously, so one
  // update is enough to measure the finished city.
  host.update({kind: 'city'}, 0);
  // The host attaches its frame group only once a non-hidden tier is selected,
  // so resolve it after the update rather than at module scope.
  const site = scene.getObjectByName('sky-city-site');
  const cityRoot = site instanceof Group ? site : undefined;
  if (cityRoot === undefined) throw new Error('sky-city-site group missing');
  cityRoot.updateWorldMatrix(true, true);

  const counted = countScene(cityRoot);

  renderer.info.reset();
  renderer.render(scene, camera);
  const callsBefore = renderer.info.render.calls;
  const trianglesBefore = renderer.info.render.triangles;

  // Register every part the compiler is not allowed to batch (animated
  // doors, lifts, interactive props) under the same asset contract as the
  // compiled batches. Run before compiling so proxies never enter the list.
  const registry = new AssetRegistry();
  const assets = describeSceneAssetParts({
    root: cityRoot,
    owner: 'sky-city',
    domainId: 'sky-city',
    spaceId: 'island',
    registry,
  });
  const assetKinds: Record<string, number> = {};
  for (const part of assets.parts) {
    assetKinds[part.kind] = (assetKinds[part.kind] ?? 0) + 1;
  }

  const startedAt = performance.now();
  const compile = compileStaticWorld({
    root: cityRoot,
    owner: 'sky-city',
    domainId: 'sky-city',
    spaceId: 'island',
    cellSize: 32,
    version: 'pf05-sky-city',
  });
  const compileMs = performance.now() - startedAt;

  // Proxies are baked in the source root's local space; the holding group must
  // carry the same world transform or everything renders at the scene origin.
  const proxyParent = proxyGroupFor(cityRoot);
  scene.add(proxyParent);
  compile.attach(proxyParent);
  compile.apply();

  renderer.info.reset();
  renderer.render(scene, camera);
  const callsAfter = renderer.info.render.calls;
  const trianglesAfter = renderer.info.render.triangles;
  const trianglesOf = (geometry: {index?: {count: number} | null; getAttribute(name: string): {count: number}}): number =>
    geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3;
  let compiledTriangles = 0;
  for (const chunk of compile.chunks) {
    for (const child of chunk.object.children) {
      const mesh = child as {isMesh?: boolean; isInstancedMesh?: boolean; count?: number; geometry?: Parameters<typeof trianglesOf>[0]};
      if (mesh.isMesh !== true || mesh.geometry === undefined) continue;
      compiledTriangles += trianglesOf(mesh.geometry) * (mesh.isInstancedMesh === true ? (mesh.count ?? 0) : 1);
    }
  }
  // Accounting for the evidence: triangles actually handed to the GPU by the
  // compiled proxies vs. the source meshes still drawing on the original path.
  // The two should add up to the pre-compile frame (small differences come from
  // source meshes hidden by an invisible ancestor).
  const remainingSourceTriangles = (() => {
    let total = 0;
    cityRoot.traverse((object) => {
      const mesh = object as {isMesh?: boolean; isInstancedMesh?: boolean; count?: number; layers?: {mask: number}; geometry?: Parameters<typeof trianglesOf>[0]};
      if (mesh.isMesh !== true || mesh.geometry === undefined) return;
      if (mesh.layers !== undefined && mesh.layers.mask === 0) return;
      total += trianglesOf(mesh.geometry) * (mesh.isInstancedMesh === true ? (mesh.count ?? 0) : 1);
    });
    return total;
  })();

  compile.restore();
  compile.detach();
  scene.remove(proxyParent);
  compile.dispose();

  const stats: RegionStats = {
    tier: host.tier(),
    sceneObjects: counted.objects,
    sceneMeshes: counted.meshes,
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
    proxyTriangles: compiledTriangles,
    remainingSourceTriangles,
    exemptions: {...compile.report.exempt},
    assetParts: assets.parts.length,
    assetKinds,
    assetRegistered: assets.registeredKeys.length,
    compileMs,
    glError: renderer.getContext().getError(),
  };
  status.textContent =
    `sky-city tier=${stats.tier} meshes=${stats.sceneMeshes} calls ${stats.callsBefore}->${stats.callsAfter} ` +
    `tris ${stats.trianglesBefore}->${stats.trianglesAfter} chunks=${stats.chunks} compile=${stats.compileMs.toFixed(1)}ms`;
  const frameCost = (): {calls: number; triangles: number} => {
    renderer.info.reset();
    renderer.render(scene, camera);
    return {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles};
  };
  // The dream/empty presentation switch only exists once the candidate host
  // patch is applied; this harness degrades to `dreamSupported: false` instead
  // of crashing so the same page still measures the compile result.
  const dreamHost = host as unknown as {setDreamPresentation?: (active: boolean) => void};
  const setDream = (active: boolean): boolean => {
    if (typeof dreamHost.setDreamPresentation !== 'function') return false;
    dreamHost.setDreamPresentation(active);
    host.update({kind: 'city'}, 0);
    frameCost();
    return true;
  };
  window.__skyCityRegion = {
    ready: true,
    stats,
    error: null,
    dreamSupported: typeof dreamHost.setDreamPresentation === 'function',
    setDream,
    frameCost,
  };
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = `sky-city compile failed: ${message}`;
  window.__skyCityRegion = {ready: false, stats: null, error: message};
}
