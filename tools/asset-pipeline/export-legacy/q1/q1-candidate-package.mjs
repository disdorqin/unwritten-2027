// Produce a content-addressed index of the Q1 migration candidates.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const files = {
  currentLedger: 'assets-source/world-v4/legacy/q1/q1-current-ledger.json',
  ridgeRoutes: 'assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json',
  publicSummitRoute: 'assets-source/world-v4/legacy/q1/q1-public-summit-route.json',
  finalRoutes: 'assets-source/world-v4/legacy/q1/q1-final-routes.json',
  northRidgeSourceClosure: 'assets-source/world-v4/legacy/q1/q1-north-ridge-source-closure.json',
  summitWingOwner: 'src/client/world-v4/legacy/q1/q1-summit-wing-owner.ts',
  upperCableSource: 'assets-source/world-v4/legacy/q1/q1-upper-cable-source.json',
  practiceGlide: 'assets-source/world-v4/legacy/q1/q1-practice-glide.json',
  southSupportPatch: 'tools/asset-pipeline/export-legacy/q1/q1-south-support.patch',
  resourceClosure: 'assets-source/world-v4/legacy/q1/q1-resource-closure.json',
  builderAdapters: 'assets-source/world-v4/legacy/q1/q1-builder-adapters.json',
  builderGeometry: 'assets-source/world-v4/legacy/q1/q1-builder-geometry.json',
  undergroundGeometry: 'assets-source/world-v4/legacy/q1/q1-underground-geometry.json',
  undergroundInstanceArt: 'src/client/world-v4/legacy/q1/underground-instance-art.ts',
  caveVaultTiger: 'assets-source/world-v4/legacy/q1/q1-cave-vault-tiger.json',
  tigerCueAdapter: 'src/client/world-v4/legacy/q1/mirror-tiger-cue.ts',
  activityPorts: 'assets-source/world-v4/legacy/q1/activities/q1-native-activity-ports.json',
  activityAdapter: 'src/client/world-v4/legacy/q1/activity-adapter.ts',
  returnShaft: 'assets-source/world-v4/legacy/q1/q1-return-shaft-route.json',
  collisionProjections: 'assets-source/world-v4/legacy/q1/collision/q1-isolated-projections.json',
  crystalSourceProvider: 'src/client/world-v4/legacy/q1/q1-crystal-source-provider.ts',
  summitSourceProvider: 'src/client/world-v4/legacy/q1/q1-summit-source-provider.ts',
  collisionDisposition: 'assets-source/world-v4/legacy/q1/collision/q1-collision-disposition.json',
  craterCollision: 'assets-source/world-v4/legacy/q1/collision/uw.crater.meteor-crater.floor-worklight.01.collision.json',
  forgeCollision: 'assets-source/world-v4/legacy/q1/collision/uw.underground.underground-crystal.warrior-forge-dressing.01.collision.json',
  craterPackage: 'assets-source/world-v4/legacy/q1/crater/q1-crater-package.json',
  craterEnvelope: 'public/models/world-v4/legacy/q1/crater/q1-crater.envelope.json',
  craterRegistry: 'public/models/world-v4/legacy/q1/crater/q1-crater.registry.json',
  craterRailGrade: 'assets-source/world-v4/legacy/q1/crater/q1-crater-rail-grade.json',
  craterRepin: 'assets-source/world-v4/legacy/q1/crater/q1-crater-repin.json',
  tourRailPackage: 'assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json',
  tourRailRide: 'src/client/engine/world/tour-rail-ride.ts',
  tourRailVisual: 'src/client/engine/world/tour-rail-visual.ts',
  tourRailChunk: 'assets-source/world-v4/legacy/q1/railway/town-rail.chunk.json',
  tourRailGlb: 'public/models/world-v4/legacy/q1/railway/glb/uw.town.town-rail.town-tour-railway.01.glb',
  tourRailCollision: 'public/models/world-v4/legacy/q1/railway/collision/uw.town.town-rail.town-tour-railway.01.collision.json',
  rearArtPackage: 'assets-source/world-v4/legacy/q1/rear-art/package.json',
  rearArtNearEnvelope: 'public/models/world-v4/legacy/q1/rear-art/south.envelope.json',
  rearArtFarEnvelope: 'public/models/world-v4/legacy/q1/rear-art/south.far.envelope.json',
  worldResourcesIndex: 'assets-source/world-v4/legacy/q1/world-resources/index.json',
  forestHouseSlope: 'assets-source/world-v4/legacy/q1/q1-forest-house-slope.json',
  forestHouseSites: 'assets-source/world-v4/legacy/q1/q1-forest-house-sites.json',
};
function digest(path) {
  const bytes = readFileSync(resolve(root, path));
  const text = /\.(json|ts|mjs|md|txt|patch)$/i.test(path) || path === 'LICENSE';
  const normalized = text ? Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n')) : bytes;
  return { path, sha256: createHash('sha256').update(normalized).digest('hex'), bytes: normalized.length,
    encoding: text ? 'utf8-lf' : 'binary' };
}
const geometry = JSON.parse(readFileSync(resolve(root, files.builderGeometry), 'utf8'));
const underground = JSON.parse(readFileSync(resolve(root, files.undergroundGeometry), 'utf8'));
const caveVaultTiger = JSON.parse(readFileSync(resolve(root, files.caveVaultTiger), 'utf8'));
const closure = JSON.parse(readFileSync(resolve(root, files.resourceClosure), 'utf8'));
const builders = JSON.parse(readFileSync(resolve(root, files.builderAdapters), 'utf8'));
const north = JSON.parse(readFileSync(resolve(root, files.northRidgeSourceClosure), 'utf8'));
const northSidecar = Buffer.from(execFileSync('git', ['show', `${north.consumerRevision}:${north.sidecarPath}`], { cwd: root, windowsHide: true }).toString('utf8').replaceAll('\r\n', '\n'));
assert.equal(createHash('sha256').update(northSidecar).digest('hex'), north.sidecarSha256);
const inventory = new Map();
const externallyOwned = new Set([north.sidecarPath]);
function register(path, licenseId, referencedBy, expectedSha) {
  // C-owned sources stay outside the Q1 inventory; they are pinned in
  // externallyOwnedResources instead of being claimed twice.
  if (externallyOwned.has(path)) return;
  const record = digest(path);
  if (expectedSha) assert.equal(record.sha256, expectedSha, path + ' content changed');
  const entry = inventory.get(path) ?? { ...record, licenseIds: [], referencedBy: [] };
  if (!entry.licenseIds.includes(licenseId)) entry.licenseIds.push(licenseId);
  if (!entry.referencedBy.includes(referencedBy)) entry.referencedBy.push(referencedBy);
  inventory.set(path, entry);
}
for (const [id, asset] of Object.entries(closure.assets)) {
  for (const lod of asset.lods) {
    register(lod.path, asset.licenseId, id, lod.sha256);
    for (const dependency of lod.dependencies) register(dependency.path, asset.licenseId, id, dependency.sha256);
  }
  if (asset.collision.path) register(asset.collision.path, asset.licenseId, id, asset.collision.sha256);
}
for (const [id, capture] of Object.entries(builders.captures)) register(capture.path, 'project-original', id, capture.sha256);
for (const key of ['craterCollision', 'forgeCollision']) register(files[key], 'project-original', key);
for (const input of caveVaultTiger.inputs) register(input.path, 'CC0-1.0', 'cave-source-input', input.sha256);
for (const [id, asset] of Object.entries({ ...geometry.assets, ...underground.assets, ...caveVaultTiger.assets })) {
  const licenseIds = asset.licenses?.map(key => caveVaultTiger.licenses[key].id) ?? ['project-original'];
  for (const licenseId of licenseIds) register(asset.file, licenseId, id, asset.sha256);
}
const resourceInventory = [...inventory.values()].sort((a, b) => a.path.localeCompare(b.path));
const candidate = {
  schemaVersion: 1,
  candidateOnly: true,
  mountAllowed: false,
  status: 'partial',
  resourceInventory,
  externallyOwnedResources: [{ owner: 'C', revision: north.consumerRevision, path: north.sidecarPath,
    sha256: north.sidecarSha256, bytes: northSidecar.length, encoding: 'utf8-lf', licenseIds: [north.licenseId],
    referencedBy: [north.assetId], sourceClosure: files.northRidgeSourceClosure }],
  licenses: {
    MIT: digest('LICENSE'),
    'project-original': digest('LICENSE'),
    'CC0-1.0': digest(caveVaultTiger.licenses.cave.path),
  },
  components: Object.fromEntries(Object.entries(files).map(([key, path]) => [key, digest(path)])),
  visualAssets: Object.fromEntries(Object.entries({ ...geometry.assets, ...underground.assets, ...caveVaultTiger.assets }).map(([key, value]) => [key, digest(value.file)])),
  pending: ['Q2 mount/compile the q1 tour-rail asset and explicit floors/colliders, then hand the ride controller back to Q1', 'Q1 build the authoritative tour-rail board/disembark controller (route+stops already captured)', 'Q2 verify the built-in forestSlopeHouseRelocations lot against canonical S and recompile the town scope so runtime assets carry the 53rd house', 'C compile the explicit q1-crater scope (V/S/obstacles/dynamics) and stream it', 'D mount q1-crater at the ordinary v4-slice entry and certify crater entry/return plus the six activities',
    'Q2 measure the actual 473,066-triangle crater package, not the two legacy GLBs', 'C actual resource, collision and streaming integration',
    'D native wing handle and existing GoalB owner integration', 'C/D south-road joints and real practice-glide touchdown/return',
    'D authoritative activity, cable and portal integration', 'C/D six-domain traversal and return acceptance'],
};
const output = 'assets-source/world-v4/legacy/q1/q1-candidate-package.json';
const expected = JSON.stringify(candidate, null, 2) + '\n';
if (process.argv.includes('--write')) writeFileSync(resolve(root, output), expected);
else if (readFileSync(resolve(root, output), 'utf8').replaceAll('\r\n', '\n') !== expected) {
  throw Error('Q1 candidate package contents changed; regenerate and review the package');
}
console.log(`Q1 partial package: ${Object.keys(files).length} components, ${Object.keys(candidate.visualAssets).length} visual assets`);
