/**
 * Q2 — latency budget decomposition.
 *
 * These tests lock the *model*, not the world: the only real-world numbers used here are the
 * receipt values cited inline. They are used as calibration bands, never as assertions that the
 * game currently meets a target.
 *
 * Receipts (all 64 online, 56 WS + 8 POLL, loopback synthetic protocol clients):
 *   - 113.1797 ms WS->near and 334.5112 ms near-actor gap, 60.42475 s:
 *     docs/交流区/现役/D-12月9日坑底天空城前山与联机实游收件.md (no raw JSON retained in-repo).
 *   - 100.9899 ms WS->near and 130.4278 ms near-actor gap, 60.028 s, original separate server:
 *     assets-source/world-v4/review-d6-pre/d-a05-64-near-latency-noon-receipt.json.
 *   - 32.4220 ms WS->near (burst-B): same noon receipt. Below one 50 ms tick, which is why the
 *     live pose path is modelled with tickQuantized: false.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTHORITATIVE_TICK_MS,
  DEFAULT_SNAPSHOT_HZ,
  PRESENCE_NEAR_CADENCE_MS,
  PRESENCE_NEAR_PRIORITY_SLOTS,
  PRESENCE_NEAR_RECORD_LIMIT,
  PRESENCE_POLL_INTERVAL_MS,
  decomposeLatency,
  formatLatencyBudget,
  minimumDeliverableLatency,
  type AoiLayer,
  type LatencyBudgetInput,
  type LatencyPhase,
} from '../../../src/client/engine/diagnostics/q2/net-latency-budget';
import { isNetScheduleError } from '../../../src/client/engine/diagnostics/q2/net-schedule-core';
import { BASE_TIER, POLL_INTERVAL_MS } from '../../../src/presence/protocol';
import { candidateNearLimit } from '../../../src/presence/candidate-motion-wire';

const TICK_MS = 50;
const WS_P95_RTT_MS = 13.8214;
const POLL_P95_GAP_MS = 516.6451;
const MEASURED_WS_TO_NEAR_P95_MS = 113.1797;
const MEASURED_NEAR_ACTOR_GAP_P95_MS = 334.5112;
const NOON_WS_TO_NEAR_P95_MS = 100.9899;
const NOON_NEAR_ACTOR_GAP_P95_MS = 130.4278;
const BURST_B_WS_TO_NEAR_P95_MS = 32.422;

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

function nearInput(overrides: Partial<LatencyBudgetInput> = {}): LatencyBudgetInput {
  return { tickMs: TICK_MS, aoi: 'near', sentThisTick: false, ...overrides };
}

test('20 Hz authority locks a >= 50 ms structural floor', () => {
  assert.equal(AUTHORITATIVE_TICK_MS, 50);
  assert.equal(minimumDeliverableLatency(50), 50);
  assert.ok(minimumDeliverableLatency(50) >= 50);
  assert.equal(minimumDeliverableLatency(100), 100, '10 Hz is one 100 ms quantum');
  assert.ok(minimumDeliverableLatency(60) > minimumDeliverableLatency(50));
  // A POLL client can never observe faster than one request interval.
  assert.equal(minimumDeliverableLatency(50, { poll: true }), PRESENCE_POLL_INTERVAL_MS);
  assert.ok(minimumDeliverableLatency(50, { poll: true, transportMs: 13.8 }) > PRESENCE_POLL_INTERVAL_MS);
  assert.equal(minimumDeliverableLatency(50, { interpolationBufferMs: 120 }), 170);
  assert.equal(minimumDeliverableLatency(50, { transportMs: 13, interpolationBufferMs: 7 }), 70);
});

test('floor + scheduling + interpolation always equals total and is never negative', () => {
  const inputs: LatencyBudgetInput[] = [];
  for (const aoi of ['near', 'mid', 'far'] as const) {
    for (const sentThisTick of [true, false]) {
      for (const phase of ['mean', 'p95', 'worst'] as const) {
        for (const buffer of [0, 120]) {
          for (const transport of [0, WS_P95_RTT_MS]) {
            for (const snapshotHz of [10, 2.5]) {
              const rotationPasses = aoi === 'near' && !sentThisTick ? 2 : 0;
              inputs.push({
                tickMs: TICK_MS,
                aoi,
                sentThisTick,
                phase,
                interpolationBufferMs: buffer,
                transportMs: transport,
                snapshotHz,
                rotationPasses,
              });
            }
          }
        }
      }
    }
  }
  for (const poll of [false, true]) {
    for (const phase of ['mean', 'p95', 'worst'] as const) {
      inputs.push({
        tickMs: TICK_MS,
        aoi: 'far',
        sentThisTick: false,
        poll,
        phase,
        snapshotHz: 2.5,
      });
    }
  }

  for (const input of inputs) {
    const report = decomposeLatency(input);
    assert.ok(Number.isFinite(report.floorMs) && report.floorMs >= 0);
    assert.ok(Number.isFinite(report.schedulingMs) && report.schedulingMs >= 0);
    assert.ok(Number.isFinite(report.interpolationMs) && report.interpolationMs >= 0);
    assert.equal(
      report.totalMs,
      report.floorMs + report.schedulingMs + report.interpolationMs,
      `segments must sum exactly for ${JSON.stringify(input)}`,
    );
    assert.ok(report.totalMs >= report.floorMs);
    assert.equal(
      report.floorMs,
      input.tickMs + (input.transportMs ?? 0),
      'matrix inputs are tick-quantized',
    );
    assert.equal(report.interpolationMs, input.interpolationBufferMs ?? 0);
    if (input.sentThisTick) assert.equal(report.schedulingMs, 0);
  }

  // Event-driven pose delivery (the live near lane) carries no tick term.
  for (const phase of ['mean', 'p95', 'worst'] as const) {
    const report = decomposeLatency(nearInput({ tickQuantized: false, transportMs: 13.8, phase }));
    assert.equal(report.floorMs, 13.8);
    assert.equal(report.tickQuantized, false);
    assert.equal(report.totalMs, report.floorMs + report.schedulingMs + report.interpolationMs);
    assert.ok(report.totalMs < decomposeLatency(nearInput({ transportMs: 13.8, phase })).totalMs);
  }
});

test('invalid and contradictory inputs are rejected, never coerced', () => {
  expectRejection(() => decomposeLatency(null as unknown as LatencyBudgetInput), 'invalid-option');
  expectRejection(
    () => decomposeLatency('near' as unknown as LatencyBudgetInput),
    'invalid-option',
  );
  expectRejection(() => decomposeLatency(nearInput({ tickMs: 0 })), 'invalid-option');
  expectRejection(() => decomposeLatency(nearInput({ tickMs: -50 })), 'invalid-option');
  expectRejection(() => decomposeLatency(nearInput({ tickMs: Number.NaN })), 'invalid-option');
  expectRejection(
    () => decomposeLatency(nearInput({ aoi: 'around' as AoiLayer })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ sentThisTick: 'yes' as unknown as boolean })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ interpolationBufferMs: -1 })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ interpolationBufferMs: Number.POSITIVE_INFINITY })),
    'invalid-option',
  );
  expectRejection(() => decomposeLatency(nearInput({ snapshotHz: 0 })), 'invalid-option');
  expectRejection(() => decomposeLatency(nearInput({ nearCadenceMs: 0 })), 'invalid-option');
  expectRejection(() => decomposeLatency(nearInput({ transportMs: -0.1 })), 'invalid-option');
  expectRejection(
    () => decomposeLatency(nearInput({ phase: 'median' as LatencyPhase })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ tickQuantized: 'no' as unknown as boolean })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ rotationPasses: 1.5 })),
    'invalid-option',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ rotationPasses: -1 })),
    'invalid-option',
  );
  // Contradictions.
  expectRejection(
    () => decomposeLatency(nearInput({ sentThisTick: true, rotationPasses: 2 })),
    'invalid-state',
  );
  expectRejection(
    () => decomposeLatency({ tickMs: TICK_MS, aoi: 'mid', sentThisTick: false, rotationPasses: 1 }),
    'invalid-state',
  );
  expectRejection(
    () => decomposeLatency({ tickMs: TICK_MS, aoi: 'near', sentThisTick: true, poll: true }),
    'invalid-state',
  );
  expectRejection(
    () => decomposeLatency(nearInput({ poll: true, rotationPasses: 1 })),
    'invalid-state',
  );

  expectRejection(() => minimumDeliverableLatency(0), 'invalid-option');
  expectRejection(() => minimumDeliverableLatency(-50), 'invalid-option');
  expectRejection(
    () => minimumDeliverableLatency(50, null as unknown as { poll?: boolean }),
    'invalid-option',
  );
  expectRejection(
    () => minimumDeliverableLatency(50, { interpolationBufferMs: -1 }),
    'invalid-option',
  );
  expectRejection(
    () => minimumDeliverableLatency(50, { poll: 'on' as unknown as boolean }),
    'invalid-option',
  );
});

test('a larger interpolation buffer only ever adds visible delay, by exactly its delta', () => {
  for (const overrides of [
    { sentThisTick: true },
    { sentThisTick: false, rotationPasses: 0 },
    { sentThisTick: false, rotationPasses: 2 },
  ] as const) {
    const base = decomposeLatency(nearInput({ ...overrides, interpolationBufferMs: 0 }));
    const buffered = decomposeLatency(nearInput({ ...overrides, interpolationBufferMs: 120 }));
    assert.equal(base.interpolationMs, 0);
    assert.equal(buffered.interpolationMs, 120);
    assert.equal(buffered.totalMs, base.totalMs + 120);
    assert.equal(buffered.schedulingMs, base.schedulingMs, 'buffer never changes scheduling');
    assert.equal(
      minimumDeliverableLatency(TICK_MS, { interpolationBufferMs: 120 }),
      minimumDeliverableLatency(TICK_MS) + 120,
    );
  }
});

test('POLL quantizes delivery to its 500 ms request period and is slower than WS', () => {
  const ws = decomposeLatency(nearInput({ sentThisTick: false, snapshotHz: 2.5 }));
  const poll = decomposeLatency(nearInput({ sentThisTick: false, snapshotHz: 2.5, poll: true }));
  assert.equal(poll.transport, 'poll');
  assert.equal(poll.periodMs, PRESENCE_POLL_INTERVAL_MS);
  assert.ok(poll.totalMs > ws.totalMs);
  assert.ok(poll.schedulingMs >= 0.5 * PRESENCE_POLL_INTERVAL_MS);
  // The receipt's 516.6451 ms POLL gap is one 500 ms request interval plus localhost overhead,
  // not a single change's total wait; compare it to the period, not to tick + period.
  const pollWorst = decomposeLatency(
    nearInput({ sentThisTick: false, snapshotHz: 2.5, poll: true, phase: 'worst', transportMs: WS_P95_RTT_MS }),
  );
  assert.equal(pollWorst.periodMs, PRESENCE_POLL_INTERVAL_MS);
  assert.ok(POLL_P95_GAP_MS >= pollWorst.periodMs);
  assert.ok(POLL_P95_GAP_MS - pollWorst.periodMs < 3 * WS_P95_RTT_MS);
});

test('near fast-lane rotation is linear in passes; roster rate caps mid/far freshness', () => {
  const priority = decomposeLatency(nearInput({ rotationPasses: 0 }));
  const one = decomposeLatency(nearInput({ rotationPasses: 1 }));
  const two = decomposeLatency(nearInput({ rotationPasses: 2 }));
  assert.equal(one.totalMs - priority.totalMs, PRESENCE_NEAR_CADENCE_MS);
  assert.equal(two.totalMs - one.totalMs, PRESENCE_NEAR_CADENCE_MS);

  const fastRoster = decomposeLatency({ tickMs: TICK_MS, aoi: 'far', sentThisTick: false, snapshotHz: 10 });
  const slowRoster = decomposeLatency({ tickMs: TICK_MS, aoi: 'far', sentThisTick: false, snapshotHz: 2.5 });
  assert.equal(fastRoster.periodMs, 100);
  assert.equal(slowRoster.periodMs, 400);
  assert.equal(slowRoster.totalMs - fastRoster.totalMs, 150, '0.5 phase x (400 - 100)');
  assert.ok(nearInput().aoi === 'near' && priority.totalMs < slowRoster.totalMs);
});

test('the report formatter is deterministic and shows every segment', () => {
  const report = decomposeLatency(nearInput({
    rotationPasses: 2,
    transportMs: WS_P95_RTT_MS,
    interpolationBufferMs: 120,
  }));
  const text = formatLatencyBudget(report);
  assert.equal(text, formatLatencyBudget(report));
  assert.match(text, /\[net-latency\] WS aoi=near tick=50\.0ms/);
  assert.match(text, /floor\s+[\d.]+ ms/);
  assert.match(text, /scheduling\s+[\d.]+ ms/);
  assert.match(text, /interp\s+[\d.]+ ms/);
  assert.match(text, /total\s+[\d.]+ ms/);
  assert.match(text, /2 rotation pass/);
});

test('analysis constants stay aligned with the live protocol constants', () => {
  assert.equal(PRESENCE_POLL_INTERVAL_MS, POLL_INTERVAL_MS);
  assert.equal(PRESENCE_NEAR_RECORD_LIMIT, candidateNearLimit);
  assert.equal(DEFAULT_SNAPSHOT_HZ, BASE_TIER.hz);
  assert.ok(PRESENCE_NEAR_PRIORITY_SLOTS > 0);
  assert.ok(PRESENCE_NEAR_PRIORITY_SLOTS < PRESENCE_NEAR_RECORD_LIMIT);
  assert.equal(PRESENCE_NEAR_CADENCE_MS, 100);
});

test('calibration band: the model brackets the receipts without inventing data', () => {
  // 113.1797 ms: WS send -> observer near delivery. The pose path is event-driven, so the floor is
  // transport only; P95 is one 100 ms near pass at the 0.95 phase plus the measured localhost
  // echo P95 13.8214 ms. Residual (~4.4 ms) is server processing, inside one pass.
  const delivery = decomposeLatency(nearInput({
    sentThisTick: false,
    rotationPasses: 0,
    phase: 'p95',
    tickQuantized: false,
    transportMs: WS_P95_RTT_MS,
  }));
  assert.ok(
    Math.abs(delivery.totalMs - MEASURED_WS_TO_NEAR_P95_MS) <= 10,
    `model ${delivery.totalMs} ms should be within 10 ms of ${MEASURED_WS_TO_NEAR_P95_MS} ms`,
  );

  // The noon receipt from the same harness measured 100.9899 ms in the original separate-server
  // run: delivery is essentially one source/near period, and it is not stable across runs.
  const noon = decomposeLatency(nearInput({
    sentThisTick: false,
    rotationPasses: 0,
    phase: 'p95',
    tickQuantized: false,
    transportMs: WS_P95_RTT_MS,
  }));
  assert.ok(Math.abs(noon.totalMs - NOON_WS_TO_NEAR_P95_MS) <= 10);

  // Burst-B delivered in 32.4220 ms, below one 50 ms tick. This is why the live pose path must not
  // be modelled as tick-quantized.
  assert.ok(BURST_B_WS_TO_NEAR_P95_MS < AUTHORITATIVE_TICK_MS);
  assert.ok(minimumDeliverableLatency(TICK_MS) > BURST_B_WS_TO_NEAR_P95_MS);

  // 334.5112 ms: per-actor near gap at 64 online, tier 2 roster 2.5 Hz (400 ms). With the 6-record
  // near lane (2 priority + 4 rotating) an actor needs 2-3 effective rotation passes. The same
  // harness measured 130.4278 ms in another run, bracketed by 0-1 passes: the exact value is
  // run/coverage dependent, and 400 ms is the structural cap, not 334.5.
  const perActor = (rotationPasses: number) => decomposeLatency(nearInput({
    sentThisTick: false,
    rotationPasses,
    phase: 'mean',
    tickQuantized: false,
    snapshotHz: 2.5,
    transportMs: WS_P95_RTT_MS,
  })).totalMs;
  const r0 = perActor(0);
  const r1 = perActor(1);
  const r2 = perActor(2);
  const r3 = perActor(3);
  assert.ok(r0 <= NOON_NEAR_ACTOR_GAP_P95_MS && NOON_NEAR_ACTOR_GAP_P95_MS <= r1);
  assert.ok(r2 <= MEASURED_NEAR_ACTOR_GAP_P95_MS && MEASURED_NEAR_ACTOR_GAP_P95_MS <= r3);
  const rosterPeriodMs = 1000 / 2.5;
  assert.ok(rosterPeriodMs >= MEASURED_NEAR_ACTOR_GAP_P95_MS);
  assert.ok(rosterPeriodMs - MEASURED_NEAR_ACTOR_GAP_P95_MS < PRESENCE_NEAR_CADENCE_MS);
  assert.ok(MEASURED_NEAR_ACTOR_GAP_P95_MS > MEASURED_WS_TO_NEAR_P95_MS);
});
