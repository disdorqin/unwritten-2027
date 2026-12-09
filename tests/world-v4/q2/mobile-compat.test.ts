import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMobileBudget,
  detectMobileTier,
  probeBrowserCapabilities,
  type AdaptiveSamplePhase,
  type FrameSample,
  type MobileCapabilityFactsInput,
  type MobileTier,
} from '../../../src/client/engine/rendering/q2/mobile-tier';
import {
  createMobileQualityController,
  pixelBudgetScaleCap,
  shadowLevelForBudget,
  viewportPixelCount,
  type MobileQualityAction,
  type MobileQualityController,
  type MobileQualityControllerOptions,
} from '../../../src/client/engine/rendering/q2/mobile-host-adapter';
import { classifyFullscreenSupport } from '../../../src/client/engine/rendering/q2/mobile-fullscreen-compat';
import {
  buildMobileBudgetReport,
  parseMobileAssetManifest,
  renderMobileBudgetReport,
  type MobileAssetBudgetManifest,
} from '../../../tools/asset-pipeline/optimization/q2/q2-mobile-budget-report';

// ---------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------

/**
 * Touch-device facts isolated to physical pixels: cores 8 (+1), memory 6 GiB (+0.5),
 * texture limit 8192 (+0.5), coarse pointer (-0.5) => base score 1.5. The pixel signal
 * then decides between high (>= 2M physical pixels contributes 0, plus 320px @3 also +0.5).
 */
function touchFacts(
  width: number,
  height: number,
  devicePixelRatio: number,
  overrides: MobileCapabilityFactsInput = {},
): MobileCapabilityFactsInput {
  return {
    webgpu: false,
    webgpuApiPresent: false,
    webgl2: true,
    softwareRenderer: false,
    rendererString: 'ANGLE (ARM, Mali-G610 MC6, OpenGL ES 3.2)',
    hardwareConcurrency: 8,
    deviceMemoryGb: 6,
    coarsePointer: true,
    devicePixelRatio,
    screenWidth: width,
    screenHeight: height,
    maxTextureSize: 8192,
    ...overrides,
  };
}

interface TestClock {
  value: number;
}

interface Harness {
  controller: MobileQualityController;
  clock: TestClock;
  calls: string[];
}

function createHarness(
  facts: MobileCapabilityFactsInput,
  options: Partial<Omit<MobileQualityControllerOptions, 'probe' | 'now'>> = {},
): Harness {
  const clock: TestClock = { value: 0 };
  const calls: string[] = [];
  const controller = createMobileQualityController({
    probe: facts,
    windowFrames: 20,
    now: () => clock.value,
    applyResolution: () => calls.push('resolution'),
    applyShadowLevel: () => calls.push('shadow'),
    applyParticleCap: () => calls.push('particles'),
    applyLodBias: () => calls.push('lod'),
    applyTextureBudget: () => calls.push('textureBudget'),
    applyUploadBudget: () => calls.push('uploadBudget'),
    clearCaches: () => calls.push('clearCaches'),
    ...options,
  });
  return { controller, clock, calls };
}

interface FeedOptions {
  phase?: AdaptiveSamplePhase;
  /** Clock advance per frame. 0 freezes virtual time (for suspension tests). */
  stepMs?: number;
}

function feed(
  harness: Harness,
  count: number,
  frameMs: number,
  workMs: number | null,
  options: FeedOptions = {},
): MobileQualityAction[] {
  const actions: MobileQualityAction[] = [];
  const step = options.stepMs ?? frameMs;
  for (let index = 0; index < count; index += 1) {
    harness.clock.value += step;
    const sample: FrameSample = {
      frameMs,
      workMs,
      ...(options.phase === undefined ? {} : { phase: options.phase }),
    };
    actions.push(...harness.controller.onFrame(sample));
  }
  return actions;
}

function actionPorts(actions: readonly MobileQualityAction[]): string[] {
  return actions.map((action) => action.port);
}

