/**
 * Q2 mobile budget wiring: proves every budget item has a real apply path (or is reported
 * as not wired), that conservative tiers are chosen for software/unknown backends, and that
 * 30/60 pacing never upgrades without paired work evidence.
 *
 * Pure Node. Fake device / fake app only: no browser, no GPU, no Playwright.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type {Application} from 'playcanvas';
import {
  createMobileTierPlan,
  detectMobileTier,
  type FrameSample,
  type MobileCapabilityFactsInput,
} from '../../../src/client/engine/rendering/q2/mobile-tier';
import {createMobileBudget} from '../../../src/client/engine/rendering/q2/mobile-budget';
import {
  createFramePacingState,
  decideFramePacing,
} from '../../../src/client/engine/rendering/q2/mobile-pacing';
import {
  MOBILE_BUDGET_ITEMS,
  createMobileBudgetApplier,
  mobileBudgetTargets,
  type MobileBudgetApplierOptions,
} from '../../../src/client/engine/rendering/q2/mobile-budget-wiring';
import {createMobileQuality, mobileCoveredLimits} from '../../../src/client/engine/rendering/mobile-quality';
import {RenderPipeline, type FrameSampler} from '../../../src/client/engine/rendering/pipeline';

// ---------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------

const highFacts = (overrides: MobileCapabilityFactsInput = {}): MobileCapabilityFactsInput => ({
  webgpu: false,
  webgpuApiPresent: false,
  webgl2: true,
  softwareRenderer: false,
  rendererString: 'ANGLE (ARM, Mali-G610 MC6, OpenGL ES 3.2)',
  hardwareConcurrency: 8,
  deviceMemoryGb: 8,
  coarsePointer: true,
  devicePixelRatio: 3,
  screenWidth: 390,
  screenHeight: 844,
  maxTextureSize: 16384,
  ...overrides,
});

// Mirrors the real host probe: `softwareRenderer` is left unset so the unmasked
// renderer string is what decides, exactly as `currentMobileFacts` does.
const softwareFacts = (): MobileCapabilityFactsInput => highFacts({
  softwareRenderer: undefined,
  rendererString: 'Google SwiftShader',
  hardwareConcurrency: 4,
  deviceMemoryGb: 2,
  maxTextureSize: 4096,
});

interface FakeRenderState {
  resolution: number | null;
  shadows: { enabled: boolean; cascades: number; resolution: number; updateEveryFrames: number } | null;
  shadowTargetLevel: string | null;
  particles: number | null;
  lod: number | null;
  textures: { maxDimension: number; maxCount: number } | null;
  upload: { maxBytesPerFrame: number; maxUploadsPerFrame: number } | null;
  cache: { lruEntries: number; maxBytes: number } | null;
}

/** A renderer that stores every applied value and reads it back, like a host would. */
function createFakeRenderer(): {
  ports: MobileBudgetApplierOptions;
  state: FakeRenderState;
  calls: string[];
} {
  const state: FakeRenderState = {
    resolution: null,
    shadows: null,
    shadowTargetLevel: null,
    particles: null,
    lod: null,
    textures: null,
    upload: null,
    cache: null,
  };
  const calls: string[] = [];
  const ports: MobileBudgetApplierOptions = {
    applyResolution: (target) => { calls.push('resolution'); state.resolution = target.scale; },
    readResolution: () => state.resolution,
    applyShadows: (target) => {
      calls.push('shadows');
      state.shadowTargetLevel = target.level;
      state.shadows = {
        enabled: target.enabled,
        cascades: target.cascades,
        resolution: target.resolution,
        updateEveryFrames: target.updateEveryFrames,
      };
    },
    readShadows: () => state.shadows,
    applyParticles: (target) => { calls.push('particles'); state.particles = target.maxCount; },
    readParticles: () => state.particles,
    applyLod: (target) => { calls.push('lod'); state.lod = target.distanceScale; },
    readLod: () => state.lod,
    applyTextures: (target) => {
      calls.push('textures');
      state.textures = {maxDimension: target.maxDimension, maxCount: target.maxCount};
    },
    readTextures: () => state.textures,
    applyUpload: (target) => {
      calls.push('upload');
      state.upload = {maxBytesPerFrame: target.maxBytesPerFrame, maxUploadsPerFrame: target.maxUploadsPerFrame};
    },
    readUpload: () => state.upload,
    applyCache: (target) => {
      calls.push('cache');
      state.cache = {lruEntries: target.lruEntries, maxBytes: target.maxBytes};
    },
    readCache: () => state.cache,
  };
  return {ports, state, calls};
}

