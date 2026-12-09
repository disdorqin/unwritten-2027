import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFramePacingState,
  createMobileBudget,
  createMobileTierPlan,
  createRenderScaleState,
  decideFramePacing,
  decideRenderScale,
  detectMobileTier,
  filterAdaptiveSamples,
  FRAME_INTERVAL_MS,
  handleVisibilityRecovery,
  isSoftwareRendererString,
  normalizeCapabilityFacts,
  planPcOnlyDownloads,
  PRESERVED_MOBILE_SURFACES,
  probeBrowserCapabilities,
  shouldGatePcOnlyContent,
  validateMobileBudget,
  type AdaptiveSamplePhase,
  type FrameSample,
  type MobileBudget,
  type MobileCapabilityFactsInput,
  type MobileTier,
} from '../../../src/client/engine/rendering/q2/mobile-tier';

const TIERS: readonly MobileTier[] = ['high', 'medium', 'low', 'unsupported'];

function window(
  frameMs: number,
  count: number,
  workMs: number | null = null,
  phase: AdaptiveSamplePhase = 'active',
  t0 = 0,
): FrameSample[] {
  return Array.from({ length: count }, (_, index) => ({
    frameMs,
    workMs,
    phase,
    t: t0 + index * frameMs,
  }));
}

/** A window whose timestamps all end at `nowMs`, so the staleness filter never drops it. */
function recent(
  frameMs: number,
  count: number,
  workMs: number | null,
  nowMs: number,
  phase: AdaptiveSamplePhase = 'active',
): FrameSample[] {
  return window(frameMs, count, workMs, phase, nowMs - count * frameMs);
}

function desktopFacts(overrides: MobileCapabilityFactsInput = {}): MobileCapabilityFactsInput {
  return {
    webgpu: true,
    webgpuApiPresent: true,
    webgl2: true,
    softwareRenderer: false,
    rendererString: 'ANGLE (AMD, AMD Radeon 780M Direct3D11 vs_5_0 ps_5_0)',
    hardwareConcurrency: 16,
    deviceMemoryGb: 8,
    coarsePointer: false,
    devicePixelRatio: 1,
    screenWidth: 1920,
    screenHeight: 1080,
    maxTextureSize: 16384,
    ...overrides,
  };
}

function phoneFacts(overrides: MobileCapabilityFactsInput = {}): MobileCapabilityFactsInput {
  return {
    webgpu: false,
    webgpuApiPresent: true,
    webgl2: true,
    softwareRenderer: false,
    rendererString: 'ANGLE (ARM, Mali-G610 MC6, OpenGL ES 3.2)',
    hardwareConcurrency: 8,
    deviceMemoryGb: 4,
    coarsePointer: true,
    devicePixelRatio: 2.75,
    screenWidth: 393,
    screenHeight: 852,
    maxTextureSize: 8192,
    ...overrides,
  };
}

function collectNumbers(value: unknown, path: string, out: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path}=${String(value)}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectNumbers(item, `${path}[${index}]`, out));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      collectNumbers(item, `${path}.${key}`, out);
    }
  }
}

// ---------------------------------------------------------------------------------------
// 1. capability facts -> tier
// ---------------------------------------------------------------------------------------

test('Q2-mobile unknown capabilities never produce a guessed tier', () => {
  for (const caps of [null, undefined, {}] as const) {
    const decision = detectMobileTier(caps);
    assert.equal(decision.tier, null, 'tier must stay unknown');
    assert.equal(decision.status, 'unknown');
    assert.equal(decision.reason, 'capabilities-unavailable');
    assert.equal(decision.confidence, 0);
    assert.equal(decision.backend, 'unknown');
  }

  const noCapacity = detectMobileTier({ webgpu: false, webgl2: true });
  assert.equal(noCapacity.tier, null, 'a known backend with zero capacity facts must not be guessed');
  assert.equal(noCapacity.reason, 'no-capacity-facts');
  assert.equal(noCapacity.confidence, 0);
  assert.equal(noCapacity.backend, 'webgl2');
  assert.ok(noCapacity.unknownFacts.length > 0);
});

