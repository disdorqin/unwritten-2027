import { createSnowWingFlight, snowWingLaunchAllowed } from '../../../src/shared/snow-wing.js';
import type { SnowWingInput, SnowWingLaunch } from '../../../src/shared/snow-wing.js';

export type GoalBFloatingGardenFlightPoint = Readonly<{ east: number; north: number; height: number }>;
export type GoalBFloatingGardenFlightRecovery = 'out-of-domain' | 'sweep-blocked' | 'blocked-pose' | 'unsupported-landing';
export type GoalBFloatingGardenFlightWorld = Readonly<{
  /** Scene/host combined real support, including stairs, reachable isle and canonical ground. */
  supportHeightAt: (east: number, north: number) => number | undefined;
  /** Canonical ground-only landing floor. Elevated launch surfaces are not treated as the floor below a glider. */
  landingHeightAt: (east: number, north: number) => number | undefined;
  blocked: (east: number, north: number, feet: number, radius: number, bodyHeight: number) => boolean;
  contains: (point: GoalBFloatingGardenFlightPoint) => boolean;
  /** Sweeps the controlled body between adjacent 60 Hz flight samples. */
  sweep: (from: GoalBFloatingGardenFlightPoint, to: GoalBFloatingGardenFlightPoint,
    radius: number, bodyHeight: number) => string | undefined;
  /** Must return a host-approved point on real support; the adapter verifies it. */
  recoveryAt: (from: GoalBFloatingGardenFlightPoint, reason: GoalBFloatingGardenFlightRecovery) =>
    GoalBFloatingGardenFlightPoint | undefined;
}>;

const radius = .28;
const bodyHeight = 1.8;
const maxStep = 1 / 60;
const epsilon = 1e-9;

/**
 * Reuses the canonical snow-wing physics for the X2 isle room. The supplied
 * world owns real support, collision and recovery; this adapter owns neither
 * inventory/claim state nor camera controls, terrain, room transfer or authority.
 */
export function createGoalBFloatingGardenFlight(world: GoalBFloatingGardenFlightWorld) {
  if (!world || typeof world.supportHeightAt !== 'function' || typeof world.landingHeightAt !== 'function' ||
      typeof world.blocked !== 'function' ||
      typeof world.contains !== 'function' || typeof world.sweep !== 'function' ||
      typeof world.recoveryAt !== 'function') {
    throw new TypeError('Goal-B flight requires canonical support, blocked, domain, sweep and recovery callbacks.');
  }

  const flight = createSnowWingFlight((east, north) => {
    const height = world.landingHeightAt(east, north);
    return height !== undefined && Number.isFinite(height) ? height : undefined;
  });
  type Snapshot = NonNullable<ReturnType<typeof flight.snapshot>>;
  type GoalBSnapshot = Snapshot & Readonly<{
    recovered: boolean;
    recoveryReason?: GoalBFloatingGardenFlightRecovery;
  }>;

  let disposed = false;
  let lastSafe: GoalBFloatingGardenFlightPoint | undefined;
  let recovered: GoalBSnapshot | undefined;

  function assertActive() {
    if (disposed) throw new Error('Goal-B floating-garden flight adapter is disposed.');
  }

  function supported(point: GoalBFloatingGardenFlightPoint) {
    const floor = world.supportHeightAt(point.east, point.north);
    return floor !== undefined && Number.isFinite(floor) && Math.abs(point.height - floor) <= .55;
  }

  function recover(state: Snapshot, reason: GoalBFloatingGardenFlightRecovery): GoalBSnapshot {
    const from = lastSafe ?? { east: state.east, north: state.north, height: state.height };
    const point = world.recoveryAt(from, reason);
    if (!point || ![point.east, point.north, point.height].every(Number.isFinite) ||
        !world.contains(point) || !supported(point) ||
        world.blocked(point.east, point.north, point.height, radius, bodyHeight)) {
      throw new Error(`Host recovery for ${reason} must be finite, in-domain, unblocked and on real support.`);
    }
    const result = Object.freeze({
      ...state,
      ...point,
      phase: 'landed' as const,
      touchdown: 'seated' as const,
      speed: 0,
      bank: 0,
      usesBothHands: false,
      stallCue: 'clear' as const,
      visibilityMetres: null,
      needsCloudReference: false,
      recovered: true,
      recoveryReason: reason,
    });
    lastSafe = point;
    recovered = result;
    return result;
  }

  function launch(input: SnowWingLaunch) {
    assertActive();
    if (!snowWingLaunchAllowed(input)) return false;
    const point = { east: input.east, north: input.north, height: input.height };
    if (!world.contains(point) || !supported(point) || world.blocked(
      point.east, point.north, point.height, radius, bodyHeight,
    )) return false;
    if (!flight.launch(input)) return false;
    lastSafe = Object.freeze(point);
    recovered = undefined;
    return true;
  }

  function advance(seconds: number, input: SnowWingInput = {}) {
    assertActive();
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1 ||
        [input.pitch, input.turn, input.aimHeading].some(value => value !== undefined && !Number.isFinite(value))) {
      throw new RangeError('Invalid Goal-B floating-garden flight step.');
    }
    if (recovered) return recovered;
    let state = flight.snapshot();
    if (!state) return;
    let left = seconds;
    while (left > epsilon && state.phase !== 'landed') {
      const from = { east: state.east, north: state.north, height: state.height };
      const dt = Math.min(left, maxStep);
      state = flight.advance(dt, input)!;
      left -= dt;
      const to = { east: state.east, north: state.north, height: state.height };
      if (!world.contains(to)) return recover(state, 'out-of-domain');
      if (world.sweep(from, to, radius, bodyHeight)) return recover(state, 'sweep-blocked');
      if (state.phase === 'landed') {
        if (!supported(to)) return recover(state, 'unsupported-landing');
        if (world.blocked(to.east, to.north, to.height, radius, bodyHeight)) {
          return recover(state, 'blocked-pose');
        }
      } else if (world.blocked(to.east, to.north, to.height, radius, bodyHeight)) {
        return recover(state, 'blocked-pose');
      }
      lastSafe = Object.freeze(to);
    }
    return Object.freeze({ ...state, recovered: false }) as GoalBSnapshot;
  }

  return Object.freeze({
    launch,
    advance,
    snapshot() {
      assertActive();
      const state = recovered ?? flight.snapshot();
      return state ? recovered ?? Object.freeze({ ...state, recovered: false }) as GoalBSnapshot : undefined;
    },
    dispose() {
      disposed = true;
      lastSafe = undefined;
      recovered = undefined;
    },
  });
}