function pacingWindow(nowMs: number, frameMs: number, workMs: number | null, count = 30): FrameSample[] {
  return Array.from({length: count}, (_, index) => ({
    frameMs,
    workMs,
    phase: 'active',
    t: nowMs - (count - 1 - index) * frameMs,
  }));
}

// ---------------------------------------------------------------------------------------
// 1. Full chain: facts -> tier -> budget -> targets -> renderer state, item by item
// ---------------------------------------------------------------------------------------

test('Q2-wiring each budget item reaches real renderer state from the decided tier', () => {
  const decision = detectMobileTier(highFacts());
  assert.equal(decision.tier, 'high');
  assert.equal(decision.backend, 'webgl2');
  assert.equal(decision.fallback, 'webgl2');

  const plan = createMobileTierPlan(highFacts());
  assert.ok(plan.budget, 'a decided tier must produce a budget');
  const targets = mobileBudgetTargets(plan.budget!);
  assert.equal(targets.shadows.level, 'high');
  assert.deepEqual(targets.shadows, {
    level: 'high', enabled: true, cascades: 3, resolution: 1536, updateEveryFrames: 1, softFiltering: true,
  });
  assert.deepEqual(targets.particles, {maxCount: 4000, maxEmitters: 48});
  assert.equal(targets.lod.distanceScale, 1);
  assert.equal(targets.lod.maxDrawDistance, 220);
  assert.deepEqual(targets.textures, {
    maxDimension: 2048, maxCount: 64, maxTotalTexels: 16_000_000,
    anisotropy: 8, mipmaps: true, preferCompressed: true,
  });
  assert.deepEqual(targets.upload, {maxBytesPerFrame: 2_000_000, maxUploadsPerFrame: 24});
  assert.deepEqual(targets.cache, {lruEntries: 256, maxBytes: 48 * 1024 * 1024});
  assert.deepEqual(targets.resolution, {scale: 1, minScale: 0.7, maxScale: 1});

  const fake = createFakeRenderer();
  const applier = createMobileBudgetApplier(plan.budget!, fake.ports);
  const report = applier.apply();

  assert.deepEqual(report.verified, [...MOBILE_BUDGET_ITEMS], 'every item must be verified against a readback');
  assert.equal(report.fullyVerified, true);
  assert.deepEqual(report.mismatched, []);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.notWired, []);
  assert.equal(report.tier, 'high');
  assert.equal(report.estimateKind, 'heuristic-estimate-not-os-vram');

  assert.equal(fake.state.resolution, 1);
  assert.deepEqual(fake.state.shadows, {
    enabled: true, cascades: 3, resolution: 1536, updateEveryFrames: 1,
  });
  assert.equal(fake.state.shadowTargetLevel, 'high');
  assert.equal(fake.state.particles, 4000);
  assert.equal(fake.state.lod, 1);
  assert.deepEqual(fake.state.textures, {maxDimension: 2048, maxCount: 64});
  assert.deepEqual(fake.state.upload, {maxBytesPerFrame: 2_000_000, maxUploadsPerFrame: 24});
  assert.deepEqual(fake.state.cache, {lruEntries: 256, maxBytes: 48 * 1024 * 1024});
  assert.deepEqual(fake.calls, [...MOBILE_BUDGET_ITEMS]);

  // Re-applying is idempotent and still verified.
  const again = applier.apply();
  assert.equal(again.fullyVerified, true);
  assert.equal(fake.calls.length, MOBILE_BUDGET_ITEMS.length * 2);
  assert.equal(applier.report(), again);
});

// ---------------------------------------------------------------------------------------
// 2. Software / unknown backends land on the conservative path
// ---------------------------------------------------------------------------------------