test('Q2-mobile non-finite facts become unknown instead of silently defaulting', () => {
  const normalized = normalizeCapabilityFacts({ hardwareConcurrency: Number.NaN, deviceMemoryGb: -4, webgl2: true });
  assert.equal(normalized.facts.hardwareConcurrency, null);
  assert.equal(normalized.facts.deviceMemoryGb, null);
  assert.ok(normalized.unknown.some((item) => item.startsWith('hardwareConcurrency')));
  assert.ok(normalized.unknown.some((item) => item.startsWith('deviceMemoryGb')));
  assert.throws(() => normalizeCapabilityFacts({ hardwareConcurrency: '8' as unknown as number }), TypeError);
  assert.throws(() => normalizeCapabilityFacts({ webgl2: 1 as unknown as boolean }), TypeError);
});

test('Q2-mobile software rendering is recognised explicitly and caps the tier at low', () => {
  assert.equal(isSoftwareRendererString('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'), true);
  assert.equal(isSoftwareRendererString('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(isSoftwareRendererString('Microsoft Basic Render Driver'), true);
  assert.equal(isSoftwareRendererString('ANGLE (AMD, AMD Radeon 780M Direct3D11)'), false);
  assert.equal(isSoftwareRendererString(null), false);

  const decision = detectMobileTier(desktopFacts({
    webgpu: false,
    rendererString: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))',
    softwareRenderer: null,
  }));
  assert.equal(decision.softwareRenderer, true);
  assert.equal(decision.tier, 'low');
  assert.equal(decision.reason, 'software-renderer');
  assert.ok(decision.reasons.some((line) => line.includes('software rasteriser')));
});

test('Q2-mobile webgpu unavailable falls back to webgl2 and says so', () => {
  const fallback = detectMobileTier(phoneFacts({ webgpu: false, webgl2: true }));
  assert.equal(fallback.backend, 'webgl2');
  assert.equal(fallback.fallback, 'webgl2');
  assert.ok(fallback.reasons.some((line) => line.includes('webgl2 fallback')));

  const pending = detectMobileTier(phoneFacts({ webgpu: null, webgl2: true }));
  assert.equal(pending.backend, 'webgl2');
  assert.equal(pending.fallback, 'webgl2');
  assert.ok(pending.reasons.some((line) => line.includes('webgpu adapter not established')));

  const native = detectMobileTier(desktopFacts({ webgpu: true }));
  assert.equal(native.backend, 'webgpu');
  assert.equal(native.fallback, null);

  const none = detectMobileTier({ webgpu: false, webgl2: false, hardwareConcurrency: 8 });
  assert.equal(none.tier, 'unsupported');
  assert.equal(none.backend, 'none');
  assert.equal(none.reason, 'no-graphics-backend');
});

test('Q2-mobile tier ranking is driven by capability facts, not by the user agent', () => {
  const high = detectMobileTier(desktopFacts());
  const low = detectMobileTier(phoneFacts({
    hardwareConcurrency: 4, deviceMemoryGb: 2, maxTextureSize: 4096, devicePixelRatio: 3,
  }));
  assert.equal(high.tier, 'high');
  assert.equal(low.tier, 'low');
  assert.ok(high.confidence > 0 && high.confidence <= 1);

  const uaA = probeBrowserCapabilities({
    navigator: { gpu: {}, hardwareConcurrency: 8, deviceMemory: 4, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' },
    matchMedia: () => ({ matches: true }),
    screen: { width: 393, height: 852 },
    devicePixelRatio: 3,
    gl: { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }), getParameter: () => 'ANGLE (ARM, Mali-G610)' },
    webgl2Available: true,
    webgpuAdapterAcquired: false,
  });
  const uaB = probeBrowserCapabilities({
    navigator: { gpu: {}, hardwareConcurrency: 8, deviceMemory: 4, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131' },
    matchMedia: () => ({ matches: true }),
    screen: { width: 393, height: 852 },
    devicePixelRatio: 3,
    gl: { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }), getParameter: () => 'ANGLE (ARM, Mali-G610)' },
    webgl2Available: true,
    webgpuAdapterAcquired: false,
  });
  assert.deepEqual(uaA.facts, uaB.facts, 'the user agent must not influence any fact');
  assert.equal(uaA.facts.webgpu, false);
  assert.equal(uaA.facts.webgl2, true);
  assert.equal(uaA.facts.softwareRenderer, false);
  assert.equal(uaA.facts.coarsePointer, true);

  const pending = probeBrowserCapabilities({ navigator: { gpu: {} }, webgl2Available: true });
  assert.equal(pending.facts.webgpu, null, 'a pending adapter request must stay unknown');
  assert.ok(pending.unknown.some((item) => item.startsWith('webgpu:')));
});

