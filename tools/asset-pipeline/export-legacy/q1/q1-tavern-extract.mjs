import { frozenTavernBytes } from './q1-tavern-receipt.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');

const args = process.argv.slice(2);
function arg(name, fallback) {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  if (hit.includes('=')) return hit.slice(hit.indexOf('=') + 1);
  const next = args[args.indexOf(hit) + 1];
  return next && !next.startsWith('--') ? next : fallback;
}

const assetId = 'uw.town.town-core.tavern-captured.01';
const ledgerPath = resolve(repoRoot, arg('ledger', 'assets-source/world-v4/legacy/q1/q1-a02-frozen-ledger.json'));
const activityPath = resolve(repoRoot, arg('activities', 'assets-source/world-v4/legacy/runtime/b-activity-port-map.json'));
const outPath = resolve(repoRoot, arg('out', 'assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json'));

const sha256_16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const round = (n) => Math.round(n * 1e6) / 1e6;
const area = (box) => (box.max[0] - box.min[0]) * (box.max[2] - box.min[2]);
const center = (box) => [
  round((box.min[0] + box.max[0]) / 2),
  round(-(box.min[2] + box.max[2]) / 2),
];
const toEnh = (th) => [round(th[0]), round(-th[2]), round(th[1])];
const enhBox = (box) => ({
  min: [round(box.min[0]), round(-box.max[2]), round(box.min[1])],
  max: [round(box.max[0]), round(-box.min[2]), round(box.max[1])],
});

function readGlbJson(buffer) {
  const magic = buffer.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('not a GLB');
  const jsonLen = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + jsonLen).toString('utf8'));
}

function glbStats(glb) {
  const nodes = glb.nodes || [];
  const names = nodes.map((n) => n.name).filter(Boolean);
  const groupCounts = {};
  for (const name of names) {
    const head = name.split(/\s*·\s*/)[0] || name;
    groupCounts[head] = (groupCounts[head] || 0) + 1;
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of glb.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const acc = glb.accessors?.[prim.attributes?.POSITION];
      if (!acc?.min || !acc?.max) continue;
      for (let i = 0; i < 3; i += 1) {
        min[i] = Math.min(min[i], acc.min[i]);
        max[i] = Math.max(max[i], acc.max[i]);
      }
    }
  }
  const count = (re) => names.filter((n) => re.test(n)).length;
  return {
    nodeCount: nodes.length,
    namedNodeCount: names.length,
    meshCount: (glb.meshes || []).length,
    materialCount: (glb.materials || []).length,
    sceneRoots: (glb.scenes?.[glb.scene ?? 0]?.nodes || []).map((i) => nodes[i]?.name || String(i)),
    groupCounts,
    localBounds: { min: min.map(round), max: max.map(round) },
    extensionsUsed: glb.extensionsUsed || [],
    interiorMarkers: {
      nearInterior: count(/近处内饰/),
      farShell: count(/远处外壳/),
      barCounter: count(/酒馆案台/),
      peanutDish: count(/tavern-peanut-dish/),
      openableWindow: count(/可开启窗/),
      lantern: count(/Lantern|lantern/),
      furnitureMaterialNodes: count(/酒馆\s*·\s*(wood|plank|iron|bronze|ceramic|cloth|linen|leather|paper|book|bottle|spice|painting|tapestry|pot|trim)/),
    },
  };
}