test('Q2-wiring software rendering takes the low budget and unknown facts produce no budget', () => {
  const decision = detectMobileTier(softwareFacts());
  assert.equal(decision.tier, 'low');
  assert.equal(decision.reason, 'software-renderer');
  assert.equal(decision.softwareRenderer, true);

  const plan = createMobileTierPlan(softwareFacts());
  const targets = mobileBudgetTargets(plan.budget!);
  assert.equal(targets.shadows.level, 'off');
  assert.equal(targets.shadows.enabled, false);
  assert.equal(targets.shadows.cascades, 0);
  assert.equal(targets.shadows.resolution, 0);
  assert.equal(targets.particles.maxCount, 800);
  assert.equal(targets.lod.distanceScale, 0.7);
  assert.equal(targets.textures.maxDimension, 1024);
  assert.equal(targets.textures.maxCount, 32);
  assert.deepEqual(targets.upload, {maxBytesPerFrame: 500_000, maxUploadsPerFrame: 8});
  assert.deepEqual(targets.resolution, {scale: 0.85, minScale: 0.5, maxScale: 1});

  const fake = createFakeRenderer();
  const report = createMobileBudgetApplier(plan.budget!, fake.ports).apply();
  assert.equal(report.fullyVerified, true);
  assert.equal(fake.state.shadows?.enabled, false);
  assert.equal(fake.state.shadowTargetLevel, 'off');
  assert.equal(fake.state.particles, 800);

  // No backend / no capacity facts: the tier is unknown, so there is no budget to apply.
  assert.equal(detectMobileTier({}).tier, null);
  assert.equal(detectMobileTier(null).tier, null);
  assert.equal(createMobileTierPlan({}).budget, null);
  assert.equal(createMobileTierPlan({}).pacing, null);
  assert.throws(() => mobileBudgetTargets(null as never), TypeError);
  assert.throws(() => createMobileBudgetApplier(undefined as never), TypeError);
  assert.equal(createMobileQuality({}, {applyScale: () => assert.fail('unknown tier must not apply a scale')}).controller, undefined);
});

// ---------------------------------------------------------------------------------------
// 3. WebGL2 fallback and failure reporting never crash the host
// ---------------------------------------------------------------------------------------

test('Q2-wiring WebGL2 fallback applies safely and reports errors, mismatches and unwired items', () => {
  const fallbackFacts = highFacts({webgpu: false, webgpuApiPresent: false, webgl2: true});
  const decision = detectMobileTier(fallbackFacts);
  assert.equal(decision.backend, 'webgl2');
  assert.equal(decision.fallback, 'webgl2');
  assert.equal(decision.tier, 'high');

  const budget = createMobileBudget('high');
  const fake = createFakeRenderer();
  const report = createMobileBudgetApplier(budget, {
    ...fake.ports,
    applyShadows: () => { throw new Error('shadow device lost'); },
    readParticles: () => 1,
    applyTextures: fake.ports.applyTextures,
    readTextures: undefined,
    readResolution: () => null,
  }).apply();

  assert.equal(report.items.shadows.status, 'error');
  assert.match(String(report.items.shadows.error), /shadow device lost/);
  assert.deepEqual(report.errored, ['shadows']);

  assert.equal(report.items.particles.status, 'mismatch');
  assert.equal(report.items.particles.readback, 1);
  assert.ok(report.items.particles.mismatches.length > 0);
  assert.deepEqual(report.mismatched, ['particles']);

  assert.equal(report.items.textures.status, 'applied-unverified');
  assert.equal(report.items.textures.evidence, 'port-only');
  assert.deepEqual(report.appliedUnverified.includes('textures'), true);

  assert.equal(report.items.resolution.status, 'applied-unverified');
  assert.equal(report.fullyVerified, false);
});

test('Q2-wiring an empty port set is reported as not wired instead of silently passing', () => {
  const applier = createMobileBudgetApplier(createMobileBudget('medium'));
  assert.throws(() => applier.report(), /has not been applied/);
  const report = applier.apply();
  assert.deepEqual(report.notWired, [...MOBILE_BUDGET_ITEMS]);
  assert.equal(report.fullyVerified, false);
  assert.ok(report.items.lod.target && typeof report.items.lod.target === 'object');
  for (const item of MOBILE_BUDGET_ITEMS) {
    assert.equal(report.items[item].evidence, 'none');
    assert.equal(report.items[item].port, 'missing');
  }
});

test('Q2-wiring an already applied resolution is verified by readback without a second port', () => {
  // The installed pipeline already writes device.maxPixelRatio. Q1 must be able to verify
  // that existing effect without adding a second apply path for the same value.
  const report = createMobileBudgetApplier(createMobileBudget('low'), {readResolution: () => 0.85}).apply();
  assert.equal(report.items.resolution.status, 'verified');
  assert.equal(report.items.resolution.evidence, 'readback-only');
  assert.equal(report.items.resolution.port, 'missing');
  assert.equal(report.items.shadows.status, 'not-wired');
  assert.equal(report.fullyVerified, false);
});

