import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildScheduleReport,
  computeInterestSet,
  createBackpressureState,
  decideBackpressure,
  decideInterpolation,
  dedupeActorSnapshots,
  dedupeSnapshot,
  formatScheduleReport,
  isNetScheduleError,
  planSnapshotSends,
  composeDirtyFields,
  prunePendingFields,
  tiersToRecord,
  valuesEqual,
  type ActorId,
  type ActorSendState,
  type DedupeOptions,
  type FieldValues,
  type InterestActor,
  type InterestSet,
  type InterestTier,
  type PlanContext,
  type SendPlan,
} from '../../../src/client/engine/diagnostics/q2/net-schedule';

const BANDS = { nearMetres: 20, midMetres: 60, farMetres: 120 } as const;
const HYSTERESIS = 5;
const TICK_MS = 50;

function actor(id: number, distanceMetres: number, extra: Partial<InterestActor> = {}): InterestActor {
  return { id, position: { x: distanceMetres, y: 0, z: 0 }, ...extra };
}

function interest(actors: readonly InterestActor[], previousTiers?: Record<string, InterestTier>): InterestSet {
  return computeInterestSet(
    { id: 0, position: { x: 0, y: 0, z: 0 } },
    actors,
    previousTiers === undefined
      ? { bands: BANDS, hysteresisMetres: HYSTERESIS }
      : { bands: BANDS, hysteresisMetres: HYSTERESIS, previousTiers },
  );
}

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

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// 1. AOI / interest set
// ---------------------------------------------------------------------------------------------

test('Q2-net AOI distance hysteresis keeps a boundary actor in one tier instead of flapping', () => {
  let previous: Record<string, InterestTier> | undefined = tiersToRecord(interest([actor(7, 10)]));
  assert.equal(previous['7'], 'near');
  const observed: InterestTier[] = [];
  let heldCount = 0;
  // Oscillate across the near/mid edge (20 m) by less than the 5 m hysteresis.
  for (let step = 0; step < 40; step++) {
    const distance = 20 + (step % 2 === 0 ? 2 : -2);
    const set = interest([actor(7, distance)], previous);
    const entry = set.entries[0]!;
    observed.push(entry.tier);
    if (entry.heldByHysteresis) heldCount++;
    previous = tiersToRecord(set);
  }
  assert.deepEqual([...new Set(observed)], ['near']);
  assert.ok(heldCount > 0, 'hysteresis must actually hold the tier at least once');

  // Far beyond the margin the actor must demote, and stay demoted while it hovers there.
  const demoted = interest([actor(7, 100)], previous);
  assert.equal(demoted.entries[0]!.tier, 'far');
  assert.equal(demoted.entries[0]!.heldByHysteresis, false);

  // Promotion needs the actor to be inside the band by the hysteresis margin.
  const notYet = interest([actor(7, 17)], tiersToRecord(demoted));
  assert.equal(notYet.entries[0]!.tier, 'far');
  assert.equal(notYet.entries[0]!.heldByHysteresis, true);
  const promoted = interest([actor(7, 15)], tiersToRecord(demoted));
  assert.equal(promoted.entries[0]!.tier, 'near');
  assert.equal(promoted.entries[0]!.heldByHysteresis, false);
});

test('Q2-net AOI reports every culled actor with an explicit reason', () => {
  const set = interest([
    actor(0, 3),
    actor(1, 10),
    actor(2, 45),
    actor(3, 100),
    actor(4, 400),
    actor(5, 30, { visible: false }),
    actor(6, 500, { pinned: true }),
  ]);
  assert.equal(set.counts.near, 2); // id 1 + pinned id 6
  assert.equal(set.counts.mid, 1);
  assert.equal(set.counts.far, 1);
  assert.equal(set.counts.culled, 3);
  const reasons = new Map(set.culled.map((entry) => [entry.id, entry.reason]));
  assert.equal(reasons.get(0), 'self');
  assert.equal(reasons.get(4), 'beyond-far');
  assert.equal(reasons.get(5), 'not-visible');
  const pinned = set.entries.find((entry) => entry.id === 6)!;
  assert.equal(pinned.tier, 'near');
  assert.equal(pinned.pinned, true);
  assert.equal(pinned.priority, 1);
  // Priority must never interleave tiers.
  const tiers = set.entries.map((entry) => entry.tier);
  assert.deepEqual(tiers, ['near', 'near', 'mid', 'far']);
  for (let i = 1; i < set.entries.length; i++) {
    assert.ok(set.entries[i - 1]!.priority >= set.entries[i]!.priority);
  }
});

test('Q2-net AOI capacity overflow culls the lowest priority actors and says so', () => {
  const set = computeInterestSet(
    { id: 0, position: { x: 0, y: 0, z: 0 } },
    [actor(1, 5), actor(2, 15), actor(3, 40), actor(4, 100)],
    { bands: BANDS, hysteresisMetres: HYSTERESIS, maxActors: 2 },
  );
  assert.equal(set.entries.length, 2);
  assert.deepEqual(set.entries.map((entry) => entry.id), [1, 2]);
  assert.equal(set.capacityCulled, 2);
  const overflow = set.culled.filter((entry) => entry.reason === 'over-capacity').map((entry) => entry.id);
  assert.deepEqual(overflow.sort(), [3, 4]);
});

test('Q2-net AOI rejects malformed input instead of silently passing it', () => {
  expectRejection(() => interest([]), 'empty-actors');
  expectRejection(() => interest([actor(1, Number.NaN)]), 'invalid-actor');
  // Negative coordinates are legal positions; negative *options* and ids are not.
  assert.equal(interest([actor(1, -5)]).entries[0]!.distanceMetres, 5);
  expectRejection(() => interest([actor(1, 5), actor(1, 6)]), 'duplicate-actor-id');
  expectRejection(() => interest([actor(-1, 5)]), 'invalid-actor-id');
  expectRejection(() => interest([actor(1.5, 5)]), 'invalid-actor-id');
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: Number.POSITIVE_INFINITY } }, [actor(1, 5)], {
      bands: BANDS,
      hysteresisMetres: HYSTERESIS,
    }),
    'invalid-observer',
  );
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: 0 } }, [actor(1, 5)], {
      bands: { nearMetres: 60, midMetres: 20, farMetres: 120 },
      hysteresisMetres: HYSTERESIS,
    }),
    'invalid-option',
  );
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: 0 } }, [actor(1, 5)], {
      bands: BANDS,
      hysteresisMetres: -1,
    }),
    'invalid-option',
  );
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: 0 } }, [actor(1, 5)], {
      bands: BANDS,
      hysteresisMetres: 40,
    }),
    'invalid-option',
  );
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: 0 } }, [actor(1, 5)], {
      bands: BANDS,
      hysteresisMetres: HYSTERESIS,
      maxActors: 0,
    }),
    'invalid-option',
  );
  expectRejection(
    () => computeInterestSet({ id: 0, position: { x: 0, y: 0, z: 0 } }, [actor(1, 5)], {
      bands: BANDS,
      hysteresisMetres: HYSTERESIS,
      previousTiers: { '1': 'bogus' as InterestTier },
    }),
    'invalid-option',
  );
});

