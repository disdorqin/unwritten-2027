import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  PointLight,
} from 'three';
import {bakeTavernInstanceLighting} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/tavern-instance-bake.ts';

type Placement = readonly [x: number, y: number, z: number, sx: number, sy: number, sz: number];

function makeMesh(placements: readonly Placement[], name: string): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), placements.length);
  mesh.name = name;
  const dummy = new Object3D();
  placements.forEach((placement, index) => {
    dummy.position.set(placement[0], placement[1], placement[2]);
    dummy.scale.set(placement[3], placement[4], placement[5]);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function tint(mesh: InstancedMesh, index: number): readonly [number, number, number] {
  const colors = mesh.instanceColor;
  assert.ok(colors, 'instanceColor must be present');
  return [colors.getX(index), colors.getY(index), colors.getZ(index)];
}

function luminance(color: readonly [number, number, number]): number {
  return color[0] * .2126 + color[1] * .7152 + color[2] * .0722;
}

test('writes bounded instanceColor for every batch, hides only warm pools and restores', () => {
  const root = new Group();
  const first = makeMesh([
    [0, 0, 0, .5, .5, .5],
    [1, 0, 0, .5, .5, .5],
    [-1, 0, 0, .5, .5, .5],
  ], 'first');
  const second = makeMesh([
    [0, 1, 0, 2, .2, 2],
    [0, 2, 0, .4, .4, .4],
  ], 'second');
  const poolA = new PointLight(0xe5a45d, 6.5, 11, 2);
  poolA.name = 'town-c2-r30-tavern/warm-pool';
  poolA.position.set(0, 2.5, 0);
  const poolB = new PointLight(0xe5a45d, 5.5, 11, 2);
  poolB.name = 'town-c2-r30-tavern/warm-pool';
  poolB.position.set(2, .8, 0);
  const crystal = new PointLight(0x8fa1a6, 13, 15, 2);
  crystal.name = 'shell-crystal';
  crystal.position.set(8, 1, 8);
  root.add(first, second, poolA, poolB, crystal);
  root.updateMatrixWorld(true);

  const result = bakeTavernInstanceLighting(root, {
    ambient: [.30, .31, .36],
    samples: 3,
    removeLights: 2,
  });
  assert.equal(result.instances, 5);
  assert.equal(result.meshes, 2);
  assert.ok(result.gridCells > 0);
  assert.ok(result.solidCells > 0);
  assert.equal(result.lightsRemoved, 2);
  assert.ok(result.milliseconds >= 0);
  assert.ok(result.minTint >= 0 && result.maxTint <= 1);
  assert.ok(result.averageTint >= result.minTint && result.averageTint <= result.maxTint);
  assert.ok(result.maxTint > result.minTint);

  assert.equal(first.instanceColor?.count, 3);
  assert.equal(second.instanceColor?.count, 2);
  assert.equal(first.instanceColor?.itemSize, 3);
  for (const mesh of [first, second]) {
    const colors = mesh.instanceColor;
    assert.ok(colors);
    for (let index = 0; index < colors.count * 3; index += 1) {
      assert.ok(colors.array[index]! >= 0 && colors.array[index]! <= 1);
    }
  }

  assert.equal(poolA.visible, false);
  assert.equal(poolB.visible, false);
  assert.equal(crystal.visible, true);

  result.restore();
  assert.equal(first.instanceColor, null);
  assert.equal(second.instanceColor, null);
  assert.equal(poolA.visible, true);
  assert.equal(poolB.visible, true);
  result.restore();
  assert.equal(poolA.visible, true);

  const oneLight = bakeTavernInstanceLighting(root, {samples: 3, removeLights: 1});
  assert.equal(oneLight.lightsRemoved, 1);
  assert.equal(poolA.visible, false);
  assert.equal(poolB.visible, true);
  oneLight.restore();
  assert.equal(poolA.visible, true);
});

test('lamp-lit pieces are brighter than pieces shadowed by a blocker', () => {
  const root = new Group();
  const mesh = makeMesh([
    [-1.5, 1, 0, .5, .5, .5], // lit: clear line to the lamp
    [1.5, 1, 0, .5, .5, .5], // occluded: the wide slab sits on its lamp line
    [1.5, 2.4, 0, 2, .3, 2], // blocker
  ], 'shadow-fixture');
  const lamp = new PointLight(0xe5a45d, 10, 11, 2);
  lamp.name = 'town-c2-r30-tavern/warm-pool';
  lamp.position.set(0, 4, 0);
  root.add(mesh, lamp);
  root.updateMatrixWorld(true);

  const result = bakeTavernInstanceLighting(root, {
    ambient: [.12, .13, .15],
    aoStrength: 0,
    samples: 4,
  });
  const lit = luminance(tint(mesh, 0));
  const occluded = luminance(tint(mesh, 1));
  assert.ok(lit > occluded + .08, `lit=${lit.toFixed(3)} occluded=${occluded.toFixed(3)}`);
  assert.ok(occluded >= .12, 'ambient must still reach a shadowed piece');
  assert.equal(result.lightsRemoved, 0);
});

test('contact AO darkens a corner piece more than an isolated piece', () => {
  const root = new Group();
  const mesh = makeMesh([
    [0, 0, 0, .5, .5, .5], // corner
    [-.5, 0, 0, .5, .5, .5],
    [0, -.5, 0, .5, .5, .5],
    [0, 0, -.5, .5, .5, .5],
    [3, 0, 0, .5, .5, .5], // open
  ], 'ao-fixture');
  root.add(mesh);
  root.updateMatrixWorld(true);

  bakeTavernInstanceLighting(root, {
    lamps: [],
    ambient: [1, 1, 1],
    aoStrength: .8,
    gridSize: .25,
    samples: 3,
  });
  const corner = luminance(tint(mesh, 0));
  const open = luminance(tint(mesh, 4));
  assert.ok(corner < open - .08, `corner=${corner.toFixed(3)} open=${open.toFixed(3)}`);
  assert.ok(corner > 0, 'AO must not go fully black');
  assert.ok(open <= 1);
});

test('bake is deterministic and explicit lamps use root-local coordinates', () => {
  function fixture(): Group {
    const root = new Group();
    const mesh = makeMesh([[0, 0, 0, .6, .6, .6]], 'single');
    root.add(mesh);
    root.updateMatrixWorld(true);
    return root;
  }
  const options = {
    lamps: [{position: [0, 2, 0] as const, power: 4}],
    ambient: [.2, .22, .28] as const,
    samples: 3,
  };
  const one = fixture();
  const two = fixture();
  bakeTavernInstanceLighting(one, options);
  bakeTavernInstanceLighting(two, options);
  const oneMesh = one.children[0] as InstancedMesh;
  const twoMesh = two.children[0] as InstancedMesh;
  assert.deepEqual([...oneMesh.instanceColor!.array], [...twoMesh.instanceColor!.array]);

  const amber = luminance(tint(oneMesh, 0));
  assert.ok(amber > .2, 'an explicit lamp must add warm light above ambient');

  // The same local lamp on a translated root must bake the same relative color.
  const shifted = new Group();
  shifted.position.set(10, 0, -4);
  const shiftedMesh = makeMesh([[0, 0, 0, .6, .6, .6]], 'shifted');
  shifted.add(shiftedMesh);
  shifted.updateMatrixWorld(true);
  bakeTavernInstanceLighting(shifted, options);
  assert.deepEqual([...shiftedMesh.instanceColor!.array], [...oneMesh.instanceColor!.array]);
});