function deriveCollision(collision) {
  const floors = collision.floors || [];
  const colliders = collision.colliders || [];
  if (!floors.length) throw new Error('collision has no floors');
  const mainFloor = floors.slice().sort((a, b) => area(b) - area(a))[0];
  if (!mainFloor) throw new Error('no main floor');
  const baseY = mainFloor.min[1];
  const fpMin = mainFloor.min.slice();
  const fpMax = mainFloor.max.slice();
  const footprint = { min: fpMin.map(round), max: fpMax.map(round), enh: enhBox(mainFloor) };
  const upperPool = floors.filter((f) => f.min[1] >= 20.4 && f.max[1] <= 21.6);
  if (!upperPool.length) throw new Error('no upper floor');
  const upper = upperPool.reduce((acc, f) => ({
    min: [Math.min(acc.min[0], f.min[0]), Math.min(acc.min[1], f.min[1]), Math.min(acc.min[2], f.min[2])],
    max: [Math.max(acc.max[0], f.max[0]), Math.max(acc.max[1], f.max[1]), Math.max(acc.max[2], f.max[2])],
  }), { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
  const steps = floors
    .filter((f) => f.min[1] >= 16.9 && f.max[1] <= 21.4 && area(f) < 2 && f.min[0] >= 163 && f.max[0] <= 167)
    .sort((a, b) => a.max[1] - b.max[1]);
  if (!steps.length) throw new Error('no stair steps');
  const frontWall = colliders.filter((c) => Math.abs(c.min[2] + 226) < 1e-6 && Math.abs(c.max[2] + 225) < 1e-6);
  const doorBand = frontWall.filter((c) => c.min[1] <= 17.1 && c.max[1] >= 19.5).sort((a, b) => a.min[0] - b.min[0]);
  if (doorBand.length < 2) throw new Error('front wall door band not found');
  const left = doorBand[0];
  const right = doorBand[doorBand.length - 1];
  const gapMinX = left.max[0];
  const gapMaxX = right.min[0];
  const lintel = frontWall.find((c) => c.min[1] > 19 && c.min[1] < 20.5 && c.min[0] >= gapMinX - 1e-6 && c.max[0] <= gapMaxX + 1e-6);
  const doorHeadY = lintel ? lintel.min[1] : Math.min(left.max[1], right.max[1]);
  const door = {
    kind: 'door',
    pointENH: [round((gapMinX + gapMaxX) / 2), round(-(-225)), round(mainFloor.max[1])],
    width: round(gapMaxX - gapMinX),
    height: round(doorHeadY - mainFloor.max[1]),
    headENH: [round((gapMinX + gapMaxX) / 2), round(225), round(doorHeadY)],
    // ENH axes are [east, north, height]; the front wall at THREE z=-225
    // opens outward toward decreasing north, not along the height axis.
    outwardNormalENH: [0, -1, 0],
    derivedFrom: 'front-wall collider gap at THREE z=-225, y 16.9..19.6',
  };
  const interior = {
    kind: 'interior',
    pointENH: [center(mainFloor)[0], center(mainFloor)[1], round(mainFloor.max[1])],
    boxENH: enhBox(mainFloor),
    derivedFrom: 'largest lowest floor slab',
  };
  const upperFloor = {
    kind: 'upper-floor',
    pointENH: [center(upper)[0], center(upper)[1], round(upper.max[1])],
    boxENH: enhBox(upper),
    derivedFrom: 'floor cluster y 20.5..21.4',
  };
  const stairs = {
    kind: 'stairs',
    stepCount: steps.length,
    baseENH: [center(steps[0])[0], center(steps[0])[1], round(steps[0].max[1])],
    topENH: [center(steps[steps.length - 1])[0], center(steps[steps.length - 1])[1], round(steps[steps.length - 1].max[1])],
    monotonicRise: steps.every((s, i) => i === 0 || s.max[1] > steps[i - 1].max[1]),
    derivedFrom: 'small floor slabs, east 164.3..166.1, rising 16.9..21.4',
  };
  const roofY = colliders.reduce((m, c) => Math.max(m, c.max[1]), baseY);
  const shell = {
    kind: 'shell-center',
    pointENH: [center(mainFloor)[0], center(mainFloor)[1], round((mainFloor.max[1] + roofY) / 2)],
    boxENH: footprint.enh,
    roofY: round(roofY),
  };
  return {
    floors: floors.length,
    colliders: colliders.length,
    footprint,
    anchors: { door, interior, upperFloor, stairs, shell },
  };
}

function deepFind(node, predicate) {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = deepFind(item, predicate);
      if (hit) return hit;
    }
    return undefined;
  }
  if (predicate(node)) return node;
  for (const value of Object.values(node)) {
    const hit = deepFind(value, predicate);
    if (hit) return hit;
  }
  return undefined;
}

const ORIGINAL_ACTIVITIES = [
  { id: 'tavern.mix', source: 'tools/voxel-tavern/town-blockout/tavern-activity.ts', exports: ['createTavernActivity'], state: 'prepared-source-candidate' },
  { id: 'tavern.dice', source: 'tools/voxel-tavern/town-blockout/tavern-dice.ts', exports: ['compareTavernDice', 'openTavernDice'], state: 'prepared-source-candidate' },
  { id: 'tavern.drink', source: 'tools/voxel-tavern/town-blockout/tavern-drink-effects.ts', exports: ['createTavernDrinkEffects'], state: 'prepared-source-candidate' },
  { id: 'tavern.mix-book', source: 'tools/voxel-tavern/town-blockout/tavern-mix-book.ts', exports: ['tavernRecipes', 'getTavernRecipe'], state: 'prepared-source-candidate' },
  { id: 'tavern.waiter', source: 'tools/voxel-tavern/town-blockout/tavern-waiter.ts', exports: ['tavernWaiterName', 'tavernWaiterLines'], state: 'prepared-source-candidate' },
  { id: 'tavern.warm-shed', source: 'tools/voxel-tavern/town-blockout/tavern-warm-shed.ts', exports: ['buildTavernWarmShed'], state: 'prepared-source-candidate' },
  { id: 'tavern.peanut-dish', source: 'tools/voxel-tavern/town-blockout/tavern-peanut-dish.ts', exports: ['PEANUT_DISH_PICKUP_ID', 'createPeanutDish'], state: 'blocked-builder' },
  { id: 'tavern.hidden-story', source: 'tools/voxel-tavern/town-blockout/tavern-story.ts', exports: ['createTavernStory'], state: 'prepared-source-candidate' },
  { id: 'tavern.seats', source: 'tools/voxel-tavern/town-blockout/tavern-seats.ts', exports: [], state: 'prepared-source-candidate' },
  { id: 'tavern.table-cups', source: 'tools/voxel-tavern/town-blockout/tavern-table-cups.ts', exports: [], state: 'prepared-source-candidate' },
  { id: 'tavern.ancestor-glimpse', source: 'tools/voxel-tavern/town-blockout/tavern-ancestor-glimpse.ts', exports: [], state: 'prepared-source-candidate' },
  { id: 'tavern.craft-bench', source: 'tools/voxel-tavern/town-blockout/tavern-craft-bench.ts', exports: [], state: 'prepared-source-candidate' },
];

