import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalBExpeditionHubDomain, createGoalBExpeditionTransferAdapter,
  type GoalBExpeditionPose, type GoalBExpeditionState, type GoalBExpeditionTransferHost } from
  '../tools/voxel-tavern/town-blockout/goal-b-expedition-transfer-adapter';
import { goalBExpeditionManifests } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest';

const isles = goalBExpeditionManifests.find(manifest => manifest.domainId === 'alien-garden-isles')!;
const quarry = goalBExpeditionManifests.find(manifest => manifest.domainId === 'alien-red-quarry')!;
const hubGate: GoalBExpeditionPose = { east: 12, north: 5, height: 0 };
const hubSafeLanding: GoalBExpeditionPose = { east: 256, north: 256, height: 7 };

function rig() {
  let state: GoalBExpeditionState = { revision: 3, domainId: goalBExpeditionHubDomain };
  let feet = { ...hubGate };
  const ready = new Set<string>([goalBExpeditionHubDomain]);
  const committed: Array<{ next: GoalBExpeditionState; landing: GoalBExpeditionPose }> = [];
  const prepared: string[] = [];
  const discarded: string[] = [];
  let allow = true;
  let canStand = true;
  let commitSucceeds = true;
  let hasSupport = true;
  let prepareSucceeds = true;

  const host: GoalBExpeditionTransferHost = {
    read: () => ({ ...state }),
    pose: (_player, domain) => domain === state.domainId ? { ...feet } : undefined,
    ready: domain => ready.has(domain),
    authorized: () => allow,
    hubGate: () => ({ ...hubGate }),
    hubLanding: () => ({ ...hubSafeLanding }),
    resolvePlanetAnchor: (domain, anchor) => hasSupport ? ({
      east: anchor.east,
      north: anchor.north,
      height: domain === 'alien-garden-isles' ? 42 : 19,
    }) : undefined,
    canStand: () => canStand,
    prepare: domain => { prepared.push(domain); if (!prepareSucceeds) return false; ready.add(domain); return true; },
    discardPrepared: domain => { discarded.push(domain); ready.delete(domain); },
    commit: (_player, expected, next, landing, guard) => {
      if (!commitSucceeds || expected !== state.revision || !guard()) return false;
      state = { ...next };
      feet = { ...landing };
      committed.push({ next: { ...next }, landing: { ...landing } });
      return true;
    },
  };
  const adapter = createGoalBExpeditionTransferAdapter(host);
  return {
    adapter, host, read: () => ({ ...state }), foot: () => ({ ...feet }), committed, prepared, discarded,
    allow(value: boolean) { allow = value; },
    stand(value: boolean) { canStand = value; },
    support(value: boolean) { hasSupport = value; },
    prepareResult(value: boolean) { prepareSucceeds = value; },
    commit(value: boolean) { commitSucceeds = value; },
    move(point: GoalBExpeditionPose) { feet = { ...point }; },
  };
}

test('hub entry prepares the room then commits only the canonical supported entry pose', async () => {
  const t = rig();
  // The destination is initially not ready; preparation makes it ready.
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'entered');
  assert.deepEqual(t.read(), { revision: 4, domainId: isles.domainId });
  assert.deepEqual(t.foot(), { east: isles.origin.east + 64, north: isles.origin.north + 64, height: 42 });
  assert.deepEqual(t.prepared, [isles.domainId]);
  assert.equal(t.committed.length, 1);
});

test('the same hub adapter accepts exactly the six registered red, garden and signal rooms', async () => {
  for (const manifest of goalBExpeditionManifests) {
    const t = rig();
    assert.equal((await t.adapter.request('pilot', manifest.domainId)).kind, 'entered', manifest.domainId);
    assert.equal(t.read().domainId, manifest.domainId);
    assert.equal(t.committed.length, 1);
  }
});

test('return requires the registered local return anchor and returns to the registered hub landing', async () => {
  const t = rig();
  t.move({ ...hubGate });
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'entered');
  t.move({ east: isles.origin.east + isles.return.east, north: isles.origin.north + isles.return.north, height: 42 });
  assert.equal((await t.adapter.request('pilot', goalBExpeditionHubDomain)).kind, 'returned');
  assert.deepEqual(t.read(), { revision: 5, domainId: goalBExpeditionHubDomain });
  assert.deepEqual(t.foot(), hubSafeLanding);
  assert.equal(t.committed.length, 2);
});

