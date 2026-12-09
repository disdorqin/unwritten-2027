import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRecoveryGrants,
  computeInterestSet,
  decideDegradation,
  enforceQueueBounds,
  fairnessReport,
  formatDegradationReport,
  isNetScheduleError,
  planRecoveryFairness,
  planSnapshotSends,
  type ActorSendState,
  type FairnessActorState,
  type InterestSet,
  type PendingField,
} from '../../../src/client/engine/diagnostics/q2/net-schedule';

/**
 * Synthetic overload tests. Every number below is produced by pure module calls: there is no
 * server, no socket, no 64 real clients and no measured RTT. They verify the scheduling contracts,
 * not production capacity.
 */

function expectRejection(run: () => unknown, code: string): void {
  try {
    run();
  } catch (error) {
    assert.ok(isNetScheduleError(error), `expected NetScheduleError, received ${String(error)}`);
    assert.equal(error.code, code);
    return;
  }
  assert.fail(`expected rejection with code ${code}`);
}

function pending(field: string, bytes: number, firstDirtyAtMs = 0): PendingField {
  return { field, value: `${field}@${firstDirtyAtMs}`, bytes, firstDirtyAtMs };
}

function farActors(count: number): InterestSet {
  return computeInterestSet(
    { id: 0, position: { x: 0, y: 0, z: 0 } },
    Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      position: { x: 100 + index, y: 0, z: 0 },
    })),
    { bands: { nearMetres: 20, midMetres: 60, farMetres: 120 }, hysteresisMetres: 5 },
  );
}

