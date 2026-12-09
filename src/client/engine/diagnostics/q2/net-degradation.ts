/**
 * Q2 network scheduling — explicit, hysteretic degradation ladders.
 *
 * When the offered load is larger than the per-frame budget (the 200 B/frame overload case), the
 * honest answer is not "every layer still gets 100 ms". This module makes the trade-off explicit and
 * auditable:
 *
 *   - four levels `normal > reduced > minimal > emergency`;
 *   - every level publishes a per-layer frequency (Hz), byte-budget ratio and per-frame byte
 *     allowance for `reliable`, `near`, `mid` and `far`;
 *   - the reliable layer is never disabled and always keeps a strictly positive frequency, a
 *     positive byte ratio and a positive per-frame allowance, including `emergency`;
 *   - escalation is immediate, de-escalation needs both a dead-band (`exitRatio`) and a dwell time
 *     (`minDwellMs`), so a load hovering around a threshold cannot flap the ladder.
 *
 * Everything is pure. The host feeds it its current pending/budget numbers and applies the returned
 * layer budgets; the function never touches the wire or the authoritative state.
 */

import {
  NetScheduleError,
  describe,
  isPlainObject,
  requireFinite,
  requireInteger,
  requireNonNegative,
  requirePositive,
} from './net-schedule-core';

export type DegradationLevel = 'normal' | 'reduced' | 'minimal' | 'emergency';
export type DegradationLayer = 'reliable' | 'near' | 'mid' | 'far';

export const DEGRADATION_LEVELS: readonly DegradationLevel[] = ['normal', 'reduced', 'minimal', 'emergency'];

const LEVEL_INDEX: Readonly<Record<DegradationLevel, number>> = {
  normal: 0,
  reduced: 1,
  minimal: 2,
  emergency: 3,
};

export interface DegradationPressure {
  /** Bytes the caller would like to send this frame, reliable events included. Must be >= 0. */
  readonly pendingBytes: number;
  /** Per-frame byte budget. Must be > 0. */
  readonly budgetBytes: number;
  /** Subset of `pendingBytes` that consists of reliable authoritative events. Must be >= 0. */
  readonly reliablePendingBytes?: number;
  /** Monotonic host clock in ms. Must be finite and >= 0. */
  readonly nowMs: number;
}

export interface DegradationState {
  readonly level: DegradationLevel;
  /** When the current level was entered. */
  readonly levelSinceMs: number;
  /** First time the raw level was seen below the applied level; null while not relaxing. */
  readonly healthySinceMs: number | null;
}

export interface DegradationOptions {
  /** Utilization at which `normal` becomes `reduced`. Default 1.2, must be >= 1. */
  readonly reducedAt?: number;
  /** Utilization at which `reduced` becomes `minimal`. Default 2. */
  readonly minimalAt?: number;
  /** Utilization at which `minimal` becomes `emergency`. Default 4. */
  readonly emergencyAt?: number;
  /** De-escalation dead-band: exits happen below `entry * exitRatio`. Default 0.8, in (0, 1). */
  readonly exitRatio?: number;
  /** How long the raw level must stay lower before stepping down one level. Default 500 ms. */
  readonly minDwellMs?: number;
  /** Policy floor for reliable bytes per second. Default 32, must be > 0. */
  readonly reliableMinBytesPerSecond?: number;
}

export interface DegradationLayerBudget {
  readonly layer: DegradationLayer;
  /**
   * Allowed frequency for this layer. `0` means the layer is disabled for this level. The reliable
   * layer is never `0`.
   */
  readonly hz: number;
  /** Share of the per-frame byte budget this layer may use, in [0, 1]. */
  readonly budgetRatio: number;
  /** `floor(budgetBytes * budgetRatio)`, at least 1 for an enabled layer with a positive ratio. */
  readonly bytesPerFrame: number;
  /** Policy floor; only meaningful for the reliable layer (always > 0). */
  readonly minBytesPerSecond: number;
  readonly enabled: boolean;
}