test('Q2-wiring rejects an invalid budget instead of applying guessed limits', () => {
  const budget = createMobileBudget('medium');
  const broken = {...budget, renderScale: {minScale: 0.6, maxScale: 0.4, initialScale: 0.6}};
  assert.throws(() => mobileBudgetTargets(broken), RangeError);
  assert.throws(() => createMobileBudgetApplier(broken), RangeError);
});

// ---------------------------------------------------------------------------------------
// 4. Already effective items: upload caps, render scale, rendered cadence, workMs gate
// ---------------------------------------------------------------------------------------

test('Q2-wiring upload budget really caps covered prewarm and follows the tier', () => {
  const low = createMobileBudget('low');
  assert.deepEqual(mobileCoveredLimits(low, {}), {
    strictGroupBudget:true,
    budget: {maxGroups: 2, maxBytes: 500_000},
    textureBudget: {maxTextures: 4, maxBytes: 500_000},
  });
  const high = createMobileBudget('high');
  assert.deepEqual(mobileCoveredLimits(high, {}), {
    strictGroupBudget:true,
    budget: {maxGroups: 2, maxBytes: 2_000_000},
    textureBudget: {maxTextures: 4, maxBytes: 2_000_000},
  });
  assert.deepEqual(mobileCoveredLimits(high, {budget: {maxGroups: 1, maxBytes: 100}}).budget,
    {maxGroups: 1, maxBytes: 100});
});

test('Q2-wiring scale changes the real device pixel ratio and restores it on teardown', () => {
  const listeners = new Map<string, Set<() => void>>();
  const on = (event: string, handler: () => void) => {
    let set = listeners.get(event);
    if (!set) listeners.set(event, set = new Set());
    set.add(handler);
  };
  const off = (event: string, handler: () => void) => { listeners.get(event)?.delete(handler); };
  const fire = (event: string) => { for (const handler of [...(listeners.get(event) ?? [])]) handler(); };
  let resized = 0;
  let now = 0;
  const device = {maxPixelRatio: 1, renderer: 'Google SwiftShader'};
  const app = {
    graphicsDevice: device,
    scene: {lighting: {}},
    autoRender: true,
    renderNextFrame: false,
    on,
    off,
    updateCanvasSize: () => { resized += 1; },
  };
  const pc = app as unknown as Application;
  const pipeline = new RenderPipeline(pc, {
    clusteredLighting: true, shadows: true, dayNight: false, weather: 'none', backend: 'webgl2',
  });
  const sampler = {samplingPhase: 'active', latestFrame: {frameMs: 1000 / 30}} as unknown as FrameSampler;
  pipeline.installMobileQuality(sampler, {facts: softwareFacts(), active: () => true, now: () => now});
  assert.ok(Math.abs(device.maxPixelRatio - 0.85) < 1e-9, 'low tier initial scale really reaches the device');
  assert.ok(resized >= 1);

  const frame = (dt: number) => {
    now += dt;
    fire('update');
    if (app.autoRender || app.renderNextFrame) { fire('postrender'); app.renderNextFrame = false; }
    fire('frameend');
  };
  for (let index = 0; index < 900; index += 1) frame(1000 / 30);
  assert.ok(device.maxPixelRatio <= 0.7, String(device.maxPixelRatio));
  assert.ok(device.maxPixelRatio >= 0.5, String(device.maxPixelRatio));
  assert.ok(resized >= 2);

  pipeline.destroy();
  assert.equal(device.maxPixelRatio, 1);
});

