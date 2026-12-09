/**
 * Q2 mobile tiering, part 1: capability facts -> device tier decision.
 *
 * Contract (read before wiring):
 *  - Input is CAPABILITY FACTS only. The User-Agent string is never read and is never
 *    allowed to decide hardware class; `probeBrowserCapabilities` deliberately ignores
 *    `navigator.userAgent` even when the port exposes it.
 *  - Unknown is a first-class answer. When the graphics backend cannot be established, or
 *    when no capacity fact at all is available, the tier is `null` with
 *    `status: 'unknown'`. The host must not substitute a guessed tier.
 *  - Software rendering is always reported explicitly through `softwareRenderer`.
 *  - WebGPU and the WebGL2 fallback are both covered: `backend` names the backend the host
 *    should use and `fallback` names the path taken when WebGPU is unusable.
 *
 * Everything here is a pure function over injected facts. No DOM, no `navigator`, no
 * `matchMedia` is touched directly; `probeBrowserCapabilities` only reads the port object
 * the host passes in, so the same code runs in pure Node tests.
 *
 * NOT VERIFIED ON DEVICE. Every threshold below is a provisional heuristic; no phone was
 * measured for this module (`external-pending`). Host tuning must go through
 * `MobileTierThresholds` overrides, not through edits to call sites.
 */

export type MobileTier = 'high' | 'medium' | 'low' | 'unsupported';
export type GraphicsBackend = 'webgpu' | 'webgl2' | 'none' | 'unknown';

/** Raw facts as the host can supply them. Every field may be absent or explicitly null. */
export interface MobileCapabilityFactsInput {
  /** True only when a WebGPU adapter was actually acquired. null = not probed / still pending. */
  webgpu?: boolean | null;
  /** `navigator.gpu` exists. Distinct from `webgpu`: the API can exist with no usable adapter. */
  webgpuApiPresent?: boolean | null;
  webgl2?: boolean | null;
  /** Host-proven software rasteriser (SwiftShader / llvmpipe / WARP ...). */
  softwareRenderer?: boolean | null;
  /** Unmasked renderer string. Used ONLY to recognise software rendering, never to rank hardware. */
  rendererString?: string | null;
  hardwareConcurrency?: number | null;
  /** `navigator.deviceMemory` in GiB. Absent on Safari/Firefox; absence stays unknown. */
  deviceMemoryGb?: number | null;
  /** `matchMedia('(pointer: coarse)').matches`. */
  coarsePointer?: boolean | null;
  devicePixelRatio?: number | null;
  screenWidth?: number | null;
  screenHeight?: number | null;
  maxTextureSize?: number | null;
}

/** Fully normalised facts: no undefined, unknown is `null`. */
export interface MobileCapabilityFacts {
  webgpu: boolean | null;
  webgpuApiPresent: boolean | null;
  webgl2: boolean | null;
  softwareRenderer: boolean | null;
  rendererString: string | null;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  coarsePointer: boolean | null;
  devicePixelRatio: number | null;
  screenWidth: number | null;
  screenHeight: number | null;
  maxTextureSize: number | null;
}

export interface NormalizedCapabilities {
  facts: MobileCapabilityFacts;
  /** Field names that could not be established, with the reason. Never silently defaulted. */
  unknown: readonly string[];
}

export const UNKNOWN_CAPABILITY_FACTS: MobileCapabilityFacts = Object.freeze({
  webgpu: null,
  webgpuApiPresent: null,
  webgl2: null,
  softwareRenderer: null,
  rendererString: null,
  hardwareConcurrency: null,
  deviceMemoryGb: null,
  coarsePointer: null,
  devicePixelRatio: null,
  screenWidth: null,
  screenHeight: null,
  maxTextureSize: null,
});

const BOOLEAN_FIELDS = [
  'webgpu',
  'webgpuApiPresent',
  'webgl2',
  'softwareRenderer',
  'coarsePointer',
] as const;

const NUMBER_FIELDS = [
  'hardwareConcurrency',
  'deviceMemoryGb',
  'devicePixelRatio',
  'screenWidth',
  'screenHeight',
  'maxTextureSize',
] as const;

type BooleanField = (typeof BOOLEAN_FIELDS)[number];
type NumberField = (typeof NUMBER_FIELDS)[number];