function pacingAction(actions: readonly MobileQualityAction[]) {
  return actions.find((action): action is Extract<MobileQualityAction, { port: 'pacing' }> => action.port === 'pacing');
}

function resolutionAction(actions: readonly MobileQualityAction[]) {
  return actions.find(
    (action): action is Extract<MobileQualityAction, { port: 'resolution' }> => action.port === 'resolution',
  );
}

function nearly(actual: number, expected: number, epsilon = 0.005): boolean {
  return Math.abs(actual - expected) <= epsilon;
}

// ---------------------------------------------------------------------------------------
// 1. Viewport widths and physical pixels (facts only, never the user agent)
// ---------------------------------------------------------------------------------------

test('Q2-mobile touch viewports 320/360/390/844 tier from facts, not from the user agent', () => {
  const cases: ReadonlyArray<{ width: number; height: number; dpr: number; tier: MobileTier }> = [
    { width: 320, height: 568, dpr: 3, tier: 'high' },
    { width: 360, height: 640, dpr: 3, tier: 'medium' },
    { width: 390, height: 844, dpr: 3, tier: 'medium' },
    { width: 844, height: 390, dpr: 3, tier: 'medium' },
  ];
  for (const entry of cases) {
    const decision = detectMobileTier(touchFacts(entry.width, entry.height, entry.dpr));
    assert.equal(decision.tier, entry.tier, `${entry.width}x${entry.height}@${entry.dpr}`);
    assert.equal(decision.status, 'decided');
  }

  // A landscape swap keeps the same physical pixel count, so the tier must not change.
  assert.equal(
    detectMobileTier(touchFacts(844, 390, 3)).tier,
    detectMobileTier(touchFacts(390, 844, 3)).tier,
  );

  // The probe accepts userAgent but must ignore it. Only the facts may differ the result.
  const baseEnv = {
    navigator: { hardwareConcurrency: 8, deviceMemory: 6 },
    matchMedia: () => ({ matches: true }),
    screen: { width: 390, height: 844 },
    devicePixelRatio: 3,
    webgl2Available: true,
    gl: null,
  };
  const iphoneUa = probeBrowserCapabilities({
    ...baseEnv,
    navigator: { ...baseEnv.navigator, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' },
  });
  const linuxUa = probeBrowserCapabilities({
    ...baseEnv,
    navigator: { ...baseEnv.navigator, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0' },
  });
  assert.deepEqual(iphoneUa.facts, linuxUa.facts);
  assert.deepEqual(iphoneUa.unknown, linuxUa.unknown);
});

test('Q2-mobile DPR 2 vs 3 moves the tier and therefore the asset budget', () => {
  const at2 = detectMobileTier(touchFacts(390, 844, 2));
  const at3 = detectMobileTier(touchFacts(390, 844, 3));
  assert.equal(at2.tier, 'high');
  assert.equal(at3.tier, 'medium', 'DPR 3 crosses the physical-pixel signal band');

  const harness2 = createHarness(touchFacts(390, 844, 2));
  const harness3 = createHarness(touchFacts(390, 844, 3));
  assert.equal(harness2.controller.budget?.tier, 'high');
  assert.equal(harness3.controller.budget?.tier, 'medium');
  assert.ok((harness2.controller.budget?.textures.maxCount ?? 0) > (harness3.controller.budget?.textures.maxCount ?? 0));
  assert.ok((harness2.controller.budget?.shadows.resolution ?? 0) > (harness3.controller.budget?.shadows.resolution ?? 0));
  assert.equal(harness2.controller.describe().desired?.shadowLevel, 'high');
  assert.equal(harness3.controller.describe().desired?.shadowLevel, 'medium');
});

// ---------------------------------------------------------------------------------------
// 2. Weak GPU / weak CPU falls to low
// ---------------------------------------------------------------------------------------

test('Q2-mobile software rendering and weak CPUs land on low and request low-tier knobs', () => {
  const weakFacts = touchFacts(390, 844, 3, {
    hardwareConcurrency: 2,
    deviceMemoryGb: 2,
    maxTextureSize: 2048,
  });
  assert.equal(detectMobileTier(weakFacts).tier, 'low');
  assert.equal(detectMobileTier(touchFacts(390, 844, 3, { softwareRenderer: true })).tier, 'low');

  const harness = createHarness(weakFacts);
  assert.equal(harness.controller.tier, 'low');
  const actions = harness.controller.initialActions();
  const ports = actionPorts(actions);
  assert.deepEqual(ports, ['pacing', 'resolution', 'shadow', 'particles', 'lod', 'textureBudget', 'uploadBudget']);
  assert.equal(harness.controller.describe().desired?.shadowLevel, 'off');
  assert.equal(harness.controller.describe().desired?.particleCap, 800);
  assert.equal(harness.controller.describe().desired?.lodBias, 0.7);
  assert.equal(harness.controller.renderScale, 0.85);
  const shadow = actions.find((action) => action.port === 'shadow');
  assert.equal(shadow?.port === 'shadow' ? shadow.level : null, 'off');
  assert.equal(shadowLevelForBudget(createMobileBudget('high').shadows), 'high');
  assert.equal(shadowLevelForBudget(createMobileBudget('medium').shadows), 'medium');
  assert.equal(shadowLevelForBudget(createMobileBudget('low').shadows), 'off');
});

// ---------------------------------------------------------------------------------------
// 3. Initial actions and unknown tiers
// ---------------------------------------------------------------------------------------

test('Q2-mobile adapter emits initial actions only for wired ports and never guesses an unknown tier', () => {
  const full = createHarness(touchFacts(390, 844, 2));
  const actions = full.controller.initialActions();
  assert.deepEqual(actionPorts(actions), ['pacing', 'resolution', 'shadow', 'particles', 'lod', 'textureBudget', 'uploadBudget']);
  assert.equal(pacingAction(actions)?.targetFrameRate, 60);
  assert.equal(resolutionAction(actions)?.scale, 1);
  assert.equal(full.controller.describe().wiredPorts.length, 7);

  const resolutionOnly = createHarness(touchFacts(390, 844, 2), {
    applyShadowLevel: undefined,
    applyParticleCap: undefined,
    applyLodBias: undefined,
    applyTextureBudget: undefined,
    applyUploadBudget: undefined,
    clearCaches: undefined,
  });
  assert.deepEqual(actionPorts(resolutionOnly.controller.initialActions()), ['pacing', 'resolution']);
  assert.deepEqual(resolutionOnly.controller.describe().wiredPorts, ['resolution']);

  const unknown = createHarness({});
  assert.equal(unknown.controller.tier, null);
  assert.equal(unknown.controller.budget, null);
  assert.deepEqual([...unknown.controller.initialActions()], []);
  assert.deepEqual([...unknown.controller.onFrame({ frameMs: 16.7, workMs: 8 })], []);
  const description = unknown.controller.describe();
  assert.equal(description.status, 'unknown');
  assert.equal(description.pacing, null);
  assert.equal(description.renderScale, null);
  assert.equal(description.probeError, null);

  const brokenProbe = createMobileQualityController({
    probe: () => { throw new Error('probe exploded'); },
    now: () => 0,
  });
  assert.equal(brokenProbe.tier, null);
  assert.equal(brokenProbe.describe().probeError, 'probe exploded');
  assert.throws(() => createMobileQualityController({} as MobileQualityControllerOptions), TypeError);
});

// ---------------------------------------------------------------------------------------
// 4. CPU throttling -> 30, and no return to 60 without work evidence
// ---------------------------------------------------------------------------------------

test('Q2-mobile sustained slow frames downgrade to 30 and 30/fps intervals alone never upgrade', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  const firstWindow = feed(harness, 20, 25, 24);
  assert.deepEqual(actionPorts(firstWindow), [], 'one slow window only accumulates');
  assert.equal(harness.controller.describe().pacing?.slowWindows, 1);

  const secondWindow = feed(harness, 20, 25, 24);
  const pacing = pacingAction(secondWindow);
  assert.equal(pacing?.targetFrameRate, 30);
  assert.equal(pacing?.reason, 'sustained-slow-frames');
  const resolution = resolutionAction(secondWindow);
  assert.ok(resolution !== undefined, 'the same slow window also shrinks the render scale');
  assert.ok((resolution?.scale ?? 1) < 1);
  assert.equal(harness.controller.targetFrameRate, 30);
  assert.equal(harness.controller.describe().pacing?.switches, 1);

  const stableAt30 = feed(harness, 80, 33.3, 24);
  assert.equal(pacingAction(stableAt30), undefined, '30/fps + 24ms work is not headroom');
  assert.equal(harness.controller.targetFrameRate, 30);
  assert.equal(harness.controller.describe().lastPacingReason, 'within-budget');
});

test('Q2-mobile locked at 30 cannot upgrade to 60 when workMs is missing', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  feed(harness, 40, 25, 24);
  assert.equal(harness.controller.targetFrameRate, 30);

  const noWork = feed(harness, 120, 33.3, null);
  assert.equal(pacingAction(noWork), undefined, 'frame interval is vsync-pinned; no headroom evidence');
  assert.equal(harness.controller.targetFrameRate, 30);
  assert.equal(harness.controller.describe().lastPacingReason, 'no-headroom-evidence');

  // Headroom evidence plus an elapsed cooldown is required, and it must be enough windows.
  harness.clock.value += 6000;
  const fast = feed(harness, 60, 33.3, 6);
  const upgrade = pacingAction(fast);
  assert.equal(upgrade?.targetFrameRate, 60);
  assert.equal(upgrade?.reason, 'sustained-headroom');
  assert.equal(upgrade?.targetFrameMs, 1000 / 60);
  assert.equal(harness.controller.targetFrameRate, 60);

  const description = harness.controller.describe();
  assert.equal(description.renderScale?.targetFrameMs, 1000 / 60, 'render scale target follows pacing');
});

