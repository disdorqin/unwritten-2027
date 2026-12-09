// Reconcile the original 18 unresolved entries without promoting collision data.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const directory = 'assets-source/world-v4/legacy/q1/collision/';
const inputNames = ['q1-collision-readiness.json', 'q1-underground-starport-readiness.json'];
const captured = JSON.parse(readFileSync(directory + 'q1-isolated-projections.json', 'utf8'));
const abRevision = '2e293bacdebdcf56ae80d88db21d31d386f4d43a';
const dispositions = {
  'floor-worklight': ['captured-sidecar', 'Original mounted physical envelopes; candidate requires AB promotion.'],
  'interior-dressing': ['unresolved-visual', 'No authored collision detected; final decorative disposition needs AB.'],
  'ridge-proxy': ['external-terrain', 'Visual-only shell; AB records separate canonical terrain support.'],
  'cloud-terrace-art': ['component-provider', 'Ring feet and furnishings use distinct predicates; ring capture alone is not the full builder.'],
  'wing-rack': ['dynamic-provider', 'Frame captured twice at the same transform; cloth visibility changes collision.'],
  'middle-station': ['external-sidecar', 'AB sidecar uses a different source revision and must be integrated with that source.'],
  'carry-formation': ['visual', 'Visual actors use external route and state authorities.'],
  'flight-site': ['external-provider', 'Aircraft world model supplies surface and sweep.'],
  'crystal-vault': ['external-authority', 'Decorative layer uses canonical host geometry.'],
  'palace-dressing': ['external-authority', 'Visual additive layer uses canonical collision.'],
  'warrior-forge-dressing': ['captured-sidecar', 'Original mounted physical envelopes; candidate requires AB promotion.'],
  'crystal-endcaps': ['external-authority', 'Host retains original endcap and passage predicates.'],
  'crystal-side-art': ['component-provider', 'Original rotated blocks predicate is required; world AABBs are conservative.'],
  'crystal-support': ['component-provider', 'Sampled floor and route passage remain functions; projected envelopes omit slope semantics.'],
  'crystal-vestibule': ['component-provider', 'Original local blocks predicate is required after frame transformation.'],
  'first-mine-deep-works': ['external-authority', 'Visual deep works share the mine collision envelope.'],
  'interlayer-lift': ['dynamic-provider', 'Moving lift depends on original state authority and cannot be static.'],
  'return-relocation-candidate': ['candidate-only', 'Original relocation builder is explicitly a candidate; production cut and authority remain separate.'],
};
const entries = inputNames.flatMap(name => JSON.parse(readFileSync(directory + name, 'utf8')).assets);
assert.equal(entries.length, 18);
const assets = entries.map(entry => {
  const name = entry.assetId.split('.').at(-2);
  const disposition = dispositions[name];
  assert.ok(disposition, entry.assetId);
  return { assetId: entry.assetId, sourcePath: entry.sourcePath,
    sourceBlobSha: execFileSync('git', ['hash-object', entry.sourcePath], { encoding: 'utf8' }).trim(),
    category: disposition[0], reason: disposition[1] };
});
assert.equal(new Set(assets.map(asset => asset.assetId)).size, 18);
assert.equal(captured.sources.length, 5);
const getBlob = path => execFileSync('git', ['rev-parse', abRevision + ':' + path], {encoding: 'utf8'}).trim();
const abFiles = [
  'assets-source/world-v4/legacy/collision/uw.mountain.front-ridge.ridge-proxy.01.visual-only.json',
  'assets-source/world-v4/legacy/collision/uw.mountain.north-ridge.middle-station.01.collision.json',
  'tools/voxel-tavern/town-blockout/north-ridge-middle-station.ts',
];
const report = { schemaVersion: 1, baseline: 'a127320457331d39971e911322666f2fdbcf0021', abRevision,
  abBlobs: Object.fromEntries(abFiles.map(path => [path, getBlob(path)])),
  note: 'Candidate reconciliation only; original six-state ledger and authority remain unchanged.', assets };
const output = directory + 'q1-collision-disposition.json';
if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
else assert.deepEqual(report, JSON.parse(readFileSync(output, 'utf8')));
console.log('Q1 collision dispositions:', assets.length);
