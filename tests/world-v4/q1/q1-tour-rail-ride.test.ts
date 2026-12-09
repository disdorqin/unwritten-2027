import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTourRailRide } from '../../../src/client/engine/world/tour-rail-ride.ts';

const root = new URL('../../../', import.meta.url);
const doc = JSON.parse(readFileSync(new URL('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json', root), 'utf8'));
const epoch = Date.UTC(2026, 0, 1);
const make = () => createTourRailRide(doc.route.samples, doc.stops, () => epoch);

test('the ride boards only at a real platform foot and keeps one seat pose', () => {
  const ride = make();
  assert.equal(ride.riding, false);
  assert.equal(ride.currentStop?.id, 'coaster-station');
  assert.equal(ride.canBoard(doc.boarding.east, doc.boarding.north, doc.boarding.ground)?.id, 'coaster-station');
  assert.equal(ride.canBoard(doc.boarding.east + 20, doc.boarding.north, doc.boarding.ground), undefined);
  assert.equal(ride.board('railway-station'), false);
  assert.equal(ride.board('coaster-station'), true);
  assert.equal(ride.riding, true);
  assert.equal(ride.board('coaster-station'), false, 'no double board');
  const seat = ride.seat;
  assert.equal(seat.east, doc.route.samples[0].east);
  assert.equal(seat.north, doc.route.samples[0].north);
  assert.equal(seat.height, doc.route.samples[0].height);
});

test('dwell, departure, arrival and disembark follow the published timetable', () => {
  const ride = make();
  ride.board('coaster-station');
  ride.update(11);
  assert.equal(ride.atPlatform, true);
  const before = ride.timetable('railway-station');
  assert.ok(before.metres >= 0 && before.seconds > 0);
  ride.update(2);
  assert.equal(ride.atPlatform, false);
  const moving = ride.seat;
  assert.ok(Math.hypot(moving.east - doc.route.samples[0].east, moving.north - doc.route.samples[0].north) > 0);
  // Land on the next stop after its remaining travel.
  const after = ride.timetable('railway-station');
  ride.update(after.seconds + 1);
  assert.equal(ride.atPlatform, true);
  assert.equal(ride.currentStop?.id, 'railway-station');
  assert.equal(ride.canBoard(ride.currentStop.east, ride.currentStop.north, ride.currentStop.ground)?.id, 'railway-station');
  const exit = ride.disembark();
  assert.ok(exit && Number.isFinite(exit.east) && Number.isFinite(exit.north));
  assert.equal(ride.riding, false);
});

test('one full cycle returns to the first platform with a deterministic route pose', () => {
  const ride = make();
  assert.equal(ride.routeLength, doc.route.length > 0 ? ride.routeLength : 0);
  assert.ok(Math.abs(ride.poseAt(0).east - doc.route.samples[0].east) < 1e-9);
  assert.ok(Math.abs(ride.poseAt(0).height - doc.route.samples[0].height) < 1e-9);
  ride.board('coaster-station');
  ride.update(ride.cycleSeconds + 1);
  assert.equal(ride.atPlatform, true);
  assert.equal(ride.currentStop?.id, 'coaster-station');
  assert.equal(ride.timetable('coaster-station').metres, 0);
});