// ---------------------------------------------------------------------------------------------
// 2. Near-first send planning with merge and anti-starvation
// ---------------------------------------------------------------------------------------------

const FIELD_BYTES: Readonly<Record<string, number>> = {
  pose: 10,
  position: 10,
  worldFoot: 10,
};

function estimateBytes(field: string): number {
  return FIELD_BYTES[field] ?? 10;
}

function dirtyFor(id: number, fields: readonly string[], salt: number): FieldValues {
  const values: Record<string, unknown> = {};
  for (const field of fields) values[field] = `${id}:${field}:${salt}`;
  return values;
}

test('Q2-net planner keeps near fed, defers far under a tight budget, then serves far as overdue', () => {
  const set = interest([actor(1, 5), actor(2, 100)]);
  const context = (states: readonly ActorSendState[], salt: number, nowMs: number): PlanContext => ({
    states,
    dirty: new Map([
      [1, dirtyFor(1, ['pose', 'position', 'worldFoot'], salt)],
      [2, dirtyFor(2, ['pose', 'position', 'worldFoot'], salt)],
    ]),
    estimateBytes,
    options: { maxDeferMs: 100, farReserveRatio: 0.15, urgentShareRatio: 0.5 },
  });

  const frame1 = planSnapshotSends(set, { bytes: 40, nowMs: 0 }, context([], 1, 0));
  assert.ok(frame1.bytesPlanned <= 40);
  assert.ok(frame1.nearBytesPlanned > 0, 'near must be served in frame 1');
  const nearSend = frame1.sends.find((send) => send.id === 1)!;
  assert.equal(nearSend.fields.length, 3);
  assert.equal(nearSend.reason, 'near-priority');

  const frame2 = planSnapshotSends(set, { bytes: 40, nowMs: 50 }, context(frame1.nextStates, 2, 50));
  assert.ok(frame2.bytesPlanned <= 40);
  assert.ok(frame2.nearBytesPlanned > 0, 'near must not be starved in frame 2');
  assert.ok(frame2.deferred.some((entry) => entry.id === 2), 'far stays deferred while budget is tight');

  const frame3 = planSnapshotSends(set, { bytes: 40, nowMs: 100 }, context(frame2.nextStates, 3, 100));
  assert.ok(frame3.bytesPlanned <= 40);
  const farSend = frame3.sends.find((send) => send.id === 2);
  assert.ok(farSend !== undefined, 'overdue far actor must be scheduled');
  assert.equal(farSend.reason, 'urgent-overdue');
  assert.ok(frame3.urgentCount >= 1);
  assert.ok(frame3.nearBytesPlanned > 0, 'near must still be served while far is being rescued');
  assert.ok(frame3.nearBytesPlanned <= frame3.bytesBudget - frame3.farReserveBytes + frame3.bytesPlanned - frame3.nearBytesPlanned);
});

test('Q2-net planner merges unsent fields instead of resending a full actor snapshot', () => {
  const set = interest([actor(1, 5)]);
  const frame1 = planSnapshotSends(set, { bytes: 25, nowMs: 0 }, {
    states: [],
    dirty: new Map([[1, dirtyFor(1, ['pose', 'position', 'worldFoot'], 1)]]),
    estimateBytes,
  });
  assert.equal(frame1.sends[0]!.fields.length, 2, 'only two 10-byte fields fit a 25-byte budget');
  const carried = frame1.nextStates[0]!;
  assert.equal(carried.pending.length, 1);
  assert.equal(carried.pending[0]!.field, 'worldFoot');
  assert.equal(carried.pending[0]!.firstDirtyAtMs, 0, 'the unsent field keeps its original dirty time');

  // Next frame only one new field is dirty; the carried field must be merged in, not dropped.
  const frame2 = planSnapshotSends(set, { bytes: 25, nowMs: 50 }, {
    states: frame1.nextStates,
    dirty: new Map([[1, dirtyFor(1, ['pose'], 2)]]),
    estimateBytes,
  });
  const sentFields = frame2.sends[0]!.fields.map((field) => field.field).sort();
  assert.deepEqual(sentFields, ['pose', 'worldFoot']);
  const worldFoot = frame2.sends[0]!.fields.find((field) => field.field === 'worldFoot')!;
  assert.equal(worldFoot.value, '1:worldFoot:1', 'the merged field carries the last authoritative value');
  assert.equal(frame2.nextStates[0]!.pending.length, 0);
  assert.equal(frame2.nextStates[0]!.lastSentAtMs, 50);
});

test('Q2-net planner reports oversize fields, released actors and unplanned actors explicitly', () => {
  const set = interest([actor(1, 5), actor(2, 10)]);
  const plan = planSnapshotSends(set, { bytes: 30, nowMs: 0 }, {
    states: [{ id: 99, pending: [{ field: 'pose', value: 1, bytes: 10, firstDirtyAtMs: 0 }], lastSentAtMs: null }],
    dirty: new Map([
      [1, { pose: 'a', worldFoot: 'x'.repeat(400) }],
      [2, { pose: 'b' }],
    ]),
    estimateBytes: (field) => (field === 'worldFoot' ? 400 : 10),
  });
  assert.equal(plan.oversize.length, 1);
  assert.equal(plan.oversize[0]!.field, 'worldFoot');
  assert.equal(plan.oversize[0]!.budgetBytes, 30);
  assert.deepEqual(plan.released.map((entry) => entry.id), [99]);
  // Actors 1 and 2 are in the interest set but have no carried state, so they are reported.
  assert.deepEqual(plan.unplanned, [1, 2]);
  const oversizeDeferred = plan.deferred.find((entry) => entry.id === 1)!;
  assert.equal(oversizeDeferred.reason, 'oversize-field');
  // The oversize field must stay carried, never silently dropped.
  const state = plan.nextStates.find((entry) => entry.id === 1)!;
  assert.ok(state.pending.some((field) => field.field === 'worldFoot'));
});

test('Q2-net planner honours the actor cap and rejects malformed input', () => {
  const set = interest([actor(1, 5), actor(2, 10), actor(3, 15)]);
  const plan = planSnapshotSends(set, { bytes: 1000, nowMs: 0, maxActors: 1 }, {
    states: [],
    dirty: new Map([
      [1, { pose: 'a' }],
      [2, { pose: 'b' }],
      [3, { pose: 'c' }],
    ]),
    estimateBytes,
  });
  assert.equal(plan.sends.length, 1);
  assert.equal(plan.deferred.filter((entry) => entry.reason === 'actor-cap').length, 2);

  expectRejection(
    () => planSnapshotSends(set, { bytes: 0, nowMs: 0 }, { states: [], dirty: new Map(), estimateBytes }),
    'invalid-budget',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: Number.NaN }, { states: [], dirty: new Map(), estimateBytes }),
    'invalid-budget',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: -1 }, { states: [], dirty: new Map(), estimateBytes }),
    'invalid-budget',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map(),
      estimateBytes: undefined as unknown as (field: string, value: unknown) => number,
    }),
    'invalid-option',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map([[1, { pose: 'a' }]]),
      estimateBytes: () => Number.NaN,
    }),
    'invalid-estimate',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map([[1, { pose: 'a' }]]),
      estimateBytes: () => -1,
    }),
    'invalid-estimate',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map(),
      estimateBytes,
      options: { farReserveRatio: 0.9 },
    }),
    'invalid-option',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map(),
      estimateBytes,
      options: { maxDeferMs: 0 },
    }),
    'invalid-option',
  );
  expectRejection(
    () => planSnapshotSends(
      { ...set, entries: [] },
      { bytes: 10, nowMs: 0 },
      { states: [], dirty: new Map(), estimateBytes },
    ),
    'empty-interest',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [
        { id: 1, pending: [], lastSentAtMs: null },
        { id: 1, pending: [], lastSentAtMs: null },
      ],
      dirty: new Map(),
      estimateBytes,
    }),
    'duplicate-actor-id',
  );
  expectRejection(
    () => planSnapshotSends(set, { bytes: 10, nowMs: 0 }, {
      states: [],
      dirty: new Map([[1, { pose: 'a', position: 'b' }]]),
      estimateBytes,
      options: { maxPendingFieldsPerActor: 1 },
    }),
    'pending-overflow',
  );
});