function fairnessState(
  id: number,
  overrides: Partial<FairnessActorState> = {},
): FairnessActorState {
  return {
    id,
    tier: 'near',
    pendingBytes: 200,
    consecutiveDeferredFrames: 5,
    maxConsecutiveDeferredFrames: 5,
    debtBytes: 200,
    firstDirtyAtMs: 0,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------------------------
// A. Global pending queue bounds
// ---------------------------------------------------------------------------------------------

test('Q2-overload global byte bound sheds droppable state and never rejects a reliable event', () => {
  const actors = [
    { id: 1, priority: 10, pending: [pending('pickup', 60), pending('pose', 40), pending('yaw', 40)] },
    { id: 2, priority: 0, pending: [pending('pose', 40)] },
  ];
  const decision = enforceQueueBounds(actors, {
    maxTotalPendingBytes: 100,
    reliableFields: ['pickup'],
    fieldPriority: { pose: 2, yaw: 1 },
  });

  // Reliable bytes are charged against the bound first: 60 B reliable leaves 40 B for droppable.
  assert.equal(decision.reliableBytes, 60);
  assert.equal(decision.droppableBytesBefore, 120);
  assert.equal(decision.droppableBytesAfter, 40);
  assert.equal(decision.pendingBytesBefore, 180);
  assert.equal(decision.pendingBytesAfter, 100);
  assert.equal(decision.pendingBytesAfter, decision.limits.maxTotalPendingBytes);
  assert.deepEqual(
    decision.admitted.find((actor) => actor.id === 1)!.pending.map((field) => field.field),
    ['pickup', 'pose'],
  );
  assert.deepEqual(
    decision.dropped.map((entry) => `${String(entry.id)}:${entry.field}:${entry.reason}`),
    ['1:yaw:queue-byte-limit', '2:pose:queue-byte-limit'],
  );
  assert.equal(decision.droppedByReason['queue-byte-limit'], 2);
  assert.equal(decision.droppedBytesByReason['queue-byte-limit'], 80);
  assert.equal(decision.overByteLimit, true);
  assert.equal(decision.boundExceeded, true);
  assert.equal(decision.reliableOverflowBytes, 0, 'droppable state was reduced enough to fit the bound');
  assert.deepEqual(decision.rejectedActors, []);

  // Reliable events alone above the bound: droppable drops to zero, reliable is kept and the
  // overflow is reported instead of losing an authoritative event.
  const overflow = enforceQueueBounds(actors, { maxTotalPendingBytes: 30, reliableFields: ['pickup'] });
  assert.equal(overflow.pendingBytesAfter, 60);
  assert.equal(overflow.droppableBytesAfter, 0);
  assert.equal(overflow.reliableOverflowBytes, 30);
  assert.equal(overflow.overByteLimit, true);
  assert.deepEqual(
    overflow.admitted.find((actor) => actor.id === 1)!.pending.map((field) => field.field),
    ['pickup'],
  );
  assert.equal(overflow.droppedByReason['queue-byte-limit'], 3);
});

test('Q2-overload global actor bound keeps reliable-only actors and records actor-limit drops', () => {
  const decision = enforceQueueBounds([
    { id: 1, priority: 1, pending: [pending('pose', 10)] },
    { id: 2, priority: 5, pending: [pending('pose', 10)] },
    { id: 3, priority: 1, pending: [pending('pose', 10)] },
    { id: 4, priority: 0, pending: [pending('pickup', 30)] },
  ], {
    maxTotalPendingActors: 1,
    reliableFields: ['pickup'],
  });

  assert.deepEqual(decision.rejectedActors, [1, 3]);
  assert.equal(decision.overActorLimit, true);
  assert.equal(decision.pendingActorsBefore, 4);
  assert.equal(decision.pendingActorsAfter, 2, 'actor 2 keeps droppable state and actor 4 is reliable-only');
  assert.equal(decision.reliableBytes, 30);
  assert.equal(decision.droppableBytesAfter, 10);
  assert.deepEqual(
    decision.dropped.map((entry) => `${String(entry.id)}:${entry.reason}`),
    ['1:queue-actor-limit', '3:queue-actor-limit'],
  );
  const reliableOnly = decision.admitted.find((actor) => actor.id === 4)!;
  assert.deepEqual(reliableOnly.pending.map((field) => field.field), ['pickup']);
  assert.equal(decision.admitted.find((actor) => actor.id === 2)!.pending.length, 1);
});

test('Q2-overload planner applies the global byte bound before allocation and prioritises reliable events', () => {
  const set = computeInterestSet(
    { id: 0, position: { x: 0, y: 0, z: 0 } },
    [
      { id: 1, position: { x: 5, y: 0, z: 0 } },
      { id: 2, position: { x: 100, y: 0, z: 0 } },
    ],
    { bands: { nearMetres: 20, midMetres: 60, farMetres: 120 }, hysteresisMetres: 5 },
  );
  const dirty = new Map([
    [1, { pickup: 'door-open', pose: 'near-pose' }],
    [2, { pose: 'far-pose' }],
  ]);
  const estimateBytes = (field: string): number => (field === 'pickup' ? 30 : 40);
  const options = {
    reliableFields: ['pickup'],
    maxTotalPendingBytes: 80,
    maxDeferMs: 10,
    farReserveRatio: 0,
    urgentShareRatio: 1,
  } as const;

  const roomy = planSnapshotSends(set, { bytes: 110, nowMs: 0 }, { states: [], dirty, estimateBytes, options });
  assert.deepEqual(roomy.dropped.map((entry) => `${String(entry.id)}:${entry.field}`), ['2:pose']);
  assert.equal(roomy.queueBounds?.overByteLimit, true);
  assert.equal(roomy.reliablePendingBytes, 30);
  assert.equal(roomy.reliableBytesPlanned, 30);
  assert.deepEqual(
    roomy.sends.find((send) => send.id === 1)!.fields.map((field) => field.field),
    ['pickup', 'pose'],
  );

  const tight = planSnapshotSends(set, { bytes: 45, nowMs: 0 }, { states: [], dirty, estimateBytes, options });
  const tightSend = tight.sends.find((send) => send.id === 1)!;
  assert.deepEqual(tightSend.fields.map((field) => field.field), ['pickup']);
  assert.equal(tightSend.reason, 'reliable-event');
  assert.equal(tight.reliableBytesPlanned, 30);
  // The droppable field is carried, not lost: reliable priority spent the whole frame budget.
  assert.deepEqual(
    tight.nextStates.find((state) => state.id === 1)!.pending.map((field) => field.field),
    ['pose'],
  );
  assert.equal(
    tight.deferred.find((entry) => entry.id === 1)!.reason,
    'budget-exhausted',
    'the deferred droppable field must carry an audit reason',
  );
  assert.deepEqual(tight.dropped.map((entry) => `${String(entry.id)}:${entry.field}`), ['2:pose']);
});

test('Q2-overload queue bounds reject malformed configuration and malformed pending data', () => {
  expectRejection(() => enforceQueueBounds([], { maxTotalPendingBytes: 100 }), 'empty-actors');
  expectRejection(
    () => enforceQueueBounds([{ id: 1, pending: [] }], {} as unknown as Parameters<typeof enforceQueueBounds>[1]),
    'invalid-option',
  );
  expectRejection(
    () => enforceQueueBounds([{ id: 1, pending: [] }], { maxTotalPendingBytes: Number.NaN }),
    'invalid-option',
  );
  expectRejection(
    () => enforceQueueBounds([{ id: 1, pending: [] }], { maxTotalPendingBytes: -10 }),
    'invalid-option',
  );
  expectRejection(
    () => enforceQueueBounds([{ id: 1, pending: [] }], { maxTotalPendingActors: 0 }),
    'invalid-option',
  );
  expectRejection(
    () => enforceQueueBounds([
      { id: 1, pending: [] },
      { id: 1, pending: [] },
    ], { maxTotalPendingBytes: 100 }),
    'duplicate-actor-id',
  );
  expectRejection(
    () => enforceQueueBounds([
      { id: 1, pending: [pending('pose', Number.NaN)] },
    ], { maxTotalPendingBytes: 100 }),
    'invalid-state',
  );
  const set = farActors(1);
  expectRejection(
    () => planSnapshotSends(set, { bytes: 100, nowMs: 0 }, {
      states: [],
      dirty: new Map([[1, { pose: 'a' }]]),
      estimateBytes: () => 10,
      options: { maxTotalPendingActors: 0 },
    }),
    'invalid-option',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 100, nowMs: 0 }, {
      states: [],
      dirty: new Map([[1, { pose: 'a' }]]),
      estimateBytes: () => 10,
      options: { reliableFields: 'pickup' as unknown as readonly string[] },
    }),
    'invalid-option',
  );
});

