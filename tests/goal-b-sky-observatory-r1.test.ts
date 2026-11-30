import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { buildSkyObservatoryHall, skyObservatoryHall } from '../tools/voxel-tavern/town-blockout/sky-city-observatory-hall.js';

const TAU = Math.PI * 2;
const PLAYER_HEIGHT = 1.8;

function disposeHall(hall: ReturnType<typeof buildSkyObservatoryHall>) {
  const geometries = new Set<object>();
  const materials = new Set<{ dispose?: () => void; map?: { dispose?: () => void } | null }>();
  hall.group.traverse(object => {
    const mesh = object as {
      geometry?: object & { dispose?: () => void };
      material?: { dispose?: () => void; map?: { dispose?: () => void } | null } | Array<{ dispose?: () => void; map?: { dispose?: () => void } | null }>;
    };
    if (mesh.geometry && !geometries.has(mesh.geometry)) {
      geometries.add(mesh.geometry);
      mesh.geometry.dispose?.();
    }
    for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
      if (materials.has(material)) continue;
      materials.add(material);
      material.map?.dispose?.();
      material.dispose?.();
    }
  });
}

function near(a: number, b: number, epsilon = 1e-8) {
  assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
}

function assertHeadroom(hall: ReturnType<typeof buildSkyObservatoryHall>, x: number, y: number, z: number) {
  // Cast from the 1.8 m player-head plane toward the floor. Ignore the support
  // surface itself; any hit at least 12 cm above the feet is a real obstruction.
  const raycaster = new Raycaster(new Vector3(x, y + PLAYER_HEIGHT - .001, z), new Vector3(0, -1, 0), 0, PLAYER_HEIGHT - .001);
  const obstruction = raycaster.intersectObjects(hall.group.children, true).find(hit => hit.point.y > y + .12);
  assert.equal(obstruction, undefined,
    `less than ${PLAYER_HEIGHT}m headroom at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}): ${obstruction?.object.name ?? 'unknown mesh'}`);
}

test('the observatory keeps the original hall floor, a real stair landing and a dome gallery with clear headroom', t => {
  const hall = buildSkyObservatoryHall();
  t.after(() => disposeHall(hall));
  const { x, z } = skyObservatoryHall;
  const { stairCenter, galleryY, upperY, stairRadius, stairStartAngle } = hall.accessRoute;
  const landingAngle = stairStartAngle + 7.5 * TAU / 25;
  const landing = { x: stairCenter.x + stairRadius * Math.cos(landingAngle), z: stairCenter.z + stairRadius * Math.sin(landingAngle) };

  assert.equal(hall.group.getObjectByName('observatory-upper-dome-gallery-west-deck') !== null, true);
  assert.equal(hall.group.getObjectByName('observatory-upper-dome-gallery-east-deck') !== null, true);
  assert.equal(hall.group.getObjectByName('observatory-spiral-stair-intermediate-landing') !== null, true);
  assert.equal(hall.group.children.filter(child => child.name.startsWith('observatory-spiral-stair-tread-')).length, 25);
  const upperClue = hall.group.getObjectByName('observatory-upper-gallery-unfinished-alignment-board') as {
    position: { x: number; y: number; z: number }; userData: Record<string, unknown>;
    getObjectByName(name: string): unknown;
  };
  assert.ok(upperClue);
  assert.deepEqual(upperClue.userData, { visualOnly: true, interactive: false, blankText: true, storyAuthority: false });
  assert.ok(upperClue.getObjectByName('observatory-upper-gallery-alignment-board-blank-sheet'));
  assert.ok(upperClue.getObjectByName('observatory-upper-gallery-alignment-board-clip'));
  assert.ok(upperClue.getObjectByName('observatory-upper-gallery-alignment-board-empty-guide-2'));
  assert.ok(upperClue.position.x > x + 3.5 && upperClue.position.x < x + 5.0
    && upperClue.position.z > z - 3.5 && upperClue.position.z < z - 1.5,
  'the blank clue is mounted on the upper gallery perimeter, away from the central stairwell');
  const telescope = hall.group.getObjectByName('sky-observatory-telescope-axis')!;
  const focuser = telescope.getObjectByName('observatory-telescope-focuser');
  assert.ok(focuser, 'the close-range telescope has a distinct focusing assembly');
  assert.ok(focuser.getObjectByName('observatory-telescope-focuser-wheel'));
  assert.ok(focuser.getObjectByName('observatory-telescope-focuser-spoke-vertical'));
  assert.ok(focuser.getObjectByName('observatory-telescope-focuser-spoke-horizontal'));
  assert.ok(focuser.getObjectByName('observatory-telescope-focuser-grip'));
  const charts=hall.group.getObjectByName('observatory-wall-constellation-plates') as {
    children: Array<{name:string;userData:Record<string,unknown>;children:Array<{name:string}>}>;
    userData:Record<string,unknown>;
  };
  assert.ok(charts,'the former empty wall rack has actual constellation plate meshes');
  assert.equal(charts.children.length,4);
  assert.equal(charts.userData.storyAuthority,false);
  for(const [index,chart] of charts.children.entries()){
    assert.equal(chart.name,`observatory-wall-constellation-plate-${index+1}`);
    assert.equal(chart.userData.collision,false);
    assert.equal(chart.children.filter(part=>part.name.startsWith('observatory-constellation-star-')).length,5);
    assert.equal(chart.children.filter(part=>part.name.startsWith('observatory-constellation-link-')).length,4);
  }
  assert.equal(hall.group.getObjectByName('observatory-gallery-west-deck'), undefined,
    'the false 3.2m intermediate floor must not return below the roof beams');
  near(hall.supportAt(x, z, 0)!, 0);
  near(hall.supportAt(landing.x, landing.z, galleryY)!, galleryY);
  near(hall.supportAt(x, z, upperY)!, upperY);
  assert.equal(hall.supportAt(stairCenter.x, stairCenter.z, upperY), undefined,
    'the upper gallery must retain its real stairwell opening');
  assert.equal(hall.supportAt(x + 30, z, 0), undefined);

  assertHeadroom(hall, x, 0, z + 3.25);
  assertHeadroom(hall, landing.x, galleryY, landing.z);
  assertHeadroom(hall, x, upperY, z);
});

