// Produce a content-addressed index of the Q1 migration candidates.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const files = {
  currentLedger: 'assets-source/world-v4/legacy/q1/q1-current-ledger.json',
  ridgeRoutes: 'assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json',
  publicSummitRoute: 'assets-source/world-v4/legacy/q1/q1-public-summit-route.json',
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
};
function digest(path) {
  const bytes = readFileSync(resolve(root, path));
  const normalized = path.endsWith('.glb') ? bytes : Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
  return { path, sha256: createHash('sha256').update(normalized).digest('hex'), bytes: normalized.length };
}
const geometry = JSON.parse(readFileSync(resolve(root, files.builderGeometry), 'utf8'));
const underground = JSON.parse(readFileSync(resolve(root, files.undergroundGeometry), 'utf8'));
const caveVaultTiger = JSON.parse(readFileSync(resolve(root, files.caveVaultTiger), 'utf8'));
const candidate = {
  schemaVersion: 1,
  candidateOnly: true,
  mountAllowed: false,
  status: 'partial',
  components: Object.fromEntries(Object.entries(files).map(([key, path]) => [key, digest(path)])),
  visualAssets: Object.fromEntries(Object.entries({ ...geometry.assets, ...underground.assets, ...caveVaultTiger.assets }).map(([key, value]) => [key, digest(value.file)])),
  pending: ['collision owner and precision review', 'remaining builder geometry and host integration',
    'authoritative activity and portal integration', 'six-domain traversal and return acceptance'],
};
const output = 'assets-source/world-v4/legacy/q1/q1-candidate-package.json';
const expected = JSON.stringify(candidate, null, 2) + '\n';
if (process.argv.includes('--write')) writeFileSync(resolve(root, output), expected);
else if (readFileSync(resolve(root, output), 'utf8').replaceAll('\r\n', '\n') !== expected) {
  throw Error('Q1 candidate package contents changed; regenerate and review the package');
}
console.log(`Q1 partial package: ${Object.keys(files).length} components, ${Object.keys(candidate.visualAssets).length} visual assets`);