// ---------------------------------------------------------------------------------------
// 5. Loading samples never enter the active statistics
// ---------------------------------------------------------------------------------------

test('Q2-mobile long loading phases are excluded from active windows', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  harness.controller.setPhase('loading');

  const loadingActions = feed(harness, 120, 300, 300, { phase: 'loading' });
  assert.deepEqual(actionPorts(loadingActions), []);
  let description = harness.controller.describe();
  assert.equal(description.window.windowsEvaluated, 0);
  assert.equal(description.window.samplesInWindow, 0);
  assert.equal(description.window.skippedNonActive, 120);
  assert.equal(harness.controller.targetFrameRate, 60);
  assert.equal(harness.controller.renderScale, 1);

  // Sample-level tags work even while the controller phase is active.
  for (let index = 0; index < 10; index += 1) {
    harness.clock.value += 5000;
    assert.deepEqual([...harness.controller.onFrame({ frameMs: 5000, workMs: 5000, phase: 'loading' })], []);
  }
  assert.equal(harness.controller.describe().window.windowsEvaluated, 0);

  // Active frames after loading still drive the normal decision.
  harness.controller.setPhase('active');
  feed(harness, 40, 25, 24);
  assert.equal(harness.controller.targetFrameRate, 30);
  description = harness.controller.describe();
  assert.equal(description.window.windowsEvaluated, 2);
  assert.ok(description.window.skippedNonActive >= 130);
});

