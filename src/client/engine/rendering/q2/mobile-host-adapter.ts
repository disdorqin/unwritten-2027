/**
 * Q2 mobile tiering, part 4: host wiring adapter.
 *
 * This file is the glue between the pure modules (`mobile-capabilities`, `mobile-pacing`,
 * `mobile-budget`) and a real renderer host. It exists so the host does not have to
 * re-implement windowing, pacing/render-scale sequencing and recovery handling.
 *
 * Hard contract:
 *  - RENDER / BUDGET / RHYTHM only. Physics, authority, map and gameplay are untouched.
 *  - The adapter NEVER calls a port. `onFrame` / `onVisibility` / `initialActions` return
 *    `MobileQualityAction` values; the host decides whether and when to execute them.
 *  - The preserved mobile surfaces (`joystick`, `jump`, `look`, `interact`, `fullscreen`,
 *    `orientation`) are not referenced here. `classifyFullscreenSupport` lives in a separate
 *    read-only module; this controller never uses it.
 *  - Locked at 30, the frame interval is vsync-pinned. Without `workMs` evidence the pacing
 *    target cannot rise back to 60; the adapter preserves that rule from `mobile-pacing`.
 *  - Nothing is measured on a phone here. Every threshold comes from the pure modules and
 *    stays `untested-on-device` / `external-pending`.
 *
 * Window semantics: samples are collected until `windowFrames` ACTIVE frames have arrived,
 * then one pacing decision and one render-scale decision are taken on that non-overlapping
 * window. Hidden / loading / recovering frames never enter the window, so a background pause
 * or a long download can never be counted as a slow device.
 */

import {
  createFramePacingState,
  createMobileBudget,
  createRenderScaleState,
  decideFramePacing,
  decideRenderScale,
  detectMobileTier,
  frameIntervalMs,
  framePacingPolicyForTier,
  handleVisibilityRecovery,
  renderScalePolicyForTier,
  type AdaptiveSamplePhase,
  type FramePacingReason,
  type FramePacingState,
  type FramePacingTarget,
  type FrameSample,
  type GraphicsBackend,
  type MobileBudget,
  type MobileBudgetOverrides,
  type MobileCapabilityFacts,
  type MobileCapabilityFactsInput,
  type MobileTier,
  type MobileTierDecision,
  type MobileTierThresholds,
  type RenderScaleReason,
  type RenderScaleState,
  type ShadowBudget,
  type TextureBudget,
  type TierReason,
  type UploadBudget,
  type VisibilityRecoveryPolicy,
  type VisibilityRecoveryReason,
} from './mobile-tier';

// ---------------------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------------------

/** Shadow quality names the host maps to its own cascades/resolution. */
export type MobileShadowLevel = 'off' | 'low' | 'medium' | 'high';

/** Host viewport in CSS pixels plus the current devicePixelRatio. */
export interface MobileViewport {
  width: number;
  height: number;
  devicePixelRatio: number;
}

export type MobileQualityProbeResult =
  | MobileCapabilityFactsInput
  | MobileCapabilityFacts
  | null
  | undefined;

/** Capability probe: a function called once at construction, or plain facts. */
export type MobileQualityProbe = MobileQualityProbeResult | (() => MobileQualityProbeResult);

/** One change the host should apply. The adapter never executes these itself. */
export type MobileQualityAction =
  | MobilePacingAction
  | MobileResolutionAction
  | MobileShadowAction
  | MobileParticleAction
  | MobileLodAction
  | MobileTextureBudgetAction
  | MobileUploadBudgetAction
  | MobileClearCachesAction;

export interface MobilePacingAction {
  port: 'pacing';
  targetFrameRate: FramePacingTarget;
  targetFrameMs: number;
  reason: 'initial' | FramePacingReason;
}

export interface MobileResolutionAction {
  port: 'resolution';
  scale: number;
  previousScale: number;
  reason: 'initial' | 'viewport-clamp' | RenderScaleReason;
}

export interface MobileShadowAction {
  port: 'shadow';
  level: MobileShadowLevel;
  reason: 'initial';
}

export interface MobileParticleAction {
  port: 'particles';
  maxCount: number;
  reason: 'initial';
}