// ---------------------------------------------------------------------------------------------
// 3. Snapshot de-duplication
// ---------------------------------------------------------------------------------------------

const DEDUPE_OPTIONS: DedupeOptions = {
  estimateBytes: (field) => (field === 'worldFoot' ? 24 : field === 'zodiac' ? 6 : 12),
};

function randomValue(random: () => number, depth = 0): unknown {
  const roll = random();
  if (roll < 0.35) return Math.floor(random() * 1000);
  if (roll < 0.5) return random() < 0.5;
  if (roll < 0.6) return `s${Math.floor(random() * 50)}`;
  if (roll < 0.7) return null;
  if (depth >= 3) return Math.floor(random() * 10);
  if (roll < 0.85) {
    const length = Math.floor(random() * 4);
    return Array.from({ length }, () => randomValue(random, depth + 1));
  }
  const keys = ['east', 'north', 'height', 'yaw'].filter(() => random() < 0.6);
  const object: Record<string, unknown> = {};
  for (const key of keys) object[key] = randomValue(random, depth + 1);
  return object;
}

test('Q2-net dedupe never suppresses a field that actually changed (randomized, 400 pairs)', () => {
  const random = mulberry32(0x5eed);
  const fields = ['pose', 'position', 'yaw', 'zodiac', 'worldFoot', 'seq'];
  let suppressedBytes = 0;
  let changedSeen = 0;
  for (let round = 0; round < 400; round++) {
    const previous: Record<string, unknown> = {};
    const next: Record<string, unknown> = {};
    for (const field of fields) {
      const value = randomValue(random);
      previous[field] = value;
      // Half of the fields are perturbed, so both branches are exercised.
      next[field] = random() < 0.5 ? randomValue(random) : value;
    }
    if (random() < 0.2) delete next[fields[Math.floor(random() * fields.length)]!];
    const result = dedupeSnapshot(previous, next, DEDUPE_OPTIONS);
    assert.equal(result.lossless, true);
    assert.deepEqual(result.suppressedChangedFields, []);
    const sentNames = new Set(result.send.map((entry) => entry.field));
    for (const field of Object.keys(next)) {
      const changed = !valuesEqual(previous[field], next[field]);
      if (changed) {
        changedSeen++;
        assert.ok(sentNames.has(field), `changed field ${field} was suppressed in round ${round}`);
      }
    }
    for (const suppressed of result.suppressed) {
      assert.equal(suppressed.changed, false);
      assert.equal(suppressed.reason, 'unchanged');
      assert.ok(valuesEqual(previous[suppressed.field], next[suppressed.field]));
    }
    suppressedBytes += result.bytesSuppressed;
  }
  assert.ok(changedSeen > 100, `expected many changed fields, saw ${changedSeen}`);
  assert.ok(suppressedBytes > 0);
});

test('Q2-net dedupe suppresses unchanged fields and reports the suppressed bytes', () => {
  const previous = { pose: 3, position: [1, 2, 3], zodiac: 'tiger', worldFoot: { east: 1, north: 2, height: 3, yaw: 0.5 } };
  const next = { ...previous, position: [1, 2, 4] };
  const result = dedupeSnapshot(previous, next, DEDUPE_OPTIONS);
  assert.deepEqual(result.send.map((entry) => entry.field), ['position']);
  assert.equal(result.send[0]!.reason, 'changed');
  assert.deepEqual(result.suppressed.map((entry) => entry.field).sort(), ['pose', 'worldFoot', 'zodiac']);
  assert.ok(result.bytesSuppressed > 0, 'suppressed bytes must be counted');
  assert.equal(result.bytesSuppressed, 12 + 6 + 24);
  assert.equal(result.bytesSent, 12);
  assert.deepEqual(result.changedFields, ['position']);
  assert.equal(result.lossless, true);
});

test('Q2-net dedupe emits new fields, removals and always-send fields', () => {
  const previous = { pose: 1, zodiac: 'ox', seq: 7 };
  const next = { pose: 1, seq: 8, worldFoot: { east: 1 } };
  const result = dedupeSnapshot(previous, next, {
    ...DEDUPE_OPTIONS,
    alwaysSend: ['seq'],
  });
  const reasons = new Map(result.send.map((entry) => [entry.field, entry.reason]));
  assert.equal(reasons.get('worldFoot'), 'new-field');
  assert.equal(reasons.get('seq'), 'always-send');
  assert.deepEqual(result.removals.map((entry) => entry.field), ['zodiac']);
  assert.deepEqual(result.suppressed.map((entry) => entry.field), ['pose']);
  assert.ok(result.bytesSent > 0);
});

test('Q2-net dedupe heartbeat resends an unchanged field after the resend window', () => {
  const previous = { pose: 1 };
  const next = { pose: 1 };
  const quiet = dedupeSnapshot(previous, next, {
    ...DEDUPE_OPTIONS,
    resendAfterMs: 1000,
    previousSentAtMs: { pose: 900 },
    nowMs: 1500,
  });
  assert.deepEqual(quiet.suppressed.map((entry) => entry.field), ['pose']);
  const due = dedupeSnapshot(previous, next, {
    ...DEDUPE_OPTIONS,
    resendAfterMs: 1000,
    previousSentAtMs: { pose: 100 },
    nowMs: 1500,
  });
  assert.deepEqual(due.send.map((entry) => entry.reason), ['heartbeat']);
  assert.equal(due.bytesSuppressed, 0);
});