const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
const activities = JSON.parse(readFileSync(activityPath, 'utf8'));
const record = (ledger.assets || []).find((a) => a.assetId === assetId);
if (!record) throw new Error(`asset ${assetId} missing from ledger`);

const glbPath = resolve(repoRoot, 'assets-source/world-v4/legacy', record.glbUri);
const collisionPath = resolve(repoRoot, 'assets-source/world-v4/legacy', record.collisionUri);
if (!existsSync(glbPath)) throw new Error(`missing glb ${glbPath}`);
if (!existsSync(collisionPath)) throw new Error(`missing collision ${collisionPath}`);
const glbBuffer = readFileSync(glbPath);
const collisionBuffer = frozenTavernBytes(readFileSync(collisionPath, 'utf8'));
const vglb = readGlbJson(glbBuffer);
const collision = JSON.parse(collisionBuffer.toString('utf8'));
const stats = glbStats(vglb);
const derived = deriveCollision(collision);

const binding = deepFind(activities, (n) => n.semanticId === 'tavern.interiorVisibility');
const original = ORIGINAL_ACTIVITIES.map((a) => ({
  ...a,
  sourceExists: existsSync(resolve(repoRoot, a.source)),
}));

const output = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-tavern-extract.mjs',
  line: 'Q1',
  task: 'Q1-02',
  frozenAt: new Date().toISOString(),
  asset: {
    assetId,
    domainId: record.domainId,
    chunkId: record.chunkId,
    kind: record.kind,
    sourcePath: record.sourcePath,
    sourceKind: record.sourceKind,
    licenseId: record.licenseId,
    glbUri: record.glbUri,
    glbBytes: glbBuffer.length,
    glbSha256_16: sha256_16(glbBuffer),
    registryRevision: record.registryRevision,
    collisionUri: record.collisionUri,
    collisionBytes: collisionBuffer.length,
    collisionSha256_16: sha256_16(collisionBuffer),
    capturedFrom: collision.capturedFrom?.url || null,
    instanceOriginENH: collision.capturedFrom?.instanceOriginENH || null,
    localBounds: stats.localBounds,
    nodeStats: {
      nodeCount: stats.nodeCount,
      namedNodeCount: stats.namedNodeCount,
      meshCount: stats.meshCount,
      materialCount: stats.materialCount,
      sceneRoots: stats.sceneRoots,
      extensionsUsed: stats.extensionsUsed,
    },
    groupCounts: stats.groupCounts,
    interiorMarkers: stats.interiorMarkers,
  },
  collision: {
    floors: derived.floors,
    colliders: derived.colliders,
    footprintENH: derived.footprint.enh,
    footprintTHREE: derived.footprint,
  },
  anchors: derived.anchors,
  activities: {
    interiorVisibility: binding
      ? {
          semanticId: binding.semanticId,
          source: binding.source,
          actionId: binding.actionId,
          radius: binding.radius,
          stateSource: binding.stateSource,
          port: binding.port,
          wired: false,
          owner: 'AB',
        }
      : null,
    original,
  },
  honesty: {
    anchorsDerivedFrom: 'real collision sidecar (world-space), not guessed',
    doorEdge: 'south wall THREE z=-225, door gap x 157.757..160.243, head y 19.6',
    negotiationUnit: 'ENH [east, north, height]; THREE [x, y, z] with z = -north',
    runtimeWiring: 'not performed; AB owns viewer, Presence, protocol and integration',
    staticExportReachable: record.staticExportReachable,
  },
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  out: outPath.replace(`${repoRoot}\\`, '').replaceAll('\\', '/'),
  nodes: stats.nodeCount,
  doorPointENH: derived.anchors.door.pointENH,
  doorWidth: derived.anchors.door.width,
  stairSteps: derived.anchors.stairs.stepCount,
  interiorVisibility: Boolean(binding),
  originalActivities: original.length,
}, null, 2));