// ---------------------------------------------------------------------------------------
// 6. Stalls and hidden frames are not slow-device evidence
// ---------------------------------------------------------------------------------------

test('Q2-mobile stalled and hidden frames never fake a downgrade', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  const slowWindow = feed(harness, 20, 25, 24);
  assert.deepEqual(actionPorts(slowWindow), []);

  // One 5 s stall plus 19 slow frames: the stall is filtered, leaving 19 samples.
  harness.clock.value += 5000;
  harness.controller.onFrame({ frameMs: 5000, workMs: 5000 });
  const afterStall = feed(harness, 19, 25, 24);
  assert.deepEqual(actionPorts(afterStall), [], 'a stall must not complete a window as slow evidence');
  assert.equal(harness.controller.describe().lastPacingReason, 'insufficient-samples');
  assert.equal(harness.controller.targetFrameRate, 60);

  // Hidden frames are skipped before they can flush the buffer.
  const hidden = feed(harness, 10, 5000, 5000, { phase: 'hidden' });
  assert.deepEqual(actionPorts(hidden), []);
  assert.equal(harness.controller.describe().window.samplesInWindow, 0);

  // Two clean slow windows after the stall still downgrade.
  feed(harness, 20, 25, 24);
  const downgrade = feed(harness, 20, 25, 24);
  assert.equal(pacingAction(downgrade)?.targetFrameRate, 30);
});

