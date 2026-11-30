import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh, Object3D } from 'three';
import { createGoalBWeiyangLifeBand } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-life-band.ts';
import { createGoalBWeiyangLifeBandActivities } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-life-band-activities.ts';

function find(band: ReturnType<typeof createGoalBWeiyangLifeBand>, name: string) {
  let found: Object3D | undefined;
  band.group.traverse(object => { if (object.name === name) found = object; });
  return found;
}

test('life band connects the 80 m ring east mouth through a 4 m spine to a real far return', () => {
  const band = createGoalBWeiyangLifeBand();
  try {
    assert.equal(band.group.position.x, 296);
    assert.equal(band.group.position.z, -256);
    assert.equal(band.dimensions.corridorWidth, 4);
    assert.equal(band.dimensions.roomHeight, 3.6);
    for (let step = 0; step <= 104; step++) {
      const east = 296 + step * .5;
      assert.equal(band.floorHeightAt(east, 256), 0, `corridor support at ${east}`);
      assert.equal(band.isWalkable(east, 256), true, `continuous corridor at ${east}`);
      assert.equal(band.blockedAt(east, 256), false, `1.8 m capsule clearance at ${east}`);
    }
    assert.deepEqual(band.entry, { east: 296, north: 256, height: 0 });
    assert.deepEqual(band.farReturn, { east: 348, north: 256, height: 0 });
    assert.ok(find(band,'life-band-far-locked-pressure-leaf'));
    assert.equal(band.blockedAt(349.88,256),true,'unconnected pressure bulkhead has real collision');
    assert.ok(find(band,'life-band-static-floor-insets'));
    assert.ok(find(band,'life-band-static-floor-markers'));
    assert.equal(band.isWalkable(296 + 25, 256 + 1.72), true, '4 m spine admits a capsule near its side');
    assert.equal(band.isWalkable(296 + 28, 256 + 1.8), false, 'spine rejects a capsule wider than its clear width away from a room door');
  } finally {
    band.dispose();
  }
});

test('all thirteen life-band spaces have distinct walk-in openings and visible authored fixtures', () => {
  const band = createGoalBWeiyangLifeBand();
  try {
    assert.equal(band.rooms.length, 13);
    assert.deepEqual(band.rooms.map(room => room.id), [
      'observation', 'berth', 'dining', 'medical', 'hydroponics', 'cargo', 'engine',
      'airlock', 'escape', 'cold-storage', 'corridor', 'memorial', 'antenna-watch',
    ]);
    for (const room of band.rooms) {
      assert.ok(find(band, `weiyang-life-room-${room.id}`), `${room.id} room shell`);
      assert.ok(find(band, `life-${room.id}-${fixtureFor(room.id)}`) ||
        find(band, `life-${room.id}-floor`), `${room.id} has authored content`);
      assert.ok(find(band, `life-${room.id}-door-header`), `${room.id} has a visible doorway header`);
      assert.equal(band.floorHeightAt(room.center.east, room.center.north), room.center.height, `${room.id} support`);
      assert.equal(band.isWalkable(room.center.east, room.center.north), true, `${room.id} interior route`);
      assert.equal(band.isWalkable(room.approach.east, room.approach.north), true, `${room.id} corridor approach`);
      assert.equal(band.isWalkable(room.entry.east, room.entry.north), true, `${room.id} door threshold`);
      assert.equal(band.blockedAt(room.center.east, room.center.north), false, `${room.id} 1.8 m clear volume`);
      for (let step = 0; step <= 12; step++) {
        const t = step / 12;
        const east = room.approach.east + (room.center.east - room.approach.east) * t;
        const north = room.approach.north + (room.center.north - room.approach.north) * t;
        assert.equal(band.isWalkable(east, north), true, `${room.id} door-to-room continuous path at t=${t}`);
        assert.equal(band.blockedAt(east, north), false, `${room.id} path keeps 1.8 m clearance at t=${t}`);
      }
    }
    assert.equal(band.dimensions.doorWidth, 2.2);
    assert.equal(band.dimensions.doorHeight, 2.4);
    assert.ok(find(band, 'life-band-ceiling-raceway-port'));
    assert.ok(find(band, 'life-band-ceiling-raceway-starboard'));
    for (let index = 1; index <= 7; index++) {
      assert.ok(find(band, `life-band-ceiling-cross-rib-${index}`));
      assert.ok(find(band, `life-band-ceiling-cross-rib-light-${index}`));
      const aisle = band.rooms[0]!.approach;
      assert.equal(band.blockedAt(aisle.east + (index - 1) * 7, aisle.north), false,
        'ceiling-only detail leaves the full 4 m aisle walkable');
    }
    for (const room of band.rooms) {
      assert.ok(find(band, `life-${room.id}-door-frame-left`), `${room.id} has a visible inner threshold rail`);
      assert.ok(find(band, `life-${room.id}-door-frame-right`), `${room.id} has a visible outer threshold rail`);
      assert.ok(find(band, `life-${room.id}-door-status-glass`), `${room.id} has a non-colliding overhead status lamp`);
      assert.equal(band.isWalkable(room.entry.east, room.entry.north), true,
        `${room.id} keeps its clear doorway footprint`);
    }
    assert.ok(find(band, 'life-antenna-watch-port-ring'));
    assert.ok(find(band, 'life-antenna-watch-antenna-distant-array-silhouette'));
    const diningSetting = find(band, 'life-dining-table-setting') as Object3D & {
      userData: Record<string, unknown>; position: { y: number };
    };
    assert.deepEqual(diningSetting.userData, { visualOnly: true, interactive: false, mealAuthority: false });
    assert.equal(diningSetting.position.y, .85, 'meal setting sits at the existing tabletop surface');
    for (const item of [
      'life-dining-serving-tray', 'life-dining-plate', 'life-dining-bread',
      'life-dining-cup', 'life-dining-cup-handle', 'life-dining-cutlery',
    ]) assert.ok(find(band, item), `${item} is a separate real table prop`);
    assert.equal(find(band, 'life-dining-plate')?.type, 'Mesh');
    assert.equal((find(band, 'life-dining-plate') as Mesh | undefined)?.geometry.type, 'CylinderGeometry', 'plate has a shallow low-poly dish profile');
    assert.equal((find(band, 'life-dining-bread') as Mesh | undefined)?.geometry.type, 'DodecahedronGeometry', 'bread is a faceted loaf rather than a box');
    assert.equal((find(band, 'life-dining-cup') as Mesh | undefined)?.geometry.type, 'CylinderGeometry');
    assert.equal((find(band, 'life-dining-cup-handle') as Mesh | undefined)?.geometry.type, 'TorusGeometry');
    for (let index = 1; index <= 3; index++) {
      const cargoDetail = find(band, `life-cargo-crate-detail-${index}`) as Object3D & {
        userData: Record<string, unknown>; children: Object3D[];
      };
      assert.ok(cargoDetail, `cargo crate ${index} has a physical blank ID plate and corner caps`);
      assert.deepEqual(cargoDetail.userData, { visualOnly: true, interactive: false, cargoAuthority: false });
      assert.ok(cargoDetail.children.some(child => child.name === 'cargo-crate-blank-stencil-plate'));
      assert.equal(cargoDetail.children.filter(child => child.name.startsWith('cargo-crate-corner-cap')).length, 4);
    }
    const hydroponicLeaves = band.group.children.flatMap(child => {
      const matches: Object3D[] = [];
      child.traverse(object => { if (object.name.startsWith('life-hydroponics-leaf-')) matches.push(object); });
      return matches;
    });
    assert.equal(hydroponicLeaves.length, 9, 'three hydroponic trays carry low-poly crop clusters beneath their canopies');
    assert.ok(hydroponicLeaves.every(leaf => (leaf as Mesh).geometry.type === 'DodecahedronGeometry' &&
      leaf.userData.visualOnly && leaf.userData.support === false && leaf.userData.collision === false));
  } finally {
    band.dispose();
  }
});

