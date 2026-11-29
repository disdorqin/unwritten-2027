import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, type Mesh } from 'three';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';

const findByName = (root: { getObjectByName(name: string): unknown }, name: string) => root.getObjectByName(name);

test('R1 visual details mount only under the five existing cabin anchors', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const details = cabins.cabinDetails;
  const anchorRooms = cabins.cabins.map(({ id, room, port }) => ({
    id, room, port, children: room.children.filter(child => child !== details.get(id)),
  }));
  const captainPort = cabins.cabins.find(cabin => cabin.id === 'captain')!.port;
  const beforeSupport = cabins.floorHeightAt(captainPort.east, captainPort.north, 'captain');
  const beforeWalkable = cabins.isWalkable(captainPort.east, captainPort.north, 'captain');
  const dockingPort = cabins.cabins.find(cabin => cabin.id === 'docking')!.port;
  const dockingSupport = cabins.floorHeightAt(dockingPort.east, dockingPort.north, 'docking');
  const dockingWalkable = cabins.isWalkable(dockingPort.east, dockingPort.north, 'docking');
  try {
    assert.deepEqual([...details.keys()], ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    const wakeMarker = findByName(details.get('docking')!, 'docking-detail-awakening-marker') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown; position: { z: number };
    };
    assert.deepEqual(wakeMarker.userData, { visualOnly: true, wakeAuthority: false });
    assert.ok(wakeMarker.getObjectByName('docking-detail-awakening-marker-ring'));
    assert.ok(wakeMarker.position.z <= -.75, 'wake marker stays beyond the cabin doorway approach');
    const echoBaffle = findByName(details.get('docking')!, 'docking-detail-acoustic-echo-baffle') as {
      userData: Record<string, unknown>; position: { x: number; y: number; z: number };
      rotation: { y: number }; getObjectByName(name: string): unknown; children: readonly { name: string }[];
    };
    assert.deepEqual(echoBaffle.userData, { visualOnly: true, soundAuthority: false, interactionAuthority: false });
    assert.equal(echoBaffle.position.x, 2.6, 'the baffle sits flush on the docking cabin starboard wall');
    assert.equal(echoBaffle.position.y, 2.62, 'the baffle remains above standing capsule height');
    assert.equal(echoBaffle.position.z, -6.48, 'the baffle stays aft of the doorway approach');
    assert.equal(echoBaffle.rotation.y, Math.PI / 2, 'the rings face inward from the sidewall');
    assert.equal(echoBaffle.children.filter(child => child.name.startsWith('docking-detail-echo-baffle-ring-')).length, 3);
    assert.ok(echoBaffle.getObjectByName('docking-detail-echo-baffle-center-grille'));
    assert.equal(echoBaffle.children.filter(child => child.name === 'docking-detail-echo-baffle-grille-slat').length, 4);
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
    const chartLeaf = findByName(details.get('bridge')!, 'bridge-detail-missing-chart-page') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown;
    };
    assert.deepEqual(chartLeaf.userData, { visualOnly: true, blankText: true });
    assert.ok(chartLeaf.getObjectByName('bridge-detail-missing-chart-page-blank-leaf'));
    assert.equal(chartLeaf.getObjectByName('bridge-detail-chart-transcript'), undefined,
      'the bridge clue remains an empty page until the text owner supplies it');
    assert.ok(findByName(details.get('broadcast')!, 'broadcast-detail-headset'));
    const callIndicator = findByName(details.get('broadcast')!, 'broadcast-detail-call-indicator') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown; position: { y: number };
    };
    assert.deepEqual(callIndicator.userData, { visualOnly: true, callAuthority: false });
    assert.ok(callIndicator.getObjectByName('broadcast-detail-call-indicator-lens'));
    const commsArray = findByName(details.get('broadcast')!, 'broadcast-detail-communications-array') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown; position: { y: number };
    };
    assert.deepEqual(commsArray.userData, { visualOnly: true, communicationsAuthority: false });
    assert.ok(commsArray.getObjectByName('broadcast-detail-communications-array-crossbar-0'));
    assert.ok(commsArray.getObjectByName('broadcast-detail-communications-array-crossbar-2'));
    const recording = findByName(details.get('broadcast')!, 'broadcast-detail-archived-recording-cartridge') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown;
    };
    assert.deepEqual(recording.userData, { visualOnly: true, audioAuthority: false, blankLabel: true });
    assert.ok(recording.getObjectByName('broadcast-detail-recording-reel-left'));
    assert.ok(recording.getObjectByName('broadcast-detail-recording-reel-right'));
    assert.ok(recording.getObjectByName('broadcast-detail-recording-label-blank'));
    assert.equal(recording.getObjectByName('broadcast-detail-recording-transcript'), undefined,
      'the recording marker carries no unapproved written content');
    const broadcastRoom = cabins.cabins.find(cabin => cabin.id === 'broadcast')!.room;
    broadcastRoom.updateMatrixWorld(true);
    const consoleBounds = new Box3().setFromObject(broadcastRoom.getObjectByName('broadcast-radio-console') as Mesh);
    const recordingBounds = new Box3().setFromObject(details.get('broadcast')!.getObjectByName(
      'broadcast-detail-archived-recording-cartridge')!);
    assert.ok(recordingBounds.min.x >= consoleBounds.min.x && recordingBounds.max.x <= consoleBounds.max.x,
      'recording cartridge sits within the existing console width');
    assert.ok(recordingBounds.min.z >= consoleBounds.min.z && recordingBounds.max.z <= consoleBounds.max.z,
      'recording cartridge does not project into the room approach');
    assert.ok(Math.abs(recordingBounds.min.y - consoleBounds.max.y) < .01,
      'recording cartridge rests on the console rather than floating above it');
    assert.ok(findByName(details.get('captain')!, 'captain-detail-empty-log-slot-base'));
    const berthLights = findByName(details.get('captain')!, 'captain-detail-berth-task-lights') as {
      userData: Record<string, unknown>; position: { z: number };
      children: readonly { position: { x: number; y: number; z: number };
        getObjectByName(name: string): unknown }[];
    };
    assert.deepEqual(berthLights.userData, { visualOnly: true, interactive: false, lightingAuthority: false });
    assert.equal(berthLights.children.length, 3, 'one static reading fixture sits above each existing starboard bunk');
    for (const [index, north] of [2.08, 4.64, 7.20].entries()) {
      const lamp = berthLights.children[index]!;
      assert.equal(lamp.position.x, 4.55);
      assert.equal(lamp.position.y - .11 > 1.8, true, 'the lamp remains above player headroom');
      assert.equal(berthLights.position.z + lamp.position.z, -north);
      assert.ok(lamp.getObjectByName(`captain-detail-berth-task-light-${index}-lens`));
      assert.ok(lamp.getObjectByName(`captain-detail-berth-task-light-${index}-switch`));
    }
    const commandChair = findByName(details.get('captain')!, 'captain-detail-command-chair') as {
      getObjectByName(name: string): unknown;
    };
    assert.ok(commandChair);
    assert.ok(commandChair.getObjectByName('captain-detail-command-chair-back-pad'));
    const uniform = findByName(details.get('captain')!, 'captain-detail-hung-command-uniform') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown;
    };
    assert.deepEqual(uniform.userData, { visualOnly: true, textileAuthority: false });
    assert.ok(uniform.getObjectByName('captain-detail-uniform-coat-body'));
    assert.ok(uniform.getObjectByName('captain-detail-uniform-collar'));
    assert.ok(findByName(details.get('captain')!, 'captain-detail-blank-log-leaf'));
    assert.ok(findByName(details.get('captain')!, 'captain-detail-blank-log-leaf-second'),
      'the captain-room evidence cradle holds two blank leaves without authored text');
    const captainRoom = cabins.cabins.find(cabin => cabin.id === 'captain')!.room;
    captainRoom.updateMatrixWorld(true);
    const tableBounds = new Box3().setFromObject(captainRoom.getObjectByName('orbital-cabin-tabletop') as Mesh);
    const deskProps = details.get('captain')!.getObjectByName('captain-detail-lived-in-desk-props')!;
    const deskBounds = new Box3().setFromObject(deskProps);
    assert.ok(deskBounds.min.x >= tableBounds.min.x && deskBounds.max.x <= tableBounds.max.x,
      'captain-room keeps all desk evidence within the canonical table width');
    assert.ok(deskBounds.min.z >= tableBounds.min.z && deskBounds.max.z <= tableBounds.max.z,
      'captain-room keeps all desk evidence on the canonical tabletop depth');
    const logBase = new Box3().setFromObject(deskProps.getObjectByName('captain-detail-empty-log-slot-base') as Mesh);
    assert.ok(Math.abs(logBase.min.y - tableBounds.max.y) < .03,
      'the log cradle rests on the canonical table surface');
    const frequencyBoard = deskProps.getObjectByName('captain-detail-frequency-comparison-board') as {
      userData: Record<string, unknown>; getObjectByName(name: string): unknown;
    };
    assert.deepEqual(frequencyBoard.userData, { visualOnly: true, blankText: true, frequencyAuthority: false });
    assert.ok(frequencyBoard.getObjectByName('captain-detail-frequency-board-blank-plate'));
    assert.ok(frequencyBoard.getObjectByName('captain-detail-frequency-board-track-0'));
    assert.ok(frequencyBoard.getObjectByName('captain-detail-frequency-board-slider-2'));
    assert.equal(frequencyBoard.getObjectByName('captain-detail-frequency-transcript'), undefined,
      'frequency comparison remains a blank physical clue without authored dialogue/text');
    assert.ok(findByName(details.get('reactor')!, 'reactor-detail-weld-patch'));
    const maintenanceRack = findByName(details.get('reactor')!, 'reactor-detail-maintenance-tool-rack') as {
      userData: Record<string, unknown>; position: { x: number; y: number; z: number };
      getObjectByName(name: string): unknown;
    };
    assert.deepEqual(maintenanceRack.userData, { visualOnly: true, interactionAuthority: false, blankText: true });
    assert.ok(maintenanceRack.getObjectByName('reactor-detail-tool-rack-backplate'));
    assert.ok(maintenanceRack.getObjectByName('reactor-detail-insulated-tool-0-handle'));
    assert.ok(maintenanceRack.getObjectByName('reactor-detail-insulated-tool-1-head'));
    assert.ok(maintenanceRack.getObjectByName('reactor-detail-insulated-tool-2-grip'));
    assert.ok(maintenanceRack.position.x > 2.2 && maintenanceRack.position.x < 2.5,
      'the service tools sit on the starboard wall, clear of the central reactor aisle');
    assert.ok(maintenanceRack.position.y === 0 && maintenanceRack.position.z < -.75,
      'the mounted rack is fixed to the room wall beyond the entrance approach');
    assert.equal(findByName(details.get('captain')!, 'captain-detail-log-text'), undefined,
      'log slot stays blank and adds no authored text');
    assert.equal(cabins.floorHeightAt(captainPort.east, captainPort.north, 'captain'), beforeSupport);
    assert.equal(cabins.isWalkable(captainPort.east, captainPort.north, 'captain'), beforeWalkable);
    const theta = captainPort.yaw + Math.PI;
    const localToPort = (localEast: number, localNorth: number) => ({
      east: captainPort.east + Math.cos(theta) * localEast - Math.sin(theta) * localNorth,
      north: captainPort.north + Math.sin(theta) * localEast + Math.cos(theta) * localNorth,
    });
    const chairCenter = localToPort(-1.15, 6.65);
    const chairApproach = localToPort(-1.8, 6.65);
    assert.equal(cabins.isWalkable(chairCenter.east, chairCenter.north, 'captain'), false,
      'the captain chair now participates in cabin-foot collision queries');
    assert.equal(cabins.isWalkable(chairApproach.east, chairApproach.north, 'captain'), true,
      'the chair remains reachable from the preserved side aisle');
    assert.equal(cabins.floorHeightAt(dockingPort.east, dockingPort.north, 'docking'), dockingSupport);
    assert.equal(cabins.isWalkable(dockingPort.east, dockingPort.north, 'docking'), dockingWalkable);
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