test('Q2-mobile invalid tier thresholds throw instead of silently reordering tiers', () => {
  assert.throws(() => detectMobileTier(desktopFacts(), {
    highScore: -1, mediumScore: 0,
    weightCores: 3, weightMemory: 3, weightTexture: 2, weightPointer: 1, weightPixels: 1,
  }), RangeError);
  assert.throws(() => detectMobileTier(desktopFacts(), {
    highScore: Number.NaN, mediumScore: -1,
    weightCores: 3, weightMemory: 3, weightTexture: 2, weightPointer: 1, weightPixels: 1,
  }), RangeError);
});

// ---------------------------------------------------------------------------------------
// 2. frame pacing 30/60 with hysteresis
// ---------------------------------------------------------------------------------------

test('Q2-mobile pacing starts at 60 for every decided tier and steps down only on sustained evidence', () => {
  for (const tier of ['high', 'medium', 'low'] as const) {
    const initial = decideFramePacing(window(FRAME_INTERVAL_MS[60], 40), tier);
    assert.equal(initial.target, 60, `${tier} must not be locked to 30`);
    assert.equal(initial.changed, false);
    assert.equal(initial.reason, 'within-budget');
  }
  assert.equal(decideFramePacing(window(16.7, 40), null).reason, 'tier-unknown');
  assert.equal(decideFramePacing(window(16.7, 40), 'unsupported').reason, 'tier-unsupported');
  assert.equal(decideFramePacing(window(16.7, 4), 'medium').reason, 'insufficient-samples');
});

test('Q2-mobile pacing downgrade needs consecutive slow windows and respects the cooldown', () => {
  const slow = window(30, 40, 30);
  const first = decideFramePacing(slow, 'medium', createFramePacingState(60), 1000);
  assert.equal(first.changed, false);
  assert.equal(first.reason, 'slow-window-accumulating');
  assert.equal(first.state.slowWindows, 1);

  const second = decideFramePacing(slow, 'medium', first.state, 2000);
  assert.equal(second.changed, true);
  assert.equal(second.target, 30);
  assert.equal(second.previousTarget, 60);
  assert.equal(second.targetFrameMs, FRAME_INTERVAL_MS[30]);
  assert.equal(second.reason, 'sustained-slow-frames');
  assert.equal(second.state.switches, 1);
});

test('Q2-mobile pacing does not flap when slow and fast windows alternate', () => {
  let state = createFramePacingState(60);
  let nowMs = 0;
  let switches = 0;
  for (let index = 0; index < 20; index++) {
    nowMs += 1000;
    const samples = index % 2 === 0 ? recent(30, 40, 30, nowMs) : recent(FRAME_INTERVAL_MS[60], 40, 8, nowMs);
    const decision = decideFramePacing(samples, 'medium', state, nowMs);
    state = decision.state;
    if (decision.changed) switches++;
  }
  assert.equal(switches, 0, 'alternating windows must never trigger a switch');
  assert.equal(state.target, 60);
  assert.equal(state.slowWindows, 0);
});