test('Q2-net dedupe tolerance suppression is opt-in and always reported', () => {
  const previous = { yaw: 1.0 };
  const next = { yaw: 1.01 };
  const strict = dedupeSnapshot(previous, next, { ...DEDUPE_OPTIONS, numericTolerance: { yaw: 0.05 } });
  assert.deepEqual(strict.send.map((entry) => entry.reason), ['tolerance-suppression-disabled']);
  assert.equal(strict.bytesSuppressed, 0);
  assert.equal(strict.lossless, true);

  const tolerant = dedupeSnapshot(previous, next, {
    ...DEDUPE_OPTIONS,
    numericTolerance: { yaw: 0.05 },
    allowToleranceSuppression: true,
  });
  assert.deepEqual(tolerant.send, []);
  assert.deepEqual(tolerant.suppressedChangedFields, ['yaw']);
  assert.equal(tolerant.suppressed[0]!.reason, 'within-tolerance');
  assert.equal(tolerant.suppressed[0]!.changed, true);
  assert.equal(tolerant.lossless, true);

  const beyond = dedupeSnapshot(previous, { yaw: 1.5 }, {
    ...DEDUPE_OPTIONS,
    numericTolerance: { yaw: 0.05 },
    allowToleranceSuppression: true,
  });
  assert.deepEqual(beyond.send.map((entry) => entry.field), ['yaw']);
  assert.deepEqual(beyond.suppressedChangedFields, []);
});

test('Q2-net dedupe aggregates per actor and keeps removals for departed actors', () => {
  const batch = dedupeActorSnapshots(
    { 1: { pose: 1, zodiac: 'ox' }, 2: { pose: 2 } },
    { 1: { pose: 1, zodiac: 'ox' }, 3: { pose: 9 } },
    DEDUPE_OPTIONS,
  );
  assert.deepEqual(batch.actors.map((actor) => actor.id), [1, 2, 3]);
  assert.equal(batch.lossless, true);
  assert.ok(batch.bytesSuppressed > 0);
  assert.equal(batch.removals, 1);
  assert.ok(batch.suppressionRatio > 0 && batch.suppressionRatio < 1);
});

test('Q2-net dedupe rejects malformed input', () => {
  expectRejection(() => dedupeSnapshot({}, {}, DEDUPE_OPTIONS), 'empty-snapshot');
  expectRejection(
    () => dedupeSnapshot(null as unknown as FieldValues, { pose: 1 }, DEDUPE_OPTIONS),
    'invalid-snapshot',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, [1, 2] as unknown as FieldValues, DEDUPE_OPTIONS),
    'invalid-snapshot',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, { pose: 2 }, { estimateBytes: () => Number.NaN }),
    'invalid-estimate',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, { pose: 2 }, { estimateBytes: () => -3 }),
    'invalid-estimate',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, { pose: 2 }, { estimateBytes: undefined as unknown as DedupeOptions['estimateBytes'] }),
    'invalid-option',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, { pose: 2 }, { ...DEDUPE_OPTIONS, numericTolerance: { yaw: -1 } }),
    'invalid-option',
  );
  expectRejection(
    () => dedupeSnapshot({ pose: 1 }, { pose: 2 }, { ...DEDUPE_OPTIONS, resendAfterMs: 100 }),
    'invalid-option',
  );
  expectRejection(() => dedupeActorSnapshots({}, {}, DEDUPE_OPTIONS), 'empty-snapshot');
});

// ---------------------------------------------------------------------------------------------
// 4. Back-pressure
// ---------------------------------------------------------------------------------------------

const LIMITS = {
  softBytes: 8000,
  hardBytes: 16000,
  softAgeMs: 400,
  hardAgeMs: 1000,
  maxFrames: 64,
  nearReserveBytes: 1024,
  tickMs: TICK_MS,
} as const;

test('Q2-net backpressure keeps the queue bounded and never blocks near traffic', () => {
  let state = createBackpressureState(LIMITS, 1000, 0);
  let queuedBytes = 0;
  let queuedFrames = 0;
  let peakQueuedBytes = 0;
  let nearPushedTicks = 0;
  let shedTicks = 0;
  const drainPerTick = 2000; // deliberately slower than the 4000-byte bulk demand
  for (let tick = 0; tick < 400; tick++) {
    const nowMs = tick * TICK_MS;
    const result = decideBackpressure(state, [{
      channel: 'ws',
      queuedBytes,
      queuedFrames,
      oldestQueuedMs: queuedFrames === 0 ? 0 : Math.min(2000, queuedFrames * TICK_MS),
      bytesPerSecond: drainPerTick * 20,
    }]);
    const decision = result.decisions[0]!;
    if (decision.action === 'shed') {
      shedTicks++;
      queuedBytes = Math.max(0, queuedBytes - decision.dropBytes);
      queuedFrames = Math.max(0, queuedFrames - decision.dropFrames);
    }
    const bulkPush = Math.min(decision.bulkAllowanceBytes, 4000);
    const nearPush = Math.min(decision.nearAllowanceBytes, 512);
    if (nearPush > 0) nearPushedTicks++;
    queuedBytes += bulkPush + nearPush;
    queuedFrames += (bulkPush > 0 ? 1 : 0) + (nearPush > 0 ? 1 : 0);
    queuedBytes = Math.max(0, queuedBytes - drainPerTick);
    peakQueuedBytes = Math.max(peakQueuedBytes, queuedBytes);
    assert.ok(
      queuedBytes <= result.maxQueueBytes,
      `queue ${queuedBytes} exceeded ceiling ${result.maxQueueBytes} at tick ${tick}`,
    );
    assert.ok(decision.nearAllowanceBytes >= LIMITS.nearReserveBytes);
    state = { ...result.nextState, nowMs: nowMs + TICK_MS };
  }
  assert.equal(nearPushedTicks, 400, 'near traffic must be pushable on every tick');
  assert.ok(shedTicks > 0, 'a slow channel must reach the shed level');
  assert.ok(peakQueuedBytes <= LIMITS.hardBytes + LIMITS.nearReserveBytes);
});

test('Q2-net backpressure escalates immediately and relaxes only after the recovery window', () => {
  const base = createBackpressureState(LIMITS, 1000, 0);
  const healthy = { channel: 'ws', queuedBytes: 100, queuedFrames: 1, oldestQueuedMs: 10, bytesPerSecond: 5000 };
  const soft = { channel: 'ws', queuedBytes: 9000, queuedFrames: 4, oldestQueuedMs: 100, bytesPerSecond: 5000 };
  const hard = { channel: 'ws', queuedBytes: 20000, queuedFrames: 4, oldestQueuedMs: 100, bytesPerSecond: 5000 };

  const first = decideBackpressure(base, [healthy]);
  assert.equal(first.decisions[0]!.action, 'send');
  assert.equal(first.decisions[0]!.level, 0);

  const escalated = decideBackpressure(first.nextState, [hard]);
  assert.equal(escalated.decisions[0]!.action, 'shed');
  assert.equal(escalated.decisions[0]!.escalated, true);
  assert.ok(escalated.decisions[0]!.dropBytes > 0);
  assert.equal(escalated.decisions[0]!.nearAllowanceBytes, LIMITS.nearReserveBytes);
  assert.equal(escalated.decisions[0]!.bulkAllowanceBytes, 0);

  const stillShedding = decideBackpressure({ ...escalated.nextState, nowMs: 500 }, [healthy]);
  assert.equal(stillShedding.decisions[0]!.action, 'shed', 'must not relax before recoverMs');
  assert.equal(stillShedding.decisions[0]!.deescalated, false);

  const relaxed = decideBackpressure({ ...stillShedding.nextState, nowMs: 1500 }, [healthy]);
  assert.equal(relaxed.decisions[0]!.action, 'send');
  assert.equal(relaxed.decisions[0]!.deescalated, true);

  const coalescing = decideBackpressure(base, [soft]);
  assert.equal(coalescing.decisions[0]!.action, 'coalesce');
  assert.equal(coalescing.decisions[0]!.level, 1);
});