test('Q2-wiring rendered cadence follows the 30 target while paired workMs gates the 60 upgrade', () => {
  const applied: number[] = [];
  const quality = createMobileQuality(softwareFacts(), {applyScale: (scale) => applied.push(scale)}).controller!;
  let now = 0;
  const tick = (dt: number, workMs?: number | null) => {
    now += dt;
    const rendered = quality.shouldDraw(now);
    quality.observe({phase: 'active', rendered, t: now, frameMs: dt, workMs});
    return rendered;
  };

  for (let index = 0; index < 900; index += 1) tick(1000 / 30);
  assert.equal(quality.diagnostics().target, 30);
  assert.ok(quality.diagnostics().scale <= 0.7);

  // vsync at 60 Hz while locked to 30: only every second update is drawn.
  let draws = 0;
  for (let index = 0; index < 900; index += 1) if (tick(1000 / 60)) draws += 1;
  assert.ok(draws >= 430 && draws <= 470, String(draws));
  assert.equal(quality.diagnostics().target, 30, 'intervals alone never upgrade');

  // Missing / invalid paired work is not evidence either.
  for (let index = 0; index < 300; index += 1) tick(1000 / 60, index % 2 ? Number.NaN : -1);
  assert.equal(quality.diagnostics().target, 30);
  assert.equal(quality.diagnostics().pairedWorkRequiredForUpgrade, true);

  // Real paired work under the tier threshold is what finally allows 60.
  for (let index = 0; index < 1800; index += 1) tick(1000 / 60, 5);
  assert.equal(quality.diagnostics().target, 60);
  assert.ok(applied.every((scale) => scale >= 0.5 && scale <= 1));
  quality.dispose();
});

// ---------------------------------------------------------------------------------------
// 5. Pacing hysteresis is enforced at the pure decision boundary
// ---------------------------------------------------------------------------------------

test('Q2-wiring 30/60 switching needs consecutive windows, cooldown and work evidence', () => {
  // One slow window never downgrades; alternating slow/fast windows never flap.
  let state = createFramePacingState(60);
  let decision = decideFramePacing(pacingWindow(1_000, 33.3, null), 'medium', state, 1_000);
  assert.equal(decision.changed, false);
  assert.equal(decision.state.slowWindows, 1);
  state = decision.state;
  for (let index = 0; index < 6; index += 1) {
    const fastNow = 2_000 + index * 10_000;
    decision = decideFramePacing(pacingWindow(fastNow, 16.7, null), 'medium', state, fastNow);
    assert.equal(decision.target, 60);
    state = decision.state;
    const slowNow = fastNow + 5_000;
    decision = decideFramePacing(pacingWindow(slowNow, 33.3, null), 'medium', state, slowNow);
    assert.equal(decision.changed, false);
    assert.equal(decision.target, 60);
    state = decision.state;
  }

  // Two consecutive slow windows cross the cooldown and downgrade.
  const slowOne = decideFramePacing(pacingWindow(100_000, 33.3, null), 'medium', createFramePacingState(60), 100_000);
  assert.equal(slowOne.changed, false);
  const slowTwo = decideFramePacing(pacingWindow(105_000, 33.3, null), 'medium', slowOne.state, 105_000);
  assert.equal(slowTwo.changed, true);
  assert.equal(slowTwo.target, 30);
  assert.equal(slowTwo.reason, 'sustained-slow-frames');

  // Locked at 30: three fast work windows (not two) promote, after the cooldown.
  let up = decideFramePacing(pacingWindow(110_000, 16.7, 5), 'medium', slowTwo.state, 110_000);
  assert.equal(up.target, 30);
  assert.equal(up.state.fastWindows, 1);
  up = decideFramePacing(pacingWindow(115_000, 16.7, 5), 'medium', up.state, 115_000);
  assert.equal(up.target, 30);
  assert.equal(up.state.fastWindows, 2);
  up = decideFramePacing(pacingWindow(120_000, 16.7, 5), 'medium', up.state, 120_000);
  assert.equal(up.changed, true);
  assert.equal(up.target, 60);

  // A slow burst right after the upgrade is held by the cooldown.
  const held = decideFramePacing(pacingWindow(121_000, 33.3, null), 'medium', up.state, 121_000);
  assert.equal(held.changed, false);
  assert.equal(held.reason, 'cooldown-hold');

  // A window without workMs resets fast-window progress: no blind upgrade.
  let blind = decideFramePacing(pacingWindow(200_000, 16.7, 5), 'medium', createFramePacingState(30), 200_000);
  assert.equal(blind.state.fastWindows, 1);
  blind = decideFramePacing(pacingWindow(205_000, 16.7, null), 'medium', blind.state, 205_000);
  assert.equal(blind.reason, 'no-headroom-evidence');
  assert.equal(blind.state.fastWindows, 0);
  blind = decideFramePacing(pacingWindow(210_000, 16.7, 5), 'medium', blind.state, 210_000);
  assert.equal(blind.changed, false);
  assert.equal(blind.target, 30);
  assert.equal(blind.state.fastWindows, 1);
});