test('Q2-mobile pacing upgrade to 60 requires measured work headroom and a cooldown', () => {
  let state = createFramePacingState(30);
  const noWork = decideFramePacing(window(FRAME_INTERVAL_MS[30], 40, null), 'medium', state, 0);
  assert.equal(noWork.changed, false);
  assert.equal(noWork.reason, 'no-headroom-evidence');
  assert.equal(noWork.target, 30, 'a vsync-pinned interval alone must not justify 60');

  const busy = decideFramePacing(window(FRAME_INTERVAL_MS[30], 40, 25), 'medium', state, 1000);
  assert.equal(busy.changed, false);
  assert.equal(busy.reason, 'within-budget');
  assert.equal(busy.state.fastWindows, 0);

  const headroom = window(FRAME_INTERVAL_MS[30], 40, 6);
  const first = decideFramePacing(headroom, 'medium', state, 2000);
  assert.equal(first.reason, 'headroom-window-accumulating');
  assert.equal(first.state.fastWindows, 1);
  const second = decideFramePacing(headroom, 'medium', first.state, 3000);
  assert.equal(second.reason, 'headroom-window-accumulating');
  const third = decideFramePacing(headroom, 'medium', second.state, 4000);
  assert.equal(third.changed, true);
  assert.equal(third.target, 60);
  assert.equal(third.reason, 'sustained-headroom');
  assert.equal(third.state.switches, 1);

  // Cooldown blocks an immediate re-switch after a downgrade.
  let cooled = decideFramePacing(window(30, 40, 30), 'medium', createFramePacingState(60), 0);
  cooled = decideFramePacing(window(30, 40, 30), 'medium', cooled.state, 100);
  assert.equal(cooled.target, 30);
  const duringCooldown = decideFramePacing(window(FRAME_INTERVAL_MS[30], 40, 6), 'medium', cooled.state, 2000);
  assert.equal(duringCooldown.changed, false);
  assert.equal(duringCooldown.reason, 'cooldown-hold');
});

// ---------------------------------------------------------------------------------------
// 3. adaptive render scale
// ---------------------------------------------------------------------------------------

test('Q2-mobile render scale shrinks proportionally, is rate limited and stays inside bounds', () => {
  const state = createRenderScaleState('medium', FRAME_INTERVAL_MS[60]);
  assert.equal(state.scale, 1);

  const first = decideRenderScale(state, recent(33, 40, 30, 0), 0);
  assert.equal(first.changed, false);
  assert.equal(first.reason, 'shrink-window-accumulating');

  const second = decideRenderScale(first.state, recent(33, 40, 30, 100), 100);
  assert.equal(second.changed, true);
  assert.equal(second.reason, 'too-slow');
  assert.equal(second.direction, -1);
  assert.ok(second.scale < 1);
  assert.ok(1 - second.scale <= second.state.policy.maxStepDown + 1e-9, 'per-change step must be rate limited');

  const immediate = decideRenderScale(second.state, recent(33, 40, 30, 200), 200);
  assert.equal(immediate.changed, false);
  assert.equal(immediate.reason, 'rate-limited');
  assert.equal(immediate.scale, second.scale);

  let nowMs = 200;
  let decision = immediate;
  for (let index = 0; index < 40; index++) {
    nowMs += 5000;
    decision = decideRenderScale(decision.state, recent(33, 40, 30, nowMs), nowMs);
    assert.ok(decision.scale >= state.policy.minScale - 1e-9, 'scale must never drop below the tier floor');
    assert.ok(decision.scale <= state.policy.maxScale + 1e-9);
    if (decision.reason === 'at-min-scale') break;
  }
  assert.equal(decision.reason, 'at-min-scale');
  assert.equal(decision.scale, state.policy.minScale);
  assert.equal(decision.changed, false);
});