test('Q2-net backpressure routes near traffic to the healthiest channel that may carry it', () => {
  const result = decideBackpressure(createBackpressureState(LIMITS, 1000, 0), [
    { channel: 'ws', queuedBytes: 20000, queuedFrames: 8, oldestQueuedMs: 1200, bytesPerSecond: 1000, rttMs: 40 },
    { channel: 'poll', queuedBytes: 200, queuedFrames: 1, oldestQueuedMs: 20, bytesPerSecond: 4000, rttMs: 560 },
    { channel: 'sidecar', queuedBytes: 100, queuedFrames: 1, oldestQueuedMs: 10, bytesPerSecond: 10, canCarryNear: false },
  ]);
  assert.equal(result.nearChannel, 'poll');
  assert.deepEqual(result.congestedChannels, ['ws']);
  assert.equal(result.maxQueueBytes, LIMITS.hardBytes + LIMITS.nearReserveBytes);

  const noNear = decideBackpressure(createBackpressureState(LIMITS, 1000, 0), [
    { channel: 'sidecar', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0, canCarryNear: false },
  ]);
  assert.equal(noNear.nearChannel, null);
});

test('Q2-net backpressure rejects malformed input', () => {
  const base = createBackpressureState(LIMITS, 1000, 0);
  expectRejection(() => decideBackpressure(base, []), 'empty-channels');
  expectRejection(
    () => decideBackpressure(base, [{ channel: 'ws', queuedBytes: Number.NaN, queuedFrames: 1, oldestQueuedMs: 0, bytesPerSecond: 0 }]),
    'invalid-queue-stats',
  );
  expectRejection(
    () => decideBackpressure(base, [{ channel: 'ws', queuedBytes: -1, queuedFrames: 1, oldestQueuedMs: 0, bytesPerSecond: 0 }]),
    'invalid-queue-stats',
  );
  expectRejection(
    () => decideBackpressure(base, [{ channel: 'ws', queuedBytes: 0, queuedFrames: 1.5, oldestQueuedMs: 0, bytesPerSecond: 0 }]),
    'invalid-queue-stats',
  );
  expectRejection(
    () => decideBackpressure(base, [{ channel: '', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0 }]),
    'invalid-queue-stats',
  );
  expectRejection(
    () => decideBackpressure(base, [
      { channel: 'ws', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0 },
      { channel: 'ws', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0 },
    ]),
    'invalid-queue-stats',
  );
  expectRejection(
    () => decideBackpressure({ ...base, nowMs: Number.NaN }, [{ channel: 'ws', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0 }]),
    'invalid-state',
  );
  expectRejection(
    () => createBackpressureState({ ...LIMITS, hardBytes: 1000 }, 1000, 0),
    'invalid-option',
  );
  expectRejection(
    () => createBackpressureState({ ...LIMITS, nearReserveBytes: 99999 }, 1000, 0),
    'invalid-option',
  );
  expectRejection(
    () => createBackpressureState({ ...LIMITS, maxFrames: 0 }, 1000, 0),
    'invalid-option',
  );
  expectRejection(
    () => decideBackpressure({ ...base, channels: { ws: { level: 5 as 0, healthySinceMs: null, lastAction: null } } }, [
      { channel: 'ws', queuedBytes: 0, queuedFrames: 0, oldestQueuedMs: 0, bytesPerSecond: 0 },
    ]),
    'invalid-state',
  );
});

// ---------------------------------------------------------------------------------------------
// 5. Adaptive interpolation
// ---------------------------------------------------------------------------------------------

function samples(count: number, jitterMs: number, lateEvery = 0): { intervalMs: number; jitterMs: number; late?: boolean }[] {
  return Array.from({ length: count }, (_, index) => ({
    intervalMs: TICK_MS,
    jitterMs,
    ...(lateEvery > 0 && index % lateEvery === 0 ? { late: true } : {}),
  }));
}

test('Q2-net interpolation buffer stays inside its bounds and reacts to jitter', () => {
  // target = 50 + 2 * 10 = 70 ms, so one decision may only shrink by maxShrinkStepMs (20 ms).
  const calm = decideInterpolation(samples(32, 10), { currentBufferMs: 120, tickMs: TICK_MS });
  assert.equal(calm.reason, 'jitter-p95-fall');
  assert.equal(calm.bufferMs, 100);
  assert.ok(calm.bufferMs >= 60);

  // target = 50 + 2 * 200 = 450 ms, far above maxBufferMs.
  const stormy = decideInterpolation(samples(32, 200), { currentBufferMs: 120, tickMs: TICK_MS });
  assert.equal(stormy.reason, 'clamped-max');
  assert.equal(stormy.bufferMs, 180, 'one decision may only grow by maxGrowStepMs');
  assert.equal(stormy.clamped, 'max');

  let bufferMs = stormy.bufferMs;
  for (let round = 0; round < 10; round++) {
    const decision = decideInterpolation(samples(32, 200), { currentBufferMs: bufferMs, tickMs: TICK_MS });
    assert.ok(decision.bufferMs <= 300, 'buffer must never exceed maxBufferMs');
    bufferMs = decision.bufferMs;
  }
  assert.equal(bufferMs, 300);

  for (let round = 0; round < 40; round++) {
    const decision = decideInterpolation(samples(32, 0), { currentBufferMs: bufferMs, tickMs: TICK_MS });
    assert.ok(decision.bufferMs >= 60, 'buffer must never drop below minBufferMs');
    bufferMs = decision.bufferMs;
  }
  assert.equal(bufferMs, 60);
});

test('Q2-net interpolation hysteresis ignores small target changes and keeps few-sample windows', () => {
  // target = 50 + 2 * 20 = 90; current 95 is inside the 15 ms hysteresis band.
  const steady = decideInterpolation(samples(32, 20), { currentBufferMs: 95, tickMs: TICK_MS });
  assert.equal(steady.reason, 'within-hysteresis');
  assert.equal(steady.changed, false);
  assert.equal(steady.bufferMs, 95);

  const few = decideInterpolation(samples(2, 90), { currentBufferMs: 120, tickMs: TICK_MS });
  assert.equal(few.reason, 'insufficient-samples');
  assert.equal(few.changed, false);
  assert.equal(few.bufferMs, 120);

  const late = decideInterpolation(samples(16, 10, 4), { currentBufferMs: 60, tickMs: TICK_MS });
  assert.equal(late.reason, 'late-packets');
  assert.ok(late.bufferMs > 60);
  assert.equal(late.stats.lateCount, 4);
  assert.equal(late.stats.jitterP95Ms, 10);
});