export interface MobileLodAction {
  port: 'lod';
  distanceScale: number;
  reason: 'initial';
}

export interface MobileTextureBudgetAction {
  port: 'textureBudget';
  budget: TextureBudget;
  reason: 'initial';
}

export interface MobileUploadBudgetAction {
  port: 'uploadBudget';
  budget: UploadBudget;
  reason: 'initial';
}

export interface MobileClearCachesAction {
  port: 'clearCaches';
  reason: 'long-hidden-period';
}

/**
 * Injection ports. Every callback is optional; only wired ports produce actions. The
 * adapter only *stores* them and returns actions; it never invokes a port.
 */
export interface MobileQualityPorts {
  applyResolution?: (scale: number) => void;
  applyShadowLevel?: (level: MobileShadowLevel) => void;
  applyParticleCap?: (maxCount: number) => void;
  applyLodBias?: (distanceScale: number) => void;
  applyTextureBudget?: (budget: TextureBudget) => void;
  applyUploadBudget?: (budget: UploadBudget) => void;
  clearCaches?: () => void;
}

export interface MobileQualityControllerOptions extends MobileQualityPorts {
  /** Required: capability facts or a probe function. Missing probe throws. */
  probe: MobileQualityProbe;
  thresholds?: MobileTierThresholds;
  budgetOverrides?: MobileBudgetOverrides;
  /** Hard physical-pixel cap (width * height * dpr^2); undefined/null = uncapped. */
  pixelBudget?: number | null;
  /** Initial viewport. Used only for the pixel cap, never for tiering. */
  viewport?: MobileViewport | null;
  /** Active frames per decision window. Default 30, raised to the tier's minSamples. */
  windowFrames?: number;
  /** Clock injection for tests. Defaults to performance.now() / Date.now(). */
  now?: () => number;
  /** Background recovery policy passthrough. */
  recoveryPolicy?: Partial<VisibilityRecoveryPolicy>;
}

export interface MobileQualityEmitted {
  resolution: number | null;
  shadowLevel: MobileShadowLevel | null;
  particleCap: number | null;
  lodBias: number | null;
}

export interface MobileQualityDescription {
  module: 'q2-mobile-host-adapter';
  evidence: readonly string[];
  tier: MobileTier | null;
  status: MobileTierDecision['status'];
  backend: GraphicsBackend;
  fallback: 'webgl2' | null;
  tierReason: TierReason;
  confidence: number;
  unknownFacts: readonly string[];
  probeError: string | null;
  /** null while the tier is unknown / unsupported: no frame rhythm was decided. */
  targetFrameRate: FramePacingTarget | null;
  targetFrameMs: number | null;
  pacing: {
    target: FramePacingTarget;
    slowWindows: number;
    fastWindows: number;
    switches: number;
    lastSwitchAtMs: number | null;
    adaptiveSuspendedUntilMs: number | null;
  } | null;
  renderScale: {
    scale: number;
    minScale: number;
    maxScale: number;
    effectiveMaxScale: number;
    initialScale: number;
    targetFrameMs: number;
    changes: number;
    lastDirection: -1 | 0 | 1;
    lastChangeAtMs: number | null;
    adaptiveSuspendedUntilMs: number | null;
  } | null;
  window: {
    frames: number;
    samplesInWindow: number;
    windowsEvaluated: number;
    skippedNonActive: number;
    invalidSamples: number;
  };
  viewport: MobileViewport | null;
  viewportPixels: number | null;
  pixelBudget: number | null;
  pixelCap: number | null;
  phase: AdaptiveSamplePhase;
  hiddenSinceMs: number | null;
  lastPacingReason: FramePacingReason | null;
  lastScaleReason: RenderScaleReason | null;
  lastVisibilityReason: VisibilityRecoveryReason | null;
  /** Values the adapter last told the host to apply. Not proof the host applied them. */
  emitted: MobileQualityEmitted;
  desired: {
    shadowLevel: MobileShadowLevel;
    particleCap: number;
    lodBias: number;
    textureMaxDimension: number;
    textureMaxCount: number;
    textureMaxTotalTexels: number;
    uploadBytesPerFrame: number;
    uploadsPerFrame: number;
  } | null;
  wiredPorts: readonly string[];
  notes: readonly string[];
}