export interface DegradationDecision {
  readonly level: DegradationLevel;
  readonly previousLevel: DegradationLevel;
  /** Level implied purely by the utilization thresholds, before hysteresis. */
  readonly rawLevel: DegradationLevel;
  readonly changed: boolean;
  readonly escalated: boolean;
  readonly deescalated: boolean;
  /** True when hysteresis (dead-band or dwell) kept a lower raw level from being applied. */
  readonly heldByHysteresis: boolean;
  /** pendingBytes / budgetBytes. */
  readonly utilization: number;
  readonly reason:
    | 'pressure-normal'
    | 'pressure-escalated'
    | 'pressure-stable'
    | 'hysteresis-deadband'
    | 'hysteresis-dwell'
    | 'pressure-relaxed';
  readonly layers: readonly DegradationLayerBudget[];
  /** Sum of enabled layer budget ratios; the host can scale its frame budget by this. */
  readonly totalBudgetRatio: number;
  /** Sum of enabled layer `bytesPerFrame` values for the pressure budget. */
  readonly totalBytesPerFrame: number;
  /** Layers running below their `normal` frequency/ratio, reliable included when reduced. */
  readonly throttledLayers: readonly DegradationLayer[];
  readonly reliableLayer: DegradationLayerBudget;
  /** Reliable sends are guaranteed to keep a positive opportunity at every level. */
  readonly reliableGuaranteed: true;
  readonly nextState: DegradationState;
}

const DEFAULTS = {
  reducedAt: 1.2,
  minimalAt: 2,
  emergencyAt: 4,
  exitRatio: 0.8,
  minDwellMs: 500,
  reliableMinBytesPerSecond: 32,
} as const;

interface LayerSpec {
  readonly hz: number;
  readonly budgetRatio: number;
  readonly minBytesPerSecond: number;
}

const LAYER_TABLE: Readonly<Record<DegradationLevel, Readonly<Record<DegradationLayer, LayerSpec>>>> = {
  normal: {
    reliable: { hz: 20, budgetRatio: 0.1, minBytesPerSecond: 128 },
    near: { hz: 20, budgetRatio: 0.6, minBytesPerSecond: 0 },
    mid: { hz: 20, budgetRatio: 0.2, minBytesPerSecond: 0 },
    far: { hz: 20, budgetRatio: 0.1, minBytesPerSecond: 0 },
  },
  reduced: {
    reliable: { hz: 20, budgetRatio: 0.1, minBytesPerSecond: 128 },
    near: { hz: 15, budgetRatio: 0.55, minBytesPerSecond: 0 },
    mid: { hz: 10, budgetRatio: 0.15, minBytesPerSecond: 0 },
    far: { hz: 5, budgetRatio: 0.05, minBytesPerSecond: 0 },
  },
  minimal: {
    reliable: { hz: 10, budgetRatio: 0.1, minBytesPerSecond: 64 },
    near: { hz: 10, budgetRatio: 0.45, minBytesPerSecond: 0 },
    mid: { hz: 5, budgetRatio: 0.05, minBytesPerSecond: 0 },
    far: { hz: 0, budgetRatio: 0, minBytesPerSecond: 0 },
  },
  emergency: {
    reliable: { hz: 5, budgetRatio: 0.1, minBytesPerSecond: 32 },
    near: { hz: 5, budgetRatio: 0.3, minBytesPerSecond: 0 },
    mid: { hz: 2, budgetRatio: 0.02, minBytesPerSecond: 0 },
    far: { hz: 0, budgetRatio: 0, minBytesPerSecond: 0 },
  },
};

const LAYER_ORDER: readonly DegradationLayer[] = ['reliable', 'near', 'mid', 'far'];

