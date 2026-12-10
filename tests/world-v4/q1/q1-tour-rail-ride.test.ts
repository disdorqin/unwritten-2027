import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTourRailRide } from '../../../src/client/engine/world/tour-rail-ride.ts';

const root = new URL('../../../', import.meta.url);
const doc = JSON.parse(readFileSync(new URL('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json', root), 'utf8'));
const epoch = Date.UTC(2026, 0, 1);
const make = () => createTourRailRide(doc.route.samples, doc.stops, doc.route.length, () => epoch);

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
  assert.ok(Math.abs(seat.east-doc.route.samples[0].east)<.02);
  assert.ok(Math.abs(seat.north-doc.route.samples[0].north)<.02);
  assert.ok(Math.abs(seat.height-doc.route.samples[0].height-2.46)<.001);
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

test('mid-leg joins start in motion and agree with an already-running train', (t) => {
  const railSeconds = 15;
  const live = make();
  live.update(railSeconds);
  const late = createTourRailRide(doc.route.samples, doc.stops, doc.route.length, () => epoch + railSeconds * 1000);
  assert.equal(live.atPlatform, false);
  assert.equal(late.atPlatform, false, 'joining does not briefly advertise the first platform');
  assert.equal(late.board('coaster-station'), false);
  assert.deepEqual(late.seat, live.seat);
  t.mock.method(Date, 'now', () => epoch + railSeconds * 1000);
  const defaultClock = createTourRailRide(doc.route.samples, doc.stops, doc.route.length);
  assert.deepEqual(defaultClock.seat, live.seat);
});

test('rolling stock uses the original spline clock, three vehicle pivots and coach view height', async () => {
  const {createTownRailway} = await import('../../../tools/voxel-tavern/town-blockout/town-railway');
  const {createTerrainGrid} = await import('../../../tools/voxel-tavern/town-blockout/terrain');
  let at=epoch;
  const original=createTownRailway(createTerrainGrid(),()=>at), ride=make();
  const view=original.view, q=original.route.points[0].clone();
  const coach=original.group.children.findIndex(c=>c.children.some(x=>x.name==='tour-train-under-seat'));
  assert.ok(coach>0);
  for(const seconds of [0,18,36,110,189,270,319,600]){
    const dt=seconds-(at-epoch)/1000;
    at=epoch+seconds*1000;original.update(dt);ride.update(dt);
    const seat=ride.seat;
    assert.ok(Math.hypot(seat.east-view.position.x,seat.north+view.position.z,seat.height-view.position.y)<.015);
    assert.equal(ride.currentStop?.id,original.currentStop?.id);
    assert.equal(ride.vehicles.length,3);
    for(const [i,vehicle] of ride.vehicles.entries()){
      const source=original.group.children[coach+i-1];
      q.set(0,0,1).applyQuaternion(source.quaternion);
      assert.ok(Math.abs(Math.atan2(Math.sin(vehicle.yaw-Math.atan2(q.x,-q.z)),Math.cos(vehicle.yaw-Math.atan2(q.x,-q.z))))<.003);
      assert.ok(Math.abs(vehicle.pitch-Math.asin(q.y))<.003);
      assert.ok(Math.hypot(vehicle.east-source.position.x,vehicle.north+source.position.z,vehicle.height-source.position.y)<.015);
    }
    for(const d of [-500,0,1600]){
      original.route.pointAt(d,q);const p=ride.poseAt(d);
      assert.ok(Math.hypot(p.east-q.x,p.north+q.z,p.height-q.y)<.001);
    }
  }
});