// ---------------------------------------------------------------------------------------------
// B. Explicit degradation ladder
// ---------------------------------------------------------------------------------------------

test('Q2-overload degradation escalates through every level and disables far before reliable', () => {
  const normal = decideDegradation({ pendingBytes: 100, budgetBytes: 200, nowMs: 0 });
  assert.equal(normal.level, 'normal');
  assert.equal(normal.escalated, false);
  assert.equal(normal.throttledLayers.length, 0);

  const reduced = decideDegradation({ pendingBytes: 300, budgetBytes: 200, nowMs: 0 });
  assert.equal(reduced.level, 'reduced');
  assert.equal(reduced.escalated, true);
  assert.equal(reduced.reason, 'pressure-escalated');
  assert.ok(reduced.throttledLayers.includes('near'));
  assert.ok(reduced.throttledLayers.includes('far'));

  const minimal = decideDegradation({ pendingBytes: 500, budgetBytes: 200, nowMs: 0 });
  assert.equal(minimal.level, 'minimal');
  assert.equal(minimal.layers.find((layer) => layer.layer === 'far')!.enabled, false);

  const emergency = decideDegradation({ pendingBytes: 1200, budgetBytes: 200, nowMs: 0 });
  assert.equal(emergency.level, 'emergency');
  assert.equal(emergency.reliableLayer.enabled, true);
  assert.equal(emergency.reliableGuaranteed, true);
  assert.ok(emergency.reliableLayer.hz > 0);
  assert.ok(emergency.reliableLayer.bytesPerFrame > 0);
  assert.ok(emergency.reliableLayer.budgetRatio > 0);
  assert.ok(emergency.reliableLayer.minBytesPerSecond > 0);
  assert.ok(Math.abs(emergency.totalBudgetRatio - 0.42) < 1e-9);
  assert.equal(emergency.totalBytesPerFrame, 84);
  assert.ok(emergency.totalBytesPerFrame < 200, 'emergency must plan below the raw frame budget');
  assert.ok(emergency.throttledLayers.includes('reliable'));
  assert.ok(emergency.throttledLayers.includes('mid'));
  assert.ok(emergency.throttledLayers.includes('far'));

  const normalState = normal.nextState;
  const jump = decideDegradation({ pendingBytes: 1200, budgetBytes: 200, nowMs: 10 }, normalState);
  assert.equal(jump.level, 'emergency', 'escalation must not be limited to one level per call');
  assert.equal(jump.previousLevel, 'normal');
  assert.equal(jump.escalated, true);
});