// ---------------------------------------------------------------------------------------
// 7. Background / restore
// ---------------------------------------------------------------------------------------

test('Q2-mobile long background pauses clear caches and suspend adaptation on return', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  feed(harness, 40, 25, 24);
  assert.equal(harness.controller.targetFrameRate, 30);

  harness.clock.value = 10_000;
  assert.deepEqual([...harness.controller.onVisibility(true)], []);
  assert.equal(harness.controller.describe().phase, 'hidden');

  harness.clock.value = 70_000;
  const restore = harness.controller.onVisibility(false);
  assert.deepEqual(actionPorts(restore), ['clearCaches']);
  assert.deepEqual(harness.controller.describe().lastVisibilityReason, 'long-hidden-period');
  assert.equal(harness.controller.describe().phase, 'active');
  assert.equal(harness.controller.describe().pacing?.adaptiveSuspendedUntilMs, 71_500);
  assert.equal(harness.controller.targetFrameRate, 30, 'recovery does not punish or promote the device');

  // Frozen virtual time keeps the whole fast burst inside the 1.5 s suspension.
  const suspended = feed(harness, 80, 33.3, 6, { stepMs: 0 });
  assert.equal(pacingAction(suspended), undefined);
  assert.equal(harness.controller.targetFrameRate, 30);
  assert.equal(harness.controller.describe().lastPacingReason, 'suspended-after-recovery');

  // After suspension AND the pacing cooldown, measured headroom upgrades again.
  harness.clock.value = 78_000;
  const recovered = feed(harness, 60, 33.3, 6);
  assert.equal(pacingAction(recovered)?.targetFrameRate, 60);
});

test('Q2-mobile short background pauses do not suspend adaptation or clear caches', () => {
  const harness = createHarness(touchFacts(390, 844, 2));
  harness.clock.value = 1000;
  assert.deepEqual([...harness.controller.onVisibility(true, 1000)], []);
  harness.clock.value = 1200;
  assert.deepEqual([...harness.controller.onVisibility(false)], []);
  const description = harness.controller.describe();
  assert.equal(description.lastVisibilityReason, 'short-hidden-period');
  assert.equal(description.pacing?.adaptiveSuspendedUntilMs, null);
  assert.equal(description.pacing?.slowWindows, 0);
});

// ---------------------------------------------------------------------------------------
// 8. Orientation / viewport / DPR pixel ceiling
// ---------------------------------------------------------------------------------------

