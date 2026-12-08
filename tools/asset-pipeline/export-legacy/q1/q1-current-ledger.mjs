// Q1 delivery status, kept separate from the frozen AB runtime ledger.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const base = 'assets-source/world-v4/legacy/q1/';
const read = path => readFileSync(resolve(root, path));
const json = path => JSON.parse(read(path));
const q1 = name => json(base + name + '.json');
const digest = path => ({ path, sha256LF: createHash('sha256').update(read(path).toString('utf8').replaceAll('\r\n', '\n')).digest('hex') });

// Chunk association is for reconciliation only. It does not create a placement.
const mapping = {
  createGoalACaveDetailHost: ['underground-mine', 'underground-crystal'],
  createA31PublicSummitRoute: ['main-summit'],
  buildTavernLandmark: ['town-core'],
  mountProductionRidge: ['front-ridge', 'north-ridge', 'main-summit'],
  createGoalBFlightRuntime: ['starport'],
  buildGoalBSkyCityScene: ['starport'],
  mountPeanutDish: ['town-core'],
  mountSummitGlideTargetVisual: ['main-summit'],
  mountR30LiftPresentation: ['underground-mine'],
  mountR30LiftWreck: ['underground-mine'],
  mountR30VaultInterior: ['underground-crystal'],
  mountStarportCooperationStaging: ['starport'],
  mountStarportAssemblySite: ['starport'],
  mountR30MainlineCargoArt: ['underground-mine'],
  mountR30CreatureFragments: ['underground-mine'],
};
const exportsByBuilder = {
  createGoalACaveDetailHost: ['cave-wall-relief-1'],
  mountR30LiftWreck: ['mine-pool-wreck'],
  mountR30VaultInterior: ['vault-blind-closed', 'vault-interior-open'],
  mountStarportCooperationStaging: ['starport-staging'],
  mountStarportAssemblySite: ['starport-rack-empty', 'starport-rack-fitted'],
  mountR30MainlineCargoArt: ['ore', 'cart'],
  mountR30CreatureFragments: ['fragments'],
};
const activityChunks = {
  'cable.front.ride': ['town-core', 'front-ridge'],
  'underground.returnShaft.depart': ['meteor-crater', 'underground-mine'],
  'underground.interlayer.depart': ['underground-mine'],
  'underground.firstShaft.depart': ['meteor-crater', 'underground-mine'],
  'weiyang.elevator.ride': ['starport'], 'weiyang.elevator.call': ['starport'],
  'goalB.flight.launch': ['starport'], 'goalB.flight.ignite': ['starport'],
  'goalB.skyWing.launch': ['main-summit'],
  'world.domainTransfer': [],
  'zodiac.stone.pickup': ['mirror-lake-core'], 'zodiac.stone.deposit': ['mirror-lake-core'],
  'mirror.lake.rotatingDisplay': ['mirror-lake-core'], 'mirror.lake.tigerStoneFootpoint': ['mirror-lake-core'],
  'tavern.interiorVisibility': ['town-core'],
};
const providers = {
  'main-summit': ['src/client/world-v4/legacy/q1/q1-summit-source-provider.ts'],
  'underground-mine': ['src/client/world-v4/legacy/q1/q1-crystal-source-provider.ts'],
  'underground-crystal': ['src/client/world-v4/legacy/q1/q1-crystal-source-provider.ts'],
  'mirror-lake-core': ['src/client/world-v4/legacy/q1/mirror-tiger-cue.ts'],
};
const ownRemaining = {
  createA31PublicSummitRoute: 'Original route and local gate rejection/return captured in q1-public-summit-route.json; authority-mounted upper cable geometry now certifies in q1-upper-cable-source.json. D must supply live clock/repair state and certify real players; C must review q1-south-support.patch for excavated ground/deck selection.',
  mountProductionRidge: 'Original default host routes, closed fences and return signs captured in q1-ridge-route-capture.json; C/D must consume continuous terrain and original obstacles, install transport and certify rear/domain connection.',
  createGoalBFlightRuntime: 'Production owner resolved to createGoalBMountedFlightRuntime through mounted Presence factory; D must connect its final Host to the existing owner, never mount this test candidate as a second authority.',
  buildGoalBSkyCityScene: 'Production owner resolved to mountSkyCityHost, shared by original viewer and mounted Presence; D must connect its final Host to the existing island and accepted membership.',
  mountSummitGlideTargetVisual: 'Neutral survey remains null; q1-practice-glide.json provides a controlled original-source touchdown candidate with unchanged 8m safety test. C must certify final mounted body sweep/landing/return and D must register actual practice input and accepted touchdown; sky-wing return cannot substitute.',
};
function states(exported) {
  return { exported: exported ? 'candidate-resource-present' : 'not-delivered', imported: 'not-verified-in-4.0',
    mounted: 'not-verified-in-4.0', traversal: 'not-verified-in-4.0', authority: 'not-verified-in-4.0', realAcceptance: 'not-verified-in-4.0' };
}