test('Q2-overload degradation hysteresis does not flap around a threshold', () => {
  const options = {
    reducedAt: 1.2,
    minimalAt: 2,
    emergencyAt: 4,
    exitRatio: 0.8,
    minDwellMs: 500,
  } as const;
  let decision = decideDegradation(
    { pendingBytes: 300, budgetBytes: 200, nowMs: 0 },
    undefined,
    options,
  );
  assert.equal(decision.level, 'reduced');
  let state = decision.nextState;

  // Straddle the 1.2 entry threshold: 1.19 / 1.21 every 50 ms. Raw level flips, applied level must not.
  for (let step = 0; step < 40; step++) {
    const pendingBytes = step % 2 === 0 ? 238 : 242;
    decision = decideDegradation(
      { pendingBytes, budgetBytes: 200, nowMs: (step + 1) * 50 },
      state,
      options,
    );
    assert.equal(decision.level, 'reduced', `flapped at step ${step}`);
    state = decision.nextState;
  }

  // 1.19 is below the 1.2 entry threshold but above the 0.96 exit dead-band: hold, no dwell starts.
  const deadband = decideDegradation({ pendingBytes: 238, budgetBytes: 200, nowMs: 2050 }, state, options);
  assert.equal(deadband.level, 'reduced');
  assert.equal(deadband.heldByHysteresis, true);
  assert.equal(deadband.reason, 'hysteresis-deadband');
  assert.equal(deadband.nextState.healthySinceMs, null);

  // 0.5 is below the exit threshold; the level may fall only after minDwellMs (500 ms).
  const firstHealthy = decideDegradation(
    { pendingBytes: 100, budgetBytes: 200, nowMs: 2100 },
    deadband.nextState,
    options,
  );
  assert.equal(firstHealthy.level, 'reduced', 'must hold during the dwell window');
  assert.equal(firstHealthy.heldByHysteresis, true);
  assert.equal(firstHealthy.reason, 'hysteresis-dwell');

  const relaxed = decideDegradation({ pendingBytes: 100, budgetBytes: 200, nowMs: 2700 }, firstHealthy.nextState, options);
  assert.equal(relaxed.level, 'normal');
  assert.equal(relaxed.deescalated, true);
  assert.equal(relaxed.reason, 'pressure-relaxed');
});