test('a first-person route reaches the intermediate landing and upper dome gallery without roof/beam clashes', t => {
  const hall = buildSkyObservatoryHall();
  t.after(() => disposeHall(hall));
  const { x, z } = skyObservatoryHall;
  const { stairCenter, galleryY, upperY, stairRadius, stairStartAngle, bridgeEnd } = hall.accessRoute;
  let foot: { x: number; y: number; z: number } = { x, y: 0, z: z + 3.25 };
  const walkTo = (targetX: number, targetZ: number, targetY?: number) => {
    const start = foot;
    const steps = Math.max(1, Math.ceil(Math.hypot(targetX - start.x, targetZ - start.z) / .08));
    for (let step = 1; step <= steps; step++) {
      const px = start.x + (targetX - start.x) * step / steps;
      const pz = start.z + (targetZ - start.z) * step / steps;
      const next = hall.step(foot, px, pz);
      if (!next) assert.fail(`blocked while walking at ${px.toFixed(3)}, ${pz.toFixed(3)} from ${JSON.stringify(foot)}`);
      foot = next;
      assertHeadroom(hall, foot.x, foot.y, foot.z);
    }
    if (targetY !== undefined) near(foot.y, targetY, .17);
  };

  for (let index = 0; index < 25; index++) {
    const angle = stairStartAngle + (index + .5) * TAU / 25;
    walkTo(stairCenter.x + stairRadius * Math.cos(angle), stairCenter.z + stairRadius * Math.sin(angle), (index + 1) * .16);
  }
  walkTo(bridgeEnd.x, bridgeEnd.z, upperY);
  walkTo(x + 2, z, upperY);
  assert.equal(hall.blocked(x + 2, z, upperY, .28), false);

  walkTo(x + 2, z, upperY);
  walkTo(bridgeEnd.x, bridgeEnd.z, upperY);
  for (let index = 24; index >= 0; index--) {
    const angle = stairStartAngle + (index + .5) * TAU / 25;
    walkTo(stairCenter.x + stairRadius * Math.cos(angle), stairCenter.z + stairRadius * Math.sin(angle), (index + 1) * .16);
  }
  walkTo(x, z + 3.25, 0);
  assert.equal(hall.blocked(x, z + 3.25, 0, .28), false);
});