function readBoolean(
  source: Record<string, unknown>,
  field: BooleanField,
  unknown: string[],
): boolean | null {
  const value = source[field];
  if (value === undefined || value === null) {
    unknown.push(`${field}:not-provided`);
    return null;
  }
  if (typeof value !== 'boolean') throw new TypeError(`${field} must be a boolean or null`);
  return value;
}

function readNumber(
  source: Record<string, unknown>,
  field: NumberField,
  unknown: string[],
  min: number,
): number | null {
  const value = source[field];
  if (value === undefined || value === null) {
    unknown.push(`${field}:not-provided`);
    return null;
  }
  if (typeof value !== 'number') throw new TypeError(`${field} must be a number or null`);
  if (!Number.isFinite(value) || value < min) {
    unknown.push(`${field}:non-finite-or-out-of-range`);
    return null;
  }
  return value;
}

/**
 * Validates and normalises raw facts. Wrong JavaScript types throw; missing or
 * out-of-range values become `null` and are listed in `unknown`.
 */
export function normalizeCapabilityFacts(input: MobileCapabilityFactsInput | null | undefined): NormalizedCapabilities {
  const unknown: string[] = [];
  if (input === null || input === undefined) {
    return { facts: { ...UNKNOWN_CAPABILITY_FACTS }, unknown: [...Object.keys(UNKNOWN_CAPABILITY_FACTS)].map((k) => `${k}:not-provided`) };
  }
  if (typeof input !== 'object') throw new TypeError('capability facts must be an object');
  const source = input as unknown as Record<string, unknown>;

  let rendererString: string | null = null;
  if (source.rendererString === undefined || source.rendererString === null) {
    unknown.push('rendererString:not-provided');
  } else if (typeof source.rendererString !== 'string') {
    throw new TypeError('rendererString must be a string or null');
  } else if (source.rendererString.trim().length > 0) {
    rendererString = source.rendererString;
  } else {
    unknown.push('rendererString:empty');
  }

  const facts: MobileCapabilityFacts = {
    webgpu: readBoolean(source, 'webgpu', unknown),
    webgpuApiPresent: readBoolean(source, 'webgpuApiPresent', unknown),
    webgl2: readBoolean(source, 'webgl2', unknown),
    softwareRenderer: readBoolean(source, 'softwareRenderer', unknown),
    rendererString,
    hardwareConcurrency: readNumber(source, 'hardwareConcurrency', unknown, 1),
    deviceMemoryGb: readNumber(source, 'deviceMemoryGb', unknown, 0),
    coarsePointer: readBoolean(source, 'coarsePointer', unknown),
    devicePixelRatio: readNumber(source, 'devicePixelRatio', unknown, 0),
    screenWidth: readNumber(source, 'screenWidth', unknown, 0),
    screenHeight: readNumber(source, 'screenHeight', unknown, 0),
    maxTextureSize: readNumber(source, 'maxTextureSize', unknown, 1),
  };
  return { facts, unknown };
}

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|softpipe|software|basic render|warp|mesa offscreen/i;

/**
 * True when the unmasked renderer string names a CPU rasteriser. This is the only use of
 * the renderer string: it never ranks or identifies real GPU hardware.
 */
export function isSoftwareRendererString(rendererString: string | null | undefined): boolean {
  if (typeof rendererString !== 'string' || rendererString.length === 0) return false;
  return SOFTWARE_RENDERER_PATTERN.test(rendererString);
}