export interface MobileQualityController {
  readonly tier: MobileTier | null;
  readonly budget: MobileBudget | null;
  /** null while the tier is unknown / unsupported. */
  readonly targetFrameRate: FramePacingTarget | null;
  readonly renderScale: number;
  initialActions(): readonly MobileQualityAction[];
  onFrame(sample: FrameSample | readonly FrameSample[]): readonly MobileQualityAction[];
  onVisibility(hidden: boolean, hiddenSinceMs?: number | null): readonly MobileQualityAction[];
  setPhase(phase: AdaptiveSamplePhase): void;
  setViewport(viewport: MobileViewport | null): readonly MobileQualityAction[];
  describe(): MobileQualityDescription;
}

// ---------------------------------------------------------------------------------------
// Pure helpers (exported for hosts, tools and tests)
// ---------------------------------------------------------------------------------------

const PHASES: readonly AdaptiveSamplePhase[] = ['active', 'loading', 'hidden', 'recovering'];

function isPhase(value: unknown): value is AdaptiveSamplePhase {
  return typeof value === 'string' && (PHASES as readonly string[]).includes(value);
}

/**
 * Maps a shadow budget to a stable level name. Overrides are honoured: an enabled budget
 * with >= 3 cascades or >= 1536 px reads as `high`, >= 1024 px as `medium`, otherwise `low`.
 * Disabled shadows always read `off` (the low tier default).
 */
export function shadowLevelForBudget(shadows: ShadowBudget): MobileShadowLevel {
  if (shadows === null || typeof shadows !== 'object') throw new TypeError('shadows budget must be an object');
  if (!shadows.enabled) return 'off';
  if (shadows.cascades >= 3 || shadows.resolution >= 1536) return 'high';
  if (shadows.resolution >= 1024) return 'medium';
  return 'low';
}

/** Validates a viewport and returns its physical pixel count (CSS px * dpr^2). */
export function viewportPixelCount(viewport: MobileViewport): number {
  if (viewport === null || typeof viewport !== 'object') throw new TypeError('viewport must be an object');
  const { width, height, devicePixelRatio } = viewport;
  for (const [name, value] of [
    ['width', width],
    ['height', height],
    ['devicePixelRatio', devicePixelRatio],
  ] as const) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new RangeError(`viewport.${name} must be a positive finite number`);
    }
  }
  return width * height * devicePixelRatio * devicePixelRatio;
}

/**
 * Scale ceiling implied by a hard pixel budget: sqrt(pixelBudget / viewportPixels).
 * Values above 1 are returned as-is; the render-scale policy caps at 1 separately.
 */
export function pixelBudgetScaleCap(viewportPixels: number, pixelBudget: number): number {
  if (typeof viewportPixels !== 'number' || !Number.isFinite(viewportPixels) || viewportPixels <= 0) {
    throw new RangeError('viewportPixels must be a positive finite number');
  }
  if (typeof pixelBudget !== 'number' || !Number.isFinite(pixelBudget) || pixelBudget <= 0) {
    throw new RangeError('pixelBudget must be a positive finite number');
  }
  return Math.sqrt(pixelBudget / viewportPixels);
}

