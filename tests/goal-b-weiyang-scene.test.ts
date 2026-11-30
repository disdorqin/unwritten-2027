import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, BoxGeometry, MeshStandardMaterial, Vector3 } from 'three';
import { createGoalBWeiyangScene } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene.ts';

test('GB15/21 build one ready-to-mount three-deck Weiyang hub with five dressed cabin ports', async () => {
  const requested: string[] = [];
  const scene = await createGoalBWeiyangScene({
    kitBaseUrl: '/models/kit/',
    loader: { loadAsync: async (url: string) => {
      requested.push(url);
      const model = new Group();
      model.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff })));
      return { scene: model };
    } } as never,
  });
  try {
    assert.deepEqual(requested, [
      '/models/kit/modular-space-kit/corridor-wide.glb',
      '/models/kit/modular-space-kit/cables.glb',
      '/models/kit/modular-space-kit/gate-door.glb',
      '/models/kit/modular-space-kit/template-floor-detail-a.glb',
    ]);
    assert.deepEqual(Object.keys(scene.decks), ['lower', 'middle', 'upper']);
    assert.equal(scene.ports.length, 5);
    assert.deepEqual(scene.expeditionPort.gates, ['red-gravel', 'floating-garden', 'silent-signal']);
    assert.equal(scene.lifeBand.rooms.length, 13);
    assert.deepEqual(scene.deckZones.anchors.map(({ id, deck }) => ({ id, deck })), [
      { id: 'upper-west-observatory', deck: 'upper' },
      { id: 'lower-west-cargo', deck: 'lower' },
      { id: 'lower-east-maintenance', deck: 'lower' },
    ]);
    assert.ok(scene.group.getObjectByName('expedition-navigation-console-base'));
    scene.group.updateMatrixWorld(true);
    const position = (object: { getWorldPosition(v: Vector3): Vector3 }) => object.getWorldPosition(new Vector3()).toArray();
    assert.deepEqual(position(scene.expeditionPort.group), [256, 0, -218]);
    assert.deepEqual(position(scene.lifeBand.group), [296, 0, -256]);
    assert.deepEqual(position(scene.deckZones.group), [256, 0, -256]);
    for (const anchor of scene.deckZones.anchors) {
      const room = scene.group.getObjectByName(`weiyang-zone-${anchor.id}`)!;
      const [x, y, z] = position(room);
      assert.ok(Math.hypot(x-anchor.east, y-anchor.height, z+anchor.north) < 1e-6, `${anchor.id} visual root matches physical anchor`);
    }
    const floor = scene.group.getObjectByName('life-band-main-corridor-floor')!;
    const [fx, fy, fz] = position(floor);
    assert.ok(Math.abs(fx-322)<1e-6 && Math.abs(fy+.08)<1e-6 && Math.abs(fz+256)<1e-6, 'actual life-band floor remains at the walkable corridor');
    assert.deepEqual(scene.ports.map(port => port.id), ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    for (const deck of ['lower', 'middle', 'upper'] as const) {
      assert.equal(scene.ringFloorHeightAt(259, 256, deck), scene.decks[deck].height);
      assert.equal(scene.ringIsWalkable(259, 256, deck), true);
      assert.ok(scene.group.getObjectByName(`weiyang-${deck}-annular-walkway`));
    }
    assert.equal(scene.expeditionFloorHeightAt(256, 218), 0);
    assert.equal(scene.expeditionIsWalkable(256, 218), true, 'expedition throat connects to the middle-ring south spoke');
    assert.equal(scene.ringIsWalkable(295.5, 256, 'middle'), true);
    assert.equal(scene.lifeBandFloorHeightAt(295.5, 256), 0);
    assert.equal(scene.lifeBandIsWalkable(295.5, 256), true, 'life-band overlap joins the east ring mouth');
    for (const anchor of scene.deckZones.anchors) {
      const inwardEast = anchor.east + (anchor.id.endsWith('east-maintenance') ? -.5 : .5);
      assert.equal(scene.ringIsWalkable(inwardEast, anchor.north, anchor.deck), true, `${anchor.id} ring overlap`);
      assert.equal(scene.deckZoneFloorHeightAt(inwardEast, anchor.north, anchor.deck), anchor.height);
      assert.equal(scene.deckZoneIsWalkable(inwardEast, anchor.north, anchor.deck), true, `${anchor.id} radial throat join`);
    }
    // Same world-coordinate movement for every independent component.
    const walk = (start: {east:number;north:number;height:number}, end: {east:number;north:number}, deck: 'lower'|'middle'|'upper') => {
      let foot = start;
      const count = Math.ceil(Math.hypot(end.east-start.east,end.north-start.north)/.05);
      for (let i=1;i<=count;i++) {
        const next = scene.step(foot,start.east+(end.east-start.east)*i/count,start.north+(end.north-start.north)*i/count,deck);
        assert.ok(next,`continuous ${deck} walk at ${JSON.stringify(foot)}`);
        foot=next!;
      }
      return foot;
    };
    const start={east:294,north:256,height:0};
    for(const room of scene.lifeBand.rooms){
      let f=walk(start,{east:room.approach.east,north:256},'middle');
      f=walk(f,room.approach,'middle');
      f=walk(f,room.center,'middle');
      f=walk(f,room.approach,'middle');
      f=walk(f,{east:room.approach.east,north:256},'middle');
      walk(f,start,'middle');
    }
    walk({east:256,north:218,height:0},{east:256,north:211.4},'middle');
    assert.equal(scene.step(start,310,256,'middle'),undefined,'no teleport through a long step');
    assert.equal(scene.step(start,294.05,256,'upper'),undefined,'no unearned deck transition');
    for (const port of scene.ports) {
      assert.ok(port.room.getObjectByName(`goal-b-weiyang-cabin-detail-${port.id}`));
      assert.equal(port.port.clearWidth, 2.28);
      assert.equal(port.port.clearHeight, 2.53);
    }
    assert.equal(scene.ports[1]!.room.getObjectByName('bridge-detail-chart-instrument') !== undefined, true);
    assert.equal(scene.navigationActivity.group.parent, scene.ports[1]!.room, 'BX05 uses the existing bridge chart cabin');
    assert.equal(scene.navigationActivity.focus(scene.navigationActivity.anchor).accepted, true, 'simulation footpoint lies on the canonical bridge deck');
    const engineRoom=scene.lifeBand.rooms.find(room=>room.id==='engine')!;
    assert.equal(scene.diagnosticActivity.group.parent,scene.group.getObjectByName('weiyang-life-room-engine'), 'BX06 uses the existing engine room');
    assert.equal(scene.diagnosticActivity.focus(engineRoom.center).accepted,true,'diagnostic footing lies on the existing engine-room floor');
    assert.equal(scene.ports[2]!.room.getObjectByName('broadcast-detail-headset') !== undefined, true);
    assert.equal(scene.ports[3]!.room.getObjectByName('captain-detail-empty-log-slot-base') !== undefined, true);
    assert.equal(scene.ports[4]!.room.getObjectByName('reactor-detail-weld-patch') !== undefined, true);
  } finally {
    scene.dispose();
    scene.dispose();
  }
  assert.equal(scene.group.parent, null);
  assert.throws(() => scene.navigationActivity.snapshot(), /disposed/);
  assert.throws(() => scene.diagnosticActivity.snapshot(), /disposed/);
});

test('GB15/21 loader failure rejects the hub candidate without leaving a partial ring', async () => {
  await assert.rejects(() => createGoalBWeiyangScene({
    loader: { loadAsync: async () => { throw new Error('fixture load failed'); } } as never,
  }), /fixture load failed/);
});
