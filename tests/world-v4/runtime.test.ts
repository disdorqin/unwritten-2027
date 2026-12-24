import {clocktowerLanternPosts} from '../../src/client/engine/world/original-clocktower-lanterns';
import clocktowerLanternPin from '../../src/shared/original-clocktower-east-lanterns-pin.json';
/**
 * A-R01/R02/R03 runtime tests against B's REAL 140d6a3a asset export.
 * These are not CLI counters: they assert coordinate conversion, sidecar support,
 * blocked-when-unresolved, atomic mount/rollback, generation cancel and
 * container concurrency dedupe. Browser-only bits are injected as fakes here;
 * the same code paths run in candidate-main with real PlayCanvas entities.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Entity, type Application, type Asset } from 'playcanvas';
import {
  chunkBoundsToFootprint,
  enToRender,
  renderToEn,
  threeBoundsToEn,
  quatToRender,
} from '../../src/shared/world-v4/coordinates';
import {
  isUnresolvedUri,
  parseCollisionSidecar,
  toSupportColliders,
} from '../../src/client/engine/physics/collision-sidecar';
import { createTriangleSurfaceProvider, createWorldTriangleSurfaceProvider, SupportIndex } from '../../src/client/engine/physics/support';
import { createSourceBspCellProvider, createSourceBspModelProvider, parseSourceBspCellMap, parseSourceBspCollision } from '../../src/client/engine/physics/source-bsp';
import { createLegacyTownTerrainSupportFactory,legacyTownTerrainOwnedSources } from '../../src/client/engine/physics/legacy-town-terrain';
import { createNorthRidgeTerrainSupportProvider } from '../../src/client/engine/physics/north-ridge-terrain';
import { createLegacyR30RampSupport } from '../../src/client/engine/physics/legacy-r30-ramp';
import { r30DepthLinks, r30LinkPassage, r30LinkPoint } from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import { createTerrainGrid, worldBounds } from '../../tools/voxel-tavern/town-blockout/terrain';
import { sampleNorthRidge350 } from '../../tools/voxel-tavern/town-blockout/north-ridge-350-terrain';
import { mountNorthRidgeMiddleStation } from '../../tools/voxel-tavern/town-blockout/north-ridge-middle-station';
import { SupportResourceRegistry } from '../../src/client/engine/physics/support-resource-registry';
import { DomainTransitionWorksets } from '../../src/client/engine/world/domain-transition-worksets';
import { requestPreparedPortalTransfer, type DomainPortalBinding } from '../../src/client/engine/world/domain-portal-transfer';
import { DomainLoader, type CompiledAsset, type CompiledRegistry } from '../../src/client/engine/world/domain-loader';
import { AdaptiveStreamingBudget, ChunkStreamPlanner, predictStreamFoot, StreamingResources } from '../../src/client/engine/world/streaming';
import { initialPerfPolicy } from '../../tools/voxel-tavern/town-blockout/engine-perf/residency';
import { ContainerRegistry, LoadCancelledError, loadKeyOf, matchAssetResourceTiming, type LoadedContainer } from '../../src/client/engine/assets/registry';
import { CleanupScope } from '../../src/client/engine/lifecycle';
import { detectPcCapabilities, inventoryFromScene, PcShaderCompilePort } from '../../src/client/engine/rendering/q2/pc-shader-adapter';
import { createWarmupSession, planWarmup, stepWarmup } from '../../src/client/engine/rendering/q2/shader-warmup';

const B_LEGACY = fileURLToPath(new URL('../../assets-source/world-v4/legacy',import.meta.url));
const realTownRegistry = JSON.parse(readFileSync(`${B_LEGACY}/town.registry.json`, 'utf8')) as CompiledRegistry;
const rawLegacyWorldRegistry = JSON.parse(readFileSync(`${B_LEGACY}/legacy-world.registry.json`, 'utf8')) as CompiledRegistry;
const realLegacyWorldRegistry = {
  ...rawLegacyWorldRegistry,
  chunks: rawLegacyWorldRegistry.chunks.map((chunk) => ({
    ...chunk,
    assets: chunk.assets ?? chunk.assetIds?.map((assetId) => rawLegacyWorldRegistry.sharedAssets?.[assetId] as CompiledAsset) ?? [],
  })),
} as CompiledRegistry;

test('Q2 fixed-SHA PlayCanvas compile port requires backend-specific first-hand evidence', () => {
  const gl = { getExtension: (name: string) => name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 7 } : null };
  const caps = detectPcCapabilities({ isWebGL2: true, isWebGPU: false, gl } as never,
    { shaderChunksVersion: '2.24', hasGlslChunks: true, hasWgslChunks: true, renderer: 'NVIDIA GeForce RTX 4060' });
  assert.equal(caps.backend, 'webgl2');
  assert.equal(caps.parallelCompileAvailable, true);
  assert.equal(caps.software, false);
  let complete = false;
  const port = new PcShaderCompilePort({ backend: caps.backend,
    parallelCompileAvailable: caps.parallelCompileAvailable,
    createProbe: () => ({ isComplete: () => complete,
      evidence: () => ({ linkStatus: true, submitted: false, source: 'webgl2-link-status', error: null }) }),
  });
  const inventory = inventoryFromScene([{ materialId: 'real-material:floor', pass: 'forward', alpha: 'opaque',
    lightCount: 1, shadows: false, vertexFeatures: ['uv2'], textureSlots: ['diffuse'] }], caps);
  const plan = planWarmup(inventory, port, { maxAttemptsPerStep: 1 });
  let session = createWarmupSession(plan);
  session = stepWarmup(session, plan, port, { remainingAttempts: 1 });
  assert.equal(session.records[0]?.status, 'pending');
  assert.equal(session.realReady, false, 'dispatch alone is never compile evidence');
  complete = true;
  session = stepWarmup(session, plan, port, { remainingAttempts: 1 });
  assert.equal(session.records[0]?.verdict, 'ready');
  assert.equal(session.realReady, true);

  const noSubmit = new PcShaderCompilePort({ backend: 'webgpu', parallelCompileAvailable: false,
    createProbe: () => ({ isComplete: () => true,
      evidence: () => ({ linkStatus: null, submitted: false, source: 'webgpu-pipeline-submit', error: null }) }),
  });
  const webgpuPlan = planWarmup(inventory, noSubmit);
  let webgpu = stepWarmup(createWarmupSession(webgpuPlan), webgpuPlan, noSubmit, { remainingAttempts: 1 });
  webgpu = stepWarmup(webgpu, webgpuPlan, noSubmit, { remainingAttempts: 1 });
  assert.equal(webgpu.records[0]?.verdict, 'unverifiable', 'WebGPU without a real submit never flips ready');
  assert.equal(webgpu.realReady, false);
});

test('A13 source BSP convex cell provides exact transformed floor and body clip through the shared SupportIndex', () => {
  const collision = parseSourceBspCollision({
    kind: 'source-bsp-convex-halfspaces', space: 'ENH source datum, metre; inside dot(n,p)<=d',
    planes: [[0.5, 0, 1, 0.25], [0, 0, -1, 1], [1, 0, 0, 1], [-1, 0, 0, 0],
      [0, 1, 0, 1], [0, -1, 0, 0]],
    models: [{ model: 0, brushes: [{ brush: 42, contents: 1, planes: [0, 1, 2, 3, 4, 5] }] }],
  });
  const cells = parseSourceBspCellMap({ frame: 'source ENH metres', cellSizeENH: [2, 2, 2],
    cells: [{ cell: [0, 0, -1], brushIds: [42] }] });
  const surface = createSourceBspCellProvider({ id: 'source-bsp:test-cell', domainId: 'ship', collision, cells,
    cell: [0, 0, -1], assembly: { translationENH: [10, 20, 5], yawRadians: Math.PI / 2 } });
  const index = new SupportIndex();
  const release = index.registerSurface(surface);
  assert.deepEqual(index.diagnostics, { colliders: 0, walkableColliders: 0, blockers: 0, analyticSurfaces: 1, traversalGates: 0 });
  const floor = index.query({ east: 9.5, north: 20.5, heightH: 5.2, maxDrop: 0.5, domainId: 'ship' });
  assert.equal(floor?.surfaceId, 'source-bsp:test-cell');
  assert.ok(Math.abs(floor!.topH - 5) < 1e-6);
  assert.ok(Math.abs(floor!.normal[2] - 1 / Math.sqrt(1.25)) < 1e-6);
  assert.ok(Math.abs(floor!.normal[1] - 0.5 / Math.sqrt(1.25)) < 1e-6,
    'the exact sloped face normal rotates with the outer ENH placement');
  assert.equal(index.bodyBlocked({ east: 9.5, north: 20.5, radius: 0.27, standH: 4, bodyHeight: 1.8, domainId: 'ship' }), true,
    'the exact clip brush blocks a capsule overlapping its convex volume');
  assert.equal(index.bodyBlocked({ east: 9.5, north: 21.5, radius: 0.27, standH: 4, bodyHeight: 1.8, domainId: 'ship' }), false,
    'the transformed outside point stays clear; no expanded AABB is substituted');
  release();
  assert.equal(index.diagnostics.analyticSurfaces, 0, 'releasing an S-only provider is observable');
  assert.equal(index.query({ east: 9.5, north: 20.5, heightH: 5.2, maxDrop: 0.5, domainId: 'ship' }), null);
  assert.equal(index.bodyBlockingSurfaces({ east: 9.5, north: 20.5, radius: 0.27, standH: 4, domainId: 'ship' }).length, 0);
  assert.throws(() => parseSourceBspCollision({ ...collision, space: 'THREE source data' }), /frame/);
  assert.throws(() => createSourceBspCellProvider({ id: 'broken', domainId: 'ship', collision,
    cells: parseSourceBspCellMap({ frame: 'source ENH metres', cellSizeENH: [2, 2, 2], cells: [{ cell: [0, 0, -1], brushIds: [99] }] }),
    cell: [0, 0, -1], assembly: { translationENH: [0, 0, 0], yawRadians: 0 } }), /missing world brush/);
});

test('A13 source BSP cell can be S-only leased and released without a visual asset', () => {
  const collision = { kind: 'source-bsp-convex-halfspaces', space: 'ENH source datum, metre; inside dot(n,p)<=d',
    planes: [[0, 0, 1, 0], [0, 0, -1, 1], [1, 0, 0, 1], [-1, 0, 0, 0], [0, 1, 0, 1], [0, -1, 0, 0]],
    models: [{ model: 0, brushes: [{ brush: 42, contents: 1, planes: [0, 1, 2, 3, 4, 5] }] }] };
  const cells = { frame: 'source ENH metres', cellSizeENH: [2, 2, 2], cells: [{ cell: [0, 0, -1], brushIds: [42] }] };
  const support = new SupportIndex();
  const registry = new SupportResourceRegistry(support, async () => { throw new Error('visual/fetch path must not be used'); });
  const lease = registry.acquireSourceBspCell({ assetId: 'ship-clip', revision: 'r1', uri: '/models/ship-clip.glb',
    domainId: 'ship', chunkId: 'ship-room', instanceId: 'ship-place-1', cell: [0, 0, -1],
    assembly: { translationENH: [10, 20, 5], yawRadians: 0 } }, { collision, cells });
  assert.equal(registry.activeLeaseCount, 1);
  assert.equal(lease.colliderIds.length, 0);
  assert.equal(support.query({ east: 10.5, north: 20.5, heightH: 5.2, maxDrop: 0.5, domainId: 'ship' })?.surfaceId, lease.surfaceIds[0]);
  assert.equal(registry.releaseDomain('ship'), 1);
  assert.equal(registry.activeLeaseCount, 0);
  assert.equal(support.query({ east: 10.5, north: 20.5, heightH: 5.2, maxDrop: 0.5, domainId: 'ship' }), null);
  assert.equal(lease.release(), false, 'domain release makes stale cell leases inert');
});

test('A14 moving BSP model updates exact closed/open clip and allow-listed moving support atomically', () => {
  const collision = parseSourceBspCollision({ kind: 'source-bsp-convex-halfspaces',
    space: 'ENH source datum, metre; inside dot(n,p)<=d', planes: [[0, 0, 1, 2], [0, 0, -1, 0],
      [1, 0, 0, 2], [-1, 0, 0, -1], [0, 1, 0, 1], [0, -1, 0, 0]],
    models: [{ model: 1, brushes: [{ brush: 77, contents: 1, planes: [0, 1, 2, 3, 4, 5] }] }] });
  const index = new SupportIndex();
  const resources = new SupportResourceRegistry(index, async () => { throw new Error('visual/fetch path must not be used'); });
  const moving = resources.acquireSourceBspModel({ assetId: 'ship-door', revision: 'r1', uri: '/models/ship-door.glb',
    domainId: 'ship', chunkId: 'ship-room', instanceId: 'door-place-1', modelId: 1, brushIds: [77], supportBrushIds: [77],
    assembly: { translationENH: [10, 20, 5], yawRadians: 0 }, closedOffsetENH: [0, 0, 0], openOffsetENH: [3, 0, 0] }, { collision });
  assert.equal(index.bodyBlocked({ east: 11.5, north: 20.5, radius: 0.27, standH: 5, domainId: 'ship' }), true);
  assert.equal(index.query({ east: 11.5, north: 20.5, heightH: 7.2, maxDrop: 0.5, domainId: 'ship' })?.topH, 7);
  assert.throws(() => moving.setMotionOffsetFromAuthority([3.1, 0, 0]), /outside authored/);
  assert.equal(index.bodyBlocked({ east: 11.5, north: 20.5, radius: 0.27, standH: 5, domainId: 'ship' }), true,
    'invalid state leaves the prior closed collision atomically intact');
  moving.setMotionOffsetFromAuthority([1.5, 0, 0]);
  assert.equal(index.query({ east: 11.5, north: 20.5, heightH: 7.2, maxDrop: 0.5, domainId: 'ship' }), null);
  assert.equal(index.query({ east: 13, north: 20.5, heightH: 7.2, maxDrop: 0.5, domainId: 'ship' })?.topH, 7,
    'support follows the authoritative mid-travel offset without reusing stale closed geometry');
  moving.setMotionOffsetFromAuthority([3, 0, 0]);
  assert.equal(index.bodyBlocked({ east: 11.5, north: 20.5, radius: 0.27, standH: 5, domainId: 'ship' }), false);
  assert.equal(index.bodyBlocked({ east: 14.5, north: 20.5, radius: 0.27, standH: 5, domainId: 'ship' }), true);
  assert.equal(resources.releaseDomain('ship'), 1);
  assert.equal(index.bodyBlocked({ east: 14.5, north: 20.5, radius: 0.27, standH: 5, domainId: 'ship' }), false);
  assert.throws(() => moving.setMotionOffsetFromAuthority([1.5, 0, 0]), /released/);
});

test('A14 failed shared BSP placement validation does not consume another lease reference', () => {
  const collision = { kind: 'source-bsp-convex-halfspaces', space: 'ENH source datum, metre; inside dot(n,p)<=d',
    planes: [[0, 0, 1, 1], [0, 0, -1, 0], [1, 0, 0, 1], [-1, 0, 0, 0], [0, 1, 0, 1], [0, -1, 0, 0]],
    models: [{ model: 1, brushes: [{ brush: 77, contents: 1, planes: [0, 1, 2, 3, 4, 5] }] }] };
  const index = new SupportIndex();
  const resources = new SupportResourceRegistry(index, async () => { throw new Error('S-only provider must not fetch visuals'); }, 0);
  const spec = { assetId: 'shared-moving', revision: 'r1', uri: '/models/shared.glb', domainId: 'ship', chunkId: 'ship-room',
    instanceId: 'door-a', modelId: 1, brushIds: [77], assembly: { translationENH: [0, 0, 0] as [number, number, number], yawRadians: 0 },
    closedOffsetENH: [0, 0, 0] as [number, number, number], openOffsetENH: [1, 0, 0] as [number, number, number] };
  const lease = resources.acquireSourceBspModel(spec, { collision });
  assert.throws(() => resources.acquireSourceBspModel({ ...spec, instanceId: 'bad-door', modelId: 999 }, { collision }), /model 999 missing/);
  const cache = (resources as unknown as { bspSources: Map<string, { refs: number }> }).bspSources;
  assert.equal([...cache.values()][0]?.refs, 1, 'failed consumer must not decrement the live placement reference');
  assert.equal(resources.releaseDomain('ship'), 1);
  assert.equal(cache.size, 0, 'last domain release trims the idle shared source');
  assert.equal(lease.release(), false);
});

test('A14 BSP motion path accepts only authored piecewise-linear translation and covers intermediate poses', () => {
  const collision = parseSourceBspCollision({ kind: 'source-bsp-convex-halfspaces',
    space: 'ENH source datum, metre; inside dot(n,p)<=d', planes: [[0, 0, 1, 1], [0, 0, -1, 0],
      [1, 0, 0, 1], [-1, 0, 0, 0], [0, 1, 0, 1], [0, -1, 0, 0]],
    models: [{ model: 1, brushes: [{ brush: 77, contents: 1, planes: [0, 1, 2, 3, 4, 5] }] }] });
  const moving = createSourceBspModelProvider({ id: 'lift-path', domainId: 'ship', collision, modelId: 1, brushIds: [77],
    supportBrushIds: [77], assembly: { translationENH: [0, 0, 0], yawRadians: 0 }, closedOffsetENH: [0, 0, 0],
    openOffsetENH: [1, 0, 2], motionPathENH: [[0, 0, 0], [1, 0, 0], [1, 0, 2]] });
  assert.throws(() => createSourceBspModelProvider({ id: 'bad-lift-path', domainId: 'ship', collision, modelId: 1,
    brushIds: [77], assembly: { translationENH: [0, 0, 0], yawRadians: 0 }, closedOffsetENH: [0, 0, 0],
    openOffsetENH: [1, 0, 2], motionPathENH: [[0, 0, 0], [0.5, 0, 1]] }), /match the authored closed\/open/);
  moving.setMotionOffsetFromAuthority([1, 0, 1]);
  assert.equal(moving.provider.sample(1.5, 0.5)?.heightH, 2, 'support follows a point in the second authored path segment');
  assert.equal(moving.provider.blocksBody?.({ east: 1.5, north: 0.5, standH: 1, radius: 0.2, bodyHeight: 1.7 }), true,
    'the broadphase bounds contain the intermediate translated blocker');
  assert.throws(() => moving.setMotionOffsetFromAuthority([0.5, 0, 1]), /outside authored/);
  assert.equal(moving.provider.sample(1.5, 0.5)?.heightH, 2, 'invalid off-path state preserves prior support and clip');
});

test('A22 speculative target workset prewarms explicit portal scope and rejection cancels without changing authority', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.prepareTarget('town', { targetDomain: 'sky', targetFoot: { east: 12, north: 34, height: Number.NaN } }), false,
    'a malformed optional 3D coordinate cannot enter the predictive workset');
  assert.equal(worksets.prepareTarget('town', { targetDomain: 'sky',
    targetFoot: { east: 12, north: 34, height: 15, frameId: 'sky-frame', roomId: 'east-wing', layerId: 'upper' } }), true);
  assert.deepEqual([...worksets.activeDomains('town')].sort(), ['sky', 'town']);
  assert.deepEqual(worksets.domainFeet('town', { east: 1, north: 2 }).get('sky'),
    { east: 12, north: 34, height: 15, frameId: 'sky-frame', roomId: 'east-wing', layerId: 'upper' });
  const exposed = worksets.preparedTarget!; exposed.targetFoot.east = -999;
  assert.deepEqual(worksets.preparedTarget?.targetFoot,
    { east: 12, north: 34, height: 15, frameId: 'sky-frame', roomId: 'east-wing', layerId: 'upper' },
    'readers cannot mutate the staged portal anchor or drop its 3D scope');
  assert.equal(worksets.cancelPreparedTarget('underground'), false);
  assert.equal(worksets.cancelPreparedTarget('sky'), true);
  assert.deepEqual([...worksets.activeDomains('town')], ['town']);
  assert.equal(worksets.pending, undefined, 'preflight does not create an accepted transition');
});

test('A22 accepted transfer replaces speculative foot with server landing and retains source until certified target S', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.prepareTarget('town', { targetDomain: 'sky', targetFoot: { east: 12, north: 34 } }), true);
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 5, north: 6, height: 7,
    frameId: 'town-frame', roomId: 'plaza', layerId: 'ground' }, targetDomain: 'sky' }), true);
  assert.equal(worksets.preparedTarget, undefined);
  assert.deepEqual(worksets.domainFeet('sky', { east: 90, north: 91 }).get('town'),
    { east: 5, north: 6, height: 7, frameId: 'town-frame', roomId: 'plaza', layerId: 'ground' });
  assert.deepEqual(worksets.domainFeet('sky', { east: 90, north: 91 }).get('sky'), { east: 90, north: 91 });
  assert.equal(worksets.completeWhenTargetReady('sky', false), undefined);
  assert.deepEqual([...worksets.activeDomains('sky')].sort(), ['sky', 'town']);
  assert.equal(worksets.completeWhenTargetReady('sky', true)?.sourceDomain, 'town');
  assert.deepEqual([...worksets.activeDomains('sky')], ['sky']);
});

test('A22 accepted target keeps server landing scope while streaming coordinates follow the visitor', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 5, north: 6, height: 7 }, targetDomain: 'sky',
    targetFoot: { east: 100, north: 200, height: 30, frameId: 'sky-frame', roomId: 'arrival', layerId: 'upper' } }), true);
  const exposed = worksets.pending!;
  exposed.targetFoot!.roomId = 'mutated';
  assert.equal(worksets.pending?.targetFoot?.roomId, 'arrival', 'pending snapshots do not expose mutable scope');
  assert.deepEqual(worksets.domainFeet('sky', { east: 101, north: 203, height: 31 }).get('sky'),
    { east: 101, north: 203, height: 31, frameId: 'sky-frame', roomId: 'arrival', layerId: 'upper' },
    'server landing selects the target partition, but the target workset follows current movement');
});

test('A22 duplicate or invalid accepted events cannot partially commit a domain transition', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 5, north: 6, height: 7 }, targetDomain: 'sky' }), true);
  const before = worksets.pending;
  assert.equal(worksets.accept({ sourceDomain: 'sky', sourceFoot: { east: 90, north: 91 }, targetDomain: 'underground' }), false,
    'a second accepted event cannot replace the currently prepared transaction');
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: Number.NaN, north: 6 }, targetDomain: 'underground' }), false,
    'non-finite server coordinates cannot create a transaction');
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 5, north: 6, height: Number.POSITIVE_INFINITY }, targetDomain: 'underground' }), false,
    'non-finite 3D source height cannot pin a corrupt source workset');
  assert.deepEqual(worksets.pending, before);
  assert.deepEqual([...worksets.activeDomains('sky')].sort(), ['sky', 'town']);
  assert.deepEqual([...worksets.activeDomains('underground')], ['underground']);
});

test('A23 portal request prewarms only at a ready authored source and preserves server commit ownership', async () => {
  const worksets = new DomainTransitionWorksets();
  const portal: DomainPortalBinding = { portalId: 'town-to-sky', fromDomain: 'town', toDomain: 'sky', radius: 1.5,
    sourceAnchor: { east: 10, north: 20, height: 3, frameId: 'town-frame', roomId: 'plaza', layerId: 'ground' },
    targetFoot: { east: 200, north: 300, height: 40, frameId: 'sky-frame', roomId: 'entry', layerId: 'upper' } };
  let requested = '';
  const notAtPortal = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: { east: 50, north: 50, height: 3 }, sourceReady: true, portal,
    request: async domain => { requested = domain; return { kind: 'rejected', requestId: 'r1', reason: 'too-far' }; } });
  assert.equal(notAtPortal.kind, 'rejected');
  assert.equal(requested, '', 'a remote target is rejected before any server transfer request');
  assert.equal(worksets.preparedTarget, undefined);

  const unready = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: false, portal,
    request: async domain => { requested = domain; return { kind: 'rejected', requestId: 'r2', reason: 'unused' }; } });
  assert.equal(unready.kind, 'rejected');
  assert.equal(requested, '', 'missing certified source support cannot initiate transfer');

  const wrongRoom = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: { ...portal.sourceAnchor, roomId: 'adjacent-room' }, sourceReady: true, portal,
    request: async domain => { requested = domain; return { kind: 'rejected', requestId: 'wrong-room', reason: 'unused' }; } });
  assert.equal(wrongRoom.kind, 'rejected');
  assert.equal(wrongRoom.kind === 'rejected' && wrongRoom.reason, 'portal-source-scope-mismatch');
  assert.equal(requested, '', 'a same-coordinate portal in another room never reaches authority');
  assert.equal(worksets.preparedTarget, undefined);

  const missingScope = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: { east: portal.sourceAnchor.east, north: portal.sourceAnchor.north, height: portal.sourceAnchor.height },
    sourceReady: true, portal,
    request: async domain => { requested = domain; return { kind: 'rejected', requestId: 'missing-scope', reason: 'unused' }; } });
  assert.equal(missingScope.kind === 'rejected' && missingScope.reason, 'portal-source-scope-mismatch');
  assert.equal(requested, '', 'missing canonical scope cannot be treated as a wildcard');

  const rejected = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    request: async domain => { requested = domain; return { kind: 'rejected', requestId: 'r3', reason: 'locked' }; } });
  assert.equal(requested, 'sky');
  assert.equal(rejected.kind, 'rejected');
  assert.equal(worksets.preparedTarget, undefined, 'server rejection releases only speculative target residency');
  assert.equal(worksets.pending, undefined, 'a rejected request never creates an accepted transition');

  const accepted = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    request: async domain => ({ kind: 'accepted', requestId: 'r4', domain, revision: 7,
      landing: { east: 201, north: 301, height: 41, yaw: 0 } }) });
  assert.equal(accepted.kind, 'accepted');
  const preparedAfterAcceptance = () => worksets.preparedTarget;
  assert.deepEqual(preparedAfterAcceptance()?.targetFoot, portal.targetFoot,
    'preflight predicts authored anchor but does not commit a server landing');
  assert.equal(worksets.pending, undefined);
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: portal.sourceAnchor, targetDomain: 'sky' }), true,
    'only the normal server-accepted callback creates the transition transaction');
  assert.equal(worksets.preparedTarget, undefined);
  assert.deepEqual(worksets.domainFeet('sky', accepted.kind === 'accepted' ? accepted.landing : portal.targetFoot).get('town'),
    portal.sourceAnchor, 'accepted transition retains the source workset until target support commits');
  assert.equal(worksets.completeWhenTargetReady('sky', false), undefined);
  assert.ok(worksets.pending, 'target support miss does not retire source residency');
  assert.equal(worksets.completeWhenTargetReady('sky', true)?.sourceDomain, 'town');
});

test('A22 target V/S preparation completes before server authority commits a portal transfer', async () => {
  const portal: DomainPortalBinding = { portalId: 'town-to-sky-ready', fromDomain: 'town', toDomain: 'sky', radius: 2,
    sourceAnchor: { east: 10, north: 20, height: 3 }, targetFoot: { east: 200, north: 300, height: 40 } };
  const worksets = new DomainTransitionWorksets();
  const order: string[] = [];
  let released = 0;
  const noSupport = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => { order.push('target-prepared'); return false; },
    releasePreparedTarget: () => { released++; },
    request: async () => { order.push('server-request'); return { kind: 'rejected', requestId: 'unused', reason: 'unused' }; },
  });
  assert.equal(noSupport.kind, 'rejected');
  assert.equal(noSupport.kind === 'rejected' && noSupport.reason, 'target-not-ready');
  assert.deepEqual(order, ['target-prepared'], 'missing target S never asks the server to commit');
  assert.equal(worksets.preparedTarget, undefined, 'failed target preparation releases only its speculative residency');
  assert.equal(released, 1, 'failed preparation synchronously releases resources staged by this attempt');

  const changedSource = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => { order.push('target-ready'); return true; },
    validateSource: () => false,
    releasePreparedTarget: () => { released++; },
    request: async () => { order.push('server-request'); return { kind: 'rejected', requestId: 'unused', reason: 'unused' }; },
  });
  assert.equal(changedSource.kind, 'rejected');
  assert.equal(changedSource.kind === 'rejected' && changedSource.reason, 'source-changed-during-prepare');
  assert.deepEqual(order, ['target-prepared', 'target-ready'], 'source drift is caught before server commit');
  assert.equal(worksets.preparedTarget, undefined);
  assert.equal(released, 2, 'source drift releases its speculative resources');

  const serverDenied = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => true,
    releasePreparedTarget: () => { released++; },
    request: async () => ({ kind: 'rejected', requestId: 'r-denied', reason: 'permission-denied' }),
  });
  assert.equal(serverDenied.kind, 'rejected');
  assert.equal(serverDenied.kind === 'rejected' && serverDenied.reason, 'permission-denied');
  assert.equal(released, 3, 'server denial immediately releases only this attempt’s speculative target');

  const sourceReadFailed = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => true,
    validateSource: () => { throw new Error('source scope disappeared'); },
    releasePreparedTarget: () => { released++; },
    request: async () => { throw new Error('must not reach authority'); },
  });
  assert.equal(sourceReadFailed.kind, 'rejected');
  assert.equal(sourceReadFailed.kind === 'rejected' && sourceReadFailed.reason, 'source-validation-failed');
  assert.equal(released, 4, 'source revalidation exceptions also roll back speculative target resources');

  const accepted = await requestPreparedPortalTransfer({ worksets, currentDomain: 'town',
    currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => { order.push('target-ready'); return true; },
    validateSource: () => true,
    releasePreparedTarget: () => { released++; },
    request: async domain => { order.push('server-commit'); return { kind: 'accepted', requestId: 'r1', domain,
      revision: 4, landing: { east: 201, north: 301, height: 41, yaw: 0 } }; },
  });
  assert.equal(accepted.kind, 'accepted');
  assert.deepEqual(order, ['target-prepared', 'target-ready', 'target-ready', 'server-commit']);
  assert.equal(worksets.pending, undefined, 'preparation itself never mutates authority state');
  assert.equal(released, 4, 'accepted authority keeps prepared resources resident for landing');
});

test('A32 predicted streaming foot uses actual elapsed time and fails closed on invalid intervals', () => {
  assert.deepEqual(predictStreamFoot({ east: 12, north: 6 }, { east: 0, north: 0 }, 1.2, 1.5),
    { east: 27, north: 13.5 });
  assert.deepEqual(predictStreamFoot({ east: 12, north: 6 }, { east: 0, north: 0 }, 0),
    { east: 12, north: 6 });
  assert.deepEqual(predictStreamFoot({ east: 12, north: 6 }, { east: 0, north: 0 }, 1, -1),
    { east: 12, north: 6 });
  assert.deepEqual(predictStreamFoot({ east: 12, north: 6, height: 20, frameId: 'tower' },
    { east: 0, north: 0, height: 8, frameId: 'tower' }, 1, 1.5),
  { east: 30, north: 15, height: 38, frameId: 'tower' });
});

test('A39 adaptive budget reduces on sustained slow frames, recovers with hysteresis, and ignores inactive samples', () => {
  const adaptive = new AdaptiveStreamingBudget({ ms: 2, bytes: 512 * 1024 }, 16.67);
  for (let i = 0; i < 29; i++) adaptive.observe(25);
  assert.deepEqual(adaptive.budget, { ms: 2, bytes: 512 * 1024 }, 'one incomplete window cannot thrash budget');
  const reduced = adaptive.observe(25);
  assert.deepEqual(reduced, { ms: 1.6, bytes: Math.round(512 * 1024 * 0.8) });
  const paused = adaptive.observe(2, false);
  assert.deepEqual(paused, reduced, 'hidden/inactive frames do not count toward recovery');
  let recovered = reduced;
  for (let i = 0; i < 120; i++) recovered = adaptive.observe(8);
  assert.ok(recovered.ms > reduced.ms && recovered.bytes > reduced.bytes, 'sustained headroom restores budget gradually');
  assert.ok(recovered.ms <= 2 && recovered.bytes <= 512 * 1024, 'recovery never exceeds the authored baseline');
});

test('A39 visibility suspension discards a partial adaptation window without resetting the active budget', () => {
  const adaptive = new AdaptiveStreamingBudget({ ms: 2, bytes: 512 * 1024 }, 16.67);
  for (let i = 0; i < 29; i++) adaptive.observe(25);
  const beforeSuspend = adaptive.budget;
  adaptive.resetWindow();
  assert.deepEqual(adaptive.budget, beforeSuspend, 'suspension preserves the tuned budget');
  adaptive.observe(2);
  assert.deepEqual(adaptive.budget, beforeSuspend, 'a resumed sample cannot complete the stale pre-suspend window');
  for (let i = 0; i < 28; i++) adaptive.observe(25);
  assert.deepEqual(adaptive.budget, beforeSuspend, 'the post-resume window must independently reach its threshold');
  assert.deepEqual(adaptive.observe(25), { ms: 1.6, bytes: Math.round(512 * 1024 * 0.8) });
});

test('A39 hidden-page queue pause retains pending jobs and resumes within the next frame budget', async () => {
  const streaming = new StreamingResources<unknown>({ cacheBytes: 1024, frameBudget: { ms: 2, bytes: 64 }, clock: { now: () => 0 } });
  let executed = 0;
  const pending = streaming.scheduleFrameTask({ id: 'visibility-paused', priority: 1, bytes: 8, estimatedMs: 0.1, run: () => ++executed });
  streaming.setPaused(true);
  const paused = streaming.drainFrame();
  assert.equal(executed, 0);
  assert.equal(paused.pending, 1);
  streaming.setPaused(false);
  streaming.drainFrame();
  assert.equal(await pending, 1);
  assert.equal(executed, 1);
  streaming.clear();
});

test('A46 diagnostic reset clears frame history while preserving queued work and resource leases', async () => {
  const streaming = new StreamingResources<unknown>({ cacheBytes: 1024, frameBudget: { ms: 2, bytes: 64 }, clock: { now: () => 0 } });
  const key = 'pinned-resource';
  assert.equal(streaming.put(key, { value: {}, bytes: 16, dispose: () => undefined }), true);
  const lease = streaming.acquire(key);
  assert.ok(lease);
  const sampled = streaming.scheduleFrameTask({ id: 'sampled', priority: 1, bytes: 1, estimatedMs: 0, run: () => undefined });
  streaming.drainFrame();
  await sampled;
  assert.equal(streaming.frameBudgetSummary.samples, 1);
  const queued = streaming.scheduleFrameTask({ id: 'retained', priority: 1, bytes: 1, estimatedMs: 0, run: () => undefined });
  const settled = queued.catch(() => undefined);
  streaming.resetDiagnostics();
  assert.deepEqual(streaming.frameBudgetSummary, { samples: 0, completed: 0, failed: 0, p95DrainMs: 0, p95OvershootMs: 0 });
  assert.equal(streaming.pending, 1, 'reset is observational and does not cancel scheduled work');
  assert.equal(streaming.cache.bytes, 16);
  assert.equal(lease.bytes, 16, 'existing resource lease remains valid across diagnostic reset');
  lease.release();
  streaming.clear();
  await settled;
});

test('A31 residency observations do not mutate hysteresis until one merged plan is committed', () => {
  const planner = new ChunkStreamPlanner({ ...initialPerfPolicy, near: 128, middle: 384, far: 1536, hysteresis: 32 });
  planner.register({ owner: 'domain-a', id: 'stacked', revision: 'r1', west: 0, east: 64, south: 0, north: 64,
    bottomH: 0, topH: 8, staticGeometry: true, coverageRequired: true });
  assert.equal(planner.observe({ east: 32, north: 32, height: 4 })[0]?.tier, 'near');
  // If the observation above committed implicitly, the 150m sample would be
  // held in near by hysteresis. Since it is only observed, it starts unloaded
  // and must choose middle.
  assert.equal(planner.observe({ east: 214, north: 32, height: 4 })[0]?.tier, 'middle');
  planner.commit('domain-a', { chunkId: 'stacked', tier: 'middle' });
  assert.equal(planner.observe({ east: 214, north: 32, height: 4 })[0]?.tier, 'middle');
});
test('scoped single-mount planning preserves exact tiers and avoids whole-domain work',()=>{
  const planner=new ChunkStreamPlanner();
  for(let i=0;i<1000;i++)planner.register({owner:'mountain',id:`chunk-${i}`,revision:'r1',west:i*64,east:i*64+64,south:0,north:64,staticGeometry:true,coverageRequired:i%5===0});
  planner.register({owner:'sky',id:'chunk-0',revision:'r1',west:0,east:64,south:0,north:64,staticGeometry:true,coverageRequired:false,roomId:'sky-room'});
  const owners=new Set(['mountain']);
  const feet=[{east:10,north:20},{east:170,north:20},{east:4000,north:20}];
  for(const foot of feet){const full=planner.observe(foot,owners);for(const p of full)assert.deepEqual(planner.observeChunk('mountain',p.chunkId,foot),p);}
  planner.commit('mountain',{chunkId:'chunk-0',tier:'near'});
  for(const foot of feet)assert.deepEqual(planner.observeChunk('mountain','chunk-0',foot),planner.observe(foot,owners)[0]);
  assert.equal(planner.observeChunk('sky','chunk-0',feet[0])?.tier,'unloaded');
  const n=1000,foot=feet[1];let checksum=0;
  const before=performance.now();for(let i=0;i<n;i++)checksum+=planner.observe(foot,owners)[0]!.distance;
  const baselineMs=performance.now()-before;
  const after=performance.now();for(let i=0;i<n;i++)checksum-=planner.observeChunk('mountain','chunk-0',foot)!.distance;
  const optimizedMs=performance.now()-after;assert.equal(checksum,0);
  console.log('C_STREAM_PENDING_PLAN '+JSON.stringify({fixtureChunks:1000,iterations:n,baselineMs,optimizedMs,speedup:baselineMs/optimizedMs}));
  assert.equal(planner.remove('mountain','chunk-0'),true);assert.equal(planner.observeChunk('mountain','chunk-0',foot),undefined);
  assert.equal(planner.remove('sky','chunk-0'),true);assert.deepEqual([...planner.owners()],['mountain']);
});
const pinewoodSidecar = JSON.parse(readFileSync(`${B_LEGACY}/collision/uw.town.town-core.town-fill-pinewood.01.collision.json`, 'utf8'));

test('A03 engine cleanup scope releases owned resources in reverse order once and survives disposer faults', () => {
  const scope = new CleanupScope();
  const order: string[] = [];
  scope.add(() => order.push('application-resource'));
  const remove = scope.add(() => order.push('detached-resource'));
  remove();
  scope.add(() => { order.push('faulty-resource'); throw new Error('expected teardown fault'); });
  scope.add(() => order.push('input-resource'));
  assert.equal(scope.dispose().length, 1);
  assert.deepEqual(order, ['input-resource', 'faulty-resource', 'application-resource']);
  assert.deepEqual(scope.dispose(), [], 'second dispose is idempotent');
  scope.add(() => order.push('late-resource'));
  assert.deepEqual(order, ['input-resource', 'faulty-resource', 'application-resource', 'late-resource'],
    'late registrations are released immediately after scope closure');
});

test('A33 ContainerRegistry.clear force-releases its own active leases, instances, and assets', async () => {
  let removed = 0;
  let unloaded = 0;
  let destroyed = 0;
  let asset:Asset|undefined;
  const app = { assets: { add:(a:Asset)=>{asset=a},load:()=>{},remove: () => { removed++; } } } as unknown as Application;
  const registry = new ContainerRegistry(app);
  const key = { assetId: 'owned', revision: 'r1', level: 0, uri: '/models/owned.glb' };
  const entity = new Entity('owned:visual');
  entity.destroy = () => { destroyed++; };
  const pending=registry.load(key);
  Object.defineProperty(asset!, 'resource', {value:{instantiateRenderEntity:()=>entity},configurable:true});
  asset!.unload=()=>{unloaded++};asset!.fire('load');
  const entry=await pending;

test('A35 Resource Timing records only the exact primary asset request and preserves opaque byte sizes', () => {
  const entries = [
    { name: 'http://localhost/models/a.glb', startTime: 11, duration: 18, transferSize: 140, encodedBodySize: 100, decodedBodySize: 120 },
    { name: 'http://localhost/models/a.bin', startTime: 12, duration: 55, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 },
  ] as PerformanceResourceTiming[];
  assert.deepEqual(matchAssetResourceTiming('/models/a.glb', 10, 40, entries),
    { durationMs: 18, transferBytes: 140, encodedBodyBytes: 100, decodedBodyBytes: 120 });
  assert.deepEqual(matchAssetResourceTiming('/models/a.bin', 10, 40, entries),
    { durationMs: 55, transferBytes: null, encodedBodyBytes: null, decodedBodyBytes: null });
  assert.equal(matchAssetResourceTiming('/models/a.glb', 50, 70, entries), undefined,
    'stale unrelated Resource Timing entries cannot be attributed to a later load');
});
  assert.equal(registry.acquire(key),true);
  assert.equal(entry.instantiate('owned:visual'),entity);
  assert.equal(registry.residencyDiagnostics.liveInstances,1);
  registry.clear();
  assert.deepEqual(registry.residencyDiagnostics,{loadedContainers:0,pendingLoads:0,leasedContainers:0,leaseReferences:0,liveInstances:0,encodedResourceBytes:0,unknownSizeContainers:0});
  assert.throws(()=>entry.instantiate('retired'),LoadCancelledError);
  assert.equal(removed, 1, 'owned Asset is removed from PlayCanvas registry');
  assert.equal(unloaded, 1, 'owned GPU/container resource is unloaded');
  assert.equal(destroyed, 1, 'live placement entity is destroyed even while its old lease was held');
  assert.equal(registry.loadedCount, 0);
});

test('A34 ContainerRegistry evicts idle containers by encoded-byte LRU without evicting pinned entries', async () => {
  const removed: unknown[] = [];
  const identities=new Map<number,string>();let asset:Asset|undefined;
  const app = { assets: { add:(a:Asset)=>{asset=a},load:()=>{},remove: (a: Asset) => { removed.push(identities.get(a.id)); } } } as unknown as Application;
  const registry = new ContainerRegistry(app, 12, 5);
  const add = async (assetId: string, byteLength: number) => {
    const key = { assetId, revision: 'r1', level: 0, uri: `/${assetId}.glb`, byteLength };
    const pending=registry.load(key);
    identities.set(asset!.id,loadKeyOf(key));
    Object.defineProperty(asset!,'resource',{value:{instantiateRenderEntity:()=>new Entity(assetId)},configurable:true});
    asset!.unload=()=>{};asset!.fire('load');await pending;
    assert.equal(registry.acquire(key),true);return key;
  };
  const pinned = await add('pinned', 8);
  const old = await add('old-idle', 7);
  const recent = await add('recent-idle', 6);
  assert.equal(registry.loadedResourceBytes, 21);
  assert.equal(registry.unknownResourceSizeCount, 0);
  assert.deepEqual(registry.residencyDiagnostics, { loadedContainers: 3, pendingLoads: 0,
    leasedContainers: 3, leaseReferences: 3, liveInstances: 0, encodedResourceBytes: 21, unknownSizeContainers: 0 });
  assert.equal(registry.release(old), true);
  assert.equal(registry.get(old), undefined, 'oldest idle resource is evicted to satisfy the byte budget');
  assert.ok(registry.get(pinned), 'an active lease is never evicted to satisfy idle budget');
  assert.ok(registry.get(recent), 'the newer resource remains warm until its own lease is released');
  assert.deepEqual(removed, [loadKeyOf(old)]);
  assert.equal(registry.loadedResourceBytes, 14, 'diagnostic counts remaining loaded resource bytes, including pinned');
  assert.deepEqual(registry.residencyDiagnostics, { loadedContainers: 2, pendingLoads: 0,
    leasedContainers: 2, leaseReferences: 2, liveInstances: 0, encodedResourceBytes: 14, unknownSizeContainers: 0 });
  registry.release(recent);
  assert.equal(registry.get(recent), undefined, 'idle byte cap is enforced when a lease is released');
  assert.ok(registry.get(pinned));
});

test('A33 shared container load lets one consumer cancel without aborting another', async () => {
  let loads = 0;
  let removed = 0;
  let asset: Asset | undefined;
  const app = { assets: {
    add: (value: Asset) => { asset = value; },
    load: () => { loads++; },
    remove: () => { removed++; },
  } } as unknown as Application;
  const registry = new ContainerRegistry(app);
  const key = { assetId: 'shared-flight', revision: 'r1', level: 0, uri: '/models/shared-flight.glb' };
  const firstController = new AbortController();
  const first = registry.load(key, { signal: firstController.signal });
  const second = registry.load(key);
  assert.equal(loads, 1, 'concurrent same-key callers share one PlayCanvas load');

  firstController.abort();
  await assert.rejects(first, LoadCancelledError);
  assert.equal(removed, 0, 'one consumer cancellation keeps the shared load alive');

  const container = { instantiateRenderEntity: () => new Entity('shared:visual') };
  Object.defineProperty(asset!, 'resource', { value: container, configurable: true });
  asset!.fire('load');
  const loaded = await second;
  assert.equal(loaded.assetId, key.assetId);
  assert.equal(registry.loadedCount, 1);
  assert.equal(registry.assetLoadDiagnostics.samples, 1, 'shared physical load is sampled once, not once per consumer');
  assert.equal(registry.assetLoadDiagnostics.succeeded, 1);
  assert.equal(Number.isFinite(registry.assetLoadDiagnostics.p95Ms), true);
  assert.equal(registry.acquire(key), true);
  assert.equal(registry.release(key), true);
  registry.resetDiagnostics();
  assert.equal(registry.loadedCount, 1, 'reset clears observations without dropping a resident container');
  assert.equal(registry.residencyDiagnostics.leaseReferences, 0, 'reset leaves lease ownership unchanged');
  assert.deepEqual(registry.residencyHistory, []);
  assert.equal(registry.assetLoadDiagnostics.samples, 0);
  assert.equal(registry.assetNetworkDiagnostics.samples, 0);
  assert.equal(registry.unload(key), true);
  const unloadHistory = registry.residencyHistory as ReadonlyArray<{ kind: string; loadedContainers: number; encodedResourceBytes: number }>;
  assert.deepEqual(unloadHistory.map((event) => event.kind), ['unloaded']);
  assert.equal(unloadHistory.at(-1)?.loadedContainers, 0);
  assert.equal(unloadHistory.at(-1)?.encodedResourceBytes, 0);
});

test('A34 identical physical GLBs share one container across logical IDs but isolate runtime generations', async () => {
  let loads = 0;
  let removed = 0;
  let asset: Asset | undefined;
  const app = { assets: {
    add: (value: Asset) => { asset = value; },
    load: () => { loads++; },
    remove: () => { removed++; },
  } } as unknown as Application;
  const registry = new ContainerRegistry(app, 12, 0);
  const hash = 'a'.repeat(64);
  const firstKey = { assetId: 'logical-a', revision: 'r1', level: 0, uri: '/models/shared.glb',
    contentHash: hash, byteLength: 14, decoderGeneration: 'meshopt-v1', backendGeneration: 'webgl2', deviceGeneration: 3 };
  const aliasKey = { ...firstKey, assetId: 'logical-b', revision: 'r9', level: 2 };
  assert.equal(loadKeyOf(firstKey), loadKeyOf(aliasKey));
  const first = registry.load(firstKey);
  const alias = registry.load(aliasKey);
  assert.equal(loads, 1, 'same immutable URL/hash/runtime identity should share one PlayCanvas container');
  Object.defineProperty(asset!, 'resource', { value: { instantiateRenderEntity: () => new Entity('shared-physical') }, configurable: true });
  asset!.fire('load');
  const [loadedA, loadedB] = await Promise.all([first, alias]);
  assert.equal(loadedA.key, loadedB.key);
  assert.equal(registry.get(aliasKey)?.key, loadedA.key);
  assert.equal(registry.acquire(firstKey), true);
  assert.equal(registry.acquire(aliasKey), true);
  assert.equal(registry.release(firstKey), true);
  assert.equal(registry.release(aliasKey), true);
  assert.equal(registry.loadedCount, 0, 'physical alias retirement resolves the original resource key');
  assert.equal(removed, 1);

  for (const key of [
    { ...firstKey, contentHash: 'b'.repeat(64) },
    { ...firstKey, decoderGeneration: 'meshopt-v2' },
    { ...firstKey, backendGeneration: 'webgpu' },
    { ...firstKey, deviceGeneration: 4 },
  ]) assert.notEqual(loadKeyOf(firstKey), loadKeyOf(key));
});

test('A35 PlayCanvas Asset network/decode load is dispatched by the frame queue and stale dispatch cancels', async () => {
  let loads = 0;
  let removed = 0;
  let asset: Asset | undefined;
  const app = { assets: {
    add: (value: Asset) => { asset = value; },
    load: () => { loads++; },
    remove: () => { removed++; },
  } } as unknown as Application;
  const frame = new StreamingResources<unknown>({ cacheBytes: 1024,
    frameBudget: { ms: 2, bytes: 32 }, clock: { now: () => 0 } });
  const registry = new ContainerRegistry(app, 12, 1024, task => frame.scheduleFrameTask(task));
  const key = { assetId: 'queued-network-load', revision: 'r1', level: 0, uri: '/models/queued.glb', byteLength: 12 };
  const pending = registry.load(key);
  assert.equal(loads, 0, 'app.assets.load has not started before the host frame drains');
  assert.equal(frame.pending, 1);
  frame.drainFrame();
  assert.equal(loads, 1, 'PlayCanvas AssetRegistry now owns the actual fetch/decode/upload pipeline');
  Object.defineProperty(asset!, 'resource', { value: { instantiateRenderEntity: () => new Entity('queued') }, configurable: true });
  asset!.fire('load');
  assert.equal((await pending).assetId, key.assetId);

  const controller = new AbortController();
  const staleKey = { ...key, assetId: 'queued-stale', uri: '/models/stale.glb' };
  const stale = registry.load(staleKey, { signal: controller.signal });
  controller.abort();
  await assert.rejects(stale, LoadCancelledError);
  assert.equal(frame.pending, 0, 'abort removes a not-yet-dispatched Asset load task');
  frame.drainFrame();
  assert.equal(loads, 1, 'cancelled stale resource never starts network/decode work');
  assert.equal(removed, 1, 'the registered but undispatched stale Asset is removed');
  registry.clear();
  frame.clear();
});

test('A35 caps concurrent PlayCanvas asset pipelines and releases slots on success, error and abort', async () => {
  const registered: Asset[] = [];
  const started: Asset[] = [];
  const app = { assets: {
    add: (asset: Asset) => { registered.push(asset); },
    load: (asset: Asset) => { started.push(asset); },
    remove: () => undefined,
  } } as unknown as Application;
  const registry = new ContainerRegistry(app, 12, 1024, undefined, 1);
  const first = registry.load({ assetId: 'cap-first', revision: 'r1', level: 0, uri: '/models/cap-first.glb' });
  const second = registry.load({ assetId: 'cap-second', revision: 'r1', level: 0, uri: '/models/cap-second.glb' });
  const aborter = new AbortController();
  const third = registry.load({ assetId: 'cap-third', revision: 'r1', level: 0, uri: '/models/cap-third.glb' }, { signal: aborter.signal });
  assert.equal(registered.length, 3);
  assert.equal(started.length, 1, 'only one underlying PlayCanvas network/decode pipeline is dispatched');
  aborter.abort();
  await assert.rejects(third, /aborted/);
  assert.equal(started.length, 1, 'cancelled queued work is removed before it reaches PlayCanvas');

  const succeed = (asset: Asset, id: string) => {
    Object.defineProperty(asset, 'resource', { value: { instantiateRenderEntity: () => new Entity(id) }, configurable: true });
    asset.fire('load');
  };
  succeed(started[0]!, 'first');
  assert.equal((await first).assetId, 'cap-first');
  assert.equal(started.length, 2, 'success releases exactly one slot for the FIFO waiter');
  started[1]!.fire('error', new Error('fixture decode failure'));
  await assert.rejects(second, /fixture decode failure/);
  assert.equal(started.length, 2, 'failure releases a slot without dispatching the cancelled waiter');

  const fourthAborter = new AbortController();
  const fourth = registry.load({ assetId: 'cap-fourth', revision: 'r1', level: 0, uri: '/models/cap-fourth.glb' }, { signal: fourthAborter.signal });
  assert.equal(started.length, 3);
  fourthAborter.abort();
  await assert.rejects(fourth, /aborted/);
  const fifth = registry.load({ assetId: 'cap-fifth', revision: 'r1', level: 0, uri: '/models/cap-fifth.glb' });
  assert.equal(started.length, 4, 'active abort releases its slot without poisoning later loads');
  succeed(started[3]!, 'fifth');
  assert.equal((await fifth).assetId, 'cap-fifth');
  registry.clear();

  const generationStarted: Asset[] = [];
  const generationRegistry = new ContainerRegistry({ assets: {
    add: () => undefined, load: (asset: Asset) => { generationStarted.push(asset); }, remove: () => undefined,
  } } as unknown as Application, 12, 1024, undefined, 1);
  const staleA = generationRegistry.load({ assetId: 'generation-a', revision: 'r1', level: 0, uri: '/models/generation-a.glb' });
  const staleB = generationRegistry.load({ assetId: 'generation-b', revision: 'r1', level: 0, uri: '/models/generation-b.glb' });
  assert.equal(generationStarted.length, 1);
  generationRegistry.nextGeneration();
  await assert.rejects(staleA, /aborted/);
  await assert.rejects(staleB, /aborted/);
  assert.equal(generationStarted.length, 1, 'generation teardown does not dispatch a stale waiter while aborting peers');
  generationRegistry.clear();
});

test('A33 final shared-load consumer cancellation aborts and removes the pending asset', async () => {
  let removed = 0;
  let unloaded = 0;
  let asset: Asset | undefined;
  const app = { assets: {
    add: (value: Asset) => { asset = value; },
    load: () => undefined,
    remove: () => { removed++; },
  } } as unknown as Application;
  const registry = new ContainerRegistry(app);
  const key = { assetId: 'cancel-flight', revision: 'r1', level: 0, uri: '/models/cancel-flight.glb' };
  const a = new AbortController();
  const b = new AbortController();
  const first = registry.load(key, { signal: a.signal });
  const second = registry.load(key, { signal: b.signal });
  a.abort();
  await assert.rejects(first, LoadCancelledError);
  assert.equal(removed, 0);
  const originalUnload = asset!.unload.bind(asset);
  asset!.unload = () => { unloaded++; originalUnload(); };
  b.abort();
  await assert.rejects(second, LoadCancelledError);
  assert.equal(removed, 1, 'shared underlying asset is removed after last consumer leaves');
  assert.equal(unloaded, 1);
  const diagnostics = registry.assetLoadDiagnostics;
  assert.deepEqual([diagnostics.samples, diagnostics.succeeded, diagnostics.failed, diagnostics.cancelled], [1, 0, 0, 1]);
  assert.ok(diagnostics.p50Ms >= 0 && diagnostics.p95Ms >= diagnostics.p50Ms && diagnostics.maxMs >= diagnostics.p95Ms);
  asset!.fire('load');
  assert.equal(registry.loadedCount, 0, 'late load event cannot resurrect a cancelled asset');
});

test('A35 bounded Asset load diagnostics classify real PlayCanvas error events separately', async () => {
  let asset: Asset | undefined;
  const app = { assets: { add: (value: Asset) => { asset = value; }, load: () => undefined, remove: () => undefined } } as unknown as Application;
  const registry = new ContainerRegistry(app);
  const pending = registry.load({ assetId: 'failed-load', revision: 'r1', level: 0, uri: '/models/fail.glb' });
  asset!.fire('error', new Error('fixture network failure'));
  await assert.rejects(pending, /fixture network failure/);
  const diagnostics = registry.assetLoadDiagnostics;
  assert.deepEqual([diagnostics.samples, diagnostics.succeeded, diagnostics.failed, diagnostics.cancelled], [1, 0, 1, 0]);
  assert.ok(diagnostics.p50Ms >= 0 && diagnostics.p95Ms >= diagnostics.p50Ms && diagnostics.maxMs >= diagnostics.p95Ms);
  registry.clear();
});

test('R01 chunk bounds read ENH indices 0/1 (NOT index 2 as north)', () => {
  const footprint = chunkBoundsToFootprint(realTownRegistry.chunks[0].bounds);
  const raw = realTownRegistry.chunks[0].bounds;
  assert.equal(footprint.west, raw.min[0]);
  assert.equal(footprint.east, raw.max[0]);
  assert.equal(footprint.south, raw.min[1]);
  assert.equal(footprint.north, raw.max[1]);
  // The old bug used index 2 (height) as south/north; guard against regression.
  assert.notEqual(footprint.south, raw.min[2]);
  assert.ok(footprint.north > footprint.south);
});

test('R01 ENH <-> render round-trip and quaternion rotation stay finite', () => {
  const p: [number, number, number] = [12.5, -470.82, 5.54];
  assert.deepEqual(renderToEn(enToRender(p)), p);
  const q = quatToRender([0, 0, 0, 1]);
  assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6, 'quaternion stays normalized');
});

test('R01/R02 real B sidecar converts THREE floor to ENH support footprint', () => {
  const sidecar = parseCollisionSidecar(pinewoodSidecar, 'uw.town.town-core.town-fill-pinewood.01');
  assert.equal(sidecar.floors.length, 1);
  assert.equal(sidecar.colliders.length, 32);
  const enh = threeBoundsToEn(sidecar.floors[0]);
  // THREE min=[224,5.54,-470.82], max=[255,5.72,-469.18] -> ENH min[N]=-z.max=469.18, max[N]=-z.min=470.82
  assert.deepEqual(enh, { min: [224, 469.18, 5.54], max: [255, 470.82, 5.72] });
  const resolved = toSupportColliders(sidecar, 'uw.town.town-core.town-fill-pinewood.01.i01');
  assert.equal(resolved.floors.length, 1);
  assert.equal(resolved.blockers.length, 32);
  assert.equal(resolved.floors[0].walkable, true);
  assert.equal(resolved.blockers[0].walkable, false);
  assert.equal(resolved.floors[0].topH, 5.72);
  const legacyWorld = toSupportColliders(sidecar, 'placement-attempt', {
    position: [999, 888, 777], rotation: [0, 0, 0, 1], scale: [2, 3, 4],
  });
  assert.equal(legacyWorld.floors[0].footprint.west, resolved.floors[0].footprint.west,
    'v1 world-space sidecars are never transformed a second time');
});

test('R04 captured legacy tavern visual, embedded transform and world sidecar share the real site', () => {
  const assetId = 'uw.town.town-core.tavern-captured.01';
  const town = realTownRegistry.chunks.find((c) => c.chunkId === 'town-core')!;
  const asset = town.assets!.find((a) => a.assetId === assetId)!;
  const instance = town.instances.find((i) => i.assetId === assetId)!;
  assert.ok(asset, 'captured legacy tavern must be registered, not the goal-a room fixture');
  assert.ok(instance);
  assert.equal(asset.visual.lods[0]?.uri, 'runtime/Scene_tavern-local.glb');
  assert.equal(asset.collision.uri, `collision/${assetId}.collision.json`);
  assert.deepEqual(instance.transform.position, [159, 230, 16], 'manifest owns the real E/N/H site origin');
  const bytes = readFileSync(`${B_LEGACY}/runtime/Scene_tavern-local.glb`);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const gltfLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + gltfLength).toString('utf8').trim());
  const rootNode = gltf.nodes[gltf.scenes[0].nodes[0]];
  assert.deepEqual(rootNode.translation, [-159, -16, 230], 'captured world position is rebased into local asset space');
  const sceneNode = gltf.nodes.find((n: { name?: string; translation?: number[] }) => n.name === 'tavern' && n.translation?.length === 3);
  assert.deepEqual(sceneNode?.translation, [159, 16, -230], 'GLB root maps to ENH [159,230,16] under X=E,Y=H,Z=-N');
  const rawSidecar = JSON.parse(readFileSync(`${B_LEGACY}/${asset.collision.uri}`, 'utf8'));
  const sidecar = parseCollisionSidecar(rawSidecar, assetId);
  const placed = toSupportColliders(sidecar, instance.instanceId, instance.transform);
  const support = new SupportIndex();
  for (const c of [...placed.floors, ...placed.blockers]) support.insert(c);
  const hit = support.query({ east: 159, north: 230, heightH: 18, maxDrop: 3 });
  assert.ok(hit, 'v1 world-space floor must support the actual tavern site without a second instance transform');
  assert.ok(hit.topH >= 15.7 && hit.topH <= 17.1);
  assert.equal(placed.floors.length, 30);
  assert.equal(placed.blockers.length, 92);
  assert.equal(town.assets!.some((a) => a.assetId === 'uw.town.town-landmark.tavern-surfaces.01'), false,
    'goal-a fixture is not the source of the legacy town tavern');
});

test('R04 v2 local yaw boxes transform once and keep exact polygon traversal', () => {
  const id = 'uw.test.local-building';
  const local = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'fixture',
    frame: { space: 'instance-local', axes: 'ENH' },
    floors: [{ min: [-2, -1, 0], max: [2, 1, 0.2] }],
    colliders: [{ min: [-2, -1, 0], max: [2, 1, 2] }],
  }, id);
  const q = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)] as [number, number, number, number];
  const placed = toSupportColliders(local, `${id}.i01`, { position: [10, 20, 5], rotation: q, scale: [2, 1, 1] });
  const floor = placed.floors[0], blocker = placed.blockers[0];
  assert.equal(floor.topH, 5.2);
  assert.ok(floor.footprint.east - floor.footprint.west > 6.9);
  assert.notEqual(floor.canonicalId, placed.floors[0].sourceCanonicalId, 'placement id differs from source semantic id');
  const support = new SupportIndex(); support.insert(floor); support.insert(blocker);
  assert.equal(support.query({ east: 10, north: 20, heightH: 6, maxDrop: 2 })?.topH, 5.2);
  // This point is in the rotated box's broadphase AABB corner, not the exact polygon.
  assert.equal(support.query({ east: 13.4, north: 23.4, heightH: 6, maxDrop: 2 }), null);
  assert.equal(support.bodyBlocked({ east: 13.4, north: 23.4, radius: 0, standH: 4, bodyHeight: 1.8 }), false,
    'expanded broadphase AABB must not become a false wall');
  assert.equal(support.bodyBlocked({ east: 10, north: 20, radius: 0, standH: 4, bodyHeight: 1.8 }), true);
});

test('C6 room/layer-scoped v2 support keeps stacked floors independently queryable', () => {
  const id = 'uw.test.multi-level-house';
  const sidecar = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'fixture',
    frame: { space: 'instance-local', axes: 'ENH' },
    floors: [
      { min: [-3, -3, 0], max: [3, 3, 0.2], roomId: 'house/main', layerId: 'L0' },
      { min: [-3, -3, 3], max: [3, 3, 3.2], roomId: 'house/attic', layerId: 'L1' },
    ],
    colliders: [{ min: [0, -3, 0], max: [0.2, 3, 2.2], roomId: 'house/main', layerId: 'L0' }],
  }, id);
  const placed = toSupportColliders(sidecar, `${id}.i01`, {
    position: [100, 200, -10], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
  });
  const support = new SupportIndex();
  for (const c of [...placed.floors, ...placed.blockers]) support.insert(c);
  assert.equal(support.query({ east: 101, north: 201, heightH: -9.5, maxDrop: 1,
    roomId: 'house/main', layerId: 'L0' })?.topH, -9.8);
  assert.equal(support.query({ east: 101, north: 201, heightH: -6.5, maxDrop: 1,
    roomId: 'house/attic', layerId: 'L1' })?.topH, -6.8);
  assert.equal(support.query({ east: 101, north: 201, heightH: -6.5, maxDrop: 4,
    roomId: 'house/main', layerId: 'L0' })?.topH, -9.8,
  'a query scoped to the lower room never picks the attic despite overlapping horizontal coordinates');
  assert.equal(support.findByCanonical(`${id}.i01:${id}:floor:0`)?.roomId, 'house/main');
  assert.equal(support.findByCanonical(`${id}.i01:${id}:block:0`)?.layerId, 'L0');
});

test('C6-B01 continuous S provider returns exact slope normal and layered support, then unregisters', () => {
  const support = new SupportIndex();
  const ramp = createTriangleSurfaceProvider({
    id: 'fixture:real-triangle-ramp-134m', domainId: 'underground/mine-2', roomId: 'ramp-room', layerId: 'L-140',
    vertices: [[0, 0, -10], [134, 0, 0.05], [134, 8, 0.05], [0, 8, -10]],
    triangles: [[0, 1, 2], [0, 2, 3]],
  });
  const releaseRamp = support.registerSurface(ramp);
  const low = support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12 });
  assert.ok(low);
  assert.ok(Math.abs(low.topH + 4.975) < 1e-12);
  assert.equal(low.surfaceId, ramp.id);
  assert.equal(low.roomId, 'ramp-room');
  assert.ok(Math.abs(Math.hypot(...low.normal) - 1) < 1e-12);
  assert.equal(support.query({ east: 134.01, north: 4, heightH: 0, maxDrop: 12 }), null,
    'support is clipped to its certified domain extent');
  assert.equal(support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12, domainId: 'town' }), null,
    'coincident coordinate spaces in other domains are not support');
  assert.ok(low.normal[0] < -0.07 && low.normal[2] > 0.99,
    'the exact source-triangle slope normal is retained');

  const upper = { ...ramp, id: 'fixture:upper-deck', layerId: 'L-136',
    bounds: { west: 60, east: 74, south: 0, north: 8, bottomH: -3, topH: -2 },
    sample: () => ({ heightH: -2.5, normal: [0, 0, 1] as const }) };
  const releaseUpper = support.registerSurface(upper);
  assert.equal(support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12 })?.surfaceId, upper.id,
    'highest eligible layer wins');
  releaseUpper(); releaseUpper();
  assert.equal(support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12 } )?.surfaceId, ramp.id);
  releaseRamp();
  assert.equal(support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12 }), null,
    'unload releases the analytic S lease');
});

test('K06 canonical R30 ramps provide bounded exact endpoint S and preserve authored passage clearance', () => {
  for (const link of r30DepthLinks) {
    const ramp = createLegacyR30RampSupport(link, {
      domainId: `underground/link/${link.id}`, roomId: `r30/${link.id}`, layerId: 'connector-floor',
    });
    const support = new SupportIndex();
    const release = support.registerSurface(ramp);
    for (const along of [0, link.length]) for (const lateral of [-1, 0, 1]) {
      const expected = r30LinkPoint(link, along, lateral)!;
      const hit = support.query({ east: expected.east, north: expected.north,
        heightH: expected.height + 0.001, maxDrop: 0.01, domainId: ramp.domainId,
        roomId: ramp.roomId, layerId: ramp.layerId });
      assert.ok(hit, `${link.id} exact endpoint support at along=${along}, lateral=${lateral}`);
      assert.ok(Math.abs(hit.topH - expected.height) < 1e-9);
      assert.ok(r30LinkPassage(link, expected.east, expected.north, 0.27, 1.8),
        `${link.id} authored endpoint passage retains the original radius/head-height check`);
    }
    const center = r30LinkPoint(link, link.length / 2)!;
    assert.ok(Math.abs((ramp.sample(center.east, center.north)?.heightH ?? Infinity) - center.height) < 1e-12);
    const beyond = r30LinkPoint(link, link.length)!;
    const noExtrapolation = support.query({ east: beyond.east + 1e-4, north: beyond.north + 1e-4,
      heightH: beyond.height + 1, maxDrop: 2, domainId: ramp.domainId });
    assert.equal(noExtrapolation, null, 'the provider never extends beyond the authored ramp footprint');
    assert.equal(support.size, 0, 'continuous provider leases are not colliders');
    release();
    assert.equal(support.query({ east: link.end.east, north: link.end.north,
      heightH: link.end.height + 0.01, maxDrop: 0.1, domainId: ramp.domainId }), null,
    'unregister removes exact endpoint support');
  }
});

test('C6-B01 world-space source mesh adapter preserves an exact inclined plane', () => {
  const support = new SupportIndex();
  const provider = createWorldTriangleSurfaceProvider({ id: 'fixture:world-mesh', domainId: 'underground/link',
    surfaceMeshNames: ['floor'], meshes: [{ name: 'roof', trianglesWorldENH: [
      [[0, 0, 30], [134, 0, 30], [134, 8, 30]],
    ] }, { name: 'floor', trianglesWorldENH: [
      [[0, 0, -10], [134, 0, 0], [134, 8, 0]],
      [[0, 0, -10], [134, 8, 0], [0, 8, -10]],
    ] }] });
  const release = support.registerSurface(provider);
  const hit = support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12, domainId: 'underground/link' });
  assert.ok(hit);
  assert.ok(Math.abs(hit.topH + 5) < 1e-10);
  assert.ok(hit.normal[0] < -0.07 && hit.normal[2] > 0.99);
  assert.equal(support.query({ east: 134.01, north: 4, heightH: 0, maxDrop: 12 }), null);
  release();
  assert.equal(support.query({ east: 67, north: 4, heightH: 0, maxDrop: 12 }), null);
});

test('C6 town exact terrain supersedes only its 4m fallback and retains upper decks and walls', () => {
  const east = 163.715, north = 214.502;
  const canonical = createTerrainGrid();
  const expected = canonical.heightAt(east, north);
  const terrainSource = 'uw.town.town-street.original-town-walk.01';
  const support = new SupportIndex();
  const coarse = { id: 'legacy:4m-terrain-cell', canonicalId: 'legacy:4m-terrain-cell',
    sourceCanonicalId: terrainSource, footprint: { west: 162.885, east: 166.885, south: 210.853, north: 214.853 },
    topH: 12.114, bottomH: 11.514, walkable: true };
  support.insert(coarse);
  const makeProvider = createLegacyTownTerrainSupportFactory();
  const release = support.registerSurface(makeProvider({ chunkId: 'town-street',
    bounds: { west: 0, east: worldBounds.width, south: 0, north: worldBounds.depth, bottomH: -10, topH: 80 },
    sourceCanonicalIds: [terrainSource] }));
  const hit = support.query({ east, north, heightH: expected + 0.2, maxDrop: 0.5, domainId: 'town' });
  assert.ok(hit);
  assert.equal(hit.surfaceId, 'legacy-town.canonical-terrain.v1:town-street');
  assert.ok(Math.abs(hit.topH - expected) < 1e-6, 'uses original 1m Float32 triangle interpolation instead of the 4m tile top');
  assert.ok(hit.normal[0] !== 0 || hit.normal[1] !== 0, 'returns the true sloped surface normal');
  assert.equal(support.bodyBlocked({ east, north, radius: 0.27, standH: 12.114, supportHeight: hit.topH, domainId: 'town' }), false,
    'the replaced terrain tile is not treated as an overhead wall while stepping onto its exact slope');
  support.insert({ ...coarse, id: 'legacy:terrain-source-child', canonicalId: 'legacy:terrain-source-child',
    sourceCanonicalId: `${terrainSource}:floor:1658`, bottomH: 13.843, topH: 14.443 });
  assert.equal(support.bodyBlocked({ east, north, radius: 0.27, standH: hit.topH, supportHeight: hit.topH, domainId: 'town' }), false,
    'the exact terrain provider replaces child support IDs emitted from its canonical asset, not just the bare asset ID');
  support.insert({ ...coarse, id: 'legacy:terrain-lookalike', canonicalId: 'legacy:terrain-lookalike',
    sourceCanonicalId: `${terrainSource}.copy:floor:0`, bottomH: 13.843, topH: 14.443 });
  assert.equal(support.bodyBlocked({ east, north, radius: 0.27, standH: hit.topH, supportHeight: hit.topH, domainId: 'town' }), true,
    'a longer lookalike source name is not replaced by the terrain provider');

  support.insert({ ...coarse, id: 'unrelated:upper-deck', canonicalId: 'unrelated:upper-deck',
    sourceCanonicalId: 'unrelated.upper-floor', bottomH: 13.7, topH: 14.0 });
  assert.equal(support.bodyBlocked({ east, north, radius: 0.27, standH: hit.topH, supportHeight: hit.topH, domainId: 'town' }), true,
    'an unrelated upper floor remains a real head-clearance blocker');
  support.insert({ ...coarse, id: 'unrelated:closed-wall', canonicalId: 'unrelated:closed-wall',
    sourceCanonicalId: 'unrelated.closed-door', walkable: false, bottomH: 12, topH: 15 });
  assert.equal(support.bodyBlocked({ east, north, radius: 0.27, standH: hit.topH, supportHeight: hit.topH, domainId: 'town' }), true,
    'non-walkable wall/door colliders are never replaced');
  release();
  assert.equal(support.query({ east, north, heightH: 12.2, maxDrop: 0.2, domainId: 'town' })?.topH, 12.114,
    'unregister restores the old fallback support when the exact-S lease unloads');
});

test('C6-B05 selected landing tolerates 3.5cm walkable lip but keeps upper floor and door blockers', () => {
  const make = (walkable: boolean, bottomH: number, topH: number) => ({
    id: `fixture:${walkable}:${bottomH}:${topH}`, canonicalId: `fixture:${walkable}:${topH}`,
    sourceCanonicalId: 'fixture', footprint: { west: 0, east: 2, south: 0, north: 2 },
    topH, bottomH, walkable,
  });
  const lip = new SupportIndex();
  lip.insert(make(true, -0.1, 0.035));
  assert.equal(lip.bodyBlocked({ east: 1, north: 1, radius: 0.27, standH: 0, supportHeight: 0 }), false);
  assert.equal(lip.bodyBlocked({ east: 1, north: 1, radius: 0.27, standH: 0 }), false,
    'diagnostic callers without a selected landing use the current stand height for the same 5cm seam tolerance');

  const upperDeck = new SupportIndex();
  upperDeck.insert(make(true, 1.7, 2.1));
  assert.equal(upperDeck.bodyBlocked({ east: 1, north: 1, radius: 0.27, standH: 0, supportHeight: 0 }), true,
    'an upper floor intersecting the body remains a blocker');

  const stairRiser = new SupportIndex();
  stairRiser.insert(make(true, -0.1, 0.16667));
  assert.equal(stairRiser.bodyBlocked({ east: 1, north: 1, radius: 0.27, standH: 0 }), true,
    'a 16.7cm stair tread remains a step candidate, not a globally ignored floor');

  const closedDoor = new SupportIndex();
  closedDoor.insert(make(false, 0, 2.1));
  assert.equal(closedDoor.bodyBlocked({ east: 1, north: 1, radius: 0.27, standH: 0, supportHeight: 0.035 }), true,
    'non-walkable closed-door geometry is never exempted by the step lip tolerance');
});

test('C6-B02 S-only registry shares parsed source but leases/removes each placement independently', async () => {
  const support = new SupportIndex();
  let fetches = 0;
  const registry = new SupportResourceRegistry(support, async () => {
    fetches++;
    return { schemaVersion: 2, assetId: 'uw.d.housing.floor-set', source: 'reviewed-donor',
      frame: { space: 'instance-local', axes: 'ENH' },
      floors: [{ min: [-2, -2, 0], max: [2, 2, 0.18] }],
      colliders: [{ min: [-2, -2, 0], max: [-1.8, 2, 2.4] }] };
  });
  const common = { assetId: 'uw.d.housing.floor-set', revision: 'sha256:fixture', uri: '/models/world-v4/d/housing/support.collider.json',
    domainId: 'underground/warrior-city', chunkId: 'city-0-0' };
  const first = await registry.acquire({ ...common, instanceId: 'home-220',
    roomId: 'home-220/kitchen', layerId: 'ground',
    transform: { position: [520, 283, -165], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } });
  const second = await registry.acquire({ ...common, instanceId: 'home-246',
    roomId: 'home-246/kitchen', layerId: 'ground',
    transform: { position: [530, 283, -165], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } });
  assert.equal(fetches, 1, 'shared source sidecar is parsed once');
  assert.equal(registry.activeLeaseCount, 2);
  assert.equal(support.size, 4, 'two placements each contribute one floor and one wall independently');
  assert.equal(support.query({ east: 520, north: 283, heightH: -164, maxDrop: 2, roomId: 'home-246/kitchen' }), null,
    'independent S-only placements remain isolated by room scope');
  assert.equal(support.query({ east: 520, north: 283, heightH: -164, maxDrop: 2, roomId: 'home-220/kitchen', layerId: 'ground' })?.roomId,
    'home-220/kitchen');
  assert.equal(first.release(), true);
  assert.equal(first.release(), false);
  assert.equal(support.size, 2);
  assert.equal(registry.releaseDomain('underground/warrior-city'), 1);
  assert.equal(registry.activeLeaseCount, 0);
  assert.equal(support.size, 0);
});

test('K06 v2 exact triangle S sidecar is transformed once, scoped, and released by its S-only lease', async () => {
  const support = new SupportIndex();
  let fetches = 0;
  const registry = new SupportResourceRegistry(support, async () => {
    fetches++;
    return { schemaVersion: 2, assetId: 'uw.d.house.ramp', source: 'reviewed-original-mesh',
      frame: { space: 'instance-local', axes: 'ENH' }, floors: [],
      colliders: [{ min: [-0.2, -1, 0], max: [0.2, 1, 2], roomId: 'shared-stairwell', layerId: 'L1' }],
      surfaces: [{ id: 'ramp-surface', roomId: 'shared-stairwell', layerId: 'L1',
        vertices: [[-2, -2, 0], [2, -2, 0.4], [0, 2, 0.2]], triangles: [[0, 1, 2]] }],
    };
  });
  const lease = await registry.acquire({ assetId: 'uw.d.house.ramp', revision: 'r1', uri: 'support/ramp.json',
    domainId: 'sky/house-220', chunkId: 'house-220', instanceId: 'house-220/ramp',
    roomId: 'house-220', layerId: 'fallback',
    transform: { position: [100, 50, -165], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [2, 1, 1] } });
  assert.equal(fetches, 1);
  assert.equal(lease.surfaceIds.length, 1);
  const hit = support.query({ east: 100, north: 50, heightH: -164.7, maxDrop: 0.2,
    domainId: 'sky/house-220', roomId: 'shared-stairwell', layerId: 'L1' });
  assert.ok(hit);
  assert.ok(Math.hypot(hit.normal[0], hit.normal[1]) > 0.01, 'inclined surface returns a real upward-facing slope normal');
  assert.equal(hit.chunkId, 'house-220');
  assert.equal(hit.instanceId, 'house-220/ramp');
  assert.equal(support.query({ east: 100, north: 50, heightH: -164.7, maxDrop: 0.2, domainId: 'other-domain' }), null);
  assert.equal(support.bodyBlocked({ east: 100, north: 50, radius: 0.1, standH: -164.7, bodyHeight: 1.8,
    domainId: 'sky/house-220', roomId: 'shared-stairwell', layerId: 'L1', supportHeight: hit.topH }), true,
  'the exact S surface does not erase the independent wall/blocker channel');
  assert.equal(lease.release(), true);
  assert.equal(registry.activeLeaseCount, 0);
  assert.equal(support.query({ east: 100, north: 50, heightH: -164.7, maxDrop: 0.2, domainId: 'sky/house-220' }), null);
});

test('K06 exact triangle sidecar rejects degenerate or vertical-only support data', () => {
  const id = 'uw.fixture.vertical-only';
  assert.throws(() => parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'negative',
    frame: { space: 'world', axes: 'ENH' }, floors: [], colliders: [],
    surfaces: [{ id: 'wall-is-not-floor', vertices: [[0, 0, 0], [0, 1, 0], [0, 0, 1]], triangles: [[0, 1, 2]] }],
  }, id), /no non-degenerate.*floor triangles/);
});

test('K06 v2 per-collider yaw preserves exact blocker footprint instead of its expanded AABB', () => {
  const id = 'uw.fixture.oriented-blocker';
  const sidecar = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'source-authored-oriented-blocker',
    frame: { space: 'instance-local', axes: 'ENH' }, floors: [],
    colliders: [{ min: [-2, -0.2, 0], max: [2, 0.2, 2], yawRadians: Math.PI / 4, roomId: 'room', layerId: 'L0' }],
  }, id);
  const placed = toSupportColliders(sidecar, 'placement-rotated', {
    position: [10, 20, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
  }, { domainId: 'house', roomId: 'room', layerId: 'L0' });
  assert.ok(placed.blockers[0]!.polygon);
  const support = new SupportIndex(); placed.blockers.forEach((b) => support.insert({ ...b, domainId: 'house' }));
  assert.equal(support.bodyBlocked({ east: 10, north: 20, radius: 0.1, standH: 0, bodyHeight: 1.8,
    domainId: 'house', roomId: 'room', layerId: 'L0' }), true);
  assert.equal(support.bodyBlocked({ east: 11.4, north: 18.6, radius: 0.1, standH: 0, bodyHeight: 1.8,
    domainId: 'house', roomId: 'room', layerId: 'L0' }), false,
  'point in the rotated rectangle AABB but outside its exact footprint stays passable');
  assert.throws(() => parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'negative',
    frame: { space: 'instance-local', axes: 'THREE' }, floors: [],
    colliders: [{ min: [0, 0, 0], max: [1, 1, 1], yawRadians: NaN }],
  }, id), /invalid collider AABB/);
});

test('K06 D hinged-leaf sample rotates around its authored pivot and updates one stable blocker', () => {
  const id = 'uw.fixture.d-academy-left-leaf';
  const bounds = { min: [0, -0.195, 0] as const, max: [1.233, 0.09, 4.5] as const };
  const resolve = (yawRadians: number) => toSupportColliders(parseCollisionSidecar({
    schemaVersion: 2, assetId: id, source: 'D academy-full-v1 door-left-collision.json',
    frame: { space: 'instance-local', axes: 'ENH' }, floors: [],
    colliders: [{ ...bounds, yawRadians, yawPivotEN: [0, 0] as const }],
  }, id), 'D-academy-entry-left', {
    position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
  }, { domainId: 'sky', roomId: 'academy-entry', layerId: 'ground' }).blockers[0]!;
  const support = new SupportIndex();
  const closed = resolve(0);
  support.insert(closed);
  assert.equal(support.bodyBlocked({ east: 0.6, north: 0, radius: 0.1, standH: 0, domainId: 'sky',
    roomId: 'academy-entry', layerId: 'ground' }), true, 'closed leaf blocks the center entry line');

  const opened = resolve(Math.PI / 2);
  support.insert(opened); // same placement/canonical ID atomically replaces the closed footprint
  assert.equal(support.bodyBlocked({ east: 0.6, north: 0, radius: 0.1, standH: 0, domainId: 'sky',
    roomId: 'academy-entry', layerId: 'ground' }), false, 'open leaf clears the authored door opening');
  assert.equal(support.bodyBlocked({ east: 0.05, north: 0.6, radius: 0.1, standH: 0, domainId: 'sky',
    roomId: 'academy-entry', layerId: 'ground' }), true, 'opened leaf still blocks at its swung jamb-side location');
  assert.equal(support.size, 1, 'state transition retains one placement lease, not duplicate stale geometry');

  assert.throws(() => parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'bad-pivot',
    frame: { space: 'instance-local', axes: 'ENH' }, floors: [],
    colliders: [{ ...bounds, yawPivotEN: [0, 0] }],
  }, id), /invalid collider AABB/);
});

test('K06 DomainLoader mounts exact S triangles and releases them on chunk unload', async () => {
  const uri = 'collision/triangle-ramp.json';
  const id = 'uw.town.town-core.town-fill-pinewood.01';
  const sidecar = { schemaVersion: 2, assetId: id, source: 'exact-triangle-fixture',
    frame: { space: 'world', axes: 'ENH' }, floors: [], colliders: [],
    surfaces: [{ id: 'slope', vertices: [[198, 474, 23.5], [202, 474, 23.9], [200, 478, 23.7]], triangles: [[0, 1, 2]] }],
  };
  const d = makeDeps({ sidecars: new Map([[uri, sidecar]]) });
  const reg = miniRegistry({ collisionUri: uri });
  reg.chunks[0]!.instances[0]!.roomId = 'tavern/main';
  reg.chunks[0]!.instances[0]!.layerId = 'ground';
  d.loader.index(reg);
  const mounted = await d.loader.mountChunk('town-core');
  assert.equal(mounted.state, 'mounted');
  assert.equal(mounted.runtime.colliders, 1);
  const hit = d.support.query({ east: 200, north: 475, heightH: 24, maxDrop: 1, domainId: 'town', roomId: 'tavern/main', layerId: 'ground' });
  assert.ok(hit);
  assert.ok(hit.surfaceId?.includes(':surface:slope'));
  assert.equal(hit.chunkId, 'town-core');
  assert.equal(hit.instanceId, reg.chunks[0]!.instances[0]!.instanceId);
  const workset = await d.loader.stageWorkset(['town-core']);
  assert.equal(workset.query({ domainId: 'town', east: 200, north: 475, height: hit.topH }), true);
  assert.equal(workset.query({ domainId: 'town', east: 200, north: 475, height: hit.topH + 1 }), false);
  assert.equal(workset.query({ domainId: 'other', east: 200, north: 475, height: hit.topH }), false);
  workset.release();
  assert.equal(d.loader.unmountChunk('town-core'), true);
  assert.equal(d.support.query({ east: 200, north: 475, heightH: 24, maxDrop: 1, domainId: 'town' }), null);
});

test('R04 v2 world ENH uses no instance transform and rejects unsupported tilt', () => {
  const id = 'uw.test.world';
  const world = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'fixture',
    frame: { space: 'world', axes: 'ENH' }, floors: [{ min: [159, 223, 16], max: [167, 237, 16.9] }], colliders: [],
  }, id);
  const placed = toSupportColliders(world, `${id}.i01`, { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [2, 2, 2] });
  assert.deepEqual(placed.floors[0].footprint, { west: 159, east: 167, south: 223, north: 237 });
  const tilted = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'fixture',
    frame: { space: 'instance-local', axes: 'ENH' }, floors: [{ min: [0, 0, 0], max: [1, 1, 0.1] }], colliders: [],
  }, id);
  assert.throws(() => toSupportColliders(tilted, `${id}.tilted`, {
    position: [0, 0, 0], rotation: [Math.sin(Math.PI / 8), 0, 0, Math.cos(Math.PI / 8)], scale: [1, 1, 1],
  }), /unsupported tilted instance-local collision/);
  assert.throws(() => parseCollisionSidecar({ schemaVersion: 2, assetId: id, floors: [], colliders: [] }, id), /requires frame/);
});

test('R04 same local asset can mount at translated/rotated placements and unload independently', () => {
  const id = 'uw.test.repeated-local';
  const local = parseCollisionSidecar({ schemaVersion: 2, assetId: id, source: 'fixture',
    frame: { space: 'instance-local', axes: 'ENH' },
    floors: [{ min: [-1, -2, 0], max: [1, 2, 0.1] }], colliders: [],
  }, id);
  const a = toSupportColliders(local, `${id}.i01`, {
    position: [10, 20, 3], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
  });
  const b = toSupportColliders(local, `${id}.i02`, {
    position: [100, 200, 7], rotation: [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)], scale: [2, 1, 1],
  });
  const support = new SupportIndex(); support.insert(a.floors[0]); support.insert(b.floors[0]);
  assert.equal(support.query({ east: 10, north: 20, heightH: 4, maxDrop: 2 })?.colliderId, a.floors[0].id);
  assert.equal(support.query({ east: 100, north: 200, heightH: 8, maxDrop: 2 })?.colliderId, b.floors[0].id);
  assert.notEqual(a.floors[0].canonicalId, b.floors[0].canonicalId);
  assert.equal(support.remove(a.floors[0].id), true);
  assert.equal(support.query({ east: 10, north: 20, heightH: 4, maxDrop: 2 }), null);
  assert.equal(support.query({ east: 100, north: 200, heightH: 8, maxDrop: 2 })?.colliderId, b.floors[0].id);
});

test('R02 unresolved collision URI is blocked and grants NO support', () => {
  assert.equal(isUnresolvedUri('unresolved://legacy-collision/uw.x'), true);
  assert.equal(isUnresolvedUri('collision/uw.x.collision.json'), false);
});

// ---- Fake PlayCanvas host: real Entity graph, fake Asset loading ----
interface FakeAsset {
  id: string;
  url: string;
  handlers: Map<string, Array<(arg?: unknown) => void>>;
  once(event: string, cb: (arg?: unknown) => void): void;
  fire(event: string, arg?: unknown): void;
  unload(): void;
  resource: { instantiateRenderEntity(o: { name: string }): Entity } | undefined;
}
function makeFakeApp() {
  const assets = new Map<string, FakeAsset>();
  const app = {
    root: new Entity('fake-root'),
    assets: {
      add(a: FakeAsset) { assets.set(a.id, a); },
      remove(a: FakeAsset) { assets.delete(a.id); },
      load(a: FakeAsset) { pending.push(a); },
    },
  };
  const pending: FakeAsset[] = [];
  return { app: app as never, assets, pending };
}

class FakeContainers {
  readonly calls: string[] = [];
  readonly acquiredKeys: string[] = [];
  readonly releasedKeys: string[] = [];
  acquireCount = 0;
  releaseCount = 0;
  disposedCount = 0;
  constructor() {}
  currentGeneration = 0;
  nextGeneration() { return ++this.currentGeneration; }
  async load(key: { assetId: string; revision?: string; level?: number; uri: string }, _opts?: unknown) {
    this.calls.push(loadKeyOf(key));
    const entity = new Entity(key.assetId);
    return {
      assetId: key.assetId, revision: key.revision ?? '', level: key.level ?? 0, uri: key.uri,
      key: loadKeyOf(key),
      instantiate: (name: string) => new Entity(name),
      asset: { unload() {} },
      _probe: entity,
    };
  }
  acquire(key: unknown) { this.acquireCount++; this.acquiredKeys.push(loadKeyOf(key as { assetId: string; revision?: string; level?: number; uri: string })); return true; }
  release(key: unknown) { this.releaseCount++; this.releasedKeys.push(loadKeyOf(key as { assetId: string; revision?: string; level?: number; uri: string })); return true; }
  get(key: unknown) { return undefined; }
  hasPending(_key: unknown) { return false; }
  get pendingCount() { return 0; }
  get loadedCount() { return 0; }
  loadSimple(assetId: string, url: string) { return this.load({ assetId, uri: url }); }
  unload(_key: unknown) { return true; }
  clear() {}
  disposeInstance(_e: unknown, _x: unknown) { this.disposedCount++; }
  get registry() { return undefined as never; }
}

function makeDeps(opts: {
  sidecars?: Map<string, unknown>;
  fetchSidecar?: (uri: string, baseUrl?: string, signal?: AbortSignal) => Promise<unknown>;
  fetchSidecarBytes?: (uri: string, baseUrl?: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
  containers?: FakeContainers;
  plannerPolicy?: ConstructorParameters<typeof ChunkStreamPlanner>[0];
  maxLod?: number;
  maxInstancesPerFrame?: number;
  maxConcurrentChunkMounts?: number;
  backgroundNonProtectedMounts?: boolean;
  requireCompleteChunks?: ReadonlySet<string>;
  yieldFrame?: () => Promise<void>;
  resourceIdentity?: () => { decoderGeneration?: string; backendGeneration?: string; deviceGeneration?: number };
} = {}) {
  const { app } = makeFakeApp();
  const planner = new ChunkStreamPlanner(opts.plannerPolicy??{ ...initialPerfPolicy, near: 1e9, middle: 2e9, far: 3e9 });
  const support = new SupportIndex();
  const containers = opts.containers ?? new FakeContainers();
  const resources = new StreamingResources<unknown>({ cacheBytes: 1024 * 1024, frameBudget: { ms: 4, bytes: 1024 } });
  const sidecars = opts.sidecars ?? new Map<string, unknown>();
  const loader = new DomainLoader({
    app, planner, support, containers: containers as never,
    assetBaseUrl: 'http://localhost/legacy', maxLod: opts.maxLod,
    maxConcurrentChunkMounts: opts.maxConcurrentChunkMounts,
    backgroundNonProtectedMounts: opts.backgroundNonProtectedMounts,
    requireCompleteChunks: opts.requireCompleteChunks,
    maxInstancesPerFrame: opts.maxInstancesPerFrame, yieldFrame: opts.yieldFrame,
    resourceIdentity: opts.resourceIdentity,
    fetchSidecarBytes: opts.fetchSidecarBytes,
    fetchSidecar: opts.fetchSidecar ?? (async (uri) => {
      if (sidecars.has(uri)) return sidecars.get(uri);
      throw new Error(`sidecar ${uri} not found`);
    }),
  });
  return { loader, planner, support, containers, resources };
}

test('mobile distance bias selects the smaller signed crater GLB only at middle distance, without changing S or the near/desktop tier',async()=>{
  const {loadCraterIntake}=await import('../../src/client/engine/world/crater-intake');
  const bytes=async(uri:string)=>Uint8Array.from(readFileSync(resolve('public'+uri.split('?')[0]))).buffer;
  const sel=await loadCraterIntake({fetchBytes:bytes}),chunk=sel.registry.chunks[0]!;
  const asset=sel.registry.sharedAssets![chunk.assetIds![0]!]!;
  const selection={registry:{...sel.registry,chunks:[chunk]},visualDependencies:new Map(asset.visual.lods.map(l=>[l.uri,sel.visualDependencies.get(l.uri)!]))};
  const cfg={fetchSidecarBytes:bytes,yieldFrame:async()=>{},plannerPolicy:{...initialPerfPolicy,near:128,middle:320,far:768,hysteresis:48}};
  const run=async(d:ReturnType<typeof makeDeps>,distance:number,protect=false)=>{
    const a=chunk.bounds;await d.loader.updateFromFoot({east:a.max[0]+distance,north:(a.min[1]+a.max[1])/2},
      protect?{protectedChunkIds:new Set([chunk.chunkId])}:{});
    return d.loader.getSlot(chunk.chunkId)!.mounted!;
  };
  const d=makeDeps(cfg);d.loader.indexVerifiedSelection(selection);
  const mid=await run(d,280);assert.equal(mid.lod,1);
  assert.throws(()=>{d.loader.visualLodDistanceScale=NaN});assert.throws(()=>{d.loader.visualLodDistanceScale=0});
  d.loader.visualLodDistanceScale=.7;
  const far=await run(d,280);assert.equal(far.lod,2);assert.equal(far.colliders,mid.colliders);
  const lod2=asset.visual.lods.find(x=>x.level===2)!;assert.ok(d.containers.calls.at(-1)!.includes(lod2.sha256!));
  assert.ok(lod2.byteLength!<asset.visual.lods.find(x=>x.level===1)!.byteLength!);
  assert.equal((await run(d,225)).lod,2);assert.equal((await run(d,223)).lod,1);assert.equal((await run(d,250)).lod,1);
  assert.equal((await run(d,280,true)).lod,1);assert.equal((await run(d,20)).lod,0);
  d.loader.visualLodDistanceScale=1;assert.equal((await run(d,280)).lod,1);
  const unverified=makeDeps(cfg);unverified.loader.index(selection.registry);unverified.loader.visualLodDistanceScale=.7;
  assert.equal((await run(unverified,280)).lod,1,'no cheaper tier change on a plain/unverified intake');
});

test('C crater compiler mounts all fifty pinned V/S tiles with original world ground and oriented boxes',async()=>{
  const {loadCraterIntake}=await import('../../src/client/engine/world/crater-intake');
  const {mountWestCraterRoad}=await import('../../tools/voxel-tavern/town-blockout/town-za22-crater-road');
  const bytes=async(uri:string)=>Uint8Array.from(readFileSync(resolve('public'+uri.split('?')[0]))).buffer;
  const selected=await loadCraterIntake({fetchBytes:bytes});
  const d=makeDeps({fetchSidecarBytes:bytes,yieldFrame:async()=>{}});
  d.loader.indexVerifiedSelection(selected);
  assert.equal(d.loader.report().structural.chunks,50);
  for(const c of selected.registry.chunks){
    const report=await d.loader.mountChunk(c.chunkId,{lod:2,requireReady:true});
    assert.equal(report.state,'mounted',JSON.stringify(report));
  }
  const tiers=selected.registry.chunks.map(c=>d.loader.getSlot(c.chunkId)!.mounted!);
  const surfaces=tiers.flatMap(t=>t.supportSurfaces);
  const boxes=tiers.flatMap(t=>t.colliders);
  assert.equal(boxes.filter(b=>b.walkable).length,1882);
  assert.equal(boxes.filter(b=>!b.walkable).length,1821);
  assert.equal(boxes.filter(b=>b.polygon).length,1708);
  const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
  let sampled=0,maxError=0,missing=0;
  const compare=(east:number,north:number)=>{
    const expected=road.heightAt(east,north);if(expected===undefined||!road.terrainReadyAt(east,north))return;
    const found=surfaces.map(s=>s.sample(east,north)).filter(s=>s!==null);
    if(!found.length){missing++;return;}
    const actual=Math.max(...found.map(s=>s!.heightH));maxError=Math.max(maxError,Math.abs(actual-expected));sampled++;
  };
  for(let i=0;i<1500;i++){const angle=i*2.399963229728653,r=3+(i%37)*1.45;compare(-120+Math.sin(angle)*r,185+Math.cos(angle)*r);}
  for(let e=0;e>=-71.53;e-=.125)compare(e,159);
  for(let n=336;n<=544;n+=.5)compare(-12,n);
  console.log('C_CRATER_CANONICAL '+JSON.stringify({sampled,missing,maxError,surfaces:surfaces.length,boxes:boxes.length}));
  assert.equal(missing,0);assert.ok(maxError<.002,'ground mismatch '+maxError);
  // Original surveyed continuous spiral; ordinary walking, no pose injection.
  const {buildBR30NativeRoute}=await import('../../tools/verify-b-r30-native-route');
  const {LocalWalkSim,WALK_METRES_PER_SECOND}=await import('../../src/client/engine/player/walk-sim');
  const native=buildBR30NativeRoute(),down=[...native.points,native.floor],route=[...down,...down.slice(0,-1).reverse()];
  const sim=new LocalWalkSim(route[0],d.support);sim.setDomainId('crater');
  let walked=0,frames=0;
  for(const t of route.slice(1)){
    for(let j=0;j<20000;j++){
      const p=sim.pose,dx=t.east-p.east,dn=t.north-p.north,dist=Math.hypot(dx,dn);if(dist<.005)break;
      const m=Math.sqrt(Math.min(1,dist/(WALK_METRES_PER_SECOND/60)));
      const q=sim.update(1/60,{right:dx/dist*m,forward:dn/dist*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      walked+=Math.hypot(q.east-p.east,q.north-p.north);frames++;
      assert.equal(sim.blockedCount,0,JSON.stringify({from:p,to:q,target:t}));
      assert.equal(q.grounded,true);
    }
    assert.ok(Math.hypot(sim.pose.east-t.east,sim.pose.north-t.north)<.005);
    assert.ok(Math.abs(sim.pose.height-t.height)<.43);
  }
  assert.ok(walked>1600);
  console.log('C_CRATER_FULL_SPIRAL '+JSON.stringify({walked,frames,blocked:sim.blockedCount,final:sim.pose,authority:'none'}));
  const first=selected.registry.chunks[0];
  const root=d.loader.getSlot(first.chunkId)!.mounted!.roots[0];
  const basis=root.children.find(x=>x.name.endsWith(':visual'))??root.children[0];
  assert.ok(Math.abs(basis.getLocalEulerAngles().x+90)<1e-4,'ENH glTF basis correction');
  const oldS=d.support.size;
  assert.equal((await d.loader.mountChunk(first.chunkId,{lod:0})).state,'mounted');
  assert.equal(d.support.size,oldS);
  d.loader.exitDomain('crater');
  assert.equal(d.support.size,0);
  assert.equal(d.support.diagnostics.analyticSurfaces,0);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
});
test('Q1 fixed four-sector art uses exclusive near/far V tiers without changing S or traversal',async()=>{
  const {loadQ1RearArt}=await import('../../src/client/engine/world/rear-art-intake');
  const bytes=async(uri:string)=>{const b=readFileSync(resolve('public'+uri.split('?')[0]));return Uint8Array.from(b).buffer;};
  const selected=await loadQ1RearArt({fetchBytes:bytes});
  assert.equal(selected.registry.chunks.length,1079);
  const totals=[...selected.variants.values()].reduce((s,v)=>[s[0]+v.near.length,s[1]+v.far.length],[0,0]);
  assert.deepEqual(totals,[32876,15903]);
  const d=makeDeps({fetchSidecarBytes:bytes,yieldFrame:async()=>{}});
  await d.loader.indexVerifiedVisualAlternatives(selected);
  assert.equal(d.support.size,0);
  assert.equal(d.loader.partitionDiagnostics.chunks,0);
  const c=selected.registry.chunks.find(c=>{const v=selected.variants.get(c.chunkId)!;return v.near.length>v.far.length&&v.far.length>0;})!;
  const raw=JSON.parse(readFileSync(resolve('public/models/world-v4/legacy/q1/rear-art/'+c.chunkId.split('/')[1].split(':')[0]+'.registry.json'),'utf8')) as CompiledRegistry;
  const authored=raw.chunks.find(x=>x.chunkId===c.chunkId)!.instances[0];
  const corrected=c.instances.find(i=>i.instanceId===authored.instanceId)!;
  assert.deepEqual(corrected.transform.scale,[authored.transform.scale[0],authored.transform.scale[2],authored.transform.scale[1]]);
  const v=selected.variants.get(c.chunkId)!;
  const p=c.instances[0].transform.position;
  await assert.rejects(d.loader.stageWorkset([c.chunkId]),/unavailable workset/);
  assert.equal(d.loader.getChunkStatesAt(c.domainId,p[0],p[1],p[2]).length,0);
  assert.equal((await d.loader.mountChunk(c.chunkId,{lod:0})).runtime.sceneEntities,v.near.length);
  assert.equal((await d.loader.mountChunk(c.chunkId,{lod:2})).runtime.sceneEntities,v.far.length);
  assert.equal(d.containers.acquireCount-d.containers.releaseCount,v.far.length);
  assert.equal(d.support.size,0);
  assert.equal(d.loader.hasTraversableChunkAt(c.domainId,p[0],p[1],p[2]),false);
  assert.equal(d.support.bodyBlocked({east:p[0],north:p[1],radius:.1,standH:p[2],domainId:c.domainId}),false);
  d.loader.exitDomain(c.domainId);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
  const corrupt=makeDeps({fetchSidecarBytes:async uri=>{const b=await bytes(uri);new Uint8Array(b)[0]^=1;return b;}});
  await assert.rejects(corrupt.loader.indexVerifiedVisualAlternatives(selected),/hash mismatch/);
  assert.equal(corrupt.loader.report().structural.chunks,0);
});
test('real legacy town S reports stay exact through mount, same-source LOD swap and exit without scanning colliders per report', async () => {
  const base=resolve('assets-source/world-v4/legacy');
  const registry=JSON.parse(readFileSync(resolve(base,'runtime/c-legacy-budget-r1.registry.json'),'utf8')) as CompiledRegistry;
  const chunks=registry.chunks.filter(c=>c.domainId==='town');
  // Source export pins canonical LF JSON; the Windows checkout may use CRLF.
  const d=makeDeps({fetchSidecarBytes:async uri=>new TextEncoder().encode(readFileSync(resolve(base,uri.split('?')[0]),'utf8').replaceAll('\r\n','\n')).buffer});
  d.loader.index({...registry,chunks});
  for(const c of chunks){const r=await d.loader.mountChunk(c.chunkId);assert.equal(r.state,'mounted',JSON.stringify(r));}
  assert.equal(d.support.size,36341);
  const check=()=>{
    const r=d.loader.report();
    for(const row of r.chunks){
      const t=d.loader.getSlot(row.chunkId)!.mounted;
      assert.equal(row.runtime.colliders,(t?.colliders.filter(c=>c.walkable).length??0)+(t?.supportSurfaces.length??0));
      assert.equal(row.runtime.blockers,t?.colliders.filter(c=>!c.walkable).length??0);
    }
    assert.equal(r.runtime.colliders,d.support.diagnostics.walkableColliders+d.support.diagnostics.analyticSurfaces);
    return r;
  };
  const before=check();assert.equal(before.runtime.sceneEntities,18);
  const start=performance.now();
  for(let i=0;i<2000;i++)d.loader.report();
  const nextMs=performance.now()-start;
  const scanStart=performance.now();
  for(let i=0;i<2000;i++)for(const c of chunks){
    const t=d.loader.getSlot(c.chunkId)!.mounted!;
    assert.equal(t.colliders.filter(c=>c.walkable).length+t.colliders.filter(c=>!c.walkable).length,t.colliders.length);
  }
  const scanMs=performance.now()-scanStart;
  console.log('C_LOADER_REPORT '+JSON.stringify({colliders:d.support.size,iterations:2000,scanMs,nextMs,speedup:scanMs/nextMs}));
  for(const c of chunks){
    const original=d.loader.getSlot(c.chunkId)!.mounted!.colliders;
    assert.equal((await d.loader.mountChunk(c.chunkId,{lod:1})).state,'mounted');
    assert.equal(d.loader.getSlot(c.chunkId)!.mounted!.colliders,original);
  }
  assert.equal(check().runtime.colliders,before.runtime.colliders);
  assert.equal(d.loader.hasTraversableChunkAt('town',159,220.9,16),true);
  assert.equal(d.loader.hasTraversableChunkAt('wrong',159,220.9,16),false);
  const terrainFactory=createLegacyTownTerrainSupportFactory();
  const retireTerrain=chunks.flatMap(c=>{
    const sources=legacyTownTerrainOwnedSources(c.chunkId,c.assets?.map(a=>a.assetId)??c.assetIds??[]);
    if(!sources.length)return [];
    const {min,max}=c.bounds;
    return [d.support.registerSurface(terrainFactory({chunkId:c.chunkId,
      bounds:{west:min[0],east:max[0],south:min[1],north:max[1],bottomH:min[2],topH:max[2]},sourceCanonicalIds:sources}))];
  });
  const poleGround=(p:typeof clocktowerLanternPin.posts[number])=>d.loader.hasMountedGroundAt('town',p.east,p.north,p.ground+.12);
  for(const p of clocktowerLanternPin.posts)assert.equal(poleGround(p),true,'exact original pole ground must be resident');
  const retirePoles=clocktowerLanternPosts.map(p=>d.support.registerSurface(p));
  try {
    for(const p of clocktowerLanternPin.posts){
      assert.equal(d.loader.hasTraversableChunkAt('town',p.east,p.north,p.ground+.12),false,'ordinary landing must remain obstructed');
      assert.equal(poleGround(p),true,'resident ground must outlive the matching pole blocker');
      assert.equal(d.loader.hasMountedGroundAt('wrong',p.east,p.north,p.ground+.12),false);
    }
  }finally{for(const retire of retirePoles)retire();}
  d.loader.exitDomain('town');
  for(const p of clocktowerLanternPin.posts)assert.equal(poleGround(p),false);
  for(const retire of retireTerrain)retire();
  assert.equal(check().runtime.colliders,0);assert.equal(d.support.size,0);
  assert.equal(d.loader.hasTraversableChunkAt('town',159,220.9,16),false);
});

test('K05-4 compiled legacy-world registry indexes all current domains in one host', () => {
  const domains = new Set(rawLegacyWorldRegistry.chunks.map((c) => c.domainId));
  const assets = Object.values(rawLegacyWorldRegistry.sharedAssets ?? {});
  assert.equal(realLegacyWorldRegistry.chunks.length, 39, 'original R31 visual skyline plus town-core/street roots compile as independent transactions');
  assert.equal(domains.size, 6);
  const skyline=assets.filter(a=>a.collision.uri==='unresolved://original-r31-visual-only');
  assert.equal(skyline.length,1);assert.equal(skyline[0]!.collision.supportRequired,false);
  assert.equal(assets.length, 52);
  assert.equal(new Set(assets.map((a) => a.assetId)).size, 52);
  assert.ok(rawLegacyWorldRegistry.chunks.every((chunk) => !chunk.assets && chunk.assetIds),
    'compiled chunk references the global immutable asset table, not copied definitions');
  const d = makeDeps();
  d.loader.index(rawLegacyWorldRegistry);
  const report = d.loader.report();
  assert.equal(report.structural.chunks, 39);
  assert.equal(report.structural.assets, 52);
  assert.equal(report.structural.instances, 52);
  assert.ok(report.chunks.every((chunk) => chunk.state === 'indexed'));
});

test('A16 DomainLoader accepts exact registry re-index but rejects chunk identity drift atomically', () => {
  const d = makeDeps();
  const original = miniRegistry({ collisionUri: 'collision/original.json' });
  original.sharedAssetDigests = { [original.chunks[0]!.assets![0]!.assetId]: 'a'.repeat(64) };
  d.loader.index(original);
  assert.doesNotThrow(() => d.loader.index(structuredClone(original)), 'byte-equivalent metadata re-index is idempotent');

  const changedDependencyClosure = structuredClone(original);
  changedDependencyClosure.sharedAssetDigests![original.chunks[0]!.assets![0]!.assetId] = 'b'.repeat(64);
  assert.throws(() => d.loader.index(changedDependencyClosure), /conflicting indexed dependency digest/,
    'same direct asset metadata cannot silently alias a different transitive dependency closure');
  const digestDowngrade = structuredClone(original);
  delete digestDowngrade.sharedAssetDigests;
  assert.throws(() => d.loader.index(digestDowngrade), /missing indexed dependency digest/,
    'a later registry cannot silently downgrade an indexed immutable asset to unknown dependencies');

  const newChunk = structuredClone(original.chunks[0]!);
  newChunk.chunkId = 'would-be-partial-addition';
  newChunk.instances[0]!.chunkId = newChunk.chunkId;
  newChunk.instances[0]!.instanceId = 'would-be-partial-addition/i01';
  const conflictingExisting = structuredClone(original.chunks[0]!);
  conflictingExisting.bounds.max[0] += 1;
  const registry = { ...original, chunks: [newChunk, conflictingExisting] };
  assert.throws(() => d.loader.index(registry), /conflicting indexed chunk id town-core/,
    'reusing a chunk ID for different bounds/placements is an identity conflict, not a stale no-op');
  assert.equal(d.loader.getSlot('would-be-partial-addition'), undefined,
    'all duplicate identities preflight before planner or slot registration mutates');
  assert.equal(d.loader.getSlot('town-core')!.chunk.bounds.max[0], original.chunks[0]!.bounds.max[0],
    'the first indexed registry remains untouched after a conflicting re-index');

  d.planner.register({ owner: 'town', id: 'would-be-partial-addition', revision: 'foreign-seed',
    west: 1, east: 2, south: 1, north: 2, bottomH: 0, topH: 1, staticGeometry: true, coverageRequired: false });
  assert.throws(() => d.loader.index({ ...original, chunks: [newChunk] }), /conflicting planner chunk identity/,
    'a shared planner collision is found before any loader slot is registered');
  assert.equal(d.loader.getSlot('would-be-partial-addition'), undefined);

  const duplicateId = structuredClone(newChunk);
  assert.throws(() => d.loader.index({ ...original, chunks: [newChunk, duplicateId] }), /duplicate chunk id in registry/,
    'duplicate chunk IDs inside one candidate registry fail before either copy is installed');
  assert.equal(d.loader.getSlot('would-be-partial-addition'), undefined);
});

test('A23 DomainLoader exposes only immutable authored portal metadata', () => {
  const d = makeDeps();
  const registry = miniRegistry({ collisionUri: 'collision/portal.json' });
  registry.chunks[0]!.portals = [{ id: 'town-to-sky', toDomain: 'sky', radius: 1.5,
    source: { position: [200, 476, 24], frameId: 'town-frame', roomId: 'plaza', layerId: 'ground' },
    target: { position: [10, 20, 30], frameId: 'sky-frame', roomId: 'landing', layerId: 'upper' } }];
  d.loader.index(registry);
  const portals = d.loader.getPortals('town');
  assert.equal(portals.length, 1);
  assert.deepEqual(portals[0], { portalId: 'town-to-sky', fromDomain: 'town', toDomain: 'sky', radius: 1.5,
    sourceAnchor: { east: 200, north: 476, height: 24, frameId: 'town-frame', roomId: 'plaza', layerId: 'ground' },
    targetFoot: { east: 10, north: 20, height: 30, frameId: 'sky-frame', roomId: 'landing', layerId: 'upper' } });
  portals[0]!.targetFoot.east = 999;
  assert.equal(d.loader.getPortals('town')[0]!.targetFoot.east, 10, 'portal callers cannot mutate indexed metadata');
  assert.deepEqual(d.loader.getPortals('sky'), []);

  const duplicate = structuredClone(registry.chunks[0]!);
  duplicate.chunkId = 'second-town-chunk';
  duplicate.instances[0]!.chunkId = duplicate.chunkId;
  duplicate.instances[0]!.instanceId = 'second-town-chunk/i01';
  assert.throws(() => d.loader.index({ ...registry, chunks: [duplicate] }), /conflicting indexed portal id/,
    'a portal ID already owned by another chunk cannot be shadowed during later index calls');
  assert.equal(d.loader.getSlot('second-town-chunk'), undefined);
});

test('A23 DomainLoader resolves a unique spatial scope and fails closed on conflicting overlaps', () => {
  const d = makeDeps();
  const registry = miniRegistry({ collisionUri: 'collision/scope-resolve.json' });
  registry.chunks[0]!.frameId = 'town-frame';
  registry.chunks[0]!.roomId = 'main';
  registry.chunks[0]!.layerId = 'ground';
  d.loader.index(registry);
  assert.deepEqual(d.loader.getSpatialScopeAt('town', 200, 476, 24),
    { frameId: 'town-frame', roomId: 'main', layerId: 'ground' });
  assert.equal(d.loader.getSpatialScopeAt('town', -1, 476, 24), undefined);
  assert.equal(d.loader.getSpatialScopeAt('town', Number.NaN, 476, 24), undefined);

  const overlap = structuredClone(registry.chunks[0]!);
  overlap.chunkId = 'town-overlap';
  overlap.roomId = 'annex';
  overlap.instances[0]!.chunkId = overlap.chunkId;
  overlap.instances[0]!.instanceId = 'town-overlap/i01';
  d.loader.index({ ...registry, chunks: [overlap] });
  assert.equal(d.loader.getSpatialScopeAt('town', 200, 476, 24), undefined,
    'overlapping chunks with different canonical scopes cannot select a registry-order winner');
});

test('A11 visual-only mounted chunk is not traversal-ready without independent scoped support', async () => {
  const id = 'uw.fixture.visual-only-shell';
  const sidecarUri = 'collision/visual-only-shell.json';
  const d = makeDeps({ sidecars: new Map([[sidecarUri, { schemaVersion: 2, assetId: id, source: 'authored-visual-only',
    frame: { space: 'instance-local', axes: 'ENH' }, floors: [], colliders: [] }]]) });
  const registry = miniRegistry({ collisionUri: sidecarUri });
  const asset = registry.chunks[0]!.assets![0]!;
  const instance = registry.chunks[0]!.instances[0]!;
  asset.assetId = id;
  instance.assetId = id;
  instance.instanceId = `${id}.i01`;
  asset.collision.supportRequired = false;
  d.loader.index(registry);
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted', 'complete empty sidecar allows V mount without inventing S');
  assert.equal(d.loader.hasTraversableChunkAt('town', 200.28, 476.74, 25), false,
    'visual chunk state alone must not mark missing support as traversal-ready');
  const release = d.support.registerSurface({ id: 'independent-ground', domainId: 'town',
    bounds: { west: 198, east: 202, south: 474, north: 479, bottomH: 23.5, topH: 23.5 },
    sample: () => ({ heightH: 23.5, normal: [0, 0, 1] }) });
  assert.equal(d.loader.hasTraversableChunkAt('town', 200.28, 476.74, 25), true,
    'separately registered canonical S makes the same visible region ready');
  d.support.insert({ id: 'blocking-door', canonicalId: 'blocking-door', domainId: 'town', walkable: false,
    footprint: { west: 199.8, east: 200.8, south: 476.2, north: 477.2 }, topH: 25, bottomH: 23.5 });
  assert.equal(d.loader.hasTraversableChunkAt('town', 200.28, 476.74, 25), false,
    'independent S does not bypass a real blocker');
  release();
});

test('A11 legacy front-ridge shell mounts as V-only while route readiness remains closed without mountain S', async () => {
  const assetId = 'uw.mountain.front-ridge.ridge-proxy.01';
  const uri = 'collision/uw.mountain.front-ridge.ridge-proxy.01.visual-only.json';
  const sidecar = JSON.parse(readFileSync(`${B_LEGACY}/${uri}`, 'utf8'));
  const definition = rawLegacyWorldRegistry.sharedAssets?.[assetId] as CompiledAsset;
  assert.equal(definition.collision.uri, uri);
  assert.equal(definition.collision.supportRequired, false);
  assert.deepEqual([sidecar.floors.length, sidecar.colliders.length], [0, 0],
    'the source builder expressly declares a scenic shell, not a mountain floor/wall');
  const d = makeDeps({ sidecars: new Map([[uri, sidecar]]) });
  d.loader.index(rawLegacyWorldRegistry);
  const mounted = await d.loader.mountChunk('front-ridge');
  assert.equal(mounted.state, 'mounted');
  assert.equal(mounted.runtime.sceneEntities, 1, 'visual root is mounted through the shared DomainLoader');
  assert.equal(mounted.runtime.colliders, 0, 'the scenic proxy contributes no fake support');
  assert.equal(d.loader.hasTraversableChunkAt('mountain', 320, 746, 170.84), false,
    'no mountain support provider means no entry readiness, even though the visual shell is mounted');
});

test('A11 north-ridge middle station mounts source-exact S and blocks only authored station solids', async () => {
  const assetId = 'uw.mountain.north-ridge.middle-station.01';
  const uri = 'collision/uw.mountain.north-ridge.middle-station.01.collision.json';
  const sidecar = JSON.parse(readFileSync(`${B_LEGACY}/${uri}`, 'utf8'));
  const definition = rawLegacyWorldRegistry.sharedAssets?.[assetId] as CompiledAsset;
  assert.equal(definition.collision.uri, uri);
  assert.equal(definition.collision.supportRequired, true);

  const source = mountNorthRidgeMiddleStation(new (await import('three')).Group());
  assert.deepEqual(sidecar, source.collisionSidecar,
    'checked-in world ENH sidecar must be the exact output of the same source builder used for visuals');
  assert.equal(sidecar.floors.length, 1);
  assert.equal(sidecar.colliders.length, 52);

  const d = makeDeps({ sidecars: new Map([[uri, sidecar]]) });
  d.loader.index(rawLegacyWorldRegistry);
  const mounted = await d.loader.mountChunk('north-ridge');
  assert.equal(mounted.state, 'mounted');
  assert.equal(mounted.runtime.colliders, 1, 'runtime support count reports walkable floors');
  assert.equal(mounted.runtime.blockers, 52, 'all 52 authored wall/solid boxes are registered separately');
  assert.equal(d.loader.hasTraversableChunkAt('mountain', 440, 520, 146), true,
    'the authored H=140 platform is accepted as real S under the mounted domain');
  assert.equal(d.support.bodyBlocked({ east: 440, north: 520, radius: 0.27, standH: 140, bodyHeight: 1.8, domainId: 'mountain' }), false,
    'boarding centerline stays clear');
  assert.equal(d.support.bodyBlocked({ east: 434.29, north: 516.9, radius: 0.27, standH: 140, bodyHeight: 1.8, domainId: 'mountain' }), true,
    'the authored west shelter wall blocks the same volume the builder uses');
  assert.equal(source.blocked(434.29, 516.9, 140, 0.27), true,
    'the runtime blocker agrees with the source builder at the wall sample');
  assert.equal(d.support.bodyBlocked({ east: 440, north: 525, radius: 0.27, standH: 140, bodyHeight: 1.8, domainId: 'mountain' }), false,
    'outside the station remains clear; no enlarged AABB is substituted');
  source.dispose();
  d.loader.unmountChunk('north-ridge');
  assert.equal(d.support.query({ east: 440, north: 520, heightH: 140.2, maxDrop: 1, domainId: 'mountain' }), null,
    'unload releases the station support lease with its visual chunk');
});

test('A11 north-ridge support adapter samples the canonical continuous mountain height and slope normal', () => {
  const chunk = rawLegacyWorldRegistry.chunks.find(row => row.chunkId === 'north-ridge')!;
  const provider = createNorthRidgeTerrainSupportProvider('north-ridge', {
    west: chunk.bounds.min[0], east: chunk.bounds.max[0], south: chunk.bounds.min[1], north: chunk.bounds.max[1], bottomH: 18, topH: 350,
  });
  const station = provider.sample(440, 520);
  assert.equal(station?.heightH, sampleNorthRidge350(440, 520));
  assert.equal(station?.heightH, 140, 'midstation terrace comes from the source terrain function');
  const slopeProvider = createNorthRidgeTerrainSupportProvider('north-ridge-slope-probe', {
    west: 490, east: 510, south: 510, north: 530, bottomH: 18, topH: 350,
  });
  const slope = slopeProvider.sample(500, 520);
  assert.equal(slope?.heightH, sampleNorthRidge350(500, 520));
  assert.ok(slope && (Math.abs(slope.normal[0]) + Math.abs(slope.normal[1])) > 0,
    'continuous slope returns its sampled source normal rather than a flat tile top');
  assert.equal(provider.sample(600, 520), null, 'outside exact profile domain is not extrapolated');
  const index = new SupportIndex();
  const release = index.registerSurface(slopeProvider);
  assert.equal(index.query({ east: 500, north: 520, heightH: slope!.heightH + 0.1, maxDrop: 0.2, domainId: 'mountain' })?.topH, slope!.heightH);
  release();
  assert.equal(index.query({ east: 500, north: 520, heightH: slope!.heightH + 0.1, maxDrop: 0.2, domainId: 'mountain' }), null,
    'the source provider is removed with its mounted-chunk lease');
});

function miniRegistry(opts: { collisionUri: string; quat?: [number, number, number, number] }): CompiledRegistry {
  return {
    schemaVersion: 1,
    domainId: 'town',
    chunks: [{
      chunkId: 'town-core', domainId: 'town',
      bounds: { min: [1.8, 7.4, 2.88], max: [636.4, 666.3, 56.7] },
      assets: [{
        assetId: 'uw.town.town-core.town-fill-pinewood.01', kind: 'fixed-static', revision: 'r1',
        visual: { lods: [{ level: 0, uri: 'glb/pinewood.glb' }], materialFamily: 'MeshLambertMaterial' },
        collision: { uri: opts.collisionUri, supportRequired: true },
      }],
      instances: [{
        instanceId: 'uw.town.town-core.town-fill-pinewood.01.i01',
        assetId: 'uw.town.town-core.town-fill-pinewood.01',
        domainId: 'town', chunkId: 'town-core',
        transform: { position: [200.28, 476.74, 23.5], rotation: opts.quat ?? [0, 0, 0, 1], scale: [1, 1, 1] },
      }],
    }],
  };
}

test('C-A02 prepared workset abort releases fresh V/S and preserves pre-existing source', async () => {
  const uri = 'collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  const reg = miniRegistry({ collisionUri: uri });
  const other = structuredClone(reg.chunks[0]!);
  other.chunkId = 'town-target';
  other.instances[0]!.chunkId = other.chunkId;
  other.instances[0]!.instanceId = 'target-placement';
  reg.chunks.push(other);
  d.loader.index(reg);
  await d.loader.mountChunk('town-core');
  const sourceS = d.support.size;
  const controller = new AbortController();
  const lease = await d.loader.stageWorkset(['town-core', other.chunkId], controller.signal);
  assert.equal(lease.ready(), true);
  assert.ok(d.support.size > sourceS);
  assert.throws(() => (lease.chunkIds as string[]).push('foreign'));
  controller.abort();
  assert.equal(lease.ready(), false);
  assert.equal(d.support.size, sourceS);
  assert.equal(d.loader.report().runtime.chunks, 1);
  const retry = await d.loader.stageWorkset(['town-core', other.chunkId]);
  assert.equal(retry.ready(), true);
  lease.release();
  assert.equal(retry.ready(), true, 'old handle cannot release a new owner');
  retry.release();
  assert.equal(d.support.size, sourceS);
  d.loader.exitDomain('town');
  assert.equal(d.support.size, 0);
  assert.equal(d.containers.acquireCount, d.containers.releaseCount);
});

test('C-A02 explicit domain exit invalidates workset pins without requiring a stale host release', async () => {
  const uri = 'collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  const stale = await d.loader.stageWorkset(['town-core']);
  assert.equal(stale.ready(), true);
  d.loader.exitDomain('town');
  assert.equal(stale.ready(), false);
  assert.equal(d.support.size, 0);
  const next = await d.loader.stageWorkset(['town-core']);
  stale.release();
  assert.equal(next.ready(), true);
  next.release();
  assert.equal(d.support.size, 0);
  assert.equal(d.containers.acquireCount, d.containers.releaseCount);
});

test('C-A02 abort during preparation cannot leave a late visual or a blocked re-entry', async () => {
  const uri = 'collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  const real = d.containers.load.bind(d.containers);
  let unblock!: () => void, entered!: () => void;
  const wait = new Promise<void>(r => unblock = r);
  const started = new Promise<void>(r => entered = r);
  d.containers.load = async (key, opts) => { entered(); await wait; return real(key, opts); };
  const controller = new AbortController();
  const pending = d.loader.stageWorkset(['town-core'], controller.signal);
  const rejected = assert.rejects(pending, /workset blocked|superseded|abort/i);
  await started;
  controller.abort();
  unblock();
  await rejected;
  assert.equal(d.support.size, 0);
  assert.equal(d.loader.report().runtime.chunks, 0);
  d.containers.load = real;
  const retry = await d.loader.stageWorkset(['town-core']);
  assert.equal(retry.ready(), true);
  retry.release();
  assert.equal(d.support.size, 0);
  assert.equal(d.containers.acquireCount, d.containers.releaseCount);
});

test('R02 real sidecar => mounted with real scene entities and support colliders', async () => {
  const sidecars = new Map([[`collision/uw.town.town-core.town-fill-pinewood.01.collision.json`, pinewoodSidecar]]);
  const d = makeDeps({ sidecars });
  d.loader.index(miniRegistry({ collisionUri: `collision/uw.town.town-core.town-fill-pinewood.01.collision.json` }));
  const r = await d.loader.mountChunk('town-core');
  assert.equal(r.state, 'mounted');
  assert.equal(r.runtime.sceneEntities, 1);
  assert.equal(r.runtime.colliders, 1);
  assert.equal(r.runtime.blockers, 32);
  assert.equal(d.support.size, 33);
  assert.equal(d.support.query({ east: 230, north: 470, heightH: 6, maxDrop: 2 })?.topH, 5.72);
});

test('A34 mounted visual recovery stages the new device generation without duplicating or dropping S', async () => {
  let deviceGeneration = 0;
  const uri = 'collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]),
    resourceIdentity: () => ({ decoderGeneration: 'decoder-r1', backendGeneration: 'webgl2', deviceGeneration }) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  const first = await d.loader.mountChunk('town-core');
  assert.equal(first.state, 'mounted');
  const originalSupportSize = d.support.size;
  const originalResourceKey = d.containers.calls[0];

  deviceGeneration = 1;
  const recovered = await d.loader.refreshMountedResources();
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0]!.state, 'mounted');
  assert.notEqual(d.containers.calls[1], originalResourceKey,
    'a restored graphics device cannot reuse a container keyed to the lost device generation');
  assert.equal(d.support.size, originalSupportSize, 'atomic V rebuild retains the original independently leased S');
  assert.equal(d.containers.acquireCount, d.containers.releaseCount + 1,
    'the replacement V is held once and the previous generation lease is released once');

  deviceGeneration = 2;
  d.containers.load = async () => { throw new Error('restored-generation fetch failure'); };
  const failed = (await d.loader.refreshMountedResources())[0]!;
  assert.equal(failed.state, 'mounted', 'failed generation rebuild retains the prior ready V tier');
  assert.equal(failed.runtime.sceneEntities, recovered[0]!.runtime.sceneEntities);
  assert.equal(d.support.size, originalSupportSize, 'failed generation rebuild leaves source S registered');
});

test('A34 recovery cannot remount an exited domain or publish mixed device generations', async () => {
  let epoch=0;
  const uri='collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
  const d=makeDeps({sidecars:new Map([[uri,pinewoodSidecar]]),resourceIdentity:()=>({deviceGeneration:epoch})});
  const registry=miniRegistry({collisionUri:uri});
  const other=structuredClone(registry.chunks[0]!);other.chunkId='town-second';
  other.instances[0]!.chunkId=other.chunkId;other.instances[0]!.instanceId='second-placement';
  registry.chunks.push(other);d.loader.index(registry);
  await d.loader.mountChunk('town-core');await d.loader.mountChunk(other.chunkId);
  const real=d.containers.load.bind(d.containers);
  let release!:()=>void,started!:()=>void;
  const wait=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>started=r);
  d.containers.load=async(k,o)=>{started();await wait;return real(k,o)};
  epoch=1;const recovering=d.loader.refreshMountedResources();await entered;
  d.loader.exitDomain('town');release();await recovering;
  assert.equal(d.support.size,0);assert.equal(d.loader.report().runtime.chunks,0);
  assert.equal(d.containers.calls.length,3,'second captured chunk never remounts after exit');
  d.containers.load=real;await d.loader.mountChunk('town-core');
  const source=d.support.size;epoch=2;
  d.containers.load=async(k,o)=>{const v=await real(k,o);epoch=3;return v};
  const failed=await d.loader.refreshMountedResources();
  assert.equal(failed[0]?.state,'mounted');assert.match(failed[0]?.error??'',/superseded/);
  assert.equal(d.support.size,source);
  d.containers.load=real;assert.equal((await d.loader.refreshMountedResources())[0]?.state,'mounted');
  d.loader.exitDomain('town');assert.equal(d.support.size,0);
});

test('K06 DomainLoader applies manifest placement room/layer scope to legacy sidecar support', async () => {
  const uri = 'collision/placement-scope-v1.json';
  const id = 'uw.town.town-core.town-fill-pinewood.01';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  const reg = miniRegistry({ collisionUri: uri });
  reg.chunks[0]!.instances[0]!.roomId = 'tavern/main';
  reg.chunks[0]!.instances[0]!.layerId = 'ground';
  d.loader.index(reg);
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted');
  assert.equal(d.support.query({ east: 230, north: 470, heightH: 6, maxDrop: 2, roomId: 'other-room' }), null);
  const hit = d.support.query({ east: 230, north: 470, heightH: 6, maxDrop: 2, roomId: 'tavern/main', layerId: 'ground' });
  assert.equal(hit?.roomId, 'tavern/main');
  assert.equal(hit?.layerId, 'ground');
  assert.equal(d.loader.unmountChunk('town-core'), true);
  assert.equal(d.support.size, 0, 'placement-scoped support is released with its chunk lease');
});

test('A23 traversability gate queries certified support in the unique indexed room/layer scope', async () => {
  const id = 'uw.fixture.scoped-landing';
  const uri = 'collision/scoped-landing.json';
  const empty = { schemaVersion: 2, assetId: id, source: 'scope-gate-fixture', frame: { space: 'instance-local', axes: 'ENH' },
    floors: [], colliders: [] };
  const d = makeDeps({ sidecars: new Map([[uri, empty]]) });
  const registry = miniRegistry({ collisionUri: uri });
  registry.chunks[0]!.roomId = 'atrium';
  registry.chunks[0]!.layerId = 'L2';
  registry.chunks[0]!.assets![0]!.assetId = id;
  registry.chunks[0]!.assets![0]!.collision.supportRequired = false;
  registry.chunks[0]!.instances[0]!.assetId = id;
  registry.chunks[0]!.instances[0]!.instanceId = `${id}.i01`;
  d.loader.index(registry);
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted');
  d.support.registerSurface({ id: 'atrium-l2-exact-floor', domainId: 'town', roomId: 'atrium', layerId: 'L2',
    bounds: { west: 199, east: 201, south: 475, north: 477, bottomH: 24, topH: 24 },
    sample: () => ({ heightH: 24, normal: [0, 0, 1] }) });
  assert.deepEqual(d.loader.getSpatialScopeAt('town', 200, 476, 24), { roomId: 'atrium', layerId: 'L2' });
  assert.equal(d.support.query({ east: 200, north: 476, heightH: 24, maxDrop: 6, domainId: 'town', roomId: 'atrium', layerId: 'L2' })?.topH, 24);
  assert.deepEqual(d.support.bodyBlockingTraversalGates({ east: 200, north: 476, radius: 0.27, standH: 24, domainId: 'town', roomId: 'atrium', layerId: 'L2' }), []);
  assert.deepEqual(d.support.bodyBlockingColliders({ east: 200, north: 476, radius: 0.27, standH: 24, domainId: 'town', roomId: 'atrium', layerId: 'L2' }), []);
  assert.equal(d.loader.hasTraversableChunkAt('town', 200, 476, 24), true,
    'both support and clearance certification use the resolved room/layer rather than another deck');
  const overlap = structuredClone(registry.chunks[0]!);
  overlap.chunkId = 'town-conflicting-scope';
  overlap.roomId = 'annex';
  overlap.instances[0]!.chunkId = overlap.chunkId;
  overlap.instances[0]!.instanceId = 'town-conflicting-scope/i01';
  d.loader.index({ ...registry, chunks: [overlap] });
  assert.equal(d.loader.hasTraversableChunkAt('town', 200, 476, 24), false,
    'a conflicting overlapping frame/room/layer scope closes traversal instead of using registry order');
  assert.equal(d.loader.unmountChunk('town-core'), true);
});

test('R04 blocker-only sidecar is consumed even when supportRequired=false', async () => {
  const uri = 'collision/wall-only.json', id = 'uw.town.town-core.town-fill-pinewood.01';
  const wall = { schemaVersion: 2, assetId: id, source: 'fixture', frame: { space: 'world', axes: 'ENH' },
    floors: [], colliders: [{ min: [2, 2, 0], max: [3, 3, 2] }] };
  const d = makeDeps({ sidecars: new Map([[uri, wall]]) });
  const reg = miniRegistry({ collisionUri: uri });
  reg.chunks[0].assets![0].collision.supportRequired = false;
  d.loader.index(reg);
  const r = await d.loader.mountChunk('town-core');
  assert.equal(r.state, 'mounted');
  assert.equal(r.runtime.colliders, 0);
  assert.equal(r.runtime.blockers, 1);
  assert.equal(d.support.size, 1);
  assert.equal(d.support.bodyBlocked({ east: 2.5, north: 2.5, radius: 0.1, standH: 0, bodyHeight: 1.8 }), true);
});

test('K05-1 root-relative C/D visual URI stays in public namespace', async () => {
  const d = makeDeps();
  const reg = miniRegistry({ collisionUri: 'unresolved://fixture/no-collider' });
  reg.chunks[0].assets![0].visual.lods[0]!.uri = '/models/world-v4/alien/x01/terrain-lod0.glb';
  reg.chunks[0].assets![0].visual.lods[0]!.sha256 = 'a'.repeat(64);
  d.loader.index(reg);
  await d.loader.mountChunk('town-core');
  assert.equal(JSON.parse(d.containers.calls[0]!)[2], `/models/world-v4/alien/x01/terrain-lod0.glb?v=${'a'.repeat(64)}`,
    'root-relative path stays in public namespace and its verified content hash versions the request URL');
});

test('K06-2 repeated visual placements acquire, dispose, and release one lease each', async () => {
  const d = makeDeps();
  const reg = miniRegistry({ collisionUri: 'unresolved://fixture/no-collider' });
  reg.chunks[0].instances.push({ ...reg.chunks[0].instances[0]!, instanceId: 'pinewood-second-placement' });
  d.loader.index(reg);
  await d.loader.mountChunk('town-core');
  assert.equal(d.containers.acquireCount, 2);
  assert.equal(d.loader.unmountChunk('town-core'), true);
  assert.equal(d.containers.disposedCount, 2);
  assert.equal(d.containers.releaseCount, 2);
  assert.deepEqual(d.containers.acquiredKeys, d.containers.releasedKeys,
    'base-resolved ContainerRegistry keys must be balanced for every placement');
});

test('K06-2 active-domain streaming pumps one chunk and gates incomplete coverage', async () => {
  let yields = 0;
  const d = makeDeps({ maxInstancesPerFrame: 2, yieldFrame: async () => { yields++; } });
  d.loader.index(realLegacyWorldRegistry);
  assert.equal(d.containers.calls.length, 0, 'index is metadata-only');
  const report = await d.loader.updateFromFoot({ east: 240, north: 470 }, { activeDomains: new Set(['town']) });
  assert.ok(report.chunks.some((c) => c.state === 'blocked' || c.state === 'mounted'));
  assert.ok(report.chunks.filter((c) => c.chunkId.startsWith('town-')).some((c) => c.state !== 'indexed'));
  assert.ok(report.chunks.filter((c) => !c.chunkId.startsWith('town-')).every((c) => c.state === 'indexed'),
    'inactive domains stay metadata-only');
  assert.equal(d.containers.calls.length > 0, true);
  assert.ok(d.loader.getSlot('town-core')!.mounted, 'the current domain chunk was streamed');
  assert.equal(d.support.bodyBlocked({ east: 240, north: 470, radius: 0.27, standH: 5.6 }), true,
    'an incomplete mounted chunk is gated even if adjacent certified S exists');
  assert.ok(d.support.bodyBlockingTraversalGates({ east: 240, north: 470, radius: 0.27, standH: 5.6 })
    .some((gate) => gate.id === 'domain-loader:town-core'), 'diagnostics identify the exact active coverage gate');
  assert.ok(d.loader.mountStageHistory.length===0 || d.loader.mountStageHistory.every(x=>x.elapsedMs>=0),
    'single-placement chunks do not manufacture intra-chunk yield work');
  d.loader.exitDomain('town');
  assert.equal(d.support.bodyBlocked({ east: 240, north: 470, radius: 0.27, standH: 5.6 }), false,
    'domain exit removes its traversal gates as well as visual and S leases');
});

test('P0 bounded independent chunk mounts let certified birth commit despite a failed remote V/S', async () => {
  let active=0,maxActive=0,releaseRemote!:()=>void,remoteStarted!:()=>void,remoteFinished!:()=>void;
  const remoteGate=new Promise<void>(r=>releaseRemote=r),started=new Promise<void>(r=>remoteStarted=r),finished=new Promise<void>(r=>remoteFinished=r);
  const sidecarFor=(assetId:string)=>({...structuredClone(pinewoodSidecar),assetId});
  const d=makeDeps({maxConcurrentChunkMounts:2,backgroundNonProtectedMounts:true,requireCompleteChunks:new Set(['town-street']),
    fetchSidecar:async(uri)=>{
      active++;maxActive=Math.max(maxActive,active);
      try{if(uri==='collision/remote-fails.json'){remoteStarted();await remoteGate;throw Error('remote endpoint injected failure')}await new Promise(r=>setTimeout(r,10));return uri==='collision/birth.json'?sidecarFor('uw.fixture.birth'):sidecarFor('uw.fixture.queued')}
      finally{active--;if(uri==='collision/remote-fails.json')remoteFinished();}
    }});
  const base=miniRegistry({collisionUri:'collision/birth.json'}).chunks[0]!;
  const birth=structuredClone(base);birth.chunkId='town-street';birth.instances[0]!.chunkId=birth.chunkId;
  birth.assets![0]!.assetId='uw.fixture.birth';birth.instances[0]!.assetId='uw.fixture.birth';
  const remote=structuredClone(base);remote.chunkId='town-core-tavern-captured';remote.instances[0]!.chunkId=remote.chunkId;
  remote.bounds={min:[335,465,0],max:[400,530,50]};
  remote.instances[0]!.instanceId='remote-placement';remote.assets![0]!.assetId='uw.fixture.remote';remote.instances[0]!.assetId='uw.fixture.remote';remote.assets![0]!.collision.uri='collision/remote-fails.json';
  const queued=structuredClone(base);queued.chunkId='town-core-town-fill-east';queued.instances[0]!.chunkId=queued.chunkId;
  queued.bounds={min:[430,465,0],max:[500,530,50]};
  queued.instances[0]!.instanceId='queued-placement';queued.assets![0]!.assetId='uw.fixture.queued';queued.instances[0]!.assetId='uw.fixture.queued';queued.assets![0]!.collision.uri='collision/queued.json';
  d.loader.index({schemaVersion:1,domainId:'town',chunks:[birth,remote,queued]});
  const report=await d.loader.updateFromFoot({east:240,north:470},{activeDomains:new Set(['town'])});
  await started;
  assert.equal(maxActive,2,'independent V/S work is finite and honors the configured chunk cap');
  assert.equal(d.loader.getSlot('town-street')!.state,'mounted','birth V/S committed atomically');
  assert.equal(d.loader.getSlot('town-core-tavern-captured')!.state,'loading','delayed remote V/S is still independent after the required birth commit');
  assert.equal(d.loader.getSlot('town-core-town-fill-east')!.state,'indexed','third transaction waits for the next pump');
  assert.ok(report.chunks.find(c=>c.chunkId==='town-street')?.runtime.sceneEntities);
  assert.equal(d.support.size>0,true,'birth support remains live after the independent remote failure');
  assert.equal(d.loader.hasTraversableChunkAt('town',240,470,6),true,'failure of an unloaded remote transaction cannot revoke certified birth traversal');
  releaseRemote();await finished;
  for(let i=0;i<100&&d.loader.getSlot('town-core-tavern-captured')!.state==='loading';i++)await new Promise(r=>setTimeout(r,0));
  assert.equal(d.loader.getSlot('town-core-tavern-captured')!.state,'blocked','failed remote S blocks only its own region');
  assert.equal(d.loader.hasTraversableChunkAt('town',240,470,6),true,'remote failure after spawn does not revoke birth traversal');
  d.loader.exitDomain('town');assert.equal(d.support.size,0,'domain cancellation releases all committed S leases');
});

test('scenic hint changes only background mount order without forcing residency', async () => {
  const d=makeDeps({maxConcurrentChunkMounts:2,backgroundNonProtectedMounts:true,requireCompleteChunks:new Set(['town-street'])});
  const base=miniRegistry({collisionUri:'collision/birth.json'}).chunks[0]!;
  const chunks=[
    ['town-street',base.bounds],
    ['town-core-town-fill-east',{min:[335,465,0],max:[400,530,50]}],
    ['town-skyline',{min:[430,465,0],max:[500,530,50]}],
  ].map(([id,bounds])=>{
    const c=structuredClone(base);
    c.chunkId=id as string;
    c.bounds=bounds as typeof c.bounds;
    c.instances[0]!.chunkId=c.chunkId;
    c.instances[0]!.instanceId=c.chunkId+'.i01';
    return c;
  });
  d.loader.index({schemaVersion:1,domainId:'town',chunks});
  const mounts:string[]=[];
  d.loader.mountChunk=async chunkId=>{mounts.push(chunkId);return d.loader.report().chunks.find(c=>c.chunkId===chunkId)!;};
  const foot={east:240,north:470},activeDomains=new Set(['town']);
  await d.loader.updateFromFoot(foot,{activeDomains,firstBackgroundChunkId:'town-skyline'});
  assert.deepEqual(mounts,['town-street','town-skyline']);
  mounts.length=0;
  await d.loader.updateFromFoot(foot,{activeDomains,firstBackgroundChunkId:'other-domain'});
  assert.deepEqual(mounts,['town-street','town-core-town-fill-east']);
});

test('stream cancellation checks only pending mounts and preserves predicted and protected coverage', async () => {
  const near={east:240,north:470},far={east:4e9,north:470};
  for(const mode of ['predicted','protected','obsolete','inactive'] as const){
    let finish!:()=>void,started!:()=>void;
    const gate=new Promise<void>(r=>finish=r),entered=new Promise<void>(r=>started=r);
    const d=makeDeps({fetchSidecar:async()=>{started();await gate;return pinewoodSidecar;}});
    d.loader.index(miniRegistry({collisionUri:'collision/slow.json'}));
    const activeDomains=new Set(['town']);
    const first=d.loader.updateFromFoot(near,{activeDomains});
    await entered;
    const slot=d.loader.getSlot('town-core')!;
    const controller=slot.inFlight!;
    assert.ok(controller);
    let observations=0;
    const observe=d.planner.observeChunk.bind(d.planner);
    d.planner.observeChunk=(...args)=>{observations++;return observe(...args);};
    const fullObserve=d.planner.observe;
    d.planner.observe=()=>{throw Error('obsolete-mount cancellation must not replan the world');};
    try{
      assert.equal(d.loader.updateFromFoot(far,{activeDomains:mode==='inactive'?new Set(['other']):activeDomains,
        predictedFeet:mode==='predicted'?[{...near,domainId:'town'}]:[],
        protectedChunkIds:mode==='protected'||mode==='inactive'?new Set(['town-core']):undefined}),first);
      assert.equal(controller.signal.aborted,mode==='obsolete'||mode==='inactive');
      assert.equal(observations,mode==='predicted'?2:mode==='obsolete'?1:0);
    }finally{d.planner.observe=fullObserve;finish();await first;}
    assert.equal(d.loader.getSlot('town-core')!.inFlight,undefined);
    d.loader.exitDomain('town');assert.equal(d.support.size,0);
  }
});

test('A11 overlapping unloaded chunk gate yields to exact S leased by a different chunk only', () => {
  const support = new SupportIndex();
  const floor = { id: 'town-core-floor', canonicalId: 'town-core-floor', domainId: 'town', chunkId: 'town-core',
    footprint: { west: 10, east: 12, south: 10, north: 12 }, topH: 5, bottomH: 4.8,
    walkable: true };
  support.insert(floor);
  support.setTraversalGate({ id: 'domain-loader:town-street', west: 0, east: 20, south: 0, north: 20,
    bottomH: 0, topH: 20 });
  const q = { east: 11, north: 11, radius: 0.27, standH: 5, domainId: 'town' };
  assert.equal(support.bodyBlocked(q), false,
    'exact S from a separate mounted chunk prevents an oversized overlapping gate from blocking valid ground');
  support.remove(floor.id);
  assert.equal(support.bodyBlocked(q), true, 'no exact S remains fail-closed inside the unavailable chunk bounds');
  support.insert({ ...floor, chunkId: 'town-street' });
  assert.equal(support.bodyBlocked(q), true, 'the gated chunk cannot self-certify its incomplete coverage');
});

test('A22 dual-domain current-foot protection uses each domain frame instead of target world coordinates', async () => {
  const d = makeDeps();
  const source = miniRegistry({ collisionUri: 'unresolved://fixture/source' });
  const target = structuredClone(source);
  for (const [registry, domain, chunkId, frameId, roomId, west] of [
    [source, 'domain-source', 'source-scope', 'frame-source', 'source-room', 4_000_000_000],
    [target, 'domain-target', 'target-scope', 'frame-target', 'target-room', 4_000_000_000],
  ] as const) {
    registry.domainId = domain;
    const chunk = registry.chunks[0]!;
    chunk.chunkId = chunkId; chunk.domainId = domain;
    chunk.bounds = { min: [west, 0, 0], max: [west + 100, 100, 40] };
    chunk.frameId = frameId; chunk.roomId = roomId; chunk.layerId = 'L0';
    for (const instance of chunk.instances) {
      instance.chunkId = chunkId; instance.domainId = domain; instance.instanceId = `${chunkId}/instance`;
    }
  }
  d.loader.index(source); d.loader.index(target);
  await d.loader.mountChunk('source-scope');
  await d.loader.mountChunk('target-scope');
  assert.ok(d.loader.getSlot('source-scope')!.mounted);
  assert.equal(d.planner.observe({ east: 0, north: 20, height: 12, frameId: 'frame-source', roomId: 'source-room', layerId: 'L0' },
    new Set(['domain-source']))[0]?.tier, 'unloaded');
  await d.loader.updateFromFoot({ east: 4_000_000_050, north: 20, height: 12, frameId: 'frame-target', roomId: 'target-room', layerId: 'L0' }, {
    activeDomains: new Set(['domain-source', 'domain-target']),
    domainFeet: new Map([
      ['domain-source', { east: 0, north: 20, height: 12, frameId: 'frame-source', roomId: 'source-room', layerId: 'L0' }],
      ['domain-target', { east: 4_000_000_050, north: 20, height: 12, frameId: 'frame-target', roomId: 'target-room', layerId: 'L0' }],
    ]),
  });
  assert.equal(!!d.loader.getSlot('source-scope')!.mounted, false, JSON.stringify({
    state: d.loader.getSlot('source-scope')!.state,
    targetMounted: !!d.loader.getSlot('target-scope')!.mounted,
  }));
  assert.ok(d.loader.getSlot('target-scope')!.mounted, 'the target chunk remains current and resident');
  d.loader.exitDomain('domain-source'); d.loader.exitDomain('domain-target');
});

test('A15 DomainLoader replaces only its own traversal gates and preserves other owners', async () => {
  const d = makeDeps();
  d.loader.index(realLegacyWorldRegistry);
  d.support.setTraversalGate({ id: 'other-owner:closed-frontier', west: 900, east: 910,
    south: 900, north: 910, bottomH: -10, topH: 100 });
  await d.loader.updateFromFoot({ east: 240, north: 470 }, { activeDomains: new Set(['town']) });
  assert.equal(d.support.bodyBlocked({ east: 905, north: 905, radius: 0.1, standH: 0 }), true,
    'the domain loader must not erase a separately-owned closed frontier gate');
  d.loader.exitDomain('town');
  assert.equal(d.support.bodyBlocked({ east: 905, north: 905, radius: 0.1, standH: 0 }), true,
    'domain exit removes its gates but leaves the independent gate intact');
});

test('R04 repeated placements have unique canonical IDs and independent unmount', () => {
  const sidecar = parseCollisionSidecar(pinewoodSidecar, 'uw.town.town-core.town-fill-pinewood.01');
  const a = toSupportColliders(sidecar, 'placement-a'), b = toSupportColliders(sidecar, 'placement-b');
  const support = new SupportIndex();
  support.insert(a.floors[0]); support.insert(b.floors[0]);
  assert.notEqual(a.floors[0].canonicalId, b.floors[0].canonicalId);
  assert.equal(a.floors[0].sourceCanonicalId, b.floors[0].sourceCanonicalId);
  assert.equal(support.size, 2);
  assert.equal(support.remove(a.floors[0].id), true);
  assert.equal(support.size, 1);
  assert.equal(support.findByCanonical(a.floors[0].sourceCanonicalId!)?.id, b.floors[0].id);
});

test('A15 support collider IDs reject cross-owner replacement but allow same-placement state updates', () => {
  const support = new SupportIndex();
  const original = { id: 'shared-collider-id', canonicalId: 'asset:door-leaf', sourceCanonicalId: 'asset',
    domainId: 'sky', chunkId: 'sky-east', instanceId: 'door-placement-a', roomId: 'entry', layerId: 'ground',
    footprint: { west: 0, east: 1, south: 0, north: 1 }, topH: 2, bottomH: 0, walkable: false };
  support.insert(original);
  assert.throws(() => support.insert({ ...original, domainId: 'town', chunkId: 'town-core',
    instanceId: 'unrelated-placement', topH: 99 }), /support collider identity conflict/,
  'an unrelated domain/placement cannot steal an existing collider lease by reusing its ID');
  assert.throws(() => support.insert({ ...original, id: 'second-collider-id', topH: 99 }),
    /support canonical identity conflict/,
  'a second collider cannot shadow the canonical lookup of an existing placement');
  assert.equal(support.bodyBlocked({ east: 0.5, north: 0.5, radius: 0.1, standH: 0, domainId: 'sky' }), true,
    'rejected collision leaves the original blocker queryable');
  support.insert({ ...original, footprint: { west: 2, east: 3, south: 2, north: 3 } });
  assert.equal(support.bodyBlocked({ east: 0.5, north: 0.5, radius: 0.1, standH: 0, domainId: 'sky' }), false,
    'same canonical placement can still atomically replace a dynamic geometry state');
  assert.equal(support.bodyBlocked({ east: 2.5, north: 2.5, radius: 0.1, standH: 0, domainId: 'sky' }), true);
  assert.equal(support.size, 1);
});

test('K06 room/layer placement scope binds legacy unscoped sidecars without overriding sidecar subscopes', () => {
  const sidecar = parseCollisionSidecar({
    schemaVersion: 2, assetId: 'uw.fixture.house', source: 'room-scope-fixture',
    frame: { space: 'world', axes: 'ENH' },
    floors: [
      { min: [0, 0, 0], max: [2, 2, 0.2] },
      { min: [3, 0, 3], max: [5, 2, 3.2], roomId: 'private-room', layerId: 'mezzanine' },
    ], colliders: [],
  }, 'uw.fixture.house');
  const resolved = toSupportColliders(sidecar, 'house-east-placement', undefined,
    { roomId: 'house-east', layerId: 'ground' });
  assert.deepEqual([resolved.floors[0]!.roomId, resolved.floors[0]!.layerId], ['house-east', 'ground']);
  assert.deepEqual([resolved.floors[1]!.roomId, resolved.floors[1]!.layerId], ['private-room', 'mezzanine'],
    'explicit per-surface rooms/layers remain more specific than placement fallback');

  const support = new SupportIndex(); resolved.floors.forEach((floor) => support.insert(floor));
  const outsideRoom = support.query({ east: 1, north: 1, heightH: 1, maxDrop: 2, roomId: 'other-room' });
  assert.equal(outsideRoom, null, 'placement-scoped support cannot leak into another room');
  const houseFloor = support.query({ east: 1, north: 1, heightH: 1, maxDrop: 2, roomId: 'house-east', layerId: 'ground' });
  assert.equal(houseFloor?.colliderId, resolved.floors[0]!.id);
  const mezzanine = support.query({ east: 4, north: 1, heightH: 4, maxDrop: 2, roomId: 'private-room', layerId: 'mezzanine' });
  assert.equal(mezzanine?.colliderId, resolved.floors[1]!.id);
});

test('R02 unresolved sidecar => visible but BLOCKED, NO support, never walkable', async () => {
  const d = makeDeps();
  d.loader.index(miniRegistry({ collisionUri: 'unresolved://legacy-collision/uw.x' }));
  const r = await d.loader.mountChunk('town-core');
  assert.equal(r.state, 'blocked', 'visible but explicitly not traversable');
  assert.ok(r.blocked.some((b) => b.includes('unresolved')));
  assert.equal(r.runtime.sceneEntities, 1, 'visual is mounted so the world is visible');
  assert.equal(r.runtime.colliders, 0, 'but it grants no walkable footing');
  assert.equal(d.support.size, 0);
});

test('R02 missing sidecar file => blocked, not silently skipped', async () => {
  const d = makeDeps();
  d.loader.index(miniRegistry({ collisionUri: 'collision/missing.collision.json' }));
  const r = await d.loader.mountChunk('town-core');
  assert.equal(r.state, 'blocked');
  assert.ok(r.blocked.some((b) => b.includes('not found')));
  assert.equal(r.runtime.colliders, 0);
});

test('A15 parsed sidecar cache is bounded and evicts least-recently-used resolved entries', async () => {
  let fetches = 0;
  const assetIds = new Map<string, string>();
  const d = makeDeps({ fetchSidecar: async (_uri, _baseUrl) => {
    fetches++;
    return { ...pinewoodSidecar, assetId: assetIds.get(_uri) };
  } });
  const resolveSupport = (d.loader as unknown as { resolveSupport: (
    asset: CompiledAsset, instanceId: string, transform: CompiledRegistry['chunks'][number]['instances'][number]['transform'],
    scope?: { domainId?: string; roomId?: string; layerId?: string }, baseUrl?: string,
  ) => Promise<unknown> }).resolveSupport.bind(d.loader);
  const cache = (d.loader as unknown as { sidecarCache: Map<string, { settled: boolean }> }).sidecarCache;
  const base = miniRegistry({ collisionUri: 'collision/cache-0.json' }).chunks[0]!.assets![0]!;
  const transform = miniRegistry({ collisionUri: 'collision/cache-0.json' }).chunks[0]!.instances[0]!.transform;
  for (let i = 0; i < 70; i++) {
    const asset = structuredClone(base);
    asset.assetId = `uw.test.cache.asset-${i}`;
    asset.collision.uri = `collision/cache-${i}.json`;
    assetIds.set(asset.collision.uri, asset.assetId);
    await resolveSupport(asset, `uw.test.cache.instance-${i}`, transform, { domainId: 'town' });
  }
  assert.equal(fetches, 70);
  assert.equal(cache.size, 64, 'resolved parsed sidecars are retained only within the fixed cache budget');
  assert.equal([...cache.values()].every((entry) => entry.settled), true);

  const first = structuredClone(base);
  first.assetId = 'uw.test.cache.asset-0';
  first.collision.uri = 'collision/cache-0.json';
  assetIds.set(first.collision.uri, first.assetId);
  await resolveSupport(first, 'uw.test.cache.instance-0-revisit', transform, { domainId: 'town' });
  assert.equal(fetches, 71, 'least-recently-used resolved sidecar was evicted and is fetched again');
  assert.equal(cache.size, 64);
});

test('A16 each indexed registry retains its own sidecar resource root', async () => {
  const calls: Array<{ uri: string; baseUrl?: string }> = [];
  const d = makeDeps({ fetchSidecar: async (uri, baseUrl) => {
    calls.push({ uri, baseUrl });
    const assetId = uri.includes('crater')
      ? 'uw.crater.fixture.crater-floor'
      : 'uw.town.town-core.town-fill-pinewood.01';
    return { ...pinewoodSidecar, assetId };
  } });
  const town = miniRegistry({ collisionUri: 'collision/town.json' });
  town.sidecarBaseUrl = 'https://assets.example.test/town';
  const crater = structuredClone(town);
  crater.domainId = 'crater';
  crater.sidecarBaseUrl = 'https://assets.example.test/crater';
  const chunk = crater.chunks[0]!;
  const originalAssetId = chunk.assets![0]!.assetId;
  const craterAssetId = 'uw.crater.fixture.crater-floor';
  chunk.domainId = 'crater';
  chunk.chunkId = 'crater-core';
  chunk.assets![0]!.assetId = craterAssetId;
  chunk.assets![0]!.collision.uri = 'collision/crater.json';
  chunk.instances[0]!.domainId = 'crater';
  chunk.instances[0]!.chunkId = 'crater-core';
  chunk.instances[0]!.instanceId = 'uw.crater.fixture.crater-floor.i01';
  chunk.instances[0]!.assetId = craterAssetId;
  assert.notEqual(originalAssetId, craterAssetId);

  d.loader.index(town);
  d.loader.index(crater);
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted');
  assert.equal((await d.loader.mountChunk('crater-core')).state, 'mounted');
  assert.deepEqual(calls, [
    { uri: 'collision/town.json', baseUrl: 'https://assets.example.test/town' },
    { uri: 'collision/crater.json', baseUrl: 'https://assets.example.test/crater' },
  ], 'indexing a later package must not redirect earlier collision resources');
  assert.equal(d.loader.unmountChunk('town-core'), true);
  assert.equal(d.loader.unmountChunk('crater-core'), true);
  assert.equal(d.support.size, 0, 'both package S leases are released independently');
});

test('R02 hot-swap keeps old tier until new is ready, then atomically replaces', async () => {
  const uri = `collision/uw.town.town-core.town-fill-pinewood.01.collision.json`;
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index({
    ...miniRegistry({ collisionUri: uri }),
    chunks: [{
      ...miniRegistry({ collisionUri: uri }).chunks[0],
      assets: [{
        ...miniRegistry({ collisionUri: uri }).chunks[0].assets![0],
        visual: { lods: [
          { level: 0, uri: 'glb/pinewood-l0.glb' },
          { level: 1, uri: 'glb/pinewood-l1.glb' },
        ], materialFamily: 'MeshLambertMaterial' },
      }],
    }],
  });
  const first = await d.loader.mountChunk('town-core', { lod: 0 });
  assert.equal(first.runtime.lod, 0);
  assert.equal(d.support.size, 33);
  const stableSupport = d.loader.getSlot('town-core')!.mounted!.colliders;
  const swapped = await d.loader.mountChunk('town-core', { lod: 1 });
  assert.equal(swapped.runtime.lod, 1);
  assert.equal(swapped.runtime.sceneEntities, 1);
  assert.equal(d.support.size, 33, 'no collider leak on swap');
  assert.equal(d.loader.getSlot('town-core')!.mounted!.colliders, stableSupport,
    'visual LOD swaps retain the independent S array');
});

test('A15 failed collision commit restores the mounted source visuals and S', async () => {
  const uri = 'collision/atomic-source.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted');
  const slot = d.loader.getSlot('town-core')! as unknown as { mounted: Record<string, unknown>; state: string };
  const previous = slot.mounted;
  const previousRoot = (previous.roots as Entity[])[0]!;
  const beforeSupport = d.support.size;
  const beforeFloor = d.support.query({ east: 230, north: 470, heightH: 6, maxDrop: 2 });

  const blocker = {
    id: 'failed-stage-blocker', canonicalId: 'failed-stage-blocker',
    footprint: { west: 1, east: 2, south: 1, north: 2 }, topH: 1, bottomH: 0, walkable: false,
  };
  const duplicateSurface = {
    id: 'already-owned-surface', domainId: 'town',
    bounds: { west: 1, east: 2, south: 1, north: 2, bottomH: 0, topH: 1 },
    sample: () => null,
  };
  const externalRelease = d.support.registerSurface(duplicateSurface);
  const stage = {
    chunkId: 'town-core', lod: 1, roots: [new Entity('failed-next-tier')], entities: [],
    colliders: [blocker], supportSurfaces: [duplicateSurface], surfaceLeases: [], loads: [],
  };
  const loaderInternal = d.loader as unknown as {
    atomicSwap: (target: unknown, candidate: unknown, generation: number) => void;
    rollback: (candidate: unknown) => void;
  };
  assert.throws(() => loaderInternal.atomicSwap(slot, stage, 99), /already registered/);
  loaderInternal.rollback(stage);

  assert.equal(slot.mounted, previous, 'the failed commit must not replace the mounted tier');
  assert.equal(slot.state, 'mounted');
  assert.equal(previousRoot.parent, (d.loader as unknown as { sceneRoot: Entity }).sceneRoot);
  assert.equal(d.support.size, beforeSupport, 'failed staged blockers must be removed');
  assert.equal(d.support.query({ east: 230, north: 470, heightH: 6, maxDrop: 2 })?.colliderId, beforeFloor?.colliderId,
    'the exact source floor remains queryable');
  externalRelease();
});

test('A15 collision commit conflict rollback never releases the conflicting owner lease', async () => {
  const uri = 'collision/atomic-owner-source.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  assert.equal((await d.loader.mountChunk('town-core')).state, 'mounted');
  const slot = d.loader.getSlot('town-core')! as unknown as { mounted: Record<string, unknown>; state: string };
  const previous = slot.mounted;
  const beforeSupport = d.support.size;
  const external = { id: 'externally-owned-id', canonicalId: 'external:wall', sourceCanonicalId: 'external',
    domainId: 'sky', chunkId: 'sky-east', instanceId: 'external-placement', roomId: 'hall', layerId: 'ground',
    footprint: { west: 40, east: 41, south: 40, north: 41 }, topH: 2, bottomH: 0, walkable: false };
  d.support.insert(external);
  const stage = { chunkId: 'town-core', lod: 1, roots: [new Entity('conflicting-tier')], entities: [],
    colliders: [{ ...external, domainId: 'town', chunkId: 'town-core', instanceId: 'town-placement' }],
    supportSurfaces: [], surfaceLeases: [], loads: [] };
  const internals = d.loader as unknown as {
    atomicSwap: (target: unknown, candidate: unknown, generation: number) => void;
    rollback: (candidate: unknown) => void;
  };
  assert.throws(() => internals.atomicSwap(slot, stage, 101), /support collider identity conflict/);
  internals.rollback(stage);
  assert.equal(slot.mounted, previous, 'source tier remains the mounted tier');
  assert.equal(d.support.size, beforeSupport + 1, 'the failed stage leaves only original S plus the independent owner');
  assert.equal(d.support.bodyBlocked({ east: 40.5, north: 40.5, radius: 0.1, standH: 0, domainId: 'sky' }), true,
    'failed rollback cannot remove the colliding external owner entry');
  assert.equal(d.support.bodyBlocked({ east: 230, north: 470, radius: 0.1, standH: 5.5, domainId: 'town' }), true,
    'restored source S remains queryable');
});

test('R02 unmount + re-entry has no scene/support leak', async () => {
  const uri = `collision/uw.town.town-core.town-fill-pinewood.01.collision.json`;
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  for (let i = 0; i < 3; i++) {
    const r = await d.loader.mountChunk('town-core');
    assert.equal(r.state, 'mounted');
    assert.equal(d.support.size, 33);
    assert.equal(d.loader.getSlot('town-core')!.mounted!.roots.length, 1);
    d.loader.unmountChunk('town-core');
    assert.equal(d.support.size, 0);
  }
});

test('A60 authored town-walk shards mount, retire and reload without duplicating the original S lease', async () => {
  const chunks = realLegacyWorldRegistry.chunks.filter(c => c.chunkId === 'town-street'
    || c.chunkId.startsWith('town-street-') && c.chunkId !== 'town-street-props');
  const primary = chunks.find(c => c.chunkId === 'town-street')!;
  const collisionUri = primary.assets?.[0]?.collision?.uri;
  assert.equal(chunks.length, 13, 'the compiled runtime has the 13 authored town-walk roots');
  assert.ok(collisionUri && !collisionUri.startsWith('unresolved://'));
  const sidecar = JSON.parse(readFileSync(`${B_LEGACY}/${collisionUri}`, 'utf8'));
  const d = makeDeps({ sidecars: new Map([[collisionUri, sidecar]]) });
  d.loader.index({ ...realLegacyWorldRegistry, chunks });

  const firstPrimary = await d.loader.mountChunk('town-street');
  assert.equal(firstPrimary.state, 'mounted');
  const canonicalSupport = d.support.size;
  assert.ok(canonicalSupport > 0, 'the canonical town-street S lease is live');
  assert.equal(d.loader.getSlot('town-street')!.mounted!.roots[0]!.name,
    'uw.town.town-street.original-town-walk.01.i01');

  for (const chunk of chunks.filter(c => c.chunkId !== 'town-street')) {
    for (let cycle = 0; cycle < 3; cycle++) {
      const mounted = await d.loader.mountChunk(chunk.chunkId);
      assert.equal(mounted.state, 'mounted', `${chunk.chunkId} cycle ${cycle} mounts independently`);
      assert.equal(d.support.size, canonicalSupport, `${chunk.chunkId} never duplicates canonical S`);
      assert.equal(d.loader.getSlot(chunk.chunkId)!.mounted!.roots[0]!.name, chunk.instances[0]!.instanceId);
      assert.equal(d.loader.unmountChunk(chunk.chunkId), true);
      assert.equal(d.support.size, canonicalSupport, `${chunk.chunkId} retirement preserves canonical S`);
      assert.equal(d.loader.getSlot(chunk.chunkId)!.mounted, undefined);
    }
  }

  const cancelledChunk = chunks.find(c => c.chunkId === 'town-street-lighthouse-242')!;
  const originalLoad = d.containers.load.bind(d.containers);
  let signalStarted!: () => void, releaseLoad!: () => void;
  const started = new Promise<void>(resolve => { signalStarted = resolve; });
  const gate = new Promise<void>(resolve => { releaseLoad = resolve; });
  let gateFirstRequest = true;
  d.containers.load = async (key, options) => {
    if (key.assetId === cancelledChunk.assets![0]!.assetId && gateFirstRequest) {
      gateFirstRequest = false; signalStarted(); await gate;
    }
    return originalLoad(key, options);
  };
  const cancelledMount = d.loader.mountChunk(cancelledChunk.chunkId);
  await started;
  assert.equal(d.loader.unmountChunk(cancelledChunk.chunkId), true,
    'moving out during decode invalidates the stale shard transaction');
  releaseLoad();
  assert.equal((await cancelledMount).state, 'unloaded');
  assert.equal(d.support.size, canonicalSupport, 'cancelled visual-only shard never changes S');
  assert.equal((await d.loader.mountChunk(cancelledChunk.chunkId)).state, 'mounted',
    'the same shard retries successfully after cancellation');
  assert.equal(d.support.size, canonicalSupport);
  d.loader.unmountChunk(cancelledChunk.chunkId);

  assert.equal(d.loader.unmountChunk('town-street'), true);
  assert.equal(d.support.size, 0, 'only retiring the canonical owner releases original S');
  assert.equal((await d.loader.mountChunk('town-street')).state, 'mounted', 'canonical V/S can be reloaded');
  assert.equal(d.support.size, canonicalSupport);
  d.loader.exitDomain('town');
  assert.equal(d.support.size, 0);
  assert.equal(d.containers.acquireCount, d.containers.releaseCount,
    'every shard container lease is balanced after domain exit');
});

test('A15 external mount cancellation listener is detached after a successful transaction', async () => {
  const uri = 'collision/external-abort-lease.json';
  const d = makeDeps({ sidecars: new Map([[uri, pinewoodSidecar]]) });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  const listeners = new Set<EventListenerOrEventListenerObject>();
  const signal = {
    aborted: false,
    addEventListener(_type: string, listener: EventListenerOrEventListenerObject) { listeners.add(listener); },
    removeEventListener(_type: string, listener: EventListenerOrEventListenerObject) { listeners.delete(listener); },
  } as unknown as AbortSignal;
  assert.equal((await d.loader.mountChunk('town-core', { signal })).state, 'mounted');
  assert.equal(listeners.size, 0, 'settled mount must not retain a listener on a caller-owned long-lived signal');
  d.loader.unmountChunk('town-core');
});

test('R02 cancel a load before sidecar resolves keeps old tier and restores neutral residency', async () => {
  const uri = `collision/uw.town.town-core.town-fill-pinewood.01.collision.json`;
  let releaseSidecar: (() => void) | undefined;
  const gate = new Promise<void>((r) => { releaseSidecar = r; });
  const d = makeDeps({
    sidecars: new Map([[uri, pinewoodSidecar]]),
  });
  d.loader.index(miniRegistry({ collisionUri: uri }));
  // Wrap fetch to gate the sidecar resolution (first mount only).
  const loaderAny = d.loader as unknown as { fetchSidecar: (u: string) => Promise<unknown> };
  const original = loaderAny.fetchSidecar.bind(d.loader);
  let first = true;
  loaderAny.fetchSidecar = async (u: string) => {
    if (first) { first = false; await gate; }
    return original(u);
  };
  const ac = new AbortController();
  const mounting = d.loader.mountChunk('town-core', { signal: ac.signal });
  ac.abort();
  releaseSidecar?.();
  const r = await mounting;
  assert.equal(r.state, 'unloaded');
  assert.equal(d.support.size, 0);
});

test('C-A02 shared collision transport survives one consumer abort and retires the last', async () => {
  const uri = 'collision/shared-cancel.json';
  const requests: { signal?: AbortSignal; resolve: (value: unknown) => void }[] = [];
  const d = makeDeps({ fetchSidecar: (_uri, _base, signal) => new Promise(resolve => requests.push({signal, resolve})) });
  const reg = miniRegistry({collisionUri:uri});
  const second = structuredClone(reg.chunks[0]!);
  second.chunkId = 'other'; second.instances[0]!.chunkId = 'other'; second.instances[0]!.instanceId = 'other-i';
  reg.chunks.push(second); d.loader.index(reg);
  const waitFor = async (predicate: () => boolean) => {
    for (let i=0; i<100 && !predicate(); i++) await new Promise(r=>setTimeout(r,1));
    assert.ok(predicate(), 'condition not reached');
  };
  const first = new AbortController();
  const mounting = d.loader.mountChunk('town-core', {signal:first.signal});
  const other = d.loader.mountChunk('other');
  await waitFor(()=>requests.length===1 && d.containers.acquireCount===2);
  first.abort();
  assert.equal((await mounting).state,'unloaded');
  assert.equal(requests[0]!.signal?.aborted,false);
  assert.equal(d.containers.releaseCount,1);
  requests[0]!.resolve(pinewoodSidecar);
  assert.equal((await other).state,'mounted');
  d.loader.exitDomain('town');
  assert.equal(d.support.size,0);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);

  // Use an uncached identity for a transport that deliberately ignores abort.
  const retryReg = miniRegistry({collisionUri:'collision/late-cancel.json'});
  retryReg.chunks[0]!.chunkId='late'; retryReg.chunks[0]!.assets![0]!.assetId='late-asset';
  retryReg.chunks[0]!.instances[0]!.chunkId='late'; retryReg.chunks[0]!.instances[0]!.instanceId='late-i';
  retryReg.chunks[0]!.instances[0]!.assetId='late-asset';
  d.loader.index(retryReg);
  const late = d.loader.mountChunk('late');
  await waitFor(()=>requests.length===2);
  d.loader.unmountChunk('late');
  assert.equal((await late).state,'unloaded');
  assert.equal(requests[1]!.signal?.aborted,true);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
  const fresh = d.loader.mountChunk('late');
  await waitFor(()=>requests.length===3);
  requests[1]!.resolve({...pinewoodSidecar, assetId:'late-asset', floors:[], colliders:[]});
  requests[2]!.resolve({...pinewoodSidecar, assetId:'late-asset'});
  assert.equal((await fresh).state,'mounted');
  assert.ok(d.support.size>0);
  d.loader.exitDomain('town');
  assert.equal(d.support.size,0);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
});

test('C-A02 pinned collision bytes honour last consumer abort and require fresh verified bytes', async () => {
  const uri='collision/pinned-cancel.json';
  const bytes = new TextEncoder().encode(JSON.stringify(pinewoodSidecar)).buffer;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b=>b.toString(16).padStart(2,'0')).join('');
  const requests: {signal?:AbortSignal; uri:string; resolve:(value:ArrayBuffer)=>void}[]=[];
  const d=makeDeps({fetchSidecarBytes:(uri,_base,signal)=>new Promise(resolve=>requests.push({uri,signal,resolve}))});
  const reg=miniRegistry({collisionUri:uri});
  Object.assign(reg.chunks[0]!.assets![0]!.collision,{sha256:hash,byteLength:bytes.byteLength});
  d.loader.index(reg);
  const waitFor=async (n:number)=>{
    for(let i=0;i<100 && requests.length<n;i++)await new Promise(r=>setTimeout(r,1));
    assert.equal(requests.length,n);
  };
  const ac=new AbortController();
  const old=d.loader.mountChunk('town-core',{signal:ac.signal});
  await waitFor(1);ac.abort();
  assert.equal((await old).state,'unloaded');
  assert.equal(requests[0]!.signal?.aborted,true);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
  const fresh=d.loader.mountChunk('town-core');
  await waitFor(2);
  assert.match(requests[1]!.uri,new RegExp(hash));
  requests[0]!.resolve(new ArrayBuffer(1));
  requests[1]!.resolve(bytes);
  assert.equal((await fresh).state,'mounted');
  d.loader.exitDomain('town');
  assert.equal(d.support.size,0);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
});

test('C-A02 obstacle-only sidecar cannot satisfy required floor readiness', async () => {
  const uri='collision/obstacle-only.json';
  const reg=miniRegistry({collisionUri:uri});
  const assetId=reg.chunks[0]!.assets![0]!.assetId;
  const d=makeDeps({sidecars:new Map([[uri,{
    schemaVersion:2, assetId, source:'fixture', frame:{space:'world',axes:'ENH'},
    floors:[],colliders:[],obstacles:[{id:'wall',vertices:[[200,476,20],[200,477,20],[200,476,24]],triangles:[[0,1,2]]}],
  }]])});
  d.loader.index(reg);
  const report=await d.loader.mountChunk('town-core',{requireReady:true});
  assert.equal(report.state,'failed');
  assert.match(report.error??'',/no walkable floor/);
  assert.equal(d.support.size,0);
  assert.equal(d.containers.acquireCount,d.containers.releaseCount);
});

test('R03 container load key includes revision/level/uri', () => {
  const a = loadKeyOf({ assetId: 'x', revision: 'r1', level: 0, uri: 'a.glb' });
  const b = loadKeyOf({ assetId: 'x', revision: 'r2', level: 0, uri: 'a.glb' });
  const c = loadKeyOf({ assetId: 'x', revision: 'r1', level: 1, uri: 'a.glb' });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.equal(a, loadKeyOf({ assetId: 'x', revision: 'r1', level: 0, uri: 'a.glb' }));
});

test('explicit seam neighbor scenery remains bounded, background-only and not an active traversal gate',async()=>{
 const uri='collision/uw.town.town-core.town-fill-pinewood.01.collision.json';
 const d=makeDeps({sidecars:new Map([[uri,pinewoodSidecar]]),maxConcurrentChunkMounts:2,requireCompleteChunks:new Set(['neighbor-near'])});
 const reg=miniRegistry({collisionUri:uri});
 for(const id of ['neighbor-near','neighbor-unrequested']){
  const c=structuredClone(reg.chunks[0]!);c.chunkId=id;c.domainId='west';c.instances[0]!.chunkId=id;c.instances[0]!.domainId='west';c.instances[0]!.instanceId=id+'.i01';reg.chunks.push(c);
 }
 d.loader.index(reg);
 const foot={east:240,north:470,height:5.6},activeDomains=new Set(['town']);
 await d.loader.updateFromFoot(foot,{activeDomains,scenicNeighbors:[{domainId:'west',chunkId:'neighbor-near',foot}]});
 assert.equal(d.loader.getSlot('town-core')?.state,'mounted');
 assert.equal(d.loader.getSlot('neighbor-near')?.state,'mounted');
 assert.equal(d.loader.getSlot('neighbor-unrequested')?.state,'indexed');
 assert(!d.support.bodyBlockingTraversalGates({...foot,standH:5.6,radius:.27,domainId:'west'}).some(g=>g.id==='domain-loader:neighbor-unrequested'));
 const before=d.support.diagnostics.colliders;
 await d.loader.updateFromFoot(foot,{activeDomains});
 assert.equal(d.loader.getSlot('neighbor-near')?.state,'unloaded');
 assert(d.support.diagnostics.colliders<before);
 assert.equal(d.loader.getSlot('town-core')?.state,'mounted');
});
test('west seam scenery chooses only explicit neighbors in the outdoor corridor',async()=>{
 const {originalWestScenicNeighbors}=await import('../../src/client/engine/world/original-west-crater-walk');
 assert.deepEqual(originalWestScenicNeighbors('town',{east:12,north:180,height:12}).map(x=>x.chunkId),['original-west/q1-crater/-1:1','original-west/q1-crater/0:1','original-west/q1-crater/1:1']);
 const town=originalWestScenicNeighbors('west',{east:-12,north:180,height:12});
 assert.equal(town.length,9);assert(town.every(x=>x.domainId==='town'));assert(town.some(x=>x.chunkId==='town-street'));
 assert.deepEqual(originalWestScenicNeighbors('town',{east:223,north:180,height:12}),[]);
 assert.deepEqual(originalWestScenicNeighbors('west',{east:-70,north:180,height:12}),[]);
 assert.deepEqual(originalWestScenicNeighbors('summit',{east:12,north:180,height:12}),[]);
});

test('near seam scenery is preferred to distant scene detail but never required source support',async()=>{
 const d=makeDeps({maxConcurrentChunkMounts:2,backgroundNonProtectedMounts:true,requireCompleteChunks:new Set(['town-core','neighbor-near'])});
 const reg=miniRegistry({collisionUri:'collision/birth.json'});
 const base=reg.chunks[0]!;
 for(const [id,domain,bounds] of [['town-distant','town',{min:[800,465,0],max:[840,530,50]}],['neighbor-near','west',{min:[230,465,0],max:[260,490,50]}]] as const){
  const c=structuredClone(base);c.chunkId=id;c.domainId=domain;c.bounds=structuredClone(bounds) as unknown as typeof c.bounds;c.instances[0]!.chunkId=id;c.instances[0]!.domainId=domain;c.instances[0]!.instanceId=id+'.i01';reg.chunks.push(c);
 }
 d.loader.index(reg);const calls:string[]=[];
 d.loader.mountChunk=async id=>{calls.push(id);return d.loader.report().chunks.find(c=>c.chunkId===id)!;};
 const foot={east:240,north:470};await d.loader.updateFromFoot(foot,{activeDomains:new Set(['town']),scenicNeighbors:[{domainId:'west',chunkId:'neighbor-near',foot}]});
 assert.deepEqual(calls,['town-core','neighbor-near']);
});