test('Q2-mobile render scale does not grow on a vsync-capped interval without work evidence', () => {
  const state = { ...createRenderScaleState('medium', FRAME_INTERVAL_MS[60]), scale: 0.7 };
  const capped = decideRenderScale(state, recent(FRAME_INTERVAL_MS[60], 40, null, 0), 0);
  assert.equal(capped.changed, false);
  assert.equal(capped.reason, 'no-headroom-evidence');
  assert.equal(capped.scale, 0.7);

  const first = decideRenderScale(capped.state, recent(FRAME_INTERVAL_MS[60], 40, 5, 1000), 1000);
  assert.equal(first.reason, 'grow-window-accumulating');
  const second = decideRenderScale(first.state, recent(FRAME_INTERVAL_MS[60], 40, 5, 5000), 5000);
  assert.equal(second.reason, 'grow-window-accumulating');
  const third = decideRenderScale(second.state, recent(FRAME_INTERVAL_MS[60], 40, 5, 9000), 9000);
  assert.equal(third.changed, true);
  assert.equal(third.reason, 'headroom');
  assert.ok(third.scale > 0.7);
  assert.ok(third.scale - 0.7 <= third.state.policy.maxStepUp + 1e-9);

  const rateLimited = decideRenderScale(third.state, recent(FRAME_INTERVAL_MS[60], 40, 5, 9500), 9500);
  assert.equal(rateLimited.changed, false);
  assert.equal(rateLimited.reason, 'rate-limited');

  let decision = rateLimited;
  let nowMs = 9500;
  for (let index = 0; index < 60; index++) {
    nowMs += 5000;
    decision = decideRenderScale(decision.state, recent(FRAME_INTERVAL_MS[60], 40, 5, nowMs), nowMs);
    assert.ok(decision.scale <= decision.state.policy.maxScale + 1e-9, 'scale must never exceed the ceiling');
    if (decision.reason === 'at-max-scale') break;
  }
  assert.equal(decision.reason, 'at-max-scale');
  assert.equal(decision.scale, 1);
});

test('Q2-mobile render scale honours a hard pixel budget and rejects invalid state', () => {
  const base = createRenderScaleState('medium', FRAME_INTERVAL_MS[60]);
  const capped = { ...base, pixelBudget: 1_000_000, viewportPixels: 4_000_000, scale: 0.4 };
  const decision = decideRenderScale(capped, window(FRAME_INTERVAL_MS[60], 40, 4), 10_000);
  assert.ok(decision.scale <= Math.sqrt(1_000_000 / 4_000_000) + 1e-9);

  assert.throws(() => decideRenderScale({ ...base, scale: 0 }, window(16.7, 40), 0), RangeError);
  assert.throws(() => decideRenderScale({ ...base, policy: { ...base.policy, minScale: 0.9, maxScale: 0.8 } }, window(16.7, 40), 0), RangeError);
  assert.throws(() => createRenderScaleState('medium', 0), RangeError);
});

// ---------------------------------------------------------------------------------------
// 4. budgets
// ---------------------------------------------------------------------------------------

test('Q2-mobile every tier budget is complete, finite and self-consistent', () => {
  for (const tier of TIERS) {
    const budget: MobileBudget = createMobileBudget(tier);
    const nonFinite: string[] = [];
    collectNumbers(budget, tier, nonFinite);
    assert.deepEqual(nonFinite, [], `${tier} budget must contain only finite numbers`);
    assert.doesNotThrow(() => validateMobileBudget(budget));

    assert.equal(budget.tier, tier);
    assert.equal(budget.estimateKind, 'heuristic-estimate-not-os-vram');
    assert.equal(budget.renderingAllowed, tier !== 'unsupported');
    assert.equal(budget.estimatedBytes, budget.textures.estimatedBytes + budget.shadows.estimatedBytes + budget.cache.maxBytes);
    assert.equal(budget.estimatedGpuBytes, budget.textures.estimatedBytes + budget.shadows.estimatedBytes);
    assert.deepEqual(budget.estimatedBytesBreakdown, {
      textures: budget.textures.estimatedBytes,
      shadows: budget.shadows.estimatedBytes,
      cache: budget.cache.maxBytes,
    });
    assert.equal(budget.pacing.initialTarget, 60, 'no tier may be locked to 30');
    assert.equal(budget.pacing.targetFrameMs, FRAME_INTERVAL_MS[60]);
    assert.ok(budget.notes.some((note) => note.includes('not OS-reported VRAM')));
    assert.ok(budget.notes.some((note) => note.includes('untested-on-device')));
    assert.ok(budget.lod.refineAboveSse > budget.lod.coarsenBelowSse);
  }
});