test('Q2-net interpolation rejects malformed input', () => {
  expectRejection(() => decideInterpolation([], { currentBufferMs: 120, tickMs: TICK_MS }), 'empty-samples');
  expectRejection(
    () => decideInterpolation([{ intervalMs: Number.NaN, jitterMs: 0 }], { currentBufferMs: 120, tickMs: TICK_MS }),
    'invalid-sample',
  );
  expectRejection(
    () => decideInterpolation([{ intervalMs: 0, jitterMs: 0 }], { currentBufferMs: 120, tickMs: TICK_MS }),
    'invalid-sample',
  );
  expectRejection(
    () => decideInterpolation([{ intervalMs: 50, jitterMs: -1 }], { currentBufferMs: 120, tickMs: TICK_MS }),
    'invalid-sample',
  );
  expectRejection(
    () => decideInterpolation(samples(8, 5), { currentBufferMs: 0, tickMs: TICK_MS }),
    'invalid-option',
  );
  expectRejection(
    () => decideInterpolation(samples(8, 5), { currentBufferMs: 120, tickMs: TICK_MS, minBufferMs: 300, maxBufferMs: 100 }),
    'invalid-option',
  );
  expectRejection(
    () => decideInterpolation(samples(8, 5), { currentBufferMs: 120, tickMs: TICK_MS, minSamples: 0 }),
    'invalid-option',
  );
  expectRejection(
    () => decideInterpolation(samples(8, 5), { currentBufferMs: 120, tickMs: Number.POSITIVE_INFINITY }),
    'invalid-option',
  );
});

// ---------------------------------------------------------------------------------------------
// 6. Observability
// ---------------------------------------------------------------------------------------------

test('Q2-net schedule report aggregates every decision into loggable lines', () => {
  const set = interest([actor(1, 5), actor(2, 45), actor(3, 100), actor(4, 400)]);
  const plan = planSnapshotSends(set, { bytes: 40, nowMs: 0 }, {
    states: [],
    dirty: new Map([
      [1, { pose: 'a' }],
      [2, { pose: 'b' }],
      [3, { pose: 'c' }],
    ]),
    estimateBytes,
  });
  const dedupe = dedupeActorSnapshots({ 1: { pose: 'a', zodiac: 'ox' } }, { 1: { pose: 'a', zodiac: 'ox' } }, DEDUPE_OPTIONS);
  const backpressure = decideBackpressure(createBackpressureState(LIMITS, 1000, 0), [
    { channel: 'ws', queuedBytes: 9000, queuedFrames: 3, oldestQueuedMs: 100, bytesPerSecond: 5000 },
    { channel: 'poll', queuedBytes: 100, queuedFrames: 1, oldestQueuedMs: 10, bytesPerSecond: 2000 },
  ]);
  const interpolation = decideInterpolation(samples(16, 20), { currentBufferMs: 120, tickMs: TICK_MS });

  const report = buildScheduleReport({ interest: set, plan, dedupe, backpressure, interpolation });
  assert.equal(report.interest.totalActors, 4);
  assert.equal(report.interest.culled, 1);
  assert.equal(report.interest.culledByReason['beyond-far'], 1);
  assert.equal(report.plan.bytesPlanned, plan.bytesPlanned);
  assert.equal(report.dedupe?.lossless, true);
  assert.equal(report.backpressure?.nearChannel, 'poll');
  assert.equal(report.interpolation?.bufferMs, interpolation.bufferMs);

  const text = formatScheduleReport(report);
  const lines = text.split('\n');
  assert.equal(lines.length, 5);
  assert.match(lines[0]!, /^\[net-schedule\] aoi actors=4 near=1 mid=1 far=1 culled=1 \(beyond-far=1\)/);
  assert.match(lines[1]!, /^\[net-schedule\] plan sends=\d+ deferred=\d+ bytes=\d+\/40/);
  assert.match(lines[2]!, /^\[net-schedule\] dedupe sent=\d+ suppressed=\d+ .*lossless=true/);
  assert.match(lines[3]!, /^\[net-schedule\] backpressure near=poll congested=\[ws\]/);
  assert.match(lines[4]!, /^\[net-schedule\] interpolation buffer=\d+ms/);

  expectRejection(() => buildScheduleReport({ interest: set } as unknown as Parameters<typeof buildScheduleReport>[0]), 'invalid-state');
});

// ---------------------------------------------------------------------------------------------
// 7. Synthetic load (NOT a real 64-client measurement)
// ---------------------------------------------------------------------------------------------

interface Truth {
  id: number;
  fields: Record<string, unknown>;
  baseDistance: number;
  angle: number;
  moving: boolean;
}

const SYNTHETIC_FIELDS = ['pose', 'position', 'yaw', 'seq', 'zodiac', 'worldFoot'] as const;
const SYNTHETIC_FIELD_BYTES: Readonly<Record<string, number>> = {
  pose: 1,
  position: 6,
  yaw: 2,
  seq: 2,
  zodiac: 4,
  worldFoot: 16,
};
const ACTOR_HEADER_BYTES = 4;
const SYNTHETIC_BANDS = { nearMetres: 30, midMetres: 80, farMetres: 160 } as const;
const SYNTHETIC_HYSTERESIS = 6;
const SYNTHETIC_ACTOR_COUNT = 64;
const SYNTHETIC_FRAMES = 600;

function syntheticActors(random: () => number): Truth[] {
  return Array.from({ length: SYNTHETIC_ACTOR_COUNT }, (_, index) => {
    const baseDistance = 10 + (index / SYNTHETIC_ACTOR_COUNT) * 190;
    return {
      id: index + 1,
      baseDistance,
      angle: random() * Math.PI * 2,
      moving: random() < 0.6,
      fields: {
        pose: 0,
        position: [0, 0, 0],
        yaw: 0,
        seq: 0,
        zodiac: `z${index % 12}`,
        worldFoot: { east: 0, north: 0, height: 0, yaw: 0 },
      },
    };
  });
}

function advanceTruth(truth: Truth, frame: number, random: () => number): void {
  const fields = truth.fields;
  fields['seq'] = frame;
  if (truth.moving) {
    truth.angle += (random() - 0.5) * 0.2;
    const distance = truth.baseDistance + Math.sin(truth.angle) * 12;
    fields['position'] = [
      Math.round(Math.cos(truth.angle) * distance * 100) / 100,
      Math.round(Math.sin(truth.angle) * distance * 100) / 100,
      Math.round((random() - 0.5) * 200) / 100,
    ];
    fields['yaw'] = Math.round(truth.angle * 1000) / 1000;
  }
  if (random() < 0.01) fields['pose'] = Math.floor(random() * 9);
  if (random() < 0.002) fields['zodiac'] = `z${Math.floor(random() * 12)}`;
  if (random() < 0.005) {
    fields['worldFoot'] = {
      east: Math.round(random() * 1000) / 100,
      north: Math.round(random() * 1000) / 100,
      height: Math.round(random() * 1000) / 100,
      yaw: Math.round(random() * 1000) / 100,
    };
  }
}

function truthPosition(truth: Truth): { x: number; y: number; z: number } {
  const position = truth.fields['position'] as number[];
  return { x: position[0]!, y: position[1]!, z: position[2]! };
}

interface SyntheticMetrics {
  readonly budgetBytes: number;
  readonly allFullBytes: number;
  readonly aoiFullBytes: number;
  readonly optimizedBytes: number;
  readonly nearBytes: number;
  readonly midBytes: number;
  readonly farBytes: number;
  readonly suppressedBytes: number;
  readonly sentFields: number;
  readonly suppressedFields: number;
  readonly deferredBytes: number;
  readonly urgentFrames: number;
  readonly maxNonNearDeferFrames: number;
  readonly reentries: number;
  readonly peakBudgetUse: number;
}