function validateOptions(options: DegradationOptions | undefined): {
  reducedAt: number;
  minimalAt: number;
  emergencyAt: number;
  exitRatio: number;
  minDwellMs: number;
  reliableMinBytesPerSecond: number;
} {
  if (options !== undefined && !isPlainObject(options)) {
    throw new NetScheduleError('invalid-option', `options must be an object, received ${describe(options)}`);
  }
  const reducedAt = options?.reducedAt === undefined
    ? DEFAULTS.reducedAt
    : requireFinite(options.reducedAt, 'invalid-option', 'reducedAt');
  const minimalAt = options?.minimalAt === undefined
    ? DEFAULTS.minimalAt
    : requireFinite(options.minimalAt, 'invalid-option', 'minimalAt');
  const emergencyAt = options?.emergencyAt === undefined
    ? DEFAULTS.emergencyAt
    : requireFinite(options.emergencyAt, 'invalid-option', 'emergencyAt');
  if (reducedAt < 1) {
    throw new NetScheduleError('invalid-option', `reducedAt must be >= 1, received ${reducedAt}`);
  }
  if (minimalAt <= reducedAt) {
    throw new NetScheduleError(
      'invalid-option',
      `minimalAt (${minimalAt}) must exceed reducedAt (${reducedAt})`,
    );
  }
  if (emergencyAt <= minimalAt) {
    throw new NetScheduleError(
      'invalid-option',
      `emergencyAt (${emergencyAt}) must exceed minimalAt (${minimalAt})`,
    );
  }
  const exitRatio = options?.exitRatio === undefined
    ? DEFAULTS.exitRatio
    : requireFinite(options.exitRatio, 'invalid-option', 'exitRatio');
  if (exitRatio <= 0 || exitRatio >= 1) {
    throw new NetScheduleError('invalid-option', `exitRatio must be within (0, 1), received ${exitRatio}`);
  }
  const minDwellMs = options?.minDwellMs === undefined
    ? DEFAULTS.minDwellMs
    : requireNonNegative(options.minDwellMs, 'invalid-option', 'minDwellMs');
  const reliableMinBytesPerSecond = options?.reliableMinBytesPerSecond === undefined
    ? DEFAULTS.reliableMinBytesPerSecond
    : requirePositive(options.reliableMinBytesPerSecond, 'invalid-option', 'reliableMinBytesPerSecond');
  return { reducedAt, minimalAt, emergencyAt, exitRatio, minDwellMs, reliableMinBytesPerSecond };
}

function validateState(state: DegradationState | undefined, nowMs: number): DegradationState {
  if (state === undefined) {
    return { level: 'normal', levelSinceMs: nowMs, healthySinceMs: null };
  }
  if (!isPlainObject(state)) {
    throw new NetScheduleError('invalid-state', `state must be an object, received ${describe(state)}`);
  }
  if (!DEGRADATION_LEVELS.includes(state.level)) {
    throw new NetScheduleError('invalid-state', `state.level must be normal|reduced|minimal|emergency`);
  }
  const levelSinceMs = requireNonNegative(state.levelSinceMs, 'invalid-state', 'state.levelSinceMs');
  const healthySinceMs = state.healthySinceMs === null
    ? null
    : requireNonNegative(state.healthySinceMs, 'invalid-state', 'state.healthySinceMs');
  return { level: state.level, levelSinceMs, healthySinceMs };
}

function rawLevelFor(utilization: number, thresholds: { reducedAt: number; minimalAt: number; emergencyAt: number }): DegradationLevel {
  if (utilization >= thresholds.emergencyAt) return 'emergency';
  if (utilization >= thresholds.minimalAt) return 'minimal';
  if (utilization >= thresholds.reducedAt) return 'reduced';
  return 'normal';
}

/**
 * Utilization below which the given (non-normal) level may be left. Applying `exitRatio` to the
 * *entry* threshold is what creates the dead-band between escalation and de-escalation.
 */