/** Injected browser surface. Anything absent stays unknown; nothing is defaulted. */
export interface CapabilityProbeEnvironment {
  navigator?: {
    gpu?: unknown;
    hardwareConcurrency?: unknown;
    deviceMemory?: unknown;
    /** Accepted and ignored on purpose: UA must not drive tiering. */
    userAgent?: unknown;
  } | null;
  matchMedia?: ((query: string) => { matches: boolean }) | null;
  screen?: { width?: unknown; height?: unknown } | null;
  devicePixelRatio?: unknown;
  /** WebGL2 context used only to read the unmasked renderer string. */
  gl?: {
    getExtension?: (name: string) => unknown;
    getParameter?: (parameter: number) => unknown;
  } | null;
  /** Host result of `navigator.gpu.requestAdapter()`. null while still pending. */
  webgpuAdapterAcquired?: boolean | null;
  webgl2Available?: boolean | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readUnmaskedRenderer(gl: CapabilityProbeEnvironment['gl']): string | null {
  if (!gl || typeof gl.getExtension !== 'function' || typeof gl.getParameter !== 'function') return null;
  try {
    const extension = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL?: number } | null;
    const parameter = extension?.UNMASKED_RENDERER_WEBGL;
    if (parameter === undefined) return null;
    const value = gl.getParameter(parameter);
    return typeof value === 'string' && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Reads capability facts from an injected browser-like port. Never touches globals, never
 * reads the User-Agent. `webgpu` stays null while the adapter request is pending.
 */
export function probeBrowserCapabilities(env: CapabilityProbeEnvironment | null | undefined): NormalizedCapabilities {
  const unknown: string[] = [];
  const source = asRecord(env) ?? {};
  const navigatorLike = asRecord(source.navigator);
  const gl = (source.gl ?? null) as CapabilityProbeEnvironment['gl'];
  const screenLike = asRecord(source.screen);

  if (navigatorLike === null) unknown.push('navigator:not-provided');

  const webgpuApiPresent: boolean | null = navigatorLike === null
    ? null
    : typeof navigatorLike.gpu === 'object' && navigatorLike.gpu !== null;
  if (webgpuApiPresent === null) unknown.push('webgpuApiPresent:navigator-missing');
  if (webgpuApiPresent === false) unknown.push('webgpuApiPresent:api-absent');

  let webgpu: boolean | null = null;
  if (source.webgpuAdapterAcquired === true) webgpu = webgpuApiPresent !== false;
  else if (source.webgpuAdapterAcquired === false) webgpu = false;
  else if (webgpuApiPresent === false) webgpu = false;
  else unknown.push('webgpu:adapter-not-probed');

  let webgl2: boolean | null = null;
  if (typeof source.webgl2Available === 'boolean') webgl2 = source.webgl2Available;
  else if (gl) webgl2 = true;
  else unknown.push('webgl2:not-probed');

  const rendererString = readUnmaskedRenderer(gl);
  if (rendererString === null) unknown.push('rendererString:unavailable');

  let coarsePointer: boolean | null = null;
  if (typeof source.matchMedia === 'function') {
    try {
      const result = (source.matchMedia as (q: string) => { matches: boolean })('(pointer: coarse)');
      coarsePointer = typeof result?.matches === 'boolean' ? result.matches : null;
    } catch {
      coarsePointer = null;
    }
  }
  if (coarsePointer === null) unknown.push('coarsePointer:unavailable');

  const numberOrNull = (value: unknown, name: string, min: number): number | null => {
    if (value === undefined || value === null) {
      unknown.push(`${name}:not-provided`);
      return null;
    }
    if (typeof value !== 'number') throw new TypeError(`${name} must be a number`);
    if (!Number.isFinite(value) || value < min) {
      unknown.push(`${name}:non-finite-or-out-of-range`);
      return null;
    }
    return value;
  };

  const softwareRenderer = rendererString === null ? null : isSoftwareRendererString(rendererString);

  return {
    facts: {
      webgpu,
      webgpuApiPresent,
      webgl2,
      softwareRenderer,
      rendererString,
      hardwareConcurrency: numberOrNull(navigatorLike?.hardwareConcurrency, 'hardwareConcurrency', 1),
      deviceMemoryGb: numberOrNull(navigatorLike?.deviceMemory, 'deviceMemoryGb', 0),
      coarsePointer,
      devicePixelRatio: numberOrNull(source.devicePixelRatio, 'devicePixelRatio', 0),
      screenWidth: numberOrNull(screenLike?.width, 'screenWidth', 0),
      screenHeight: numberOrNull(screenLike?.height, 'screenHeight', 0),
      maxTextureSize: null,
    },
    unknown,
  };
}

/** Per-signal weights. Also drive `confidence`: known weight / total weight. */
export interface MobileTierThresholds {
  highScore: number;
  mediumScore: number;
  weightCores: number;
  weightMemory: number;
  weightTexture: number;
  weightPointer: number;
  weightPixels: number;
}

export const DEFAULT_TIER_THRESHOLDS: MobileTierThresholds = Object.freeze({
  highScore: 2,
  mediumScore: -0.5,
  weightCores: 3,
  weightMemory: 3,
  weightTexture: 2,
  weightPointer: 1,
  weightPixels: 1,
});

export type TierReason =
  | 'no-graphics-backend'
  | 'capabilities-unavailable'
  | 'no-capacity-facts'
  | 'software-renderer'
  | 'capacity-score'
  | 'thresholds-invalid';

export interface MobileTierDecision {
  /** null means "unknown, do not guess". `unsupported` means no usable graphics backend. */
  tier: MobileTier | null;
  status: 'decided' | 'unknown';
  backend: GraphicsBackend;
  /** Non-null when WebGPU is unusable and the host must take the named fallback path. */
  fallback: 'webgl2' | null;
  /** Explicit software-rendering flag; null when it could not be established. */
  softwareRenderer: boolean | null;
  reason: TierReason;
  /** Human-readable evidence lines, one per decisive or missing fact. */
  reasons: readonly string[];
  /** 0..1, share of the capacity weight that was actually known. */
  confidence: number;
  /** Capacity score; null when no capacity fact was known. */
  score: number | null;
  unknownFacts: readonly string[];
}

interface Signal {
  name: string;
  weight: number;
  contribution: number | null;
  note: string;
}

function coresContribution(cores: number | null): number | null {
  if (cores === null) return null;
  if (cores >= 8) return 1;
  if (cores >= 6) return 0.5;
  if (cores >= 4) return 0;
  if (cores >= 2) return -0.5;
  return -1;
}

function memoryContribution(gb: number | null): number | null {
  if (gb === null) return null;
  if (gb >= 8) return 1;
  if (gb >= 6) return 0.5;
  if (gb >= 4) return 0;
  if (gb >= 3) return -0.5;
  return -1;
}

function textureContribution(size: number | null): number | null {
  if (size === null) return null;
  if (size >= 16384) return 1;
  if (size >= 8192) return 0.5;
  if (size >= 4096) return 0;
  if (size >= 2048) return -0.5;
  return -1;
}

function pointerContribution(coarse: boolean | null): number | null {
  if (coarse === null) return null;
  return coarse ? -0.5 : 0;
}

function pixelCount(facts: MobileCapabilityFacts): number | null {
  if (facts.screenWidth === null || facts.screenHeight === null) return null;
  const dpr = facts.devicePixelRatio === null ? 1 : facts.devicePixelRatio;
  if (facts.screenWidth <= 0 || facts.screenHeight <= 0 || dpr <= 0) return null;
  return facts.screenWidth * facts.screenHeight * dpr * dpr;
}

function pixelsContribution(pixels: number | null): number | null {
  if (pixels === null) return null;
  if (pixels >= 6_000_000) return -1;
  if (pixels >= 3_500_000) return -0.5;
  if (pixels >= 2_000_000) return 0;
  return 0.5;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function validateThresholds(thresholds: MobileTierThresholds): void {
  const values = Object.values(thresholds);
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new RangeError('tier thresholds must be finite numbers');
  }
  if (thresholds.highScore <= thresholds.mediumScore) {
    throw new RangeError('highScore must be greater than mediumScore');
  }
  if (thresholds.weightCores + thresholds.weightMemory + thresholds.weightTexture
    + thresholds.weightPointer + thresholds.weightPixels <= 0) {
    throw new RangeError('total capacity weight must be positive');
  }
}

/**
 * Decides the device tier from capability facts. Returns `tier: null` whenever the
 * decision would be a guess: no established backend, or no capacity fact at all.
 */
export function detectMobileTier(
  caps: MobileCapabilityFactsInput | MobileCapabilityFacts | null | undefined,
  thresholds: MobileTierThresholds = DEFAULT_TIER_THRESHOLDS,
): MobileTierDecision {
  validateThresholds(thresholds);
  const { facts, unknown } = normalizeCapabilityFacts(caps);
  const unknownFacts = [...unknown];
  const reasons: string[] = [];

  const softwareRenderer = facts.softwareRenderer !== null
    ? facts.softwareRenderer
    : facts.rendererString !== null ? isSoftwareRendererString(facts.rendererString) : null;
  if (softwareRenderer === null) unknownFacts.push('softwareRenderer:not-established');

  // --- backend -----------------------------------------------------------------------
  let backend: GraphicsBackend = 'unknown';
  let fallback: 'webgl2' | null = null;
  if (facts.webgpu === true) {
    backend = 'webgpu';
    reasons.push('webgpu adapter acquired');
  } else if (facts.webgl2 === true) {
    backend = 'webgl2';
    fallback = 'webgl2';
    if (facts.webgpu === false) reasons.push('webgpu unusable, webgl2 fallback');
    else reasons.push('webgpu adapter not established, webgl2 fallback');
  } else if (facts.webgpu === false && facts.webgl2 === false) {
    backend = 'none';
    reasons.push('neither webgpu nor webgl2 is available');
  } else {
    reasons.push('graphics backend could not be established');
  }

  if (backend === 'none') {
    return {
      tier: 'unsupported',
      status: 'decided',
      backend,
      fallback: null,
      softwareRenderer,
      reason: 'no-graphics-backend',
      reasons,
      confidence: 1,
      score: null,
      unknownFacts,
    };
  }
  if (backend === 'unknown') {
    return {
      tier: null,
      status: 'unknown',
      backend,
      fallback: null,
      softwareRenderer,
      reason: 'capabilities-unavailable',
      reasons,
      confidence: 0,
      score: null,
      unknownFacts,
    };
  }

  // --- capacity score ----------------------------------------------------------------
  const pixels = pixelCount(facts);
  const signals: Signal[] = [
    { name: 'hardwareConcurrency', weight: thresholds.weightCores, contribution: coresContribution(facts.hardwareConcurrency), note: `${facts.hardwareConcurrency ?? 'unknown'} cores` },
    { name: 'deviceMemoryGb', weight: thresholds.weightMemory, contribution: memoryContribution(facts.deviceMemoryGb), note: `${facts.deviceMemoryGb ?? 'unknown'} GiB` },
    { name: 'maxTextureSize', weight: thresholds.weightTexture, contribution: textureContribution(facts.maxTextureSize), note: `${facts.maxTextureSize ?? 'unknown'} px` },
    { name: 'coarsePointer', weight: thresholds.weightPointer, contribution: pointerContribution(facts.coarsePointer), note: facts.coarsePointer === null ? 'unknown' : String(facts.coarsePointer) },
    { name: 'physicalPixels', weight: thresholds.weightPixels, contribution: pixelsContribution(pixels), note: pixels === null ? 'unknown' : `${Math.round(pixels)} px` },
  ];
  for (const signal of signals) {
    if (signal.contribution === null) reasons.push(`${signal.name}: unknown, contributes nothing`);
    else reasons.push(`${signal.name}: ${signal.note} -> ${signal.contribution}`);
  }

  const totalWeight = signals.reduce((sum, signal) => sum + signal.weight, 0);
  const knownWeight = signals.reduce((sum, signal) => sum + (signal.contribution === null ? 0 : signal.weight), 0);
  const confidence = round2(knownWeight / totalWeight);

  if (knownWeight === 0) {
    return {
      tier: null,
      status: 'unknown',
      backend,
      fallback,
      softwareRenderer,
      reason: 'no-capacity-facts',
      reasons,
      confidence: 0,
      score: null,
      unknownFacts,
    };
  }

  if (softwareRenderer === true) {
    reasons.push('software rasteriser detected, tier capped at low');
    return {
      tier: 'low',
      status: 'decided',
      backend,
      fallback,
      softwareRenderer,
      reason: 'software-renderer',
      reasons,
      confidence,
      score: signals.reduce((sum, signal) => sum + (signal.contribution ?? 0), 0),
      unknownFacts,
    };
  }

  const score = signals.reduce((sum, signal) => sum + (signal.contribution ?? 0), 0);
  const tier: MobileTier = score >= thresholds.highScore
    ? 'high'
    : score >= thresholds.mediumScore ? 'medium' : 'low';
  reasons.push(`capacity score ${score} -> ${tier}`);
  return {
    tier,
    status: 'decided',
    backend,
    fallback,
    softwareRenderer,
    reason: 'capacity-score',
    reasons,
    confidence,
    score,
    unknownFacts,
  };
}

/** Ordering helper for gates and overrides. `unsupported` is the lowest rank. */
export function tierRank(tier: MobileTier | null): number {
  if (tier === null) return -1;
  switch (tier) {
    case 'unsupported': return 0;
    case 'low': return 1;
    case 'medium': return 2;
    case 'high': return 3;
    default: throw new RangeError(`unknown tier ${String(tier)}`);
  }
}