test('Q2-mobile orientation swaps and DPR changes clamp the scale without crashing', () => {
  const harness = createHarness(touchFacts(390, 844, 2), {
    viewport: { width: 390, height: 844, devicePixelRatio: 2 },
    pixelBudget: 2_200_000,
  });
  assert.equal(harness.controller.renderScale, 1, 'DPR 2 fits under the pixel cap');

  const portrait3x = harness.controller.setViewport({ width: 390, height: 844, devicePixelRatio: 3 });
  const clamped = resolutionAction(portrait3x);
  const expectedCap = pixelBudgetScaleCap(390 * 844 * 9, 2_200_000);
  assert.ok(nearly(expectedCap, 0.8618), `cap ${expectedCap}`);
  assert.equal(clamped?.reason, 'viewport-clamp');
  assert.ok(nearly(clamped?.scale ?? 0, expectedCap));
  assert.equal(harness.controller.describe().pixelCap, expectedCap);
  assert.ok(nearly(harness.controller.renderScale, expectedCap));

  // Same physical pixel count in landscape: no change, no throw.
  assert.deepEqual([...harness.controller.setViewport({ width: 844, height: 390, devicePixelRatio: 3 })], []);
  assert.ok(nearly(harness.controller.renderScale, expectedCap));

  // A smaller viewport raises the ceiling; the adapter must not grow without evidence.
  assert.deepEqual([...harness.controller.setViewport({ width: 320, height: 568, devicePixelRatio: 3 })], []);
  assert.ok(nearly(harness.controller.renderScale, expectedCap));

  assert.deepEqual([...harness.controller.setViewport(null)], []);
  assert.equal(harness.controller.describe().viewport, null);
  assert.equal(harness.controller.describe().pixelCap, null);

  assert.throws(() => viewportPixelCount({ width: 0, height: 844, devicePixelRatio: 3 }), RangeError);
  assert.throws(() => harness.controller.setViewport({ width: 390, height: 844, devicePixelRatio: 0 }), RangeError);
});

test('Q2-mobile DPR 3 applies the pixel ceiling to the initial scale', () => {
  const harness = createHarness(touchFacts(390, 844, 3), {
    viewport: { width: 390, height: 844, devicePixelRatio: 3 },
    pixelBudget: 2_200_000,
  });
  assert.equal(harness.controller.budget?.tier, 'medium');
  const initial = resolutionAction(harness.controller.initialActions());
  assert.ok(initial !== undefined);
  assert.ok(initial.scale < 1);
  assert.ok(nearly(initial.scale, pixelBudgetScaleCap(2_962_440, 2_200_000)));
  assert.equal(harness.controller.describe().emitted.resolution, initial.scale);
});

// ---------------------------------------------------------------------------------------
// 9. Embedded browser fullscreen fallback (pure classification, no API call)
// ---------------------------------------------------------------------------------------

