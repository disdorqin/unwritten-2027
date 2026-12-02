import test from 'node:test';
import assert from 'node:assert/strict';
import {CollisionSpatialIndex} from '../tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index';
import {BudgetedScheduler, TimeBudget, distanceInterval} from '../tools/voxel-tavern/town-blockout/engine-perf/simulation/update-budget';

test('collision index: local query returns overlapping colliders only, sorted', () => {
  const index = new CollisionSpatialIndex<string>({cellSize: 8});
  index.insert('barn', {west: -10, east: 2, south: -4, north: 6}, 'barn');
  index.insert('fence', {west: 4, east: 20, south: -2, north: 0}, 'fence');
  index.insert('far', {west: 400, east: 420, south: 400, north: 420}, 'far');
  const hits = index.queryRadius(0, 0, 1.5);
  assert.deepEqual(hits.map((hit) => hit.id), ['barn']);
  const wide = index.queryRadius(6, 0, 4);
  assert.deepEqual(wide.map((hit) => hit.id), ['barn', 'fence']);
  assert.equal(index.size, 3);
});

test('collision index: remove, clear, duplicate insert and negative coordinates', () => {
  const index = new CollisionSpatialIndex<number>({cellSize: 16});
  index.insert('a', {west: -40, east: -20, south: -40, north: -20}, 1);
  index.insert('a', {west: -40, east: -20, south: -40, north: -20}, 2);
  assert.equal(index.size, 1);
  assert.equal(index.value('a'), 2);
  assert.deepEqual(index.queryRadius(-30, -30, 1).map((hit) => hit.id), ['a']);
  assert.equal(index.remove('a'), true);
  assert.equal(index.remove('a'), false);
  assert.equal(index.queryRadius(-30, -30, 1).length, 0);
  index.insert('b', {west: 0, east: 1, south: 0, north: 1}, 3);
  index.clear();
  assert.equal(index.size, 0);
});

test('collision index: invalid footprints are rejected', () => {
  const index = new CollisionSpatialIndex<null>();
  assert.throws(() => index.insert('x', {west: 10, east: 0, south: 0, north: 1}, null), /invalid footprint/);
  assert.throws(() => index.insert('x', {west: 0, east: Number.NaN, south: 0, north: 1}, null), /invalid footprint/);
  assert.throws(() => index.queryRadius(0, 0, -1), /invalid query/);
});

test('time budget: refills from frame time and refuses overspend', () => {
  const budget = new TimeBudget(10, 1000);
  assert.equal(budget.available, 10);
  assert.equal(budget.spend(6), true);
  assert.equal(budget.available, 4);
  assert.equal(budget.spend(5), false, 'overspend must be refused without going negative');
  assert.equal(budget.available, 4);
  budget.refill(1);
  assert.equal(budget.available, 5);
  budget.refill(1000);
  assert.equal(budget.available, 10, 'never exceeds capacity');
  budget.reset();
  assert.equal(budget.available, 10);
});

test('scheduler: due tasks run in priority order and skipped ones stay due', () => {
  const scheduler = new BudgetedScheduler();
  const order: string[] = [];
  scheduler.register({id: 'low', intervalMs: 10, priority: 1, costMs: 6, run: () => order.push('low')}, 0);
  scheduler.register({id: 'high', intervalMs: 10, priority: 9, costMs: 6, run: () => order.push('high')}, 0);
  const budget = new TimeBudget(10, 0);
  const report = scheduler.tick(20, budget);
  assert.deepEqual(order, ['high']);
  assert.equal(report.ran, 1);
  assert.equal(report.skipped, 1, 'the low-priority task is deferred, not dropped');
  const next = scheduler.tick(20, new TimeBudget(10, 0));
  assert.deepEqual(order, ['high', 'low'], 'the deferred task runs on the next frame, exactly once');
  assert.equal(next.ran, 1);
});

test('scheduler: not-due tasks are skipped without cost and overdue is reported', () => {
  const scheduler = new BudgetedScheduler();
  let runs = 0;
  scheduler.register({id: 'anim', intervalMs: 100, run: () => { runs += 1; }}, 0);
  assert.equal(scheduler.tick(50).ran, 0);
  assert.equal(scheduler.tick(100).ran, 1);
  const late = scheduler.tick(400);
  assert.equal(late.ran, 1);
  assert.equal(late.overdue, 1, 'missing many periods is reported, but never caught up');
  assert.equal(runs, 2);
});

test('scheduler: interval can be retuned and invalid tasks rejected', () => {
  const scheduler = new BudgetedScheduler();
  let runs = 0;
  scheduler.register({id: 'env', intervalMs: 100, run: () => { runs += 1; }}, 0);
  scheduler.setInterval('env', 1000);
  assert.equal(scheduler.tick(200).ran, 0);
  assert.equal(scheduler.tick(1000).ran, 1);
  assert.equal(runs, 1);
  assert.equal(scheduler.remove('env'), true);
  assert.equal(scheduler.size, 0);
  assert.throws(() => scheduler.register({id: 'bad', intervalMs: 0, run: () => {}}, 0), /invalid visual task/);
  assert.throws(() => scheduler.register({id: 'bad', intervalMs: 10, costMs: -1, run: () => {}}, 0), /invalid visual task/);
});

test('distance interval: near animates every frame, distant ones are throttled', () => {
  assert.equal(distanceInterval(10), 16);
  assert.equal(distanceInterval(64), 16);
  assert.equal(distanceInterval(65), 50);
  assert.equal(distanceInterval(256), 50);
  assert.equal(distanceInterval(500), 200);
  assert.equal(distanceInterval(Number.NaN), Number.POSITIVE_INFINITY);
  assert.equal(distanceInterval(50, {nearMeters: 0, middleMeters: 0, farIntervalMs: 500}), 500);
});
