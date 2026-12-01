import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AircraftPoint } from '../src/shared/aircraft-flight.ts';
import type { GoalBFlightSnapshot } from '../src/shared/goal-b-flight-authority.ts';
import { createGoalBSkyFlightHandoff } from '../tools/voxel-tavern/town-blockout/goal-b-sky-flight-handoff.ts';

const sourceFeet: AircraftPoint = { east: 319, north: 650, height: 347 };
const acceptedRoof: AircraftPoint = { east: -14, north: -250, height: 750 };
const touchdown = { phase: 'landed', point: acceptedRoof } as GoalBFlightSnapshot;

function fixture(overrides: Record<string, unknown> = {}) {
  let state = { revision: 4, domainId: 'mountain', feet: sourceFeet };
  let flight: GoalBFlightSnapshot | undefined = touchdown;
  const requests: AircraftPoint[] = [];
  const service = createGoalBSkyFlightHandoff({
    read: () => state,
    acceptedFlight: () => flight,
    canEnterSky: () => true,
    ready: () => true,
    resolveLanding: point => { requests.push(point); return point.east === acceptedRoof.east ? acceptedRoof : undefined; },
    prepareSky: () => true,
    canStand: p => p.height === 750,
    commit: (_id, revision, next, guard) => {
      if (!guard() || state.revision !== revision) return false;
      state = next; return true;
    },
    ...overrides,
  });
  return { service, requests, get state() { return state; }, set flight(v: GoalBFlightSnapshot | undefined) { flight = v; } };
}

test('sky handoff derives a fixed landing from accepted landed flight and atomically changes domain/feet', async () => {
  const f = fixture();
  assert.deepEqual(await f.service.request('p1', 'request-1'), {
    kind: 'entered', state: { revision: 5, domainId: 'sky', feet: acceptedRoof },
  });
  assert.deepEqual(f.requests, [acceptedRoof]);
  assert.equal(f.state.feet.height, 750);
});

test('a caller cannot supply a teleport destination; only the accepted physics snapshot is sampled', async () => {
  const f = fixture();
  const result = await Reflect.apply(f.service.request, undefined,
    ['p1', 'request-1', { east: 999, north: 999, height: 999 }]);
  assert.equal(result.kind, 'entered');
  assert.deepEqual(f.requests, [acceptedRoof]);
});

test('unlanded, unauthorized, non-mountain and unsupported touchdowns fail closed without committing', async () => {
  const airborne = fixture(); airborne.flight = { ...touchdown, phase: 'airborne' };
  assert.deepEqual(await airborne.service.request('p1'), { kind: 'not-landed' });
  const locked = fixture({ canEnterSky: () => false });
  assert.deepEqual(await locked.service.request('p1'), { kind: 'locked' });
  const unsupported = fixture({ resolveLanding: () => undefined });
  assert.deepEqual(await unsupported.service.request('p1'), { kind: 'unsafe-landing' });
  const wrongDomain = fixture({ read: () => ({ revision: 4, domainId: 'sky', feet: acceptedRoof }) });
  assert.deepEqual(await wrongDomain.service.request('p1'), { kind: 'wrong-domain' });
});

test('CAS conflict releases only prepared sky support', async () => {
  let discarded = 0;
  const f = fixture({ commit: () => false, discardSky: () => { discarded++; } });
  assert.deepEqual(await f.service.request('p1'), { kind: 'conflict' });
  assert.equal(discarded, 1);
});