test('BX04 hydroponics and cargo room games are local, reachable, replayable, and release on exit',()=>{
  const band=createGoalBWeiyangLifeBand(),games=createGoalBWeiyangLifeBandActivities(band);
  const hydro=band.rooms.find(room=>room.id==='hydroponics')!,cargo=band.rooms.find(room=>room.id==='cargo')!;
  try{
    assert.ok(find(band,'weiyang-hydroponics-adjustment-panel'));
    assert.ok(find(band,'weiyang-cargo-stowage-console'));
    const water='weiyang.hydroponics-flow';
    assert.equal((games.focus(water,{...hydro.center, east:hydro.center.east+12},true) as {reason?:string}).reason,'out-of-reach');
    assert.equal((games.focus(water,hydro.center,false) as {reason?:string}).reason,'occluded');
    games.focus(water,hydro.center);assert.equal((games.start(water,'keyboard',100) as {state?:string}).state,'active');
    for(const [valve,count] of [[0,1],[1,3],[2,2]] as const)
      for(let step=0;step<count;step++)games.turnValve(valve,1,step%2?'keyboard':'touch',110+step);
    assert.equal(games.snapshot()[water]?.state,'success');
    assert.equal(games.release(water)?.state,'success');
    assert.equal(games.snapshot()[water]?.state,'idle');
    const storage='weiyang.cargo-stowage';games.focus(storage,cargo.center);games.start(storage,'touch',200);
    ['field-kit','nutrient-pack','spare-filter'].forEach((item,slot)=>games.stow(item,slot,slot%2?'touch':'keyboard',210+slot));
    assert.equal(games.snapshot()[storage]?.state,'success');
    games.release(storage);assert.equal(games.snapshot()[storage]?.state,'idle');
    games.focus(water,hydro.center);games.start(water,'keyboard',300);
    assert.equal(games.turnValve(0,1,'keyboard',120_301).reason,'expired');
    assert.equal(games.snapshot()[water]?.state,'idle');
    assert.equal(games.snapshot()[storage]?.total,3);
    assert.equal('persistent' in games.snapshot()[storage]!,false);
  }finally{games.dispose();band.dispose();}
});

test('life-band attachment yaw is configurable and disposal releases its standalone group', () => {
  const band = createGoalBWeiyangLifeBand({ attach: { east: 80, north: 96, height: 12 }, yaw: 0 });
  try {
    assert.equal(band.entry.east, 80);
    assert.equal(band.entry.north, 96, 'entry remains at the supplied world anchor');
    assert.ok(band.farReturn.north < 96, 'local +Z follows the supplied yaw in E/N coordinates');
    assert.equal(band.floorHeightAt(80, band.entry.north), 12);
    assert.equal(band.isWalkable(80, band.entry.north), true);
  } finally {
    band.dispose();
    assert.equal(band.group.parent, null);
    assert.equal(band.group.children.length, 0);
  }
});

function fixtureFor(id: string) {
  const fixtures: Record<string, string> = {
    observation: 'star-chart-console', berth: 'bunk-frame', dining: 'mess-table', medical: 'medical-cot',
    hydroponics: 'grow-tray', cargo: 'cargo-crate', engine: 'engine-service-console', airlock: 'inner-door',
    escape: 'pod-shell', 'cold-storage': 'capsule', corridor: 'cross-aisle-light',
    memorial: 'display-base', 'antenna-watch': 'tracking-console',
  };
  return fixtures[id]!;
}
