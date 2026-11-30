import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Color, Fog, InstancedMesh, PerspectiveCamera, Scene, Vector3} from 'three';
import type {Texture} from 'three';
import {VegetationImpostorSwitch} from './voxel-tavern/town-blockout/engine-perf/adapters/vegetation-impostor-switch';
import type {VegetationImpostorSwitchStats} from './voxel-tavern/town-blockout/engine-perf/adapters/vegetation-impostor-switch';
import {
  IMPOSTOR_LOD_RULES,
  impostorAtlasBytes,
  validateImpostorManifest,
} from './voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';
import type {ImpostorManifest} from './voxel-tavern/town-blockout/engine-perf/assets/impostor-manifest';
import {
  planVegetationImpostorFrame,
} from './voxel-tavern/town-blockout/engine-perf/rendering/vegetation-impostor-lod';
import type {VegetationImpostorTree} from './voxel-tavern/town-blockout/engine-perf/rendering/vegetation-impostor-lod';
import {createFrontRidgeVegetation} from './voxel-tavern/town-blockout/front-ridge-vegetation';
import {
  FRONT_RIDGE_VEGETATION_IMPOSTOR_PARAM,
  parseFrontRidgeVegetationImpostorMode,
} from './voxel-tavern/town-blockout/front-ridge-vegetation-impostor-mode';

/**
 * F-F04 offline evidence: runs the vegetation switch on the real authored
 * instances + the real baked manifest through a headless three scene graph.
 * No browser, no WebGL: triangles/draws/instances are exact scene-graph counts,
 * not GPU timings. Run: `node --import tsx tools/vegetation-impostor-evidence.ts`.
 */

const ROOT = process.cwd();
const ATLAS_DIR = join('assets-source', 'impostor', 'front-ridge');
const MANIFEST_PATH = join(ATLAS_DIR, 'manifest.json');
const VEGETATION_SOURCE = join('tools', 'voxel-tavern', 'town-blockout', 'front-ridge-vegetation.ts');
const OUTPUT = join('.evidence', 'engine-perf', 'ff04-vegetation-impostor.json');
const VIEWPORT_HEIGHT_PX = 1080;
const FOV_DEGREES = 58;
const SWITCHED_PROTOTYPES = ['front-ridge-pine', 'front-ridge-flagpine'];

interface Scenario {
  id: string;
  description: string;
  position: [number, number, number];
  target: [number, number, number];
}

const SCENARIOS: Scenario[] = [
  {id: 'town-eye', description: 'first-person from the town at eye height, looking north at the ridge band', position: [320, 26, 120], target: [330, 80, 650]},
  {id: 'town-square', description: 'from the town square looking at the front ridge', position: [0, 20, 0], target: [320, 60, 650]},
  {id: 'road-near', description: 'standing on the switchback road: near trees stay 3D, the far band is billboarded', position: [330, 100, 500], target: [350, 60, 650]},
  {id: 'road-below', description: 'below the ridge looking up at the band', position: [420, 40, 320], target: [340, 150, 620]},
  {id: 'cable-car', description: 'cable car above the band looking down (must fall back to 3D)', position: [440, 300, 520], target: [350, 40, 620]},
  {id: 'overhead', description: 'straight-down overview (must fall back to 3D)', position: [330, 520, 650], target: [330, 0, 650]},
  {id: 'aerial-oblique', description: 'aerial oblique at ~37deg down, outside the baked elevation band', position: [330, 460, 120], target: [330, 80, 650]},
];

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as ImpostorManifest;
const prototypes = manifest.prototypes.filter((prototype) => SWITCHED_PROTOTYPES.includes(prototype.key));

function fakeTexture(): Texture {
  return {
    isTexture: true,
    dispose(): void {},
    colorSpace: '',
    generateMipmaps: true,
    minFilter: 0,
    magFilter: 0,
    anisotropy: 1,
  } as unknown as Texture;
}

function cameraAt(scenario: Scenario): PerspectiveCamera {
  const camera = new PerspectiveCamera(FOV_DEGREES, 16 / 9, 0.1, 2400);
  camera.position.set(...scenario.position);
  camera.lookAt(new Vector3(...scenario.target));
  camera.updateMatrixWorld();
  return camera;
}

function snapshot(mesh: InstancedMesh): Float32Array {
  return Float32Array.from(mesh.instanceMatrix.array as ArrayLike<number>);
}

