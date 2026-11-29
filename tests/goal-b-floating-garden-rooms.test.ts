import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { buildGoalBFloatingGardenRooms, buildGoalBFloatingGardenSharedTerrainRooms } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-rooms.ts';
import { buildGoalBFloatingGardenTerrain } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain.ts';

const support = (height: number) => (_east: number, _north: number) => height;
const open = () => false;
const loader = { loadAsync: async () => ({ scene: new Group() }) } as never;

test('GB23 registers dome and isles as isolated frozen 512 m room candidates', async () => {
  const rooms = await buildGoalBFloatingGardenRooms({
    dome: { supportAt: support(18), blocked: open },
    isles: { supportAt: support(42), blocked: open },
    loader,
  });
  try {
    assert.deepEqual(rooms.domainIds, ['alien-garden-dome', 'alien-garden-isles']);
    assert.equal(rooms.wireEnabled, false);
    assert.equal(rooms.authority, false);
    assert.equal(rooms.getRoom('alien-garden-dome')?.origin.east, 0);
    assert.equal(rooms.getRoom('alien-garden-isles')?.origin.east, 768);
    assert.deepEqual(rooms.getRoom('alien-garden-dome')?.bounds, { width: 512, depth: 512, maxHeight: 512 });
    assert.deepEqual(rooms.getRoom('alien-garden-isles')?.bounds, { width: 512, depth: 512, maxHeight: 512 });
    assert.notEqual(rooms.getRoom('alien-garden-dome')?.group, rooms.getRoom('alien-garden-isles')?.group);
    assert.deepEqual(rooms.getRoom('alien-garden-dome')?.scene.surfaceAt(208, 192, 18),
      { height: 18, kind: 'canonical-ground' });
    assert.deepEqual(rooms.getRoom('alien-garden-isles')?.scene.surfaceAt(64, 64, 42),
      { height: 42, kind: 'canonical-ground' });
    assert.equal(rooms.getRoom('other-domain'), undefined);
  } finally {
    rooms.dispose(); rooms.dispose();
  }
  assert.equal(rooms.getRoom('alien-garden-dome'), undefined);
  assert.equal(rooms.getRoom('alien-garden-isles'), undefined);
});

test('GB23 room candidate fails closed if either destination has no canonical support', async () => {
  await assert.rejects(() => buildGoalBFloatingGardenRooms({
    dome: { supportAt: () => undefined, blocked: open },
    isles: { supportAt: support(42), blocked: open }, loader,
  }), /Canonical support missing/);
  await assert.rejects(() => buildGoalBFloatingGardenRooms({
    dome: { supportAt: support(18), blocked: open },
    isles: { supportAt: () => undefined, blocked: open }, loader,
  }), /supported Goal-A base sample/);
});

test('GB23 shared GA21 terrain uses the accepted seed, 512 m triangle mesh, and matching support in both rooms', async () => {
  const domeTerrain=buildGoalBFloatingGardenTerrain('alien-garden-dome');
  try{
    assert.equal(domeTerrain.sampler.seed,20270102);
    assert.equal(domeTerrain.sampler.revision,'ga21-terrain-v1');
    assert.deepEqual(domeTerrain.sampler.bounds,{minEast:0,minNorth:0,maxEast:512,maxNorth:512});
    assert.equal(domeTerrain.chunks.length,64);
    assert.equal(domeTerrain.chunks[0]?.lod,2);
    const low=domeTerrain.supportAt(64,64)!,high=domeTerrain.supportAt(208,176)!;
    assert.ok(Math.abs(low-high)>5,'the production candidate preserves the actual varying slope, not a flat test sampler');
    assert.equal(domeTerrain.supportNormalAt(64,64)?.height,low,'support uses GA21 rendered triangles');
    assert.equal(domeTerrain.supportAt(512,512)!==undefined,true,'the canonical outer boundary remains supported');
    assert.equal(domeTerrain.supportAt(512.01,512),undefined,'out-of-domain support fails closed');
  }finally{domeTerrain.dispose();}

  const rooms=await buildGoalBFloatingGardenSharedTerrainRooms({loader});
  try{
    for(const id of ['alien-garden-dome','alien-garden-isles'] as const){
      const room=rooms.getRoom(id)!;
      const terrain=rooms.terrain[id];
      assert.equal(terrain.sampler.seed,20270102);
      assert.ok(room.group.getObjectByName(`${id}-ga21-canonical-ground`));
      assert.equal(room.group.userData.terrainOwner,'goal-a');
    }
    const dome=rooms.getRoom('alien-garden-dome')!;
    const heights=(dome.scene as {route:readonly {height:number}[]}).route.map(point=>point.height);
    assert.ok(Math.max(...heights)-Math.min(...heights)>8,'the complete approach follows real terrain elevations');
    assert.equal(rooms.wireEnabled,false);
    assert.equal(rooms.authority,false);
  }finally{rooms.dispose();rooms.dispose();}
  assert.equal(rooms.getRoom('alien-garden-dome'),undefined);
});
