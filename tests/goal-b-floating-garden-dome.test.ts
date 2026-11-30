import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh } from 'three';
import { buildGoalBFloatingGardenDome, goalBFloatingGardenDomeAnchors } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-dome.ts';

// Explicit local fixture: canonical ground is flat only for deterministic
// module tests. It is not a production terrain implementation or owner.
const flatFixture = () => ({
  supportAt: (_east: number, _north: number) => 18,
  blocked: (_east: number, _north: number, _feet: number, _radius: number, _bodyHeight: number) => false,
});

test('GB23 dome consumes frozen anchors, validates a canonical route and builds both landmarks', () => {
  const parent = new Group();
  const queried: Array<[number, number]> = [];
  const fixture = flatFixture();
  const dome = buildGoalBFloatingGardenDome({
    supportAt: (east, north) => { queried.push([east, north]); return fixture.supportAt(east, north); },
    blocked: fixture.blocked,
  });
  parent.add(dome.group);
  try {
    assert.deepEqual(goalBFloatingGardenDomeAnchors, {
      entry: { east: 64, north: 64 }, return: { east: 80, north: 64 },
      greenhouse: { east: 208, north: 192 }, crystalRootGarden: { east: 356, north: 340 },
    });
    assert.equal(dome.anchors.greenhouse.height, 18);
    for(const id of ['dome-return-stone-base-0','dome-return-stone-base-1','dome-return-lintel','dome-arrival-waystone'])
      assert.ok(dome.group.getObjectByName(id));
    const post=dome.group.getObjectByName('dome-return-stone-base-0')!;
    assert.equal(dome.blocked(post.position.x,-post.position.z,18),true);
    assert.equal(dome.blocked(80,64,18),false,'actual return aperture is clear');
    assert.equal(dome.anchors.crystalRootGarden.height, 18);
    assert.ok(dome.route.length > 500, 'canonical support is sampled along the complete route and its shoulders');
    assert.ok(queried.some(([east, north]) => east === 208 && north === 192));
    assert.equal(dome.group.name, 'goal-b-floating-garden-dome-r1');
    assert.ok(dome.group.getObjectByName('greenhouse-roof-glass-5'));
    for(const [id,sign] of [[0,1],[6,-1]] as const){
      const roof=dome.group.getObjectByName('greenhouse-roof-glass-'+id) as Mesh;
      assert.ok(roof && Math.sign(roof.rotation.x)===sign,'both roof planes slope outward toward their eaves');
    }
    assert.ok(dome.group.getObjectByName('greenhouse-ridge-beam'));
    assert.ok(dome.group.getObjectByName('crystal-root-main-limb-8'));
    assert.ok(dome.group.getObjectByName('crystal-root-foliage-8-2'));
    assert.equal(dome.blocked(356+4*Math.cos(.12),340-4*Math.sin(.12),18),true,'radial pool roots are tangible');
    assert.ok(dome.group.getObjectByName('greenhouse-raised-bed-5'));
    const sampleStationDetails = [
      'greenhouse-sample-workbench-leg-0', 'greenhouse-sample-workbench-leg-1',
      'greenhouse-sample-workbench-lower-shelf', 'greenhouse-sample-workbench-drawer-0',
      'greenhouse-sample-workbench-drawer-1',
    ].map(name => dome.group.getObjectByName(name));
    assert.ok(sampleStationDetails.every(part => part?.type === 'Mesh'), 'warm timber field-sample storage is present');
    assert.ok(sampleStationDetails.every(part => part!.userData.visualOnly && part!.userData.support === false && part!.userData.collision === false),
      'the added furniture stays visual-only inside the pre-existing workbench bounds');
    assert.ok(dome.group.getObjectByName('crystal-root-shallow-pool-visual-only'));
    assert.ok(dome.group.getObjectByName('crystal-root-ring-path-visual-only'));
    assert.ok(dome.group.getObjectByName('crystal-root-branch-6'));
    assert.ok(dome.group.getObjectByName('crystal-root-canopy-6'));
    const poolEdgeStones = Array.from({ length: 8 }, (_, index) =>
      dome.group.getObjectByName(`crystal-root-pool-edge-stone-${index}`));
    assert.ok(poolEdgeStones.every((object): object is Mesh => object?.type === 'Mesh'),
      'the shallow pool gets a complete low-poly stone edging');
    assert.equal(new Set(poolEdgeStones.map(object => object.geometry)).size, 1, 'pool stones share one low-poly geometry');
    for (const stone of poolEdgeStones) {
      const radius = Math.hypot(stone.position.x - 356, -stone.position.z - 340);
      assert.ok(radius >= 9.1 && radius <= 9.7, 'stone sits between the shallow-pool rim and 12.2 m path ring');
      assert.ok(stone.userData.visualOnly && stone.userData.support === false && stone.userData.collision === false);
      assert.deepEqual(dome.surfaceAt(stone.position.x, -stone.position.z, 18),
        { height: 18, kind: 'canonical-ground' }, 'stones do not replace the injected ground support');
      assert.equal(dome.blocked(stone.position.x, -stone.position.z, 18), false,
        'stone dressing does not add a collider or close the garden route');
    }
    assert.deepEqual(dome.surfaceAt(208, 192, 18), { height: 18, kind: 'canonical-ground' });
    assert.equal(dome.surfaceAt(208, 192, 20), undefined);
    assert.equal(dome.surfaceAt(Number.NaN, 192, 18), undefined);
    assert.equal(dome.blocked(208, 176, 18), false, 'north doorway remains physically open');
    assert.equal(dome.blocked(208, 208, 18), false, 'south doorway remains physically open');
    assert.equal(dome.blocked(184, 192, 18), true, 'greenhouse side wall is collidable');
    assert.equal(dome.blocked(223, 195, 18), true, 'sample station retains its existing prop collision');
    assert.equal(dome.blocked(224.5, 196, 18), false, 'timber details do not expand the workbench collision bounds');
    assert.equal(dome.blocked(356, 340, 18), true, 'central root sculpture is collidable');
    assert.equal(dome.blocked(356, 354.4, 18), false, 'outer garden path remains traversable');
    assert.ok(dome.route.some(point => point.east === 208 && point.north === 192));
    assert.ok(dome.route.every(point => !dome.blocked(point.east, point.north, point.height)),
      'the locally assembled route does not clip its own walls, props, or root sculpture');
  } finally {
    dome.dispose(); dome.dispose();
  }
  assert.equal(parent.children.length, 0);
  assert.equal(dome.group.children.length, 0);
  assert.equal(dome.surfaceAt(208, 192, 18), undefined);
  assert.equal(dome.blocked(208, 192, 18), true);
});

test('dome fails closed for missing, non-finite, blocked, or over-grade canonical ground', () => {
  const base = flatFixture();
  assert.throws(() => buildGoalBFloatingGardenDome({ ...base, supportAt: () => undefined }), /Canonical support missing/);
  assert.throws(() => buildGoalBFloatingGardenDome({ ...base, supportAt: () => Number.NaN }), /Canonical support missing/);
  assert.throws(() => buildGoalBFloatingGardenDome({ ...base, blocked: () => true }),
    /Greenhouse footing blocked|No <=12% GA21 ground route/);
  assert.throws(() => buildGoalBFloatingGardenDome({ ...base, supportAt: (east) => east > 170 ? 30 : 18 }), /No <=12% GA21 ground route|route shoulder|exceeds 12% grade/);
});

test('dome refuses construction without both canonical query callbacks', () => {
  assert.throws(() => buildGoalBFloatingGardenDome({ supportAt: () => 0 } as never), /supportAt and blocked callbacks/);
  assert.throws(() => buildGoalBFloatingGardenDome(undefined as never), /supportAt and blocked callbacks/);
});
