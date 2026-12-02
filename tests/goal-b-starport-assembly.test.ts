import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AircraftPoint } from '../src/shared/aircraft-flight.ts';
import { createFittedStarportAssemblySite, starportAssemblyParts, type StarportAssemblyPart } from '../src/shared/starport-assembly.ts';
import { createGoalBStarportAssembly, type GoalBStarportReceipt, type GoalBStoredAssembly } from '../src/shared/goal-b-starport-assembly.ts';

const anchor: AircraftPoint = { east: 320, north: 670, height: 347 };

function fixture(missing?: StarportAssemblyPart) {
  let state: GoalBStoredAssembly = { revision: 0, installed: [], ignited: false };
  let feet = anchor;
  const receiptBook = new Map<StarportAssemblyPart, GoalBStarportReceipt>(starportAssemblyParts.map(part =>
    [part, { receiptId: `accepted:${part}`, part, accepted: true }]));
  if (missing) receiptBook.delete(missing);
  const consumed: string[][] = [];
  const site = createFittedStarportAssemblySite(anchor);
  const assembly = createGoalBStarportAssembly(site, {
    read: () => state,
    receipt: (_id, part) => receiptBook.get(part),
    pose: () => feet,
    readIgnition: () => ({ keyOne: false, layersOverlap: true }),
    commit: (_id, expected, next, receiptIds, guard) => {
      if (!guard() || state.revision !== expected) return false;
      consumed.push([...receiptIds]);
      for (const [part, receipt] of receiptBook) if (receiptIds.includes(receipt.receiptId)) receiptBook.delete(part);
      state = { revision: next.revision, installed: [...next.installed], ignited: next.ignited };
      return true;
    },
  });
  return { assembly, site, setFeet(point: AircraftPoint) { feet = point; }, get state() { return state; }, consumed };
}

test('assembly candidate only exposes server-accepted receipts and atomically consumes the selected receipt', async () => {
  const f = fixture();
  const missingReceipt = fixture('booster');
  missingReceipt.setFeet({ ...missingReceipt.site.sockets.booster, north: missingReceipt.site.sockets.booster.north - .7 });
  assert.equal((await missingReceipt.assembly.place('p1', 'booster')).kind, 'not-carried');

  for (const part of starportAssemblyParts) {
    f.setFeet({ ...f.site.sockets[part], north: f.site.sockets[part].north - .7 });
    assert.equal((await f.assembly.place('p1', part)).kind, 'placed');
  }
  assert.deepEqual(f.consumed, [['accepted:snow-wing'], ['accepted:booster'], ['accepted:navigation-core']]);
  assert.deepEqual(f.state.installed, [...starportAssemblyParts]);
  const snapshot = await f.assembly.snapshot('p1');
  assert.deepEqual(snapshot?.carried, []);
});

test('ignition keeps the existing key-one / shared-window authority checks', async () => {
  const f = fixture();
  for (const part of starportAssemblyParts) {
    f.setFeet({ ...f.site.sockets[part], north: f.site.sockets[part].north - .7 });
    await f.assembly.place('p1', part);
  }
  f.setFeet({ ...f.site.ignitionPoint, north: f.site.ignitionPoint.north - .7 });
  assert.deepEqual(await f.assembly.ignite('p1'), { kind: 'missing-key' });
});