function defaultClock(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

function readPort<Args extends unknown[]>(
  value: ((...args: Args) => void) | undefined,
  name: string,
): ((...args: Args) => void) | null {
  if (value === undefined) return null;
  if (typeof value !== 'function') throw new TypeError(`${name} must be a function when provided`);
  return value;
}

function finitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function effectiveMaxScale(
  state: RenderScaleState,
  viewportPixels: number | null,
  pixelBudget: number | null,
): number {
  if (pixelBudget === null || viewportPixels === null) return state.policy.maxScale;
  const cap = pixelBudgetScaleCap(viewportPixels, pixelBudget);
  return Math.max(state.policy.minScale, Math.min(state.policy.maxScale, cap));
}

// ---------------------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------------------

const DEFAULT_WINDOW_FRAMES = 30;
const MAX_WINDOW_FRAMES = 3600;
const EVIDENCE_NOTES = Object.freeze([
  'untested-on-device: no phone was measured for this wiring (external-pending)',
  'all thresholds come from the pure Q2 mobile modules and remain provisional heuristics',
  'the adapter never calls a port; returned actions are proposals for the host',
  'locked at 30, a return to 60 requires measured workMs headroom',
]);

/**
 * Builds the stateful glue controller. The tier is decided exactly once, at construction,
 * from the injected facts. An unknown tier yields no budget, no pacing and no actions; the
 * host must decide explicitly instead of inheriting a guessed quality level.
 */
export function createMobileQualityController(
  options: MobileQualityControllerOptions,
): MobileQualityController {
  if (options === null || typeof options !== 'object') throw new TypeError('controller options must be an object');
  if (options.probe === undefined) throw new TypeError('options.probe is required (facts or a probe function)');
  if (options.thresholds !== undefined && (options.thresholds === null || typeof options.thresholds !== 'object')) {
    throw new TypeError('options.thresholds must be an object when provided');
  }

  const thresholds = options.thresholds;
  // Validate thresholds before any probe error can be swallowed.
  const unknownDecision = detectMobileTier(null, thresholds);

  const clock = options.now ?? defaultClock;
  if (typeof clock !== 'function') throw new TypeError('options.now must be a function');

  let probeError: string | null = null;
  let decision: MobileTierDecision;
  try {
    const probed = typeof options.probe === 'function' ? options.probe() : options.probe;
    decision = detectMobileTier(probed, thresholds);
  } catch (error) {
    probeError = error instanceof Error ? error.message : String(error);
    decision = unknownDecision;
  }

  const tier = decision.tier;
  const decided = tier !== null && tier !== 'unsupported';
  const budget = decided ? createMobileBudget(tier, options.budgetOverrides ?? {}) : null;

  const requestedWindow = options.windowFrames ?? DEFAULT_WINDOW_FRAMES;
  if (!Number.isInteger(requestedWindow) || requestedWindow < 1 || requestedWindow > MAX_WINDOW_FRAMES) {
    throw new RangeError(`windowFrames must be an integer in [1, ${MAX_WINDOW_FRAMES}]`);
  }
  const windowFrames = decided
    ? Math.max(
      requestedWindow,
      framePacingPolicyForTier(tier).minSamples,
      renderScalePolicyForTier(tier).minSamples,
    )
    : requestedWindow;

  let pacing: FramePacingState | null = decided ? createFramePacingState(60) : null;
  let renderScale: RenderScaleState | null = decided ? createRenderScaleState(tier) : null;

  // --- viewport / pixel budget --------------------------------------------------------
  let viewport: MobileViewport | null = null;
  let viewportPixels: number | null = null;
  const pixelBudget = options.pixelBudget ?? null;
  if (pixelBudget !== null) {
    if (typeof pixelBudget !== 'number' || !Number.isFinite(pixelBudget) || pixelBudget <= 0) {
      throw new RangeError('pixelBudget must be a positive finite number or null');
    }
  }
  if (options.viewport !== undefined && options.viewport !== null) {
    viewport = { ...options.viewport };
    viewportPixels = viewportPixelCount(viewport);
  }
  if (renderScale !== null && viewportPixels !== null) {
    renderScale = {
      ...renderScale,
      viewportPixels,
      pixelBudget,
      scale: Math.min(
        renderScale.policy.initialScale,
        effectiveMaxScale(renderScale, viewportPixels, pixelBudget),
      ),
    };
  } else if (renderScale !== null) {
    renderScale = { ...renderScale, pixelBudget };
  }

  // --- ports --------------------------------------------------------------------------
  const applyResolution = readPort(options.applyResolution, 'applyResolution');
  const applyShadowLevel = readPort(options.applyShadowLevel, 'applyShadowLevel');
  const applyParticleCap = readPort(options.applyParticleCap, 'applyParticleCap');
  const applyLodBias = readPort(options.applyLodBias, 'applyLodBias');
  const applyTextureBudget = readPort(options.applyTextureBudget, 'applyTextureBudget');
  const applyUploadBudget = readPort(options.applyUploadBudget, 'applyUploadBudget');
  const clearCaches = readPort(options.clearCaches, 'clearCaches');
  const wiredPorts: string[] = [];
  if (applyResolution) wiredPorts.push('resolution');
  if (applyShadowLevel) wiredPorts.push('shadow');
  if (applyParticleCap) wiredPorts.push('particles');
  if (applyLodBias) wiredPorts.push('lod');
  if (applyTextureBudget) wiredPorts.push('textureBudget');
  if (applyUploadBudget) wiredPorts.push('uploadBudget');
  if (clearCaches) wiredPorts.push('clearCaches');

  // --- mutable state ------------------------------------------------------------------
  const buffer: FrameSample[] = [];
  let phase: AdaptiveSamplePhase = 'active';
  let hiddenSinceMs: number | null = null;
  let windowsEvaluated = 0;
  let skippedNonActive = 0;
  let invalidSamples = 0;
  let lastPacingReason: FramePacingReason | null = null;
  let lastScaleReason: RenderScaleReason | null = null;
  let lastVisibilityReason: VisibilityRecoveryReason | null = null;
  const emitted: MobileQualityEmitted = {
    resolution: null,
    shadowLevel: null,
    particleCap: null,
    lodBias: null,
  };

  function resetWindowCounters(): void {
    if (pacing !== null) pacing = { ...pacing, slowWindows: 0, fastWindows: 0 };
    if (renderScale !== null) renderScale = { ...renderScale, shrinkWindows: 0, growWindows: 0 };
  }

  function resolutionAction(
    previousScale: number,
    scale: number,
    reason: 'initial' | 'viewport-clamp' | RenderScaleReason,
  ): MobileQualityAction[] {
    emitted.resolution = scale;
    if (!applyResolution) return [];
    return [{ port: 'resolution', scale, previousScale, reason }];
  }

  function evaluateWindow(): MobileQualityAction[] {
    if (pacing === null || renderScale === null || tier === null) return [];
    const nowMs = clock();
    if (!Number.isFinite(nowMs)) {
      // A broken clock must not poison cooldowns; drop the window without deciding.
      buffer.length = 0;
      invalidSamples += 1;
      return [];
    }

    const samples = buffer.slice();
    buffer.length = 0;

    // Both decisions see the target that was in force while the window was measured.
    const pacingDecision = decideFramePacing(samples, tier, pacing, nowMs);
    const scaleDecision = decideRenderScale(renderScale, samples, nowMs);
    windowsEvaluated += 1;
    lastPacingReason = pacingDecision.reason;
    lastScaleReason = scaleDecision.reason;

    pacing = pacingDecision.state;
    renderScale = scaleDecision.state;

    const actions: MobileQualityAction[] = [];
    if (pacingDecision.changed) {
      const targetFrameMs = frameIntervalMs(pacingDecision.target);
      // The window was measured against the old target; retarget the next one.
      renderScale = {
        ...renderScale,
        targetFrameMs,
        shrinkWindows: 0,
        growWindows: 0,
      };
      actions.push({
        port: 'pacing',
        targetFrameRate: pacingDecision.target,
        targetFrameMs,
        reason: pacingDecision.reason,
      });
    }
    if (scaleDecision.changed) {
      actions.push(...resolutionAction(scaleDecision.previousScale, scaleDecision.scale, scaleDecision.reason));
    }
    return actions;
  }

  function ingest(input: FrameSample): MobileQualityAction[] {
    if (pacing === null || renderScale === null || tier === null) return [];
    if (input === null || typeof input !== 'object') {
      invalidSamples += 1;
      return [];
    }
    if (!finitePositive(input.frameMs)) {
      invalidSamples += 1;
      return [];
    }
    const samplePhase = input.phase ?? phase;
    if (!isPhase(samplePhase)) {
      invalidSamples += 1;
      return [];
    }
    if (samplePhase !== 'active') {
      skippedNonActive += 1;
      return [];
    }
    const nowMs = clock();
    if (!Number.isFinite(nowMs)) {
      invalidSamples += 1;
      return [];
    }
    const timestamp = typeof input.t === 'number' && Number.isFinite(input.t) ? input.t : nowMs;
    buffer.push({
      frameMs: input.frameMs,
      workMs: input.workMs ?? null,
      phase: 'active',
      t: timestamp,
    });
    if (buffer.length < windowFrames) return [];
    return evaluateWindow();
  }

  function initialActions(): readonly MobileQualityAction[] {
    if (pacing === null || renderScale === null || budget === null || tier === null) return [];
    const actions: MobileQualityAction[] = [{
      port: 'pacing',
      targetFrameRate: 60,
      targetFrameMs: frameIntervalMs(60),
      reason: 'initial',
    }];
    actions.push(...resolutionAction(renderScale.scale, renderScale.scale, 'initial'));

    if (applyShadowLevel) {
      const level = shadowLevelForBudget(budget.shadows);
      emitted.shadowLevel = level;
      actions.push({ port: 'shadow', level, reason: 'initial' });
    }
    if (applyParticleCap) {
      emitted.particleCap = budget.particles.maxCount;
      actions.push({ port: 'particles', maxCount: budget.particles.maxCount, reason: 'initial' });
    }
    if (applyLodBias) {
      emitted.lodBias = budget.lod.distanceScale;
      actions.push({ port: 'lod', distanceScale: budget.lod.distanceScale, reason: 'initial' });
    }
    if (applyTextureBudget) {
      actions.push({ port: 'textureBudget', budget: budget.textures, reason: 'initial' });
    }
    if (applyUploadBudget) {
      actions.push({ port: 'uploadBudget', budget: budget.upload, reason: 'initial' });
    }
    return actions;
  }

  function onFrame(sample: FrameSample | readonly FrameSample[]): readonly MobileQualityAction[] {
    const inputs: readonly FrameSample[] = Array.isArray(sample) ? sample : [sample as FrameSample];
    const actions: MobileQualityAction[] = [];
    for (const input of inputs) actions.push(...ingest(input));
    return actions;
  }

  function onVisibility(hidden: boolean, hiddenSinceInput?: number | null): readonly MobileQualityAction[] {
    if (typeof hidden !== 'boolean') throw new TypeError('hidden must be a boolean');
    if (hidden) {
      if (hiddenSinceInput !== undefined && hiddenSinceInput !== null
        && (typeof hiddenSinceInput !== 'number' || !Number.isFinite(hiddenSinceInput) || hiddenSinceInput < 0)) {
        throw new RangeError('hiddenSinceMs must be a non-negative finite number when provided');
      }
      const hiddenSince = hiddenSinceInput ?? clock();
      if (!Number.isFinite(hiddenSince)) throw new RangeError('clock returned a non-finite time');
      phase = 'hidden';
      hiddenSinceMs = hiddenSince;
      // A partial pre-hide window must not merge with post-hide frames.
      buffer.length = 0;
      resetWindowCounters();
      return [];
    }

    if (pacing === null || renderScale === null) {
      phase = 'active';
      hiddenSinceMs = null;
      return [];
    }
    const nowMs = clock();
    if (!Number.isFinite(nowMs)) throw new RangeError('clock returned a non-finite time');
    const result = handleVisibilityRecovery({
      pacing,
      renderScale,
      samples: buffer,
      nowMs,
      hiddenSinceMs: hiddenSinceMs ?? hiddenSinceInput ?? null,
      policy: options.recoveryPolicy,
    });
    pacing = result.pacing;
    renderScale = result.renderScale;
    lastVisibilityReason = result.reason;
    buffer.length = 0;
    phase = 'active';
    hiddenSinceMs = null;
    if (result.resetAdaptive && clearCaches) {
      return [{ port: 'clearCaches', reason: 'long-hidden-period' }];
    }
    return [];
  }

  function setPhase(next: AdaptiveSamplePhase): void {
    if (!isPhase(next)) throw new RangeError(`unknown adaptive phase ${String(next)}`);
    if (next === phase) return;
    phase = next;
    if (next !== 'active') {
      // Do not let frames from before a loading/hidden gap join the next window.
      buffer.length = 0;
      resetWindowCounters();
    }
    if (next !== 'hidden') hiddenSinceMs = null;
  }

  function setViewport(next: MobileViewport | null): readonly MobileQualityAction[] {
    if (next === null) {
      viewport = null;
      viewportPixels = null;
      if (renderScale !== null) renderScale = { ...renderScale, viewportPixels: null };
      return [];
    }
    const pixels = viewportPixelCount(next);
    viewport = { ...next };
    viewportPixels = pixels;
    if (renderScale === null) return [];
    renderScale = { ...renderScale, viewportPixels: pixels, pixelBudget };

    if (pixelBudget === null) return [];
    const maxScale = effectiveMaxScale(renderScale, pixels, pixelBudget);
    if (renderScale.scale <= maxScale + 1e-9) return [];

    const previousScale = renderScale.scale;
    const nowMs = clock();
    renderScale = {
      ...renderScale,
      scale: maxScale,
      lastChangeAtMs: Number.isFinite(nowMs) ? nowMs : renderScale.lastChangeAtMs,
      lastDirection: -1,
      changes: renderScale.changes + 1,
      shrinkWindows: 0,
      growWindows: 0,
    };
    return resolutionAction(previousScale, maxScale, 'viewport-clamp');
  }

  function describe(): MobileQualityDescription {
    const effective = renderScale === null
      ? null
      : effectiveMaxScale(renderScale, viewportPixels, pixelBudget);
    const pixelCap = viewportPixels !== null && pixelBudget !== null
      ? pixelBudgetScaleCap(viewportPixels, pixelBudget)
      : null;
    return {
      module: 'q2-mobile-host-adapter',
      evidence: ['untested-on-device', 'external-pending'],
      tier,
      status: decision.status,
      backend: decision.backend,
      fallback: decision.fallback,
      tierReason: decision.reason,
      confidence: decision.confidence,
      unknownFacts: decision.unknownFacts,
      probeError,
      targetFrameRate: pacing === null ? null : pacing.target,
      targetFrameMs: pacing === null ? null : frameIntervalMs(pacing.target),
      pacing: pacing === null ? null : {
        target: pacing.target,
        slowWindows: pacing.slowWindows,
        fastWindows: pacing.fastWindows,
        switches: pacing.switches,
        lastSwitchAtMs: pacing.lastSwitchAtMs,
        adaptiveSuspendedUntilMs: pacing.adaptiveSuspendedUntilMs,
      },
      renderScale: renderScale === null ? null : {
        scale: renderScale.scale,
        minScale: renderScale.policy.minScale,
        maxScale: renderScale.policy.maxScale,
        effectiveMaxScale: effective ?? renderScale.policy.maxScale,
        initialScale: renderScale.policy.initialScale,
        targetFrameMs: renderScale.targetFrameMs,
        changes: renderScale.changes,
        lastDirection: renderScale.lastDirection,
        lastChangeAtMs: renderScale.lastChangeAtMs,
        adaptiveSuspendedUntilMs: renderScale.adaptiveSuspendedUntilMs,
      },
      window: {
        frames: windowFrames,
        samplesInWindow: buffer.length,
        windowsEvaluated,
        skippedNonActive,
        invalidSamples,
      },
      viewport,
      viewportPixels,
      pixelBudget,
      pixelCap,
      phase,
      hiddenSinceMs,
      lastPacingReason,
      lastScaleReason,
      lastVisibilityReason,
      emitted: { ...emitted },
      desired: budget === null ? null : {
        shadowLevel: shadowLevelForBudget(budget.shadows),
        particleCap: budget.particles.maxCount,
        lodBias: budget.lod.distanceScale,
        textureMaxDimension: budget.textures.maxDimension,
        textureMaxCount: budget.textures.maxCount,
        textureMaxTotalTexels: budget.textures.maxTotalTexels,
        uploadBytesPerFrame: budget.upload.maxBytesPerFrame,
        uploadsPerFrame: budget.upload.maxUploadsPerFrame,
      },
      wiredPorts,
      notes: EVIDENCE_NOTES,
    };
  }

  return {
    get tier() { return tier; },
    get budget() { return budget; },
    get targetFrameRate() { return pacing === null ? null : pacing.target; },
    get renderScale() { return renderScale === null ? 1 : renderScale.scale; },
    initialActions,
    onFrame,
    onVisibility,
    setPhase,
    setViewport,
    describe,
  };
}