export function buildCurrentLedger() {
  const closure = q1('q1-resource-closure'), adapters = q1('q1-builder-adapters');
  const activities = q1('activities/q1-native-activity-ports');
  const finalRoutes = q1('q1-final-routes');
  const legacy = q1('q1-a02-frozen-ledger');
  const geometryFiles = ['q1-builder-geometry', 'q1-underground-geometry', 'q1-cave-vault-tiger'];
  const geometry = Object.assign({}, ...geometryFiles.map(name => q1(name).assets));
  const builders = adapters.builders.map(builder => {
    const selectors = builder.captures.map(key => {
      const capture = adapters.captures[key];
      assert(capture, key);
      return { capture: key, path: capture.path, sha256: capture.sha256 };
    });
    const resources = (exportsByBuilder[builder.symbol] ?? []).map(id => {
      const asset = geometry[id]; assert(asset, id);
      return { id, path: asset.file, sha256: asset.sha256 };
    });
    for (const resource of [...selectors, ...resources]) {
      assert.equal(createHash('sha256').update(read(resource.path)).digest('hex'), resource.sha256, resource.path);
    }
    assert(mapping[builder.symbol]);
    return { symbol: builder.symbol, classification: builder.classification, source: builder.source, callerScope: builder.callerScope,
      associatedChunks: mapping[builder.symbol], existingGLBSelections: selectors, deliveredResources: resources,
      states: states(selectors.length + resources.length > 0),
      sourceSemantics: { support: builder.support, state: builder.state, lod: builder.lod },
      remaining: ownRemaining[builder.symbol] ?? 'C must integrate resource/support data and D must bind accepted host state and original transforms.',
      productionResolution: finalRoutes.builderResolutions.find(row => row.builder === builder.symbol) ?? null,
      remainingOwner: finalRoutes.builderResolutions.some(row => row.builder === builder.symbol) ? 'D-host-integration' : 'C-D-integration' };
  });
  assert.equal(builders.length, 15);
  assert.equal(new Set(builders.map(b => b.symbol)).size, 15);
  const chunks = closure.chunks.map(chunk => {
    const frozen = legacy.chunks.find(c => c.chunkId === chunk.chunkId); assert(frozen);
    return { chunkId: chunk.chunkId, domainId: chunk.domainId, assetIds: chunk.assetIds,
      declaredResourceEvidence: { path: base + 'q1-resource-closure.json', manifest: chunk.manifest },
      states: states(chunk.assetIds.every(id => closure.assets[id].lods.length > 0)),
      frozenHistoricalStates: frozen.states,
      builderSymbols: builders.filter(b => b.associatedChunks.includes(chunk.chunkId)).map(b => b.symbol),
      activityIds: activities.bindings.filter(a => activityChunks[a.semanticId]?.includes(chunk.chunkId)).map(a => a.semanticId),
      candidateProviders: (providers[chunk.chunkId] ?? []).map(digest),
      unresolvedDeclaredCollision: chunk.assetIds.filter(id => closure.assets[id].collision.status === 'unresolved'),
      sourceRevisionDrift: chunk.assetIds.filter(id => !closure.assets[id].sourceRevisionMatches),
    };
  });
  for (const binding of activities.bindings) assert(Object.hasOwn(activityChunks, binding.semanticId), binding.semanticId);
  assert.equal(chunks.length, 12);
  assert.equal(new Set(chunks.map(c => c.domainId)).size, 6);
  return { schemaVersion: 1, candidateOnly: true, mountAllowed: false,
    ownershipRuling: { revision: '316cf5bae', path: 'docs/交流区/现役/4.0-AB收工与CD双线新架构实际迁移执行令.md',
      frozenAB: '9bcb187608c39aadefb229b46c2773fea1990721', resourcePhysicsStreaming: 'C', hostPresenceGameplay: 'D' },
    scope: 'Q1 content delivery reconciliation. Associations do not create placements, admission or runtime registration. Isolated Three source probes do not certify PlayCanvas 4.0 import or traversal.',
    evidence: ['q1-resource-closure', 'q1-builder-adapters', 'q1-ridge-route-capture', 'q1-public-summit-route', 'q1-upper-cable-source', 'q1-final-routes', 'q1-north-ridge-source-closure', ...geometryFiles, 'activities/q1-native-activity-ports'].map(name => digest(base + name + '.json')),
    southSupportPatch: digest('tools/asset-pipeline/export-legacy/q1/q1-south-support.patch'),
    practiceGlide: digest(base + 'q1-practice-glide.json'),
    counts: { domains: 6, chunks: chunks.length, declaredLegacyAssets: Object.keys(closure.assets).length, builders: builders.length,
      activities: activities.bindings.length, additionalVisualResources: Object.keys(geometry).length,
      buildersWithVisualResources: builders.filter(b => b.states.exported === 'candidate-resource-present').length },
    builders, chunks,
    activityAdapter: digest('src/client/world-v4/legacy/q1/activity-adapter.ts'),
    globalActivityIds: ['world.domainTransfer'],
    supplementalVisuals: ['mirror-tiger-cue-instance'].map(id => ({ id, path: geometry[id].file, sha256: geometry[id].sha256 })),
    externalDependencies: ['C consumes its fixed north-ridge source/sidecar pair verified in q1-north-ridge-source-closure.json', 'D supplies the unique production wing native handle to q1-summit-wing-owner.ts',
      'C resource, collision and streaming integration', 'D authoritative state, portal, Node/Presence and host integration', 'C/D six-domain traversal and return acceptance'],
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = resolve(root, base + 'q1-current-ledger.json');
  const result = buildCurrentLedger();
  if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  else assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), result);
  console.log(JSON.stringify(result.counts));
}