/**
 * Runs the synthetic load end to end and asserts that the simulated client ends up holding exactly
 * the authoritative state for every actor still inside the interest set.
 */
function runSyntheticLoad(budgetBytes: number): SyntheticMetrics {
  const random = mulberry32(20261125);
  const actors = syntheticActors(random);
  const estimate = (field: string): number => SYNTHETIC_FIELD_BYTES[field] ?? 8;
  const dedupeOptions: DedupeOptions = { estimateBytes: estimate };

  const clientState = new Map<ActorId, Record<string, unknown>>();
  for (const truth of actors) clientState.set(truth.id, {});

  let states: readonly ActorSendState[] = [];
  let previousTiers: Record<string, InterestTier> | undefined;
  let optimizedBytes = 0;
  let aoiFullBytes = 0;
  let allFullBytes = 0;
  let nearBytes = 0;
  let midBytes = 0;
  let farBytes = 0;
  let suppressedBytes = 0;
  let sentFields = 0;
  let suppressedFields = 0;
  let deferredBytes = 0;
  let urgentFrames = 0;
  let maxNonNearDeferFrames = 0;
  let reentries = 0;
  let peakBudgetUse = 0;
  let worst: Record<string, unknown> = {};
  const deferRun = new Map<ActorId, number>();

  for (let frame = 0; frame < SYNTHETIC_FRAMES; frame++) {
    const nowMs = frame * TICK_MS;
    for (const truth of actors) advanceTruth(truth, frame, random);

    const interestSet = computeInterestSet(
      { id: 0, position: { x: 0, y: 0, z: 0 } },
      actors.map((truth) => ({ id: truth.id, position: truthPosition(truth) })),
      previousTiers === undefined
        ? { bands: SYNTHETIC_BANDS, hysteresisMetres: SYNTHETIC_HYSTERESIS }
        : { bands: SYNTHETIC_BANDS, hysteresisMetres: SYNTHETIC_HYSTERESIS, previousTiers },
    );
    const tiersBefore = previousTiers;
    previousTiers = tiersToRecord(interestSet);
    for (const entry of interestSet.entries) {
      if (tiersBefore?.[String(entry.id)] === 'culled') reentries++;
    }

    const perActorFull = SYNTHETIC_FIELDS.reduce((sum, field) => sum + SYNTHETIC_FIELD_BYTES[field]!, 0)
      + ACTOR_HEADER_BYTES;
    allFullBytes += perActorFull * actors.length;
    aoiFullBytes += perActorFull * interestSet.entries.length;

    const dirty = new Map<ActorId, FieldValues>();
    const obsolete = new Map<ActorId, readonly string[]>();
    for (const entry of interestSet.entries) {
      const truth = actors[actorIndex(entry.id)]!;
      const result = dedupeSnapshot(clientState.get(entry.id)!, truth.fields, dedupeOptions);
      suppressedBytes += result.bytesSuppressed;
      sentFields += result.send.length;
      suppressedFields += result.suppressed.length;
      const carried = states.find((state) => state.id === entry.id)?.pending ?? [];
      const composed = composeDirtyFields(truth.fields, result, carried);
      if (Object.keys(composed.dirty).length > 0) dirty.set(entry.id, composed.dirty);
      // Both must be pruned: the planner merges the previous pending set back in, so a
      // synced field left in the carry would be re-sent with its stale value.
      const drop = [...composed.obsolete, ...composed.synced];
      if (drop.length > 0) obsolete.set(entry.id, drop);
    }

    const plan: SendPlan = planSnapshotSends(interestSet, { bytes: budgetBytes, nowMs }, {
      states: prunePendingFields(states, obsolete),
      dirty,
      estimateBytes: estimate,
      options: { maxDeferMs: 500, farReserveRatio: 0.2, urgentShareRatio: 0.4 },
    });
    assert.ok(plan.bytesPlanned <= budgetBytes, `frame ${frame} planned ${plan.bytesPlanned} > ${budgetBytes}`);
    if (plan.urgentCount > 0) urgentFrames++;
    deferredBytes += plan.bytesDeferred;
    optimizedBytes += plan.bytesPlanned + plan.sends.length * ACTOR_HEADER_BYTES;
    nearBytes += plan.nearBytesPlanned;
    midBytes += plan.midBytesPlanned;
    farBytes += plan.farBytesPlanned;
    peakBudgetUse = Math.max(peakBudgetUse, plan.budgetUseRatio);

    for (const send of plan.sends) {
      const truth = actors[actorIndex(send.id)]!;
      const client = clientState.get(send.id)!;
      for (const field of send.fields) client[field.field] = field.value;
      assert.equal(
        fieldIsCurrent(truth, send),
        true,
        `frame ${frame} actor ${String(send.id)} sent stale field(s): `
        + send.fields.filter((field) => !valuesEqual(truth.fields[field.field], field.value))
          .map((field) => `${field.field} sent=${JSON.stringify(field.value)} truth=${JSON.stringify(truth.fields[field.field])}`)
          .join(' | '),
      );
    }
    // Invariant: a carried field must never already be present on the client with the same value,
    // and a field that is still carried must not be older than the authoritative snapshot.
    for (const state of plan.nextStates) {
      const truth = actors[actorIndex(state.id)]!;
      const client = clientState.get(state.id)!;
      for (const pending of state.pending) {
        assert.equal(
          Object.prototype.hasOwnProperty.call(client, pending.field)
            && valuesEqual(client[pending.field], pending.value),
          false,
          `frame ${frame} actor ${String(state.id)} carries ${pending.field} that the client already has`,
        );
        assert.equal(
          valuesEqual(truth.fields[pending.field], pending.value),
          true,
          `frame ${frame} actor ${String(state.id)} carries stale ${pending.field}`,
        );
      }
    }
    for (const entry of interestSet.entries) {
      const pending = plan.nextStates.find((state) => state.id === entry.id)?.pending.length ?? 0;
      if (pending === 0) {
        deferRun.set(entry.id, 0);
        continue;
      }
      const run = (deferRun.get(entry.id) ?? 0) + 1;
      deferRun.set(entry.id, run);
      if (entry.tier !== 'near') {
        if (run > maxNonNearDeferFrames) {
          maxNonNearDeferFrames = run;
          worst = {
            frame,
            id: String(entry.id),
            tier: entry.tier,
            pending: JSON.stringify(plan.nextStates.find((state) => state.id === entry.id)?.pending.map((p) => `${p.field}:${p.bytes}B@${p.firstDirtyAtMs}`)),
            deferredReason: plan.deferred.find((d) => d.id === entry.id)?.reason ?? 'none',
            bytesPlanned: plan.bytesPlanned,
            urgentCount: plan.urgentCount,
          };
        }
      }
    }
    states = plan.nextStates;
  }

  // Drain whatever is still pending, then prove the client holds the authoritative state.
  let finalInterest: InterestSet | null = null;
  for (let drain = 0; drain < 20; drain++) {
    const nowMs = (SYNTHETIC_FRAMES + drain) * TICK_MS;
    const interestSet = computeInterestSet(
      { id: 0, position: { x: 0, y: 0, z: 0 } },
      actors.map((truth) => ({ id: truth.id, position: truthPosition(truth) })),
      { bands: SYNTHETIC_BANDS, hysteresisMetres: SYNTHETIC_HYSTERESIS, previousTiers },
    );
    finalInterest = interestSet;
    const dirty = new Map<ActorId, FieldValues>();
    const obsolete = new Map<ActorId, readonly string[]>();
    for (const entry of interestSet.entries) {
      const truth = actors[actorIndex(entry.id)]!;
      const result = dedupeSnapshot(clientState.get(entry.id)!, truth.fields, dedupeOptions);
      const carried = states.find((state) => state.id === entry.id)?.pending ?? [];
      const composed = composeDirtyFields(truth.fields, result, carried);
      if (Object.keys(composed.dirty).length > 0) dirty.set(entry.id, composed.dirty);
      // Both must be pruned: the planner merges the previous pending set back in, so a
      // synced field left in the carry would be re-sent with its stale value.
      const drop = [...composed.obsolete, ...composed.synced];
      if (drop.length > 0) obsolete.set(entry.id, drop);
    }
    const plan = planSnapshotSends(interestSet, { bytes: 1_000_000, nowMs }, {
      states: prunePendingFields(states, obsolete),
      dirty,
      estimateBytes: estimate,
    });
    for (const send of plan.sends) {
      const client = clientState.get(send.id)!;
      for (const field of send.fields) client[field.field] = field.value;
    }
    states = plan.nextStates;
    if (states.every((state) => state.pending.length === 0)) break;
  }

  // Culled actors are deliberately not replicated, so convergence is asserted for the final
  // interest set only. An actor that left and came back must have been refreshed in full, which is
  // what the dedupe `new-field` path does against an empty client record.
  assert.ok(finalInterest !== null);
  assert.equal(finalInterest.entries.length > 0, true);
  for (const entry of finalInterest.entries) {
    const truth = actors[actorIndex(entry.id)]!;
    const client = clientState.get(entry.id)!;
    for (const field of SYNTHETIC_FIELDS) {
      assert.ok(
        valuesEqual(client[field], truth.fields[field]),
        `actor ${entry.id} field ${field} diverged: client=${JSON.stringify(client[field])} truth=${JSON.stringify(truth.fields[field])}`,
      );
    }
  }

  if (process.env.Q2_DEBUG_WORST === '1') console.error('WORST', JSON.stringify(worst));
  return {
    budgetBytes,
    allFullBytes,
    aoiFullBytes,
    optimizedBytes,
    nearBytes,
    midBytes,
    farBytes,
    suppressedBytes,
    sentFields,
    suppressedFields,
    deferredBytes,
    urgentFrames,
    maxNonNearDeferFrames,
    reentries,
    peakBudgetUse,
  };
}