test('Q2-mobile embedded browsers fall back when fullscreen is unusable', () => {
  assert.equal(classifyFullscreenSupport({ fullscreenEnabled: true, requestFullscreen: true }).strategy, 'native');
  assert.equal(classifyFullscreenSupport({ webkitFullscreenEnabled: true, webkitRequestFullscreen: true }).strategy, 'webkit');
  assert.equal(classifyFullscreenSupport({ displayModeStandalone: true }).strategy, 'standalone');
  assert.equal(classifyFullscreenSupport({ iosStandalone: true }).reason, 'already-standalone');

  const embedded = classifyFullscreenSupport({ fullscreenEnabled: false, requestFullscreen: false });
  assert.equal(embedded.strategy, 'css-expand');
  assert.equal(embedded.reason, 'no-api');
  assert.equal(embedded.available, false);
  assert.equal(embedded.fallbackToCssExpand, true);

  const incomplete = classifyFullscreenSupport({ fullscreenEnabled: true, requestFullscreen: false });
  assert.equal(incomplete.reason, 'api-incomplete');
  assert.equal(incomplete.fallbackToCssExpand, true);

  const empty = classifyFullscreenSupport({});
  assert.equal(empty.strategy, 'css-expand');
  assert.equal(empty.reason, 'no-api');

  assert.throws(
    () => classifyFullscreenSupport({ fullscreenEnabled: 'yes' as unknown as boolean }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------------------
// 10. Budget report tool
// ---------------------------------------------------------------------------------------

const EXAMPLE_MANIFEST: MobileAssetBudgetManifest = {
  name: 'unit-fixture',
  scene: {
    particles: 1200,
    particleEmitters: 18,
    uploadBytesPerFrame: 900_000,
    uploadsPerFrame: 12,
    cacheBytes: 20_000_000,
  },
  assets: [
    { id: 'atlas-a', kind: 'texture', width: 2048, height: 2048, bytes: 1_400_000, uploadBytesPerFrame: 524_288 },
    { id: 'atlas-n', kind: 'texture', width: 2048, height: 2048, bytes: 1_800_000, uploadBytesPerFrame: 524_288 },
    { id: 'lightmap', kind: 'texture', width: 4096, height: 2048, bytes: 3_000_000, uploadBytesPerFrame: 262_144 },
    { id: 'walls', kind: 'mesh', bytes: 850_000 },
  ],
};

test('Q2-mobile budget report flags per-tier asset and scene violations', () => {
  const report = buildMobileBudgetReport(EXAMPLE_MANIFEST);
  assert.equal(report.tiers.length, 4);
  const high = report.tiers.find((tier) => tier.tier === 'high');
  const low = report.tiers.find((tier) => tier.tier === 'low');
  const unsupported = report.tiers.find((tier) => tier.tier === 'unsupported');
  assert.ok(high && low && unsupported);
  assert.equal(high.textureCount, 3);
  assert.equal(high.totalTexels, 16_777_216);
  assert.equal(high.bytesComplete, true);
  const highCodes = high.violations.map((violation) => violation.code);
  assert.ok(highCodes.includes('texture-dimension'));
  assert.ok(highCodes.includes('texture-texels'));
  assert.equal(high.ok, false);

  const lowCodes = low.violations.map((violation) => violation.code);
  assert.ok(lowCodes.includes('particle-count'));
  assert.ok(lowCodes.includes('particle-emitters'));
  assert.ok(lowCodes.includes('upload-count'));
  assert.ok(lowCodes.includes('cache-bytes'));
  assert.equal(unsupported.violations.length, 11);

  const text = renderMobileBudgetReport(report);
  assert.match(text, /^Q2 mobile budget report: unit-fixture/m);
  assert.match(text, /\[high\] FAIL/);
  assert.match(text, /\[low\] FAIL/);
  assert.match(text, /untested-on-device/);
});

test('Q2-mobile budget report accepts a clean manifest and rejects malformed ones', () => {
  const clean = buildMobileBudgetReport({
    name: 'clean',
    scene: { particles: 100, particleEmitters: 2, uploadBytesPerFrame: 1000, uploadsPerFrame: 1, cacheBytes: 1000 },
    assets: [{ id: 'small', kind: 'texture', width: 512, height: 512, bytes: 1000 }],
  }, { tiers: ['high', 'medium', 'low'] });
  assert.equal(clean.tiers.every((tier) => tier.ok), true);
  assert.match(renderMobileBudgetReport(clean), /\[medium\] OK/);

  const parsed = parseMobileAssetManifest({
    name: 'parsed',
    assets: [{ id: 'tex', kind: 'texture', width: 256, height: 256 }],
  });
  assert.equal(parsed.assets.length, 1);
  assert.equal(parsed.assets[0].width, 256);

  assert.throws(() => parseMobileAssetManifest({}), TypeError);
  assert.throws(() => parseMobileAssetManifest({ assets: [{ id: 't', kind: 'texture' }] }), RangeError);
  assert.throws(() => parseMobileAssetManifest({ assets: [{ id: 'x', kind: 'sprite' }] }), RangeError);
  assert.throws(() => parseMobileAssetManifest({
    assets: [
      { id: 'dup', kind: 'mesh' },
      { id: 'dup', kind: 'mesh' },
    ],
  }), RangeError);
});