function exitThresholdFor(
  level: DegradationLevel,
  thresholds: { reducedAt: number; minimalAt: number; emergencyAt: number; exitRatio: number },
): number | null {
  if (level === 'reduced') return thresholds.reducedAt * thresholds.exitRatio;
  if (level === 'minimal') return thresholds.minimalAt * thresholds.exitRatio;
  if (level === 'emergency') return thresholds.emergencyAt * thresholds.exitRatio;
  return null;
}

function layersFor(
  level: DegradationLevel,
  budgetBytes: number,
  reliableMinBytesPerSecond: number,
): readonly DegradationLayerBudget[] {
  return LAYER_ORDER.map((layer) => {
    const spec = LAYER_TABLE[level][layer];
    const enabled = spec.hz > 0 && spec.budgetRatio > 0;
    const bytesPerFrame = enabled ? Math.max(1, Math.floor(budgetBytes * spec.budgetRatio)) : 0;
    const minBytesPerSecond = layer === 'reliable'
      ? Math.max(reliableMinBytesPerSecond, spec.minBytesPerSecond)
      : 0;
    return {
      layer,
      hz: spec.hz,
      budgetRatio: spec.budgetRatio,
      bytesPerFrame,
      minBytesPerSecond,
      enabled,
    };
  });
}

function throttledLayersFor(layers: readonly DegradationLayerBudget[]): DegradationLayer[] {
  return layers
    .filter((budget) => {
      const normalSpec = LAYER_TABLE.normal[budget.layer];
      return !budget.enabled || budget.hz < normalSpec.hz || budget.budgetRatio < normalSpec.budgetRatio;
    })
    .map((budget) => budget.layer);
}

/**
 * Decides this frame's degradation level.
 *
 * `state` is the `nextState` of the previous call; omit it on the first call. Throws
 * {@link NetScheduleError} for non-finite / negative pressure numbers, a non-positive budget, an
 * invalid state or thresholds that do not ascend.
 */
