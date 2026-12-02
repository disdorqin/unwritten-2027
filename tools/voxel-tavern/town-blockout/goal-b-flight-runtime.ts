import type { AircraftInput, AircraftPoint } from '../../../src/shared/aircraft-flight.js';
import type { createSkyCityApproach } from './sky-city-approach.js';
import type { createGoalBAircraftInputSampler } from './goal-b-aircraft-input.js';
import type { mountSkyCityHost } from './sky-city-host.js';

type Approach = ReturnType<typeof createSkyCityApproach>;
type InputSampler = ReturnType<typeof createGoalBAircraftInputSampler>;
type SkyHost = ReturnType<typeof mountSkyCityHost>;
type FlightState = NonNullable<ReturnType<Approach['snapshot']>['flight']>;
type LaunchPermit = Readonly<{ kind: 'accepted'; departure: AircraftPoint }> | Readonly<{ kind: 'rejected' }>;
type DisembarkResult = Readonly<{ kind: 'accepted'; landing: AircraftPoint }> | Readonly<{ kind: 'rejected' }>;

export type GoalBFlightRuntimeOptions = Readonly<{
  approach: Approach;
  input: InputSampler;
  host: SkyHost;
  /** Must resolve from the server's accepted summit pose + assembled craft state. */
  authorizeLaunch(): LaunchPermit | Promise<LaunchPermit>;
  /** Must commit the real landing/domain atomically; local flight state alone is not authority. */
  commitDisembark(landing: AircraftPoint): DisembarkResult | Promise<DisembarkResult>;
}>;

const sameFoot = (a: AircraftPoint, b: AircraftPoint) =>
  Math.hypot(a.east - b.east, a.north - b.north, a.height - b.height) <= 0.025;

/**
 * Server-gated adapter around the existing flight physics and sky-city host.
 * It deliberately does not synthesize permission or change presence domains:
 * both launch and walking-on-island require an accepted host response.
 */
export function createGoalBFlightRuntime(options: GoalBFlightRuntimeOptions) {
  let pending = false;
  let mode: 'locked' | 'flight' | 'landing-pending' | 'city' | 'recovery' = 'locked';
  let flightState: FlightState | undefined;
  let acceptedFeet: AircraftPoint | undefined;

  function showAircraft(feet: AircraftPoint, seconds = 0) {
    options.host.update({ kind: 'aircraft', feet }, Math.max(0, Math.min(0.25, seconds)));
  }

  async function launch() {
    if (pending || mode !== 'locked') return false;
    pending = true;
    try {
      const permit = await options.authorizeLaunch();
      if (permit.kind !== 'accepted' || !sameFoot(permit.departure, options.approach.snapshot().feet) ||
          !options.approach.launch()) return false;
      mode = 'flight';
      flightState = options.approach.snapshot().flight;
      showAircraft(options.approach.snapshot().feet);
      return true;
    } finally { pending = false; }
  }

  function advance(seconds: number, input?: AircraftInput) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1) throw new RangeError('Invalid flight timestep.');
    if (mode !== 'flight' && mode !== 'recovery') return snapshot();
    const next = options.approach.advance(seconds, input ?? options.input.sample());
    flightState = next.flight;
    if (next.stage === 'flight') {
      mode = flightState?.phase === 'recovering' ? 'recovery' : 'flight';
      showAircraft(next.feet, seconds);
    } else if (next.stage === 'walking') {
      // Keep the island in aircraft scene mode until an accepted transfer commits.
      mode = 'landing-pending';
      showAircraft(next.feet, seconds);
    } else {
      mode = 'recovery';
      showAircraft(next.feet, seconds);
    }
    return snapshot();
  }

  async function disembark() {
    if (pending || mode !== 'landing-pending' || !flightState) return false;
    const candidate = options.host.disembark(flightState);
    if (!candidate) return false;
    pending = true;
    try {
      const result = await options.commitDisembark({ ...candidate });
      if (result.kind !== 'accepted' || !sameFoot(result.landing, candidate)) return false;
      acceptedFeet = { ...result.landing };
      mode = 'city';
      options.host.update({ kind: 'city' }, 0);
      return true;
    } finally { pending = false; }
  }

  function step(east: number, north: number) {
    if (mode !== 'city' || !acceptedFeet) return;
    const next = options.host.step(acceptedFeet, east, north);
    if (next) acceptedFeet = { ...next };
    return next && { ...next };
  }

  function snapshot() {
    return Object.freeze({ mode, pending, feet: { ...(acceptedFeet ?? options.approach.snapshot().feet) },
      flight: flightState && { ...flightState, point: { ...flightState.point } } });
  }

  return Object.freeze({ launch, advance, disembark, step, snapshot,
    dispose() { options.input.releaseKeyboard(); options.input.releaseAllTouches(); options.host.dispose();
      mode = 'locked'; pending = false; acceptedFeet = undefined; flightState = undefined; },
  });
}
