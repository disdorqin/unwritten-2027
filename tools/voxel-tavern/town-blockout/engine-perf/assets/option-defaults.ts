/**
 * Declared performance-engine defaults (PF02-A).
 *
 * These are the constructor/option defaults the engine layers fall back to when
 * a host omits a value. Nothing here is read from the environment or a config
 * file: a deployment that wants different numbers has to pass them explicitly
 * and record them in its candidate profile.
 *
 * The literals below are pinned by tests against the real modules
 * (`initialPerfPolicy`, the compile planner, `IMPOSTOR_LOD_RULES`) so a change in
 * one place without the other fails the unit suite instead of drifting silently.
 */

export type ResidencyDefaults = Readonly<{
  near: number;
  middle: number;
  far: number;
  hysteresis: number;
  simulation: number;
}>;

export type CompileDefaults = Readonly<{
  minMergeMembers: number;
  maxTrianglesPerBatch: number;
  maxMembersPerBatch: number;
  maxInstancesPerBatch: number;
}>;

export type ImpostorDefaults = Readonly<{
  fullDetailPx: number;
  impostorPx: number;
  hysteresis: number;
}>;

export type PerfOptionDefaults = Readonly<{
  /** Static world compiler chunk size in metres when the host omits `cellSize`. */
  cellSize: number;
  residency: ResidencyDefaults;
  compile: CompileDefaults;
  impostor: ImpostorDefaults;
}>;

/** Frozen baseline. Do not mutate; use `defineOptionDefaults` for a session override. */
export const PERF_OPTION_DEFAULTS: PerfOptionDefaults = Object.freeze({
  cellSize: 64,
  residency: Object.freeze({near: 128, middle: 384, far: 1536, hysteresis: 32, simulation: 96}),
  compile: Object.freeze({
    minMergeMembers: 2,
    maxTrianglesPerBatch: 60000,
    maxMembersPerBatch: 4096,
    maxInstancesPerBatch: 8192,
  }),
  impostor: Object.freeze({fullDetailPx: 96, impostorPx: 32, hysteresis: 0.2}),
});

type DeepPartial<T> = {[K in keyof T]?: T[K] extends Readonly<Record<string, number>> ? Partial<T[K]> : T[K]};

/** Current session defaults; `defineOptionDefaults` replaces it. */
let configured: PerfOptionDefaults = PERF_OPTION_DEFAULTS;

function assertPositive(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${field} must be a positive finite number`);
}

function assertIntegerAtLeastOne(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`${field} must be an integer >= 1`);
}

function validate(defaults: PerfOptionDefaults): void {
  assertPositive(defaults.cellSize, 'cellSize');
  for (const key of ['near', 'middle', 'far', 'hysteresis', 'simulation'] as const) {
    assertPositive(defaults.residency[key], `residency.${key}`);
  }
  if (!(defaults.residency.near < defaults.residency.middle && defaults.residency.middle < defaults.residency.far)) {
    throw new RangeError('residency tiers must be strictly ascending (near < middle < far)');
  }
  for (const key of ['minMergeMembers', 'maxTrianglesPerBatch', 'maxMembersPerBatch', 'maxInstancesPerBatch'] as const) {
    assertIntegerAtLeastOne(defaults.compile[key], `compile.${key}`);
  }
  assertIntegerAtLeastOne(defaults.impostor.fullDetailPx, 'impostor.fullDetailPx');
  assertIntegerAtLeastOne(defaults.impostor.impostorPx, 'impostor.impostorPx');
  if (!(defaults.impostor.impostorPx < defaults.impostor.fullDetailPx)) {
    throw new RangeError('impostor.impostorPx must be below impostor.fullDetailPx');
  }
  if (!(defaults.impostor.hysteresis >= 0 && defaults.impostor.hysteresis < 1)) {
    throw new RangeError('impostor.hysteresis must be within [0, 1)');
  }
}

/**
 * Replace the session defaults with the baseline plus `overrides`.
 *
 * The merge is shallow per group, and the result is validated before it is
 * installed; a rejected override leaves the previous defaults untouched.
 */
export function defineOptionDefaults(overrides: DeepPartial<PerfOptionDefaults> = {}): PerfOptionDefaults {
  const next: PerfOptionDefaults = {
    cellSize: overrides.cellSize ?? configured.cellSize,
    residency: Object.freeze({...configured.residency, ...overrides.residency}),
    compile: Object.freeze({...configured.compile, ...overrides.compile}),
    impostor: Object.freeze({...configured.impostor, ...overrides.impostor}),
  };
  validate(next);
  configured = Object.freeze(next);
  return configured;
}

export function optionDefaults(): PerfOptionDefaults {
  return configured;
}

export function describeOptionDefaults(): readonly string[] {
  const {cellSize, residency, compile, impostor} = configured;
  return Object.freeze([
    `cellSize ${cellSize}m`,
    `residency near ${residency.near}m / middle ${residency.middle}m / far ${residency.far}m / hysteresis ${residency.hysteresis}m / simulation ${residency.simulation}m`,
    `compile minMergeMembers ${compile.minMergeMembers} / maxTriangles ${compile.maxTrianglesPerBatch} / maxMembers ${compile.maxMembersPerBatch} / maxInstances ${compile.maxInstancesPerBatch}`,
    `impostor full ${impostor.fullDetailPx}px / impostor ${impostor.impostorPx}px / hysteresis ${impostor.hysteresis}`,
  ]);
}

/** Test-only reset back to the frozen baseline. */
export function resetOptionDefaults(): PerfOptionDefaults {
  configured = PERF_OPTION_DEFAULTS;
  return configured;
}