test('Q2-mobile budgets are ordered high >= medium >= low and low disables shadows', () => {
  const high = createMobileBudget('high');
  const medium = createMobileBudget('medium');
  const low = createMobileBudget('low');
  const unsupported = createMobileBudget('unsupported');

  assert.ok(high.textures.maxTotalTexels > medium.textures.maxTotalTexels);
  assert.ok(medium.textures.maxTotalTexels > low.textures.maxTotalTexels);
  assert.ok(high.particles.maxCount > medium.particles.maxCount);
  assert.ok(medium.particles.maxCount > low.particles.maxCount);
  assert.ok(high.upload.maxBytesPerFrame > medium.upload.maxBytesPerFrame);
  assert.ok(medium.upload.maxBytesPerFrame > low.upload.maxBytesPerFrame);
  assert.ok(high.cache.maxBytes > medium.cache.maxBytes);
  assert.ok(medium.cache.maxBytes > low.cache.maxBytes);
  assert.ok(high.lod.maxDrawDistance > medium.lod.maxDrawDistance);
  assert.ok(medium.lod.maxDrawDistance > low.lod.maxDrawDistance);
  assert.ok(high.estimatedBytes > medium.estimatedBytes);
  assert.ok(medium.estimatedBytes > low.estimatedBytes);

  assert.equal(high.shadows.enabled, true);
  assert.equal(medium.shadows.enabled, true);
  assert.equal(low.shadows.enabled, false);
  assert.equal(low.shadows.estimatedBytes, 0);
  assert.equal(unsupported.estimatedBytes, 0);
  assert.equal(unsupported.renderingAllowed, false);
});

test('Q2-mobile budget overrides apply per item and invalid overrides throw', () => {
  const overridden = createMobileBudget('medium', {
    textures: { maxDimension: 1024, maxTotalTexels: 2_000_000 },
    shadows: { cascades: 1, resolution: 512, updateEveryFrames: 3 },
    particles: { maxCount: 1234 },
    lod: { maxDrawDistance: 150 },
    cache: { lruEntries: 32 },
    upload: { maxBytesPerFrame: 250_000 },
    renderScale: { maxScale: 0.9, initialScale: 0.8 },
  });
  assert.equal(overridden.textures.maxDimension, 1024);
  assert.equal(overridden.textures.maxTotalTexels, 2_000_000);
  assert.equal(overridden.textures.maxCount, 48, 'untouched fields keep the tier default');
  assert.equal(overridden.shadows.cascades, 1);
  assert.equal(overridden.shadows.resolution, 512);
  assert.equal(overridden.shadows.estimatedBytes, 1 * 512 * 512 * 4);
  assert.equal(overridden.particles.maxCount, 1234);
  assert.equal(overridden.lod.maxDrawDistance, 150);
  assert.equal(overridden.cache.lruEntries, 32);
  assert.equal(overridden.upload.maxBytesPerFrame, 250_000);
  assert.equal(overridden.renderScale.maxScale, 0.9);
  assert.ok(overridden.estimatedBytes < createMobileBudget('medium').estimatedBytes);

  assert.throws(() => createMobileBudget('medium', { textures: { maxDimension: -1 } }), RangeError);
  assert.throws(() => createMobileBudget('medium', { textures: { maxCount: 1.5 } }), RangeError);
  assert.throws(() => createMobileBudget('medium', { particles: { maxCount: Number.POSITIVE_INFINITY } }), RangeError);
  assert.throws(() => createMobileBudget('medium', { shadows: { enabled: true, cascades: 0 } }), RangeError);
  assert.throws(() => createMobileBudget('medium', { lod: { refineAboveSse: 2, coarsenBelowSse: 3 } }), RangeError);
  assert.throws(() => createMobileBudget('medium', { renderScale: { minScale: 0.9, maxScale: 0.5 } }), RangeError);
  assert.throws(() => createMobileBudget(null as unknown as MobileTier), TypeError);
});

// ---------------------------------------------------------------------------------------
// 5. background recovery
// ---------------------------------------------------------------------------------------

