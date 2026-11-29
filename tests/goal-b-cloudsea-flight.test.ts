import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFlightThrust } from '../src/shared/flight-thrust.ts';
import type { AircraftWorld } from '../src/shared/aircraft-flight.ts';
import { createGoalBCloudSeaStarport } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-starport.ts';
import { createGoalBStarportFlight } from '../tools/voxel-tavern/town-blockout/goal-b-cloudsea-flight.ts';

const support = (east: number, north: number) => 500 + east * .015 + north * .01;
const frozenTestCenter = { east: 320, north: 670 };
const snow = (height: number) => ({ height, kind: 'snow' as const, slopeDegrees: 0, obstacleAhead: 0 });

function makeWorld(overrides: Partial<AircraftWorld> = {}): AircraftWorld {
  return {
    surfaceAt: (east, _north, _heading) => snow(support(east, _north)),
    sweep: () => undefined,
    contains: () => true,
    recoveryAt: () => ({ east: 0, north: 0, height: support(0, 0) }),
    ...overrides,
  };
}

test('GB04 consumes sampled apron runway, requires assembled craft and reaches airborne flight', () => {
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: support });
  const flight = createGoalBStarportFlight(apron, { world: makeWorld(), thrust: createFlightThrust(600) });
  try {
    assert.equal(flight.runway.start.height, support(flight.runway.start.east, flight.runway.start.north));
    assert.equal(flight.runway.end.height, support(flight.runway.end.east, flight.runway.end.north));
    assert.equal('length' in flight.runway, false, 'the shared survey derives length from registered endpoints');
    assert.equal(flight.survey().ok, true);
    assert.equal(flight.launchRunway(false, flight.runway.start), false);
    assert.equal(flight.launchRunway(true, { ...flight.runway.start, height: flight.runway.start.height + 2 }), false);
    assert.equal(flight.launchRunway(true, flight.runway.start), true);

    let snapshot = flight.snapshot()!;
    for (let step = 0; step < 105 && snapshot.phase !== 'airborne'; step++) {
      snapshot = flight.advance(.1, { throttle: 'full' })!;
    }
    assert.equal(snapshot.phase, 'airborne');
    assert.equal(snapshot.rollMetres, 40);
    assert.equal(snapshot.damage, 0);
    assert.ok(snapshot.point.height >= flight.runway.end.height);
  } finally {
    flight.dispose();
    apron.dispose();
  }
  assert.throws(() => flight.snapshot(), /disposed/);
});

test('GB04 runway survey rejects host sweeps and post-launch rollout recovers safely', () => {
  let blocked = false;
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: support });
  const flight = createGoalBStarportFlight(apron, {
    world: makeWorld({ sweep: () => blocked ? 'wall' : undefined }),
    thrust: createFlightThrust(60),
  });
  try {
    assert.equal(flight.survey().ok, true);
    blocked = true;
    assert.equal(flight.survey().ok, false, 'the surveyed runway rejects a blocked sweep');
    blocked = false;
    assert.equal(flight.launchRunway(true, flight.runway.start), true);
    blocked = true;
    const state = flight.advance(.1, { throttle: 'full' })!;
    assert.equal(state.phase, 'recovering');
    assert.equal(state.recovery, 'runway-blocked');
    assert.ok(flight.skipRecovery());
    assert.equal(flight.snapshot()?.phase, 'landed');
  } finally {
    flight.dispose();
    apron.dispose();
  }
});

test('GB04 aircraft reverses at the host airspace boundary instead of leaving the accepted world', () => {
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: support });
  const flightBoundary = apron.runway.end.east;
  const flight = createGoalBStarportFlight(apron, {
    world: makeWorld({ contains: point => point.east >= flightBoundary }),
    thrust: createFlightThrust(600),
  });
  try {
    assert.equal(flight.launchRunway(true, flight.runway.start), true);
    let state = flight.snapshot()!;
    for (let step = 0; step < 105 && state.phase !== 'airborne'; step++) {
      state = flight.advance(.1, { throttle: 'full' })!;
    }
    assert.equal(state.phase, 'airborne');
    assert.ok(state.heading < -1, 'runway points west before reaching boundary');
    state = flight.advance(.1, { throttle: 'off' })!;
    assert.ok(state.heading > 1, 'the host boundary reflects the heading back into the world');
    assert.ok(state.point.east >= flightBoundary);
  } finally {
    flight.dispose();
    apron.dispose();
  }
});

test('GB04 uses host water surfaces and reaches the standard safe recovery state', () => {
  const apron = createGoalBCloudSeaStarport({ center: frozenTestCenter, supportAt: support });
  const flight = createGoalBStarportFlight(apron, {
    world: makeWorld({
      surfaceAt: (east, north) => east < 270 ? { height: 500.05, kind: 'water', slopeDegrees: 0, obstacleAhead: 0 }
        : snow(support(east, north)),
      recoveryAt: () => ({ ...frozenTestCenter, height: support(frozenTestCenter.east, frozenTestCenter.north) }),
    }),
    thrust: createFlightThrust(600),
  });
  try {
    assert.equal(flight.launchRunway(true, flight.runway.start), true);
    let state = flight.snapshot()!;
    for (let step = 0; step < 1_500 && state.phase !== 'recovering'; step++) {
      state = flight.advance(.1, { throttle: step < 120 ? 'full' : 'off' })!;
    }
    assert.equal(state.phase, 'recovering');
    assert.equal(state.recovery, 'water');
    assert.equal(state.point.east, frozenTestCenter.east, 'the host recovery point returns the player to sampled support');
    assert.ok(flight.skipRecovery());
    assert.equal(flight.snapshot()?.phase, 'landed');
  } finally {
    flight.dispose();
    apron.dispose();
  }
});
