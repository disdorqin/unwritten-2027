import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAircraftFlight, type AircraftPoint, type AircraftRunway, type AircraftWorld } from '../src/shared/aircraft-flight.ts';
import { createFlightThrust } from '../src/shared/flight-thrust.ts';
import { createGoalBFlightAuthority, type GoalBFlightState } from '../src/shared/goal-b-flight-authority.ts';

const feet: AircraftPoint = { east: 0, north: 0, height: 0 };
const runway: AircraftRunway = { id: 'registered-mountain-runway', start: feet, end: { east: 0, north: 42, height: 0 }, width: 4.4 };
const world: AircraftWorld = { contains: () => true,
  surfaceAt: () => ({ height: 0, kind: 'snow', slopeDegrees: 0, obstacleAhead: 0 }),
  sweep: () => undefined, recoveryAt: () => feet };

function fixture(authorized = true, assembled = true, initial?: GoalBFlightState) {
  let state: GoalBFlightState = initial ?? { revision: 0, inputSequence: 0, flight: null };
  let acceptedFeet = { ...feet };
  let engine: ReturnType<typeof createAircraftFlight> | undefined;
  const service = createGoalBFlightAuthority({
    read: () => state,
    acceptedFeet: () => acceptedFeet,
    loadout: () => ({ snowWingClaimed: true, boosterOwned: true, aircraftAssembled: assembled }),
    canOperate: () => authorized,
    world: () => world,
    power: () => createFlightThrust(600),
    runway: () => runway,
    engine: (_id, terrain, power) => engine ??= createAircraftFlight(terrain, power),
    commit: (_id, expected, next, guard) => {
      if (!guard() || state.revision !== expected) return false;
      state = next; return true;
    },
    tickSeconds: () => 1 / 60,
    legalLanding: () => true,
  });
  return { service, get state() { return state; }, set feet(point: AircraftPoint) { acceptedFeet = point; } };
}

test('flight authority requires live server permission, assembled loadout and accepted runway feet', async () => {
  assert.deepEqual(await fixture(false).service.launch('p1'), { kind: 'not-authorized' });
  assert.deepEqual(await fixture(true, false).service.launch('p1'), { kind: 'not-assembled' });
  const far = fixture(); far.feet = { east: 100, north: 100, height: 50 };
  assert.deepEqual(await far.service.launch('p1'), { kind: 'runway-invalid' });
});

test('persisted rolling flight cannot relaunch after authority restart', async () => {
  const first = fixture();
  assert.equal((await first.service.launch('p1')).kind, 'launched');
  const restarted = fixture(true, true, first.state);
  assert.deepEqual(await restarted.service.launch('p1'), { kind: 'launch-rejected' });
  assert.equal(restarted.state.revision, first.state.revision);
});

test('flight requests accept controls only and advance by server tick, rejecting coordinate claims and replayed sequence', async () => {
  const f = fixture();
  const started = await f.service.launch('p1');
  assert.equal(started.kind, 'launched');
  assert.deepEqual(await f.service.controls('p1', { sequence: 1, throttle: 'full', turn: 0, pitch: 0, destination: 'sky-city' }),
    { kind: 'bad-request' });
  assert.equal((await f.service.controls('p1', { sequence: 1, throttle: 'full', turn: 0, pitch: 0 })).kind, 'accepted');
  assert.equal(f.state.flight?.elapsed, 0, 'input packet frequency must not drive simulation time');
  assert.equal((await f.service.tick('p1')).kind, 'advanced');
  assert.deepEqual(await f.service.controls('p1', { sequence: 1, throttle: 'full', turn: 0, pitch: 0 }),
    { kind: 'stale-sequence' });
  assert.equal(f.state.revision, 3);
  assert.equal(f.state.flight?.elapsed, 1 / 60);
});

test('simultaneous controls for one player serialize through one server authority', async () => {
  const f = fixture();
  await f.service.launch('p1');
  const results = await Promise.all([
    f.service.controls('p1', { sequence: 1, throttle: 'full', turn: 0, pitch: 0 }),
    f.service.controls('p1', { sequence: 2, throttle: 'full', turn: 0, pitch: 0 }),
  ]);
  assert.deepEqual(results.map(result => result.kind), ['accepted', 'accepted']);
  assert.equal(f.state.revision, 3);
});
