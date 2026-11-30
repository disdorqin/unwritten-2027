import {
  createAircraftFlight,
  surveyAircraftRunway,
  type AircraftPoint,
  type AircraftRunway,
  type AircraftThrust,
  type AircraftWorld,
} from '../../../src/shared/aircraft-flight.js';
import type { createGoalBCloudSeaStarport } from './goal-b-cloudsea-starport.js';
type GoalBCloudSeaStarport = ReturnType<typeof createGoalBCloudSeaStarport>;

export type GoalBStarportFlightOptions = Readonly<{
  /** Host collision, containment, remote surfaces and safe-recovery callbacks. */
  world: AircraftWorld;
  /** Existing fuel/thrust state supplied by the host; no resources are created here. */
  thrust: AircraftThrust;
}>;

/**
 * Thin GB04 adapter from the sampled Goal-B starport to the existing aircraft
 * physics. The apron canonical sampler defines both runway-end elevations;
 * the host still owns collision sweeps, airspace bounds, recovery, and power.
 * This helper has no viewer, input, resource, or transfer authority.
 */
export function createGoalBStarportFlight(
  apron: GoalBCloudSeaStarport,
  options: GoalBStarportFlightOptions,
) {
  if (!apron || typeof apron.supportAt !== 'function') throw new TypeError('A sampled Goal-B starport apron is required.');
  if (!options?.world || !options?.thrust) throw new TypeError('Host AircraftWorld and thrust are required.');

  const startHeight = apron.supportAt(apron.runway.start.east, apron.runway.start.north);
  const endHeight = apron.supportAt(apron.runway.end.east, apron.runway.end.north);
  if (startHeight === undefined || endHeight === undefined) {
    throw new Error('Goal-B runway endpoints require canonical sampled support.');
  }

  const runway: AircraftRunway = Object.freeze({
    id: 'goal-b-cloudsea-runway',
    width: apron.runway.width,
    start: Object.freeze({ ...apron.runway.start, height: startHeight }),
    end: Object.freeze({ ...apron.runway.end, height: endHeight }),
  });

  const world: AircraftWorld = {
    surfaceAt(east, north, heading, previousHeight) {
      const canonical = apron.supportAt(east, north);
      if (canonical !== undefined) {
        return {
          height: canonical,
          kind: 'snow',
          slopeDegrees: apron.maxTerrainSlopeDegrees,
          obstacleAhead: 0,
        };
      }
      return options.world.surfaceAt(east, north, heading, previousHeight);
    },
    sweep: (from, to, clearance) => options.world.sweep(from, to, clearance),
    contains: (point) => options.world.contains(point),
    recoveryAt: (from, reason) => options.world.recoveryAt(from, reason),
  };
  const flight = createAircraftFlight(world, options.thrust);
  let disposed = false;

  function assertActive() {
    if (disposed) throw new Error('Goal-B starport flight adapter is disposed.');
  }

  return {
    runway,
    survey() {
      assertActive();
      return surveyAircraftRunway(runway, world);
    },
    launchRunway(assembled: boolean, acceptedFeet: AircraftPoint) {
      assertActive();
      return flight.launchRunway(assembled, acceptedFeet, runway);
    },
    /** Edge launches reuse the same flight physics; the host must supply the accepted foot pose. */
    launchEdge(assembled: boolean, acceptedFeet: AircraftPoint, heading: number) {
      assertActive();
      return flight.launchEdge(assembled, acceptedFeet, heading);
    },
    advance(seconds: number, input?: Parameters<typeof flight.advance>[1]) {
      assertActive();
      return flight.advance(seconds, input);
    },
    snapshot() {
      assertActive();
      return flight.snapshot();
    },
    skipRecovery() {
      assertActive();
      return flight.skipRecovery();
    },
    /** This adapter owns no Three.js resources and does not dispose the caller's apron/world/thrust. */
    dispose() {
      disposed = true;
    },
  };
}