test('Q2-overload emergency still guarantees reliable send opportunities and a readable report', () => {
  const emergency = decideDegradation(
    { pendingBytes: 1200, budgetBytes: 200, reliablePendingBytes: 40, nowMs: 0 },
    undefined,
    { reliableMinBytesPerSecond: 64 },
  );
  assert.equal(emergency.level, 'emergency');
  assert.equal(emergency.reliableLayer.hz, 5);
  assert.equal(emergency.reliableLayer.bytesPerFrame, 20);
  assert.equal(emergency.reliableLayer.minBytesPerSecond, 64);
  assert.equal(emergency.layers.find((layer) => layer.layer === 'near')!.enabled, true);
  assert.ok(emergency.layers.find((layer) => layer.layer === 'near')!.hz > 0);

  const line = formatDegradationReport(emergency);
  assert.match(line, /^\[net-degrade\] level=emergency previous=normal raw=emergency util=6\.00 /);
  assert.match(line, /reliable=5Hz\/20B\/f min=64B\/s/);
  assert.match(line, /far=off/);
  assert.match(line, /throttled=\[/);
});

test('Q2-overload degradation rejects malformed pressure, state and thresholds', () => {
  expectRejection(
    () => decideDegradation({ pendingBytes: Number.NaN, budgetBytes: 200, nowMs: 0 }),
    'invalid-budget',
  );
  expectRejection(
    () => decideDegradation({ pendingBytes: 100, budgetBytes: 0, nowMs: 0 }),
    'invalid-budget',
  );
  expectRejection(
    () => decideDegradation({ pendingBytes: -1, budgetBytes: 200, nowMs: 0 }),
    'invalid-budget',
  );
  expectRejection(
    () => decideDegradation({ pendingBytes: 100, budgetBytes: 200, reliablePendingBytes: 200, nowMs: 0 }),
    'invalid-budget',
  );
  expectRejection(
    () => decideDegradation(
      { pendingBytes: 100, budgetBytes: 200, nowMs: 0 },
      { level: 'panic' as unknown as 'normal', levelSinceMs: 0, healthySinceMs: null },
    ),
    'invalid-state',
  );
  expectRejection(
    () => decideDegradation(
      { pendingBytes: 100, budgetBytes: 200, nowMs: 0 },
      undefined,
      { minimalAt: 1.2 },
    ),
    'invalid-option',
  );
  expectRejection(
    () => decideDegradation(
      { pendingBytes: 100, budgetBytes: 200, nowMs: 0 },
      undefined,
      { exitRatio: 1 },
    ),
    'invalid-option',
  );
  expectRejection(
    () => decideDegradation(
      { pendingBytes: 100, budgetBytes: 200, nowMs: 0 },
      undefined,
      { minDwellMs: -1 },
    ),
    'invalid-option',
  );
  expectRejection(
    () => decideDegradation(
      { pendingBytes: 100, budgetBytes: 200, nowMs: 0 },
      undefined,
      { reliableMinBytesPerSecond: 0 },
    ),
    'invalid-option',
  );
});

// ---------------------------------------------------------------------------------------------
// C. Recovery fairness, debt and deterministic round-robin
// ---------------------------------------------------------------------------------------------

test('Q2-overload fairness report computes per-actor deferral and debt', () => {
  const report = fairnessReport([
    fairnessState(2, {
      tier: 'far',
      consecutiveDeferredFrames: 12,
      maxConsecutiveDeferredFrames: 12,
      debtBytes: 40,
      pendingBytes: 40,
    }),
    fairnessState(3, {
      tier: 'mid',
      pendingBytes: 0,
      consecutiveDeferredFrames: 0,
      maxConsecutiveDeferredFrames: 0,
      debtBytes: 0,
      firstDirtyAtMs: null,
    }),
    fairnessState(1, {
      tier: 'near',
      consecutiveDeferredFrames: 3,
      maxConsecutiveDeferredFrames: 7,
      debtBytes: 20,
      pendingBytes: 20,
    }),
  ], 10);

  assert.equal(report.windowFrames, 10);
  assert.deepEqual(report.actors.map((actor) => actor.id), [1, 2, 3]);
  const one = report.actors[0]!;
  assert.equal(one.maxConsecutiveDeferredFrames, 7);
  assert.equal(one.deferRatio, 0.7);
  assert.equal(one.starved, false);
  assert.equal(one.overdue, false);
  const two = report.actors[1]!;
  assert.equal(two.starved, true);
  assert.equal(two.overdue, true);
  assert.equal(two.deferRatio, 1);
  assert.deepEqual(report.starvedActors, [2]);
  assert.deepEqual(report.overdueActors, [2]);
  assert.equal(report.maxConsecutiveDeferredFrames, 12);
  assert.equal(report.totalDebtBytes, 60);
  assert.equal(report.maxDebtBytes, 40);
  assert.equal(report.worstActor, 2);
  assert.equal(report.fair, false);
});

test('Q2-overload recovery repayment is smooth and never spends the whole frame budget', () => {
  let states: FairnessActorState[] = Array.from({ length: 8 }, (_, index) =>
    fairnessState(index + 1, { debtBytes: 1000, pendingBytes: 1000 }));
  const first = planRecoveryFairness({
    nowMs: 0,
    budgetBytes: 1000,
    actors: states,
    maxBurstRatio: 0.5,
  });
  assert.equal(first.grants.length, 8);
  assert.equal(first.grantedBytes, 500);
  assert.equal(first.recoveryShareBytes, 500);
  assert.ok(first.grantedBytes < first.budgetBytes, 'recovery must not burst the whole budget');
  assert.ok(first.burstRatio <= 0.5);
  assert.equal(first.totalDebtBytesAfter, 7500);
  assert.equal(first.fullyRecovered, false);
  assert.equal(first.estimatedWindowsToClear, 16);

  let windows = 0;
  let plan = first;
  while (true) {
    windows++;
    assert.ok(plan.grantedBytes <= plan.recoveryShareBytes, `window ${windows} exceeded the recovery share`);
    assert.ok(plan.grantedBytes < plan.budgetBytes, `window ${windows} spent the whole budget`);
    states = applyRecoveryGrants(states, plan);
    if (plan.fullyRecovered) break;
    assert.ok(windows < 40, 'recovery did not converge');
    plan = planRecoveryFairness({
      nowMs: windows * 50,
      budgetBytes: 1000,
      actors: states,
      cursor: plan.nextCursor,
      maxBurstRatio: 0.5,
    });
  }
  assert.equal(plan.fullyRecovered, true);
  assert.ok(windows > 1, 'repayment must be spread over multiple windows');
  assert.equal(states.reduce((sum, actor) => sum + actor.debtBytes, 0), 0);
});

test('Q2-overload deterministic rotation serves every actor when first-dirty timestamps are identical', () => {
  let states: FairnessActorState[] = Array.from({ length: 6 }, (_, index) =>
    fairnessState(index + 1, { firstDirtyAtMs: 0, debtBytes: 200, pendingBytes: 200 }));
  let cursor: number | null = null;
  let plan = planRecoveryFairness({
    nowMs: 0,
    budgetBytes: 100,
    actors: states,
    cursor,
    maxBurstRatio: 0.5,
    maxActorsPerWindow: 1,
  });
  const served: number[] = [];
  let windows = 0;
  while (true) {
    windows++;
    if (windows <= 6) {
      assert.equal(plan.grants.length, 1);
      const id = plan.grants[0]!.id as number;
      served.push(id);
      assert.equal(plan.rotation[0], id, 'rotation must start at the cursor successor');
    }
    states = applyRecoveryGrants(states, plan);
    if (plan.fullyRecovered) break;
    assert.ok(windows < 40, 'recovery did not converge');
    cursor = plan.nextCursor as number;
    plan = planRecoveryFairness({
      nowMs: windows * 50,
      budgetBytes: 100,
      actors: states,
      cursor,
      maxBurstRatio: 0.5,
      maxActorsPerWindow: 1,
    });
  }
  assert.deepEqual(served, [1, 2, 3, 4, 5, 6], 'all six equal-age actors must rotate, not pin actor 1');
  assert.equal(plan.fullyRecovered, true);
  assert.equal(windows, 24, '1200 B of debt at 50 B per window needs 24 windows');
  assert.equal(states.reduce((sum, actor) => sum + actor.debtBytes, 0), 0);
});

test('Q2-overload planner round-robin cursor defeats the equal-age fixed-order tie', () => {
  const set = farActors(6);
  const estimateBytes = (): number => 10;
  const dirty = new Map<number, Record<string, unknown>>(
    [1, 2, 3, 4, 5, 6].map((id) => [id, { a: `${id}a`, b: `${id}b`, c: `${id}c` }]),
  );
  let states: readonly ActorSendState[] = [];
  let cursor: number | null = null;
  const served: number[] = [];
  for (let frame = 0; frame < 6; frame++) {
    const plan = planSnapshotSends(set, { bytes: 25, nowMs: 0, maxActors: 1 }, {
      states,
      // Only the first frame dirties new fields; afterwards the 1-field carry keeps every actor
      // pending with the same firstDirtyAtMs, which is exactly the degraded-aging case.
      dirty: frame === 0 ? dirty : new Map(),
      estimateBytes,
      options: { maxDeferMs: 1, roundRobinCursor: cursor, farReserveRatio: 0 },
    });
    assert.equal(plan.sends.length, 1);
    assert.ok(plan.bytesPlanned <= 25);
    const id = plan.sends[0]!.id as number;
    served.push(id);
    assert.equal(plan.nextRotationCursor, id);
    states = plan.nextStates;
    cursor = plan.nextRotationCursor as number;
  }
  assert.deepEqual(served, [1, 2, 3, 4, 5, 6], 'all equal-age far actors must be served in six frames');
  for (const state of states) {
    assert.equal(state.pending.length, 1, `actor ${String(state.id)} should still carry its third field`);
    assert.equal(state.pending[0]!.firstDirtyAtMs, 0);
  }
});

test('Q2-overload fairness APIs reject empty sets, NaN, negative debt and bad configuration', () => {
  expectRejection(() => fairnessReport([], 10), 'empty-actors');
  expectRejection(() => fairnessReport([fairnessState(1)], 0), 'invalid-option');
  expectRejection(
    () => fairnessReport([fairnessState(1, { debtBytes: Number.NaN })], 10),
    'invalid-state',
  );
  expectRejection(
    () => fairnessReport([fairnessState(1, { consecutiveDeferredFrames: 3, maxConsecutiveDeferredFrames: 2 })], 10),
    'invalid-state',
  );
  expectRejection(
    () => fairnessReport([fairnessState(1), fairnessState(1)], 10),
    'duplicate-actor-id',
  );
  expectRejection(
    () => planRecoveryFairness({ nowMs: 0, budgetBytes: 100, actors: [] }),
    'empty-actors',
  );
  expectRejection(
    () => planRecoveryFairness({ nowMs: 0, budgetBytes: Number.NaN, actors: [fairnessState(1)] }),
    'invalid-state',
  );
  expectRejection(
    () => planRecoveryFairness({ nowMs: 0, budgetBytes: 100, actors: [fairnessState(1)], maxBurstRatio: 0 }),
    'invalid-option',
  );
  expectRejection(
    () => planRecoveryFairness({ nowMs: 0, budgetBytes: 100, actors: [fairnessState(1)], maxBurstRatio: 1.5 }),
    'invalid-option',
  );
  expectRejection(
    () => planRecoveryFairness({ nowMs: 0, budgetBytes: 100, actors: [fairnessState(1)], maxActorsPerWindow: 0 }),
    'invalid-option',
  );
});