function sameArray(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

interface Mounted {
  scene: Scene;
  vegetation: ReturnType<typeof createFrontRidgeVegetation>;
  pine: InstancedMesh;
  flagPine: InstancedMesh;
  field: VegetationImpostorSwitch;
  pineBefore: Float32Array;
  flagBefore: Float32Array;
}

async function mount(enabled = true): Promise<Mounted> {
  const scene = new Scene();
  scene.fog = new Fog(0xadc2dd, 360, 1300);
  const vegetation = createFrontRidgeVegetation();
  scene.add(vegetation.group);
  const pine = vegetation.group.getObjectByName('vegetation-pines') as InstancedMesh;
  const flagPine = vegetation.group.getObjectByName('vegetation-flag-pines') as InstancedMesh;
  const field = new VegetationImpostorSwitch({
    sources: [
      {kind: 'pine', mesh: pine, prototypeKey: 'front-ridge-pine'},
      {kind: 'flagpine', mesh: flagPine, prototypeKey: 'front-ridge-flagpine'},
    ],
    prototypes,
    parent: scene,
    loadTexture: async () => fakeTexture(),
    enabled,
  });
  await field.ready();
  return {
    scene,
    vegetation,
    pine,
    flagPine,
    field,
    pineBefore: snapshot(pine),
    flagBefore: snapshot(flagPine),
  };
}

function scenarioRecord(scenario: Scenario, mounted: Mounted) {
  const camera = cameraAt(scenario);
  const plan = mounted.field.update(camera, VIEWPORT_HEIGHT_PX);
  const stats: VegetationImpostorSwitchStats = mounted.field.getStats();
  const baselineTriangles = stats.baselineTriangles;
  return {
    id: scenario.id,
    description: scenario.description,
    position: scenario.position,
    target: scenario.target,
    viewportHeightPx: VIEWPORT_HEIGHT_PX,
    trees: plan.stats.total,
    near: plan.stats.near,
    impostor: plan.stats.impostor,
    elevationGated: plan.stats.elevationGated,
    behindCamera: plan.stats.behindCamera,
    budgetSkipped: plan.stats.budgetSkipped,
    heldByHysteresis: plan.stats.heldByHysteresis,
    byKind: plan.stats.byKind,
    instanceCounts: {
      pineMeshCount: mounted.pine.count,
      flagPineMeshCount: mounted.flagPine.count,
      billboardCount: plan.instances.length,
    },
    draws: {source: stats.sourceDraws, atlas: stats.impostorDraws},
    triangles: {
      baseline3d: baselineTriangles,
      source3d: stats.sourceTriangles,
      atlas: stats.impostorTriangles,
      total: stats.triangles,
      ratio: Number((stats.triangles / baselineTriangles).toFixed(4)),
    },
    tint: stats.tint,
    tiles: plan.instances.slice(0, 4).map((instance) => ({kind: instance.kind, slot: instance.slot, column: instance.column, row: instance.row, tile: instance.tile, elevationDegrees: Number(instance.elevationDegrees.toFixed(2))})),
    tilesValid: plan.instances.every((instance) => {
      const prototype = prototypes.find((entry) => entry.key === instance.prototypeKey);
      if (!prototype) return false;
      return instance.tile >= 0
        && instance.tile < prototype.columns * prototype.elevations.length
        && instance.column >= 0
        && instance.column < prototype.columns;
    }),
  };
}

function hysteresisTrace() {
  const tree: VegetationImpostorTree = {
    id: 'pine#0', kind: 'pine', slot: 0, prototypeId: 'front-ridge-pine',
    x: 0, y: 0, z: -236, height: 8.5, scale: 1,
  };
  const prototype = prototypes[0]!;
  // 8.5m tree, 1080px viewport, 58deg fov => ~35.1px at 236m (inside the band),
  // ~27.6px at 300m (enters), ~136px at 60m (leaves). Walk in and out and back.
  const steps = [300, 236, 60, 236, 300, 236];
  const previous = new Map<string, 'full' | 'impostor'>();
  const trace = [];
  for (const distance of steps) {
    const stepTree = {...tree, z: -distance};
    const plan = planVegetationImpostorFrame({
      trees: [stepTree],
      prototypes: [prototype],
      camera: {
        x: 0, y: 10, z: 0,
        forwardX: 0, forwardY: 0, forwardZ: -1,
        fovYRadians: FOV_DEGREES * (Math.PI / 180),
        viewportHeightPx: VIEWPORT_HEIGHT_PX,
      },
      previous,
      options: {kinds: ['pine']},
    });
    const decision = plan.decisions[0]!;
    previous.clear();
    for (const entry of plan.decisions) previous.set(entry.id, entry.tier === 'impostor' ? 'impostor' : 'full');
    trace.push({
      requestedMetres: distance,
      distance: Number(decision.distance.toFixed(1)),
      projectedPx: Number(decision.projectedPx.toFixed(2)),
      tier: decision.tier,
      heldByHysteresis: decision.heldByHysteresis,
    });
  }
  return trace;
}
async function main(): Promise<void> {
  const problems = validateImpostorManifest(manifest);
  const vegetationSha1 = createHash('sha1').update(readFileSync(VEGETATION_SOURCE)).digest('hex');
  const revisions = prototypes.map((prototype) => {
    const suffix = prototype.sourceRevision.split('@')[1] ?? '';
    return {
      prototypeKey: prototype.key,
      manifestRevision: suffix,
      actualSha1: vegetationSha1,
      matches: vegetationSha1.slice(0, suffix.length) === suffix,
      atlasFile: prototype.atlasFile,
      atlasBytes: statSync(join(ATLAS_DIR, prototype.atlasFile)).size,
    };
  });

  const mounted = await mount(true);
  const scenarios = SCENARIOS.map((scenario) => scenarioRecord(scenario, mounted));
  const hoverhead = scenarios.find((scenario) => scenario.id === 'overhead')!;
  const cable = scenarios.find((scenario) => scenario.id === 'cable-car')!;
  const townEye = scenarios.find((scenario) => scenario.id === 'town-eye')!;

  // Fog: the billboard uniforms must track the live scene fog object, because
  // three only refreshes fog uniforms when the material/program binding changes.
  mounted.field.update(cameraAt(SCENARIOS[0]!), VIEWPORT_HEIGHT_PX);
  const billboardMesh = mounted.scene.getObjectByName('vegetation-impostor:front-ridge-pine') as InstancedMesh | undefined;
  const billboardMaterial = billboardMesh?.material as {uniforms: Record<string, {value: unknown}>} | undefined;
  const fogFarBefore = billboardMaterial?.uniforms.fogFar.value;
  const fogNearBefore = billboardMaterial?.uniforms.fogNear.value;
  (mounted.scene.fog as Fog).far = 900;
  mounted.field.update(cameraAt(SCENARIOS[0]!), VIEWPORT_HEIGHT_PX);
  const fogFarAfter = billboardMaterial?.uniforms.fogFar.value;
  (mounted.scene.fog as Fog).far = 1300;
  mounted.field.update(cameraAt(SCENARIOS[0]!), VIEWPORT_HEIGHT_PX);

  // Steady state: a second update from the same camera must not re-upload
  // source buffers or rewrite billboard matrices/tiles.
  const steady = await mount(true);
  steady.field.update(cameraAt(SCENARIOS[0]!), VIEWPORT_HEIGHT_PX);
  const steadyFirst = steady.field.getStats();
  steady.field.update(cameraAt(SCENARIOS[0]!), VIEWPORT_HEIGHT_PX);
  const steadySecond = steady.field.getStats();
  const steadyState = {
    updates: steadySecond.updates - steadyFirst.updates,
    sourceUploads: steadySecond.sourceUploads - steadyFirst.sourceUploads,
    matrixWrites: steadySecond.impostorMatrixWrites - steadyFirst.impostorMatrixWrites,
    tileWrites: steadySecond.impostorTileWrites - steadyFirst.impostorTileWrites,
    impostorUploads: steadySecond.impostorUploads - steadyFirst.impostorUploads,
  };
  steady.field.dispose();
  steady.vegetation.dispose();

  // Day / night tint calibration against the viewer lamps.
  const tintProbe = new VegetationImpostorSwitch({
    sources: [],
    prototypes,
    parent: new Scene(),
    loadTexture: async () => fakeTexture(),
  });
  tintProbe.setLights(
    {color: new Color('#8aaee5'), intensity: 1.02},
    {color: new Color('#a9bde9'), intensity: 1.45},
  );
  const dayTint = tintProbe.getStats().tint;
  tintProbe.setNight(true);
  const nightTint = tintProbe.getStats().tint;

  // Tiles must be inside the atlas and selected from the object->camera azimuth.
  const atlasChecks = prototypes.map((prototype) => ({
    key: prototype.key,
    columns: prototype.columns,
    rows: prototype.elevations.length,
    atlasWidth: prototype.atlasWidth,
    atlasHeight: prototype.atlasHeight,
    tileSize: prototype.tileSize,
    alphaCutoff: prototype.alphaCutoff,
    memoryBytes: prototype.memoryBytes,
    expectedBytes: impostorAtlasBytes(prototype.atlasWidth, prototype.atlasHeight),
    columnsWithinRule: prototype.columns >= 4 && prototype.columns <= 32,
    memoryMatchesFormula: prototype.memoryBytes === impostorAtlasBytes(prototype.atlasWidth, prototype.atlasHeight),
  }));

  const mappedTrees = scenarios[0]!.trees;
  const checks = {
    manifestValid: problems.length === 0,
    sourceRevisionMatches: revisions.every((revision) => revision.matches),
    atlasBytesPinned: revisions.every((revision) => revision.atlasFile.endsWith('.png') && revision.atlasBytes > 0),
    switchedKinds: SWITCHED_PROTOTYPES.length,
    treesMapped: mappedTrees === 212,
    tierPartition: scenarios.every((scenario) => scenario.near + scenario.impostor === scenario.trees),
    overheadFallsBackTo3d: hoverhead.impostor === 0 && hoverhead.elevationGated > 0,
    cableFallsBackTo3d: cable.impostor <= 2 && cable.elevationGated >= 200,
    cableImpostor: cable.impostor,
    aerialObliqueFallsBackTo3d: scenarios.find((scenario) => scenario.id === 'aerial-oblique')!.impostor === 0,
    townEyeUsesAtlas: townEye.impostor > 0,
    townEyeTriangleSaving: townEye.triangles.ratio < 0.35,
    sourceRevisionPinned: prototypes.every((prototype) => prototype.sourceRevision.includes(vegetationSha1.slice(0, 12))),
    alphaTestOnly: mounted.field.getStats().opacity === 'alphaTest',
    textureMemoryBytes: mounted.field.getStats().textureMemoryBytes,
    memoryMatchesManifest: mounted.field.getStats().textureMemoryBytes === prototypes.reduce((sum, prototype) => sum + prototype.memoryBytes, 0),
    maxTextureFits: prototypes.every((prototype) => Math.max(prototype.atlasWidth, prototype.atlasHeight) <= 4096),
    hysteresisTrace: hysteresisTrace(),
    dayTint: dayTint.map((value) => Number(value.toFixed(4))),
    nightTint: nightTint.map((value) => Number(value.toFixed(4))),
    nightRatio: Number((nightTint[0] / dayTint[0]).toFixed(4)),
    tilesWithinAtlas: scenarios.every((scenario) => scenario.tilesValid),
    fogFollowsSceneObject: fogFarBefore === 1300 && fogNearBefore === 360 && fogFarAfter === 900,
    steadyStateZeroReupload: steadyState.updates === 1 && steadyState.sourceUploads === 0
      && steadyState.matrixWrites === 0 && steadyState.tileWrites === 0 && steadyState.impostorUploads === 0,
  };

  // Restore proof: dispose must return every source buffer and remove the group.
  mounted.field.dispose();
  const restore = {
    pineCountRestored: mounted.pine.count === 157,
    flagPineCountRestored: mounted.flagPine.count === 55,
    pineMatricesIdentical: sameArray(mounted.pine.instanceMatrix.array as Float32Array, mounted.pineBefore),
    flagPineMatricesIdentical: sameArray(mounted.flagPine.instanceMatrix.array as Float32Array, mounted.flagBefore),
    billboardGroupRemoved: mounted.scene.getObjectByName('vegetation-impostor') === undefined,
  };
  mounted.vegetation.dispose();

  const baseline3d = scenarios[0]!.triangles.baseline3d;
  const evidence = {
    schema: 'town-engine-perf/vegetation-impostor-evidence@1',
    generatedAt: new Date().toISOString(),
    offline: true,
    note: 'Headless node run of the three scene graph: instance counts, triangles, draws, texture bytes and state checks. No WebGL, no browser, no GPU timing. Real-machine framing and visual acceptance remain unverified.',
    host: {
      parameter: FRONT_RIDGE_VEGETATION_IMPOSTOR_PARAM,
      defaultMode: parseFrontRidgeVegetationImpostorMode(null),
      modes: ['off', '3d', 'impostor'],
      switchedKinds: SWITCHED_PROTOTYPES,
      sources: ['vegetation-pines (pine, 157)', 'vegetation-flag-pines (flagpine, 55)'],
      unswitchedKinds: ['shrub (117)', 'rock (73)', 'snow (20)'],
    },
    lodRules: {
      fullDetailPx: IMPOSTOR_LOD_RULES.fullDetailPx,
      impostorPx: IMPOSTOR_LOD_RULES.impostorPx,
      exitPx: IMPOSTOR_LOD_RULES.impostorPx * (1 + IMPOSTOR_LOD_RULES.hysteresis),
      hysteresis: IMPOSTOR_LOD_RULES.hysteresis,
      elevationMarginDegrees: 20,
      maxElevationDegrees: 55,
      maxInstances: 2048,
      viewportHeightPx: VIEWPORT_HEIGHT_PX,
      fovDegrees: FOV_DEGREES,
    },
    reuse: {
      manifest: MANIFEST_PATH.replaceAll('\\', '/'),
      manifestGeneratedAt: manifest.generatedAt,
      manifestGenerator: manifest.generator,
      vegetationSourceSha1: vegetationSha1,
      revisions,
      prototypes: prototypes.map((prototype) => ({
        key: prototype.key,
        atlasFile: prototype.atlasFile,
        atlasWidth: prototype.atlasWidth,
        atlasHeight: prototype.atlasHeight,
        tileSize: prototype.tileSize,
        columns: prototype.columns,
        elevations: prototype.elevations,
        alphaCutoff: prototype.alphaCutoff,
        memoryBytes: prototype.memoryBytes,
        pivot: prototype.pivot,
        bounds: prototype.bounds,
      })),
      textureMemoryBytes: prototypes.reduce((sum, prototype) => sum + prototype.memoryBytes, 0),
      noNewModels: true,
    },
    baseline: {
      trees: mappedTrees,
      triangles3d: scenarios[0]!.triangles.baseline3d,
      byKindTriangles: {'vegetation-pines': 157 * 60, 'vegetation-flag-pines': 55 * 44},
      draws: 2,
    },
    scenarios,
    overlay: {
      overhead: {impostor: hoverhead.impostor, elevationGated: hoverhead.elevationGated, meshCount: hoverhead.instanceCounts.pineMeshCount},
      cableCar: {impostor: cable.impostor, elevationGated: cable.elevationGated, meshCount: cable.instanceCounts.pineMeshCount},
    },
    atlas: {entries: atlasChecks, textureMemoryBytes: prototypes.reduce((sum, prototype) => sum + prototype.memoryBytes, 0)},
    tint: {day: checks.dayTint, night: checks.nightTint, nightRatio: checks.nightRatio, bakeAmbient: 0.9, bakeSun: 1.35, sunFacingDot: 0.35},
    checks,
    steadyState,
    restore,
    unverified: [
      'real-machine 32/38.4px switch and popping/ghosting in the browser',
      'day cycle / night material parity (tint calibrated offline only)',
      'weather snow / fog transitions against the 3D band',
      'overhead and cable-car views visually (gate is CPU-verified only)',
      'transparent silhouette edges and depth ordering against the 3D trees',
      'plaza group photo second-camera pass',
    ],
  };
  mkdirSync(join('.evidence', 'engine-perf'), {recursive: true});
  writeFileSync(OUTPUT, `${JSON.stringify(evidence, null, 1)}\n`);
  console.log(`wrote ${OUTPUT}`);
  console.log(JSON.stringify({baseline3d, scenarios: scenarios.map((scenario) => ({id: scenario.id, near: scenario.near, impostor: scenario.impostor, gated: scenario.elevationGated, ratio: scenario.triangles.ratio})), checks: {
    manifestValid: checks.manifestValid,
    revisionMatches: checks.sourceRevisionMatches,
    overheadFallsBack: checks.overheadFallsBackTo3d,
    cableFallsBack: checks.cableFallsBackTo3d,
    townEyeRatio: townEye.triangles.ratio,
    memory: checks.textureMemoryBytes,
    restore,
  }}, null, 1));
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
