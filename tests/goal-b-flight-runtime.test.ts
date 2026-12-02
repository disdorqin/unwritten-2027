import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBFlightRuntime } from '../tools/voxel-tavern/town-blockout/goal-b-flight-runtime.ts';
import { createGoalBAircraftInputSampler } from '../tools/voxel-tavern/town-blockout/goal-b-aircraft-input.ts';

const departure = { east: -14, north: -250, height: 796 };
const landed = { point: { east: -14, north: -200, height: 750 }, phase: 'landed', recovery: null, touchdown: 'roof' };

function fixture(overrides: Record<string, unknown> = {}) {
  let stage: 'departure' | 'flight' | 'walking' = 'departure';
  let feet = { ...departure };
  let cityShown = 0, disposed = 0, authorizeCalls = 0, commitCalls = 0;
  const approach = {
    launch() { stage = 'flight'; return true; },
    advance() { stage = 'walking'; feet = { ...landed.point }; return this.snapshot(); },
    snapshot() { return { stage, feet: { ...feet }, flight: stage === 'walking' ? landed : undefined }; },
  };
  const host = {
    update(view: { kind: string }) { if (view.kind === 'city') cityShown++; },
    disembark() { return { ...landed.point }; },
    step(_from: typeof departure, east: number, north: number) { return { east, north, height: 750 }; },
    dispose() { disposed++; },
  };
  const runtime = createGoalBFlightRuntime({
    approach: approach as never,
    host: host as never,
    input: createGoalBAircraftInputSampler(),
    authorizeLaunch: async () => { authorizeCalls++; return (overrides.permit as never) ?? { kind: 'rejected' }; },
    commitDisembark: async () => { commitCalls++; return (overrides.commit as never) ?? { kind: 'rejected' }; },
  });
  return { runtime, counts: () => ({ cityShown, disposed, authorizeCalls, commitCalls }) };
}

test('launch fails closed without explicit accepted permit and checks server departure against physics origin', async () => {
  const denied = fixture();
  assert.equal(await denied.runtime.launch(), false);
  assert.equal(denied.runtime.snapshot().mode, 'locked');
  assert.equal(denied.counts().authorizeCalls, 1);

  const mismatch = fixture({ permit: { kind: 'accepted', departure: { ...departure, east: 5 } } });
  assert.equal(await mismatch.runtime.launch(), false);
  assert.equal(mismatch.runtime.snapshot().mode, 'locked');
});

test('accepted takeoff uses the existing flight state machine and samples actual keyboard/touch controls', async () => {
  const f = fixture({ permit: { kind: 'accepted', departure } });
  assert.equal(await f.runtime.launch(), true);
  assert.equal(f.runtime.snapshot().mode, 'flight');
  assert.equal(f.runtime.advance(0.1).mode, 'landing-pending');
  assert.equal(f.runtime.snapshot().feet.east, landed.point.east);
});

test('roof touchdown cannot expose city walking until the server accepts the exact landing', async () => {
  const denied = fixture({ permit: { kind: 'accepted', departure } });
  await denied.runtime.launch(); denied.runtime.advance(0.1);
  assert.equal(await denied.runtime.disembark(), false);
  assert.equal(denied.runtime.snapshot().mode, 'landing-pending');
  assert.equal(denied.counts().cityShown, 0);

  const accepted = fixture({ permit: { kind: 'accepted', departure }, commit: { kind: 'accepted', landing: landed.point } });
  await accepted.runtime.launch(); accepted.runtime.advance(0.1);
  assert.equal(await accepted.runtime.disembark(), true);
  assert.equal(accepted.runtime.snapshot().mode, 'city');
  assert.deepEqual(accepted.runtime.step(-13, -199), { east: -13, north: -199, height: 750 });
  assert.equal(accepted.counts().commitCalls, 1);
  accepted.runtime.dispose();
  assert.equal(accepted.counts().disposed, 1);
});

test('overlapping transfer calls are serialized and failed landing permits do not mutate the viewer mode', async () => {
  let release!: (value: unknown) => void;
  const pending = new Promise(resolve => { release = resolve; });
  const f = fixture({ permit: { kind: 'accepted', departure }, commit: pending });
  await f.runtime.launch(); f.runtime.advance(0.1);
  const request = f.runtime.disembark();
  assert.equal(await f.runtime.disembark(), false);
  release({ kind: 'accepted', landing: { ...landed.point, east: landed.point.east + 1 } });
  assert.equal(await request, false);
  assert.equal(f.runtime.snapshot().mode, 'landing-pending');
  assert.equal(f.counts().commitCalls, 1);
});
