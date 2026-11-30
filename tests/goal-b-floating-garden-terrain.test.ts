import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh } from 'three';
import { createGoalBFloatingGardenFlight } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-flight.ts';
import { buildGoalBFloatingGardenScene } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-scene.ts';
import { buildGoalBFloatingGardenTerrain } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain.ts';
import { GARDEN_GLIDE_APPROACH_DISTANCE, GARDEN_GLIDE_LANDING_RADIUS } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-pois.ts';

test('Goal-B floating-garden candidate renders and supports from the accepted GA21 triangle mesh', () => {
  const terrain = buildGoalBFloatingGardenTerrain('alien-garden-dome');
  try {
    assert.equal(terrain.sampler.revision, 'ga21-terrain-v1');
    assert.equal(terrain.sampler.seed, 20270102);
    assert.deepEqual(terrain.sampler.bounds, { minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512 });
    assert.equal(terrain.group.userData.authority, false);
    assert.equal(terrain.group.userData.supportTrianglesMatchRenderedGeometry, true);
    assert.equal(terrain.group.children.length, 1);
    const ground = terrain.group.children[0] as Mesh;
    const position = ground.geometry.getAttribute('position');
    assert.ok(position.count > 60_000, 'the candidate retains the full near-support triangle terrain');
    assert.ok(ground.geometry.index!.count > 390_000, 'rendered triangles are not a flattened pad');

    for (const [east, north] of [[64, 64], [208, 192], [267.83, 290.97], [511.5, 511.5]]) {
      const support = terrain.supportAt(east, north);
      assert.ok(Number.isFinite(support), `frozen point (${east}, ${north}) has triangle support`);
      assert.equal(terrain.blocked(east, north, support!, .28, 1.8), false);
    }
    assert.equal(terrain.supportAt(-.01, 1), undefined);
    assert.equal(terrain.supportAt(512.01, 1), undefined);
    assert.equal(terrain.blocked(512.01, 1, 40, .28, 1.8), true);
  } finally {
    terrain.dispose();
    terrain.dispose();
  }
  assert.equal(terrain.group.children.length, 0);
  assert.equal(terrain.supportAt(64, 64), undefined, 'disposed support cannot silently fall back to a plane');
  assert.equal(terrain.blocked(64, 64, 40, .28, 1.8), true);
});

test('GA21 material finish preserves the original positions, indices and seam colors',()=>{
  const old=buildGoalBFloatingGardenTerrain('alien-garden-isles',[],'legacy');
  const next=buildGoalBFloatingGardenTerrain('alien-garden-isles');
  try{
    const before=(old.group.children[0] as Mesh).geometry,after=(next.group.children[0] as Mesh).geometry;
    assert.deepEqual(after.getAttribute('position').array,before.getAttribute('position').array);
    assert.deepEqual(after.index!.array,before.index!.array);
    const position=after.getAttribute('position'),color=after.getAttribute('color'),uv=after.getAttribute('uv');
    assert.equal(color.count,position.count);assert.equal(uv.count,position.count);
    const known=new Map<string,string>();let seams=0;
    for(let i=0;i<position.count;i++){
      const key=[position.getX(i),position.getY(i),position.getZ(i)].join(',');
      const tint=[color.getX(i),color.getY(i),color.getZ(i),uv.getX(i),uv.getY(i)].join(',');
      if(known.has(key)){assert.equal(tint,known.get(key));seams++;}else known.set(key,tint);
    }
    assert.ok(seams>1000);
    assert.ok(new Set(known.values()).size>1000);
  }finally{old.dispose();next.dispose();}
});

test('GA21-isles candidate flight lands on the same real triangle support used by collision', async () => {
  const terrain = buildGoalBFloatingGardenTerrain('alien-garden-isles');
  const scene = await buildGoalBFloatingGardenScene({
    supportAt: (east, north) => terrain.supportAt(east, north),
    blocked: (east, north, feet, radius, bodyHeight) => terrain.blocked(east, north, feet, radius, bodyHeight),
    loader: { loadAsync: async () => ({ scene: new Group(), animations: [] }) } as never,
  });
  const contains = (point: { east: number; north: number }) =>
    point.east >= .3 && point.east <= 511.7 && point.north >= .3 && point.north <= 511.7;
  const sweep = (from: { east: number; north: number; height: number },
    to: { east: number; north: number; height: number }, radius: number, bodyHeight: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.east - from.east, to.north - from.north, to.height - from.height) / .07));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (scene.blocked(from.east + (to.east - from.east) * t, from.north + (to.north - from.north) * t,
        from.height + (to.height - from.height) * t, radius, bodyHeight)) return 'scene-collision';
    }
  };
  const flight = createGoalBFloatingGardenFlight({
    supportHeightAt: scene.supportHeightAt,
    landingHeightAt: scene.landingHeightAt,
    blocked: scene.blocked,
    contains,
    sweep,
    recoveryAt: () => ({ east: 80, north: 64, height: terrain.supportAt(80, 64)! }),
  });
  try {
    const launch = scene.islands.launch;
    const departureEast = launch.east + Math.sin(launch.heading) * .7;
    const departureNorth = launch.north + Math.cos(launch.heading) * .7;
    const departureGround = terrain.supportAt(departureEast, departureNorth)!;
    assert.ok(flight.launch({ ...launch, claimed: true, speed: 15,
      drop: launch.height - departureGround, pathClear: true }));

    let state = flight.snapshot()!,dive=false;
    const target=scene.pois.anchors.glideRing;
    for (let tick = 0; tick < 1200 && state.phase !== 'landed'; tick++) {
      dive ||= Math.hypot(state.east-target.east,state.north-target.north)<=GARDEN_GLIDE_APPROACH_DISTANCE;
      state = flight.advance(1 / 60, { pitch: dive ? -.45 : 0 })!;
    }
    assert.equal(GARDEN_GLIDE_LANDING_RADIUS,3.5,'unchanged frozen target');
    assert.ok(dive,'uses the normal approach input');
    assert.ok(Math.hypot(state.east-target.east,state.north-target.north)<=GARDEN_GLIDE_LANDING_RADIUS,'soft landing inside actual frozen ring');
    assert.equal(state.phase, 'landed');
    assert.equal(state.touchdown, 'soft');
    assert.equal(state.recovered, false);
    assert.equal(state.height, terrain.supportAt(state.east, state.north),
      'touchdown resolves to the rendered GA21 support triangle, not a synthetic floor');
    assert.equal(scene.blocked(state.east, state.north, state.height, .28, 1.8), false);
  } finally {
    flight.dispose();
    scene.dispose();
    terrain.dispose();
  }
});