test('Q2-net synthetic 64-actor load: planner + dedupe lose no authoritative state and cut bytes', (t) => {
  const perSecond = (bytes: number): number => Math.round(bytes / (SYNTHETIC_FRAMES * TICK_MS / 1000));
  t.diagnostic(
    `SYNTHETIC load (not 64 real clients, no network, no server, no real RTT): `
    + `${SYNTHETIC_ACTOR_COUNT} actors, ${SYNTHETIC_FRAMES} frames @ ${TICK_MS} ms`,
  );
  // 700 B/frame carries this synthetic load; 200 B is a deliberate overload case.
  const SUFFICIENT_BUDGETS = new Set([700]);
  for (const budgetBytes of [700, 200]) {
    const metrics = runSyntheticLoad(budgetBytes);
    t.diagnostic(`  --- frame budget ${metrics.budgetBytes} B ---`);
    t.diagnostic(`  all actors, full snapshot every tick : ${metrics.allFullBytes} B total, ${perSecond(metrics.allFullBytes)} B/s per observer`);
    t.diagnostic(`  AOI only, full snapshot every tick   : ${metrics.aoiFullBytes} B total, ${perSecond(metrics.aoiFullBytes)} B/s per observer`);
    t.diagnostic(`  AOI + dedupe + planner               : ${metrics.optimizedBytes} B total, ${perSecond(metrics.optimizedBytes)} B/s per observer`);
    t.diagnostic(`  reduction vs AOI-full                : ${(100 * (1 - metrics.optimizedBytes / metrics.aoiFullBytes)).toFixed(1)}%`);
    t.diagnostic(`  planned bytes near/mid/far           : ${metrics.nearBytes}/${metrics.midBytes}/${metrics.farBytes}`);
    t.diagnostic(`  peak budget use                      : ${(metrics.peakBudgetUse * 100).toFixed(1)}%`);
    t.diagnostic(`  dedupe suppressed ${metrics.suppressedFields} fields / ${metrics.suppressedBytes} B; sent ${metrics.sentFields} fields`);
    t.diagnostic(`  deferred bytes ${metrics.deferredBytes}; frames with overdue actors ${metrics.urgentFrames}/${SYNTHETIC_FRAMES}`);
    t.diagnostic(`  longest non-near deferral            : ${metrics.maxNonNearDeferFrames} frames (${metrics.maxNonNearDeferFrames * TICK_MS} ms)`);
    t.diagnostic(`  AOI re-entries after being culled    : ${metrics.reentries}`);

    assert.ok(metrics.optimizedBytes < metrics.aoiFullBytes, 'planner + dedupe must send fewer bytes than a full AOI snapshot');
    assert.ok(metrics.optimizedBytes < metrics.allFullBytes);
    assert.ok(metrics.suppressedBytes > 0, 'dedupe must suppress something on this load');
    assert.ok(metrics.nearBytes > 0, 'near traffic must always be planned');
    if (SUFFICIENT_BUDGETS.has(budgetBytes)) {
      assert.ok(
        metrics.maxNonNearDeferFrames * TICK_MS <= 1000,
        `non-near starvation reached ${metrics.maxNonNearDeferFrames * TICK_MS} ms at budget ${budgetBytes}`,
      );
    } else {
      // Deliberate overload: this budget cannot carry the load, so deferral is unavoidable. The
      // invariant that must still hold is that nothing is silently dropped. Starvation under
      // overload is a recorded limit, not a pass — the anti-starvation target is only asserted on
      // a sufficient budget.
      t.diagnostic(`  OVERLOAD: budget ${budgetBytes} B cannot carry this load; deferral is expected`);
      assert.ok(metrics.deferredBytes > 0, 'overload must be reported as deferred, not silently dropped');
    }
    assert.ok(metrics.reentries > 0, 'the load should exercise the leave-and-return full-refresh path');
  }
});

function fieldIsCurrent(truth: Truth, send: { fields: readonly { field: string; value: unknown }[] }): boolean {
  return send.fields.every((field) => valuesEqual(truth.fields[field.field], field.value));
}

function actorIndex(id: ActorId): number {
  const numeric = typeof id === 'number' ? id : Number(id);
  assert.ok(Number.isInteger(numeric) && numeric >= 1, `synthetic actors use numeric ids, received ${String(id)}`);
  return numeric - 1;
}
