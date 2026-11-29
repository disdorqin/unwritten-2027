import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';

const findByName = (root: { getObjectByName(name: string): unknown }, name: string) => root.getObjectByName(name);

test('R1 visual details mount only under the five existing cabin anchors', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const details = cabins.cabinDetails;
  const anchorRooms = cabins.cabins.map(({ id, room, port }) => ({
    id, room, port, children: room.children.filter(child => child !== details.get(id)),
  }));
  const beforeSupport = cabins.floorHeightAt(256, 256, 'captain');
  const beforeWalkable = cabins.isWalkable(256, 256, 'captain');
  try {
    assert.deepEqual([...details.keys()], ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    for (const { id, room, port } of anchorRooms) {
      const group = details.get(id)!;
      assert.equal(group.parent, room, `${id} detail is attached to its frozen room`);
      assert.equal(room.position.x, port.east - 256);
      assert.equal(room.position.y, port.height);
      assert.equal(room.position.z, -(port.north - 256));
      assert.ok(findByName(group, `${id}-detail-porthole`), `${id} has a compact side porthole detail`);
      assert.deepEqual([...room.children].slice(0, anchorRooms.find(item => item.id === id)!.children.length),
        anchorRooms.find(item => item.id === id)!.children, `${id} original cabin subtrees remain intact`);
      assert.ok(group.children.every(child => child.position.z <= -.75), `${id} details stay beyond the doorway approach`);
    }
    assert.ok(findByName(details.get('bridge')!, 'bridge-detail-chart-instrument'));
    assert.ok(findByName(details.get('broadcast')!, 'broadcast-detail-headset'));
    assert.ok(findByName(details.get('captain')!, 'captain-detail-empty-log-slot-base'));
    assert.ok(findByName(details.get('captain')!, 'captain-detail-blank-log-leaf'));
    assert.ok(findByName(details.get('reactor')!, 'reactor-detail-weld-patch'));
    assert.equal(findByName(details.get('captain')!, 'captain-detail-log-text'), undefined,
      'log slot stays blank and adds no authored text');
    assert.equal(cabins.floorHeightAt(256, 256, 'captain'), beforeSupport);
    assert.equal(cabins.isWalkable(256, 256, 'captain'), beforeWalkable);
  } finally {
    cabins.disposeCabinDetails();
  }
  for (const { id, room, children } of anchorRooms) {
    assert.deepEqual(room.children, children, `${id} detail disposal leaves the original scene intact`);
  }
  cabins.dispose();
});

test('detail disposal owns only its visual groups and is idempotent', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const details = cabins.cabinDetails;
  const disposedResources = new Map<object, number>();
  const wrapped = new Set<object>();
  for (const group of details.values()) group.traverse(object => {
    const mesh = object as typeof object & { geometry?: { dispose(): void }; material?: unknown };
    if (mesh.geometry && !wrapped.has(mesh.geometry)) {
      const geometry = mesh.geometry;
      wrapped.add(geometry);
      const dispose = geometry.dispose.bind(geometry);
      geometry.dispose = () => {
        disposedResources.set(geometry, (disposedResources.get(geometry) ?? 0) + 1);
        dispose();
      };
    }
  });
  cabins.disposeCabinDetails();
  cabins.disposeCabinDetails();
  cabins.dispose();
  assert.ok([...disposedResources.values()].every(count => count === 1));
  assert.ok([...details.values()].every(group => group.parent === null));
  cabins.dispose();
});