test('Q2-mobile hidden and stalled frames never enter the adaptive statistics', () => {
  const mixed: FrameSample[] = [
    ...window(FRAME_INTERVAL_MS[60], 20, 8),
    ...window(5000, 10, 5000, 'hidden'),
    ...window(800, 5, 800, 'active'),
    ...window(400, 5, 400, 'recovering'),
    ...window(120, 5, 120, 'loading'),
    { frameMs: Number.NaN, phase: 'active' },
    { frameMs: -3, phase: 'active' },
  ];
  const filtered = filterAdaptiveSamples(mixed);
  assert.equal(filtered.kept.length, 20);
  assert.equal(filtered.discarded, mixed.length - 20);
  assert.ok(filtered.discardedReasons.includes('hidden-phase'));
  assert.ok(filtered.discardedReasons.includes('recovering-phase'));
  assert.ok(filtered.discardedReasons.includes('loading-phase'));
  assert.ok(filtered.discardedReasons.includes('stalled-frame'));
  assert.ok(filtered.discardedReasons.includes('invalid'));

  const pacing = decideFramePacing(mixed, 'medium', createFramePacingState(60), 0);
  assert.equal(pacing.samplesUsed, 20);
  assert.equal(pacing.target, 60, 'a background pause must not be read as a slow device');
  assert.equal(pacing.changed, false);

  const shrunk = { ...createRenderScaleState('medium'), scale: 0.7 };
  const scale = decideRenderScale(shrunk, mixed, 0);
  assert.equal(scale.changed, false, 'hidden and stalled frames must not drive the scale down');
  assert.ok(scale.direction >= 0);
  assert.equal(scale.scale, 0.7);
  assert.equal(scale.samplesUsed, 20);
});

test('Q2-mobile visibility recovery purges stale samples, keeps the tier and suspends switching', () => {
  const nowMs = 120_000;
  const samples: FrameSample[] = [
    ...window(FRAME_INTERVAL_MS[60], 20, 8, 'active', nowMs - 400),
    ...window(60_000, 4, 60_000, 'hidden', nowMs - 60_000),
    ...window(900, 3, 900, 'active', nowMs - 900),
    ...window(FRAME_INTERVAL_MS[60], 10, 8, 'active', nowMs - 30_000),
  ];
  const pacing = createFramePacingState(60);
  pacing.slowWindows = 5;
  const renderScale = { ...createRenderScaleState('medium'), shrinkWindows: 4 };
  const result = handleVisibilityRecovery({ pacing, renderScale, samples, nowMs, hiddenSinceMs: nowMs - 60_000 });

  assert.equal(result.reason, 'long-hidden-period');
  assert.equal(result.resetAdaptive, true);
  assert.equal(result.hiddenMs, 60_000);
  assert.equal(result.samples.length, 20, 'only fresh active frames survive');
  assert.ok(result.discardedReasons.includes('hidden-phase'));
  assert.ok(result.discardedReasons.includes('stalled-frame'));
  assert.ok(result.discardedReasons.includes('stale'));
  assert.equal(result.pacing.slowWindows, 0);
  assert.equal(result.renderScale.shrinkWindows, 0);
  assert.equal(result.pacing.target, 60, 'recovery must not downgrade the device for a pause');
  assert.equal(result.renderScale.scale, renderScale.scale);

  const duringSuspension = decideFramePacing(result.samples, 'medium', result.pacing, nowMs + 100);
  assert.equal(duringSuspension.changed, false);
  assert.equal(duringSuspension.reason, 'suspended-after-recovery');
  const scaleDuringSuspension = decideRenderScale(result.renderScale, result.samples, nowMs + 100);
  assert.equal(scaleDuringSuspension.changed, false);
  assert.equal(scaleDuringSuspension.reason, 'suspended-after-recovery');

  const afterSuspension = decideFramePacing(result.samples, 'medium', result.pacing, nowMs + 2000);
  assert.equal(afterSuspension.target, 60);
  assert.equal(afterSuspension.reason, 'within-budget');
});

