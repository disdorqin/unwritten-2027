import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

// C-B runtime V/S readiness: the original forest is an InstancedMesh that the
// GLB capture cannot export, so C supplies the native PlayCanvas V/S expression.
// Placements are INJECTED from the authoritative original field; C never
// fabricates tree positions. This test does NOT claim the forest is live in the
// host (that needs main-control ownership input + wiring + an in-frame pairing).
const src = readFileSync('src/client/engine/world/original-front-forest.ts', 'utf8');
const original = readFileSync('tools/voxel-tavern/town-blockout/town-d-r30-forest.ts', 'utf8');
const host = readFileSync('src/client/engine/vertical-slice-main.ts', 'utf8');
const registry = JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json', 'utf8'));

test('no fabricated placements: host injects, C only expresses V/S', () => {
  assert.match(src, /createOriginalFrontForest\(app: Application, placements: readonly ForestPlacement\[\]/, 'placements injected');
  assert.ok(!/planRidgeForest\(/.test(src), 'C does not run its own placement planner');
  assert.match(src, /partsFor: \(p: ForestPlacement, near: boolean\)/, 'authored prototype parts injected');
  assert.match(src, /never fabricates geometry/, 'contract documented');
});

test('reuses original four kinds and the original core-collision rule', () => {
  for (const kind of ['pine', 'flagpine', 'shrub', 'rock']) {
    assert.ok(original.includes("'" + kind + "'"), 'kind authored: ' + kind);
    assert.ok(src.includes("'" + kind + "'"), 'kind expressed: ' + kind);
  }
  // Original: colliders = placements.filter(kind!=='shrub'); core rock .92 / tree .30.
  assert.match(original, /placements\.filter\(p=>p\.kind!=='shrub'\)/);
  assert.match(src, /placements\.filter\(p => p\.kind !== 'shrub'\)/);
  assert.match(original, /p\.kind==='rock'\?\.92:\.30/);
  assert.match(src, /p\.kind === 'rock' \? \.92 : \.30/);
  assert.match(src, /obstacleOnly: true/, 'pure S obstacle, no ground authority');
});

test('native cube mesh: 24 vertices/box, linear RGB, single owner entity', () => {
  assert.match(src, /24 vertices per box/);
  assert.match(src, /Math\.pow\(\(x \+ \.055\) \/ 1\.055, 2\.4\)/);
  assert.match(src, /new Entity\('original-front-forest'\)/, 'one owner');
  assert.match(src, /export function createOriginalFrontForest/, 'single factory');
  assert.match(src, /destroy\(\)/, 'disposable');
  // Near/far tiers, host-driven LOD (original hysteresis is per 64m tile).
  assert.match(src, /near: entities\.find/, 'tier handles exposed to host');
  assert.ok(!/Math\.hypot\(east - 319/.test(src), 'no fabricated tile centre');
});

test('Solar integration binds one reviewed forest lease to R2, never the terrain proxy', () => {
  // Before integration inspect the submitted patch. Once installed, require
  // every lifecycle hook in the live host itself, without falling back to it.
  const wiring = /createRidgeTreeLeases|original-front-forest|ridgeTrees/.test(host)
    ? host : readFileSync('tools/c-handoff/friend-c-forest-host.patch','utf8');
  assert.equal(wiring.match(/createRidgeTreeLeases\(host\.app,support,front\.surfaces\)/g)?.length,1);
  assert.match(wiring,/ridgeTrees\?\.sync\(mountedIds\)/);
  // Ordinary walking still uses sim.pose; the authored train rider replaces only the scenery focus.
  assert.match(wiring,/ridgeTrees\?\.update\(viewDomain,sceneFocus\)/);
  assert.match(wiring,/const viewDomain=presence\.currentDomain;/);
  assert.match(wiring,/const sceneFocus=riderScenery\?\?sim\.pose;/);
  assert.match(wiring,/ridgeTrees\?\.destroy\(\)/);
  assert.doesNotMatch(host,/createOriginalFrontForest\(/);
  const chunk = registry.chunks.find((c: any) => c.chunkId === 'front-ridge');
  assert.deepEqual(chunk.assetIds, ['uw.mountain.front-ridge.ridge-proxy.01'], 'only terrain proxy registered');
  assert.match(host, /town-skyline/, 'far skyline is separate');
});
