/* Static guards for the Q1 capture-only projections on the remaining 5
   builders. These sources are NOT mounted in the default headless scene, so no
   sidecar is claimed here. The tests lock the projection contract and rule out
   the forbidden conversions (dynamic cloth / sampled floor as static AABB). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '../../..');
const src = rel => readFileSync(resolve(repoRoot, rel), 'utf8');
const DIR = 'tools/voxel-tavern/town-blockout/';

const sources = [
  ['main-summit-wing-rack.ts', 'frameColliders', 'wing-rack/frame/'],
  ['main-summit-cloud-terrace-ring.ts', 'function blocked', 'cloud-stone-ring/foot/'],
  ['town-c-r30-crystal-side-art.ts', 'function blocks', 'crystal-side-art/'],
  ['town-c-r30-crystal-vestibule.ts', 'function blocks', 'crystal-vestibule/'],
  ['town-c-r30-crystal-support.ts', 'crystalRoutePassage', 'crystal-support/'],
];

test('all 5 remaining builders publish the explicit capture-only key', () => {
  for (const [file, , idPrefix] of sources) {
    const code = src(DIR + file);
    assert.match(code, /group\.userData\.bQ1CaptureColliders\s*=/, `${file}: projection missing`);
    assert.ok(code.includes("'" + idPrefix + "'"), `${file}: missing exact source id prefix`);
  }
});

test('projections are local-space AABBs (THREE z = -north or Box3.toArray)', () => {
  const support = src(DIR + 'town-c-r30-crystal-support.ts');
  const sideArt = src(DIR + 'town-c-r30-crystal-side-art.ts');
  const vestibule = src(DIR + 'town-c-r30-crystal-vestibule.ts');
  assert.match(support, /-\s*b\.n\s*-\s*b\.dz/);
  assert.match(sideArt, /-\s*p\.n\s*-\s*d\/2/);
  assert.match(vestibule, /-\s*b\.n\s*-\s*b\.d\/2/);
  const rack = src(DIR + 'main-summit-wing-rack.ts');
  assert.match(rack, /frameColliders\.map\(\(box, index\)[\s\S]*box\.min\.toArray\(\), max: box\.max\.toArray\(\)/);
});

test('dynamic and sampled authorities are NOT frozen into static sidecars', () => {
  const rack = src(DIR + 'main-summit-wing-rack.ts');
  const projBlock = rack.slice(rack.indexOf('bQ1CaptureColliders'), rack.indexOf('const wing = createSnowWingVisual'));
  assert.ok(!projBlock.includes('wingCollider'), 'dynamic wing cloth must not be a static solid');
  assert.match(rack, /wing\.group\.visible/, 'wing visibility authority must remain');

  const support = src(DIR + 'town-c-r30-crystal-support.ts');
  const proj = support.slice(support.indexOf('bQ1CaptureColliders'), support.indexOf('const vertices'));
  assert.ok(!proj.includes('crystalRouteFloor('), 'sampled floor must not be an AABB sidecar');
  assert.match(support, /export function crystalRouteFloor/, 'floor provider must remain a function');

  const ring = src(DIR + 'main-summit-cloud-terrace-ring.ts');
  const ringProj = ring.slice(ring.indexOf('bQ1CaptureColliders'), ring.indexOf('function blocked'));
  assert.ok(!ringProj.includes('2.2'), 'walkable plinth must not become a blocking wall');
});

test('adapter normal-path entry behavior remains unchanged', () => {
  const adapter = src(DIR + 'legacy-capture-adapter.ts');
  assert.match(adapter, /installed by viewer\.ts only when \?bCapture=1 on localhost/i);
  assert.equal((adapter.match(/readBoxes\(/g) ?? []).length, 2, 'exactly two projection reads');
  assert.equal((adapter.match(/applyMatrix4\(node\.matrixWorld\)/g) ?? []).length, 1);
});

test('no sidecars were emitted for unmounted sources', () => {
  const dir = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/collision');
  const files = readdirSync(dir).filter(f => f.endsWith('.collision.json'));
  assert.equal(files.length, 2, 'only the 2 actually-mounted sources may have sidecars');
  for (const [file] of sources) {
    const base = file.replace(/\.ts$/, '');
    assert.ok(!files.some(f => f.includes(base)), `${file}: forbidden sidecar`);
  }
});