test('Q2-mobile short and absent hidden periods do not suspend adaptation', () => {
  const nowMs = 10_000;
  const base = { pacing: createFramePacingState(60), renderScale: createRenderScaleState('medium') };
  const short = handleVisibilityRecovery({ ...base, samples: window(16.7, 20), nowMs, hiddenSinceMs: nowMs - 200 });
  assert.equal(short.reason, 'short-hidden-period');
  assert.equal(short.resetAdaptive, false);
  assert.equal(short.pacing.adaptiveSuspendedUntilMs, null);

  const none = handleVisibilityRecovery({ ...base, samples: window(16.7, 20), nowMs });
  assert.equal(none.reason, 'no-hidden-period');
  assert.equal(none.hiddenMs, null);
  assert.equal(none.resetAdaptive, false);

  assert.throws(() => handleVisibilityRecovery({ ...base, nowMs: Number.NaN }), RangeError);
});

// ---------------------------------------------------------------------------------------
// 6. preserved mobile surfaces and PC-only download gate
// ---------------------------------------------------------------------------------------

test('Q2-mobile preserved mobile surfaces are declared and the pc-only gate runs before download', () => {
  assert.deepEqual([...PRESERVED_MOBILE_SURFACES], ['joystick', 'jump', 'look', 'interact', 'fullscreen', 'orientation']);

  assert.equal(shouldGatePcOnlyContent(null, { id: 'universe' }).gate, true);
  assert.equal(shouldGatePcOnlyContent(null, { id: 'universe' }).reason, 'tier-unknown');
  assert.equal(shouldGatePcOnlyContent('unsupported', { id: 'universe' }).gate, true);
  assert.equal(shouldGatePcOnlyContent('low', { id: 'universe' }).gate, true);
  assert.equal(shouldGatePcOnlyContent('medium', { id: 'universe' }).gate, true);
  assert.equal(shouldGatePcOnlyContent('medium', { id: 'universe' }).reason, 'below-min-tier');
  assert.equal(shouldGatePcOnlyContent('high', { id: 'universe' }).gate, false);
  assert.equal(shouldGatePcOnlyContent('medium', { id: 'universe', minTier: 'medium' }).gate, false);
  assert.equal(shouldGatePcOnlyContent('low', { id: 'light-pack', minTier: 'high', mobileApproved: true }).gate, false);
  assert.equal(shouldGatePcOnlyContent('low', { id: 'light-pack', minTier: 'high', mobileApproved: true }).reason, 'mobile-approved');
  assert.equal(shouldGatePcOnlyContent(null, { id: 'light-pack', mobileApproved: true }).gate, true);

  const plan = planPcOnlyDownloads('medium', [
    { id: 'universe' },
    { id: 'orbit' },
    { id: 'town-core', minTier: 'low' },
  ]);
  assert.deepEqual([...plan.allowed], ['town-core']);
  assert.deepEqual([...plan.gated], ['universe', 'orbit']);

  assert.throws(() => shouldGatePcOnlyContent('high', { id: '' }), RangeError);
  assert.throws(() => shouldGatePcOnlyContent('high', { id: 'x', minTier: 'ultra' as unknown as MobileTier }), RangeError);
});

test('Q2-mobile tier plan keeps every derived object null while the tier is unknown', () => {
  const unknown = createMobileTierPlan({});
  assert.equal(unknown.decision.tier, null);
  assert.equal(unknown.budget, null);
  assert.equal(unknown.pacing, null);
  assert.equal(unknown.renderScale, null);
  assert.equal(unknown.gate({ id: 'universe' }).gate, true);

  const unsupported = createMobileTierPlan({ webgpu: false, webgl2: false });
  assert.equal(unsupported.decision.tier, 'unsupported');
  assert.equal(unsupported.budget, null);
  assert.equal(unsupported.gate({ id: 'universe' }).gate, true);

  const decided = createMobileTierPlan(phoneFacts());
  assert.equal(decided.decision.tier, 'medium');
  assert.ok(decided.budget !== null);
  assert.equal(decided.budget?.tier, 'medium');
  assert.equal(decided.pacing?.target, 60);
  assert.equal(decided.renderScale?.scale, 1);
  assert.equal(decided.gate({ id: 'universe' }).gate, true);
});