export function decideDegradation(
  pressure: DegradationPressure,
  state?: DegradationState,
  options?: DegradationOptions,
): DegradationDecision {
  if (!isPlainObject(pressure)) {
    throw new NetScheduleError('invalid-budget', `pressure must be an object, received ${describe(pressure)}`);
  }
  const budgetBytes = requirePositive(pressure.budgetBytes, 'invalid-budget', 'pressure.budgetBytes');
  const pendingBytes = requireNonNegative(pressure.pendingBytes, 'invalid-budget', 'pressure.pendingBytes');
  if (pressure.reliablePendingBytes !== undefined) {
    const reliable = requireNonNegative(
      pressure.reliablePendingBytes,
      'invalid-budget',
      'pressure.reliablePendingBytes',
    );
    if (reliable > pendingBytes) {
      throw new NetScheduleError(
        'invalid-budget',
        `pressure.reliablePendingBytes (${reliable}) must not exceed pendingBytes (${pendingBytes})`,
      );
    }
  }
  const nowMs = requireNonNegative(pressure.nowMs, 'invalid-budget', 'pressure.nowMs');
  const resolved = validateOptions(options);
  const previous = validateState(state, nowMs);

  const utilization = pendingBytes / budgetBytes;
  const rawLevel = rawLevelFor(utilization, resolved);
  const previousIndex = LEVEL_INDEX[previous.level];
  const rawIndex = LEVEL_INDEX[rawLevel];

  let level: DegradationLevel;
  let healthySinceMs: number | null;
  let levelSinceMs: number;
  let heldByHysteresis = false;
  let reason: DegradationDecision['reason'];

  if (rawIndex > previousIndex) {
    level = rawLevel;
    healthySinceMs = null;
    levelSinceMs = nowMs;
    reason = 'pressure-escalated';
  } else if (rawIndex === previousIndex) {
    level = previous.level;
    healthySinceMs = null;
    levelSinceMs = previous.levelSinceMs;
    reason = previous.level === 'normal' ? 'pressure-normal' : 'pressure-stable';
  } else {
    const exitThreshold = exitThresholdFor(previous.level, resolved);
    const belowExit = exitThreshold !== null && utilization < exitThreshold;
    if (!belowExit) {
      // The raw level is lower, but not below the dead-band yet: hold the current level.
      level = previous.level;
      healthySinceMs = null;
      levelSinceMs = previous.levelSinceMs;
      heldByHysteresis = true;
      reason = 'hysteresis-deadband';
    } else {
      const healthySince = previous.healthySinceMs ?? nowMs;
      const elapsed = nowMs - healthySince;
      if (elapsed < resolved.minDwellMs) {
        level = previous.level;
        healthySinceMs = healthySince;
        levelSinceMs = previous.levelSinceMs;
        heldByHysteresis = true;
        reason = 'hysteresis-dwell';
      } else {
        // Step down one level per dwell window; the next step needs another full dwell.
        const nextIndex = Math.max(0, previousIndex - 1);
        level = DEGRADATION_LEVELS[nextIndex]!;
        levelSinceMs = nowMs;
        const nextExit = exitThresholdFor(level, resolved);
        healthySinceMs = nextExit !== null && utilization < nextExit ? nowMs : null;
        reason = 'pressure-relaxed';
      }
    }
  }

  const layers = layersFor(level, budgetBytes, resolved.reliableMinBytesPerSecond);
  const reliableLayer = layers.find((budget) => budget.layer === 'reliable');
  if (reliableLayer === undefined || !reliableLayer.enabled || reliableLayer.hz <= 0 || reliableLayer.bytesPerFrame <= 0) {
    throw new NetScheduleError('invalid-state', 'internal invariant violated: reliable layer lost its guarantee');
  }

  return {
    level,
    previousLevel: previous.level,
    rawLevel,
    changed: level !== previous.level,
    escalated: LEVEL_INDEX[level] > previousIndex,
    deescalated: LEVEL_INDEX[level] < previousIndex,
    heldByHysteresis,
    utilization,
    reason,
    layers,
    totalBudgetRatio: layers.reduce((sum, budget) => sum + (budget.enabled ? budget.budgetRatio : 0), 0),
    totalBytesPerFrame: layers.reduce((sum, budget) => sum + budget.bytesPerFrame, 0),
    throttledLayers: throttledLayersFor(layers),
    reliableLayer,
    reliableGuaranteed: true,
    nextState: { level, levelSinceMs, healthySinceMs },
  };
}

/** Renders one decision as a stable, greppable line. */
export function formatDegradationReport(decision: DegradationDecision): string {
  if (!isPlainObject(decision) || !Array.isArray(decision.layers)) {
    throw new NetScheduleError('invalid-state', `decision must be a DegradationDecision, received ${describe(decision)}`);
  }
  const layers = decision.layers
    .map((budget) => `${budget.layer}=${budget.enabled ? `${budget.hz}Hz/${budget.bytesPerFrame}B/f` : 'off'}`)
    .join(' ');
  return `[net-degrade] level=${decision.level} previous=${decision.previousLevel} raw=${decision.rawLevel} `
    + `util=${decision.utilization.toFixed(2)} reason=${decision.reason} held=${decision.heldByHysteresis} `
    + `reliable=${decision.reliableLayer.hz}Hz/${decision.reliableLayer.bytesPerFrame}B/f `
    + `min=${decision.reliableLayer.minBytesPerSecond}B/s layers=${layers} `
    + `throttled=[${decision.throttledLayers.join(',')}]`;
}

/** Convenience: the layer budget of one decision, or undefined for an unknown layer. */
export function degradationLayerBudget(
  decision: DegradationDecision,
  layer: DegradationLayer,
): DegradationLayerBudget | undefined {
  return decision.layers.find((budget) => budget.layer === layer);
}