test('invalid domains, foreign domain hops, locked access and remote approaches do not commit', async () => {
  const t = rig();
  assert.equal((await t.adapter.request('pilot', 'alien-unregistered')).kind, 'invalid-target');
  assert.equal((await t.adapter.request('pilot', goalBExpeditionHubDomain)).kind, 'wrong-domain');
  t.allow(false);
  assert.equal((await t.adapter.request('pilot', quarry.domainId)).kind, 'locked');
  t.allow(true);
  t.move({ east: hubGate.east + 10, north: hubGate.north, height: 0 });
  assert.equal((await t.adapter.request('pilot', quarry.domainId)).kind, 'out-of-reach');
  assert.equal(t.committed.length, 0);
  assert.equal(t.prepared.length, 0);
});

test('unsafe landing preserves the source and discards prepared target assets', async () => {
  const t = rig();
  t.stand(false);
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'unsafe-landing');
  assert.deepEqual(t.read(), { revision: 3, domainId: goalBExpeditionHubDomain });
  assert.deepEqual(t.discarded, [isles.domainId]);
  assert.equal(t.committed.length, 0);
});

test('a target without canonical support is rejected without committing', async () => {
  const t = rig();
  t.support(false);
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'unsafe-landing');
  assert.deepEqual(t.read(), { revision: 3, domainId: goalBExpeditionHubDomain });
  assert.deepEqual(t.discarded, [isles.domainId]);
  assert.equal(t.committed.length, 0);
});

test('failed destination preparation leaves the current hub state intact', async () => {
  const t = rig();
  t.prepareResult(false);
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'prepare-failed');
  assert.deepEqual(t.read(), { revision: 3, domainId: goalBExpeditionHubDomain });
  assert.deepEqual(t.discarded, [isles.domainId]);
  assert.equal(t.committed.length, 0);
});

test('revision conflict leaves transfer unapplied and drops only the prepared destination', async () => {
  const t = rig();
  t.commit(false);
  assert.equal((await t.adapter.request('pilot', isles.domainId)).kind, 'conflict');
  assert.deepEqual(t.read(), { revision: 3, domainId: goalBExpeditionHubDomain });
  assert.deepEqual(t.foot(), hubGate);
  assert.deepEqual(t.discarded, [isles.domainId]);
  assert.equal(t.committed.length, 0);
});

test('a retried expedition request replays its accepted result without a second transition', async () => {
  const t = rig();
  const first = await t.adapter.request('pilot', isles.domainId, 'expedition-req-0001');
  const retry = await t.adapter.request('pilot', isles.domainId, 'expedition-req-0001');
  assert.deepEqual(retry, first);
  assert.equal(t.committed.length, 1);
  assert.deepEqual(t.read(), { revision: 4, domainId: isles.domainId });
});

test('deferred server mode validates the canonical transaction but leaves the only state write to Presence', async () => {
  const t = rig();
  const adapter = createGoalBExpeditionTransferAdapter(t.host, { deferCommit: true });
  assert.equal((await adapter.request('pilot', isles.domainId, 'expedition-deferred-0001')).kind, 'entered');
  assert.deepEqual(t.read(), { revision: 3, domainId: goalBExpeditionHubDomain });
  assert.equal(t.committed.length, 0, 'the policy adapter must not commit a second domain authority');
  assert.deepEqual(t.prepared, [isles.domainId]);
});

test('concurrent duplicate expedition packets share one prepare and one atomic commit', async () => {
  const t = rig();
  const [first, duplicate] = await Promise.all([
    t.adapter.request('pilot', isles.domainId, 'expedition-req-0003'),
    t.adapter.request('pilot', isles.domainId, 'expedition-req-0003'),
  ]);
  assert.deepEqual(duplicate, first);
  assert.equal(t.prepared.length, 1);
  assert.equal(t.committed.length, 1);
});

test('an expedition idempotency key cannot be replayed for another destination', async () => {
  const t = rig();
  assert.equal((await t.adapter.request('pilot', isles.domainId, 'expedition-req-0002')).kind, 'entered');
  assert.equal((await t.adapter.request('pilot', quarry.domainId, 'expedition-req-0002')).kind, 'conflict');
  assert.equal(t.committed.length, 1);
});
